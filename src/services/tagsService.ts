import { normalizeTag } from '../lib/tags';
import { getNoteById, getNotesView, updateNote } from './notesService';

export function addTagToNote(noteId: string, rawTag: string): boolean {
  const tag = normalizeTag(rawTag);
  if (tag === '') {
    return false;
  }
  const note = getNoteById(noteId);
  if (!note || note.tags.includes(tag)) {
    return false;
  }
  updateNote(noteId, { tags: [...note.tags, tag] });
  return true;
}

export function removeTagFromNote(noteId: string, rawTag: string): boolean {
  const tag = normalizeTag(rawTag);
  const note = getNoteById(noteId);
  if (!note || !note.tags.includes(tag)) {
    return false;
  }
  updateNote(noteId, { tags: note.tags.filter((existente) => existente !== tag) });
  return true;
}

export function deleteTagEverywhere(rawTag: string): number {
  const tag = normalizeTag(rawTag);
  if (tag === '') {
    return 0;
  }
  let afectadas = 0;
  for (const note of getNotesView().notes) {
    if (note.tags.includes(tag)) {
      updateNote(note.id, { tags: note.tags.filter((existente) => existente !== tag) });
      afectadas += 1;
    }
  }
  return afectadas;
}
