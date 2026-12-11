import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import NoteEditorScreen from './components/NoteEditorScreen';
import NoteListScreen from './components/NoteListScreen';
import { deleteNote, finishEditing, flushPendingSaves, initNotes } from './services/notesService';

export default function App() {
  const [noteAbiertaId, setNoteAbiertaId] = useState<string | null>(null);
  const noteAbiertaRef = useRef<string | null>(null);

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

  useEffect(() => {
    void initNotes();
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
      if (noteAbiertaRef.current !== null) {
        cerrarEditor();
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
  }, [cerrarEditor]);

  return (
    <>
      <div className={noteAbiertaId === null ? 'h-full' : 'hidden'}>
        <NoteListScreen onOpenNote={abrirNota} />
      </div>
      {noteAbiertaId !== null && (
        <NoteEditorScreen
          key={noteAbiertaId}
          noteId={noteAbiertaId}
          onClose={cerrarEditor}
          onDelete={eliminarNotaAbierta}
        />
      )}
    </>
  );
}
