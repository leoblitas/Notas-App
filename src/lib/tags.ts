import type { Note } from '../types/note';

export const MAX_TAG_LENGTH = 30;

export interface TagSummary {
  tag: string;
  count: number;
}

export function normalizeTag(raw: string): string {
  return raw
    .replace(/^#+/, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .slice(0, MAX_TAG_LENGTH)
    .trim();
}

export function summarizeTags(notes: Note[]): TagSummary[] {
  const conteo = new Map<string, number>();
  for (const note of notes) {
    for (const tag of note.tags) {
      conteo.set(tag, (conteo.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(conteo.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.tag.localeCompare(b.tag, 'es')));
}
