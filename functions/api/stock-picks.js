import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, getLatestScan, getScanById } from "../_lib/db.js";

// 获取最近一次（或指定 id）的选股扫描结果
export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    await ensureTables(env.DB);
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const scan = id ? await getScanById(env.DB, id) : await getLatestScan(env.DB);
    return Response.json({ scan });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
