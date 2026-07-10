# 🕵️ 秘密基地

一个私人 AI 网站：集成文字对话（Claude）、看图识图、长期记忆存储，部署在海外服务器上，
**在中国大陆无需 VPN 即可直接访问**。

## 功能

- 💬 与 Claude（通过 OpenRouter）对话，支持上下文记忆
- 📷 上传图片，让 Claude 帮你识图/分析
- 🧠 长期记忆条目（例如"我喜欢被称呼为 XX"），会自动附加到每次对话中
- 🔐 可选访问密码，防止别人白嫖你的网站
- 💾 对话历史持久化存储（本地 SQLite 或 Turso 云端数据库）

## 本地开发

\`\`\`bash
npm install
cp .env.example .env   # 然后编辑 .env 填入你的 OPENROUTER_API_KEY
npm start
\`\`\`

打开浏览器访问 http://localhost:3000

> ⚠️ 注意：如果你本机所在网络是中国大陆 IP，直接在本地调用 Claude 会遇到
> `This model is not available in your region` 错误——这是预期行为，
> 只有部署到海外服务器（如下方 Render 部署）之后才能正常使用。

## 部署到 Render（免费，海外服务器，国内直连）

### 第 1 步：注册 Render

前往 https://render.com 使用 GitHub 账号注册（免费）。

### 第 2 步：把代码推送到 GitHub

在这个 `secret-base` 文件夹里执行：

\`\`\`bash
git init
git add .
git commit -m "init: 秘密基地"
\`\`\`

然后在 GitHub 新建一个仓库（可以设为 Private 私有仓库），把代码推送上去。

### 第 3 步：在 Render 新建 Web Service

1. Render 控制台点击 **New +** → **Web Service**
2. 选择你刚刚推送的 GitHub 仓库
3. Render 会自动识别到 `render.yaml`，按提示确认即可
4. 在环境变量（Environment）页面填入：
   - `OPENROUTER_API_KEY`：你的 OpenRouter Key（去 https://openrouter.ai/keys 复制）
   - `SITE_PASSWORD`：给自己网站设置一个访问密码（推荐设置，防止被别人白嫖）
   - `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`：见下方"记忆持久化"部分（可先不填，后续再补）
5. 点击 **Create Web Service**，等待部署完成（约 2-5 分钟）
6. 部署完成后 Render 会给你一个形如 `https://secret-base-xxxx.onrender.com` 的网址，
   这就是你的"秘密基地"网址，在国内直接打开浏览器访问即可，无需 VPN。

> 💡 Render 免费套餐特点：闲置 15 分钟后会自动休眠，休眠后第一次访问需要等待
> 30 秒左右唤醒，之后就正常了。如果你不想有唤醒等待，可以升级到付费套餐（$7/月起）。

### 第 4 步：让记忆真正"永久"保存（推荐，免费）

Render 免费套餐的磁盘不保证持久化（重新部署会重置），如果你希望记忆和聊天记录
**永久保存、随时可查**，需要接入 Turso 免费云数据库：

1. 前往 https://turso.tech 注册（免费，无需信用卡）
2. 创建一个新数据库（Create Database），起个名字，选择离你近的区域
3. 在数据库详情页找到：
   - **Database URL**（形如 `libsql://xxxx.turso.io`）
   - 点击 **Create Token** 生成一个 **Auth Token**
4. 回到 Render 的环境变量页面，把这两个值分别填入：
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
5. 点击 **Manual Deploy → Deploy latest commit** 重新部署一次即可生效

配置完成后，无论 Render 服务器重启多少次，你的聊天记录和长期记忆都会保存在 Turso 云端，
永久不丢失。

## 目录结构

\`\`\`
secret-base/
├── server/
│   ├── index.js       # Express 主服务，路由入口
│   ├── db.js           # 数据库模块（本地 SQLite / Turso 自动切换）
│   └── openrouter.js   # 调用 Claude（通过 OpenRouter）
├── public/
│   ├── index.html      # 页面结构
│   ├── style.css        # 样式
│   └── app.js            # 前端交互逻辑
├── .env.example
├── render.yaml           # Render 一键部署配置
└── package.json
\`\`\`

## 常见问题

**Q: 为什么本地测试报错 "This model is not available in your region"？**
A: 说明你的电脑当前出口 IP 在中国大陆，Anthropic 官方对大陆 IP 有地区限制。
这是预期现象，部署到 Render（服务器在海外）后，从大陆访问你的网站域名时，
是 Render 的海外服务器去调用 Claude，不受此限制。

**Q: 想换成便宜/免费的国产模型怎么办？**
A: 修改 `OPENROUTER_MODEL` 环境变量即可，例如换成 `deepseek/deepseek-chat`
（无需看图场景）。也可以后续改造 `server/openrouter.js` 直接对接智谱/阿里云百炼等国产 API。

**Q: 忘记访问密码了怎么办？**
A: 去 Render 环境变量里修改/清空 `SITE_PASSWORD` 并重新部署即可。
