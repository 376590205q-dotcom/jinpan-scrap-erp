/* ==========================================================================
   金算盘 Pro — Finance: Customer Debts, Statements & Payment Ledger
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Bridge = JinPan.Bridge;

  var _subTab = 'debts'; // 'debts' | 'ledger'
  var _expandedClient = null;
  var _ledgerFilter = { direction: 'ALL', method: 'ALL', q: '' };
  var _settling = false;

  function showStatementPreviewModal(clientSummary) {
    var bucket = State.getTenantBucket();
    var dataUrl = JinPan.Canvas.renderStatementPng(clientSummary, clientSummary.orders, bucket.tenant);
    var fileName = U.sanitizeFileName('往来对账单_' + clientSummary.client_name + '_' + U.todayStr()) + '.png';

    U.openModal({
      title: '客户往来对账单（高清 PNG）',
      bodyHtml:
        '<div class="text-center">' +
          '<img src="' + dataUrl + '" alt="客户对账单" class="receipt-preview-img">' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="btn-st-close">关闭</button>' +
        '<button class="btn btn-info" id="btn-st-save">' + U.icon('download', 14) + ' 保存高清图片</button>' +
        '<button class="btn btn-success" id="btn-st-share">' + U.icon('share', 14) + ' 微信转发客户对账</button>',
      onMount: function (root) {
        root.querySelector('#btn-st-close').onclick = U.closeModal;
        root.querySelector('#btn-st-save').onclick = function () { Bridge.saveImageToGallery(dataUrl, fileName); };
        root.querySelector('#btn-st-share').onclick = function () { Bridge.shareImage(dataUrl, fileName); };
      }
    });
  }

  function showNewPaymentModal(presetDirection, presetClient) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    if (!State.getPerms().can_record_payment) {
      U.toast('当前账号无登记收付款权限', 'warn');
      return;
    }
    var stores = State.getActiveStores();
    var u = State.getCurrentUser();
    var boss = State.isBoss();
    var unpaidOrders = State.getVisibleRecords().filter(function (r) {
      return r.debt_amount > 0 && (!presetClient || r.client_name === presetClient);
    });

    var dir = presetDirection || 'receivable_in';
    var orderOpts = '<option value="">— 不绑定具体单据 —</option>' + unpaidOrders.map(function (r) {
      return '<option value="' + r.id + '">' + r.id + ' · ' + U.escHtml(r.client_name) + ' · ' + U.escHtml(r.item_name) + ' (欠 ' + U.fmtMoney(r.debt_amount) + ')</option>';
    }).join('');

    U.openModal({
      title: dir === 'receivable_in' ? '新增出货回款记录' : '登记收货付款 / 结款',
      bodyHtml:
        '<div class="form-grid-2">' +
          '<div class="field">' +
            '<label>资金方向 *</label>' +
            '<select id="np-dir">' +
              '<option value="payable_out" ' + (dir === 'payable_out' ? 'selected' : '') + '>收货付款（给客户打款/抵减欠款）</option>' +
              '<option value="receivable_in" ' + (dir === 'receivable_in' ? 'selected' : '') + '>出货回款（下游冶炼厂/买家回款）</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label>所属门店</label>' +
            '<select id="np-store" ' + (!boss ? 'disabled' : '') + '>' +
              stores.map(function (s) { return '<option value="' + s.id + '" ' + (s.id === u.store_id ? 'selected' : '') + '>' + U.escHtml(s.name) + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
          '<div class="field form-span-full" id="np-rec-wrap">' +
            '<label>关联欠款收货单（选择后自动抵减单据欠款）</label>' +
            '<select id="np-record">' + orderOpts + '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label>往来方 / 客户或冶炼厂名称 *</label>' +
            '<input type="text" id="np-client" value="' + U.escHtml(presetClient || '') + '" placeholder="如：赣州精炼厂 / 林老板">' +
          '</div>' +
          '<div class="field">' +
            '<label>金额 (元) *</label>' +
            '<input type="number" step="0.01" id="np-amount" placeholder="0.00">' +
          '</div>' +
          '<div class="field">' +
            '<label>结算方式</label>' +
            '<select id="np-method">' +
              '<option value="银行卡">银行卡</option>' +
              '<option value="微信转账">微信转账</option>' +
              '<option value="支付宝">支付宝</option>' +
              '<option value="现金">现金</option>' +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label>日期</label>' +
            '<input type="date" id="np-date" value="' + U.todayStr() + '">' +
          '</div>' +
          '<div class="field form-span-full">' +
            '<label>备注</label>' +
            '<input type="text" id="np-notes" placeholder="如：12月分金料批次冶炼回款 / 尾款结清">' +
          '</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="np-cancel">取消</button>' +
        '<button class="btn btn-gold" id="np-save">' + U.icon('check', 15) + ' 确认记账</button>',
      onMount: function (root) {
        var selDir = root.querySelector('#np-dir');
        var recWrap = root.querySelector('#np-rec-wrap');
        var selRec = root.querySelector('#np-record');
        var inpClient = root.querySelector('#np-client');
        var inpAmt = root.querySelector('#np-amount');

        function toggleRec() {
          recWrap.classList.toggle('hidden', selDir.value === 'receivable_in');
        }
        selDir.onchange = toggleRec;
        toggleRec();

        selRec.onchange = function () {
          var found = unpaidOrders.find(function (r) { return r.id === selRec.value; });
          if (found) {
            inpClient.value = found.client_name;
            inpAmt.value = U.round2(found.debt_amount).toFixed(2);
          }
        };

        root.querySelector('#np-cancel').onclick = U.closeModal;
        var npBtn = root.querySelector('#np-save');
        npBtn.onclick = function () {
          if (npBtn.disabled) return;
          var amt = U.num(inpAmt.value, 0);
          var cname = inpClient.value.trim();
          if (!cname || amt <= 0) { U.toast('请填写往来方名称和大于 0 的金额', 'warn'); return; }
          var d = selDir.value;
          npBtn.disabled = true;
          Api.addPayment({
            store_id: boss ? root.querySelector('#np-store').value : u.store_id,
            record_id: d === 'payable_out' ? selRec.value : '',
            client_name: cname,
            direction: d,
            pay_type: d === 'receivable_in' ? 'collection' : 'installment',
            amount: amt,
            pay_method: root.querySelector('#np-method').value,
            pay_date: root.querySelector('#np-date').value || U.todayStr(),
            notes: root.querySelector('#np-notes').value.trim()
          }).then(function () {
            U.closeModal();
            U.toast('资金流水已入账', 'success');
            renderView();
          }).catch(function (e) {
            npBtn.disabled = false;
            U.toast(e.message || '记账失败', 'error');
          });
        };
      }
    });
  }

  function settleAllForClient(clientSummary) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    if (!State.getPerms().can_record_payment) {
      U.toast('无登记付款权限', 'warn');
      return;
    }
    var unpaid = clientSummary.orders.filter(function (o) { return o.debt_amount > 0; });
    if (!unpaid.length) return;
    U.confirmAction({
      title: '确认一键结清全部欠款',
      message: '系统将为该客户所有未结清收货单自动补齐尾款记录，请核对：',
      details: [
        { label: '往来客户', value: clientSummary.client_name },
        { label: '待结笔数', value: unpaid.length + ' 笔' },
        { label: '本次结清总金额', value: U.fmtMoney(clientSummary.total_debt), cls: 'num up' },
        { label: '默认结算方式', value: '微信转账（可在流水撤销）' }
      ],
      confirmText: '确认一键结清',
      success: true,
      onConfirm: function () {
        if (_settling) return;
        _settling = true;
        var chain = Promise.resolve();
        unpaid.forEach(function (o) {
          chain = chain.then(function () {
            return Api.addPayment({
              store_id: o.store_id,
              record_id: o.id,
              client_name: o.client_name,
              direction: 'payable_out',
              pay_type: 'full',
              amount: o.debt_amount,
              pay_method: '微信转账',
              pay_date: U.todayStr(),
              notes: '客户欠款汇总一键全额结清'
            });
          });
        });
        chain.then(function () {
          U.toast('已结清 ' + clientSummary.client_name + ' 全部欠款（' + U.fmtMoney(clientSummary.total_debt) + '）', 'success');
          renderView();
        }).catch(function (e) { U.toast(e.message || '结清失败', 'error'); })
          .then(function () { _settling = false; });
      }
    });
  }

  function renderView() {
    var root = document.getElementById('view-finance');
    if (!root) return;
    var records = State.getVisibleRecords();
    var payments = State.getVisiblePayments();
    var debts = State.getCustomerDebtSummaries();
    var storeMap = State.getStoreMap();
    var boss = State.isBoss();
    var perms = State.getPerms();

    var totalPayable = records.reduce(function (a, r) { return a + U.num(r.amount, 0); }, 0);
    var totalPaid = records.reduce(function (a, r) { return a + U.num(r.paid_amount, 0); }, 0);
    var totalDebt = records.reduce(function (a, r) { return a + U.num(r.debt_amount, 0); }, 0);
    var totalCollection = payments.filter(function (p) { return p.direction === 'receivable_in'; })
      .reduce(function (a, p) { return a + U.num(p.amount, 0); }, 0);
    var netCashFlow = totalCollection - totalPaid;

    var kpiHtml =
      '<div class="kpi-grid">' +
        '<div class="kpi-card" style="--kpi-accent:#0F1E36;"><div class="kpi-label">应付总货款</div><div class="kpi-value">' + U.fmtMoney(totalPayable) + '</div><div class="kpi-sub">共 ' + records.length + ' 笔收货单</div></div>' +
        '<div class="kpi-card" style="--kpi-accent:#059669;"><div class="kpi-label">已付总货款</div><div class="kpi-value" style="color:#047857;">' + U.fmtMoney(totalPaid) + '</div><div class="kpi-sub">结清率 ' + (totalPayable > 0 ? ((totalPaid / totalPayable) * 100).toFixed(1) : '0.0') + '%</div></div>' +
        '<div class="kpi-card" style="--kpi-accent:#DC2626;"><div class="kpi-label">未结欠款余额</div><div class="kpi-value up">' + U.fmtMoney(totalDebt) + '</div><div class="kpi-sub">' + debts.filter(function (d) { return d.total_debt > 0; }).length + ' 位客户待结款</div></div>' +
        '<div class="kpi-card" style="--kpi-accent:#2563EB;"><div class="kpi-label">出货已回款</div><div class="kpi-value" style="color:#1D4ED8;">' + U.fmtMoney(totalCollection) + '</div><div class="kpi-sub">下游冶炼/出货回笼</div></div>' +
        '<div class="kpi-card" style="--kpi-accent:#D4A648;"><div class="kpi-label">净资金流 (回款-付款)</div><div class="kpi-value" style="color:' + (netCashFlow >= 0 ? '#047857' : '#DC2626') + ';">' + (netCashFlow >= 0 ? '+' : '') + U.fmtMoney(netCashFlow) + '</div><div class="kpi-sub">实时门店资金敞口</div></div>' +
      '</div>';

    var bodyHtml = '';
    if (_subTab === 'debts') {
      var debtItemsHtml = debts.map(function (c) {
        var isExp = _expandedClient === c.client_name;
        var detailRows = isExp ? (
          '<div style="background:#F8FAFC;padding:10px 12px;border-top:1px solid #E2E8F0;">' +
            '<div class="table-wrap"><table class="data-table">' +
              '<thead><tr><th>日期/单号</th><th>货品/货区</th><th class="text-right">货款</th><th class="text-right">已付</th><th class="text-right">待结欠款</th><th>账期/状态</th><th>操作</th></tr></thead>' +
              '<tbody>' +
                c.orders.map(function (o) {
                  var isOver = o.debt_amount > 0 && o.due_date && o.due_date < U.todayStr();
                  return '<tr>' +
                    '<td class="num">' + o.receive_date + '<div style="font-size:11px;color:#64748B;">' + o.id + '</div></td>' +
                    '<td><b>' + U.escHtml(o.item_name) + '</b> <span class="badge badge-gray">' + U.escHtml(o.zone) + '</span></td>' +
                    '<td class="num text-right">' + U.fmtMoney(o.amount) + '</td>' +
                    '<td class="num text-right" style="color:#047857;">' + U.fmtMoney(o.paid_amount) + '</td>' +
                    '<td class="num text-right ' + (o.debt_amount > 0 ? 'up text-bold' : '') + '">' + U.fmtMoney(o.debt_amount) + '</td>' +
                    '<td>' + (isOver ? '<span class="badge badge-red">逾期 ' + o.due_date + '</span>' : ('<span class="badge badge-gray">' + U.escHtml(o.settle_status) + '</span>')) + '</td>' +
                    '<td>' + (o.debt_amount > 0 && perms.can_record_payment ? ('<button class="btn btn-xs btn-soft-success act-order-pay" data-rec="' + o.id + '">分笔付款</button>') : '<span class="text-muted">—</span>') + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table></div>' +
          '</div>'
        ) : '';

        return (
          '<div class="card" style="margin-bottom:10px;">' +
            '<div class="card-body" style="padding:12px 15px;">' +
              '<div class="flex-between">' +
                '<div style="cursor:pointer;" class="act-toggle-client" data-client="' + U.escHtml(c.client_name) + '">' +
                  '<div style="font-size:15px;font-weight:800;color:#0F1E36;">' +
                    (isExp ? '▾ ' : '▸ ') + U.escHtml(c.client_name) +
                    (c.client_tier === 'vip' ? ' <span class="badge badge-gold">VIP</span>' : '') +
                    (c.overdue_count > 0 ? (' <span class="badge badge-red">逾期 ' + c.overdue_count + ' 笔</span>') : '') +
                  '</div>' +
                  '<div class="text-muted num" style="font-size:12px;margin-top:3px;">' +
                    '交易 ' + c.count + ' 笔 · 应付 ' + U.fmtMoney(c.total_amount) + ' · 已付 <b style="color:#047857;">' + U.fmtMoney(c.total_paid) + '</b>' +
                    (c.client_phone ? (' · 电话 ' + U.escHtml(c.client_phone)) : '') +
                  '</div>' +
                '</div>' +
                '<div class="flex-row">' +
                  '<div class="text-right" style="margin-right:6px;">' +
                    '<div style="font-size:11px;color:#64748B;">待结欠款</div>' +
                    '<div class="num ' + (c.total_debt > 0 ? 'up' : 'down') + '" style="font-size:17px;font-weight:800;">' + U.fmtMoney(c.total_debt) + '</div>' +
                  '</div>' +
                  '<button class="btn btn-xs btn-soft-gold act-client-stmt" data-client="' + U.escHtml(c.client_name) + '">对账单</button>' +
                  (c.total_debt > 0 && perms.can_record_payment ? ('<button class="btn btn-xs btn-soft-info act-client-pay" data-client="' + U.escHtml(c.client_name) + '">付款</button>') : '') +
                  (c.total_debt > 0 && perms.can_record_payment ? ('<button class="btn btn-xs btn-success act-client-settle" data-client="' + U.escHtml(c.client_name) + '">一键结清</button>') : '') +
                '</div>' +
              '</div>' +
            '</div>' +
            detailRows +
          '</div>'
        );
      }).join('');

      bodyHtml = debtItemsHtml || '<div class="card"><div class="card-body text-center text-muted">暂无往来客户数据</div></div>';
    } else {
      var filteredPays = payments.filter(function (p) {
        if (_ledgerFilter.direction !== 'ALL' && p.direction !== _ledgerFilter.direction) return false;
        if (_ledgerFilter.method !== 'ALL' && p.pay_method !== _ledgerFilter.method) return false;
        if (_ledgerFilter.q) {
          var kw = _ledgerFilter.q.toLowerCase();
          var blob = [p.id, p.client_name, p.record_id, p.notes, p.operator_name].join(' ').toLowerCase();
          if (blob.indexOf(kw) === -1) return false;
        }
        return true;
      });

      var payRows = filteredPays.map(function (p) {
        var isIn = p.direction === 'receivable_in';
        var stName = (storeMap[p.store_id] && storeMap[p.store_id].name) || '—';
        return '<tr>' +
          '<td class="num">' + p.pay_date + '<div style="font-size:11px;color:#64748B;">' + p.id + '</div></td>' +
          '<td><span class="badge ' + (isIn ? 'badge-blue' : 'badge-amber') + '">' + (isIn ? '出货回款' : '收货付款') + '</span></td>' +
          '<td><b>' + U.escHtml(p.client_name) + '</b><div style="font-size:11px;color:#64748B;">' + (p.record_id ? ('关联单 ' + p.record_id) : '独立流水') + '</div></td>' +
          '<td class="num text-right ' + (isIn ? 'up' : 'down') + '" style="font-weight:800;">' + (isIn ? '+' : '-') + U.fmtMoney(p.amount) + '</td>' +
          '<td><span class="badge badge-gray">' + U.escHtml(p.pay_method) + '</span></td>' +
          '<td>' + U.escHtml(stName) + ' · ' + U.escHtml(p.operator_name || '') + '</td>' +
          '<td style="font-size:12px;color:#475569;">' + U.escHtml(p.notes || '—') + '</td>' +
          '<td>' + (boss ? ('<button class="btn btn-xs btn-soft-danger act-del-pay" data-id="' + p.id + '">撤销回滚</button>') : '<span class="text-muted">—</span>') + '</td>' +
        '</tr>';
      }).join('');

      var payCards = filteredPays.map(function (p) {
        var isIn = p.direction === 'receivable_in';
        return '<div class="record-card">' +
          '<div class="record-card-head">' +
            '<div><div class="record-card-title">' + U.escHtml(p.client_name) + '</div><div class="record-card-id">' + p.pay_date + ' · ' + p.id + '</div></div>' +
            '<span class="badge ' + (isIn ? 'badge-blue' : 'badge-amber') + '">' + (isIn ? '出货回款' : '收货付款') + '</span>' +
          '</div>' +
          '<div class="flex-between">' +
            '<div class="num ' + (isIn ? 'up' : 'down') + '" style="font-size:18px;font-weight:800;">' + (isIn ? '+' : '-') + U.fmtMoney(p.amount) + '</div>' +
            '<div class="text-muted" style="font-size:12px;">' + U.escHtml(p.pay_method) + ' · ' + U.escHtml(p.operator_name || '') + '</div>' +
          '</div>' +
          (p.notes ? ('<div style="font-size:12px;color:#475569;margin-top:5px;">' + U.escHtml(p.notes) + '</div>') : '') +
          (boss ? ('<div class="record-card-actions"><button class="btn btn-xs btn-soft-danger act-del-pay" data-id="' + p.id + '">撤销流水并回滚欠款</button></div>') : '') +
        '</div>';
      }).join('');

      bodyHtml =
        '<div class="card">' +
          '<div class="filter-bar">' +
            '<input type="text" class="search-input" id="pay-flt-q" placeholder="搜索客户 / 单号 / 备注..." value="' + U.escHtml(_ledgerFilter.q) + '">' +
            '<select id="pay-flt-dir">' +
              '<option value="ALL">全部资金方向</option>' +
              '<option value="payable_out" ' + (_ledgerFilter.direction === 'payable_out' ? 'selected' : '') + '>收货付款</option>' +
              '<option value="receivable_in" ' + (_ledgerFilter.direction === 'receivable_in' ? 'selected' : '') + '>出货回款</option>' +
            '</select>' +
            '<select id="pay-flt-method">' +
              '<option value="ALL">全部支付方式</option>' +
              '<option value="微信转账" ' + (_ledgerFilter.method === '微信转账' ? 'selected' : '') + '>微信转账</option>' +
              '<option value="银行卡" ' + (_ledgerFilter.method === '银行卡' ? 'selected' : '') + '>银行卡</option>' +
              '<option value="支付宝" ' + (_ledgerFilter.method === '支付宝' ? 'selected' : '') + '>支付宝</option>' +
              '<option value="现金" ' + (_ledgerFilter.method === '现金' ? 'selected' : '') + '>现金</option>' +
            '</select>' +
          '</div>' +
          '<div class="table-wrap desktop-table-only"><table class="data-table pay-ledger-table">' +
            '<thead><tr><th>日期 / 流水号</th><th>方向</th><th>往来方 / 关联单</th><th class="text-right">金额</th><th>方式</th><th>门店 / 经手</th><th>备注</th><th>操作</th></tr></thead>' +
            '<tbody>' + (payRows || '<tr><td colspan="8" class="text-center text-muted" style="padding:24px;">暂无资金流水</td></tr>') + '</tbody>' +
          '</table></div>' +
          '<div class="mobile-cards" style="padding:10px;">' + (payCards || '<div class="text-center text-muted" style="padding:20px;">暂无资金流水</div>') + '</div>' +
        '</div>';
    }

    root.innerHTML =
      kpiHtml +
      '<div class="flex-between mb-12">' +
        '<div class="sub-tabs" style="margin-bottom:0;">' +
          '<button class="sub-tab ' + (_subTab === 'debts' ? 'active' : '') + '" data-sub="debts">' + U.icon('users', 14) + ' 客户欠款汇总 (' + debts.length + ')</button>' +
          '<button class="sub-tab ' + (_subTab === 'ledger' ? 'active' : '') + '" data-sub="ledger">' + U.icon('receipt', 14) + ' 收付款流水 (' + payments.length + ')</button>' +
        '</div>' +
        '<div class="flex-row">' +
          (perms.can_record_payment ? '<button class="btn btn-sm btn-soft-success" id="btn-add-payout">' + U.icon('wallet', 14) + ' 登记收货付款</button>' : '') +
          (perms.can_record_payment ? '<button class="btn btn-sm btn-gold" id="btn-add-collection">' + U.icon('plus', 14) + ' 新增出货回款</button>' : '') +
        '</div>' +
      '</div>' +
      bodyHtml;

    // Bind Subtabs & Top buttons
    root.querySelectorAll('.sub-tab').forEach(function (b) {
      b.onclick = function () { _subTab = b.getAttribute('data-sub'); renderView(); };
    });
    var btnOut = root.querySelector('#btn-add-payout');
    if (btnOut) btnOut.onclick = function () { showNewPaymentModal('payable_out', ''); };
    var btnIn = root.querySelector('#btn-add-collection');
    if (btnIn) btnIn.onclick = function () { showNewPaymentModal('receivable_in', ''); };

    // Bind Customer Debt Actions
    root.querySelectorAll('.act-toggle-client').forEach(function (el) {
      el.onclick = function () {
        var c = el.getAttribute('data-client');
        _expandedClient = (_expandedClient === c) ? null : c;
        renderView();
      };
    });
    root.querySelectorAll('.act-client-stmt').forEach(function (b) {
      b.onclick = function () {
        var c = debts.find(function (x) { return x.client_name === b.getAttribute('data-client'); });
        if (c) showStatementPreviewModal(c);
      };
    });
    root.querySelectorAll('.act-client-pay').forEach(function (b) {
      b.onclick = function () { showNewPaymentModal('payable_out', b.getAttribute('data-client')); };
    });
    root.querySelectorAll('.act-client-settle').forEach(function (b) {
      b.onclick = function () {
        var c = debts.find(function (x) { return x.client_name === b.getAttribute('data-client'); });
        if (c) settleAllForClient(c);
      };
    });
    root.querySelectorAll('.act-order-pay').forEach(function (b) {
      b.onclick = function () {
        var rec = records.find(function (r) { return r.id === b.getAttribute('data-rec'); });
        if (rec && JinPan.Receiving) {
          JinPan.Receiving.showQuickPaymentModal(rec);
        }
      };
    });

    // Bind Ledger filters (preserving search focus) & revoke
    var pq = root.querySelector('#pay-flt-q');
    if (pq) {
      pq.oninput = function () {
        var pos = pq.selectionStart;
        _ledgerFilter.q = pq.value;
        renderView();
        var np = root.querySelector('#pay-flt-q');
        if (np) { np.focus(); try { np.setSelectionRange(pos, pos); } catch (e) {} }
      };
    }
    var pd = root.querySelector('#pay-flt-dir');
    if (pd) pd.onchange = function () { _ledgerFilter.direction = pd.value; renderView(); };
    var pm = root.querySelector('#pay-flt-method');
    if (pm) pm.onchange = function () { _ledgerFilter.method = pm.value; renderView(); };

    root.querySelectorAll('.act-del-pay').forEach(function (b) {
      b.onclick = function () {
        if (State.isLicenseLocked()) {
          if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          return;
        }
        var id = b.getAttribute('data-id');
        var pay = payments.find(function (x) { return x.id === id; });
        U.confirmAction({
          title: '确认撤销资金流水',
          message: '撤销后，关联收货单的已付金额与待结欠款将自动回滚，请核对：',
          details: pay ? [
            { label: '往来客户', value: pay.client_name || '散客' },
            { label: '流水金额', value: U.fmtMoney(pay.amount), cls: 'num up' },
            { label: '支付方式', value: pay.pay_method || '—' },
            { label: '日期 / 流水号', value: (pay.pay_date || '') + ' · ' + pay.id }
          ] : [{ label: '流水号', value: id }],
          confirmText: '确认撤销回滚',
          danger: true,
          onConfirm: function () {
            Api.deletePayment(id).then(function () {
              U.toast('流水已撤销，欠款已自动回滚', 'success');
              renderView();
            }).catch(function (e) { U.toast(e.message, 'error'); });
          }
        });
      };
    });
  }

  JinPan.Finance = {
    renderView: renderView
  };
})(window);
