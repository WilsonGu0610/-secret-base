// Yahoo Finance 免费（非官方）接口封装
// 用于全市场粗筛（第1层）：拉取官方预设榜单 + 批量报价/基本面数据
// 注意：这些是非官方接口，可能随时被限流或调整，仅用于个人使用场景

const SCREENER_URL =
  "https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved";
const QUOTE_URL = "https://query1.finance.yahoo.com/v7/finance/quote";
const QUOTE_SUMMARY_URL = "https://query2.finance.yahoo.com/v10/finance/quoteSummary";
const SEARCH_URL = "https://query1.finance.yahoo.com/v1/finance/search";

const COMMON_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "application/json",
};

// Yahoo 官方预设榜单 scrIds，覆盖不同风格的候选股票池
export const PREDEFINED_SCREENERS = [
  "day_gainers", // 当日涨幅榜
  "most_actives", // 成交量活跃股
  "undervalued_growth_stocks", // 低估值成长股
  "growth_technology_stocks", // 成长型科技股
  "aggressive_small_caps", // 激进型小盘股
  "small_cap_gainers", // 小盘涨幅股
];

async function fetchJson(url) {
  const resp = await fetch(url, { headers: COMMON_HEADERS });
  if (!resp.ok) {
    throw new Error(`Yahoo Finance 请求失败 (${resp.status}): ${url}`);
  }
  return resp.json();
}

// 拉取一个预设榜单的股票列表（每个榜单最多取 count 条）
export async function fetchScreener(scrId, count = 25) {
  try {
    const url = `${SCREENER_URL}?scrIds=${scrId}&count=${count}&lang=en-US&region=US`;
    const data = await fetchJson(url);
    const result = data?.finance?.result?.[0];
    const quotes = result?.quotes || [];
    return quotes.map((q) => ({
      symbol: q.symbol,
      shortName: q.shortName || q.longName || q.symbol,
      regularMarketPrice: q.regularMarketPrice,
      regularMarketChangePercent: q.regularMarketChangePercent,
      regularMarketVolume: q.regularMarketVolume,
      marketCap: q.marketCap,
      trailingPE: q.trailingPE,
      forwardPE: q.forwardPE,
      priceToBook: q.priceToBook,
      fiftyTwoWeekLowChangePercent: q.fiftyTwoWeekLowChangePercent,
      fiftyTwoWeekHighChangePercent: q.fiftyTwoWeekHighChangePercent,
      averageAnalystRating: q.averageAnalystRating,
      sector: q.sector,
      screenerSource: scrId,
    }));
  } catch (err) {
    // 单个榜单失败不应影响整体流程
    return [];
  }
}

// 汇总多个预设榜单，去重后返回全市场候选股票池
export async function getMarketCandidates(scrIds = PREDEFINED_SCREENERS, countPerScreener = 25) {
  const lists = await Promise.all(
    scrIds.map((id) => fetchScreener(id, countPerScreener))
  );
  const merged = new Map();
  for (const list of lists) {
    for (const item of list) {
      if (!item.symbol) continue;
      if (!merged.has(item.symbol)) {
        merged.set(item.symbol, item);
      } else {
        // 合并出现在多个榜单里的股票来源标签
        const existing = merged.get(item.symbol);
        existing.screenerSource = `${existing.screenerSource},${item.screenerSource}`;
      }
    }
  }
  return Array.from(merged.values());
}

// 批量获取实时报价（用于对候选股补齐字段，或对指定代码做快速查询）
export async function getQuotes(symbols) {
  if (!symbols || !symbols.length) return [];
  const chunks = [];
  for (let i = 0; i < symbols.length; i += 30) {
    chunks.push(symbols.slice(i, i + 30));
  }
  const all = [];
  for (const chunk of chunks) {
    try {
      const url = `${QUOTE_URL}?symbols=${chunk.join(",")}`;
      const data = await fetchJson(url);
      const results = data?.quoteResponse?.result || [];
      all.push(...results);
    } catch (err) {
      // 忽略单批失败
    }
  }
  return all;
}

// 获取单个股票更详细的基本面数据（财务概况、关键统计指标）
export async function getFundamentals(symbol) {
  try {
    const modules = "financialData,defaultKeyStatistics,summaryDetail,recommendationTrend,earningsTrend";
    const url = `${QUOTE_SUMMARY_URL}/${symbol}?modules=${modules}`;
    const data = await fetchJson(url);
    const result = data?.quoteSummary?.result?.[0];
    if (!result) return null;

    const fd = result.financialData || {};
    const ks = result.defaultKeyStatistics || {};
    const sd = result.summaryDetail || {};
    const rt = result.recommendationTrend?.trend?.[0] || {};

    const pick = (obj, key) => (obj?.[key]?.raw !== undefined ? obj[key].raw : obj?.[key] ?? null);

    return {
      symbol,
      targetMeanPrice: pick(fd, "targetMeanPrice"),
      recommendationKey: fd.recommendationKey,
      revenueGrowth: pick(fd, "revenueGrowth"),
      earningsGrowth: pick(fd, "earningsGrowth"),
      grossMargins: pick(fd, "grossMargins"),
      profitMargins: pick(fd, "profitMargins"),
      returnOnEquity: pick(fd, "returnOnEquity"),
      debtToEquity: pick(fd, "debtToEquity"),
      currentPrice: pick(fd, "currentPrice"),
      trailingPE: pick(sd, "trailingPE"),
      forwardPE: pick(sd, "forwardPE"),
      priceToBook: pick(ks, "priceToBook"),
      beta: pick(ks, "beta"),
      fiftyTwoWeekHigh: pick(sd, "fiftyTwoWeekHigh"),
      fiftyTwoWeekLow: pick(sd, "fiftyTwoWeekLow"),
      analystStrongBuy: rt.strongBuy ?? null,
      analystBuy: rt.buy ?? null,
      analystHold: rt.hold ?? null,
      analystSell: rt.sell ?? null,
      analystStrongSell: rt.strongSell ?? null,
    };
  } catch (err) {
    return null;
  }
}

// 按代码或名称搜索股票（用于用户手动输入模糊查询时补全代码）
export async function searchSymbol(query) {
  try {
    const url = `${SEARCH_URL}?q=${encodeURIComponent(query)}&quotesCount=5&newsCount=0`;
    const data = await fetchJson(url);
    return (data?.quotes || []).map((q) => ({
      symbol: q.symbol,
      shortname: q.shortname || q.longname,
      exchange: q.exchange,
    }));
  } catch (err) {
    return [];
  }
}
