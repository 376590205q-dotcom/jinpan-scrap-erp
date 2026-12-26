# 金算盘 · 贵金属废料收货管理系统 Pro (v3.0) — 统一技术契约

> 项目根目录：`C:\Users\ww\.gemini\antigravity\scratch\PreciousMetalERP`
> 产品名：**金算盘 · 贵金属废料收货云台账 Pro**（支持多租户自定义公司名称与凭证落款）
> 运行环境：Python 3.12（`C:\Users\ww\AppData\Local\Programs\Python\Python312\python.exe`），Android SDK（`D:\AndroidBuildTools`），纯原生 HTML/CSS/JS（无 npm/Node 构建依赖，确保 Web/PWA 与 Android WebView 100% 一致运行）。

---

## 1. 核心数据模型与字段规范

### 1.1 租户/企业 (`tenants`)
```json
{
  "id": "ten_xxx",
  "company_name": "宏盛贵金属回收有限公司",
  "receipt_title": "贵金属废料收货入库凭证",
  "receipt_footer": "宏盛贵金属废料回收 | 联系电话：138-0000-8888 | 持光谱仪上门 · 当场结款",
  "contact_phone": "13800008888",
  "invite_code": "HS8899",
  "created_at": "2026-12-26T00:00:00Z",
  "updated_at": "2026-12-26T00:00:00Z"
}
```

### 1.2 门店 (`stores`)
```json
{
  "id": "st_xxx",
  "tenant_id": "ten_xxx",
  "name": "深圳华强总店",
  "address": "深圳市福田区华强北电子城",
  "phone": "13800008888",
  "status": "active",
  "version": 1,
  "updated_at": "2026-12-26T00:00:00Z",
  "deleted": 0
}
```

### 1.3 账号与角色权限 (`users`)
- `role`: `"boss"`（老板/超级管理员） | `"sales"`（业务员）
- `permissions` (JSON对象，仅 `sales` 生效，`boss` 拥有全部权限):
  - `view_scope`: `"own"`（仅看本人经手单据） | `"store"`（看本门店单据）
  - `can_view_cost_strategy`: `false`（默认隐藏底价系数明细，仅能套用算出对外报价）
  - `can_record_payment`: `true`（可登记定金/收付款）
  - `can_export`: `false`（默认仅老板可全量导出 Excel，业务员可导出单笔 PNG 凭证）
  - `can_delete`: `false`（业务员严禁删除历史单据）
```json
{
  "id": "usr_xxx",
  "tenant_id": "ten_xxx",
  "store_id": "st_xxx",
  "username": "boss",
  "display_name": "王总",
  "phone": "13800008888",
  "role": "boss",
  "permissions": {
    "view_scope": "all",
    "can_view_cost_strategy": true,
    "can_record_payment": true,
    "can_export": true,
    "can_delete": true
  },
  "status": "active",
  "version": 1,
  "updated_at": "2026-12-26T00:00:00Z"
}
```

### 1.4 动态货区 (`zones`) — 100% 兼容旧版桌面程序
```json
{
  "id": "zn_xxx",
  "tenant_id": "ten_xxx",
  "name": "下炉料",
  "subtitle": "熔炼入炉",
  "color_index": 0,
  "sort_order": 0,
  "version": 1,
  "updated_at": "2026-12-26T00:00:00Z",
  "deleted": 0
}
```
- 默认 3 个货区：`下炉料(熔炼入炉, 0)`、`非下炉料(拆解/分选, 1)`、`分金料(提纯精炼, 2)`；支持 8 色调色板（与原 `ZonePalette` 保持一致）。

### 1.5 国内主连行情 (`market_quotes`) — 仅金/银/铜/钯国内主连
- 固定 4 个国内期货主连合约：
  - `AU0`：沪金主连（上期所，原单位 `元/克`，折合 `元/克`）
  - `AG0`：沪银主连（上期所，原单位 `元/千克`，折合 `元/克` = `price / 1000`）
  - `CU0`：沪铜主连（上期所，原单位 `元/吨`，折合 `元/公斤` = `price / 1000`）
  - `PD0`：广期钯主连（广期所，原单位 `元/克`，折合 `元/克`）
```json
{
  "updated_at": "2026-12-26T12:40:00+08:00",
  "source": "sina_futures",
  "quotes": [
    {
      "symbol": "AU0",
      "name": "沪金主连",
      "metal": "gold",
      "exchange": "上期所",
      "price": 787.50,
      "unit": "元/克",
      "per_gram": 787.50,
      "per_kg": 787500.0,
      "prev_settle": 783.96,
      "open": 783.00,
      "high": 788.74,
      "low": 781.12,
      "change": 3.54,
      "change_pct": 0.45,
      "trade_date": "2026-12-26",
      "trade_time": "02:30:00",
      "history": [{"d": "2026-11-26", "c": 765.2, "h": 768.0, "l": 760.1}]
    }
  ]
}
```

### 1.6 价格策略 (`pricing_strategies`)
```json
{
  "id": "ps_xxx",
  "tenant_id": "ten_xxx",
  "name": "镀金IC芯片 · 沪金联动策略",
  "metal_symbol": "AU0",
  "zone_name": "分金料",
  "calc_mode": "grade_linked",
  "grade_unit": "g_per_kg",
  "default_grade": 2.2,
  "coeff": 0.94,
  "deduct_per_metal_unit": 5.0,
  "process_fee_per_kg": 15.0,
  "vip_bonus_pct": 1.0,
  "floor_price_per_kg": 0.0,
  "enabled": 1,
  "notes": "沪金主连×系数0.94扣5元/g，按克/公斤含量折算公斤单价",
  "version": 1,
  "updated_at": "2026-12-26T00:00:00Z",
  "deleted": 0
}
```
- 两种 `calc_mode`：
  1. `grade_linked`（按金属品位挂钩主连）：
     - 若 `metal_symbol` 为 `AU0` / `AG0` / `PD0`（按克计价金属，`grade_unit` = `g_per_kg` 克/公斤 或 `pct` 百分比，1% = 10 g/kg）：
       `effective_metal_price_per_g = max(0, quote.per_gram * coeff - deduct_per_metal_unit)`
       `unit_price_per_kg = max(floor_price_per_kg, grade_in_g_per_kg * effective_metal_price_per_g - process_fee_per_kg)`
     - 若 `metal_symbol` 为 `CU0`（按吨/公斤计价金属，`grade_unit` = `pct` 含铜百分比，默认如 85%）：
       `effective_cu_per_kg = max(0, (quote.price / 1000.0) * coeff - deduct_per_metal_unit)`
       `unit_price_per_kg = max(floor_price_per_kg, (grade_pct / 100.0) * effective_cu_per_kg - process_fee_per_kg)`
  2. `direct_discount`（直接按主连公斤价打折）：
     - `unit_price_per_kg = max(floor_price_per_kg, quote.per_kg * coeff - process_fee_per_kg)`
  - 客户等级加成：VIP 客户在结果上乘 `(1 + vip_bonus_pct / 100)`，保留 2 位小数。

### 1.7 收货台账记录 (`records`)
```json
{
  "id": "SH202612260001",
  "tenant_id": "ten_xxx",
  "store_id": "st_xxx",
  "salesperson_id": "usr_xxx",
  "salesperson_name": "李明",
  "receive_date": "2026-12-26",
  "zone": "分金料",
  "item_name": "镀金IC芯片",
  "weight_value": 42.5,
  "weight_unit": "kg",
  "weight_kg": 42.5,
  "strategy_id": "ps_xxx",
  "strategy_snapshot": "AU0@787.50 ×0.94 品位2.2g/kg",
  "metal_grade": 2.2,
  "unit_price_per_kg": 1600.25,
  "amount": 68010.63,
  "paid_amount": 30000.00,
  "debt_amount": 38010.63,
  "client_name": "深圳华强林老板",
  "client_phone": "13912345678",
  "client_tier": "vip",
  "settle_status": "已付定金",
  "stock_status": "在库",
  "due_date": "2026-12-30",
  "notes": "BGA镀金芯片，光谱实测金2.2g/kg",
  "version": 1,
  "created_at": "2026-12-26T08:00:00Z",
  "updated_at": "2026-12-26T08:00:00Z",
  "deleted": 0
}
```
- `settle_status` 自动联动规则：
  - `amount <= 0`: `"待核算"` 或保持 `"未结算"`
  - `paid_amount <= 0`: `"未结算"`
  - `0 < paid_amount < amount`: 若仅1笔且类型为定金则 `"已付定金"`，否则 `"部分结款"`
  - `paid_amount >= amount`: `"已结清"`，`debt_amount = 0`

### 1.8 收付款与欠款流水 (`payments`)
```json
{
  "id": "PAY202612260001",
  "tenant_id": "ten_xxx",
  "store_id": "st_xxx",
  "record_id": "SH202612260001",
  "client_name": "深圳华强林老板",
  "direction": "payable_out",
  "pay_type": "deposit",
  "amount": 30000.00,
  "pay_method": "微信转账",
  "pay_date": "2026-12-26",
  "operator_id": "usr_xxx",
  "operator_name": "王总",
  "notes": "首笔定金",
  "version": 1,
  "created_at": "2026-12-26T08:10:00Z",
  "updated_at": "2026-12-26T08:10:00Z",
  "deleted": 0
}
```
- `direction`:
  - `"payable_out"`：收货付款（给供货客户打款/付定金/结清货款，抵减收货单欠款 `debt_amount`）
  - `"receivable_in"`：出货收款/回款（下游冶炼厂/买家回款，用于核算门店资金回笼）
- `pay_type`: `"deposit"`(定金) | `"installment"`(分期结款) | `"full"`(一次结清) | `"collection"`(出货回款)

---

## 2. REST API 端点规范（统一前缀 `/api/v1`）

### 鉴权 & 租户
- `GET  /api/v1/health` — 健康检查（返回版本、时间、数据库状态）
- `POST /api/v1/auth/register` — 注册新企业 + 老板账号 + 默认总店 + 默认3货区 + 默认4条金银铜钯价格策略
- `POST /api/v1/auth/login` — 登录（支持 `company_code` / `invite_code` + `username` + `password`，或演示租户直接登录），返回 `token`, `user`, `tenant`, `stores`
- `GET  /api/v1/auth/me` — 获取当前用户信息与租户配置
- `PUT  /api/v1/tenant` — [仅 Boss] 更新企业名称、凭证抬头、落款电话

### 国内主连行情（金银铜钯）
- `GET  /api/v1/market/quotes?refresh=0|1` — 返回 `AU0, AG0, CU0, PD0` 实时价、涨跌幅与近30日K线（免登录也可看或带 token）

### 门店与员工（多门店 / 多业务员 / RBAC）
- `GET    /api/v1/stores` — 获取本租户门店列表
- `POST   /api/v1/stores` — [仅 Boss] 新增门店
- `PUT    /api/v1/stores/<id>` — [仅 Boss] 修改/停用门店
- `GET    /api/v1/users` — [仅 Boss] 获取员工列表（业务员调用返回 403）
- `POST   /api/v1/users` — [仅 Boss] 新增业务员/老板账号并指定门店与权限
- `PUT    /api/v1/users/<id>` — [仅 Boss] 修改员工角色、门店、权限或重置密码

### 货区管理
- `GET    /api/v1/zones`
- `POST   /api/v1/zones` — [仅 Boss] 新增货区
- `PUT    /api/v1/zones/<id>` — [仅 Boss] 修改/重命名货区（自动级联更新历史记录 `zone`）
- `DELETE /api/v1/zones/<id>?reassign_to=<zone_name>` — [仅 Boss] 删除并转移关联记录

### 价格策略
- `GET    /api/v1/strategies` — 获取启用策略（若业务员且 `can_view_cost_strategy=false`，隐藏敏感底价系数，只返回可用策略名、挂钩品种及实时测算工具）
- `POST   /api/v1/strategies` — [仅 Boss] 新增价格策略
- `PUT    /api/v1/strategies/<id>` — [仅 Boss] 修改价格策略
- `DELETE /api/v1/strategies/<id>` — [仅 Boss] 删除价格策略
- `POST   /api/v1/strategies/calculate` — 传入 `strategy_id`, `metal_grade`, `weight_kg`, `client_tier`，服务端结合实时国内主连价返回建议公斤单价与总金额

### 收货台账
- `GET    /api/v1/records` — 支持筛选 `store_id`, `salesperson_id`, `zone`, `stock_status`, `settle_status`, `date_from`, `date_to`, `q`；业务员按 `view_scope` 自动过滤隔离！
- `POST   /api/v1/records` — 新建收货单（自动绑定租户、门店、当前经手人，计算 `weight_kg`, `debt_amount`, `settle_status`）
- `PUT    /api/v1/records/<id>` — 修改收货单（业务员仅可改自己未结清的单据，老板可改全部）
- `DELETE /api/v1/records/<id>` — [仅 Boss] 软删除收货单
- `POST   /api/v1/records/import-legacy` — [仅 Boss] 上传旧版 `ledger.dat` 或 `scrap_receiving_data.xml` 内容，批量无损迁移入库

### 收款与欠款管理
- `GET    /api/v1/payments` — 收付款流水（支持按 `record_id`, `client_name`, `direction`, `store_id` 筛选）
- `POST   /api/v1/payments` — 新增付款/定金/结款/回款流水；若关联 `record_id`，自动重算该单 `paid_amount`, `debt_amount`, `settle_status`
- `DELETE /api/v1/payments/<id>` — [仅 Boss] 撤销流水并自动回滚单据欠款
- `GET    /api/v1/debts/summary` — 按客户聚合应付总额、已付总额、欠款余额、逾期笔数、明细清单

### 云端增量同步（离线优先）
- `GET    /api/v1/sync/pull?since_version=<int>` — 拉取本租户（按角色权限过滤）所有实体增量变更（`stores`, `zones`, `strategies`, `records`, `payments`, `server_version`, `server_time`）
- `POST   /api/v1/sync/push` — 批量提交离线产生的 `records` / `payments` / `zones` / `strategies` 变更，支持 `client_version` 冲突检测并返回最新 `server_version` 与冲突列表

### 报表与导出
- `GET    /api/v1/reports/summary?date_from=...&date_to=...&store_id=...` — 多维经营统计（总重量、总金额、已付、未结欠款、出货回款、按门店、按业务员、按货区、按日期趋势、欠款TOP客户）
- `GET    /api/v1/reports/export?format=csv|xls&date_from=...&date_to=...&store_id=...` — [需导出权限] 导出带 BOM UTF-8 CSV 或多工作表 Excel (`.xls` SpreadsheetML)

---

## 3. Android Native Bridge 契约 (`window.AndroidBridge`)
为了兼容浏览器 PWA 与原生 Android APK，前端通过检测 `window.AndroidBridge` 自动增强：
- `window.AndroidBridge.getAppInfo()` -> JSON `{ platform: "android", version: "3.0.0" }`
- `window.AndroidBridge.fetchDomesticQuotes()` -> 同步/异步由原生 `HttpURLConnection` 带 `Referer: https://finance.sina.com.cn/futures/` 直接抓取新浪 `AU0,AG0,CU0,PD0` 实时价与30日K线 JSON 字符串，彻底绕过 WebView 跨域与 Referer 限制！
- `window.AndroidBridge.saveData(key, value)` / `loadData(key)` -> `SharedPreferences` 持久化兜底
- `window.AndroidBridge.saveImageToGallery(base64Png, fileName)` -> 存至系统相册 `Pictures/金算盘凭证`
- `window.AndroidBridge.shareImage(base64Png, fileName)` -> 调用系统分享（微信/QQ/钉钉发送收货凭证或对账单）
- `window.AndroidBridge.saveTextFile(content, fileName, mimeType)` -> 导出 CSV/Excel 到 `Downloads/金算盘报表` 并弹出分享/打开
- `window.AndroidBridge.copyText(text)` -> 复制文本
- `window.AndroidBridge.haptic(type)` -> 震动反馈

---

## 4. 演示数据与开箱体验
系统默认内置一个可直接一键体验的演示租户（公司码 `DEMO2026`）：
- **老板演示账号**：`boss` / `123456`（王总 · 全部门店视角）
- **业务员演示账号**：`sales1` / `123456`（李明 · 深圳华强总店，仅看本人单据）
- **业务员演示账号2**：`sales2` / `123456`（陈强 · 东莞长安分店，仅看本人单据）
- 内置 3 个门店、4 个货区、4 套挂钩金银铜钯主连的定价策略、12 笔真实行业风格收货单、8 笔收付款/定金/回款流水，打开链接即可零门槛体验老板与业务员双角色切换！
