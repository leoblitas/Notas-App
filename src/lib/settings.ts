import { Preferences } from '@capacitor/preferences';

export type TemaApp = 'light' | 'dark' | 'amoled';
export type FamiliaFuente = 'sans' | 'serif' | 'mono';

export interface Ajustes {
  tema: TemaApp;
  acento: string;
  familia: FamiliaFuente;
  tamano: number;
  interlineado: number;
}

export const TAMANO_MIN = 14;
export const TAMANO_MAX = 20;
export const INTERLINEADO_MIN = 1;
export const INTERLINEADO_MAX = 2;
export const INTERLINEADO_PASO = 0.1;

export const AJUSTES_POR_DEFECTO: Ajustes = {
  tema: 'light',
  acento: '#2563eb',
  familia: 'sans',
  tamano: 16,
  interlineado: 1.5,
};

export const OPCIONES_TEMA: ReadonlyArray<{ valor: TemaApp; nombre: string; detalle: string }> = [
  { valor: 'light', nombre: 'Claro', detalle: 'Fondo blanco' },
  { valor: 'dark', nombre: 'Oscuro estándar', detalle: 'Gris oscuro' },
  { valor: 'amoled', nombre: 'Negro puro AMOLED', detalle: '#000000' },
];

export const OPCIONES_FUENTE: ReadonlyArray<{ valor: FamiliaFuente; nombre: string; css: string }> = [
  {
    valor: 'sans',
    nombre: 'Sans-serif',
    css: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  {
    valor: 'serif',
    nombre: 'Serif',
    css: "ui-serif, Georgia, Cambria, 'Times New Roman', Times, serif",
  },
  {
    valor: 'mono',
    nombre: 'Monoespaciada',
    css: "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
  },
];

export const COLORES_ACENTO: ReadonlyArray<{ nombre: string; valor: string }> = [
  { nombre: 'Azul', valor: '#2563eb' },
  { nombre: 'Turquesa', valor: '#0f766e' },
  { nombre: 'Verde', valor: '#15803d' },
  { nombre: 'Naranja', valor: '#c2410c' },
  { nombre: 'Rojo', valor: '#dc2626' },
  { nombre: 'Rosa', valor: '#be185d' },
  { nombre: 'Morado', valor: '#7e22ce' },
  { nombre: 'Índigo', valor: '#4338ca' },
];

const CLAVE_AJUSTES = 'apuntes.ajustes';
const CLAVE_GEMINI = 'apuntes.gemini_api_key';
const CLAVE_GEMINI_MODELO = 'apuntes.gemini_model';
const CLAVE_GOOGLE_CLIENT_ID = 'apuntes.google_web_client_id';
const CLAVE_ESTADO_DRIVE = 'apuntes.drive_state';

export interface EstadoDrive {
  conectado: boolean;
  email: string;
  ultimaSincronizacion: number | null;
  ultimoError: string | null;
}

export const ESTADO_DRIVE_INICIAL: EstadoDrive = {
  conectado: false,
  email: '',
  ultimaSincronizacion: null,
  ultimoError: null,
};

export const MODELO_GEMINI_POR_DEFECTO = 'gemini-3.5-flash';
const CLAVE_CACHE_LOCAL = 'apuntes.ajustes.cache';

function limitar(valor: number, minimo: number, maximo: number): number {
  return Math.min(maximo, Math.max(minimo, valor));
}

function sanear(crudo: unknown): Ajustes {
  if (typeof crudo !== 'object' || crudo === null) {
    return { ...AJUSTES_POR_DEFECTO };
  }
  const objeto = crudo as Record<string, unknown>;

  const tema = OPCIONES_TEMA.some((opcion) => opcion.valor === objeto.tema)
    ? (objeto.tema as TemaApp)
    : AJUSTES_POR_DEFECTO.tema;
  const familia = OPCIONES_FUENTE.some((opcion) => opcion.valor === objeto.familia)
    ? (objeto.familia as FamiliaFuente)
    : AJUSTES_POR_DEFECTO.familia;
  const acento =
    typeof objeto.acento === 'string' && /^#[0-9a-fA-F]{6}$/.test(objeto.acento)
      ? objeto.acento
      : AJUSTES_POR_DEFECTO.acento;
  const tamano =
    typeof objeto.tamano === 'number' && Number.isFinite(objeto.tamano)
      ? Math.round(limitar(objeto.tamano, TAMANO_MIN, TAMANO_MAX))
      : AJUSTES_POR_DEFECTO.tamano;
  const interlineado =
    typeof objeto.interlineado === 'number' && Number.isFinite(objeto.interlineado)
      ? Math.round(limitar(objeto.interlineado, INTERLINEADO_MIN, INTERLINEADO_MAX) * 10) / 10
      : AJUSTES_POR_DEFECTO.interlineado;

  return { tema, acento, familia, tamano, interlineado };
}

export function leerAjustesSincrono(): Ajustes | null {
  try {
    const texto = window.localStorage.getItem(CLAVE_CACHE_LOCAL);
    return texto === null ? null : sanear(JSON.parse(texto));
  } catch {
    return null;
  }
}

export async function cargarAjustes(): Promise<Ajustes> {
  try {
    const { value } = await Preferences.get({ key: CLAVE_AJUSTES });
    return value === null ? { ...AJUSTES_POR_DEFECTO } : sanear(JSON.parse(value));
  } catch (error) {
    console.error('No se pudieron leer los ajustes', error);
    return { ...AJUSTES_POR_DEFECTO };
  }
}

export async function guardarAjustes(ajustes: Ajustes): Promise<void> {
  const texto = JSON.stringify(ajustes);
  try {
    window.localStorage.setItem(CLAVE_CACHE_LOCAL, texto);
  } catch (error) {
    console.error('No se pudo actualizar la caché local de ajustes', error);
  }
  try {
    await Preferences.set({ key: CLAVE_AJUSTES, value: texto });
  } catch (error) {
    console.error('No se pudieron guardar los ajustes', error);
  }
}

export function aplicarAjustes(ajustes: Ajustes): void {
  const raiz = document.documentElement;
  const fuente = OPCIONES_FUENTE.find((opcion) => opcion.valor === ajustes.familia);

  raiz.setAttribute('data-theme', ajustes.tema);
  raiz.style.colorScheme = ajustes.tema === 'light' ? 'light' : 'dark';
  raiz.style.setProperty('--color-acento', ajustes.acento);
  raiz.style.setProperty('--fuente-app', (fuente ?? OPCIONES_FUENTE[0]).css);
  raiz.style.setProperty('--tamano-base', `${ajustes.tamano}px`);
  raiz.style.setProperty('--interlineado', String(ajustes.interlineado));
}

export async function leerGeminiApiKey(): Promise<string> {
  try {
    const { value } = await Preferences.get({ key: CLAVE_GEMINI });
    return value ?? '';
  } catch (error) {
    console.error('No se pudo leer la API Key de Gemini', error);
    return '';
  }
}

export async function leerGoogleClientId(): Promise<string> {
  try {
    const { value } = await Preferences.get({ key: CLAVE_GOOGLE_CLIENT_ID });
    return (value ?? '').trim();
  } catch (error) {
    console.error('No se pudo leer el Client ID de Google', error);
    return '';
  }
}

export async function guardarGoogleClientId(clientId: string): Promise<void> {
  const limpio = clientId.trim();
  if (limpio === '') {
    await Preferences.remove({ key: CLAVE_GOOGLE_CLIENT_ID });
    return;
  }
  await Preferences.set({ key: CLAVE_GOOGLE_CLIENT_ID, value: limpio });
}

export async function leerEstadoDrive(): Promise<EstadoDrive> {
  try {
    const { value } = await Preferences.get({ key: CLAVE_ESTADO_DRIVE });
    if (value === null) {
      return { ...ESTADO_DRIVE_INICIAL };
    }
    const crudo = JSON.parse(value) as Partial<EstadoDrive>;
    return {
      conectado: crudo.conectado === true,
      email: typeof crudo.email === 'string' ? crudo.email : '',
      ultimaSincronizacion:
        typeof crudo.ultimaSincronizacion === 'number' ? crudo.ultimaSincronizacion : null,
      ultimoError: typeof crudo.ultimoError === 'string' ? crudo.ultimoError : null,
    };
  } catch (error) {
    console.error('No se pudo leer el estado de Drive', error);
    return { ...ESTADO_DRIVE_INICIAL };
  }
}

export async function guardarEstadoDrive(estado: EstadoDrive): Promise<void> {
  try {
    await Preferences.set({ key: CLAVE_ESTADO_DRIVE, value: JSON.stringify(estado) });
  } catch (error) {
    console.error('No se pudo guardar el estado de Drive', error);
  }
}

export async function leerGeminiModelo(): Promise<string> {
  try {
    const { value } = await Preferences.get({ key: CLAVE_GEMINI_MODELO });
    const limpio = (value ?? '').trim();
    return limpio === '' ? MODELO_GEMINI_POR_DEFECTO : limpio;
  } catch (error) {
    console.error('No se pudo leer el modelo de Gemini', error);
    return MODELO_GEMINI_POR_DEFECTO;
  }
}

export async function guardarGeminiModelo(modelo: string): Promise<void> {
  const limpio = modelo.trim().replace(/^models\//, '');
  if (limpio === '' || limpio === MODELO_GEMINI_POR_DEFECTO) {
    await Preferences.remove({ key: CLAVE_GEMINI_MODELO });
    return;
  }
  await Preferences.set({ key: CLAVE_GEMINI_MODELO, value: limpio });
}

export async function guardarGeminiApiKey(clave: string): Promise<void> {
  const limpia = clave.trim();
  if (limpia === '') {
    await Preferences.remove({ key: CLAVE_GEMINI });
    return;
  }
  await Preferences.set({ key: CLAVE_GEMINI, value: limpia });
}
