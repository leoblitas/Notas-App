import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import type { PeticionFoco, TableBlock } from '../lib/blocks';
import { computeTableView } from '../lib/formulas';
import type { TableView } from '../lib/formulas';
import { etiquetaColumna, etiquetaRango } from '../lib/tableOps';
import type { Rango } from '../lib/tableOps';
import type { TableBlockContent } from '../types/note';

export interface CeldaActiva {
  fila: number;
  col: number;
}

interface TableBlockViewProps {
  bloque: TableBlock;
  celdaActiva: CeldaActiva | null;
  rango: Rango | null;
  modoRango: boolean;
  peticionFoco: PeticionFoco | null;
  onFocoAtendido: (token: number) => void;
  onFoco: (id: string, fila: number, col: number) => void;
  onDesenfoque: () => void;
  onCambio: (id: string, contenido: TableBlockContent, forzar: boolean) => void;
  onSiguienteCelda: () => void;
  onElegirFinRango: (id: string, fila: number, col: number) => void;
}

interface Arrastre {
  col: number;
  inicioX: number;
  anchoInicial: number;
}

const BORDE = '1px solid var(--color-borde)';
const ANCHO_NUMERACION = 28;
const ANCHO_MINIMO = 48;
const ANCHO_MAXIMO = 480;
const TINTE_RANGO =
  'linear-gradient(color-mix(in srgb, var(--color-acento) 28%, transparent), color-mix(in srgb, var(--color-acento) 28%, transparent))';
const FONDO_OSCURO_SOBRE_CLARO = '#18181b';

function calcularVista(contenido: TableBlockContent): TableView {
  try {
    return computeTableView(contenido);
  } catch (error) {
    console.error('No se pudo evaluar la tabla', error);
    return {
      display: contenido.cells.map((fila) => fila.map((celda) => celda.value)),
      spilled: contenido.cells.map((fila) => fila.map(() => false)),
    };
  }
}

export default function TableBlockView({
  bloque,
  celdaActiva,
  rango,
  modoRango,
  peticionFoco,
  onFocoAtendido,
  onFoco,
  onDesenfoque,
  onCambio,
  onSiguienteCelda,
  onElegirFinRango,
}: TableBlockViewProps) {
  const contenido = bloque.content;
  const contenedor = useRef<HTMLDivElement>(null);
  const arrastre = useRef<Arrastre | null>(null);
  const [anchoTemporal, setAnchoTemporal] = useState<{ col: number; ancho: number } | null>(null);
  const vista = useMemo(() => calcularVista(contenido), [contenido]);

  const anchos = contenido.colWidths.map((ancho, indice) =>
    anchoTemporal !== null && anchoTemporal.col === indice ? anchoTemporal.ancho : ancho,
  );
  const anchoTotal = anchos.reduce((suma, ancho) => suma + ancho, ANCHO_NUMERACION);

  useEffect(() => {
    if (!peticionFoco || peticionFoco.id !== bloque.id) {
      return;
    }
    const selector =
      peticionFoco.fila !== undefined && peticionFoco.col !== undefined
        ? `input[data-celda="${peticionFoco.fila},${peticionFoco.col}"]`
        : 'input[data-celda]';
    const campo = contenedor.current?.querySelector<HTMLInputElement>(selector);
    if (campo) {
      campo.focus();
      const final = campo.value.length;
      campo.setSelectionRange(final, final);
      campo.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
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

  function alPulsarTecla(evento: KeyboardEvent<HTMLInputElement>): void {
    if ((evento.key === 'Tab' && !evento.shiftKey) || evento.key === 'Enter') {
      evento.preventDefault();
      onSiguienteCelda();
    }
  }

  function iniciarArrastre(evento: PointerEvent<HTMLDivElement>, col: number): void {
    evento.preventDefault();
    evento.stopPropagation();
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrastre.current = {
      col,
      inicioX: evento.clientX,
      anchoInicial: contenido.colWidths[col],
    };
    setAnchoTemporal({ col, ancho: contenido.colWidths[col] });
  }

  function moverArrastre(evento: PointerEvent<HTMLDivElement>): void {
    const actual = arrastre.current;
    if (!actual) {
      return;
    }
    const ancho = Math.min(
      ANCHO_MAXIMO,
      Math.max(ANCHO_MINIMO, Math.round(actual.anchoInicial + evento.clientX - actual.inicioX)),
    );
    setAnchoTemporal({ col: actual.col, ancho });
  }

  function terminarArrastre(evento: PointerEvent<HTMLDivElement>): void {
    const actual = arrastre.current;
    arrastre.current = null;
    if (!actual) {
      return;
    }
    if (evento.currentTarget.hasPointerCapture(evento.pointerId)) {
      evento.currentTarget.releasePointerCapture(evento.pointerId);
    }
    const final = anchoTemporal;
    setAnchoTemporal(null);
    if (final !== null && final.ancho !== contenido.colWidths[actual.col]) {
      const colWidths = contenido.colWidths.map((ancho, indice) =>
        indice === actual.col ? final.ancho : ancho,
      );
      onCambio(bloque.id, { ...contenido, colWidths }, true);
    }
  }

  const textoActivo =
    celdaActiva !== null ? (contenido.cells[celdaActiva.fila]?.[celdaActiva.col]?.value ?? '') : '';
  const resultadoActivo =
    celdaActiva !== null && textoActivo.startsWith('=')
      ? (vista.display[celdaActiva.fila]?.[celdaActiva.col] ?? '')
      : null;

  return (
    <div ref={contenedor} className="py-1">
      {modoRango && (
        <p role="status" className="mb-1 rounded bg-superficie px-2 py-1 text-xs text-texto">
          Toca la celda donde termina el rango y luego pulsa Combinar.
        </p>
      )}
      {!modoRango && rango !== null && (
        <p role="status" className="mb-1 rounded bg-superficie px-2 py-1 text-xs text-texto">
          Rango {etiquetaRango(rango)} seleccionado. Pulsa Combinar para unirlo.
        </p>
      )}
      {resultadoActivo !== null && (
        <p
          className="mb-1 truncate rounded bg-superficie px-2 py-1 font-mono text-xs text-suave"
          aria-label="Resultado de la fórmula"
        >
          ƒ = {resultadoActivo}
        </p>
      )}

      <div className="sin-scrollbar overflow-x-auto">
        <table
          className="border-collapse text-texto"
          style={{ tableLayout: 'fixed', width: anchoTotal, fontSize: 'var(--tamano-base)' }}
        >
          <colgroup>
            <col style={{ width: ANCHO_NUMERACION }} />
            {anchos.map((ancho, indice) => (
              <col key={indice} style={{ width: ancho }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th aria-hidden="true" className="bg-superficie" />
              {anchos.map((_, indice) => (
                <th
                  key={indice}
                  scope="col"
                  className="relative select-none bg-superficie px-1 py-1 text-xs font-medium text-suave"
                  style={{ border: BORDE }}
                >
                  {etiquetaColumna(indice)}
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Cambiar ancho de la columna ${etiquetaColumna(indice)}`}
                    onPointerDown={(evento) => iniciarArrastre(evento, indice)}
                    onPointerMove={moverArrastre}
                    onPointerUp={terminarArrastre}
                    onPointerCancel={terminarArrastre}
                    onMouseDown={(evento) => evento.preventDefault()}
                    className="absolute right-0 top-0 z-10 flex h-full w-5 translate-x-1/2 cursor-col-resize touch-none items-center justify-center"
                  >
                    <span aria-hidden="true" className="h-4 w-1 rounded bg-suave" />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {contenido.cells.map((fila, indiceFila) => (
              <tr key={indiceFila}>
                <th
                  scope="row"
                  className="select-none bg-superficie text-center text-xs font-medium text-suave"
                  style={{ border: BORDE }}
                >
                  {indiceFila + 1}
                </th>
                {fila.map((celda, indiceCol) => {
                  if (celda.hidden) {
                    return null;
                  }
                  const activa =
                    celdaActiva !== null &&
                    celdaActiva.fila === indiceFila &&
                    celdaActiva.col === indiceCol;
                  const enRango =
                    rango !== null &&
                    indiceFila >= rango.r1 &&
                    indiceFila <= rango.r2 &&
                    indiceCol >= rango.c1 &&
                    indiceCol <= rango.c2;
                  const esFormula = celda.value.startsWith('=');
                  const derramada = vista.spilled[indiceFila]?.[indiceCol] === true;
                  const estiloCelda: CSSProperties = {
                    backgroundColor: celda.bgColor ?? undefined,
                    backgroundImage: enRango ? TINTE_RANGO : undefined,
                    borderTop: celda.borders.top ? BORDE : 'none',
                    borderRight: celda.borders.right ? BORDE : 'none',
                    borderBottom: celda.borders.bottom ? BORDE : 'none',
                    borderLeft: celda.borders.left ? BORDE : 'none',
                    boxShadow: activa ? 'inset 0 0 0 2px var(--color-acento)' : undefined,
                    padding: 0,
                    verticalAlign: 'top',
                    position: 'relative',
                  };
                  const colorTexto =
                    celda.textColor ?? (celda.bgColor !== null ? FONDO_OSCURO_SOBRE_CLARO : 'inherit');
                  return (
                    <td
                      key={indiceCol}
                      rowSpan={celda.rowSpan}
                      colSpan={celda.colSpan}
                      style={estiloCelda}
                    >
                      <input
                        type="text"
                        data-celda={`${indiceFila},${indiceCol}`}
                        value={
                          activa ? celda.value : (vista.display[indiceFila]?.[indiceCol] ?? celda.value)
                        }
                        aria-label={`Celda ${etiquetaColumna(indiceCol)}${indiceFila + 1}`}
                        autoComplete="off"
                        autoCapitalize="none"
                        enterKeyHint="next"
                        onFocus={() => onFoco(bloque.id, indiceFila, indiceCol)}
                        onBlur={onDesenfoque}
                        onKeyDown={alPulsarTecla}
                        onChange={(evento) => cambiarCelda(indiceFila, indiceCol, evento.target.value)}
                        className={`w-full bg-transparent px-1 py-0.5 outline-none ${
                          esFormula && activa ? 'font-mono' : ''
                        } ${derramada ? 'italic' : ''}`}
                        style={{
                          minHeight: `${Math.max(1, celda.rowSpan) * 1.875}rem`,
                          textAlign: celda.align,
                          color: colorTexto,
                        }}
                      />
                      {modoRango && (
                        <button
                          type="button"
                          aria-label={`Terminar el rango en ${etiquetaColumna(indiceCol)}${indiceFila + 1}`}
                          onClick={() => onElegirFinRango(bloque.id, indiceFila, indiceCol)}
                          onMouseDown={(evento) => evento.preventDefault()}
                          className="absolute inset-0 z-[5] h-full w-full bg-transparent"
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
