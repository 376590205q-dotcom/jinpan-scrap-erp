/* ==========================================================================
   金算盘 Pro v4.1 — Pure Daily Life & Petty Cash Bookkeeping
   Clean, fast, distraction-free personal & shop daily expense/income ledger.
   100% original JinPan Pro visual language, cloud-synced per user.
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Bridge = JinPan.Bridge;

  var EXPENSE_CATS = [
    { name: '餐饮', color: '#EA580C' },
    { name: '油费/交通', color: '#2563EB' },
    { name: '房租/水电', color: '#7C3AED' },
    { name: '日用采购', color: '#0D9488' },
    { name: '物流/快递', color: '#D97706' },
    { name: '货款杂费', color: '#B45309' },
    { name: '人情往来', color: '#E11D48' },
    { name: '其他支出', color: '#64748B' }
  ];

  var INCOME_CATS = [
    { name: '生意零收', color: '#059669' },
    { name: '货款尾款', color: '#047857' },
    { name: '工资/分红', color: '#0284C7' },
    { name: '退款/返现', color: '#0D9488' },
    { name: '其他收入', color: '#475569' }
  ];

  var ACCOUNTS = ['微信', '支付宝', '现金', '银行卡'];

  var _monthStr = U.todayStr().slice(0, 7); // YYYY-MM
  var _typeFilter = 'ALL'; // 'ALL' | 'expense' | 'income'
  var _searchQ = '';

  function shiftMonth(ym, delta) {
    var parts = ym.split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10) - 1 + delta;
    var d = new Date(y, m, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function catColor(type, name) {
    var arr = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
    var found = arr.find(function (c) { return c.name === name; });
    return found ? found.color : (type === 'income' ? '#059669' : '#64748B');
  }

  function openDailyDrawer(existing) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }

    var edit = existing ? U.clone(existing) : null;
    var state = {
      type: edit ? (edit.entry_type === 'income' ? 'income' : 'expense') : 'expense',
      category: edit ? edit.category : EXPENSE_CATS[0].name,
      account: edit ? (edit.account || '微信') : '微信'
    };

    function renderCatChips(type, selectedName) {
      var list = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
      return list.map(function (c) {
        var active = c.name === selectedName;
        return '<button type="button" class="cat-chip ' + (active ? 'active' : '') + '" data-cat="' + U.escHtml(c.name) + '">' +
          '<span class="zf-dot" style="background:' + c.color + ';"></span>' +
          '<span>' + U.escHtml(c.name) + '</span>' +
        '</button>';
      }).join('');
    }

    var bodyHtml =
      '<div class="cashier-total-bar" style="margin-bottom:16px;">' +
        '<div>' +
          '<div class="ct-label" id="dl-banner-lbl">' + (state.type === 'income' ? '本笔收入金额' : '本笔支出金额') + '</div>' +
          '<div class="ct-amount" id="dl-live-amt">' + U.fmtMoney(edit ? edit.amount : 0) + '</div>' +
        '</div>' +
        '<div class="seg-control" id="dl-type-seg" style="background:rgba(255,255,255,0.12);border-color:rgba(255,255,255,0.18);">' +
          '<button type="button" class="seg-btn ' + (state.type === 'expense' ? 'active' : '') + '" data-etype="expense">支出</button>' +
          '<button type="button" class="seg-btn ' + (state.type === 'income' ? 'active' : '') + '" data-etype="income">收入</button>' +
        '</div>' +
      '</div>' +

      '<form id="dl-form">' +
        '<div class="field mb-12">' +
          '<label>金额 (元) *</label>' +
          '<input type="number" step="0.01" id="dl-amount" placeholder="0.00" value="' + (edit ? edit.amount : '') + '" style="font-size:20px;font-weight:800;padding:11px 12px;" required>' +
        '</div>' +

        '<div class="field mb-12">' +
          '<label>选择分类</label>' +
          '<div class="cat-grid" id="dl-cat-grid">' + renderCatChips(state.type, state.category) + '</div>' +
        '</div>' +

        '<div class="field mb-12">' +
          '<label>账户</label>' +
          '<div class="wb-filter-chips" id="dl-acc-row">' +
            ACCOUNTS.map(function (acc) {
              return '<button type="button" class="chip-filter ' + (state.account === acc ? 'active' : '') + '" data-acc="' + acc + '">' + acc + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="form-grid-2">' +
          '<div class="field">' +
            '<label>日期</label>' +
            '<input type="date" id="dl-date" value="' + U.escHtml(edit ? edit.entry_date : U.todayStr()) + '">' +
          '</div>' +
          '<div class="field">' +
            '<label>备注（选填）</label>' +
            '<input type="text" id="dl-note" placeholder="如：午饭、加油、寄快递..." value="' + U.escHtml(edit ? (edit.note || '') : '') + '">' +
          '</div>' +
        '</div>' +
      '</form>';

    U.openModal({
      drawer: true,
      title: edit ? '编辑日常账目' : '记一笔日常账',
      bodyHtml: bodyHtml,
      footerHtml:
        '<button type="button" class="btn btn-outline" id="dl-cancel">取消</button>' +
        (!edit ? '<button type="button" class="btn btn-primary" id="dl-save-more">保存并再记一笔</button>' : '') +
        '<button type="button" class="btn btn-gold" id="dl-save">' + U.icon('check', 15) + ' ' + (edit ? '保存修改' : '保存') + '</button>',
      onMount: function (root) {
        var inpAmt = root.querySelector('#dl-amount');
        var liveAmt = root.querySelector('#dl-live-amt');
        var bannerLbl = root.querySelector('#dl-banner-lbl');
        var catGrid = root.querySelector('#dl-cat-grid');
        var inpDate = root.querySelector('#dl-date');
        var inpNote = root.querySelector('#dl-note');

        function bindCatClicks() {
          catGrid.querySelectorAll('.cat-chip').forEach(function (btn) {
            btn.onclick = function () {
              state.category = btn.getAttribute('data-cat');
              catGrid.querySelectorAll('.cat-chip').forEach(function (x) {
                x.classList.toggle('active', x === btn);
              });
            };
          });
        }
        bindCatClicks();

        root.querySelectorAll('#dl-type-seg .seg-btn').forEach(function (b) {
          b.onclick = function () {
            var nextT = b.getAttribute('data-etype');
            if (nextT === state.type) return;
            state.type = nextT;
            state.category = (nextT === 'income' ? INCOME_CATS[0] : EXPENSE_CATS[0]).name;
            root.querySelectorAll('#dl-type-seg .seg-btn').forEach(function (x) {
              x.classList.toggle('active', x === b);
            });
            bannerLbl.textContent = nextT === 'income' ? '本笔收入金额' : '本笔支出金额';
            catGrid.innerHTML = renderCatChips(state.type, state.category);
            bindCatClicks();
          };
        });

        root.querySelectorAll('#dl-acc-row .chip-filter').forEach(function (b) {
          b.onclick = function () {
            state.account = b.getAttribute('data-acc');
            root.querySelectorAll('#dl-acc-row .chip-filter').forEach(function (x) {
              x.classList.toggle('active', x === b);
            });
          };
        });

        inpAmt.oninput = function () {
          liveAmt.textContent = U.fmtMoney(U.num(inpAmt.value, 0));
        };

        function submitEntry(keepOpen) {
          var amt = U.num(inpAmt.value, 0);
          if (amt <= 0) {
            U.toast('请输入大于 0 的金额', 'warn');
            inpAmt.focus();
            return;
          }
          var payload = edit ? U.clone(edit) : {};
          payload.entry_type = state.type;
          payload.category = state.category;
          payload.amount = U.round2(amt);
          payload.account = state.account;
          payload.entry_date = inpDate.value || U.todayStr();
          payload.note = inpNote.value.trim();

          Api.saveDailyEntry(payload, !edit).then(function () {
            Bridge.haptic('success');
            _monthStr = payload.entry_date.slice(0, 7);
            if (keepOpen) {
              U.toast('已记入账本，继续下一笔', 'success');
              inpAmt.value = '';
              inpNote.value = '';
              liveAmt.textContent = U.fmtMoney(0);
              inpAmt.focus();
              renderView();
            } else {
              U.closeModal();
              U.toast(edit ? '账目已更新' : '日常记账成功', 'success');
              renderView();
            }
          }).catch(function (err) {
            U.toast(err.message || '保存失败', 'error');
          });
        }

        root.querySelector('#dl-cancel').onclick = U.closeModal;
        root.querySelector('#dl-save').onclick = function () { submitEntry(false); };
        var btnMore = root.querySelector('#dl-save-more');
        if (btnMore) btnMore.onclick = function () { submitEntry(true); };
        root.querySelector('#dl-form').onsubmit = function (ev) {
          ev.preventDefault();
          submitEntry(false);
        };
        setTimeout(function () { inpAmt.focus(); }, 60);
      }
    });
  }

  function renderView() {
    var root = document.getElementById('view-daily');
    if (!root) return;

    var allEntries = State.getDailyLedger();
    var monthEntries = allEntries.filter(function (d) {
      return (d.entry_date || '').slice(0, 7) === _monthStr;
    });

    var monthExpense = 0, monthIncome = 0, expByCat = {};
    monthEntries.forEach(function (d) {
      var a = U.num(d.amount, 0);
      if (d.entry_type === 'income') {
        monthIncome += a;
      } else {
        monthExpense += a;
        expByCat[d.category] = (expByCat[d.category] || 0) + a;
      }
    });
    var monthBalance = U.round2(monthIncome - monthExpense);

    var filtered = monthEntries.filter(function (d) {
      if (_typeFilter !== 'ALL' && d.entry_type !== _typeFilter) return false;
      if (_searchQ) {
        var kw = _searchQ.toLowerCase();
        var blob = [d.category, d.note, d.account, d.entry_date].join(' ').toLowerCase();
        if (blob.indexOf(kw) === -1) return false;
      }
      return true;
    });

    // Group by date
    var groups = {};
    var dates = [];
    filtered.forEach(function (d) {
      var dt = d.entry_date || U.todayStr();
      if (!groups[dt]) {
        groups[dt] = { date: dt, expense: 0, income: 0, items: [] };
        dates.push(dt);
      }
      groups[dt].items.push(d);
      if (d.entry_type === 'income') groups[dt].income += U.num(d.amount, 0);
      else groups[dt].expense += U.num(d.amount, 0);
    });

    var timelineHtml = '';
    if (!dates.length) {
      timelineHtml =
        '<div style="padding:36px 16px;text-align:center;">' +
          '<div style="color:#94A3B8;margin-bottom:8px;">' + U.icon('receipt', 32) + '</div>' +
          '<div style="font-size:14px;font-weight:700;color:#475569;margin-bottom:4px;">本月暂无日常收支记录</div>' +
          '<div style="font-size:12.5px;color:#94A3B8;margin-bottom:14px;">吃饭、加油、水电、寄快递或零星收入，2 秒随手记一笔</div>' +
          '<button type="button" class="btn btn-gold btn-sm act-dl-new">' + U.icon('plus', 14) + ' 记一笔日常账</button>' +
        '</div>';
    } else {
      timelineHtml = dates.map(function (dt) {
        var g = groups[dt];
        var rows = g.items.map(function (it) {
          var isInc = it.entry_type === 'income';
          var clr = catColor(it.entry_type, it.category);
          return (
            '<div class="daily-row">' +
              '<div class="daily-row-left">' +
                '<span class="daily-cat-dot" style="background:' + clr + ';"></span>' +
                '<div style="min-width:0;">' +
                  '<div class="daily-row-title">' + U.escHtml(it.category) +
                    '<span class="badge badge-gray" style="margin-left:6px;font-weight:500;">' + U.escHtml(it.account || '微信') + '</span>' +
                  '</div>' +
                  (it.note ? ('<div class="daily-row-note">' + U.escHtml(it.note) + '</div>') : '') +
                '</div>' +
              '</div>' +
              '<div class="daily-row-right">' +
                '<span class="num daily-amt ' + (isInc ? 'down' : 'up') + '">' + (isInc ? '+' : '-') + U.fmtMoney(it.amount, false) + '</span>' +
                '<button type="button" class="btn btn-xs btn-outline act-dl-edit" data-id="' + it.id + '">改</button>' +
                '<button type="button" class="btn btn-xs btn-soft-danger act-dl-del" data-id="' + it.id + '">删</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');

        return (
          '<div class="daily-day-group">' +
            '<div class="daily-day-head">' +
              '<span class="num">' + U.escHtml(dt) + '</span>' +
              '<span class="num text-muted" style="font-size:12px;">' +
                (g.expense > 0 ? ('支出 ' + U.fmtMoney(g.expense)) : '') +
                (g.expense > 0 && g.income > 0 ? ' · ' : '') +
                (g.income > 0 ? ('收入 ' + U.fmtMoney(g.income)) : '') +
              '</span>' +
            '</div>' +
            rows +
          '</div>'
        );
      }).join('');
    }

    // Category breakdown (clean top expense categories)
    var catList = Object.keys(expByCat).map(function (k) {
      return { name: k, value: U.round2(expByCat[k]), color: catColor('expense', k) };
    }).sort(function (a, b) { return b.value - a.value; });

    var catBreakdownHtml = !catList.length
      ? '<div class="text-muted text-center" style="padding:24px 0;font-size:13px;">本月暂无支出分类统计</div>'
      : catList.map(function (c) {
          var pct = monthExpense > 0 ? (c.value / monthExpense) * 100 : 0;
          return '<div class="bar-row">' +
            '<div class="bar-row-head">' +
              '<span style="display:inline-flex;align-items:center;gap:6px;"><span class="zf-dot" style="background:' + c.color + ';"></span><b>' + U.escHtml(c.name) + '</b></span>' +
              '<span class="num">' + U.fmtMoney(c.value) + ' <span class="text-muted" style="font-size:11.5px;">(' + pct.toFixed(0) + '%)</span></span>' +
            '</div>' +
            '<div class="bar-track"><div class="bar-fill" style="width:' + Math.max(3, pct).toFixed(1) + '%;background:' + c.color + ';"></div></div>' +
          '</div>';
        }).join('');

    var ymParts = _monthStr.split('-');
    var monthTitle = ymParts[0] + ' 年 ' + parseInt(ymParts[1], 10) + ' 月';

    root.innerHTML =
      // Clean Month Navigation Bar
      '<div class="flex-between mb-12" style="flex-wrap:wrap;gap:10px;">' +
        '<div class="month-nav">' +
          '<button type="button" class="btn btn-xs btn-outline" id="dl-prev-m">上月</button>' +
          '<span class="month-nav-title num">' + monthTitle + '</span>' +
          '<button type="button" class="btn btn-xs btn-outline" id="dl-next-m">下月</button>' +
          '<button type="button" class="btn btn-xs btn-outline" id="dl-curr-m">回到本月</button>' +
        '</div>' +
        '<button type="button" class="btn btn-gold btn-sm act-dl-new">' + U.icon('plus', 15) + ' 记一笔日常账</button>' +
      '</div>' +

      // 3 Executive Metric Cards
      '<div class="exec-kpi-grid">' +
        '<div class="exec-kpi-card">' +
          '<div>' +
            '<div class="ek-label">本月支出</div>' +
            '<div class="ek-val up">' + U.fmtMoney(monthExpense) + '</div>' +
            '<div class="ek-sub">餐饮 / 油费 / 水电 / 杂费等</div>' +
          '</div>' +
          '<div class="ek-icon red">' + U.icon('wallet', 20) + '</div>' +
        '</div>' +
        '<div class="exec-kpi-card">' +
          '<div>' +
            '<div class="ek-label">本月收入</div>' +
            '<div class="ek-val" style="color:#047857;">' + U.fmtMoney(monthIncome) + '</div>' +
            '<div class="ek-sub">零星收入 / 尾款 / 退款等</div>' +
          '</div>' +
          '<div class="ek-icon blue">' + U.icon('trend', 20) + '</div>' +
        '</div>' +
        '<div class="exec-kpi-card">' +
          '<div>' +
            '<div class="ek-label">本月结余</div>' +
            '<div class="ek-val">' + (monthBalance >= 0 ? '' : '-') + U.fmtMoney(Math.abs(monthBalance)) + '</div>' +
            '<div class="ek-sub">本月共记 ' + monthEntries.length + ' 笔（独立于收货大账）</div>' +
          '</div>' +
          '<div class="ek-icon gold">' + U.icon('receipt', 20) + '</div>' +
        '</div>' +
      '</div>' +

      // 2-Column Clean Layout (Daily Timeline + Category Breakdown)
      '<div class="daily-layout">' +
        '<div class="card">' +
          '<div class="wb-toolbar">' +
            '<div class="wb-search-wrap">' +
              U.icon('search', 15) +
              '<input type="text" id="dl-search" placeholder="搜索分类、备注或账户..." value="' + U.escHtml(_searchQ) + '">' +
            '</div>' +
            '<div class="wb-filter-chips">' +
              '<button type="button" class="chip-filter ' + (_typeFilter === 'ALL' ? 'active' : '') + '" data-tf="ALL">全部 (' + monthEntries.length + ')</button>' +
              '<button type="button" class="chip-filter ' + (_typeFilter === 'expense' ? 'active' : '') + '" data-tf="expense">仅支出</button>' +
              '<button type="button" class="chip-filter ' + (_typeFilter === 'income' ? 'active' : '') + '" data-tf="income">仅收入</button>' +
            '</div>' +
          '</div>' +
          '<div class="card-body" style="padding:8px 14px 14px;">' + timelineHtml + '</div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('barChart', 15) + ' 本月支出分类占比</div></div>' +
          '<div class="card-body">' + catBreakdownHtml + '</div>' +
        '</div>' +
      '</div>';

    // Binds
    root.querySelector('#dl-prev-m').onclick = function () { _monthStr = shiftMonth(_monthStr, -1); renderView(); };
    root.querySelector('#dl-next-m').onclick = function () { _monthStr = shiftMonth(_monthStr, 1); renderView(); };
    root.querySelector('#dl-curr-m').onclick = function () { _monthStr = U.todayStr().slice(0, 7); renderView(); };
    root.querySelectorAll('.act-dl-new').forEach(function (b) {
      b.onclick = function () { openDailyDrawer(null); };
    });
    root.querySelectorAll('[data-tf]').forEach(function (b) {
      b.onclick = function () { _typeFilter = b.getAttribute('data-tf'); renderView(); };
    });
    var srch = root.querySelector('#dl-search');
    if (srch) srch.oninput = function () { _searchQ = srch.value; renderView(); };

    root.querySelectorAll('.act-dl-edit').forEach(function (b) {
      b.onclick = function () {
        var it = allEntries.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (it) openDailyDrawer(it);
      };
    });
    root.querySelectorAll('.act-dl-del').forEach(function (b) {
      b.onclick = function () {
        if (State.isLicenseLocked()) {
          if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          return;
        }
        var id = b.getAttribute('data-id');
        if (!global.confirm('确定删除这笔日常账目吗？')) return;
        Api.deleteDailyEntry(id).then(function () {
          U.toast('已删除', 'info');
          renderView();
        }).catch(function (e) { U.toast(e.message, 'error'); });
      };
    });
  }

  JinPan.Daily = {
    renderView: renderView,
    openDailyDrawer: openDailyDrawer
  };
})(window);
