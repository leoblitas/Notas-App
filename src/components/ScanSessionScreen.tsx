import { useEffect, useRef, useState } from 'react';
import { registrarAtras } from '../lib/backStack';
import { resolverUriImagen } from '../lib/blocks';
import { leerGeminiApiKey } from '../lib/settings';
import { escanearNota } from '../services/aiQueueService';
import { capturarConCamara, elegirDeGaleria, eliminarImagen } from '../services/imageService';

interface ScanSessionScreenProps {
  noteId: string;
  onClose: () => void;
}

interface PaginaEscaneo {
  id: string;
  uri: string;
}

type Ocupacion = 'foto' | 'galeria' | 'ia' | null;

const MAX_PAGINAS = 20;

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
}

export default function ScanSessionScreen({ noteId, onClose }: ScanSessionScreenProps) {
  const [paginas, setPaginas] = useState<PaginaEscaneo[]>([]);
  const [ocupado, setOcupado] = useState<Ocupacion>(null);
  const [progreso, setProgreso] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const paginasRef = useRef<PaginaEscaneo[]>([]);
  const conservar = useRef(false);
  const contador = useRef(0);

  paginasRef.current = paginas;

  function nuevaPagina(uri: string): PaginaEscaneo {
    contador.current += 1;
    return { id: `pagina-${contador.current}`, uri };
  }

  function cerrar(): void {
    if (!conservar.current) {
      paginasRef.current.forEach((pagina) => {
        void eliminarImagen(pagina.uri);
      });
    }
    onClose();
  }

  const cerrarRef = useRef(cerrar);
  cerrarRef.current = cerrar;

  useEffect(
    () =>
      registrarAtras(() => {
        if (ocupado === null) {
          cerrarRef.current();
        }
      }),
    [ocupado],
  );

  async function tomarFoto(): Promise<void> {
    if (paginas.length >= MAX_PAGINAS) {
      setError(`El máximo es de ${MAX_PAGINAS} páginas por escaneo.`);
      return;
    }
    setError(null);
    setAviso(null);
    setOcupado('foto');
    try {
      const foto = await capturarConCamara();
      if (foto) {
        setPaginas((actuales) => [...actuales, nuevaPagina(foto.uri)]);
      }
    } catch (fallo) {
      setError(mensajeDeError(fallo));
    } finally {
      setOcupado(null);
    }
  }

  async function elegir(): Promise<void> {
    const disponibles = MAX_PAGINAS - paginas.length;
    if (disponibles <= 0) {
      setError(`El máximo es de ${MAX_PAGINAS} páginas por escaneo.`);
      return;
    }
    setError(null);
    setAviso(null);
    setOcupado('galeria');
    try {
      const elegidas = await elegirDeGaleria(disponibles);
      if (elegidas.length > 0) {
        setPaginas((actuales) => [...actuales, ...elegidas.map((foto) => nuevaPagina(foto.uri))]);
      }
    } catch (fallo) {
      setError(mensajeDeError(fallo));
    } finally {
      setOcupado(null);
    }
  }

  function mover(indice: number, direccion: -1 | 1): void {
    setPaginas((actuales) => {
      const destino = indice + direccion;
      if (destino < 0 || destino >= actuales.length) {
        return actuales;
      }
      const copia = [...actuales];
      [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
      return copia;
    });
  }

  function quitar(indice: number): void {
    const pagina = paginas[indice];
    if (!pagina) {
      return;
    }
    void eliminarImagen(pagina.uri);
    setPaginas((actuales) => actuales.filter((_, posicion) => posicion !== indice));
  }

  async function procesar(): Promise<void> {
    if (paginas.length === 0) {
      return;
    }
    setError(null);
    setAviso(null);

    if ((await leerGeminiApiKey()).trim() === '') {
      setError('Falta la API Key de Gemini. Guárdala en Ajustes antes de escanear.');
      return;
    }

    setOcupado('ia');
    setProgreso('Preparando…');
    conservar.current = true;
    try {
      const resultado = await escanearNota(
        noteId,
        paginas.map((pagina) => pagina.uri),
        setProgreso,
      );
      if (resultado === 'encolado') {
        setAviso('Sin conexión: las fotos quedaron guardadas y se transcribirán al volver internet.');
        window.setTimeout(onClose, 1400);
        return;
      }
      onClose();
    } catch (fallo) {
      conservar.current = false;
      setError(mensajeDeError(fallo));
      setOcupado(null);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-fondo text-texto">
      <header className="flex shrink-0 items-center gap-2 border-b border-borde px-2 pb-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <button
          type="button"
          aria-label="Cerrar el escaneo"
          disabled={ocupado !== null}
          onClick={cerrar}
          className="flex h-10 w-10 items-center justify-center rounded-full text-xl disabled:opacity-40"
        >
          ←
        </button>
        <h1 className="text-xl font-semibold">Escanear con IA</h1>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-4">
        <p className="text-sm text-suave">
          Fotografía o elige las páginas en orden. La IA las transcribirá, reconstruirá las tablas y
          sugerirá título y etiquetas. Las fotos originales quedarán en un acordeón dentro de la nota.
        </p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={ocupado !== null}
            onClick={() => {
              void tomarFoto();
            }}
            className="flex-1 rounded-full bg-acento px-4 py-3 text-sm text-white disabled:opacity-50"
          >
            📷 Tomar foto
          </button>
          <button
            type="button"
            disabled={ocupado !== null}
            onClick={() => {
              void elegir();
            }}
            className="flex-1 rounded-full border border-borde bg-superficie px-4 py-3 text-sm text-texto disabled:opacity-50"
          >
            🖼 Elegir de galería
          </button>
        </div>

        {paginas.length === 0 ? (
          <p className="mt-8 text-center text-sm text-suave">Todavía no hay páginas.</p>
        ) : (
          <ol className="mt-4 flex flex-col gap-2">
            {paginas.map((pagina, indice) => (
              <li
                key={pagina.id}
                className="flex items-center gap-3 rounded-lg border border-borde bg-superficie p-2"
              >
                <img
                  src={resolverUriImagen(pagina.uri)}
                  alt={`Vista previa de la página ${indice + 1}`}
                  loading="lazy"
                  decoding="async"
                  className="h-20 w-16 shrink-0 rounded object-cover"
                />
                <span className="flex-1 text-sm text-texto">Página {indice + 1}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Subir la página ${indice + 1}`}
                    disabled={ocupado !== null || indice === 0}
                    onClick={() => mover(indice, -1)}
                    className="h-10 w-10 rounded-full text-lg disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Bajar la página ${indice + 1}`}
                    disabled={ocupado !== null || indice === paginas.length - 1}
                    onClick={() => mover(indice, 1)}
                    className="h-10 w-10 rounded-full text-lg disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label={`Quitar la página ${indice + 1}`}
                    disabled={ocupado !== null}
                    onClick={() => quitar(indice)}
                    className="h-10 w-10 rounded-full text-sm text-suave disabled:opacity-30"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}

        {error !== null && (
          <p role="alert" className="mt-4 rounded-lg border border-borde bg-superficie p-3 text-sm text-texto">
            {error}
          </p>
        )}
        {aviso !== null && (
          <p role="status" className="mt-4 rounded-lg border border-borde bg-superficie p-3 text-sm text-texto">
            {aviso}
          </p>
        )}
      </main>

      <footer className="shrink-0 border-t border-borde px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3">
        <button
          type="button"
          disabled={ocupado !== null || paginas.length === 0}
          onClick={() => {
            void procesar();
          }}
          className="w-full rounded-full bg-acento px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
        >
          {ocupado === 'ia'
            ? progreso
            : `Procesar ${paginas.length} ${paginas.length === 1 ? 'página' : 'páginas'} con IA`}
        </button>
      </footer>
    </div>
  );
}
