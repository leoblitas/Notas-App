import { resolverUriImagen } from '../lib/blocks';
import type { ImageBlock } from '../lib/blocks';
import type { ImageBlockContent } from '../types/note';

interface ImageBlockViewProps {
  bloque: ImageBlock;
  onFoco: (id: string) => void;
  onDesenfoque: () => void;
  onCambio: (id: string, contenido: ImageBlockContent, forzar: boolean) => void;
}

export default function ImageBlockView({ bloque, onFoco, onDesenfoque, onCambio }: ImageBlockViewProps) {
  const contenido = bloque.content;
  const relacion = contenido.width > 0 && contenido.height > 0 ? contenido.width / contenido.height : undefined;

  return (
    <figure className="py-1">
      <img
        src={resolverUriImagen(contenido.uri)}
        alt={contenido.caption !== '' ? contenido.caption : 'Imagen de la nota'}
        loading="lazy"
        decoding="async"
        className="mx-auto block max-h-[70vh] max-w-full rounded-lg bg-superficie object-contain"
        style={relacion === undefined ? undefined : { aspectRatio: String(relacion) }}
      />
      <figcaption className="mt-1">
        <input
          type="text"
          value={contenido.caption}
          placeholder="Pie de foto (opcional)"
          aria-label="Pie de foto"
          enterKeyHint="done"
          onFocus={() => onFoco(bloque.id)}
          onBlur={onDesenfoque}
          onChange={(evento) => onCambio(bloque.id, { ...contenido, caption: evento.target.value }, false)}
          className="w-full bg-transparent text-center text-sm text-suave outline-none placeholder:text-suave"
        />
      </figcaption>
    </figure>
  );
}
