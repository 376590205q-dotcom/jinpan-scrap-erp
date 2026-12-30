/* ==========================================================================
   金算盘 Pro — Business Reports, SVG Visualizations & Excel/CSV Export
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Bridge = JinPan.Bridge;

  var _repFilter = {
    date_from: U.daysAgoStr(30),
    date_to: U.todayStr(),
    store_id: 'ALL',
    deduct_daily: true
  };

  function computeReportData() {
    var allRecs = State.getVisibleRecords();
    var allPays = State.getVisiblePayments();
    var allDaily = State.getDailyLedger ? State.getDailyLedger() : [];
    var stores = State.getActiveStores();
    var storeMap = State.getStoreMap();

    var recs = allRecs.filter(function (r) {
      if (_repFilter.store_id !== 'ALL' && r.store_id !== _repFilter.store_id) return false;
      if (_repFilter.date_from && r.receive_date < _repFilter.date_from) return false;
      if (_repFilter.date_to && r.receive_date > _repFilter.date_to) return false;
      return true;
    });
    var pays = allPays.filter(function (p) {
      if (_repFilter.store_id !== 'ALL' && p.store_id !== _repFilter.store_id) return false;
      if (_repFilter.date_from && p.pay_date < _repFilter.date_from) return false;
      if (_repFilter.date_to && p.pay_date > _repFilter.date_to) return false;
      return true;
    });
    var dailyExpenses = allDaily.filter(function (d) {
      if (d.entry_type !== 'expense') return false;
      if (_repFilter.date_from && d.entry_date < _repFilter.date_from) return false;
      if (_repFilter.date_to && d.entry_date > _repFilter.date_to) return false;
      return true;
    });

    var totalWt = 0, totalAmt = 0, totalPaid = 0, totalDebt = 0;
    var metalWt = 0, metalAmt = 0;
    var shippedCostTotal = 0, inStockValTotal = 0;
    var byDate = {}, byZone = {}, byStore = {}, bySales = {}, byClientDebt = {};
    var itemProfits = [];

    stores.forEach(function (s) {
      byStore[s.id] = { id: s.id, name: s.name, count: 0, weight_kg: 0, amount: 0, paid: 0, debt: 0, collection: 0 };
    });

    recs.forEach(function (r) {
      var st = U.getStockStats(r);
      totalWt += U.num(r.weight_kg, 0);
      totalAmt += U.num(r.amount, 0);
      if (U.num(r.weight_kg, 0) > 0) {
        metalWt += U.num(r.weight_kg, 0);
        metalAmt += U.num(r.amount, 0);
      }
      totalPaid += U.num(r.paid_amount, 0);
      totalDebt += U.num(r.debt_amount, 0);
      shippedCostTotal = U.round2(shippedCostTotal + st.shippedCostValue);
      inStockValTotal = U.round2(inStockValTotal + st.remainingValue);

      if (st.totalSaleAmt > 0) {
        var iProfit = U.round2(st.totalSaleAmt - st.shippedCostValue);
        var iMargin = st.totalSaleAmt > 0 ? U.round2((iProfit / st.totalSaleAmt) * 100) : 0;
        itemProfits.push({
          id: r.id,
          item_name: r.item_name,
          shipped_label: U.fmtQty(st.shippedQty) + ' ' + st.dispUnit,
          shipped_cost: st.shippedCostValue,
          sale_amt: st.totalSaleAmt,
          profit: iProfit,
          margin_pct: iMargin,
          batch_count: st.logs.length
        });
      }

      byDate[r.receive_date] = (byDate[r.receive_date] || 0) + U.num(r.amount, 0);
      byZone[r.zone] = (byZone[r.zone] || 0) + U.num(r.amount, 0);

      if (!byStore[r.store_id]) {
        byStore[r.store_id] = { id: r.store_id, name: (storeMap[r.store_id] && storeMap[r.store_id].name) || r.store_id, count: 0, weight_kg: 0, amount: 0, paid: 0, debt: 0, collection: 0 };
      }
      byStore[r.store_id].count += 1;
      byStore[r.store_id].weight_kg += U.num(r.weight_kg, 0);
      byStore[r.store_id].amount += U.num(r.amount, 0);
      byStore[r.store_id].paid += U.num(r.paid_amount, 0);
      byStore[r.store_id].debt += U.num(r.debt_amount, 0);

      var sname = r.salesperson_name || '未知';
      if (!bySales[sname]) bySales[sname] = { name: sname, count: 0, weight_kg: 0, amount: 0 };
      bySales[sname].count += 1;
      bySales[sname].weight_kg += U.num(r.weight_kg, 0);
      bySales[sname].amount += U.num(r.amount, 0);

      if (r.debt_amount > 0) {
        var cname = r.client_name || '散客';
        byClientDebt[cname] = (byClientDebt[cname] || 0) + U.num(r.debt_amount, 0);
      }
    });

    var totalCollection = 0;
    var collectionCount = 0;
    pays.forEach(function (p) {
      if (p.direction === 'receivable_in') {
        totalCollection = U.round2(totalCollection + U.num(p.amount, 0));
        collectionCount++;
        if (byStore[p.store_id]) byStore[p.store_id].collection += U.num(p.amount, 0);
      }
    });

    var dailyExpenseTotal = U.round2(dailyExpenses.reduce(function (s, d) { return s + U.num(d.amount, 0); }, 0));
    var estGrossProfit = U.round2(totalCollection - shippedCostTotal);
    var estNetProfit = U.round2(estGrossProfit - (_repFilter.deduct_daily ? dailyExpenseTotal : 0));
    var estMarginPct = totalCollection > 0 ? U.round2((estGrossProfit / totalCollection) * 100) : 0;

    itemProfits.sort(function (a, b) { return b.profit - a.profit; });

    var dateSeries = Object.keys(byDate).sort().map(function (d) { return { d: d, v: U.round2(byDate[d]) }; });
    var zoneSeries = Object.keys(byZone).map(function (z) {
      var th = State.getZoneThemeByName(z);
      return { name: z, value: U.round2(byZone[z]), color: th.accent };
    }).sort(function (a, b) { return b.value - a.value; });
    var storeStats = Object.keys(byStore).map(function (k) { return byStore[k]; }).sort(function (a, b) { return b.amount - a.amount; });
    var salesRank = Object.keys(bySales).map(function (k) { return bySales[k]; }).sort(function (a, b) { return b.amount - a.amount; });
    var debtRank = Object.keys(byClientDebt).map(function (k) { return { name: k, debt: U.round2(byClientDebt[k]) }; }).sort(function (a, b) { return b.debt - a.debt; });

    return {
      recs: recs,
      pays: pays,
      totalWt: U.round2(totalWt),
      totalAmt: U.round2(totalAmt),
      metalWt: U.round2(metalWt),
      metalAmt: U.round2(metalAmt),
      totalPaid: U.round2(totalPaid),
      totalDebt: U.round2(totalDebt),
      totalCollection: U.round2(totalCollection),
      collectionCount: collectionCount,
      shippedCostTotal: U.round2(shippedCostTotal),
      inStockValTotal: U.round2(inStockValTotal),
      dailyExpenseTotal: dailyExpenseTotal,
      dailyExpenseCount: dailyExpenses.length,
      estGrossProfit: estGrossProfit,
      estNetProfit: estNetProfit,
      estMarginPct: estMarginPct,
      itemProfits: itemProfits,
      dateSeries: dateSeries,
      zoneSeries: zoneSeries,
      storeStats: storeStats,
      salesRank: salesRank,
      debtRank: debtRank
    };
  }

  function renderDailyBarSvg(series) {
    if (!series.length) return '<div class="text-muted text-center" style="padding:40px 0;">所选日期范围内无收货记录</div>';
    var W = 580, H = 220, padL = 56, padR = 14, padT = 18, padB = 32;
    var maxV = Math.max.apply(null, series.map(function (s) { return s.v; })) || 1;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var barW = Math.min(36, Math.max(10, (plotW / series.length) * 0.62));
    var step = plotW / series.length;

    var grid = '';
    for (var i = 0; i <= 3; i++) {
      var gy = padT + (i / 3) * plotH;
      var gv = maxV * (1 - i / 3);
      grid += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#E2E8F0" stroke-dasharray="3,3"/>';
      grid += '<text x="' + (padL - 6) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#64748B" font-size="10.5">' + (gv >= 10000 ? (gv / 10000).toFixed(1) + '万' : gv.toFixed(0)) + '</text>';
    }

    var bars = series.map(function (s, idx) {
      var bh = (s.v / maxV) * plotH;
      var x = padL + idx * step + (step - barW) / 2;
      var y = padT + plotH - bh;
      var lbl = (series.length <= 10 || idx % Math.ceil(series.length / 8) === 0 || idx === series.length - 1) ? s.d.slice(5) : '';
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, bh).toFixed(1) + '" rx="4" fill="url(#repBarGrad)">' +
        '<title>' + s.d + ': ' + U.fmtMoney(s.v) + '</title></rect>' +
        (lbl ? ('<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" fill="#64748B" font-size="10.5">' + lbl + '</text>') : '');
    }).join('');

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;">' +
      '<defs><linearGradient id="repBarGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#D4A648"/><stop offset="100%" stop-color="#0F1E36"/></linearGradient></defs>' +
      grid + bars +
    '</svg>';
  }

  function renderZoneDonutSvg(zoneSeries, totalAmt) {
    if (!zoneSeries.length || totalAmt <= 0) return '<div class="text-muted text-center" style="padding:40px 0;">暂无货区金额数据</div>';
    var R = 74, CX = 95, CY = 95, C = 2 * Math.PI * R;
    var offset = 0;
    var circles = zoneSeries.map(function (z) {
      var pct = z.value / totalAmt;
      var len = pct * C;
      var seg = '<circle cx="' + CX + '" cy="' + CY + '" r="' + R + '" fill="none" stroke="' + z.color + '" stroke-width="26" stroke-dasharray="' + len.toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + CX + ' ' + CY + ')"><title>' + U.escHtml(z.name) + ': ' + U.fmtMoney(z.value) + '</title></circle>';
      offset += len;
      return seg;
    }).join('');

    var legend = zoneSeries.map(function (z) {
      var pct = ((z.value / totalAmt) * 100).toFixed(1);
      return '<div class="flex-between" style="font-size:12.5px;margin-bottom:7px;">' +
        '<span style="display:flex;align-items:center;gap:7px;"><i style="width:11px;height:11px;border-radius:3px;background:' + z.color + ';display:inline-block;"></i><b>' + U.escHtml(z.name) + '</b></span>' +
        '<span class="num">' + U.fmtMoney(z.value) + ' <span class="text-muted">(' + pct + '%)</span></span>' +
      '</div>';
    }).join('');

    return '<div style="display:grid;grid-template-columns:195px 1fr;gap:14px;align-items:center;">' +
      '<svg viewBox="0 0 190 190" style="width:190px;height:190px;margin:0 auto;">' +
        circles +
        '<text x="' + CX + '" y="' + (CY - 6) + '" text-anchor="middle" fill="#64748B" font-size="11">总货款</text>' +
        '<text x="' + CX + '" y="' + (CY + 14) + '" text-anchor="middle" fill="#0F1E36" font-weight="800" font-size="13.5">' + (totalAmt >= 10000 ? (totalAmt / 10000).toFixed(1) + '万' : U.fmtPrice(totalAmt, 0)) + '</text>' +
      '</svg>' +
      '<div>' + legend + '</div>' +
    '</div>';
  }

  function renderHorizontalBars(items, getName, getVal, getSub, color) {
    if (!items.length) return '<div class="text-muted text-center" style="padding:24px 0;">暂无数据</div>';
    var maxV = Math.max.apply(null, items.map(getVal)) || 1;
    return items.map(function (it) {
      var v = getVal(it);
      var pct = Math.max(2, (v / maxV) * 100);
      return '<div class="bar-row">' +
        '<div class="bar-row-head"><b>' + U.escHtml(getName(it)) + '</b><span class="num">' + U.fmtMoney(v) + ' <span class="text-muted" style="font-size:11.5px;">' + U.escHtml(getSub(it)) + '</span></span></div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + pct.toFixed(1) + '%;background:' + color + ';"></div></div>' +
      '</div>';
    }).join('');
  }

  function renderView() {
    var root = document.getElementById('view-reports');
    if (!root) return;
    var boss = State.isBoss();
    var canExport = State.getPerms().can_export;
    var stores = State.getActiveStores();
    var storeMap = State.getStoreMap();
    var rep = computeReportData();

    var bossProfitHtml = '';
    if (boss) {
      var netPos = rep.estNetProfit >= 0;
      var grossPos = rep.estGrossProfit >= 0;
      var itemProfitRows = rep.itemProfits.length ? (
        '<div class="bp-sub-wrap">' +
          '<div class="bp-sub-title">分批出库单品参考毛利（已登记卖出回款的单据）</div>' +
          '<div class="table-wrap desktop-table-only"><table class="data-table bp-table">' +
            '<thead><tr><th>货品名称</th><th class="text-right">已出数量</th><th class="text-right">已出进货成本</th><th class="text-right">已登回款</th><th class="text-right">单品参考毛利</th></tr></thead>' +
            '<tbody>' +
              rep.itemProfits.map(function (ip) {
                var pos = ip.profit >= 0;
                return '<tr>' +
                  '<td><b>' + U.escHtml(ip.item_name) + '</b> <span class="text-muted" style="font-size:11px;">(' + ip.batch_count + '批)</span></td>' +
                  '<td class="num text-right">' + U.escHtml(ip.shipped_label) + '</td>' +
                  '<td class="num text-right">' + U.fmtMoney(ip.shipped_cost) + '</td>' +
                  '<td class="num text-right" style="color:#1D4ED8;font-weight:700;">' + U.fmtMoney(ip.sale_amt) + '</td>' +
                  '<td class="num text-right" style="font-weight:800;color:' + (pos ? '#059669' : '#DC2626') + ';">' + (pos ? '+' : '') + U.fmtMoney(ip.profit) + ' <span style="font-size:11px;font-weight:600;">(' + ip.margin_pct.toFixed(1) + '%)</span></td>' +
                '</tr>';
              }).join('') +
            '</tbody>' +
          '</table></div>' +
          '<div class="mobile-cards bp-mob-list">' +
            rep.itemProfits.map(function (ip) {
              var pos = ip.profit >= 0;
              return '<div class="bp-mob-item">' +
                '<div class="bp-mob-top"><b>' + U.escHtml(ip.item_name) + '</b><span class="num" style="font-weight:800;color:' + (pos ? '#059669' : '#DC2626') + ';">' + (pos ? '+' : '') + U.fmtMoney(ip.profit) + ' (' + ip.margin_pct.toFixed(1) + '%)</span></div>' +
                '<div class="bp-mob-meta num"><span>已出 ' + U.escHtml(ip.shipped_label) + '（' + ip.batch_count + '批）</span><span>成本 ' + U.fmtMoney(ip.shipped_cost) + '</span><span>回款 <b style="color:#1D4ED8;">' + U.fmtMoney(ip.sale_amt) + '</b></span></div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</div>'
      ) : '';

      bossProfitHtml =
        '<div class="card boss-profit-card">' +
          '<div class="bp-head">' +
            '<div class="bp-title-wrap">' +
              '<span class="bp-title">' + U.icon('trend', 16) + ' 老板专属 · 经营利润总览</span>' +
              '<span class="bp-secret-pill">仅老板可见 · 业务员隐藏</span>' +
            '</div>' +
            '<label class="bp-toggle">' +
              '<input type="checkbox" id="rep-deduct-daily" ' + (_repFilter.deduct_daily ? 'checked' : '') + '>' +
              '<span>扣减同期日常开销</span>' +
            '</label>' +
          '</div>' +
          '<div class="bp-grid">' +
            '<div class="bp-tile">' +
              '<span class="bp-lbl">区间出货总回款</span>' +
              '<b class="bp-val num" style="color:#1D4ED8;">' + U.fmtMoney(rep.totalCollection) + '</b>' +
              '<small>含冶炼厂与分批出库回款 ' + rep.collectionCount + ' 笔</small>' +
            '</div>' +
            '<div class="bp-tile">' +
              '<span class="bp-lbl">已出货进货成本</span>' +
              '<b class="bp-val num">' + U.fmtMoney(rep.shippedCostTotal) + '</b>' +
              '<small>另压仓在库 ' + U.fmtMoney(rep.inStockValTotal) + '（未计入成本）</small>' +
            '</div>' +
            '<div class="bp-tile">' +
              '<span class="bp-lbl">同期日常经营开销</span>' +
              '<b class="bp-val num" style="color:#B45309;">' + U.fmtMoney(rep.dailyExpenseTotal) + '</b>' +
              '<small>日常记账支出 ' + rep.dailyExpenseCount + ' 笔（房租/油费等）</small>' +
            '</div>' +
            '<div class="bp-tile is-hero">' +
              '<span class="bp-lbl">' + (_repFilter.deduct_daily ? '区间参考净利' : '区间参考毛利') + '</span>' +
              '<b class="bp-val num" style="color:' + (netPos ? '#6EE7B7' : '#FCA5A5') + ';">' + (netPos ? '+' : '') + U.fmtMoney(rep.estNetProfit) + '</b>' +
              '<small>毛利 ' + (grossPos ? '+' : '') + U.fmtMoney(rep.estGrossProfit) + (rep.totalCollection > 0 ? (' · 毛利率 ' + rep.estMarginPct.toFixed(1) + '%') : '') + '</small>' +
            '</div>' +
          '</div>' +
          itemProfitRows +
          '<div class="bp-foot">口径说明：参考毛利 = 区间出货总回款 − 区间已出货部分对应进货成本（未出库的在库压仓货值不计亏损）；请及时在「出库」或「欠款与往来 → 新增出货回款」登记回款，利润数据更精准。</div>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="card">' +
        '<div class="card-header">' +
          '<div class="card-title">' + U.icon('barChart', 16) + ' 经营数据分析与报表导出</div>' +
          '<div class="flex-row">' +
            '<button class="btn btn-sm btn-gold" id="btn-exp-xls" ' + (!canExport ? 'disabled title="当前业务员无全量导出权限"' : '') + '>' + U.icon('download', 14) + ' 导出 Excel (.xls)</button>' +
            '<button class="btn btn-sm btn-outline" id="btn-exp-csv" ' + (!canExport ? 'disabled title="当前业务员无全量导出权限"' : '') + '>' + U.icon('download', 14) + ' 导出 CSV</button>' +
          '</div>' +
        '</div>' +
        '<div class="filter-bar">' +
          '<button class="btn btn-xs btn-outline rep-preset" data-days="7">近7天</button>' +
          '<button class="btn btn-xs btn-outline rep-preset" data-days="30">近30天</button>' +
          '<button class="btn btn-xs btn-outline rep-preset" data-days="365">近一年</button>' +
          '<button class="btn btn-xs btn-outline rep-preset" data-days="0">全部时间</button>' +
          '<input type="date" id="rep-from" value="' + U.escHtml(_repFilter.date_from) + '">' +
          '<span>至</span>' +
          '<input type="date" id="rep-to" value="' + U.escHtml(_repFilter.date_to) + '">' +
          (boss ? ('<select id="rep-store"><option value="ALL">全部门店</option>' + stores.map(function (s) { return '<option value="' + s.id + '" ' + (_repFilter.store_id === s.id ? 'selected' : '') + '>' + U.escHtml(s.name) + '</option>'; }).join('') + '</select>') : '') +
          (!canExport ? '<span class="badge badge-amber">仅老板/授权账号可导出全量 Excel</span>' : '') +
        '</div>' +
      '</div>' +

      bossProfitHtml +

      '<div class="kpi-grid">' +
        '<div class="kpi-card" style="--kpi-accent:#0F1E36;"><div class="kpi-label">区间收货总重</div><div class="kpi-value">' + U.fmtWeightShort(rep.totalWt) + '</div><div class="kpi-sub">共 ' + rep.recs.length + ' 笔收货单</div></div>' +
        '<div class="kpi-card" style="--kpi-accent:#D4A648;"><div class="kpi-label">区间收货总额</div><div class="kpi-value">' + U.fmtMoney(rep.totalAmt) + '</div><div class="kpi-sub">计重均价 ' + (rep.metalWt > 0 ? U.fmtMoney(rep.metalAmt / rep.metalWt) : '¥0') + '/kg（不含按颗/盘计价）</div></div>' +
        '<div class="kpi-card" style="--kpi-accent:#059669;"><div class="kpi-label">已付货款</div><div class="kpi-value" style="color:#047857;">' + U.fmtMoney(rep.totalPaid) + '</div><div class="kpi-sub">出货回款 ' + U.fmtMoney(rep.totalCollection) + '</div></div>' +
        '<div class="kpi-card" style="--kpi-accent:#DC2626;"><div class="kpi-label">区间未结欠款</div><div class="kpi-value up">' + U.fmtMoney(rep.totalDebt) + '</div><div class="kpi-sub">涉及 ' + rep.debtRank.length + ' 位客户</div></div>' +
      '</div>' +

      '<div class="charts-grid-2">' +
        '<div class="card"><div class="card-header"><div class="card-title">' + U.icon('trend', 15) + ' 每日收货金额趋势</div></div><div class="card-body">' + renderDailyBarSvg(rep.dateSeries) + '</div></div>' +
        '<div class="card"><div class="card-header"><div class="card-title">' + U.icon('layers', 15) + ' 动态货区金额占比</div></div><div class="card-body">' + renderZoneDonutSvg(rep.zoneSeries, rep.totalAmt) + '</div></div>' +
        '<div class="card"><div class="card-header"><div class="card-title">' + U.icon('store', 15) + ' 多门店业绩对比</div></div><div class="card-body">' +
          renderHorizontalBars(rep.storeStats, function (x) { return x.name; }, function (x) { return x.amount; }, function (x) { return x.count + '笔 · ' + U.fmtWeightShort(x.weight_kg); }, 'linear-gradient(90deg,#0F1E36,#2563EB)') +
        '</div></div>' +
        '<div class="card"><div class="card-header"><div class="card-title">' + U.icon('users', 15) + ' 业务员收货业绩排行</div></div><div class="card-body">' +
          renderHorizontalBars(rep.salesRank, function (x) { return x.name; }, function (x) { return x.amount; }, function (x) { return x.count + '笔 · ' + U.fmtWeightShort(x.weight_kg); }, 'linear-gradient(90deg,#B48327,#D4A648)') +
        '</div></div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-header"><div class="card-title">' + U.icon('wallet', 15) + ' 客户未结欠款 TOP 排行</div></div>' +
        '<div class="card-body">' +
          renderHorizontalBars(rep.debtRank.slice(0, 8), function (x) { return x.name; }, function (x) { return x.debt; }, function () { return '待结欠款'; }, 'linear-gradient(90deg,#DC2626,#F87171)') +
        '</div>' +
      '</div>';

    // Bind filter controls
    root.querySelectorAll('.rep-preset').forEach(function (b) {
      b.onclick = function () {
        var d = parseInt(b.getAttribute('data-days'), 10);
        _repFilter.date_from = d > 0 ? U.daysAgoStr(d) : '';
        _repFilter.date_to = U.todayStr();
        renderView();
      };
    });
    root.querySelector('#rep-from').onchange = function (e) { _repFilter.date_from = e.target.value; renderView(); };
    root.querySelector('#rep-to').onchange = function (e) { _repFilter.date_to = e.target.value; renderView(); };
    var selSt = root.querySelector('#rep-store');
    if (selSt) selSt.onchange = function (e) { _repFilter.store_id = e.target.value; renderView(); };
    var chkDaily = root.querySelector('#rep-deduct-daily');
    if (chkDaily) chkDaily.onchange = function (e) { _repFilter.deduct_daily = !!e.target.checked; renderView(); };

    // Bind Exports
    var btnXls = root.querySelector('#btn-exp-xls');
    if (btnXls && canExport) {
      btnXls.onclick = function () {
        var debts = State.getCustomerDebtSummaries();
        var xml = JinPan.Exporter.buildExcelWorkbookXml(rep.recs, rep.pays, debts, rep.storeStats, storeMap);
        var fname = U.sanitizeFileName('金算盘经营报表_' + U.todayStr()) + '.xls';
        Bridge.saveTextFile(xml, fname, 'application/vnd.ms-excel;charset=utf-8');
      };
    }
    var btnCsv = root.querySelector('#btn-exp-csv');
    if (btnCsv && canExport) {
      btnCsv.onclick = function () {
        var csv = JinPan.Exporter.buildCsvContent(rep.recs, storeMap);
        var fname = U.sanitizeFileName('金算盘收货明细_' + U.todayStr()) + '.csv';
        Bridge.saveTextFile(csv, fname, 'text/csv;charset=utf-8');
      };
    }
  }

  JinPan.Reports = {
    renderView: renderView
  };
})(window);
