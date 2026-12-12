import { openStore } from '../db/store';
import type { NotesStore } from '../db/store';
import { createKeyedDebouncer } from '../lib/debounce';
import { newId } from '../lib/ids';
import { SearchIndex } from '../lib/search';
import { blockFromRow, blockToRow, noteFromRow, noteToRow } from '../types/note';
import type { Block, BlockRow, Note, NoteRow } from '../types/note';

export const AUTOSAVE_DELAY_MS = 300;

export type NotePatch = Partial<Pick<Note, 'title' | 'color' | 'isPinned' | 'tags'>>;

export interface NotesView {
  notes: Note[];
  ready: boolean;
  indexReady: boolean;
  error: string | null;
}

const notesById = new Map<string, Note>();
const blocksByNote = new Map<string, Block[]>();
const dirtyNotes = new Set<string>();
const dirtyBlocks = new Set<string>();
const listeners = new Set<() => void>();
const blockListeners = new Map<string, Set<() => void>>();
const searchIndex = new SearchIndex();

let store: NotesStore | null = null;
let initPromise: Promise<void> | null = null;
let ready = false;
let indexReady = false;
let loadError: string | null = null;
let writeQueue: Promise<void> = Promise.resolve();
let view: NotesView = { notes: [], ready: false, indexReady: false, error: null };

function emit(): void {
  view = {
    notes: Array.from(notesById.values()).sort((a, b) => b.updatedAt - a.updatedAt),
    ready,
    indexReady,
    error: loadError,
  };
  listeners.forEach((listener) => listener());
}

function enqueue(tarea: () => Promise<void>): void {
  writeQueue = writeQueue.then(tarea).catch((error: unknown) => {
    console.error('Error al guardar en la base de datos local', error);
  });
}

function persistNow(noteId: string): void {
  const note = notesById.get(noteId);
  if (!note) {
    dirtyNotes.delete(noteId);
    dirtyBlocks.delete(noteId);
    return;
  }

  const noteRow = dirtyNotes.delete(noteId) ? noteToRow(note) : null;
  const blockRows = dirtyBlocks.delete(noteId)
    ? (blocksByNote.get(noteId) ?? []).map(blockToRow)
    : null;

  if (!noteRow && !blockRows) {
    return;
  }

  enqueue(async () => {
    if (!store) {
      return;
    }
    if (noteRow) {
      await store.upsertNote(noteRow);
    }
    if (blockRows) {
      await store.replaceBlocks(noteId, blockRows);
    }
  });
}

const saver = createKeyedDebouncer(AUTOSAVE_DELAY_MS, persistNow);

function touchNote(note: Note, patch: NotePatch): Note {
  const actualizada: Note = {
    ...note,
    ...patch,
    updatedAt: Date.now(),
    syncStatus: 'pending',
  };
  notesById.set(note.id, actualizada);
  dirtyNotes.add(note.id);
  return actualizada;
}

function parseBlocks(rows: Parameters<typeof blockFromRow>[0][]): Block[] {
  const bloques: Block[] = [];
  for (const row of rows) {
    try {
      bloques.push(blockFromRow(row));
    } catch (error) {
      console.error('Bloque con contenido inválido omitido', row.id, error);
    }
  }
  return bloques;
}

async function buildBodyIndex(): Promise<void> {
  if (store) {
    try {
      const rows = await store.getAllBlocks();
      const porNota = new Map<string, typeof rows>();
      for (const row of rows) {
        const grupo = porNota.get(row.note_id);
        if (grupo) {
          grupo.push(row);
        } else {
          porNota.set(row.note_id, [row]);
        }
      }
      for (const [noteId, grupo] of porNota) {
        if (blocksByNote.has(noteId) || !notesById.has(noteId)) {
          continue;
        }
        searchIndex.setBody(noteId, parseBlocks(grupo));
      }
    } catch (error) {
      console.error('No se pudo construir el índice de búsqueda', error);
    }
  }
  indexReady = true;
  emit();
}

async function doInit(): Promise<void> {
  try {
    const abierta = await openStore();
    store = abierta;
    const rows = await abierta.listNotes();
    for (const row of rows) {
      const note = noteFromRow(row);
      notesById.set(note.id, note);
      searchIndex.setMeta(note.id, note.title, note.tags);
    }
  } catch (error) {
    console.error('No se pudo abrir la base de datos local', error);
    loadError = 'No se pudo abrir la base de datos local.';
  }
  ready = true;
  emit();
  setTimeout(() => {
    void buildBodyIndex();
  }, 0);
}

export function initNotes(): Promise<void> {
  if (!initPromise) {
    initPromise = doInit();
  }
  return initPromise;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getNotesView(): NotesView {
  return view;
}

export function getNoteById(noteId: string): Note | undefined {
  return notesById.get(noteId);
}

export function getSearchIndex(): SearchIndex {
  return searchIndex;
}

export async function createNote(): Promise<Note> {
  await initNotes();
  if (!store) {
    throw new Error('La base de datos local no está disponible.');
  }
  const ahora = Date.now();
  const note: Note = {
    id: newId(),
    title: '',
    color: null,
    isPinned: false,
    tags: [],
    createdAt: ahora,
    updatedAt: ahora,
    deletedAt: null,
    syncStatus: 'pending',
  };
  notesById.set(note.id, note);
  blocksByNote.set(note.id, []);
  searchIndex.setMeta(note.id, note.title, note.tags);
  searchIndex.setBody(note.id, []);
  dirtyNotes.add(note.id);
  persistNow(note.id);
  emit();
  return note;
}

export function updateNote(noteId: string, patch: NotePatch): void {
  const actual = notesById.get(noteId);
  if (!actual) {
    return;
  }
  const actualizada = touchNote(actual, patch);
  if (patch.title !== undefined || patch.tags !== undefined) {
    searchIndex.setMeta(noteId, actualizada.title, actualizada.tags);
  }
  saver.schedule(noteId);
  emit();
}

export function deleteNote(noteId: string): void {
  const note = notesById.get(noteId);
  if (!note) {
    return;
  }
  saver.cancel(noteId);
  dirtyNotes.delete(noteId);
  dirtyBlocks.delete(noteId);

  const ahora = Date.now();
  const eliminada: Note = { ...note, deletedAt: ahora, updatedAt: ahora, syncStatus: 'pending' };
  const row = noteToRow(eliminada);

  notesById.delete(noteId);
  blocksByNote.delete(noteId);
  searchIndex.remove(noteId);

  enqueue(async () => {
    if (store) {
      await store.upsertNote(row);
    }
  });
  emit();
}

export async function loadBlocks(noteId: string): Promise<Block[]> {
  await initNotes();
  const enCache = blocksByNote.get(noteId);
  if (enCache) {
    return enCache;
  }
  if (!store) {
    return [];
  }
  const bloques = parseBlocks(await store.getBlocks(noteId));
  const concurrente = blocksByNote.get(noteId);
  if (concurrente) {
    return concurrente;
  }
  blocksByNote.set(noteId, bloques);
  return bloques;
}

export function getNotesStore(): NotesStore | null {
  return store;
}

export function subscribeBlocks(noteId: string, listener: () => void): () => void {
  let grupo = blockListeners.get(noteId);
  if (!grupo) {
    grupo = new Set();
    blockListeners.set(noteId, grupo);
  }
  grupo.add(listener);
  return () => {
    const actual = blockListeners.get(noteId);
    if (actual) {
      actual.delete(listener);
      if (actual.size === 0) {
        blockListeners.delete(noteId);
      }
    }
  };
}

export async function mutateBlocks(
  noteId: string,
  transformar: (bloques: Block[]) => Block[],
): Promise<boolean> {
  await initNotes();
  if (!notesById.has(noteId)) {
    return false;
  }
  const actuales = await loadBlocks(noteId);
  saveBlocks(noteId, transformar(actuales));
  blockListeners.get(noteId)?.forEach((listener) => listener());
  return true;
}

export function saveBlocks(noteId: string, bloques: Block[]): void {
  const actual = notesById.get(noteId);
  if (!actual) {
    return;
  }
  const ahora = Date.now();
  const normalizados = bloques.map(
    (bloque, position) => ({ ...bloque, noteId, position, updatedAt: ahora }) as Block,
  );
  blocksByNote.set(noteId, normalizados);
  searchIndex.setBody(noteId, normalizados);
  dirtyBlocks.add(noteId);
  touchNote(actual, {});
  saver.schedule(noteId);
  emit();
}

export interface CambioRemoto {
  row: NoteRow;
  blocks: BlockRow[];
}

export interface ResultadoAplicacion {
  aplicadas: number;
  omitidas: number;
}

export async function aplicarSincronizacion(
  remotos: CambioRemoto[],
  confirmadas: Array<{ id: string; updatedAt: number }>,
  base: Map<string, number>,
): Promise<ResultadoAplicacion> {
  await initNotes();
  let aplicadas = 0;
  let omitidas = 0;

  for (const remoto of remotos) {
    const id = remoto.row.id;
    const actual = notesById.get(id);
    const hayEdicionPendiente = dirtyNotes.has(id) || dirtyBlocks.has(id);
    if (hayEdicionPendiente || (actual !== undefined && actual.updatedAt !== base.get(id))) {
      omitidas += 1;
      continue;
    }

    const fila: NoteRow = { ...remoto.row, sync_status: 'synced' };
    const bloques = remoto.blocks.map((bloque) => ({ ...bloque, note_id: id }));

    if (fila.deleted_at !== null) {
      saver.cancel(id);
      notesById.delete(id);
      blocksByNote.delete(id);
      searchIndex.remove(id);
      enqueue(async () => {
        if (store) {
          await store.upsertNote(fila);
          await store.replaceBlocks(id, []);
        }
      });
    } else {
      const nota = noteFromRow(fila);
      const parseados = parseBlocks(bloques);
      notesById.set(id, nota);
      searchIndex.setMeta(id, nota.title, nota.tags);
      searchIndex.setBody(id, parseados);
      if (blocksByNote.has(id)) {
        blocksByNote.set(id, parseados);
      }
      enqueue(async () => {
        if (store) {
          await store.upsertNote(fila);
          await store.replaceBlocks(id, bloques);
        }
      });
      blockListeners.get(id)?.forEach((listener) => listener());
    }
    aplicadas += 1;
  }

  for (const confirmada of confirmadas) {
    const actual = notesById.get(confirmada.id);
    if (!actual || actual.updatedAt !== confirmada.updatedAt || actual.syncStatus === 'synced') {
      continue;
    }
    const sincronizada: Note = { ...actual, syncStatus: 'synced' };
    notesById.set(confirmada.id, sincronizada);
    const fila = noteToRow(sincronizada);
    enqueue(async () => {
      if (store) {
        await store.upsertNote(fila);
      }
    });
  }

  emit();
  await writeQueue;
  return { aplicadas, omitidas };
}

function isNoteEmpty(noteId: string): boolean {
  const note = notesById.get(noteId);
  if (!note) {
    return false;
  }
  if (note.title.trim() !== '' || note.tags.length > 0) {
    return false;
  }
  const bloques = blocksByNote.get(noteId);
  if (!bloques) {
    return false;
  }
  return bloques.every((bloque) => bloque.type === 'text' && bloque.content.text.trim() === '');
}

export async function finishEditing(noteId: string): Promise<void> {
  saver.flush(noteId);
  await writeQueue;
  if (isNoteEmpty(noteId)) {
    deleteNote(noteId);
    await writeQueue;
    return;
  }
  if (!dirtyBlocks.has(noteId) && !dirtyNotes.has(noteId)) {
    blocksByNote.delete(noteId);
  }
}

export function flushPendingSaves(): Promise<void> {
  saver.flushAll();
  return writeQueue;
}
