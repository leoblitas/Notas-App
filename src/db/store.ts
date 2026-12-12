import { Capacitor } from '@capacitor/core';
import type { AiQueueRow, BlockRow, NoteRow } from '../types/note';

export interface NotesStore {
  readonly kind: 'sqlite' | 'web';
  listNotes(): Promise<NoteRow[]>;
  listAllNotes(): Promise<NoteRow[]>;
  upsertNote(row: NoteRow): Promise<void>;
  getBlocks(noteId: string): Promise<BlockRow[]>;
  getAllBlocks(): Promise<BlockRow[]>;
  replaceBlocks(noteId: string, rows: BlockRow[]): Promise<void>;
  listAiQueue(): Promise<AiQueueRow[]>;
  upsertAiQueue(row: AiQueueRow): Promise<void>;
  deleteAiQueue(id: string): Promise<void>;
}

export async function openStore(): Promise<NotesStore> {
  if (Capacitor.isNativePlatform()) {
    const modulo = await import('./sqliteStore');
    return modulo.openSqliteStore();
  }
  const modulo = await import('./webStore');
  return modulo.openWebStore();
}
