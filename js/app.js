/* ==========================================================================
   金算盘 Pro — Main Application Bootstrap, Auth Gate, Router & Android Hooks
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;
  var Api = JinPan.Api;
  var Market = JinPan.Market;

  var _currentTab = 'receiving';
  var _deferredPwaPrompt = null;

  var TAB_TITLES = {
    receiving: '收货与库存台账 (废料 / 电子元器件)',
    finance: '收款与客户欠款管理',
    market: '国内 10 大金属期货主连行情',
    pricing: '价格策略与报价测算',
    reports: '经营报表与 Excel 导出',
    admin: '系统管理与云同步设置'
  };

  /* ---------- Android WebView Edge-to-Edge & Back Button Hooks ---------- */
  global.__applyInsets = function (topDp, bottomDp) {
    var rootStyle = document.documentElement.style;
    if (typeof topDp === 'number' && topDp >= 0) {
      rootStyle.setProperty('--inset-top', topDp + 'px');
    }
    if (typeof bottomDp === 'number' && bottomDp >= 0) {
      rootStyle.setProperty('--inset-bottom', bottomDp + 'px');
    }
  };

  global.__handleBack = function () {
    if (U.isModalOpen()) {
      U.closeModal();
      return true;
    }
    if (_currentTab !== 'receiving' && State.getSession()) {
      switchTab('receiving');
      return true;
    }
    return false;
  };

  /* ---------- PWA Install Handling ---------- */
  global.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    _deferredPwaPrompt = e;
    var sideBtn = document.getElementById('btn-pwa-install-side');
    if (sideBtn) sideBtn.classList.remove('hidden');
  });

  function promptPwaInstall() {
    if (_deferredPwaPrompt) {
      _deferredPwaPrompt.prompt();
      _deferredPwaPrompt.userChoice.then(function (res) {
        if (res && res.outcome === 'accepted') U.toast('正在安装金算盘 Pro 桌面端...', 'success');
        _deferredPwaPrompt = null;
      });
      return;
    }
    U.openModal({
      title: '📲 电脑端 / 手机端 PWA 安装指引',
      bodyHtml:
        '<div style="font-size:13.5px;line-height:1.75;color:#334155;">' +
          '<p><b>电脑端（Chrome / Edge 浏览器）：</b>点击浏览器地址栏最右侧的「安装应用」图标（或菜单 → 将此网站作为应用安装），即可在桌面生成独立窗口程序图标，离线照常记账！</p>' +
          '<p><b>安卓手机：</b>推荐直接安装原生 APK（内置新浪国内主连直连行情与微信凭证直发），或在 Chrome 菜单点击「添加到主屏幕」。</p>' +
          '<p><b>苹果 iPhone (Safari)：</b>点击底部分享按钮 →「添加到主屏幕」即可全屏使用。</p>' +
        '</div>',
      footerHtml: '<button class="btn btn-primary" id="pwa-ok">知道了</button>',
      onMount: function (r) { r.querySelector('#pwa-ok').onclick = U.closeModal; }
    });
  }

  /* ---------- Auth Screen (Login / Register / 1-Click Demo Roles) ---------- */
  function renderAuthScreen(activeMode) {
    var mode = activeMode || 'login';
    var authEl = document.getElementById('auth-screen');
    var shellEl = document.getElementById('app-shell');
    shellEl.classList.add('hidden');
    authEl.classList.remove('hidden');

    var cloudBadge = Api.isCloudMode()
      ? '<span class="badge badge-green">☁️ 已连接 Supabase 云端实时同步（多端互通）</span>'
      : '<span class="badge badge-gold">⚡ 离线本地优先模式（联网自动恢复云同步）</span>';

    var pub = State.getPlatformPublic();
    var trialDays = pub.default_trial_days || 7;
    var showDemo = pub.show_demo_entry !== false;
    var allowReg = pub.allow_public_register !== false;

    authEl.innerHTML =
      '<div class="auth-container">' +
        '<div class="auth-hero">' +
          '<div>' +
            '<div class="auth-brand-row">' +
              '<img src="./icons/icon-192.png" alt="金算盘">' +
              '<div><h1>金算盘 · 通用收货与库存云台账 Pro</h1><div class="sub">废品金属 · 二手电子库存 · 统货打包 — 极简/专业双模式</div></div>' +
            '</div>' +
            '<ul class="auth-features">' +
              '<li><span class="feat-dot">⚡</span><span><b>默认极简模式 · 5秒记一笔</b>：支持按斤/公斤/克/吨/颗/盘/<b>统货一口价</b>，一键全付/定金/挂账，手机就能开单！</span></li>' +
              '<li><span class="feat-dot">📈</span><span><b>10 大国内金属主连行情</b>：沪金/沪银/沪铜/沪锡/沪铝/沪镍/沪锌/沪铅/广期钯铂实时盘面与 30 日走势随时看</span></li>' +
              '<li><span class="feat-dot">🔧</span><span><b>一键切换专业模式</b>：按需解锁电子IC/电阻料号仓位与分批出库、多门店业务员防泄密分权、大盘自动算价公式</span></li>' +
              '<li><span class="feat-dot">🔑</span><span><b>新客免费试用 ' + trialDays + ' 天</b>：到期旧账永久保留可查，输入激活码秒解锁，电脑网页与安卓 App 实时云同步</span></li>' +
            '</ul>' +
          '</div>' +
          (showDemo ? (
          '<div class="demo-box">' +
            '<div class="demo-box-title">🚀 3秒免注册一键切换演示体验（租户 DEMO2026）</div>' +
            '<div class="demo-btn-list">' +
              '<button type="button" class="demo-launch-btn" data-demo-user="boss">' +
                '<div><div class="role-name">👑 老板视角 · 王总 (boss)</div><div class="role-desc">废料+电子库存双场景 · 全部3门店 · 底价策略可配 · Excel全量导出</div></div>' +
                '<span class="badge badge-gold">立即进入 →</span>' +
              '</button>' +
              '<button type="button" class="demo-launch-btn" data-demo-user="sales1">' +
                '<div><div class="role-name">🧑‍💼 业务员视角 · 李明 (sales1 · 深圳总店)</div><div class="role-desc">仅看本人单据 · 底价系数保密隐藏 · 禁止删单/全量导出</div></div>' +
                '<span class="badge badge-blue">立即进入 →</span>' +
              '</button>' +
              '<button type="button" class="demo-launch-btn" data-demo-user="sales2">' +
                '<div><div class="role-name">🧑‍💼 业务员视角 · 陈强 (sales2 · 东莞分店)</div><div class="role-desc">跨门店严格隔离 · 仅看东莞长安店本人经手单据</div></div>' +
                '<span class="badge badge-blue">立即进入 →</span>' +
              '</button>' +
            '</div>' +
          '</div>'
          ) : '') +
        '</div>' +

        '<div class="auth-form-pane">' +
          '<div class="mb-12">' + cloudBadge + '</div>' +
          '<div class="auth-tabs">' +
            '<button class="auth-tab ' + (mode === 'login' ? 'active' : '') + '" data-mode="login">账号密码登录</button>' +
            (allowReg ? ('<button class="auth-tab ' + (mode === 'register' ? 'active' : '') + '" data-mode="register">免费注册 (试' + trialDays + '天)</button>') : '') +
          '</div>' +

          (mode === 'login' ? (
            '<form id="login-form">' +
              '<div class="field mb-12"><label>企业邀请码' + (showDemo ? ' (演示填 DEMO2026)' : '') + '</label><input type="text" id="lg-code" value="' + (showDemo ? 'DEMO2026' : '') + '" required></div>' +
              '<div class="field mb-12"><label>登录账号</label><input type="text" id="lg-user" value="' + (showDemo ? 'boss' : '') + '" placeholder="输入登录账号" required></div>' +
              '<div class="field mb-12"><label>密码</label><input type="password" id="lg-pwd" value="' + (showDemo ? '123456' : '') + '" placeholder="输入密码" required></div>' +
              '<button type="submit" class="btn btn-gold btn-lg" style="width:100%;">登录进入工作台</button>' +
            '</form>'
          ) : (
            '<form id="register-form">' +
              '<div class="field mb-12"><label>企业 / 档口名称 *</label><input type="text" id="rg-company" placeholder="如：旺达废品回收站 / 鑫源电子库存" required></div>' +
              '<div class="field mb-12"><label>主营方向 *</label>' +
                '<select id="rg-industry">' +
                  '<option value="both" selected>📦 通用收货（铜铝锡废品 / 金属 / 二手尾货全适用）</option>' +
                  '<option value="inventory">🧩 二手电子库存专营（IC芯片 / 电阻 / 电容 / 尾货）</option>' +
                  '<option value="scrap">🔩 金属废料专营（金银铜铝锡废料）</option>' +
                '</select>' +
              '</div>' +
              '<div class="form-grid-2 mb-12">' +
                '<div class="field"><label>自定义企业邀请码</label><input type="text" id="rg-code" placeholder="留空自动生成，如 XY888"></div>' +
                '<div class="field"><label>老板称呼 *</label><input type="text" id="rg-name" placeholder="如：张总" required></div>' +
              '</div>' +
              '<div class="form-grid-2 mb-12">' +
                '<div class="field"><label>老板登录账号 *</label><input type="text" id="rg-user" value="boss" required></div>' +
                '<div class="field"><label>登录密码 *</label><input type="password" id="rg-pwd" placeholder="至少6位" required></div>' +
              '</div>' +
              '<div class="field mb-12"><label>联系电话（印在入库凭证落款）</label><input type="text" id="rg-phone" placeholder="手机号"></div>' +
              '<button type="submit" class="btn btn-gold btn-lg" style="width:100%;">立即开通（免费试用 ' + trialDays + ' 天）</button>' +
            '</form>'
          )) +

          '<div class="auth-footer-links">' +
            '<a href="./intro.html" target="_blank" rel="noopener">🌐 查看同行产品介绍页</a>' +
            '<span>' + (showDemo ? '演示密码：123456' : ('客服微信：' + U.escHtml(pub.contact_wechat || '请咨询客服'))) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';

    authEl.querySelectorAll('.auth-tab').forEach(function (t) {
      t.onclick = function () { renderAuthScreen(t.getAttribute('data-mode')); };
    });

    authEl.querySelectorAll('.demo-launch-btn').forEach(function (btn) {
      btn.onclick = function () {
        var uName = btn.getAttribute('data-demo-user');
        Api.login('DEMO2026', uName, '123456').then(function () {
          U.toast('已切换演示身份进入工作台！', 'success');
          enterMainApp();
        }).catch(function (err) { U.toast(err.message, 'error'); });
      };
    });

    var lgForm = authEl.querySelector('#login-form');
    if (lgForm) {
      lgForm.onsubmit = function (ev) {
        ev.preventDefault();
        Api.login(
          authEl.querySelector('#lg-code').value,
          authEl.querySelector('#lg-user').value,
          authEl.querySelector('#lg-pwd').value
        ).then(function () {
          U.toast('登录成功，欢迎回来！', 'success');
          enterMainApp();
        }).catch(function (err) { U.toast(err.message, 'error'); });
      };
    }

    var rgForm = authEl.querySelector('#register-form');
    if (rgForm) {
      rgForm.onsubmit = function (ev) {
        ev.preventDefault();
        var pwd = authEl.querySelector('#rg-pwd').value;
        if (pwd.length < 4) { U.toast('密码至少4位', 'warn'); return; }
        Api.register({
          company_name: authEl.querySelector('#rg-company').value.trim(),
          invite_code: authEl.querySelector('#rg-code').value.trim(),
          display_name: authEl.querySelector('#rg-name').value.trim(),
          username: authEl.querySelector('#rg-user').value.trim(),
          password: pwd,
          phone: authEl.querySelector('#rg-phone').value.trim(),
          industry_mode: authEl.querySelector('#rg-industry') ? authEl.querySelector('#rg-industry').value : 'both'
        }).then(function (res) {
          U.toast('企业账套创建成功！您的企业邀请码为：' + (res.code || (res.tenant && res.tenant.invite_code)), 'success');
          enterMainApp();
        }).catch(function (err) { U.toast(err.message, 'error'); });
      };
    }
  }

  /* ---------- Header, Sidebar User Card & Sync Badge ---------- */
  function renderHeaderUser() {
    var u = State.getCurrentUser();
    var bucket = State.getTenantBucket();
    if (!u || !bucket) return;
    var storeMap = State.getStoreMap();
    var storeName = (storeMap[u.store_id] && storeMap[u.store_id].name) || '全部门店';
    var compName = (bucket.tenant && bucket.tenant.company_name) || '金算盘 Pro';

    var sideComp = document.getElementById('sidebar-company-name');
    if (sideComp) sideComp.textContent = compName;

    var userCard = document.getElementById('sidebar-user-card');
    if (userCard) {
      userCard.innerHTML =
        '<div class="user-card-name">' +
          '<span>' + U.escHtml(u.display_name) + '</span>' +
          '<span class="badge ' + (u.role === 'boss' ? 'badge-gold' : 'badge-blue') + '">' + (u.role === 'boss' ? '老板' : '业务员') + '</span>' +
        '</div>' +
        '<div class="user-card-meta">' + U.escHtml(storeName) + ' · ' + U.escHtml(State.getActiveTenantCode()) + '</div>';
    }

    var meta = document.getElementById('topbar-tenant-meta');
    if (meta) {
      meta.textContent = compName + ' · ' + u.display_name + '(' + (u.role === 'boss' ? '老板' : '业务员·' + storeName) + ')';
    }

    // Demo Role Quick Switcher in Topbar (only for DEMO2026)
    var sw = document.getElementById('demo-role-switcher');
    if (sw) {
      if (State.getActiveTenantCode() === 'DEMO2026') {
        sw.classList.remove('hidden');
        sw.innerHTML =
          '<button class="demo-role-btn ' + (u.username === 'boss' ? 'active' : '') + '" data-du="boss">👑 王总(老板)</button>' +
          '<button class="demo-role-btn ' + (u.username === 'sales1' ? 'active' : '') + '" data-du="sales1">🧑‍💼 李明(深圳)</button>' +
          '<button class="demo-role-btn ' + (u.username === 'sales2' ? 'active' : '') + '" data-du="sales2">🧑‍💼 陈强(东莞)</button>';
        sw.querySelectorAll('.demo-role-btn').forEach(function (b) {
          b.onclick = function () {
            var targetU = b.getAttribute('data-du');
            if (targetU === u.username) return;
            Api.login('DEMO2026', targetU, '123456').then(function () {
              U.toast('已切换体验视角：' + b.textContent, 'success');
              renderHeaderUser();
              renderCurrentTab();
            });
          };
        });
      } else {
        sw.classList.add('hidden');
      }
    }
  }

  function updateSyncBadge() {
    var btn = document.getElementById('sync-status-btn');
    if (!btn) return;
    var bucket = State.getTenantBucket();
    var pending = bucket && bucket.pending_ops ? bucket.pending_ops.length : 0;
    var conflicts = bucket && bucket.conflicts ? bucket.conflicts.length : 0;

    btn.className = 'sync-pill';
    var txt = btn.querySelector('.sync-text');
    if (!Api.isCloudMode()) {
      btn.classList.add('local');
      txt.textContent = '本地优先';
    } else if (conflicts > 0) {
      btn.classList.add('conflict');
      txt.textContent = '冲突 ' + conflicts + ' 条';
    } else if (pending > 0) {
      btn.classList.add('pending');
      txt.textContent = '待同步 ' + pending + ' 条';
    } else if (navigator.onLine === false) {
      btn.classList.add('pending');
      txt.textContent = '离线暂存';
    } else {
      btn.classList.add('synced');
      txt.textContent = '云端已同步';
    }
  }

  function openMobileMoreSheet() {
    var u = State.getCurrentUser();
    var isDemo = State.getActiveTenantCode() === 'DEMO2026';
    U.openModal({
      title: '📊 模式切换、报表与系统设置',
      bodyHtml:
        '<div style="display:grid;gap:10px;">' +
          '<button class="btn ' + (State.isProMode() ? 'btn-gold' : 'btn-info') + ' btn-lg" id="mm-toggle-mode" style="justify-content:flex-start;">' + (State.isProMode() ? '⚡ 切换为【极简模式】（5秒开单更清爽）' : '🔧 切换为【专业模式】（解锁多货区/电子料号/算价公式）') + '</button>' +
          '<button class="btn btn-primary btn-lg" id="mm-reports" style="justify-content:flex-start;">📊 经营报表与 Excel 导出</button>' +
          '<button class="btn btn-outline btn-lg" id="mm-admin" style="justify-content:flex-start;">⚙️ 门店 / 员工 / 货区 / 品牌抬头设置</button>' +
          '<a href="./intro.html" target="_blank" rel="noopener" class="btn btn-soft-gold btn-lg" style="justify-content:flex-start;">🌐 查看产品功能介绍页</a>' +
          (isDemo ? (
            '<div style="border-top:1px solid #E2E8F0;padding-top:10px;margin-top:4px;">' +
              '<div style="font-size:12px;color:#64748B;margin-bottom:8px;font-weight:700;">🚀 演示视角一键切换（当前：' + U.escHtml(u.display_name) + '）</div>' +
              '<div style="display:grid;gap:6px;">' +
                '<button class="btn btn-sm ' + (u.username === 'boss' ? 'btn-gold' : 'btn-outline') + ' mm-role" data-du="boss">👑 老板视角 · 王总 (全部3门店)</button>' +
                '<button class="btn btn-sm ' + (u.username === 'sales1' ? 'btn-gold' : 'btn-outline') + ' mm-role" data-du="sales1">🧑‍💼 业务员 · 李明 (深圳总店)</button>' +
                '<button class="btn btn-sm ' + (u.username === 'sales2' ? 'btn-gold' : 'btn-outline') + ' mm-role" data-du="sales2">🧑‍💼 业务员 · 陈强 (东莞分店)</button>' +
              '</div>' +
            '</div>'
          ) : '') +
          '<button class="btn btn-soft-danger" id="mm-logout">退出登录</button>' +
        '</div>',
      onMount: function (root) {
        var mmMode = root.querySelector('#mm-toggle-mode');
        if (mmMode) mmMode.onclick = function () { U.closeModal(); toggleUiMode(); };
        root.querySelector('#mm-reports').onclick = function () { U.closeModal(); switchTab('reports'); };
        root.querySelector('#mm-admin').onclick = function () { U.closeModal(); switchTab('admin'); };
        root.querySelector('#mm-logout').onclick = function () { U.closeModal(); logout(); };
        root.querySelectorAll('.mm-role').forEach(function (b) {
          b.onclick = function () {
            Api.login('DEMO2026', b.getAttribute('data-du'), '123456').then(function () {
              U.closeModal();
              U.toast('已切换演示身份', 'success');
              renderHeaderUser();
              renderCurrentTab();
            });
          };
        });
      }
    });
  }

  /* ---------- Navigation Router ---------- */
  function renderCurrentTab() {
    if (_currentTab === 'receiving' && JinPan.Receiving) JinPan.Receiving.renderView();
    else if (_currentTab === 'finance' && JinPan.Finance) JinPan.Finance.renderView();
    else if (_currentTab === 'market' && JinPan.Market) JinPan.Market.renderView();
    else if (_currentTab === 'pricing' && JinPan.Pricing) JinPan.Pricing.renderView();
    else if (_currentTab === 'reports' && JinPan.Reports) JinPan.Reports.renderView();
    else if (_currentTab === 'admin' && JinPan.Admin) JinPan.Admin.renderView();
  }

  function switchTab(tab, subTab) {
    if (tab === 'more') {
      openMobileMoreSheet();
      return;
    }
    _currentTab = tab;
    if (tab === 'admin' && subTab && JinPan.Admin) {
      JinPan.Admin.setSubTab(subTab);
    }

    document.querySelectorAll('.view-section').forEach(function (sec) {
      sec.classList.toggle('hidden', sec.id !== 'view-' + tab);
      sec.classList.toggle('active', sec.id === 'view-' + tab);
    });
    document.querySelectorAll('#sidebar-nav .nav-item').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('#mobile-tabbar .tabbar-item').forEach(function (btn) {
      var bt = btn.getAttribute('data-tab');
      var isAct = bt === tab || (bt === 'more' && (tab === 'reports' || tab === 'admin'));
      btn.classList.toggle('active', isAct);
    });
    var titleEl = document.getElementById('topbar-page-title');
    if (titleEl) titleEl.textContent = TAB_TITLES[tab] || '金算盘 Pro';

    renderCurrentTab();
    global.scrollTo({ top: 0 });
  }

  function updateLicenseBadge() {
    var btn = document.getElementById('license-status-btn');
    if (!btn) return;
    var lic = State.getLicense();
    if (!lic) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    btn.className = 'sync-pill';
    var txt = btn.querySelector('.lic-text');
    if (lic.is_demo) {
      btn.classList.add('local');
      txt.textContent = '🎁 演示版 · 开通正式版';
    } else if (lic.suspended) {
      btn.classList.add('conflict');
      txt.textContent = '🔒 账号已停用 · 联系客服';
    } else if (lic.expired) {
      btn.classList.add('conflict');
      txt.textContent = '🔒 已到期 · 输入激活码';
    } else if (lic.plan_tier === 'trial') {
      btn.classList.add('pending');
      txt.textContent = '⏳ 试用剩 ' + lic.days_left + ' 天 · 激活';
    } else {
      btn.classList.add('synced');
      txt.textContent = '💎 ' + lic.plan_label + ' · 剩' + (lic.days_left > 3650 ? '永久' : (lic.days_left + '天'));
    }
  }

  function openLicenseModal(isExpiredPrompt) {
    var lic = State.getLicense();
    var code = State.getActiveTenantCode();
    var expStr = (lic.expires_at || '').slice(0, 10) || '—';
    var rawWx = String(lic.contact_wechat || '').trim();
    var wxDisplay = (!rawWx || rawWx.indexOf('请在制作者后台') !== -1) ? '请联系软件提供方获取专属激活码' : rawWx;
    var rawPh = String(lic.contact_phone || '').trim();
    var phDisplay = (!rawPh || rawPh.indexOf('请在制作者后台') !== -1) ? '' : rawPh;
    U.openModal({
      title: isExpiredPrompt ? '🔒 试用 / 套餐已到期 — 请输入激活码解锁' : (lic.is_demo ? '💎 开通专属企业账本 / 正式版资费' : '💎 套餐授权与激活码续期'),
      bodyHtml:
        '<div class="notice-banner ' + (lic.expired ? 'notice-red' : 'notice-gold') + '">' +
          '<span>' + (lic.is_demo
            ? '<b>当前处于公共演示环境 (DEMO2026)</b>：点击下方「免费注册 7 天试用」即可拥有独立的私有企业账本与云同步，满意后再输入激活码升级正式版！'
            : lic.suspended
              ? '<b>您的企业账号已被平台暂停使用</b>，请联系软件客服处理。'
              : lic.expired
                ? '<b>您的 ' + U.escHtml(lic.plan_label) + ' 已到期</b>：历史收货单与账本数据已 100% 安全保留（可继续查看），输入激活码即可 1 秒解锁新开单与云同步！'
                : '当前套餐：<b>' + U.escHtml(lic.plan_label) + '</b> · 到期日 <b>' + U.escHtml(expStr) + '</b>（剩余 ' + lic.days_left + ' 天） · 配额：' + lic.max_stores + ' 门店 / ' + lic.max_users + ' 账号') +
          '</span>' +
        '</div>' +
        '<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:13px;line-height:1.75;color:#334155;">' +
          '<div><b>当前企业邀请码：</b><code style="background:#0F1E36;color:#FDE6A4;padding:2px 8px;border-radius:4px;font-weight:700;">' + U.escHtml(code) + '</code></div>' +
          '<div><b>套餐说明：</b>' + U.escHtml(lic.pricing_notice || '个体老板版 ¥199/年 · 团队多店版 ¥580/年') + '</div>' +
          '<div><b>开通 / 续费联系：</b><b style="color:#B45309;">' + U.escHtml(wxDisplay) + '</b>' + (phDisplay ? (' &nbsp;|&nbsp; 电话：<b>' + U.escHtml(phDisplay) + '</b>') : '') + '</div>' +
        '</div>' +
        (lic.is_demo ? '' : (
          '<div class="field">' +
            '<label>输入激活码（卡密，如 JP-TEAM-365D-XXXX-XXXX）*</label>' +
            '<input type="text" id="lic-redeem-input" placeholder="粘贴激活码，不区分大小写" style="font-family:Consolas,monospace;font-size:15px;letter-spacing:1px;text-transform:uppercase;">' +
          '</div>'
        )),
      footerHtml: lic.is_demo
        ? '<button class="btn btn-outline" id="lic-close">继续体验演示</button><button class="btn btn-gold" id="lic-go-reg">🚀 免费注册专属企业 (7天试用)</button>'
        : '<button class="btn btn-outline" id="lic-close">稍后再说</button><button class="btn btn-gold" id="lic-submit">🔑 立即激活解锁</button>',
      onMount: function (root) {
        root.querySelector('#lic-close').onclick = U.closeModal;
        var goReg = root.querySelector('#lic-go-reg');
        if (goReg) {
          goReg.onclick = function () {
            U.closeModal();
            Market.stopPolling();
            State.clearSession();
            renderAuthScreen('register');
          };
          return;
        }
        root.querySelector('#lic-submit').onclick = function () {
          var inp = root.querySelector('#lic-redeem-input');
          var val = (inp.value || '').trim();
          if (!val) { U.toast('请先粘贴激活码', 'warn'); return; }
          var btn = root.querySelector('#lic-submit');
          btn.disabled = true;
          btn.textContent = '验证激活中...';
          Api.redeemActivationCode(val).then(function (res) {
            U.closeModal();
            U.toast(res.message || '激活成功！', 'success');
            updateLicenseBadge();
            renderCurrentTab();
          }).catch(function (err) {
            btn.disabled = false;
            btn.textContent = '🔑 立即激活解锁';
            U.toast(err.message || '激活失败', 'error');
          });
        };
      }
    });
  }

  function applyUiMode() {
    var pro = State.isProMode();
    document.body.classList.toggle('ui-simple', !pro);
    var btn = document.getElementById('ui-mode-btn');
    if (btn) {
      btn.className = 'mode-pill ' + (pro ? 'mode-pro' : 'mode-simple');
      var txt = btn.querySelector('.mode-text');
      if (txt) txt.textContent = pro ? '🔧 专业模式 · 切极简' : '⚡ 极简模式 · 切专业';
    }
    if (!pro && _currentTab === 'pricing') {
      switchTab('receiving');
    }
  }

  function toggleUiMode(targetMode, silent) {
    var next = (targetMode === 'pro' || targetMode === 'simple') ? targetMode : (State.isProMode() ? 'simple' : 'pro');
    State.setUiMode(next);
    applyUiMode();
    renderCurrentTab();
    if (!silent) {
      U.toast(next === 'pro'
        ? '已切换为【专业模式】：解锁多货区、电子料号仓位与行情算价公式'
        : '已切换为【极简模式】：5秒极速开单，界面清爽好用！', 'info');
    }
  }

  function enterMainApp() {
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    applyUiMode();
    renderHeaderUser();
    updateSyncBadge();
    updateLicenseBadge();
    Market.fetchQuotes(false);
    Market.startPolling();
    switchTab('receiving');
    if (State.isLicenseLocked()) {
      setTimeout(function () { openLicenseModal(true); }, 350);
    }
    if (Api.isCloudMode()) {
      var sess = State.getSession();
      if (sess && sess.mode === 'cloud') {
        Api.syncNow(true).then(function () { updateLicenseBadge(); renderCurrentTab(); }).catch(function () {});
      }
    }
  }

  function logout() {
    State.clearSession();
    renderAuthScreen('login');
  }

  function bindGlobalShellEvents() {
    document.querySelectorAll('#sidebar-nav .nav-item').forEach(function (btn) {
      btn.onclick = function () { switchTab(btn.getAttribute('data-tab')); };
    });
    document.querySelectorAll('#mobile-tabbar .tabbar-item').forEach(function (btn) {
      btn.onclick = function () { switchTab(btn.getAttribute('data-tab')); };
    });

    var btnLogoutSide = document.getElementById('btn-logout-side');
    if (btnLogoutSide) btnLogoutSide.onclick = logout;
    var btnPwaSide = document.getElementById('btn-pwa-install-side');
    if (btnPwaSide) btnPwaSide.onclick = promptPwaInstall;
    var btnSync = document.getElementById('sync-status-btn');
    if (btnSync) {
      btnSync.onclick = function () {
        if (!Api.isCloudMode()) {
          switchTab('admin', 'sync');
          U.toast('当前为本地优先模式，可在此配置云端同步服务器', 'info');
        } else {
          Api.syncNow(false).then(function () { renderCurrentTab(); });
        }
      };
    }
    var btnMode = document.getElementById('ui-mode-btn');
    if (btnMode) btnMode.onclick = function () { toggleUiMode(); };
    var btnLic = document.getElementById('license-status-btn');
    if (btnLic) btnLic.onclick = function () { openLicenseModal(false); };
    var btnMobUser = document.getElementById('mobile-user-btn');
    if (btnMobUser) btnMobUser.onclick = openMobileMoreSheet;
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  function init() {
    bindGlobalShellEvents();
    registerServiceWorker();

    Promise.all([
      Api.detectCloudServer().catch(function () {}),
      Api.fetchPlatformPublic().catch(function () {})
    ]).then(function () {
      var sess = State.getSession();
      if (sess && State.getCurrentUser()) {
        enterMainApp();
      } else {
        renderAuthScreen('login');
      }
    });
  }

  JinPan.App = {
    init: init,
    switchTab: switchTab,
    toggleUiMode: toggleUiMode,
    applyUiMode: applyUiMode,
    getCurrentTab: function () { return _currentTab; },
    renderHeaderUser: renderHeaderUser,
    updateSyncBadge: updateSyncBadge,
    updateLicenseBadge: updateLicenseBadge,
    openLicenseModal: openLicenseModal,
    promptPwaInstall: promptPwaInstall,
    logout: logout
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
