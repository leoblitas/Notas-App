export type SyncStatus = 'synced' | 'pending';

export type BlockType =
  | 'text'
  | 'table'
  | 'image'
  | 'divider'
  | 'original_scan_accordion';

export type AiQueueStatus = 'queued' | 'processing' | 'failed';

export interface NoteRow {
  id: string;
  title: string;
  color: string | null;
  is_pinned: number;
  tags_json: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  sync_status: SyncStatus;
}

export interface BlockRow {
  id: string;
  note_id: string;
  position: number;
  type: BlockType;
  content_json: string;
  updated_at: number;
}

export interface AiQueueRow {
  id: string;
  note_id: string;
  image_uris_json: string;
  status: AiQueueStatus;
  created_at: number;
}

export type HorizontalAlign = 'left' | 'center' | 'right';

export type TextLineFormat =
  | 'paragraph'
  | 'checklist'
  | 'bullet'
  | 'numbered'
  | 'h1'
  | 'h2';

export interface TextBlockContent {
  format: TextLineFormat;
  html: string;
  text: string;
  checked: boolean;
  align: HorizontalAlign;
}

export type CellBorderMode = 'all' | 'outer' | 'bottom' | 'none';

export interface CellBorders {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export interface CellRef {
  row: number;
  col: number;
}

export interface TableCell {
  value: string;
  rowSpan: number;
  colSpan: number;
  hidden: boolean;
  hiddenBy?: CellRef | null;
  bgColor: string | null;
  textColor: string | null;
  align: HorizontalAlign;
  borders: CellBorders;
}

export interface TableBlockContent {
  rows: number;
  cols: number;
  colWidths: number[];
  cells: TableCell[][];
}

export interface ImageBlockContent {
  uri: string;
  caption: string;
  width: number;
  height: number;
}

export interface DividerBlockContent {
  kind: 'divider';
}

export interface OriginalScanAccordionContent {
  imageUris: string[];
  collapsed: boolean;
  queueId?: string | null;
}

export interface BlockContentMap {
  text: TextBlockContent;
  table: TableBlockContent;
  image: ImageBlockContent;
  divider: DividerBlockContent;
  original_scan_accordion: OriginalScanAccordionContent;
}

export type BlockContent = BlockContentMap[BlockType];

export type Block = {
  [K in BlockType]: {
    id: string;
    noteId: string;
    position: number;
    type: K;
    content: BlockContentMap[K];
    updatedAt: number;
  };
}[BlockType];

export interface Note {
  id: string;
  title: string;
  color: string | null;
  isPinned: boolean;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  syncStatus: SyncStatus;
}

export interface NoteWithBlocks extends Note {
  blocks: Block[];
}

export interface AiQueueItem {
  id: string;
  noteId: string;
  imageUris: string[];
  status: AiQueueStatus;
  createdAt: number;
}

export const BLOCK_TYPES: readonly BlockType[] = [
  'text',
  'table',
  'image',
  'divider',
  'original_scan_accordion',
];

export const SYNC_STATUSES: readonly SyncStatus[] = ['synced', 'pending'];

export const AI_QUEUE_STATUSES: readonly AiQueueStatus[] = [
  'queued',
  'processing',
  'failed',
];

export function noteFromRow(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    color: row.color,
    isPinned: row.is_pinned === 1,
    tags: JSON.parse(row.tags_json) as string[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    syncStatus: row.sync_status,
  };
}

export function noteToRow(note: Note): NoteRow {
  return {
    id: note.id,
    title: note.title,
    color: note.color,
    is_pinned: note.isPinned ? 1 : 0,
    tags_json: JSON.stringify(note.tags),
    created_at: note.createdAt,
    updated_at: note.updatedAt,
    deleted_at: note.deletedAt,
    sync_status: note.syncStatus,
  };
}

export function blockFromRow(row: BlockRow): Block {
  return {
    id: row.id,
    noteId: row.note_id,
    position: row.position,
    type: row.type,
    content: JSON.parse(row.content_json),
    updatedAt: row.updated_at,
  } as Block;
}

export function blockToRow(block: Block): BlockRow {
  return {
    id: block.id,
    note_id: block.noteId,
    position: block.position,
    type: block.type,
    content_json: JSON.stringify(block.content),
    updated_at: block.updatedAt,
  };
}

export function aiQueueItemFromRow(row: AiQueueRow): AiQueueItem {
  return {
    id: row.id,
    noteId: row.note_id,
    imageUris: JSON.parse(row.image_uris_json) as string[],
    status: row.status,
    createdAt: row.created_at,
  };
}

export function aiQueueItemToRow(item: AiQueueItem): AiQueueRow {
  return {
    id: item.id,
    note_id: item.noteId,
    image_uris_json: JSON.stringify(item.imageUris),
    status: item.status,
    created_at: item.createdAt,
  };
}
