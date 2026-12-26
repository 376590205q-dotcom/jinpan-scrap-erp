# 金算盘 Pro (v3.0) — 系统架构、多租户隔离与安全设计文档

本文档描述 **金算盘 · 贵金属废料收货云台账 Pro** 的总体技术架构、多租户数据隔离模型、离线优先云端增量同步协议，以及面向贵金属回收行业机密数据（底价系数、客户名单、资金流水）的安全控制设计。

---

## 1. 总体系统架构

系统采用 **“极简后端 + 零构建多端共享前端 + 原生桥接增强”** 的三层架构，避免复杂前端打包链与重型中间件，确保单机云服务器、免费 PaaS 平台与离线 Android 真机均可稳定运行。

```mermaid
flowchart TB
    subgraph Clients["多端终端层 (共享同一套纯原生 Web/ES6 代码)"]
        PC["电脑端 Web / PWA<br/>(Chrome/Edge 桌面独立窗口)"]
        H5["手机浏览器 / 微信 H5<br/>(响应式 5-Tab 移动端)"]
        APK["Android 原生 APK<br/>(WebView + AndroidBridge)"]
    end

    subgraph Edge["接入与静态分发层"]
        GH["GitHub Pages / CDN<br/>(可选纯静态演示与介绍页)"]
        NGX["Nginx 反向代理 + TLS<br/>(生产推荐 HTTPS 终结)"]
    end

    subgraph Backend["Python 3.12 轻量云端服务 (backend/app.py)"]
        API["REST API 路由器 (/api/v1/*)<br/>ThreadingHTTPServer + CORS"]
        AUTH["鉴权与 RBAC 中间件<br/>(PBKDF2 + HMAC-SHA256 Token)"]
        SYNC["增量云同步引擎<br/>(pull/push + 版本冲突检测)"]
        PRICE["动态价格策略引擎<br/>(主连联动 + 底价脱敏)"]
        MKT["国内主连行情服务<br/>(15s 内存缓存 + 本地快照兜底)"]
        RPT["统计报表 / 导出 / 旧版迁移<br/>(CSV / 4表 XLS / XML解析)"]
    end

    subgraph Storage["持久化与外部行情源"]
        DB[("SQLite3 WAL 数据库<br/>(tenants/stores/users/zones/<br/>strategies/records/payments)")]
        SINA["新浪期货接口<br/>(AU0 / AG0 / CU0 / PD0<br/>实时价 + 30日日K)"]
    end

    PC --> NGX
    H5 --> NGX
    PC -.纯静态演示/离线.-> GH
    APK -- "HTTPS 云同步" --> NGX
    APK -. "AndroidBridge 原生直连" .-> SINA
    NGX --> API
    API --> AUTH
    AUTH --> SYNC
    AUTH --> PRICE
    AUTH --> RPT
    API --> MKT
    MKT --> SINA
    SYNC --> DB
    PRICE --> DB
    RPT --> DB
```

### 技术选型理由

| 层次 | 技术选型 | 架构优势 |
|---|---|---|
| 后端服务 | Python 3.12 标准库 (`http.server.ThreadingHTTPServer`, `sqlite3`, `hmac`, `hashlib`, `xml.etree`) + `requests` | 零框架升级包袱、镜像极小（<100MB）、启动 <1 秒、可在 Windows/Linux/Docker/Render 一致运行 |
| 数据库 | SQLite 3（开启 `WAL` 模式 + 外键约束 + 全局租户自增同步版本号） | 单文件零运维、支持并发读写、备份只需热拷贝单文件，完全胜任中小及多门店回收企业百万级单据 |
| 前端与 PWA | 纯原生 HTML5 + CSS3 + ES6 JS（统一挂载 `window.JinPan`，禁用 `<script type="module">`） | 零 Node/npm 依赖，在 GitHub Pages、内网 HTTP 与 Android WebView (`https://appassets.androidplatform.net/`) 下 100% 无 CORS 问题 |
| 安卓端 | 原生 Java (`MainActivity` + `ExportFileProvider`) + 自定义 `WebViewClient` 资产拦截 | 绕过浏览器 Referer/CORS 限制原生直连新浪行情；支持保存相册、微信分享 PNG/Excel 与 Edge-to-Edge 安全区 |

---

## 2. 多租户与核心数据关系模型

系统采用 **共享数据库、行级 `tenant_id` 强隔离** 的多租户模型。除登录/健康检查/公共行情外，所有业务查询、写入、统计与同步均从服务端校验后的 Token 提取 `tenant_id`，严禁信任客户端传入的 `tenant_id`。

```mermaid
erDiagram
    TENANTS ||--o{ STORES : "拥有门店"
    TENANTS ||--o{ USERS : "拥有账号"
    TENANTS ||--o{ ZONES : "自定义动态货区"
    TENANTS ||--o{ PRICING_STRATEGIES : "配置主连策略"
    TENANTS ||--o{ RECORDS : "收货台账"
    TENANTS ||--o{ PAYMENTS : "收付款流水"
    STORES ||--o{ USERS : "归属门店"
    STORES ||--o{ RECORDS : "门店收货单"
    USERS ||--o{ RECORDS : "经手业务员"
    PRICING_STRATEGIES ||--o{ RECORDS : "策略测算关联"
    RECORDS ||--o{ PAYMENTS : "付款抵减欠款"

    TENANTS {
        string id PK
        string company_name
        string invite_code UK
        string receipt_title
        string receipt_footer
    }
    STORES {
        string id PK
        string tenant_id FK
        string name
        string status
        int version
    }
    USERS {
        string id PK
        string tenant_id FK
        string store_id FK
        string username
        string role
        json permissions
    }
    RECORDS {
        string id PK
        string tenant_id FK
        string store_id FK
        string salesperson_id FK
        string zone
        float weight_kg
        float amount
        float paid_amount
        float debt_amount
        string settle_status
        int version
        int deleted
    }
    PAYMENTS {
        string id PK
        string tenant_id FK
        string record_id FK
        string direction
        string pay_type
        float amount
        int version
        int deleted
    }
```

### 租户隔离三道防线
1. **鉴权层提取**：`Token` 载荷内签入 `{user_id, tenant_id, role, exp}` 并经 `HMAC-SHA256` 签名；服务端只读取验签后的 `tenant_id`。
2. **查询层强绑定**：所有 SQL `SELECT / UPDATE / DELETE` 均强制附加 `WHERE tenant_id = ?`，跨租户访问特定单号或 ID 一律返回 `404` 或 `403`，避免暴露存在性。
3. **注册初始化隔离**：调用 `POST /api/v1/auth/register` 创建新企业时，在单一事务内自动生成独立 `tenant_id`、唯一 `invite_code`、默认总店、3 个默认货区及 4 套挂钩 `AU0/AG0/CU0/PD0` 的初始策略，与 `DEMO2026` 租户彻底分离。

---

## 3. RBAC 权限与行业机密保护设计

贵金属废料回收业务最核心的两类风险是 **“底价系数泄露”** 与 **“客户台账被删/被整体带走”**。系统通过 `role`（`boss` / `sales`）与 `permissions` JSON 实现细粒度控制：

| 能力域 | 老板 (`boss`) | 业务员 (`sales`) 默认行为 | 可选开关（老板配置） |
|---|---|---|---|
| 查看收货单据 | 全租户所有门店 | 仅本人经手 (`view_scope="own"`) | 可放宽至本门店 (`"store"`) |
| 价格策略管理 | 增删改启停全部策略 | 禁止修改（API 返回 `403`） | — |
| 查看底价系数明细 | 可见全部 `coeff / deduct / process_fee` | **服务端脱敏隐藏**，仅可调 `/strategies/calculate` 算对外价 | `can_view_cost_strategy` |
| 修改收货单 | 可修改任意单据 | 仅可修改本人且**未结清**的单据 | — |
| 删除单据 / 撤销流水 | 允许（软删除 + 自动回滚欠款） | **严禁**（API 返回 `403`） | `can_delete`（默认关闭） |
| 登记收付款 / 定金 | 允许 | 允许登记并联动欠款 | `can_record_payment` |
| 全量导出 Excel / CSV | 允许 | **默认禁止**（防客户名单外泄），仅可导出单笔 PNG 凭证 | `can_export` |
| 门店 / 员工 / 货区 / 品牌 / 旧账导入 | 允许 | **严禁**（API 返回 `403`） | — |

---

## 4. 离线优先与云端增量同步协议

回收业务常在厂区仓库、地下车库或偏远园区过磅收货，网络不稳定。客户端采用 **Offline-First（离线优先）** 策略，所有读写先落盘本地持久化层（Web `localStorage` + Android `SharedPreferences`），并维护待上传操作队列（`pendingOps`）。

```mermaid
sequenceDiagram
    autonumber
    participant Client as 客户端 (PWA / Android APK)
    participant Local as 本地存储 & 离线队列
    participant Server as 云端同步接口 (/api/v1/sync)
    participant DB as SQLite WAL (sync_seq)

    Note over Client,Local: 场景 A：断网现场收货
    Client->>Local: 新建收货单 / 登记定金 (携带 client_version)
    Local-->>Client: 立即渲染 UI 并可生成 PNG 凭证 (状态：待同步 N 条)

    Note over Client,DB: 场景 B：恢复联网 / 手动点击同步
    Client->>Server: POST /api/v1/sync/push (ops[], since_version)
    Server->>Server: 校验 Token、tenant_id 与 RBAC 权限
    loop 逐条应用离线变更
        Server->>DB: 比对实体 server_version vs client_version
        alt 无冲突 (client_version >= server_version 或新建)
            Server->>DB: 写入实体，分配新自增 version (sync_seq+1)<br/>若为付款流水则自动重算关联单据欠款
        else 发现版本冲突 (远端已被他人修改)
            Server-->>Server: 拒绝覆盖，记录到 conflicts[] 返回双方快照
        end
    end
    Server-->>Client: 返回 { applied, conflicts, server_version }

    Client->>Server: GET /api/v1/sync/pull?since_version=<last_seq>
    Server->>DB: 按 tenant_id 与角色 view_scope 查询 version > since_version 的增量实体
    Server-->>Client: 返回 { stores, zones, strategies, records, payments, server_version }
    Client->>Local: 合并远端增量 + 清理已确认队列 + 更新本地 server_version
```

### 冲突与一致性保障要点
- **软删除机制**：`stores`、`zones`、`pricing_strategies`、`records`、`payments` 均包含 `deleted` 标志（`0/1`）和递增 `version`，确保其他在线终端通过 `pull` 能够感知到删除事件而不会“幽灵复活”。
- **服务端财务重算**：即便离线提交了付款流水，服务端在 `push` 应用后会以数据库真实流水汇总重算收货单 `paid_amount`、`debt_amount` 与 `settle_status`，防止客户端篡改或并发多笔付款导致账目漂移。
- **权限兜底**：同步 `push` 同样受 RBAC 约束——业务员无法通过伪造同步包删除他人单据或修改价格策略。

---

## 5. 国内主连行情多源容错链路

系统严格限定 **4 个国内主连品种**：`AU0`（沪金）、`AG0`（沪银）、`CU0`（沪铜）、`PD0`（广期钯）。

```mermaid
flowchart LR
    Start["客户端请求最新行情"] --> CheckAPK{"是否运行在<br/>Android APK 内?"}
    CheckAPK -- "是" --> Native["AndroidBridge.fetchDomesticQuotes()<br/>原生带 Referer 直连新浪财经"]
    Native -- "成功" --> Render["刷新行情条 + 30日K线 + 策略算价器"]
    Native -- "网络异常" --> CheckCloud
    CheckAPK -- "否" --> CheckCloud{"是否已配置/检测到<br/>云端后端 API?"}
    CheckCloud -- "是" --> CloudAPI["GET /api/v1/market/quotes<br/>(服务端 15s 内存缓存 + 自动兜底)"]
    CloudAPI -- "成功" --> Render
    CloudAPI -- "失败" --> Snapshot["读取静态快照<br/>./data/market_quotes.json"]
    CheckCloud -- "否 (纯静态演示)" --> Snapshot
    Snapshot --> Render
```

---

## 6. 安全与隐私工程要点

1. **密码安全**：所有用户密码使用 `PBKDF2-HMAC-SHA256` 加随机 Salt 高迭代哈希存储，永不落盘明文。
2. **令牌签名**：认证 Token 采用 `HMAC-SHA256` 与独立环境变量 `JWT_SECRET` 签发，含过期时间 `exp` 校验；生产环境强制要求替换默认密钥。
3. **防 SQL 注入与 XSS**：后端所有 SQL 均采用参数化占位符（`?`）；前端动态渲染均做 HTML 转义，杜绝通过客户名或备注注入脚本。
4. **传输安全**：生产环境通过 Nginx + Let's Encrypt 启用 HTTPS/TLS 1.2+；Android 仅在明确允许内网联调时开放 `usesCleartextTraffic`，公网生产强烈建议仅连接 `https://` 后端地址。
5. **可审计与可恢复**：支持 SQLite WAL 定时热备，同时前端管理后台支持租户级 JSON 全量备份与恢复，防止误操作导致账本丢失。
