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
