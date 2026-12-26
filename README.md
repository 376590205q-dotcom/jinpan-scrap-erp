# 金算盘 · 贵金属废料收货管理系统 Pro (v3.0)

> 专为贵金属废料回收档口与多店贸易商打造的**工业金融级云台账系统**：国内期货主连实时盯盘（沪金 `AU0` / 沪银 `AG0` / 沪铜 `CU0` / 广期钯 `PD0`）+ 老板可配动态价格策略 + 多门店/多业务员 RBAC 权限隔离 + 收付款与欠款对账闭环 + 离线优先云同步 + 电脑端 PWA & 安卓原生 APK 双端协同。

---

## 一、线上体验链接与文档入口

| 入口 / 文档 | 线上地址 / 仓库路径 | 说明 |
|---|---|---|
| **在线应用（电脑端 PWA / 手机端）** | **https://376590205q-dotcom.github.io/jinpan-scrap-erp/** | 电脑宽屏 + 手机自适应，内置 `DEMO2026` 演示租户，一键切换老板/业务员视角 |
| **发给同行的产品功能介绍页** | **https://376590205q-dotcom.github.io/jinpan-scrap-erp/intro.html** | 微信转发友好，含交互式界面预览、行情算价器、痛点对比与双端安装指南 |
| **安卓原生安装包 (APK 直链)** | **https://376590205q-dotcom.github.io/jinpan-scrap-erp/downloads/jinpan-scrap-pro-v3.0.apk** | 已签名 v3.0 正式包（也可从 [GitHub Releases](https://github.com/376590205q-dotcom/jinpan-scrap-erp/releases/latest) 下载） |
| **统一接口与数据契约** | [`shared/api_contract.md`](./shared/api_contract.md) | 数据模型、REST API `/api/v1`、Android Native Bridge 规范 |
| **完整部署与迁移指南** | [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) | Docker / 云服务器 Nginx+HTTPS / Render+GitHub Pages / APK 编译 / 旧版 `.dat`/`.xml` 迁移 |
| **系统架构与安全设计** | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | 架构图、多租户隔离模型、离线优先增量同步协议与安全机制 |
| **测试方案与实测报告** | [`docs/TESTING.md`](./docs/TESTING.md) | 后端 12/12 + 前端 8/8 + APK V2/V3 签名验证实测记录 |

---

## 二、内置演示账号（开箱 3 秒体验双角色权限）

系统默认内置演示租户 **`DEMO2026`（宏盛贵金属回收有限公司）**，预置 **3 家门店、4 个动态货区、4 套挂钩金银铜钯主连的定价策略、12 笔真实行业收货单与 8 笔定金/结款/出货回款流水**：

| 角色 | 姓名 | 公司码 | 用户名 | 密码 | 权限与视角亮点 |
|---|---|---|---|---|---|
| **老板（超管）** | 王总 | `DEMO2026` | `boss` | `123456` | 全门店全局视野、配置底价策略、管员工权限、删单/撤销流水、导 4 表 Excel、改公司品牌落款 |
| **业务员 1** | 李明（深圳华强总店） | `DEMO2026` | `sales1` | `123456` | 仅看本人单据、隐藏策略底价系数（仅套用算价）、可录定金与发单笔 PNG 凭证、禁删单/禁全表导出 |
| **业务员 2** | 陈强（东莞长安分店） | `DEMO2026` | `sales2` | `123456` | 跨门店/跨人单据完全不可见，直观验证多业务员数据隔离 |

---

## 三、功能全景

1. **国内主连实时盯盘（金 / 银 / 铜 / 钯）**
   - 覆盖上期所 **沪金主连 (`AU0`)**、**沪银主连 (`AG0`)**、**沪铜主连 (`CU0`)** 与广期所 **钯主连 (`PD0`)**；
   - 自动折算 `元/克` 与 `元/公斤`，展示今开/最高/最低/昨结/涨跌幅与近 30 日日 K 趋势图；
   - 多源智能容错：Android 原生直连 → 云端 API `/api/v1/market/quotes` → 本地快照 `web/data/market_quotes.json`。
2. **老板可配动态价格策略**
   - 支持 **按品位挂钩主连 (`grade_linked`)** 与 **主连公斤价直接打折 (`direct_discount`)** 两种公式；
   - 支持克/公斤与百分比品位、折扣系数、单价扣减、公斤加工费、VIP 客户加成与底价保护；
   - `can_view_cost_strategy=false` 时前后端双重隐藏底价系数，业务员仅可输入品位测算对外报价并一键带入开单。
3. **收货台账与 8 色动态货区**
   - 100% 延续旧版桌面工具习惯：默认 `下炉料`、`非下炉料`、`分金料` 等 8 色动态货区，支持重命名级联更新与删除转移；
   - `kg / g / t` 自动换算、历史客户联想、首笔定金快捷录入、一键改「已结清 / 已出货」；
   - Canvas 生成 **1000×1040 高清 PNG 收货入库凭证**，抬头与落款电话自动读取当前租户品牌配置。
4. **收付款流水与客户欠款闭环**
   - 区分 **收货付款 (`payable_out`)**（定金 `deposit`、分期 `installment`、结清 `full`）与 **出货回款 (`receivable_in` / `collection`)**；
   - 登记/撤销付款自动重算收货单 `paid_amount`、`debt_amount` 与 `settle_status`；
   - 按客户聚合欠款余额与账期逾期预警，一键生成高清 PNG 客户往来对账单。
5. **多门店 / 多业务员 / 企业品牌与云同步**
   - 独立租户注册开户，自动初始化默认总店、3 货区与 4 套金银铜钯默认策略；
   - 离线优先：`LocalStorage` / `AndroidBridge` 本地落盘 + 离线队列 + `/api/v1/sync/pull` & `/api/v1/sync/push` 增量同步与冲突检测。
6. **经营报表、多表导出与旧版账本无损迁移**
   - 按门店、业务员、货区、日期趋势与客户欠款 TOP 排行多维统计；
   - 一键导出 **4 工作表 Excel (`.xls` SpreadsheetML)** 与 **UTF-8 BOM `.csv`**；
   - 支持直接上传旧版桌面软件（`贵金属废料收货管理系统.exe`）的 `ledger.dat` / `scrap_receiving_data.xml` 去重迁移。

---

## 四、本地快速启动（零 Node / 零重型依赖）

### 方式 A：直接运行 Python 后端（同时托管前端 PWA 与同行介绍页）

```powershell
# 1. 进入后端目录（Windows PowerShell）
cd C:\Users\ww\.gemini\antigravity\scratch\PreciousMetalERP\backend

# 2. 安装唯一轻量依赖 requests（如尚未安装）
python -m pip install -r requirements.txt

# 3. 启动服务（默认监听 8080 端口，自动初始化 SQLite WAL 与 DEMO2026 数据）
$env:PORT="8080"
$env:JWT_SECRET="change-me-to-a-long-random-secret"
python app.py
```

启动完成后浏览器访问：
- **系统主应用（Web / PWA）**：`http://127.0.0.1:8080/`
- **同行推广介绍页**：`http://127.0.0.1:8080/intro.html`
- **健康检查接口**：`http://127.0.0.1:8080/api/v1/health`

### 方式 B：Docker Compose 一键生产启动

```bash
cd backend
JWT_SECRET="replace-with-strong-random-32chars" docker compose up -d --build
```

### 方式 C：运行自动化测试

```powershell
# 后端单元测试 + HTTP 集成测试
python -m unittest discover -s backend/tests -v

# 前端静态结构与逻辑校验
python -m unittest discover -s web/tests -v
```

---

## 五、目录结构总览

```text
PreciousMetalERP/
├── shared/
│   └── api_contract.md           # 前后端与 Android 统一数据模型、API 与 Bridge 契约
├── backend/                      # 纯 Python 3.12 零框架后端 + SQLite WAL + 部署配置
│   ├── app.py                    # ThreadingHTTPServer REST API + 静态资源托管
│   ├── db.py                     # 多租户 SQLite Schema、版本序列与 DEMO2026 种子数据
│   ├── auth.py                   # PBKDF2 密码哈希、HMAC Token 鉴权与 RBAC 中间件
│   ├── market.py                 # 新浪国内主连 (AU0/AG0/CU0/PD0) 行情与 30 日 K 线
│   ├── pricing.py                # 挂钩主连的价格策略计算引擎与业务员底价脱敏
│   ├── legacy_import.py          # 旧版 C# ledger.dat / scrap_receiving_data.xml 无损导入
│   ├── reports.py                # 多维统计报表 + CSV / 4 工作表 Excel 导出
│   ├── Dockerfile / docker-compose.yml / render.yaml / requirements.txt
│   └── tests/test_backend.py     # 全链路后端单元 + HTTP 集成测试
├── web/                          # 纯原生 HTML5/CSS3/ES6 PWA（无 npm/ESM 构建依赖）
│   ├── index.html                # 主应用入口
│   ├── manifest.json / sw.js     # PWA 清单与离线缓存 Service Worker
│   ├── css/                      # 深海蓝 + 锻造金双端响应式样式
│   ├── js/                       # state/api/market/receiving/finance/pricing/reports/admin/app
│   ├── data/market_quotes.json   # 国内主连离线快照
│   ├── icons/                    # 高清金属质感图标
│   └── tests/test_frontend.py    # 前端结构与合规自动化测试
├── android/                      # 原生 Android WebView + Native Bridge 工程
│   ├── app/src/main/             # AndroidManifest.xml / MainActivity.java / ExportFileProvider.java / res / assets
│   ├── build_apk.ps1             # 一键同步 web + aapt2/javac/d8/zipalign/apksigner 打包脚本
│   └── dist/                     # 签名成品 APK 输出目录
└── promo/                        # 同行商业推广页与完整技术文档
    ├── intro.html                # 单文件自包含同行介绍页
    ├── README.md                 # 仓库首页文档
    └── docs/
        ├── ARCHITECTURE.md       # 架构、多租户隔离、云同步协议与安全设计
        ├── DEPLOYMENT.md         # 全场景部署、APK 编译与旧账迁移指南
        └── TESTING.md            # 测试方案与验收清单
```
