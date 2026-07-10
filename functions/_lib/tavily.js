// Tavily Search API 封装：让 AI Agent 具备"自主阅读网页"的能力
const TAVILY_API_URL = "https://api.tavily.com/search";

export async function webSearch(env, query, maxResults = 5) {
  const apiKey = env.TAVILY_API_KEY;
  if (!apiKey) {
    return "错误：未配置 TAVILY_API_KEY 环境变量，无法进行网页搜索。";
  }
  try {
    const resp = await fetch(TAVILY_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: Math.min(Math.max(maxResults, 1), 10),
        search_depth: "basic",
        include_answer: true,
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      return `搜索请求失败 (HTTP ${resp.status}): ${errText}`;
    }
    const data = await resp.json();
    let output = "";
    if (data.answer) {
      output += `摘要答案: ${data.answer}\n\n`;
    }
    if (Array.isArray(data.results) && data.results.length > 0) {
      data.results.forEach((r, idx) => {
        output += `${idx + 1}. ${r.title}\n   链接: ${r.url}\n   内容: ${(r.content || "").slice(0, 500)}\n\n`;
      });
    } else {
      output += "未找到相关结果。";
    }
    return output;
  } catch (err) {
    return `搜索时发生错误: ${err.message}`;
  }
}
