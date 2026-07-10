const API_BASE = "";
let sitePassword = localStorage.getItem("site_password") || "";
let pendingImageDataUrl = null;
let pendingHoldingsImageDataUrl = null;
const CONVERSATION_ID = "default";

const $ = (sel) => document.querySelector(sel);

// ---------- 登录 ----------
const loginMask = $("#login-mask");
const app = $("#app");

async function tryEnter(password) {
  sitePassword = password;
  const ok = await fetch("/api/history?conversationId=" + CONVERSATION_ID, {
    headers: headers(),
  });
  if (ok.status === 401) {
    $("#login-error").textContent = "密码错误，请重试";
    return;
  }
  localStorage.setItem("site_password", password);
  loginMask.style.display = "none";
  app.style.display = "flex";
  loadHistory();
  initMarketWidgets();
}

$("#login-btn").addEventListener("click", () => {
  tryEnter($("#password-input").value.trim());
});
$("#password-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") tryEnter($("#password-input").value.trim());
});

// 页面加载时自动尝试（若之前已保存密码或本来无需密码）
tryEnter(sitePassword);

function headers(extra = {}) {
  return {
    "Content-Type": "application/json",
    "x-site-password": sitePassword,
    ...extra,
  };
}

// ---------- Tab 切换 ----------
const tabButtons = document.querySelectorAll(".tab-btn");
const tabPanels = {
  chat: $("#panel-chat"),
  market: $("#panel-market"),
  holdings: $("#panel-holdings"),
  stockpicker: $("#panel-stockpicker"),
};
let marketInited = false;
let holdingsInited = false;
let stockpickerInited = false;

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    Object.values(tabPanels).forEach((p) => p.classList.remove("active"));
    tabPanels[btn.dataset.tab].classList.add("active");

    if (btn.dataset.tab === "market" && !marketInited) {
      marketInited = true;
      renderTickerTape();
      renderAdvancedChart("NASDAQ:AAPL");
      loadWatchlist();
    }
    if (btn.dataset.tab === "holdings" && !holdingsInited) {
      holdingsInited = true;
      loadHoldings();
    }
    if (btn.dataset.tab === "stockpicker" && !stockpickerInited) {
      stockpickerInited = true;
      loadLatestScan();
    }
  });
});

// ---------- 聊天窗口 ----------
const chatWindow = $("#chat-window");
const textInput = $("#text-input");
const sendBtn = $("#send-btn");
const imageInput = $("#image-input");
const imagePreviewWrap = $("#image-preview-wrap");
const imagePreview = $("#image-preview");

function appendMessage(role, content, imageUrl) {
  const div = document.createElement("div");
  div.className = "msg " + role;
  const textNode = document.createElement("div");
  textNode.textContent = content || "";
  div.appendChild(textNode);
  if (imageUrl) {
    const img = document.createElement("img");
    img.src = imageUrl;
    div.appendChild(img);
  }
  chatWindow.appendChild(div);
  chatWindow.scrollTop = chatWindow.scrollHeight;
  return div;
}

async function loadHistory() {
  chatWindow.innerHTML = "";
  const res = await fetch("/api/history?conversationId=" + CONVERSATION_ID, {
    headers: headers(),
  });
  const data = await res.json();
  if (data.history) {
    data.history.forEach((m) => appendMessage(m.role, m.content, m.image_url));
  }
}

async function sendMessage() {
  const text = textInput.value.trim();
  if (!text && !pendingImageDataUrl) return;

  appendMessage("user", text, pendingImageDataUrl);
  const loadingDiv = appendMessage("assistant", "正在思考中...");
  loadingDiv.classList.add("loading");

  const imageBase64 = pendingImageDataUrl;
  textInput.value = "";
  textInput.style.height = "auto";
  clearImagePreview();
  sendBtn.disabled = true;

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        conversationId: CONVERSATION_ID,
        message: text,
        imageBase64,
      }),
    });
    const data = await res.json();
    loadingDiv.remove();
    if (data.error) {
      appendMessage("assistant", "⚠️ 出错了：" + data.error);
    } else {
      appendMessage("assistant", data.reply);
    }
  } catch (err) {
    loadingDiv.remove();
    appendMessage("assistant", "⚠️ 网络错误：" + err.message);
  } finally {
    sendBtn.disabled = false;
  }
}

sendBtn.addEventListener("click", sendMessage);
textInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
textInput.addEventListener("input", () => {
  textInput.style.height = "auto";
  textInput.style.height = textInput.scrollHeight + "px";
});

// ---------- 图片上传（聊天） ----------
imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    pendingImageDataUrl = reader.result;
    imagePreview.src = pendingImageDataUrl;
    imagePreviewWrap.style.display = "block";
  };
  reader.readAsDataURL(file);
});
$("#remove-image").addEventListener("click", clearImagePreview);
function clearImagePreview() {
  pendingImageDataUrl = null;
  imageInput.value = "";
  imagePreviewWrap.style.display = "none";
}

// ---------- 清空对话 ----------
$("#clear-btn").addEventListener("click", async () => {
  if (!confirm("确定要清空当前对话记录吗？（长期记忆不会被清除）")) return;
  await fetch("/api/clear", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ conversationId: CONVERSATION_ID }),
  });
  chatWindow.innerHTML = "";
});

// ---------- 长期记忆管理 ----------
const memoryModal = $("#memory-modal");
$("#memory-btn").addEventListener("click", async () => {
  memoryModal.style.display = "flex";
  await refreshMemoryList();
});
$("#memory-close-btn").addEventListener("click", () => {
  memoryModal.style.display = "none";
});
$("#memory-save-btn").addEventListener("click", async () => {
  const key = $("#memory-key").value.trim();
  const value = $("#memory-value").value.trim();
  if (!key || !value) return alert("标签和内容都要填写");
  await fetch("/api/memory", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ key, value }),
  });
  $("#memory-key").value = "";
  $("#memory-value").value = "";
  await refreshMemoryList();
});

async function refreshMemoryList() {
  const res = await fetch("/api/memory", { headers: headers() });
  const data = await res.json();
  const list = $("#memory-list");
  list.innerHTML = "";
  (data.memories || []).forEach((m) => {
    const div = document.createElement("div");
    div.className = "memory-item";
    div.textContent = `${m.key}：${m.value}`;
    list.appendChild(div);
  });
  if (!data.memories || data.memories.length === 0) {
    list.innerHTML = '<div class="memory-item">暂无记忆条目</div>';
  }
}

// ================= 行情面板（TradingView 官方嵌入组件） =================
// 说明：TradingView 官方出于安全策略，禁止其主站被 iframe 嵌入，
// 因此无法直接在本站内登录你的 TradingView 账号。
// 这里使用 TradingView 官方提供的可嵌入行情组件（Widget），
// 无需登录即可查看全球股票/加密货币/指数的实时价格与走势图，效果与登录查看基本一致。

function initMarketWidgets() {
  // 仅预热，实际渲染在第一次切换到"行情"标签时进行，避免登录前浪费资源
}

function renderTickerTape() {
  const container = $("#tv-ticker-tape");
  container.innerHTML = "";
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    symbols: [
      { proName: "FOREXCOM:SPXUSD", title: "标普500" },
      { proName: "NASDAQ:NDX", title: "纳斯达克100" },
      { proName: "NASDAQ:AAPL", title: "苹果" },
      { proName: "NASDAQ:TSLA", title: "特斯拉" },
      { proName: "NASDAQ:NVDA", title: "英伟达" },
      { proName: "SSE:000001", title: "上证指数" },
      { proName: "HKEX:700", title: "腾讯控股" },
      { proName: "BINANCE:BTCUSDT", title: "比特币" },
    ],
    showSymbolLogo: true,
    colorTheme: "light",
    isTransparent: true,
    displayMode: "adaptive",
    locale: "zh_CN",
  });
  const wrap = document.createElement("div");
  wrap.className = "tradingview-widget-container";
  wrap.appendChild(script);
  container.appendChild(wrap);
}

function renderAdvancedChart(symbol) {
  const container = $("#tv-chart-container");
  container.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "tradingview-widget-container";
  wrap.style.height = "100%";
  wrap.style.width = "100%";
  const inner = document.createElement("div");
  inner.className = "tradingview-widget-container__widget";
  inner.style.height = "100%";
  inner.style.width = "100%";
  wrap.appendChild(inner);

  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    autosize: true,
    symbol: symbol,
    interval: "D",
    timezone: "Asia/Shanghai",
    theme: "light",
    style: "1",
    locale: "zh_CN",
    withdateranges: true,
    allow_symbol_change: true,
    support_host: "https://www.tradingview.com",
  });
  wrap.appendChild(script);
  container.appendChild(wrap);
}

let currentSymbol = "NASDAQ:AAPL";

$("#symbol-go-btn").addEventListener("click", () => {
  const val = $("#symbol-input").value.trim();
  if (!val) return;
  currentSymbol = val;
  renderAdvancedChart(val);
});
$("#symbol-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("#symbol-go-btn").click();
});

// ---------- 自选股 ----------
const watchlistList = $("#watchlist-list");

$("#watchlist-add-btn").addEventListener("click", async () => {
  const val = ($("#symbol-input").value.trim()) || currentSymbol;
  if (!val) return;
  await fetch("/api/watchlist", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ symbol: val }),
  });
  loadWatchlist();
});

async function loadWatchlist() {
  const res = await fetch("/api/watchlist", { headers: headers() });
  const data = await res.json();
  renderWatchlist(data.watchlist || []);
}

function renderWatchlist(items) {
  watchlistList.innerHTML = "";
  if (!items.length) {
    watchlistList.innerHTML = '<div class="watchlist-empty">还没有自选股，试试在上方输入代码后点"⭐ 加入自选"</div>';
    return;
  }
  items.forEach((it) => {
    const card = document.createElement("div");
    card.className = "watchlist-card";
    card.innerHTML = `
      <button class="w-delete" title="移除">✕</button>
      <div class="w-symbol">${escapeHtml(it.symbol)}</div>
      <div class="w-widget" id="w-widget-${it.id}"></div>
    `;
    card.querySelector(".w-delete").addEventListener("click", async (e) => {
      e.stopPropagation();
      await fetch("/api/watchlist?id=" + it.id, { method: "DELETE", headers: headers() });
      loadWatchlist();
    });
    card.addEventListener("click", () => {
      currentSymbol = it.symbol;
      $("#symbol-input").value = it.symbol;
      renderAdvancedChart(it.symbol);
    });
    watchlistList.appendChild(card);
    renderMiniQuote(`w-widget-${it.id}`, it.symbol);
  });
}

function renderMiniQuote(containerId, symbol) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const wrap = document.createElement("div");
  wrap.className = "tradingview-widget-container";
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-single-quote.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    symbol: symbol,
    colorTheme: "light",
    isTransparent: true,
    locale: "zh_CN",
    width: "100%",
  });
  wrap.appendChild(script);
  el.appendChild(wrap);
}

// ================= 持仓面板 =================
const holdingsList = $("#holdings-list");
const holdingsImageInput = $("#holdings-image-input");
const holdingsImportStatus = $("#holdings-import-status");
const holdingsPreview = $("#holdings-preview");
const holdingsPreviewList = $("#holdings-preview-list");
const holdingsManualForm = $("#holdings-manual-form");

async function loadHoldings() {
  const res = await fetch("/api/holdings", { headers: headers() });
  const data = await res.json();
  renderHoldingsList(data.holdings || []);
}

function renderHoldingsList(holdings) {
  holdingsList.innerHTML = "";
  if (!holdings.length) {
    holdingsList.innerHTML = '<div class="holdings-empty">暂无持仓记录，试试上传一张持仓截图自动识别，或手动添加 📈</div>';
    return;
  }
  holdings.forEach((h) => {
    const card = document.createElement("div");
    card.className = "holding-card";
    card.innerHTML = `
      <button class="h-delete" title="删除">✕</button>
      <div class="h-symbol">${escapeHtml(h.symbol)}</div>
      <div class="h-name">${escapeHtml(h.name || "")}</div>
      <div class="h-row"><span>数量</span><span>${h.quantity ?? "-"}</span></div>
      <div class="h-row"><span>成本价</span><span>${h.cost_price != null ? h.cost_price : "-"} ${escapeHtml(h.currency || "")}</span></div>
      ${h.note ? `<div class="h-note">${escapeHtml(h.note)}</div>` : ""}
    `;
    card.querySelector(".h-delete").addEventListener("click", async () => {
      await fetch("/api/holdings?id=" + h.id, { method: "DELETE", headers: headers() });
      loadHoldings();
    });
    holdingsList.appendChild(card);
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// ---------- 导入持仓截图 ----------
holdingsImageInput.addEventListener("change", () => {
  const file = holdingsImageInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    pendingHoldingsImageDataUrl = reader.result;
    await importHoldingsFromImage(pendingHoldingsImageDataUrl);
  };
  reader.readAsDataURL(file);
  holdingsImageInput.value = "";
});

async function importHoldingsFromImage(imageBase64) {
  holdingsImportStatus.style.display = "block";
  holdingsImportStatus.textContent = "🔍 正在识别持仓截图，请稍候...";
  holdingsPreview.style.display = "none";
  try {
    const res = await fetch("/api/holdings-import", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ imageBase64 }),
    });
    const data = await res.json();
    if (data.error) {
      holdingsImportStatus.textContent = "⚠️ 识别失败：" + data.error;
      return;
    }
    if (!data.items || !data.items.length) {
      holdingsImportStatus.textContent = "🤔 没有从图片中识别到持仓信息，请换一张更清晰的截图试试。";
      return;
    }
    holdingsImportStatus.textContent = `✅ 识别到 ${data.items.length} 条持仓，请在下方确认/编辑后保存。`;
    renderHoldingsPreview(data.items);
  } catch (err) {
    holdingsImportStatus.textContent = "⚠️ 网络错误：" + err.message;
  }
}

let currentPreviewItems = [];
function renderHoldingsPreview(items) {
  currentPreviewItems = items;
  holdingsPreviewList.innerHTML = "";
  items.forEach((it, idx) => {
    const row = document.createElement("div");
    row.className = "holdings-preview-item";
    row.innerHTML = `
      <input data-field="symbol" data-idx="${idx}" value="${escapeAttr(it.symbol)}" placeholder="代码" />
      <input data-field="name" data-idx="${idx}" value="${escapeAttr(it.name)}" placeholder="名称" />
      <input data-field="quantity" data-idx="${idx}" type="number" value="${it.quantity}" placeholder="数量" />
      <input data-field="cost_price" data-idx="${idx}" type="number" value="${it.cost_price ?? ""}" placeholder="成本价" />
      <input data-field="currency" data-idx="${idx}" value="${escapeAttr(it.currency)}" placeholder="货币" />
    `;
    holdingsPreviewList.appendChild(row);
  });
  holdingsPreviewList.querySelectorAll("input").forEach((inp) => {
    inp.addEventListener("input", () => {
      const idx = Number(inp.dataset.idx);
      const field = inp.dataset.field;
      currentPreviewItems[idx][field] = field === "quantity" || field === "cost_price" ? Number(inp.value) : inp.value;
    });
  });
  holdingsPreview.style.display = "block";
}

function escapeAttr(str) {
  return String(str ?? "").replace(/"/g, "&quot;");
}

$("#holdings-preview-save-btn").addEventListener("click", async () => {
  const items = currentPreviewItems.filter((it) => it.symbol && it.symbol.trim());
  if (!items.length) return alert("没有可保存的持仓");
  await fetch("/api/holdings", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ items }),
  });
  holdingsPreview.style.display = "none";
  holdingsImportStatus.style.display = "none";
  loadHoldings();
});
$("#holdings-preview-cancel-btn").addEventListener("click", () => {
  holdingsPreview.style.display = "none";
  holdingsImportStatus.style.display = "none";
});

// ---------- 手动添加 ----------
$("#holdings-manual-btn").addEventListener("click", () => {
  holdingsManualForm.style.display = holdingsManualForm.style.display === "flex" ? "none" : "flex";
});
$("#manual-cancel-btn").addEventListener("click", () => {
  holdingsManualForm.style.display = "none";
});
$("#manual-save-btn").addEventListener("click", async () => {
  const symbol = $("#manual-symbol").value.trim();
  if (!symbol) return alert("代码不能为空");
  const body = {
    symbol,
    name: $("#manual-name").value.trim(),
    quantity: Number($("#manual-quantity").value) || 0,
    cost_price: $("#manual-cost").value ? Number($("#manual-cost").value) : null,
    currency: $("#manual-currency").value.trim() || "CNY",
  };
  await fetch("/api/holdings", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  ["#manual-symbol", "#manual-name", "#manual-quantity", "#manual-cost", "#manual-currency"].forEach(
    (sel) => ($(sel).value = "")
  );
  holdingsManualForm.style.display = "none";
  loadHoldings();
});

// ---------- 清空持仓 ----------
$("#holdings-clear-btn").addEventListener("click", async () => {
  if (!confirm("确定要清空所有持仓记录吗？")) return;
  await fetch("/api/holdings?all=1", { method: "DELETE", headers: headers() });
  loadHoldings();
});

// ================= AI 选股专家面板 =================
const stockScanBtn = $("#stock-scan-btn");
const stockScanStatus = $("#stock-scan-status");
const stockScanLog = $("#stock-scan-log");
const stockPicksList = $("#stock-picks-list");

async function loadLatestScan() {
  try {
    const res = await fetch("/api/stock-picks", { headers: headers() });
    const data = await res.json();
    if (data.scan) {
      renderScan(data.scan);
    } else {
      stockPicksList.innerHTML = '<div class="stock-picks-empty">还没有扫描记录，点击上方"🚀 开始全市场扫描"，让 AI 帮你从美股全市场里挑几支值得研究的股票。</div>';
    }
  } catch (err) {
    stockPicksList.innerHTML = `<div class="stock-picks-empty">加载失败：${escapeHtml(err.message)}</div>`;
  }
}

stockScanBtn.addEventListener("click", async () => {
  stockScanBtn.disabled = true;
  stockScanBtn.textContent = "🤖 AI 正在扫描全市场，请稍候（可能需要 1-3 分钟）...";
  stockScanStatus.style.display = "block";
  stockScanStatus.textContent = "📡 正在拉取全市场候选股票并启动 AI 深度研究，请不要关闭页面...";
  stockScanLog.style.display = "none";
  stockPicksList.innerHTML = "";

  try {
    const res = await fetch("/api/stock-scan", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (data.error) {
      stockScanStatus.textContent = "⚠️ 扫描失败：" + data.error;
      return;
    }
    stockScanStatus.textContent = "✅ 扫描完成！";
    renderScan(data.scan);
  } catch (err) {
    stockScanStatus.textContent = "⚠️ 网络错误：" + err.message;
  } finally {
    stockScanBtn.disabled = false;
    stockScanBtn.textContent = "🚀 开始全市场扫描";
  }
});

function renderScan(scan) {
  if (scan.log) {
    stockScanLog.style.display = "block";
    stockScanLog.textContent = scan.log;
  }
  stockScanStatus.style.display = "block";
  const time = scan.finished_at || scan.created_at || "";
  stockScanStatus.textContent = `📅 最近一次扫描：${time}（状态：${translateStatus(scan.status)}，候选股数量：${scan.candidate_count ?? "-"}）`;

  const picks = scan.picks || [];
  stockPicksList.innerHTML = "";
  if (!picks.length) {
    stockPicksList.innerHTML = '<div class="stock-picks-empty">本次扫描没有生成精选结果。</div>';
    return;
  }

  const ranked = picks.filter((p) => p.rank !== null && p.rank !== undefined).sort((a, b) => a.rank - b.rank);
  const others = picks.filter((p) => p.rank === null || p.rank === undefined);

  [...ranked, ...others].forEach((p) => {
    const card = document.createElement("div");
    card.className = "stock-pick-card verdict-" + (p.verdict || "hold");
    card.innerHTML = `
      <div class="pick-header">
        ${p.rank ? `<span class="pick-rank">#${p.rank}</span>` : ""}
        <span class="pick-symbol">${escapeHtml(p.symbol)}</span>
        <span class="pick-name">${escapeHtml(p.name || "")}</span>
        <span class="pick-verdict verdict-tag-${p.verdict || "hold"}">${translateVerdict(p.verdict)}</span>
        <span class="pick-score">评分 ${p.score ?? "-"}/10</span>
      </div>
      ${p.final_reasoning ? `<div class="pick-final-reasoning">🏆 ${escapeHtml(p.final_reasoning)}</div>` : ""}
      <div class="pick-reasoning"><strong>分析理由：</strong>${escapeHtml(p.reasoning || "")}</div>
      ${p.catalysts ? `<div class="pick-catalysts"><strong>潜在催化剂：</strong>${escapeHtml(p.catalysts)}</div>` : ""}
      ${p.risks ? `<div class="pick-risks"><strong>风险提示：</strong>${escapeHtml(p.risks)}</div>` : ""}
    `;
    stockPicksList.appendChild(card);
  });
}

function translateStatus(status) {
  return { running: "进行中", done: "已完成", error: "出错" }[status] || status;
}
function translateVerdict(verdict) {
  return { buy: "建议买入", hold: "观望", avoid: "回避" }[verdict] || verdict || "-";
}
