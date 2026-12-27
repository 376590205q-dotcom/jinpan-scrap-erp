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

  var METAL_META = {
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

  var BASE_METALS = { CU0: 1, SN0: 1, AL0: 1, NI0: 1, ZN0: 1, PB0: 1 };
  function isBaseMetal(sym) { return !!BASE_METALS[String(sym || '').toUpperCase()]; }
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

  function num(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }

  function toKg(weightVal, unit) {
    var v = num(weightVal, 0);
    if (unit === 'g') return round3(v / 1000.0);
    if (unit === 't') return round3(v * 1000.0);
    if (unit === 'jin' || unit === '斤') return round3(v * 0.5);
    if (unit === 'kg') return round3(v);
    return 0;
  }

  function calcQtyForAmount(qtyVal, unit) {
    if (unit === 'kg' || unit === 'g' || unit === 't') return toKg(qtyVal, unit);
    return num(qtyVal, 0);
  }

  function unitPriceLabel(unit) {
    if (unit === 'jin' || unit === '斤') return '元 / 斤';
    if (unit === 'kg' || unit === 'g' || unit === 't') return '元 / 公斤';
    if (unit === '批') return '元 / 整批';
    return '元 / ' + (unit || 'pcs');
  }

  function unitShortLabel(unit) {
    if (unit === 'jin' || unit === '斤') return '斤';
    if (unit === 'kg' || unit === 'g' || unit === 't') return 'kg';
    return unit || 'pcs';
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

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
   * Pricing Strategy Formula Engine — 100% matches shared/api_contract.md §1.6
   */
  function calcStrategyPrice(strategy, quote, gradeInput, clientTier) {
    if (!strategy || !quote) {
      return { unit_price_per_kg: 0, snapshot: '', effective_metal_price: 0 };
    }
    var sym = strategy.metal_symbol || 'AU0';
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

    var perGram = num(quote.per_gram, 0);
    var perKg = num(quote.per_kg, 0);
    if (!perGram) {
      if (sym === 'AG0') perGram = num(quote.price, 0) / 1000.0;
      else if (isBaseMetal(sym)) perGram = num(quote.price, 0) / 1000000.0;
      else perGram = num(quote.price, 0);
    }
    if (!perKg) {
      if (isBaseMetal(sym)) perKg = num(quote.price, 0) / 1000.0;
      else perKg = perGram * 1000.0;
    }

    var unitPrice = 0;
    var effMetalPrice = 0;

    if (mode === 'direct_discount') {
      effMetalPrice = perKg * coeff;
      unitPrice = Math.max(floor, perKg * coeff - fee);
    } else {
      // grade_linked
      if (isBaseMetal(sym)) {
        var basePerKg = num(quote.price, 0) / 1000.0;
        var effBase = Math.max(0, basePerKg * coeff - deduct);
        effMetalPrice = effBase;
        var gradePct = gradeUnit === 'g_per_kg' ? (grade / 10.0) : grade;
        unitPrice = Math.max(floor, (gradePct / 100.0) * effBase - fee);
      } else {
        var effG = Math.max(0, perGram * coeff - deduct);
        effMetalPrice = effG;
        var gradeGPerKg = gradeUnit === 'pct' ? (grade * 10.0) : grade;
        unitPrice = Math.max(floor, gradeGPerKg * effG - fee);
      }
    }

    if (clientTier === 'vip' && vipBonus > 0) {
      unitPrice = unitPrice * (1 + vipBonus / 100.0);
    }
    unitPrice = round2(Math.max(0, unitPrice));

    var unitLabel = gradeUnit === 'pct' ? '%' : 'g/kg';
    var snapshot = sym + '@' + fmtPrice(quote.price, 2) +
      (mode === 'grade_linked' ? (' 品位' + grade + unitLabel) : ' 直接折扣') +
      (clientTier === 'vip' && vipBonus > 0 ? (' VIP+' + vipBonus + '%') : '');

    return {
      unit_price_per_kg: unitPrice,
      effective_metal_price: round2(effMetalPrice),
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

  var _modalOpen = false;
  function openModal(opts) {
    var root = document.getElementById('modal-root');
    if (!root) return;
    _modalOpen = true;
    root.classList.remove('hidden');
    root.innerHTML =
      '<div class="modal-dialog ' + (opts.large ? 'modal-lg' : '') + '">' +
        '<div class="modal-header">' +
          '<div class="modal-title">' + escHtml(opts.title || '提示') + '</div>' +
          '<button class="modal-close" id="modal-close-x" title="关闭">×</button>' +
        '</div>' +
        '<div class="modal-body" id="modal-body-slot">' + (opts.bodyHtml || '') + '</div>' +
        (opts.footerHtml ? ('<div class="modal-footer" id="modal-footer-slot">' + opts.footerHtml + '</div>') : '') +
      '</div>';

    root.querySelector('#modal-close-x').onclick = closeModal;
    root.onclick = function (e) {
      if (e.target === root) closeModal();
    };
    if (typeof opts.onMount === 'function') {
      opts.onMount(root);
    }
  }

  function closeModal() {
    var root = document.getElementById('modal-root');
    if (!root) return;
    _modalOpen = false;
    root.classList.add('hidden');
    root.innerHTML = '';
  }

  function isModalOpen() {
    return _modalOpen;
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
      return { platform: 'web', version: '3.0.0' };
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

  function renderReceiptPng(record, tenant, zoneTheme, storeName) {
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
      ? (record.weight_value + ' ' + displayUnit + '   （折合 ' + fmtPrice(record.weight_kg, 3) + ' kg）')
      : (record.weight_unit === '批'
          ? (record.weight_value + ' 批   （统货一口价）')
          : (record.weight_value + ' ' + displayUnit + (record.remaining_qty !== undefined ? ('   （当前在库余 ' + record.remaining_qty + ' ' + displayUnit + '）') : '')));

    var rows = [
      ['卖货方（客户）', (record.client_name || '散客') + (record.client_tier === 'vip' ? '  [VIP]' : '') + (record.client_phone ? ('  ' + record.client_phone) : ''), false],
      [isInv ? '元器件 / 料号' : '货品名称', (record.item_name || '—') + (isInv && record.part_number ? ('  [' + record.part_number + ']') : ''), true],
      [isInv ? '入库数量' : '实收重量', qtyText, true, true],
      ['货物单价', record.unit_price_per_kg > 0 ? ('¥ ' + fmtPrice(record.unit_price_per_kg, 2) + ' ' + unitPriceLabel(record.weight_unit)) : '一口价 / 议价', false],
      ['货款总金额', record.amount > 0 ? ('¥ ' + fmtPrice(record.amount, 2) + ' 元') : '待核算', true, true],
      ['已付 / 未结欠款', '已付 ¥ ' + fmtPrice(record.paid_amount, 2) + ' 元    |    未结欠款 ¥ ' + fmtPrice(record.debt_amount, 2) + ' 元', false, record.debt_amount > 0],
      [isInv ? '规格 / 仓位备注' : '货品说明 / 备注', (invSpecParts.length ? (invSpecParts.join(' · ') + ' | ') : '') + (record.strategy_snapshot ? ('[' + record.strategy_snapshot + '] ') : '') + (record.notes || '无'), false]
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
    ctx.fillText(footerText, W / 2, 998);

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
      { label: '重量(kg)', x: 426, w: 120 },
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
      var itemLabel = (o.item_name || '').slice(0, 11) + ' (' + (o.zone || '') + ')';
      ctx.fillText(itemLabel, cols[1].x + 10, y + rowH / 2);
      ctx.fillText(fmtPrice(o.weight_kg, 2), cols[2].x + 10, y + rowH / 2);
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
    ctx.fillText(footerText, W / 2, H - 38);

    return canvas.toDataURL('image/png');
  }

  /* ---------- Multi-Sheet Excel (.xls SpreadsheetML) & CSV Exporters ---------- */
  function buildCsvContent(records, storeMap) {
    var lines = [];
    lines.push('单号,收货日期,业务类型,门店,经手业务员,货区分类,货品名称,料号/型号,品牌,封装规格,批次(DC),成色品质,仓位货架,实收数量/重量,单位,当前剩余库存,折合公斤(kg),单价(元),货款总金额(元),已付金额(元),未结欠款(元),客户名称,客户等级,库存状态,结算状态,价格策略快照,备注');
    records.forEach(function (r) {
      var stName = (storeMap && storeMap[r.store_id]) ? storeMap[r.store_id].name : (r.store_id || '');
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
        r.weight_value,
        csvEscape(r.weight_unit),
        r.remaining_qty !== undefined ? r.remaining_qty : (r.stock_status === '已出货' ? 0 : r.weight_value),
        r.weight_kg,
        r.unit_price_per_kg,
        round2(r.amount).toFixed(2),
        round2(r.paid_amount).toFixed(2),
        round2(r.debt_amount).toFixed(2),
        csvEscape(r.client_name),
        csvEscape(r.client_tier === 'vip' ? 'VIP' : '普通'),
        csvEscape(r.stock_status),
        csvEscape(r.settle_status),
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
      return [
        { v: r.id }, { v: r.receive_date }, { v: stName }, { v: r.salesperson_name || '' },
        { v: r.zone }, { v: r.item_name }, { v: round3(r.weight_kg), t: 'Number' },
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
      buildSheet('收货明细', ['单号', '收货日期', '门店', '业务员', '货区', '货品名称', '折合公斤(kg)', '单价(元/kg)', '货款总额(元)', '已付金额(元)', '未结欠款(元)', '客户', '库存状态', '结算状态', '备注'], sheet1Rows) +
      buildSheet('收付款流水', ['流水号', '日期', '门店', '资金方向', '客户', '关联单号', '金额(元)', '方式', '操作人', '备注'], sheet2Rows) +
      buildSheet('客户欠款', ['客户名称', '客户等级', '交易笔数', '应付总额(元)', '已付金额(元)', '待结欠款(元)', '逾期笔数'], sheet3Rows) +
      buildSheet('门店业绩', ['门店名称', '收货笔数', '总重量(kg)', '应付总货款(元)', '已付货款(元)', '未结欠款(元)', '出货回款(元)'], sheet4Rows) +
      '</Workbook>';
  }

  JinPan.Utils = {
    ZONE_THEMES: ZONE_THEMES,
    METAL_META: METAL_META,
    isBaseMetal: isBaseMetal,
    isWeightUnit: isWeightUnit,
    calcQtyForAmount: calcQtyForAmount,
    unitPriceLabel: unitPriceLabel,
    unitShortLabel: unitShortLabel,
    getZoneTheme: getZoneTheme,
    round2: round2,
    round3: round3,
    num: num,
    toKg: toKg,
    fmtMoney: fmtMoney,
    fmtWeightShort: fmtWeightShort,
    fmtPrice: fmtPrice,
    escHtml: escHtml,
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
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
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
