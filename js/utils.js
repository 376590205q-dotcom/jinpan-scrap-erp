/* ==========================================================================
   金算盘 Pro — Core Utilities, Pricing Engine, Canvas PNG, Exporters & Bridge
   Namespace: window.JinPan
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};

  // Exact 8-color Zone Palette matching legacy ScrapReceivingApp/Program.cs
  var ZONE_THEMES = [
    { name: '琥珀橙', symbol: '■', accent: '#EA580C', bg: '#FFF7ED', border: '#FDBA74', title: '#C2410C', value: '#9A3412', sub: '#7C2D12' },
    { name: '宝石蓝', symbol: '●', accent: '#2563EB', bg: '#EFF6FF', border: '#93C5FD', title: '#1D4ED8', value: '#1E3A8A', sub: '#334155' },
    { name: '赤金色', symbol: '★', accent: '#CA8A04', bg: '#FFFBEB', border: '#F3D27A', title: '#A16207', value: '#854D0E', sub: '#713F12' },
    { name: '翡翠绿', symbol: '◆', accent: '#059669', bg: '#ECFDF5', border: '#6EE7B7', title: '#047857', value: '#065F46', sub: '#064E3B' },
    { name: '紫晶紫', symbol: '▲', accent: '#7C3AED', bg: '#F5F3FF', border: '#C4B5FD', title: '#6D28D9', value: '#4C1D95', sub: '#5B21B6' },
    { name: '青碧色', symbol: '◈', accent: '#0D9488', bg: '#F0FDFA', border: '#5EEAD4', title: '#0F766E', value: '#115E59', sub: '#134E4A' },
    { name: '玫瑰红', symbol: '✦', accent: '#E11D48', bg: '#FFF1F2', border: '#FDA4AF', title: '#BE123C', value: '#9F1239', sub: '#881337' },
    { name: '靛青蓝', symbol: '❖', accent: '#4F46E5', bg: '#EEF2FF', border: '#A5B4FC', title: '#4338CA', value: '#312E81', sub: '#3730A3' }
  ];

  var FUTURES_METAL_META = {
    AU0: { symbol: 'AU0', name: '沪金主连', short: '沪金', metal: 'gold', category: 'precious', exchange: '上期所', unit: '元/克' },
    AG0: { symbol: 'AG0', name: '沪银主连', short: '沪银', metal: 'silver', category: 'precious', exchange: '上期所', unit: '元/千克' },
    CU0: { symbol: 'CU0', name: '沪铜主连', short: '沪铜', metal: 'copper', category: 'base', exchange: '上期所', unit: '元/吨' },
    PD0: { symbol: 'PD0', name: '广期钯主连', short: '广期钯', metal: 'palladium', category: 'precious', exchange: '广期所', unit: '元/克' },
    PT0: { symbol: 'PT0', name: '广期铂主连', short: '广期铂', metal: 'platinum', category: 'precious', exchange: '广期所', unit: '元/克' },
    SN0: { symbol: 'SN0', name: '沪锡主连', short: '沪锡', metal: 'tin', category: 'base', exchange: '上期所', unit: '元/吨' },
    AL0: { symbol: 'AL0', name: '沪铝主连', short: '沪铝', metal: 'aluminum', category: 'base', exchange: '上期所', unit: '元/吨' },
    NI0: { symbol: 'NI0', name: '沪镍主连', short: '沪镍', metal: 'nickel', category: 'base', exchange: '上期所', unit: '元/吨' },
    ZN0: { symbol: 'ZN0', name: '沪锌主连', short: '沪锌', metal: 'zinc', category: 'base', exchange: '上期所', unit: '元/吨' },
    PB0: { symbol: 'PB0', name: '沪铅主连', short: '沪铅', metal: 'lead', category: 'base', exchange: '上期所', unit: '元/吨' }
  };

  var SPOT_METAL_META = {
    XAU_CNY: { symbol: 'XAU_CNY', name: '国际现货金 (24h)', short: '国际金24h', metal: 'gold', category: 'spot', exchange: '伦敦金折算', unit: '元/克', is_24h: true },
    XAG_CNY: { symbol: 'XAG_CNY', name: '国际现货银 (24h)', short: '国际银24h', metal: 'silver', category: 'spot', exchange: '伦敦银折算', unit: '元/克', is_24h: true },
    XPT_CNY: { symbol: 'XPT_CNY', name: '国际现货铂 (24h)', short: '国际铂24h', metal: 'platinum', category: 'spot', exchange: '伦敦铂折算', unit: '元/克', is_24h: true },
    XPD_CNY: { symbol: 'XPD_CNY', name: '国际现货钯 (24h)', short: '国际钯24h', metal: 'palladium', category: 'spot', exchange: '伦敦钯折算', unit: '元/克', is_24h: true },
    SGE_AU9999: { symbol: 'SGE_AU9999', name: '上金所现货金 (Au99.99)', short: '上金所金', metal: 'gold', category: 'spot', exchange: '上金所', unit: '元/克', is_24h: false },
    SGE_AGTD: { symbol: 'SGE_AGTD', name: '上金所现货银 (Ag T+D)', short: '上金所银', metal: 'silver', category: 'spot', exchange: '上金所', unit: '元/克', is_24h: false }
  };

  var METAL_META = Object.assign({}, FUTURES_METAL_META, SPOT_METAL_META);

  var BASE_METALS = { CU0: 1, SN0: 1, AL0: 1, NI0: 1, ZN0: 1, PB0: 1 };
  function isBaseMetal(sym) { return !!BASE_METALS[String(sym || '').toUpperCase()]; }
  function isSpotSymbol(sym) { return !!SPOT_METAL_META[String(sym || '').toUpperCase()]; }
  function isWeightUnit(unit) { return unit === 'kg' || unit === 'g' || unit === 't' || unit === 'jin' || unit === '斤'; }

  function getZoneTheme(idx) {
    var n = parseInt(idx, 10);
    if (isNaN(n)) n = 0;
    n = ((n % ZONE_THEMES.length) + ZONE_THEMES.length) % ZONE_THEMES.length;
    return ZONE_THEMES[n];
  }

  function round2(v) {
    var num = Number(v);
    if (!isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function round3(v) {
    var num = Number(v);
    if (!isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 1000) / 1000;
  }

  function round6(v) {
    var num = Number(v);
    if (!isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 1000000) / 1000000;
  }

  function num(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }

  function toKg(weightVal, unit) {
    var v = num(weightVal, 0);
    if (unit === 'g') return round6(v / 1000.0);
    if (unit === 't') return round6(v * 1000.0);
    if (unit === 'jin' || unit === '斤') return round6(v * 0.5);
    if (unit === 'kg') return round6(v);
    return 0;
  }

  function calcQtyForAmount(qtyVal, unit) {
    if (unit === 'kg' || unit === 'g' || unit === 't') return toKg(qtyVal, unit);
    return num(qtyVal, 0);
  }

  function unitPriceLabel(unit) {
    if (unit === 'jin' || unit === '斤') return '元 / 斤';
    if (unit === 'g') return '元 / 克';
    if (unit === 't') return '元 / 吨';
    if (unit === 'kg') return '元 / 公斤';
    if (unit === '批') return '元 / 整批';
    return '元 / ' + (unit || 'pcs');
  }

  function unitShortLabel(unit) {
    if (unit === 'jin' || unit === '斤') return '斤';
    if (unit === 'g') return '克';
    if (unit === 't') return '吨';
    if (unit === 'kg') return 'kg';
    return unit || 'pcs';
  }

  function displayUnitPrice(storedPrice, unit) {
    var p = num(storedPrice, 0);
    if (unit === 'g') return round6(p / 1000);
    if (unit === 't') return round2(p * 1000);
    return Math.abs(p - round2(p)) > 0.0001 ? round6(p) : round2(p);
  }

  function storedUnitPrice(typedPrice, unit) {
    var p = num(typedPrice, 0);
    if (unit === 'g') return round6(p * 1000);
    if (unit === 't') return round6(p / 1000);
    return round6(p);
  }

  function amountTolerance(qtyVal, unit) {
    var q = Math.abs(num(qtyVal, 0));
    return round2(Math.max(0.05, q * 0.0051));
  }

  function fmtPriceInput(v) {
    var n = round6(num(v, 0));
    if (!n) return '';
    return String(n);
  }

  function orderPriceText(storedPrice, unit) {
    if (!(num(storedPrice, 0) > 0) || unit === '批') return '';
    var shown = displayUnitPrice(storedPrice, unit);
    var hasExtraDec = Math.abs(shown - round2(shown)) > 0.0001;
    var digits = hasExtraDec ? (unit === 'g' ? 4 : 3) : 2;
    return '¥' + fmtPrice(shown, digits) + '/' + unitShortLabel(unit);
  }

  function isUnpaidMethod(method) {
    return String(method || '').indexOf('暂未收款') !== -1;
  }

  function safePhotoUrl(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    return /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(s) ? s : '';
  }

  function fmtMoney(v, withSymbol) {
    var n = round2(v || 0);
    var s = n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return withSymbol === false ? s : ('¥' + s);
  }

  function fmtWeightShort(kg) {
    var v = num(kg, 0);
    if (v >= 1000) {
      return v.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' kg (' + (v / 1000).toFixed(2) + 't)';
    }
    return v.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' kg';
  }

  function fmtPrice(v, digits) {
    var n = num(v, 0);
    var d = typeof digits === 'number' ? digits : 2;
    return n.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function fmtQty(v) {
    var n = round3(num(v, 0));
    if (Math.abs(n - Math.round(n)) < 0.0005) return Math.round(n).toLocaleString('zh-CN');
    return Number(n.toFixed(3)).toLocaleString('zh-CN', { maximumFractionDigits: 3 });
  }

  function getStockStats(r) {
    var totalQty = round3(Math.max(0, num(r && r.weight_value, 0)));
    var unit = (r && r.weight_unit) || 'kg';
    var dispUnit = (unit === 'jin' || unit === '斤') ? '斤' : unit;
    var logs = Array.isArray(r && r.outbound_logs) ? r.outbound_logs : [];
    var shipped;
    var remaining;
    if (r && r.shipped_qty !== undefined && r.shipped_qty !== null) {
      shipped = round3(Math.max(0, Math.min(totalQty, num(r.shipped_qty, 0))));
      remaining = (r.remaining_qty !== undefined && r.remaining_qty !== null)
        ? round3(Math.max(0, Math.min(totalQty, num(r.remaining_qty, 0))))
        : round3(Math.max(0, totalQty - shipped));
      if (Math.abs((shipped + remaining) - totalQty) > 0.002 && totalQty > 0) {
        remaining = round3(Math.max(0, totalQty - shipped));
      }
    } else if (r && r.remaining_qty !== undefined && r.remaining_qty !== null) {
      remaining = round3(Math.max(0, Math.min(totalQty, num(r.remaining_qty, 0))));
      shipped = round3(Math.max(0, totalQty - remaining));
    } else {
      var done = r && r.stock_status === '已出货';
      shipped = done ? totalQty : 0;
      remaining = done ? 0 : totalQty;
    }
    var isShippedOut = (r && r.stock_status === '已出货') || (totalQty > 0 && remaining <= 0.0001 && shipped > 0);
    if (isShippedOut && totalQty > 0) {
      remaining = 0;
      shipped = totalQty;
    }
    var isPartial = !isShippedOut && shipped > 0.0001 && remaining > 0.0001;
    var hasOutbound = isShippedOut || isPartial || logs.length > 0;
    var inStock = !isShippedOut && remaining > 0.0001;
    var pct = totalQty > 0 ? Math.min(100, Math.max(0, Math.round((shipped / totalQty) * 100))) : (isShippedOut ? 100 : 0);
    var remRatio = totalQty > 0 ? Math.max(0, Math.min(1, remaining / totalQty)) : (isShippedOut ? 0 : 1);
    var origAmt = round2(num(r && r.amount, 0));
    var remainingValue = isShippedOut ? 0 : (isPartial ? round2(origAmt * remRatio) : origAmt);
    var shippedCostValue = isShippedOut ? origAmt : (isPartial ? round2(origAmt - remainingValue) : 0);
    var totalSaleAmt = round2(logs.reduce(function (s, lg) {
      if (!lg || isUnpaidMethod(lg.pay_method)) return s;
      return s + num(lg.sale_amount, 0);
    }, 0));
    return {
      totalQty: totalQty,
      shippedQty: shipped,
      remainingQty: remaining,
      dispUnit: dispUnit,
      isShippedOut: isShippedOut,
      isPartial: isPartial,
      hasOutbound: hasOutbound,
      inStock: inStock,
      pct: pct,
      remRatio: remRatio,
      remainingValue: remainingValue,
      shippedCostValue: shippedCostValue,
      logs: logs,
      totalSaleAmt: totalSaleAmt
    };
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function highlightMatch(text, query) {
    var str = String(text == null ? '' : text);
    var q = String(query == null ? '' : query).trim();
    if (!q) return escHtml(str);
    var lower = str.toLowerCase();
    var qLow = q.toLowerCase();
    var out = '';
    var pos = 0;
    var idx = lower.indexOf(qLow, pos);
    while (idx !== -1) {
      out += escHtml(str.slice(pos, idx)) + '<mark class="search-hl">' + escHtml(str.slice(idx, idx + q.length)) + '</mark>';
      pos = idx + q.length;
      idx = lower.indexOf(qLow, pos);
    }
    return out + escHtml(str.slice(pos));
  }

  function escXml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function csvEscape(s) {
    var str = String(s == null ? '' : s);
    if (str.indexOf(',') !== -1 || str.indexOf('"') !== -1 || str.indexOf('\n') !== -1 || str.indexOf('\r') !== -1) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function sanitizeFileName(raw) {
    return String(raw || 'export').replace(/[\\/:*?"<>|]/g, '_').trim();
  }

  function todayStr() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function daysAgoStr(days) {
    var d = new Date(Date.now() - days * 86400000);
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function nowIso() {
    return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function genId(prefix) {
    var d = new Date();
    var stamp = String(d.getFullYear()) +
      String(d.getMonth() + 1).padStart(2, '0') +
      String(d.getDate()).padStart(2, '0') +
      String(d.getHours()).padStart(2, '0') +
      String(d.getMinutes()).padStart(2, '0') +
      String(d.getSeconds()).padStart(2, '0');
    var rand = String(Math.floor(100 + Math.random() * 900));
    return (prefix || 'ID') + stamp + rand;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /**
   * Pricing Strategy Formula Engine — Supports BOTH Live Domestic Futures AND Manual Custom Base Price
   * Also supports optional 5th param `overrideBasePrice` for on-the-fly order override (e.g. 水贝/门店牌价)
   */
  function calcStrategyPrice(strategy, quote, gradeInput, clientTier, overrideBasePrice) {
    if (!strategy) {
      return { unit_price_per_kg: 0, snapshot: '', effective_metal_price: 0, base_price: 0, base_unit: '元/克' };
    }
    var sym = strategy.metal_symbol || 'AU0';
    var priceSource = strategy.price_source === 'manual' ? 'manual' : 'futures';
    var customUnit = strategy.custom_base_unit || 'per_gram';
    var mode = strategy.calc_mode || 'grade_linked';
    var gradeUnit = strategy.grade_unit || (isBaseMetal(sym) ? 'pct' : 'g_per_kg');
    var grade = (gradeInput !== undefined && gradeInput !== null && gradeInput !== '')
      ? num(gradeInput, num(strategy.default_grade, 0))
      : num(strategy.default_grade, 0);
    var coeff = num(strategy.coeff, 1);
    var deduct = num(strategy.deduct_per_metal_unit, 0);
    var fee = num(strategy.process_fee_per_kg, 0);
    var floor = num(strategy.floor_price_per_kg, 0);
    var vipBonus = num(strategy.vip_bonus_pct, 0);

    var ov = num(overrideBasePrice, 0);
    var perGram = 0;
    var perKg = 0;
    var dispBase = 0;
    var dispUnit = (quote && quote.unit) || (METAL_META[sym] ? METAL_META[sym].unit : '元/克');
    var useBasePerKg = isBaseMetal(sym);
    var srcTag = '';

    if (priceSource === 'manual') {
      var bp = ov > 0 ? ov : num(strategy.custom_base_price, 0);
      dispBase = bp;
      if (customUnit === 'per_ton') {
        perKg = bp / 1000.0;
        perGram = bp / 1000000.0;
        dispUnit = '元/吨';
        useBasePerKg = true;
        srcTag = '自填牌价@' + fmtPrice(bp, 0) + '元/吨';
      } else if (customUnit === 'per_kg') {
        perKg = bp;
        perGram = bp / 1000.0;
        dispUnit = '元/公斤';
        useBasePerKg = true;
        srcTag = '自填牌价@' + fmtPrice(bp, 2) + '元/kg';
      } else {
        perGram = bp;
        perKg = bp * 1000.0;
        dispUnit = '元/克';
        useBasePerKg = false;
        srcTag = '自填牌价@' + fmtPrice(bp, 2) + '元/g';
      }
    } else if (ov > 0) {
      dispBase = ov;
      if (sym === 'AG0') {
        perGram = ov / 1000.0;
        perKg = ov;
        useBasePerKg = false;
      } else if (isBaseMetal(sym)) {
        perGram = ov / 1000000.0;
        perKg = ov / 1000.0;
        useBasePerKg = true;
      } else {
        perGram = ov;
        perKg = ov * 1000.0;
        useBasePerKg = false;
      }
      srcTag = '手填' + sym + '@' + fmtPrice(ov, isBaseMetal(sym) ? 0 : 2);
    } else if (quote) {
      dispBase = num(quote.price, 0);
      perGram = num(quote.per_gram, 0);
      perKg = num(quote.per_kg, 0);
      if (!perGram) {
        if (sym === 'AG0') perGram = dispBase / 1000.0;
        else if (isBaseMetal(sym)) perGram = dispBase / 1000000.0;
        else perGram = dispBase;
      }
      if (!perKg) {
        if (isBaseMetal(sym)) perKg = dispBase / 1000.0;
        else perKg = perGram * 1000.0;
      }
      srcTag = sym + '@' + fmtPrice(dispBase, isBaseMetal(sym) ? 0 : 2);
    } else {
      return { unit_price_per_kg: 0, snapshot: '', effective_metal_price: 0, base_price: 0, base_unit: dispUnit };
    }

    var unitPrice = 0;
    var effMetalPrice = 0;

    if (mode === 'direct_discount') {
      effMetalPrice = perKg * coeff;
      unitPrice = Math.max(floor, perKg * coeff - fee);
    } else if (useBasePerKg) {
      var effBase = Math.max(0, perKg * coeff - deduct);
      effMetalPrice = effBase;
      var gradePct = gradeUnit === 'g_per_kg' ? (grade / 10.0) : grade;
      unitPrice = Math.max(floor, (gradePct / 100.0) * effBase - fee);
    } else {
      var effG = Math.max(0, perGram * coeff - deduct);
      effMetalPrice = effG;
      var gradeGPerKg = gradeUnit === 'pct' ? (grade * 10.0) : grade;
      unitPrice = Math.max(floor, gradeGPerKg * effG - fee);
    }

    if (clientTier === 'vip' && vipBonus > 0) {
      unitPrice = unitPrice * (1 + vipBonus / 100.0);
    }
    unitPrice = round2(Math.max(0, unitPrice));

    var unitLabel = gradeUnit === 'pct' ? '%' : 'g/kg';
    var snapshot = srcTag +
      (mode === 'grade_linked' ? (' 品位' + grade + unitLabel) : ' 直接折扣') +
      (clientTier === 'vip' && vipBonus > 0 ? (' VIP+' + vipBonus + '%') : '');

    return {
      unit_price_per_kg: unitPrice,
      effective_metal_price: round2(effMetalPrice),
      base_price: dispBase,
      base_unit: dispUnit,
      snapshot: snapshot
    };
  }

  /**
   * Parse Legacy C# XmlSerializer ledger.dat / scrap_receiving_data.xml
   */
  function parseLegacyXml(xmlText) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('XML/DAT 文件格式解析失败，请确认是旧版桌面端导出的账本文件');
    }
    var zones = [];
    var zoneNodes = doc.querySelectorAll('Zones > ZoneConfig');
    zoneNodes.forEach(function (node, idx) {
      var name = (node.querySelector('Name') ? node.querySelector('Name').textContent : '').trim();
      var subtitle = (node.querySelector('Subtitle') ? node.querySelector('Subtitle').textContent : '').trim();
      var colorIndex = parseInt(node.querySelector('ColorIndex') ? node.querySelector('ColorIndex').textContent : idx, 10) || 0;
      if (name) zones.push({ name: name, subtitle: subtitle, color_index: colorIndex, sort_order: idx });
    });

    var records = [];
    var recNodes = doc.querySelectorAll('Records > ReceiveRecord');
    recNodes.forEach(function (node) {
      function txt(tag, def) {
        var el = node.querySelector(tag);
        return el ? el.textContent.trim() : (def || '');
      }
      var wVal = num(txt('WeightValue', '0'), 0);
      var wUnit = txt('WeightUnit', 'kg') || 'kg';
      var unitPrice = num(txt('UnitPricePerKg', '0'), 0);
      var amount = num(txt('Amount', '0'), 0);
      var settle = txt('SettleStatus', '未结算') || '未结算';
      var paid = settle === '已结清' ? amount : 0;
      records.push({
        id: txt('Id', genId('SH')),
        receive_date: txt('ReceiveDate', todayStr()),
        zone: txt('Zone', '下炉料'),
        item_name: txt('ItemName', '旧版迁入货品'),
        weight_value: wVal,
        weight_unit: wUnit,
        weight_kg: toKg(wVal, wUnit),
        unit_price_per_kg: round2(unitPrice),
        amount: round2(amount),
        paid_amount: round2(paid),
        debt_amount: round2(Math.max(0, amount - paid)),
        client_name: txt('ClientName', ''),
        settle_status: settle,
        stock_status: txt('StockStatus', '在库') || '在库',
        notes: txt('Notes', '')
      });
    });

    return { zones: zones, records: records };
  }

  /* ---------- Toast & Modal ---------- */
  function toast(msg, type) {
    var box = document.getElementById('toast-container');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(function () { el.remove(); }, 260);
    }, 3000);
  }

  /* ---------- Crisp Commercial SVG Icon System (Lucide-style 1.75px stroke) ---------- */
  var SVG_PATHS = {
    package: '<path d="M16.5 9.4 7.55 4.24"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
    trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>',
    barChart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/>',
    truck: '<path d="M5 18H3c-.6 0-1-.4-1-1V7c0-.6.4-1 1-1h10c.6 0 1 .4 1 1v11"/><path d="M14 9h4l4 4v4c0 .6-.4 1-1 1h-2"/><circle cx="7" cy="18" r="2"/><path d="M15 18H9"/><circle cx="17" cy="18" r="2"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    crown: '<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    store: '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    chip: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    chevronDown: '<polyline points="6 9 12 15 18 9"/>',
    chevronRight: '<polyline points="9 18 15 12 9 6"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    key: '<path d="m21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
    cloud: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'
  };

  function icon(name, size) {
    var s = size || 16;
    var p = SVG_PATHS[name] || SVG_PATHS.package;
    return '<svg class="svg-ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }

  function compressImageFile(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('未选择图片'));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('图片读取失败')); };
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = function () { reject(new Error('无法解析该图片')); };
        img.onload = function () {
          var limit = maxDim || 640;
          var w = img.width, h = img.height;
          if (w > limit || h > limit) {
            if (w >= h) { h = Math.round(h * limit / w); w = limit; }
            else { w = Math.round(w * limit / h); h = limit; }
          }
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', quality || 0.72));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  var _modalStack = [];
  var _escBound = false;

  function syncBodyModalLock() {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('modal-open', _modalStack.length > 0);
    }
  }

  function ensureEscListener() {
    if (_escBound || typeof document === 'undefined') return;
    _escBound = true;
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && _modalStack.length > 0) {
        closeModal();
      }
    });
  }

  function openModal(opts) {
    var baseRoot = document.getElementById('modal-root');
    if (!baseRoot) return;
    ensureEscListener();

    var depth = _modalStack.length;
    var layer;
    var isBase = depth === 0;
    if (isBase) {
      layer = baseRoot;
      layer.classList.remove('hidden');
      layer.style.zIndex = '2000';
    } else {
      layer = document.createElement('div');
      layer.className = 'modal-backdrop modal-stack-layer';
      layer.style.zIndex = String(2000 + depth * 20);
      document.body.appendChild(layer);
    }

    layer.classList.toggle('is-drawer', !!opts.drawer);
    var dlgClass = opts.drawer ? 'modal-dialog drawer-sheet' : ('modal-dialog ' + (opts.large ? 'modal-lg' : ''));
    layer.innerHTML =
      '<div class="' + dlgClass + '">' +
        '<div class="modal-header">' +
          '<div class="modal-title">' + escHtml(opts.title || '提示') + '</div>' +
          '<button type="button" class="modal-close" id="modal-close-x" title="关闭">' + icon('x', 18) + '</button>' +
        '</div>' +
        '<div class="modal-body" id="modal-body-slot">' + (opts.bodyHtml || '') + '</div>' +
        (opts.footerHtml ? ('<div class="modal-footer" id="modal-footer-slot">' + opts.footerHtml + '</div>') : '') +
      '</div>';

    var entry = { el: layer, isBase: isBase, onClose: opts.onClose };
    _modalStack.push(entry);
    syncBodyModalLock();

    var closeThis = function () { closeModal(entry); };
    var closeBtn = layer.querySelector('#modal-close-x');
    if (closeBtn) closeBtn.onclick = closeThis;
    layer.onclick = function (e) {
      if (e.target === layer && !opts.preventBackdropClose) {
        closeThis();
      }
    };
    if (typeof opts.onMount === 'function') {
      opts.onMount(layer);
    }
  }

  function closeModal(targetEntry) {
    if (!_modalStack.length) return;
    var entry = null;
    if (targetEntry && targetEntry.el) {
      var idx = _modalStack.indexOf(targetEntry);
      if (idx === -1) return;
      entry = _modalStack.splice(idx, 1)[0];
    } else {
      entry = _modalStack.pop();
    }
    if (!entry) return;
    if (entry.isBase) {
      entry.el.classList.add('hidden');
      entry.el.classList.remove('is-drawer');
      entry.el.innerHTML = '';
    } else if (entry.el && entry.el.parentNode) {
      entry.el.parentNode.removeChild(entry.el);
    }
    syncBodyModalLock();
    if (typeof entry.onClose === 'function') {
      try { entry.onClose(); } catch (e) {}
    }
  }

  function closeAllModals() {
    while (_modalStack.length > 0) {
      closeModal();
    }
  }

  function isModalOpen() {
    return _modalStack.length > 0;
  }

  function confirmAction(opts) {
    var cfg = opts || {};
    var detailRows = Array.isArray(cfg.details) ? cfg.details : [];
    var detailHtml = detailRows.length
      ? ('<div class="confirm-detail-box">' + detailRows.map(function (row) {
          return '<div class="cdb-row"><span>' + escHtml(row.label) + '</span><b class="' + (row.cls || '') + '">' + escHtml(row.value) + '</b></div>';
        }).join('') + '</div>')
      : '';
    var btnCls = cfg.danger ? 'btn-danger' : (cfg.success ? 'btn-success' : 'btn-gold');
    openModal({
      title: cfg.title || '请确认操作',
      preventBackdropClose: true,
      bodyHtml:
        '<div style="font-size:14px;color:#0F172A;line-height:1.65;margin-bottom:' + (detailHtml ? '12px' : '4px') + ';">' + escHtml(cfg.message || '确定执行此操作吗？') + '</div>' +
        detailHtml +
        (cfg.warnNote ? ('<div style="font-size:12px;color:#B45309;margin-top:10px;">' + escHtml(cfg.warnNote) + '</div>') : ''),
      footerHtml:
        '<button type="button" class="btn btn-outline" id="cf-cancel">' + escHtml(cfg.cancelText || '取消') + '</button>' +
        '<button type="button" class="btn ' + btnCls + '" id="cf-ok">' + escHtml(cfg.confirmText || '确认执行') + '</button>',
      onMount: function (root) {
        root.querySelector('#cf-cancel').onclick = function () { closeModal(); };
        root.querySelector('#cf-ok').onclick = function () {
          var okBtn = root.querySelector('#cf-ok');
          if (okBtn && okBtn.disabled) return;
          if (okBtn) { okBtn.disabled = true; okBtn.textContent = '处理中...'; }
          closeModal();
          if (typeof cfg.onConfirm === 'function') cfg.onConfirm();
        };
      }
    });
  }

  /* ---------- Android Native Bridge Wrapper ---------- */
  var Bridge = {
    isAndroid: function () {
      return typeof global.AndroidBridge !== 'undefined' && global.AndroidBridge !== null;
    },
    getAppInfo: function () {
      if (this.isAndroid() && typeof global.AndroidBridge.getAppInfo === 'function') {
        try { return JSON.parse(global.AndroidBridge.getAppInfo()); } catch (e) {}
      }
      return { platform: 'web', version: '5.8.0' };
    },
    openExternalUrl: function (url) {
      if (!url) return;
      if (this.isAndroid() && typeof global.AndroidBridge.openUrl === 'function') {
        try { global.AndroidBridge.openUrl(url); return; } catch (e) {}
      }
      global.open(url, '_blank', 'noopener');
    },
    copyText: function (text, triggerBtn) {
      var str = String(text == null ? '' : text);
      if (!str) return false;
      function markCopied() {
        toast('已复制：' + (str.length > 28 ? (str.slice(0, 28) + '...') : str), 'success');
        if (triggerBtn && triggerBtn.textContent) {
          var orig = triggerBtn.getAttribute('data-orig-txt') || triggerBtn.textContent;
          triggerBtn.setAttribute('data-orig-txt', orig);
          triggerBtn.textContent = '已复制 ✓';
          clearTimeout(triggerBtn._copyTimer);
          triggerBtn._copyTimer = setTimeout(function () {
            triggerBtn.textContent = orig;
          }, 2000);
        }
      }
      function legacyCopy() {
        try {
          var ta = document.createElement('textarea');
          ta.value = str;
          ta.setAttribute('readonly', 'readonly');
          ta.style.position = 'fixed';
          ta.style.top = '-9999px';
          ta.style.left = '-9999px';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          try { ta.setSelectionRange(0, str.length); } catch (e) {}
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          return ok;
        } catch (e) {
          return false;
        }
      }
      if (this.isAndroid() && typeof global.AndroidBridge.copyText === 'function') {
        try {
          global.AndroidBridge.copyText(str);
          markCopied();
          return true;
        } catch (e) {}
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(str).then(function () {
          markCopied();
        }).catch(function () {
          if (legacyCopy()) markCopied();
          else toast('请长按手动复制：' + str, 'info');
        });
        return true;
      }
      if (legacyCopy()) {
        markCopied();
        return true;
      }
      toast('请长按手动复制：' + str, 'info');
      return false;
    },
    setStatusBarStyle: function (darkIcons) {
      if (this.isAndroid() && typeof global.AndroidBridge.setStatusBarStyle === 'function') {
        try { global.AndroidBridge.setStatusBarStyle(!!darkIcons); } catch (e) {}
      }
    },
    saveData: function (key, value) {
      try { global.localStorage.setItem(key, value); } catch (e) {}
      if (this.isAndroid() && typeof global.AndroidBridge.saveData === 'function') {
        try { global.AndroidBridge.saveData(key, value); } catch (e) {}
      }
    },
    loadData: function (key) {
      var val = null;
      try { val = global.localStorage.getItem(key); } catch (e) {}
      if (!val && this.isAndroid() && typeof global.AndroidBridge.loadData === 'function') {
        try { val = global.AndroidBridge.loadData(key); } catch (e) {}
      }
      return val;
    },
    fetchDomesticQuotes: function () {
      if (this.isAndroid() && typeof global.AndroidBridge.fetchDomesticQuotes === 'function') {
        try {
          var raw = global.AndroidBridge.fetchDomesticQuotes();
          if (raw) return JSON.parse(raw);
        } catch (e) {}
      }
      return null;
    },
    fetchDomesticQuotesAsync: function (forceKline) {
      var self = this;
      if (!self.isAndroid()) return Promise.resolve(null);
      if (typeof global.AndroidBridge.fetchDomesticQuotesAsync === 'function') {
        return new Promise(function (resolve) {
          var settled = false;
          var timer = setTimeout(function () {
            if (!settled) { settled = true; resolve(null); }
          }, 5500);
          global.__onNativeQuotes = function (jsonStr) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { resolve(jsonStr ? JSON.parse(jsonStr) : null); } catch (e) { resolve(null); }
          };
          try {
            global.AndroidBridge.fetchDomesticQuotesAsync(!!forceKline);
          } catch (e) {
            if (!settled) { settled = true; clearTimeout(timer); resolve(null); }
          }
        });
      }
      return Promise.resolve(self.fetchDomesticQuotes());
    },
    saveImageToGallery: function (dataUrl, fileName) {
      var b64 = dataUrl.indexOf(',') !== -1 ? dataUrl.split(',')[1] : dataUrl;
      if (this.isAndroid() && typeof global.AndroidBridge.saveImageToGallery === 'function') {
        try {
          global.AndroidBridge.saveImageToGallery(b64, fileName);
          toast('已保存高清凭证至手机相册 Pictures/金算盘凭证', 'success');
          return true;
        } catch (e) {}
      }
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('已下载高清图片：' + fileName, 'success');
      return true;
    },
    shareImage: function (dataUrl, fileName) {
      var b64 = dataUrl.indexOf(',') !== -1 ? dataUrl.split(',')[1] : dataUrl;
      if (this.isAndroid() && typeof global.AndroidBridge.shareImage === 'function') {
        try {
          global.AndroidBridge.shareImage(b64, fileName);
          return true;
        } catch (e) {}
      }
      // Browser Web Share API fallback
      if (navigator.share && navigator.canShare) {
        fetch(dataUrl).then(function (r) { return r.blob(); }).then(function (blob) {
          var file = new File([blob], fileName, { type: 'image/png' });
          if (navigator.canShare({ files: [file] })) {
            return navigator.share({ files: [file], title: fileName });
          }
          Bridge.saveImageToGallery(dataUrl, fileName);
        }).catch(function () {
          Bridge.saveImageToGallery(dataUrl, fileName);
        });
        return true;
      }
      Bridge.saveImageToGallery(dataUrl, fileName);
      return true;
    },
    saveTextFile: function (content, fileName, mimeType) {
      if (this.isAndroid() && typeof global.AndroidBridge.saveTextFile === 'function') {
        try {
          global.AndroidBridge.saveTextFile(content, fileName, mimeType || 'text/plain;charset=utf-8');
          toast('已导出文件到手机 Downloads/金算盘报表：' + fileName, 'success');
          return true;
        } catch (e) {}
      }
      var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('已导出：' + fileName, 'success');
      return true;
    },
    haptic: function (type) {
      if (this.isAndroid() && typeof global.AndroidBridge.haptic === 'function') {
        try { global.AndroidBridge.haptic(type || 'light'); } catch (e) {}
      }
    }
  };

  /* ---------- Canvas HD PNG Generators ---------- */
  function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
    var str = String(text || '无');
    var line = '';
    var lines = [];
    for (var i = 0; i < str.length; i++) {
      var test = line + str[i];
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = str[i];
        if (lines.length >= (maxLines || 3)) break;
      } else {
        line = test;
      }
    }
    if (line && lines.length < (maxLines || 3)) lines.push(line);
    var startY = y - ((lines.length - 1) * lineH) / 2;
    lines.forEach(function (ln, idx) {
      ctx.fillText(ln, x, startY + idx * lineH);
    });
  }

  function renderReceiptPng(record, tenant, zoneTheme, storeName, opts) {
    var showFormula = !!(opts && opts.showFormula);
    var W = 1000, H = 1040;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    var th = zoneTheme || getZoneTheme(2);
    var isInv = record.business_type === 'inventory' || !isWeightUnit(record.weight_unit);
    var titleText = (tenant && tenant.receipt_title) || '收货入库凭证';
    if (isInv && titleText.indexOf('贵金属废料') === 0 && titleText.indexOf('电子') === -1) {
      titleText = '电子元器件库存入库凭证';
    }
    var compName = (tenant && tenant.company_name) || '金算盘收货台账';
    var footerText = (tenant && tenant.receipt_footer) || (compName + '  |  联系电话：' + ((tenant && tenant.contact_phone) || '—'));

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // Header Navy Band + Gold Bar
    ctx.fillStyle = '#0F1E36';
    ctx.fillRect(0, 0, W, 176);
    ctx.fillStyle = '#D4A648';
    ctx.fillRect(0, 176, W, 8);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FDE6A4';
    ctx.font = 'bold 40px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(titleText, W / 2, 62);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '20px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(compName + (storeName ? (' · ' + storeName) : ''), W / 2, 110);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '18px Consolas, "Microsoft YaHei", monospace';
    ctx.fillText('入库单号：' + record.id + '    |    收货日期：' + record.receive_date, W / 2, 146);

    // Zone & Status Strip
    ctx.fillStyle = th.bg;
    ctx.fillRect(48, 206, 904, 58);
    ctx.strokeStyle = th.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 206, 904, 58);
    ctx.fillStyle = th.title;
    ctx.font = 'bold 22px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(
      '货区分类：' + record.zone + '      |      库存状态：' + record.stock_status + '      |      结算状态：' + record.settle_status,
      W / 2, 235
    );

    // Detail Table Rows (Auto-adapts to Scrap Metal vs Electronic Component Inventory)
    var invSpecParts = [];
    if (record.part_number) invSpecParts.push('料号:' + record.part_number);
    if (record.brand) invSpecParts.push('品牌:' + record.brand);
    if (record.package_type) invSpecParts.push('封装:' + record.package_type);
    if (record.date_code) invSpecParts.push('DC:' + record.date_code);
    if (record.condition_grade) invSpecParts.push(record.condition_grade);
    if (record.warehouse_bin) invSpecParts.push('仓位:' + record.warehouse_bin);

    var displayUnit = (record.weight_unit === 'jin' ? '斤' : record.weight_unit);
    var qtyText = isWeightUnit(record.weight_unit)
      ? (record.weight_value + ' ' + displayUnit + (record.weight_unit !== 'kg' ? ('   （折合 ' + fmtPrice(record.weight_kg, record.weight_unit === 'g' ? 4 : 3) + ' kg）') : ''))
      : (record.weight_unit === '批'
          ? (record.weight_value + ' 批   （统货一口价）')
          : (record.weight_value + ' ' + displayUnit + (record.remaining_qty !== undefined ? ('   （当前在库余 ' + record.remaining_qty + ' ' + displayUnit + '）') : '')));
    var unitPriceUnit = record.weight_unit === 'kg' ? '公斤' : unitShortLabel(record.weight_unit);

    var rows = [
      ['卖货方（客户）', (record.client_name || '散客') + (record.client_tier === 'vip' ? '  [VIP]' : '') + (record.client_phone ? ('  ' + record.client_phone) : ''), false],
      [isInv ? '元器件 / 料号' : '货品名称', (record.item_name || '—') + (isInv && record.part_number ? ('  [' + record.part_number + ']') : ''), true],
      [isInv ? '入库数量' : '实收重量', qtyText, true, true],
      ['货物单价', record.unit_price_per_kg > 0 ? ('¥ ' + fmtPrice(displayUnitPrice(record.unit_price_per_kg, record.weight_unit), record.weight_unit === 'g' ? 4 : 2) + ' / ' + unitPriceUnit) : '一口价 / 议价', false],
      ['货款总金额', record.amount > 0 ? ('¥ ' + fmtPrice(record.amount, 2)) : '待核算', true, true],
      ['已付 / 未结欠款', '已付 ¥ ' + fmtPrice(record.paid_amount, 2) + '    |    未结欠款 ¥ ' + fmtPrice(record.debt_amount, 2), false, record.debt_amount > 0],
      [isInv ? '规格 / 仓位备注' : '货品说明 / 备注', ((invSpecParts.length ? (invSpecParts.join(' · ') + (record.notes || (showFormula && record.strategy_snapshot) ? ' | ' : '')) : '') + (showFormula && record.strategy_snapshot ? ('[' + record.strategy_snapshot + '] ') : '') + (record.notes || '')) || '无', false]
    ];

    var y = 286;
    ctx.textAlign = 'left';
    rows.forEach(function (row, idx) {
      var h = idx === 6 ? 104 : 76;
      // Label Cell
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(48, y, 248, h);
      // Value Cell
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(296, y, 656, h);
      // Borders
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(48, y, 248, h);
      ctx.strokeRect(296, y, 656, h);

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 21px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.fillText(row[0], 68, y + h / 2);

      ctx.fillStyle = row[3] ? '#B91C1C' : '#0F172A';
      ctx.font = (row[2] ? 'bold 26px' : '22px') + ' "Microsoft YaHei", "PingFang SC", sans-serif';
      if (idx === 6) {
        ctx.font = '20px "Microsoft YaHei", "PingFang SC", sans-serif';
        wrapText(ctx, row[1], 318, y + h / 2, 616, 28, 3);
      } else {
        ctx.fillText(row[1], 318, y + h / 2);
      }
      y += h;
    });

    // Signatures
    ctx.fillStyle = '#475569';
    ctx.font = '20px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('送货方签字确认：____________________', 54, 910);
    ctx.fillText('经手验货人：' + (record.salesperson_name || '—'), 610, 910);

    // Bottom Brand Footer
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 956, W, 84);
    ctx.fillStyle = '#D4A648';
    ctx.fillRect(0, 956, W, 3);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F1E36';
    ctx.font = 'bold 20px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(footerText, W / 2, 986);
    ctx.fillStyle = '#64748B';
    ctx.font = '14px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('注：本凭证仅作内部收货核对参考，不替代正规税务发票或书面合同', W / 2, 1018);

    return canvas.toDataURL('image/png');
  }

  function renderStatementPng(clientSummary, orders, tenant) {
    var list = (orders || []).slice(0, 14);
    var W = 1000;
    var rowH = 54;
    var H = Math.max(760, 410 + list.length * rowH + 140);
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    var compName = (tenant && tenant.company_name) || '金算盘贵金属回收';
    var footerText = (tenant && tenant.receipt_footer) || (compName + '  |  联系电话：' + ((tenant && tenant.contact_phone) || '—'));

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // Header
    ctx.fillStyle = '#0F1E36';
    ctx.fillRect(0, 0, W, 155);
    ctx.fillStyle = '#D4A648';
    ctx.fillRect(0, 155, W, 7);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FDE6A4';
    ctx.font = 'bold 36px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('客户往来对账单', W / 2, 54);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '20px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(compName + '   |   对账日期：' + todayStr(), W / 2, 108);

    // Client KPI Box
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(44, 184, 912, 120);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(44, 184, 912, 120);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F1E36';
    ctx.font = 'bold 26px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('往来客户：' + clientSummary.client_name + (clientSummary.client_tier === 'vip' ? ' [VIP]' : ''), 66, 222);

    ctx.font = '20px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('交易笔数：' + clientSummary.count + ' 笔', 66, 268);
    ctx.fillText('应付总额：' + fmtMoney(clientSummary.total_amount), 240, 268);
    ctx.fillStyle = '#047857';
    ctx.fillText('已付：' + fmtMoney(clientSummary.total_paid), 500, 268);
    ctx.fillStyle = '#DC2626';
    ctx.font = 'bold 22px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('待结欠款：' + fmtMoney(clientSummary.total_debt), 700, 268);

    // Table Header
    var y = 328;
    var cols = [
      { label: '日期', x: 44, w: 132 },
      { label: '货品名称 / 货区', x: 176, w: 250 },
      { label: '数量 / 重量', x: 426, w: 120 },
      { label: '货款金额', x: 546, w: 145 },
      { label: '已付金额', x: 691, w: 135 },
      { label: '待结欠款', x: 826, w: 130 }
    ];
    ctx.fillStyle = '#0F1E36';
    ctx.fillRect(44, y, 912, 46);
    ctx.fillStyle = '#FDE6A4';
    ctx.font = 'bold 18px "Microsoft YaHei", "PingFang SC", sans-serif';
    cols.forEach(function (c) {
      ctx.fillText(c.label, c.x + 12, y + 23);
    });
    y += 46;

    // Table Body
    list.forEach(function (o, i) {
      ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      ctx.fillRect(44, y, 912, rowH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.strokeRect(44, y, 912, rowH);

      ctx.font = '17px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.fillStyle = '#334155';
      ctx.fillText(o.receive_date, cols[0].x + 10, y + rowH / 2);
      ctx.fillStyle = '#0F172A';
      var itemFull = (o.item_name || '') + (o.zone ? (' (' + o.zone + ')') : '');
      var itemMax = cols[1].w - 16;
      var itemLabel = itemFull;
      if (ctx.measureText(itemLabel).width > itemMax) {
        while (itemLabel.length > 1 && ctx.measureText(itemLabel + '…').width > itemMax) itemLabel = itemLabel.slice(0, -1);
        itemLabel += '…';
      }
      ctx.fillText(itemLabel, cols[1].x + 10, y + rowH / 2);
      var dispUnit = o.weight_unit === 'jin' ? '斤' : (o.weight_unit || 'kg');
      var qtyStr = o.weight_unit === '批'
        ? (fmtQty(o.weight_value || 1) + ' 批')
        : (fmtQty(o.weight_value !== undefined ? o.weight_value : o.weight_kg) + ' ' + dispUnit);
      ctx.fillText(qtyStr, cols[2].x + 10, y + rowH / 2);
      ctx.fillText(fmtPrice(o.amount, 2), cols[3].x + 10, y + rowH / 2);
      ctx.fillStyle = '#047857';
      ctx.fillText(fmtPrice(o.paid_amount, 2), cols[4].x + 10, y + rowH / 2);
      ctx.fillStyle = o.debt_amount > 0 ? '#DC2626' : '#64748B';
      ctx.font = o.debt_amount > 0 ? 'bold 18px "Microsoft YaHei", sans-serif' : '17px "Microsoft YaHei", sans-serif';
      ctx.fillText(fmtPrice(o.debt_amount, 2), cols[5].x + 10, y + rowH / 2);
      y += rowH;
    });

    if (orders.length > list.length) {
      ctx.fillStyle = '#64748B';
      ctx.font = '16px "Microsoft YaHei", sans-serif';
      ctx.fillText('（共 ' + orders.length + ' 笔，以上展示最新 ' + list.length + ' 笔明细）', 50, y + 26);
    }

    // Footer
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, H - 78, W, 78);
    ctx.fillStyle = '#D4A648';
    ctx.fillRect(0, H - 78, W, 3);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F1E36';
    ctx.font = 'bold 19px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(footerText, W / 2, H - 48);
    ctx.fillStyle = '#64748B';
    ctx.font = '14px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('注：本对账单仅作内部往来核对参考，不替代正规税务发票或法律合同', W / 2, H - 20);

    return canvas.toDataURL('image/png');
  }

  /* ---------- Multi-Sheet Excel (.xls SpreadsheetML) & CSV Exporters ---------- */
  function buildCsvContent(records, storeMap) {
    var lines = [];
    lines.push('单号,收货日期,业务类型,门店,经手业务员,货区分类,货品名称,料号/型号,品牌,封装规格,批次(DC),成色品质,仓位货架,原入库数量,单位,已出库数量,当前剩余库存,折合公斤(kg),单价(元),货款总金额(元),已付金额(元),未结欠款(元),客户名称,客户等级,库存状态,结算状态,出库明细摘要,价格策略快照,备注');
    records.forEach(function (r) {
      var stName = (storeMap && storeMap[r.store_id]) ? storeMap[r.store_id].name : (r.store_id || '');
      var st = getStockStats(r);
      var outSummary = st.logs.map(function (lg) {
        return (lg.date || '') + ' 出' + fmtQty(lg.qty) + st.dispUnit + (lg.buyer ? ('→' + lg.buyer) : '') + (num(lg.sale_amount, 0) > 0 ? ('(¥' + round2(lg.sale_amount) + ')') : '');
      }).join(' | ');
      lines.push([
        csvEscape(r.id),
        csvEscape(r.receive_date),
        csvEscape(r.business_type === 'inventory' ? '电子库存' : '贵金属废料'),
        csvEscape(stName),
        csvEscape(r.salesperson_name),
        csvEscape(r.zone),
        csvEscape(r.item_name),
        csvEscape(r.part_number || ''),
        csvEscape(r.brand || ''),
        csvEscape(r.package_type || ''),
        csvEscape(r.date_code || ''),
        csvEscape(r.condition_grade || ''),
        csvEscape(r.warehouse_bin || ''),
        st.totalQty,
        csvEscape(st.dispUnit),
        st.shippedQty,
        st.remainingQty,
        r.weight_kg,
        r.unit_price_per_kg,
        round2(r.amount).toFixed(2),
        round2(r.paid_amount).toFixed(2),
        round2(r.debt_amount).toFixed(2),
        csvEscape(r.client_name),
        csvEscape(r.client_tier === 'vip' ? 'VIP' : '普通'),
        csvEscape(r.stock_status),
        csvEscape(r.settle_status),
        csvEscape(outSummary),
        csvEscape(r.strategy_snapshot),
        csvEscape(r.notes)
      ].join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  function xmlCell(val, type) {
    var t = type || 'String';
    return '<Cell><Data ss:Type="' + t + '">' + escXml(val) + '</Data></Cell>';
  }

  function buildExcelWorkbookXml(records, payments, debts, storeStats, storeMap) {
    function buildSheet(name, headers, rows) {
      var s = '<Worksheet ss:Name="' + escXml(name) + '"><Table>';
      s += '<Row ss:StyleID="hdr">' + headers.map(function (h) { return xmlCell(h, 'String'); }).join('') + '</Row>';
      rows.forEach(function (r) {
        s += '<Row>' + r.map(function (c) {
          return xmlCell(c.v, c.t || 'String');
        }).join('') + '</Row>';
      });
      s += '</Table></Worksheet>';
      return s;
    }

    var sheet1Rows = records.map(function (r) {
      var stName = (storeMap[r.store_id] && storeMap[r.store_id].name) || '';
      var st = getStockStats(r);
      return [
        { v: r.id }, { v: r.receive_date }, { v: stName }, { v: r.salesperson_name || '' },
        { v: r.zone }, { v: r.item_name },
        { v: st.totalQty, t: 'Number' }, { v: st.dispUnit },
        { v: st.shippedQty, t: 'Number' }, { v: st.remainingQty, t: 'Number' },
        { v: round3(r.weight_kg), t: 'Number' },
        { v: round2(r.unit_price_per_kg), t: 'Number' }, { v: round2(r.amount), t: 'Number' },
        { v: round2(r.paid_amount), t: 'Number' }, { v: round2(r.debt_amount), t: 'Number' },
        { v: r.client_name || '' }, { v: r.stock_status }, { v: r.settle_status }, { v: r.notes || '' }
      ];
    });

    var sheet2Rows = payments.map(function (p) {
      var stName = (storeMap[p.store_id] && storeMap[p.store_id].name) || '';
      return [
        { v: p.id }, { v: p.pay_date }, { v: stName },
        { v: p.direction === 'receivable_in' ? '出货回款' : '收货付款' },
        { v: p.client_name || '' }, { v: p.record_id || '' },
        { v: round2(p.amount), t: 'Number' }, { v: p.pay_method || '' },
        { v: p.operator_name || '' }, { v: p.notes || '' }
      ];
    });

    var sheet3Rows = debts.map(function (d) {
      return [
        { v: d.client_name }, { v: d.client_tier === 'vip' ? 'VIP' : '普通' },
        { v: d.count, t: 'Number' }, { v: round2(d.total_amount), t: 'Number' },
        { v: round2(d.total_paid), t: 'Number' }, { v: round2(d.total_debt), t: 'Number' },
        { v: d.overdue_count, t: 'Number' }
      ];
    });

    var sheet4Rows = storeStats.map(function (st) {
      return [
        { v: st.name }, { v: st.count, t: 'Number' },
        { v: round3(st.weight_kg), t: 'Number' }, { v: round2(st.amount), t: 'Number' },
        { v: round2(st.paid), t: 'Number' }, { v: round2(st.debt), t: 'Number' },
        { v: round2(st.collection), t: 'Number' }
      ];
    });

    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<?mso-application progid="Excel.Sheet"?>\n' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n' +
      ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n' +
      '<Styles>' +
        '<Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FDE6A4"/><Interior ss:Color="#0F1E36" ss:Pattern="Solid"/></Style>' +
      '</Styles>\n' +
      buildSheet('收货明细', ['单号', '收货日期', '门店', '业务员', '货区', '货品名称', '原入库量', '单位', '已出库', '在库剩余', '折合公斤(kg)', '单价(元)', '货款总额(元)', '已付金额(元)', '未结欠款(元)', '客户', '库存状态', '结算状态', '备注'], sheet1Rows) +
      buildSheet('收付款流水', ['流水号', '日期', '门店', '资金方向', '客户', '关联单号', '金额(元)', '方式', '操作人', '备注'], sheet2Rows) +
      buildSheet('客户欠款', ['客户名称', '客户等级', '交易笔数', '应付总额(元)', '已付金额(元)', '待结欠款(元)', '逾期笔数'], sheet3Rows) +
      buildSheet('门店业绩', ['门店名称', '收货笔数', '总重量(kg)', '应付总货款(元)', '已付货款(元)', '未结欠款(元)', '出货回款(元)'], sheet4Rows) +
      '</Workbook>';
  }

  JinPan.Utils = {
    ZONE_THEMES: ZONE_THEMES,
    FUTURES_METAL_META: FUTURES_METAL_META,
    SPOT_METAL_META: SPOT_METAL_META,
    METAL_META: METAL_META,
    isBaseMetal: isBaseMetal,
    isSpotSymbol: isSpotSymbol,
    isWeightUnit: isWeightUnit,
    calcQtyForAmount: calcQtyForAmount,
    unitPriceLabel: unitPriceLabel,
    unitShortLabel: unitShortLabel,
    displayUnitPrice: displayUnitPrice,
    storedUnitPrice: storedUnitPrice,
    amountTolerance: amountTolerance,
    fmtPriceInput: fmtPriceInput,
    orderPriceText: orderPriceText,
    isUnpaidMethod: isUnpaidMethod,
    safePhotoUrl: safePhotoUrl,
    getZoneTheme: getZoneTheme,
    round2: round2,
    round3: round3,
    round6: round6,
    num: num,
    toKg: toKg,
    fmtMoney: fmtMoney,
    fmtWeightShort: fmtWeightShort,
    fmtPrice: fmtPrice,
    fmtQty: fmtQty,
    getStockStats: getStockStats,
    escHtml: escHtml,
    highlightMatch: highlightMatch,
    escXml: escXml,
    csvEscape: csvEscape,
    sanitizeFileName: sanitizeFileName,
    todayStr: todayStr,
    daysAgoStr: daysAgoStr,
    nowIso: nowIso,
    genId: genId,
    clone: clone,
    calcStrategyPrice: calcStrategyPrice,
    parseLegacyXml: parseLegacyXml,
    icon: icon,
    compressImageFile: compressImageFile,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    closeAllModals: closeAllModals,
    confirmAction: confirmAction,
    isModalOpen: isModalOpen
  };

  JinPan.Bridge = Bridge;
  JinPan.Canvas = {
    renderReceiptPng: renderReceiptPng,
    renderStatementPng: renderStatementPng
  };
  JinPan.Exporter = {
    buildCsvContent: buildCsvContent,
    buildExcelWorkbookXml: buildExcelWorkbookXml
  };
})(window);
