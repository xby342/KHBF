# 销售客户拜访看板

## 运行（单机 / 局域网）

```bash
npm install
npm start                 # 本地入口 scripts/local-server.js，静态页面在 public/，默认 http://localhost:8787
PORT=3000 DATA_DIR=/var/lib/visit-data npm start
```

需要 Node 20+。未设置 `DATABASE_URL` 时，同步数据保存在本地 PGlite（`DATA_DIR/pglite`）；设置后使用 Postgres（迁移见 `migrations/`，构建时由 `scripts/migrate.mjs` 执行）。同一局域网内手机访问 `http://电脑IP:8787` 即可。

## 多端联网同步

1. 把整个目录部署到一台公网可访问的机器（云服务器、Railway/Render/Fly 等支持 Node 的平台均可），并用 HTTPS 对外提供访问（Caddy / Nginx 反向代理即可）。
2. 在电脑上打开网址，点击顶部「同步」，填写同步空间名和密钥，开启同步。
3. 点击「复制手机配对链接」，发到手机上打开，即自动加入同一空间。
4. 之后所有设备的新增、修改、删除都会合并同步；离线时数据保存在本机，联网后自动补同步。

说明：

- 数据按空间保存在数据库中，密钥只保存加盐哈希；同一空间连续输错 10 次密钥会被锁定 1 分钟。
- 冲突策略：同一条记录以最后修改时间为准；不同记录互不影响。
- 配对链接含密钥，请勿公开；务必使用 HTTPS，否则密钥会明文传输。
- 手机浏览器可「添加到主屏幕」，作为 App 使用（含离线缓存）。
