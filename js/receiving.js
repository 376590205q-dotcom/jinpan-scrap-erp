/* ==========================================================================
   金算盘 Pro — Receiving Ledger & Dynamic 8-Color Zones Module
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Market = JinPan.Market;
  var Bridge = JinPan.Bridge;

  var _filters = {
    zone: 'ALL',
    business_type: 'ALL',
    store_id: 'ALL',
    salesperson_id: 'ALL',
    stock_status: 'ALL',
    settle_status: 'ALL',
    date_from: '',
    date_to: '',
    q: ''
  };
  var _editingRecordId = null;
  var _formCollapsed = false;
  var _formBizType = 'scrap'; // 'scrap' | 'inventory'

  var INV_ITEM_SUGGESTIONS = [
    'ST 32位单片机 IC芯片', 'TI 电源管理芯片', '国巨 0603 10K 贴片电阻', '国巨 0402 贴片电阻',
    '村田 0402 100nF MLCC电容', '三星 0603 10uF 贴片电容', 'SOT-23 贴片二三极管',
    'MOS场效应管', '无源晶振/电感磁珠', '板对板连接器/继电器', '工厂呆滞整盘尾货', 'BGA拆机测试好芯片'
  ];

  function getFilteredRecords() {
    var list = State.getVisibleRecords();
    return list.filter(function (r) {
      if (_filters.zone !== 'ALL' && r.zone !== _filters.zone) return false;
      if (_filters.business_type !== 'ALL' && (r.business_type || 'scrap') !== _filters.business_type) return false;
      if (_filters.store_id !== 'ALL' && r.store_id !== _filters.store_id) return false;
      if (_filters.salesperson_id !== 'ALL' && r.salesperson_id !== _filters.salesperson_id) return false;
      if (_filters.stock_status !== 'ALL' && r.stock_status !== _filters.stock_status) return false;
      if (_filters.settle_status !== 'ALL' && r.settle_status !== _filters.settle_status) return false;
      if (_filters.date_from && r.receive_date < _filters.date_from) return false;
      if (_filters.date_to && r.receive_date > _filters.date_to) return false;
      if (_filters.q) {
        var kw = _filters.q.toLowerCase();
        var blob = [
          r.id, r.item_name, r.part_number, r.brand, r.package_type, r.date_code,
          r.condition_grade, r.warehouse_bin, r.client_name, r.client_phone,
          r.notes, r.zone, r.salesperson_name
        ].join(' ').toLowerCase();
        if (blob.indexOf(kw) === -1) return false;
      }
      return true;
    });
  }

  function showPartialOutboundModal(rec) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    var totalQty = U.num(rec.weight_value, 0);
    var curRem = rec.remaining_qty !== undefined ? U.num(rec.remaining_qty, 0) : (rec.stock_status === '已出货' ? 0 : totalQty);
    if (curRem <= 0) {
      U.toast('该单据当前剩余库存为 0（已全部出货）', 'info');
      return;
    }
    U.openModal({
      title: '📤 分批出库 / 扣减库存 — ' + rec.id,
      bodyHtml:
        '<div class="notice-banner notice-blue">' +
          '<span><b>' + U.escHtml(rec.item_name) + '</b>' + (rec.part_number ? (' [' + U.escHtml(rec.part_number) + ']') : '') + '</span>' +
          '<span>原入库 ' + totalQty + ' ' + U.escHtml(rec.weight_unit) + ' · 当前在库余 <b class="up">' + curRem + ' ' + U.escHtml(rec.weight_unit) + '</b></span>' +
        '</div>' +
        '<div class="form-grid-2">' +
          '<div class="field">' +
            '<label>本次出库数量 (' + U.escHtml(rec.weight_unit) + ') *</label>' +
            '<input type="number" step="0.001" id="ob-qty" value="' + curRem + '" max="' + curRem + '">' +
          '</div>' +
          '<div class="field">' +
            '<label>本次销售/出货回款金额 (元，可选)</label>' +
            '<input type="number" step="0.01" id="ob-sale-amt" placeholder="填>0自动计入出货回款流水">' +
          '</div>' +
          '<div class="field">' +
            '<label>下游买家 / 去向</label>' +
            '<input type="text" id="ob-buyer" placeholder="如：华强北老陈 / 某电子厂">' +
          '</div>' +
          '<div class="field">' +
            '<label>收款方式</label>' +
            '<select id="ob-method"><option value="微信转账">微信转账</option><option value="银行卡">银行卡</option><option value="对公转账">对公转账</option><option value="支付宝">支付宝</option><option value="现金">现金</option></select>' +
          '</div>' +
          '<div class="field form-span-full">' +
            '<label>出库备注</label>' +
            '<input type="text" id="ob-notes" placeholder="如：顺丰发走500颗、实测良率100%">' +
          '</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="ob-cancel">取消</button>' +
        '<button class="btn btn-gold" id="ob-ok">✓ 确认出库扣减库存</button>',
      onMount: function (root) {
        root.querySelector('#ob-cancel').onclick = U.closeModal;
        root.querySelector('#ob-ok').onclick = function () {
          var qty = U.num(root.querySelector('#ob-qty').value, 0);
          if (qty <= 0 || qty > curRem + 0.0001) {
            U.toast('出库数量需大于 0 且不超过剩余库存 ' + curRem, 'warn');
            return;
          }
          Api.outboundRecord(rec.id, {
            outbound_qty: qty,
            sale_amount: U.num(root.querySelector('#ob-sale-amt').value, 0),
            buyer_name: root.querySelector('#ob-buyer').value.trim(),
            pay_method: root.querySelector('#ob-method').value,
            outbound_date: U.todayStr(),
            notes: root.querySelector('#ob-notes').value.trim()
          }).then(function () {
            U.closeModal();
            U.toast('分批出库登记成功，库存余量已更新！', 'success');
            renderView();
          }).catch(function (e) { U.toast(e.message, 'error'); });
        };
      }
    });
  }

  function showReceiptPreviewModal(rec) {
    var bucket = State.getTenantBucket();
    var storeMap = State.getStoreMap();
    var storeName = (storeMap[rec.store_id] && storeMap[rec.store_id].name) || '';
    var theme = State.getZoneThemeByName(rec.zone);
    var dataUrl = JinPan.Canvas.renderReceiptPng(rec, bucket.tenant, theme, storeName);
    var fileName = U.sanitizeFileName('收货凭证_' + rec.receive_date + '_' + (rec.client_name || '客户') + '_' + rec.id) + '.png';

    U.openModal({
      title: '📄 高清收货入库凭证 (1000×1040 PNG)',
      bodyHtml:
        '<div class="text-center">' +
          '<img src="' + dataUrl + '" alt="收货凭证" class="receipt-preview-img">' +
          '<div class="text-muted mt-8" style="font-size:12px;">抬头与落款自动同步当前企业品牌配置，支持直接保存高清原图或转发微信客户</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="btn-rcpt-close">关闭</button>' +
        '<button class="btn btn-info" id="btn-rcpt-save">💾 保存高清 PNG</button>' +
        '<button class="btn btn-success" id="btn-rcpt-share">📤 分享给客户 / 微信</button>',
      onMount: function (root) {
        root.querySelector('#btn-rcpt-close').onclick = U.closeModal;
        root.querySelector('#btn-rcpt-save').onclick = function () {
          Bridge.saveImageToGallery(dataUrl, fileName);
        };
        root.querySelector('#btn-rcpt-share').onclick = function () {
          Bridge.shareImage(dataUrl, fileName);
        };
      }
    });
  }

  function showQuickPaymentModal(rec) {
    if (!State.getPerms().can_record_payment) {
      U.toast('当前账号无登记收付款权限', 'warn');
      return;
    }
    var remaining = U.round2(Math.max(0, rec.debt_amount));
    U.openModal({
      title: '💰 登记收货付款 — ' + rec.id,
      bodyHtml:
        '<div class="notice-banner notice-blue">' +
          '<span>客户：<b>' + U.escHtml(rec.client_name || '散客') + '</b> · 货品：' + U.escHtml(rec.item_name) + '</span>' +
          '<span>总额 ' + U.fmtMoney(rec.amount) + ' / 已付 ' + U.fmtMoney(rec.paid_amount) + ' / <b class="up">欠款 ' + U.fmtMoney(remaining) + '</b></span>' +
        '</div>' +
        '<div class="form-grid-2">' +
          '<div class="field">' +
            '<label>本次付款金额 (元) *</label>' +
            '<input type="number" step="0.01" id="qp-amount" value="' + remaining.toFixed(2) + '">' +
          '</div>' +
          '<div class="field">' +
            '<label>款项类型</label>' +
            '<select id="qp-type">' +
              '<option value="full" ' + (remaining > 0 ? 'selected' : '') + '>一次结清 / 尾款</option>' +
              '<option value="deposit">定金</option>' +
              '<option value="installment">分期结款</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label>付款方式</label>' +
            '<select id="qp-method">' +
              '<option value="微信转账">微信转账</option>' +
              '<option value="银行卡">银行卡</option>' +
              '<option value="支付宝">支付宝</option>' +
              '<option value="现金">现金</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label>付款日期</label>' +
            '<input type="date" id="qp-date" value="' + U.todayStr() + '">' +
          '</div>' +
          '<div class="field form-span-full">' +
            '<label>备注</label>' +
            '<input type="text" id="qp-notes" placeholder="如：微信转尾款、转账单号等">' +
          '</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="qp-cancel">取消</button>' +
        '<button class="btn btn-success" id="qp-submit">✓ 确认入账并更新欠款</button>',
      onMount: function (root) {
        root.querySelector('#qp-cancel').onclick = U.closeModal;
        root.querySelector('#qp-submit').onclick = function () {
          var amt = U.num(root.querySelector('#qp-amount').value, 0);
          if (amt <= 0) { U.toast('请输入大于 0 的付款金额', 'warn'); return; }
          Api.addPayment({
            store_id: rec.store_id,
            record_id: rec.id,
            client_name: rec.client_name,
            direction: 'payable_out',
            pay_type: root.querySelector('#qp-type').value,
            amount: amt,
            pay_method: root.querySelector('#qp-method').value,
            pay_date: root.querySelector('#qp-date').value || U.todayStr(),
            notes: root.querySelector('#qp-notes').value.trim()
          }).then(function () {
            U.closeModal();
            U.toast('付款登记成功，单据欠款已自动重算', 'success');
            renderView();
          });
        };
      }
    });
  }

  function triggerLegacyImport() {
    var input = document.getElementById('global-file-input');
    if (!input) return;
    input.value = '';
    input.accept = '.dat,.xml';
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        try {
          var u = State.getCurrentUser();
          Api.importLegacyXml(ev.target.result, u.store_id).then(function (res) {
            U.toast('迁移成功！新增 ' + res.addedRecords + ' 条收货记录、' + res.addedZones + ' 个货区（共解析 ' + res.totalParsed + ' 条）', 'success');
            renderView();
          });
        } catch (err) {
          U.toast(err.message, 'error');
        }
      };
      reader.readAsText(file, 'UTF-8');
    };
    input.click();
  }

  function renderView() {
    var root = document.getElementById('view-receiving');
    if (!root) return;
    var u = State.getCurrentUser();
    var boss = State.isBoss();
    var perms = State.getPerms();
    var zones = State.getZones();
    var stores = State.getActiveStores();
    var storeMap = State.getStoreMap();
    var strategies = State.getStrategies(false);
    var allVisible = State.getVisibleRecords();
    var filtered = getFilteredRecords();

    // Unique datalists for autocomplete (Item names & Clients)
    var itemNames = INV_ITEM_SUGGESTIONS.slice(), clientNames = [], clientMap = {};
    allVisible.forEach(function (r) {
      if (r.item_name && itemNames.indexOf(r.item_name) === -1) itemNames.push(r.item_name);
      if (r.client_name && clientNames.indexOf(r.client_name) === -1) {
        clientNames.push(r.client_name);
        clientMap[r.client_name] = { phone: r.client_phone || '', tier: r.client_tier || 'normal' };
      }
    });

    // Zone KPI Summary Cards (All + Each Zone)
    var totalWt = 0, totalAmt = 0, totalDebt = 0, invCount = 0;
    var zoneStats = {};
    zones.forEach(function (z) { zoneStats[z.name] = { count: 0, wt: 0, amt: 0, invCount: 0 }; });
    allVisible.forEach(function (r) {
      totalWt += U.num(r.weight_kg, 0);
      totalAmt += U.num(r.amount, 0);
      totalDebt += U.num(r.debt_amount, 0);
      if (r.business_type === 'inventory') invCount += 1;
      if (!zoneStats[r.zone]) zoneStats[r.zone] = { count: 0, wt: 0, amt: 0, invCount: 0 };
      zoneStats[r.zone].count += 1;
      zoneStats[r.zone].wt += U.num(r.weight_kg, 0);
      zoneStats[r.zone].amt += U.num(r.amount, 0);
      if (r.business_type === 'inventory') zoneStats[r.zone].invCount += 1;
    });

    var zoneCardsHtml =
      '<div class="zone-kpi-card ' + (_filters.zone === 'ALL' ? 'active' : '') + '" data-zone="ALL" style="--zone-accent:#0F1E36;background:linear-gradient(135deg,#0F1E36,#1A3359);color:#FFF;border-color:#D4A648;">' +
        '<div class="zone-kpi-head">' +
          '<span class="zone-kpi-title" style="color:#FDE6A4;">全部货区汇总</span>' +
          '<span class="zone-kpi-count" style="background:rgba(255,255,255,0.16);color:#FDE6A4;">' + allVisible.length + ' 笔</span>' +
        '</div>' +
        '<div class="zone-kpi-wt">' + U.fmtWeightShort(totalWt) + (invCount > 0 ? (' · ' + invCount + '批库存') : '') + '</div>' +
        '<div class="zone-kpi-amt" style="color:#E2E8F0;">货款 ' + U.fmtMoney(totalAmt) + ' · 欠 ' + U.fmtMoney(totalDebt) + '</div>' +
      '</div>';

    zones.forEach(function (z) {
      var th = U.getZoneTheme(z.color_index);
      var st = zoneStats[z.name] || { count: 0, wt: 0, amt: 0, invCount: 0 };
      var wtLine = (st.wt <= 0 && st.invCount > 0) ? (st.invCount + ' 批电子库存') : U.fmtWeightShort(st.wt);
      zoneCardsHtml +=
        '<div class="zone-kpi-card ' + (_filters.zone === z.name ? 'active' : '') + '" data-zone="' + U.escHtml(z.name) + '" style="--zone-accent:' + th.accent + ';background:' + th.bg + ';border-color:' + th.border + ';">' +
          '<div class="zone-kpi-head">' +
            '<span class="zone-kpi-title" style="color:' + th.title + ';">' + th.symbol + ' ' + U.escHtml(z.name) + '</span>' +
            '<span class="zone-kpi-count" style="color:' + th.title + ';">' + st.count + ' 笔</span>' +
          '</div>' +
          '<div class="zone-kpi-wt" style="color:' + th.value + ';">' + wtLine + '</div>' +
          '<div class="zone-kpi-amt" style="color:' + th.sub + ';">' + U.fmtMoney(st.amt) + (z.subtitle ? (' · ' + U.escHtml(z.subtitle)) : '') + '</div>' +
        '</div>';
    });

    // Editing record values or fresh defaults
    var editRec = _editingRecordId ? allVisible.find(function (r) { return r.id === _editingRecordId; }) : null;
    if (!editRec) _editingRecordId = null;
    var activeBiz = editRec ? (editRec.business_type || 'scrap') : _formBizType;
    var isInvForm = activeBiz === 'inventory';

    var storeOpts = stores.map(function (s) {
      var sel = editRec ? editRec.store_id === s.id : (u.store_id === s.id);
      return '<option value="' + U.escHtml(s.id) + '" ' + (sel ? 'selected' : '') + '>' + U.escHtml(s.name) + '</option>';
    }).join('');

    var zoneOpts = zones.map(function (z) {
      var sel = editRec ? editRec.zone === z.name : false;
      return '<option value="' + U.escHtml(z.name) + '" ' + (sel ? 'selected' : '') + '>' + U.escHtml(z.name) + '</option>';
    }).join('');

    var stratOpts = '<option value="">— 手动议价 / 不套策略 —</option>' + strategies.map(function (s) {
      var sel = editRec && editRec.strategy_id === s.id;
      return '<option value="' + U.escHtml(s.id) + '" ' + (sel ? 'selected' : '') + '>[' + s.metal_symbol + '] ' + U.escHtml(s.name) + '</option>';
    }).join('');

    // Salesperson list for filter (boss)
    var bucket = State.getTenantBucket();
    var salesFilterOpts = '<option value="ALL">全部业务员</option>' + (bucket.users || []).map(function (usr) {
      return '<option value="' + U.escHtml(usr.id) + '" ' + (_filters.salesperson_id === usr.id ? 'selected' : '') + '>' + U.escHtml(usr.display_name) + '</option>';
    }).join('');

    // Build Desktop Table Rows & Mobile Cards
    var tableRowsHtml = '';
    var mobileCardsHtml = '';
    if (!filtered.length) {
      tableRowsHtml = '<tr><td colspan="12" class="text-center text-muted" style="padding:28px;">暂无符合筛选条件的收货单据</td></tr>';
      mobileCardsHtml = '<div class="card"><div class="card-body text-center text-muted" style="padding:28px;">暂无符合筛选条件的收货单据</div></div>';
    } else {
      filtered.forEach(function (r) {
        var th = State.getZoneThemeByName(r.zone);
        var stName = (storeMap[r.store_id] && storeMap[r.store_id].name) || '—';
        var settleBadge = r.settle_status === '已结清' ? 'badge-green' : (r.settle_status === '未结算' ? 'badge-red' : 'badge-amber');
        var stockBadge = r.stock_status === '已出货' ? 'badge-blue' : (r.stock_status === '部分出货' ? 'badge-amber' : 'badge-gray');
        var canEdit = boss || (r.salesperson_id === u.id && r.settle_status !== '已结清');
        var isInv = r.business_type === 'inventory' || !U.isWeightUnit(r.weight_unit);
        var curRem = r.remaining_qty !== undefined ? U.num(r.remaining_qty, 0) : (r.stock_status === '已出货' ? 0 : U.num(r.weight_value, 0));
        var specLine = [r.part_number, r.brand, r.package_type, r.date_code ? ('DC:' + r.date_code) : '', r.condition_grade, r.warehouse_bin ? ('仓:' + r.warehouse_bin) : ''].filter(Boolean).join(' · ');
        var qtySub = U.isWeightUnit(r.weight_unit)
          ? (U.fmtPrice(r.weight_kg, 2) + ' kg' + (r.stock_status === '部分出货' ? (' · 余' + curRem + r.weight_unit) : ''))
          : ('在库余 ' + curRem + ' ' + r.weight_unit);

        tableRowsHtml +=
          '<tr>' +
            '<td class="num" style="white-space:nowrap;"><div><b>' + U.escHtml(r.receive_date) + '</b></div><div style="font-size:11px;color:#64748B;">' + U.escHtml(r.id) + '</div></td>' +
            '<td><span class="badge" style="background:' + th.bg + ';color:' + th.title + ';border:1px solid ' + th.border + ';">' + th.symbol + ' ' + U.escHtml(r.zone) + '</span>' + (isInv ? '<div style="margin-top:3px;"><span class="badge badge-blue">电子库存</span></div>' : '') + '</td>' +
            '<td><b>' + U.escHtml(r.item_name) + '</b>' + (specLine ? ('<div style="font-size:11px;color:#0F766E;font-weight:600;">' + U.escHtml(specLine) + '</div>') : '') + (r.strategy_snapshot ? ('<div style="font-size:11px;color:#64748B;">' + U.escHtml(r.strategy_snapshot) + '</div>') : '') + '</td>' +
            '<td class="num text-right"><b>' + r.weight_value + ' ' + U.escHtml(r.weight_unit) + '</b><div style="font-size:11px;color:#64748B;">' + U.escHtml(qtySub) + '</div></td>' +
            '<td class="num text-right">' + (r.unit_price_per_kg > 0 ? (U.fmtMoney(r.unit_price_per_kg) + '<div style="font-size:10.5px;color:#64748B;">/' + (U.isWeightUnit(r.weight_unit) ? 'kg' : U.escHtml(r.weight_unit)) + '</div>') : '<span class="text-muted">待定</span>') + '</td>' +
            '<td class="num text-right"><b>' + U.fmtMoney(r.amount) + '</b></td>' +
            '<td class="num text-right"><div style="color:#047857;">付 ' + U.fmtMoney(r.paid_amount) + '</div>' + (r.debt_amount > 0 ? ('<div class="up" style="font-weight:700;">欠 ' + U.fmtMoney(r.debt_amount) + '</div>') : '<div style="font-size:11px;color:#64748B;">无欠款</div>') + '</td>' +
            '<td><b>' + U.escHtml(r.client_name || '散客') + '</b>' + (r.client_tier === 'vip' ? ' <span class="badge badge-gold">VIP</span>' : '') + '<div style="font-size:11px;color:#64748B;">' + U.escHtml(stName) + ' · ' + U.escHtml(r.salesperson_name || '') + '</div></td>' +
            '<td><span class="badge ' + stockBadge + '">' + U.escHtml(r.stock_status) + '</span> <span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span></td>' +
            '<td style="max-width:150px;font-size:12px;color:#475569;">' + U.escHtml(r.notes || '—') + '</td>' +
            '<td><div class="action-btns">' +
              (canEdit ? ('<button class="btn btn-xs btn-outline act-edit" data-id="' + r.id + '">编辑</button>') : '') +
              (curRem > 0 ? ('<button class="btn btn-xs btn-soft-info act-outbound" data-id="' + r.id + '">出库</button>') : '') +
              (r.debt_amount > 0 && perms.can_record_payment ? ('<button class="btn btn-xs btn-soft-success act-pay" data-id="' + r.id + '">付款</button>') : '') +
              (r.settle_status !== '已结清' && perms.can_record_payment ? ('<button class="btn btn-xs btn-success act-settle" data-id="' + r.id + '">结清</button>') : '') +
              '<button class="btn btn-xs btn-soft-gold act-png" data-id="' + r.id + '">凭证PNG</button>' +
              (boss ? ('<button class="btn btn-xs btn-soft-danger act-del" data-id="' + r.id + '">删</button>') : '') +
            '</div></td>' +
          '</tr>';

        mobileCardsHtml +=
          '<div class="record-card">' +
            '<div class="record-card-head">' +
              '<div>' +
                '<div class="record-card-title">' + (isInv ? '🧩 ' : '') + U.escHtml(r.item_name) + '</div>' +
                '<div class="record-card-id">' + U.escHtml(r.receive_date) + ' · ' + U.escHtml(r.id) + ' · ' + U.escHtml(stName) + '</div>' +
              '</div>' +
              '<div class="flex-row">' +
                '<span class="badge" style="background:' + th.bg + ';color:' + th.title + ';border:1px solid ' + th.border + ';">' + U.escHtml(r.zone) + '</span>' +
                '<span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span>' +
              '</div>' +
            '</div>' +
            (specLine ? ('<div style="font-size:12px;color:#0F766E;font-weight:600;margin-bottom:6px;">📌 ' + U.escHtml(specLine) + '</div>') : '') +
            '<div class="record-card-grid">' +
              '<div class="record-card-kv"><span>' + (isInv ? '数量 / 余量' : '实收重量') + '</span><strong>' + r.weight_value + ' ' + U.escHtml(r.weight_unit) + ' (' + U.escHtml(qtySub) + ')</strong></div>' +
              '<div class="record-card-kv"><span>货款总额</span><strong>' + U.fmtMoney(r.amount) + '</strong></div>' +
              '<div class="record-card-kv"><span>客户</span><strong>' + U.escHtml(r.client_name || '散客') + (r.client_tier === 'vip' ? ' [VIP]' : '') + '</strong></div>' +
              '<div class="record-card-kv"><span>已付 / 欠款</span><strong class="' + (r.debt_amount > 0 ? 'up' : '') + '">' + U.fmtMoney(r.paid_amount) + ' / 欠 ' + U.fmtMoney(r.debt_amount) + '</strong></div>' +
            '</div>' +
            (r.notes ? ('<div style="font-size:12px;color:#475569;margin-top:6px;">📝 ' + U.escHtml(r.notes) + '</div>') : '') +
            '<div class="record-card-actions">' +
              (canEdit ? ('<button class="btn btn-xs btn-outline act-edit" data-id="' + r.id + '">编辑</button>') : '') +
              (curRem > 0 ? ('<button class="btn btn-xs btn-soft-info act-outbound" data-id="' + r.id + '">📤 分批出库</button>') : '') +
              (r.debt_amount > 0 && perms.can_record_payment ? ('<button class="btn btn-xs btn-soft-success act-pay" data-id="' + r.id + '">登记付款</button>') : '') +
              (r.settle_status !== '已结清' && perms.can_record_payment ? ('<button class="btn btn-xs btn-success act-settle" data-id="' + r.id + '">一键结清</button>') : '') +
              '<button class="btn btn-xs btn-soft-gold act-png" data-id="' + r.id + '">📄 凭证PNG</button>' +
              (boss ? ('<button class="btn btn-xs btn-soft-danger act-del" data-id="' + r.id + '">删除</button>') : '') +
            '</div>' +
          '</div>';
      });
    }

    root.innerHTML =
      '<div class="zone-cards-strip" id="zone-kpi-strip">' + zoneCardsHtml + '</div>' +

      // Quick Receiving Form Card (Dual Mode: Precious Scrap + Electronic Inventory)
      '<div class="card">' +
        '<div class="card-header">' +
          '<div class="flex-row" style="flex-wrap:wrap;">' +
            '<div class="card-title">' + (editRec ? ('✏️ 编辑单据：' + editRec.id) : '⚡ 快速收货 / 库存入库开单') + '</div>' +
            '<div class="demo-role-switcher" id="biz-type-switcher">' +
              '<button type="button" class="demo-role-btn ' + (!isInvForm ? 'active' : '') + '" data-btype="scrap">🔩 贵金属/有色废料</button>' +
              '<button type="button" class="demo-role-btn ' + (isInvForm ? 'active' : '') + '" data-btype="inventory">🧩 二手电子库存 (IC/电阻/电容)</button>' +
            '</div>' +
          '</div>' +
          '<div class="flex-row">' +
            (editRec ? '<button class="btn btn-xs btn-outline" id="btn-cancel-edit">取消编辑</button>' : '') +
            (boss ? '<button class="btn btn-xs btn-soft-info" id="btn-import-legacy">📥 导入旧版 .dat/.xml</button>' : '') +
            '<button class="btn btn-xs btn-outline" id="btn-toggle-form">' + (_formCollapsed ? '展开开单表单 ▾' : '收起 ▴') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="card-body ' + (_formCollapsed ? 'hidden' : '') + '">' +
          '<form id="receiving-form">' +
            '<div class="form-grid">' +
              '<div class="field">' +
                '<label>入库日期 *</label>' +
                '<input type="date" id="rec-date" value="' + U.escHtml(editRec ? editRec.receive_date : U.todayStr()) + '" required>' +
              '</div>' +
              '<div class="field">' +
                '<label>所属门店 *</label>' +
                '<select id="rec-store" ' + (!boss ? 'disabled' : '') + '>' + storeOpts + '</select>' +
              '</div>' +
              '<div class="field">' +
                '<label><span>货区分类 *</span>' + (boss ? '<a href="javascript:void(0)" id="link-manage-zones" style="color:#B48327;text-decoration:none;font-size:11.5px;">⚙ 配置货区</a>' : '') + '</label>' +
                '<select id="rec-zone">' + zoneOpts + '</select>' +
              '</div>' +
              '<div class="field">' +
                '<label>' + (isInvForm ? '元器件品名 *' : '货品名称 *') + '</label>' +
                '<input type="text" id="rec-item" list="dl-items" placeholder="' + (isInvForm ? '如：ST单片机、国巨0603电阻、村田电容' : '如：镀金IC芯片、紫铜线、无铅锡渣') + '" value="' + U.escHtml(editRec ? editRec.item_name : '') + '" required>' +
                '<datalist id="dl-items">' + itemNames.map(function (n) { return '<option value="' + U.escHtml(n) + '">'; }).join('') + '</datalist>' +
              '</div>' +
              (isInvForm ? (
                '<div class="field">' +
                  '<label>料号 / 型号 (Part No.)</label>' +
                  '<input type="text" id="rec-part" placeholder="如：STM32F103C8T6 / RC0603FR-0710KL" value="' + U.escHtml(editRec ? (editRec.part_number || '') : '') + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label>品牌 / 厂牌</label>' +
                  '<input type="text" id="rec-brand" placeholder="ST / TI / 国巨 / 村田 / 三星" value="' + U.escHtml(editRec ? (editRec.brand || '') : '') + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label>封装 / 规格</label>' +
                  '<input type="text" id="rec-pkg" placeholder="如：LQFP48 / 0603 / 0402 / SOT-23" value="' + U.escHtml(editRec ? (editRec.package_type || '') : '') + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label>批次年份 (DC) &amp; 成色</label>' +
                  '<div class="input-group">' +
                    '<input type="text" id="rec-dc" placeholder="DC 如 24+" value="' + U.escHtml(editRec ? (editRec.date_code || '') : '') + '">' +
                    '<select id="rec-cond">' +
                      ['全新原装', '原盘未拆', '散新/剪带', '拆机测试好', '工厂呆滞统货'].map(function (cg) {
                        return '<option value="' + cg + '" ' + (editRec && editRec.condition_grade === cg ? 'selected' : '') + '>' + cg + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>' +
                '</div>' +
                '<div class="field">' +
                  '<label>仓位 / 货架号</label>' +
                  '<input type="text" id="rec-bin" placeholder="如：华强仓-A02架" value="' + U.escHtml(editRec ? (editRec.warehouse_bin || '') : '') + '">' +
                '</div>'
              ) : '') +
              '<div class="field">' +
                '<label><span>' + (isInvForm ? '入库数量 *' : '实收重量 *') + '</span><span id="rec-kg-hint" class="num" style="color:#2563EB;font-weight:700;"></span></label>' +
                '<div class="input-group">' +
                  '<input type="number" step="0.001" id="rec-weight" placeholder="' + (isInvForm ? '输入数量' : '输入重量') + '" value="' + (editRec ? editRec.weight_value : '') + '" required>' +
                  '<select id="rec-unit">' +
                    (isInvForm ? (
                      '<option value="pcs" ' + (!editRec || editRec.weight_unit === 'pcs' ? 'selected' : '') + '>pcs(颗)</option>' +
                      '<option value="K" ' + (editRec && editRec.weight_unit === 'K' ? 'selected' : '') + '>K(千颗)</option>' +
                      '<option value="盘" ' + (editRec && editRec.weight_unit === '盘' ? 'selected' : '') + '>盘(Reel)</option>' +
                      '<option value="箱" ' + (editRec && editRec.weight_unit === '箱' ? 'selected' : '') + '>箱</option>' +
                      '<option value="批" ' + (editRec && editRec.weight_unit === '批' ? 'selected' : '') + '>批(打包)</option>' +
                      '<option value="kg" ' + (editRec && editRec.weight_unit === 'kg' ? 'selected' : '') + '>kg</option>'
                    ) : (
                      '<option value="kg" ' + (!editRec || editRec.weight_unit === 'kg' ? 'selected' : '') + '>kg</option>' +
                      '<option value="g" ' + (editRec && editRec.weight_unit === 'g' ? 'selected' : '') + '>g</option>' +
                      '<option value="t" ' + (editRec && editRec.weight_unit === 't' ? 'selected' : '') + '>t</option>' +
                      '<option value="pcs" ' + (editRec && editRec.weight_unit === 'pcs' ? 'selected' : '') + '>pcs</option>' +
                      '<option value="盘" ' + (editRec && editRec.weight_unit === '盘' ? 'selected' : '') + '>盘</option>'
                    )) +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div class="field ' + (isInvForm ? 'hidden' : '') + '">' +
                '<label>挂钩主连价格策略 (10大金属)</label>' +
                '<select id="rec-strategy">' + stratOpts + '</select>' +
              '</div>' +
              '<div class="field ' + (isInvForm ? 'hidden' : '') + '">' +
                '<label id="rec-grade-label">光谱品位 (套策略自动算价)</label>' +
                '<input type="number" step="0.01" id="rec-grade" placeholder="如 2.2" value="' + (editRec && editRec.metal_grade ? editRec.metal_grade : '') + '">' +
              '</div>' +
              '<div class="field">' +
                '<label id="rec-price-label">单价 (' + (isInvForm ? '元 / 单位' : '元 / 公斤') + ')</label>' +
                '<input type="number" step="0.01" id="rec-unit-price" placeholder="自动计算或手填" value="' + (editRec && editRec.unit_price_per_kg ? editRec.unit_price_per_kg : '') + '">' +
              '</div>' +
              '<div class="field">' +
                '<label>货款总金额 (元)</label>' +
                '<input type="number" step="0.01" id="rec-amount" placeholder="自动联动或手填" value="' + (editRec && editRec.amount ? editRec.amount : '') + '">' +
              '</div>' +
              '<div class="field">' +
                '<label>客户名称 (历史联想)</label>' +
                '<input type="text" id="rec-client" list="dl-clients" placeholder="输入客户名" value="' + U.escHtml(editRec ? editRec.client_name : '') + '">' +
                '<datalist id="dl-clients">' + clientNames.map(function (n) { return '<option value="' + U.escHtml(n) + '">'; }).join('') + '</datalist>' +
              '</div>' +
              '<div class="field">' +
                '<label>客户电话 / 等级</label>' +
                '<div class="input-group">' +
                  '<input type="text" id="rec-phone" placeholder="手机号" value="' + U.escHtml(editRec ? editRec.client_phone : '') + '">' +
                  '<select id="rec-tier">' +
                    '<option value="normal" ' + (!editRec || editRec.client_tier !== 'vip' ? 'selected' : '') + '>普通</option>' +
                    '<option value="vip" ' + (editRec && editRec.client_tier === 'vip' ? 'selected' : '') + '>VIP</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              (!editRec ? (
                '<div class="field">' +
                  '<label>首笔定金 / 已付金额 (元)</label>' +
                  '<div class="input-group">' +
                    '<input type="number" step="0.01" id="rec-init-pay" placeholder="0 = 挂账">' +
                    '<select id="rec-init-method">' +
                      '<option value="微信转账">微信</option>' +
                      '<option value="银行卡">银行卡</option>' +
                      '<option value="支付宝">支付宝</option>' +
                      '<option value="现金">现金</option>' +
                    '</select>' +
                  '</div>' +
                '</div>'
              ) : '') +
              '<div class="field">' +
                '<label>库存状态</label>' +
                '<select id="rec-stock">' +
                  '<option value="在库" ' + (!editRec || editRec.stock_status === '在库' ? 'selected' : '') + '>在库</option>' +
                  '<option value="已出货" ' + (editRec && editRec.stock_status === '已出货' ? 'selected' : '') + '>已出货</option>' +
                  '<option value="待检" ' + (editRec && editRec.stock_status === '待检' ? 'selected' : '') + '>待检</option>' +
                '</select>' +
              '</div>' +
              '<div class="field">' +
                '<label>约定结款日期 (账期提醒)</label>' +
                '<input type="date" id="rec-due" value="' + U.escHtml(editRec ? (editRec.due_date || '') : '') + '">' +
              '</div>' +
              '<div class="field form-span-2">' +
                '<label>光谱含量检测 / 备注</label>' +
                '<input type="text" id="rec-notes" placeholder="如：手持光谱实测含金2.2g/kg、无水分杂质等" value="' + U.escHtml(editRec ? editRec.notes : '') + '">' +
              '</div>' +
            '</div>' +
            '<div class="flex-between mt-12">' +
              '<div id="rec-strategy-snap" class="text-muted" style="font-size:12px;">' + (editRec && editRec.strategy_snapshot ? ('策略快照：' + U.escHtml(editRec.strategy_snapshot)) : (isInvForm ? '提示：填写料号/品牌/封装/仓位与数量，入库后可随时点「分批出库」自动扣减剩余库存！' : '提示：选择价格策略并输入实测品位，自动联动 10 大国内主连实时价算单价！')) + '</div>' +
              '<div class="flex-row">' +
                '<button type="reset" class="btn btn-outline btn-sm" id="btn-reset-form">重置</button>' +
                '<button type="submit" class="btn btn-gold">' + (editRec ? '💾 保存修改' : '✓ 确认收货入库') + '</button>' +
              '</div>' +
            '</div>' +
          '</form>' +
        '</div>' +
      '</div>' +

      // Filter & Ledger Table Card
      '<div class="card">' +
        '<div class="card-header">' +
          '<div class="card-title">📋 收货明细台账 <span class="badge badge-navy">' + filtered.length + ' 笔</span></div>' +
          '<div class="text-muted num" style="font-size:12.5px;">筛选合计：<b>' + U.fmtWeightShort(filtered.reduce(function (a, r) { return a + U.num(r.weight_kg, 0); }, 0)) + '</b> · 货款 <b>' + U.fmtMoney(filtered.reduce(function (a, r) { return a + U.num(r.amount, 0); }, 0)) + '</b></div>' +
        '</div>' +
        '<div class="filter-bar">' +
          '<input type="text" class="search-input" id="flt-q" placeholder="🔍 搜索单号/料号/品牌/封装/货品/客户/仓位..." value="' + U.escHtml(_filters.q) + '">' +
          '<select id="flt-btype">' +
            '<option value="ALL">全部业务</option>' +
            '<option value="scrap" ' + (_filters.business_type === 'scrap' ? 'selected' : '') + '>🔩 贵金属/有色废料</option>' +
            '<option value="inventory" ' + (_filters.business_type === 'inventory' ? 'selected' : '') + '>🧩 电子库存(IC/阻容)</option>' +
          '</select>' +
          (boss ? ('<select id="flt-store"><option value="ALL">全部门店</option>' + stores.map(function (s) { return '<option value="' + s.id + '" ' + (_filters.store_id === s.id ? 'selected' : '') + '>' + U.escHtml(s.name) + '</option>'; }).join('') + '</select>') : '') +
          (boss ? ('<select id="flt-sales">' + salesFilterOpts + '</select>') : '') +
          '<select id="flt-stock">' +
            '<option value="ALL">全部库存</option>' +
            '<option value="在库" ' + (_filters.stock_status === '在库' ? 'selected' : '') + '>在库</option>' +
            '<option value="部分出货" ' + (_filters.stock_status === '部分出货' ? 'selected' : '') + '>部分出货</option>' +
            '<option value="已出货" ' + (_filters.stock_status === '已出货' ? 'selected' : '') + '>已出货</option>' +
            '<option value="待检" ' + (_filters.stock_status === '待检' ? 'selected' : '') + '>待检</option>' +
          '</select>' +
          '<select id="flt-settle">' +
            '<option value="ALL">全部结算</option>' +
            '<option value="未结算" ' + (_filters.settle_status === '未结算' ? 'selected' : '') + '>未结算</option>' +
            '<option value="已付定金" ' + (_filters.settle_status === '已付定金' ? 'selected' : '') + '>已付定金</option>' +
            '<option value="部分结款" ' + (_filters.settle_status === '部分结款' ? 'selected' : '') + '>部分结款</option>' +
            '<option value="已结清" ' + (_filters.settle_status === '已结清' ? 'selected' : '') + '>已结清</option>' +
          '</select>' +
          '<input type="date" id="flt-from" value="' + U.escHtml(_filters.date_from) + '" title="起始日期">' +
          '<input type="date" id="flt-to" value="' + U.escHtml(_filters.date_to) + '" title="截止日期">' +
          '<button class="btn btn-xs btn-outline" id="btn-flt-clear">清空筛选</button>' +
        '</div>' +

        '<div class="table-wrap desktop-table-only">' +
          '<table class="data-table">' +
            '<thead><tr>' +
              '<th>日期 / 单号</th><th>货区</th><th>货品 / 料号规格 / 策略</th><th class="text-right">数量/余量</th><th class="text-right">单价</th><th class="text-right">货款总额</th><th class="text-right">已付 / 欠款</th><th>客户 / 门店经手</th><th>状态</th><th>备注</th><th>操作</th>' +
            '</tr></thead>' +
            '<tbody>' + tableRowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +

        '<div class="mobile-cards" style="padding:10px;">' + mobileCardsHtml + '</div>' +
      '</div>';

    // Bind Zone KPI Filter Clicks
    root.querySelectorAll('#zone-kpi-strip .zone-kpi-card').forEach(function (card) {
      card.onclick = function () {
        _filters.zone = card.getAttribute('data-zone');
        renderView();
      };
    });

    // Bind Business Type Switcher (Scrap vs Electronic Inventory)
    root.querySelectorAll('#biz-type-switcher .demo-role-btn').forEach(function (btn) {
      btn.onclick = function () {
        _formBizType = btn.getAttribute('data-btype') || 'scrap';
        if (editRec) _editingRecordId = null;
        renderView();
      };
    });

    // Form Collapse & Quick links
    var btnToggle = root.querySelector('#btn-toggle-form');
    if (btnToggle) btnToggle.onclick = function () { _formCollapsed = !_formCollapsed; renderView(); };
    var btnCancelEdit = root.querySelector('#btn-cancel-edit');
    if (btnCancelEdit) btnCancelEdit.onclick = function () { _editingRecordId = null; renderView(); };
    var btnImp = root.querySelector('#btn-import-legacy');
    if (btnImp) btnImp.onclick = triggerLegacyImport;
    var linkZones = root.querySelector('#link-manage-zones');
    if (linkZones) linkZones.onclick = function () { JinPan.App.switchTab('admin', 'zones'); };

    // Form live bindings: weight <-> unitPrice <-> amount <-> strategy
    var fWeight = root.querySelector('#rec-weight');
    var fUnit = root.querySelector('#rec-unit');
    var fKgHint = root.querySelector('#rec-kg-hint');
    var fStrat = root.querySelector('#rec-strategy');
    var fGrade = root.querySelector('#rec-grade');
    var fGradeLbl = root.querySelector('#rec-grade-label');
    var fPrice = root.querySelector('#rec-unit-price');
    var fAmt = root.querySelector('#rec-amount');
    var fTier = root.querySelector('#rec-tier');
    var fZone = root.querySelector('#rec-zone');
    var fClient = root.querySelector('#rec-client');
    var fPhone = root.querySelector('#rec-phone');
    var fSnap = root.querySelector('#rec-strategy-snap');
    var _currentSnap = editRec ? (editRec.strategy_snapshot || '') : '';

    var fPriceLbl = root.querySelector('#rec-price-label');
    function updateKgHint() {
      var unit = fUnit.value;
      if (fPriceLbl) fPriceLbl.textContent = '单价 (' + U.unitPriceLabel(unit) + ')';
      if (U.isWeightUnit(unit)) {
        var kg = U.toKg(fWeight.value, unit);
        fKgHint.textContent = kg > 0 ? ('= ' + U.fmtPrice(kg, 3) + ' kg') : '';
        return kg;
      }
      var qty = U.num(fWeight.value, 0);
      fKgHint.textContent = qty > 0 ? (qty + ' ' + unit) : '';
      return qty;
    }

    function recalcFromPrice() {
      var qty = updateKgHint();
      var p = U.num(fPrice.value, 0);
      if (qty > 0 && p > 0) fAmt.value = U.round2(qty * p).toFixed(2);
    }

    function recalcFromAmount() {
      var qty = updateKgHint();
      var a = U.num(fAmt.value, 0);
      if (qty > 0 && a > 0) fPrice.value = U.round2(a / qty).toFixed(2);
    }

    var _stratCalcSeq = 0;
    var _stratCalcTimer = null;
    function applyStrategyCalc(setDefaultGrade) {
      var sid = fStrat.value;
      if (!sid) {
        _currentSnap = '';
        fSnap.textContent = isInvForm ? '提示：填写料号/封装/仓位与数量，入库后支持按批出库扣减库存！' : '当前为手动议价模式，单价与总金额双向自动联动。';
        return;
      }
      var st = strategies.find(function (s) { return s.id === sid; });
      if (!st) return;
      if (setDefaultGrade && (!fGrade.value || setDefaultGrade === 'force')) {
        fGrade.value = st.default_grade;
      }
      if (setDefaultGrade && st.zone_name) {
        for (var i = 0; i < fZone.options.length; i++) {
          if (fZone.options[i].value === st.zone_name) { fZone.value = st.zone_name; break; }
        }
      }
      fGradeLbl.textContent = st.calc_mode === 'direct_discount'
        ? '品位 (直接折扣策略无需品位)'
        : ('光谱品位 (' + (st.grade_unit === 'pct' ? '%' : 'g/kg') + ')');
      var mySeq = ++_stratCalcSeq;
      if (_stratCalcTimer) clearTimeout(_stratCalcTimer);
      var run = function () {
        Api.calculateStrategy(st, fGrade.value, U.toKg(fWeight.value, fUnit.value) || 1, fTier.value).then(function (res) {
          if (mySeq !== _stratCalcSeq) return;
          var up = U.num(res.unit_price_per_kg, 0);
          fPrice.value = up.toFixed(2);
          _currentSnap = res.snapshot || '';
          fSnap.innerHTML = '⚡ 策略实时联动：<b>' + U.escHtml(_currentSnap) + '</b> → 建议单价 <b>' + U.fmtMoney(up) + '/kg</b>';
          recalcFromPrice();
        }).catch(function () {});
      };
      if (st.redacted || st.cost_hidden) {
        fSnap.textContent = '⏳ 正在安全测算公司核定报价...';
        _stratCalcTimer = setTimeout(run, 160);
      } else {
        run();
      }
    }

    fWeight.oninput = recalcFromPrice;
    fUnit.onchange = recalcFromPrice;
    fPrice.oninput = recalcFromPrice;
    fAmt.oninput = recalcFromAmount;
    fStrat.onchange = function () { applyStrategyCalc('force'); };
    fGrade.oninput = function () { if (fStrat.value) applyStrategyCalc(false); };
    fTier.onchange = function () { if (fStrat.value) applyStrategyCalc(false); };
    fClient.onchange = function () {
      var info = clientMap[fClient.value.trim()];
      if (info) {
        if (!fPhone.value && info.phone) fPhone.value = info.phone;
        fTier.value = info.tier || 'normal';
        if (fStrat.value) applyStrategyCalc(false);
      }
    };
    updateKgHint();

    // Form Submit
    var form = root.querySelector('#receiving-form');
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var partNoVal = root.querySelector('#rec-part') ? root.querySelector('#rec-part').value.trim() : '';
      var item = root.querySelector('#rec-item').value.trim() || (isInvForm ? partNoVal : '');
      var wtVal = U.num(fWeight.value, 0);
      if (!item || wtVal <= 0) {
        U.toast('请填写货品名称/料号和大于 0 的数量/重量', 'warn');
        return;
      }
      var recData = editRec ? U.clone(editRec) : {};
      recData.business_type = isInvForm ? 'inventory' : 'scrap';
      recData.part_number = root.querySelector('#rec-part') ? root.querySelector('#rec-part').value.trim() : (recData.part_number || '');
      recData.brand = root.querySelector('#rec-brand') ? root.querySelector('#rec-brand').value.trim() : (recData.brand || '');
      recData.package_type = root.querySelector('#rec-pkg') ? root.querySelector('#rec-pkg').value.trim() : (recData.package_type || '');
      recData.date_code = root.querySelector('#rec-dc') ? root.querySelector('#rec-dc').value.trim() : (recData.date_code || '');
      recData.condition_grade = root.querySelector('#rec-cond') ? root.querySelector('#rec-cond').value : (recData.condition_grade || '');
      recData.warehouse_bin = root.querySelector('#rec-bin') ? root.querySelector('#rec-bin').value.trim() : (recData.warehouse_bin || '');
      recData.receive_date = root.querySelector('#rec-date').value || U.todayStr();
      recData.store_id = boss ? root.querySelector('#rec-store').value : u.store_id;
      recData.zone = fZone.value;
      recData.item_name = item;
      recData.weight_value = wtVal;
      recData.weight_unit = fUnit.value;
      recData.strategy_id = isInvForm ? '' : (fStrat.value || '');
      recData.strategy_snapshot = isInvForm ? '' : (_currentSnap || '');
      recData.metal_grade = isInvForm ? 0 : U.num(fGrade.value, 0);
      recData.unit_price_per_kg = U.num(fPrice.value, 0);
      recData.amount = U.num(fAmt.value, U.round2(U.calcQtyForAmount(wtVal, fUnit.value) * U.num(fPrice.value, 0)));
      recData.client_name = fClient.value.trim();
      recData.client_phone = fPhone.value.trim();
      recData.client_tier = fTier.value;
      recData.stock_status = root.querySelector('#rec-stock').value;
      recData.due_date = root.querySelector('#rec-due').value || '';
      recData.notes = root.querySelector('#rec-notes').value.trim();

      var initPayEl = root.querySelector('#rec-init-pay');
      var initPayAmt = initPayEl ? U.num(initPayEl.value, 0) : 0;
      var initPayObj = (!editRec && initPayAmt > 0) ? {
        amount: initPayAmt,
        pay_method: root.querySelector('#rec-init-method').value
      } : null;

      Api.saveRecord(recData, !editRec, initPayObj).then(function () {
        Bridge.haptic('success');
        U.toast(editRec ? '单据已更新' : (isInvForm ? '电子库存入库登记成功！' : '收货入库登记成功！'), 'success');
        _editingRecordId = null;
        renderView();
      }).catch(function (err) { U.toast(err.message || '保存失败', 'error'); });
    };

    // Filter listeners
    var bindFlt = function (sel, key, evt) {
      var el = root.querySelector(sel);
      if (el) el[evt || 'onchange'] = function () { _filters[key] = el.value; renderView(); };
    };
    bindFlt('#flt-q', 'q', 'oninput');
    bindFlt('#flt-btype', 'business_type');
    bindFlt('#flt-store', 'store_id');
    bindFlt('#flt-sales', 'salesperson_id');
    bindFlt('#flt-stock', 'stock_status');
    bindFlt('#flt-settle', 'settle_status');
    bindFlt('#flt-from', 'date_from');
    bindFlt('#flt-to', 'date_to');
    var btnClear = root.querySelector('#btn-flt-clear');
    if (btnClear) {
      btnClear.onclick = function () {
        _filters = { zone: 'ALL', business_type: 'ALL', store_id: 'ALL', salesperson_id: 'ALL', stock_status: 'ALL', settle_status: 'ALL', date_from: '', date_to: '', q: '' };
        renderView();
      };
    }

    // Row & Card Actions
    root.querySelectorAll('.act-edit').forEach(function (b) {
      b.onclick = function () {
        _editingRecordId = b.getAttribute('data-id');
        _formCollapsed = false;
        renderView();
        global.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
    root.querySelectorAll('.act-outbound').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (rec) showPartialOutboundModal(rec);
      };
    });
    root.querySelectorAll('.act-pay').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (rec) showQuickPaymentModal(rec);
      };
    });
    root.querySelectorAll('.act-settle').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (!rec) return;
        if (rec.debt_amount > 0) {
          Api.addPayment({
            store_id: rec.store_id,
            record_id: rec.id,
            client_name: rec.client_name,
            direction: 'payable_out',
            pay_type: 'full',
            amount: rec.debt_amount,
            pay_method: '微信转账',
            pay_date: U.todayStr(),
            notes: '台账一键结清'
          }).then(function () {
            U.toast('已一键结清并生成付款流水', 'success');
            renderView();
          });
        } else {
          var copy = U.clone(rec);
          copy.settle_status = '已结清';
          Api.saveRecord(copy, false).then(function () {
            U.toast('已标记为已结清', 'success');
            renderView();
          });
        }
      };
    });
    root.querySelectorAll('.act-ship').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (!rec) return;
        var copy = U.clone(rec);
        copy.stock_status = '已出货';
        Api.saveRecord(copy, false).then(function () {
          U.toast('库存状态已更新为「已出货」', 'success');
          renderView();
        });
      };
    });
    root.querySelectorAll('.act-png').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (rec) showReceiptPreviewModal(rec);
      };
    });
    root.querySelectorAll('.act-del').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-id');
        if (!global.confirm('确定删除收货单 ' + id + ' 吗？')) return;
        Api.deleteRecord(id).then(function () {
          U.toast('单据已删除', 'info');
          renderView();
        }).catch(function (e) { U.toast(e.message, 'error'); });
      };
    });
  }

  function prefillFromEstimator(calc) {
    _editingRecordId = null;
    _formCollapsed = false;
    renderView();
    setTimeout(function () {
      var root = document.getElementById('view-receiving');
      if (!root) return;
      var fStrat = root.querySelector('#rec-strategy');
      var fGrade = root.querySelector('#rec-grade');
      var fWeight = root.querySelector('#rec-weight');
      var fTier = root.querySelector('#rec-tier');
      var fPrice = root.querySelector('#rec-unit-price');
      if (fStrat && calc.strategy) {
        fStrat.value = calc.strategy.id;
        fStrat.dispatchEvent(new Event('change'));
      }
      if (fGrade && calc.grade !== undefined) {
        fGrade.value = calc.grade;
        fGrade.dispatchEvent(new Event('input'));
      }
      if (fTier && calc.tier) {
        fTier.value = calc.tier;
        fTier.dispatchEvent(new Event('change'));
      }
      if (fWeight && calc.weight > 0) {
        fWeight.value = calc.weight;
        fWeight.dispatchEvent(new Event('input'));
      }
      if (fPrice && calc.unitPrice > 0) {
        fPrice.value = calc.unitPrice.toFixed(2);
        fPrice.dispatchEvent(new Event('input'));
      }
      U.toast('已从行情估价器带入策略与建议单价，请补充货品名与客户即可入库！', 'success');
      global.scrollTo({ top: 0, behavior: 'smooth' });
    }, 30);
  }

  JinPan.Receiving = {
    renderView: renderView,
    prefillFromEstimator: prefillFromEstimator,
    showQuickPaymentModal: showQuickPaymentModal,
    showReceiptPreviewModal: showReceiptPreviewModal,
    triggerLegacyImport: triggerLegacyImport
  };
})(window);
