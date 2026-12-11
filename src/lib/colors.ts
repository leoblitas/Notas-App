export interface NoteColorOption {
  nombre: string;
  valor: string | null;
}

export const NOTE_COLORS: NoteColorOption[] = [
  { nombre: 'Sin color', valor: null },
  { nombre: 'Rojo', valor: '#ef4444' },
  { nombre: 'Naranja', valor: '#f97316' },
  { nombre: 'Amarillo', valor: '#eab308' },
  { nombre: 'Verde', valor: '#22c55e' },
  { nombre: 'Turquesa', valor: '#14b8a6' },
  { nombre: 'Azul', valor: '#3b82f6' },
  { nombre: 'Morado', valor: '#a855f7' },
  { nombre: 'Rosa', valor: '#ec4899' },
];
