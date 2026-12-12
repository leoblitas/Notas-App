import { useMemo, useSyncExternalStore } from 'react';
import {
  obtenerCola,
  obtenerErrorCola,
  suscribirCola,
} from '../services/aiQueueService';
import type { AiQueueItem } from '../types/note';

export interface EscaneoPendiente {
  item: AiQueueItem;
  error: string | undefined;
}

export function useColaIa(noteId: string): EscaneoPendiente[] {
  const cola = useSyncExternalStore(suscribirCola, obtenerCola, obtenerCola);
  return useMemo(
    () =>
      cola
        .filter((item) => item.noteId === noteId)
        .map((item) => ({ item, error: obtenerErrorCola(item.id) })),
    [cola, noteId],
  );
}
