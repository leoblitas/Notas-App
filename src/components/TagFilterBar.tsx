import { useRef } from 'react';
import type { TagSummary } from '../lib/tags';

interface TagFilterBarProps {
  tags: TagSummary[];
  selected: string[];
  onToggle: (tag: string) => void;
  onClear: () => void;
  onDeleteTag: (tag: string) => void;
}

interface TagChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}

const LONG_PRESS_MS = 600;

function TagChip({ label, selected, onPress, onLongPress }: TagChipProps) {
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const largaPulsacion = useRef(false);

  function iniciar(): void {
    largaPulsacion.current = false;
    if (!onLongPress) {
      return;
    }
    temporizador.current = setTimeout(() => {
      largaPulsacion.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  }

  function cancelar(): void {
    if (temporizador.current !== null) {
      clearTimeout(temporizador.current);
      temporizador.current = null;
    }
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      onPointerDown={iniciar}
      onPointerUp={cancelar}
      onPointerLeave={cancelar}
      onPointerCancel={cancelar}
      onContextMenu={(evento) => evento.preventDefault()}
      onClick={() => {
        if (largaPulsacion.current) {
          largaPulsacion.current = false;
          return;
        }
        onPress();
      }}
      className={`shrink-0 select-none rounded-full border px-3 py-1 text-sm ${
        selected ? 'border-acento bg-acento text-white' : 'border-borde bg-superficie text-texto'
      }`}
    >
      {label}
    </button>
  );
}

export default function TagFilterBar({
  tags,
  selected,
  onToggle,
  onClear,
  onDeleteTag,
}: TagFilterBarProps) {
  if (tags.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Filtro por etiquetas"
      className="sin-scrollbar flex shrink-0 gap-2 overflow-x-auto border-b border-borde px-4 py-2"
    >
      <TagChip label="Todas" selected={selected.length === 0} onPress={onClear} />
      {tags.map(({ tag, count }) => (
        <TagChip
          key={tag}
          label={`${tag} · ${count}`}
          selected={selected.includes(tag)}
          onPress={() => onToggle(tag)}
          onLongPress={() => onDeleteTag(tag)}
        />
      ))}
    </nav>
  );
}
