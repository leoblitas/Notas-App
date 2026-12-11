import type { Note } from './types/note';

const notasRecientes: Note[] = [];
const notasAnancladas: Note[] = notasRecientes.filter((nota) => nota.isPinned);

export default function App() {
  return (
    <div className="flex h-full flex-col bg-fondo text-texto">
      <header className="border-b border-borde px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <h1 className="text-xl font-semibold">Apuntes</h1>
        <input
          type="search"
          placeholder="Buscar en todas las notas"
          className="mt-3 w-full rounded-lg bg-superficie px-3 py-2 text-sm outline-none"
        />
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-4">
        <section aria-label="Notas ancladas" className="mb-6">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-suave">
            Notas ancladas
          </h2>
          {notasAnancladas.length === 0 && (
            <p className="text-sm text-suave">No hay notas ancladas.</p>
          )}
        </section>

        <section aria-label="Notas recientes">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-suave">
            Recientes
          </h2>
          {notasRecientes.length === 0 && (
            <p className="text-sm text-suave">Todavía no hay notas.</p>
          )}
        </section>
      </main>

      <button
        type="button"
        aria-label="Nueva nota"
        className="fixed bottom-[max(env(safe-area-inset-bottom),1rem)] right-4 flex h-14 w-14 items-center justify-center rounded-full bg-acento text-2xl text-white shadow-lg"
      >
        +
      </button>
    </div>
  );
}
