import { NOTE_COLORS } from '../lib/colors';

interface ColorPickerProps {
  value: string | null;
  onChange: (color: string | null) => void;
}

export default function ColorPicker({ value, onChange }: ColorPickerProps) {
  return (
    <div role="radiogroup" aria-label="Color de la nota" className="flex flex-wrap gap-2">
      {NOTE_COLORS.map((opcion) => {
        const activo = opcion.valor === value;
        return (
          <button
            key={opcion.nombre}
            type="button"
            role="radio"
            aria-checked={activo}
            aria-label={opcion.nombre}
            onClick={() => onChange(opcion.valor)}
            className={`flex h-8 w-8 items-center justify-center rounded-full border-2 ${
              activo ? 'border-texto' : 'border-borde'
            }`}
            style={{ backgroundColor: opcion.valor ?? 'transparent' }}
          >
            {opcion.valor === null && <span className="text-xs text-suave">∅</span>}
          </button>
        );
      })}
    </div>
  );
}
