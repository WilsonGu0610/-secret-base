require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const db = require("./db");
const { chatWithClaude } = require("./openrouter");

const app = express();
const PORT = process.env.PORT || 3000;
// 简单的访问密码，防止别人白嫖你的网站（可选，留空则不校验）
const SITE_PASSWORD = process.env.SITE_PASSWORD || "";

app.use(cors());
app.use(express.json({ limit: "15mb" })); // 放大限制以支持图片 base64
app.use(express.static(path.join(__dirname, "..", "public")));

function checkPassword(req, res, next) {
  if (!SITE_PASSWORD) return next();
  const provided = req.headers["x-site-password"];
  if (provided === SITE_PASSWORD) return next();
  return res.status(401).json({ error: "密码错误或未提供访问密码" });
}

// 获取历史消息
app.get("/api/history", checkPassword, async (req, res) => {
  try {
    const conversationId = req.query.conversationId || "default";
    const history = await db.getHistory(conversationId, 100);
    res.json({ history });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// 发送消息（文字 + 可选图片）
app.post("/api/chat", checkPassword, async (req, res) => {
  try {
    const {
      conversationId = "default",
      message = "",
      imageBase64 = null, // data:image/png;base64,....
    } = req.body;

    if (!message && !imageBase64) {
      return res.status(400).json({ error: "消息内容和图片不能同时为空" });
    }

    // 加载历史（用于上下文记忆）
    const rawHistory = await db.getHistory(conversationId, 30);
    const history = rawHistory.map((r) => ({
      role: r.role,
      content: r.content,
      image_url: r.image_url,
    }));

    // 加载长期记忆条目
    const memories = await db.getAllMemories();
    const memoryNotes = memories.map((m) => `- ${m.key}: ${m.value}`).join("\n");

    // 保存用户消息
    await db.addMessage(conversationId, "user", message, imageBase64);

    // 调用 Claude
    const reply = await chatWithClaude(history, message, imageBase64, memoryNotes);

    // 保存助手回复
    await db.addMessage(conversationId, "assistant", reply, null);

    res.json({ reply });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// 清空当前对话历史（不影响长期记忆条目）
app.post("/api/clear", checkPassword, async (req, res) => {
  try {
    const conversationId = req.body.conversationId || "default";
    await db.clearHistory(conversationId);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// 手动写入一条长期记忆（例如"用户喜欢被称呼为XX"）
app.post("/api/memory", checkPassword, async (req, res) => {
  try {
    const { key, value } = req.body;
    if (!key || !value) return res.status(400).json({ error: "key 和 value 不能为空" });
    await db.setMemory(key, value);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/memory", checkPassword, async (req, res) => {
  try {
    const memories = await db.getAllMemories();
    res.json({ memories });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/health", (req, res) => res.json({ ok: true }));

db.init().then(() => {
  app.listen(PORT, () => {
    console.log(`[server] 秘密基地已启动，监听端口 ${PORT}`);
  });
});
