# 中国大陆云服务器 Docker 一键部署指南

本指南适用于 **阿里云 ECS / 轻量应用服务器、腾讯云 CVM / 轻量、华为云 ECS**（推荐 Ubuntu 22.04 / 24.04 或 Debian 12，配置最低 1 核 2G 即可流畅运行）。

应用已移除所有海外外部依赖（零 Google Fonts / 海外 CDN 请求），内置独立账号密码登录与 Postgres 16 数据库，部署完成后中国大陆可免 VPN 直连、秒开。

---

## 一、准备工作

1. 准备一台中国大陆云服务器，并在云厂商控制台「安全组 / 防火墙」放行端口：
   - 直接用 IP 测试：放行 `3000` 端口（TCP）
   - 绑定域名并启用 HTTPS（推荐）：放行 `80` 和 `443` 端口（TCP）
2. SSH 登录服务器：
   ```bash
   ssh root@你的服务器IP
   ```

---

## 二、安装 Docker 与国内镜像加速

以 Ubuntu / Debian 为例：

```bash
# 1. 安装 Docker（使用国内源脚本）
curl -fsSL https://get.docker.com | bash -s docker --mirror Aliyun

# 2. 启动并设置开机自启
systemctl enable --now docker

# 3. 验证 Docker 与 Compose 插件
docker --version
docker compose version
```

**配置 Docker Hub 国内镜像加速**（防止拉取 `node:22-alpine`、`postgres:16-alpine` 超时）：

> 建议登录阿里云容器镜像服务（`cr.console.aliyun.com` → 镜像工具 → 镜像加速器）获取你账号专属的免费加速地址，或使用已验证可用的国内镜像源。

```bash
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": [
    "https://docker.m.daocloud.io",
    "https://docker.1ms.run"
  ]
}
EOF
systemctl daemon-reload
systemctl restart docker
```

---

## 三、拉取代码并配置 `.env`

```bash
# 1. 拉取仓库并进入应用目录
git clone -b cursor/customer-visits-app-cca3 https://github.com/xby342/KHBF.git
cd KHBF/customer-visits

# 2. 复制环境变量模板
cp .env.example .env

# 3. 生成一个随机 SESSION_SECRET（复制输出结果备用）
openssl rand -hex 32
```

编辑 `.env`（例如 `nano .env` 或 `vim .env`），至少修改以下 4 项：

```env
POSTGRES_PASSWORD=你的数据库强密码
APP_USERNAME=admin
APP_PASSWORD=你的登录强密码
SESSION_SECRET=上面生成的64位随机字符串

# 国内服务器强烈建议开启 npm 镜像加速：
NPM_REGISTRY=https://registry.npmmirror.com
```

---

## 四、一键启动

```bash
docker compose up -d --build
```

启动流程会自动完成：
1. 拉起 Postgres 16 容器并等待健康检查通过；
2. 应用容器启动时自动执行 `migrations/` 下的建表迁移（`visits` 与 `contacts` 表）；
3. 启动 Next.js 生产服务（默认监听 `3000` 端口）。

查看启动日志确认成功：

```bash
docker compose logs -f app
```

看到 `Starting customer-visits server on 0.0.0.0:3000...` 后，浏览器访问 `http://你的服务器IP:3000`，输入 `.env` 中配置的账号密码即可登录使用。

---

## 五、配置域名与 HTTPS（推荐）

国内云主机使用域名绑定 80/443 端口需按法规完成 ICP 备案。域名解析到服务器 IP 后，下面任选 **Caddy**（最简单，全自动申请和续期 SSL 证书）或 **Nginx**。

### 方案 1：Caddy（推荐，3 行配置自动 HTTPS）

```bash
apt update && apt install -y caddy
cat > /etc/caddy/Caddyfile <<'EOF'
visits.yourdomain.com {
    reverse_proxy 127.0.0.1:3000
}
EOF
systemctl reload caddy
```

Caddy 会自动申请 Let's Encrypt 证书并转发 `X-Forwarded-Proto: https`。配好后可把 `.env` 中 `COOKIE_SECURE=true` 并执行 `docker compose up -d` 重启生效。

### 方案 2：Nginx + Certbot

```bash
apt update && apt install -y nginx certbot python3-certbot-nginx
cat > /etc/nginx/sites-available/customer-visits <<'EOF'
server {
    listen 80;
    server_name visits.yourdomain.com;

    client_max_body_size 5m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF
ln -sf /etc/nginx/sites-available/customer-visits /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx

# 自动申请并配置 HTTPS 证书
certbot --nginx -d visits.yourdomain.com
```

配置 HTTPS 后，可在云服务器安全组关闭 `3000` 端口的公网访问，仅保留 `80` / `443`。

---

## 六、数据备份、恢复与版本更新

### 1. 备份数据库

```bash
cd /path/to/KHBF/customer-visits
mkdir -p backups
docker compose exec -T db pg_dump -U visits visits > "backups/visits-$(date +%F).sql"
```

可加入 `crontab -e` 每天凌晨 3 点自动备份：

```cron
0 3 * * * cd /root/KHBF/customer-visits && docker compose exec -T db pg_dump -U visits visits > backups/visits-$(date +\%F).sql
```

### 2. 恢复数据库

```bash
docker compose exec -T db psql -U visits visits < backups/visits-2026-12-14.sql
```

### 3. 更新应用版本

```bash
cd /path/to/KHBF/customer-visits
git pull
docker compose up -d --build
```

数据库数据存储在 Docker 持久化卷 `pgdata` 中，重建镜像与容器不会丢失数据，新迁移脚本会在启动时自动执行。
