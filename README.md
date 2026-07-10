# 🕵️ 秘密基地

一个私人 AI 网站：集成文字对话（Claude）、看图识图、长期记忆存储，基于 **Cloudflare Pages + Functions + D1**
构建 —— 全部免费，**在中国大陆无需 VPN 即可直接访问**（控制台和最终网站域名均可直连）。

## 功能

- 💬 与 Claude（通过 OpenRouter）对话，支持上下文记忆
- 📷 上传图片，让 Claude 帮你识图/分析
- 🧠 长期记忆条目（例如"我喜欢被称呼为 XX"），自动附加到每次对话中
- 🔐 可选访问密码，防止别人白嫖你的网站
- 💾 对话历史持久化存储在 Cloudflare D1（免费云端 SQLite），永久保存

## 架构说明

```
浏览器(中国大陆) --直连--> Cloudflare Pages 域名 --Cloudflare 全球边缘节点--> OpenRouter --> Claude
                                    |
                                    v
                              Cloudflare D1（存储对话记录/长期记忆）
```

Cloudflare 的边缘节点在全球分布，从边缘节点发起的 OpenRouter/Claude 请求不受"大陆 IP 区域限制"，
同时 Cloudflare 的域名和控制台在国内一般可以直接访问，因此整体链路无需 VPN。

## 本地开发

```bash
npm install
```

创建 `.dev.vars` 文件（本地专用，不会被提交到 git）：

```
OPENROUTER_API_KEY=你的OpenRouter密钥
OPENROUTER_MODEL=anthropic/claude-sonnet-4
SITE_PASSWORD=
```

启动本地开发服务器（自动模拟 D1 数据库）：

```bash
npm run dev
```

打开浏览器访问 http://127.0.0.1:8788

> ⚠️ 注意：如果你本机所在网络是中国大陆 IP，本地直接调用 Claude 会遇到
> `This model is not available in your region` 错误——这是预期行为，只有
> 部署到 Cloudflare 之后，请求经由 Cloudflare 边缘节点转发才能正常使用。

## 部署到 Cloudflare Pages（免费，国内直连）

### 第 1 步：注册 Cloudflare

前往 https://dash.cloudflare.com/sign-up 注册（免费，无需信用卡）。

### 第 2 步：创建 D1 数据库

1. 登录 Cloudflare 控制台，左侧菜单找到 **Workers & Pages** → **D1 SQL Database**
2. 点击 **Create Database**，命名为 `secret_base_db`，创建完成
3. 记下数据库详情页里的 **Database ID**（形如 `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`）
4. 打开项目里的 `wrangler.toml`，把 `database_id` 的值替换成你刚记下的 ID

### 第 3 步：把代码推送到 GitHub

（如果还没做）在 `secret-base` 文件夹里：

```bash
git init
git add .
git commit -m "init: 秘密基地"
```

然后在 GitHub 新建一个仓库（可设为 Private），推送代码上去。

### 第 4 步：创建 Cloudflare Pages 项目

1. Cloudflare 控制台 → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**
2. 选择你刚推送的 GitHub 仓库并授权
3. 构建配置：
   - **Framework preset**: None
   - **Build command**: 留空（不需要构建）
   - **Build output directory**: `public`
4. 点击 **Save and Deploy**，等待部署完成（约 1 分钟）

### 第 5 步：绑定 D1 数据库

1. 部署完成后，进入该 Pages 项目 → **Settings** → **Functions** → **D1 database bindings**
2. 点击 **Add binding**：
   - Variable name: `DB`
   - D1 database: 选择你在第 2 步创建的 `secret_base_db`
3. 保存

### 第 6 步：配置环境变量

同样在 **Settings** → **Environment variables**，添加：

- `OPENROUTER_API_KEY`：你的 OpenRouter Key（去 https://openrouter.ai/keys 复制）
- `OPENROUTER_MODEL`：`anthropic/claude-sonnet-4`（或你想用的其他模型）
- `SITE_PASSWORD`：给自己网站设置一个访问密码（推荐设置，防止被别人白嫖）

记得同时给 **Production** 和 **Preview** 环境都配置一份。

### 第 7 步：重新部署使配置生效

回到 Pages 项目的 **Deployments** 页面，点击最新一次部署右侧的 **⋯** → **Retry deployment**，
让新的环境变量和数据库绑定生效。

部署完成后，Cloudflare 会给你一个形如 `https://secret-base-xxx.pages.dev` 的网址，
这就是你的"秘密基地"，在国内直接打开浏览器访问即可，无需 VPN。

> 💡 如果你有自己的域名，也可以在 Pages 项目的 **Custom domains** 里绑定自定义域名，
> 体验更好（前提是该域名没有被大陆网络屏蔽）。

## 目录结构

```
secret-base/
├── functions/
│   ├── _lib/
│   │   ├── auth.js         # 密码校验
│   │   ├── db.js           # D1 数据库操作封装
│   │   └── openrouter.js   # 调用 Claude（通过 OpenRouter）
│   └── api/
│       ├── chat.js         # POST 聊天接口
│       ├── history.js      # GET 历史记录
│       ├── clear.js        # POST 清空对话
│       ├── memory.js       # GET/POST 长期记忆
│       └── health.js       # 健康检查
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── wrangler.toml            # Cloudflare 配置（D1 绑定等）
├── .dev.vars                # 本地开发环境变量（不提交 git）
└── package.json
```

## 常见问题

**Q: 为什么本地测试报错 "This model is not available in your region"？**
A: 说明你的电脑当前出口 IP 在中国大陆，Anthropic 官方对大陆 IP 有地区限制。
这是预期现象，部署到 Cloudflare Pages 后，请求经由 Cloudflare 全球边缘节点转发，
不受此限制。

**Q: 想换成便宜/免费的国产模型怎么办？**
A: 修改 `OPENROUTER_MODEL` 环境变量即可，例如换成 `deepseek/deepseek-chat`
（无需看图场景）。也可以直接改造 `functions/_lib/openrouter.js` 对接智谱/阿里云百炼等国产 API。

**Q: 忘记访问密码了怎么办？**
A: 去 Cloudflare Pages 项目的环境变量里修改/清空 `SITE_PASSWORD`，重新部署即可。

**Q: 数据会不会丢失？**
A: 所有聊天记录和长期记忆都存储在 Cloudflare D1 云端数据库中，只要不手动删除数据库，
数据永久保存，不受 Pages 项目重新部署影响。
