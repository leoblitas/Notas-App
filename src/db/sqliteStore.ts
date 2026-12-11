import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import type { SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { BlockRow, NoteRow } from '../types/note';
import { DB_NAME, SCHEMA_SQL } from './schema';
import type { NotesStore } from './store';

const UPSERT_NOTE_SQL = `INSERT INTO notes
  (id, title, color, is_pinned, tags_json, created_at, updated_at, deleted_at, sync_status)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    title = excluded.title,
    color = excluded.color,
    is_pinned = excluded.is_pinned,
    tags_json = excluded.tags_json,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at,
    deleted_at = excluded.deleted_at,
    sync_status = excluded.sync_status`;

const INSERT_BLOCK_SQL = `INSERT INTO blocks
  (id, note_id, position, type, content_json, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)`;

async function abrirConexion(): Promise<SQLiteDBConnection> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const consistencia = await sqlite.checkConnectionsConsistency();
  const existe = await sqlite.isConnection(DB_NAME, false);

  let conexion: SQLiteDBConnection;
  if (consistencia.result && existe.result) {
    conexion = await sqlite.retrieveConnection(DB_NAME, false);
  } else {
    conexion = await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
  }

  await conexion.open();
  await conexion.execute('PRAGMA foreign_keys = ON;', false);
  await conexion.execute(SCHEMA_SQL);
  return conexion;
}

function noteValues(row: NoteRow): unknown[] {
  return [
    row.id,
    row.title,
    row.color,
    row.is_pinned,
    row.tags_json,
    row.created_at,
    row.updated_at,
    row.deleted_at,
    row.sync_status,
  ];
}

function blockValues(row: BlockRow): unknown[] {
  return [row.id, row.note_id, row.position, row.type, row.content_json, row.updated_at];
}

export async function openSqliteStore(): Promise<NotesStore> {
  const db = await abrirConexion();

  return {
    kind: 'sqlite',

    async listNotes(): Promise<NoteRow[]> {
      const resultado = await db.query(
        'SELECT * FROM notes WHERE deleted_at IS NULL ORDER BY updated_at DESC',
      );
      return (resultado.values ?? []) as NoteRow[];
    },

    async upsertNote(row: NoteRow): Promise<void> {
      await db.run(UPSERT_NOTE_SQL, noteValues(row), false);
    },

    async getBlocks(noteId: string): Promise<BlockRow[]> {
      const resultado = await db.query(
        'SELECT * FROM blocks WHERE note_id = ? ORDER BY position ASC',
        [noteId],
      );
      return (resultado.values ?? []) as BlockRow[];
    },

    async getAllBlocks(): Promise<BlockRow[]> {
      const resultado = await db.query(
        `SELECT b.* FROM blocks b
         INNER JOIN notes n ON n.id = b.note_id
         WHERE n.deleted_at IS NULL
         ORDER BY b.note_id ASC, b.position ASC`,
      );
      return (resultado.values ?? []) as BlockRow[];
    },

    async replaceBlocks(noteId: string, rows: BlockRow[]): Promise<void> {
      const sentencias = [
        { statement: 'DELETE FROM blocks WHERE note_id = ?', values: [noteId] },
        ...rows.map((row) => ({ statement: INSERT_BLOCK_SQL, values: blockValues(row) })),
      ];
      await db.executeSet(sentencias, true);
    },
  };
}
