import type { BlockContent } from '../types/note';

const LIMITE_HISTORIAL = 100;
const VENTANA_AGRUPACION_MS = 800;

interface Pila {
  pasado: BlockContent[];
  futuro: BlockContent[];
  ultimoCambio: number;
}

export class HistorialBloques {
  private readonly pilas = new Map<string, Pila>();

  private obtener(id: string): Pila {
    let pila = this.pilas.get(id);
    if (!pila) {
      pila = { pasado: [], futuro: [], ultimoCambio: 0 };
      this.pilas.set(id, pila);
    }
    return pila;
  }

  registrar(id: string, antes: BlockContent, forzar: boolean): void {
    const pila = this.obtener(id);
    const ahora = Date.now();
    if (forzar || pila.pasado.length === 0 || ahora - pila.ultimoCambio > VENTANA_AGRUPACION_MS) {
      pila.pasado.push(antes);
      if (pila.pasado.length > LIMITE_HISTORIAL) {
        pila.pasado.shift();
      }
    }
    pila.futuro = [];
    pila.ultimoCambio = ahora;
  }

  deshacer(id: string, actual: BlockContent): BlockContent | null {
    const pila = this.pilas.get(id);
    const anterior = pila?.pasado.pop();
    if (!pila || anterior === undefined) {
      return null;
    }
    pila.futuro.push(actual);
    pila.ultimoCambio = 0;
    return anterior;
  }

  rehacer(id: string, actual: BlockContent): BlockContent | null {
    const pila = this.pilas.get(id);
    const siguiente = pila?.futuro.pop();
    if (!pila || siguiente === undefined) {
      return null;
    }
    pila.pasado.push(actual);
    pila.ultimoCambio = 0;
    return siguiente;
  }

  puedeDeshacer(id: string): boolean {
    return (this.pilas.get(id)?.pasado.length ?? 0) > 0;
  }

  puedeRehacer(id: string): boolean {
    return (this.pilas.get(id)?.futuro.length ?? 0) > 0;
  }

  olvidar(id: string): void {
    this.pilas.delete(id);
  }
}
