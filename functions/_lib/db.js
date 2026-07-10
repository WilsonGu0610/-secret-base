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
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS holdings (id INTEGER PRIMARY KEY AUTOINCREMENT, symbol TEXT NOT NULL, name TEXT, quantity REAL NOT NULL DEFAULT 0, cost_price REAL, currency TEXT DEFAULT 'CNY', note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS watchlist (id INTEGER PRIMARY KEY AUTOINCREMENT, symbol TEXT NOT NULL UNIQUE, name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS stock_scans (id INTEGER PRIMARY KEY AUTOINCREMENT, status TEXT NOT NULL DEFAULT 'running', candidate_count INTEGER DEFAULT 0, log TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT)`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS stock_picks (id INTEGER PRIMARY KEY AUTOINCREMENT, scan_id INTEGER NOT NULL, symbol TEXT NOT NULL, name TEXT, rank INTEGER, verdict TEXT, score REAL, price REAL, reasoning TEXT, risks TEXT, catalysts TEXT, final_reasoning TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`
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

// ---------- 持仓（Holdings） ----------
export async function addHolding(db, holding) {
  const {
    symbol,
    name = null,
    quantity = 0,
    cost_price = null,
    currency = "CNY",
    note = null,
  } = holding;
  await db
    .prepare(
      `INSERT INTO holdings (symbol, name, quantity, cost_price, currency, note) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(symbol, name, quantity, cost_price, currency, note)
    .run();
}

export async function getHoldings(db) {
  const res = await db
    .prepare(
      `SELECT id, symbol, name, quantity, cost_price, currency, note, created_at FROM holdings ORDER BY id DESC`
    )
    .all();
  return res.results || [];
}

export async function deleteHolding(db, id) {
  await db.prepare(`DELETE FROM holdings WHERE id = ?`).bind(id).run();
}

export async function clearHoldings(db) {
  await db.prepare(`DELETE FROM holdings`).run();
}

// ---------- 自选股（Watchlist） ----------
export async function addWatchlistItem(db, symbol, name = null) {
  await db
    .prepare(
      `INSERT INTO watchlist (symbol, name) VALUES (?, ?)
       ON CONFLICT(symbol) DO UPDATE SET name = excluded.name`
    )
    .bind(symbol, name)
    .run();
}

export async function getWatchlist(db) {
  const res = await db
    .prepare(`SELECT id, symbol, name, created_at FROM watchlist ORDER BY id DESC`)
    .all();
  return res.results || [];
}

export async function deleteWatchlistItem(db, id) {
  await db.prepare(`DELETE FROM watchlist WHERE id = ?`).bind(id).run();
}

// ---------- AI 选股扫描（Stock Scans / Picks） ----------
export async function createScan(db) {
  const res = await db
    .prepare(`INSERT INTO stock_scans (status) VALUES ('running')`)
    .run();
  return res.meta.last_row_id;
}

export async function updateScanStatus(db, scanId, status, candidateCount = null, log = null) {
  await db
    .prepare(
      `UPDATE stock_scans SET status = ?, candidate_count = COALESCE(?, candidate_count), log = COALESCE(?, log), finished_at = CASE WHEN ? IN ('done','error') THEN datetime('now') ELSE finished_at END WHERE id = ?`
    )
    .bind(status, candidateCount, log, status, scanId)
    .run();
}

export async function addStockPick(db, scanId, pick) {
  const {
    symbol,
    name = null,
    rank = null,
    verdict = null,
    score = null,
    price = null,
    reasoning = null,
    risks = null,
    catalysts = null,
    finalReasoning = null,
  } = pick;
  await db
    .prepare(
      `INSERT INTO stock_picks (scan_id, symbol, name, rank, verdict, score, price, reasoning, risks, catalysts, final_reasoning) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(scanId, symbol, name, rank, verdict, score, price, reasoning, risks, catalysts, finalReasoning)
    .run();
}

export async function getLatestScan(db) {
  const scan = await db
    .prepare(`SELECT * FROM stock_scans ORDER BY id DESC LIMIT 1`)
    .first();
  if (!scan) return null;
  const picks = await db
    .prepare(`SELECT * FROM stock_picks WHERE scan_id = ? ORDER BY rank ASC, score DESC`)
    .bind(scan.id)
    .all();
  return { ...scan, picks: picks.results || [] };
}

export async function getScanById(db, scanId) {
  const scan = await db.prepare(`SELECT * FROM stock_scans WHERE id = ?`).bind(scanId).first();
  if (!scan) return null;
  const picks = await db
    .prepare(`SELECT * FROM stock_picks WHERE scan_id = ? ORDER BY rank ASC, score DESC`)
    .bind(scanId)
    .all();
  return { ...scan, picks: picks.results || [] };
}

export async function getScanHistory(db, limit = 10) {
  const res = await db
    .prepare(`SELECT id, status, candidate_count, created_at, finished_at FROM stock_scans ORDER BY id DESC LIMIT ?`)
    .bind(limit)
    .all();
  return res.results || [];
}
