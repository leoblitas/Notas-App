import { useState } from 'react';
import { resolverUriImagen } from '../lib/blocks';
import type { AccordionBlock } from '../lib/blocks';
import type { OriginalScanAccordionContent } from '../types/note';
import ImageViewerModal from './ImageViewerModal';

interface ScanAccordionBlockViewProps {
  bloque: AccordionBlock;
  onCambio: (id: string, contenido: OriginalScanAccordionContent, forzar: boolean) => void;
}

export default function ScanAccordionBlockView({ bloque, onCambio }: ScanAccordionBlockViewProps) {
  const [visor, setVisor] = useState<number | null>(null);
  const contenido = bloque.content;
  const total = contenido.imageUris.length;
  const pendiente = contenido.queueId !== undefined && contenido.queueId !== null;

  return (
    <section className="my-1 rounded-lg border border-borde bg-superficie">
      <button
        type="button"
        aria-expanded={!contenido.collapsed}
        onClick={() => onCambio(bloque.id, { ...contenido, collapsed: !contenido.collapsed }, true)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium text-texto"
      >
        <span>
          Fotos originales del cuaderno ({total})
          {pendiente && <span className="ml-2 rounded-full bg-acento px-2 py-0.5 text-xs text-white">Pendiente de IA</span>}
        </span>
        <span aria-hidden="true" className="text-suave">
          {contenido.collapsed ? '▸' : '▾'}
        </span>
      </button>
      {!contenido.collapsed && (
        <div className="flex flex-col gap-2 px-3 pb-3">
          {contenido.imageUris.map((uri, indice) => (
            <button
              key={`${uri}-${indice}`}
              type="button"
              aria-label={`Ver la página original ${indice + 1} a pantalla completa`}
              onClick={() => setVisor(indice)}
              className="block w-full"
            >
              <img
                src={resolverUriImagen(uri)}
                alt={`Página original ${indice + 1}`}
                loading="lazy"
                decoding="async"
                className="max-w-full rounded-md object-contain"
              />
            </button>
          ))}
          {total === 0 && <p className="text-sm text-suave">No hay fotos originales guardadas.</p>}
        </div>
      )}
      {visor !== null && contenido.imageUris[visor] !== undefined && (
        <ImageViewerModal
          src={resolverUriImagen(contenido.imageUris[visor])}
          alt={`Página original ${visor + 1}`}
          onClose={() => setVisor(null)}
        />
      )}
    </section>
  );
}
