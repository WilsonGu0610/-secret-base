import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, addMessage, getHistory, getAllMemories } from "../_lib/db.js";
import { chatWithClaude } from "../_lib/openrouter.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    const body = await request.json();
    const { conversationId = "default", message = "", imageBase64 = null } = body;

    if (!message && !imageBase64) {
      return Response.json({ error: "消息内容和图片不能同时为空" }, { status: 400 });
    }

    await ensureTables(env.DB);

    const rawHistory = await getHistory(env.DB, conversationId, 30);
    const history = rawHistory.map((r) => ({
      role: r.role,
      content: r.content,
      image_url: r.image_url,
    }));

    const memories = await getAllMemories(env.DB);
    const memoryNotes = memories.map((m) => `- ${m.key}: ${m.value}`).join("\n");

    await addMessage(env.DB, conversationId, "user", message, imageBase64);

    const reply = await chatWithClaude(env, history, message, imageBase64, memoryNotes);

    await addMessage(env.DB, conversationId, "assistant", reply, null);

    return Response.json({ reply });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
