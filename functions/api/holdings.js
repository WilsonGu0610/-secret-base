import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, addHolding, getHoldings, deleteHolding, clearHoldings } from "../_lib/db.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    await ensureTables(env.DB);
    const holdings = await getHoldings(env.DB);
    return Response.json({ holdings });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    const body = await request.json();
    await ensureTables(env.DB);

    if (Array.isArray(body.items)) {
      for (const item of body.items) {
        if (!item.symbol) continue;
        await addHolding(env.DB, item);
      }
      const holdings = await getHoldings(env.DB);
      return Response.json({ ok: true, holdings });
    }

    const { symbol } = body;
    if (!symbol) {
      return Response.json({ error: "symbol 不能为空" }, { status: 400 });
    }
    await addHolding(env.DB, body);
    const holdings = await getHoldings(env.DB);
    return Response.json({ ok: true, holdings });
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
    const clearAll = url.searchParams.get("all");
    await ensureTables(env.DB);

    if (clearAll === "1") {
      await clearHoldings(env.DB);
    } else if (id) {
      await deleteHolding(env.DB, id);
    } else {
      return Response.json({ error: "需要提供 id 或 all=1" }, { status: 400 });
    }

    const holdings = await getHoldings(env.DB);
    return Response.json({ ok: true, holdings });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
