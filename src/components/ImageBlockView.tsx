import { useState } from 'react';
import { resolverUriImagen } from '../lib/blocks';
import type { ImageBlock } from '../lib/blocks';
import type { ImageBlockContent } from '../types/note';
import ImageViewerModal from './ImageViewerModal';

interface ImageBlockViewProps {
  bloque: ImageBlock;
  onFoco: (id: string) => void;
  onDesenfoque: () => void;
  onCambio: (id: string, contenido: ImageBlockContent, forzar: boolean) => void;
}

export default function ImageBlockView({ bloque, onFoco, onDesenfoque, onCambio }: ImageBlockViewProps) {
  const [visorAbierto, setVisorAbierto] = useState(false);
  const contenido = bloque.content;
  const direccion = resolverUriImagen(contenido.uri);
  const descripcion = contenido.caption !== '' ? contenido.caption : 'Imagen de la nota';
  const relacion = contenido.width > 0 && contenido.height > 0 ? contenido.width / contenido.height : undefined;

  return (
    <figure className="py-1">
      <button
        type="button"
        aria-label="Ver imagen a pantalla completa"
        onClick={() => setVisorAbierto(true)}
        className="block w-full"
      >
        <img
          src={direccion}
          alt={descripcion}
          width={contenido.width > 0 ? contenido.width : undefined}
          height={contenido.height > 0 ? contenido.height : undefined}
          loading="lazy"
          decoding="async"
          className="mx-auto block max-h-[70vh] max-w-full rounded-lg bg-superficie object-contain"
          style={relacion === undefined ? undefined : { aspectRatio: String(relacion), height: 'auto' }}
        />
      </button>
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
      {visorAbierto && (
        <ImageViewerModal
          src={direccion}
          alt={descripcion}
          onClose={() => setVisorAbierto(false)}
        />
      )}
    </figure>
  );
}
