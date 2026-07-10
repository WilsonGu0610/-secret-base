import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, setMemory, getAllMemories } from "../_lib/db.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    await ensureTables(env.DB);
    const memories = await getAllMemories(env.DB);
    return Response.json({ memories });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    const body = await request.json();
    const { key, value } = body;
    if (!key || !value) {
      return Response.json({ error: "key 和 value 不能为空" }, { status: 400 });
    }
    await ensureTables(env.DB);
    await setMemory(env.DB, key, value);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
