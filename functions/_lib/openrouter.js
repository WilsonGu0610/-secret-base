const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

export async function chatWithClaude(env, history, userMessage, imageBase64DataUrl, memoryNotes) {
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("缺少 OPENROUTER_API_KEY 环境变量，请先在 Cloudflare Pages 设置里配置。");
  }
  const model = env.OPENROUTER_MODEL || "anthropic/claude-sonnet-4";
  const systemPrompt =
    env.SYSTEM_PROMPT ||
    "你是用户的私人 AI 助手，运行在用户的专属网站'秘密基地'上。请用简体中文回复，风格自然、直接、有帮助。你可以记住用户之前告诉过你的信息（会通过对话历史和记忆条目提供给你）。";

  const messages = [];
  let sys = systemPrompt;
  if (memoryNotes) {
    sys += `\n\n以下是你对用户的长期记忆，请结合这些信息回复：\n${memoryNotes}`;
  }
  messages.push({ role: "system", content: sys });

  for (const m of history) {
    if (m.image_url) {
      messages.push({
        role: m.role,
        content: [
          { type: "text", text: m.content || "" },
          { type: "image_url", image_url: { url: m.image_url } },
        ],
      });
    } else {
      messages.push({ role: m.role, content: m.content });
    }
  }

  if (imageBase64DataUrl) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: userMessage || "请看看这张图片。" },
        { type: "image_url", image_url: { url: imageBase64DataUrl } },
      ],
    });
  } else {
    messages.push({ role: "user", content: userMessage });
  }

  const resp = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://secret-base.pages.dev",
      "X-Title": "Secret Base",
    },
    body: JSON.stringify({ model, messages }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenRouter 请求失败 (${resp.status}): ${errText}`);
  }

  const data = await resp.json();
  const reply = data.choices?.[0]?.message?.content;
  if (!reply) {
    throw new Error("OpenRouter 返回了空结果：" + JSON.stringify(data));
  }
  return reply;
}

// 使用视觉模型识别持仓截图（券商 App / TradingView 截图等），提取为结构化持仓列表
export async function extractHoldingsFromImage(env, imageBase64DataUrl) {
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("缺少 OPENROUTER_API_KEY 环境变量，请先在 Cloudflare Pages 设置里配置。");
  }
  const model = env.OPENROUTER_MODEL || "anthropic/claude-sonnet-4";

  const prompt = `你是一个专业的持仓截图识别助手。用户会上传一张股票/基金/加密货币持仓截图（可能来自券商 App、TradingView 或其他行情软件）。
请仔细识别图片中的每一条持仓记录，尽可能准确地提取以下字段：
- symbol：股票/资产代码或名称缩写（如 AAPL、00700、BTC）
- name：股票/资产全称（如识别不到可留空字符串）
- quantity：持仓数量（数字，如识别不到用 0）
- cost_price：成本价/买入价（数字，如识别不到用 null）
- currency：货币单位（如 CNY、USD、HKD，识别不到默认 CNY）
- note：其他备注信息（如识别不到留空字符串）

请只输出一个 JSON 数组，不要输出任何其他文字、解释或 markdown 代码块标记。格式示例：
[{"symbol":"AAPL","name":"苹果","quantity":10,"cost_price":150.5,"currency":"USD","note":""}]
如果图片中完全没有可识别的持仓信息，请输出空数组 []。`;

  const resp = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://secret-base.pages.dev",
      "X-Title": "Secret Base",
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: imageBase64DataUrl } },
          ],
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenRouter 请求失败 (${resp.status}): ${errText}`);
  }

  const data = await resp.json();
  const raw = data.choices?.[0]?.message?.content;
  if (!raw) {
    throw new Error("OpenRouter 返回了空结果：" + JSON.stringify(data));
  }

  // 尝试从返回内容中提取 JSON 数组（防止模型附带多余文字或代码块标记）
  let jsonText = raw.trim();
  const codeBlockMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (codeBlockMatch) {
    jsonText = codeBlockMatch[1].trim();
  }
  const arrayStart = jsonText.indexOf("[");
  const arrayEnd = jsonText.lastIndexOf("]");
  if (arrayStart !== -1 && arrayEnd !== -1 && arrayEnd > arrayStart) {
    jsonText = jsonText.slice(arrayStart, arrayEnd + 1);
  }

  let items;
  try {
    items = JSON.parse(jsonText);
  } catch (e) {
    throw new Error("识别结果解析失败，AI 原始返回：" + raw);
  }
  if (!Array.isArray(items)) {
    throw new Error("识别结果格式不正确（不是数组）");
  }

  return items.map((it) => ({
    symbol: String(it.symbol || "").trim(),
    name: it.name ? String(it.name).trim() : "",
    quantity: Number(it.quantity) || 0,
    cost_price: it.cost_price !== undefined && it.cost_price !== null && it.cost_price !== "" ? Number(it.cost_price) : null,
    currency: it.currency ? String(it.currency).trim() : "CNY",
    note: it.note ? String(it.note).trim() : "",
  })).filter((it) => it.symbol);
}
