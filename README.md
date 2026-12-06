# 小刘回声漂流瓶

**让心情，慢慢靠岸。** 听听以前走过这条路的人，都说了什么。

知乎黑客松 S3 · 赛道 02「AI × 陪伴与交互」。用户写下心情后，刘看山依据原话检索知乎公开回答、整理为回声。回声可查看原文节选和来源，也可收藏、制成卡片。

## 本地运行

需要 Node.js 24 与 pnpm 10。环境配置在服务端读取。

```powershell
pnpm install --frozen-lockfile --ignore-scripts
Copy-Item .env.example .env.local
# 在 .env.local 中填写你的知乎开放平台凭证
pnpm test
pnpm build
node --env-file=.env.local tree.mjs
```

打开 `http://127.0.0.1:8791/`。`tree.mjs` 同时负责主站页面与接口，生产环境使用 `pnpm start` 并通过进程环境注入配置。

- `ZHIHU_ACCESS_SECRET` 用于知乎热榜、站内搜索及 AI 整理。
- 启用知乎 OAuth 时配置 `ZHIHU_OAUTH_APP_ID`、`ZHIHU_OAUTH_APP_KEY`、`ZHIHU_OAUTH_REDIRECT_URI`。回调须与知乎平台登记的 HTTPS `/auth/callback` 地址完全一致。
- 可选 `HOST`、`PORT`、`MEMORY_DIR`。生产环境持久化数据库目录，设置 `COOKIE_SECURE=1`，HTTPS 代理保留主机名并避免缓存 API。
- 本地 `.env.local`、OAuth 配置文件、个人记录与数据库均应留在部署环境。

使用容器时将环境文件通过运行参数引入，并挂载 SQLite 数据目录。

```powershell
docker build -t xiao-liu-echo-bottle .
docker run --rm --env-file .env.local -v tree-data:/app/data -p 127.0.0.1:3000:3000 xiao-liu-echo-bottle
```

## 评审体验

1. 主页打开「投下我的心情」，写一段心情，情绪标签可跳过，按当前模式完成投放。
2. 漂流结束后，从「我的漂流瓶」查看回声，展开来源并打开知乎原回答。
3. 收藏一片回声，去顶部「回声墙」或「我的瓶仓」回看。也可从个人主页开启测试模拟账号，直接查看三只预置瓶的真实知乎回答。

个人版瓶仓保存在当前浏览器。测试账号的城市点位用于演示。真实 OAuth 回跳和跨账号联机须单独验收。Windows 桌宠可选，在同一电脑执行 `powershell -NoProfile -ExecutionPolicy Bypass -File desktop-pet/build.ps1` 后，从本地首页点击「随时陪着你」。

## 素材与实现

- 刘看山角色和开放能力来自 [知乎黑客松 S3](https://hackathon-s3.event.zhihu.com/)。回声节选提供来源，文字整理与原回答请以页面标注为准。
- 界面插图使用项目提供的素材。字体授权随 `public/ui/echo-letter-OFL.txt` 附带。
- 地球底图使用 [NASA Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/) 和 [NASA Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)，云层来自 [NOAA CPC / NASA SVS](https://svs.gsfc.nasa.gov/4439/)。
