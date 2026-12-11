import { useCallback, useMemo, useState } from 'react';
import { useFilteredNotes, useNotesView } from '../hooks/useNotes';
import { summarizeTags } from '../lib/tags';
import { createNote, getSearchIndex } from '../services/notesService';
import { deleteTagEverywhere } from '../services/tagsService';
import NoteCard from './NoteCard';
import SearchBar from './SearchBar';
import TagFilterBar from './TagFilterBar';

interface NoteListScreenProps {
  onOpenNote: (noteId: string) => void;
}

export default function NoteListScreen({ onOpenNote }: NoteListScreenProps) {
  const [consulta, setConsulta] = useState('');
  const [etiquetasElegidas, setEtiquetasElegidas] = useState<string[]>([]);
  const view = useNotesView();

  const resumenEtiquetas = useMemo(() => summarizeTags(view.notes), [view.notes]);
  const etiquetasActivas = useMemo(
    () => etiquetasElegidas.filter((tag) => resumenEtiquetas.some((resumen) => resumen.tag === tag)),
    [etiquetasElegidas, resumenEtiquetas],
  );
  const { pinned, recent, total } = useFilteredNotes(consulta, etiquetasActivas);
  const indice = getSearchIndex();

  const alternarEtiqueta = useCallback((tag: string) => {
    setEtiquetasElegidas((actuales) =>
      actuales.includes(tag) ? actuales.filter((existente) => existente !== tag) : [...actuales, tag],
    );
  }, []);

  const limpiarEtiquetas = useCallback(() => {
    setEtiquetasElegidas([]);
  }, []);

  const eliminarEtiqueta = useCallback((tag: string) => {
    if (window.confirm(`¿Quitar la etiqueta «${tag}» de todas las notas?`)) {
      deleteTagEverywhere(tag);
    }
  }, []);

  const crearNota = useCallback(async () => {
    try {
      const nota = await createNote();
      onOpenNote(nota.id);
    } catch (error) {
      console.error('No se pudo crear la nota', error);
      window.alert('No se pudo crear la nota. Revisa el almacenamiento del dispositivo.');
    }
  }, [onOpenNote]);

  const hayFiltros = consulta.trim() !== '' || etiquetasActivas.length > 0;

  return (
    <div className="flex h-full flex-col bg-fondo text-texto">
      <header className="shrink-0 border-b border-borde px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <h1 className="text-xl font-semibold">Apuntes</h1>
        <SearchBar value={consulta} onChange={setConsulta} />
      </header>

      <TagFilterBar
        tags={resumenEtiquetas}
        selected={etiquetasActivas}
        onToggle={alternarEtiqueta}
        onClear={limpiarEtiquetas}
        onDeleteTag={eliminarEtiqueta}
      />

      {view.error !== null && (
        <p role="alert" className="shrink-0 bg-superficie px-4 py-2 text-sm text-texto">
          {view.error}
        </p>
      )}

      {pinned.length > 0 && (
        <section
          aria-label="Notas ancladas"
          className="max-h-[38%] shrink-0 overflow-y-auto border-b border-borde px-4 pb-1 pt-3"
        >
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-suave">
            Notas ancladas
          </h2>
          {pinned.map((nota) => (
            <NoteCard
              key={nota.id}
              note={nota}
              preview={indice.getPreview(nota.id)}
              onOpen={onOpenNote}
            />
          ))}
        </section>
      )}

      <main className="flex-1 overflow-y-auto px-4 pb-24 pt-3">
        {recent.length > 0 && (
          <section aria-label="Notas recientes">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-suave">
              Recientes
            </h2>
            {recent.map((nota) => (
              <NoteCard
                key={nota.id}
                note={nota}
                preview={indice.getPreview(nota.id)}
                onOpen={onOpenNote}
              />
            ))}
          </section>
        )}

        {view.ready && view.notes.length === 0 && (
          <p className="mt-8 text-center text-sm text-suave">
            Todavía no hay notas. Toca + para crear la primera.
          </p>
        )}

        {view.ready && view.notes.length > 0 && total === 0 && hayFiltros && (
          <div className="mt-8 text-center text-sm text-suave">
            <p>No se encontraron notas con ese filtro.</p>
            <button
              type="button"
              onClick={() => {
                setConsulta('');
                setEtiquetasElegidas([]);
              }}
              className="mt-2 rounded-full border border-borde px-4 py-1 text-texto"
            >
              Quitar filtros
            </button>
          </div>
        )}
      </main>

      <button
        type="button"
        aria-label="Nueva nota"
        onClick={() => {
          void crearNota();
        }}
        className="fixed bottom-[max(env(safe-area-inset-bottom),1rem)] right-4 flex h-14 w-14 items-center justify-center rounded-full bg-acento text-3xl leading-none text-white shadow-lg"
      >
        +
      </button>
    </div>
  );
}
