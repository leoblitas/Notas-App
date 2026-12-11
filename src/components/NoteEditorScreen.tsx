import { useEffect, useRef, useState } from 'react';
import { useNote } from '../hooks/useNotes';
import { newId } from '../lib/ids';
import { plainTextToHtml } from '../lib/text';
import { loadBlocks, saveBlocks, updateNote } from '../services/notesService';
import type { Block } from '../types/note';
import ColorPicker from './ColorPicker';
import TagEditor from './TagEditor';

interface NoteEditorScreenProps {
  noteId: string;
  onClose: () => void;
  onDelete: () => void;
}

type TextBlock = Extract<Block, { type: 'text' }>;

function esBloqueTexto(bloque: Block): bloque is TextBlock {
  return bloque.type === 'text';
}

export default function NoteEditorScreen({ noteId, onClose, onDelete }: NoteEditorScreenProps) {
  const nota = useNote(noteId);
  const [cuerpo, setCuerpo] = useState('');
  const [cuerpoCargado, setCuerpoCargado] = useState(false);
  const bloquesRef = useRef<Block[]>([]);

  useEffect(() => {
    let cancelado = false;
    void loadBlocks(noteId).then((bloques) => {
      if (cancelado) {
        return;
      }
      bloquesRef.current = bloques;
      const primero = bloques.find(esBloqueTexto);
      setCuerpo(primero ? primero.content.text : '');
      setCuerpoCargado(true);
    });
    return () => {
      cancelado = true;
    };
  }, [noteId]);

  if (!nota) {
    return null;
  }

  function alCambiarCuerpo(valor: string): void {
    setCuerpo(valor);
    const actuales = bloquesRef.current;
    const indice = actuales.findIndex(esBloqueTexto);
    let siguientes: Block[];

    if (indice >= 0) {
      const objetivo = actuales[indice];
      if (objetivo.type !== 'text') {
        return;
      }
      const actualizado: Block = {
        ...objetivo,
        content: { ...objetivo.content, text: valor, html: plainTextToHtml(valor) },
      };
      siguientes = actuales.map((bloque, i) => (i === indice ? actualizado : bloque));
    } else {
      const nuevo: Block = {
        id: newId(),
        noteId,
        position: 0,
        type: 'text',
        content: {
          format: 'paragraph',
          html: plainTextToHtml(valor),
          text: valor,
          checked: false,
          align: 'left',
        },
        updatedAt: Date.now(),
      };
      siguientes = [nuevo, ...actuales];
    }

    bloquesRef.current = siguientes;
    saveBlocks(noteId, siguientes);
  }

  function confirmarEliminar(): void {
    if (window.confirm('¿Eliminar esta nota?')) {
      onDelete();
    }
  }

  return (
    <div className="flex h-full flex-col bg-fondo text-texto">
      <header className="flex shrink-0 items-center justify-between border-b border-borde px-2 pb-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <button
          type="button"
          aria-label="Volver a la lista"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full text-xl"
        >
          ←
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={nota.isPinned}
            onClick={() => updateNote(noteId, { isPinned: !nota.isPinned })}
            className={`rounded-full px-3 py-1.5 text-sm ${
              nota.isPinned ? 'bg-acento text-white' : 'bg-superficie text-texto'
            }`}
          >
            {nota.isPinned ? 'Anclada' : 'Anclar'}
          </button>
          <button
            type="button"
            onClick={confirmarEliminar}
            className="rounded-full bg-superficie px-3 py-1.5 text-sm text-texto"
          >
            Eliminar
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-4">
        <input
          type="text"
          value={nota.title}
          onChange={(evento) => updateNote(noteId, { title: evento.target.value })}
          placeholder="Título"
          aria-label="Título de la nota"
          enterKeyHint="next"
          className="w-full bg-transparent text-2xl font-semibold text-texto outline-none placeholder:text-suave"
        />

        <div className="mt-4">
          <ColorPicker value={nota.color} onChange={(color) => updateNote(noteId, { color })} />
        </div>

        <div className="mt-4">
          <TagEditor note={nota} />
        </div>

        <label className="mt-6 block text-xs font-semibold uppercase tracking-wide text-suave">
          Contenido
          <textarea
            value={cuerpo}
            readOnly={!cuerpoCargado}
            onChange={(evento) => alCambiarCuerpo(evento.target.value)}
            placeholder="Escribe tus apuntes aquí"
            className="mt-2 min-h-[40vh] w-full resize-none bg-transparent text-base font-normal normal-case tracking-normal text-texto outline-none placeholder:text-suave"
          />
        </label>
      </main>
    </div>
  );
}
