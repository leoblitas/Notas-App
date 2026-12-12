import { useEffect, useMemo, useRef, useState } from 'react';
import { useNotesView } from '../hooks/useNotes';
import { registrarAtras } from '../lib/backStack';
import { importarCompartido } from '../services/shareReceiverService';
import type { ContenidoCompartido, DestinoCompartido } from '../services/shareReceiverService';

interface ShareReceiveModalProps {
  contenido: ContenidoCompartido;
  onCerrar: () => void;
  onTerminado: (noteId: string) => void;
}

function resumen(contenido: ContenidoCompartido): string {
  const partes: string[] = [];
  if (contenido.texto.trim() !== '') {
    const vista = contenido.texto.trim().replace(/\s+/g, ' ');
    partes.push(`Texto: «${vista.length > 90 ? `${vista.slice(0, 90)}…` : vista}»`);
  }
  if (contenido.imagenes.length > 0) {
    partes.push(
      contenido.imagenes.length === 1 ? '1 imagen' : `${contenido.imagenes.length} imágenes`,
    );
  }
  return partes.join(' · ');
}

export default function ShareReceiveModal({ contenido, onCerrar, onTerminado }: ShareReceiveModalProps) {
  const { notes } = useNotesView();
  const [consulta, setConsulta] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const procesandoRef = useRef(false);
  const cerrarRef = useRef(onCerrar);
  cerrarRef.current = onCerrar;
  procesandoRef.current = procesando;

  useEffect(
    () =>
      registrarAtras(() => {
        if (!procesandoRef.current) {
          cerrarRef.current();
        }
      }),
    [],
  );

  const visibles = useMemo(() => {
    const texto = consulta.trim().toLowerCase();
    const filtradas =
      texto === ''
        ? notes
        : notes.filter(
            (nota) =>
              nota.title.toLowerCase().includes(texto) ||
              nota.tags.some((etiqueta) => etiqueta.toLowerCase().includes(texto)),
          );
    return filtradas.slice(0, 30);
  }, [notes, consulta]);

  async function guardar(destino: DestinoCompartido): Promise<void> {
    if (procesando) {
      return;
    }
    setProcesando(true);
    setError(null);
    try {
      const noteId = await importarCompartido(contenido, destino);
      onTerminado(noteId);
    } catch (fallo) {
      console.error('No se pudo guardar el contenido compartido', fallo);
      setError(fallo instanceof Error ? fallo.message : 'No se pudo guardar el contenido.');
      setProcesando(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Contenido recibido"
      className="fixed inset-0 z-50 flex items-end bg-black/60 sm:items-center sm:justify-center"
    >
      <div className="flex max-h-[85vh] w-full flex-col rounded-t-2xl border border-borde bg-fondo text-texto sm:max-w-md sm:rounded-2xl">
        <div className="shrink-0 border-b border-borde px-4 pb-3 pt-4">
          <h2 className="text-lg font-semibold">Guardar en Apuntes</h2>
          <p className="mt-1 break-words text-sm text-suave">{resumen(contenido)}</p>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          <button
            type="button"
            disabled={procesando}
            onClick={() => {
              void guardar({ tipo: 'nueva' });
            }}
            className="w-full rounded-full bg-acento px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
          >
            {procesando ? 'Guardando…' : 'Crear una nota nueva'}
          </button>

          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-suave">
            O anexar a una nota existente
          </p>
          <input
            type="search"
            value={consulta}
            onChange={(evento) => setConsulta(evento.target.value)}
            placeholder="Buscar por título o etiqueta"
            aria-label="Buscar nota de destino"
            disabled={procesando}
            className="w-full rounded-lg border border-borde bg-superficie px-3 py-2 text-texto outline-none placeholder:text-suave"
          />
          <ul className="mt-2 flex flex-col gap-1">
            {visibles.map((nota) => (
              <li key={nota.id}>
                <button
                  type="button"
                  disabled={procesando}
                  onClick={() => {
                    void guardar({ tipo: 'existente', noteId: nota.id });
                  }}
                  className="w-full truncate rounded-lg border border-borde bg-superficie px-3 py-2 text-left text-sm text-texto disabled:opacity-50"
                >
                  {nota.title.trim() !== '' ? nota.title : 'Nota sin título'}
                </button>
              </li>
            ))}
            {visibles.length === 0 && (
              <li className="px-1 py-2 text-sm text-suave">No hay notas que coincidan.</li>
            )}
          </ul>

          {error !== null && (
            <p role="alert" className="mt-3 rounded-lg border border-borde bg-superficie p-3 text-sm">
              {error}
            </p>
          )}
        </div>

        <div className="shrink-0 border-t border-borde px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3">
          <button
            type="button"
            disabled={procesando}
            onClick={onCerrar}
            className="w-full rounded-full border border-borde px-4 py-2 text-sm text-texto disabled:opacity-50"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
