import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, getHistory } from "../_lib/db.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  const url = new URL(request.url);
  const conversationId = url.searchParams.get("conversationId") || "default";

  try {
    await ensureTables(env.DB);
    const history = await getHistory(env.DB, conversationId, 100);
    return Response.json({ history });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
