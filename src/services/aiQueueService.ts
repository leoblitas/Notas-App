import { Network } from '@capacitor/network';
import { asegurarBloqueFinalTexto, crearBloqueAcordeonEscaneo } from '../lib/blocks';
import { newId } from '../lib/ids';
import { aiQueueItemFromRow, aiQueueItemToRow } from '../types/note';
import type { AiQueueItem, AiQueueStatus, Block } from '../types/note';
import { convertirABloques, ErrorGemini, escanearPaginas } from './geminiScannerService';
import type { ResultadoEscaneo } from './geminiScannerService';
import {
  getNoteById,
  getNotesStore,
  initNotes,
  mutateBlocks,
  updateNote,
} from './notesService';
import { addTagToNote } from './tagsService';

export type ResultadoEscaneoNota = 'completado' | 'encolado';

let cola: AiQueueItem[] = [];
let procesando = false;
let iniciada = false;
const errores = new Map<string, string>();
const oyentes = new Set<() => void>();

function emitir(): void {
  cola = [...cola];
  oyentes.forEach((oyente) => oyente());
}

export function suscribirCola(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

export function obtenerCola(): AiQueueItem[] {
  return cola;
}

export function obtenerErrorCola(id: string): string | undefined {
  return errores.get(id);
}

async function guardarElemento(item: AiQueueItem): Promise<void> {
  const almacen = getNotesStore();
  if (almacen) {
    await almacen.upsertAiQueue(aiQueueItemToRow(item));
  }
}

async function borrarElemento(id: string): Promise<void> {
  const almacen = getNotesStore();
  if (almacen) {
    await almacen.deleteAiQueue(id);
  }
  cola = cola.filter((item) => item.id !== id);
  errores.delete(id);
  emitir();
}

async function cambiarEstado(item: AiQueueItem, estado: AiQueueStatus): Promise<AiQueueItem> {
  const actualizado: AiQueueItem = { ...item, status: estado };
  cola = cola.map((candidato) => (candidato.id === item.id ? actualizado : candidato));
  emitir();
  await guardarElemento(actualizado);
  return actualizado;
}

export async function estaConectado(): Promise<boolean> {
  try {
    const estado = await Network.getStatus();
    return estado.connected;
  } catch {
    return navigator.onLine;
  }
}

function quitarParrafoFinalVacio(bloques: Block[]): Block[] {
  const ultimo = bloques[bloques.length - 1];
  if (
    ultimo !== undefined &&
    ultimo.type === 'text' &&
    ultimo.content.format === 'paragraph' &&
    ultimo.content.text.trim() === ''
  ) {
    return bloques.slice(0, -1);
  }
  return bloques;
}

async function aplicarResultado(
  noteId: string,
  resultado: ResultadoEscaneo,
  uris: string[],
  queueId: string | null,
): Promise<boolean> {
  const transcripcion = convertirABloques(noteId, resultado);
  let encontrado = true;

  const aplicado = await mutateBlocks(noteId, (bloques) => {
    if (queueId === null) {
      return asegurarBloqueFinalTexto(noteId, [
        ...quitarParrafoFinalVacio(bloques),
        crearBloqueAcordeonEscaneo(noteId, uris, null),
        ...transcripcion,
      ]);
    }

    const indice = bloques.findIndex(
      (bloque) => bloque.type === 'original_scan_accordion' && bloque.content.queueId === queueId,
    );
    const acordeon = bloques[indice];
    if (indice < 0 || acordeon.type !== 'original_scan_accordion') {
      encontrado = false;
      return bloques;
    }
    const liberado: Block = { ...acordeon, content: { ...acordeon.content, queueId: null } };
    return asegurarBloqueFinalTexto(noteId, [
      ...bloques.slice(0, indice),
      liberado,
      ...transcripcion,
      ...bloques.slice(indice + 1),
    ]);
  });

  if (!aplicado || !encontrado) {
    return false;
  }

  if (resultado.suggestedTitle !== '') {
    updateNote(noteId, { title: resultado.suggestedTitle });
  }
  for (const etiqueta of resultado.suggestedTags) {
    addTagToNote(noteId, etiqueta);
  }
  return true;
}

export async function encolarEscaneo(noteId: string, uris: string[]): Promise<AiQueueItem> {
  await initNotes();
  const item: AiQueueItem = {
    id: newId(),
    noteId,
    imageUris: uris,
    status: 'queued',
    createdAt: Date.now(),
  };

  await mutateBlocks(noteId, (bloques) =>
    asegurarBloqueFinalTexto(noteId, [
      ...quitarParrafoFinalVacio(bloques),
      crearBloqueAcordeonEscaneo(noteId, uris, item.id),
    ]),
  );

  await guardarElemento(item);
  cola = [...cola, item];
  emitir();
  return item;
}

export async function escanearNota(
  noteId: string,
  uris: string[],
  alProgreso?: (mensaje: string) => void,
): Promise<ResultadoEscaneoNota> {
  if (!(await estaConectado())) {
    await encolarEscaneo(noteId, uris);
    return 'encolado';
  }
  try {
    const resultado = await escanearPaginas(uris, alProgreso);
    alProgreso?.('Insertando la transcripción…');
    await aplicarResultado(noteId, resultado, uris, null);
    return 'completado';
  } catch (error) {
    if (error instanceof ErrorGemini && error.tipo === 'red') {
      await encolarEscaneo(noteId, uris);
      return 'encolado';
    }
    throw error;
  }
}

async function procesarElemento(item: AiQueueItem): Promise<boolean> {
  if (!getNoteById(item.noteId)) {
    await borrarElemento(item.id);
    return true;
  }

  const enProceso = await cambiarEstado(item, 'processing');
  try {
    const resultado = await escanearPaginas(enProceso.imageUris);
    await aplicarResultado(enProceso.noteId, resultado, enProceso.imageUris, enProceso.id);
    await borrarElemento(enProceso.id);
    return true;
  } catch (error) {
    if (error instanceof ErrorGemini && error.tipo === 'red') {
      await cambiarEstado(enProceso, 'queued');
      return false;
    }
    const mensaje = error instanceof Error ? error.message : 'No se pudo procesar el escaneo.';
    errores.set(enProceso.id, mensaje);
    await cambiarEstado(enProceso, 'failed');
    return true;
  }
}

export async function procesarCola(): Promise<void> {
  if (procesando) {
    return;
  }
  procesando = true;
  try {
    for (;;) {
      const siguiente = cola.find((item) => item.status === 'queued');
      if (!siguiente || !(await estaConectado())) {
        break;
      }
      const continuar = await procesarElemento(siguiente);
      if (!continuar) {
        break;
      }
    }
  } catch (error) {
    console.error('Error al procesar la cola de IA', error);
  } finally {
    procesando = false;
  }
}

export async function reintentarCola(noteId: string): Promise<void> {
  const fallidos = cola.filter((item) => item.noteId === noteId && item.status === 'failed');
  for (const item of fallidos) {
    errores.delete(item.id);
    await cambiarEstado(item, 'queued');
  }
  await procesarCola();
}

export async function descartarEscaneoPendiente(id: string): Promise<void> {
  const item = cola.find((candidato) => candidato.id === id);
  await borrarElemento(id);
  if (item) {
    await mutateBlocks(item.noteId, (bloques) =>
      bloques.map((bloque) =>
        bloque.type === 'original_scan_accordion' && bloque.content.queueId === id
          ? { ...bloque, content: { ...bloque.content, queueId: null } }
          : bloque,
      ),
    );
  }
}

export async function iniciarColaIa(): Promise<void> {
  if (iniciada) {
    return;
  }
  iniciada = true;
  await initNotes();

  const almacen = getNotesStore();
  if (almacen) {
    const filas = await almacen.listAiQueue();
    const cargados = filas.map(aiQueueItemFromRow);
    cola = [];
    for (const item of cargados) {
      const listo: AiQueueItem = item.status === 'processing' ? { ...item, status: 'queued' } : item;
      if (listo !== item) {
        await guardarElemento(listo);
      }
      cola.push(listo);
    }
    emitir();
  }

  void Network.addListener('networkStatusChange', (estado) => {
    if (estado.connected) {
      void procesarCola();
    }
  });

  void procesarCola();
}
