import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import NoteEditorScreen from './components/NoteEditorScreen';
import NoteListScreen from './components/NoteListScreen';
import SettingsScreen from './components/SettingsScreen';
import ShareReceiveModal from './components/ShareReceiveModal';
import { iniciarAjustes } from './hooks/useSettings';
import { consumirAtras } from './lib/backStack';
import { iniciarColaIa } from './services/aiQueueService';
import { iniciarSyncDrive } from './services/driveSyncService';
import { registrarDisparadoresMedia } from './services/imageService';
import { escucharCompartidos } from './services/shareReceiverService';
import type { ContenidoCompartido } from './services/shareReceiverService';
import { deleteNote, finishEditing, flushPendingSaves, initNotes } from './services/notesService';

export default function App() {
  const [noteAbiertaId, setNoteAbiertaId] = useState<string | null>(null);
  const [ajustesAbiertos, setAjustesAbiertos] = useState(false);
  const [compartido, setCompartido] = useState<ContenidoCompartido | null>(null);
  const noteAbiertaRef = useRef<string | null>(null);
  const ajustesAbiertosRef = useRef(false);

  const abrirNota = useCallback((noteId: string) => {
    noteAbiertaRef.current = noteId;
    setNoteAbiertaId(noteId);
  }, []);

  const cerrarEditor = useCallback(() => {
    const noteId = noteAbiertaRef.current;
    if (noteId === null) {
      return;
    }
    noteAbiertaRef.current = null;
    setNoteAbiertaId(null);
    void finishEditing(noteId);
  }, []);

  const eliminarNotaAbierta = useCallback(() => {
    const noteId = noteAbiertaRef.current;
    if (noteId === null) {
      return;
    }
    noteAbiertaRef.current = null;
    setNoteAbiertaId(null);
    deleteNote(noteId);
  }, []);

  const abrirAjustes = useCallback(() => {
    ajustesAbiertosRef.current = true;
    setAjustesAbiertos(true);
  }, []);

  const cerrarAjustes = useCallback(() => {
    ajustesAbiertosRef.current = false;
    setAjustesAbiertos(false);
  }, []);

  useLayoutEffect(() => {
    iniciarAjustes();
  }, []);

  useEffect(() => {
    void initNotes();
  }, []);

  useEffect(() => registrarDisparadoresMedia(), []);

  useEffect(() => {
    void escucharCompartidos(setCompartido).catch((error: unknown) => {
      console.error('No se pudo activar la recepción de contenido compartido', error);
    });
  }, []);

  useEffect(() => {
    void initNotes()
      .then(() => iniciarSyncDrive())
      .catch((error: unknown) => {
        console.error('No se pudo iniciar la sincronización con Drive', error);
      });
  }, []);

  useEffect(() => {
    void iniciarColaIa().catch((error: unknown) => {
      console.error('No se pudo iniciar la cola de IA', error);
    });
  }, []);

  useEffect(() => {
    const guardar = (): void => {
      void flushPendingSaves();
    };
    const alCambiarVisibilidad = (): void => {
      if (document.visibilityState === 'hidden') {
        guardar();
      }
    };

    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    window.addEventListener('pagehide', guardar);

    const manejadores: PluginListenerHandle[] = [];
    let liberado = false;

    void CapacitorApp.addListener('pause', guardar).then((manejador) => {
      if (liberado) {
        void manejador.remove();
      } else {
        manejadores.push(manejador);
      }
    });

    void CapacitorApp.addListener('backButton', () => {
      if (consumirAtras()) {
        return;
      }
      if (noteAbiertaRef.current !== null) {
        cerrarEditor();
      } else if (ajustesAbiertosRef.current) {
        cerrarAjustes();
      } else {
        void CapacitorApp.exitApp();
      }
    }).then((manejador) => {
      if (liberado) {
        void manejador.remove();
      } else {
        manejadores.push(manejador);
      }
    });

    return () => {
      liberado = true;
      document.removeEventListener('visibilitychange', alCambiarVisibilidad);
      window.removeEventListener('pagehide', guardar);
      manejadores.forEach((manejador) => {
        void manejador.remove();
      });
    };
  }, [cerrarEditor, cerrarAjustes]);

  return (
    <>
      <div className={noteAbiertaId === null ? 'h-full' : 'hidden'}>
        <NoteListScreen onOpenNote={abrirNota} />
      </div>
      {noteAbiertaId === null && !ajustesAbiertos && (
        <button
          type="button"
          aria-label="Abrir ajustes"
          onClick={abrirAjustes}
          className="fixed right-3 top-[max(env(safe-area-inset-top),0.5rem)] z-20 flex h-10 w-10 items-center justify-center rounded-full bg-superficie text-xl text-texto"
        >
          ⚙
        </button>
      )}
      {noteAbiertaId !== null && (
        <NoteEditorScreen
          key={noteAbiertaId}
          noteId={noteAbiertaId}
          onClose={cerrarEditor}
          onDelete={eliminarNotaAbierta}
        />
      )}
      {ajustesAbiertos && <SettingsScreen onClose={cerrarAjustes} />}
      {compartido !== null && (
        <ShareReceiveModal
          contenido={compartido}
          onCerrar={() => setCompartido(null)}
          onTerminado={(noteId) => {
            setCompartido(null);
            cerrarAjustes();
            abrirNota(noteId);
          }}
        />
      )}
    </>
  );
}
