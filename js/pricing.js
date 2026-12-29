/* ==========================================================================
   金算盘 Pro — Dynamic Pricing Strategies (AU0 / AG0 / CU0 / PD0)
   Strict RBAC: Boss edits cost coeffs; Sales without can_view_cost_strategy
   only sees external quote calculator with confidential parameters hidden!
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Market = JinPan.Market;

  function openStrategyModal(existing) {
    if (!State.isBoss()) {
      U.toast('仅老板有权配置价格策略', 'warn');
      return;
    }
    var st = existing ? U.clone(existing) : {
      name: '',
      price_source: 'futures',
      metal_symbol: 'AU0',
      custom_base_price: 780,
      custom_base_unit: 'per_gram',
      zone_name: (State.getZones()[0] && State.getZones()[0].name) || '分金料',
      calc_mode: 'grade_linked',
      grade_unit: 'g_per_kg',
      default_grade: 2.0,
      coeff: 0.93,
      deduct_per_metal_unit: 5.0,
      process_fee_per_kg: 15.0,
      vip_bonus_pct: 1.0,
      floor_price_per_kg: 0,
      enabled: 1,
      notes: ''
    };
    if (!st.price_source) st.price_source = 'futures';
    if (!st.custom_base_unit) st.custom_base_unit = 'per_gram';
    var zones = State.getZones();
    var isManualInit = st.price_source === 'manual';

    U.openModal({
      title: existing ? ('编辑算价公式 — ' + existing.name) : '新增算价公式（期货 / 自填牌价）',
      large: true,
      bodyHtml:
        '<div class="form-grid-2">' +
          '<div class="field form-span-full"><label>策略名称 *</label><input type="text" id="st-name" value="' + U.escHtml(st.name) + '" placeholder="如：镀金芯片 · 国际金24h 94折 或 水贝自填牌价策略"></div>' +
          '<div class="field"><label>基准价来源 *</label>' +
            '<select id="st-source">' +
              '<option value="futures" ' + (!isManualInit ? 'selected' : '') + '>挂钩实时行情（24h现货 / 上金所 / 国内期货）</option>' +
              '<option value="manual" ' + (isManualInit ? 'selected' : '') + '>手动自定义牌价（如水贝/冶炼厂/门店当日价）</option>' +
            '</select>' +
          '</div>' +
          '<div class="field"><label>关联默认货区</label>' +
            '<select id="st-zone">' +
              zones.map(function (z) { return '<option value="' + U.escHtml(z.name) + '" ' + (st.zone_name === z.name ? 'selected' : '') + '>' + U.escHtml(z.name) + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
          '<div class="field form-span-full ' + (isManualInit ? 'hidden' : '') + '" id="st-futures-wrap"><label>挂钩实时基准行情（24h国际折算 / 上金所现货 / 国内10大期货）*</label>' +
            '<select id="st-metal">' +
              '<optgroup label="24小时国际现货折算 &amp; 上金所现货（收盘不断档 · 无期货升水）">' +
                Object.keys(U.SPOT_METAL_META).map(function (sym) {
                  var m = U.SPOT_METAL_META[sym];
                  return '<option value="' + sym + '" ' + (st.metal_symbol === sym ? 'selected' : '') + '>' + m.name + ' (' + m.exchange + ' ' + m.unit + ')</option>';
                }).join('') +
              '</optgroup>' +
              '<optgroup label="国内 10 大金属期货主连（上期所 / 广期所）">' +
                Object.keys(U.FUTURES_METAL_META).map(function (sym) {
                  var m = U.FUTURES_METAL_META[sym];
                  return '<option value="' + sym + '" ' + (st.metal_symbol === sym ? 'selected' : '') + '>' + sym + ' ' + m.name + ' (' + m.exchange + ' ' + m.unit + ')</option>';
                }).join('') +
              '</optgroup>' +
            '</select>' +
          '</div>' +
          '<div class="field ' + (!isManualInit ? 'hidden' : '') + '" id="st-manual-price-wrap"><label>自定义基准牌价 *</label>' +
            '<input type="number" step="0.01" id="st-custom-price" value="' + (st.custom_base_price || '') + '" placeholder="如：782.00（水贝/冶炼厂/门店当日牌价）">' +
          '</div>' +
          '<div class="field ' + (!isManualInit ? 'hidden' : '') + '" id="st-manual-unit-wrap"><label>牌价计价单位</label>' +
            '<select id="st-custom-unit">' +
              '<option value="per_gram" ' + (st.custom_base_unit === 'per_gram' ? 'selected' : '') + '>元 / 克（适合黄金/白银/铂钯）</option>' +
              '<option value="per_kg" ' + (st.custom_base_unit === 'per_kg' ? 'selected' : '') + '>元 / 公斤（适合铜/锡/工业料）</option>' +
              '<option value="per_ton" ' + (st.custom_base_unit === 'per_ton' ? 'selected' : '') + '>元 / 吨（适合大宗铜/铝/锌/铅）</option>' +
            '</select>' +
          '</div>' +
          '<div class="field"><label>计算模式</label>' +
            '<select id="st-mode">' +
              '<option value="grade_linked" ' + (st.calc_mode === 'grade_linked' ? 'selected' : '') + '>按金属品位折算 (grade_linked)</option>' +
              '<option value="direct_discount" ' + (st.calc_mode === 'direct_discount' ? 'selected' : '') + '>直接按基准公斤价打折 (direct_discount)</option>' +
            '</select>' +
          '</div>' +
          '<div class="field"><label>品位单位</label>' +
            '<select id="st-gunit">' +
              '<option value="g_per_kg" ' + (st.grade_unit === 'g_per_kg' ? 'selected' : '') + '>克/公斤 (g/kg，适合金/钯芯片)</option>' +
              '<option value="pct" ' + (st.grade_unit === 'pct' ? 'selected' : '') + '>百分比 (% ，1%=10g/kg，适合铜/银)</option>' +
            '</select>' +
          '</div>' +
          '<div class="field"><label>默认参考品位</label><input type="number" step="0.01" id="st-defgrade" value="' + st.default_grade + '"></div>' +
          '<div class="field"><label>折扣系数 (如 0.94) [机密]</label><input type="number" step="0.005" id="st-coeff" value="' + st.coeff + '"></div>' +
          '<div class="field"><label>单价扣减 (元/克 或 元/公斤) [机密]</label><input type="number" step="0.1" id="st-deduct" value="' + st.deduct_per_metal_unit + '"></div>' +
          '<div class="field"><label>公斤精炼加工费扣减 (元/kg) [机密]</label><input type="number" step="0.5" id="st-fee" value="' + st.process_fee_per_kg + '"></div>' +
          '<div class="field"><label>VIP大客户加成 (%)</label><input type="number" step="0.1" id="st-vip" value="' + st.vip_bonus_pct + '"></div>' +
          '<div class="field"><label>底价保护 (元/kg，0为不限) [机密]</label><input type="number" step="1" id="st-floor" value="' + st.floor_price_per_kg + '"></div>' +
          '<div class="field"><label>启停状态</label><select id="st-enabled"><option value="1" ' + (st.enabled ? 'selected' : '') + '>启用</option><option value="0" ' + (!st.enabled ? 'selected' : '') + '>停用</option></select></div>' +
          '<div class="field form-span-full"><label>策略说明 / 内部备注</label><input type="text" id="st-notes" value="' + U.escHtml(st.notes || '') + '"></div>' +
        '</div>' +
        '<div class="estimator-result mt-12" id="st-live-preview">正在计算实时预览...</div>',
      footerHtml:
        '<button class="btn btn-outline" id="st-cancel">取消</button>' +
        '<button class="btn btn-gold" id="st-save">' + U.icon('check', 15) + ' 保存公式</button>',
      onMount: function (root) {
        function syncSourceFields() {
          var isMan = root.querySelector('#st-source').value === 'manual';
          root.querySelector('#st-futures-wrap').classList.toggle('hidden', isMan);
          root.querySelector('#st-manual-price-wrap').classList.toggle('hidden', !isMan);
          root.querySelector('#st-manual-unit-wrap').classList.toggle('hidden', !isMan);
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
          syncSourceFields();
          var d = readDraft();
          var q = Market.getQuote(d.metal_symbol);
          var rNorm = U.calcStrategyPrice(d, q, d.default_grade, 'normal');
          var rVip = U.calcStrategyPrice(d, q, d.default_grade, 'vip');
          var mMeta = U.METAL_META[d.metal_symbol] || {};
          var baseLabel = d.price_source === 'manual'
            ? ('自填牌价 = ' + U.fmtPrice(rNorm.base_price, 2) + ' ' + rNorm.base_unit)
            : ('当前基准 ' + (mMeta.short || d.metal_symbol) + ' = ' + U.fmtPrice(q.price, 2) + ' ' + q.unit);
          root.querySelector('#st-live-preview').innerHTML =
            '<div class="flex-between">' +
              '<div><div style="font-size:12px;color:#CBD5E1;">' + baseLabel + ' · 默认品位 ' + d.default_grade + (d.grade_unit === 'pct' ? '%' : 'g/kg') + '</div>' +
              '<div class="estimator-price">普通 ' + U.fmtMoney(rNorm.unit_price_per_kg) + ' / kg</div></div>' +
              '<div class="text-right"><div style="font-size:12px;color:#CBD5E1;">VIP 加成后</div><div style="font-size:18px;font-weight:800;color:#6EE7B7;" class="num">' + U.fmtMoney(rVip.unit_price_per_kg) + ' / kg</div></div>' +
            '</div>';
        }

        root.querySelectorAll('input, select').forEach(function (el) {
          el.oninput = updatePreview;
          el.onchange = updatePreview;
        });
        updatePreview();

        root.querySelector('#st-cancel').onclick = U.closeModal;
        root.querySelector('#st-save').onclick = function () {
          var draft = readDraft();
          if (!draft.name) { U.toast('请填写策略名称', 'warn'); return; }
          if (draft.price_source === 'manual' && draft.custom_base_price <= 0) {
            U.toast('手动自定义牌价模式请填写大于 0 的基准价', 'warn');
            return;
          }
          Api.saveStrategy(draft, !existing).then(function () {
            U.closeModal();
            U.toast(existing ? '价格策略已更新' : '新价格策略已生效', 'success');
            renderView();
          }).catch(function (e) { U.toast(e.message, 'error'); });
        };
      }
    });
  }

  function renderView() {
    var root = document.getElementById('view-pricing');
    if (!root) return;
    var boss = State.isBoss();
    var canSeeCost = State.getPerms().can_view_cost_strategy;
    var strategies = State.getStrategies(boss);
    var spotQuotes = Market.getSpotQuotes ? Market.getSpotQuotes() : [];
    var futuresQuotes = Market.getAllQuotes();
    var bannerQuotes = [];
    ['XAU_CNY', 'SGE_AU9999', 'XAG_CNY', 'XPD_CNY'].forEach(function (sym) {
      var sq = spotQuotes.find(function (x) { return x.symbol === sym; });
      if (sq) bannerQuotes.push(sq);
    });
    ['AU0', 'AG0', 'CU0', 'SN0'].forEach(function (sym) {
      var fq = futuresQuotes.find(function (x) { return x.symbol === sym; });
      if (fq) bannerQuotes.push(fq);
    });
    if (!bannerQuotes.length) bannerQuotes = futuresQuotes;

    var quoteBanner =
      '<div class="kpi-grid">' +
        bannerQuotes.map(function (q) {
          var cls = q.change > 0 ? 'up' : (q.change < 0 ? 'down' : 'flat');
          var isBase = U.isBaseMetal(q.symbol);
          var isSpot = U.isSpotSymbol(q.symbol);
          return '<div class="kpi-card" style="--kpi-accent:' + (isSpot ? '#0D9488' : '#D4A648') + ';">' +
            '<div class="kpi-label"><span>' + U.escHtml(q.short || q.name) + (isSpot ? ' · 现货' : (' (' + q.symbol + ')')) + '</span><span class="' + cls + '">' + (q.change >= 0 ? '+' : '') + q.change_pct.toFixed(2) + '%</span></div>' +
            '<div class="kpi-value ' + cls + '">' + U.fmtPrice(q.price, (isBase || q.symbol === 'AG0') ? 0 : 2) + ' <span style="font-size:12px;font-weight:500;color:#64748B;">' + q.unit + '</span></div>' +
            '<div class="kpi-sub">' + (isSpot ? (q.exchange + (q.usd_oz ? (' · $' + U.fmtPrice(q.usd_oz, 0) + '/oz') : '')) : ('折合 ' + (isBase ? (U.fmtMoney(q.per_kg) + '/kg') : (U.fmtMoney(q.per_gram) + '/g')))) + '</div>' +
          '</div>';
        }).join('') +
      '</div>';

    // Sales Restricted Mode: Hide confidential cost formula parameters
    if (!boss && !canSeeCost) {
      var activeStrats = strategies.filter(function (s) { return s.enabled; });
      var firstSt = activeStrats[0];
      root.innerHTML =
        quoteBanner +
        '<div class="notice-banner notice-gold">' +
          '<span>' + U.icon('shield', 14) + ' <b>业务员保密报价视图</b>：折扣系数、扣减金额、加工费及底价保护等公司核心参数已按权限隐藏。您可自由套用公式测算对外收购价并一键带入开单。</span>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('sliders', 16) + ' 对外快速报价测算器</div><span class="badge badge-navy">实时挂钩国内主连</span></div>' +
          '<div class="card-body">' +
            (activeStrats.length ? (
              '<div class="form-grid-3">' +
                '<div class="field"><label>选择公司报价策略</label><select id="sc-strat">' +
                  activeStrats.map(function (s) {
                    var tag = s.price_source === 'manual' ? '自填价' : (U.isSpotSymbol(s.metal_symbol) ? ((U.METAL_META[s.metal_symbol] && U.METAL_META[s.metal_symbol].short) || s.metal_symbol) : s.metal_symbol);
                    return '<option value="' + s.id + '">[' + tag + '] ' + U.escHtml(s.name) + ' (' + U.escHtml(s.zone_name) + ')</option>';
                  }).join('') +
                '</select></div>' +
                '<div class="field"><label id="sc-base-lbl">临时手填基准价（留空取默认）</label><input type="number" step="0.01" id="sc-override-base" placeholder="留空自动取实时期货/默认价"></div>' +
                '<div class="field"><label id="sc-glbl">含金属量 / 折算比例</label><input type="number" step="0.01" id="sc-grade" value="' + (firstSt ? firstSt.default_grade : 1) + '"></div>' +
                '<div class="field"><label>预估重量 (kg)</label><input type="number" step="0.1" id="sc-wt" value="20"></div>' +
                '<div class="field"><label>客户等级</label><select id="sc-tier"><option value="normal">普通客户</option><option value="vip">VIP 大客户</option></select></div>' +
              '</div>' +
              '<div class="estimator-result">' +
                '<div class="flex-between">' +
                  '<div><div style="font-size:12px;color:#CBD5E1;">公司核定对外公斤收购价</div><div class="estimator-price" id="sc-unit">¥ 0.00 / kg</div></div>' +
                  '<div class="text-right"><div style="font-size:12px;color:#CBD5E1;">预估总货款</div><div style="font-size:20px;font-weight:800;color:#FFF;" class="num" id="sc-total">¥ 0.00</div></div>' +
                '</div>' +
              '</div>' +
              '<div class="mt-12"><button class="btn btn-gold" id="btn-sc-order">' + U.icon('plus', 15) + ' 一键带入收货开单</button></div>'
            ) : '<div class="text-muted">暂无启用的定价策略，请联系老板在后台配置。</div>') +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('layers', 16) + ' 可用对外报价策略目录（脱敏版）</div></div>' +
          '<div class="table-wrap"><table class="data-table">' +
            '<thead><tr><th>策略名称</th><th>挂钩主连</th><th>默认货区</th><th>默认品位</th><th class="text-right">当前参考收购价 (普通)</th><th class="text-right">VIP 参考价</th></tr></thead>' +
            '<tbody>' + activeStrats.map(function (s) {
              var isRedacted = !!(s.redacted || s.cost_hidden);
              var q = Market.getQuote(s.metal_symbol);
              var pNorm = (isRedacted && typeof s.ref_price_normal === 'number') ? s.ref_price_normal : U.calcStrategyPrice(s, q, s.default_grade, 'normal').unit_price_per_kg;
              var pVip = (isRedacted && typeof s.ref_price_vip === 'number') ? s.ref_price_vip : U.calcStrategyPrice(s, q, s.default_grade, 'vip').unit_price_per_kg;
              return '<tr>' +
                '<td><b>' + U.escHtml(s.name) + '</b></td>' +
                '<td>' + (s.price_source === 'manual' ? '<span class="badge badge-gold">自填牌价</span>' : U.isSpotSymbol(s.metal_symbol) ? ('<span class="badge badge-teal">' + U.escHtml((U.METAL_META[s.metal_symbol] && U.METAL_META[s.metal_symbol].short) || s.metal_symbol) + '</span>') : ('<span class="badge badge-navy">' + s.metal_symbol + '</span>')) + '</td>' +
                '<td>' + U.escHtml(s.zone_name) + '</td>' +
                '<td class="num">' + s.default_grade + (s.grade_unit === 'pct' ? '%' : 'g/kg') + '</td>' +
                '<td class="num text-right text-bold">' + U.fmtMoney(pNorm) + '/kg</td>' +
                '<td class="num text-right up text-bold">' + U.fmtMoney(pVip) + '/kg</td>' +
              '</tr>';
            }).join('') + '</tbody>' +
          '</table></div>' +
        '</div>' +
        '<div class="legal-disclaimer-bar">' +
          '<span>' + U.icon('shield', 13) + ' 免责提示：算价公式与参考报价仅作内部估价辅助，不构成交易承诺；实际收购价以当面验货商定为准。</span>' +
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
        root.querySelector('#sc-glbl').textContent = '含金属量 / 比例 (' + (s.grade_unit === 'pct' ? '%' : 'g/kg') + ')';
        var wt = U.num(inpW.value, 0);
        var ovB = inpBase ? U.num(inpBase.value, 0) : 0;
        var mySeq = ++calcSeq;
        if (calcTimer) clearTimeout(calcTimer);
        var run = function () {
          Api.calculateStrategy(s, inpG.value, wt, selT.value, ovB).then(function (r) {
            if (mySeq !== calcSeq) return;
            var up = U.num(r.unit_price_per_kg, 0);
            root.querySelector('#sc-unit').textContent = U.fmtMoney(up) + ' / kg';
            root.querySelector('#sc-total').textContent = U.fmtMoney(up * wt);
            lastRes = { strategy: s, grade: U.num(inpG.value, 0), weight: wt, tier: selT.value, overrideBasePrice: ovB, unitPrice: up, snapshot: r.snapshot || '' };
          }).catch(function () {});
        };
        if (s.redacted || s.cost_hidden) {
          calcTimer = setTimeout(run, 160);
        } else {
          run();
        }
      }
      root.querySelectorAll('.act-pr-legal').forEach(function (a) {
        a.onclick = function () { if (JinPan.App && JinPan.App.openLegalModal) JinPan.App.openLegalModal('terms'); };
      });
      if (sel) {
        sel.onchange = function () {
          var s = activeStrats.find(function (x) { return x.id === sel.value; });
          if (s) inpG.value = s.default_grade;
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

    // Boss Full Strategy Configuration View
    var rowsHtml = strategies.map(function (s) {
      var q = Market.getQuote(s.metal_symbol);
      var rN = U.calcStrategyPrice(s, q, s.default_grade, 'normal');
      var rV = U.calcStrategyPrice(s, q, s.default_grade, 'vip');
      var unitTxt = s.grade_unit === 'pct' ? '%' : 'g/kg';
      var isMan = s.price_source === 'manual';
      var isSpot = U.isSpotSymbol(s.metal_symbol);
      var mInfo = U.METAL_META[s.metal_symbol] || {};
      var srcBadge = isMan
        ? ('<span class="badge badge-gold">自填 ' + U.fmtPrice(rN.base_price, s.custom_base_unit === 'per_ton' ? 0 : 2) + rN.base_unit.replace('元', '') + '</span>')
        : isSpot
        ? ('<span class="badge badge-teal">' + U.escHtml(mInfo.short || s.metal_symbol) + '</span>')
        : ('<span class="badge badge-navy">' + s.metal_symbol + '</span>');
      return '<tr>' +
        '<td><b>' + U.escHtml(s.name) + '</b><div style="font-size:11.5px;color:#64748B;">' + U.escHtml(s.notes || '') + '</div></td>' +
        '<td>' + srcBadge + '<div style="font-size:11px;color:#64748B;margin-top:2px;">' + U.escHtml(s.zone_name) + '</div></td>' +
        '<td class="num">' + (s.calc_mode === 'direct_discount' ? '直接折扣' : ('品位挂钩 ' + s.default_grade + unitTxt)) + '</td>' +
        '<td class="num">系数 <b>' + s.coeff + '</b> · 扣 ' + s.deduct_per_metal_unit + '<div style="font-size:11px;color:#64748B;">加工费 ¥' + s.process_fee_per_kg + '/kg · 底价 ¥' + s.floor_price_per_kg + '</div></td>' +
        '<td class="num text-right"><b>' + U.fmtMoney(rN.unit_price_per_kg) + '/kg</b><div style="font-size:11.5px;color:#DC2626;">VIP(+' + s.vip_bonus_pct + '%): ' + U.fmtMoney(rV.unit_price_per_kg) + '</div></td>' +
        '<td><span class="badge ' + (s.enabled ? 'badge-green' : 'badge-gray') + '">' + (s.enabled ? '启用中' : '已停用') + '</span></td>' +
        '<td><div class="action-btns">' +
          '<button class="btn btn-xs btn-soft-gold act-st-use" data-id="' + s.id + '">带入开单</button>' +
          (boss ? ('<button class="btn btn-xs btn-outline act-st-edit" data-id="' + s.id + '">编辑</button>') : '') +
          (boss ? ('<button class="btn btn-xs btn-soft-info act-st-toggle" data-id="' + s.id + '">' + (s.enabled ? '停用' : '启用') + '</button>') : '') +
          (boss ? ('<button class="btn btn-xs btn-soft-danger act-st-del" data-id="' + s.id + '">删除</button>') : '') +
        '</div></td>' +
      '</tr>';
    }).join('');

    root.innerHTML =
      quoteBanner +
      '<div class="card">' +
        '<div class="card-header">' +
          '<div class="card-title">' + U.icon('sliders', 16) + ' 算价公式配置中心（支持 24h现货 / 国内期货 / 手动自填牌价）</div>' +
          (boss ? '<button class="btn btn-gold btn-sm" id="btn-add-strategy">' + U.icon('plus', 14) + ' 新增算价公式</button>' : '') +
        '</div>' +
        '<div class="table-wrap"><table class="data-table">' +
          '<thead><tr><th>策略名称与说明</th><th>主连 / 货区</th><th>模式 / 默认品位</th><th>底价机密参数 (仅老板可见)</th><th class="text-right">实时测算公斤价</th><th>状态</th><th>操作</th></tr></thead>' +
          '<tbody>' + (rowsHtml || '<tr><td colspan="7" class="text-center text-muted" style="padding:24px;">暂无策略，点击右上角新增</td></tr>') + '</tbody>' +
        '</table></div>' +
      '</div>' +
      '<div class="legal-disclaimer-bar">' +
        '<span>' + U.icon('shield', 13) + ' 免责提示：策略公式及测算单价源自公开参考行情，仅供参考，实际收购单价与盈亏由使用方自行核定承担。</span>' +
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
    root.querySelectorAll('.act-st-toggle').forEach(function (b) {
      b.onclick = function () {
        var s = strategies.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (!s) return;
        var copy = U.clone(s);
        copy.enabled = copy.enabled ? 0 : 1;
        Api.saveStrategy(copy, false).then(function () {
          U.toast(copy.enabled ? '策略已启用' : '策略已停用', 'info');
          renderView();
        });
      };
    });
    root.querySelectorAll('.act-st-del').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-id');
        if (!global.confirm('确定删除该价格策略吗？')) return;
        Api.deleteStrategy(id).then(function () {
          U.toast('策略已删除', 'info');
          renderView();
        });
      };
    });
  }

  JinPan.Pricing = {
    renderView: renderView
  };
})(window);
