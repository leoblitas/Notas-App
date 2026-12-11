import { useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { MAX_TAG_LENGTH, normalizeTag, summarizeTags } from '../lib/tags';
import { useNotesView } from '../hooks/useNotes';
import { addTagToNote, removeTagFromNote } from '../services/tagsService';
import type { Note } from '../types/note';

interface TagEditorProps {
  note: Note;
}

const MAX_SUGERENCIAS = 8;

export default function TagEditor({ note }: TagEditorProps) {
  const [texto, setTexto] = useState('');
  const view = useNotesView();

  const sugerencias = useMemo(() => {
    const prefijo = normalizeTag(texto);
    return summarizeTags(view.notes)
      .map((resumen) => resumen.tag)
      .filter((tag) => !note.tags.includes(tag) && tag.includes(prefijo))
      .slice(0, MAX_SUGERENCIAS);
  }, [view.notes, note.tags, texto]);

  function confirmar(): void {
    addTagToNote(note.id, texto);
    setTexto('');
  }

  function alCambiar(valor: string): void {
    if (!valor.includes(',')) {
      setTexto(valor);
      return;
    }
    const partes = valor.split(',');
    const resto = partes.pop() ?? '';
    for (const parte of partes) {
      addTagToNote(note.id, parte);
    }
    setTexto(resto);
  }

  function alPulsarTecla(evento: KeyboardEvent<HTMLInputElement>): void {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      confirmar();
    }
  }

  return (
    <section aria-label="Etiquetas">
      <div className="flex flex-wrap items-center gap-2">
        {note.tags.map((tag) => (
          <span
            key={tag}
            className="flex items-center gap-1 rounded-full bg-superficie py-1 pl-3 pr-1 text-sm text-texto"
          >
            {tag}
            <button
              type="button"
              aria-label={`Quitar etiqueta ${tag}`}
              onClick={() => removeTagFromNote(note.id, tag)}
              className="flex h-6 w-6 items-center justify-center rounded-full text-suave"
            >
              ✕
            </button>
          </span>
        ))}
        <input
          type="text"
          value={texto}
          maxLength={MAX_TAG_LENGTH}
          enterKeyHint="done"
          autoComplete="off"
          autoCapitalize="none"
          placeholder="Nueva etiqueta"
          aria-label="Agregar etiqueta"
          onChange={(evento) => alCambiar(evento.target.value)}
          onKeyDown={alPulsarTecla}
          onBlur={confirmar}
          className="min-w-[8rem] flex-1 bg-transparent py-1 text-sm text-texto outline-none placeholder:text-suave"
        />
      </div>
      {sugerencias.length > 0 && (
        <div className="sin-scrollbar mt-2 flex gap-2 overflow-x-auto">
          {sugerencias.map((tag) => (
            <button
              key={tag}
              type="button"
              onMouseDown={(evento) => evento.preventDefault()}
              onClick={() => {
                addTagToNote(note.id, tag);
                setTexto('');
              }}
              className="shrink-0 rounded-full border border-borde px-3 py-1 text-xs text-suave"
            >
              + {tag}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
