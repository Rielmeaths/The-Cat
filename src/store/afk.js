import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const AFK_DB_PATH = fileURLToPath(new URL('../../data/bot.db', import.meta.url));

export function openAfkStore(dbPath = AFK_DB_PATH) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS afk (
      user_id TEXT PRIMARY KEY,
      started_at INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT ''
    )
  `);
  const getStmt = db.prepare('SELECT user_id, started_at, reason FROM afk WHERE user_id = ?');
  const setStmt = db.prepare(`
    INSERT INTO afk (user_id, started_at, reason) VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      started_at = excluded.started_at,
      reason = excluded.reason
  `);
  const removeStmt = db.prepare('DELETE FROM afk WHERE user_id = ?');

  function toRecord(row) {
    if (!row) return null;
    return { userId: row.user_id, startedAt: row.started_at, reason: row.reason };
  }

  return {
    get(userId) {
      return toRecord(getStmt.get(userId));
    },
    set({ userId, startedAt, reason = '' }) {
      setStmt.run(userId, startedAt, reason);
    },
    remove(userId) {
      removeStmt.run(userId);
    },
    close() {
      db.close();
    },
  };
}
