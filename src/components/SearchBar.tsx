interface SearchBarProps {
  value: string;
  onChange: (valor: string) => void;
}

export default function SearchBar({ value, onChange }: SearchBarProps) {
  return (
    <div className="relative mt-3">
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        value={value}
        onChange={(evento) => onChange(evento.target.value)}
        placeholder="Buscar en títulos, etiquetas, textos y tablas"
        aria-label="Buscar notas"
        className="w-full rounded-lg bg-superficie py-2 pl-3 pr-10 text-sm text-texto outline-none placeholder:text-suave"
      />
      {value !== '' && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => onChange('')}
          className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-suave"
        >
          ✕
        </button>
      )}
    </div>
  );
}
