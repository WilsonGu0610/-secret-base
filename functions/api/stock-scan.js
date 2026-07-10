import { checkPassword, unauthorized } from "../_lib/auth.js";
import { ensureTables, createScan, updateScanStatus, addStockPick, getLatestScan, getScanHistory } from "../_lib/db.js";
import { screenMarket } from "../_lib/stock-agent.js";
import { deepResearchStock, finalRanking } from "../_lib/stock-agent.js";

// 触发一次全市场 AI 选股扫描（同步执行，直接返回最终结果）
export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();

  try {
    await ensureTables(env.DB);
    const body = await request.json().catch(() => ({}));
    const deepCount = Math.min(Math.max(Number(body.deepCount) || 6, 3), 8);
    const topN = Math.min(Math.max(Number(body.topN) || 5, 1), deepCount);

    const scanId = await createScan(env.DB);
    const logLines = [];
    const pushLog = (msg) => logLines.push(msg);

    pushLog("📡 第1层：拉取 Yahoo Finance 全市场预设榜单进行量化粗筛...");
    const candidates = await screenMarket(deepCount);
    pushLog(`✅ 粗筛完成，选出 ${candidates.length} 支候选股进入深度研究：${candidates.map((c) => c.symbol).join(", ")}`);

    if (!candidates.length) {
      await updateScanStatus(env.DB, scanId, "error", 0, "未能获取到任何候选股票，可能是 Yahoo Finance 接口暂时不可用。");
      return Response.json({ error: "未能获取到任何候选股票，可能是 Yahoo Finance 接口暂时不可用，请稍后重试。" }, { status: 502 });
    }

    pushLog("🤖 第2层：对每支候选股启动 AI Agent 深度研究（自主判断是否搜索最新网页信息）...");
    const researchResults = [];
    for (const candidate of candidates) {
      pushLog(`— 开始研究 ${candidate.symbol} ...`);
      try {
        const result = await deepResearchStock(env, candidate, (symbol, msg) => pushLog(`  [${symbol}] ${msg}`));
        researchResults.push(result);
        pushLog(`— ${candidate.symbol} 研究完成：verdict=${result.verdict} score=${result.score}`);
      } catch (err) {
        pushLog(`— ${candidate.symbol} 研究失败：${err.message}`);
      }
    }

    pushLog("🏆 第3层：综合对比所有候选股，生成最终精选名单...");
    let picks = [];
    try {
      picks = await finalRanking(env, researchResults, topN);
    } catch (err) {
      pushLog(`⚠️ 最终排名失败：${err.message}`);
    }

    for (const p of picks) {
      await addStockPick(env.DB, scanId, {
        symbol: p.symbol,
        name: p.name,
        rank: p.rank,
        verdict: p.verdict,
        score: p.score,
        price: p.price,
        reasoning: p.reasoning,
        risks: p.risks,
        catalysts: p.catalysts,
        finalReasoning: p.finalReasoning,
      });
    }

    // 若最终排名为空（没有值得推荐的），也把研究过的候选保留下来，方便用户查看分析过程
    if (!picks.length && researchResults.length) {
      pushLog("ℹ️ 本次没有筛选出明确推荐买入的股票，但已保留研究过程供参考。");
      for (const r of researchResults) {
        await addStockPick(env.DB, scanId, {
          symbol: r.symbol,
          name: r.name,
          rank: null,
          verdict: r.verdict,
          score: r.score,
          price: r.price,
          reasoning: r.reasoning,
          risks: r.risks,
          catalysts: r.catalysts,
          finalReasoning: "（未进入最终精选名单）",
        });
      }
    }

    await updateScanStatus(env.DB, scanId, "done", candidates.length, logLines.join("\n"));

    const scan = await getLatestScan(env.DB);
    return Response.json({ ok: true, scan });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

// 查询扫描历史列表
export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkPassword(request, env)) return unauthorized();
  try {
    await ensureTables(env.DB);
    const history = await getScanHistory(env.DB, 10);
    return Response.json({ history });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
