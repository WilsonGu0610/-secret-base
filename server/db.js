/**
 * 数据库模块 - 基于 @libsql/client
 *
 * 本地开发：默认使用当前目录下的 local.db 文件（无需任何配置）
 * 生产部署：在环境变量中配置 TURSO_DATABASE_URL 和 TURSO_AUTH_TOKEN
 *           即可自动切换到 Turso 云端数据库，实现"记忆永久保存、随时随地可访问"
 */
const { createClient } = require("@libsql/client");
const path = require("path");

const useTurso = !!process.env.TURSO_DATABASE_URL;

const client = createClient(
  useTurso
    ? {
        url: process.env.TURSO_DATABASE_URL,
        authToken: process.env.TURSO_AUTH_TOKEN,
      }
    : {
        url: "file:" + path.join(__dirname, "..", "local.db"),
      }
);

async function init() {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL DEFAULT 'default',
      role TEXT NOT NULL,           -- 'user' | 'assistant' | 'system'
      content TEXT NOT NULL,        -- 文本内容
      image_url TEXT,               -- 若消息附带图片，存储 base64 data URL
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,     -- 记忆条目的标识，例如 "用户喜欢的称呼"
      value TEXT NOT NULL,          -- 记忆内容
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  console.log(
    `[db] 数据库初始化完成，当前模式：${useTurso ? "Turso 云端" : "本地文件 local.db"}`
  );
}

async function addMessage(conversationId, role, content, imageUrl = null) {
  await client.execute({
    sql: `INSERT INTO messages (conversation_id, role, content, image_url) VALUES (?, ?, ?, ?)`,
    args: [conversationId, role, content, imageUrl],
  });
}

async function getHistory(conversationId, limit = 30) {
  const res = await client.execute({
    sql: `SELECT role, content, image_url, created_at FROM messages
          WHERE conversation_id = ?
          ORDER BY id DESC LIMIT ?`,
    args: [conversationId, limit],
  });
  return res.rows.reverse();
}

async function clearHistory(conversationId) {
  await client.execute({
    sql: `DELETE FROM messages WHERE conversation_id = ?`,
    args: [conversationId],
  });
}

async function setMemory(key, value) {
  await client.execute({
    sql: `INSERT INTO memories (key, value, updated_at) VALUES (?, ?, datetime('now'))
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    args: [key, value],
  });
}

async function getAllMemories() {
  const res = await client.execute(`SELECT key, value FROM memories ORDER BY updated_at DESC`);
  return res.rows;
}

module.exports = {
  init,
  addMessage,
  getHistory,
  clearHistory,
  setMemory,
  getAllMemories,
};
