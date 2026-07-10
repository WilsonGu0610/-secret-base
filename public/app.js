const API_BASE = "";
let sitePassword = localStorage.getItem("site_password") || "";
let pendingImageDataUrl = null;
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

// ---------- 图片上传 ----------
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
