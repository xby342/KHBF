# 销售客户拜访看板

## 运行（单机 / 局域网）

```bash
npm install
npm start                 # 本地入口 scripts/local-server.js，静态页面在 public/，默认 http://localhost:8787
PORT=3000 DATA_DIR=/var/lib/visit-data npm start
```

本地服务默认只监听 127.0.0.1；需要局域网访问时设置 `HOST=0.0.0.0`，但此时是明文 HTTP，登录密码会在网络上明文传输，建议只在可信网络使用或放在 HTTPS 反向代理之后。

需要 Node 20+。未设置 `DATABASE_URL` 时，同步数据保存在本地 PGlite（`DATA_DIR/pglite`）；设置后使用 Postgres（迁移见 `migrations/`，构建时由 `scripts/migrate.mjs` 执行）。同一局域网内手机访问 `http://电脑IP:8787` 即可。

## 账号密码登录

页面和所有 `/api/*` 接口都需要先登录；未登录访问页面会跳转到登录页，访问接口返回 401。账号、密码哈希和会话密钥只从环境变量（线上为平台 Secrets）读取，仓库里没有任何默认账号或密码；三个变量缺一不可，缺失时登录接口返回 503（拒绝登录）。

| 变量名 | 说明 |
| --- | --- |
| `APP_USERNAME` | 登录账号 |
| `APP_PASSWORD_HASH` | 密码的 scrypt 哈希，用 `node scripts/hash-password.mjs` 生成（交互输入密码，不回显，至少 10 位） |
| `SESSION_SECRET` | 至少 32 位随机字符串，用于签名会话，可用 `node scripts/hash-password.mjs --session-secret` 生成 |
| `SESSION_TTL_HOURS` | 可选，会话有效小时数，默认 12，最大 720 |

- 会话是签名 Cookie（HttpOnly、SameSite=Strict，HTTPS 下带 Secure），到期后需重新登录；页面右上角「退出登录」会清除 Cookie 和本机离线缓存。修改 `APP_PASSWORD_HASH` 会让所有已登录会话失效。
- 同一 IP 连续输错 10 次密码会被锁定 15 分钟。
- 本地开发：参考 `.env.example`（只有变量名和格式说明，不含真实值）。例如：`set -a; . ./.env.local; set +a; npm start`，其中 `.env.local` 已被 `.gitignore` 忽略。
- 页面源码在 `app/`，由 `scripts/build-assets.mjs` 打包进 `lib/assets.generated.js`，并经 `/api/page` 在登录后才返回；修改 `app/` 后需运行 `npm run build`（或 `node scripts/build-assets.mjs`）并提交生成文件。`public/` 下只有登录页、图标、manifest 和 service worker。

## 多端联网同步

1. 把整个目录部署到一台公网可访问的机器（云服务器、Railway/Render/Fly 等支持 Node 的平台均可），并用 HTTPS 对外提供访问（Caddy / Nginx 反向代理即可）。
2. 在电脑上打开网址，点击顶部「同步」，填写同步空间名和密钥，开启同步。
3. 点击「复制手机配对链接」，发到手机上打开，即自动加入同一空间。
4. 之后所有设备的新增、修改、删除都会合并同步；离线时数据保存在本机，联网后自动补同步。

说明：

- 同步空间名 8-64 位（新建时默认随机生成，避免被他人抢先占用），密钥至少 10 位。
- 数据按空间保存在数据库中，密钥只保存加盐哈希；同一来源 IP 对某空间连续输错 10 次密钥（或 15 分钟内累计输错 50 次）会被暂时锁定 15 分钟，不影响其他设备。
- 服务端限制：每个 IP 每小时最多新建 5 个空间，全站每小时最多 50 个、总计 500 个；每个空间最多 20000 条记录，单次同步最多 5000 条、2 MB。
- 打开配对链接时会先弹窗确认，确认后本机记录才会上传到该空间。
- 冲突策略：同一条记录以最后修改时间为准；不同记录互不影响。
- 配对链接含密钥，请勿公开；务必使用 HTTPS，否则密钥会明文传输。
- 手机浏览器可「添加到主屏幕」，作为 App 使用（含离线缓存）。
