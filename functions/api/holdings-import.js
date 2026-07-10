import { checkPassword, unauthorized } from "../_lib/auth.js";
import { extractHoldingsFromImage } from "../_lib/openrouter.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    const body = await request.json();
    const { imageBase64 } = body;
    if (!imageBase64) {
      return Response.json({ error: "缺少图片数据" }, { status: 400 });
    }
    const items = await extractHoldingsFromImage(env, imageBase64);
    return Response.json({ items });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
