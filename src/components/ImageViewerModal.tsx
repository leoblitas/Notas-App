import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { registrarAtras } from '../lib/backStack';

interface ImageViewerModalProps {
  src: string;
  alt: string;
  onClose: () => void;
}

interface Transformacion {
  escala: number;
  x: number;
  y: number;
}

interface InicioPinza {
  distancia: number;
  escala: number;
  centroX: number;
  centroY: number;
  x: number;
  y: number;
}

interface InicioArrastre {
  puntoX: number;
  puntoY: number;
  x: number;
  y: number;
}

const ESCALA_MAXIMA = 6;
const ESCALA_DOBLE_TOQUE = 2.5;
const TIEMPO_DOBLE_TOQUE_MS = 300;
const DISTANCIA_DOBLE_TOQUE = 40;
const MOVIMIENTO_MAXIMO_TOQUE = 10;

function limitar(valor: number, minimo: number, maximo: number): number {
  return Math.min(maximo, Math.max(minimo, valor));
}

export default function ImageViewerModal({ src, alt, onClose }: ImageViewerModalProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  const punteros = useRef(new Map<number, { x: number; y: number }>());
  const pinza = useRef<InicioPinza | null>(null);
  const arrastre = useRef<InicioArrastre | null>(null);
  const toque = useRef<{ instante: number; x: number; y: number; inicioX: number; inicioY: number } | null>(null);
  const ultimoToque = useRef<{ instante: number; x: number; y: number } | null>(null);
  const actual = useRef<Transformacion>({ escala: 1, x: 0, y: 0 });
  const [transformacion, setTransformacion] = useState<Transformacion>({ escala: 1, x: 0, y: 0 });

  useEffect(() => registrarAtras(onClose), [onClose]);

  function medidas(): { ancho: number; alto: number; izquierda: number; arriba: number } {
    const caja = contenedor.current?.getBoundingClientRect();
    return {
      ancho: caja?.width ?? window.innerWidth,
      alto: caja?.height ?? window.innerHeight,
      izquierda: caja?.left ?? 0,
      arriba: caja?.top ?? 0,
    };
  }

  function aplicar(escala: number, x: number, y: number): void {
    const { ancho, alto } = medidas();
    const siguiente: Transformacion =
      escala <= 1
        ? { escala: 1, x: 0, y: 0 }
        : {
            escala,
            x: limitar(x, ancho - ancho * escala, 0),
            y: limitar(y, alto - alto * escala, 0),
          };
    actual.current = siguiente;
    setTransformacion(siguiente);
  }

  function alBajar(evento: PointerEvent<HTMLDivElement>): void {
    evento.currentTarget.setPointerCapture(evento.pointerId);
    const { izquierda, arriba } = medidas();
    const x = evento.clientX - izquierda;
    const y = evento.clientY - arriba;
    punteros.current.set(evento.pointerId, { x, y });

    if (punteros.current.size === 2) {
      const [a, b] = Array.from(punteros.current.values());
      pinza.current = {
        distancia: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        escala: actual.current.escala,
        centroX: (a.x + b.x) / 2,
        centroY: (a.y + b.y) / 2,
        x: actual.current.x,
        y: actual.current.y,
      };
      arrastre.current = null;
      toque.current = null;
      return;
    }

    arrastre.current = { puntoX: x, puntoY: y, x: actual.current.x, y: actual.current.y };
    toque.current = { instante: Date.now(), x, y, inicioX: x, inicioY: y };
  }

  function alMover(evento: PointerEvent<HTMLDivElement>): void {
    if (!punteros.current.has(evento.pointerId)) {
      return;
    }
    const { izquierda, arriba } = medidas();
    const x = evento.clientX - izquierda;
    const y = evento.clientY - arriba;
    punteros.current.set(evento.pointerId, { x, y });

    const inicio = pinza.current;
    if (punteros.current.size >= 2 && inicio) {
      const [a, b] = Array.from(punteros.current.values());
      const distancia = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const escala = limitar((inicio.escala * distancia) / inicio.distancia, 1, ESCALA_MAXIMA);
      const centroX = (a.x + b.x) / 2;
      const centroY = (a.y + b.y) / 2;
      const contenidoX = (inicio.centroX - inicio.x) / inicio.escala;
      const contenidoY = (inicio.centroY - inicio.y) / inicio.escala;
      aplicar(escala, centroX - contenidoX * escala, centroY - contenidoY * escala);
      return;
    }

    const base = arrastre.current;
    if (base && actual.current.escala > 1) {
      aplicar(actual.current.escala, base.x + (x - base.puntoX), base.y + (y - base.puntoY));
    }
    const pulsacion = toque.current;
    if (
      pulsacion &&
      Math.hypot(x - pulsacion.inicioX, y - pulsacion.inicioY) > MOVIMIENTO_MAXIMO_TOQUE
    ) {
      toque.current = null;
    }
  }

  function alSoltar(evento: PointerEvent<HTMLDivElement>): void {
    const punto = punteros.current.get(evento.pointerId);
    punteros.current.delete(evento.pointerId);

    if (pinza.current && punteros.current.size < 2) {
      pinza.current = null;
      const restante = Array.from(punteros.current.values())[0];
      arrastre.current = restante
        ? { puntoX: restante.x, puntoY: restante.y, x: actual.current.x, y: actual.current.y }
        : null;
      toque.current = null;
      return;
    }

    const pulsacion = toque.current;
    toque.current = null;
    if (!pulsacion || !punto || evento.type === 'pointercancel') {
      return;
    }
    if (Date.now() - pulsacion.instante > TIEMPO_DOBLE_TOQUE_MS) {
      ultimoToque.current = null;
      return;
    }

    const previo = ultimoToque.current;
    if (
      previo &&
      pulsacion.instante - previo.instante < TIEMPO_DOBLE_TOQUE_MS &&
      Math.hypot(pulsacion.x - previo.x, pulsacion.y - previo.y) < DISTANCIA_DOBLE_TOQUE
    ) {
      ultimoToque.current = null;
      if (actual.current.escala > 1) {
        aplicar(1, 0, 0);
      } else {
        const contenidoX = pulsacion.x - actual.current.x;
        const contenidoY = pulsacion.y - actual.current.y;
        aplicar(
          ESCALA_DOBLE_TOQUE,
          pulsacion.x - contenidoX * ESCALA_DOBLE_TOQUE,
          pulsacion.y - contenidoY * ESCALA_DOBLE_TOQUE,
        );
      }
      return;
    }
    ultimoToque.current = { instante: pulsacion.instante, x: pulsacion.x, y: pulsacion.y };
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Visor de imagen"
      className="fixed inset-0 z-50 bg-black"
    >
      <div
        ref={contenedor}
        onPointerDown={alBajar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        className="absolute inset-0 touch-none select-none overflow-hidden"
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          decoding="async"
          className="pointer-events-none h-full w-full object-contain"
          style={{
            transformOrigin: '0 0',
            transform: `translate(${transformacion.x}px, ${transformacion.y}px) scale(${transformacion.escala})`,
            willChange: 'transform',
          }}
        />
      </div>
      <button
        type="button"
        aria-label="Cerrar visor"
        onClick={onClose}
        className="absolute right-3 top-[max(env(safe-area-inset-top),0.75rem)] flex h-11 w-11 items-center justify-center rounded-full bg-black text-xl text-white"
        style={{ border: '1px solid rgba(255,255,255,0.4)' }}
      >
        ✕
      </button>
      <p className="pointer-events-none absolute inset-x-0 bottom-[max(env(safe-area-inset-bottom),0.75rem)] text-center text-xs text-white">
        Pellizca para ampliar · toca dos veces para acercar
      </p>
    </div>
  );
}
