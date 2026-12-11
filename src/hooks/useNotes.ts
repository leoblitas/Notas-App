import { useDeferredValue, useMemo, useSyncExternalStore } from 'react';
import { tokenizeQuery } from '../lib/search';
import { getNotesView, getSearchIndex, subscribe } from '../services/notesService';
import type { NotesView } from '../services/notesService';
import type { Note } from '../types/note';

export function useNotesView(): NotesView {
  return useSyncExternalStore(subscribe, getNotesView, getNotesView);
}

export function useNote(noteId: string): Note | undefined {
  const view = useNotesView();
  return useMemo(() => view.notes.find((note) => note.id === noteId), [view, noteId]);
}

export interface FilteredNotes {
  pinned: Note[];
  recent: Note[];
  total: number;
}

export function useFilteredNotes(consulta: string, etiquetas: string[]): FilteredNotes {
  const view = useNotesView();
  const consultaDiferida = useDeferredValue(consulta);

  return useMemo(() => {
    const tokens = tokenizeQuery(consultaDiferida);
    const indice = getSearchIndex();
    const filtradas = view.notes.filter(
      (note) =>
        etiquetas.every((etiqueta) => note.tags.includes(etiqueta)) &&
        indice.matches(note.id, tokens),
    );
    return {
      pinned: filtradas.filter((note) => note.isPinned),
      recent: filtradas.filter((note) => !note.isPinned),
      total: filtradas.length,
    };
  }, [view, consultaDiferida, etiquetas]);
}
