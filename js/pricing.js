/* ==========================================================================
   金算盘 Pro v5.3.0 — Streamlined Dynamic Pricing Formulas
   4-Step Simple Setup + One-Click Templates + Plain-Chinese Formula Preview
   Strict RBAC: Boss edits cost coeffs; Sales only sees authorized buy prices
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Market = JinPan.Market;

  var QUICK_PRESETS = [
    {
      label: '镀金芯片',
      name: '镀金芯片 · 国际金24h 94折',
      price_source: 'futures',
      metal_symbol: 'XAU_CNY',
      calc_mode: 'grade_linked',
      grade_unit: 'g_per_kg',
      default_grade: 2.0,
      coeff: 0.94,
      deduct_per_metal_unit: 0,
      process_fee_per_kg: 15
    },
    {
      label: '含银触点',
      name: '银触点 · 国际银24h 92折',
      price_source: 'futures',
      metal_symbol: 'XAG_CNY',
      calc_mode: 'grade_linked',
      grade_unit: 'pct',
      default_grade: 18,
      coeff: 0.92,
      deduct_per_metal_unit: 0,
      process_fee_per_kg: 8
    },
    {
      label: '废紫铜',
      name: '紫铜光亮丝 · 沪铜93折',
      price_source: 'futures',
      metal_symbol: 'CU0',
      calc_mode: 'grade_linked',
      grade_unit: 'pct',
      default_grade: 96,
      coeff: 0.93,
      deduct_per_metal_unit: 0,
      process_fee_per_kg: 0.5
    },
    {
      label: '自填水贝金价',
      name: '水贝当日金价 · 95折公式',
      price_source: 'manual',
      custom_base_price: 768,
      custom_base_unit: 'per_gram',
      calc_mode: 'grade_linked',
      grade_unit: 'g_per_kg',
      default_grade: 2.0,
      coeff: 0.95,
      deduct_per_metal_unit: 0,
      process_fee_per_kg: 10
    }
  ];

  function getFormulaBadgeHtml(s, rNorm) {
    if (s.price_source === 'manual') {
      var uTxt = s.custom_base_unit === 'per_ton' ? '/吨' : (s.custom_base_unit === 'per_kg' ? '/kg' : '/克');
      var bp = rNorm ? rNorm.base_price : U.num(s.custom_base_price, 0);
      return '<span class="badge badge-gold">自填 ' + U.fmtPrice(bp, s.custom_base_unit === 'per_ton' ? 0 : 2) + uTxt + '</span>';
    }
    if (U.isSpotSymbol(s.metal_symbol)) {
      var mInfo = U.METAL_META[s.metal_symbol] || {};
      return '<span class="badge badge-teal">' + U.escHtml(mInfo.short || s.metal_symbol) + '</span>';
    }
    return '<span class="badge badge-navy">' + U.escHtml(s.metal_symbol) + '</span>';
  }

  function buildPlainRuleText(s) {
    var coeffPct = Math.round(U.num(s.coeff, 1) * 1000) / 10;
    var discStr = coeffPct === 100 ? '不打折' : (coeffPct + '% 折扣');
    var parts = [];
    if (s.calc_mode === 'direct_discount') {
      parts.push('整料直折');
    } else {
      parts.push('默认含量 ' + s.default_grade + (s.grade_unit === 'pct' ? '%' : 'g/kg'));
    }
    parts.push(discStr);
    if (U.num(s.deduct_per_metal_unit, 0) > 0) parts.push('扣 ' + s.deduct_per_metal_unit);
    if (U.num(s.process_fee_per_kg, 0) > 0) parts.push('加工费 ¥' + s.process_fee_per_kg + '/kg');
    return parts.join(' · ');
  }

  function openStrategyModal(existing) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    if (!State.isBoss()) {
      U.toast('仅老板有权配置算价公式', 'warn');
      return;
    }
    var zones = State.getZones();
    var st = existing ? U.clone(existing) : {
      name: '',
      price_source: 'futures',
      metal_symbol: 'XAU_CNY',
      custom_base_price: 768,
      custom_base_unit: 'per_gram',
      zone_name: (zones[0] && zones[0].name) || '分金料',
      calc_mode: 'grade_linked',
      grade_unit: 'g_per_kg',
      default_grade: 2.0,
      coeff: 0.94,
      deduct_per_metal_unit: 0,
      process_fee_per_kg: 15.0,
      vip_bonus_pct: 1.0,
      floor_price_per_kg: 0,
      enabled: 1,
      notes: ''
    };
    if (!st.price_source) st.price_source = 'futures';
    if (!st.custom_base_unit) st.custom_base_unit = 'per_gram';
    var isManualInit = st.price_source === 'manual';
    var isDirectInit = st.calc_mode === 'direct_discount';
    var hasAdvSet = !!(existing && (U.num(st.deduct_per_metal_unit, 0) > 0 || U.num(st.floor_price_per_kg, 0) > 0 || !st.enabled || st.notes));

    var presetsBar = !existing ? (
      '<div class="st-preset-row">' +
        '<span class="st-preset-lbl">一键套模板：</span>' +
        QUICK_PRESETS.map(function (p, i) {
          return '<button type="button" class="st-preset-pill" data-pidx="' + i + '">' + U.escHtml(p.label) + '</button>';
        }).join('') +
      '</div>'
    ) : '';

    U.openModal({
      preventBackdropClose: true,
      title: existing ? ('编辑算价公式 — ' + existing.name) : '新增算价公式（4步极简配好）',
      bodyHtml:
        presetsBar +
        '<div class="st-form-stack">' +
          '<div class="field">' +
            '<label>1. 公式名称 *</label>' +
            '<input type="text" id="st-name" value="' + U.escHtml(st.name) + '" placeholder="如：镀金芯片 94折 / 水贝金价公式">' +
          '</div>' +

          '<div class="field">' +
            '<label>2. 基准价来源</label>' +
            '<input type="hidden" id="st-source" value="' + (isManualInit ? 'manual' : 'futures') + '">' +
            '<div class="st-seg-pair" id="st-source-seg">' +
              '<button type="button" class="st-seg-btn ' + (!isManualInit ? 'active' : '') + '" data-val="futures">挂钩实时行情</button>' +
              '<button type="button" class="st-seg-btn ' + (isManualInit ? 'active' : '') + '" data-val="manual">手动自填牌价</button>' +
            '</div>' +
          '</div>' +

          '<div class="field ' + (isManualInit ? 'hidden' : '') + '" id="st-futures-wrap">' +
            '<select id="st-metal">' +
              '<optgroup label="24小时国际现货折算 &amp; 上金所现货（收盘不断档 · 无期货升水）">' +
                Object.keys(U.SPOT_METAL_META).map(function (sym) {
                  var m = U.SPOT_METAL_META[sym];
                  return '<option value="' + sym + '" ' + (st.metal_symbol === sym ? 'selected' : '') + '>' + m.name + ' (' + m.unit + ')</option>';
                }).join('') +
              '</optgroup>' +
              '<optgroup label="国内 10 大金属期货主连（上期所 / 广期所）">' +
                Object.keys(U.FUTURES_METAL_META).map(function (sym) {
                  var m = U.FUTURES_METAL_META[sym];
                  return '<option value="' + sym + '" ' + (st.metal_symbol === sym ? 'selected' : '') + '>' + sym + ' ' + m.name + ' (' + m.unit + ')</option>';
                }).join('') +
              '</optgroup>' +
            '</select>' +
          '</div>' +

          '<div class="field ' + (!isManualInit ? 'hidden' : '') + '" id="st-manual-wrap">' +
            '<div class="input-group">' +
              '<input type="number" step="0.01" id="st-custom-price" value="' + (st.custom_base_price || '') + '" placeholder="填当日牌价，如 768">' +
              '<select id="st-custom-unit">' +
                '<option value="per_gram" ' + (st.custom_base_unit === 'per_gram' ? 'selected' : '') + '>元 / 克</option>' +
                '<option value="per_kg" ' + (st.custom_base_unit === 'per_kg' ? 'selected' : '') + '>元 / 公斤</option>' +
                '<option value="per_ton" ' + (st.custom_base_unit === 'per_ton' ? 'selected' : '') + '>元 / 吨</option>' +
              '</select>' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label>3. 算价方式</label>' +
            '<input type="hidden" id="st-mode" value="' + (isDirectInit ? 'direct_discount' : 'grade_linked') + '">' +
            '<div class="st-seg-pair" id="st-mode-seg">' +
              '<button type="button" class="st-seg-btn ' + (!isDirectInit ? 'active' : '') + '" data-val="grade_linked">按含金属量算</button>' +
              '<button type="button" class="st-seg-btn ' + (isDirectInit ? 'active' : '') + '" data-val="direct_discount">整料直接打折</button>' +
            '</div>' +
          '</div>' +

          '<div class="field ' + (isDirectInit ? 'hidden' : '') + '" id="st-grade-wrap">' +
            '<label>默认含金属量（开单时可随时改）</label>' +
            '<div class="input-group">' +
              '<input type="number" step="0.01" id="st-defgrade" value="' + st.default_grade + '">' +
              '<select id="st-gunit">' +
                '<option value="g_per_kg" ' + (st.grade_unit === 'g_per_kg' ? 'selected' : '') + '>克/公斤 (g/kg)</option>' +
                '<option value="pct" ' + (st.grade_unit === 'pct' ? 'selected' : '') + '>百分比 (%)</option>' +
              '</select>' +
            '</div>' +
          '</div>' +

          '<div class="form-grid-2">' +
            '<div class="field">' +
              '<label>4. 折扣系数（如 0.94）</label>' +
              '<input type="number" step="0.005" id="st-coeff" value="' + st.coeff + '">' +
            '</div>' +
            '<div class="field">' +
              '<label>每公斤加工费（元/kg）</label>' +
              '<input type="number" step="0.5" id="st-fee" value="' + st.process_fee_per_kg + '">' +
            '</div>' +
          '</div>' +

          '<div class="estimator-result" id="st-live-preview">正在计算实时预览...</div>' +

          '<details class="st-adv-box" ' + (hasAdvSet ? 'open' : '') + '>' +
            '<summary>更多精细设置（单价扣减 / VIP 加成 / 底价保护 / 货区）</summary>' +
            '<div class="form-grid-2 mt-8">' +
              '<div class="field"><label>基准价再扣减 (元/克或元/kg)</label><input type="number" step="0.1" id="st-deduct" value="' + st.deduct_per_metal_unit + '"></div>' +
              '<div class="field"><label>VIP 大客户加成 (%)</label><input type="number" step="0.1" id="st-vip" value="' + st.vip_bonus_pct + '"></div>' +
              '<div class="field"><label>保底收购价 (元/kg，0为不限)</label><input type="number" step="1" id="st-floor" value="' + st.floor_price_per_kg + '"></div>' +
              '<div class="field"><label>关联默认货区</label>' +
                '<select id="st-zone">' +
                  zones.map(function (z) { return '<option value="' + U.escHtml(z.name) + '" ' + (st.zone_name === z.name ? 'selected' : '') + '>' + U.escHtml(z.name) + '</option>'; }).join('') +
                '</select>' +
              '</div>' +
              '<div class="field"><label>启停状态</label><select id="st-enabled"><option value="1" ' + (st.enabled ? 'selected' : '') + '>启用</option><option value="0" ' + (!st.enabled ? 'selected' : '') + '>停用</option></select></div>' +
              '<div class="field"><label>简短备注</label><input type="text" id="st-notes" value="' + U.escHtml(st.notes || '') + '" placeholder="选填"></div>' +
            '</div>' +
          '</details>' +
        '</div>',
      footerHtml:
        '<button class="btn btn-outline" id="st-cancel">取消</button>' +
        '<button class="btn btn-gold" id="st-save">' + U.icon('check', 15) + ' 保存公式</button>',
      onMount: function (root) {
        function syncVisibility() {
          var isMan = root.querySelector('#st-source').value === 'manual';
          var isDir = root.querySelector('#st-mode').value === 'direct_discount';
          root.querySelector('#st-futures-wrap').classList.toggle('hidden', isMan);
          root.querySelector('#st-manual-wrap').classList.toggle('hidden', !isMan);
          root.querySelector('#st-grade-wrap').classList.toggle('hidden', isDir);
          root.querySelectorAll('#st-source-seg .st-seg-btn').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-val') === (isMan ? 'manual' : 'futures'));
          });
          root.querySelectorAll('#st-mode-seg .st-seg-btn').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-val') === (isDir ? 'direct_discount' : 'grade_linked'));
          });
        }

        function readDraft() {
          return Object.assign({}, st, {
            name: root.querySelector('#st-name').value.trim(),
            price_source: root.querySelector('#st-source').value === 'manual' ? 'manual' : 'futures',
            metal_symbol: root.querySelector('#st-metal').value,
            custom_base_price: U.num(root.querySelector('#st-custom-price').value, 0),
            custom_base_unit: root.querySelector('#st-custom-unit').value,
            zone_name: root.querySelector('#st-zone').value,
            calc_mode: root.querySelector('#st-mode').value,
            grade_unit: root.querySelector('#st-gunit').value,
            default_grade: U.num(root.querySelector('#st-defgrade').value, 0),
            coeff: U.num(root.querySelector('#st-coeff').value, 1),
            deduct_per_metal_unit: U.num(root.querySelector('#st-deduct').value, 0),
            process_fee_per_kg: U.num(root.querySelector('#st-fee').value, 0),
            vip_bonus_pct: U.num(root.querySelector('#st-vip').value, 0),
            floor_price_per_kg: U.num(root.querySelector('#st-floor').value, 0),
            enabled: parseInt(root.querySelector('#st-enabled').value, 10),
            notes: root.querySelector('#st-notes').value.trim()
          });
        }

        function updatePreview() {
          syncVisibility();
          var d = readDraft();
          var q = Market.getQuote(d.metal_symbol);
          var rNorm = U.calcStrategyPrice(d, q, d.default_grade, 'normal');
          var rVip = U.calcStrategyPrice(d, q, d.default_grade, 'vip');
          var mMeta = U.METAL_META[d.metal_symbol] || {};
          var baseLabel = d.price_source === 'manual'
            ? ('自填牌价 ¥' + U.fmtPrice(rNorm.base_price, 2) + rNorm.base_unit.replace('元', ''))
            : ((mMeta.short || d.metal_symbol) + ' ¥' + U.fmtPrice(q ? q.price : 0, 2));
          var eqStr = d.calc_mode === 'direct_discount'
            ? (baseLabel + ' × ' + d.coeff + (d.process_fee_per_kg > 0 ? (' − 加工费 ¥' + d.process_fee_per_kg) : ''))
            : (baseLabel + ' × ' + d.coeff + (d.deduct_per_metal_unit > 0 ? (' − 扣' + d.deduct_per_metal_unit) : '') +
              ' × 含量' + d.default_grade + (d.grade_unit === 'pct' ? '%' : 'g/kg') +
              (d.process_fee_per_kg > 0 ? (' − 加工费 ¥' + d.process_fee_per_kg) : ''));

          root.querySelector('#st-live-preview').innerHTML =
            '<div style="font-size:11.5px;color:#CBD5E1;margin-bottom:4px;">人话算式：' + U.escHtml(eqStr) + '</div>' +
            '<div class="flex-between" style="gap:8px;flex-wrap:wrap;">' +
              '<div><div class="estimator-price">普通 ' + U.fmtMoney(rNorm.unit_price_per_kg) + ' / kg</div></div>' +
              (d.vip_bonus_pct > 0 ? ('<div class="text-right"><div style="font-size:11px;color:#94A3B8;">VIP (+' + d.vip_bonus_pct + '%)</div><div style="font-size:16px;font-weight:800;color:#6EE7B7;" class="num">' + U.fmtMoney(rVip.unit_price_per_kg) + ' / kg</div></div>') : '') +
            '</div>';
        }

        root.querySelectorAll('#st-source-seg .st-seg-btn').forEach(function (b) {
          b.onclick = function () {
            root.querySelector('#st-source').value = b.getAttribute('data-val');
            updatePreview();
          };
        });
        root.querySelectorAll('#st-mode-seg .st-seg-btn').forEach(function (b) {
          b.onclick = function () {
            root.querySelector('#st-mode').value = b.getAttribute('data-val');
            updatePreview();
          };
        });

        root.querySelectorAll('.st-preset-pill').forEach(function (btn) {
          btn.onclick = function () {
            var p = QUICK_PRESETS[parseInt(btn.getAttribute('data-pidx'), 10)];
            if (!p) return;
            root.querySelector('#st-name').value = p.name;
            root.querySelector('#st-source').value = p.price_source;
            if (p.metal_symbol) root.querySelector('#st-metal').value = p.metal_symbol;
            if (p.custom_base_price) root.querySelector('#st-custom-price').value = p.custom_base_price;
            if (p.custom_base_unit) root.querySelector('#st-custom-unit').value = p.custom_base_unit;
            root.querySelector('#st-mode').value = p.calc_mode;
            root.querySelector('#st-gunit').value = p.grade_unit;
            root.querySelector('#st-defgrade').value = p.default_grade;
            root.querySelector('#st-coeff').value = p.coeff;
            root.querySelector('#st-deduct').value = p.deduct_per_metal_unit;
            root.querySelector('#st-fee').value = p.process_fee_per_kg;
            updatePreview();
            U.toast('已填入「' + p.label + '」模板，按需微调即可保存', 'info');
          };
        });

        root.querySelectorAll('input, select').forEach(function (el) {
          el.oninput = updatePreview;
          el.onchange = updatePreview;
        });
        updatePreview();

        root.querySelector('#st-cancel').onclick = U.closeModal;
        root.querySelector('#st-save').onclick = function () {
          var draft = readDraft();
          if (!draft.name) { U.toast('请填写公式名称', 'warn'); return; }
          if (draft.price_source === 'manual' && draft.custom_base_price <= 0) {
            U.toast('手动自填牌价模式请填写大于 0 的牌价', 'warn');
            return;
          }
          var saveBtn = root.querySelector('#st-save');
          if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中...'; }
          Api.saveStrategy(draft, !existing).then(function () {
            U.closeModal();
            U.toast(existing ? '算价公式已更新' : '新算价公式已保存', 'success');
            renderView();
          }).catch(function (e) {
            if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = U.icon('check', 15) + ' 保存公式'; }
            U.toast(e.message, 'error');
          });
        };
      }
    });
  }

  function renderCompactBenchStrip() {
    var picks = ['XAU_CNY', 'SGE_AU9999', 'XAG_CNY', 'AU0', 'CU0', 'PD0'];
    var items = picks.map(function (sym) {
      var q = Market.getQuote(sym);
      if (!q || !q.price) return '';
      var isBase = U.isBaseMetal(q.symbol);
      var cls = q.change > 0 ? 'up' : (q.change < 0 ? 'down' : 'flat');
      var m = U.METAL_META[q.symbol] || {};
      return '<span class="pbs-item">' +
        '<span class="pbs-lbl">' + U.escHtml(m.short || q.short || q.symbol) + '</span>' +
        '<b class="num ' + cls + '">' + U.fmtPrice(q.price, (isBase || q.symbol === 'AG0') ? 0 : 2) + '</b>' +
      '</span>';
    }).filter(Boolean).join('');
    return '<div class="pricing-bench-strip">' +
      '<span class="pbs-tag">实时基准</span>' +
      items +
    '</div>';
  }

  function renderView() {
    var root = document.getElementById('view-pricing');
    if (!root) return;
    var boss = State.isBoss();
    var canSeeCost = State.getPerms().can_view_cost_strategy;
    var strategies = State.getStrategies(boss);
    var benchBar = renderCompactBenchStrip();

    // Sales Restricted Mode: Hide confidential cost parameters
    if (!boss && !canSeeCost) {
      var activeStrats = strategies.filter(function (s) { return s.enabled; });
      var firstSt = activeStrats[0];
      root.innerHTML =
        benchBar +
        '<div class="notice-banner notice-gold">' +
          '<span>' + U.icon('shield', 14) + ' <b>业务员保密报价视图</b>：折扣与加工费等公司底价已按权限隐藏，您可以直接套用公式算对外收购价并一键带入开单。</span>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('sliders', 16) + ' 对外快速报价测算</div></div>' +
          '<div class="card-body">' +
            (activeStrats.length ? (
              '<div class="form-grid-2">' +
                '<div class="field form-span-full"><label>选择公式</label><select id="sc-strat">' +
                  activeStrats.map(function (s) {
                    var tag = s.price_source === 'manual' ? '自填价' : (U.isSpotSymbol(s.metal_symbol) ? ((U.METAL_META[s.metal_symbol] && U.METAL_META[s.metal_symbol].short) || s.metal_symbol) : s.metal_symbol);
                    return '<option value="' + s.id + '">[' + tag + '] ' + U.escHtml(s.name) + '</option>';
                  }).join('') +
                '</select></div>' +
                '<div class="field"><label id="sc-glbl">含金属量</label><input type="number" step="0.01" id="sc-grade" placeholder="按验货填写，不显示默认品位" value=""></div>' +
                '<div class="field"><label>预估重量 (kg)</label><input type="number" step="0.1" id="sc-wt" value="20"></div>' +
                '<div class="field"><label>客户等级</label><select id="sc-tier"><option value="normal">普通客户</option><option value="vip">VIP 大客户</option></select></div>' +
                '<div class="field"><label id="sc-base-lbl">临时手填牌价（选填）</label><input type="number" step="0.01" id="sc-override-base" placeholder="留空按实时行情"></div>' +
              '</div>' +
              '<div class="estimator-result mt-12">' +
                '<div class="flex-between">' +
                  '<div><div style="font-size:12px;color:#CBD5E1;">核定对外收购价</div><div class="estimator-price" id="sc-unit">¥ 0.00 / kg</div></div>' +
                  '<div class="text-right"><div style="font-size:12px;color:#CBD5E1;">预估总货款</div><div style="font-size:19px;font-weight:800;color:#FFF;" class="num" id="sc-total">¥ 0.00</div></div>' +
                '</div>' +
              '</div>' +
              '<div class="mt-12"><button class="btn btn-gold" style="width:100%;" id="btn-sc-order">' + U.icon('plus', 15) + ' 一键带入收货开单</button></div>'
            ) : '<div class="text-muted">暂无启用的算价公式，请联系老板配置。</div>') +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('layers', 16) + ' 可用对外公式（底价已脱敏）</div></div>' +
          '<div class="table-wrap"><table class="data-table">' +
            '<thead><tr><th>公式名称</th><th>基准价</th><th class="text-right">普通参考价</th><th class="text-right">VIP 参考价</th></tr></thead>' +
            '<tbody>' + activeStrats.map(function (s) {
              var isRedacted = !!(s.redacted || s.cost_hidden);
              var q = Market.getQuote(s.metal_symbol);
              var rN = U.calcStrategyPrice(s, q, s.default_grade, 'normal');
              var pNorm = (isRedacted && typeof s.ref_price_normal === 'number') ? s.ref_price_normal : rN.unit_price_per_kg;
              var pVip = (isRedacted && typeof s.ref_price_vip === 'number') ? s.ref_price_vip : U.calcStrategyPrice(s, q, s.default_grade, 'vip').unit_price_per_kg;
              return '<tr>' +
                '<td><b>' + U.escHtml(s.name) + '</b></td>' +
                '<td>' + getFormulaBadgeHtml(s, rN) + '</td>' +
                '<td class="num text-right text-bold">' + U.fmtMoney(pNorm) + '/kg</td>' +
                '<td class="num text-right up text-bold">' + U.fmtMoney(pVip) + '/kg</td>' +
              '</tr>';
            }).join('') + '</tbody>' +
          '</table></div>' +
        '</div>' +
        '<div class="legal-disclaimer-bar">' +
          '<span>' + U.icon('shield', 13) + ' 免责提示：算价公式仅作内部估价参考，实际收购价以当面验货商定为准。</span>' +
          '<a href="javascript:void(0)" class="act-pr-legal">查看完整免责声明</a>' +
        '</div>';

      var sel = root.querySelector('#sc-strat');
      var inpBase = root.querySelector('#sc-override-base');
      var inpG = root.querySelector('#sc-grade');
      var inpW = root.querySelector('#sc-wt');
      var selT = root.querySelector('#sc-tier');
      var lastRes = null;
      var calcTimer = null;
      var calcSeq = 0;
      function calcSales() {
        if (!sel) return;
        var s = activeStrats.find(function (x) { return x.id === sel.value; });
        if (!s) return;
        var isDir = s.calc_mode === 'direct_discount';
        if (inpG) {
          inpG.disabled = isDir;
          root.querySelector('#sc-glbl').textContent = isDir ? '含金属量（直接打折不用填）' : ('含金属量 (' + (s.grade_unit === 'pct' ? '%' : 'g/kg') + ')');
        } else {
          root.querySelector('#sc-glbl').textContent = '含金属量 (' + (s.grade_unit === 'pct' ? '%' : 'g/kg') + ')';
        }
        var wt = U.num(inpW.value, 0);
        var ovB = inpBase ? U.num(inpBase.value, 0) : 0;
        var btnOrder = root.querySelector('#btn-sc-order');
        if (!isDir && (!inpG || String(inpG.value || '').trim() === '' || U.num(inpG.value, -1) <= 0)) {
          lastRes = null;
          root.querySelector('#sc-unit').textContent = '请先填含量';
          root.querySelector('#sc-total').textContent = '¥ 0.00';
          if (btnOrder) {
            btnOrder.disabled = true;
            btnOrder.innerHTML = U.icon('plus', 15) + ' 填写含金属量后可带入开单';
          }
          return;
        }
        if (btnOrder) {
          btnOrder.disabled = false;
          btnOrder.innerHTML = U.icon('plus', 15) + ' 一键带入收货开单';
        }
        var mySeq = ++calcSeq;
        if (calcTimer) clearTimeout(calcTimer);
        var run = function () {
          Api.calculateStrategy(s, isDir ? 0 : inpG.value, wt, selT.value, ovB).then(function (r) {
            if (mySeq !== calcSeq) return;
            var up = U.num(r.unit_price_per_kg, 0);
            root.querySelector('#sc-unit').textContent = U.fmtMoney(up) + ' / kg';
            root.querySelector('#sc-total').textContent = U.fmtMoney(up * wt);
            lastRes = { strategy: s, grade: isDir ? 0 : U.num(inpG.value, 0), weight: wt, tier: selT.value, overrideBasePrice: ovB, unitPrice: up, snapshot: '' };
          }).catch(function () {});
        };
        if (s.redacted || s.cost_hidden) calcTimer = setTimeout(run, 160);
        else run();
      }
      root.querySelectorAll('.act-pr-legal').forEach(function (a) {
        a.onclick = function () { if (JinPan.App && JinPan.App.openLegalModal) JinPan.App.openLegalModal('terms'); };
      });
      if (sel) {
        sel.onchange = function () {
          var s = activeStrats.find(function (x) { return x.id === sel.value; });
          if (inpBase) inpBase.value = '';
          calcSales();
        };
        if (inpBase) inpBase.oninput = calcSales;
        inpG.oninput = calcSales;
        inpW.oninput = calcSales;
        selT.onchange = calcSales;
        calcSales();
        root.querySelector('#btn-sc-order').onclick = function () {
          if (lastRes && JinPan.Receiving) {
            JinPan.App.switchTab('receiving');
            JinPan.Receiving.prefillFromEstimator(lastRes);
          }
        };
      }
      return;
    }

    // Boss Full Strategy View — Clean 5-col Desktop Table + Native Mobile Cards
    var rowsHtml = '';
    var mobCardsHtml = '';
    strategies.forEach(function (s) {
      var q = Market.getQuote(s.metal_symbol);
      var rN = U.calcStrategyPrice(s, q, s.default_grade, 'normal');
      var rV = U.calcStrategyPrice(s, q, s.default_grade, 'vip');
      var badge = getFormulaBadgeHtml(s, rN);
      var ruleTxt = buildPlainRuleText(s);
      var statusCls = s.enabled ? '' : ' style="opacity:0.55;"';

      rowsHtml += '<tr' + statusCls + '>' +
        '<td><b>' + U.escHtml(s.name) + '</b>' + (!s.enabled ? ' <span class="badge badge-gray">已停用</span>' : '') + '</td>' +
        '<td>' + badge + '</td>' +
        '<td style="font-size:12.5px;color:#475569;">' + U.escHtml(ruleTxt) + '</td>' +
        '<td class="num text-right"><b>' + U.fmtMoney(rN.unit_price_per_kg) + '/kg</b>' +
          (s.vip_bonus_pct > 0 ? ('<div style="font-size:11px;color:#DC2626;">VIP: ' + U.fmtMoney(rV.unit_price_per_kg) + '</div>') : '') +
        '</td>' +
        '<td><div class="action-btns">' +
          '<button class="btn btn-xs btn-soft-gold act-st-use" data-id="' + s.id + '">带入开单</button>' +
          (boss ? ('<button class="btn btn-xs btn-outline act-st-edit" data-id="' + s.id + '">编辑</button>') : '') +
          (boss ? ('<button class="btn btn-xs btn-soft-danger act-st-del" data-id="' + s.id + '">删除</button>') : '') +
        '</div></td>' +
      '</tr>';

      mobCardsHtml +=
        '<div class="st-mob-card"' + statusCls + '>' +
          '<div class="st-mob-top">' +
            '<div class="st-mob-name">' + U.escHtml(s.name) + (!s.enabled ? ' <span class="badge badge-gray">停用</span>' : '') + '</div>' +
            badge +
          '</div>' +
          '<div class="st-mob-rule">' + U.escHtml(ruleTxt) + '</div>' +
          '<div class="st-mob-foot">' +
            '<div class="st-mob-price num">' +
              '<b>' + U.fmtMoney(rN.unit_price_per_kg) + '<span>/kg</span></b>' +
              (s.vip_bonus_pct > 0 ? ('<em>VIP ' + U.fmtMoney(rV.unit_price_per_kg) + '</em>') : '') +
            '</div>' +
            '<div class="action-btns">' +
              '<button class="btn btn-xs btn-soft-gold act-st-use" data-id="' + s.id + '">带入开单</button>' +
              (boss ? ('<button class="btn btn-xs btn-outline act-st-edit" data-id="' + s.id + '">编辑</button>') : '') +
              (boss ? ('<button class="btn btn-xs btn-soft-danger act-st-del" data-id="' + s.id + '">删除</button>') : '') +
            '</div>' +
          '</div>' +
        '</div>';
    });

    root.innerHTML =
      benchBar +
      '<div class="card">' +
        '<div class="card-header">' +
          '<div class="card-title">' + U.icon('sliders', 16) + ' 我的算价公式（' + strategies.length + '条）</div>' +
          (boss ? '<button class="btn btn-gold btn-sm" id="btn-add-strategy">' + U.icon('plus', 14) + ' 新增公式</button>' : '') +
        '</div>' +
        '<div class="table-wrap desktop-table-only"><table class="data-table">' +
          '<thead><tr><th>公式名称</th><th>基准价</th><th>算价规则（仅老板可见）</th><th class="text-right">实时收购价</th><th>操作</th></tr></thead>' +
          '<tbody>' + (rowsHtml || '<tr><td colspan="5" class="text-center text-muted" style="padding:24px;">暂无公式，点右上角「新增公式」15 秒配好</td></tr>') + '</tbody>' +
        '</table></div>' +
        '<div class="mobile-cards st-mobile-list" style="padding:10px 12px;">' +
          (mobCardsHtml || '<div class="text-center text-muted" style="padding:20px;">暂无公式，点右上角「新增公式」</div>') +
        '</div>' +
      '</div>' +
      '<div class="legal-disclaimer-bar">' +
        '<span>' + U.icon('shield', 13) + ' 免责提示：公式测算单价仅供参考，实际收购单价与盈亏由使用方自行核定承担。</span>' +
        '<a href="javascript:void(0)" class="act-pr-legal">查看完整免责声明</a>' +
      '</div>';

    root.querySelectorAll('.act-pr-legal').forEach(function (a) {
      a.onclick = function () { if (JinPan.App && JinPan.App.openLegalModal) JinPan.App.openLegalModal('terms'); };
    });

    var btnAdd = root.querySelector('#btn-add-strategy');
    if (btnAdd) btnAdd.onclick = function () { openStrategyModal(null); };

    root.querySelectorAll('.act-st-use').forEach(function (b) {
      b.onclick = function () {
        var s = strategies.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (!s) return;
        var q = Market.getQuote(s.metal_symbol);
        var r = U.calcStrategyPrice(s, q, s.default_grade, 'normal');
        JinPan.App.switchTab('receiving');
        JinPan.Receiving.prefillFromEstimator({ strategy: s, grade: s.default_grade, weight: 0, tier: 'normal', unitPrice: r.unit_price_per_kg, snapshot: r.snapshot });
      };
    });
    root.querySelectorAll('.act-st-edit').forEach(function (b) {
      b.onclick = function () {
        var s = strategies.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (s) openStrategyModal(s);
      };
    });
    root.querySelectorAll('.act-st-del').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-id');
        var st = strategies.find(function (x) { return x.id === id; });
        if (State.isLicenseLocked()) {
          if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          return;
        }
        U.confirmAction({
          title: '确认删除算价公式',
          message: '删除后该公式将不再出现在开单和估价列表中（不影响已开的历史单据）：',
          details: st ? [
            { label: '公式名称', value: st.name },
            { label: '算价规则', value: buildPlainRuleText(st) }
          ] : [],
          confirmText: '确认删除',
          danger: true,
          onConfirm: function () {
            Api.deleteStrategy(id).then(function () {
              U.toast('算价公式已删除', 'info');
              renderView();
            }).catch(function (e) { U.toast(e.message, 'error'); });
          }
        });
      };
    });
  }

  JinPan.Pricing = {
    renderView: renderView,
    openStrategyModal: openStrategyModal
  };
})(window);
