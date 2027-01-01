/* ==========================================================================
   金算盘 Pro v4.0 — Commercial Receiving Workbench + Slide-Over POS Drawer
   - Serene Executive Workbench (3 KPIs + Filter Toolbar + Airy Table / Cards)
   - Dedicated Slide-Over POS Cashier Drawer (Simple 5-sec mode & Pro mode)
   - Photo Attachment (compressed JPEG), Quick-Pick Item Chips, 斤/公斤/颗/盘/一口价
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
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
      if (_filters.stock_status === 'IN_STOCK_ANY') {
        if (!U.getStockStats(r).inStock) return false;
      } else if (_filters.stock_status === 'OUTBOUND_ANY') {
        if (!U.getStockStats(r).hasOutbound) return false;
      } else if (_filters.stock_status !== 'ALL' && r.stock_status !== _filters.stock_status) {
        return false;
      }
      if (_filters.settle_status === 'UNPAID_ANY') {
        if (U.num(r.debt_amount, 0) <= 0) return false;
      } else if (_filters.settle_status !== 'ALL' && r.settle_status !== _filters.settle_status) {
        return false;
      }
      if (_filters.date_from && r.receive_date < _filters.date_from) return false;
      if (_filters.date_to && r.receive_date > _filters.date_to) return false;
      if (_filters.q) {
        var kw = _filters.q.toLowerCase();
        var logText = Array.isArray(r.outbound_logs)
          ? r.outbound_logs.map(function (lg) { return [lg.buyer, lg.notes, lg.date, lg.operator].join(' '); }).join(' ')
          : '';
        var blob = [
          r.id, r.item_name, r.part_number, r.brand, r.package_type, r.date_code,
          r.condition_grade, r.warehouse_bin, r.client_name, r.client_phone,
          r.notes, r.zone, r.salesperson_name, logText
        ].join(' ').toLowerCase();
        if (blob.indexOf(kw) === -1) return false;
      }
      return true;
    });
  }

  /* ---------- Photo Lightbox Modal ---------- */
  function showPhotoLightbox(rec) {
    var safeSrc = rec ? U.safePhotoUrl(rec.photo_data) : '';
    if (!safeSrc) return;
    U.openModal({
      title: '货品拍照留底 — ' + rec.item_name,
      bodyHtml:
        '<div class="text-center">' +
          '<img src="' + U.escHtml(safeSrc) + '" alt="货品照片" style="max-width:100%;max-height:70vh;border-radius:10px;border:1px solid #E2E8F0;">' +
          '<div class="text-muted mt-8" style="font-size:12.5px;">单号 ' + U.escHtml(rec.id) + ' · ' + U.escHtml(rec.receive_date) + ' · ' + U.escHtml(rec.client_name || '散客') + '</div>' +
        '</div>',
      footerHtml: '<button class="btn btn-primary" id="btn-photo-close">关闭</button>',
      onMount: function (root) { root.querySelector('#btn-photo-close').onclick = U.closeModal; }
    });
  }

  /* ---------- Partial Outbound Modal (with Ratio Quick-Picks & Live Remaining Preview) ---------- */
  function showPartialOutboundModal(rec) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    var st = U.getStockStats(rec);
    var dispUnit = st.dispUnit;
    var totalQty = st.totalQty;
    var curRem = st.remainingQty;
    if (curRem <= 0.0001) {
      U.toast('该单据剩余库存为 0（已全部出货）', 'info');
      return;
    }
    var isCountUnit = !U.isWeightUnit(rec.weight_unit);
    var fmtQuickVal = function (v) {
      if (isCountUnit) return Math.max(1, Math.floor(v));
      return U.round2(v);
    };
    var halfVal = fmtQuickVal(curRem / 2);
    var qtrVal = fmtQuickVal(curRem / 4);
    var quickBtnsHtml = '<div class="ob-quick-picks">' +
      '<button type="button" class="ob-qbtn" data-val="' + curRem + '">全部出完 (' + U.fmtQty(curRem) + ' ' + U.escHtml(dispUnit) + ')</button>' +
      (halfVal > 0 && halfVal < curRem ? '<button type="button" class="ob-qbtn" data-val="' + halfVal + '">出一半 (' + U.fmtQty(halfVal) + ')</button>' : '') +
      (qtrVal > 0 && qtrVal < halfVal ? '<button type="button" class="ob-qbtn" data-val="' + qtrVal + '">出 1/4 (' + U.fmtQty(qtrVal) + ')</button>' : '') +
    '</div>';

    U.openModal({
      title: '分批出库登记 — ' + rec.item_name,
      preventBackdropClose: true,
      bodyHtml:
        '<div class="ob-summary-strip">' +
          '<div class="ob-stat"><span>原入库总量</span><b class="num">' + U.fmtQty(totalQty) + ' ' + U.escHtml(dispUnit) + '</b></div>' +
          '<div class="ob-stat"><span>累计已出库</span><b class="num" style="color:#1D4ED8;">' + U.fmtQty(st.shippedQty) + ' ' + U.escHtml(dispUnit) + '</b></div>' +
          '<div class="ob-stat"><span>当前在库剩余</span><b class="num" style="color:#D97706;">' + U.fmtQty(curRem) + ' ' + U.escHtml(dispUnit) + '</b></div>' +
        '</div>' +
        (rec.part_number ? ('<div style="font-size:12px;color:#0F766E;font-weight:600;margin-bottom:10px;">型号/料号：' + U.escHtml(rec.part_number) + (rec.warehouse_bin ? (' · 仓位 ' + U.escHtml(rec.warehouse_bin)) : '') + '</div>') : '') +
        '<div class="form-grid-2">' +
          '<div class="field form-span-full">' +
            '<label>本次出库数量 (' + U.escHtml(dispUnit) + ') *</label>' +
            '<input type="number" step="' + (isCountUnit ? '1' : '0.001') + '" id="ob-qty" value="' + curRem + '" max="' + curRem + '" min="0" placeholder="输入本次卖出/出库数量">' +
            quickBtnsHtml +
            '<div class="ob-live-preview" id="ob-live-preview"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label>本次卖出回款金额 (元，选填)</label>' +
            '<input type="number" step="0.01" id="ob-sale-amt" placeholder="大于0自动记入回款流水">' +
          '</div>' +
          '<div class="field">' +
            '<label>出库日期</label>' +
            '<input type="date" id="ob-date" value="' + U.todayStr() + '">' +
          '</div>' +
          '<div class="field">' +
            '<label>下游买家 / 去向</label>' +
            '<input type="text" id="ob-buyer" placeholder="如：华强北老陈 / 精炼厂">' +
          '</div>' +
          '<div class="field">' +
            '<label>收款方式</label>' +
            '<select id="ob-method"><option value="微信转账">微信转账</option><option value="银行卡">银行卡</option><option value="现金">现金</option><option value="支付宝">支付宝</option><option value="暂未收款">暂未收款（先出货）</option></select>' +
          '</div>' +
          '<div class="field form-span-full">' +
            '<label>出库备注</label>' +
            '<input type="text" id="ob-notes" placeholder="如：顺丰发出、单号、样品测试等（选填）">' +
          '</div>' +
        '</div>',
      footerHtml:
        '<button type="button" class="btn btn-outline" id="ob-cancel">取消</button>' +
        (st.hasOutbound ? '<button type="button" class="btn btn-outline" id="ob-view-hist">查历史记录 (' + st.logs.length + ')</button>' : '') +
        '<button type="button" class="btn btn-gold" id="ob-ok">' + U.icon('check', 15) + ' 确认出库</button>',
      onMount: function (root) {
        var qtyEl = root.querySelector('#ob-qty');
        var amtEl = root.querySelector('#ob-sale-amt');
        var prevEl = root.querySelector('#ob-live-preview');

        function refreshPreview() {
          var q = U.round3(U.num(qtyEl.value, 0));
          var sale = U.round2(U.num(amtEl.value, 0));
          if (q <= 0) {
            prevEl.className = 'ob-live-preview is-warn';
            prevEl.innerHTML = '请输入大于 0 的出库数量（当前最多可出 <b>' + U.fmtQty(curRem) + ' ' + U.escHtml(dispUnit) + '</b>）';
            return;
          }
          if (q > curRem + 0.0001) {
            prevEl.className = 'ob-live-preview is-err';
            prevEl.innerHTML = '超出在库余量！当前最多仅剩 <b>' + U.fmtQty(curRem) + ' ' + U.escHtml(dispUnit) + '</b>，请核对数量。';
            return;
          }
          var nextShip = U.round3(Math.min(totalQty, st.shippedQty + q));
          var nextRem = U.round3(Math.max(0, totalQty - nextShip));
          var willFinish = nextRem <= 0.0001;
          var batchCost = totalQty > 0 ? U.round2(U.num(rec.amount, 0) * (q / totalQty)) : 0;
          var profitHtml = '';
          if (sale > 0 && batchCost > 0) {
            var diff = U.round2(sale - batchCost);
            profitHtml = ' · 本批参考毛利 <b style="color:' + (diff >= 0 ? '#059669' : '#DC2626') + ';">' + (diff >= 0 ? '+' : '') + U.fmtMoney(diff) + '</b>';
          }
          prevEl.className = 'ob-live-preview ' + (willFinish ? 'is-done' : 'is-ok');
          prevEl.innerHTML =
            '<div>出库后：累计已出 <b class="num">' + U.fmtQty(nextShip) + ' ' + U.escHtml(dispUnit) + '</b> · 剩余在库 <b class="num">' + U.fmtQty(nextRem) + ' ' + U.escHtml(dispUnit) + '</b>（' + (willFinish ? '<b>将标记为已全部出库</b>' : '部分出货') + '）</div>' +
            (batchCost > 0 ? ('<div style="margin-top:3px;font-size:11.5px;color:#475569;">按原单成本折算：本批对应进货成本约 <b class="num">' + U.fmtMoney(batchCost) + '</b>' + profitHtml + '</div>') : '');
        }
        qtyEl.oninput = refreshPreview;
        amtEl.oninput = refreshPreview;
        root.querySelectorAll('.ob-qbtn').forEach(function (b) {
          b.onclick = function () {
            qtyEl.value = b.getAttribute('data-val');
            refreshPreview();
            qtyEl.focus();
          };
        });
        refreshPreview();

        root.querySelector('#ob-cancel').onclick = U.closeModal;
        var btnHist = root.querySelector('#ob-view-hist');
        if (btnHist) {
          btnHist.onclick = function () {
            U.closeModal();
            showOutboundHistoryModal(rec);
          };
        }
        var _obSaving = false;
        var okBtn = root.querySelector('#ob-ok');
        okBtn.onclick = function () {
          if (_obSaving) return;
          var qty = U.round3(U.num(qtyEl.value, 0));
          if (qty <= 0 || qty > curRem + 0.0001) {
            U.toast('出库数量需大于 0 且不超过当前余量 ' + U.fmtQty(curRem) + ' ' + dispUnit, 'warn');
            return;
          }
          _obSaving = true;
          okBtn.disabled = true;
          Api.outboundRecord(rec.id, {
            outbound_qty: qty,
            sale_amount: U.num(amtEl.value, 0),
            buyer_name: root.querySelector('#ob-buyer').value.trim(),
            pay_method: root.querySelector('#ob-method').value,
            outbound_date: (root.querySelector('#ob-date') && root.querySelector('#ob-date').value) || U.todayStr(),
            notes: root.querySelector('#ob-notes').value.trim()
          }).then(function () {
            _obSaving = false;
            U.closeModal();
            var nextRem = U.round3(Math.max(0, curRem - qty));
            U.toast(nextRem <= 0.0001 ? ('已全部出库完成（共 ' + U.fmtQty(totalQty) + ' ' + dispUnit + '）') : ('出库 ' + U.fmtQty(qty) + ' ' + dispUnit + ' 成功 · 当前余 ' + U.fmtQty(nextRem) + ' ' + dispUnit), 'success');
            renderView();
          }).catch(function (e) {
            _obSaving = false;
            okBtn.disabled = false;
            U.toast(e.message || '出库登记失败', 'error');
          });
        };
      }
    });
  }

  /* ---------- Outbound History & Stock Breakdown Modal ---------- */
  function showOutboundHistoryModal(recInput) {
    var allNow = State.getVisibleRecords();
    var rec = allNow.find(function (r) { return r.id === recInput.id; }) || recInput;
    var st = U.getStockStats(rec);
    var u = State.getCurrentUser();
    var boss = State.isBoss();
    var canUndo = boss || (u && rec.salesperson_id === u.id);
    var remVal = st.remainingValue;
    var shippedCost = st.shippedCostValue;

    var finBanner = '';
    if (st.totalSaleAmt > 0) {
      var estProfit = U.round2(st.totalSaleAmt - shippedCost);
      finBanner =
        '<div class="ob-fin-strip">' +
          '<span>已登记出货回款 <b class="num" style="color:#059669;">' + U.fmtMoney(st.totalSaleAmt) + '</b></span>' +
          '<span>已出部分对应进货成本 <b class="num">' + U.fmtMoney(shippedCost) + '</b></span>' +
          '<span>参考毛利 <b class="num" style="color:' + (estProfit >= 0 ? '#059669' : '#DC2626') + ';">' + (estProfit >= 0 ? '+' : '') + U.fmtMoney(estProfit) + '</b></span>' +
        '</div>';
    }

    var logsHtml = '';
    if (!st.logs.length) {
      logsHtml =
        '<div class="ob-empty-log">' +
          (st.isShippedOut
            ? ('该单据共 <b>' + U.fmtQty(st.totalQty) + ' ' + U.escHtml(st.dispUnit) + '</b>，为早期直接标记「已出货」，未记录分批买家明细。')
            : '暂无分批出库记录，点击下方「继续出库」即可按批扣减库存并保留每一笔去向。') +
        '</div>';
    } else {
      logsHtml = '<div class="ob-log-list">' + st.logs.map(function (lg, idx) {
        var batchNo = st.logs.length - idx;
        var sAmt = U.num(lg.sale_amount, 0);
        return '<div class="ob-log-item">' +
          '<div class="ob-log-main">' +
            '<div class="ob-log-top">' +
              '<span class="badge badge-blue">第 ' + batchNo + ' 批</span>' +
              '<strong class="num" style="color:#0F1E36;font-size:14px;">出库 ' + U.fmtQty(lg.qty) + ' ' + U.escHtml(st.dispUnit) + '</strong>' +
              '<span class="num" style="font-size:12px;color:#64748B;">' + U.escHtml(lg.date || '') + '</span>' +
            '</div>' +
            '<div class="ob-log-meta">' +
              '<span>去向/买家：<b>' + U.escHtml(lg.buyer || '未填写') + '</b></span>' +
              (sAmt > 0 ? ('<span>回款：<b class="num" style="color:#059669;">' + U.fmtMoney(sAmt) + '</b>（' + U.escHtml(lg.pay_method || '微信转账') + '）</span>') : '<span style="color:#94A3B8;">未登记回款金额</span>') +
              (lg.operator ? ('<span>经手：' + U.escHtml(lg.operator) + '</span>') : '') +
            '</div>' +
            (lg.notes ? ('<div class="ob-log-note">备注：' + U.escHtml(lg.notes) + '</div>') : '') +
          '</div>' +
          (canUndo ? ('<button type="button" class="btn btn-xs btn-outline act-undo-ob" data-log-id="' + U.escHtml(lg.id) + '" style="color:#DC2626;border-color:#FECACA;flex-shrink:0;">撤销</button>') : '') +
        '</div>';
      }).join('') + '</div>';
    }

    U.openModal({
      title: '出库历史明细 — ' + rec.item_name,
      bodyHtml:
        '<div style="font-size:12px;color:#64748B;margin-bottom:10px;">单号 ' + U.escHtml(rec.id) + ' · 入库日期 ' + U.escHtml(rec.receive_date) + (rec.part_number ? (' · 料号 ' + U.escHtml(rec.part_number)) : '') + ' · 卖货方 ' + U.escHtml(rec.client_name || '散客') + '</div>' +
        '<div class="ob-summary-strip">' +
          '<div class="ob-stat"><span>原入库总量</span><b class="num">' + U.fmtQty(st.totalQty) + ' ' + U.escHtml(st.dispUnit) + '</b><small>原单 ' + U.fmtMoney(rec.amount) + '</small></div>' +
          '<div class="ob-stat"><span>累计已出库</span><b class="num" style="color:#1D4ED8;">' + U.fmtQty(st.shippedQty) + ' ' + U.escHtml(st.dispUnit) + '</b><small>进度 ' + st.pct + '%</small></div>' +
          '<div class="ob-stat"><span>当前在库剩余</span><b class="num" style="color:' + (st.remainingQty > 0 ? '#D97706' : '#059669') + ';">' + U.fmtQty(st.remainingQty) + ' ' + U.escHtml(st.dispUnit) + '</b><small>剩余估值 ' + U.fmtMoney(remVal) + '</small></div>' +
        '</div>' +
        '<div class="ob-prog-track"><div class="ob-prog-fill ' + (st.isShippedOut ? 'is-done' : '') + '" style="width:' + st.pct + '%;"></div></div>' +
        finBanner +
        '<div style="font-size:12.5px;font-weight:700;color:#0F1E36;margin:12px 0 8px;">分批出库流水（共 ' + st.logs.length + ' 笔）</div>' +
        logsHtml,
      footerHtml:
        '<button type="button" class="btn btn-outline" id="obh-close">关闭</button>' +
        (st.remainingQty > 0.0001 ? ('<button type="button" class="btn btn-gold" id="obh-more">' + U.icon('plus', 14) + ' 继续出库 (余 ' + U.fmtQty(st.remainingQty) + ' ' + U.escHtml(st.dispUnit) + ')</button>') : ''),
      onMount: function (root) {
        root.querySelector('#obh-close').onclick = U.closeModal;
        var btnMore = root.querySelector('#obh-more');
        if (btnMore) {
          btnMore.onclick = function () {
            U.closeModal();
            showPartialOutboundModal(rec);
          };
        }
        root.querySelectorAll('.act-undo-ob').forEach(function (btn) {
          btn.onclick = function () {
            var lid = btn.getAttribute('data-log-id');
            var lg = st.logs.find(function (x) { return x && x.id === lid; });
            if (!lg) return;
            U.confirmAction({
              title: '确认撤销该笔出库记录',
              message: '撤销后将把该批出库数量退回至当前在库余量：',
              details: [
                { label: '货品名称', value: rec.item_name },
                { label: '退回数量', value: U.fmtQty(lg.qty) + ' ' + st.dispUnit, cls: 'num' },
                { label: '买家 / 去向', value: lg.buyer || '未填写' },
                { label: '关联回款', value: U.num(lg.sale_amount, 0) > 0 ? (U.fmtMoney(lg.sale_amount) + '（同步撤销）') : '无' }
              ],
              warnNote: '适用于误填数量或买家取消提货的场景，可随时重新登记出库。',
              confirmText: '确认撤销并退回库存',
              danger: true,
              onConfirm: function () {
                Api.undoOutboundLog(rec.id, lid).then(function () {
                  U.toast('已撤销出库 ' + U.fmtQty(lg.qty) + ' ' + st.dispUnit + '，在库余量已恢复', 'success');
                  U.closeModal();
                  renderView();
                  showOutboundHistoryModal(rec);
                }).catch(function (e) { U.toast(e.message || '撤销失败', 'error'); });
              }
            });
          };
        });
      }
    });
  }

  /* ---------- HD PNG Receipt Preview Modal ---------- */
  function showReceiptPreviewModal(rec) {
    var bucket = State.getTenantBucket();
    var storeMap = State.getStoreMap();
    var storeName = (storeMap[rec.store_id] && storeMap[rec.store_id].name) || '';
    var theme = State.getZoneThemeByName(rec.zone);
    var canToggleFormula = !!(rec.strategy_snapshot && (State.isBoss() || State.getPerms().can_view_cost_strategy));
    var showFormula = false;
    var dataUrl = JinPan.Canvas.renderReceiptPng(rec, bucket.tenant, theme, storeName, { showFormula: false });
    var fileName = U.sanitizeFileName('收货凭证_' + rec.receive_date + '_' + (rec.client_name || '客户') + '_' + rec.id) + '.png';

    U.openModal({
      title: '高清收货入库凭证（可直接发微信）',
      bodyHtml:
        '<div class="text-center">' +
          '<img id="rcpt-preview-img" src="' + dataUrl + '" alt="收货凭证" class="receipt-preview-img">' +
          (canToggleFormula ? (
            '<label class="rcpt-opt-bar"><input type="checkbox" id="rcpt-show-formula"><span>在凭证备注中附带计价公式说明（默认对卖货客户隐藏，防止暴露底价）</span></label>'
          ) : '') +
          '<div class="text-muted mt-8" style="font-size:12px;">抬头与联系电话可在「系统设置」中自定义为您的档口名称</div>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="btn-rcpt-close">关闭</button>' +
        '<button class="btn btn-info" id="btn-rcpt-save">' + U.icon('download', 14) + ' 保存图片</button>' +
        '<button class="btn btn-success" id="btn-rcpt-share">' + U.icon('share', 14) + ' 转发给微信客户</button>',
      onMount: function (root) {
        var imgEl = root.querySelector('#rcpt-preview-img');
        var chkFormula = root.querySelector('#rcpt-show-formula');
        if (chkFormula && imgEl) {
          chkFormula.onchange = function () {
            showFormula = !!chkFormula.checked;
            dataUrl = JinPan.Canvas.renderReceiptPng(rec, bucket.tenant, theme, storeName, { showFormula: showFormula });
            imgEl.src = dataUrl;
          };
        }
        root.querySelector('#btn-rcpt-close').onclick = U.closeModal;
        root.querySelector('#btn-rcpt-save').onclick = function () { Bridge.saveImageToGallery(dataUrl, fileName); };
        root.querySelector('#btn-rcpt-share').onclick = function () { Bridge.shareImage(dataUrl, fileName); };
      }
    });
  }

  /* ---------- Quick Payment Modal ---------- */
  function showQuickPaymentModal(rec) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    if (!State.getPerms().can_record_payment) {
      U.toast('当前账号无登记收付款权限', 'warn');
      return;
    }
    var remaining = U.round2(Math.max(0, rec.debt_amount));
    U.openModal({
      title: '登记付款 — ' + rec.id,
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
        '<button class="btn btn-success" id="qp-submit">' + U.icon('check', 15) + ' 确认付款</button>',
      onMount: function (root) {
        root.querySelector('#qp-cancel').onclick = U.closeModal;
        var qpBtn = root.querySelector('#qp-submit');
        qpBtn.onclick = function () {
          if (qpBtn.disabled) return;
          var amt = U.num(root.querySelector('#qp-amount').value, 0);
          if (amt <= 0) { U.toast('请输入大于 0 的付款金额', 'warn'); return; }
          qpBtn.disabled = true;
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
            U.toast('付款登记成功，欠款已更新', 'success');
            renderView();
            if (JinPan.App && JinPan.App.getCurrentTab() === 'finance' && JinPan.Finance) {
              JinPan.Finance.renderView();
            }
          }).catch(function (e) {
            qpBtn.disabled = false;
            U.toast(e.message, 'error');
          });
        };
      }
    });
  }

  function triggerLegacyImport() {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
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
            U.toast(res.cloudError ? ('本机已导入，但云端没写上：' + res.cloudError) : ('迁移成功！新增 ' + res.addedRecords + ' 条收货记录、' + res.addedZones + ' 个货区'), res.cloudError ? 'warn' : 'success');
            renderView();
          }).catch(function (err) { U.toast(err.message || '导入失败', 'error'); });
        } catch (err) {
          U.toast(err.message, 'error');
        }
      };
      reader.readAsText(file, 'UTF-8');
    };
    input.click();
  }

  /* ==========================================================================
     SLIDE-OVER POS CASHIER ORDER DRAWER (Simple 5-sec Mode & Pro Mode)
     ========================================================================== */
  function openOrderDrawer(existingRec, prefillOpts) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }

    var isPro = State.isProMode();
    var u = State.getCurrentUser();
    var boss = State.isBoss();
    var canSeeCost = boss || State.getPerms().can_view_cost_strategy;
    var zones = State.getZones();
    var stores = State.getActiveStores();
    var strategies = State.getStrategies(false);
    var allVisible = State.getVisibleRecords();
    var editRec = existingRec ? U.clone(existingRec) : null;

    var itemNames = MASS_ITEM_SUGGESTIONS.slice(), clientNames = [], clientMap = {};
    allVisible.forEach(function (r) {
      if (r.item_name && itemNames.indexOf(r.item_name) === -1) itemNames.push(r.item_name);
      var cname = String(r.client_name || '').trim();
      if (cname) {
        if (!clientMap[cname]) {
          clientNames.push(cname);
          clientMap[cname] = { name: cname, phone: r.client_phone || '', tier: r.client_tier || 'normal', count: 1 };
        } else {
          clientMap[cname].count += 1;
          if (!clientMap[cname].phone && r.client_phone) clientMap[cname].phone = r.client_phone;
          if (r.client_tier === 'vip') clientMap[cname].tier = 'vip';
        }
      }
    });
    var topClients = clientNames
      .map(function (n) { return clientMap[n]; })
      .sort(function (a, b) { return b.count - a.count; })
      .slice(0, 6);

    // Drawer live state
    var state = {
      bizType: editRec ? (editRec.business_type || 'scrap') : (prefillOpts && prefillOpts.business_type ? prefillOpts.business_type : 'scrap'),
      lumpSum: editRec ? (editRec.weight_unit === '批') : false,
      payMode: 'full', // 'full' | 'deposit' | 'unpaid'
      moreOpen: !!(editRec && (editRec.part_number || editRec.warehouse_bin || editRec.notes || editRec.client_phone)),
      photoData: editRec ? U.safePhotoUrl(editRec.photo_data) : '',
      strategySnap: editRec ? (editRec.strategy_snapshot || '') : ''
    };

    var isInv = isPro && state.bizType === 'inventory';
    var quickBizKey = isInv ? 'inventory' : 'scrap';
    var useNativeDatalist = !(Bridge && Bridge.isAndroid && Bridge.isAndroid()) && (typeof global === 'undefined' || global.innerWidth > 900);
    state.manageQuick = false;
    var defUnit = editRec ? editRec.weight_unit : (isInv ? 'pcs' : (isPro ? 'kg' : 'jin'));

    var storeOpts = stores.map(function (s) {
      var sel = editRec ? (editRec.store_id === s.id) : (s.id === u.store_id);
      return '<option value="' + s.id + '" ' + (sel ? 'selected' : '') + '>' + U.escHtml(s.name) + '</option>';
    }).join('');

    var zoneOpts = zones.map(function (z) {
      var sel = editRec && editRec.zone === z.name;
      return '<option value="' + U.escHtml(z.name) + '" ' + (sel ? 'selected' : '') + '>' + U.escHtml(z.name) + '</option>';
    }).join('');

    var stratOpts = '<option value="">— 直接协商定价（不套公式）—</option>' + strategies.map(function (s) {
      var sel = editRec && editRec.strategy_id === s.id;
      var tag = s.price_source === 'manual' ? '自填价' : (U.isSpotSymbol(s.metal_symbol) ? ((U.METAL_META[s.metal_symbol] && U.METAL_META[s.metal_symbol].short) || s.metal_symbol) : s.metal_symbol);
      return '<option value="' + s.id + '" ' + (sel ? 'selected' : '') + '>[' + tag + '] ' + U.escHtml(s.name) + '</option>';
    }).join('');

    function buildQuickChipsMarkup(selectedName) {
      var list = State.getQuickItems(quickBizKey);
      var html = list.map(function (c) {
        var isAct = selectedName && c.label === selectedName;
        if (state.manageQuick) {
          return '<span class="qi-chip is-manage">' +
            '<span>' + U.escHtml(c.label) + '</span>' +
            (list.length > 1 ? '<button type="button" class="qi-chip-del" data-del-qi="' + U.escHtml(c.label) + '" title="移除此快捷货品">×</button>' : '') +
          '</span>';
        }
        return '<button type="button" class="qi-chip ' + (isAct ? 'active' : '') + (c.custom ? ' is-custom' : '') + '" data-name="' + U.escHtml(c.label) + '" data-unit="' + U.escHtml(c.unit) + '">' +
          (c.custom ? '<span class="qi-dot"></span>' : '') +
          '<span>' + U.escHtml(c.label) + '</span>' +
        '</button>';
      }).join('');
      if (state.manageQuick) {
        html += '<button type="button" class="qi-chip qi-chip-manage" id="dr-btn-reset-qi">恢复默认</button>';
        html += '<button type="button" class="qi-chip active" id="dr-btn-manage-qi">完成</button>';
      } else {
        html += '<button type="button" class="qi-chip qi-chip-add" id="dr-btn-add-qi">' + U.icon('plus', 12) + '<span>自定义</span></button>';
        html += '<button type="button" class="qi-chip qi-chip-manage" id="dr-btn-manage-qi">管理</button>';
      }
      return html;
    }

    var quickChips = buildQuickChipsMarkup(editRec ? editRec.item_name : '');

    var photoSectionHtml =
      '<div class="photo-attach-row">' +
        '<div id="dr-photo-preview-wrap" class="' + (state.photoData ? '' : 'hidden') + '">' +
          '<img id="dr-photo-img" src="' + U.escHtml(state.photoData || '') + '" class="photo-thumb-preview" alt="货品照片">' +
        '</div>' +
        '<div style="flex:1;min-width:0;">' +
          '<div style="font-size:12.5px;font-weight:700;color:#0F1E36;">货品 / 过磅拍照留底（选填）</div>' +
          '<div style="font-size:11.5px;color:#64748B;">压缩存本机省流量（单据上云同步，照片仅留本机，换机前请自行留存）</div>' +
        '</div>' +
        '<label class="btn btn-xs btn-outline" style="cursor:pointer;">' +
          U.icon('camera', 14) + '<span>' + (state.photoData ? '重拍' : '拍照/选图') + '</span>' +
          '<input type="file" id="dr-photo-input" accept="image/*" capture="environment" style="display:none;">' +
        '</label>' +
        '<button type="button" class="btn btn-xs btn-soft-danger ' + (state.photoData ? '' : 'hidden') + '" id="dr-photo-clear">移除</button>' +
      '</div>';

    var payQuickHtml = !editRec ? (
      '<div class="field mt-12">' +
        '<label>结款状态</label>' +
        '<div class="pay-quick-group" id="dr-pay-group">' +
          '<button type="button" class="pay-quick-btn active-full" data-pm="full">' + U.icon('check', 14) + ' 全额已付</button>' +
          '<button type="button" class="pay-quick-btn" data-pm="deposit">' + U.icon('wallet', 14) + ' 先付定金</button>' +
          '<button type="button" class="pay-quick-btn" data-pm="unpaid">' + U.icon('clock', 14) + ' 先欠着</button>' +
        '</div>' +
        '<div id="dr-pay-extra" class="form-grid-2 mt-8">' +
          '<div class="field hidden" id="dr-dep-wrap">' +
            '<label>本次实付定金 (元)</label>' +
            '<input type="number" step="0.01" id="dr-dep-amt" placeholder="输入已付金额">' +
          '</div>' +
          '<div class="field">' +
            '<label>付款方式</label>' +
            '<select id="dr-pay-method"><option value="微信转账">微信转账</option><option value="现金">现金</option><option value="支付宝">支付宝</option><option value="银行卡">银行卡</option></select>' +
          '</div>' +
        '</div>' +
      '</div>'
    ) : '';

    var editStockStats = editRec ? U.getStockStats(editRec) : null;
    var editStockLocked = !!(editStockStats && (editStockStats.shippedQty > 0.0001 || editStockStats.logs.length > 0));
    var bodyHtml =
      // Live Navy Cashier Total Bar
      '<div class="cashier-total-bar">' +
        '<div>' +
          '<div class="ct-label">本单应付货款</div>' +
          '<div class="ct-amount" id="dr-live-total">' + U.fmtMoney(editRec ? editRec.amount : 0) + '</div>' +
        '</div>' +
        '<div class="ct-sub" id="dr-live-sub">输入数量与单价自动核算</div>' +
      '</div>' +

      // Pro Mode Business Type Switcher
      (isPro ? (
        '<div class="flex-between mb-12">' +
          '<div class="seg-control" id="dr-biz-seg">' +
            '<button type="button" class="seg-btn ' + (!isInv ? 'active' : '') + '" data-btype="scrap">废品 / 金属回收</button>' +
            '<button type="button" class="seg-btn ' + (isInv ? 'active' : '') + '" data-btype="inventory">二手电子库存 (IC/阻容)</button>' +
          '</div>' +
          '<span class="text-muted" style="font-size:11.5px;">专业模式</span>' +
        '</div>'
      ) : '') +

      // Auto-learning + custom quick-pick chips
      '<div class="qi-section-head">' +
        '<span>常用货品</span>' +
        '<span class="qi-hint">填入新货品保存后会自动记住</span>' +
      '</div>' +
      '<div class="quick-item-chips" id="dr-quick-chips">' + quickChips + '</div>' +
      '<div id="dr-inline-add-qi" class="hidden" style="margin:-6px 0 12px;padding:9px 10px;background:#F8FAFC;border:1px dashed #CBD5E1;border-radius:9px;">' +
        '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
          '<input type="text" id="dr-new-qi-name" maxlength="18" placeholder="新常用货品名，如：304不锈钢、镀银端子" style="flex:1;min-width:150px;padding:6px 9px;font-size:12.5px;border:1px solid #CBD5E1;border-radius:7px;">' +
          '<select id="dr-new-qi-unit" style="padding:6px 8px;font-size:12.5px;border:1px solid #CBD5E1;border-radius:7px;background:#FFF;">' +
            '<option value="jin" ' + (!isInv ? 'selected' : '') + '>斤</option>' +
            '<option value="kg">公斤</option>' +
            '<option value="g">克</option>' +
            '<option value="t">吨</option>' +
            '<option value="pcs" ' + (isInv ? 'selected' : '') + '>颗</option>' +
            '<option value="K">K</option>' +
            '<option value="盘">盘</option>' +
            '<option value="箱">箱</option>' +
            '<option value="批">一口价</option>' +
          '</select>' +
          '<button type="button" class="btn btn-gold btn-xs" id="dr-new-qi-ok">添加</button>' +
          '<button type="button" class="btn btn-outline btn-xs" id="dr-new-qi-cancel">取消</button>' +
        '</div>' +
      '</div>' +

      '<form id="dr-order-form">' +
        '<div class="form-grid-2">' +
          '<div class="field form-span-full">' +
            '<label>' + (isInv ? '元器件品名 *' : '货品名称 *') + '</label>' +
            '<input type="text" id="dr-item" autocomplete="off"' + (useNativeDatalist ? ' list="dl-dr-items"' : '') + ' placeholder="' + (isInv ? '如：ST单片机、国巨0603电阻、村田MLCC电容' : '如：紫铜线、废铝、旧主板、IC芯片、统货打包') + '" value="' + U.escHtml(editRec ? editRec.item_name : '') + '" required>' +
            (useNativeDatalist ? ('<datalist id="dl-dr-items">' + itemNames.map(function (n) { return '<option value="' + U.escHtml(n) + '">'; }).join('') + '</datalist>') : '') +
          '</div>' +

          // Electronic Inventory Specs (Pro + Inventory)
          (isInv ? (
            '<div class="field"><label>料号 / 型号 (Part No.)</label><input type="text" id="dr-part" placeholder="如：STM32F103C8T6" value="' + U.escHtml(editRec ? (editRec.part_number || '') : '') + '"></div>' +
            '<div class="field"><label>品牌 / 厂牌</label><input type="text" id="dr-brand" placeholder="ST / TI / 国巨 / 村田" value="' + U.escHtml(editRec ? (editRec.brand || '') : '') + '"></div>' +
            '<div class="field"><label>封装 / 规格</label><input type="text" id="dr-pkg" placeholder="LQFP48 / 0603 / 0402" value="' + U.escHtml(editRec ? (editRec.package_type || '') : '') + '"></div>' +
            '<div class="field"><label>批次 (DC) / 成色</label><div class="input-group"><input type="text" id="dr-dc" placeholder="如 24+" value="' + U.escHtml(editRec ? (editRec.date_code || '') : '') + '"><select id="dr-cond">' +
              ['全新原装', '原盘未拆', '散新/剪带', '拆机测试好', '工厂呆滞统货'].map(function (cg) {
                return '<option value="' + cg + '" ' + (editRec && editRec.condition_grade === cg ? 'selected' : '') + '>' + cg + '</option>';
              }).join('') +
            '</select></div></div>' +
            '<div class="field form-span-full"><label>仓位 / 货架号</label><input type="text" id="dr-bin" placeholder="如：华强仓-A02架" value="' + U.escHtml(editRec ? (editRec.warehouse_bin || '') : '') + '"></div>'
          ) : '') +

          '<div class="field form-span-full">' +
            '<label><span id="dr-qty-lbl">' + (isInv ? '入库数量 *' : '重量 / 数量 *') + '</span>' +
              '<button type="button" class="lumpsum-pill ' + (state.lumpSum ? 'active' : '') + '" id="dr-btn-lumpsum">' + (state.lumpSum ? '一口价打包中' : '统货一口价') + '</button>' +
            '</label>' +
            '<div class="input-group">' +
              '<input type="number" step="0.001" id="dr-qty" placeholder="' + (state.lumpSum ? '1' : '输入重量或数量') + '" value="' + (editRec ? editRec.weight_value : (state.lumpSum ? '1' : '')) + '" required>' +
              '<select id="dr-unit"' + (editStockLocked ? ' disabled' : '') + '>' +
                '<option value="jin" ' + (defUnit === 'jin' || defUnit === '斤' ? 'selected' : '') + '>斤</option>' +
                '<option value="kg" ' + (defUnit === 'kg' ? 'selected' : '') + '>公斤 (kg)</option>' +
                '<option value="g" ' + (defUnit === 'g' ? 'selected' : '') + '>克 (g)</option>' +
                '<option value="t" ' + (defUnit === 't' ? 'selected' : '') + '>吨 (t)</option>' +
                '<option value="pcs" ' + (defUnit === 'pcs' ? 'selected' : '') + '>颗/个 (pcs)</option>' +
                '<option value="K" ' + (defUnit === 'K' ? 'selected' : '') + '>K (千颗)</option>' +
                '<option value="盘" ' + (defUnit === '盘' ? 'selected' : '') + '>盘 (Reel)</option>' +
                '<option value="箱" ' + (defUnit === '箱' ? 'selected' : '') + '>箱</option>' +
                '<option value="批" ' + (defUnit === '批' ? 'selected' : '') + '>批 (一口价)</option>' +
              '</select>' +
            '</div>' +
          '</div>' +

          // Optional Formula Pricing (Pro + Scrap — Supports Futures OR Manual Base Price Override)
          (isPro && !isInv && canSeeCost ? (
            '<div class="field"><label>算价公式（24h现货 / 期货 / 自填价）</label><select id="dr-strategy">' + stratOpts + '</select></div>' +
            '<div class="field"><label id="dr-grade-lbl">含金属量 / 折算比例</label><input type="number" step="0.01" id="dr-grade" placeholder="套公式时填写" value="' + (editRec && editRec.metal_grade ? editRec.metal_grade : '') + '"></div>' +
            '<div class="field form-span-full hidden" id="dr-base-ov-wrap"><label id="dr-base-ov-lbl">手填基准牌价（留空默认取实时行情，可手改门店/水贝牌价）</label><input type="number" step="0.01" id="dr-base-ov" placeholder="留空按实时行情或公式设定价自动算"></div>'
          ) : '') +

          '<div class="field ' + (state.lumpSum ? 'hidden' : '') + '" id="dr-price-wrap">' +
            '<label id="dr-price-lbl">单价 (' + U.unitPriceLabel(defUnit) + ')</label>' +
            '<input type="number" step="any" id="dr-price" placeholder="填单价自动算总额" value="' + (editRec && editRec.unit_price_per_kg ? U.fmtPriceInput(U.displayUnitPrice(editRec.unit_price_per_kg, defUnit)) : '') + '">' +
          '</div>' +
          '<div class="field ' + (state.lumpSum ? 'form-span-full' : '') + '" id="dr-amt-wrap">' +
            '<label id="dr-amt-lbl">' + (state.lumpSum ? '一口价总金额 (元) *' : '货款总额 (元，可反算单价)') + '</label>' +
            '<input type="number" step="0.01" id="dr-amount" placeholder="自动算出或直接填总额" value="' + (editRec && editRec.amount ? editRec.amount : '') + '">' +
          '</div>' +

          '<div class="field">' +
            '<label>卖货客户（选填 · 输入老客户自动带电话）</label>' +
            '<input type="text" id="dr-client" autocomplete="off"' + (useNativeDatalist ? ' list="dl-dr-clients"' : '') + ' placeholder="散客可留空，输入或点下方老客户" value="' + U.escHtml(editRec ? editRec.client_name : '') + '">' +
            (useNativeDatalist ? ('<datalist id="dl-dr-clients">' + clientNames.map(function (n) {
              var info = clientMap[n];
              return '<option value="' + U.escHtml(n) + '">' + U.escHtml((info && info.phone ? (info.phone + ' · ') : '') + '历史' + (info ? info.count : 1) + '笔') + '</option>';
            }).join('') + '</datalist>') : '') +
            '<div id="dr-client-hint" class="client-autofill-hint"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label>客户电话' + (isPro ? ' / 等级' : '（选填）') + '</label>' +
            (isPro ? (
              '<div class="input-group">' +
                '<input type="text" id="dr-phone" placeholder="手机号（选老客户自动带出）" value="' + U.escHtml(editRec ? editRec.client_phone : '') + '">' +
                '<select id="dr-tier"><option value="normal" ' + (!editRec || editRec.client_tier !== 'vip' ? 'selected' : '') + '>普通</option><option value="vip" ' + (editRec && editRec.client_tier === 'vip' ? 'selected' : '') + '>VIP</option></select>' +
              '</div>'
            ) : (
              '<input type="text" id="dr-phone" placeholder="手机号（选老客户自动带出）" value="' + U.escHtml(editRec ? editRec.client_phone : '') + '">'
            )) +
          '</div>' +
          (!editRec && topClients.length ? (
            '<div class="field form-span-full" style="margin-top:-4px;">' +
              '<div class="client-quick-row" id="dr-client-chips">' +
                '<span class="cq-label">常用老客户：</span>' +
                topClients.map(function (c) {
                  return '<button type="button" class="cq-chip" data-cname="' + U.escHtml(c.name) + '">' +
                    U.escHtml(c.name) + (c.tier === 'vip' ? '<i class="cq-vip">VIP</i>' : '') +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>'
          ) : '') +
        '</div>' +

        (isPro && !isInv && canSeeCost ? '<div id="dr-strat-snap" class="text-muted mt-8" style="font-size:12px;">' + (state.strategySnap ? ('公式基准：' + U.escHtml(state.strategySnap)) : '') + '</div>' : '') +

        payQuickHtml +
        photoSectionHtml +

        // Pro mode extra fields OR Simple mode collapsible optional details
        (isPro ? (
          '<div class="optional-drawer-body mt-12">' +
            '<div class="form-grid-2">' +
              '<div class="field"><label>入库日期</label><input type="date" id="dr-date" value="' + U.escHtml(editRec ? editRec.receive_date : U.todayStr()) + '"></div>' +
              '<div class="field"><label>所属门店</label><select id="dr-store" ' + (!boss ? 'disabled' : '') + '>' + storeOpts + '</select></div>' +
              '<div class="field"><label>货区分类</label><select id="dr-zone">' + zoneOpts + '</select></div>' +
              '<div class="field"><label>库存状态' + (editStockLocked ? '（已锁定防串账）' : '') + '</label><select id="dr-stock" ' + (editStockLocked ? 'disabled' : '') + '>' +
                (editStockLocked
                  ? ('<option value="' + U.escHtml(editRec.stock_status) + '" selected>' + U.escHtml(editRec.stock_status) + '（已出 ' + U.fmtQty(editStockStats.shippedQty) + ' · 余 ' + U.fmtQty(editStockStats.remainingQty) + ' ' + U.escHtml(editStockStats.dispUnit) + '）</option>')
                  : ('<option value="在库" ' + (!editRec || editRec.stock_status === '在库' ? 'selected' : '') + '>在库</option>' +
                     '<option value="已出货" ' + (editRec && editRec.stock_status === '已出货' ? 'selected' : '') + '>已出货</option>' +
                     '<option value="待检" ' + (editRec && editRec.stock_status === '待检' ? 'selected' : '') + '>待检</option>')
                ) +
              '</select>' +
              (editStockLocked ? '<div style="font-size:11px;color:#B45309;margin-top:3px;">已有分批出库记录，请通过工作台「出库」或「记录 → 撤销」变更库存</div>' : '') +
              '</div>' +
              '<div class="field"><label>约定结款日（账期提醒）</label><input type="date" id="dr-due" value="' + U.escHtml(editRec ? (editRec.due_date || '') : '') + '"></div>' +
              '<div class="field"><label>备注说明</label><input type="text" id="dr-notes" placeholder="扣杂、成色、封箱等" value="' + U.escHtml(editRec ? editRec.notes : '') + '"></div>' +
            '</div>' +
          '</div>'
        ) : (
          '<button type="button" class="optional-drawer-btn" id="dr-btn-more">' +
            '<span>' + (state.moreOpen ? '收起更多选填项' : '更多选填项（日期 / 货区 / 料号仓位 / 备注）') + '</span>' +
            U.icon(state.moreOpen ? 'chevronDown' : 'chevronRight', 15) +
          '</button>' +
          '<div class="optional-drawer-body ' + (state.moreOpen ? '' : 'hidden') + '" id="dr-more-body">' +
            '<div class="form-grid-2">' +
              '<div class="field"><label>收货日期</label><input type="date" id="dr-date" value="' + U.escHtml(editRec ? editRec.receive_date : U.todayStr()) + '"></div>' +
              '<div class="field"><label>分类 / 货区</label><select id="dr-zone">' + zoneOpts + '</select></div>' +
              '<div class="field"><label>型号 / 电子料号</label><input type="text" id="dr-part" placeholder="如 STM32F103" value="' + U.escHtml(editRec ? (editRec.part_number || '') : '') + '"></div>' +
              '<div class="field"><label>货架 / 仓位</label><input type="text" id="dr-bin" placeholder="如 A1-03" value="' + U.escHtml(editRec ? (editRec.warehouse_bin || '') : '') + '"></div>' +
              '<div class="field form-span-full"><label>备注说明</label><input type="text" id="dr-notes" placeholder="扣杂、成色、封箱等说明" value="' + U.escHtml(editRec ? editRec.notes : '') + '"></div>' +
            '</div>' +
          '</div>'
        )) +
      '</form>';

    U.openModal({
      drawer: true,
      preventBackdropClose: true,
      title: editRec ? ('编辑收货单 · ' + editRec.id) : '开收货单',
      bodyHtml: bodyHtml,
      footerHtml:
        '<button type="button" class="btn btn-outline" id="dr-cancel">取消</button>' +
        '<button type="button" class="btn btn-primary" id="dr-save-only">' + (editRec ? '保存修改' : '保存入账') + '</button>' +
        '<button type="button" class="btn btn-gold" id="dr-save-receipt">' + U.icon('receipt', 15) + ' ' + (editRec ? '保存并看凭证' : '入账并出凭证') + '</button>',
      onMount: function (root) {
        var fItem = root.querySelector('#dr-item');
        var fQty = root.querySelector('#dr-qty');
        var fQtyLbl = root.querySelector('#dr-qty-lbl');
        var fUnit = root.querySelector('#dr-unit');
        var fPrice = root.querySelector('#dr-price');
        var fPriceWrap = root.querySelector('#dr-price-wrap');
        var fPriceLbl = root.querySelector('#dr-price-lbl');
        var fAmt = root.querySelector('#dr-amount');
        var fAmtWrap = root.querySelector('#dr-amt-wrap');
        var fAmtLbl = root.querySelector('#dr-amt-lbl');
        var fClient = root.querySelector('#dr-client');
        var fPhone = root.querySelector('#dr-phone');
        var fTier = root.querySelector('#dr-tier');
        var fStrat = root.querySelector('#dr-strategy');
        var fGrade = root.querySelector('#dr-grade');
        var fGradeLbl = root.querySelector('#dr-grade-lbl');
        var fBaseOvWrap = root.querySelector('#dr-base-ov-wrap');
        var fBaseOv = root.querySelector('#dr-base-ov');
        var fBaseOvLbl = root.querySelector('#dr-base-ov-lbl');
        var fSnap = root.querySelector('#dr-strat-snap');
        var fZone = root.querySelector('#dr-zone');
        var liveTotal = root.querySelector('#dr-live-total');
        var liveSub = root.querySelector('#dr-live-sub');
        var btnLump = root.querySelector('#dr-btn-lumpsum');

        function getUnitQtyLabel(uCode) {
          if (uCode === '批') return '打包批数 *';
          if (uCode === 'jin' || uCode === '斤') return '重量 (斤) *';
          if (uCode === 'kg') return '重量 (公斤 kg) *';
          if (uCode === 'g') return '重量 (克 g) *';
          if (uCode === 't') return '重量 (吨 t) *';
          if (uCode === 'pcs') return '数量 (颗/个) *';
          if (uCode === 'K') return '数量 (K · 千颗) *';
          return '数量 (' + uCode + ') *';
        }

        function getUnitPriceDesc(uCode) {
          if (uCode === 'g') return '单价 (元/克)';
          if (uCode === 't') return '单价 (元/吨)';
          return '单价 (' + U.unitPriceLabel(uCode) + ')';
        }

        function updateLiveBanner() {
          var unit = fUnit.value;
          var qRaw = U.num(fQty.value, 0);
          var p = U.num(fPrice.value, 0);
          var a = U.num(fAmt.value, 0);
          liveTotal.textContent = U.fmtMoney(a);
          if (unit === '批') {
            liveSub.textContent = '统货一口价打包 · 共 ' + (qRaw || 1) + ' 批';
          } else if (unit === 'jin' || unit === '斤') {
            var kgJ = U.toKg(qRaw, unit);
            liveSub.textContent = qRaw > 0
              ? (qRaw + ' 斤（' + U.fmtPrice(kgJ, 2) + ' kg）' + (p > 0 ? (' × ' + U.fmtMoney(p) + '/斤 = ' + U.fmtMoney(a)) : ' · 请输入元/斤单价'))
              : '请输入斤数与元/斤单价';
          } else if (unit === 'g' || unit === 't') {
            var kgG = U.toKg(qRaw, unit);
            var unitWord = unit === 'g' ? '克' : '吨';
            liveSub.textContent = qRaw > 0
              ? (qRaw + ' ' + unitWord + '（折合 ' + U.fmtPrice(kgG, unit === 'g' ? 5 : 3) + ' kg）' + (p > 0 ? (' × ' + U.fmtMoney(p) + '/' + unitWord + ' = ' + U.fmtMoney(a)) : (' · 请输入元/' + unitWord + '单价')))
              : ('请输入重量与元/' + unitWord + '单价');
          } else if (unit === 'kg') {
            var kg = U.toKg(qRaw, unit);
            liveSub.textContent = qRaw > 0
              ? ((unit === 'kg' ? (qRaw + ' kg') : (qRaw + ' ' + unit + ' = ' + U.fmtPrice(kg, 3) + ' kg')) + (p > 0 ? (' × ' + U.fmtMoney(p) + '/kg = ' + U.fmtMoney(a)) : ' · 请输入元/公斤单价'))
              : '请输入重量与元/公斤单价';
          } else {
            liveSub.textContent = qRaw > 0
              ? (qRaw + ' ' + unit + (p > 0 ? (' × ' + U.fmtMoney(p) + '/' + unit + ' = ' + U.fmtMoney(a)) : (' · 请输入元/' + unit + '单价')))
              : ('请输入数量 (' + unit + ') 与单价');
          }
        }

        function syncLumpUi(flashUnit) {
          var uVal = fUnit.value;
          var isL = uVal === '批';
          state.lumpSum = isL;
          if (btnLump) {
            btnLump.classList.toggle('active', isL);
            btnLump.textContent = isL ? '一口价打包中' : '统货一口价';
          }
          if (fQtyLbl) fQtyLbl.textContent = getUnitQtyLabel(uVal);
          if (fPriceWrap) fPriceWrap.classList.toggle('hidden', isL);
          if (fAmtWrap) fAmtWrap.classList.toggle('form-span-full', isL);
          if (fAmtLbl) fAmtLbl.textContent = isL ? '一口价总金额 (元) *' : '货款总额 (元，可反算单价)';
          if (fPriceLbl) {
            fPriceLbl.textContent = getUnitPriceDesc(uVal);
            if (flashUnit) {
              fPriceLbl.classList.remove('unit-sync-flash');
              void fPriceLbl.offsetWidth;
              fPriceLbl.classList.add('unit-sync-flash');
            }
          }
          if (fPrice && !isL) {
            fPrice.placeholder = '输入 ' + U.unitPriceLabel(uVal) + ' 单价';
          }
          if (isL && !fQty.value) fQty.value = '1';
        }

        function recalcFromPrice(flashUnit) {
          syncLumpUi(flashUnit);
          if (fUnit.value === '批') { updateLiveBanner(); return; }
          var q = U.calcQtyForAmount(fQty.value, fUnit.value);
          var typed = U.num(fPrice.value, 0);
          var stored = U.storedUnitPrice(typed, fUnit.value);
          if (q > 0 && typed > 0) {
            fAmt.value = U.round2(q * stored).toFixed(2);
          } else if (flashUnit && q > 0 && U.num(fAmt.value, 0) > 0 && typed <= 0) {
            fPrice.value = U.fmtPriceInput(U.displayUnitPrice(U.num(fAmt.value, 0) / q, fUnit.value));
          } else if (q <= 0 || typed <= 0) {
            if (!flashUnit && fPrice.value === '') fAmt.value = '';
          }
          updateLiveBanner();
        }

        function recalcFromAmt() {
          syncLumpUi();
          if (fUnit.value === '批') { updateLiveBanner(); return; }
          var q = U.calcQtyForAmount(fQty.value, fUnit.value);
          var a = U.num(fAmt.value, 0);
          if (q > 0 && a > 0) fPrice.value = U.fmtPriceInput(U.displayUnitPrice(a / q, fUnit.value));
          updateLiveBanner();
        }

        // Pro mode business switcher inside drawer
        root.querySelectorAll('#dr-biz-seg .seg-btn').forEach(function (b) {
          b.onclick = function () {
            var nextBiz = b.getAttribute('data-btype');
            if (nextBiz === state.bizType) return;
            openOrderDrawer(null, { business_type: nextBiz });
          };
        });

        // Auto-learning + custom quick-pick item chips
        var qiWrap = root.querySelector('#dr-quick-chips');
        var qiAddBox = root.querySelector('#dr-inline-add-qi');
        var qiNewName = root.querySelector('#dr-new-qi-name');
        var qiNewUnit = root.querySelector('#dr-new-qi-unit');

        function refreshQuickChips() {
          qiWrap.innerHTML = buildQuickChipsMarkup(fItem.value.trim());
          bindQuickChips();
        }

        function bindQuickChips() {
          qiWrap.querySelectorAll('.qi-chip[data-name]').forEach(function (chip) {
            chip.onclick = function () {
              fItem.value = chip.getAttribute('data-name');
              var uPref = chip.getAttribute('data-unit');
              if (uPref) {
                fUnit.value = uPref;
                if (uPref === '批' && !fQty.value) fQty.value = '1';
              }
              qiWrap.querySelectorAll('.qi-chip[data-name]').forEach(function (x) {
                x.classList.toggle('active', x === chip);
              });
              recalcFromPrice();
              (uPref === '批' ? fAmt : fQty).focus();
            };
          });
          qiWrap.querySelectorAll('.qi-chip-del').forEach(function (btn) {
            btn.onclick = function () {
              var nm = btn.getAttribute('data-del-qi');
              var res = State.removeQuickItem(nm, quickBizKey);
              if (res && res.error) { U.toast(res.error, 'warn'); return; }
              U.toast('已移除常用货品「' + nm + '」', 'info');
              refreshQuickChips();
            };
          });
          var btnAddQi = qiWrap.querySelector('#dr-btn-add-qi');
          if (btnAddQi) {
            btnAddQi.onclick = function () {
              qiAddBox.classList.toggle('hidden');
              if (!qiAddBox.classList.contains('hidden')) {
                qiNewName.value = '';
                qiNewName.focus();
              }
            };
          }
          var btnManageQi = qiWrap.querySelector('#dr-btn-manage-qi');
          if (btnManageQi) {
            btnManageQi.onclick = function () {
              state.manageQuick = !state.manageQuick;
              if (state.manageQuick) qiAddBox.classList.add('hidden');
              refreshQuickChips();
            };
          }
          var btnResetQi = qiWrap.querySelector('#dr-btn-reset-qi');
          if (btnResetQi) {
            btnResetQi.onclick = function () {
              State.resetQuickItems(quickBizKey);
              state.manageQuick = false;
              U.toast('已恢复默认常用货品', 'info');
              refreshQuickChips();
            };
          }
        }
        bindQuickChips();

        function confirmAddQuickItem() {
          var clean = (qiNewName.value || '').trim();
          if (!clean) { U.toast('请输入货品名称', 'warn'); qiNewName.focus(); return; }
          var uVal = qiNewUnit.value || (isInv ? 'pcs' : 'jin');
          State.rememberQuickItem(clean, uVal, quickBizKey);
          fItem.value = clean;
          fUnit.value = uVal;
          if (uVal === '批' && !fQty.value) fQty.value = '1';
          qiAddBox.classList.add('hidden');
          refreshQuickChips();
          recalcFromPrice();
          U.toast('已添加常用货品「' + clean + '」', 'success');
          (uVal === '批' ? fAmt : fQty).focus();
        }
        var btnQiOk = root.querySelector('#dr-new-qi-ok');
        var btnQiCancel = root.querySelector('#dr-new-qi-cancel');
        if (btnQiOk) btnQiOk.onclick = confirmAddQuickItem;
        if (btnQiCancel) btnQiCancel.onclick = function () { qiAddBox.classList.add('hidden'); };
        if (qiNewName) qiNewName.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); confirmAddQuickItem(); } };

        // Lump sum pill
        if (btnLump) {
          btnLump.onclick = function () {
            if (fUnit.value === '批') {
              fUnit.value = isPro ? 'kg' : 'jin';
            } else {
              fUnit.value = '批';
              if (!fQty.value) fQty.value = '1';
            }
            recalcFromPrice();
          };
        }

        fQty.oninput = function () { recalcFromPrice(false); };
        fUnit.onchange = function () {
          syncLumpUi(true);
          if (fStrat && fStrat.value) applyStrat(false);
          else recalcFromPrice(true);
        };
        fPrice.oninput = function () { recalcFromPrice(false); };
        fAmt.oninput = recalcFromAmt;

        var fClientHint = root.querySelector('#dr-client-hint');
        var lastAutoPhone = '';
        function syncClientAutoFill(forceFill) {
          var name = (fClient.value || '').trim();
          var info = clientMap[name];
          if (info) {
            if (fPhone && info.phone && (forceFill || !fPhone.value.trim() || fPhone.value.trim() === lastAutoPhone)) {
              fPhone.value = info.phone;
              lastAutoPhone = info.phone;
            }
            if (fTier && info.tier) fTier.value = info.tier;
            if (fClientHint) {
              fClientHint.textContent = '已带出老客户（历史 ' + info.count + ' 笔' + (info.tier === 'vip' ? ' · VIP' : '') + (info.phone ? (' · ' + info.phone) : '') + '）';
            }
            if (fStrat && fStrat.value) applyStrat(false);
          } else {
            if (fClientHint) fClientHint.textContent = '';
          }
          root.querySelectorAll('#dr-client-chips .cq-chip').forEach(function (ch) {
            ch.classList.toggle('active', ch.getAttribute('data-cname') === name);
          });
        }
        fClient.oninput = function () { syncClientAutoFill(false); };
        fClient.onchange = function () { syncClientAutoFill(true); };
        root.querySelectorAll('#dr-client-chips .cq-chip').forEach(function (ch) {
          ch.onclick = function () {
            fClient.value = ch.getAttribute('data-cname') || '';
            syncClientAutoFill(true);
          };
        });

        // Strategy calc (Pro Mode)
        var stratSeq = 0;
        var stratTimer = null;
        function applyStrat(forceDefault) {
          if (!fStrat || !fStrat.value) {
            state.strategySnap = '';
            if (fSnap) fSnap.textContent = '';
            if (fBaseOvWrap) fBaseOvWrap.classList.add('hidden');
            return;
          }
          var st = strategies.find(function (s) { return s.id === fStrat.value; });
          if (!st) return;
          if (fBaseOvWrap) fBaseOvWrap.classList.remove('hidden');
          if (fBaseOvLbl && fBaseOv) {
            if (st.price_source === 'manual') {
              var uLbl = st.custom_base_unit === 'per_ton' ? '元/吨' : (st.custom_base_unit === 'per_kg' ? '元/公斤' : '元/克');
              fBaseOvLbl.textContent = '基准牌价（公式默认 ' + st.custom_base_price + ' ' + uLbl + '，本单可临时手改）';
              fBaseOv.placeholder = '默认 ' + st.custom_base_price + ' ' + uLbl;
            } else {
              var qCur = JinPan.Market ? JinPan.Market.getQuote(st.metal_symbol) : null;
              var symLabel = U.isSpotSymbol(st.metal_symbol) ? ((U.METAL_META[st.metal_symbol] && U.METAL_META[st.metal_symbol].short) || st.metal_symbol) : st.metal_symbol;
              fBaseOvLbl.textContent = '临时手填基准价（留空按实时 ' + symLabel + (qCur ? (' ' + qCur.price + qCur.unit) : '') + '，可填水贝/门店回购价）';
              fBaseOv.placeholder = '留空默认按实时 ' + symLabel + ' 自动算';
            }
          }
          if (forceDefault && (!fGrade.value || forceDefault === 'force')) fGrade.value = st.default_grade;
          if (forceDefault === 'force' && fBaseOv) fBaseOv.value = '';
          if (forceDefault && st.zone_name && fZone) {
            for (var i = 0; i < fZone.options.length; i++) {
              if (fZone.options[i].value === st.zone_name) { fZone.value = st.zone_name; break; }
            }
          }
          if (fGradeLbl) {
            fGradeLbl.textContent = st.calc_mode === 'direct_discount'
              ? '含量（直接打折可不填）'
              : ('含金属量 (' + (st.grade_unit === 'pct' ? '%' : 'g/kg') + ')');
          }
          var ovBase = fBaseOv ? U.num(fBaseOv.value, 0) : 0;
          var mySeq = ++stratSeq;
          if (stratTimer) clearTimeout(stratTimer);
          var run = function () {
            Api.calculateStrategy(st, fGrade.value, U.toKg(fQty.value, fUnit.value) || 1, fTier ? fTier.value : 'normal', ovBase).then(function (res) {
              if (mySeq !== stratSeq) return;
              var upKg = U.num(res.unit_price_per_kg, 0);
              var dispPrice = (fUnit.value === 'jin' || fUnit.value === '斤') ? U.round2(upKg / 2) : U.displayUnitPrice(upKg, fUnit.value);
              fPrice.value = U.fmtPriceInput(dispPrice);
              state.strategySnap = res.snapshot || '';
              if (fSnap) fSnap.innerHTML = '公式联动：<b>' + U.escHtml(state.strategySnap) + '</b> → 建议价 <b>' + U.fmtMoney(dispPrice) + '/' + U.unitShortLabel(fUnit.value) + '</b>';
              recalcFromPrice();
            }).catch(function () {});
          };
          if (st.redacted || st.cost_hidden) stratTimer = setTimeout(run, 150);
          else run();
        }
        if (fStrat) fStrat.onchange = function () { applyStrat('force'); };
        if (fBaseOv) fBaseOv.oninput = function () { if (fStrat && fStrat.value) applyStrat(false); };
        if (fGrade) fGrade.oninput = function () { if (fStrat && fStrat.value) applyStrat(false); };
        if (fTier) fTier.onchange = function () { if (fStrat && fStrat.value) applyStrat(false); };

        // Quick 3-way payment buttons
        root.querySelectorAll('#dr-pay-group .pay-quick-btn').forEach(function (b) {
          b.onclick = function () {
            state.payMode = b.getAttribute('data-pm');
            root.querySelectorAll('#dr-pay-group .pay-quick-btn').forEach(function (x) {
              x.classList.remove('active-full', 'active-deposit', 'active-unpaid');
            });
            b.classList.add('active-' + state.payMode);
            var extra = root.querySelector('#dr-pay-extra');
            var depW = root.querySelector('#dr-dep-wrap');
            if (extra) extra.classList.toggle('hidden', state.payMode === 'unpaid');
            if (depW) depW.classList.toggle('hidden', state.payMode !== 'deposit');
          };
        });

        // Photo attachment compression
        var pInput = root.querySelector('#dr-photo-input');
        var pWrap = root.querySelector('#dr-photo-preview-wrap');
        var pImg = root.querySelector('#dr-photo-img');
        var pClr = root.querySelector('#dr-photo-clear');
        if (pInput) {
          pInput.onchange = function () {
            var file = pInput.files && pInput.files[0];
            if (!file) return;
            U.compressImageFile(file, 640, 0.72).then(function (dataUrl) {
              state.photoData = dataUrl;
              pImg.src = dataUrl;
              pWrap.classList.remove('hidden');
              pClr.classList.remove('hidden');
              U.toast('照片已添加', 'success');
            }).catch(function (e) { U.toast(e.message, 'error'); });
          };
        }
        if (pClr) {
          pClr.onclick = function () {
            state.photoData = '';
            pImg.src = '';
            pWrap.classList.add('hidden');
            pClr.classList.add('hidden');
            if (pInput) pInput.value = '';
          };
        }

        // Collapsible more details (Simple Mode)
        var btnMore = root.querySelector('#dr-btn-more');
        if (btnMore) {
          btnMore.onclick = function () {
            state.moreOpen = !state.moreOpen;
            var bodyEl = root.querySelector('#dr-more-body');
            if (bodyEl) bodyEl.classList.toggle('hidden', !state.moreOpen);
            btnMore.innerHTML = '<span>' + (state.moreOpen ? '收起更多选填项' : '更多选填项（日期 / 货区 / 料号仓位 / 备注）') + '</span>' + U.icon(state.moreOpen ? 'chevronDown' : 'chevronRight', 15);
          };
        }

        // Apply prefill from market/pricing estimator (works for both Boss & Salesperson)
        if (prefillOpts && (prefillOpts.unitPrice > 0 || prefillOpts.weight > 0 || prefillOpts.strategy)) {
          if (fUnit) fUnit.value = 'kg';
          if (prefillOpts.strategy && prefillOpts.strategy.zone_name && fZone) {
            for (var zi = 0; zi < fZone.options.length; zi++) {
              if (fZone.options[zi].value === prefillOpts.strategy.zone_name) { fZone.value = prefillOpts.strategy.zone_name; break; }
            }
          }
          if (prefillOpts.strategy && fStrat) {
            fStrat.value = prefillOpts.strategy.id;
            if (fBaseOvWrap) fBaseOvWrap.classList.remove('hidden');
            if (fBaseOv && prefillOpts.overrideBasePrice > 0) fBaseOv.value = prefillOpts.overrideBasePrice;
            if (fGrade && prefillOpts.grade !== undefined) fGrade.value = prefillOpts.grade;
            if (prefillOpts.snapshot) {
              state.strategySnap = prefillOpts.snapshot;
              if (fSnap) fSnap.textContent = '公式基准：' + prefillOpts.snapshot;
            }
          }
          if (fTier && prefillOpts.tier) fTier.value = prefillOpts.tier;
          if (fQty && prefillOpts.weight > 0) fQty.value = prefillOpts.weight;
          if (fPrice && prefillOpts.unitPrice > 0) {
            fPrice.value = U.fmtPriceInput(U.displayUnitPrice(prefillOpts.unitPrice, fUnit ? fUnit.value : 'kg'));
          }
          recalcFromPrice();
        } else {
          syncLumpUi();
          updateLiveBanner();
        }

        // Submit handler (Save or Save & Show Receipt) with double-submit guard
        var _savingOrder = false;
        function handleSubmit(openReceiptAfter) {
          if (_savingOrder) return;
          var partVal = root.querySelector('#dr-part') ? root.querySelector('#dr-part').value.trim() : '';
          var item = fItem.value.trim() || partVal;
          var unit = fUnit.value;
          var qtyVal = U.num(fQty.value, unit === '批' ? 1 : 0);
          var priceVal = U.num(fPrice.value, 0);
          var amtVal = U.num(fAmt.value, 0);

          if (!item || qtyVal <= 0) {
            U.toast('请填写货品名称和大于 0 的数量/重量', 'warn');
            return;
          }
          if (priceVal < 0 || amtVal < 0) {
            U.toast('单价和总额不能为负数', 'warn');
            return;
          }
          if (editStockLocked && unit !== (editRec.weight_unit === '斤' ? 'jin' : editRec.weight_unit) && !(unit === 'jin' && editRec.weight_unit === '斤')) {
            U.toast('该单据已有出库记录，不能再修改单位', 'warn');
            return;
          }
          if (unit !== '批') {
            var typedPrice = priceVal;
            priceVal = U.storedUnitPrice(typedPrice, unit);
            var qtyBase = U.calcQtyForAmount(qtyVal, unit);
            if (priceVal > 0 && amtVal > 0) {
              var expectAmt = U.round2(qtyBase * priceVal);
              var tol = U.amountTolerance(qtyVal, unit);
              if (Math.abs(amtVal - expectAmt) > tol) {
                U.toast('总额与数量×单价差距过大（按单价应为 ' + U.fmtMoney(expectAmt) + '，如需一口价请点「统货一口价」）', 'warn');
                return;
              }
            } else if (priceVal > 0 && amtVal <= 0) {
              amtVal = U.round2(qtyBase * priceVal);
            } else if (amtVal > 0 && priceVal <= 0 && qtyBase > 0) {
              priceVal = U.round6(amtVal / qtyBase);
            }
          } else {
            if (amtVal <= 0) { U.toast('统货一口价请填写总金额', 'warn'); return; }
            priceVal = U.round6(amtVal / qtyVal);
          }
          if (editStockLocked && qtyVal < editStockStats.shippedQty - 0.0001) {
            U.toast('新入库总量不能小于已出库数量（当前已出 ' + U.fmtQty(editStockStats.shippedQty) + ' ' + editStockStats.dispUnit + '）', 'warn');
            return;
          }

          var isInvRec = isInv || !!(partVal || (!U.isWeightUnit(unit) && unit !== '批'));
          var recData = editRec ? U.clone(editRec) : {};
          recData.business_type = isInvRec ? 'inventory' : 'scrap';
          recData.part_number = partVal || recData.part_number || '';
          recData.brand = root.querySelector('#dr-brand') ? root.querySelector('#dr-brand').value.trim() : (recData.brand || '');
          recData.package_type = root.querySelector('#dr-pkg') ? root.querySelector('#dr-pkg').value.trim() : (recData.package_type || '');
          recData.date_code = root.querySelector('#dr-dc') ? root.querySelector('#dr-dc').value.trim() : (recData.date_code || '');
          recData.condition_grade = root.querySelector('#dr-cond') ? root.querySelector('#dr-cond').value : (recData.condition_grade || '');
          recData.warehouse_bin = root.querySelector('#dr-bin') ? root.querySelector('#dr-bin').value.trim() : (recData.warehouse_bin || '');
          recData.receive_date = (root.querySelector('#dr-date') && root.querySelector('#dr-date').value) || U.todayStr();
          recData.store_id = (boss && root.querySelector('#dr-store')) ? root.querySelector('#dr-store').value : (recData.store_id || u.store_id || (stores[0] && stores[0].id) || '');
          recData.zone = (fZone && fZone.value) || (zones[0] && zones[0].name) || '下炉料';
          recData.item_name = item;
          recData.weight_value = qtyVal;
          recData.weight_unit = unit;
          if (canSeeCost) {
            recData.strategy_id = (fStrat && !isInv) ? (fStrat.value || '') : '';
            recData.strategy_snapshot = !isInv ? (state.strategySnap || '') : '';
            recData.metal_grade = (fGrade && !isInv) ? U.num(fGrade.value, 0) : 0;
          }
          recData.unit_price_per_kg = U.round6(priceVal);
          recData.amount = U.round2(amtVal);
          recData.client_name = fClient.value.trim();
          recData.client_phone = fPhone ? fPhone.value.trim() : (recData.client_phone || '');
          recData.client_tier = fTier ? fTier.value : (recData.client_tier || 'normal');
          recData.stock_status = (root.querySelector('#dr-stock') && root.querySelector('#dr-stock').value) || recData.stock_status || '在库';
          recData.due_date = (root.querySelector('#dr-due') && root.querySelector('#dr-due').value) || recData.due_date || '';
          recData.notes = (root.querySelector('#dr-notes') && root.querySelector('#dr-notes').value.trim()) || '';
          recData.photo_data = U.safePhotoUrl(state.photoData);

          var initPayObj = null;
          if (!editRec && state.payMode !== 'unpaid') {
            var method = root.querySelector('#dr-pay-method') ? root.querySelector('#dr-pay-method').value : '微信转账';
            var payAmt = state.payMode === 'full' ? recData.amount : U.num(root.querySelector('#dr-dep-amt') && root.querySelector('#dr-dep-amt').value, 0);
            if (payAmt > recData.amount + 0.001) {
              U.toast('付款金额不能超过本单总额', 'warn');
              return;
            }
            if (payAmt > 0) initPayObj = { amount: payAmt, pay_method: method };
          }

          _savingOrder = true;
          var btnSave1 = root.querySelector('#dr-save-only');
          var btnSave2 = root.querySelector('#dr-save-receipt');
          if (btnSave1) btnSave1.disabled = true;
          if (btnSave2) btnSave2.disabled = true;
          Api.saveRecord(recData, !editRec, initPayObj).then(function (savedRec) {
            _savingOrder = false;
            var remembered = State.rememberQuickItem(recData.item_name, recData.weight_unit, quickBizKey);
            Bridge.haptic('success');
            U.closeModal();
            var okMsg = editRec
              ? '单据已更新'
              : (remembered && remembered.added
                  ? ('收货入账成功 · 已自动记住常用货品「' + recData.item_name + '」')
                  : '收货入账成功');
            if (!editRec && savedRec) {
              if (_filters.zone !== 'ALL' && savedRec.zone !== _filters.zone) _filters.zone = 'ALL';
              if (_filters.business_type !== 'ALL' && (savedRec.business_type || 'scrap') !== _filters.business_type) _filters.business_type = 'ALL';
              if (_filters.stock_status !== 'ALL') _filters.stock_status = 'ALL';
              if (_filters.settle_status !== 'ALL') _filters.settle_status = 'ALL';
              if (_filters.q) _filters.q = '';
            }
            U.toast(okMsg, 'success');
            renderView();
            if (openReceiptAfter && savedRec) {
              setTimeout(function () { showReceiptPreviewModal(savedRec); }, 80);
            }
          }).catch(function (err) {
            _savingOrder = false;
            if (btnSave1) btnSave1.disabled = false;
            if (btnSave2) btnSave2.disabled = false;
            U.toast(err.message || '保存失败', 'error');
          });
        }

        root.querySelector('#dr-cancel').onclick = U.closeModal;
        root.querySelector('#dr-save-only').onclick = function () { handleSubmit(false); };
        root.querySelector('#dr-save-receipt').onclick = function () { handleSubmit(true); };
        root.querySelector('#dr-order-form').onsubmit = function (ev) {
          ev.preventDefault();
          handleSubmit(false);
        };
      }
    });
  }

  /* ---------- Build Crisp Commercial Table & Mobile Cards ---------- */
  function buildLedgerMarkup(filtered, isPro, u, boss, perms, storeMap) {
    var tableRowsHtml = '';
    var mobileCardsHtml = '';
    var colSpan = isPro ? 7 : 6;
    if (!filtered.length) {
      var emptyHtml =
        '<div style="padding:36px 16px;text-align:center;">' +
          '<div style="color:#94A3B8;margin-bottom:8px;">' + U.icon('package', 34) + '</div>' +
          '<div style="font-size:14px;font-weight:700;color:#475569;margin-bottom:4px;">暂无符合条件的收货单据</div>' +
          '<div style="font-size:12.5px;color:#94A3B8;margin-bottom:14px;">点击下方按钮 5 秒开出一张新收货单，或调整筛选条件</div>' +
          '<button type="button" class="btn btn-gold btn-sm act-empty-new">' + U.icon('plus', 14) + ' 立即开收货单</button>' +
        '</div>';
      tableRowsHtml = '<tr><td colspan="' + colSpan + '">' + emptyHtml + '</td></tr>';
      mobileCardsHtml = emptyHtml;
      return { tableRowsHtml: tableRowsHtml, mobileCardsHtml: mobileCardsHtml };
    }

    filtered.forEach(function (r) {
      var th = State.getZoneThemeByName(r.zone);
      var stName = (storeMap[r.store_id] && storeMap[r.store_id].name) || '—';
      var st = U.getStockStats(r);
      var settleBadge = r.settle_status === '已结清' ? 'badge-green' : (r.settle_status === '未结算' ? 'badge-red' : 'badge-amber');
      var stockBadge = st.isShippedOut ? 'badge-blue' : (st.isPartial ? 'badge-amber' : 'badge-gray');
      var canEdit = boss || (r.salesperson_id === u.id && r.settle_status !== '已结清');
      var isInv = r.business_type === 'inventory' || (!U.isWeightUnit(r.weight_unit) && r.weight_unit !== '批');
      var dispUnit = st.dispUnit;
      var curRem = st.remainingQty;
      var specLine = [r.part_number, r.brand, r.package_type, r.date_code ? ('DC:' + r.date_code) : '', r.condition_grade, r.warehouse_bin ? ('仓:' + r.warehouse_bin) : ''].filter(Boolean).join(' · ');
      var safePhoto = U.safePhotoUrl(r.photo_data);
      var thumbHtml = safePhoto
        ? '<img src="' + U.escHtml(safePhoto) + '" class="row-thumb act-photo" data-id="' + r.id + '" title="点击查看货品照片" alt="图">'
        : '';

      var actionsHtml =
        '<button type="button" class="act-btn act-png" data-id="' + r.id + '">凭证</button>' +
        (r.debt_amount > 0 && perms.can_record_payment ? ('<button type="button" class="act-btn act-btn-pay act-pay" data-id="' + r.id + '">付款</button>') : '') +
        (curRem > 0.0001 ? ('<button type="button" class="act-btn act-btn-out act-outbound" data-id="' + r.id + '">出库</button>') : '') +
        (st.hasOutbound ? ('<button type="button" class="act-btn act-btn-hist act-out-history" data-id="' + r.id + '">记录' + (st.logs.length > 0 ? ('(' + st.logs.length + ')') : '') + '</button>') : '') +
        (canEdit ? ('<button type="button" class="act-btn act-btn-muted act-edit" data-id="' + r.id + '">改</button>') : '') +
        (boss ? ('<button type="button" class="act-btn act-btn-danger act-del" data-id="' + r.id + '">删</button>') : '');

      var qKw = (_filters.q || '').trim();
      var hl = function (txt) { return U.highlightMatch(txt, qKw); };
      var snapShown = (boss || perms.can_view_cost_strategy) ? (r.strategy_snapshot || '') : '';
      var subMetaText = [r.receive_date, specLine, r.notes].filter(Boolean).join(' · ');

      // Visual stock progress block (crystal clear for "100盘卖50盘", "5000颗卖1000颗", or "已全出")
      var desktopStockProgHtml = '';
      if (st.isPartial) {
        desktopStockProgHtml =
          '<div class="stock-prog-inline act-out-history" data-id="' + r.id + '" title="点击查看分批出库明细">' +
            '<span class="sp-txt">已出 <b>' + U.fmtQty(st.shippedQty) + '</b> · 余 <b class="sp-rem">' + U.fmtQty(st.remainingQty) + '</b> ' + U.escHtml(dispUnit) + '</span>' +
            '<span class="sp-bar"><span style="width:' + st.pct + '%;"></span></span>' +
          '</div>';
      } else if (st.isShippedOut) {
        desktopStockProgHtml =
          '<div class="stock-prog-inline is-done act-out-history" data-id="' + r.id + '" title="点击查看出库历史明细">' +
            '<span class="sp-txt">已全出 ' + U.fmtQty(st.totalQty) + ' ' + U.escHtml(dispUnit) + (st.logs.length ? (' · ' + st.logs.length + '批') : '') + '</span>' +
          '</div>';
      }

      var statusStockLine = st.isPartial
        ? '<span class="badge badge-amber act-out-history" style="font-size:10.5px;padding:1px 6px;margin-top:4px;cursor:pointer;" data-id="' + r.id + '">部分出货 ' + st.pct + '%</span>'
        : (st.isShippedOut
          ? '<span class="badge badge-blue act-out-history" style="font-size:10.5px;padding:1px 6px;margin-top:4px;cursor:pointer;" data-id="' + r.id + '">已出库</span>'
          : '<div style="font-size:11px;color:#64748B;margin-top:3px;">' + U.escHtml(r.stock_status) + '</div>');

      if (!isPro) {
        tableRowsHtml +=
          '<tr>' +
            '<td><div style="display:flex;align-items:center;gap:10px;min-width:0;">' + thumbHtml +
              '<div style="min-width:0;">' +
                '<div style="font-weight:700;color:#0F1E36;display:flex;align-items:center;gap:6px;">' +
                  '<span class="cell-title-clamp">' + hl(r.item_name) + '</span>' +
                  (isInv ? '<span class="badge badge-blue" style="font-size:10.5px;padding:1px 6px;">电子库存</span>' : '') +
                '</div>' +
                '<div class="cell-sub-clamp" title="' + U.escHtml(subMetaText) + '">' + U.escHtml(r.receive_date) +
                  (specLine ? (' · <span style="color:#0F766E;">' + hl(specLine) + '</span>') : '') +
                  (r.notes ? (' · ' + hl(r.notes)) : '') +
                '</div>' +
              '</div>' +
            '</div></td>' +
            '<td class="num text-right col-num"><b>' + U.fmtQty(st.totalQty) + ' ' + U.escHtml(dispUnit) + '</b>' +
              '<div style="font-size:11px;color:#64748B;">' + (r.weight_unit === '批' ? '一口价' : (r.unit_price_per_kg > 0 ? U.orderPriceText(r.unit_price_per_kg, r.weight_unit) : '议价')) + '</div>' +
              desktopStockProgHtml +
            '</td>' +
            '<td class="num text-right col-num"><b>' + U.fmtMoney(r.amount) + '</b>' +
              (r.debt_amount > 0 ? ('<div class="up" style="font-size:11.5px;font-weight:700;white-space:nowrap;">欠 ' + U.fmtMoney(r.debt_amount) + '</div>') : '<div style="font-size:11px;color:#059669;white-space:nowrap;">已结清</div>') +
              (st.isPartial ? ('<div style="font-size:11px;color:#B45309;font-weight:600;white-space:nowrap;" title="按剩余在库数量折算的原单货值">在库余值 ' + U.fmtMoney(st.remainingValue) + '</div>') : '') +
            '</td>' +
            '<td class="col-client"><div class="cell-client-clamp" title="' + U.escHtml(r.client_name || '散客') + '">' + hl(r.client_name || '散客') + '</div></td>' +
            '<td class="col-status"><div><span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span></div>' + statusStockLine + '</td>' +
            '<td class="col-actions"><div class="action-btns">' + actionsHtml + '</div></td>' +
          '</tr>';
      } else {
        var proSubText = [specLine, snapShown, r.notes].filter(Boolean).join(' · ');
        var proPriceSub = r.weight_unit === '批'
          ? '统货一口价'
          : (r.unit_price_per_kg > 0 ? U.orderPriceText(r.unit_price_per_kg, r.weight_unit) : '议价');
        tableRowsHtml +=
          '<tr>' +
            '<td class="num" style="white-space:nowrap;width:128px;"><div><b>' + U.escHtml(r.receive_date) + '</b></div><div style="font-size:11px;color:#64748B;">' + hl(r.id) + '</div></td>' +
            '<td><div style="display:flex;align-items:center;gap:9px;min-width:0;">' + thumbHtml +
              '<div style="min-width:0;">' +
                '<div style="display:flex;align-items:center;gap:6px;flex-wrap:nowrap;">' +
                  '<span class="cell-title-clamp" style="font-weight:700;color:#0F1E36;">' + hl(r.item_name) + '</span>' +
                  '<span class="badge" style="font-size:10.5px;padding:1px 6px;background:' + th.bg + ';color:' + th.title + ';border:1px solid ' + th.border + ';">' + U.escHtml(r.zone) + '</span>' +
                  (isInv ? '<span class="badge badge-blue" style="font-size:10.5px;padding:1px 6px;">电子</span>' : '') +
                '</div>' +
                (proSubText ? ('<div class="cell-sub-clamp" title="' + U.escHtml(proSubText) + '">' + (specLine ? ('<span style="color:#0F766E;font-weight:600;">' + hl(specLine) + '</span>' + ((snapShown || r.notes) ? ' · ' : '')) : '') + hl([snapShown, r.notes].filter(Boolean).join(' · ')) + '</div>') : '') +
              '</div>' +
            '</div></td>' +
            '<td class="num text-right col-num"><b>' + U.fmtQty(st.totalQty) + ' ' + U.escHtml(dispUnit) + '</b><div style="font-size:11px;color:#64748B;">' + U.escHtml(proPriceSub) + '</div>' + desktopStockProgHtml + '</td>' +
            '<td class="num text-right col-num"><b>' + U.fmtMoney(r.amount) + '</b>' +
              (r.debt_amount > 0 ? ('<div class="up" style="font-size:11.5px;font-weight:700;white-space:nowrap;">欠 ' + U.fmtMoney(r.debt_amount) + '</div>') : '<div style="font-size:11px;color:#047857;white-space:nowrap;">已付 ' + U.fmtMoney(r.paid_amount) + '</div>') +
              (st.isPartial ? ('<div style="font-size:11px;color:#B45309;font-weight:600;white-space:nowrap;" title="按剩余在库数量折算的原单货值">在库余值 ' + U.fmtMoney(st.remainingValue) + '</div>') : '') +
            '</td>' +
            '<td class="col-client"><div style="display:flex;align-items:center;gap:4px;"><span class="cell-client-clamp" title="' + U.escHtml(r.client_name || '散客') + '">' + hl(r.client_name || '散客') + '</span>' + (r.client_tier === 'vip' ? '<span class="badge badge-gold" style="font-size:10px;padding:1px 5px;">VIP</span>' : '') + '</div><div style="font-size:11px;color:#64748B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:140px;">' + U.escHtml(stName) + ' · ' + U.escHtml(r.salesperson_name || '') + '</div></td>' +
            '<td class="col-status"><div><span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span></div>' + statusStockLine + '</td>' +
            '<td class="col-actions"><div class="action-btns">' + actionsHtml + '</div></td>' +
          '</tr>';
      }

      var mobQtySub = r.weight_unit === '批'
        ? '一口价'
        : (U.isWeightUnit(r.weight_unit) && r.weight_unit !== 'kg' ? ('折合 ' + U.fmtPrice(r.weight_kg, (r.weight_kg > 0 && r.weight_kg < 1) ? 5 : 2) + ' kg') : '');

      var mobileStockStripHtml = '';
      if (st.isPartial) {
        mobileStockStripHtml =
          '<div class="mobile-stock-strip act-out-history" data-id="' + r.id + '">' +
            '<div class="mss-row">' +
              '<span>分批出库 <b class="num">' + st.pct + '%</b> · 余值 <b class="num" style="color:#B45309;">' + U.fmtMoney(st.remainingValue) + '</b></span>' +
              '<span class="num">已出 <b>' + U.fmtQty(st.shippedQty) + '</b> · 余 <b style="color:#B45309;">' + U.fmtQty(st.remainingQty) + ' ' + U.escHtml(dispUnit) + '</b></span>' +
            '</div>' +
            '<div class="mss-bar"><div style="width:' + st.pct + '%;"></div></div>' +
          '</div>';
      } else if (st.isShippedOut) {
        mobileStockStripHtml =
          '<div class="mobile-stock-strip is-done act-out-history" data-id="' + r.id + '">' +
            '<div class="mss-row">' +
              '<span>已全部出库（共 ' + U.fmtQty(st.totalQty) + ' ' + U.escHtml(dispUnit) + '）</span>' +
              '<span>查出库明细 &rsaquo;</span>' +
            '</div>' +
          '</div>';
      }

      mobileCardsHtml +=
        '<div class="record-card">' +
          '<div class="record-card-head">' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' + thumbHtml +
              '<div style="min-width:0;">' +
                '<div class="record-card-title">' + hl(r.item_name) + '</div>' +
                '<div class="record-card-id">' + U.escHtml(r.receive_date) + (r.client_name ? (' · ' + hl(r.client_name)) : '') + (isPro ? (' · ' + U.escHtml(stName)) : '') + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="flex-row">' +
              (st.isShippedOut ? '<span class="badge badge-blue">已出库</span>' : (st.isPartial ? '<span class="badge badge-amber">部分出货</span>' : (isInv ? '<span class="badge badge-blue">电子</span>' : ''))) +
              '<span class="badge ' + settleBadge + '">' + U.escHtml(r.settle_status) + '</span>' +
            '</div>' +
          '</div>' +
          (specLine ? ('<div style="font-size:12px;color:#0F766E;font-weight:600;margin-bottom:6px;">' + hl(specLine) + '</div>') : '') +
          mobileStockStripHtml +
          '<div class="record-card-grid">' +
            '<div class="record-card-kv"><span>原入库量</span><strong>' + U.fmtQty(st.totalQty) + ' ' + U.escHtml(dispUnit) + (mobQtySub ? (' · ' + U.escHtml(mobQtySub)) : '') + '</strong></div>' +
            '<div class="record-card-kv"><span>货款总额</span><strong>' + U.fmtMoney(r.amount) + '</strong></div>' +
            '<div class="record-card-kv"><span>卖货客户</span><strong>' + hl(r.client_name || '散客') + (isPro && r.client_tier === 'vip' ? ' [VIP]' : '') + '</strong></div>' +
            '<div class="record-card-kv"><span>结款情况</span><strong class="' + (r.debt_amount > 0 ? 'up' : 'down') + '">' + (r.debt_amount > 0 ? ('欠 ' + U.fmtMoney(r.debt_amount)) : '已全额结清') + '</strong></div>' +
          '</div>' +
          (r.notes ? ('<div style="font-size:12px;color:#475569;margin-top:6px;">备注：' + hl(r.notes) + '</div>') : '') +
          '<div class="record-card-actions">' + actionsHtml + '</div>' +
        '</div>';
    });

    return { tableRowsHtml: tableRowsHtml, mobileCardsHtml: mobileCardsHtml };
  }

  /* ==========================================================================
     MAIN EXECUTIVE WORKBENCH RENDER
     ========================================================================== */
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
    var allVisible = State.getVisibleRecords();
    var filtered = getFilteredRecords();

    // Compute Executive KPI Metrics (true remaining-ratio valuation for partial outbound!)
    var today = U.todayStr();
    var currMonth = today.slice(0, 7);
    var todayCount = 0, todayAmt = 0, monthAmt = 0, stockAmt = 0, stockCnt = 0, stockWt = 0, partialCnt = 0, outboundCnt = 0, unpaidAmt = 0, unpaidCnt = 0;
    var zoneStats = {};
    zones.forEach(function (z) { zoneStats[z.name] = { count: 0, amt: 0 }; });
    allVisible.forEach(function (r) {
      var st = U.getStockStats(r);
      if (r.receive_date === today) { todayCount++; todayAmt += U.num(r.amount, 0); }
      if ((r.receive_date || '').slice(0, 7) === currMonth) { monthAmt += U.num(r.amount, 0); }
      if (st.inStock) {
        stockCnt++;
        stockAmt = U.round2(stockAmt + st.remainingValue);
        stockWt = U.round3(stockWt + U.num(r.weight_kg, 0) * st.remRatio);
        if (st.isPartial) partialCnt++;
      }
      if (st.hasOutbound) outboundCnt++;
      if (U.num(r.debt_amount, 0) > 0) { unpaidCnt++; unpaidAmt += U.num(r.debt_amount, 0); }
      if (!zoneStats[r.zone]) zoneStats[r.zone] = { count: 0, amt: 0 };
      zoneStats[r.zone].count += 1;
      zoneStats[r.zone].amt += U.num(r.amount, 0);
    });

    // Pro Mode Zone Filter Pills (clean subtle dot badges, zero rainbow noise)
    var zonePillsHtml = '';
    if (isPro) {
      zonePillsHtml =
        '<div class="zone-filter-pills" id="zone-filter-pills">' +
          '<button type="button" class="zf-pill ' + (_filters.zone === 'ALL' ? 'active' : '') + '" data-zone="ALL">' +
            '<span>全部货区</span><span class="zf-meta">' + allVisible.length + ' 笔</span>' +
          '</button>' +
          zones.map(function (z) {
            var th = U.getZoneTheme(z.color_index);
            var st = zoneStats[z.name] || { count: 0, amt: 0 };
            return '<button type="button" class="zf-pill ' + (_filters.zone === z.name ? 'active' : '') + '" data-zone="' + U.escHtml(z.name) + '">' +
              '<span class="zf-dot" style="background:' + th.accent + ';"></span>' +
              '<span>' + U.escHtml(z.name) + '</span>' +
              '<span class="zf-meta">' + st.count + '</span>' +
            '</button>';
          }).join('') +
        '</div>';
    }

    // Salesperson dropdown for Pro Mode Boss
    var salesMap = {};
    allVisible.forEach(function (r) { if (r.salesperson_id) salesMap[r.salesperson_id] = r.salesperson_name || r.salesperson_id; });
    var salesOpts = '<option value="ALL">全部业务员</option>' + Object.keys(salesMap).map(function (sid) {
      return '<option value="' + sid + '" ' + (_filters.salesperson_id === sid ? 'selected' : '') + '>' + U.escHtml(salesMap[sid]) + '</option>';
    }).join('');

    var isAllChip = _filters.stock_status === 'ALL' && _filters.settle_status === 'ALL' && _filters.business_type === 'ALL';
    var ledger = buildLedgerMarkup(filtered, isPro, u, boss, perms, storeMap);
    var filteredAmt = U.round2(filtered.reduce(function (a, r) { return a + U.num(r.amount, 0); }, 0));
    var filteredRemAmt = U.round2(filtered.reduce(function (a, r) { return a + U.getStockStats(r).remainingValue; }, 0));
    var filteredShipAmt = U.round2(filtered.reduce(function (a, r) { return a + U.getStockStats(r).shippedCostValue; }, 0));
    var filteredDebtAmt = U.round2(filtered.reduce(function (a, r) { return a + U.num(r.debt_amount, 0); }, 0));

    // Align toolbar summary metric with the active filter so top KPI & list summary ALWAYS reconcile 100%
    var summaryLabel = '收货总额';
    var summaryVal = filteredAmt;
    var summaryTitle = '';
    if (_filters.settle_status === 'UNPAID_ANY') {
      summaryLabel = '未结欠款';
      summaryVal = filteredDebtAmt;
      summaryTitle = '所选单据原收货总额 ' + U.fmtMoney(filteredAmt);
    } else if (_filters.stock_status === 'IN_STOCK_ANY' || _filters.stock_status === '在库') {
      summaryLabel = '在库余值';
      summaryVal = filteredRemAmt;
      if (Math.abs(filteredAmt - filteredRemAmt) > 0.005) {
        summaryTitle = '按剩余库存折算（原收货单总额 ' + U.fmtMoney(filteredAmt) + '，其中已出部分 ' + U.fmtMoney(U.round2(filteredAmt - filteredRemAmt)) + '）';
      }
    } else if (_filters.stock_status === 'OUTBOUND_ANY' || _filters.stock_status === '已出货' || _filters.stock_status === '部分出货') {
      summaryLabel = '已出成本';
      summaryVal = filteredShipAmt;
      if (Math.abs(filteredAmt - filteredShipAmt) > 0.005) {
        summaryTitle = '仅计已出库部分进货成本（原单总额 ' + U.fmtMoney(filteredAmt) + '，仍在库 ' + U.fmtMoney(filteredRemAmt) + '）';
      }
    }

    // New-account 3-step starter card (only real non-demo tenants with < 2 records and not dismissed)
    var tenantCode = State.getActiveTenantCode();
    var obKey = 'jinpan_ob_dismissed_' + tenantCode;
    var obDismissed = false;
    try { obDismissed = localStorage.getItem(obKey) === '1'; } catch (e) {}
    var showStarter = !State.isDemoSandbox() && allVisible.length < 2 && !obDismissed;
    var starterHtml = '';
    if (showStarter) {
      var bucketNow = State.getTenantBucket();
      var brandDone = !!(bucketNow && bucketNow.tenant && bucketNow.tenant.contact_phone && bucketNow.tenant.contact_phone !== '待设置');
      var firstOrderDone = allVisible.length >= 1;
      starterHtml =
        '<div class="ob-starter-card" id="ob-starter-card">' +
          '<div class="ob-starter-head">' +
            '<div class="ob-starter-title">' + U.icon('zap', 15) + '<span>新账本 3 步快速上手（约 1 分钟）</span></div>' +
            '<div class="ob-starter-actions">' +
              '<button type="button" class="btn btn-xs btn-outline" id="btn-ob-dismiss">不再提示</button>' +
            '</div>' +
          '</div>' +
          '<div class="ob-steps-grid">' +
            (boss ? (
              '<div class="ob-step-item ' + (brandDone ? 'is-done' : '') + '" id="ob-step-brand" style="cursor:pointer;">' +
                '<div class="ob-step-top"><span class="ob-step-num">' + (brandDone ? '✓' : '1') + '</span><span class="ob-step-name">1. 改成您的档口招牌</span></div>' +
                '<div class="ob-step-desc">修改公司名与电话，微信凭证立刻印您的招牌</div>' +
                '<button type="button" class="ob-step-cta">' + (brandDone ? '已设置 · 去修改 →' : '去设置 →') + '</button>' +
              '</div>'
            ) : (
              '<div class="ob-step-item" id="ob-step-market" style="cursor:pointer;">' +
                '<div class="ob-step-top"><span class="ob-step-num">1</span><span class="ob-step-name">1. 查看实时金属行情</span></div>' +
                '<div class="ob-step-desc">24h 国际现货 + 10 大国内期货参考价随时查</div>' +
                '<button type="button" class="ob-step-cta">看行情 →</button>' +
              '</div>'
            )) +
            '<div class="ob-step-item ' + (firstOrderDone ? 'is-done' : '') + '" id="ob-step-order" style="cursor:pointer;">' +
              '<div class="ob-step-top"><span class="ob-step-num">' + (firstOrderDone ? '✓' : '2') + '</span><span class="ob-step-name">2. 试开第 1 张收货单</span></div>' +
              '<div class="ob-step-desc">支持按斤/公斤/颗/盘/一口价，入账即出高清凭证</div>' +
              '<button type="button" class="ob-step-cta">' + (firstOrderDone ? '已开单 · 再记一笔 →' : '记一笔 →') + '</button>' +
            '</div>' +
            '<div class="ob-step-item">' +
              '<div class="ob-step-top"><span class="ob-step-num">3</span><span class="ob-step-name">3. 手机电脑用同一企业号同步</span></div>' +
              '<div class="ob-step-desc">企业号：<b class="num">' + U.escHtml(tenantCode) + '</b> · 顶部可随时切专业模式</div>' +
              '<button type="button" class="ob-step-cta" id="ob-step-copy-code">复制企业号</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    root.innerHTML =
      // 0) Mobile-only non-sticky 3-metal live mini ribbon (scrolls naturally, zero sticky bloat)
      '<div class="mobile-mini-ticker" id="mobile-mini-ticker"></div>' +

      starterHtml +

      // 1) Calm 3-Card Executive KPI Strip (Desktop: 3 cols | Mobile: 1 Hero + 2 Tiles)
      '<div class="exec-kpi-grid">' +
        '<div class="exec-kpi-card">' +
          '<div>' +
            '<div class="ek-label">今日收货额</div>' +
            '<div class="ek-val">' + U.fmtMoney(todayAmt) + '</div>' +
            '<div class="ek-sub">今日 ' + todayCount + ' 笔 · 本月累计 ' + U.fmtMoney(monthAmt) + '</div>' +
          '</div>' +
          '<div class="ek-icon gold">' + U.icon('package', 20) + '</div>' +
        '</div>' +
        '<div class="exec-kpi-card clickable ' + (_filters.stock_status === 'IN_STOCK_ANY' ? 'active-filter' : '') + '" id="ek-stock-card" title="点击快速筛选当前在库货品">' +
          '<div>' +
            '<div class="ek-label">当前在库货值</div>' +
            '<div class="ek-val">' + U.fmtMoney(stockAmt) + '</div>' +
            '<div class="ek-sub">在库 ' + stockCnt + ' 批' + (partialCnt > 0 ? ('（含 ' + partialCnt + ' 批部分出）') : '') + (stockWt > 0 ? (' · ' + U.fmtWeightShort(stockWt)) : '') + '</div>' +
          '</div>' +
          '<div class="ek-icon blue">' + U.icon('layers', 20) + '</div>' +
        '</div>' +
        '<div class="exec-kpi-card clickable ' + (_filters.settle_status === 'UNPAID_ANY' ? 'active-filter' : '') + '" id="ek-unpaid-card" title="点击快速筛选未结欠款">' +
          '<div>' +
            '<div class="ek-label">未结欠款余额</div>' +
            '<div class="ek-val up">' + U.fmtMoney(unpaidAmt) + '</div>' +
            '<div class="ek-sub">' + unpaidCnt + ' 笔待付尾款 · 点击筛选</div>' +
          '</div>' +
          '<div class="ek-icon red">' + U.icon('wallet', 20) + '</div>' +
        '</div>' +
      '</div>' +

      // 2) Pro Mode Zone Filter Pills
      zonePillsHtml +

      // 3) Clean Workbench Ledger Card
      '<div class="card">' +
        '<div class="wb-toolbar">' +
          '<div class="wb-search-wrap ' + (_filters.q.trim() ? 'has-query' : '') + '">' +
            U.icon('search', 15) +
            '<input type="text" id="flt-q" placeholder="搜索货品、客户、料号、仓位、备注..." value="' + U.escHtml(_filters.q) + '">' +
            (_filters.q.trim() ? '<button type="button" class="wb-search-clear" id="btn-flt-q-clear" title="清空搜索">×</button>' : '') +
          '</div>' +
          '<div class="wb-filter-chips">' +
            '<button type="button" class="chip-filter ' + (isAllChip ? 'active' : '') + '" data-qchip="all">全部 (' + allVisible.length + ')</button>' +
            '<button type="button" class="chip-filter ' + (_filters.stock_status === 'IN_STOCK_ANY' || _filters.stock_status === '在库' ? 'active' : '') + '" data-qchip="instock">在库 (' + stockCnt + ')</button>' +
            '<button type="button" class="chip-filter ' + (_filters.stock_status === 'OUTBOUND_ANY' || _filters.stock_status === '已出货' || _filters.stock_status === '部分出货' ? 'active' : '') + '" data-qchip="outbound">已出库 (' + outboundCnt + ')</button>' +
            '<button type="button" class="chip-filter ' + (_filters.settle_status === 'UNPAID_ANY' ? 'active' : '') + '" data-qchip="unpaid">未结欠款' + (unpaidCnt > 0 ? (' (' + unpaidCnt + ')') : '') + '</button>' +
            '<button type="button" class="chip-filter ' + (_filters.business_type === 'inventory' ? 'active' : '') + '" data-qchip="inv">电子库存</button>' +
          '</div>' +
          '<div class="flex-row" style="margin-left:auto;">' +
            (!isPro ? ('<span class="wb-summary-inline num" title="' + U.escHtml(summaryTitle) + '">共 <b>' + filtered.length + '</b> 笔 · ' + summaryLabel + ' <b>' + U.fmtMoney(summaryVal) + '</b></span>') : '') +
            (isPro && boss ? '<button type="button" class="btn btn-xs btn-outline" id="btn-import-legacy">' + U.icon('upload', 13) + ' 导入旧账</button>' : '') +
          '</div>' +
        '</div>' +
        (_filters.q.trim() ? (
          '<div class="search-result-bar ' + (filtered.length ? '' : 'is-empty') + '">' +
            '<span>' + (filtered.length
              ? ('搜索「<b>' + U.escHtml(_filters.q.trim()) + '</b>」命中 <b class="num">' + filtered.length + '</b> 条单据 · ' + summaryLabel + ' <b class="num">' + U.fmtMoney(summaryVal) + '</b>')
              : ('未找到包含「<b>' + U.escHtml(_filters.q.trim()) + '</b>」的单据')) + '</span>' +
            '<button type="button" class="btn btn-xs btn-outline" id="btn-search-reset">清除搜索</button>' +
          '</div>'
        ) : '') +

        // Pro Mode secondary advanced filters (stores / salesperson / dates)
        (isPro ? (
          '<div class="filter-bar">' +
            (boss ? ('<select id="flt-store"><option value="ALL">全部门店</option>' + stores.map(function (s) { return '<option value="' + s.id + '" ' + (_filters.store_id === s.id ? 'selected' : '') + '>' + U.escHtml(s.name) + '</option>'; }).join('') + '</select>') : '') +
            (boss ? ('<select id="flt-sales">' + salesOpts + '</select>') : '') +
            '<select id="flt-stock">' +
              '<option value="ALL">库存状态：全部</option>' +
              '<option value="IN_STOCK_ANY" ' + (_filters.stock_status === 'IN_STOCK_ANY' ? 'selected' : '') + '>当前在库（含部分出货）</option>' +
              '<option value="OUTBOUND_ANY" ' + (_filters.stock_status === 'OUTBOUND_ANY' ? 'selected' : '') + '>历史出库（部分+已全出）</option>' +
              '<option value="在库" ' + (_filters.stock_status === '在库' ? 'selected' : '') + '>仅完全在库</option>' +
              '<option value="部分出货" ' + (_filters.stock_status === '部分出货' ? 'selected' : '') + '>仅部分出货</option>' +
              '<option value="已出货" ' + (_filters.stock_status === '已出货' ? 'selected' : '') + '>仅已全部出库</option>' +
              '<option value="待检" ' + (_filters.stock_status === '待检' ? 'selected' : '') + '>待检</option>' +
            '</select>' +
            '<input type="date" id="flt-from" value="' + U.escHtml(_filters.date_from) + '" title="起始日期">' +
            '<input type="date" id="flt-to" value="' + U.escHtml(_filters.date_to) + '" title="截止日期">' +
            '<button type="button" class="btn btn-xs btn-outline" id="btn-flt-clear">重置筛选</button>' +
            '<span class="text-muted num" style="margin-left:auto;font-size:12px;" title="' + U.escHtml(summaryTitle) + '">当前 ' + filtered.length + ' 笔 · ' + summaryLabel + ' <b>' + U.fmtMoney(summaryVal) + '</b></span>' +
          '</div>'
        ) : '') +

        '<div class="table-wrap desktop-table-only">' +
          '<table class="data-table">' +
            (isPro
              ? '<thead><tr><th style="width:128px;">日期 / 单号</th><th>货品 / 货区与规格</th><th class="text-right col-num">数量 / 单价</th><th class="text-right col-num">总额 / 欠款</th><th class="col-client">客户 / 经手</th><th class="col-status">状态</th><th class="col-actions">操作</th></tr></thead>'
              : '<thead><tr><th>货品与日期</th><th class="text-right col-num">数量 / 单价</th><th class="text-right col-num">总额 / 欠款</th><th class="col-client">卖货客户</th><th class="col-status">状态</th><th class="col-actions">操作</th></tr></thead>'
            ) +
            '<tbody>' + ledger.tableRowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
        '<div class="mobile-cards" style="padding:10px;">' + ledger.mobileCardsHtml + '</div>' +
      '</div>';

    // Bind KPI unpaid quick toggle
    if (JinPan.Market && JinPan.Market.renderMobileMiniTicker) {
      JinPan.Market.renderMobileMiniTicker();
    }
    var btnObDismiss = root.querySelector('#btn-ob-dismiss');
    if (btnObDismiss) {
      btnObDismiss.onclick = function () {
        try { localStorage.setItem(obKey, '1'); } catch (e) {}
        var card = root.querySelector('#ob-starter-card');
        if (card) card.remove();
        U.toast('已收起新手引导', 'info');
      };
    }
    var obStepBrand = root.querySelector('#ob-step-brand');
    if (obStepBrand) {
      obStepBrand.onclick = function () {
        if (JinPan.App && JinPan.App.switchTab) JinPan.App.switchTab('admin', 'brand');
      };
    }
    var obStepMarket = root.querySelector('#ob-step-market');
    if (obStepMarket) {
      obStepMarket.onclick = function () {
        if (JinPan.App && JinPan.App.switchTab) JinPan.App.switchTab('market');
      };
    }
    var obStepOrder = root.querySelector('#ob-step-order');
    if (obStepOrder) {
      obStepOrder.onclick = function () { openOrderDrawer(null); };
    }
    var obCopyCode = root.querySelector('#ob-step-copy-code');
    if (obCopyCode) {
      obCopyCode.onclick = function (ev) {
        ev.stopPropagation();
        JinPan.Bridge.copyText(tenantCode, obCopyCode);
      };
    }
    var ekStock = root.querySelector('#ek-stock-card');
    if (ekStock) {
      ekStock.onclick = function () {
        _filters.stock_status = (_filters.stock_status === 'IN_STOCK_ANY') ? 'ALL' : 'IN_STOCK_ANY';
        renderView();
      };
    }
    var ekUnpaid = root.querySelector('#ek-unpaid-card');
    if (ekUnpaid) {
      ekUnpaid.onclick = function () {
        _filters.settle_status = (_filters.settle_status === 'UNPAID_ANY') ? 'ALL' : 'UNPAID_ANY';
        renderView();
      };
    }

    // Bind Zone Filter Pills
    root.querySelectorAll('#zone-filter-pills .zf-pill').forEach(function (pill) {
      pill.onclick = function () {
        _filters.zone = pill.getAttribute('data-zone');
        renderView();
      };
    });

    // Bind Quick Filter Chips
    root.querySelectorAll('[data-qchip]').forEach(function (chip) {
      chip.onclick = function () {
        var c = chip.getAttribute('data-qchip');
        if (c === 'all') {
          _filters.zone = 'ALL';
          _filters.stock_status = 'ALL';
          _filters.settle_status = 'ALL';
          _filters.business_type = 'ALL';
          _filters.store_id = 'ALL';
          _filters.salesperson_id = 'ALL';
          _filters.date_from = '';
          _filters.date_to = '';
          _filters.q = '';
        } else if (c === 'instock') {
          _filters.stock_status = (_filters.stock_status === 'IN_STOCK_ANY') ? 'ALL' : 'IN_STOCK_ANY';
        } else if (c === 'outbound') {
          _filters.stock_status = (_filters.stock_status === 'OUTBOUND_ANY') ? 'ALL' : 'OUTBOUND_ANY';
        } else if (c === 'unpaid') {
          _filters.settle_status = (_filters.settle_status === 'UNPAID_ANY') ? 'ALL' : 'UNPAID_ANY';
        } else if (c === 'inv') {
          _filters.business_type = (_filters.business_type === 'inventory') ? 'ALL' : 'inventory';
        }
        renderView();
      };
    });

    // Bind Primary New Order CTAs & Legacy Import
    var btnNew = root.querySelector('#btn-workbench-new-order');
    if (btnNew) btnNew.onclick = function () { openOrderDrawer(null); };
    root.querySelectorAll('.act-empty-new').forEach(function (b) {
      b.onclick = function () { openOrderDrawer(null); };
    });
    var btnImp = root.querySelector('#btn-import-legacy');
    if (btnImp) btnImp.onclick = triggerLegacyImport;

    // Bind search (preserving focus & caret!) & Pro filters
    var fltQEl = root.querySelector('#flt-q');
    if (fltQEl) {
      fltQEl.oninput = function () {
        var pos = fltQEl.selectionStart;
        _filters.q = fltQEl.value;
        renderView();
        var nextQ = root.querySelector('#flt-q');
        if (nextQ) {
          nextQ.focus();
          try { nextQ.setSelectionRange(pos, pos); } catch (e) {}
        }
      };
    }
    var clearSearchFn = function () {
      _filters.q = '';
      renderView();
      var nextQ = root.querySelector('#flt-q');
      if (nextQ) nextQ.focus();
    };
    var btnQClr = root.querySelector('#btn-flt-q-clear');
    if (btnQClr) btnQClr.onclick = clearSearchFn;
    var btnSRes = root.querySelector('#btn-search-reset');
    if (btnSRes) btnSRes.onclick = clearSearchFn;

    var bindFlt = function (sel, key, evt) {
      var el = root.querySelector(sel);
      if (el) el[evt || 'onchange'] = function () { _filters[key] = el.value; renderView(); };
    };
    bindFlt('#flt-store', 'store_id');
    bindFlt('#flt-sales', 'salesperson_id');
    bindFlt('#flt-stock', 'stock_status');
    bindFlt('#flt-from', 'date_from');
    bindFlt('#flt-to', 'date_to');
    var btnClear = root.querySelector('#btn-flt-clear');
    if (btnClear) {
      btnClear.onclick = function () {
        _filters = { zone: 'ALL', business_type: 'ALL', store_id: 'ALL', salesperson_id: 'ALL', stock_status: 'ALL', settle_status: 'ALL', date_from: '', date_to: '', q: '' };
        renderView();
      };
    }

    // Bind Row & Card Actions
    root.querySelectorAll('.act-photo').forEach(function (img) {
      img.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === img.getAttribute('data-id'); });
        if (rec) showPhotoLightbox(rec);
      };
    });
    root.querySelectorAll('.act-edit').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (rec) openOrderDrawer(rec);
      };
    });
    root.querySelectorAll('.act-outbound').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (rec) showPartialOutboundModal(rec);
      };
    });
    root.querySelectorAll('.act-out-history').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (rec) showOutboundHistoryModal(rec);
      };
    });
    root.querySelectorAll('.act-pay').forEach(function (b) {
      b.onclick = function () {
        var rec = allVisible.find(function (r) { return r.id === b.getAttribute('data-id'); });
        if (rec) showQuickPaymentModal(rec);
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
        if (State.isLicenseLocked()) {
          if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          return;
        }
        var id = b.getAttribute('data-id');
        var rec = allVisible.find(function (r) { return r.id === id; });
        var dispU = rec ? (rec.weight_unit === 'jin' ? '斤' : rec.weight_unit) : '';
        U.confirmAction({
          title: '确认删除收货单',
          message: '删除后该收货单将从工作台移除，请核对以下信息再确认：',
          details: rec ? [
            { label: '货品名称', value: rec.item_name },
            { label: '数量 / 重量', value: rec.weight_value + ' ' + dispU },
            { label: '卖货客户', value: rec.client_name || '散客' },
            { label: '货款总额', value: U.fmtMoney(rec.amount), cls: 'num up' }
          ] : [{ label: '单号', value: id }],
          warnNote: '提示：如需留底可先点击「凭证」保存图片。',
          confirmText: '确认删除',
          danger: true,
          onConfirm: function () {
            Api.deleteRecord(id).then(function () {
              U.toast('收货单已删除', 'info');
              renderView();
            }).catch(function (e) { U.toast(e.message, 'error'); });
          }
        });
      };
    });
  }

  function prefillFromEstimator(calc) {
    if (!State.isProMode() && JinPan.App && JinPan.App.toggleUiMode) {
      JinPan.App.toggleUiMode('pro', true);
    }
    renderView();
    setTimeout(function () {
      openOrderDrawer(null, calc);
      U.toast('已将行情测算单价带入开单抽屉', 'success');
    }, 60);
  }

  JinPan.Receiving = {
    renderView: renderView,
    openOrderDrawer: openOrderDrawer,
    showQuickPaymentModal: showQuickPaymentModal,
    prefillFromEstimator: prefillFromEstimator,
    triggerLegacyImport: triggerLegacyImport
  };
})(window);
