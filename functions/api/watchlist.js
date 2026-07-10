import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, addWatchlistItem, getWatchlist, deleteWatchlistItem } from "../_lib/db.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    await ensureTables(env.DB);
    const watchlist = await getWatchlist(env.DB);
    return Response.json({ watchlist });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    const body = await request.json();
    const { symbol, name = null } = body;
    if (!symbol) {
      return Response.json({ error: "symbol 不能为空" }, { status: 400 });
    }
    await ensureTables(env.DB);
    await addWatchlistItem(env.DB, symbol.trim(), name);
    const watchlist = await getWatchlist(env.DB);
    return Response.json({ ok: true, watchlist });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id) {
      return Response.json({ error: "需要提供 id" }, { status: 400 });
    }
    await ensureTables(env.DB);
    await deleteWatchlistItem(env.DB, id);
    const watchlist = await getWatchlist(env.DB);
    return Response.json({ ok: true, watchlist });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
