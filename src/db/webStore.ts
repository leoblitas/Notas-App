import type { AiQueueRow, BlockRow, NoteRow } from '../types/note';
import type { NotesStore } from './store';

const STORAGE_KEY = 'apuntes_web_db_v1';

interface WebDatabase {
  notes: NoteRow[];
  blocks: BlockRow[];
  ai_queue: AiQueueRow[];
}

function leerBaseDeDatos(): WebDatabase {
  try {
    const crudo = localStorage.getItem(STORAGE_KEY);
    if (crudo) {
      const datos = JSON.parse(crudo) as Partial<WebDatabase>;
      return {
        notes: datos.notes ?? [],
        blocks: datos.blocks ?? [],
        ai_queue: datos.ai_queue ?? [],
      };
    }
  } catch (error) {
    console.error('No se pudo leer la base de datos web de respaldo', error);
  }
  return { notes: [], blocks: [], ai_queue: [] };
}

export async function openWebStore(): Promise<NotesStore> {
  const datos = leerBaseDeDatos();

  function persistir(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(datos));
    } catch (error) {
      console.error('No se pudo guardar la base de datos web de respaldo', error);
    }
  }

  return {
    kind: 'web',

    async listNotes(): Promise<NoteRow[]> {
      return datos.notes
        .filter((nota) => nota.deleted_at === null)
        .sort((a, b) => b.updated_at - a.updated_at);
    },

    async listAllNotes(): Promise<NoteRow[]> {
      return [...datos.notes].sort((a, b) => b.updated_at - a.updated_at);
    },

    async upsertNote(row: NoteRow): Promise<void> {
      const indice = datos.notes.findIndex((nota) => nota.id === row.id);
      if (indice >= 0) {
        datos.notes[indice] = row;
      } else {
        datos.notes.push(row);
      }
      persistir();
    },

    async getBlocks(noteId: string): Promise<BlockRow[]> {
      return datos.blocks
        .filter((bloque) => bloque.note_id === noteId)
        .sort((a, b) => a.position - b.position);
    },

    async getAllBlocks(): Promise<BlockRow[]> {
      const vigentes = new Set(
        datos.notes.filter((nota) => nota.deleted_at === null).map((nota) => nota.id),
      );
      return datos.blocks
        .filter((bloque) => vigentes.has(bloque.note_id))
        .sort((a, b) =>
          a.note_id === b.note_id ? a.position - b.position : a.note_id.localeCompare(b.note_id),
        );
    },

    async replaceBlocks(noteId: string, rows: BlockRow[]): Promise<void> {
      datos.blocks = datos.blocks.filter((bloque) => bloque.note_id !== noteId);
      datos.blocks.push(...rows);
      persistir();
    },

    async listAiQueue(): Promise<AiQueueRow[]> {
      return [...datos.ai_queue].sort((a, b) => a.created_at - b.created_at);
    },

    async upsertAiQueue(row: AiQueueRow): Promise<void> {
      const indice = datos.ai_queue.findIndex((item) => item.id === row.id);
      if (indice >= 0) {
        datos.ai_queue[indice] = row;
      } else {
        datos.ai_queue.push(row);
      }
      persistir();
    },

    async deleteAiQueue(id: string): Promise<void> {
      datos.ai_queue = datos.ai_queue.filter((item) => item.id !== id);
      persistir();
    },
  };
}
