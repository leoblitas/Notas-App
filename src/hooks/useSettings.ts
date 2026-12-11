import { useSyncExternalStore } from 'react';
import {
  AJUSTES_POR_DEFECTO,
  aplicarAjustes,
  cargarAjustes,
  guardarAjustes,
  leerAjustesSincrono,
} from '../lib/settings';
import type { Ajustes } from '../lib/settings';

let ajustesActuales: Ajustes = { ...AJUSTES_POR_DEFECTO };
let iniciado = false;
const oyentes = new Set<() => void>();

function emitir(): void {
  oyentes.forEach((oyente) => oyente());
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

function obtenerAjustes(): Ajustes {
  return ajustesActuales;
}

export function iniciarAjustes(): void {
  if (iniciado) {
    return;
  }
  iniciado = true;

  const enCache = leerAjustesSincrono();
  if (enCache) {
    ajustesActuales = enCache;
  }
  aplicarAjustes(ajustesActuales);
  emitir();

  void cargarAjustes().then((cargados) => {
    ajustesActuales = cargados;
    aplicarAjustes(cargados);
    emitir();
  });
}

export function actualizarAjustes(parche: Partial<Ajustes>): void {
  ajustesActuales = { ...ajustesActuales, ...parche };
  aplicarAjustes(ajustesActuales);
  void guardarAjustes(ajustesActuales);
  emitir();
}

export function useAjustes(): Ajustes {
  return useSyncExternalStore(suscribir, obtenerAjustes, obtenerAjustes);
}
