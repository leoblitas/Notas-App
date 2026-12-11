export const DB_NAME = 'apuntes';

export const CREATE_NOTES_TABLE = `CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  color TEXT DEFAULT NULL,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER DEFAULT NULL,
  sync_status TEXT NOT NULL DEFAULT 'pending'
);`;

export const CREATE_BLOCKS_TABLE = `CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  type TEXT NOT NULL,
  content_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
);`;

export const CREATE_AI_QUEUE_TABLE = `CREATE TABLE IF NOT EXISTS ai_queue (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  image_uris_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at INTEGER NOT NULL
);`;

export const SCHEMA_SQL = [
  CREATE_NOTES_TABLE,
  CREATE_BLOCKS_TABLE,
  CREATE_AI_QUEUE_TABLE,
].join('\n\n');
