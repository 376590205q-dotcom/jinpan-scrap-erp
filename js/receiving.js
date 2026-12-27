/* ==========================================================================
   金算盘 Pro — Dual-Experience Receiving Ledger
   1) ⚡ 极简模式 (Simple Mode, Default): 5-second mass-market entry for ALL
      recyclers & secondhand stock buyers (斤/公斤/颗/盘/一口价打包, 1-click pay)
   2) 🔧 专业模式 (Pro Mode): Full 8-color zones, electronic IC/resistor specs,
      10-metal formula pricing, multi-store & salesperson filters, legacy import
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
  var _formBizType = 'scrap'; // 'scrap' | 'inventory' (used in Pro Mode)
  var _simpleMoreOpen = false;
  var _simpleLumpSum = false;
  var _simplePayMode = 'full'; // 'full' | 'deposit' | 'unpaid'

  var MASS_ITEM_SUGGESTIONS = [
    '一号光亮紫铜线', '废黄铜/铜排', '废铝/铝散热片', '无铅锡渣/锡条',
    '废旧电路板/主板', '旧电机/电线电缆', '镀金电子料', '不锈钢/杂金属',
    '打包统货(一口价)', 'ST 32位单片机 IC芯片', 'TI 电源管理芯片',
    '国巨 0603 贴片电阻整盘', '村田 0402 MLCC电容', '工厂呆滞电子尾货'
  ];

  function getFilteredRecords() {
    var list = State.getVisibleRecords();
    return list.filter(function (r) {
      if (_filters.zone !== 'ALL' && r.zone !== _filters.zone) return false;
      if (_filters.business_type !== 'ALL' && (r.business_type || 'scrap') !== _filters.business_type) return false;
      if (_filters.store_id !== 'ALL' && r.store_id !== _filters.store_id) return false;
      if (_filters.salesperson_id !== 'ALL' && r.salesperson_id !== _filters.salesperson_id) return false;
      if (_filters.stock_status !== 'ALL' && r.stock_status !== _filters.stock_status) return false;
      if (_filters.settle_status === 'UNPAID_ANY') {
        if (U.num(r.debt_amount, 0) <= 0) return false;
      } else if (_filters.settle_status !== 'ALL' && r.settle_status !== _filters.settle_status) {
        return false;
      }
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
    var dispUnit = rec.weight_unit === 'jin' ? '斤' : rec.weight_unit;
    var totalQty = U.num(rec.weight_value, 0);
    var curRem = rec.remaining_qty !== undefined ? U.num(rec.remaining_qty, 0) : (rec.stock_status === '已出货' ? 0 : totalQty);
    if (curRem <= 0) {
      U.toast('该单据当前剩余库存为 0（已全部出货）', 'info');
      return;
    }
    U.openModal({
      title: '📤 出货 / 分批扣减库存 — ' + rec.id,
      bodyHtml:
        '<div class="notice-banner notice-blue">' +
          '<span><b>' + U.escHtml(rec.item_name) + '</b>' + (rec.part_number ? (' [' + U.escHtml(rec.part_number) + ']') : '') + '</span>' +
          '<span>原入库 ' + totalQty + ' ' + U.escHtml(dispUnit) + ' · 在库余 <b class="up">' + curRem + ' ' + U.escHtml(dispUnit) + '</b></span>' +
        '</div>' +
        '<div class="form-grid-2">' +
          '<div class="field">' +
            '<label>本次出库数量 (' + U.escHtml(dispUnit) + ') *</label>' +
            '<input type="number" step="0.001" id="ob-qty" value="' + curRem + '" max="' + curRem + '">' +
          '</div>' +
          '<div class="field">' +
            '<label>本次卖出回款金额 (元，可选)</label>' +
            '<input type="number" step="0.01" id="ob-sale-amt" placeholder="填>0自动计入出货回款">' +
          '</div>' +
          '<div class="field">' +
            '<label>下游买家 / 去向</label>' +
            '<input type="text" id="ob-buyer" placeholder="如：华强北老陈 / 回收厂">' +
          '</div>' +
          '<div class="field">' +
            '<label>收款方式</label>' +
            '<select id="ob-method"><option value="微信转账">微信转账</option><option value="现金">现金</option><option value="银行卡">银行卡</option><option value="支付宝">支付宝</option></select>' +
          '</div>' +
          '<div class="field form-span-full">' +
            '<label>出库备注</label>' +
            '<input type="text" id="ob-notes" placeholder="选填">' +
          '</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="ob-cancel">取消</button>' +
        '<button class="btn btn-gold" id="ob-ok">✓ 确认出库</button>',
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
            U.toast('出库登记成功，库存余量已更新！', 'success');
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
      title: '📄 高清收货入库凭证（可直接发微信）',
      bodyHtml:
        '<div class="text-center">' +
          '<img src="' + dataUrl + '" alt="收货凭证" class="receipt-preview-img">' +
          '<div class="text-muted mt-8" style="font-size:12px;">抬头与联系电话可在「管理与设置」里改成你自己的档口名</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="btn-rcpt-close">关闭</button>' +
        '<button class="btn btn-info" id="btn-rcpt-save">💾 保存高清图片</button>' +
        '<button class="btn btn-success" id="btn-rcpt-share">📤 分享给微信客户</button>',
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
      title: '💰 登记付款 — ' + rec.id,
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
              '<option value="full" ' + (remaining > 0 ? 'selected' : '') + '>结清尾款</option>' +
              '<option value="deposit">定金</option>' +
              '<option value="installment">分期付款</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label>付款方式</label>' +
            '<select id="qp-method">' +
              '<option value="微信转账">微信转账</option>' +
              '<option value="现金">现金</option>' +
              '<option value="银行卡">银行卡</option>' +
              '<option value="支付宝">支付宝</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label>付款日期</label>' +
            '<input type="date" id="qp-date" value="' + U.todayStr() + '">' +
          '</div>' +
          '<div class="field form-span-full">' +
            '<label>备注</label>' +
            '<input type="text" id="qp-notes" placeholder="如：微信转尾款等（选填）">' +
          '</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="qp-cancel">取消</button>' +
        '<button class="btn btn-success" id="qp-submit">✓ 确认付款并扣减欠款</button>',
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
            U.toast('付款登记成功，单据欠款已更新', 'success');
            renderView();
          }).catch(function (e) { U.toast(e.message, 'error'); });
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
            U.toast('迁移成功！新增 ' + res.addedRecords + ' 条收货记录、' + res.addedZones + ' 个货区', 'success');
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

  /* ---------- Build Shared Rows & Mobile Cards ---------- */
  function buildLedgerMarkup(filtered, isPro, u, boss, perms, storeMap) {
    var tableRowsHtml = '';
    var mobileCardsHtml = '';
    var colSpan = isPro ? 11 : 6;
    if (!filtered.length) {
      tableRowsHtml = '<tr><td colspan="' + colSpan + '" class="text-center text-muted" style="padding:28px;">暂无符合条件的收货单据</td></tr>';
      mobileCardsHtml = '<div class="card"><div class="card-body text-center text-muted" style="padding:28px;">暂无符合条件的收货单据</div></div>';
      return { tableRowsHtml: tableRowsHtml, mobileCardsHtml: mobileCardsHtml };
    }

    filtered.forEach(function (r) {
      var th = State.getZoneThemeByName(r.zone);
      var stName = (storeMap[r.store_id] && storeMap[r.store_id].name) || '—';
      var settleBadge = r.settle_status === '已结清' ? 'badge-green' : (r.settle_status === '未结算' ? 'badge-red' : 'badge-amber');
      var stockBadge = r.stock_status === '已出货' ? 'badge-blue' : (r.stock_status === '部分出货' ? 'badge-amber' : 'badge-gray');
      var canEdit = boss || (r.salesperson_id === u.id && r.settle_status !== '已结清');
      var isInv = r.business_type === 'inventory' || !U.isWeightUnit(r.weight_unit);
      var dispUnit = r.weight_unit === 'jin' ? '斤' : r.weight_unit;
      var curRem = r.remaining_qty !== undefined ? U.num(r.remaining_qty, 0) : (r.stock_status === '已出货' ? 0 : U.num(r.weight_value, 0));
      var specLine = [r.part_number, r.brand, r.package_type, r.date_code ? ('DC:' + r.date_code) : '', r.condition_grade, r.warehouse_bin ? ('仓:' + r.warehouse_bin) : ''].filter(Boolean).join(' · ');
      var qtySub = r.weight_unit === '批'
        ? '统货一口价'
        : U.isWeightUnit(r.weight_unit)
          ? (U.fmtPrice(r.weight_kg, 2) + ' kg' + (r.stock_status === '部分出货' ? (' · 余' + curRem + dispUnit) : ''))
          : ('在库余 ' + curRem + ' ' + dispUnit);

      var actionsHtml =
        (canEdit ? ('<button class="btn btn-xs btn-outline act-edit" data-id="' + r.id + '">改</button>') : '') +
        (curRem > 0 ? ('<button class="btn btn-xs btn-soft-info act-outbound" data-id="' + r.id + '">出库</button>') : '') +
        (r.debt_amount > 0 && perms.can_record_payment ? ('<button class="btn btn-xs btn-soft-success act-pay" data-id="' + r.id + '">付款</button>') : '') +
        (r.settle_status !== '已结清' && perms.can_record_payment ? ('<button class="btn btn-xs btn-success act-settle" data-id="' + r.id + '">结清</button>') : '') +
        '<button class="btn btn-xs btn-soft-gold act-png" data-id="' + r.id + '">凭证PNG</button>' +
        (boss ? ('<button class="btn btn-xs btn-soft-danger act-del" data-id="' + r.id + '">删</button>') : '');

      if (!isPro) {
        // Clean 6-column Simple Mode Table
        tableRowsHtml +=
          '<tr>' +
            '<td><div><b>' + (isInv && r.weight_unit !== '批' ? '🧩 ' : '') + U.escHtml(r.item_name) + '</b></div>' +
              '<div style="font-size:11.5px;color:#64748B;">' + U.escHtml(r.receive_date) + (specLine ? (' · <span style="color:#0F766E;">' + U.escHtml(specLine) + '</span>') : '') + (r.notes ? (' · ' + U.escHtml(r.notes)) : '') + '</div></td>' +
            '<td class="num text-right"><b>' + r.weight_value + ' ' + U.escHtml(dispUnit) + '</b>' +
              '<div style="font-size:11px;color:#64748B;">' + (r.weight_unit === '批' ? '一口价' : (r.unit_price_per_kg > 0 ? (U.fmtMoney(r.unit_price_per_kg) + '/' + U.unitShortLabel(r.weight_unit)) : '议价')) + '</div></td>' +
            '<td class="num text-right"><b>' + U.fmtMoney(r.amount) + '</b>' +
              (r.debt_amount > 0 ? ('<div class="up" style="font-size:11.5px;font-weight:700;">欠 ' + U.fmtMoney(r.debt_amount) + '</div>') : '<div style="font-size:11px;color:#059669;">已结清</div>') + '</td>' +
            '<td><b>' + U.escHtml(r.client_name || '散客') + '</b></td>' +
            '<td><span class="badge ' + stockBadge + '">' + U.escHtml(r.stock_status) + '</span> <span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span></td>' +
            '<td><div class="action-btns">' + actionsHtml + '</div></td>' +
          '</tr>';
      } else {
        // Full 11-column Pro Mode Table
        tableRowsHtml +=
          '<tr>' +
            '<td class="num" style="white-space:nowrap;"><div><b>' + U.escHtml(r.receive_date) + '</b></div><div style="font-size:11px;color:#64748B;">' + U.escHtml(r.id) + '</div></td>' +
            '<td><span class="badge" style="background:' + th.bg + ';color:' + th.title + ';border:1px solid ' + th.border + ';">' + th.symbol + ' ' + U.escHtml(r.zone) + '</span>' + (isInv ? '<div style="margin-top:3px;"><span class="badge badge-blue">电子库存</span></div>' : '') + '</td>' +
            '<td><b>' + U.escHtml(r.item_name) + '</b>' + (specLine ? ('<div style="font-size:11px;color:#0F766E;font-weight:600;">' + U.escHtml(specLine) + '</div>') : '') + (r.strategy_snapshot ? ('<div style="font-size:11px;color:#64748B;">' + U.escHtml(r.strategy_snapshot) + '</div>') : '') + '</td>' +
            '<td class="num text-right"><b>' + r.weight_value + ' ' + U.escHtml(dispUnit) + '</b><div style="font-size:11px;color:#64748B;">' + U.escHtml(qtySub) + '</div></td>' +
            '<td class="num text-right">' + (r.unit_price_per_kg > 0 ? (U.fmtMoney(r.unit_price_per_kg) + '<div style="font-size:10.5px;color:#64748B;">/' + U.unitShortLabel(r.weight_unit) + '</div>') : '<span class="text-muted">待定</span>') + '</td>' +
            '<td class="num text-right"><b>' + U.fmtMoney(r.amount) + '</b></td>' +
            '<td class="num text-right"><div style="color:#047857;">付 ' + U.fmtMoney(r.paid_amount) + '</div>' + (r.debt_amount > 0 ? ('<div class="up" style="font-weight:700;">欠 ' + U.fmtMoney(r.debt_amount) + '</div>') : '<div style="font-size:11px;color:#64748B;">无欠款</div>') + '</td>' +
            '<td><b>' + U.escHtml(r.client_name || '散客') + '</b>' + (r.client_tier === 'vip' ? ' <span class="badge badge-gold">VIP</span>' : '') + '<div style="font-size:11px;color:#64748B;">' + U.escHtml(stName) + ' · ' + U.escHtml(r.salesperson_name || '') + '</div></td>' +
            '<td><span class="badge ' + stockBadge + '">' + U.escHtml(r.stock_status) + '</span> <span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span></td>' +
            '<td style="max-width:150px;font-size:12px;color:#475569;">' + U.escHtml(r.notes || '—') + '</td>' +
            '<td><div class="action-btns">' + actionsHtml + '</div></td>' +
          '</tr>';
      }

      mobileCardsHtml +=
        '<div class="record-card">' +
          '<div class="record-card-head">' +
            '<div>' +
              '<div class="record-card-title">' + (isInv && r.weight_unit !== '批' ? '🧩 ' : '') + U.escHtml(r.item_name) + '</div>' +
              '<div class="record-card-id">' + U.escHtml(r.receive_date) + (isPro ? (' · ' + U.escHtml(r.id) + ' · ' + U.escHtml(stName)) : '') + '</div>' +
            '</div>' +
            '<div class="flex-row">' +
              (isPro ? ('<span class="badge" style="background:' + th.bg + ';color:' + th.title + ';border:1px solid ' + th.border + ';">' + U.escHtml(r.zone) + '</span>') : '') +
              '<span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span>' +
            '</div>' +
          '</div>' +
          (specLine ? ('<div style="font-size:12px;color:#0F766E;font-weight:600;margin-bottom:6px;">📌 ' + U.escHtml(specLine) + '</div>') : '') +
          '<div class="record-card-grid">' +
            '<div class="record-card-kv"><span>数量 / 重量</span><strong>' + r.weight_value + ' ' + U.escHtml(dispUnit) + (qtySub ? (' (' + U.escHtml(qtySub) + ')') : '') + '</strong></div>' +
            '<div class="record-card-kv"><span>货款总额</span><strong>' + U.fmtMoney(r.amount) + '</strong></div>' +
            '<div class="record-card-kv"><span>客户</span><strong>' + U.escHtml(r.client_name || '散客') + (isPro && r.client_tier === 'vip' ? ' [VIP]' : '') + '</strong></div>' +
            '<div class="record-card-kv"><span>已付 / 欠款</span><strong class="' + (r.debt_amount > 0 ? 'up' : '') + '">' + U.fmtMoney(r.paid_amount) + ' / 欠 ' + U.fmtMoney(r.debt_amount) + '</strong></div>' +
          '</div>' +
          (r.notes ? ('<div style="font-size:12px;color:#475569;margin-top:6px;">📝 ' + U.escHtml(r.notes) + '</div>') : '') +
          '<div class="record-card-actions">' +
            (canEdit ? ('<button class="btn btn-xs btn-outline act-edit" data-id="' + r.id + '">编辑</button>') : '') +
            (curRem > 0 ? ('<button class="btn btn-xs btn-soft-info act-outbound" data-id="' + r.id + '">📤 出库</button>') : '') +
            (r.debt_amount > 0 && perms.can_record_payment ? ('<button class="btn btn-xs btn-soft-success act-pay" data-id="' + r.id + '">付款</button>') : '') +
            (r.settle_status !== '已结清' && perms.can_record_payment ? ('<button class="btn btn-xs btn-success act-settle" data-id="' + r.id + '">结清</button>') : '') +
            '<button class="btn btn-xs btn-soft-gold act-png" data-id="' + r.id + '">📄 凭证</button>' +
            (boss ? ('<button class="btn btn-xs btn-soft-danger act-del" data-id="' + r.id + '">删除</button>') : '') +
          '</div>' +
        '</div>';
    });

    return { tableRowsHtml: tableRowsHtml, mobileCardsHtml: mobileCardsHtml };
  }

  /* ---------- Main Render ---------- */
  function renderView() {
    var root = document.getElementById('view-receiving');
    if (!root) return;
    var isPro = State.isProMode();
    var u = State.getCurrentUser();
    var boss = State.isBoss();
    var perms = State.getPerms();
    var zones = State.getZones();
    var stores = State.getActiveStores();
    var storeMap = State.getStoreMap();
    var strategies = State.getStrategies(false);
    var allVisible = State.getVisibleRecords();
    var filtered = getFilteredRecords();

    // Unique autocomplete datalists
    var itemNames = MASS_ITEM_SUGGESTIONS.slice(), clientNames = [], clientMap = {};
    allVisible.forEach(function (r) {
      if (r.item_name && itemNames.indexOf(r.item_name) === -1) itemNames.push(r.item_name);
      if (r.client_name && clientNames.indexOf(r.client_name) === -1) {
        clientNames.push(r.client_name);
        clientMap[r.client_name] = { phone: r.client_phone || '', tier: r.client_tier || 'normal' };
      }
    });

    var editRec = _editingRecordId ? allVisible.find(function (r) { return r.id === _editingRecordId; }) : null;
    if (!editRec) _editingRecordId = null;

    var ledger = buildLedgerMarkup(filtered, isPro, u, boss, perms, storeMap);

    // =========================================================================
    // VIEW A: ⚡ 极简模式 (Simple Mode — 5-Second Mass-Market Experience)
    // =========================================================================
    if (!isPro) {
      var today = U.todayStr();
      var todayCount = 0, todayAmt = 0, stockAmt = 0, stockCnt = 0, unpaidAmt = 0, unpaidCnt = 0;
      allVisible.forEach(function (r) {
        if (r.receive_date === today) { todayCount++; todayAmt += U.num(r.amount, 0); }
        if (r.stock_status !== '已出货') { stockCnt++; stockAmt += U.num(r.amount, 0); }
        if (U.num(r.debt_amount, 0) > 0) { unpaidCnt++; unpaidAmt += U.num(r.debt_amount, 0); }
      });

      var isLump = editRec ? (editRec.weight_unit === '批') : _simpleLumpSum;
      var defUnit = editRec ? editRec.weight_unit : (isLump ? '批' : 'jin');
      var zoneOptsSimple = zones.map(function (z) {
        var sel = editRec && editRec.zone === z.name;
        return '<option value="' + U.escHtml(z.name) + '" ' + (sel ? 'selected' : '') + '>' + U.escHtml(z.name) + '</option>';
      }).join('');

      root.innerHTML =
        // 3 Clean KPI Cards
        '<div class="simple-kpi-bar">' +
          '<div class="simple-kpi-item" style="--sk-accent:#D4A648;">' +
            '<div class="sk-lbl">📅 今日收货</div>' +
            '<div class="sk-val">' + U.fmtMoney(todayAmt) + '</div>' +
            '<div class="sk-sub">今日共 ' + todayCount + ' 笔</div>' +
          '</div>' +
          '<div class="simple-kpi-item" style="--sk-accent:#2563EB;">' +
            '<div class="sk-lbl">📦 当前在库</div>' +
            '<div class="sk-val">' + U.fmtMoney(stockAmt) + '</div>' +
            '<div class="sk-sub">在库 ' + stockCnt + ' 批货物</div>' +
          '</div>' +
          '<div class="simple-kpi-item" style="--sk-accent:#DC2626;cursor:pointer;" id="sk-unpaid-card" title="点击筛选未结欠款">' +
            '<div class="sk-lbl">💰 未结欠款</div>' +
            '<div class="sk-val up">' + U.fmtMoney(unpaidAmt) + '</div>' +
            '<div class="sk-sub">' + unpaidCnt + ' 笔待付尾款</div>' +
          '</div>' +
        '</div>' +

        // 5-Second Simple Receiving Form Card
        '<div class="card">' +
          '<div class="card-header">' +
            '<div class="card-title">' + (editRec ? ('✏️ 修改单据：' + editRec.id) : '⚡ 极简记一笔（5秒开单）') + '</div>' +
            '<div class="flex-row">' +
              (editRec ? '<button class="btn btn-xs btn-outline" id="btn-cancel-edit">取消修改</button>' : '') +
              '<button class="btn btn-xs btn-soft-info" id="btn-switch-pro-hint" type="button">🔧 切专业版（多货区/电子料号/行情公式）</button>' +
              '<button class="btn btn-xs btn-outline" id="btn-toggle-form" type="button">' + (_formCollapsed ? '展开 ▾' : '收起 ▴') + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="card-body ' + (_formCollapsed ? 'hidden' : '') + '">' +
            '<form id="simple-receiving-form">' +
              '<div class="form-grid">' +
                '<div class="field">' +
                  '<label>收什么货？（货品名 / 料号）*</label>' +
                  '<input type="text" id="sr-item" list="dl-items-s" placeholder="如：紫铜线、废铝、旧主板、IC芯片、打包统货" value="' + U.escHtml(editRec ? editRec.item_name : '') + '" required>' +
                  '<datalist id="dl-items-s">' + itemNames.map(function (n) { return '<option value="' + U.escHtml(n) + '">'; }).join('') + '</datalist>' +
                '</div>' +
                '<div class="field">' +
                  '<label><span>重量 / 数量 *</span><button type="button" class="lumpsum-pill ' + (isLump ? 'active' : '') + '" id="btn-lumpsum">' + (isLump ? '✓ 一口价打包中' : '📦 统货一口价') + '</button></label>' +
                  '<div class="input-group">' +
                    '<input type="number" step="0.001" id="sr-qty" placeholder="' + (isLump ? '1' : '填数字') + '" value="' + (editRec ? editRec.weight_value : (isLump ? '1' : '')) + '" required>' +
                    '<select id="sr-unit">' +
                      '<option value="jin" ' + (defUnit === 'jin' || defUnit === '斤' ? 'selected' : '') + '>斤</option>' +
                      '<option value="kg" ' + (defUnit === 'kg' ? 'selected' : '') + '>公斤(kg)</option>' +
                      '<option value="g" ' + (defUnit === 'g' ? 'selected' : '') + '>克(g)</option>' +
                      '<option value="t" ' + (defUnit === 't' ? 'selected' : '') + '>吨(t)</option>' +
                      '<option value="pcs" ' + (defUnit === 'pcs' ? 'selected' : '') + '>颗/个(pcs)</option>' +
                      '<option value="K" ' + (defUnit === 'K' ? 'selected' : '') + '>K(千颗)</option>' +
                      '<option value="盘" ' + (defUnit === '盘' ? 'selected' : '') + '>盘</option>' +
                      '<option value="箱" ' + (defUnit === '箱' ? 'selected' : '') + '>箱</option>' +
                      '<option value="批" ' + (defUnit === '批' ? 'selected' : '') + '>批(一口价)</option>' +
                    '</select>' +
                  '</div>' +
                '</div>' +
                '<div class="field ' + (isLump ? 'hidden' : '') + '" id="sr-price-wrap">' +
                  '<label id="sr-price-lbl">单价 (' + U.unitPriceLabel(defUnit) + ')</label>' +
                  '<input type="number" step="0.01" id="sr-price" placeholder="填单价，自动算总钱" value="' + (editRec && editRec.unit_price_per_kg ? editRec.unit_price_per_kg : '') + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label>' + (isLump ? '一口价总金额 (元) *' : '总金额 (元，可反算单价)') + '</label>' +
                  '<input type="number" step="0.01" id="sr-amount" placeholder="自动算出，也可直接填总价" value="' + (editRec && editRec.amount ? editRec.amount : '') + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label>卖货客户（选填）</label>' +
                  '<input type="text" id="sr-client" list="dl-clients-s" placeholder="散客可不填" value="' + U.escHtml(editRec ? editRec.client_name : '') + '">' +
                  '<datalist id="dl-clients-s">' + clientNames.map(function (n) { return '<option value="' + U.escHtml(n) + '">'; }).join('') + '</datalist>' +
                '</div>' +
                (!editRec ? (
                  '<div class="field form-span-2">' +
                    '<label>结款状态（一键点选）</label>' +
                    '<div class="pay-quick-group" id="sr-pay-group">' +
                      '<button type="button" class="pay-quick-btn ' + (_simplePayMode === 'full' ? 'active-full' : '') + '" data-pm="full">✅ 全额已付</button>' +
                      '<button type="button" class="pay-quick-btn ' + (_simplePayMode === 'deposit' ? 'active-deposit' : '') + '" data-pm="deposit">💰 先付定金</button>' +
                      '<button type="button" class="pay-quick-btn ' + (_simplePayMode === 'unpaid' ? 'active-unpaid' : '') + '" data-pm="unpaid">📝 先欠着</button>' +
                    '</div>' +
                    '<div id="sr-pay-extra" class="form-grid-2 mt-8 ' + (_simplePayMode === 'unpaid' ? 'hidden' : '') + '">' +
                      '<div class="field ' + (_simplePayMode !== 'deposit' ? 'hidden' : '') + '" id="sr-dep-wrap">' +
                        '<label>本次实付定金 (元)</label>' +
                        '<input type="number" step="0.01" id="sr-dep-amt" placeholder="输入已付金额">' +
                      '</div>' +
                      '<div class="field">' +
                        '<label>付款方式</label>' +
                        '<select id="sr-pay-method"><option value="微信转账">微信转账</option><option value="现金">现金</option><option value="支付宝">支付宝</option><option value="银行卡">银行卡</option></select>' +
                      '</div>' +
                    '</div>' +
                  '</div>'
                ) : '') +
              '</div>' +

              // Optional Collapsible Details Drawer
              '<button type="button" class="optional-drawer-btn" id="btn-simple-more">' +
                '<span>' + (_simpleMoreOpen ? '▾ 收起更多选填项' : '▸ 展开更多选填项（日期 / 货区 / 电子料号仓位 / 电话 / 备注）') + '</span>' +
                '<span style="font-size:11.5px;color:#94A3B8;">平时可不填</span>' +
              '</button>' +
              '<div class="optional-drawer-body ' + (_simpleMoreOpen ? '' : 'hidden') + '" id="simple-more-body">' +
                '<div class="form-grid">' +
                  '<div class="field"><label>收货日期</label><input type="date" id="sr-date" value="' + U.escHtml(editRec ? editRec.receive_date : U.todayStr()) + '"></div>' +
                  '<div class="field"><label>分类 / 货区</label><select id="sr-zone">' + zoneOptsSimple + '</select></div>' +
                  '<div class="field"><label>型号 / 电子料号 (选填)</label><input type="text" id="sr-part" placeholder="收IC/电阻时可填如 STM32F103" value="' + U.escHtml(editRec ? (editRec.part_number || '') : '') + '"></div>' +
                  '<div class="field"><label>货架 / 仓位 (选填)</label><input type="text" id="sr-bin" placeholder="如 A1-03" value="' + U.escHtml(editRec ? (editRec.warehouse_bin || '') : '') + '"></div>' +
                  '<div class="field"><label>客户电话 (选填)</label><input type="text" id="sr-phone" placeholder="手机号" value="' + U.escHtml(editRec ? editRec.client_phone : '') + '"></div>' +
                  '<div class="field"><label>备注 (选填)</label><input type="text" id="sr-notes" placeholder="扣杂、成色、封箱等说明" value="' + U.escHtml(editRec ? editRec.notes : '') + '"></div>' +
                '</div>' +
              '</div>' +

              '<div class="flex-between mt-12">' +
                '<span class="text-muted" style="font-size:12px;">💡 填完点确定即入账，随时可点单据生成带自家抬头的微信凭证图</span>' +
                '<button type="submit" class="btn btn-gold" style="padding:10px 24px;font-size:14.5px;">' + (editRec ? '💾 保存修改' : '✓ 确认收货入账') + '</button>' +
              '</div>' +
            '</form>' +
          '</div>' +
        '</div>' +

        // Clean Simple Ledger Card
        '<div class="card">' +
          '<div class="card-header">' +
            '<div class="card-title">📋 最近收货账本 <span class="badge badge-navy">' + filtered.length + ' 笔</span></div>' +
            '<div class="text-muted num" style="font-size:12.5px;">合计 <b>' + U.fmtMoney(filtered.reduce(function (a, r) { return a + U.num(r.amount, 0); }, 0)) + '</b></div>' +
          '</div>' +
          '<div class="filter-bar">' +
            '<input type="text" class="search-input" id="flt-q" placeholder="🔍 搜货品 / 客户 / 料号 / 备注..." value="' + U.escHtml(_filters.q) + '">' +
            '<select id="flt-settle">' +
              '<option value="ALL">全部结款</option>' +
              '<option value="UNPAID_ANY" ' + (_filters.settle_status === 'UNPAID_ANY' ? 'selected' : '') + '>只看未结欠款</option>' +
              '<option value="已结清" ' + (_filters.settle_status === '已结清' ? 'selected' : '') + '>已结清</option>' +
            '</select>' +
            '<select id="flt-stock">' +
              '<option value="ALL">全部库存</option>' +
              '<option value="在库" ' + (_filters.stock_status === '在库' ? 'selected' : '') + '>在库</option>' +
              '<option value="部分出货" ' + (_filters.stock_status === '部分出货' ? 'selected' : '') + '>部分出货</option>' +
              '<option value="已出货" ' + (_filters.stock_status === '已出货' ? 'selected' : '') + '>已出货</option>' +
            '</select>' +
            '<button class="btn btn-xs btn-outline" id="btn-flt-clear">清空</button>' +
          '</div>' +
          '<div class="table-wrap desktop-table-only">' +
            '<table class="data-table">' +
              '<thead><tr><th>货品 / 日期</th><th class="text-right">数量 / 单价</th><th class="text-right">总金额 / 欠款</th><th>客户</th><th>状态</th><th>操作</th></tr></thead>' +
              '<tbody>' + ledger.tableRowsHtml + '</tbody>' +
            '</table>' +
          '</div>' +
          '<div class="mobile-cards" style="padding:10px;">' + ledger.mobileCardsHtml + '</div>' +
        '</div>';

      // Bind Simple Mode interactions
      var skUnpaid = root.querySelector('#sk-unpaid-card');
      if (skUnpaid) {
        skUnpaid.onclick = function () {
          _filters.settle_status = (_filters.settle_status === 'UNPAID_ANY') ? 'ALL' : 'UNPAID_ANY';
          renderView();
        };
      }
      var btnToPro = root.querySelector('#btn-switch-pro-hint');
      if (btnToPro) {
        btnToPro.onclick = function () {
          if (JinPan.App && JinPan.App.toggleUiMode) JinPan.App.toggleUiMode('pro');
        };
      }
      var btnToggleS = root.querySelector('#btn-toggle-form');
      if (btnToggleS) btnToggleS.onclick = function () { _formCollapsed = !_formCollapsed; renderView(); };
      var btnCancelS = root.querySelector('#btn-cancel-edit');
      if (btnCancelS) btnCancelS.onclick = function () { _editingRecordId = null; renderView(); };
      var btnMoreS = root.querySelector('#btn-simple-more');
      if (btnMoreS) {
        btnMoreS.onclick = function () {
          _simpleMoreOpen = !_simpleMoreOpen;
          var bodyEl = root.querySelector('#simple-more-body');
          if (bodyEl) bodyEl.classList.toggle('hidden', !_simpleMoreOpen);
          btnMoreS.querySelector('span:first-child').textContent = _simpleMoreOpen ? '▾ 收起更多选填项' : '▸ 展开更多选填项（日期 / 货区 / 电子料号仓位 / 电话 / 备注）';
        };
      }

      var sQty = root.querySelector('#sr-qty');
      var sUnit = root.querySelector('#sr-unit');
      var sPrice = root.querySelector('#sr-price');
      var sPriceWrap = root.querySelector('#sr-price-wrap');
      var sPriceLbl = root.querySelector('#sr-price-lbl');
      var sAmt = root.querySelector('#sr-amount');
      var sClient = root.querySelector('#sr-client');
      var sPhone = root.querySelector('#sr-phone');
      var btnLump = root.querySelector('#btn-lumpsum');

      if (btnLump) {
        btnLump.onclick = function () {
          _simpleLumpSum = !_simpleLumpSum;
          if (_simpleLumpSum) {
            sUnit.value = '批';
            if (!sQty.value) sQty.value = '1';
          } else if (sUnit.value === '批') {
            sUnit.value = 'jin';
          }
          renderView();
        };
      }

      function simpleRecalcFromPrice() {
        var unit = sUnit.value;
        if (sPriceLbl) sPriceLbl.textContent = '单价 (' + U.unitPriceLabel(unit) + ')';
        if (unit === '批') {
          if (sPriceWrap) sPriceWrap.classList.add('hidden');
          return;
        }
        if (sPriceWrap) sPriceWrap.classList.remove('hidden');
        var q = U.calcQtyForAmount(sQty.value, unit);
        var p = U.num(sPrice.value, 0);
        if (q > 0 && p > 0) sAmt.value = U.round2(q * p).toFixed(2);
      }
      function simpleRecalcFromAmt() {
        var unit = sUnit.value;
        if (unit === '批') return;
        var q = U.calcQtyForAmount(sQty.value, unit);
        var a = U.num(sAmt.value, 0);
        if (q > 0 && a > 0) sPrice.value = U.round2(a / q).toFixed(2);
      }

      sQty.oninput = simpleRecalcFromPrice;
      sUnit.onchange = function () {
        _simpleLumpSum = (sUnit.value === '批');
        if (_simpleLumpSum && !sQty.value) sQty.value = '1';
        simpleRecalcFromPrice();
      };
      sPrice.oninput = simpleRecalcFromPrice;
      sAmt.oninput = simpleRecalcFromAmt;
      sClient.onchange = function () {
        var info = clientMap[sClient.value.trim()];
        if (info && sPhone && !sPhone.value && info.phone) sPhone.value = info.phone;
      };

      // Quick Pay 3-way buttons
      root.querySelectorAll('#sr-pay-group .pay-quick-btn').forEach(function (b) {
        b.onclick = function () {
          _simplePayMode = b.getAttribute('data-pm');
          root.querySelectorAll('#sr-pay-group .pay-quick-btn').forEach(function (x) {
            x.classList.remove('active-full', 'active-deposit', 'active-unpaid');
          });
          b.classList.add('active-' + _simplePayMode);
          var extra = root.querySelector('#sr-pay-extra');
          var depW = root.querySelector('#sr-dep-wrap');
          if (extra) extra.classList.toggle('hidden', _simplePayMode === 'unpaid');
          if (depW) depW.classList.toggle('hidden', _simplePayMode !== 'deposit');
        };
      });

      var sForm = root.querySelector('#simple-receiving-form');
      sForm.onsubmit = function (ev) {
        ev.preventDefault();
        var partVal = root.querySelector('#sr-part') ? root.querySelector('#sr-part').value.trim() : '';
        var item = root.querySelector('#sr-item').value.trim() || partVal;
        var unit = sUnit.value;
        var qtyVal = U.num(sQty.value, unit === '批' ? 1 : 0);
        var priceVal = U.num(sPrice.value, 0);
        var amtVal = U.num(sAmt.value, 0);
        if (!item || qtyVal <= 0) {
          U.toast('请填写货品名称和大于 0 的数量/重量', 'warn');
          return;
        }
        if (unit === '批') {
          if (amtVal <= 0) { U.toast('统货一口价请填写总金额', 'warn'); return; }
          priceVal = U.round2(amtVal / qtyVal);
        } else if (amtVal <= 0 && priceVal > 0) {
          amtVal = U.round2(U.calcQtyForAmount(qtyVal, unit) * priceVal);
        } else if (priceVal <= 0 && amtVal > 0) {
          var qForP = U.calcQtyForAmount(qtyVal, unit);
          if (qForP > 0) priceVal = U.round2(amtVal / qForP);
        }

        var isInvRec = !!(partVal || (!U.isWeightUnit(unit) && unit !== '批'));
        var recData = editRec ? U.clone(editRec) : {};
        recData.business_type = isInvRec ? 'inventory' : 'scrap';
        recData.part_number = partVal || recData.part_number || '';
        recData.warehouse_bin = root.querySelector('#sr-bin') ? root.querySelector('#sr-bin').value.trim() : (recData.warehouse_bin || '');
        recData.receive_date = (root.querySelector('#sr-date') && root.querySelector('#sr-date').value) || U.todayStr();
        recData.store_id = recData.store_id || u.store_id || (stores[0] && stores[0].id) || '';
        recData.zone = (root.querySelector('#sr-zone') && root.querySelector('#sr-zone').value) || (zones[0] && zones[0].name) || '下炉料';
        recData.item_name = item;
        recData.weight_value = qtyVal;
        recData.weight_unit = unit;
        recData.unit_price_per_kg = priceVal;
        recData.amount = U.round2(amtVal);
        recData.client_name = sClient.value.trim();
        recData.client_phone = sPhone ? sPhone.value.trim() : (recData.client_phone || '');
        recData.client_tier = recData.client_tier || 'normal';
        recData.stock_status = recData.stock_status || '在库';
        recData.notes = root.querySelector('#sr-notes') ? root.querySelector('#sr-notes').value.trim() : (recData.notes || '');

        var initPayObj = null;
        if (!editRec && _simplePayMode !== 'unpaid') {
          var method = root.querySelector('#sr-pay-method') ? root.querySelector('#sr-pay-method').value : '微信转账';
          var payAmt = _simplePayMode === 'full' ? recData.amount : U.num(root.querySelector('#sr-dep-amt') && root.querySelector('#sr-dep-amt').value, 0);
          if (payAmt > 0) {
            initPayObj = { amount: payAmt, pay_method: method };
          }
        }

        Api.saveRecord(recData, !editRec, initPayObj).then(function () {
          Bridge.haptic('success');
          U.toast(editRec ? '单据已更新' : '记账成功！', 'success');
          _editingRecordId = null;
          _simpleLumpSum = false;
          renderView();
        }).catch(function (err) { U.toast(err.message || '保存失败', 'error'); });
      };

      bindCommonFiltersAndRowActions(root, allVisible);
      return;
    }

    // =========================================================================
    // VIEW B: 🔧 专业模式 (Pro Mode — Full Multi-Zone, Electronic Inventory & Formula Pricing)
    // =========================================================================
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

    var stratOpts = '<option value="">— 直接手动议价（默认，无需公式）—</option>' + strategies.map(function (s) {
      var sel = editRec && editRec.strategy_id === s.id;
      return '<option value="' + U.escHtml(s.id) + '" ' + (sel ? 'selected' : '') + '>[' + s.metal_symbol + '] ' + U.escHtml(s.name) + '</option>';
    }).join('');

    var bucket = State.getTenantBucket();
    var salesFilterOpts = '<option value="ALL">全部业务员</option>' + (bucket.users || []).map(function (usr) {
      return '<option value="' + U.escHtml(usr.id) + '" ' + (_filters.salesperson_id === usr.id ? 'selected' : '') + '>' + U.escHtml(usr.display_name) + '</option>';
    }).join('');

    root.innerHTML =
      '<div class="zone-cards-strip" id="zone-kpi-strip">' + zoneCardsHtml + '</div>' +

      '<div class="card">' +
        '<div class="card-header">' +
          '<div class="flex-row" style="flex-wrap:wrap;">' +
            '<div class="card-title">' + (editRec ? ('✏️ 编辑单据：' + editRec.id) : '🔧 专业收货 / 电子库存入库') + '</div>' +
            '<div class="demo-role-switcher" id="biz-type-switcher">' +
              '<button type="button" class="demo-role-btn ' + (!isInvForm ? 'active' : '') + '" data-btype="scrap">🔩 废品 / 金属废料</button>' +
              '<button type="button" class="demo-role-btn ' + (isInvForm ? 'active' : '') + '" data-btype="inventory">🧩 二手电子库存 (IC/电阻/电容)</button>' +
            '</div>' +
          '</div>' +
          '<div class="flex-row">' +
            (editRec ? '<button class="btn btn-xs btn-outline" id="btn-cancel-edit">取消编辑</button>' : '') +
            (boss ? '<button class="btn btn-xs btn-soft-info" id="btn-import-legacy">📥 导入旧版 .dat/.xml</button>' : '') +
            '<button class="btn btn-xs btn-outline" id="btn-toggle-form">' + (_formCollapsed ? '展开表单 ▾' : '收起 ▴') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="card-body ' + (_formCollapsed ? 'hidden' : '') + '">' +
          '<form id="receiving-form">' +
            '<div class="form-grid">' +
              '<div class="field"><label>入库日期 *</label><input type="date" id="rec-date" value="' + U.escHtml(editRec ? editRec.receive_date : U.todayStr()) + '" required></div>' +
              '<div class="field"><label>所属门店 *</label><select id="rec-store" ' + (!boss ? 'disabled' : '') + '>' + storeOpts + '</select></div>' +
              '<div class="field"><label><span>货区分类 *</span>' + (boss ? '<a href="javascript:void(0)" id="link-manage-zones" style="color:#B48327;text-decoration:none;font-size:11.5px;">⚙ 配置货区</a>' : '') + '</label><select id="rec-zone">' + zoneOpts + '</select></div>' +
              '<div class="field">' +
                '<label>' + (isInvForm ? '元器件品名 *' : '货品名称 *') + '</label>' +
                '<input type="text" id="rec-item" list="dl-items" placeholder="' + (isInvForm ? '如：ST单片机、国巨0603电阻、村田电容' : '如：紫铜线、废铝、镀金废料、打包统货') + '" value="' + U.escHtml(editRec ? editRec.item_name : '') + '" required>' +
                '<datalist id="dl-items">' + itemNames.map(function (n) { return '<option value="' + U.escHtml(n) + '">'; }).join('') + '</datalist>' +
              '</div>' +
              (isInvForm ? (
                '<div class="field"><label>料号 / 型号 (Part No.)</label><input type="text" id="rec-part" placeholder="如：STM32F103C8T6 / RC0603FR-0710KL" value="' + U.escHtml(editRec ? (editRec.part_number || '') : '') + '"></div>' +
                '<div class="field"><label>品牌 / 厂牌</label><input type="text" id="rec-brand" placeholder="ST / TI / 国巨 / 村田 / 三星" value="' + U.escHtml(editRec ? (editRec.brand || '') : '') + '"></div>' +
                '<div class="field"><label>封装 / 规格</label><input type="text" id="rec-pkg" placeholder="如：LQFP48 / 0603 / 0402 / SOT-23" value="' + U.escHtml(editRec ? (editRec.package_type || '') : '') + '"></div>' +
                '<div class="field"><label>批次年份 (DC) &amp; 成色</label><div class="input-group"><input type="text" id="rec-dc" placeholder="DC 如 24+" value="' + U.escHtml(editRec ? (editRec.date_code || '') : '') + '"><select id="rec-cond">' +
                  ['全新原装', '原盘未拆', '散新/剪带', '拆机测试好', '工厂呆滞统货'].map(function (cg) {
                    return '<option value="' + cg + '" ' + (editRec && editRec.condition_grade === cg ? 'selected' : '') + '>' + cg + '</option>';
                  }).join('') +
                '</select></div></div>' +
                '<div class="field"><label>仓位 / 货架号</label><input type="text" id="rec-bin" placeholder="如：华强仓-A02架" value="' + U.escHtml(editRec ? (editRec.warehouse_bin || '') : '') + '"></div>'
              ) : '') +
              '<div class="field">' +
                '<label><span>' + (isInvForm ? '入库数量 *' : '实收重量 / 数量 *') + '</span><span id="rec-kg-hint" class="num" style="color:#2563EB;font-weight:700;"></span></label>' +
                '<div class="input-group">' +
                  '<input type="number" step="0.001" id="rec-weight" placeholder="' + (isInvForm ? '输入数量' : '输入重量或数量') + '" value="' + (editRec ? editRec.weight_value : '') + '" required>' +
                  '<select id="rec-unit">' +
                    (isInvForm ? (
                      '<option value="pcs" ' + (!editRec || editRec.weight_unit === 'pcs' ? 'selected' : '') + '>pcs(颗)</option>' +
                      '<option value="K" ' + (editRec && editRec.weight_unit === 'K' ? 'selected' : '') + '>K(千颗)</option>' +
                      '<option value="盘" ' + (editRec && editRec.weight_unit === '盘' ? 'selected' : '') + '>盘(Reel)</option>' +
                      '<option value="箱" ' + (editRec && editRec.weight_unit === '箱' ? 'selected' : '') + '>箱</option>' +
                      '<option value="批" ' + (editRec && editRec.weight_unit === '批' ? 'selected' : '') + '>批(一口价)</option>' +
                      '<option value="kg" ' + (editRec && editRec.weight_unit === 'kg' ? 'selected' : '') + '>kg</option>'
                    ) : (
                      '<option value="kg" ' + (!editRec || editRec.weight_unit === 'kg' ? 'selected' : '') + '>kg(公斤)</option>' +
                      '<option value="jin" ' + (editRec && (editRec.weight_unit === 'jin' || editRec.weight_unit === '斤') ? 'selected' : '') + '>斤</option>' +
                      '<option value="g" ' + (editRec && editRec.weight_unit === 'g' ? 'selected' : '') + '>g(克)</option>' +
                      '<option value="t" ' + (editRec && editRec.weight_unit === 't' ? 'selected' : '') + '>t(吨)</option>' +
                      '<option value="批" ' + (editRec && editRec.weight_unit === '批' ? 'selected' : '') + '>批(一口价)</option>' +
                      '<option value="pcs" ' + (editRec && editRec.weight_unit === 'pcs' ? 'selected' : '') + '>pcs</option>'
                    )) +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div class="field ' + (isInvForm ? 'hidden' : '') + '">' +
                '<label>行情算价公式 (选填，直接议价留空)</label>' +
                '<select id="rec-strategy">' + stratOpts + '</select>' +
              '</div>' +
              '<div class="field ' + (isInvForm ? 'hidden' : '') + '">' +
                '<label id="rec-grade-label">含金属量 / 折算比例 (选填)</label>' +
                '<input type="number" step="0.01" id="rec-grade" placeholder="套公式时填写" value="' + (editRec && editRec.metal_grade ? editRec.metal_grade : '') + '">' +
              '</div>' +
              '<div class="field">' +
                '<label id="rec-price-label">单价 (' + U.unitPriceLabel(editRec ? editRec.weight_unit : (isInvForm ? 'pcs' : 'kg')) + ')</label>' +
                '<input type="number" step="0.01" id="rec-unit-price" placeholder="手填协商价或自动算" value="' + (editRec && editRec.unit_price_per_kg ? editRec.unit_price_per_kg : '') + '">' +
              '</div>' +
              '<div class="field">' +
                '<label>货款总金额 (元)</label>' +
                '<input type="number" step="0.01" id="rec-amount" placeholder="自动联动或直接填一口价" value="' + (editRec && editRec.amount ? editRec.amount : '') + '">' +
              '</div>' +
              '<div class="field">' +
                '<label>卖货客户 (历史联想)</label>' +
                '<input type="text" id="rec-client" list="dl-clients" placeholder="散客可不填" value="' + U.escHtml(editRec ? editRec.client_name : '') + '">' +
                '<datalist id="dl-clients">' + clientNames.map(function (n) { return '<option value="' + U.escHtml(n) + '">'; }).join('') + '</datalist>' +
              '</div>' +
              '<div class="field">' +
                '<label>客户电话 / 等级</label>' +
                '<div class="input-group">' +
                  '<input type="text" id="rec-phone" placeholder="手机号(选填)" value="' + U.escHtml(editRec ? editRec.client_phone : '') + '">' +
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
                    '<select id="rec-init-method"><option value="微信转账">微信</option><option value="现金">现金</option><option value="银行卡">银行卡</option><option value="支付宝">支付宝</option></select>' +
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
              '<div class="field"><label>约定结款日 (账期提醒)</label><input type="date" id="rec-due" value="' + U.escHtml(editRec ? (editRec.due_date || '') : '') + '"></div>' +
              '<div class="field form-span-2"><label>货品说明 / 备注 (选填)</label><input type="text" id="rec-notes" placeholder="如：干湿成色、扣杂说明、含金银比例等" value="' + U.escHtml(editRec ? editRec.notes : '') + '"></div>' +
            '</div>' +
            '<div class="flex-between mt-12">' +
              '<div id="rec-strategy-snap" class="text-muted" style="font-size:12px;">' + (editRec && editRec.strategy_snapshot ? ('公式快照：' + U.escHtml(editRec.strategy_snapshot)) : (isInvForm ? '提示：填写料号/品牌/封装/仓位与数量，入库后可随时点「分批出库」自动扣减剩余库存！' : '提示：可直接手填单价或总金额议价；需要按大盘算价时，可选填上方「行情算价公式」！')) + '</div>' +
              '<div class="flex-row">' +
                '<button type="reset" class="btn btn-outline btn-sm" id="btn-reset-form">重置</button>' +
                '<button type="submit" class="btn btn-gold">' + (editRec ? '💾 保存修改' : '✓ 确认收货入库') + '</button>' +
              '</div>' +
            '</div>' +
          '</form>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-header">' +
          '<div class="card-title">📋 收货明细台账 <span class="badge badge-navy">' + filtered.length + ' 笔</span></div>' +
          '<div class="text-muted num" style="font-size:12.5px;">筛选合计：<b>' + U.fmtWeightShort(filtered.reduce(function (a, r) { return a + U.num(r.weight_kg, 0); }, 0)) + '</b> · 货款 <b>' + U.fmtMoney(filtered.reduce(function (a, r) { return a + U.num(r.amount, 0); }, 0)) + '</b></div>' +
        '</div>' +
        '<div class="filter-bar">' +
          '<input type="text" class="search-input" id="flt-q" placeholder="🔍 搜索单号/料号/品牌/封装/货品/客户/仓位..." value="' + U.escHtml(_filters.q) + '">' +
          '<select id="flt-btype">' +
            '<option value="ALL">全部业务</option>' +
            '<option value="scrap" ' + (_filters.business_type === 'scrap' ? 'selected' : '') + '>🔩 废品/金属废料</option>' +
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
              '<th>日期 / 单号</th><th>货区</th><th>货品 / 料号规格</th><th class="text-right">数量/余量</th><th class="text-right">单价</th><th class="text-right">货款总额</th><th class="text-right">已付 / 欠款</th><th>客户 / 门店经手</th><th>状态</th><th>备注</th><th>操作</th>' +
            '</tr></thead>' +
            '<tbody>' + ledger.tableRowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
        '<div class="mobile-cards" style="padding:10px;">' + ledger.mobileCardsHtml + '</div>' +
      '</div>';

    // Pro Mode Binds
    root.querySelectorAll('#zone-kpi-strip .zone-kpi-card').forEach(function (card) {
      card.onclick = function () { _filters.zone = card.getAttribute('data-zone'); renderView(); };
    });
    root.querySelectorAll('#biz-type-switcher .demo-role-btn').forEach(function (btn) {
      btn.onclick = function () {
        _formBizType = btn.getAttribute('data-btype') || 'scrap';
        if (editRec) _editingRecordId = null;
        renderView();
      };
    });
    var btnToggle = root.querySelector('#btn-toggle-form');
    if (btnToggle) btnToggle.onclick = function () { _formCollapsed = !_formCollapsed; renderView(); };
    var btnCancelEdit = root.querySelector('#btn-cancel-edit');
    if (btnCancelEdit) btnCancelEdit.onclick = function () { _editingRecordId = null; renderView(); };
    var btnImp = root.querySelector('#btn-import-legacy');
    if (btnImp) btnImp.onclick = triggerLegacyImport;
    var linkZones = root.querySelector('#link-manage-zones');
    if (linkZones) linkZones.onclick = function () { JinPan.App.switchTab('admin', 'zones'); };

    var fWeight = root.querySelector('#rec-weight');
    var fUnit = root.querySelector('#rec-unit');
    var fKgHint = root.querySelector('#rec-kg-hint');
    var fStrat = root.querySelector('#rec-strategy');
    var fGrade = root.querySelector('#rec-grade');
    var fGradeLbl = root.querySelector('#rec-grade-label');
    var fPrice = root.querySelector('#rec-unit-price');
    var fPriceLbl = root.querySelector('#rec-price-label');
    var fAmt = root.querySelector('#rec-amount');
    var fTier = root.querySelector('#rec-tier');
    var fZone = root.querySelector('#rec-zone');
    var fClient = root.querySelector('#rec-client');
    var fPhone = root.querySelector('#rec-phone');
    var fSnap = root.querySelector('#rec-strategy-snap');
    var _currentSnap = editRec ? (editRec.strategy_snapshot || '') : '';

    function updateKgHint() {
      var unit = fUnit.value;
      if (fPriceLbl) fPriceLbl.textContent = '单价 (' + U.unitPriceLabel(unit) + ')';
      var qty = U.calcQtyForAmount(fWeight.value, unit);
      if (U.isWeightUnit(unit)) {
        var kg = U.toKg(fWeight.value, unit);
        fKgHint.textContent = kg > 0 ? ('= ' + U.fmtPrice(kg, 3) + ' kg') : '';
      } else {
        fKgHint.textContent = qty > 0 ? (qty + ' ' + unit) : '';
      }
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
        fSnap.textContent = isInvForm ? '提示：填写料号/封装/仓位与数量，入库后支持按批出库扣减库存！' : '当前为直接议价模式，单价与总金额双向自动联动。';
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
        ? '含量/比例 (直接打折公式无需填写)'
        : ('含金属量 / 比例 (' + (st.grade_unit === 'pct' ? '%' : 'g/kg') + ')');
      var mySeq = ++_stratCalcSeq;
      if (_stratCalcTimer) clearTimeout(_stratCalcTimer);
      var run = function () {
        Api.calculateStrategy(st, fGrade.value, U.toKg(fWeight.value, fUnit.value) || 1, fTier.value).then(function (res) {
          if (mySeq !== _stratCalcSeq) return;
          var upKg = U.num(res.unit_price_per_kg, 0);
          var dispPrice = (fUnit.value === 'jin' || fUnit.value === '斤') ? U.round2(upKg / 2) : upKg;
          fPrice.value = dispPrice.toFixed(2);
          _currentSnap = res.snapshot || '';
          fSnap.innerHTML = '⚡ 公式实时联动：<b>' + U.escHtml(_currentSnap) + '</b> → 建议单价 <b>' + U.fmtMoney(dispPrice) + '/' + U.unitShortLabel(fUnit.value) + '</b>';
          recalcFromPrice();
        }).catch(function () {});
      };
      if (st.redacted || st.cost_hidden) {
        fSnap.textContent = '⏳ 正在测算公司核定报价...';
        _stratCalcTimer = setTimeout(run, 160);
      } else {
        run();
      }
    }

    fWeight.oninput = recalcFromPrice;
    fUnit.onchange = function () { if (fStrat.value) applyStrategyCalc(false); else recalcFromPrice(); };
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

    bindCommonFiltersAndRowActions(root, allVisible);
  }

  function bindCommonFiltersAndRowActions(root, allVisible) {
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
    if (!State.isProMode() && JinPan.App && JinPan.App.toggleUiMode) {
      JinPan.App.toggleUiMode('pro', true);
    }
    _editingRecordId = null;
    _formCollapsed = false;
    _formBizType = 'scrap';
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
      global.scrollTo({ top: 0, behavior: 'smooth' });
      U.toast('已将行情报价带入收货开单表单', 'success');
    }, 80);
  }

  JinPan.Receiving = {
    renderView: renderView,
    prefillFromEstimator: prefillFromEstimator,
    triggerLegacyImport: triggerLegacyImport
  };
})(window);
