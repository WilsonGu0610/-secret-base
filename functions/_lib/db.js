// Cloudflare D1 数据库操作封装
export async function ensureTables(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL DEFAULT 'default', role TEXT NOT NULL, content TEXT NOT NULL, image_url TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS memories (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`
    )
    .run();
}

export async function addMessage(db, conversationId, role, content, imageUrl = null) {
  await db
    .prepare(
      `INSERT INTO messages (conversation_id, role, content, image_url) VALUES (?, ?, ?, ?)`
    )
    .bind(conversationId, role, content, imageUrl)
    .run();
}

export async function getHistory(db, conversationId, limit = 30) {
  const res = await db
    .prepare(
      `SELECT role, content, image_url, created_at FROM messages
       WHERE conversation_id = ?
       ORDER BY id DESC LIMIT ?`
    )
    .bind(conversationId, limit)
    .all();
  return (res.results || []).reverse();
}

export async function clearHistory(db, conversationId) {
  await db
    .prepare(`DELETE FROM messages WHERE conversation_id = ?`)
    .bind(conversationId)
    .run();
}

export async function setMemory(db, key, value) {
  await db
    .prepare(
      `INSERT INTO memories (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(key, value)
    .run();
}

export async function getAllMemories(db) {
  const res = await db
    .prepare(`SELECT key, value FROM memories ORDER BY updated_at DESC`)
    .all();
  return res.results || [];
}
