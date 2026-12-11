import { memo } from 'react';
import { formatNoteDate } from '../lib/dates';
import type { Note } from '../types/note';

interface NoteCardProps {
  note: Note;
  preview: string;
  onOpen: (noteId: string) => void;
}

const MAX_ETIQUETAS_VISIBLES = 4;

function NoteCardBase({ note, preview, onOpen }: NoteCardProps) {
  const etiquetasVisibles = note.tags.slice(0, MAX_ETIQUETAS_VISIBLES);
  const etiquetasOcultas = note.tags.length - etiquetasVisibles.length;

  return (
    <button
      type="button"
      onClick={() => onOpen(note.id)}
      className="mb-2 block w-full rounded-xl border-l-4 bg-superficie px-3 py-2 text-left"
      style={{
        borderLeftColor: note.color ?? 'transparent',
        backgroundColor: note.color
          ? `color-mix(in srgb, ${note.color} 14%, var(--color-superficie))`
          : undefined,
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="truncate font-medium text-texto">{note.title.trim() || 'Sin título'}</h3>
        <span className="shrink-0 text-xs text-suave">{formatNoteDate(note.updatedAt)}</span>
      </div>
      {preview !== '' && <p className="mt-0.5 line-clamp-2 text-sm text-suave">{preview}</p>}
      {note.tags.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {etiquetasVisibles.map((tag) => (
            <span key={tag} className="rounded-full bg-fondo px-2 py-0.5 text-xs text-suave">
              {tag}
            </span>
          ))}
          {etiquetasOcultas > 0 && (
            <span className="rounded-full bg-fondo px-2 py-0.5 text-xs text-suave">
              +{etiquetasOcultas}
            </span>
          )}
        </div>
      )}
    </button>
  );
}

const NoteCard = memo(NoteCardBase);

export default NoteCard;
