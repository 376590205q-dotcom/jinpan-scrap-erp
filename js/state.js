/* ==========================================================================
   金算盘 Pro — Dual-Engine Multi-Tenant State Store & Demo Seed (DEMO2026)
   Namespace: window.JinPan.State
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var Bridge = JinPan.Bridge;

  var STORAGE_KEY = 'jinpan_pro_v3_db';
  var SESSION_KEY = 'jinpan_pro_v3_session';
  var CONFIG_KEY = 'jinpan_pro_v3_config';
  var PLATFORM_KEY = 'jinpan_pro_v3_platform';
  var SANDBOX_VERSION = 580;

  var _platformPublic = {
    default_trial_days: 3,
    contact_wechat: 'xww_199',
    contact_qq: '3047736605',
    contact_phone: '',
    pricing_notice: '30天体验月卡 ¥29（1店2号） · 个体档口版 ¥199/年（首发早鸟价，1店2号） · 团队多店版 ¥580/年（3店6号，超额可按账号加购） · 旗舰私有部署 ¥1,980起',
    allow_public_register: true,
    show_demo_entry: true,
    latest_app_version: '5.8.0',
    latest_apk_url: 'https://jinpan-pro.github.io/downloads/jinpan-pro-v5.8.apk'
  };
  try {
    var savedPub = Bridge.loadData(PLATFORM_KEY);
    if (savedPub) _platformPublic = Object.assign(_platformPublic, JSON.parse(savedPub));
  } catch (e) {}

  function createDemoTenantData() {
    var today = U.todayStr();
    var d1 = U.daysAgoStr(1);
    var d2 = U.daysAgoStr(2);
    var d3 = U.daysAgoStr(3);
    var d4 = U.daysAgoStr(4);
    var d5 = U.daysAgoStr(5);
    var d7 = U.daysAgoStr(7);
    var d9 = U.daysAgoStr(9);
    var d12 = U.daysAgoStr(12);
    var overdue1 = U.daysAgoStr(2);
    var overdue2 = U.daysAgoStr(1);
    var future1 = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    var now = U.nowIso();

    return {
      tenant: {
        id: 'ten_demo',
        company_name: '宏盛废品金属与库存回收',
        receipt_title: '收货入库凭证',
        receipt_footer: '宏盛废品金属与库存回收  |  联系电话：138-0000-8888  |  诚信收货 · 精准称重 · 当场结款',
        contact_phone: '13800008888',
        invite_code: 'DEMO2026',
        created_at: now,
        updated_at: now
      },
      stores: [
        { id: 'st_sz', tenant_id: 'ten_demo', name: '深圳华强总店', address: '深圳市福田区华强北电子市场B座108', phone: '13800008888', status: 'active', version: 1, updated_at: now, deleted: 0 },
        { id: 'st_dg', tenant_id: 'ten_demo', name: '东莞长安分店', address: '东莞市长安镇振安中路金业广场3栋', phone: '13800006666', status: 'active', version: 1, updated_at: now, deleted: 0 },
        { id: 'st_fs', tenant_id: 'ten_demo', name: '佛山南海分店', address: '佛山市南海区大沥有色金属城C区12号', phone: '13800009999', status: 'active', version: 1, updated_at: now, deleted: 0 }
      ],
      users: [
        {
          id: 'usr_boss', tenant_id: 'ten_demo', store_id: 'st_sz',
          username: 'boss', password: '123456', display_name: '王总', phone: '13800008888',
          role: 'boss',
          permissions: { view_scope: 'all', can_view_cost_strategy: true, can_record_payment: true, can_export: true, can_delete: true },
          status: 'active', version: 1, updated_at: now
        },
        {
          id: 'usr_sales1', tenant_id: 'ten_demo', store_id: 'st_sz',
          username: 'sales1', password: '123456', display_name: '李明', phone: '13911112222',
          role: 'sales',
          permissions: { view_scope: 'own', can_view_cost_strategy: false, can_record_payment: true, can_export: false, can_delete: false },
          status: 'active', version: 1, updated_at: now
        },
        {
          id: 'usr_sales2', tenant_id: 'ten_demo', store_id: 'st_dg',
          username: 'sales2', password: '123456', display_name: '陈强', phone: '13933334444',
          role: 'sales',
          permissions: { view_scope: 'own', can_view_cost_strategy: false, can_record_payment: true, can_export: false, can_delete: false },
          status: 'active', version: 1, updated_at: now
        }
      ],
      zones: [
        { id: 'zn_1', tenant_id: 'ten_demo', name: '下炉料', subtitle: '熔炼入炉', color_index: 0, sort_order: 0, version: 1, updated_at: now, deleted: 0 },
        { id: 'zn_2', tenant_id: 'ten_demo', name: '非下炉料', subtitle: '拆解/分选', color_index: 1, sort_order: 1, version: 1, updated_at: now, deleted: 0 },
        { id: 'zn_3', tenant_id: 'ten_demo', name: '分金料', subtitle: '提纯精炼', color_index: 2, sort_order: 2, version: 1, updated_at: now, deleted: 0 },
        { id: 'zn_4', tenant_id: 'ten_demo', name: '钯金专线', subtitle: 'MLCC/催化剂', color_index: 4, sort_order: 3, version: 1, updated_at: now, deleted: 0 },
        { id: 'zn_5', tenant_id: 'ten_demo', name: 'IC芯片库存', subtitle: '原装/呆滞/拆机IC', color_index: 5, sort_order: 4, version: 1, updated_at: now, deleted: 0 },
        { id: 'zn_6', tenant_id: 'ten_demo', name: '阻容感尾货', subtitle: '贴片电阻/电容/接插件', color_index: 7, sort_order: 5, version: 1, updated_at: now, deleted: 0 }
      ],
      strategies: [
        {
          id: 'ps_au', tenant_id: 'ten_demo', name: '镀金IC芯片 · 沪金联动策略',
          metal_symbol: 'AU0', zone_name: '分金料', calc_mode: 'grade_linked', grade_unit: 'g_per_kg',
          default_grade: 2.2, coeff: 0.94, deduct_per_metal_unit: 5.0, process_fee_per_kg: 15.0,
          vip_bonus_pct: 1.0, floor_price_per_kg: 0, enabled: 1,
          notes: '沪金主连×0.94扣5元/g，按g/kg品位折算公斤价，扣15元精炼加工费',
          version: 1, updated_at: now, deleted: 0
        },
        {
          id: 'ps_ag', tenant_id: 'ten_demo', name: '镀银触点/银浆 · 沪银联动策略',
          metal_symbol: 'AG0', zone_name: '下炉料', calc_mode: 'grade_linked', grade_unit: 'pct',
          default_grade: 18.0, coeff: 0.92, deduct_per_metal_unit: 0.25, process_fee_per_kg: 8.0,
          vip_bonus_pct: 1.2, floor_price_per_kg: 0, enabled: 1,
          notes: '沪银主连折合克价×0.92扣0.25元/g，按含银百分比(%)折算',
          version: 1, updated_at: now, deleted: 0
        },
        {
          id: 'ps_cu', tenant_id: 'ten_demo', name: '紫铜光亮丝/铜排 · 沪铜联动策略',
          metal_symbol: 'CU0', zone_name: '非下炉料', calc_mode: 'grade_linked', grade_unit: 'pct',
          default_grade: 96.0, coeff: 0.93, deduct_per_metal_unit: 1.2, process_fee_per_kg: 0.5,
          vip_bonus_pct: 0.8, floor_price_per_kg: 30, enabled: 1,
          notes: '沪铜主连(元/吨÷1000)×0.93扣1.2元/kg，按含铜百分比折算',
          version: 1, updated_at: now, deleted: 0
        },
        {
          id: 'ps_pd', tenant_id: 'ten_demo', name: '含钯MLCC电容 · 广期钯联动策略',
          metal_symbol: 'PD0', zone_name: '钯金专线', calc_mode: 'grade_linked', grade_unit: 'g_per_kg',
          default_grade: 3.5, coeff: 0.88, deduct_per_metal_unit: 8.0, process_fee_per_kg: 25.0,
          vip_bonus_pct: 1.5, floor_price_per_kg: 0, enabled: 1,
          notes: '广期钯主连×0.88扣8元/g，按g/kg含量折算公斤收购价',
          version: 1, updated_at: now, deleted: 0
        },
        {
          id: 'ps_sn', tenant_id: 'ten_demo', name: '无铅锡渣/锡条 · 沪锡联动策略',
          metal_symbol: 'SN0', zone_name: '非下炉料', calc_mode: 'grade_linked', grade_unit: 'pct',
          default_grade: 96.5, coeff: 0.86, deduct_per_metal_unit: 5.0, process_fee_per_kg: 3.0,
          vip_bonus_pct: 0.8, floor_price_per_kg: 30, enabled: 1,
          notes: '沪锡主连(元/吨÷1000)×0.86扣5元/kg，按含锡百分比折算',
          version: 1, updated_at: now, deleted: 0
        },
        {
          id: 'ps_al', tenant_id: 'ten_demo', name: '铝散热片/铝壳 · 沪铝联动策略',
          metal_symbol: 'AL0', zone_name: '非下炉料', calc_mode: 'grade_linked', grade_unit: 'pct',
          default_grade: 95.0, coeff: 0.85, deduct_per_metal_unit: 0.5, process_fee_per_kg: 0.3,
          vip_bonus_pct: 0.5, floor_price_per_kg: 5, enabled: 1,
          notes: '沪铝主连(元/吨÷1000)×0.85扣0.5元/kg，按含铝百分比折算',
          version: 1, updated_at: now, deleted: 0
        }
      ],
      records: [
        {
          id: 'SH202612260001', tenant_id: 'ten_demo', store_id: 'st_sz', salesperson_id: 'usr_sales1', salesperson_name: '李明',
          receive_date: today, zone: '分金料', item_name: '镀金BGA芯片', weight_value: 42.5, weight_unit: 'kg', weight_kg: 42.5,
          strategy_id: 'ps_au', strategy_snapshot: 'AU0@787.50 品位2.2g/kg VIP+1%', metal_grade: 2.2,
          unit_price_per_kg: 1618.40, amount: 68782.00, paid_amount: 30000.00, debt_amount: 38782.00,
          client_name: '深圳华强林老板', client_phone: '13912345678', client_tier: 'vip',
          settle_status: '已付定金', stock_status: '在库', due_date: future1,
          notes: 'BGA镀金芯片，参考含金2.2g/kg', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612260002', tenant_id: 'ten_demo', store_id: 'st_sz', salesperson_id: 'usr_sales1', salesperson_name: '李明',
          receive_date: today, zone: '非下炉料', item_name: '一号光亮紫铜线', weight_value: 680, weight_unit: 'kg', weight_kg: 680,
          strategy_id: 'ps_cu', strategy_snapshot: 'CU0@75200.00 品位96%', metal_grade: 96,
          unit_price_per_kg: 65.48, amount: 44526.40, paid_amount: 44526.40, debt_amount: 0,
          client_name: '龙岗鑫达五金厂', client_phone: '13728881234', client_tier: 'normal',
          settle_status: '已结清', stock_status: '在库', due_date: today,
          notes: '剥皮光亮丝，干净无杂质，当场微信结清', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612250003', tenant_id: 'ten_demo', store_id: 'st_dg', salesperson_id: 'usr_sales2', salesperson_name: '陈强',
          receive_date: d1, zone: '下炉料', item_name: '高含银继电器触点', weight_value: 85.0, weight_unit: 'kg', weight_kg: 85.0,
          strategy_id: 'ps_ag', strategy_snapshot: 'AG0@8260.00 品位18% VIP+1.2%', metal_grade: 18,
          unit_price_per_kg: 1330.65, amount: 113105.25, paid_amount: 60000.00, debt_amount: 53105.25,
          client_name: '东莞长安张总', client_phone: '13688885566', client_tier: 'vip',
          settle_status: '部分结款', stock_status: '在库', due_date: future1,
          notes: '工业继电器纯银触点，实测含银18%', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612250004', tenant_id: 'ten_demo', store_id: 'st_dg', salesperson_id: 'usr_sales2', salesperson_name: '陈强',
          receive_date: d1, zone: '钯金专线', item_name: '进口贴片MLCC含钯电容', weight_value: 18.6, weight_unit: 'kg', weight_kg: 18.6,
          strategy_id: 'ps_pd', strategy_snapshot: 'PD0@268.50 品位3.5g/kg', metal_grade: 3.5,
          unit_price_per_kg: 773.98, amount: 14396.03, paid_amount: 0, debt_amount: 14396.03,
          client_name: '厚街科盛电子', client_phone: '13510002299', client_tier: 'normal',
          settle_status: '未结算', stock_status: '在库', due_date: overdue2,
          notes: '村田/TDK拆机件，待复检入库结款', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612240005', tenant_id: 'ten_demo', store_id: 'st_fs', salesperson_id: 'usr_boss', salesperson_name: '王总',
          receive_date: d2, zone: '分金料', item_name: '镀金连接器排针', weight_value: 120.0, weight_unit: 'kg', weight_kg: 120.0,
          strategy_id: 'ps_au', strategy_snapshot: 'AU0@784.00 品位1.5g/kg VIP+1%', metal_grade: 1.5,
          unit_price_per_kg: 1094.08, amount: 131289.60, paid_amount: 131289.60, debt_amount: 0,
          client_name: '佛山南海周老板', client_phone: '13825559900', client_tier: 'vip',
          settle_status: '已结清', stock_status: '已出货', due_date: d2,
          notes: '军工级镀金排针，已发赣州精炼厂', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612230006', tenant_id: 'ten_demo', store_id: 'st_sz', salesperson_id: 'usr_sales1', salesperson_name: '李明',
          receive_date: d3, zone: '下炉料', item_name: '通信基站镀金主板', weight_value: 260.0, weight_unit: 'kg', weight_kg: 260.0,
          strategy_id: 'ps_au', strategy_snapshot: 'AU0@782.00 品位0.45g/kg', metal_grade: 0.45,
          unit_price_per_kg: 313.54, amount: 81520.40, paid_amount: 40000.00, debt_amount: 41520.40,
          client_name: '深圳华强林老板', client_phone: '13912345678', client_tier: 'vip',
          settle_status: '部分结款', stock_status: '已出货', due_date: overdue1,
          notes: '华为/中兴退役基站板，已拼炉出货', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612220007', tenant_id: 'ten_demo', store_id: 'st_dg', salesperson_id: 'usr_sales2', salesperson_name: '陈强',
          receive_date: d4, zone: '非下炉料', item_name: '废旧黄铜/紫铜混合排', weight_value: 1.25, weight_unit: 't', weight_kg: 1250.0,
          strategy_id: 'ps_cu', strategy_snapshot: 'CU0@74800.00 品位88%', metal_grade: 88,
          unit_price_per_kg: 59.68, amount: 74600.00, paid_amount: 74600.00, debt_amount: 0,
          client_name: '长安永兴模具有限公司', client_phone: '13690007711', client_tier: 'normal',
          settle_status: '已结清', stock_status: '已出货', due_date: d4,
          notes: '整车过磅1.25吨，银行公户直转结清', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612210008', tenant_id: 'ten_demo', store_id: 'st_sz', salesperson_id: 'usr_boss', salesperson_name: '王总',
          receive_date: d5, zone: '钯金专线', item_name: '化工废钯碳催化剂', weight_value: 6500, weight_unit: 'g', weight_kg: 6.5,
          strategy_id: 'ps_pd', strategy_snapshot: 'PD0@265.00 品位45g/kg VIP+1.5%', metal_grade: 45,
          unit_price_per_kg: 10261.18, amount: 66697.67, paid_amount: 0, debt_amount: 66697.67,
          client_name: '惠州大亚湾化工刘工', client_phone: '13922228811', client_tier: 'vip',
          settle_status: '未结算', stock_status: '已出货', due_date: future1,
          notes: '干基实测含钯4.5%(45g/kg)，ICP化验单附后，待对公转账', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612190009', tenant_id: 'ten_demo', store_id: 'st_fs', salesperson_id: 'usr_boss', salesperson_name: '王总',
          receive_date: d7, zone: '下炉料', item_name: '光伏焊带镀银铜丝', weight_value: 310.0, weight_unit: 'kg', weight_kg: 310.0,
          strategy_id: 'ps_ag', strategy_snapshot: 'AG0@8180.00 品位3.2%', metal_grade: 3.2,
          unit_price_per_kg: 224.82, amount: 69694.20, paid_amount: 0, debt_amount: 69694.20,
          client_name: '顺德光伏新能源厂', client_phone: '13827773322', client_tier: 'normal',
          settle_status: '未结算', stock_status: '在库', due_date: overdue1,
          notes: '光伏组件边角料，待二次复称结算货款', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612170010', tenant_id: 'ten_demo', store_id: 'st_sz', salesperson_id: 'usr_sales1', salesperson_name: '李明',
          receive_date: d9, zone: '分金料', item_name: '废旧内存条金手指', weight_value: 34.0, weight_unit: 'kg', weight_kg: 34.0,
          strategy_id: 'ps_au', strategy_snapshot: 'AU0@779.50 品位3.1g/kg', metal_grade: 3.1,
          unit_price_per_kg: 2241.05, amount: 76195.70, paid_amount: 0, debt_amount: 76195.70,
          client_name: '赛格电子城阿杰', client_phone: '13588881919', client_tier: 'normal',
          settle_status: '未结算', stock_status: '已出货', due_date: overdue2,
          notes: '纯剪金手指，干燥无锡，月结客户', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612140011', tenant_id: 'ten_demo', store_id: 'st_dg', salesperson_id: 'usr_sales2', salesperson_name: '陈强',
          receive_date: d12, zone: '下炉料', item_name: '手机废旧主板混料', weight_value: 195.0, weight_unit: 'kg', weight_kg: 195.0,
          strategy_id: 'ps_au', strategy_snapshot: 'AU0@776.00 品位0.52g/kg', metal_grade: 0.52,
          unit_price_per_kg: 361.71, amount: 70533.45, paid_amount: 0, debt_amount: 70533.45,
          client_name: '东莞长安张总', client_phone: '13688885566', client_tier: 'vip',
          settle_status: '未结算', stock_status: '已出货', due_date: overdue2,
          notes: '无屏蔽罩苹果/安卓混板，待与下批合并结款', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'SH202612140012', tenant_id: 'ten_demo', store_id: 'st_fs', salesperson_id: 'usr_boss', salesperson_name: '王总',
          receive_date: d12, zone: '非下炉料', item_name: '电镀厂废银阳极板', weight_value: 22.0, weight_unit: 'kg', weight_kg: 22.0,
          strategy_id: 'ps_ag', strategy_snapshot: 'AG0@8150.00 品位92% VIP+1.2%', metal_grade: 92,
          unit_price_per_kg: 6741.80, amount: 148319.60, paid_amount: 0, debt_amount: 148319.60,
          client_name: '佛山南海周老板', client_phone: '13825559900', client_tier: 'vip',
          settle_status: '未结算', stock_status: '在库', due_date: future1,
          notes: '高纯度银阳极残板，实测Ag 92%，约定月底统一打款', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'KC202612260001', tenant_id: 'ten_demo', store_id: 'st_sz', salesperson_id: 'usr_sales1', salesperson_name: '李明',
          business_type: 'inventory', part_number: 'STM32F103C8T6', brand: 'ST 意法', package_type: 'LQFP-48',
          date_code: '2324+', condition_grade: '全新原装', warehouse_bin: 'A1-03',
          receive_date: today, zone: 'IC芯片库存', item_name: 'ST 32位单片机主控IC',
          weight_value: 5000, weight_unit: 'pcs', weight_kg: 0, shipped_qty: 1000, remaining_qty: 4000,
          outbound_logs: [
            { id: 'OB2026122601', date: today, qty: 1000, unit: 'pcs', buyer: '华强北宏达贸易商', sale_amount: 6200, pay_method: '微信转账', notes: '先出1000颗样品批，顺丰发走', operator: '王总', payment_id: 'PAY202612260012', created_at: now }
          ],
          strategy_id: '', strategy_snapshot: '', metal_grade: 0,
          unit_price_per_kg: 4.80, amount: 24000.00, paid_amount: 24000.00, debt_amount: 0,
          client_name: '华强北鑫源电子', client_phone: '13823118899', client_tier: 'vip',
          settle_status: '已结清', stock_status: '部分出货', due_date: today,
          notes: '整盘原装真空包装，5000颗已出1000颗，余4000颗在A1-03货架', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'KC202612250002', tenant_id: 'ten_demo', store_id: 'st_sz', salesperson_id: 'usr_sales1', salesperson_name: '李明',
          business_type: 'inventory', part_number: 'RC0603FR-0710KL', brand: 'YAGEO 国巨', package_type: '0603',
          date_code: '2408+', condition_grade: '全新原装', warehouse_bin: 'B2-11',
          receive_date: d1, zone: '阻容感尾货', item_name: '0603 10K 1% 贴片电阻整盘',
          weight_value: 100, weight_unit: '盘', weight_kg: 0, shipped_qty: 50, remaining_qty: 50,
          outbound_logs: [
            { id: 'OB2026122501', date: today, qty: 50, unit: '盘', buyer: '赛格老陈电子', sale_amount: 1450, pay_method: '微信转账', notes: '先提50盘现货，余50盘留仓', operator: '李明', payment_id: 'PAY202612250013', created_at: now }
          ],
          strategy_id: '', strategy_snapshot: '', metal_grade: 0,
          unit_price_per_kg: 20.00, amount: 2000.00, paid_amount: 1000.00, debt_amount: 1000.00,
          client_name: '宝安创智SMT代工厂', client_phone: '13714556622', client_tier: 'normal',
          settle_status: '已付定金', stock_status: '部分出货', due_date: future1,
          notes: '每盘5K，100盘已卖50盘，剩余50盘在B2-11货架', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'KC202612240003', tenant_id: 'ten_demo', store_id: 'st_dg', salesperson_id: 'usr_sales2', salesperson_name: '陈强',
          business_type: 'inventory', part_number: 'GRM155R71C104KA88D', brand: 'Murata 村田', package_type: '0402',
          date_code: '2340+', condition_grade: '散新/尾数', warehouse_bin: 'C1-05',
          receive_date: d2, zone: '阻容感尾货', item_name: '0402 100nF 16V X7R 贴片电容',
          weight_value: 850, weight_unit: 'K', weight_kg: 0, shipped_qty: 0, remaining_qty: 850,
          strategy_id: '', strategy_snapshot: '', metal_grade: 0,
          unit_price_per_kg: 6.20, amount: 5270.00, paid_amount: 5270.00, debt_amount: 0,
          client_name: '东莞松山湖电子仓', client_phone: '13631229900', client_tier: 'vip',
          settle_status: '已结清', stock_status: '在库', due_date: d2,
          notes: '村田原装贴片MLCC电容尾货，防潮袋封装', version: 1, created_at: now, updated_at: now, deleted: 0
        }
      ],
      payments: [
        {
          id: 'PAY202612260001', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: 'SH202612260001',
          client_name: '深圳华强林老板', direction: 'payable_out', pay_type: 'deposit',
          amount: 30000.00, pay_method: '微信转账', pay_date: today,
          operator_id: 'usr_sales1', operator_name: '李明', notes: '首笔收货定金', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612260002', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: 'SH202612260002',
          client_name: '龙岗鑫达五金厂', direction: 'payable_out', pay_type: 'full',
          amount: 44526.40, pay_method: '微信转账', pay_date: today,
          operator_id: 'usr_sales1', operator_name: '李明', notes: '过磅后当场全额结清', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612250003', tenant_id: 'ten_demo', store_id: 'st_dg', record_id: 'SH202612250003',
          client_name: '东莞长安张总', direction: 'payable_out', pay_type: 'installment',
          amount: 60000.00, pay_method: '银行卡', pay_date: d1,
          operator_id: 'usr_sales2', operator_name: '陈强', notes: '先付6万，余款待化验复核后结', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612240004', tenant_id: 'ten_demo', store_id: 'st_fs', record_id: 'SH202612240005',
          client_name: '佛山南海周老板', direction: 'payable_out', pay_type: 'full',
          amount: 131289.60, pay_method: '银行卡', pay_date: d2,
          operator_id: 'usr_boss', operator_name: '王总', notes: '全额银行打款结清', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612230005', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: 'SH202612230006',
          client_name: '深圳华强林老板', direction: 'payable_out', pay_type: 'installment',
          amount: 40000.00, pay_method: '支付宝', pay_date: d3,
          operator_id: 'usr_boss', operator_name: '王总', notes: '阶段性打款4万', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612220006', tenant_id: 'ten_demo', store_id: 'st_dg', record_id: 'SH202612220007',
          client_name: '长安永兴模具有限公司', direction: 'payable_out', pay_type: 'full',
          amount: 74600.00, pay_method: '银行卡', pay_date: d4,
          operator_id: 'usr_sales2', operator_name: '陈强', notes: '整车紫铜一次结清', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612240007', tenant_id: 'ten_demo', store_id: 'st_fs', record_id: '',
          client_name: '赣州精炼冶炼厂', direction: 'receivable_in', pay_type: 'collection',
          amount: 298500.00, pay_method: '银行卡', pay_date: d2,
          operator_id: 'usr_boss', operator_name: '王总', notes: '12月中旬分金料+银阳极板冶炼出货回款', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612260008', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: '',
          client_name: '清远有色金属精炼中心', direction: 'receivable_in', pay_type: 'collection',
          amount: 168000.00, pay_method: '银行卡', pay_date: today,
          operator_id: 'usr_boss', operator_name: '王总', notes: '基站主板与紫铜批次出货回款', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612260009', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: 'KC202612260001',
          client_name: '华强北鑫源电子', direction: 'payable_out', pay_type: 'full',
          amount: 24000.00, pay_method: '银行卡', pay_date: today,
          operator_id: 'usr_sales1', operator_name: '李明', notes: 'STM32 5000颗整批收货结清', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612250010', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: 'KC202612250002',
          client_name: '宝安创智SMT代工厂', direction: 'payable_out', pay_type: 'deposit',
          amount: 1000.00, pay_method: '微信转账', pay_date: d1,
          operator_id: 'usr_sales1', operator_name: '李明', notes: '0603贴片电阻100盘首笔定金', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612240011', tenant_id: 'ten_demo', store_id: 'st_dg', record_id: 'KC202612240003',
          client_name: '东莞松山湖电子仓', direction: 'payable_out', pay_type: 'full',
          amount: 5270.00, pay_method: '微信转账', pay_date: d2,
          operator_id: 'usr_sales2', operator_name: '陈强', notes: '村田电容850K当场结清', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612260012', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: 'KC202612260001',
          client_name: '华强北宏达贸易商', direction: 'receivable_in', pay_type: 'collection',
          amount: 6200.00, pay_method: '微信转账', pay_date: today,
          operator_id: 'usr_boss', operator_name: '王总', notes: '分批出库 1,000 pcs（STM32F103C8T6） · 先出1000颗样品批，顺丰发走', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612250013', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: 'KC202612250002',
          client_name: '赛格老陈电子', direction: 'receivable_in', pay_type: 'collection',
          amount: 1450.00, pay_method: '微信转账', pay_date: today,
          operator_id: 'usr_sales1', operator_name: '李明', notes: '分批出库 50 盘（RC0603FR-0710KL） · 先提50盘现货，余50盘留仓', version: 1, created_at: now, updated_at: now, deleted: 0
        },
        {
          id: 'PAY202612230014', tenant_id: 'ten_demo', store_id: 'st_sz', record_id: '',
          client_name: '江西贵金属精炼厂', direction: 'receivable_in', pay_type: 'collection',
          amount: 108000.00, pay_method: '银行卡', pay_date: d3,
          operator_id: 'usr_boss', operator_name: '王总', notes: '废钯碳催化剂与金手指批次精炼出货回款', version: 1, created_at: now, updated_at: now, deleted: 0
        }
      ],
      daily_ledger: [
        { id: 'DL202612270001', tenant_id: 'ten_demo', user_id: 'usr_boss', entry_type: 'expense', category: '餐饮', amount: 32.00, account: '微信', entry_date: today, note: '中午档口快餐两份', version: 1, created_at: now, updated_at: now, deleted: 0 },
        { id: 'DL202612270002', tenant_id: 'ten_demo', user_id: 'usr_boss', entry_type: 'expense', category: '油费/交通', amount: 260.00, account: '微信', entry_date: today, note: '收货小货车加满油', version: 1, created_at: now, updated_at: now, deleted: 0 },
        { id: 'DL202612260003', tenant_id: 'ten_demo', user_id: 'usr_boss', entry_type: 'expense', category: '物流/快递', amount: 23.00, account: '支付宝', entry_date: d1, note: '顺丰寄化验样品', version: 1, created_at: now, updated_at: now, deleted: 0 },
        { id: 'DL202612260004', tenant_id: 'ten_demo', user_id: 'usr_boss', entry_type: 'income', category: '生意零收', amount: 180.00, account: '现金', entry_date: d1, note: '零星拆机铜屑当场现金出', version: 1, created_at: now, updated_at: now, deleted: 0 }
      ],
      server_version: 1,
      _sandbox_v: SANDBOX_VERSION,
      pending_ops: [],
      conflicts: []
    };
  }

  function loadInitialDb() {
    var raw = Bridge.loadData(STORAGE_KEY);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.tenants) {
          if (!parsed.tenants.DEMO2026 || parsed.tenants.DEMO2026._sandbox_v !== SANDBOX_VERSION) {
            parsed.tenants.DEMO2026 = createDemoTenantData();
          }
          return parsed;
        }
      } catch (e) {}
    }
    return {
      tenants: {
        DEMO2026: createDemoTenantData()
      }
    };
  }

  function loadSession() {
    var raw = Bridge.loadData(SESSION_KEY);
    if (raw) {
      try { return JSON.parse(raw); } catch (e) {}
    }
    return null;
  }

  function loadConfig() {
    var raw = Bridge.loadData(CONFIG_KEY);
    if (raw) {
      try {
        var c = JSON.parse(raw);
        if (!c.uiMode) c.uiMode = 'simple';
        return c;
      } catch (e) {}
    }
    return {
      syncMode: 'local', // 'local' | 'cloud'
      apiBaseUrl: '',
      lastSyncAt: '',
      uiMode: 'simple' // 'simple' (default mass-market 5-sec mode) | 'pro' (full multi-zone/strategy mode)
    };
  }

  var _db = loadInitialDb();
  var _session = loadSession();
  var _config = loadConfig();

  function saveDb() {
    Bridge.saveData(STORAGE_KEY, JSON.stringify(_db));
  }

  function saveSession() {
    if (_session) Bridge.saveData(SESSION_KEY, JSON.stringify(_session));
    else Bridge.saveData(SESSION_KEY, '');
  }

  function saveConfig() {
    Bridge.saveData(CONFIG_KEY, JSON.stringify(_config));
  }

  function getActiveTenantCode() {
    if (!_session || !_session.companyCode) return null;
    return _session.companyCode;
  }

  function getTenantBucket() {
    var code = getActiveTenantCode();
    if (!code) return null;
    if (!_db.tenants[code]) {
      _db.tenants[code] = createDemoTenantData();
    }
    return _db.tenants[code];
  }

  function getCurrentUser() {
    if (!_session) return null;
    if (_session.user) {
      var bucket = getTenantBucket();
      if (bucket) {
        var fresh = bucket.users.find(function (u) { return u.id === _session.user.id; });
        if (fresh) return fresh;
      }
      return _session.user;
    }
    return null;
  }

  function isBoss() {
    var u = getCurrentUser();
    return !!(u && u.role === 'boss');
  }

  function getPerms() {
    var u = getCurrentUser();
    if (!u) return {};
    if (u.role === 'boss') {
      return { view_scope: 'all', can_view_cost_strategy: true, can_record_payment: true, can_export: true, can_delete: true };
    }
    return u.permissions || { view_scope: 'own', can_view_cost_strategy: false, can_record_payment: true, can_export: false, can_delete: false };
  }

  function getStoreMap() {
    var bucket = getTenantBucket();
    var map = {};
    if (!bucket) return map;
    (bucket.stores || []).forEach(function (s) {
      if (!s.deleted) map[s.id] = s;
    });
    return map;
  }

  function getActiveStores() {
    var bucket = getTenantBucket();
    if (!bucket) return [];
    return (bucket.stores || []).filter(function (s) { return !s.deleted; });
  }

  function getZones() {
    var bucket = getTenantBucket();
    if (!bucket) return [];
    return (bucket.zones || [])
      .filter(function (z) { return !z.deleted; })
      .sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
  }

  function getZoneThemeByName(zoneName) {
    var zones = getZones();
    var found = zones.find(function (z) { return z.name === zoneName; });
    return U.getZoneTheme(found ? found.color_index : 0);
  }

  function getVisibleRecords() {
    var bucket = getTenantBucket();
    var u = getCurrentUser();
    if (!bucket || !u) return [];
    var perms = getPerms();
    return (bucket.records || []).filter(function (r) {
      if (r.deleted) return false;
      if (u.role === 'boss') return true;
      if (perms.view_scope === 'store') return r.store_id === u.store_id;
      return r.salesperson_id === u.id;
    }).sort(function (a, b) {
      if (a.receive_date !== b.receive_date) return a.receive_date < b.receive_date ? 1 : -1;
      var ca = a.created_at || '';
      var cb = b.created_at || '';
      if (ca !== cb) return ca < cb ? 1 : -1;
      return (a.id < b.id) ? 1 : -1;
    });
  }

  function getVisiblePayments() {
    var bucket = getTenantBucket();
    var u = getCurrentUser();
    if (!bucket || !u) return [];
    var perms = getPerms();
    var visRecIds = {};
    getVisibleRecords().forEach(function (r) { visRecIds[r.id] = true; });
    return (bucket.payments || []).filter(function (p) {
      if (p.deleted) return false;
      if (u.role === 'boss') return true;
      if (p.record_id && visRecIds[p.record_id]) return true;
      if (perms.view_scope === 'store') return p.store_id === u.store_id;
      return p.operator_id === u.id;
    }).sort(function (a, b) {
      if (a.pay_date !== b.pay_date) return a.pay_date < b.pay_date ? 1 : -1;
      return (a.id < b.id) ? 1 : -1;
    });
  }

  function getStrategies(includeDisabled) {
    var bucket = getTenantBucket();
    if (!bucket) return [];
    return (bucket.strategies || []).filter(function (s) {
      if (s.deleted) return false;
      return includeDisabled ? true : !!s.enabled;
    });
  }

  function getDailyLedger() {
    var bucket = getTenantBucket();
    var u = getCurrentUser();
    if (!bucket || !u) return [];
    bucket.daily_ledger = bucket.daily_ledger || [];
    return bucket.daily_ledger.filter(function (d) {
      if (d.deleted) return false;
      return !d.user_id || d.user_id === u.id;
    }).sort(function (a, b) {
      if (a.entry_date !== b.entry_date) return a.entry_date < b.entry_date ? 1 : -1;
      return (a.created_at || a.id) < (b.created_at || b.id) ? 1 : -1;
    });
  }

  var DEFAULT_DAILY_CATS = {
    expense: [
      { name: '餐饮', color: '#EA580C' },
      { name: '油费/交通', color: '#2563EB' },
      { name: '房租/水电', color: '#7C3AED' },
      { name: '日用采购', color: '#0D9488' },
      { name: '物流/快递', color: '#D97706' },
      { name: '货款杂费', color: '#B45309' },
      { name: '人情往来', color: '#E11D48' },
      { name: '其他支出', color: '#64748B' }
    ],
    income: [
      { name: '生意零收', color: '#059669' },
      { name: '货款尾款', color: '#047857' },
      { name: '工资/分红', color: '#0284C7' },
      { name: '退款/返现', color: '#0D9488' },
      { name: '其他收入', color: '#475569' }
    ]
  };

  function getDailyCategories() {
    var bucket = getTenantBucket();
    if (!bucket) return U.clone(DEFAULT_DAILY_CATS);
    if (!bucket.daily_categories || !Array.isArray(bucket.daily_categories.expense) || !Array.isArray(bucket.daily_categories.income)) {
      bucket.daily_categories = U.clone(DEFAULT_DAILY_CATS);
    }
    // Auto-discover any custom category names synced from cloud entries on other devices
    var palette = ['#EA580C', '#2563EB', '#7C3AED', '#0D9488', '#D97706', '#059669', '#E11D48', '#4F46E5'];
    var changed = false;
    getDailyLedger().forEach(function (d) {
      var t = d.entry_type === 'income' ? 'income' : 'expense';
      var list = bucket.daily_categories[t];
      if (d.category && !list.some(function (c) { return c.name === d.category; })) {
        list.push({ name: d.category, color: palette[list.length % palette.length], custom: true });
        changed = true;
      }
    });
    if (changed) saveDb();
    return bucket.daily_categories;
  }

  function saveDailyCategories(cats) {
    var bucket = getTenantBucket();
    if (!bucket) return;
    bucket.daily_categories = cats;
    saveDb();
  }

  function resetDailyCategories() {
    var bucket = getTenantBucket();
    if (!bucket) return;
    bucket.daily_categories = U.clone(DEFAULT_DAILY_CATS);
    saveDb();
  }

  /* ---------- Auto-Learning & Custom Quick-Pick Receiving Items ---------- */
  var DEFAULT_QUICK_ITEMS = {
    scrap: [
      { label: '紫铜线', unit: 'jin' },
      { label: '废黄铜', unit: 'jin' },
      { label: '废铝', unit: 'jin' },
      { label: '无铅锡渣', unit: 'kg' },
      { label: '旧主板/电路板', unit: 'jin' },
      { label: '旧电机', unit: 'jin' },
      { label: 'IC芯片', unit: 'pcs' },
      { label: '贴片电阻', unit: '盘' },
      { label: '统货打包', unit: '批' }
    ],
    inventory: [
      { label: 'ST 32位单片机', unit: 'pcs' },
      { label: 'TI 电源芯片', unit: 'pcs' },
      { label: '国巨 0603 电阻', unit: '盘' },
      { label: '村田 MLCC 电容', unit: 'K' },
      { label: 'MOS管/二极管', unit: '盘' },
      { label: '呆滞电子尾货', unit: '箱' }
    ]
  };

  function getQuickItems(bizType) {
    var key = bizType === 'inventory' ? 'inventory' : 'scrap';
    var bucket = getTenantBucket();
    if (!bucket) return U.clone(DEFAULT_QUICK_ITEMS[key]);
    if (!bucket.quick_items || !Array.isArray(bucket.quick_items.scrap) || !Array.isArray(bucket.quick_items.inventory)) {
      bucket.quick_items = U.clone(DEFAULT_QUICK_ITEMS);
    }
    bucket.dismissed_quick_items = bucket.dismissed_quick_items || { scrap: [], inventory: [] };
    var list = bucket.quick_items[key];
    var dismissed = bucket.dismissed_quick_items[key] || [];
    var isDemo = getActiveTenantCode() === 'DEMO2026';

    // Cross-device auto-discovery from non-seed cloud records (keeps demo clean, syncs real users)
    var changed = false;
    var recs = getVisibleRecords();
    for (var i = 0; i < recs.length && list.length < 24; i++) {
      var r = recs[i];
      if (!r || !r.item_name) continue;
      if (isDemo && (/^(SH|KC)202612\d+$/.test(r.id))) continue;
      var recKey = (r.business_type === 'inventory') ? 'inventory' : 'scrap';
      if (recKey !== key) continue;
      var clean = String(r.item_name).trim().slice(0, 18);
      if (!clean || dismissed.indexOf(clean) !== -1) continue;
      if (!list.some(function (x) { return x.label === clean; })) {
        list.push({ label: clean, unit: r.weight_unit || (key === 'inventory' ? 'pcs' : 'jin'), custom: true });
        changed = true;
      }
    }
    if (changed) saveDb();
    return list;
  }

  function rememberQuickItem(label, unit, bizType) {
    var clean = String(label || '').trim().slice(0, 18);
    if (!clean) return { added: false };
    var key = bizType === 'inventory' ? 'inventory' : 'scrap';
    var bucket = getTenantBucket();
    if (!bucket) return { added: false };
    var list = getQuickItems(key);
    bucket.dismissed_quick_items = bucket.dismissed_quick_items || { scrap: [], inventory: [] };
    var dArr = bucket.dismissed_quick_items[key] || [];
    var dIdx = dArr.indexOf(clean);
    if (dIdx !== -1) dArr.splice(dIdx, 1);

    var existing = list.find(function (x) { return x.label === clean; });
    if (existing) {
      if (unit && existing.unit !== unit) {
        existing.unit = unit;
        saveDb();
      }
      return { added: false, item: existing };
    }
    var item = { label: clean, unit: unit || (key === 'inventory' ? 'pcs' : 'jin'), custom: true };
    list.push(item);
    saveDb();
    return { added: true, item: item };
  }

  function removeQuickItem(label, bizType) {
    var key = bizType === 'inventory' ? 'inventory' : 'scrap';
    var bucket = getTenantBucket();
    if (!bucket) return { error: '未加载账套' };
    var list = getQuickItems(key);
    if (list.length <= 1) return { error: '至少保留 1 个常用货品' };
    bucket.quick_items[key] = list.filter(function (x) { return x.label !== label; });
    bucket.dismissed_quick_items = bucket.dismissed_quick_items || { scrap: [], inventory: [] };
    bucket.dismissed_quick_items[key] = bucket.dismissed_quick_items[key] || [];
    if (bucket.dismissed_quick_items[key].indexOf(label) === -1) {
      bucket.dismissed_quick_items[key].push(label);
    }
    saveDb();
    return { ok: true };
  }

  function resetQuickItems(bizType) {
    var key = bizType === 'inventory' ? 'inventory' : 'scrap';
    var bucket = getTenantBucket();
    if (!bucket) return;
    bucket.quick_items = bucket.quick_items || U.clone(DEFAULT_QUICK_ITEMS);
    bucket.quick_items[key] = U.clone(DEFAULT_QUICK_ITEMS[key]);
    bucket.dismissed_quick_items = bucket.dismissed_quick_items || { scrap: [], inventory: [] };
    bucket.dismissed_quick_items[key] = [];
    saveDb();
  }

  function recalcRecordFinancials(recordId) {
    var bucket = getTenantBucket();
    if (!bucket || !recordId) return;
    var rec = bucket.records.find(function (r) { return r.id === recordId && !r.deleted; });
    if (!rec) return;
    var linkedPays = bucket.payments.filter(function (p) {
      return !p.deleted && p.record_id === recordId && p.direction === 'payable_out';
    });
    var paidSum = linkedPays.reduce(function (acc, p) { return acc + U.num(p.amount, 0); }, 0);
    rec.paid_amount = U.round2(paidSum);
    rec.debt_amount = U.round2(Math.max(0, U.num(rec.amount, 0) - rec.paid_amount));
    if (rec.amount <= 0) {
      rec.settle_status = rec.paid_amount > 0 ? '已付定金' : '未结算';
    } else if (rec.paid_amount <= 0) {
      rec.settle_status = '未结算';
    } else if (rec.paid_amount >= rec.amount - 0.005) {
      rec.debt_amount = 0;
      rec.settle_status = '已结清';
    } else if (linkedPays.length === 1 && linkedPays[0].pay_type === 'deposit') {
      rec.settle_status = '已付定金';
    } else {
      rec.settle_status = '部分结款';
    }
    rec.updated_at = U.nowIso();
  }

  function getCustomerDebtSummaries() {
    var records = getVisibleRecords();
    var today = U.todayStr();
    var map = {};
    records.forEach(function (r) {
      var cname = (r.client_name || '散客/未填客户').trim();
      if (!map[cname]) {
        map[cname] = {
          client_name: cname,
          client_phone: r.client_phone || '',
          client_tier: r.client_tier || 'normal',
          count: 0,
          total_amount: 0,
          total_paid: 0,
          total_debt: 0,
          overdue_count: 0,
          orders: []
        };
      }
      var item = map[cname];
      if (!item.client_phone && r.client_phone) item.client_phone = r.client_phone;
      if (r.client_tier === 'vip') item.client_tier = 'vip';
      item.count += 1;
      item.total_amount = U.round2(item.total_amount + U.num(r.amount, 0));
      item.total_paid = U.round2(item.total_paid + U.num(r.paid_amount, 0));
      item.total_debt = U.round2(item.total_debt + U.num(r.debt_amount, 0));
      if (r.debt_amount > 0 && r.due_date && r.due_date < today) {
        item.overdue_count += 1;
      }
      item.orders.push(r);
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      if (b.total_debt !== a.total_debt) return b.total_debt - a.total_debt;
      return b.total_amount - a.total_amount;
    });
  }

  function queueOp(entity, action, payload) {
    var bucket = getTenantBucket();
    if (!bucket) return;
    bucket.pending_ops = bucket.pending_ops || [];
    bucket.pending_ops.push({
      op_id: U.genId('OP'),
      entity: entity,
      action: action,
      payload: U.clone(payload),
      client_version: payload.version || 0,
      created_at: U.nowIso()
    });
  }

  function registerLocalTenant(companyName, bossName, username, password, phone, inviteCode, industryMode) {
    var code = (inviteCode || '').trim().toUpperCase();
    if (!code) code = 'GS' + String(Math.floor(1000 + Math.random() * 9000));
    if (_db.tenants[code]) {
      throw new Error('企业邀请码 ' + code + ' 已存在，请更换或直接登录');
    }
    var now = U.nowIso();
    var mode = industryMode || 'both';
    var trialDays = _platformPublic.default_trial_days || 3;
    var expiresAt = new Date(Date.now() + trialDays * 86400000).toISOString();
    var tenId = 'ten_' + code.toLowerCase();
    var stId = 'st_' + code.toLowerCase() + '_hq';
    var bossId = 'usr_' + code.toLowerCase() + '_boss';
    var demoSeed = createDemoTenantData();
    var starterZones = mode === 'inventory'
      ? [
          { id: U.genId('zn_'), tenant_id: tenId, name: 'IC芯片库存', subtitle: 'MCU/电源/存储IC', color_index: 5, sort_order: 0, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '阻容感尾货', subtitle: '贴片电阻/MLCC/电感', color_index: 7, sort_order: 1, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '二三极管/连接器', subtitle: 'MOS管/接插件', color_index: 1, sort_order: 2, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '工厂呆滞统货', subtitle: '整批退港/尾货打包', color_index: 0, sort_order: 3, version: 1, updated_at: now, deleted: 0 }
        ]
      : mode === 'scrap'
      ? [
          { id: U.genId('zn_'), tenant_id: tenId, name: '下炉料', subtitle: '熔炼入炉', color_index: 0, sort_order: 0, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '非下炉料', subtitle: '拆解/分选', color_index: 1, sort_order: 1, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '分金料', subtitle: '提纯精炼', color_index: 2, sort_order: 2, version: 1, updated_at: now, deleted: 0 }
        ]
      : [
          { id: U.genId('zn_'), tenant_id: tenId, name: '下炉料', subtitle: '熔炼入炉', color_index: 0, sort_order: 0, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '非下炉料', subtitle: '拆解/分选', color_index: 1, sort_order: 1, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '分金料', subtitle: '提纯精炼', color_index: 2, sort_order: 2, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: 'IC芯片库存', subtitle: '原装/呆滞/拆机IC', color_index: 5, sort_order: 3, version: 1, updated_at: now, deleted: 0 },
          { id: U.genId('zn_'), tenant_id: tenId, name: '阻容感尾货', subtitle: '贴片电阻/电容/接插件', color_index: 7, sort_order: 4, version: 1, updated_at: now, deleted: 0 }
        ];

    _db.tenants[code] = {
      tenant: {
        id: tenId,
        company_name: companyName.trim(),
        receipt_title: mode === 'inventory' ? '电子库存入库凭证' : '收货入库凭证',
        receipt_footer: companyName.trim() + '  |  联系电话：' + (phone || '—') + '  |  诚信收货 · 精准称重 · 当场结款',
        contact_phone: phone || '',
        invite_code: code,
        industry_mode: mode,
        plan_tier: 'trial',
        expires_at: expiresAt,
        max_stores: 1,
        max_users: 2,
        status: 'active',
        created_at: now,
        updated_at: now
      },
      stores: [
        { id: stId, tenant_id: tenId, name: companyName.trim() + '总店', address: '', phone: phone || '', status: 'active', version: 1, updated_at: now, deleted: 0 }
      ],
      users: [
        {
          id: bossId, tenant_id: tenId, store_id: stId,
          username: username.trim(), password: password, display_name: bossName.trim() || '老板', phone: phone || '',
          role: 'boss',
          permissions: { view_scope: 'all', can_view_cost_strategy: true, can_record_payment: true, can_export: true, can_delete: true },
          status: 'active', version: 1, updated_at: now
        }
      ],
      zones: starterZones,
      strategies: demoSeed.strategies.map(function (s, idx) {
        var copy = U.clone(s);
        copy.id = 'ps_' + code.toLowerCase() + '_' + (idx + 1);
        copy.tenant_id = tenId;
        copy.zone_name = starterZones[0].name;
        return copy;
      }),
      records: [],
      payments: [],
      daily_ledger: [],
      server_version: 1,
      pending_ops: [],
      conflicts: []
    };
    saveDb();
    return { code: code, user: _db.tenants[code].users[0], tenant: _db.tenants[code].tenant };
  }

  function getLicense() {
    var code = getActiveTenantCode();
    var isDemo = code === 'DEMO2026';
    var bucket = getTenantBucket();
    var t = (bucket && bucket.tenant) || {};
    var sessLic = (_session && _session.license) || null;
    if (isDemo) {
      return {
        plan_tier: 'enterprise',
        plan_label: '演示体验版',
        days_left: 9999,
        expired: false,
        suspended: false,
        is_demo: true,
        max_stores: 99,
        max_users: 99,
        expires_at: '2099-12-31T23:59:59Z',
        contact_wechat: _platformPublic.contact_wechat,
        contact_phone: _platformPublic.contact_phone,
        pricing_notice: _platformPublic.pricing_notice
      };
    }
    var expiresAt = (sessLic && sessLic.expires_at) || t.expires_at || new Date(Date.now() + 3 * 86400000).toISOString();
    var expMs = Date.parse(expiresAt) || 0;
    var serverMs = (sessLic && sessLic.server_now) ? (Date.parse(sessLic.server_now) || 0) : 0;
    var prevMax = Number(_config.maxSeenMs) || 0;
    var nowMs = Math.max(Date.now(), serverMs, prevMax);
    if (nowMs > prevMax) {
      _config.maxSeenMs = nowMs;
      saveConfig();
    }
    var status = (sessLic && sessLic.status) || t.status || 'active';
    var planTier = (sessLic && sessLic.plan_tier) || t.plan_tier || 'trial';
    var suspended = status === 'suspended';
    var expired = suspended || (expMs > 0 && expMs <= nowMs);
    var daysLeft = Math.max(0, Math.ceil((expMs - nowMs) / 86400000));
    var labels = { trial: '3天免费试用版', monthly: '30天体验月卡', personal: '个体档口版', team: '团队多店版', enterprise: '旗舰定制版' };
    return {
      plan_tier: planTier,
      plan_label: (sessLic && sessLic.plan_label) || labels[planTier] || planTier,
      expires_at: expiresAt,
      days_left: daysLeft,
      expired: expired,
      suspended: suspended,
      is_demo: false,
      max_stores: (sessLic && sessLic.max_stores) || t.max_stores || 1,
      max_users: (sessLic && sessLic.max_users) || t.max_users || 2,
      contact_wechat: (sessLic && sessLic.contact_wechat) || _platformPublic.contact_wechat,
      contact_phone: (sessLic && sessLic.contact_phone) || _platformPublic.contact_phone,
      pricing_notice: (sessLic && sessLic.pricing_notice) || _platformPublic.pricing_notice
    };
  }

  function setLicense(lic) {
    if (!lic) return;
    if (lic.server_now) {
      var sm = Date.parse(lic.server_now) || 0;
      if (sm > (Number(_config.maxSeenMs) || 0)) {
        _config.maxSeenMs = sm;
        saveConfig();
      }
    }
    if (_session) {
      _session.license = lic;
      saveSession();
    }
    var bucket = getTenantBucket();
    if (bucket && bucket.tenant) {
      bucket.tenant.plan_tier = lic.plan_tier || bucket.tenant.plan_tier;
      bucket.tenant.expires_at = lic.expires_at || bucket.tenant.expires_at;
      bucket.tenant.max_stores = lic.max_stores || bucket.tenant.max_stores;
      bucket.tenant.max_users = lic.max_users || bucket.tenant.max_users;
      bucket.tenant.status = lic.status || bucket.tenant.status;
      saveDb();
    }
  }

  function isLicenseLocked() {
    var lic = getLicense();
    return !lic.is_demo && (lic.expired || lic.suspended);
  }

  function getPlatformPublic() { return _platformPublic; }
  function setPlatformPublic(info) {
    if (!info) return;
    _platformPublic = Object.assign({}, _platformPublic, info);
    try { Bridge.saveData(PLATFORM_KEY, JSON.stringify(_platformPublic)); } catch (e) {}
  }

  function isDemoSandbox() {
    return getActiveTenantCode() === 'DEMO2026';
  }

  function resetDemoTenant() {
    _db.tenants.DEMO2026 = createDemoTenantData();
    saveDb();
    if (_session && _session.companyCode === 'DEMO2026') {
      var uname = (_session.user && _session.user.username) || 'boss';
      var freshUser = _db.tenants.DEMO2026.users.find(function (u) { return u.username === uname; }) || _db.tenants.DEMO2026.users[0];
      _session.user = U.clone(freshUser);
      if (_session.user) delete _session.user.password;
      _session.mode = 'sandbox';
      saveSession();
    }
  }

  JinPan.State = {
    SANDBOX_VERSION: SANDBOX_VERSION,
    getDb: function () { return _db; },
    saveDb: saveDb,
    getSession: function () { return _session; },
    setSession: function (sess) { _session = sess; saveSession(); },
    clearSession: function () { _session = null; saveSession(); },
    getConfig: function () { return _config; },
    updateConfig: function (patch) {
      Object.assign(_config, patch || {});
      saveConfig();
    },
    getActiveTenantCode: getActiveTenantCode,
    getTenantBucket: getTenantBucket,
    ensureTenantBucket: function (code, tenantObj, storesArr) {
      if (!_db.tenants[code]) {
        _db.tenants[code] = {
          tenant: tenantObj || { id: 'ten_' + code, company_name: code, invite_code: code },
          stores: storesArr || [],
          users: [],
          zones: [],
          strategies: [],
          records: [],
          payments: [],
          daily_ledger: [],
          server_version: 0,
          pending_ops: [],
          conflicts: []
        };
      } else if (tenantObj) {
        _db.tenants[code].tenant = Object.assign(_db.tenants[code].tenant || {}, tenantObj);
        if (storesArr && storesArr.length) _db.tenants[code].stores = storesArr;
      }
      saveDb();
      return _db.tenants[code];
    },
    getCurrentUser: getCurrentUser,
    isBoss: isBoss,
    getPerms: getPerms,
    getStoreMap: getStoreMap,
    getActiveStores: getActiveStores,
    getZones: getZones,
    getZoneThemeByName: getZoneThemeByName,
    getVisibleRecords: getVisibleRecords,
    getVisiblePayments: getVisiblePayments,
    getStrategies: getStrategies,
    getDailyLedger: getDailyLedger,
    getDailyCategories: getDailyCategories,
    saveDailyCategories: saveDailyCategories,
    resetDailyCategories: resetDailyCategories,
    getQuickItems: getQuickItems,
    rememberQuickItem: rememberQuickItem,
    removeQuickItem: removeQuickItem,
    resetQuickItems: resetQuickItems,
    isDemoSandbox: isDemoSandbox,
    recalcRecordFinancials: recalcRecordFinancials,
    getCustomerDebtSummaries: getCustomerDebtSummaries,
    queueOp: queueOp,
    registerLocalTenant: registerLocalTenant,
    resetDemoTenant: resetDemoTenant,
    createDemoTenantData: createDemoTenantData,
    getLicense: getLicense,
    setLicense: setLicense,
    isLicenseLocked: isLicenseLocked,
    getPlatformPublic: getPlatformPublic,
    setPlatformPublic: setPlatformPublic,
    isProMode: function () { return _config.uiMode === 'pro'; },
    setUiMode: function (mode) {
      _config.uiMode = (mode === 'pro' ? 'pro' : 'simple');
      saveConfig();
    }
  };
})(window);
