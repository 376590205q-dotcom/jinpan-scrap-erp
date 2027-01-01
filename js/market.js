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

  var ALLOWED_SYMBOLS = ['AU0', 'AG0', 'CU0', 'PD0', 'PT0', 'SN0', 'AL0', 'NI0', 'ZN0', 'PB0'];
  var SPOT_SYMBOLS = ['XAU_CNY', 'XAG_CNY', 'XPT_CNY', 'XPD_CNY', 'SGE_AU9999', 'SGE_AGTD'];
  var DEFAULT_CLOUD_BASE = 'https://dvwgitdlfkemcdcvijfh.supabase.co/functions/v1/api';
  var SPREAD_KEY = 'jinpan_buyback_spread_v1';
  var DEFAULT_SPREADS = { gold: -2, silver: -0.1, platinum: -5, palladium: -5, baseMode: 'intl24' };
  var _marketData = null;
  var _selectedSymbol = 'AU0';
  var _catFilter = 'ALL';
  var _spreadEditorOpen = false;
  var _pollTimer = null;
  var _clockTimer = null;
  var _pollingActive = false;
  var _inFlight = null;
  var _visBound = false;
  var _estDraft = null;
  var _recalcEstFn = null;

  function isUserEditingMarket() {
    var root = document.getElementById('view-market');
    var active = document.activeElement;
    if (!root || !active || !root.contains(active)) return false;
    var tag = (active.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
  }

  function getLiveClockStrings() {
    var d = new Date();
    var time = String(d.getHours()).padStart(2, '0') + ':' +
      String(d.getMinutes()).padStart(2, '0') + ':' +
      String(d.getSeconds()).padStart(2, '0');
    var date = d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
    return { time: time, datetime: date + ' ' + time };
  }

  function tickLiveClocks() {
    if (typeof document === 'undefined' || document.hidden) return;
    var nodes = document.querySelectorAll('[data-live-clock]');
    if (!nodes || !nodes.length) return;
    var now = getLiveClockStrings();
    for (var i = 0; i < nodes.length; i++) {
      var mode = nodes[i].getAttribute('data-live-clock');
      nodes[i].textContent = mode === 'datetime' ? now.datetime : now.time;
    }
  }

  function ensureClockRunning() {
    if (_clockTimer) return;
    _clockTimer = setInterval(tickLiveClocks, 1000);
  }

  function loadSpreads() {
    try {
      var raw = localStorage.getItem(SPREAD_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj === 'object') {
          return Object.assign({}, DEFAULT_SPREADS, obj);
        }
      }
    } catch (e) {}
    return Object.assign({}, DEFAULT_SPREADS);
  }

  function saveSpreads(sp) {
    try { localStorage.setItem(SPREAD_KEY, JSON.stringify(sp)); } catch (e) {}
  }

  function formatLocalTime(isoStr) {
    if (!isoStr) return '--:--:--';
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr).slice(11, 19) || '--:--:--';
    return String(d.getHours()).padStart(2, '0') + ':' +
      String(d.getMinutes()).padStart(2, '0') + ':' +
      String(d.getSeconds()).padStart(2, '0');
  }

  function formatLocalDateTime(isoStr) {
    if (!isoStr) return '—';
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr).replace('T', ' ').slice(0, 19);
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0') + ' ' +
      formatLocalTime(isoStr);
  }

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
          symbol: 'AU0', name: '沪金主连', short: '沪金', metal: 'gold', category: 'precious', exchange: '上期所',
          price: 787.50, unit: '元/克', per_gram: 787.50, per_kg: 787500.0,
          prev_settle: 783.96, open: 783.00, high: 788.74, low: 781.12,
          change: 3.54, change_pct: 0.45, trade_date: today, trade_time: '02:30:00',
          history: buildFallbackHistory(787.50, 7.5)
        },
        {
          symbol: 'AG0', name: '沪银主连', short: '沪银', metal: 'silver', category: 'precious', exchange: '上期所',
          price: 10281.00, unit: '元/千克', per_gram: 10.281, per_kg: 10281.0,
          prev_settle: 10137.00, open: 9971.00, high: 10283.00, low: 9971.00,
          change: 144.00, change_pct: 1.42, trade_date: today, trade_time: '02:30:00',
          history: buildFallbackHistory(10281.00, 150)
        },
        {
          symbol: 'CU0', name: '沪铜主连', short: '沪铜', metal: 'copper', category: 'base', exchange: '上期所',
          price: 93590.00, unit: '元/吨', per_gram: 0.09359, per_kg: 93.59,
          prev_settle: 92040.00, open: 93000.00, high: 94180.00, low: 92480.00,
          change: 1550.00, change_pct: 1.68, trade_date: today, trade_time: '01:00:00',
          history: buildFallbackHistory(93590.00, 900)
        },
        {
          symbol: 'PD0', name: '广期钯主连', short: '广期钯', metal: 'palladium', category: 'precious', exchange: '广期所',
          price: 226.00, unit: '元/克', per_gram: 226.00, per_kg: 226000.0,
          prev_settle: 224.55, open: 224.50, high: 229.60, low: 223.30,
          change: 1.45, change_pct: 0.65, trade_date: today, trade_time: '15:01:14',
          history: buildFallbackHistory(226.00, 4.5)
        },
        {
          symbol: 'PT0', name: '广期铂主连', short: '广期铂', metal: 'platinum', category: 'precious', exchange: '广期所',
          price: 340.00, unit: '元/克', per_gram: 340.00, per_kg: 340000.0,
          prev_settle: 336.80, open: 339.90, high: 347.50, low: 337.05,
          change: 3.20, change_pct: 0.95, trade_date: today, trade_time: '15:01:14',
          history: buildFallbackHistory(340.00, 6.0)
        },
        {
          symbol: 'SN0', name: '沪锡主连', short: '沪锡', metal: 'tin', category: 'base', exchange: '上期所',
          price: 316880.00, unit: '元/吨', per_gram: 0.31688, per_kg: 316.88,
          prev_settle: 320170.00, open: 320050.00, high: 324790.00, low: 315010.00,
          change: -3290.00, change_pct: -1.03, trade_date: today, trade_time: '01:00:00',
          history: buildFallbackHistory(316880.00, 4000)
        },
        {
          symbol: 'AL0', name: '沪铝主连', short: '沪铝', metal: 'aluminum', category: 'base', exchange: '上期所',
          price: 18230.00, unit: '元/吨', per_gram: 0.01823, per_kg: 18.23,
          prev_settle: 18330.00, open: 18500.00, high: 18560.00, low: 18125.00,
          change: -100.00, change_pct: -0.55, trade_date: today, trade_time: '01:00:00',
          history: buildFallbackHistory(18230.00, 220)
        },
        {
          symbol: 'NI0', name: '沪镍主连', short: '沪镍', metal: 'nickel', category: 'base', exchange: '上期所',
          price: 110810.00, unit: '元/吨', per_gram: 0.11081, per_kg: 110.81,
          prev_settle: 111880.00, open: 113860.00, high: 113870.00, low: 109840.00,
          change: -1070.00, change_pct: -0.96, trade_date: today, trade_time: '01:00:00',
          history: buildFallbackHistory(110810.00, 1800)
        },
        {
          symbol: 'ZN0', name: '沪锌主连', short: '沪锌', metal: 'zinc', category: 'base', exchange: '上期所',
          price: 24065.00, unit: '元/吨', per_gram: 0.024065, per_kg: 24.07,
          prev_settle: 24115.00, open: 24055.00, high: 24235.00, low: 24000.00,
          change: -50.00, change_pct: -0.21, trade_date: today, trade_time: '01:00:00',
          history: buildFallbackHistory(24065.00, 260)
        },
        {
          symbol: 'PB0', name: '沪铅主连', short: '沪铅', metal: 'lead', category: 'base', exchange: '上期所',
          price: 15485.00, unit: '元/吨', per_gram: 0.015485, per_kg: 15.49,
          prev_settle: 15545.00, open: 15570.00, high: 15625.00, low: 15470.00,
          change: -60.00, change_pct: -0.39, trade_date: today, trade_time: '01:00:00',
          history: buildFallbackHistory(15485.00, 180)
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
          else if (U.isBaseMetal(q.symbol)) perGram = price / 1000000.0;
          else perGram = price;
        }
        if (!perKg) {
          if (U.isBaseMetal(q.symbol)) perKg = price / 1000.0;
          else perKg = perGram * 1000.0;
        }
        map[q.symbol] = Object.assign({
          symbol: q.symbol,
          name: meta.name,
          short: meta.short,
          metal: meta.metal,
          category: meta.category,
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

    // Normalize 24h International Spot & SGE Domestic Spot quotes
    var spotMap = {};
    if (Array.isArray(raw.spot_quotes)) {
      raw.spot_quotes.forEach(function (sq) {
        if (sq && SPOT_SYMBOLS.indexOf(sq.symbol) !== -1 && U.num(sq.price, 0) > 0) {
          var sm = U.SPOT_METAL_META[sq.symbol] || {};
          var sp = U.round2(sq.price);
          var pg = U.num(sq.per_gram, 0) || sp;
          spotMap[sq.symbol] = Object.assign({
            symbol: sq.symbol,
            name: sm.name || sq.name,
            short: sm.short || sq.short,
            metal: sm.metal || sq.metal,
            category: 'spot',
            exchange: sm.exchange || sq.exchange,
            unit: '元/克',
            is_24h: !!sm.is_24h
          }, sq, {
            price: sp,
            per_gram: pg,
            per_kg: U.round2(pg * 1000),
            change: U.round2(sq.change || 0),
            change_pct: U.round2(sq.change_pct || 0)
          });
        }
      });
    }
    var fx = (raw.fx && U.num(raw.fx.usdcny, 0) > 0)
      ? raw.fx
      : { usdcny: 7.25, trade_time: '', trade_date: U.todayStr() };

    // Graceful offline synthesis if spot_quotes absent (keeps 24h board populated even offline)
    var orderedSpots = [];
    var auRef = map.AU0 || ordered[0];
    var agRef = map.AG0 || ordered[1];
    var ptRef = map.PT0 || ordered[4];
    var pdRef = map.PD0 || ordered[3];
    var synthDefaults = {
      XAU_CNY: auRef ? U.round2(Math.max(1, auRef.per_gram - 2.5)) : 785.00,
      XAG_CNY: agRef ? U.round2(Math.max(0.5, agRef.per_gram - 0.08)) : 10.20,
      XPT_CNY: ptRef ? U.round2(Math.max(1, ptRef.per_gram - 3.0)) : 337.00,
      XPD_CNY: pdRef ? U.round2(Math.max(1, pdRef.per_gram - 3.0)) : 223.00,
      SGE_AU9999: auRef ? U.round2(Math.max(1, auRef.per_gram - 1.5)) : 786.00,
      SGE_AGTD: agRef ? U.round2(Math.max(0.5, agRef.per_gram - 0.04)) : 10.24
    };
    SPOT_SYMBOLS.forEach(function (sym) {
      if (spotMap[sym]) {
        orderedSpots.push(spotMap[sym]);
      } else {
        var sm = U.SPOT_METAL_META[sym];
        var fp = synthDefaults[sym] || 0;
        if (fp > 0) {
          orderedSpots.push({
            symbol: sym,
            name: sm.name,
            short: sm.short,
            metal: sm.metal,
            category: 'spot',
            exchange: sm.exchange,
            is_24h: !!sm.is_24h,
            estimated: true,
            price: fp,
            unit: '元/克',
            per_gram: fp,
            per_kg: U.round2(fp * 1000),
            usd_oz: sm.is_24h ? U.round2((fp * 31.1034768) / fx.usdcny) : 0,
            prev_settle: fp,
            open: fp,
            high: fp,
            low: fp,
            change: 0,
            change_pct: 0,
            trade_date: U.todayStr(),
            trade_time: '',
            history: []
          });
        }
      }
    });

    return {
      updated_at: raw.updated_at || U.nowIso(),
      source: raw.source || 'snapshot',
      fx: fx,
      quotes: ordered,
      spot_quotes: orderedSpots
    };
  }

  function fetchQuotes(forceRefresh) {
    if (_inFlight && !forceRefresh) return _inFlight;

    // Priority 1: Android Native Async Bridge (non-blocking direct Sina Futures ~150ms)
    var p1 = Bridge.isAndroid()
      ? Bridge.fetchDomesticQuotesAsync(!!forceRefresh).then(function (nativeRes) {
          var normNative = normalizeMarketPayload(nativeRes);
          if (normNative) normNative.source = nativeRes.source || 'android_sina_live';
          return normNative;
        }).catch(function () { return null; })
      : Promise.resolve(null);

    // Priority 2: Always attempt live Cloud Edge API /api/v1/market/quotes (even before detectCloudServer finishes)
    var p2 = p1.then(function (nativeNorm) {
      if (nativeNorm) return nativeNorm;
      var base = (Api && Api.getApiBase && Api.getApiBase()) || DEFAULT_CLOUD_BASE;
      return Api.httpJson('GET', '/api/v1/market/quotes?refresh=' + (forceRefresh ? '1' : '0') + '&_t=' + Date.now(), null, {
        baseUrl: base,
        timeoutMs: 6500
      })
        .then(function (data) { return normalizeMarketPayload(data); })
        .catch(function () { return null; });
    });

    // Priority 3: Static offline fallback snapshot ./data/market_quotes.json
    _inFlight = p2.then(function (liveNorm) {
      if (liveNorm) return liveNorm;
      return fetch('./data/market_quotes.json?t=' + Date.now())
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (json) {
          var n = normalizeMarketPayload(json);
          if (n && !n.source) n.source = 'static_snapshot';
          return n;
        })
        .catch(function () { return null; });
    }).then(function (finalData) {
      _inFlight = null;
      _marketData = finalData || _marketData || getFallbackQuotes();
      renderTicker();
      if (JinPan.App) {
        var tab = JinPan.App.getCurrentTab();
        if (tab === 'market') {
          if (!forceRefresh && isUserEditingMarket()) {
            if (typeof _recalcEstFn === 'function') _recalcEstFn();
          } else {
            renderView();
          }
        }
        else if (tab === 'receiving') renderMobileMiniTicker();
        else if (tab === 'pricing' && JinPan.Pricing) JinPan.Pricing.renderView();
      }
      return _marketData;
    }).catch(function () {
      _inFlight = null;
      return _marketData || getFallbackQuotes();
    });

    return _inFlight;
  }

  function renderMobileMiniTicker() {
    var slot = document.getElementById('mobile-mini-ticker');
    if (!slot) return;
    var data = _marketData || getFallbackQuotes();
    var top3 = ['AU0', 'AG0', 'CU0'].map(function (sym) {
      return data.quotes.find(function (q) { return q.symbol === sym; });
    }).filter(Boolean);
    slot.innerHTML =
      '<div class="mmt-items">' +
        top3.map(function (q) {
          var cls = q.change > 0 ? 'up' : (q.change < 0 ? 'down' : 'flat');
          var sign = q.change > 0 ? '+' : '';
          var pStr = (U.isBaseMetal(q.symbol) || q.symbol === 'AG0') ? U.fmtPrice(q.price, 0) : U.fmtPrice(q.price, 2);
          return '<button type="button" class="mmt-item" data-sym="' + q.symbol + '">' +
            '<span class="mmt-name">' + U.escHtml(U.METAL_META[q.symbol].short) + '</span>' +
            '<b class="num ' + cls + '">' + pStr + '</b>' +
          '</button>';
        }).join('') +
      '</div>' +
      '<button type="button" class="mmt-more" id="btn-mmt-more">全部 ›</button>';
    slot.querySelectorAll('.mmt-item').forEach(function (b) {
      b.onclick = function () {
        _selectedSymbol = b.getAttribute('data-sym');
        if (JinPan.App) JinPan.App.switchTab('market');
      };
    });
    var moreBtn = slot.querySelector('#btn-mmt-more');
    if (moreBtn) moreBtn.onclick = function () { if (JinPan.App) JinPan.App.switchTab('market'); };
  }

  function getQuote(symbol) {
    var data = _marketData || normalizeMarketPayload(getFallbackQuotes());
    if (Array.isArray(data.spot_quotes)) {
      var sq = data.spot_quotes.find(function (q) { return q.symbol === symbol; });
      if (sq) return sq;
    }
    return data.quotes.find(function (q) { return q.symbol === symbol; }) || data.quotes[0];
  }

  function getAllQuotes() {
    var data = _marketData || normalizeMarketPayload(getFallbackQuotes());
    return data.quotes;
  }

  function getSpotQuotes() {
    var data = _marketData || normalizeMarketPayload(getFallbackQuotes());
    return Array.isArray(data.spot_quotes) ? data.spot_quotes : [];
  }

  function getFx() {
    var data = _marketData || normalizeMarketPayload(getFallbackQuotes());
    return data.fx || { usdcny: 7.25 };
  }

  function getAllPricingQuotes() {
    return getSpotQuotes().concat(getAllQuotes());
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
      var priceStr = (U.isBaseMetal(q.symbol) || q.symbol === 'AG0') ? U.fmtPrice(q.price, 0) : U.fmtPrice(q.price, 2);
      return (
        '<button class="ticker-chip" data-sym="' + q.symbol + '" title="点击查看 ' + U.escHtml(q.name) + ' 走势与估价">' +
          '<span class="ticker-sym">' + U.escHtml(U.METAL_META[q.symbol].short) + ' ' + q.symbol + '</span>' +
          '<span class="ticker-price">' + priceStr + '</span>' +
          '<span class="ticker-unit">' + U.escHtml(q.unit) + '</span>' +
          '<span class="ticker-chg ' + cls + '">' + sign + q.change_pct.toFixed(2) + '%</span>' +
        '</button>'
      );
    }).join('');

    var updTime = formatLocalTime(data.updated_at);
    var nowClk = getLiveClockStrings();
    var isLive = data.source && (data.source.indexOf('sina') !== -1 || data.source.indexOf('android') !== -1);
    strip.innerHTML = chips +
      '<div class="ticker-meta" title="最近一次行情同步：' + U.escHtml(updTime) + '">' +
        (isLive ? '<span class="live-pulse-dot" title="实时直连"></span>' : '') +
        '<span>' + U.escHtml(getSourceLabel(data.source)) + ' · <b class="live-clock-txt num" data-live-clock="time">' + U.escHtml(nowClk.time) + '</b></span>' +
        '<button class="ticker-refresh-btn" id="btn-ticker-refresh">↻ 刷新</button>' +
      '</div>';
    ensureClockRunning();
    renderMobileMiniTicker();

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
    var baseHist = (quote && Array.isArray(quote.history) && quote.history.length >= 2)
      ? quote.history
      : buildFallbackHistory(quote ? quote.price : 780, (quote ? quote.price : 780) * 0.01);

    // Clone & merge live intraday bar so the chart's rightmost point ALWAYS matches the live quote price
    var history = baseHist.map(function (h) {
      return { d: String(h.d || ''), o: U.num(h.o, h.c), h: U.num(h.h, h.c), l: U.num(h.l, h.c), c: U.num(h.c, 0), intraday: false };
    });
    var hasIntraday = false;
    var livePrice = quote ? U.num(quote.price, 0) : 0;
    var liveDate = (quote && quote.trade_date && /^\d{4}-\d{2}-\d{2}$/.test(String(quote.trade_date).trim()))
      ? String(quote.trade_date).trim()
      : '';
    if (livePrice > 0 && liveDate && history.length > 0) {
      var lastBar = history[history.length - 1];
      var liveOpen = U.num(quote.open, livePrice) || livePrice;
      var liveHigh = Math.max(U.num(quote.high, livePrice) || livePrice, livePrice);
      var liveLow = Math.min((U.num(quote.low, livePrice) || livePrice), livePrice);
      if (liveDate > lastBar.d) {
        history.push({ d: liveDate, o: liveOpen, h: liveHigh, l: liveLow, c: livePrice, intraday: true });
        hasIntraday = true;
      } else if (liveDate === lastBar.d) {
        history[history.length - 1] = {
          d: liveDate,
          o: liveOpen || lastBar.o,
          h: Math.max(lastBar.h || liveHigh, liveHigh),
          l: Math.min(lastBar.l || liveLow, liveLow),
          c: livePrice,
          intraday: true
        };
        hasIntraday = true;
      }
    }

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
      return { x: x, y: y, d: h.d, c: U.num(h.c, 0), h: U.num(h.h, h.c), l: U.num(h.l, h.c), intraday: !!h.intraday };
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
      var lbl = (U.isBaseMetal(quote.symbol) || quote.symbol === 'AG0') ? gv.toFixed(0) : gv.toFixed(2);
      gridLines += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#E2E8F0" stroke-dasharray="3,3"/>';
      gridLines += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#64748B" font-size="11">' + lbl + '</text>';
    }

    var xLabels = '';
    var stepIdx = Math.max(1, Math.floor(pts.length / 5));
    var lastSafeIdx = Math.max(0, pts.length - Math.max(4, Math.ceil(stepIdx * 0.75)));
    for (var k = 0; k < lastSafeIdx; k += stepIdx) {
      xLabels += '<text x="' + pts[k].x.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" fill="#64748B" font-size="11">' + pts[k].d.slice(5) + '</text>';
    }
    var lastPt = pts[pts.length - 1];
    xLabels += '<text x="' + lastPt.x.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="end" fill="#0F1E36" font-weight="700" font-size="11">' + lastPt.d.slice(5) + (lastPt.intraday ? '(实时)' : '') + '</text>';

    var hitCircles = pts.map(function (p, idx) {
      return '<circle class="mk-pt" data-idx="' + idx + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="8" fill="transparent" style="cursor:crosshair"/>';
    }).join('');

    return {
      pts: pts,
      hasIntraday: hasIntraday,
      lastDate: lastPt ? lastPt.d : '',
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
    var data = _marketData || normalizeMarketPayload(getFallbackQuotes());
    var spots = Array.isArray(data.spot_quotes) ? data.spot_quotes : [];
    var fx = data.fx || { usdcny: 7.25 };
    var spreads = loadSpreads();

    var visibleQuotes = data.quotes.filter(function (q) {
      if (_catFilter === 'ALL') return true;
      var meta = U.METAL_META[q.symbol] || {};
      return (q.category || meta.category) === _catFilter;
    });
    var selected = visibleQuotes.find(function (q) { return q.symbol === _selectedSymbol; }) || data.quotes.find(function (q) { return q.symbol === _selectedSymbol; }) || visibleQuotes[0] || data.quotes[0];
    var strategies = State.getStrategies(false);
    var defaultStrat = (_estDraft && strategies.find(function (s) { return s.id === _estDraft.strategyId; }))
      || strategies.find(function (s) { return s.metal_symbol === selected.symbol; })
      || strategies[0];
    var estBaseVal = _estDraft ? _estDraft.baseOverride : '';
    var estGradeVal = (_estDraft && _estDraft.grade !== undefined) ? _estDraft.grade : (defaultStrat ? defaultStrat.default_grade : 1);
    var estWeightVal = (_estDraft && _estDraft.weight !== undefined) ? _estDraft.weight : '10';
    var estTierVal = (_estDraft && _estDraft.tier) ? _estDraft.tier : 'normal';

    // Build 24h Live Spot & Shop Reference Buyback Board (Gold / Silver / Platinum / Palladium)
    function findSpot(sym) { return spots.find(function (s) { return s.symbol === sym; }) || null; }
    function findFut(sym) { return data.quotes.find(function (q) { return q.symbol === sym; }) || null; }
    var spotDefs = [
      { key: 'gold', label: '黄金 Au', intlSym: 'XAU_CNY', sgeSym: 'SGE_AU9999', sgeLabel: '上金所 Au99.99', futSym: 'AU0', futLabel: '沪金 AU0' },
      { key: 'silver', label: '白银 Ag', intlSym: 'XAG_CNY', sgeSym: 'SGE_AGTD', sgeLabel: '上金所 Ag(T+D)', futSym: 'AG0', futLabel: '沪银 AG0' },
      { key: 'platinum', label: '铂金 Pt', intlSym: 'XPT_CNY', sgeSym: '', sgeLabel: '', futSym: 'PT0', futLabel: '广期铂 PT0' },
      { key: 'palladium', label: '钯金 Pd', intlSym: 'XPD_CNY', sgeSym: '', sgeLabel: '', futSym: 'PD0', futLabel: '广期钯 PD0' }
    ];

    var spotCardsHtml = spotDefs.map(function (def) {
      var intlQ = findSpot(def.intlSym);
      var sgeQ = def.sgeSym ? findSpot(def.sgeSym) : null;
      var futQ = findFut(def.futSym);
      var primaryQ = intlQ || sgeQ || futQ;
      var spVal = U.num(spreads[def.key], DEFAULT_SPREADS[def.key]);
      var useSgeBase = spreads.baseMode === 'sge' && sgeQ && !sgeQ.estimated && sgeQ.price > 0;
      var baseQ = useSgeBase ? sgeQ : primaryQ;
      var basePrice = baseQ ? U.num(baseQ.per_gram || baseQ.price, 0) : 0;
      var buybackPrice = U.round2(Math.max(0, basePrice + spVal));
      var cls = primaryQ && primaryQ.change > 0 ? 'up' : (primaryQ && primaryQ.change < 0 ? 'down' : 'flat');
      var sign = primaryQ && primaryQ.change > 0 ? '+' : '';
      var pctText = primaryQ ? (sign + U.num(primaryQ.change_pct, 0).toFixed(2) + '%') : '0.00%';
      var usdTxt = (intlQ && intlQ.usd_oz > 0) ? ('$' + U.fmtPrice(intlQ.usd_oz, 2) + '/oz') : '';
      var compLine = '';
      if (sgeQ && sgeQ.price > 0) {
        compLine = def.sgeLabel + ' <b>¥' + U.fmtPrice(sgeQ.price, 2) + '</b>';
      } else if (futQ && futQ.per_gram > 0) {
        compLine = def.futLabel + ' <b>¥' + U.fmtPrice(futQ.per_gram, 2) + '</b>';
      }
      var spreadTag = (spVal >= 0 ? '+' : '') + spVal + '元';

      return (
        '<div class="spot-tile" data-metal="' + def.key + '" data-buyback="' + buybackPrice.toFixed(2) + '" data-label="' + U.escHtml(def.label) + '" data-intl-sym="' + def.intlSym + '">' +
          '<div class="spot-tile-top">' +
            '<span class="spot-tile-title">' + def.label + ' <span class="spot-tag-24h">24h</span></span>' +
            '<span class="spot-tile-pct num ' + cls + '">' + pctText + '</span>' +
          '</div>' +
          '<div class="spot-tile-price num ' + cls + '">' +
            '¥' + U.fmtPrice(primaryQ ? (primaryQ.per_gram || primaryQ.price) : 0, 2) +
            '<span class="spot-tile-unit">/克</span>' +
          '</div>' +
          '<div class="spot-tile-sub num">' +
            '<span>' + (compLine || '—') + '</span>' +
            (usdTxt ? '<span class="spot-usd">' + usdTxt + '</span>' : '') +
          '</div>' +
          '<button type="button" class="spot-buyback-bar act-use-buyback" title="点击把本店参考回购价带入下方估价器">' +
            '<span class="sbb-lbl">参考回购 <em>(' + spreadTag + ')</em></span>' +
            '<b class="sbb-val num">¥' + U.fmtPrice(buybackPrice, 2) + '</b>' +
          '</button>' +
        '</div>'
      );
    }).join('');

    var spreadEditorHtml = _spreadEditorOpen ? (
      '<div class="spot-spread-bar" id="spot-spread-bar">' +
        '<div class="ssb-row">' +
          '<div class="ssb-field"><label>黄金点差 (元/克)</label><input type="number" step="0.5" id="sp-gold" value="' + spreads.gold + '"></div>' +
          '<div class="ssb-field"><label>白银点差 (元/克)</label><input type="number" step="0.05" id="sp-silver" value="' + spreads.silver + '"></div>' +
          '<div class="ssb-field"><label>铂金点差 (元/克)</label><input type="number" step="1" id="sp-platinum" value="' + spreads.platinum + '"></div>' +
          '<div class="ssb-field"><label>钯金点差 (元/克)</label><input type="number" step="1" id="sp-palladium" value="' + spreads.palladium + '"></div>' +
          '<div class="ssb-field"><label>回购换算基准</label>' +
            '<select id="sp-base-mode">' +
              '<option value="intl24" ' + (spreads.baseMode !== 'sge' ? 'selected' : '') + '>国际24h折算优先（收盘不停）</option>' +
              '<option value="sge" ' + (spreads.baseMode === 'sge' ? 'selected' : '') + '>上金所现货优先（休市走国际）</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="ssb-foot">' +
          '<span class="text-muted" style="font-size:11.5px;">提示：填负数如 -2 表示比大盘少 2 元/克回购；仅保存在您的设备，点任意「参考回购」可直接带入下方估价。</span>' +
          '<button type="button" class="btn btn-xs btn-outline" id="btn-spread-reset">恢复默认</button>' +
        '</div>' +
      '</div>'
    ) : '';

    var nowClk2 = getLiveClockStrings();
    var spotBoardHtml =
      '<div class="card spot-board-card">' +
        '<div class="card-header spot-board-header">' +
          '<div class="spot-board-title-group">' +
            '<span class="live-pulse-dot"></span>' +
            '<span class="card-title">24小时实时现货参考 &amp; 本店回购价</span>' +
            '<span class="live-clock-pill num" data-live-clock="time">' + U.escHtml(nowClk2.time) + '</span>' +
            '<span class="badge badge-teal num">USD/CNY ' + U.fmtPrice(fx.usdcny, 4) + '</span>' +
          '</div>' +
          '<button type="button" class="btn btn-xs ' + (_spreadEditorOpen ? 'btn-gold' : 'btn-outline') + '" id="btn-toggle-spread">' +
            U.icon('sliders', 13) + (_spreadEditorOpen ? ' 收起点差设置' : ' 调本店点差') +
          '</button>' +
        '</div>' +
        spreadEditorHtml +
        '<div class="card-body" style="padding:12px 14px;">' +
          '<div class="spot-board-grid">' + spotCardsHtml + '</div>' +
          '<div class="spot-board-note">说明：国际24h为海外不含税折算价（下午 15:00-21:00 沪盘休市仍实时跳动）；白银/铂钯水贝不带票料价通常介于国际盘与国内含税盘之间，点右上角「调本店点差」可一键校准贴合水贝盘，点击「参考回购」直接带入估价。</div>' +
        '</div>' +
      '</div>';

    var cardsHtml = visibleQuotes.map(function (q) {
      var cls = q.change > 0 ? 'up' : (q.change < 0 ? 'down' : 'flat');
      var sign = q.change > 0 ? '+' : '';
      var isSel = q.symbol === selected.symbol;
      var isInt = U.isBaseMetal(q.symbol) || q.symbol === 'AG0';
      var extraUnit = '';
      if (q.symbol === 'AG0') extraUnit = '折合 ¥' + U.fmtPrice(q.per_gram, 3) + ' / 克';
      else if (U.isBaseMetal(q.symbol)) extraUnit = '折合 ¥' + U.fmtPrice(q.per_kg, 2) + ' / 公斤';
      else extraUnit = '折合 ¥' + U.fmtPrice(q.per_kg, 0) + ' / 公斤';

      return (
        '<div class="quote-card ' + (isSel ? 'selected' : '') + '" data-sym="' + q.symbol + '">' +
          '<div class="quote-card-top">' +
            '<div>' +
              '<div class="quote-name">' + U.escHtml(q.name) + ' <span class="badge badge-navy">' + q.symbol + '</span></div>' +
              '<div class="quote-ex">' + U.escHtml(q.exchange) + ' · ' + U.escHtml(q.unit) + '</div>' +
            '</div>' +
            '<span class="badge ' + (q.change > 0 ? 'badge-red' : (q.change < 0 ? 'badge-green' : 'badge-gray')) + ' num">' +
              sign + (isInt ? Math.round(q.change) : q.change.toFixed(2)) + ' (' + sign + q.change_pct.toFixed(2) + '%)' +
            '</span>' +
          '</div>' +
          '<div class="quote-main-price num ' + cls + '">' + U.fmtPrice(q.price, isInt ? 0 : 2) + '</div>' +
          '<div class="quote-sub-unit">' + extraUnit + '</div>' +
          '<div class="quote-ohlc">' +
            '<span>今开 <b>' + U.fmtPrice(q.open, isInt ? 0 : 2) + '</b></span>' +
            '<span>昨结 <b>' + U.fmtPrice(q.prev_settle, isInt ? 0 : 2) + '</b></span>' +
            '<span>最高 <b class="up">' + U.fmtPrice(q.high, isInt ? 0 : 2) + '</b></span>' +
            '<span>最低 <b class="down">' + U.fmtPrice(q.low, isInt ? 0 : 2) + '</b></span>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var mobileListHtml = visibleQuotes.map(function (q) {
      var cls = q.change > 0 ? 'up' : (q.change < 0 ? 'down' : 'flat');
      var sign = q.change > 0 ? '+' : '';
      var isSel = q.symbol === selected.symbol;
      var isInt = U.isBaseMetal(q.symbol) || q.symbol === 'AG0';
      var pillCls = q.change > 0 ? 'is-up' : (q.change < 0 ? 'is-down' : 'is-flat');
      var subUnit = q.symbol === 'AG0' ? ('¥' + U.fmtPrice(q.per_gram, 3) + '/克') : (U.isBaseMetal(q.symbol) ? ('¥' + U.fmtPrice(q.per_kg, 2) + '/kg') : q.unit);
      return (
        '<button type="button" class="mk-mob-row ' + (isSel ? 'selected' : '') + '" data-sym="' + q.symbol + '">' +
          '<div class="mk-mob-left">' +
            '<div class="mk-mob-name">' + U.escHtml(q.name) + '</div>' +
            '<div class="mk-mob-meta">' + U.escHtml(q.symbol) + ' · ' + U.escHtml(q.exchange) + ' · ' + U.escHtml(subUnit) + '</div>' +
          '</div>' +
          '<div class="mk-mob-price num ' + cls + '">' +
            '<b>' + U.fmtPrice(q.price, isInt ? 0 : 2) + '</b>' +
            '<span>' + U.escHtml(q.unit) + '</span>' +
          '</div>' +
          '<div class="mk-mob-pct num ' + pillCls + '">' + sign + q.change_pct.toFixed(2) + '%</div>' +
        '</button>'
      );
    }).join('');

    var selIsInt = U.isBaseMetal(selected.symbol) || selected.symbol === 'AG0';
    var selOhlcStrip =
      '<div class="mk-sel-ohlc">' +
        '<span>今开 <b class="num">' + U.fmtPrice(selected.open, selIsInt ? 0 : 2) + '</b></span>' +
        '<span>昨结 <b class="num">' + U.fmtPrice(selected.prev_settle, selIsInt ? 0 : 2) + '</b></span>' +
        '<span>最高 <b class="num up">' + U.fmtPrice(selected.high, selIsInt ? 0 : 2) + '</b></span>' +
        '<span>最低 <b class="num down">' + U.fmtPrice(selected.low, selIsInt ? 0 : 2) + '</b></span>' +
      '</div>';

    var chartObj = buildInteractiveSvgChart(selected);
    var isLiveSrc = data.source && (data.source.indexOf('sina') !== -1 || data.source.indexOf('android') !== -1);

    var stratOpts = strategies.map(function (s) {
      var tag = s.price_source === 'manual' ? '自填价' : (U.isSpotSymbol(s.metal_symbol) ? ((U.METAL_META[s.metal_symbol] && U.METAL_META[s.metal_symbol].short) || s.metal_symbol) : s.metal_symbol);
      return '<option value="' + U.escHtml(s.id) + '" ' + (defaultStrat && defaultStrat.id === s.id ? 'selected' : '') + '>' +
        '[' + tag + '] ' + U.escHtml(s.name) + '</option>';
    }).join('');

    root.innerHTML =
      spotBoardHtml +
      '<div class="flex-between mb-12" style="flex-wrap:wrap;gap:8px;">' +
        '<div class="flex-row" style="flex-wrap:wrap;">' +
          '<div class="seg-control" id="mk-cat-tabs">' +
            '<button type="button" class="seg-btn ' + (_catFilter === 'ALL' ? 'active' : '') + '" data-cat="ALL">全部主连 (10)</button>' +
            '<button type="button" class="seg-btn ' + (_catFilter === 'precious' ? 'active' : '') + '" data-cat="precious">贵金属</button>' +
            '<button type="button" class="seg-btn ' + (_catFilter === 'base' ? 'active' : '') + '" data-cat="base">沪有色</button>' +
          '</div>' +
          '<span class="mk-live-stamp" title="最近一次行情同步：' + U.escHtml(formatLocalDateTime(data.updated_at)) + '">' +
            (isLiveSrc ? '<span class="live-pulse-dot"></span>' : '') +
            '<span>' + U.escHtml(getSourceLabel(data.source)) + ' · <b class="live-clock-txt num" data-live-clock="datetime">' + U.escHtml(nowClk2.datetime) + '</b> <span class="text-muted">(同步 ' + U.escHtml(formatLocalTime(data.updated_at)) + ')</span></span>' +
          '</span>' +
        '</div>' +
        '<button class="btn btn-outline btn-sm" id="btn-market-refresh-page">' + U.icon('refresh', 14) + ' 刷新</button>' +
      '</div>' +

      '<div class="market-cards-grid">' + cardsHtml + '</div>' +
      '<div class="market-mobile-list">' + mobileListHtml + '</div>' +

      '<div class="market-split-grid">' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div class="card-title">' + U.icon('trend', 16) + ' ' + U.escHtml(selected.name) + ' (' + selected.symbol + ') 近30日走势</div>' +
            '<span class="text-muted" style="font-size:12px;">' + (chartObj.hasIntraday ? ('含 ' + U.escHtml(chartObj.lastDate) + ' 盘中最新价') : ('截至 ' + U.escHtml(chartObj.lastDate || '上一交易日') + ' 收盘')) + ' · 点按看每日价</span>' +
          '</div>' +
          '<div class="card-body">' +
            selOhlcStrip +
            '<div class="svg-chart-wrap" id="mk-chart-wrap">' +
              chartObj.svg +
              '<div id="mk-tooltip" class="chart-tooltip hidden"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-header">' +
            '<div class="card-title">' + U.icon('sliders', 16) + ' 主连快速估价器</div>' +
            '<span class="badge badge-gold">一键带入开单</span>' +
          '</div>' +
          '<div class="card-body">' +
            (strategies.length ? (
              '<div class="form-grid-2">' +
                '<div class="field form-span-full">' +
                  '<label>选择算价公式</label>' +
                  '<select id="est-strategy">' + stratOpts + '</select>' +
                '</div>' +
                '<div class="field form-span-full">' +
                  '<label id="est-base-label">基准牌价（留空取实时行情/公式默认，可手填门店/水贝牌价）</label>' +
                  '<input type="number" step="0.01" id="est-base-override" placeholder="留空自动按实时期货计算" value="' + U.escHtml(estBaseVal) + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label id="est-grade-label">含金属量 / 折算比例</label>' +
                  '<input type="number" step="0.01" id="est-grade" value="' + U.escHtml(estGradeVal) + '">' +
                '</div>' +
                '<div class="field">' +
                  '<label>预估重量 (kg)</label>' +
                  '<input type="number" step="0.1" id="est-weight" value="' + U.escHtml(estWeightVal) + '">' +
                '</div>' +
                '<div class="field form-span-full">' +
                  '<label>客户等级</label>' +
                  '<select id="est-tier">' +
                    '<option value="normal"' + (estTierVal === 'normal' ? ' selected' : '') + '>普通客户</option>' +
                    '<option value="vip"' + (estTierVal === 'vip' ? ' selected' : '') + '>VIP 大客户（享策略加成）</option>' +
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
                '<button class="btn btn-gold" style="width:100%;" id="btn-est-to-receiving">' + U.icon('plus', 15) + ' 一键带入收货开单</button>' +
              '</div>'
            ) : '<div class="text-muted">暂无启用算价公式，请前往专业模式「算价公式」配置。</div>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="legal-disclaimer-bar">' +
        '<span>' + U.icon('shield', 13) + ' 免责提示：国内期货、上金所现货及国际折算行情源自公开市场参考数据，仅供参考且可能存在网络或休市延迟，不构成正式报价或交易依据；实际收购单价请以买卖双方当面商定为准。</span>' +
        '<a href="javascript:void(0)" class="act-mk-legal">查看完整免责声明</a>' +
      '</div>';

    // Bind 24h Spot Spread Editor & One-Click Buyback -> Estimator
    ensureClockRunning();
    var btnToggleSp = root.querySelector('#btn-toggle-spread');
    if (btnToggleSp) {
      btnToggleSp.onclick = function () {
        _spreadEditorOpen = !_spreadEditorOpen;
        renderView();
      };
    }
    var spBar = root.querySelector('#spot-spread-bar');
    if (spBar) {
      var syncSpreads = function () {
        var next = {
          gold: U.num(root.querySelector('#sp-gold').value, DEFAULT_SPREADS.gold),
          silver: U.num(root.querySelector('#sp-silver').value, DEFAULT_SPREADS.silver),
          platinum: U.num(root.querySelector('#sp-platinum').value, DEFAULT_SPREADS.platinum),
          palladium: U.num(root.querySelector('#sp-palladium').value, DEFAULT_SPREADS.palladium),
          baseMode: root.querySelector('#sp-base-mode').value === 'sge' ? 'sge' : 'intl24'
        };
        saveSpreads(next);
        renderView();
      };
      ['#sp-gold', '#sp-silver', '#sp-platinum', '#sp-palladium', '#sp-base-mode'].forEach(function (id) {
        var el = root.querySelector(id);
        if (el) el.onchange = syncSpreads;
      });
      var btnSpReset = root.querySelector('#btn-spread-reset');
      if (btnSpReset) {
        btnSpReset.onclick = function () {
          saveSpreads(Object.assign({}, DEFAULT_SPREADS));
          U.toast('已恢复默认回购点差', 'info');
          renderView();
        };
      }
    }
    root.querySelectorAll('.spot-tile .act-use-buyback').forEach(function (btn) {
      btn.onclick = function () {
        var tile = btn.closest('.spot-tile');
        if (!tile) return;
        var metalKey = tile.getAttribute('data-metal');
        var buyback = U.num(tile.getAttribute('data-buyback'), 0);
        var lbl = tile.getAttribute('data-label') || '';
        var selStEl = root.querySelector('#est-strategy');
        var inpBaseEl = root.querySelector('#est-base-override');
        if (!selStEl || !inpBaseEl) {
          U.toast('请先在专业模式配置至少一条算价公式', 'info');
          return;
        }
        // Pick matching strategy for that metal if available (prefer gram-based spot or futures)
        var matched = strategies.find(function (s) {
          var mm = U.METAL_META[s.metal_symbol];
          return mm && mm.metal === metalKey;
        });
        if (!matched) {
          U.toast(lbl + '还没有对应公式。不会写进当前这条，请先建一条' + lbl + '公式', 'warn');
          return;
        }
        if (selStEl.value !== matched.id) {
          selStEl.value = matched.id;
          selStEl.dispatchEvent(new Event('change'));
        }
        // If matched strategy uses AG0 (元/千克), multiply gram price by 1000 so unit stays exact!
        var activeSt = strategies.find(function (s) { return s.id === selStEl.value; });
        var injectVal = (activeSt && activeSt.price_source !== 'manual' && activeSt.metal_symbol === 'AG0')
          ? U.round2(buyback * 1000)
          : buyback;
        inpBaseEl.value = injectVal;
        inpBaseEl.dispatchEvent(new Event('input'));
        inpBaseEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        U.toast('已将 ' + lbl + ' 本店参考回购价 ¥' + U.fmtPrice(buyback, 2) + '/克 带入估价器', 'success');
      };
    });

    // Bind category filter tabs & quote card clicks
    root.querySelectorAll('#mk-cat-tabs .seg-btn').forEach(function (btn) {
      btn.onclick = function () {
        _catFilter = btn.getAttribute('data-cat');
        renderView();
      };
    });
    root.querySelectorAll('.quote-card, .mk-mob-row').forEach(function (card) {
      card.onclick = function () {
        Bridge.haptic('tap');
        _selectedSymbol = card.getAttribute('data-sym');
        _estDraft = null;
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
    var mkLegal = root.querySelector('.act-mk-legal');
    if (mkLegal) {
      mkLegal.onclick = function () { if (JinPan.App && JinPan.App.openLegalModal) JinPan.App.openLegalModal('terms'); };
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
          tip.innerHTML = '<b>' + pt.d + (pt.intraday ? ' (盘中实时)' : '') + '</b><br>' + (pt.intraday ? '最新：' : '收盘：') + U.fmtPrice(pt.c, 2) + ' ' + selected.unit +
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
    var inpBaseOv = root.querySelector('#est-base-override');
    var lblBaseOv = root.querySelector('#est-base-label');
    var inpGrade = root.querySelector('#est-grade');
    var inpWt = root.querySelector('#est-weight');
    var selTier = root.querySelector('#est-tier');
    var lblGrade = root.querySelector('#est-grade-label');
    var outUnit = root.querySelector('#est-unit-price');
    var outTotal = root.querySelector('#est-total-amount');
    var outSnap = root.querySelector('#est-snapshot-text');
    var btnToRec = root.querySelector('#btn-est-to-receiving');

    var lastCalc = null;
    var estSeq = 0;
    var estTimer = null;
    function recalcEst() {
      if (!selSt) return;
      var st = strategies.find(function (s) { return s.id === selSt.value; });
      if (!st) return;
      lblGrade.textContent = st.calc_mode === 'direct_discount'
        ? '含量比例（直接折扣可不填）'
        : ('含金属量 / 比例 (' + (st.grade_unit === 'pct' ? '%' : 'g/kg') + ')');
      inpGrade.disabled = st.calc_mode === 'direct_discount';
      if (lblBaseOv && inpBaseOv) {
        if (st.price_source === 'manual') {
          var uStr = st.custom_base_unit === 'per_ton' ? '元/吨' : (st.custom_base_unit === 'per_kg' ? '元/公斤' : '元/克');
          lblBaseOv.textContent = '基准牌价（公式自填 ' + st.custom_base_price + ' ' + uStr + '，可临时改）';
          inpBaseOv.placeholder = '默认 ' + st.custom_base_price + ' ' + uStr;
        } else {
          var qNow = getQuote(st.metal_symbol);
          var sLbl = U.isSpotSymbol(st.metal_symbol) ? ((U.METAL_META[st.metal_symbol] && U.METAL_META[st.metal_symbol].short) || st.metal_symbol) : st.metal_symbol;
          lblBaseOv.textContent = '基准牌价（默认实时 ' + sLbl + ' ' + (qNow ? qNow.price : '') + '，可手填门店/水贝牌价）';
          inpBaseOv.placeholder = '留空按实时 ' + sLbl + ' (' + (qNow ? (qNow.price + ' ' + qNow.unit) : '') + ')';
        }
      }
      var wt = U.num(inpWt.value, 0);
      var ovB = inpBaseOv ? U.num(inpBaseOv.value, 0) : 0;
      var mySeq = ++estSeq;
      if (estTimer) clearTimeout(estTimer);
      var run = function () {
        Api.calculateStrategy(st, inpGrade.value, wt, selTier.value, ovB).then(function (res) {
          if (mySeq !== estSeq) return;
          var up = U.num(res.unit_price_per_kg, 0);
          var total = U.round2(up * wt);
          outUnit.textContent = U.fmtMoney(up) + ' / kg';
          outTotal.textContent = U.fmtMoney(total);
          outSnap.textContent = '基准：' + (res.snapshot || '') + (State.getPerms().can_view_cost_strategy ? '' : '（底价参数已按权限隐藏）');
          lastCalc = { strategy: st, grade: U.num(inpGrade.value, 0), weight: wt, tier: selTier.value, overrideBasePrice: ovB, unitPrice: up, snapshot: res.snapshot || '' };
        }).catch(function () {});
      };
      if (st.redacted || st.cost_hidden) estTimer = setTimeout(run, 160);
      else run();
    }

    function saveEstDraft() {
      if (!selSt) return;
      _estDraft = {
        strategyId: selSt.value,
        baseOverride: inpBaseOv ? inpBaseOv.value : '',
        grade: inpGrade ? inpGrade.value : '',
        weight: inpWt ? inpWt.value : '',
        tier: selTier ? selTier.value : 'normal'
      };
    }

    _recalcEstFn = selSt ? recalcEst : null;

    if (selSt) {
      selSt.onchange = function () {
        var st = strategies.find(function (s) { return s.id === selSt.value; });
        if (st) inpGrade.value = st.default_grade;
        if (inpBaseOv) inpBaseOv.value = '';
        saveEstDraft();
        recalcEst();
      };
      var onEstInput = function () {
        saveEstDraft();
        recalcEst();
      };
      if (inpBaseOv) inpBaseOv.oninput = onEstInput;
      inpGrade.oninput = onEstInput;
      inpWt.oninput = onEstInput;
      selTier.onchange = onEstInput;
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

  function scheduleNextPoll() {
    if (!_pollingActive) return;
    if (_pollTimer) clearTimeout(_pollTimer);
    var onMarket = JinPan.App && JinPan.App.getCurrentTab && JinPan.App.getCurrentTab() === 'market';
    var delay = onMarket ? 8000 : 45000;
    _pollTimer = setTimeout(function () {
      if (!_pollingActive) return;
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNextPoll();
        return;
      }
      fetchQuotes(false).then(scheduleNextPoll, scheduleNextPoll);
    }, delay);
  }

  function startPolling() {
    _pollingActive = true;
    ensureClockRunning();
    scheduleNextPoll();
    if (!_visBound && typeof document !== 'undefined') {
      _visBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && _pollingActive) {
          tickLiveClocks();
          fetchQuotes(false);
        }
      });
    }
  }

  function stopPolling() {
    _pollingActive = false;
    if (_pollTimer) {
      clearTimeout(_pollTimer);
      _pollTimer = null;
    }
    if (_clockTimer) {
      clearInterval(_clockTimer);
      _clockTimer = null;
    }
  }

  JinPan.Market = {
    fetchQuotes: fetchQuotes,
    getQuote: getQuote,
    getAllQuotes: getAllQuotes,
    getSpotQuotes: getSpotQuotes,
    getFx: getFx,
    getAllPricingQuotes: getAllPricingQuotes,
    renderTicker: renderTicker,
    renderMobileMiniTicker: renderMobileMiniTicker,
    renderView: renderView,
    startPolling: startPolling,
    stopPolling: stopPolling
  };
})(window);
