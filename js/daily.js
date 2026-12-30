/* ==========================================================================
   金算盘 Pro v4.2 — Pure Daily Life & Petty Cash Bookkeeping
   Clean, fast, distraction-free personal & shop daily expense/income ledger.
   Supports custom user-created categories, monthly CSV export & cloud sync.
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Bridge = JinPan.Bridge;

  var COLOR_SWATCHES = ['#EA580C', '#2563EB', '#7C3AED', '#0D9488', '#D97706', '#059669', '#E11D48', '#4F46E5'];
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

  function getCats(type) {
    var all = State.getDailyCategories();
    return (type === 'income' ? all.income : all.expense) || [];
  }

  function catColor(type, name) {
    var arr = getCats(type);
    var found = arr.find(function (c) { return c.name === name; });
    return found ? found.color : (type === 'income' ? '#059669' : '#64748B');
  }

  function addCustomCategory(type, name, color) {
    var clean = String(name || '').trim().slice(0, 12);
    if (!clean) return { error: '请输入分类名称' };
    var all = U.clone(State.getDailyCategories());
    var list = type === 'income' ? all.income : all.expense;
    if (list.some(function (c) { return c.name === clean; })) {
      return { error: '分类「' + clean + '」已存在' };
    }
    var item = { name: clean, color: color || COLOR_SWATCHES[list.length % COLOR_SWATCHES.length], custom: true };
    list.push(item);
    State.saveDailyCategories(all);
    return { item: item };
  }

  function removeCategory(type, name) {
    var all = U.clone(State.getDailyCategories());
    var list = type === 'income' ? all.income : all.expense;
    if (list.length <= 1) {
      return { error: '至少保留 1 个分类' };
    }
    var next = list.filter(function (c) { return c.name !== name; });
    if (type === 'income') all.income = next;
    else all.expense = next;
    State.saveDailyCategories(all);
    return { ok: true };
  }

  /* ---------- Category Manager Modal ---------- */
  function openCategoryManagerModal(initialType) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    var activeType = initialType === 'income' ? 'income' : 'expense';
    var pickedColor = COLOR_SWATCHES[0];

    function buildContent() {
      var list = getCats(activeType);
      return (
        '<div class="flex-between mb-12">' +
          '<div class="seg-control" id="cm-type-seg">' +
            '<button type="button" class="seg-btn ' + (activeType === 'expense' ? 'active' : '') + '" data-ct="expense">支出分类 (' + getCats('expense').length + ')</button>' +
            '<button type="button" class="seg-btn ' + (activeType === 'income' ? 'active' : '') + '" data-ct="income">收入分类 (' + getCats('income').length + ')</button>' +
          '</div>' +
          '<button type="button" class="btn btn-xs btn-outline" id="cm-reset">恢复默认分类</button>' +
        '</div>' +

        '<div style="background:#F8FAFC;border:1px solid #E6EBF2;border-radius:10px;padding:12px;margin-bottom:14px;">' +
          '<div style="font-size:12.5px;font-weight:700;color:#0F1E36;margin-bottom:8px;">新建' + (activeType === 'income' ? '收入' : '支出') + '分类</div>' +
          '<div style="display:flex;gap:8px;margin-bottom:9px;">' +
            '<input type="text" id="cm-new-name" maxlength="12" placeholder="如：烟酒茶水、员工伙食、档口维修..." style="flex:1;padding:8px 10px;border:1px solid #CBD5E1;border-radius:8px;font-size:13px;">' +
            '<button type="button" class="btn btn-gold btn-sm" id="cm-add-btn">' + U.icon('plus', 14) + ' 添加</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
            '<span style="font-size:11.5px;color:#64748B;">标签色：</span>' +
            COLOR_SWATCHES.map(function (clr) {
              return '<button type="button" class="cm-color-dot ' + (pickedColor === clr ? 'active' : '') + '" data-clr="' + clr + '" style="background:' + clr + ';"></button>';
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="cm-list">' +
          list.map(function (c) {
            return '<div class="cm-row">' +
              '<span style="display:inline-flex;align-items:center;gap:8px;font-weight:600;color:#0F1E36;font-size:13.5px;">' +
                '<span class="zf-dot" style="background:' + c.color + ';width:10px;height:10px;"></span>' +
                U.escHtml(c.name) +
                (c.custom ? '<span class="badge badge-gold" style="font-size:10.5px;">自定义</span>' : '') +
              '</span>' +
              (list.length > 1
                ? ('<button type="button" class="btn btn-xs btn-soft-danger cm-del-btn" data-name="' + U.escHtml(c.name) + '">移除</button>')
                : '<span class="text-muted" style="font-size:11.5px;">保留</span>') +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="text-muted mt-8" style="font-size:11.5px;">提示：移除分类不影响已记的历史账单；新建的分类记账后会自动随云端同步到其他设备。</div>'
      );
    }

    U.openModal({
      title: '管理日常记账分类',
      bodyHtml: '<div id="cm-slot">' + buildContent() + '</div>',
      footerHtml: '<button type="button" class="btn btn-primary" id="cm-done">完成</button>',
      onMount: function (root) {
        var slot = root.querySelector('#cm-slot');
        function rebind() {
          slot.querySelectorAll('#cm-type-seg .seg-btn').forEach(function (b) {
            b.onclick = function () {
              activeType = b.getAttribute('data-ct');
              slot.innerHTML = buildContent();
              rebind();
            };
          });
          slot.querySelectorAll('.cm-color-dot').forEach(function (b) {
            b.onclick = function () {
              pickedColor = b.getAttribute('data-clr');
              slot.querySelectorAll('.cm-color-dot').forEach(function (x) {
                x.classList.toggle('active', x === b);
              });
            };
          });
          var inp = slot.querySelector('#cm-new-name');
          var doAdd = function () {
            var res = addCustomCategory(activeType, inp.value, pickedColor);
            if (res.error) { U.toast(res.error, 'warn'); return; }
            U.toast('已添加分类「' + res.item.name + '」', 'success');
            slot.innerHTML = buildContent();
            rebind();
            renderView();
          };
          slot.querySelector('#cm-add-btn').onclick = doAdd;
          inp.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); doAdd(); } };
          slot.querySelectorAll('.cm-del-btn').forEach(function (b) {
            b.onclick = function () {
              var nm = b.getAttribute('data-name');
              var res = removeCategory(activeType, nm);
              if (res.error) { U.toast(res.error, 'warn'); return; }
              U.toast('已移除分类「' + nm + '」', 'info');
              slot.innerHTML = buildContent();
              rebind();
              renderView();
            };
          });
          slot.querySelector('#cm-reset').onclick = function () {
            U.confirmAction({
              title: '确认恢复默认记账分类',
              message: '将恢复系统内置的默认支出与收入分类，已记的历史账单不会丢失。',
              confirmText: '确认恢复默认',
              danger: true,
              onConfirm: function () {
                State.resetDailyCategories();
                U.toast('已恢复默认分类', 'info');
                slot.innerHTML = buildContent();
                rebind();
                renderView();
              }
            });
          };
        }
        rebind();
        root.querySelector('#cm-done').onclick = U.closeModal;
      }
    });
  }

  /* ---------- Slide-Over Daily Bookkeeping Drawer ---------- */
  function openDailyDrawer(existing) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }

    var edit = existing ? U.clone(existing) : null;
    var initType = edit ? (edit.entry_type === 'income' ? 'income' : 'expense') : 'expense';
    var initList = getCats(initType);
    var state = {
      type: initType,
      category: edit ? edit.category : (initList[0] ? initList[0].name : '其他支出'),
      account: edit ? (edit.account || '微信') : '微信',
      newCatColor: COLOR_SWATCHES[0]
    };

    function renderCatChips(type, selectedName) {
      var list = getCats(type);
      return list.map(function (c) {
        var active = c.name === selectedName;
        return '<button type="button" class="cat-chip ' + (active ? 'active' : '') + '" data-cat="' + U.escHtml(c.name) + '">' +
          '<span class="zf-dot" style="background:' + c.color + ';"></span>' +
          '<span>' + U.escHtml(c.name) + '</span>' +
        '</button>';
      }).join('') +
      '<button type="button" class="cat-chip cat-chip-add" id="dl-btn-show-add-cat">' +
        U.icon('plus', 13) + '<span>自定义</span>' +
      '</button>';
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
          '<label><span>选择分类</span><span style="font-size:11.5px;color:#64748B;font-weight:500;">可点「+ 自定义」随手新建分类</span></label>' +
          '<div class="cat-grid" id="dl-cat-grid">' + renderCatChips(state.type, state.category) + '</div>' +
          '<div id="dl-inline-add-cat" class="hidden" style="margin-top:8px;padding:10px;background:#F8FAFC;border:1px dashed #CBD5E1;border-radius:9px;">' +
            '<div style="display:flex;gap:6px;margin-bottom:7px;">' +
              '<input type="text" id="dl-new-cat-inp" maxlength="12" placeholder="输入新分类名，如：员工伙食、烟酒茶水" style="flex:1;padding:6px 9px;font-size:12.5px;">' +
              '<button type="button" class="btn btn-gold btn-xs" id="dl-new-cat-ok">确定添加</button>' +
              '<button type="button" class="btn btn-outline btn-xs" id="dl-new-cat-cancel">取消</button>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;">' +
              '<span style="font-size:11px;color:#64748B;">选色：</span>' +
              COLOR_SWATCHES.map(function (clr) {
                return '<button type="button" class="cm-color-dot ' + (state.newCatColor === clr ? 'active' : '') + '" data-iclr="' + clr + '" style="background:' + clr + ';"></button>';
              }).join('') +
            '</div>' +
          '</div>' +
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
      preventBackdropClose: true,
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
        var addBox = root.querySelector('#dl-inline-add-cat');
        var newCatInp = root.querySelector('#dl-new-cat-inp');
        var inpDate = root.querySelector('#dl-date');
        var inpNote = root.querySelector('#dl-note');

        function bindCatClicks() {
          catGrid.querySelectorAll('.cat-chip[data-cat]').forEach(function (btn) {
            btn.onclick = function () {
              state.category = btn.getAttribute('data-cat');
              catGrid.querySelectorAll('.cat-chip[data-cat]').forEach(function (x) {
                x.classList.toggle('active', x === btn);
              });
            };
          });
          var btnAdd = catGrid.querySelector('#dl-btn-show-add-cat');
          if (btnAdd) {
            btnAdd.onclick = function () {
              addBox.classList.toggle('hidden');
              if (!addBox.classList.contains('hidden')) {
                newCatInp.value = '';
                newCatInp.focus();
              }
            };
          }
        }
        bindCatClicks();

        root.querySelectorAll('[data-iclr]').forEach(function (b) {
          b.onclick = function () {
            state.newCatColor = b.getAttribute('data-iclr');
            root.querySelectorAll('[data-iclr]').forEach(function (x) {
              x.classList.toggle('active', x === b);
            });
          };
        });

        function confirmAddInlineCat() {
          var res = addCustomCategory(state.type, newCatInp.value, state.newCatColor);
          if (res.error) { U.toast(res.error, 'warn'); return; }
          state.category = res.item.name;
          addBox.classList.add('hidden');
          catGrid.innerHTML = renderCatChips(state.type, state.category);
          bindCatClicks();
          U.toast('已添加并选中分类「' + res.item.name + '」', 'success');
        }
        root.querySelector('#dl-new-cat-ok').onclick = confirmAddInlineCat;
        root.querySelector('#dl-new-cat-cancel').onclick = function () { addBox.classList.add('hidden'); };
        newCatInp.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); confirmAddInlineCat(); } };

        root.querySelectorAll('#dl-type-seg .seg-btn').forEach(function (b) {
          b.onclick = function () {
            var nextT = b.getAttribute('data-etype');
            if (nextT === state.type) return;
            state.type = nextT;
            var nextList = getCats(nextT);
            state.category = nextList[0] ? nextList[0].name : (nextT === 'income' ? '其他收入' : '其他支出');
            root.querySelectorAll('#dl-type-seg .seg-btn').forEach(function (x) {
              x.classList.toggle('active', x === b);
            });
            bannerLbl.textContent = nextT === 'income' ? '本笔收入金额' : '本笔支出金额';
            addBox.classList.add('hidden');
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
          var saveBtn = root.querySelector('#dl-save');
          var moreBtn = root.querySelector('#dl-save-more');
          if ((saveBtn && saveBtn.disabled) || (moreBtn && moreBtn.disabled)) return;
          if (saveBtn) saveBtn.disabled = true;
          if (moreBtn) moreBtn.disabled = true;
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
            if (saveBtn) saveBtn.disabled = false;
            if (moreBtn) moreBtn.disabled = false;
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

  function exportMonthCsv(entries) {
    if (!entries.length) {
      U.toast('本月暂无可导出的日常记录', 'info');
      return;
    }
    var lines = ['日期,类型,分类,金额(元),账户,备注'];
    entries.forEach(function (d) {
      lines.push([
        U.csvEscape(d.entry_date),
        U.csvEscape(d.entry_type === 'income' ? '收入' : '支出'),
        U.csvEscape(d.category),
        U.round2(d.amount).toFixed(2),
        U.csvEscape(d.account || '微信'),
        U.csvEscape(d.note || '')
      ].join(','));
    });
    var csv = '\uFEFF' + lines.join('\r\n');
    Bridge.saveTextFile(csv, U.sanitizeFileName('日常记账_' + _monthStr) + '.csv', 'text/csv;charset=utf-8');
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
          '<div style="font-size:12.5px;color:#94A3B8;margin-bottom:14px;">吃饭、加油、水电、寄快递或自定义分类，2 秒随手记一笔</div>' +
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
                '<button type="button" class="act-btn act-btn-muted act-dl-edit" data-id="' + it.id + '">改</button>' +
                '<button type="button" class="act-btn act-btn-danger act-dl-del" data-id="' + it.id + '">删</button>' +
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

    // Category breakdown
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
      '<div class="flex-between mb-12" style="flex-wrap:wrap;gap:10px;">' +
        '<div class="month-nav">' +
          '<div class="month-stepper">' +
            '<button type="button" class="ms-btn" id="dl-prev-m" title="上个月">‹</button>' +
            '<span class="month-nav-title num">' + monthTitle + '</span>' +
            '<button type="button" class="ms-btn" id="dl-next-m" title="下个月">›</button>' +
          '</div>' +
          '<button type="button" class="act-btn act-btn-muted" id="dl-curr-m">本月</button>' +
        '</div>' +
        '<div class="flex-row">' +
          '<button type="button" class="btn btn-outline btn-sm" id="dl-manage-cats">' + U.icon('sliders', 14) + ' 管理分类</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="dl-export-csv">' + U.icon('download', 14) + ' 导出本月</button>' +
          '<button type="button" class="btn btn-gold btn-sm act-dl-new">' + U.icon('plus', 15) + ' 记一笔日常账</button>' +
        '</div>' +
      '</div>' +

      '<div class="exec-kpi-grid">' +
        '<div class="exec-kpi-card">' +
          '<div>' +
            '<div class="ek-label">本月支出</div>' +
            '<div class="ek-val up">' + U.fmtMoney(monthExpense) + '</div>' +
            '<div class="ek-sub">餐饮 / 油费 / 水电 / 自定义分类</div>' +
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
    root.querySelector('#dl-manage-cats').onclick = function () { openCategoryManagerModal('expense'); };
    root.querySelector('#dl-export-csv').onclick = function () { exportMonthCsv(monthEntries); };
    root.querySelectorAll('.act-dl-new').forEach(function (b) {
      b.onclick = function () { openDailyDrawer(null); };
    });
    root.querySelectorAll('[data-tf]').forEach(function (b) {
      b.onclick = function () { _typeFilter = b.getAttribute('data-tf'); renderView(); };
    });
    var srch = root.querySelector('#dl-search');
    if (srch) {
      srch.oninput = function () {
        var pos = srch.selectionStart;
        _searchQ = srch.value;
        renderView();
        var ns = root.querySelector('#dl-search');
        if (ns) { ns.focus(); try { ns.setSelectionRange(pos, pos); } catch (e) {} }
      };
    }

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
        var it = allEntries.find(function (x) { return x.id === id; });
        U.confirmAction({
          title: '确认删除日常账目',
          message: '确定删除这笔日常记账流水吗？',
          details: it ? [
            { label: '收支类型与分类', value: (it.entry_type === 'income' ? '收入 · ' : '支出 · ') + it.category },
            { label: '金额', value: U.fmtMoney(it.amount), cls: 'num up' },
            { label: '日期 / 账户', value: (it.entry_date || '') + ' · ' + (it.account || '微信') },
            { label: '备注', value: it.note || '无' }
          ] : [],
          confirmText: '确认删除',
          danger: true,
          onConfirm: function () {
            Api.deleteDailyEntry(id).then(function () {
              U.toast('日常账目已删除', 'info');
              renderView();
            }).catch(function (e) { U.toast(e.message, 'error'); });
          }
        });
      };
    });
  }

  JinPan.Daily = {
    renderView: renderView,
    openDailyDrawer: openDailyDrawer,
    openCategoryManagerModal: openCategoryManagerModal
  };
})(window);
