import type { TextLineFormat } from '../types/note';

export type Atajo =
  | { kind: 'formato'; formato: TextLineFormat; longitudPrefijo: number }
  | { kind: 'tabla' }
  | { kind: 'divisor' };

const PREFIJOS: ReadonlyArray<readonly [string, TextLineFormat]> = [
  ['[ ] ', 'checklist'],
  ['- ', 'bullet'],
  ['* ', 'bullet'],
  ['1. ', 'numbered'],
  ['## ', 'h2'],
  ['# ', 'h1'],
];

export function detectarAtajo(texto: string, offsetCaret: number): Atajo | null {
  const normalizado = texto.replace(/\u00a0/g, ' ');

  if (normalizado === '/t') {
    return { kind: 'tabla' };
  }
  if (normalizado === '---') {
    return { kind: 'divisor' };
  }
  for (const [prefijo, formato] of PREFIJOS) {
    if (normalizado.startsWith(prefijo) && offsetCaret === prefijo.length) {
      return { kind: 'formato', formato, longitudPrefijo: prefijo.length };
    }
  }
  return null;
}
