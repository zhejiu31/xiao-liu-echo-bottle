小刘回声漂流瓶
你的树洞，会响起回声

听听以前走过这条路的人，都说了什么。
知乎里过去留下的真实经历回到此刻，成为回声。树洞负责匿名和安心表达，回声负责陪伴。参赛方向为 AI × 陪伴与交互。

使用 pnpm build 后 pnpm start，勿用 next start。首页由自定义 Node 服务提供。个人版瓶仓保存在浏览器，知乎账号登录后的瓶仓保存在服务端记忆数据库，计数、模式与私聊保存在 data/tree.sqlite。备份并持久化 data，生产设 COOKIE_SECURE=1。运营在服务器执行 pnpm feedback 查看客服反馈。角色素材来自知乎，公开前核对授权。

主站知乎登录使用根目录 oauth.config.mjs 中的应用 ID 与 App Key。此文件不纳入版本控制，独立部署时须随项目安全复制。部署后把已在知乎开放平台登记的公网 HTTPS 地址写到 ZHIHU_OAUTH_REDIRECT_URI，格式为 https://域名/auth/callback。知乎用户关注与创作接口还需要 ZHIHU_ACCESS_SECRET。浏览器右上角头像进入账号页，可查看昵称、头像、关注和创作并分页加载。未完成公网回调配置时，账号页显示等待部署。
开发与部署

安装 pnpm。ZHIHU_ACCESS_SECRET 用于知乎热榜、回声检索和登录用户的公开资料接口。OAuth 应用 ID 与 App Key 已放在不纳入版本控制的 oauth.config.mjs 中。部署时可用服务端环境变量覆盖。
ZHIHU_OAUTH_REDIRECT_URI 必须填写已登记的 https://你的域名/auth/callback。
本地执行
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm build
pnpm start
默认端口 8791。仅热榜可在 HTTP 本地测试。生产需 HTTPS 反向代理到 Node 服务，保留原始 Host，代理日志勿记录回调参数，勿缓存 /api 下的响应。

容器部署
docker build -t zhihu-reader .
docker run -v tree-data:/app/data --env-file .env.local -p 127.0.0.1:3000:3000 zhihu-reader

知乎 CLI capabilities 确认 hot、me followees、me contents 的接口路径。网站直接请求知乎开放平台。个人列表同时携带应用 Access Secret 和当前授权用户的 X-OAuth-Token。每页 12 条，使用 Paging.NextOffset，保留字符串精度。
登录只显示公开资料。OAuth Token 暂存在 Node 服务端内存，浏览器仅持会话 Cookie。会话最长一天，且不超过授权时长。重启需重新登录。仅支持单实例常驻进程，多实例或 Serverless 需先改用共享会话存储。
知乎 CLI 所附文档提示部分授权回调可能缺少 state。本项目始终验证 state 和发起登录的浏览器。缺失时停止登录，需向知乎确认支持，勿关闭校验。
自动化测试模拟授权。上线前用两个真实账号分别确认头像、昵称、关注和创作，加载下一页并退出。

Windows 桌宠

在项目目录运行 powershell -NoProfile -ExecutionPolicy Bypass -File desktop-pet/build.ps1
再用 pnpm start 启动网站，打开 http://127.0.0.1:8791/，点击首页的「随时陪着你」。
桌宠可以独立于网页窗口保持置顶。对话、打捞、投瓶会通过启动桌宠的浏览器和账号完成。
浏览器关掉后可重新打开原浏览器继续。只支持同一台电脑上的 Windows 和本地网站。
