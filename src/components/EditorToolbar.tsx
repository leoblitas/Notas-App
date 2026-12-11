import { useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { NOTE_COLORS } from '../lib/colors';
import type { CellBorderMode, HorizontalAlign } from '../types/note';

interface EditorToolbarProps {
  visible: boolean;
  desplazamientoTeclado: number;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  alineacion: HorizontalAlign;
  onInsertarTabla: (filas: number, columnas: number) => void;
  onCamara: () => void;
  onPegar: () => void;
  onDeshacer: () => void;
  onRehacer: () => void;
  onNegrita: () => void;
  onCursiva: () => void;
  onSubrayado: () => void;
  onColor: (color: string | null) => void;
  onAlinear: (alineacion: HorizontalAlign) => void;
  peticionSelectorTabla: number;
  contextoCelda: boolean;
  modoCombinar: ModoCombinar;
  onSiguienteCelda: () => void;
  onAgregarFila: () => void;
  onAgregarColumna: () => void;
  onColorFondo: (color: string | null) => void;
  onBordes: (modo: CellBorderMode) => void;
  onCombinar: () => void;
  onInsertarIgual: () => void;
}

export type ModoCombinar = 'seleccionar' | 'combinar' | 'descombinar';

type PanelAbierto = 'tabla' | 'color' | 'alineacion' | 'fondo' | 'bordes' | null;

const COLORES_FONDO_CELDA: ReadonlyArray<{ nombre: string; valor: string }> = [
  { nombre: 'Gris', valor: '#e5e7eb' },
  { nombre: 'Rojo claro', valor: '#fecaca' },
  { nombre: 'Naranja claro', valor: '#fed7aa' },
  { nombre: 'Amarillo claro', valor: '#fef08a' },
  { nombre: 'Verde claro', valor: '#bbf7d0' },
  { nombre: 'Turquesa claro', valor: '#99f6e4' },
  { nombre: 'Azul claro', valor: '#bfdbfe' },
  { nombre: 'Morado claro', valor: '#e9d5ff' },
  { nombre: 'Rosa claro', valor: '#fbcfe8' },
];

const OPCIONES_BORDES: ReadonlyArray<{ valor: CellBorderMode; nombre: string; icono: string }> = [
  { valor: 'all', nombre: 'Todos', icono: '▦' },
  { valor: 'outer', nombre: 'Exterior', icono: '▢' },
  { valor: 'bottom', nombre: 'Inferior', icono: '▁' },
  { valor: 'none', nombre: 'Sin bordes', icono: '◌' },
];

const MAX_FILAS_SELECTOR = 6;
const MAX_COLUMNAS_SELECTOR = 6;
const ANCHO_PANEL = 232;

const OPCIONES_ALINEACION: ReadonlyArray<{ valor: HorizontalAlign; nombre: string; icono: string }> = [
  { valor: 'left', nombre: 'Izquierda', icono: '⇤' },
  { valor: 'center', nombre: 'Centro', icono: '↔' },
  { valor: 'right', nombre: 'Derecha', icono: '⇥' },
];

interface BotonBarraProps {
  etiqueta: string;
  onPulsar: (evento: MouseEvent<HTMLButtonElement>) => void;
  activo?: boolean;
  deshabilitado?: boolean;
  children: ReactNode;
}

function BotonBarra({ etiqueta, onPulsar, activo = false, deshabilitado = false, children }: BotonBarraProps) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      aria-pressed={activo}
      disabled={deshabilitado}
      onClick={onPulsar}
      className={`flex h-10 min-w-[2.5rem] shrink-0 items-center justify-center whitespace-nowrap rounded-md px-2 text-base text-texto disabled:opacity-40 ${
        activo ? 'bg-acento text-white' : 'bg-transparent'
      }`}
    >
      {children}
    </button>
  );
}

export default function EditorToolbar({
  visible,
  desplazamientoTeclado,
  puedeDeshacer,
  puedeRehacer,
  alineacion,
  onInsertarTabla,
  onCamara,
  onPegar,
  onDeshacer,
  onRehacer,
  onNegrita,
  onCursiva,
  onSubrayado,
  onColor,
  onAlinear,
  peticionSelectorTabla,
  contextoCelda,
  modoCombinar,
  onSiguienteCelda,
  onAgregarFila,
  onAgregarColumna,
  onColorFondo,
  onBordes,
  onCombinar,
  onInsertarIgual,
}: EditorToolbarProps) {
  const [panel, setPanel] = useState<PanelAbierto>(null);
  const [izquierdaPanel, setIzquierdaPanel] = useState(8);
  const [seleccionTabla, setSeleccionTabla] = useState({ filas: 3, columnas: 3 });
  const envoltorio = useRef<HTMLDivElement>(null);
  const desplazable = useRef<HTMLDivElement>(null);
  const grupoCelda = useRef<HTMLDivElement>(null);
  const selectorAtendido = useRef(0);

  useEffect(() => {
    if (visible && peticionSelectorTabla > selectorAtendido.current) {
      selectorAtendido.current = peticionSelectorTabla;
      setIzquierdaPanel(8);
      setPanel('tabla');
    }
  }, [visible, peticionSelectorTabla]);

  useEffect(() => {
    const contenedor = desplazable.current;
    if (!visible || !contenedor) {
      return;
    }
    const destino = contextoCelda && grupoCelda.current ? grupoCelda.current.offsetLeft - 8 : 0;
    contenedor.scrollTo({ left: Math.max(0, destino), behavior: 'smooth' });
  }, [visible, contextoCelda]);

  useEffect(() => {
    if (!contextoCelda) {
      setPanel((actual) => (actual === 'fondo' || actual === 'bordes' ? null : actual));
    }
  }, [contextoCelda]);

  if (!visible) {
    return null;
  }

  function alternarPanel(nombre: Exclude<PanelAbierto, null>, evento: MouseEvent<HTMLButtonElement>): void {
    if (panel === nombre) {
      setPanel(null);
      return;
    }
    const caja = envoltorio.current?.getBoundingClientRect();
    const boton = evento.currentTarget.getBoundingClientRect();
    const ancho = caja?.width ?? window.innerWidth;
    const izquierda = boton.left - (caja?.left ?? 0);
    setIzquierdaPanel(Math.max(8, Math.min(izquierda, ancho - ANCHO_PANEL - 8)));
    setPanel(nombre);
  }

  function ejecutar(accion: () => void): void {
    setPanel(null);
    accion();
  }

  return (
    <div
      ref={envoltorio}
      role="toolbar"
      aria-label="Barra de formato"
      onMouseDown={(evento) => evento.preventDefault()}
      className="fixed inset-x-0 z-30 border-t border-borde bg-superficie"
      style={{
        bottom: desplazamientoTeclado,
        paddingBottom: desplazamientoTeclado === 0 ? 'env(safe-area-inset-bottom)' : 0,
      }}
    >
      {panel !== null && (
        <div
          className="absolute bottom-full mb-1 rounded-lg border border-borde bg-fondo p-2 shadow-lg"
          style={{ left: izquierdaPanel, width: ANCHO_PANEL }}
        >
          {panel === 'tabla' && (
            <div>
              <p className="mb-2 text-center text-sm text-texto">
                {seleccionTabla.filas} × {seleccionTabla.columnas}
              </p>
              <div
                className="grid gap-1"
                style={{ gridTemplateColumns: `repeat(${MAX_COLUMNAS_SELECTOR}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: MAX_FILAS_SELECTOR * MAX_COLUMNAS_SELECTOR }, (_, indice) => {
                  const fila = Math.floor(indice / MAX_COLUMNAS_SELECTOR) + 1;
                  const columna = (indice % MAX_COLUMNAS_SELECTOR) + 1;
                  const resaltada = fila <= seleccionTabla.filas && columna <= seleccionTabla.columnas;
                  return (
                    <button
                      key={indice}
                      type="button"
                      aria-label={`Tabla de ${fila} filas por ${columna} columnas`}
                      onPointerEnter={() => setSeleccionTabla({ filas: fila, columnas: columna })}
                      onClick={() => ejecutar(() => onInsertarTabla(fila, columna))}
                      className={`h-9 rounded border ${
                        resaltada ? 'border-acento bg-acento' : 'border-borde bg-superficie'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {panel === 'color' && (
            <div className="flex flex-wrap gap-2">
              {NOTE_COLORS.filter((opcion) => opcion.valor !== null).map((opcion) => (
                <button
                  key={opcion.nombre}
                  type="button"
                  aria-label={`Color de letra ${opcion.nombre}`}
                  onClick={() => ejecutar(() => onColor(opcion.valor))}
                  className="h-9 w-9 rounded-full border-2 border-borde"
                  style={{ backgroundColor: opcion.valor ?? 'transparent' }}
                />
              ))}
              <button
                type="button"
                aria-label="Quitar color de letra"
                onClick={() => ejecutar(() => onColor(null))}
                className="flex h-9 items-center rounded-full border-2 border-borde px-3 text-xs text-texto"
              >
                Automático
              </button>
            </div>
          )}

          {panel === 'fondo' && (
            <div className="flex flex-wrap gap-2">
              {COLORES_FONDO_CELDA.map((opcion) => (
                <button
                  key={opcion.valor}
                  type="button"
                  aria-label={`Fondo de celda ${opcion.nombre}`}
                  onClick={() => ejecutar(() => onColorFondo(opcion.valor))}
                  className="h-9 w-9 rounded-md border-2 border-borde"
                  style={{ backgroundColor: opcion.valor }}
                />
              ))}
              <button
                type="button"
                aria-label="Quitar fondo de celda"
                onClick={() => ejecutar(() => onColorFondo(null))}
                className="flex h-9 items-center rounded-md border-2 border-borde px-3 text-xs text-texto"
              >
                Sin fondo
              </button>
            </div>
          )}

          {panel === 'bordes' && (
            <div className="grid grid-cols-2 gap-2">
              {OPCIONES_BORDES.map((opcion) => (
                <button
                  key={opcion.valor}
                  type="button"
                  aria-label={`Bordes: ${opcion.nombre}`}
                  onClick={() => ejecutar(() => onBordes(opcion.valor))}
                  className="flex h-10 items-center justify-center gap-2 rounded-md bg-superficie text-sm text-texto"
                >
                  <span aria-hidden="true">{opcion.icono}</span>
                  {opcion.nombre}
                </button>
              ))}
            </div>
          )}

          {panel === 'alineacion' && (
            <div className="flex gap-2">
              {OPCIONES_ALINEACION.map((opcion) => (
                <button
                  key={opcion.valor}
                  type="button"
                  aria-label={`Alinear a la ${opcion.nombre.toLowerCase()}`}
                  aria-pressed={alineacion === opcion.valor}
                  onClick={() => ejecutar(() => onAlinear(opcion.valor))}
                  className={`flex h-10 flex-1 flex-col items-center justify-center rounded-md text-xs ${
                    alineacion === opcion.valor ? 'bg-acento text-white' : 'bg-superficie text-texto'
                  }`}
                >
                  <span aria-hidden="true" className="text-base leading-none">
                    {opcion.icono}
                  </span>
                  {opcion.nombre}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        ref={desplazable}
        className="sin-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto px-2 py-1"
      >
        <BotonBarra
          etiqueta="Insertar tabla"
          activo={panel === 'tabla'}
          onPulsar={(evento) => alternarPanel('tabla', evento)}
        >
          N×M
        </BotonBarra>
        <BotonBarra etiqueta="Cámara directa" onPulsar={() => ejecutar(onCamara)}>
          📷
        </BotonBarra>
        <BotonBarra etiqueta="Pegar desde el portapapeles" onPulsar={() => ejecutar(onPegar)}>
          📋
        </BotonBarra>
        <BotonBarra etiqueta="Deshacer" deshabilitado={!puedeDeshacer} onPulsar={() => ejecutar(onDeshacer)}>
          ↶
        </BotonBarra>
        <BotonBarra etiqueta="Rehacer" deshabilitado={!puedeRehacer} onPulsar={() => ejecutar(onRehacer)}>
          ↷
        </BotonBarra>
        <BotonBarra etiqueta="Negrita" onPulsar={() => ejecutar(onNegrita)}>
          <span className="font-bold">B</span>
        </BotonBarra>
        <BotonBarra etiqueta="Cursiva" onPulsar={() => ejecutar(onCursiva)}>
          <span className="italic">I</span>
        </BotonBarra>
        <BotonBarra etiqueta="Subrayado" onPulsar={() => ejecutar(onSubrayado)}>
          <span className="underline">U</span>
        </BotonBarra>
        <BotonBarra
          etiqueta="Color de letra"
          activo={panel === 'color'}
          onPulsar={(evento) => alternarPanel('color', evento)}
        >
          <span className="font-bold underline decoration-[3px] decoration-acento">A</span>
        </BotonBarra>
        <BotonBarra
          etiqueta="Alineación horizontal"
          activo={panel === 'alineacion'}
          onPulsar={(evento) => alternarPanel('alineacion', evento)}
        >
          ≡
        </BotonBarra>
        {contextoCelda && (
          <div ref={grupoCelda} className="flex shrink-0 flex-nowrap items-center gap-1 border-l border-borde pl-2">
            <BotonBarra etiqueta="Siguiente celda" onPulsar={() => ejecutar(onSiguienteCelda)}>
              ⇥
            </BotonBarra>
            <BotonBarra etiqueta="Agregar fila abajo" onPulsar={() => ejecutar(onAgregarFila)}>
              +Fila
            </BotonBarra>
            <BotonBarra etiqueta="Agregar columna a la derecha" onPulsar={() => ejecutar(onAgregarColumna)}>
              +Col
            </BotonBarra>
            <BotonBarra
              etiqueta="Color de fondo de celda"
              activo={panel === 'fondo'}
              onPulsar={(evento) => alternarPanel('fondo', evento)}
            >
              ◧
            </BotonBarra>
            <BotonBarra
              etiqueta="Bordes de celda"
              activo={panel === 'bordes'}
              onPulsar={(evento) => alternarPanel('bordes', evento)}
            >
              ▦
            </BotonBarra>
            <BotonBarra
              etiqueta={
                modoCombinar === 'descombinar'
                  ? 'Descombinar celdas'
                  : modoCombinar === 'combinar'
                    ? 'Combinar celdas seleccionadas'
                    : 'Combinar celdas: elegir rango'
              }
              activo={modoCombinar === 'combinar'}
              onPulsar={() => ejecutar(onCombinar)}
            >
              {modoCombinar === 'descombinar' ? '⧉ Descomb.' : '⧉ Combinar'}
            </BotonBarra>
            <BotonBarra etiqueta="Insertar signo igual para fórmula" onPulsar={() => ejecutar(onInsertarIgual)}>
              =
            </BotonBarra>
          </div>
        )}
      </div>
    </div>
  );
}
