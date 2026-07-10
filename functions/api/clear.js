import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, clearHistory } from "../_lib/db.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    const body = await request.json();
    const conversationId = body.conversationId || "default";
    await ensureTables(env.DB);
    await clearHistory(env.DB, conversationId);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
