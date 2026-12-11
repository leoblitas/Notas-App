import { useEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { PeticionFoco, TableBlock } from '../lib/blocks';
import { computeTableDisplay } from '../lib/formulas';
import type { TableBlockContent } from '../types/note';

export interface CeldaActiva {
  fila: number;
  col: number;
}

interface TableBlockViewProps {
  bloque: TableBlock;
  celdaActiva: CeldaActiva | null;
  peticionFoco: PeticionFoco | null;
  onFocoAtendido: (token: number) => void;
  onFoco: (id: string, fila: number, col: number) => void;
  onDesenfoque: () => void;
  onCambio: (id: string, contenido: TableBlockContent, forzar: boolean) => void;
}

const BORDE = '1px solid var(--color-borde)';

function calcularVista(contenido: TableBlockContent): string[][] {
  try {
    return computeTableDisplay(contenido);
  } catch (error) {
    console.error('No se pudo evaluar la tabla', error);
    return contenido.cells.map((fila) => fila.map((celda) => celda.value));
  }
}

export default function TableBlockView({
  bloque,
  celdaActiva,
  peticionFoco,
  onFocoAtendido,
  onFoco,
  onDesenfoque,
  onCambio,
}: TableBlockViewProps) {
  const contenido = bloque.content;
  const contenedor = useRef<HTMLDivElement>(null);
  const vista = useMemo(() => calcularVista(contenido), [contenido]);
  const anchoTotal = contenido.colWidths.reduce((suma, ancho) => suma + ancho, 0);

  useEffect(() => {
    if (!peticionFoco || peticionFoco.id !== bloque.id) {
      return;
    }
    contenedor.current?.querySelector('input')?.focus();
    onFocoAtendido(peticionFoco.token);
  }, [peticionFoco, bloque.id, onFocoAtendido]);

  function cambiarCelda(fila: number, col: number, valor: string): void {
    const celdas = contenido.cells.map((filaActual, indiceFila) =>
      indiceFila === fila
        ? filaActual.map((celda, indiceCol) => (indiceCol === col ? { ...celda, value: valor } : celda))
        : filaActual,
    );
    onCambio(bloque.id, { ...contenido, cells: celdas }, false);
  }

  return (
    <div ref={contenedor} className="sin-scrollbar overflow-x-auto py-1">
      <table
        className="border-collapse text-texto"
        style={{ tableLayout: 'fixed', width: anchoTotal, fontSize: 'var(--tamano-base)' }}
      >
        <colgroup>
          {contenido.colWidths.map((ancho, indice) => (
            <col key={indice} style={{ width: ancho }} />
          ))}
        </colgroup>
        <tbody>
          {contenido.cells.map((fila, indiceFila) => (
            <tr key={indiceFila}>
              {fila.map((celda, indiceCol) => {
                if (celda.hidden) {
                  return null;
                }
                const activa =
                  celdaActiva !== null &&
                  celdaActiva.fila === indiceFila &&
                  celdaActiva.col === indiceCol;
                const estiloCelda: CSSProperties = {
                  backgroundColor: celda.bgColor ?? undefined,
                  borderTop: celda.borders.top ? BORDE : 'none',
                  borderRight: celda.borders.right ? BORDE : 'none',
                  borderBottom: celda.borders.bottom ? BORDE : 'none',
                  borderLeft: celda.borders.left ? BORDE : 'none',
                  boxShadow: activa ? 'inset 0 0 0 2px var(--color-acento)' : undefined,
                  padding: 0,
                  verticalAlign: 'top',
                };
                return (
                  <td
                    key={indiceCol}
                    rowSpan={celda.rowSpan}
                    colSpan={celda.colSpan}
                    style={estiloCelda}
                  >
                    <input
                      type="text"
                      value={activa ? celda.value : (vista[indiceFila]?.[indiceCol] ?? celda.value)}
                      aria-label={`Celda fila ${indiceFila + 1}, columna ${indiceCol + 1}`}
                      autoComplete="off"
                      autoCapitalize="none"
                      enterKeyHint="next"
                      onFocus={() => onFoco(bloque.id, indiceFila, indiceCol)}
                      onBlur={onDesenfoque}
                      onChange={(evento) => cambiarCelda(indiceFila, indiceCol, evento.target.value)}
                      className="min-h-[2.5rem] w-full bg-transparent px-2 py-1.5 outline-none"
                      style={{ textAlign: celda.align, color: celda.textColor ?? 'inherit' }}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
