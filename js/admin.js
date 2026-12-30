/* ==========================================================================
   金算盘 Pro — Admin Center: Stores, Users/RBAC, Dynamic Zones, Branding & Sync
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Bridge = JinPan.Bridge;

  var _subTab = 'stores'; // 'stores' | 'users' | 'zones' | 'brand' | 'sync'

  function setSubTab(tab) {
    _subTab = tab || 'stores';
  }

  /* ---------- Modals ---------- */
  function openStoreModal(existing) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    var lic = State.getLicense();
    var bucket = State.getTenantBucket();
    var curStores = ((bucket && bucket.stores) || []).filter(function (s) { return !s.deleted; });
    var maxStores = Number(lic.max_stores) || 1;
    if (!existing && !lic.is_demo && curStores.length >= maxStores) {
      U.toast('当前套餐（' + (lic.plan_label || '试用版') + '）最多支持 ' + maxStores + ' 家门店，请升级套餐解锁更多门店', 'warn');
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(false);
      return;
    }
    var st = existing ? U.clone(existing) : { name: '', address: '', phone: '', status: 'active' };
    U.openModal({
      preventBackdropClose: true,
      title: existing ? '编辑门店' : '新增门店',
      bodyHtml:
        '<div class="form-grid-2">' +
          '<div class="field form-span-full"><label>门店名称 *</label><input type="text" id="ms-name" value="' + U.escHtml(st.name) + '" placeholder="如：惠州陈江分店"></div>' +
          '<div class="field form-span-full"><label>门店地址</label><input type="text" id="ms-addr" value="' + U.escHtml(st.address || '') + '"></div>' +
          '<div class="field"><label>门店电话</label><input type="text" id="ms-phone" value="' + U.escHtml(st.phone || '') + '"></div>' +
          '<div class="field"><label>状态</label><select id="ms-status"><option value="active" ' + (st.status !== 'disabled' ? 'selected' : '') + '>营业中</option><option value="disabled" ' + (st.status === 'disabled' ? 'selected' : '') + '>停用</option></select></div>' +
        '</div>',
      footerHtml: '<button class="btn btn-outline" id="ms-cancel">取消</button><button class="btn btn-gold" id="ms-save">✓ 保存门店</button>',
      onMount: function (root) {
        root.querySelector('#ms-cancel').onclick = U.closeModal;
        root.querySelector('#ms-save').onclick = function () {
          var name = root.querySelector('#ms-name').value.trim();
          if (!name) { U.toast('请输入门店名称', 'warn'); return; }
          st.name = name;
          st.address = root.querySelector('#ms-addr').value.trim();
          st.phone = root.querySelector('#ms-phone').value.trim();
          st.status = root.querySelector('#ms-status').value;
          var saveBtn = root.querySelector('#ms-save');
          if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中...'; }
          Api.saveStore(st, !existing).then(function () {
            U.closeModal();
            U.toast('门店信息已保存', 'success');
            renderView();
          }).catch(function (e) {
            if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '✓ 保存门店'; }
            U.toast(e.message || '保存门店失败', 'error');
            if (e && (e.status === 402 || (e.message && e.message.indexOf('最多支持') !== -1))) {
              if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(false);
            }
          });
        };
      }
    });
  }

  function openUserModal(existing) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    var lic = State.getLicense();
    var bucket = State.getTenantBucket();
    var activeUsers = ((bucket && bucket.users) || []).filter(function (x) { return x.status !== 'disabled'; });
    var maxUsers = Number(lic.max_users) || 2;
    if (!existing && !lic.is_demo && activeUsers.length >= maxUsers) {
      U.toast('当前套餐（' + (lic.plan_label || '试用版') + '）最多支持 ' + maxUsers + ' 个启用账号，请升级套餐解锁更多名额', 'warn');
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(false);
      return;
    }
    var stores = State.getActiveStores();
    var u = existing ? U.clone(existing) : {
      username: '', password: '', display_name: '', phone: '',
      store_id: (stores[0] && stores[0].id) || '',
      role: 'sales', status: 'active',
      permissions: { view_scope: 'own', can_view_cost_strategy: false, can_record_payment: true, can_export: false, can_delete: false }
    };
    var curUser = State.getCurrentUser();
    var isSelf = !!(existing && curUser && existing.id === curUser.id);
    var p = u.permissions || {};

    U.openModal({
      title: existing ? ('编辑员工权限 — ' + u.display_name) : '新增业务员 / 员工账号',
      bodyHtml:
        (isSelf ? '<div class="notice-banner notice-gold" style="margin-bottom:12px;"><span>当前正在编辑您自己的老板账号：可安全修改姓名、电话和登录密码，角色与启用状态已锁定保护，防止误操作锁死账套。</span></div>' : '') +
        '<div class="form-grid-2">' +
          '<div class="field"><label>登录账号 *</label><input type="text" id="mu-user" value="' + U.escHtml(u.username) + '" ' + (existing ? 'readonly' : '') + ' placeholder="英文/数字，如 sales3"></div>' +
          '<div class="field"><label>' + (existing ? '重置密码 (留空不改)' : '初始登录密码 *') + '</label><input type="text" id="mu-pwd" value="" placeholder="' + (existing ? '留空保持原密码' : '默认如 123456') + '"></div>' +
          '<div class="field"><label>员工姓名 *</label><input type="text" id="mu-name" value="' + U.escHtml(u.display_name) + '" placeholder="如：赵伟"></div>' +
          '<div class="field"><label>联系电话</label><input type="text" id="mu-phone" value="' + U.escHtml(u.phone || '') + '"></div>' +
          '<div class="field"><label>归属门店</label><select id="mu-store">' +
            stores.map(function (s) { return '<option value="' + s.id + '" ' + (u.store_id === s.id ? 'selected' : '') + '>' + U.escHtml(s.name) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="field"><label>角色' + (isSelf ? '（本人已锁定）' : '') + '</label><select id="mu-role" ' + (isSelf ? 'disabled' : '') + '>' +
            '<option value="sales" ' + (u.role === 'sales' ? 'selected' : '') + '>业务员 (受权限矩阵隔离)</option>' +
            '<option value="boss" ' + (u.role === 'boss' ? 'selected' : '') + '>老板 / 管理员 (全权)</option>' +
          '</select></div>' +
          '<div class="field form-span-full" id="mu-perms-box" style="background:#F8FAFC;padding:12px;border-radius:8px;border:1px solid #E2E8F0;">' +
            '<label style="margin-bottom:8px;color:#0F1E36;">' + U.icon('shield', 14) + ' 业务员细粒度权限控制</label>' +
            '<div class="form-grid-2">' +
              '<div class="field"><label>单据可见范围</label><select id="mu-scope">' +
                '<option value="own" ' + (p.view_scope !== 'store' ? 'selected' : '') + '>仅看本人经手单据 (own)</option>' +
                '<option value="store" ' + (p.view_scope === 'store' ? 'selected' : '') + '>可看所属门店单据 (store)</option>' +
              '</select></div>' +
              '<div class="field"><label>账号状态</label><select id="mu-status" ' + (isSelf ? 'disabled' : '') + '><option value="active" ' + (u.status !== 'disabled' ? 'selected' : '') + '>正常启用</option><option value="disabled" ' + (u.status === 'disabled' ? 'selected' : '') + '>禁用登录</option></select></div>' +
            '</div>' +
            '<div style="display:grid;gap:7px;margin-top:10px;font-size:13px;">' +
              '<label style="display:flex;align-items:center;gap:8px;font-weight:500;"><input type="checkbox" style="width:auto;" id="mp-pay" ' + (p.can_record_payment !== false ? 'checked' : '') + '> 允许登记收货定金 / 客户结款</label>' +
              '<label style="display:flex;align-items:center;gap:8px;font-weight:500;"><input type="checkbox" style="width:auto;" id="mp-cost" ' + (p.can_view_cost_strategy ? 'checked' : '') + '> 允许查看价格策略底价系数/扣减明细（默认关闭保密）</label>' +
              '<label style="display:flex;align-items:center;gap:8px;font-weight:500;"><input type="checkbox" style="width:auto;" id="mp-exp" ' + (p.can_export ? 'checked' : '') + '> 允许全量导出 Excel / CSV 经营报表（默认仅老板）</label>' +
              '<label style="display:flex;align-items:center;gap:8px;font-weight:500;"><input type="checkbox" style="width:auto;" id="mp-del" ' + (p.can_delete ? 'checked' : '') + '> 允许删除历史单据（强烈建议关闭）</label>' +
            '</div>' +
          '</div>' +
        '</div>',
      footerHtml: '<button class="btn btn-outline" id="mu-cancel">取消</button><button class="btn btn-gold" id="mu-save">✓ 保存员工账号</button>',
      onMount: function (root) {
        var selRole = root.querySelector('#mu-role');
        var permBox = root.querySelector('#mu-perms-box');
        function toggleBox() { permBox.classList.toggle('hidden', selRole.value === 'boss'); }
        selRole.onchange = toggleBox;
        toggleBox();

        root.querySelector('#mu-cancel').onclick = U.closeModal;
        root.querySelector('#mu-save').onclick = function () {
          var uname = root.querySelector('#mu-user').value.trim();
          var dname = root.querySelector('#mu-name').value.trim();
          var pwd = root.querySelector('#mu-pwd').value;
          if (!uname || !dname) { U.toast('请填写账号和员工姓名', 'warn'); return; }
          if (!existing && !pwd) { U.toast('请为新员工设置初始密码', 'warn'); return; }

          var role = isSelf ? 'boss' : selRole.value;
          var nextStatus = isSelf ? 'active' : root.querySelector('#mu-status').value;
          u.username = uname;
          u.display_name = dname;
          u.phone = root.querySelector('#mu-phone').value.trim();
          u.store_id = root.querySelector('#mu-store').value;
          u.role = role;
          u.status = nextStatus;
          if (pwd) u.password = pwd;
          u.permissions = role === 'boss'
            ? { view_scope: 'all', can_view_cost_strategy: true, can_record_payment: true, can_export: true, can_delete: true }
            : {
              view_scope: root.querySelector('#mu-scope').value,
              can_view_cost_strategy: root.querySelector('#mp-cost').checked,
              can_record_payment: root.querySelector('#mp-pay').checked,
              can_export: root.querySelector('#mp-exp').checked,
              can_delete: root.querySelector('#mp-del').checked
            };

          var saveBtn = root.querySelector('#mu-save');
          if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中...'; }
          Api.saveUser(u, !existing).then(function () {
            U.closeModal();
            U.toast(existing ? '员工权限已更新' : '员工账号创建成功', 'success');
            renderView();
          }).catch(function (e) {
            if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '✓ 保存员工账号'; }
            U.toast(e.message || '保存员工账号失败', 'error');
            if (e && (e.status === 402 || (e.message && e.message.indexOf('最多支持') !== -1))) {
              if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(false);
            }
          });
        };
      }
    });
  }

  function openZoneModal(existing) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return;
    }
    var zones = State.getZones();
    var z = existing ? U.clone(existing) : { name: '', subtitle: '', color_index: zones.length % 8, sort_order: zones.length };
    var oldName = existing ? existing.name : null;

    U.openModal({
      title: existing ? ('编辑货区 — ' + existing.name) : '新增动态货区',
      bodyHtml:
        '<div class="form-grid-2">' +
          '<div class="field form-span-full"><label>货区名称 *（重命名后历史单据自动同步）</label><input type="text" id="mz-name" value="' + U.escHtml(z.name) + '" placeholder="如：镀银专线 / 铂铑催化"></div>' +
          '<div class="field form-span-full"><label>副标题 / 工艺说明</label><input type="text" id="mz-sub" value="' + U.escHtml(z.subtitle || '') + '" placeholder="如：熔炼入炉 / 拆解分选"></div>' +
          '<div class="field form-span-full"><label>8色工业调色板（兼容原桌面版配色）</label>' +
            '<div class="swatch-row" id="mz-swatches">' +
              U.ZONE_THEMES.map(function (th, idx) {
                return '<button type="button" class="swatch-btn ' + (z.color_index === idx ? 'active' : '') + '" data-idx="' + idx + '" title="' + th.name + '" style="background:' + th.bg + ';border-color:' + (z.color_index === idx ? '#0F172A' : th.border) + ';"><span style="color:' + th.accent + ';font-size:15px;">' + th.symbol + '</span></button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>',
      footerHtml: '<button class="btn btn-outline" id="mz-cancel">取消</button><button class="btn btn-gold" id="mz-save">✓ 保存货区</button>',
      onMount: function (root) {
        var selIdx = z.color_index || 0;
        root.querySelectorAll('.swatch-btn').forEach(function (b) {
          b.onclick = function () {
            selIdx = parseInt(b.getAttribute('data-idx'), 10);
            root.querySelectorAll('.swatch-btn').forEach(function (x) {
              var i = parseInt(x.getAttribute('data-idx'), 10);
              x.classList.toggle('active', i === selIdx);
              x.style.borderColor = i === selIdx ? '#0F172A' : U.ZONE_THEMES[i].border;
            });
          };
        });
        root.querySelector('#mz-cancel').onclick = U.closeModal;
        root.querySelector('#mz-save').onclick = function () {
          var nm = root.querySelector('#mz-name').value.trim();
          if (!nm || nm === '全部') { U.toast('请输入有效货区名称', 'warn'); return; }
          if (zones.some(function (x) { return x.name === nm && (!existing || x.id !== existing.id); })) {
            U.toast('已存在同名货区', 'warn'); return;
          }
          z.name = nm;
          z.subtitle = root.querySelector('#mz-sub').value.trim();
          z.color_index = selIdx;
          Api.saveZone(z, !existing, oldName).then(function () {
            U.closeModal();
            U.toast(existing ? '货区已更新（关联历史记录已自动同步）' : '新货区已创建', 'success');
            renderView();
          });
        };
      }
    });
  }

  function renderView() {
    var root = document.getElementById('view-admin');
    if (!root) return;
    var boss = State.isBoss();
    var u = State.getCurrentUser();
    var bucket = State.getTenantBucket();
    var cfg = State.getConfig();
    var stores = State.getActiveStores();
    var storeMap = State.getStoreMap();
    var zones = State.getZones();

    if (!boss && (_subTab === 'stores' || _subTab === 'users' || _subTab === 'zones' || _subTab === 'brand')) {
      _subTab = 'sync';
    }

    var tabsHtml =
      '<div class="sub-tabs">' +
        (boss ? '<button class="sub-tab ' + (_subTab === 'stores' ? 'active' : '') + '" data-sub="stores">' + U.icon('store', 14) + ' 门店管理</button>' : '') +
        (boss ? '<button class="sub-tab ' + (_subTab === 'users' ? 'active' : '') + '" data-sub="users">' + U.icon('users', 14) + ' 员工与权限</button>' : '') +
        (boss ? '<button class="sub-tab ' + (_subTab === 'zones' ? 'active' : '') + '" data-sub="zones">' + U.icon('layers', 14) + ' 动态货区</button>' : '') +
        (boss ? '<button class="sub-tab ' + (_subTab === 'brand' ? 'active' : '') + '" data-sub="brand">' + U.icon('receipt', 14) + ' 凭证抬头与品牌</button>' : '') +
        '<button class="sub-tab ' + (_subTab === 'sync' ? 'active' : '') + '" data-sub="sync">' + U.icon('cloud', 14) + ' 云同步与备份</button>' +
      '</div>';

    var contentHtml = '';

    var lic = State.getLicense();
    if (_subTab === 'stores' && boss) {
      var allNonDelStores = (bucket.stores || []).filter(function (s) { return !s.deleted; });
      var storeQuotaTxt = lic.is_demo ? (allNonDelStores.length + ' 家') : ('已用 ' + allNonDelStores.length + ' / 上限 ' + (lic.max_stores || 1) + ' 家');
      contentHtml =
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('store', 16) + ' 多门店管理 <span class="badge ' + (!lic.is_demo && allNonDelStores.length >= (lic.max_stores || 1) ? 'badge-amber' : 'badge-gold') + '">' + storeQuotaTxt + '</span></div><button class="btn btn-gold btn-sm" id="btn-add-store">' + U.icon('plus', 14) + ' 新增门店</button></div>' +
          '<div class="table-wrap desktop-table-only"><table class="data-table">' +
            '<thead><tr><th>门店名称</th><th>地址</th><th>联系电话</th><th>状态</th><th>操作</th></tr></thead>' +
            '<tbody>' + stores.map(function (s) {
              return '<tr>' +
                '<td><b>' + U.escHtml(s.name) + '</b></td>' +
                '<td>' + U.escHtml(s.address || '—') + '</td>' +
                '<td class="num">' + U.escHtml(s.phone || '—') + '</td>' +
                '<td><span class="badge ' + (s.status !== 'disabled' ? 'badge-green' : 'badge-gray') + '">' + (s.status !== 'disabled' ? '营业中' : '已停用') + '</span></td>' +
                '<td><button class="btn btn-xs btn-outline act-edit-store" data-id="' + s.id + '">编辑</button></td>' +
              '</tr>';
            }).join('') + '</tbody>' +
          '</table></div>' +
          '<div class="mobile-cards" style="padding:10px 12px;">' + stores.map(function (s) {
            return '<div class="st-mob-card">' +
              '<div class="st-mob-top">' +
                '<div class="st-mob-name">' + U.escHtml(s.name) + '</div>' +
                '<span class="badge ' + (s.status !== 'disabled' ? 'badge-green' : 'badge-gray') + '">' + (s.status !== 'disabled' ? '营业中' : '已停用') + '</span>' +
              '</div>' +
              '<div class="st-mob-rule">' + U.escHtml(s.address || '未填地址') + '</div>' +
              '<div class="st-mob-foot">' +
                '<span class="text-muted num" style="font-size:12.5px;">电话：' + U.escHtml(s.phone || '—') + '</span>' +
                '<button class="btn btn-xs btn-outline act-edit-store" data-id="' + s.id + '">编辑门店</button>' +
              '</div>' +
            '</div>';
          }).join('') + '</div>' +
        '</div>';
    } else if (_subTab === 'users' && boss) {
      var users = bucket.users || [];
      var enabledUserCnt = users.filter(function (x) { return x.status !== 'disabled'; }).length;
      var userQuotaTxt = lic.is_demo ? (users.length + ' 人') : ('已启用 ' + enabledUserCnt + ' / 上限 ' + (lic.max_users || 2) + ' 人');
      contentHtml =
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('users', 16) + ' 员工与权限管理 <span class="badge ' + (!lic.is_demo && enabledUserCnt >= (lic.max_users || 2) ? 'badge-amber' : 'badge-gold') + '">' + userQuotaTxt + '</span></div><button class="btn btn-gold btn-sm" id="btn-add-user">' + U.icon('plus', 14) + ' 新增业务员</button></div>' +
          '<div class="table-wrap desktop-table-only"><table class="data-table">' +
            '<thead><tr><th>姓名 / 账号</th><th>角色</th><th>所属门店</th><th>权限矩阵</th><th>状态</th><th>操作</th></tr></thead>' +
            '<tbody>' + users.map(function (usr) {
              var p = usr.permissions || {};
              var permTags = usr.role === 'boss'
                ? '<span class="badge badge-gold">全部权限 · 跨店汇总 · 底价可配</span>'
                : '<span class="badge badge-blue">' + (p.view_scope === 'store' ? '看本店' : '仅看本人') + '</span> ' +
                  '<span class="badge ' + (p.can_view_cost_strategy ? 'badge-amber' : 'badge-gray') + '">' + (p.can_view_cost_strategy ? '可见底价' : '隐藏底价') + '</span> ' +
                  '<span class="badge ' + (p.can_record_payment ? 'badge-green' : 'badge-gray') + '">' + (p.can_record_payment ? '可记收付' : '禁收付') + '</span> ' +
                  '<span class="badge ' + (p.can_export ? 'badge-green' : 'badge-gray') + '">' + (p.can_export ? '可导Excel' : '禁导全量') + '</span>';
              return '<tr>' +
                '<td><b>' + U.escHtml(usr.display_name) + '</b> <span class="text-muted">(' + U.escHtml(usr.username) + ')</span><div style="font-size:11px;color:#64748B;">' + U.escHtml(usr.phone || '') + '</div></td>' +
                '<td><span class="badge ' + (usr.role === 'boss' ? 'badge-navy' : 'badge-blue') + '">' + (usr.role === 'boss' ? '老板' : '业务员') + '</span></td>' +
                '<td>' + U.escHtml((storeMap[usr.store_id] && storeMap[usr.store_id].name) || '—') + '</td>' +
                '<td>' + permTags + '</td>' +
                '<td><span class="badge ' + (usr.status !== 'disabled' ? 'badge-green' : 'badge-red') + '">' + (usr.status !== 'disabled' ? '启用' : '已禁用') + '</span></td>' +
                '<td><button class="btn btn-xs btn-outline act-edit-user" data-id="' + usr.id + '">权限 / 改密</button></td>' +
              '</tr>';
            }).join('') + '</tbody>' +
          '</table></div>' +
          '<div class="mobile-cards" style="padding:10px 12px;">' + users.map(function (usr) {
            var p = usr.permissions || {};
            var permTags = usr.role === 'boss'
              ? '<span class="badge badge-gold">全部权限 · 底价可配</span>'
              : '<span class="badge badge-blue">' + (p.view_scope === 'store' ? '看本店' : '仅看本人') + '</span> ' +
                '<span class="badge ' + (p.can_view_cost_strategy ? 'badge-amber' : 'badge-gray') + '">' + (p.can_view_cost_strategy ? '可见底价' : '隐藏底价') + '</span> ' +
                '<span class="badge ' + (p.can_export ? 'badge-green' : 'badge-gray') + '">' + (p.can_export ? '可导出' : '禁导出') + '</span>';
            return '<div class="st-mob-card">' +
              '<div class="st-mob-top">' +
                '<div class="st-mob-name">' + U.escHtml(usr.display_name) + ' <span class="text-muted" style="font-size:12px;font-weight:500;">(' + U.escHtml(usr.username) + ')</span></div>' +
                '<span class="badge ' + (usr.status !== 'disabled' ? 'badge-green' : 'badge-red') + '">' + (usr.status !== 'disabled' ? '启用' : '停用') + '</span>' +
              '</div>' +
              '<div class="st-mob-rule">' + (usr.role === 'boss' ? '老板' : '业务员') + ' · ' + U.escHtml((storeMap[usr.store_id] && storeMap[usr.store_id].name) || '全部门店') + '</div>' +
              '<div class="st-mob-foot">' +
                '<div style="display:flex;flex-wrap:wrap;gap:4px;">' + permTags + '</div>' +
                '<button class="btn btn-xs btn-outline act-edit-user" data-id="' + usr.id + '">权限 / 改密</button>' +
              '</div>' +
            '</div>';
          }).join('') + '</div>' +
        '</div>';
    } else if (_subTab === 'zones' && boss) {
      var allRecs = State.getVisibleRecords();
      contentHtml =
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('layers', 16) + ' 动态货区管理 (' + zones.length + ')</div><button class="btn btn-gold btn-sm" id="btn-add-zone">' + U.icon('plus', 14) + ' 新增货区</button></div>' +
          '<div class="table-wrap desktop-table-only"><table class="data-table">' +
            '<thead><tr><th>排序</th><th>货区名称与配色</th><th>副标题</th><th class="text-right">关联单据数</th><th>操作</th></tr></thead>' +
            '<tbody>' + zones.map(function (z, idx) {
              var th = U.getZoneTheme(z.color_index);
              var cnt = allRecs.filter(function (r) { return r.zone === z.name; }).length;
              return '<tr>' +
                '<td>' +
                  '<button class="btn btn-xs btn-outline act-z-up" data-idx="' + idx + '" ' + (idx === 0 ? 'disabled' : '') + '>↑</button> ' +
                  '<button class="btn btn-xs btn-outline act-z-down" data-idx="' + idx + '" ' + (idx === zones.length - 1 ? 'disabled' : '') + '>↓</button>' +
                '</td>' +
                '<td><span class="badge" style="background:' + th.bg + ';color:' + th.title + ';border:1px solid ' + th.border + ';font-size:13px;padding:4px 10px;">' + th.symbol + ' ' + U.escHtml(z.name) + '</span> <span class="text-muted" style="font-size:11.5px;">' + th.name + '</span></td>' +
                '<td>' + U.escHtml(z.subtitle || '—') + '</td>' +
                '<td class="num text-right">' + cnt + ' 笔</td>' +
                '<td><div class="action-btns">' +
                  '<button class="btn btn-xs btn-outline act-edit-zone" data-id="' + z.id + '">重命名 / 配色</button>' +
                  (zones.length > 1 ? ('<button class="btn btn-xs btn-soft-danger act-del-zone" data-id="' + z.id + '" data-cnt="' + cnt + '">删除</button>') : '') +
                '</div></td>' +
              '</tr>';
            }).join('') + '</tbody>' +
          '</table></div>' +
          '<div class="mobile-cards" style="padding:10px 12px;">' + zones.map(function (z, idx) {
            var th = U.getZoneTheme(z.color_index);
            var cnt = allRecs.filter(function (r) { return r.zone === z.name; }).length;
            return '<div class="st-mob-card">' +
              '<div class="st-mob-top">' +
                '<span class="badge" style="background:' + th.bg + ';color:' + th.title + ';border:1px solid ' + th.border + ';font-size:13px;padding:4px 10px;">' + th.symbol + ' ' + U.escHtml(z.name) + '</span>' +
                '<span class="text-muted num" style="font-size:12px;">' + cnt + ' 笔单据</span>' +
              '</div>' +
              '<div class="st-mob-rule">' + U.escHtml(z.subtitle || th.name) + '</div>' +
              '<div class="st-mob-foot">' +
                '<div class="action-btns">' +
                  '<button class="btn btn-xs btn-outline act-z-up" data-idx="' + idx + '" ' + (idx === 0 ? 'disabled' : '') + '>上移</button>' +
                  '<button class="btn btn-xs btn-outline act-z-down" data-idx="' + idx + '" ' + (idx === zones.length - 1 ? 'disabled' : '') + '>下移</button>' +
                '</div>' +
                '<div class="action-btns">' +
                  '<button class="btn btn-xs btn-outline act-edit-zone" data-id="' + z.id + '">编辑</button>' +
                  (zones.length > 1 ? ('<button class="btn btn-xs btn-soft-danger act-del-zone" data-id="' + z.id + '" data-cnt="' + cnt + '">删除</button>') : '') +
                '</div>' +
              '</div>' +
            '</div>';
          }).join('') + '</div>' +
        '</div>';
    } else if (_subTab === 'brand' && boss) {
      var t = bucket.tenant || {};
      contentHtml =
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('receipt', 16) + ' 企业品牌与凭证落款配置</div><span class="badge badge-gold">企业邀请码：' + U.escHtml(t.invite_code || '') + '</span></div>' +
          '<div class="card-body">' +
            '<div class="form-grid-2">' +
              '<div class="field"><label>企业 / 门店总称</label><input type="text" id="br-company" value="' + U.escHtml(t.company_name || '') + '"></div>' +
              '<div class="field"><label>对外联系电话</label><input type="text" id="br-phone" value="' + U.escHtml(t.contact_phone || '') + '"></div>' +
              '<div class="field form-span-full"><label>PNG 收货凭证抬头标题</label><input type="text" id="br-title" value="' + U.escHtml(t.receipt_title || '') + '"></div>' +
              '<div class="field form-span-full"><label>PNG 凭证与对账单底部落款标语</label><input type="text" id="br-footer" value="' + U.escHtml(t.receipt_footer || '') + '"></div>' +
            '</div>' +
            '<div class="mt-12"><button class="btn btn-gold" id="btn-save-brand">' + U.icon('check', 15) + ' 保存品牌配置</button></div>' +
          '</div>' +
        '</div>';
    } else {
      // Cloud Sync, Backup, Migration, PWA Install & Intro
      var pending = (bucket.pending_ops || []).length;
      var conflicts = bucket.conflicts || [];
      contentHtml =
        (!boss ? '<div class="notice-banner notice-blue"><span>' + U.icon('user', 14) + ' 当前登录：<b>' + U.escHtml(u.display_name) + '</b>（业务员）。门店、员工、货区与品牌配置为老板专属，下方可管理云同步与客户端安装。</span></div>' : '') +
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('cloud', 16) + ' 云端实时同步状态</div><span class="badge ' + (Api.isCloudMode() ? 'badge-green' : 'badge-blue') + '">' + (Api.isCloudMode() ? '云端自动同步已开启' : '本地离线模式') + '</span></div>' +
          '<div class="card-body">' +
            '<div class="flex-between" style="flex-wrap:wrap;gap:10px;">' +
              '<div class="text-muted" style="font-size:13px;">' +
                '待同步离线队列：<b>' + pending + ' 条</b> · 上次同步：<b>' + (cfg.lastSyncAt ? cfg.lastSyncAt.replace('T', ' ').slice(0, 19) : '实时已同步') + '</b>' +
              '</div>' +
              '<div class="flex-row">' +
                '<button class="btn btn-gold btn-sm" id="btn-sync-now">' + U.icon('refresh', 14) + ' 立即同步</button>' +
              '</div>' +
            '</div>' +
            '<details style="margin-top:14px;border-top:1px solid #EEF2F6;padding-top:10px;">' +
              '<summary style="cursor:pointer;font-size:12.5px;font-weight:700;color:#64748B;list-style:none;">高级服务器连接配置（私有部署选填）</summary>' +
              '<div class="form-grid-2 mt-12">' +
                '<div class="field form-span-full">' +
                  '<label>自定义云端 API 地址（标准版无需修改）</label>' +
                  '<input type="url" id="sync-url" value="' + U.escHtml(cfg.apiBaseUrl || '') + '" placeholder="留空使用官方云端服务器">' +
                '</div>' +
              '</div>' +
              '<div class="flex-row mt-8">' +
                '<button class="btn btn-primary btn-xs" id="btn-test-cloud">测试连接</button>' +
                '<span class="text-muted" style="font-size:11.5px;">同步版本号 v' + (bucket.server_version || 1) + '</span>' +
              '</div>' +
            '</details>' +
            (conflicts.length ? (
              '<div class="notice-banner notice-red mt-12">' +
                '<span>检测到 ' + conflicts.length + ' 条云同步版本冲突（云端已保留最新数据）。</span>' +
                '<button class="btn btn-xs btn-outline" id="btn-clear-conflicts">清除提醒</button>' +
              '</div>'
            ) : '') +
          '</div>' +
        '</div>' +

        (boss ? (
        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('download', 16) + ' 数据备份与旧账本迁移（仅老板）</div></div>' +
          '<div class="card-body flex-row">' +
            '<button class="btn btn-outline btn-sm" id="btn-backup-json">' + U.icon('download', 14) + ' 导出全量 JSON 备份</button>' +
            '<button class="btn btn-outline btn-sm" id="btn-restore-json">' + U.icon('upload', 14) + ' 从 JSON 恢复</button>' +
            '<button class="btn btn-soft-info btn-sm" id="btn-admin-legacy">' + U.icon('upload', 14) + ' 导入旧版 .dat/.xml 账本</button>' +
            (State.getActiveTenantCode() === 'DEMO2026' ? '<button class="btn btn-soft-danger btn-sm" id="btn-reset-demo">重置演示数据</button>' : '') +
          '</div>' +
        '</div>'
        ) : '') +

        '<div class="card">' +
          '<div class="card-header"><div class="card-title">' + U.icon('globe', 16) + ' 桌面端安装与产品资料</div></div>' +
          '<div class="card-body">' +
            '<p class="text-muted" style="margin-top:0;font-size:13px;">支持电脑 Chrome / Edge 一键安装为桌面独立窗口应用，离线照常开单，联网自动多端同步。</p>' +
            '<div class="flex-row">' +
              '<button class="btn btn-gold btn-sm" id="btn-admin-pwa">' + U.icon('download', 14) + ' 安装电脑桌面端</button>' +
              '<a href="./intro.html" target="_blank" rel="noopener" class="btn btn-primary btn-sm">' + U.icon('globe', 14) + ' 产品功能介绍页</a>' +
              '<button class="btn btn-soft-danger btn-sm" id="btn-admin-logout">' + U.icon('logout', 14) + ' 退出当前账号</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    root.innerHTML = tabsHtml + contentHtml;

    // Bind Subtabs
    root.querySelectorAll('.sub-tab').forEach(function (b) {
      b.onclick = function () { _subTab = b.getAttribute('data-sub'); renderView(); };
    });

    // Stores binds
    var bAddSt = root.querySelector('#btn-add-store');
    if (bAddSt) bAddSt.onclick = function () { openStoreModal(null); };
    root.querySelectorAll('.act-edit-store').forEach(function (b) {
      b.onclick = function () {
        var st = stores.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (st) openStoreModal(st);
      };
    });

    // Users binds
    var bAddUsr = root.querySelector('#btn-add-user');
    if (bAddUsr) bAddUsr.onclick = function () { openUserModal(null); };
    root.querySelectorAll('.act-edit-user').forEach(function (b) {
      b.onclick = function () {
        var usr = (bucket.users || []).find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (usr) openUserModal(usr);
      };
    });

    // Zones binds
    var bAddZ = root.querySelector('#btn-add-zone');
    if (bAddZ) bAddZ.onclick = function () { openZoneModal(null); };
    root.querySelectorAll('.act-edit-zone').forEach(function (b) {
      b.onclick = function () {
        var z = zones.find(function (x) { return x.id === b.getAttribute('data-id'); });
        if (z) openZoneModal(z);
      };
    });
    root.querySelectorAll('.act-z-up, .act-z-down').forEach(function (b) {
      b.onclick = function () {
        var idx = parseInt(b.getAttribute('data-idx'), 10);
        var swapIdx = b.classList.contains('act-z-up') ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= zones.length) return;
        var a = zones[idx], c = zones[swapIdx];
        var prevA = a.sort_order;
        var prevC = c.sort_order;
        var tmp = a.sort_order;
        a.sort_order = c.sort_order;
        c.sort_order = tmp;
        if (a.sort_order === c.sort_order) { a.sort_order = swapIdx; c.sort_order = idx; }
        Promise.all([Api.saveZone(a, false), Api.saveZone(c, false)]).then(function () {
          renderView();
        }).catch(function () {
          var bucket = State.getTenantBucket();
          var za = bucket && bucket.zones && bucket.zones.find(function (z) { return z.id === a.id; });
          var zc = bucket && bucket.zones && bucket.zones.find(function (z) { return z.id === c.id; });
          if (za) za.sort_order = prevA;
          if (zc) zc.sort_order = prevC;
          State.saveDb();
          U.toast('货区顺序没保存上，已恢复原来的顺序', 'error');
          renderView();
        });
      };
    });
    root.querySelectorAll('.act-del-zone').forEach(function (b) {
      b.onclick = function () {
        if (State.isLicenseLocked()) {
          if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          return;
        }
        var id = b.getAttribute('data-id');
        var z = zones.find(function (x) { return x.id === id; });
        if (!z) return;
        var others = zones.filter(function (x) { return x.id !== id; });
        if (!others.length) return;
        var target = others[0].name;
        var cnt = b.getAttribute('data-cnt') || '0';
        U.confirmAction({
          title: '确认删除货区',
          message: '删除该货区后，其下关联的历史单据会自动安全转移，不会丢失：',
          details: [
            { label: '待删除货区', value: z.name },
            { label: '关联单据数', value: cnt + ' 笔' },
            { label: '自动转移至', value: target }
          ],
          confirmText: '确认删除货区',
          danger: true,
          onConfirm: function () {
            Api.deleteZone(id, target).then(function () {
              U.toast('货区已删除，关联单据已转移至 ' + target, 'success');
              renderView();
            }).catch(function (e) { U.toast(e.message, 'error'); });
          }
        });
      };
    });

    // Brand save
    var bBrand = root.querySelector('#btn-save-brand');
    if (bBrand) {
      bBrand.onclick = function () {
        if (State.isLicenseLocked()) {
          if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          return;
        }
        Api.updateTenant({
          company_name: root.querySelector('#br-company').value.trim(),
          contact_phone: root.querySelector('#br-phone').value.trim(),
          receipt_title: root.querySelector('#br-title').value.trim(),
          receipt_footer: root.querySelector('#br-footer').value.trim()
        }).then(function () {
          U.toast('企业品牌与凭证落款配置已更新', 'success');
          if (JinPan.App) JinPan.App.renderHeaderUser();
        });
      };
    }

    // Sync & Backup binds
    var bTestCloud = root.querySelector('#btn-test-cloud');
    if (bTestCloud) {
      bTestCloud.onclick = function () {
        var url = root.querySelector('#sync-url').value.trim();
        Api.detectCloudServer(url).then(function (res) {
          if (res.ok) {
            U.toast('云端服务器连接成功！请重新登录云端账号或点击立即同步', 'success');
          } else {
            U.toast('无法连接到云端服务器 /api/v1/health，请检查地址与网络', 'error');
          }
          if (JinPan.App) JinPan.App.updateSyncBadge();
          renderView();
        });
      };
    }
    var bSyncNow = root.querySelector('#btn-sync-now');
    if (bSyncNow) bSyncNow.onclick = function () { Api.syncNow(false).then(renderView).catch(renderView); };
    var bLocal = root.querySelector('#btn-use-local');
    if (bLocal) {
      bLocal.onclick = function () {
        State.updateConfig({ syncMode: 'local', apiBaseUrl: '', manualLocal: true });
        if (JinPan.App) JinPan.App.updateSyncBadge();
        U.toast('已切换为本地优先离线模式', 'info');
        renderView();
      };
    }
    var bClrConf = root.querySelector('#btn-clear-conflicts');
    if (bClrConf) {
      bClrConf.onclick = function () {
        bucket.conflicts = [];
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        renderView();
      };
    }

    var bBak = root.querySelector('#btn-backup-json');
    if (bBak) {
      bBak.onclick = function () {
        var data = JSON.stringify(bucket, null, 2);
        Bridge.saveTextFile(data, U.sanitizeFileName('金算盘全量备份_' + U.todayStr()) + '.json', 'application/json;charset=utf-8');
      };
    }
    var bRes = root.querySelector('#btn-restore-json');
    if (bRes) {
      bRes.onclick = function () {
        if (State.isLicenseLocked()) {
          if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          return;
        }
        var input = document.getElementById('global-file-input');
        input.value = '';
        input.accept = '.json';
        input.onchange = function () {
          var f = input.files && input.files[0];
          if (!f) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            try {
              var parsed = JSON.parse(ev.target.result);
              if (!parsed || !Array.isArray(parsed.records)) throw new Error('无效的备份 JSON 文件');
              var recCnt = parsed.records.filter(function (x) { return !x.deleted; }).length;
              var payCnt = Array.isArray(parsed.payments) ? parsed.payments.filter(function (x) { return !x.deleted; }).length : 0;
              var dlCnt = Array.isArray(parsed.daily_ledger) ? parsed.daily_ledger.filter(function (x) { return !x.deleted; }).length : 0;
              U.confirmAction({
                title: '确认从 JSON 恢复账本数据',
                message: '将用该备份文件中的数据恢复到当前企业账套，云端模式下会自动同步推送到服务器：',
                details: [
                  { label: '备份文件名', value: f.name },
                  { label: '收货单据数', value: recCnt + ' 笔', cls: 'num' },
                  { label: '收付款流水', value: payCnt + ' 笔', cls: 'num' },
                  { label: '日常记账', value: dlCnt + ' 笔', cls: 'num' }
                ],
                warnNote: '操作前建议先点「导出全量 JSON 备份」留存当前快照。',
                confirmText: '确认恢复并同步',
                danger: true,
                onConfirm: function () {
                  var code = State.getActiveTenantCode();
                  var curBucket = State.getTenantBucket();
                  var merged = U.clone(parsed);
                  if (curBucket && curBucket.tenant) {
                    merged.tenant = curBucket.tenant;
                    merged.stores = curBucket.stores || merged.stores || [];
                    merged.users = curBucket.users || merged.users || [];
                    merged.license = curBucket.license || merged.license;
                    merged.server_version = curBucket.server_version || 0;
                  }
                  merged.pending_ops = [];
                  merged.conflicts = [];
                  State.getDb().tenants[code] = merged;
                  State.saveDb();
                  if (!State.isDemoSandbox() && Api.isCloudMode() && Api.pushRestoredBucket) {
                    U.toast('正在将恢复的数据同步上传到云端...', 'info');
                    Api.pushRestoredBucket().then(function () {
                      U.toast('JSON 备份已恢复并成功同步至云端！（' + recCnt + ' 笔单据）', 'success');
                      renderView();
                    }).catch(function (err) {
                      U.toast('本地已恢复，但云端同步失败（已暂存待同步）：' + (err.message || ''), 'warn');
                      renderView();
                    });
                  } else {
                    U.toast('JSON 备份恢复成功！共恢复 ' + recCnt + ' 条收货记录', 'success');
                    renderView();
                  }
                }
              });
            } catch (err) {
              U.toast('恢复失败：' + err.message, 'error');
            }
          };
          reader.readAsText(f, 'UTF-8');
        };
        input.click();
      };
    }
    var bLeg = root.querySelector('#btn-admin-legacy');
    if (bLeg && JinPan.Receiving) bLeg.onclick = JinPan.Receiving.triggerLegacyImport;

    var bReset = root.querySelector('#btn-reset-demo');
    if (bReset) {
      bReset.onclick = function () {
        U.confirmAction({
          title: '确认重置演示沙盒',
          message: '将清空您在 DEMO2026 本地演示账套里的所有测试单据，恢复为初始样板数据。',
          confirmText: '确认重置',
          danger: true,
          onConfirm: function () {
            State.resetDemoTenant();
            U.toast('演示沙盒已恢复初始样板数据', 'success');
            renderView();
          }
        });
      };
    }
    var bPwa = root.querySelector('#btn-admin-pwa');
    if (bPwa) bPwa.onclick = function () { if (JinPan.App) JinPan.App.promptPwaInstall(); };
    var bOut = root.querySelector('#btn-admin-logout');
    if (bOut) bOut.onclick = function () { if (JinPan.App) JinPan.App.logout(); };
  }

  JinPan.Admin = {
    renderView: renderView,
    setSubTab: setSubTab
  };
})(window);
