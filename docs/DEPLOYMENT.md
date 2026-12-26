# 金算盘 Pro (v3.0) — 完整部署、APK 自主编译与旧版账本迁移指南

本文档提供 **金算盘 · 贵金属废料收货云台账 Pro** 的 4 种生产/免费部署方式、Android APK 自主定制重打包流程、旧版单机桌面软件历史数据无损迁移教程，以及生产排障清单。

---

## 一、环境要求与架构概览

| 组件 | 最低要求 | 说明 |
|---|---|---|
| 后端运行时 | Python 3.10+（推荐 **Python 3.12**） | 仅依赖 Python 标准库 + `requests`（`backend/requirements.txt`），无 Django/Flask/Node 依赖 |
| 数据库 | 内置 SQLite 3（WAL 模式） | 自动建表并写入 `DEMO2026` 演示数据，单文件持久化在 `DB_PATH` |
| 前端 Web / PWA | 任意现代浏览器或静态托管 | 纯原生 HTML/CSS/JS，零 npm 构建，由后端 `app.py` 或 GitHub Pages 直接托管 |
| 容器部署（可选） | Docker 24+ & Docker Compose v2 | 一键构建镜像并挂载 SQLite 数据卷 |
| APK 编译（可选） | JDK 17 + Android Build Tools (`android-15` / `android-35`) + Python Pillow | 仅在自主修改包名/应用名/图标重打包 APK 时需要 |

### 关键环境变量（`backend/app.py`）

| 环境变量 | 默认值 | 生产建议 |
|---|---|---|
| `PORT` | `8080` | 监听端口（容器/Render 会自动注入） |
| `HOST` | `0.0.0.0` | 建议在 Nginx 反代同机部署时设为 `127.0.0.1` |
| `DB_PATH` | `./data/jinpan.db` | **务必指向持久化磁盘/挂载卷路径** |
| `JWT_SECRET` | 内置开发默认值 | **生产必改！** 至少 32 位高熵随机字符串（如 `openssl rand -hex 32`） |

---

## 二、方式一：Docker Compose 一键生产部署（推荐）

适用于阿里云、腾讯云、华为云或公司内网 Linux/Windows 主机。

### 1. 生成强随机 `JWT_SECRET` 并创建 `.env`

```bash
cd PreciousMetalERP/backend

# 生成 64 位随机密钥
SECRET=$(openssl rand -hex 32)
cat > .env <<EOF
PORT=8080
DB_PATH=/app/data/jinpan.db
JWT_SECRET=${SECRET}
EOF
chmod 600 .env
```

### 2. 启动容器与持久化卷

`backend/docker-compose.yml` 已配置 SQLite 数据卷挂载与自动重启策略，执行：

```bash
docker compose --env-file .env up -d --build

# 查看日志与健康检查
docker compose logs -f --tail=50
curl -s http://127.0.0.1:8080/api/v1/health
```

### 3. SQLite WAL 定期热备份（强烈建议）

SQLite 在 WAL 模式下直接 `cp` 可能复制不完整，**务必使用 SQLite 在线备份命令**。在宿主机配置每日凌晨 3:00 定时任务（`crontab -e`）：

```bash
# 创建备份脚本 /opt/backup_jinpan.sh
cat > /opt/backup_jinpan.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="/opt/jinpan_backups"
mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y%m%d_%H%M%S)
docker compose -f /opt/PreciousMetalERP/backend/docker-compose.yml exec -T api \
  python -c "import sqlite3; src=sqlite3.connect('/app/data/jinpan.db'); dst=sqlite3.connect('/app/data/backup_${STAMP}.db'); src.backup(dst); dst.close(); src.close()"
mv /opt/PreciousMetalERP/backend/data/backup_${STAMP}.db "${BACKUP_DIR}/jinpan_${STAMP}.db"
# 保留最近 30 天备份
find "$BACKUP_DIR" -name "jinpan_*.db" -mtime +30 -delete
EOF
chmod +x /opt/backup_jinpan.sh

# 加入 crontab（每日 03:00）
# 0 3 * * * /opt/backup_jinpan.sh >> /var/log/jinpan_backup.log 2>&1
```

---

## 三、方式二：Linux / Windows 云服务器直接运行 + Nginx + HTTPS

### 1. Linux `systemd` 守护进程配置

```bash
# 准备代码与虚拟环境
cd /opt/PreciousMetalERP/backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
mkdir -p /var/lib/jinpan
```

新建 `/etc/systemd/system/jinpan-erp.service`：

```ini
[Unit]
Description=JinPan PreciousMetalERP Pro API Server
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/PreciousMetalERP/backend
Environment=HOST=127.0.0.1
Environment=PORT=8080
Environment=DB_PATH=/var/lib/jinpan/jinpan.db
Environment=JWT_SECRET=请替换为64位随机密钥
ExecStart=/opt/PreciousMetalERP/backend/.venv/bin/python /opt/PreciousMetalERP/backend/app.py
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

启用并启动服务：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now jinpan-erp
sudo systemctl status jinpan-erp
```

### 2. Windows 服务器直接后台运行（PowerShell / NSSM）

```powershell
# 交互测试启动
cd C:\PreciousMetalERP\backend
$env:HOST = "0.0.0.0"
$env:PORT = "8080"
$env:DB_PATH = "C:\PreciousMetalERP\data\jinpan.db"
$env:JWT_SECRET = "请替换为64位随机密钥"
C:\Users\ww\AppData\Local\Programs\Python\Python312\python.exe app.py
```

如需开机自启，推荐使用 [NSSM](https://nssm.cc/) 注册 Windows 服务：

```powershell
nssm install JinPanERP "C:\Users\ww\AppData\Local\Programs\Python\Python312\python.exe" "C:\PreciousMetalERP\backend\app.py"
nssm set JinPanERP AppDirectory "C:\PreciousMetalERP\backend"
nssm set JinPanERP AppEnvironmentExtra "PORT=8080" "DB_PATH=C:\PreciousMetalERP\data\jinpan.db" "JWT_SECRET=请替换为64位随机密钥"
nssm start JinPanERP
```

### 3. Nginx 反向代理 + Certbot HTTPS 完整配置

安装 Nginx 与 Certbot（Ubuntu/Debian）：

```bash
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
```

创建站点配置 `/etc/nginx/sites-available/jinpan.conf`（将 `erp.yourcompany.com` 替换为你的域名）：

```nginx
server {
    listen 80;
    server_name erp.yourcompany.com;

    # 允许上传旧版大账本 XML/DAT 与批量同步
    client_max_body_size 20M;

    # 安全响应头
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Service Worker 禁止强缓存，确保 PWA 及时更新
    location = /sw.js {
        proxy_pass http://127.0.0.1:8080/sw.js;
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    # 所有静态页与 /api/v1 接口转发至后端
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

启用站点并一键签发免费 Let's Encrypt HTTPS 证书：

```bash
sudo ln -sf /etc/nginx/sites-available/jinpan.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d erp.yourcompany.com --redirect --agree-tos -m admin@yourcompany.com
```

---

## 四、方式三：免费云平台一键上线（Render + GitHub Pages）

适合零服务器预算、快速给同行发演示链接或轻量多门店使用。

### 1. 后端部署至 Render（使用 `backend/render.yaml`）
1. 将整个仓库推送至你的 GitHub 仓库（公开或私有均可）。
2. 登录 [Render](https://render.com) → **New +** → **Blueprint**，选择你的仓库。
3. Render 自动读取 `backend/render.yaml`（若根目录未放 `render.yaml`，可在 Blueprint 设置路径为 `backend/render.yaml` 或新建 **Web Service**，Root Directory 填 `backend`，Build Command 填 `pip install -r requirements.txt`，Start Command 填 `python app.py`）。
4. 在 Environment Variables 中确认 `JWT_SECRET` 已自动生成强随机值；如需持久化 SQLite，建议挂载 Render Persistent Disk 到 `/var/data` 并设置 `DB_PATH=/var/data/jinpan.db`（注：Render 免费实例无持久化磁盘，重启后会重建初始数据库，生产强烈建议搭配磁盘或 Docker 云主机）。
5. 部署成功后获得 HTTPS 地址，例如 `https://jinpan-erp-api.onrender.com`。

### 2. 前端 PWA + 同行介绍页部署至 GitHub Pages
1. 在仓库中准备一个发布分支（如 `gh-pages`）或 `docs/` 目录，将以下文件复制到发布根目录：
   - `web/*` 全部文件（`index.html`, `manifest.json`, `sw.js`, `css/`, `js/`, `data/`, `icons/`）
   - `promo/intro.html` → 放到发布根目录 `intro.html`
   - `android/dist/金算盘贵金属收货_Pro_v3.0.apk` → 放到 `downloads/jinpan-scrap-pro-v3.0.apk`（或上传到 GitHub Releases 并更新 `intro.html` 中的备用链接）
2. 进入 GitHub 仓库 **Settings → Pages**，选择对应分支/目录保存。
3. 生效后可分别访问：
   - 同行介绍页：`https://<你的用户名>.github.io/<仓库名>/intro.html`
   - 在线系统 PWA：`https://<你的用户名>.github.io/<仓库名>/index.html`
4. 打开在线系统进入 **系统设置 → 云同步服务器**，填入 Render 后端地址即可实现云端多门店同步；不填时默认以离线优先/本地演示模式运行。

---

## 五、方式四：Android APK 自主编译、换牌定制与重签名指南

仓库内置无需 Gradle/Android Studio 的极速原生编译脚本 `android/build_apk.ps1`（基于 JDK 17 + Android Build Tools）。

### 1. 标准一键编译（Windows PowerShell）

确保本机已配置 JDK 17 与 Android Build Tools（`aapt2`, `d8`, `zipalign`, `apksigner`, `android.jar`）：

```powershell
cd C:\Users\ww\.gemini\antigravity\scratch\PreciousMetalERP\android
.\build_apk.ps1
```

脚本会自动执行以下 6 步：
1. 将最新 `../web/` 静态资源与 `web/data/market_quotes.json` 全量同步到 `app/src/main/assets/`；
2. 使用 `aapt2 compile` & `aapt2 link` 编译并链接资源文件；
3. 使用 `javac` 编译 `MainActivity.java` 与 `ExportFileProvider.java`；
4. 使用 `d8` 将字节码转换为 `classes.dex` 并封装进未签名 APK；
5. 使用 `zipalign -p 4` 进行 4 字节对齐；
6. 自动生成或复用 `release.keystore`，通过 `apksigner sign` 完成 V1/V2/V3 签名并输出至 `android/dist/金算盘贵金属收货_Pro_v3.0.apk`。

### 2. 独立品牌定制（修改应用名、包名与图标）

如果你想把 App 改成自己回收公司的独立品牌：

1. **修改应用名称**：编辑 `android/app/src/main/res/values/strings.xml` 中的 `app_name`（默认 `金算盘收货Pro`）。
2. **修改包名（可选，避免与原版覆盖安装）**：
   - 将 `AndroidManifest.xml` 中 `package="com.jinpan.scraphub"` 与 `ExportFileProvider` 的 `android:authorities` 改为贵司包名（如 `com.hongsheng.scraphub`）；
   - 同步调整 `MainActivity.java`、`ExportFileProvider.java` 顶部的 `package` 声明、目录路径及 `ExportFileProvider` Authority 常量；
   - 更新 `build_apk.ps1` 中的包路径与输出 APK 文件名。
3. **更换 App 图标**：替换 `android/app/src/main/res/mipmap-*/ic_launcher.png` 与 `web/icons/icon-192.png`、`icon-512.png`。
4. **独立发布密钥（Keystore）**：
   - 建议妥善保管首次生成的 `release.keystore` 与密钥口令（**丢失 keystore 将导致后续版本无法覆盖升级安装**）；
   - 校验最终 APK 签名完整性：
     ```powershell
     & "D:\AndroidBuildTools\android-15\apksigner.bat" verify --verbose --print-certs ".\dist\金算盘贵金属收货_Pro_v3.0.apk"
     ```

---

## 六、旧版单机桌面工具历史数据无损迁移教程

如果你此前一直在使用 Windows 桌面版 `贵金属废料收货管理系统.exe`（本地保存为 `ledger.dat` 或导出的 `scrap_receiving_data.xml`），可 100% 无损迁移至金算盘 Pro 云台账。

### 1. 找到旧版数据文件
- 打开旧版软件安装目录或“数据备份/导出”功能，获取 `ledger.dat` 或 `scrap_receiving_data.xml`（均为 C# `XmlSerializer` 序列化的 `<ReceiveStore>` XML 结构，含 `<Zones>` 与 `<Records>`）。

### 2. 通过前端界面一键导入（推荐）
1. 使用 **老板账号 (`boss`)** 登录金算盘 Pro，选择目标接收门店。
2. 进入 **收货台账** 顶部工具栏或 **系统管理 → 数据迁移与备份**，点击 **「导入旧版账本 (.dat / .xml)」**。
3. 选中文件后系统自动解析并去重入库：
   - **动态货区自动对齐**：旧版自定义货区名称、副标题与 8 色索引自动合并到当前租户 `zones`；
   - **单据自动去重**：按旧单号（`id`）去重，重复导入不会产生重复记录；
   - **欠款与状态自动映射**：已结清记录自动置 `paid_amount = amount, debt_amount = 0`，未结算/已付定金记录自动进入客户欠款对账视图。

### 3. 通过 REST API 批量脚本导入（运维场景）

```bash
curl -X POST "https://erp.yourcompany.com/api/v1/records/import-legacy" \
  -H "Authorization: Bearer <BOSS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "store_id": "st_xxx",
    "filename": "scrap_receiving_data.xml",
    "content": "<ReceiveStore>...</ReceiveStore>"
  }'
```

---

## 七、常见问题排查清单

| 现象 | 可能原因 | 解决方法 |
|---|---|---|
| 启动后端后无法访问或端口占用 | 8080 端口被其他进程占用或防火墙未放行 | 修改 `PORT=8090`；云服务器安全组放行 `80/443`（Nginx）或目标端口 |
| 行情刷新失败或显示旧快照 | 服务器无外网或新浪接口临时限流 | 检查服务器能否访问 `https://hq.sinajs.cn`（需带 `Referer: https://finance.sina.com.cn/futures/`）；系统会自动降级使用本地快照，不影响收货 |
| 业务员调用导出/删单/员工管理报错 `403` | 属于预期 RBAC 权限拦截 | 如确需开放导出或收款权限，请使用老板账号在「员工管理」中勾选对应权限开关 |
| Android APK 内连不上自建 HTTP 测试服 | 手机与电脑不在同一局域网，或地址填成 `127.0.0.1` | 手机端请填服务器局域网 IP（如 `http://192.168.1.100:8080`）或公网 HTTPS 域名，并放行宿主机防火墙 |
| 浏览器更新代码后仍看到旧界面 | PWA Service Worker 缓存尚未刷新 | 在 Nginx 中对 `/sw.js` 禁用缓存；浏览器按 `Ctrl+Shift+R` 强刷或在应用设置中清理缓存重载 |
| 更换 `JWT_SECRET` 后所有人掉线 | Token 签名密钥变更导致旧令牌验签失效 | 正常安全行为，所有终端重新登录即可，离线待同步队列不会丢失 |
| Docker 重启后演示数据或业务数据丢失 | 未挂载持久化卷或 `DB_PATH` 指向容器临时层 | 确认 `docker-compose.yml` 已挂载宿主机目录至 `/app/data` 且 `DB_PATH=/app/data/jinpan.db` |
