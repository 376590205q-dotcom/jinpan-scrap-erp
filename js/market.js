/* ==========================================================================
   金算盘 Pro — Domestic Main Continuous Futures Market (AU0, AG0, CU0, PD0)
   Only Domestic Gold, Silver, Copper, Palladium Futures!
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Bridge = JinPan.Bridge;

  var ALLOWED_SYMBOLS = ['AU0', 'AG0', 'CU0', 'PD0'];
  var _marketData = null;
  var _selectedSymbol = 'AU0';
  var _pollTimer = null;

  function buildFallbackHistory(basePrice, volatility) {
    var arr = [];
    var p = basePrice * 0.965;
    for (var i = 29; i >= 0; i--) {
      var d = U.daysAgoStr(i);
      var wave = Math.sin(i * 0.45) * volatility + ((29 - i) / 29) * (basePrice - basePrice * 0.965);
      var c = U.round2(basePrice * 0.965 + wave);
      if (i === 0) c = basePrice;
      arr.push({ d: d, c: c, h: U.round2(c * 1.006), l: U.round2(c * 0.994) });
    }
    return arr;
  }

  function getFallbackQuotes() {
    var today = U.todayStr();
    return {
      updated_at: U.nowIso(),
      source: 'builtin_snapshot',
      quotes: [
        {
          symbol: 'AU0', name: '沪金主连', metal: 'gold', exchange: '上期所',
          price: 787.50, unit: '元/克', per_gram: 787.50, per_kg: 787500.0,
          prev_settle: 783.96, open: 784.20, high: 789.60, low: 782.10,
          change: 3.54, change_pct: 0.45, trade_date: today, trade_time: '15:00:00',
          history: buildFallbackHistory(787.50, 7.5)
        },
        {
          symbol: 'AG0', name: '沪银主连', metal: 'silver', exchange: '上期所',
          price: 8265.00, unit: '元/千克', per_gram: 8.265, per_kg: 8265.0,
          prev_settle: 8210.00, open: 8220.00, high: 8315.00, low: 8190.00,
          change: 55.00, change_pct: 0.67, trade_date: today, trade_time: '15:00:00',
          history: buildFallbackHistory(8265.00, 120)
        },
        {
          symbol: 'CU0', name: '沪铜主连', metal: 'copper', exchange: '上期所',
          price: 75240.00, unit: '元/吨', per_gram: 0.07524, per_kg: 75.24,
          prev_settle: 75520.00, open: 75480.00, high: 75690.00, low: 75010.00,
          change: -280.00, change_pct: -0.37, trade_date: today, trade_time: '15:00:00',
          history: buildFallbackHistory(75240.00, 650)
        },
        {
          symbol: 'PD0', name: '广期钯主连', metal: 'palladium', exchange: '广期所',
          price: 268.80, unit: '元/克', per_gram: 268.80, per_kg: 268800.0,
          prev_settle: 265.40, open: 266.00, high: 271.20, low: 264.80,
          change: 3.40, change_pct: 1.28, trade_date: today, trade_time: '15:00:00',
          history: buildFallbackHistory(268.80, 5.2)
        }
      ]
    };
  }

  function normalizeMarketPayload(raw) {
    if (!raw || !Array.isArray(raw.quotes) || !raw.quotes.length) return null;
    var map = {};
    raw.quotes.forEach(function (q) {
      if (q && ALLOWED_SYMBOLS.indexOf(q.symbol) !== -1) {
        var meta = U.METAL_META[q.symbol];
        var price = U.num(q.price, 0);
        var perGram = U.num(q.per_gram, 0);
        var perKg = U.num(q.per_kg, 0);
        if (!perGram) {
          if (q.symbol === 'AG0') perGram = price / 1000.0;
          else if (q.symbol === 'CU0') perGram = price / 1000000.0;
          else perGram = price;
        }
        if (!perKg) {
          if (q.symbol === 'CU0') perKg = price / 1000.0;
          else perKg = perGram * 1000.0;
        }
        map[q.symbol] = Object.assign({
          symbol: q.symbol,
          name: meta.name,
          metal: meta.metal,
          exchange: meta.exchange,
          unit: meta.unit
        }, q, {
          price: price,
          per_gram: perGram,
          per_kg: perKg,
          change: U.round2(q.change || (price - U.num(q.prev_settle, price))),
          change_pct: U.round2(q.change_pct || 0)
        });
      }
    });
    var fb = getFallbackQuotes();
    var ordered = ALLOWED_SYMBOLS.map(function (sym) {
      return map[sym] || fb.quotes.find(function (x) { return x.symbol === sym; });
    });
    return {
      updated_at: raw.updated_at || U.nowIso(),
      source: raw.source || 'snapshot',
      quotes: ordered
    };
  }

  function fetchQuotes(forceRefresh) {
    // Priority 1: Android Native Bridge (Direct Sina Futures without CORS/Referer block)
    var nativeRes = Bridge.fetchDomesticQuotes();
    if (nativeRes) {
      var normNative = normalizeMarketPayload(nativeRes);
      if (normNative) {
        normNative.source = nativeRes.source || 'android_sina_live';
        _marketData = normNative;
        renderTicker();
        if (JinPan.App && JinPan.App.getCurrentTab() === 'market') renderView();
        return Promise.resolve(_marketData);
      }
    }

    // Priority 2: Connected Cloud Backend /api/v1/market/quotes
    var chain;
    if (Api.isCloudMode()) {
      chain = Api.httpJson('GET', '/api/v1/market/quotes?refresh=' + (forceRefresh ? '1' : '0'), null, { timeoutMs: 6000 })
        .then(function (data) { return normalizeMarketPayload(data); })
        .catch(function () { return null; });
    } else {
      chain = Promise.resolve(null);
    }

    // Priority 3: Static snapshot ./data/market_quotes.json
    return chain.then(function (cloudNorm) {
      if (cloudNorm) return cloudNorm;
      return fetch('./data/market_quotes.json?t=' + Date.now())
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (json) {
          var n = normalizeMarketPayload(json);
          if (n && !n.source) n.source = 'static_snapshot';
          return n;
        })
        .catch(function () { return null; });
    }).then(function (finalData) {
      _marketData = finalData || _marketData || getFallbackQuotes();
      renderTicker();
      if (JinPan.App) {
        var tab = JinPan.App.getCurrentTab();
        if (tab === 'market') renderView();
        if (tab === 'pricing' && JinPan.Pricing) JinPan.Pricing.renderView();
      }
      return _marketData;
    });
  }

  function getQuote(symbol) {
    var data = _marketData || getFallbackQuotes();
    return data.quotes.find(function (q) { return q.symbol === symbol; }) || data.quotes[0];
  }

  function getAllQuotes() {
    return (_marketData || getFallbackQuotes()).quotes;
  }

  function getSourceLabel(src) {
    if (!src) return '行情快照';
    if (src.indexOf('android') !== -1 || src.indexOf('sina') !== -1) return '新浪期货直连';
    if (src.indexOf('static') !== -1) return '静态快照';
    if (src.indexOf('builtin') !== -1) return '内置参考行情';
    return src;
  }

  function renderTicker() {
    var strip = document.getElementById('global-ticker-strip');
    if (!strip) return;
    var data = _marketData || getFallbackQuotes();
    var chips = data.quotes.map(function (q) {
      var cls = q.change > 0 ? 'up' : (q.change < 0 ? 'down' : 'flat');
      var sign = q.change > 0 ? '+' : '';
      var priceStr = q.symbol === 'CU0' || q.symbol === 'AG0' ? U.fmtPrice(q.price, 0) : U.fmtPrice(q.price, 2);
      return (
        '<button class="ticker-chip" data-sym="' + q.symbol + '" title="点击查看 ' + U.escHtml(q.name) + ' 走势与估价">' +
          '<span class="ticker-sym">' + U.escHtml(U.METAL_META[q.symbol].short) + ' ' + q.symbol + '</span>' +
          '<span class="ticker-price">' + priceStr + '</span>' +
          '<span class="ticker-unit">' + U.escHtml(q.unit) + '</span>' +
          '<span class="ticker-chg ' + cls + '">' + sign + q.change_pct.toFixed(2) + '%</span>' +
        '</button>'
      );
    }).join('');

    var updTime = (data.updated_at || '').slice(11, 19) || '--:--';
    strip.innerHTML = chips +
      '<div class="ticker-meta">' +
        '<span>' + U.escHtml(getSourceLabel(data.source)) + ' · ' + U.escHtml(updTime) + '</span>' +
        '<button class="ticker-refresh-btn" id="btn-ticker-refresh">↻ 刷新</button>' +
      '</div>';

    strip.querySelectorAll('.ticker-chip').forEach(function (btn) {
      btn.onclick = function () {
        _selectedSymbol = btn.getAttribute('data-sym');
        if (JinPan.App) JinPan.App.switchTab('market');
      };
    });
    var refBtn = strip.querySelector('#btn-ticker-refresh');
    if (refBtn) {
      refBtn.onclick = function () {
        fetchQuotes(true).then(function () {
          U.toast('国内主连行情已刷新', 'success');
        });
      };
    }
  }

  function buildInteractiveSvgChart(quote) {
    var history = (quote && Array.isArray(quote.history) && quote.history.length >= 2)
      ? quote.history
      : buildFallbackHistory(quote ? quote.price : 780, (quote ? quote.price : 780) * 0.01);

    var W = 680, H = 260, padL = 62, padR = 18, padT = 20, padB = 34;
    var vals = history.map(function (h) { return U.num(h.c, 0); });
    var minV = Math.min.apply(null, vals);
    var maxV = Math.max.apply(null, vals);
    var range = maxV - minV || 1;
    minV -= range * 0.08;
    maxV += range * 0.08;
    range = maxV - minV;

    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var pts = history.map(function (h, idx) {
      var x = padL + (idx / (history.length - 1)) * plotW;
      var y = padT + (1 - (U.num(h.c, 0) - minV) / range) * plotH;
      return { x: x, y: y, d: h.d, c: U.num(h.c, 0), h: U.num(h.h, h.c), l: U.num(h.l, h.c) };
    });

    var isUp = pts[pts.length - 1].c >= pts[0].c;
    var strokeColor = isUp ? '#DC2626' : '#059669';
    var gradId = 'mkGrad_' + quote.symbol;

    var linePath = pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    var areaPath = linePath + ' L' + pts[pts.length - 1].x.toFixed(1) + ',' + (H - padB) + ' L' + pts[0].x.toFixed(1) + ',' + (H - padB) + ' Z';

    var gridLines = '';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + (g / 4) * plotH;
      var gv = maxV - (g / 4) * range;
      var lbl = quote.symbol === 'CU0' || quote.symbol === 'AG0' ? gv.toFixed(0) : gv.toFixed(2);
      gridLines += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#E2E8F0" stroke-dasharray="3,3"/>';
      gridLines += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#64748B" font-size="11">' + lbl + '</text>';
    }

    var xLabels = '';
    var stepIdx = Math.max(1, Math.floor(pts.length / 5));
    for (var k = 0; k < pts.length; k += stepIdx) {
      xLabels += '<text x="' + pts[k].x.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" fill="#64748B" font-size="11">' + pts[k].d.slice(5) + '</text>';
    }
    var lastPt = pts[pts.length - 1];
    xLabels += '<text x="' + lastPt.x.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="end" fill="#0F1E36" font-weight="700" font-size="11">' + lastPt.d.slice(5) + '</text>';

    var hitCircles = pts.map(function (p, idx) {
      return '<circle class="mk-pt" data-idx="' + idx + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="8" fill="transparent" style="cursor:crosshair"/>';
    }).join('');

    return {
      pts: pts,
      svg:
        '<svg id="market-trend-svg" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;">' +
          '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="' + strokeColor + '" stop-opacity="0.24"/>' +
            '<stop offset="100%" stop-color="' + strokeColor + '" stop-opacity="0.01"/>' +
          '</linearGradient></defs>' +
          gridLines +
          '<path d="' + areaPath + '" fill="url(#' + gradId + ')"/>' +
          '<path d="' + linePath + '" fill="none" stroke="' + strokeColor + '" stroke-width="2.6" stroke-linejoin="round"/>' +
          '<circle cx="' + lastPt.x.toFixed(1) + '" cy="' + lastPt.y.toFixed(1) + '" r="4.5" fill="' + strokeColor + '" stroke="#FFF" stroke-width="2"/>' +
          '<circle id="mk-hover-dot" cx="-20" cy="-20" r="5" fill="#0F1E36" stroke="#D4A648" stroke-width="2" style="display:none"/>' +
          xLabels +
          hitCircles +
        '</svg>'
    };
  }

  function renderView() {
    var root = document.getElementById('view-market');
    if (!root) return;
    var data = _marketData || getFallbackQuotes();
    var selected = data.quotes.find(function (q) { return q.symbol === _selectedSymbol; }) || data.quotes[0];
    var strategies = State.getStrategies(false);
    var defaultStrat = strategies.find(function (s) { return s.metal_symbol === selected.symbol; }) || strategies[0];

    var cardsHtml = data.quotes.map(function (q) {
      var cls = q.change > 0 ? 'up' : (q.change < 0 ? 'down' : 'flat');
      var sign = q.change > 0 ? '+' : '';
      var isSel = q.symbol === selected.symbol;
      var extraUnit = '';
      if (q.symbol === 'AG0') extraUnit = '折合 ¥' + U.fmtPrice(q.per_gram, 3) + ' / 克';
      else if (q.symbol === 'CU0') extraUnit = '折合 ¥' + U.fmtPrice(q.per_kg, 2) + ' / 公斤';
      else extraUnit = '折合 ¥' + U.fmtPrice(q.per_kg, 0) + ' / 公斤';

      return (
        '<div class="quote-card ' + (isSel ? 'selected' : '') + '" data-sym="' + q.symbol + '">' +
          '<div class="quote-card-top">' +
            '<div>' +
              '<div class="quote-name">' + U.escHtml(q.name) + ' <span class="badge badge-navy">' + q.symbol + '</span></div>' +
              '<div class="quote-ex">' + U.escHtml(q.exchange) + ' · ' + U.escHtml(q.unit) + '</div>' +
            '</div>' +
            '<span class="badge ' + (q.change > 0 ? 'badge-red' : (q.change < 0 ? 'badge-green' : 'badge-gray')) + ' num">' +
              sign + q.change.toFixed(2) + ' (' + sign + q.change_pct.toFixed(2) + '%)' +
            '</span>' +
          '</div>' +
          '<div class="quote-main-price num ' + cls + '">' + U.fmtPrice(q.price, q.symbol === 'CU0' ? 0 : 2) + '</div>' +
          '<div class="quote-sub-unit">' + extraUnit + '</div>' +
          '<div class="quote-ohlc">' +
            '<span>今开 <b>' + U.fmtPrice(q.open, 2) + '</b></span>' +
            '<span>昨结 <b>' + U.fmtPrice(q.prev_settle, 2) + '</b></span>' +
            '<span>最高 <b class="up">' + U.fmtPrice(q.high, 2) + '</b></span>' +
            '<span>最低 <b class="down">' + U.fmtPrice(q.low, 2) + '</b></span>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var chartObj = buildInteractiveSvgChart(selected);

    var stratOpts = strategies.map(function (s) {
      return '<option value="' + U.escHtml(s.id) + '" ' + (defaultStrat && defaultStrat.id === s.id ? 'selected' : '') + '>' +
        '[' + s.metal_symbol + '] ' + U.escHtml(s.name) + '</option>';
    }).join('');

    root.innerHTML =
      '<div class="flex-between mb-12">' +
        '<div>' +
          '<span class="badge badge-navy">国内期货主连 · 仅金/银/铜/钯</span> ' +
          '<span class="text-muted" style="font-size:12px;">数据源：' + U.escHtml(getSourceLabel(data.source)) + ' · 更新于 ' + U.escHtml((data.updated_at || '').replace('T', ' ').slice(0, 19)) + '（30秒自动轮询）</span>' +
        '</div>' +
        '<button class="btn btn-primary btn-sm" id="btn-market-refresh-page">↻ 立即刷新行情</button>' +
      '</div>' +

      '<div class="market-cards-grid">' + cardsHtml + '</div>' +

      '<div class="market-split-grid">' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div class="card-title">📈 ' + U.escHtml(selected.name) + ' (' + selected.symbol + ') 近30日收盘走势</div>' +
            '<span class="text-muted" style="font-size:12px;">移动鼠标/点击折线查看每日价格（红涨绿跌）</span>' +
          '</div>' +
          '<div class="card-body">' +
            '<div class="svg-chart-wrap" id="mk-chart-wrap">' +
              chartObj.svg +
              '<div id="mk-tooltip" class="chart-tooltip hidden"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-header">' +
            '<div class="card-title">🧮 主连策略快速估价器</div>' +
            '<span class="badge badge-gold">一键带入开单</span>' +
          '</div>' +
          '<div class="card-body">' +
            (strategies.length ? (
              '<div class="form-grid-2">' +
                '<div class="field form-span-full">' +
                  '<label>选择定价策略</label>' +
                  '<select id="est-strategy">' + stratOpts + '</select>' +
                '</div>' +
                '<div class="field">' +
                  '<label id="est-grade-label">实测品位</label>' +
                  '<input type="number" step="0.01" id="est-grade" value="' + (defaultStrat ? defaultStrat.default_grade : 1) + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label>预估重量 (kg)</label>' +
                  '<input type="number" step="0.1" id="est-weight" value="10">' +
                '</div>' +
                '<div class="field form-span-full">' +
                  '<label>客户等级</label>' +
                  '<select id="est-tier">' +
                    '<option value="normal">普通客户</option>' +
                    '<option value="vip">VIP 大客户（享策略加成）</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div class="estimator-result">' +
                '<div class="flex-between">' +
                  '<div>' +
                    '<div style="font-size:12px;color:#CBD5E1;">参考公斤收购单价</div>' +
                    '<div class="estimator-price" id="est-unit-price">¥ 0.00 / kg</div>' +
                  '</div>' +
                  '<div class="text-right">' +
                    '<div style="font-size:12px;color:#CBD5E1;">预估总货款</div>' +
                    '<div style="font-size:18px;font-weight:800;color:#FFF;" class="num" id="est-total-amount">¥ 0.00</div>' +
                  '</div>' +
                '</div>' +
                '<div style="font-size:11.5px;color:#94A3B8;margin-top:6px;" id="est-snapshot-text"></div>' +
              '</div>' +
              '<div class="mt-12 flex-between">' +
                '<button class="btn btn-gold" style="width:100%;" id="btn-est-to-receiving">📦 一键带入收货开单（自动回填单价）</button>' +
              '</div>'
            ) : '<div class="text-muted">暂无启用价格策略，请先前往「价格策略」配置。</div>') +
          '</div>' +
        '</div>' +
      '</div>';

    // Bind quote card clicks
    root.querySelectorAll('.quote-card').forEach(function (card) {
      card.onclick = function () {
        _selectedSymbol = card.getAttribute('data-sym');
        renderView();
      };
    });

    var btnRef = root.querySelector('#btn-market-refresh-page');
    if (btnRef) {
      btnRef.onclick = function () {
        fetchQuotes(true).then(function () {
          U.toast('国内主连行情已刷新', 'success');
        });
      };
    }

    // Bind SVG chart hover / tap tooltip
    var wrap = root.querySelector('#mk-chart-wrap');
    var tip = root.querySelector('#mk-tooltip');
    var hoverDot = root.querySelector('#mk-hover-dot');
    if (wrap && tip) {
      wrap.querySelectorAll('.mk-pt').forEach(function (circle) {
        var showTip = function () {
          var idx = parseInt(circle.getAttribute('data-idx'), 10);
          var pt = chartObj.pts[idx];
          if (!pt) return;
          if (hoverDot) {
            hoverDot.setAttribute('cx', pt.x.toFixed(1));
            hoverDot.setAttribute('cy', pt.y.toFixed(1));
            hoverDot.style.display = '';
          }
          tip.classList.remove('hidden');
          tip.innerHTML = '<b>' + pt.d + '</b><br>收盘：' + U.fmtPrice(pt.c, 2) + ' ' + selected.unit +
            '<br>高/低：' + U.fmtPrice(pt.h, 2) + ' / ' + U.fmtPrice(pt.l, 2);
          var rect = wrap.getBoundingClientRect();
          var xPct = pt.x / 680;
          tip.style.left = Math.min(rect.width - 165, Math.max(8, xPct * rect.width - 70)) + 'px';
          tip.style.top = '10px';
        };
        circle.onmouseenter = showTip;
        circle.onclick = showTip;
      });
      wrap.onmouseleave = function () {
        tip.classList.add('hidden');
        if (hoverDot) hoverDot.style.display = 'none';
      };
    }

    // Bind Estimator logic
    var selSt = root.querySelector('#est-strategy');
    var inpGrade = root.querySelector('#est-grade');
    var inpWt = root.querySelector('#est-weight');
    var selTier = root.querySelector('#est-tier');
    var lblGrade = root.querySelector('#est-grade-label');
    var outUnit = root.querySelector('#est-unit-price');
    var outTotal = root.querySelector('#est-total-amount');
    var outSnap = root.querySelector('#est-snapshot-text');
    var btnToRec = root.querySelector('#btn-est-to-receiving');

    var lastCalc = null;
    function recalcEst() {
      if (!selSt) return;
      var st = strategies.find(function (s) { return s.id === selSt.value; });
      if (!st) return;
      var q = getQuote(st.metal_symbol);
      lblGrade.textContent = st.calc_mode === 'direct_discount'
        ? '品位（直接折扣模式可不填）'
        : ('实测品位 (' + (st.grade_unit === 'pct' ? '%' : 'g/kg') + ')');
      inpGrade.disabled = st.calc_mode === 'direct_discount';
      var res = U.calcStrategyPrice(st, q, inpGrade.value, selTier.value);
      var wt = U.num(inpWt.value, 0);
      var total = U.round2(res.unit_price_per_kg * wt);
      outUnit.textContent = U.fmtMoney(res.unit_price_per_kg) + ' / kg';
      outTotal.textContent = U.fmtMoney(total);
      outSnap.textContent = '基准：' + res.snapshot + (State.getPerms().can_view_cost_strategy ? '' : '（底价参数已按权限隐藏）');
      lastCalc = { strategy: st, grade: U.num(inpGrade.value, 0), weight: wt, tier: selTier.value, unitPrice: res.unit_price_per_kg, snapshot: res.snapshot };
    }

    if (selSt) {
      selSt.onchange = function () {
        var st = strategies.find(function (s) { return s.id === selSt.value; });
        if (st) inpGrade.value = st.default_grade;
        recalcEst();
      };
      inpGrade.oninput = recalcEst;
      inpWt.oninput = recalcEst;
      selTier.onchange = recalcEst;
      recalcEst();
    }

    if (btnToRec) {
      btnToRec.onclick = function () {
        if (!lastCalc) return;
        if (JinPan.Receiving && JinPan.Receiving.prefillFromEstimator) {
          JinPan.App.switchTab('receiving');
          JinPan.Receiving.prefillFromEstimator(lastCalc);
        }
      };
    }
  }

  function startPolling() {
    if (_pollTimer) clearInterval(_pollTimer);
    _pollTimer = setInterval(function () {
      fetchQuotes(false);
    }, 30000);
  }

  JinPan.Market = {
    fetchQuotes: fetchQuotes,
    getQuote: getQuote,
    getAllQuotes: getAllQuotes,
    renderTicker: renderTicker,
    renderView: renderView,
    startPolling: startPolling
  };
})(window);
