# 金算盘 Pro (v3.0) — 完整测试方案与验收清单

本文档定义 **金算盘 · 贵金属废料收货云台账 Pro** 的后端自动化集成测试矩阵、前端双端/离线测试用例、Android APK 签名与真机 WebView 桥接验收清单，以及版本发布前的实测执行记录区。

---

## 一、后端单元测试与 HTTP 集成测试矩阵

测试套件位置：`backend/tests/test_backend.py`（基于 Python `unittest`，自动拉起本地临时端口 `ThreadingHTTPServer` 与独立临时 SQLite WAL 数据库，确保零外部副作用、100% 可重复执行）。

执行命令：

```powershell
cd C:\Users\ww\.gemini\antigravity\scratch\PreciousMetalERP
python -m unittest discover -s backend/tests -v
```

### 测试用例覆盖矩阵

| 模块 | 测试编号 | 测试场景 | 预期验收标准 |
|---|---|---|---|
| **健康与种子数据** | `BE-01` | `GET /api/v1/health` 与 `DEMO2026` 初始化 | 返回 `200 OK`、版本号与数据库状态；演示租户含 3 门店、4 货区、4 策略、12 笔收货单、8 笔流水 |
| **注册与多租户隔离** | `BE-02` | 新企业注册 (`POST /api/v1/auth/register`) 与跨租户越权探测 | 自动生成独立租户/总店/3货区/4策略；租户 A 携带 Token 访问租户 B 的单据、门店、员工、流水均返回 `404/403` 且列表零泄露 |
| **RBAC 权限边界** | `BE-03` | 业务员 (`sales1` / `sales2`) 访问受限管理端点 | 调用 `GET/POST/PUT /users`、`POST /stores`、`POST/PUT/DELETE /zones`、`POST/PUT/DELETE /strategies`、`DELETE /records/<id>`、`DELETE /payments/<id>`、`PUT /tenant`、`POST /records/import-legacy` 均强返 `403 Forbidden` |
| **视角范围隔离** | `BE-04` | `view_scope="own"` vs `"store"` vs 老板 `"all"` | `sales1` 仅见本人单据、不可见 `sales2` 单据；老板可见全租户全部门店单据；业务员修改他人或已结清单据返回 `403` |
| **动态货区级联** | `BE-05` | 老板新建、重命名货区与删除转移 (`?reassign_to=`) | 重命名货区后关联历史 `records.zone` 自动级联更新；删除货区后记录准确转移至目标货区，无孤儿数据 |
| **国内主连行情** | `BE-06` | `AU0/AG0/CU0/PD0` 解析、单位折算与断网快照容错 | 正确解析 GBK 行情与 30 日日 K；`AG0` 正确折算 `per_gram = price/1000`、`CU0` 折算 `per_kg = price/1000`；断网模拟时无报错降级至本地快照 |
| **价格策略计算与脱敏** | `BE-07` | `grade_linked` (金银钯克/公斤、铜百分比)、`direct_discount`、VIP 加成、底价保护与业务员脱敏 | 计算公式误差 ≤ 0.01 元；当业务员 `can_view_cost_strategy=false` 时，`GET /strategies` 不暴露 `coeff / deduct_per_metal_unit / process_fee_per_kg`，但 `POST /strategies/calculate` 正常返回对外单价 |
| **收付款与欠款闭环** | `BE-08` | 新建收货单 → 付定金 → 分期结款 → 结清 → 老板撤销流水 | 每次 `POST /payments` 自动重算 `paid_amount`、`debt_amount` 及 `settle_status`（`未结算 → 已付定金 → 部分结款 → 已结清`）；`DELETE /payments/<id>` 自动回滚欠款；`/debts/summary` 聚合准确 |
| **出货回款核算** | `BE-09` | 登记 `direction="receivable_in"` / `pay_type="collection"` | 不错误抵减供货商欠款，正确计入 `/reports/summary` 的出货回款与净资金流 |
| **离线增量同步与冲突** | `BE-10` | `GET /sync/pull?since_version=` 与 `POST /sync/push` 冲突检测 | 正常推送递增 `server_version` 并可被另一端 `pull` 拉取；故意传入过时 `client_version` 时服务端拒绝静默覆盖并返回 `conflicts` 详情；业务员无法通过 `push` 越权删单 |
| **旧版桌面账本导入** | `BE-11` | 上传旧版 `ledger.dat` / `scrap_receiving_data.xml` (`ReceiveStore`) | 正确导入货区与历史记录，重复导入同一文件按单号去重不产生重复数据 |
| **报表与多格式导出** | `BE-12` | `/reports/summary` 与 `/reports/export?format=csv\|xls` | 统计指标与底层明细逐项吻合；CSV 含 UTF-8 BOM 可被 Excel 直接打开无乱码；`.xls` 为合法 SpreadsheetML 且含 4 个工作表；无 `can_export` 业务员调导出返回 `403` |

---

## 二、前端双端与离线同步测试用例

自动化基础校验：`web/tests/test_frontend.py`

```powershell
cd C:\Users\ww\.gemini\antigravity\scratch\PreciousMetalERP
python -m unittest discover -s web/tests -v
```

### 自动化 + 手工双端验收用例

| 编号 | 测试模块 | 验证步骤 | 预期结果 |
|---|---|---|---|
| `FE-01` | 零构建与 WebView 兼容性 | 静态扫描 `web/index.html` 与 `web/js/*.js` | 存在所有引用脚本且**零 `<script type="module">`**；统一使用 `window.JinPan` 命名空间，无外部阻塞 CDN |
| `FE-02` | PWA 清单与离线缓存 | 校验 `manifest.json`、`sw.js` 与 `icons/icon-192.png`、`icon-512.png` | Manifest JSON 合法，图标尺寸正确；断网刷新页面仍可正常渲染完整应用 |
| `FE-03` | 国内主连与一键带入 | 打开「国内行情」页查看 4 大主连卡片、30 日 SVG 曲线并点「一键带入收货开单」 | 红涨绿跌配色正确，等宽数字对齐；点击带入后自动跳转收货表单并回填计算单价与策略 |
| `FE-04` | 收货台账与动态货区 | 点击顶部货区 KPI 筛选、切换 `kg/g/t`、输入客户名联想、登记首笔定金 | 筛选联动准确、单位换算精确、历史客户自动补全、单据状态自动变为「已付定金」 |
| `FE-05` | 高清 PNG 凭证与对账单 | 点击单据「生成凭证」及客户欠款「生成对账单」 | Canvas 渲染 1000×1040 清晰无截断 PNG；租户修改公司名与落款电话后立即生效 |
| `FE-06` | 双角色演示一键切换 | 在演示模式顶部切换「老板王总 ↔ 业务员李明 ↔ 业务员陈强」 | 业务员视角自动隐藏策略系数输入项、隐藏删除与全量导出按钮、仅展示本人单据 |
| `FE-07` | 离线队列与联网补传 | 浏览器 DevTools 切 Offline → 新增 1 笔收货单与 1 笔定金 → 恢复 Online 点同步 | 离线时 UI 正常保存并显示「待同步 2 条」徽章；联网后自动 `push/pull`，徽章变为「已同步」且服务端数据一致 |
| `FE-08` | 响应式布局（PC + 手机） | 分别在 `1440×900` 桌面端与 `390×844` 移动端视图测试全部页面 | PC 显示左侧固定侧栏 + 宽屏表格；手机端自动切为底部 5-Tab 导航 + 卡片列表，无横向溢出 |
| `FE-09` | 同行介绍页 (`promo/intro.html`) | 在手机微信内置浏览器与电脑浏览器打开 `intro.html` | 4 个交互预览 Tab 切换流畅、内嵌策略算价器实时计算准确、FAQ 折叠正常、3 个 Hero 按钮跳转正确 |

---

## 三、Android APK 签名校验与真机 / WebView 桥接验收清单

### 1. 构建与签名命令行校验

```powershell
# 校验 APK V1/V2/V3 签名与 4 字节对齐
& "D:\AndroidBuildTools\android-15\apksigner.bat" verify --verbose --print-certs "C:\Users\ww\.gemini\antigravity\scratch\PreciousMetalERP\android\dist\金算盘贵金属收货_Pro_v3.0.apk"
& "D:\AndroidBuildTools\android-15\zipalign.exe" -c -v 4 "C:\Users\ww\.gemini\antigravity\scratch\PreciousMetalERP\android\dist\金算盘贵金属收货_Pro_v3.0.apk"
```

### 2. 真机 / 模拟器功能验收清单

| 编号 | 验收项 | 验证要点 |
|---|---|---|
| `AND-01` | 安装与启动图标 | Android 7.0 ~ 15/16 真机正常安装，桌面显示深蓝+赤金「金算盘收货Pro」图标，无闪退 |
| `AND-02` | Edge-to-Edge 安全区与返回键 | 顶部状态栏与底部小白条不遮挡界面（`window.__applyInsets` 生效）；物理/手势返回键先关弹窗/退子页，再二次确认退出 |
| `AND-03` | `appassets` 本地资产加载 | WebView 访问 `https://appassets.androidplatform.net/index.html`，所有 CSS/JS/PNG/`market_quotes.json` 零 CORS 报错加载 |
| `AND-04` | 原生新浪主连行情直连 | 调用 `window.AndroidBridge.fetchDomesticQuotes()` 返回 `AU0/AG0/CU0/PD0` 实时价与 30 日 K 线 JSON，断网优雅回退 |
| `AND-05` | 相册保存与微信分享凭证 | 点击凭证「存相册」写入 `Pictures/金算盘凭证`；点击「发微信」通过 `ExportFileProvider` 拉起系统分享面板发送高清 PNG |
| `AND-06` | Excel / CSV 导出下载 | 老板账号导出 `.xls` / `.csv` 写入 `Downloads/金算盘报表` 并弹出打开/分享选项 |
| `AND-07` | 本地兜底与横竖屏切换 | `SharedPreferences` (`saveData/loadData`) 在杀进程后数据不丢失；平板/手机旋转横竖屏不重载丢表单 |

---

## 四、实测执行结果记录

> 本节用于汇总各模块自动化测试与 APK 签名验证的最新实测产出（由各负责人在执行完成后同步填入）。

| 验证维度 | 测试入口 / 工具 | 状态 | 实测摘要（通过数 / 输出产物） |
|---|---|---|---|
| **后端单元与 HTTP 集成测试** | `backend/tests/test_backend.py` | ✅ 12/12 通过 (0 failed) | 覆盖多租户隔离、RBAC 403、门店/员工/货区级联、主连行情解析、策略脱敏、分笔欠款回滚、同步冲突、旧版 XML 导入、CSV 与 4 表 Excel 导出 |
| **国内主连实时行情快照生成** | `web/data/market_quotes.json` | ✅ 实时抓取成功 | `AU0: 787.50元/克 (+0.45%)`、`AG0: 10281元/kg (+1.42%)`、`CU0: 93590元/吨 (+1.68%)`、`PD0: 226.00元/克 (+0.65%)`，各含 30 日 K 线 |
| **前端静态与合规测试** | `web/tests/test_frontend.py` | ✅ 8/8 通过 (0 failed) | 校验 19 项静态资产、无 ESM 语法冲突、PWA Manifest/SW/图标尺寸、AndroidBridge 桥接、公式与静态 HTTP 200 可达 |
| **Android APK 构建与签名校验** | `android/build_apk.ps1` + `apksigner verify` | ✅ V2/V3 签名通过 | `金算盘贵金属收货_Pro_v3.0.apk`（`469,635 bytes`），`minSdk=24 / targetSdk=35`，内置全部 19 项离线资产与实时行情快照 |
| **同行介绍页与技术文档核验** | `promo/intro.html` + `promo/docs/*.md` | ✅ 已核验通过 | 零外部阻塞依赖、4 个交互预览 Tab + 算价器、契约字段与 4 品种主连 100% 对齐，已关联线上体验与 APK 下载入口 |
