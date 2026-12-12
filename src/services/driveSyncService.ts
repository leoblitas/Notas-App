import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Network } from '@capacitor/network';
import { SocialLogin } from '@capgo/capacitor-social-login';
import type { GoogleLoginOptions } from '@capgo/capacitor-social-login';
import {
  ESTADO_DRIVE_INICIAL,
  guardarEstadoDrive,
  leerEstadoDrive,
  leerGoogleClientId,
} from '../lib/settings';
import type { BlockRow, BlockType, NoteRow } from '../types/note';
import {
  asegurarCarpeta,
  descargarBase64,
  descargarTexto,
  ErrorDrive,
  listarArchivos,
  subirArchivo,
} from './driveApi';
import { aplicarSincronizacion, flushPendingSaves, getNotesStore, initNotes } from './notesService';
import type { CambioRemoto } from './notesService';

export const ALCANCE_DRIVE = 'https://www.googleapis.com/auth/drive.file';
export const CARPETA_RESPALDO = 'ApuntesApp_Backup';
export const SUBCARPETA_IMAGENES = 'images';
export const ARCHIVO_RESPALDO = 'notes_backup.json';

const VERSION_RESPALDO = 1;
const VIGENCIA_TOKEN_MS = 55 * 60 * 1000;
const MARGEN_TOKEN_MS = 60 * 1000;
const RETENCION_ELIMINADAS_MS = 180 * 24 * 60 * 60 * 1000;
const INTERVALO_MINIMO_AUTO_MS = 30 * 1000;
const PATRON_RUTA_IMAGEN = /(?:^|\/)images\/([A-Za-z0-9._-]+\.webp)$/;

export type OrigenSync = 'manual' | 'auto';

type OpcionesGoogle = GoogleLoginOptions & {
  filterByAuthorizedAccounts?: boolean;
  autoSelectEnabled?: boolean;
};

export interface EstadoSyncDrive {
  conectado: boolean;
  email: string;
  sincronizando: boolean;
  progreso: string;
  ultimaSincronizacion: number | null;
  ultimoError: string | null;
}

interface NotaRespaldo {
  note: NoteRow;
  blocks: BlockRow[];
}

interface Respaldo {
  version: number;
  exportedAt: number;
  notes: NotaRespaldo[];
}

interface ResumenSync {
  descargadas: number;
  subidas: number;
}

let estado: EstadoSyncDrive = {
  ...ESTADO_DRIVE_INICIAL,
  sincronizando: false,
  progreso: '',
};
const oyentes = new Set<() => void>();
let cargado = false;
let enCurso: Promise<void> | null = null;
let ultimoIntentoAuto = 0;
let clientIdInicializado: string | null = null;
let tokenEnCache: { token: string; expira: number } | null = null;
let iniciado = false;

function emitir(parche: Partial<EstadoSyncDrive>): void {
  estado = { ...estado, ...parche };
  oyentes.forEach((oyente) => oyente());
}

async function persistirEstado(): Promise<void> {
  await guardarEstadoDrive({
    conectado: estado.conectado,
    email: estado.email,
    ultimaSincronizacion: estado.ultimaSincronizacion,
    ultimoError: estado.ultimoError,
  });
}

export function suscribirSyncDrive(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

export function obtenerEstadoSyncDrive(): EstadoSyncDrive {
  return estado;
}

async function cargarEstadoGuardado(): Promise<void> {
  if (cargado) {
    return;
  }
  const guardado = await leerEstadoDrive();
  cargado = true;
  emitir({
    conectado: guardado.conectado,
    email: guardado.email,
    ultimaSincronizacion: guardado.ultimaSincronizacion,
    ultimoError: guardado.ultimoError,
  });
}

function mensajeDe(error: unknown): string {
  return error instanceof Error && error.message !== ''
    ? error.message
    : 'Ocurrió un error inesperado al sincronizar.';
}

export function reiniciarClienteGoogle(): void {
  clientIdInicializado = null;
  tokenEnCache = null;
}

async function inicializarGoogle(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('La sincronización con Google Drive solo está disponible en la app de Android.');
  }
  const clientId = await leerGoogleClientId();
  if (clientId === '') {
    throw new Error('Falta el Google Web Client ID. Pégalo y guárdalo en Ajustes.');
  }
  if (clientIdInicializado === clientId) {
    return;
  }
  await SocialLogin.initialize({ google: { webClientId: clientId } });
  clientIdInicializado = clientId;
}

async function iniciarSesionGoogle(interactivo: boolean): Promise<string> {
  await inicializarGoogle();
  const opciones: OpcionesGoogle = interactivo
    ? { scopes: [ALCANCE_DRIVE], forceRefreshToken: true }
    : {
        scopes: [ALCANCE_DRIVE],
        style: 'bottom',
        filterByAuthorizedAccounts: true,
        autoSelectEnabled: true,
      };
  const respuesta = await SocialLogin.login({ provider: 'google', options: opciones });

  const resultado = respuesta.result;
  if (!('accessToken' in resultado) || resultado.accessToken === null) {
    throw new Error('Google no entregó el permiso para usar Drive. Inténtalo de nuevo.');
  }
  const token = resultado.accessToken.token;
  tokenEnCache = { token, expira: Date.now() + VIGENCIA_TOKEN_MS };
  const correo = resultado.profile.email;
  if (correo !== null && correo !== estado.email) {
    emitir({ email: correo });
  }
  return token;
}

async function obtenerToken(origen: OrigenSync, forzarRenovacion: boolean): Promise<string> {
  if (!forzarRenovacion && tokenEnCache && tokenEnCache.expira - MARGEN_TOKEN_MS > Date.now()) {
    return tokenEnCache.token;
  }
  tokenEnCache = null;
  try {
    return await iniciarSesionGoogle(false);
  } catch (error) {
    if (origen === 'auto') {
      throw error;
    }
    return iniciarSesionGoogle(true);
  }
}

export function rutaPortableDeImagen(uri: string): string | null {
  const coincidencia = PATRON_RUTA_IMAGEN.exec(uri.split('?')[0]);
  return coincidencia ? `images/${coincidencia[1]}` : null;
}

function transformarUris(
  tipo: BlockType,
  contenidoJson: string,
  transformar: (uri: string) => string,
  limpiarCola: boolean,
): string {
  if (tipo !== 'image' && tipo !== 'original_scan_accordion') {
    return contenidoJson;
  }
  try {
    const contenido = JSON.parse(contenidoJson) as Record<string, unknown>;
    if (tipo === 'image' && typeof contenido.uri === 'string') {
      contenido.uri = transformar(contenido.uri);
    }
    if (tipo === 'original_scan_accordion') {
      if (Array.isArray(contenido.imageUris)) {
        contenido.imageUris = contenido.imageUris.map((uri) =>
          typeof uri === 'string' ? transformar(uri) : uri,
        );
      }
      if (limpiarCola) {
        contenido.queueId = null;
      }
    }
    return JSON.stringify(contenido);
  } catch {
    return contenidoJson;
  }
}

function rutasDeBloques(bloques: BlockRow[]): Set<string> {
  const rutas = new Set<string>();
  for (const bloque of bloques) {
    transformarUris(
      bloque.type,
      bloque.content_json,
      (uri) => {
        const ruta = rutaPortableDeImagen(uri);
        if (ruta !== null) {
          rutas.add(ruta);
        }
        return uri;
      },
      false,
    );
  }
  return rutas;
}

function haciaPortable(bloques: BlockRow[]): BlockRow[] {
  return bloques.map((bloque) => ({
    ...bloque,
    content_json: transformarUris(
      bloque.type,
      bloque.content_json,
      (uri) => rutaPortableDeImagen(uri) ?? uri,
      true,
    ),
  }));
}

function haciaLocal(bloques: BlockRow[], urisLocales: Map<string, string>): BlockRow[] {
  return bloques.map((bloque) => ({
    ...bloque,
    content_json: transformarUris(
      bloque.type,
      bloque.content_json,
      (uri) => {
        const ruta = rutaPortableDeImagen(uri);
        return ruta !== null ? (urisLocales.get(ruta) ?? uri) : uri;
      },
      false,
    ),
  }));
}

async function existeImagenLocal(ruta: string): Promise<boolean> {
  try {
    await Filesystem.stat({ path: ruta, directory: Directory.Data });
    return true;
  } catch {
    return false;
  }
}

async function uriImagenLocal(ruta: string): Promise<string> {
  const resultado = await Filesystem.getUri({ path: ruta, directory: Directory.Data });
  return resultado.uri;
}

function esNotaRespaldo(valor: unknown): valor is NotaRespaldo {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const candidato = valor as { note?: unknown; blocks?: unknown };
  if (typeof candidato.note !== 'object' || candidato.note === null || !Array.isArray(candidato.blocks)) {
    return false;
  }
  const nota = candidato.note as Partial<NoteRow>;
  return typeof nota.id === 'string' && typeof nota.updated_at === 'number';
}

function leerRespaldo(texto: string): Respaldo {
  const crudo = JSON.parse(texto) as Partial<Respaldo>;
  if (!Array.isArray(crudo.notes)) {
    throw new Error('El respaldo de Drive tiene un formato desconocido.');
  }
  if (typeof crudo.version === 'number' && crudo.version > VERSION_RESPALDO) {
    throw new Error('El respaldo de Drive fue creado por una versión más nueva de la app.');
  }
  return {
    version: VERSION_RESPALDO,
    exportedAt: typeof crudo.exportedAt === 'number' ? crudo.exportedAt : 0,
    notes: crudo.notes.filter(esNotaRespaldo),
  };
}

async function ejecutarSincronizacion(token: string): Promise<ResumenSync> {
  await initNotes();
  await flushPendingSaves();
  const almacen = getNotesStore();
  if (!almacen) {
    throw new Error('La base de datos local no está disponible.');
  }

  emitir({ progreso: 'Preparando la carpeta de Drive…' });
  const carpetaRaiz = await asegurarCarpeta(token, CARPETA_RESPALDO, null);
  const carpetaImagenes = await asegurarCarpeta(token, SUBCARPETA_IMAGENES, carpetaRaiz);
  const archivosRaiz = await listarArchivos(token, carpetaRaiz);
  const archivoRespaldo = archivosRaiz.find((archivo) => archivo.name === ARCHIVO_RESPALDO);

  emitir({ progreso: 'Leyendo el respaldo de Drive…' });
  const remoto = archivoRespaldo
    ? leerRespaldo(await descargarTexto(token, archivoRespaldo.id))
    : { version: VERSION_RESPALDO, exportedAt: 0, notes: [] };
  const remotoPorId = new Map(remoto.notes.map((nota) => [nota.note.id, nota]));

  const filasLocales = await almacen.listAllNotes();
  const bloquesLocales = await almacen.getAllBlocks();
  const bloquesPorNota = new Map<string, BlockRow[]>();
  for (const bloque of bloquesLocales) {
    const grupo = bloquesPorNota.get(bloque.note_id);
    if (grupo) {
      grupo.push(bloque);
    } else {
      bloquesPorNota.set(bloque.note_id, [bloque]);
    }
  }
  const localesPorId = new Map(filasLocales.map((fila) => [fila.id, fila]));
  const base = new Map(filasLocales.map((fila) => [fila.id, fila.updated_at]));

  const finales = new Map<string, NotaRespaldo>();
  const aplicarLocalmente: NotaRespaldo[] = [];
  const confirmadas: Array<{ id: string; updatedAt: number }> = [];
  let requiereSubida = archivoRespaldo === undefined;

  const ids = new Set<string>([...localesPorId.keys(), ...remotoPorId.keys()]);
  for (const id of ids) {
    const local = localesPorId.get(id);
    const remota = remotoPorId.get(id);
    const bloquesLocalesNota = (bloquesPorNota.get(id) ?? []).sort((a, b) => a.position - b.position);

    if (local && (!remota || local.updated_at > remota.note.updated_at)) {
      finales.set(id, {
        note: { ...local, sync_status: 'synced' },
        blocks: haciaPortable(bloquesLocalesNota),
      });
      confirmadas.push({ id, updatedAt: local.updated_at });
      requiereSubida = true;
      continue;
    }
    if (remota && (!local || remota.note.updated_at > local.updated_at)) {
      finales.set(id, remota);
      aplicarLocalmente.push(remota);
      continue;
    }
    if (local && remota) {
      finales.set(id, remota);
      confirmadas.push({ id, updatedAt: local.updated_at });
    }
  }

  const limite = Date.now() - RETENCION_ELIMINADAS_MS;
  for (const [id, nota] of finales) {
    if (nota.note.deleted_at !== null && nota.note.deleted_at < limite) {
      finales.delete(id);
      requiereSubida = true;
    }
  }

  const nativo = Capacitor.isNativePlatform();
  const archivosImagenes = await listarArchivos(token, carpetaImagenes);
  const imagenesEnDrive = new Map(archivosImagenes.map((archivo) => [archivo.name, archivo.id]));
  let descargadas = 0;
  let subidas = 0;

  const urisLocales = new Map<string, string>();
  if (nativo) {
    const rutasRemotas = new Set<string>();
    for (const nota of aplicarLocalmente) {
      if (nota.note.deleted_at === null) {
        rutasDeBloques(nota.blocks).forEach((ruta) => rutasRemotas.add(ruta));
      }
    }
    let indice = 0;
    for (const ruta of rutasRemotas) {
      indice += 1;
      emitir({ progreso: `Descargando imágenes (${indice}/${rutasRemotas.size})…` });
      const nombre = ruta.slice(SUBCARPETA_IMAGENES.length + 1);
      const idDrive = imagenesEnDrive.get(nombre);
      if (!(await existeImagenLocal(ruta)) && idDrive !== undefined) {
        const datos = await descargarBase64(token, idDrive);
        await Filesystem.writeFile({
          path: ruta,
          data: datos,
          directory: Directory.Data,
          recursive: true,
        });
        descargadas += 1;
      }
      if (await existeImagenLocal(ruta)) {
        urisLocales.set(ruta, await uriImagenLocal(ruta));
      }
    }
  }

  const cambiosRemotos: CambioRemoto[] = aplicarLocalmente.map((nota) => ({
    row: nota.note,
    blocks: haciaLocal(nota.blocks, urisLocales),
  }));
  if (cambiosRemotos.length > 0) {
    emitir({ progreso: 'Aplicando cambios de Drive…' });
  }
  await aplicarSincronizacion(cambiosRemotos, [], base);

  if (nativo) {
    const rutasLocales = new Set<string>();
    for (const nota of finales.values()) {
      if (nota.note.deleted_at === null) {
        rutasDeBloques(nota.blocks).forEach((ruta) => rutasLocales.add(ruta));
      }
    }
    let indice = 0;
    for (const ruta of rutasLocales) {
      indice += 1;
      const nombre = ruta.slice(SUBCARPETA_IMAGENES.length + 1);
      if (imagenesEnDrive.has(nombre) || !(await existeImagenLocal(ruta))) {
        continue;
      }
      emitir({ progreso: `Subiendo imágenes (${indice}/${rutasLocales.size})…` });
      const archivo = await Filesystem.readFile({ path: ruta, directory: Directory.Data });
      if (typeof archivo.data !== 'string') {
        continue;
      }
      const idNuevo = await subirArchivo(token, {
        nombre,
        carpetaId: carpetaImagenes,
        tipoMime: 'image/webp',
        contenido: archivo.data,
        esBase64: true,
      });
      imagenesEnDrive.set(nombre, idNuevo);
      subidas += 1;
    }
  }

  if (requiereSubida) {
    emitir({ progreso: 'Guardando el respaldo en Drive…' });
    const respaldo: Respaldo = {
      version: VERSION_RESPALDO,
      exportedAt: Date.now(),
      notes: Array.from(finales.values()).sort((a, b) => a.note.created_at - b.note.created_at),
    };
    await subirArchivo(token, {
      nombre: ARCHIVO_RESPALDO,
      carpetaId: carpetaRaiz,
      tipoMime: 'application/json',
      contenido: JSON.stringify(respaldo),
      esBase64: false,
      archivoId: archivoRespaldo?.id,
    });
  }

  await aplicarSincronizacion([], confirmadas, base);
  return { descargadas, subidas };
}

async function sincronizar(origen: OrigenSync): Promise<void> {
  await cargarEstadoGuardado();
  if (!estado.conectado) {
    return;
  }
  const red = await Network.getStatus();
  if (!red.connected) {
    if (origen === 'manual') {
      emitir({ ultimoError: 'No hay conexión a internet.' });
    }
    return;
  }

  emitir({ sincronizando: true, progreso: 'Conectando con Google…', ultimoError: null });
  try {
    let token = await obtenerToken(origen, false);
    try {
      await ejecutarSincronizacion(token);
    } catch (error) {
      if (error instanceof ErrorDrive && error.tipo === 'sin_autorizacion') {
        token = await obtenerToken(origen, true);
        await ejecutarSincronizacion(token);
      } else {
        throw error;
      }
    }
    emitir({ ultimaSincronizacion: Date.now(), ultimoError: null });
  } catch (error) {
    console.error('Error al sincronizar con Google Drive', error);
    if (origen === 'manual' || !(error instanceof Error && /cancel/i.test(error.message))) {
      emitir({ ultimoError: mensajeDe(error) });
    }
  } finally {
    emitir({ sincronizando: false, progreso: '' });
    await persistirEstado();
  }
}

export function sincronizarAhora(origen: OrigenSync = 'manual'): Promise<void> {
  if (enCurso) {
    return enCurso;
  }
  if (origen === 'auto') {
    const ahora = Date.now();
    if (ahora - ultimoIntentoAuto < INTERVALO_MINIMO_AUTO_MS) {
      return Promise.resolve();
    }
    ultimoIntentoAuto = ahora;
  }
  enCurso = sincronizar(origen).finally(() => {
    enCurso = null;
  });
  return enCurso;
}

export async function conectarGoogle(): Promise<void> {
  await cargarEstadoGuardado();
  emitir({ sincronizando: true, progreso: 'Conectando con Google…', ultimoError: null });
  try {
    await iniciarSesionGoogle(true);
    emitir({ conectado: true, ultimoError: null });
    await persistirEstado();
  } catch (error) {
    console.error('No se pudo conectar la cuenta de Google', error);
    emitir({ ultimoError: mensajeDe(error) });
    await persistirEstado();
    emitir({ sincronizando: false, progreso: '' });
    return;
  }
  emitir({ sincronizando: false, progreso: '' });
  await sincronizarAhora('manual');
}

export async function desconectarGoogle(): Promise<void> {
  await cargarEstadoGuardado();
  try {
    if (Capacitor.isNativePlatform() && clientIdInicializado !== null) {
      await SocialLogin.logout({ provider: 'google' });
    }
  } catch (error) {
    console.error('No se pudo cerrar la sesión de Google en el dispositivo', error);
  }
  tokenEnCache = null;
  emitir({ conectado: false, email: '', ultimoError: null });
  await persistirEstado();
}

export async function iniciarSyncDrive(): Promise<void> {
  if (iniciado) {
    return;
  }
  iniciado = true;
  await cargarEstadoGuardado();

  void Network.addListener('networkStatusChange', (red) => {
    if (red.connected) {
      void sincronizarAhora('auto');
    }
  });

  if (estado.conectado) {
    void sincronizarAhora('auto');
  }
}
