// AI 选股 Agent：三层筛选逻辑
// 第1层：量化粗筛（Yahoo Finance 预设榜单，纯规则打分，不消耗 LLM）
// 第2层：候选股排序，取分数最高的一批进入深度研究
// 第3层：对每支候选启动"自主网页搜索"的 Agent 循环，再做最终横向对比排名

import { getMarketCandidates, getQuotes, getFundamentals } from "./yahoo.js";
import { webSearch } from "./tavily.js";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

// ---------- 第1层 + 第2层：量化粗筛 ----------

// 给候选股打一个简单的量化分数（0~100），用于粗排，完全不依赖 LLM
function quantScore(item) {
  let score = 0;
  const changePct = item.regularMarketChangePercent || 0;
  const pe = item.trailingPE;
  const rating = item.averageAnalystRating; // 形如 "2.0 - Buy"

  // 动量：当日涨幅（适度奖励上涨，但过度暴涨可能是短期投机，稍微降权）
  if (changePct > 0 && changePct < 15) score += changePct * 2;
  else if (changePct >= 15) score += 20;

  // 估值：PE 在合理区间给分，过高或负值（亏损）扣分
  if (pe !== null && pe !== undefined) {
    if (pe > 0 && pe < 15) score += 20;
    else if (pe >= 15 && pe < 30) score += 12;
    else if (pe >= 30 && pe < 60) score += 4;
    else score -= 5;
  }

  // 分析师评级：averageAnalystRating 数值越低越接近"强烈买入"
  if (rating) {
    const num = parseFloat(rating);
    if (!isNaN(num)) {
      if (num <= 1.5) score += 25;
      else if (num <= 2.2) score += 15;
      else if (num <= 3) score += 5;
    }
  }

  // 市值：过滤掉极小市值（流动性/财务风险较高），给中大盘适度加分
  if (item.marketCap) {
    if (item.marketCap > 10e9) score += 10;
    else if (item.marketCap > 2e9) score += 5;
  }

  return Math.round(score);
}

// 拉取全市场候选池并做量化粗筛，返回排序后的前 topN 支
export async function screenMarket(topN = 12) {
  const candidates = await getMarketCandidates();
  const scored = candidates
    .filter((c) => c.symbol && c.regularMarketPrice)
    .map((c) => ({ ...c, quantScore: quantScore(c) }))
    .sort((a, b) => b.quantScore - a.quantScore);
  return scored.slice(0, topN);
}

// ---------- 第3层：单股深度研究 Agent 循环 ----------

const RESEARCH_TOOLS = [
  {
    type: "function",
    function: {
      name: "web_search",
      description: "在互联网上搜索该股票的最新新闻、分析师观点、财报解读或市场情绪等信息。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "搜索关键词，例如 'NVDA latest earnings analyst rating 2026'" },
        },
        required: ["query"],
      },
    },
  },
];

async function callOpenRouterWithTools(env, messages, tools) {
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("缺少 OPENROUTER_API_KEY 环境变量");
  const model = env.OPENROUTER_MODEL || "anthropic/claude-sonnet-4";

  const resp = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://secret-base.pages.dev",
      "X-Title": "Secret Base Stock Agent",
    },
    body: JSON.stringify({
      model,
      messages,
      tools,
      tool_choice: "auto",
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenRouter 请求失败 (${resp.status}): ${errText}`);
  }
  const data = await resp.json();
  const choice = data.choices?.[0];
  if (!choice) throw new Error("OpenRouter 返回了空结果：" + JSON.stringify(data));
  return choice.message;
}

function tryParseJson(text) {
  if (!text) return null;
  let jsonText = text.trim();
  const codeBlockMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (codeBlockMatch) jsonText = codeBlockMatch[1].trim();
  const start = jsonText.indexOf("{");
  const end = jsonText.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  try {
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
}

// 对单支候选股运行 Agent 循环：自主决定是否搜索网页，最多 maxTurns 轮，最后输出结构化结论
export async function deepResearchStock(env, candidate, onLog) {
  const log = (msg) => onLog && onLog(candidate.symbol, msg);

  let fundamentals = null;
  try {
    fundamentals = await getFundamentals(candidate.symbol);
  } catch {
    // 忽略
  }

  const contextData = {
    symbol: candidate.symbol,
    name: candidate.shortName,
    price: candidate.regularMarketPrice,
    changePercent: candidate.regularMarketChangePercent,
    marketCap: candidate.marketCap,
    trailingPE: candidate.trailingPE,
    analystRating: candidate.averageAnalystRating,
    quantScore: candidate.quantScore,
    fundamentals,
  };

  const systemPrompt = `你是一位专业的美股研究分析师 AI Agent。你的任务是深入研究给定的候选股票，自主判断是否需要通过 web_search 工具查找最新新闻、分析师观点或市场情绪来辅助判断。
你最多可以调用 2-3 次搜索工具。当你认为信息已经足够时，停止调用工具，直接输出最终结论。
最终结论必须是一个 JSON 对象（不要有其他文字或代码块标记），格式如下：
{
  "symbol": "股票代码",
  "verdict": "buy" 或 "hold" 或 "avoid",
  "score": 1到10的整数（10表示非常值得买入）,
  "reasoning": "简明扼要的中文分析理由（结合基本面、估值、近期消息面）",
  "risks": "主要风险点（中文，简明）",
  "catalysts": "潜在的上涨催化剂（中文，简明，如果没有明显催化剂可写'暂无明显催化剂'）"
}`;

  const messages = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: `以下是候选股票的基础数据：\n${JSON.stringify(contextData, null, 2)}\n\n请开始你的研究，判断是否需要搜索最新信息，最后给出结构化结论。`,
    },
  ];

  const maxTurns = 3;
  let finalMessage = null;

  for (let turn = 0; turn < maxTurns; turn++) {
    const message = await callOpenRouterWithTools(env, messages, RESEARCH_TOOLS);
    messages.push(message);

    if (message.tool_calls && message.tool_calls.length > 0) {
      for (const call of message.tool_calls) {
        let args = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {
          args = {};
        }
        log(`🔍 搜索: ${args.query || "(空)"}`);
        const searchResult = await webSearch(env, args.query || candidate.symbol, 4);
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: searchResult,
        });
      }
      continue; // 继续下一轮，让 LLM 看到搜索结果
    }

    finalMessage = message;
    break;
  }

  if (!finalMessage) {
    // 达到最大轮数仍未给出最终结论，强制要求收尾
    messages.push({
      role: "user",
      content: "请立即基于目前已有的信息，直接输出最终的 JSON 结论，不要再调用任何工具。",
    });
    finalMessage = await callOpenRouterWithTools(env, messages, []);
  }

  const parsed = tryParseJson(finalMessage.content) || {
    symbol: candidate.symbol,
    verdict: "hold",
    score: 5,
    reasoning: finalMessage.content || "AI 未能给出结构化结论。",
    risks: "解析失败，请谨慎参考。",
    catalysts: "",
  };

  return {
    symbol: candidate.symbol,
    name: candidate.shortName,
    price: candidate.regularMarketPrice,
    quantScore: candidate.quantScore,
    ...parsed,
  };
}

// ---------- 最终横向对比排名 ----------
export async function finalRanking(env, researchResults, topN = 5) {
  const systemPrompt = `你是一位资深美股投资顾问 AI。下面是若干支候选股票各自的深度研究结论（JSON 数组）。
请你综合对比这些候选股票，选出最值得买入的最多 ${topN} 支，按推荐优先级从高到低排序。
请只输出一个 JSON 数组，不要有其他文字或代码块标记，格式如下：
[{"symbol":"AAPL","rank":1,"finalReasoning":"综合排名理由（中文，简明）"}]
如果候选股票中没有任何值得推荐买入的（都是 avoid 或 hold），可以返回空数组 []。`;

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: JSON.stringify(researchResults, null, 2) },
  ];

  const message = await callOpenRouterWithTools(env, messages, []);
  const raw = message.content || "[]";
  let jsonText = raw.trim();
  const codeBlockMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (codeBlockMatch) jsonText = codeBlockMatch[1].trim();
  const start = jsonText.indexOf("[");
  const end = jsonText.lastIndexOf("]");
  if (start !== -1 && end !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);

  let ranking = [];
  try {
    ranking = JSON.parse(jsonText);
  } catch {
    ranking = [];
  }

  // 把排名结果与详细研究结论合并
  const bySymbol = new Map(researchResults.map((r) => [r.symbol, r]));
  return ranking
    .map((r) => ({ ...bySymbol.get(r.symbol), rank: r.rank, finalReasoning: r.finalReasoning }))
    .filter((r) => r.symbol);
}
