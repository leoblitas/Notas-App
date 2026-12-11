import { resolverUriImagen } from '../lib/blocks';
import type { AccordionBlock } from '../lib/blocks';
import type { OriginalScanAccordionContent } from '../types/note';

interface ScanAccordionBlockViewProps {
  bloque: AccordionBlock;
  onCambio: (id: string, contenido: OriginalScanAccordionContent, forzar: boolean) => void;
}

export default function ScanAccordionBlockView({ bloque, onCambio }: ScanAccordionBlockViewProps) {
  const contenido = bloque.content;
  const total = contenido.imageUris.length;

  return (
    <section className="my-1 rounded-lg border border-borde bg-superficie">
      <button
        type="button"
        aria-expanded={!contenido.collapsed}
        onClick={() => onCambio(bloque.id, { ...contenido, collapsed: !contenido.collapsed }, true)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium text-texto"
      >
        <span>
          Fotos originales del cuaderno ({total})
        </span>
        <span aria-hidden="true" className="text-suave">
          {contenido.collapsed ? '▸' : '▾'}
        </span>
      </button>
      {!contenido.collapsed && (
        <div className="flex flex-col gap-2 px-3 pb-3">
          {contenido.imageUris.map((uri, indice) => (
            <img
              key={`${uri}-${indice}`}
              src={resolverUriImagen(uri)}
              alt={`Página original ${indice + 1}`}
              loading="lazy"
              decoding="async"
              className="max-w-full rounded-md object-contain"
            />
          ))}
          {total === 0 && <p className="text-sm text-suave">No hay fotos originales guardadas.</p>}
        </div>
      )}
    </section>
  );
}
