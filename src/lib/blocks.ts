import { Capacitor } from '@capacitor/core';
import type {
  Block,
  CellBorders,
  ImageBlockContent,
  TableBlockContent,
  TableCell,
  TextBlockContent,
} from '../types/note';
import { sanearHtml } from './editorDom';
import { newId } from './ids';
import { plainTextToHtml } from './text';

export type TextBlock = Extract<Block, { type: 'text' }>;
export type TableBlock = Extract<Block, { type: 'table' }>;
export type ImageBlock = Extract<Block, { type: 'image' }>;
export type DividerBlock = Extract<Block, { type: 'divider' }>;
export type AccordionBlock = Extract<Block, { type: 'original_scan_accordion' }>;

export interface PeticionFoco {
  id: string;
  posicion: 'inicio' | 'fin' | number;
  token: number;
  fila?: number;
  col?: number;
}

export const FILAS_TABLA_PREDETERMINADAS = 3;
export const COLUMNAS_TABLA_PREDETERMINADAS = 3;
export const ANCHO_COLUMNA_PREDETERMINADO = 112;

export function esBloqueTexto(bloque: Block): bloque is TextBlock {
  return bloque.type === 'text';
}

export function crearCelda(): TableCell {
  const bordes: CellBorders = { top: true, right: true, bottom: true, left: true };
  return {
    value: '',
    rowSpan: 1,
    colSpan: 1,
    hidden: false,
    hiddenBy: null,
    bgColor: null,
    textColor: null,
    align: 'left',
    borders: bordes,
  };
}

export function crearTabla(filas: number, columnas: number): TableBlockContent {
  return {
    rows: filas,
    cols: columnas,
    colWidths: Array.from({ length: columnas }, () => ANCHO_COLUMNA_PREDETERMINADO),
    cells: Array.from({ length: filas }, () =>
      Array.from({ length: columnas }, () => crearCelda()),
    ),
  };
}

export function crearBloqueTexto(noteId: string, opciones: Partial<TextBlockContent> = {}): TextBlock {
  return {
    id: newId(),
    noteId,
    position: 0,
    type: 'text',
    content: {
      format: 'paragraph',
      html: '',
      text: '',
      checked: false,
      align: 'left',
      ...opciones,
    },
    updatedAt: Date.now(),
  };
}

export function crearBloqueTabla(noteId: string, filas: number, columnas: number): TableBlock {
  return {
    id: newId(),
    noteId,
    position: 0,
    type: 'table',
    content: crearTabla(filas, columnas),
    updatedAt: Date.now(),
  };
}

export function crearBloqueDivisor(noteId: string): DividerBlock {
  return {
    id: newId(),
    noteId,
    position: 0,
    type: 'divider',
    content: { kind: 'divider' },
    updatedAt: Date.now(),
  };
}

export function crearBloqueAcordeonEscaneo(
  noteId: string,
  imageUris: string[],
  queueId: string | null,
): AccordionBlock {
  return {
    id: newId(),
    noteId,
    position: 0,
    type: 'original_scan_accordion',
    content: { imageUris, collapsed: true, queueId },
    updatedAt: Date.now(),
  };
}

export function crearBloqueImagen(noteId: string, contenido: ImageBlockContent): ImageBlock {
  return {
    id: newId(),
    noteId,
    position: 0,
    type: 'image',
    content: contenido,
    updatedAt: Date.now(),
  };
}

export function asegurarBloqueFinalTexto(noteId: string, bloques: Block[]): Block[] {
  const ultimo = bloques[bloques.length - 1];
  if (ultimo !== undefined && ultimo.type === 'text') {
    return bloques;
  }
  return [...bloques, crearBloqueTexto(noteId)];
}

export function normalizarBloques(
  noteId: string,
  bloques: Block[],
): { bloques: Block[]; cambiado: boolean } {
  const resultado: Block[] = [];
  let cambiado = false;

  for (const bloque of bloques) {
    if (bloque.type !== 'text') {
      resultado.push(bloque);
      continue;
    }

    if (/\r?\n/.test(bloque.content.text)) {
      const lineas = bloque.content.text.split(/\r?\n/);
      lineas.forEach((linea, indice) => {
        resultado.push({
          ...bloque,
          id: indice === 0 ? bloque.id : newId(),
          content: {
            ...bloque.content,
            html: plainTextToHtml(linea),
            text: linea,
            checked: indice === 0 ? bloque.content.checked : false,
          },
        });
      });
      cambiado = true;
      continue;
    }

    const htmlSeguro = sanearHtml(bloque.content.html);
    if (htmlSeguro !== bloque.content.html) {
      cambiado = true;
      resultado.push({ ...bloque, content: { ...bloque.content, html: htmlSeguro } });
      continue;
    }
    resultado.push(bloque);
  }

  return { bloques: asegurarBloqueFinalTexto(noteId, resultado), cambiado };
}

export function calcularNumeracion(bloques: Block[]): number[] {
  const numeros: number[] = [];
  let contador = 0;
  for (const bloque of bloques) {
    if (bloque.type === 'text' && bloque.content.format === 'numbered') {
      contador += 1;
      numeros.push(contador);
    } else {
      contador = 0;
      numeros.push(0);
    }
  }
  return numeros;
}

export function resolverUriImagen(uri: string): string {
  if (/^(data:|blob:|https?:)/.test(uri)) {
    return uri;
  }
  return Capacitor.convertFileSrc(uri);
}
