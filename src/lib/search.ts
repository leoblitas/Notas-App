import type { Block } from '../types/note';
import { computeTableDisplay } from './formulas';

export function normalizeText(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function tokenizeQuery(consulta: string): string[] {
  return normalizeText(consulta).split(/\s+/).filter(Boolean);
}

export function extractBlockText(bloque: Block): string {
  switch (bloque.type) {
    case 'text':
      return bloque.content.text;
    case 'image':
      return bloque.content.caption;
    case 'table': {
      const visibles = computeTableDisplay(bloque.content);
      return visibles
        .map((fila) => fila.filter((valor) => valor.trim() !== '').join(' '))
        .filter((fila) => fila !== '')
        .join('\n');
    }
    case 'divider':
    case 'original_scan_accordion':
      return '';
  }
}

function extractPreview(bloques: Block[]): string {
  for (const bloque of bloques) {
    if (bloque.type === 'text') {
      const texto = bloque.content.text.replace(/\s+/g, ' ').trim();
      if (texto !== '') {
        return texto.slice(0, 140);
      }
    }
  }
  for (const bloque of bloques) {
    if (bloque.type === 'image') {
      const pie = bloque.content.caption.replace(/\s+/g, ' ').trim();
      if (pie !== '') {
        return pie.slice(0, 140);
      }
    }
  }
  return '';
}

export class SearchIndex {
  private readonly meta = new Map<string, string>();
  private readonly cuerpo = new Map<string, string>();
  private readonly previsualizaciones = new Map<string, string>();

  setMeta(noteId: string, titulo: string, etiquetas: string[]): void {
    this.meta.set(noteId, normalizeText(`${titulo} ${etiquetas.join(' ')}`));
  }

  setBody(noteId: string, bloques: Block[]): void {
    const textos = bloques.map(extractBlockText).filter((texto) => texto.trim() !== '');
    this.cuerpo.set(noteId, normalizeText(textos.join('\n')));
    this.previsualizaciones.set(noteId, extractPreview(bloques));
  }

  remove(noteId: string): void {
    this.meta.delete(noteId);
    this.cuerpo.delete(noteId);
    this.previsualizaciones.delete(noteId);
  }

  matches(noteId: string, tokens: string[]): boolean {
    if (tokens.length === 0) {
      return true;
    }
    const meta = this.meta.get(noteId) ?? '';
    const cuerpo = this.cuerpo.get(noteId) ?? '';
    return tokens.every((token) => meta.includes(token) || cuerpo.includes(token));
  }

  getPreview(noteId: string): string {
    return this.previsualizaciones.get(noteId) ?? '';
  }
}
