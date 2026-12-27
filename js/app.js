/* ==========================================================================
   金算盘 Pro v4.0 — Commercial App Bootstrap, Auth Gate, Router & Shell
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
    receiving: '收货工作台',
    finance: '欠款与往来',
    daily: '日常记账',
    market: '国内金属行情',
    pricing: '算价公式配置',
    reports: '经营报表',
    admin: '系统设置'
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
      title: '桌面端 / 手机端安装指引',
      bodyHtml:
        '<div style="font-size:13.5px;line-height:1.8;color:#334155;">' +
          '<p style="margin-top:0;"><b>电脑端（Chrome / Edge）：</b>点击浏览器地址栏右侧「安装应用」图标，即可在桌面生成独立窗口程序图标，断网也能正常记账。</p>' +
          '<p><b>安卓手机：</b>推荐安装原生安卓安装包（APK），支持新浪国内主连行情直连、本地相册存凭证与一键微信转发。</p>' +
          '<p style="margin-bottom:0;"><b>苹果手机（Safari）：</b>点击底部分享按钮，选择「添加到主屏幕」即可全屏使用。</p>' +
        '</div>',
      footerHtml: '<button class="btn btn-primary" id="pwa-ok">知道了</button>',
      onMount: function (r) { r.querySelector('#pwa-ok').onclick = U.closeModal; }
    });
  }

  /* ---------- Commercial Legal Terms, Disclaimers & Privacy Modal ---------- */
  function openLegalModal(initialTab) {
    var tab = initialTab === 'privacy' ? 'privacy' : 'terms';
    function renderBody(active) {
      if (active === 'privacy') {
        return (
          '<div class="legal-doc">' +
            '<h4>一、数据归属与多租户隔离</h4>' +
            '<p>1. 您在金算盘 Pro 中录入的收货明细、客户档案、往来欠款、价格公式及日常收支记录，其所有权完全归属于您本人及所属企业。平台采用企业邀请码级数据隔离机制，不同企业间数据互不可见。</p>' +
            '<p>2. 现场「拍照留底」所拍摄或上传的图片经本地压缩后仅保存于您当前设备本地存储，不占用云端相册空间，也不会向任何第三方展示。</p>' +
            '<h4>二、信息收集与使用范围</h4>' +
            '<p>1. 平台仅在提供注册登录、云端同步、多端协同、套餐授权验证与客服技术支持所必需的范围内收集和存储您主动提交的企业名称、联系人称呼、联系电话及业务台账数据。</p>' +
            '<p>2. 运营方严格保护您的商业机密与客户名单，未经您的明确授权或法律法规强制要求，绝不向任何无关第三方出售、出租或泄露您的数据。</p>' +
            '<h4>三、账号安全与自主管理</h4>' +
            '<p>1. 请妥善保管您的企业邀请码、老板密码及业务员账号。如员工离职，老板可随时在「系统设置 → 员工与权限」中一键禁用其账号。</p>' +
            '<p>2. 您可随时在「经营报表」或「系统设置」中导出全量 Excel、CSV 或 JSON 数据留存备份。</p>' +
          '</div>'
        );
      }
      return (
        '<div class="legal-doc">' +
          '<h4>一、行情数据与算价公式免责声明</h4>' +
          '<p>1. 本软件展示的国内金属期货主连行情（含沪金、沪银、沪铜、沪锡、沪铝、沪镍、沪锌、沪铅、广期钯、广期铂等）源自公开市场信息源，<strong>仅作内部参考，可能因网络状况、交易所休市或第三方数据源波动存在延迟、中断或偏差</strong>。</p>' +
          '<p>2. 本软件内的参考行情、价格策略公式及试算结果<strong>不构成任何交易承诺、投资建议或正式报价依据</strong>。实际收购价格、成色品位认定与货款结算应以买卖双方当面检货并协商一致的结果为准，因依赖参考行情或公式计算产生的经营盈亏，由使用方自行承担，软件运营方不承担任何直接或间接赔偿责任。</p>' +
          '<h4>二、台账辅助性质与数据备份免责</h4>' +
          '<p>1. 本软件（含收货台账、电子库存、欠款管理、日常记账及生成的 PNG 凭证/对账单）仅作为日常内部记账与对账辅助工具，<strong>不替代国家规定的正规税务发票、法定会计凭证、书面买卖合同或行业监管备案文件</strong>。</p>' +
          '<p>2. 尽管系统提供云端同步与本地离线缓存，但因不可抗力、基础电信运营商网络故障、第三方云服务商维护/中断、设备丢失损坏或用户自行误删导致的数据延误或损失，在法律允许范围内运营方不承担连带经济赔偿责任。<strong>强烈建议老板定期使用「导出 Excel / 导出全量 JSON 备份」做好本地多份备份</strong>。</p>' +
          '<h4>三、合法合规经营承诺</h4>' +
          '<p>1. 使用方承诺其所从事的废旧物资、贵金属、有色金属或二手电子元器件回收与贸易活动完全符合国家法律法规、环保、税务及特种行业管理规定，严禁利用本软件记录、协助或掩饰任何违法违规、销赃或无证违规交易行为。</p>' +
          '<p>2. 因使用方自身经营资质、货品来源合法性、税费缴纳或与上下游客户的货款质量纠纷所引发的一切法律责任与经济纠纷，均由使用方自行承担，与软件制作及运营方无关。</p>' +
          '<h4>四、免费试用与数字激活码（卡密）售前须知</h4>' +
          '<p>1. 本软件为新注册企业提供免费试用期，请您在试用期内充分体验各项功能、确认符合业务需求后再自愿购买正式版激活码。</p>' +
          '<p>2. <strong>激活码（卡密）属于一次性数字化虚拟商品，一经输入核销并绑定企业账号即视为交付完成，除经核实存在软件核心功能无法使用且无法修复的情形外，不支持七天无理由退换或折现</strong>。</p>' +
          '<p>3. 严禁对本软件进行逆向破解、恶意攻击服务器、非法倒卖他人激活码或利用技术手段绕过授权校验，违者运营方有权依法停用其账号并保留追责权利。</p>' +
        '</div>'
      );
    }

    U.openModal({
      title: '用户服务协议、免责声明与隐私说明',
      large: true,
      bodyHtml:
        '<div class="sub-tabs" id="legal-tabs" style="margin-bottom:12px;">' +
          '<button type="button" class="sub-tab ' + (tab === 'terms' ? 'active' : '') + '" data-lt="terms">用户服务协议与免责声明</button>' +
          '<button type="button" class="sub-tab ' + (tab === 'privacy' ? 'active' : '') + '" data-lt="privacy">隐私与数据安全说明</button>' +
        '</div>' +
        '<div id="legal-content-slot">' + renderBody(tab) + '</div>',
      footerHtml: '<button type="button" class="btn btn-primary" id="legal-ok">我已阅读并知悉</button>',
      onMount: function (root) {
        root.querySelector('#legal-ok').onclick = U.closeModal;
        root.querySelectorAll('#legal-tabs .sub-tab').forEach(function (b) {
          b.onclick = function () {
            var next = b.getAttribute('data-lt');
            root.querySelectorAll('#legal-tabs .sub-tab').forEach(function (x) {
              x.classList.toggle('active', x === b);
            });
            root.querySelector('#legal-content-slot').innerHTML = renderBody(next);
          };
        });
      }
    });
  }

  /* ---------- Auth Screen (Commercial SaaS Login / Register) ---------- */
  function renderAuthScreen(activeMode) {
    var mode = activeMode || 'login';
    var authEl = document.getElementById('auth-screen');
    var shellEl = document.getElementById('app-shell');
    shellEl.classList.add('hidden');
    authEl.classList.remove('hidden');

    var cloudBadge = Api.isCloudMode()
      ? '<span class="badge badge-green">' + U.icon('cloud', 13) + ' 云端实时同步已就绪</span>'
      : '<span class="badge badge-gold">' + U.icon('zap', 13) + ' 本地离线优先模式</span>';

    var pub = State.getPlatformPublic();
    var trialDays = pub.default_trial_days || 7;
    var showDemo = pub.show_demo_entry !== false;
    var allowReg = pub.allow_public_register !== false;
    var rawWx = String(pub.contact_wechat || '').trim();
    var wxText = (!rawWx || rawWx.indexOf('请在制作者后台') !== -1) ? '咨询客服开通' : ('客服微信：' + rawWx);

    authEl.innerHTML =
      '<div class="auth-container">' +
        '<div class="auth-hero">' +
          '<div>' +
            '<div class="auth-brand-row">' +
              '<img src="./icons/icon-192.png" alt="金算盘">' +
              '<div><h1>金算盘 Pro</h1><div class="sub">通用商业收货与库存云台账 · 双端同步</div></div>' +
            '</div>' +
            '<ul class="auth-features">' +
              '<li><span class="feat-dot">' + U.icon('zap', 13) + '</span><span><b>极简工作台 · 5秒开单</b>：按斤/公斤/颗/盘/统货一口价随心记，支持现场拍照留底与高清微信凭证。</span></li>' +
              '<li><span class="feat-dot">' + U.icon('trend', 13) + '</span><span><b>10 大国内金属主连行情</b>：沪金/沪银/沪铜/沪锡/沪铝/沪镍/沪锌/沪铅/广期钯铂实时盘面与 30 日走势。</span></li>' +
              '<li><span class="feat-dot">' + U.icon('layers', 13) + '</span><span><b>一键切换专业模式</b>：按需解锁二手电子 IC/阻容分批出库、多门店员工分权防泄密与大盘算价公式。</span></li>' +
              '<li><span class="feat-dot">' + U.icon('shield', 13) + '</span><span><b>免费试用 ' + trialDays + ' 天</b>：到期历史账本永久安全可查，输入激活码立即续期，手机与电脑无缝云同步。</span></li>' +
            '</ul>' +
          '</div>' +
          (showDemo ? (
          '<div class="demo-box">' +
            '<div class="demo-box-title">' + U.icon('crown', 14) + ' 免注册 · 本地独立演示沙盒（不串台）</div>' +
            '<button type="button" class="btn btn-gold" data-demo-user="boss" style="width:100%;justify-content:space-between;padding:10px 14px;">' +
              '<span>立即体验 · 老板完整视角</span>' +
              '<span>进入工作台 →</span>' +
            '</button>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:9px;font-size:12px;color:#CBD5E1;flex-wrap:wrap;">' +
              '<span>其他角色：</span>' +
              '<div style="display:flex;gap:6px;">' +
                '<button type="button" class="dcb-pill" data-demo-user="sales1" style="background:rgba(255,255,255,0.1);color:#E2E8F0;border-color:rgba(255,255,255,0.2);">业务员 · 深圳店</button>' +
                '<button type="button" class="dcb-pill" data-demo-user="sales2" style="background:rgba(255,255,255,0.1);color:#E2E8F0;border-color:rgba(255,255,255,0.2);">业务员 · 东莞店</button>' +
              '</div>' +
            '</div>' +
          '</div>'
          ) : '') +
        '</div>' +

        '<div class="auth-form-pane">' +
          '<div class="mb-12">' + cloudBadge + '</div>' +
          '<div class="auth-tabs">' +
            '<button class="auth-tab ' + (mode === 'login' ? 'active' : '') + '" data-mode="login">账号登录</button>' +
            (allowReg ? ('<button class="auth-tab ' + (mode === 'register' ? 'active' : '') + '" data-mode="register">免费试用 ' + trialDays + ' 天</button>') : '') +
          '</div>' +

          (mode === 'login' ? (
            '<form id="login-form">' +
              '<div class="field mb-12"><label>企业号 / 账套码' + (showDemo ? '（演示码 DEMO2026）' : '') + '</label><input type="text" id="lg-code" value="' + (showDemo ? 'DEMO2026' : '') + '" placeholder="输入专属企业号" required></div>' +
              '<div class="field mb-12"><label>登录账号</label><input type="text" id="lg-user" value="' + (showDemo ? 'boss' : '') + '" placeholder="输入登录账号" required></div>' +
              '<div class="field mb-12"><label>登录密码</label><input type="password" id="lg-pwd" value="' + (showDemo ? '123456' : '') + '" placeholder="输入密码" required></div>' +
              '<button type="submit" class="btn btn-primary btn-lg" style="width:100%;">登录工作台</button>' +
              '<div class="legal-agree-hint">登录即代表您已阅读并同意 <a href="javascript:void(0)" class="act-open-terms">《用户服务协议与免责声明》</a> 及 <a href="javascript:void(0)" class="act-open-privacy">《隐私说明》</a></div>' +
            '</form>'
          ) : (
            '<form id="register-form">' +
              '<div class="field mb-12"><label>档口 / 企业名称 *</label><input type="text" id="rg-company" placeholder="如：旺达金属回收 / 鑫源电子库存" required></div>' +
              '<div class="field mb-12"><label>主营业务类型 *</label>' +
                '<select id="rg-industry">' +
                  '<option value="both" selected>通用收货（废品金属 / 统货 / 二手尾货全适用）</option>' +
                  '<option value="inventory">二手电子库存（IC芯片 / 电阻 / 电容 / 呆滞尾货）</option>' +
                  '<option value="scrap">废品与金属回收（铜铝锡铁 / 贵金属）</option>' +
                '</select>' +
              '</div>' +
              '<div class="form-grid-2 mb-12">' +
                '<div class="field"><label>自定义企业号（留空自动生成）</label><input type="text" id="rg-code" placeholder="如 XY888"></div>' +
                '<div class="field"><label>老板称呼 *</label><input type="text" id="rg-name" placeholder="如：张总" required></div>' +
              '</div>' +
              '<div class="form-grid-2 mb-12">' +
                '<div class="field"><label>登录账号 *</label><input type="text" id="rg-user" value="boss" required></div>' +
                '<div class="field"><label>登录密码 *</label><input type="password" id="rg-pwd" placeholder="至少6位" required></div>' +
              '</div>' +
              '<div class="field mb-12"><label>联系电话（印在入库凭证落款）</label><input type="text" id="rg-phone" placeholder="手机号"></div>' +
              '<label class="legal-agree-row"><input type="checkbox" id="rg-agree" required><span>我已阅读并同意 <a href="javascript:void(0)" class="act-open-terms">《用户服务协议与免责声明》</a> 及 <a href="javascript:void(0)" class="act-open-privacy">《隐私说明》</a>（含行情仅供参考、台账定期备份及卡密核销须知）</span></label>' +
              '<button type="submit" class="btn btn-gold btn-lg" style="width:100%;">创建专属账本（免费试用 ' + trialDays + ' 天）</button>' +
            '</form>'
          )) +

          '<div class="auth-footer-links">' +
            '<a href="./intro.html" target="_blank" rel="noopener">' + U.icon('globe', 13) + ' 查看产品功能介绍页</a>' +
            '<span>' + (showDemo ? '演示默认密码：123456' : U.escHtml(wxText)) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';

    authEl.querySelectorAll('.auth-tab').forEach(function (t) {
      t.onclick = function () { renderAuthScreen(t.getAttribute('data-mode')); };
    });

    authEl.querySelectorAll('[data-demo-user]').forEach(function (btn) {
      btn.onclick = function () {
        var uName = btn.getAttribute('data-demo-user');
        Api.login('DEMO2026', uName, '123456').then(function () {
          U.toast('已进入演示工作台', 'success');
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
          U.toast('登录成功，欢迎回来', 'success');
          enterMainApp();
        }).catch(function (err) { U.toast(err.message, 'error'); });
      };
    }

    authEl.querySelectorAll('.act-open-terms').forEach(function (a) {
      a.onclick = function (e) { e.preventDefault(); e.stopPropagation(); openLegalModal('terms'); };
    });
    authEl.querySelectorAll('.act-open-privacy').forEach(function (a) {
      a.onclick = function (e) { e.preventDefault(); e.stopPropagation(); openLegalModal('privacy'); };
    });

    var rgForm = authEl.querySelector('#register-form');
    if (rgForm) {
      rgForm.onsubmit = function (ev) {
        ev.preventDefault();
        var agreeBox = authEl.querySelector('#rg-agree');
        if (agreeBox && !agreeBox.checked) {
          U.toast('请先勾选同意《用户服务协议与免责声明》', 'warn');
          return;
        }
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
          U.toast('企业账本开通成功！邀请码：' + (res.code || (res.tenant && res.tenant.invite_code)), 'success');
          enterMainApp();
        }).catch(function (err) { U.toast(err.message, 'error'); });
      };
    }
  }

  /* ---------- Header, Sidebar User Card & Subtle Demo Context Bar ---------- */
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
      meta.textContent = compName + ' · ' + u.display_name + '（' + (u.role === 'boss' ? '老板' : '业务员 · ' + storeName) + '）';
    }

    // Subtle Demo Sandbox Context Bar (ONLY visible in DEMO2026; completely hidden for real customers)
    var sw = document.getElementById('demo-role-switcher');
    if (sw) {
      if (State.isDemoSandbox()) {
        sw.classList.remove('hidden');
        sw.innerHTML =
          '<div class="dcb-left">' +
            '<span class="dcb-tag">' + U.icon('shield', 12) + ' 本地演示沙盒</span>' +
            '<div class="dcb-actions">' +
              '<button type="button" class="dcb-pill ' + (u.username === 'boss' ? 'active' : '') + '" data-du="boss">老板 · 王总</button>' +
              '<button type="button" class="dcb-pill ' + (u.username === 'sales1' ? 'active' : '') + '" data-du="sales1">业务员 · 李明</button>' +
              '<button type="button" class="dcb-pill ' + (u.username === 'sales2' ? 'active' : '') + '" data-du="sales2">业务员 · 陈强</button>' +
            '</div>' +
          '</div>' +
          '<div class="dcb-actions">' +
            '<button type="button" class="dcb-link" id="btn-demo-reset">' + U.icon('refresh', 12) + ' 重置演示</button>' +
            '<button type="button" class="dcb-cta" id="btn-demo-go-reg">开通正式账本 →</button>' +
          '</div>';

        sw.querySelectorAll('[data-du]').forEach(function (b) {
          b.onclick = function () {
            var targetU = b.getAttribute('data-du');
            if (targetU === u.username) return;
            Api.login('DEMO2026', targetU, '123456').then(function () {
              U.toast('已切换演示视角：' + b.textContent, 'success');
              renderHeaderUser();
              renderCurrentTab();
            });
          };
        });
        var btnReset = sw.querySelector('#btn-demo-reset');
        if (btnReset) {
          btnReset.onclick = function () {
            State.resetDemoTenant();
            U.toast('演示沙盒已恢复初始样板数据', 'success');
            renderHeaderUser();
            renderCurrentTab();
          };
        }
        var goReg = sw.querySelector('#btn-demo-go-reg');
        if (goReg) {
          goReg.onclick = function () {
            if (Market && Market.stopPolling) Market.stopPolling();
            State.clearSession();
            renderAuthScreen('register');
          };
        }
      } else {
        sw.classList.add('hidden');
        sw.innerHTML = '';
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
    if (State.isDemoSandbox()) {
      btn.classList.add('local');
      txt.textContent = '演示沙盒';
    } else if (!Api.isCloudMode()) {
      btn.classList.add('local');
      txt.textContent = '本地模式';
    } else if (conflicts > 0) {
      btn.classList.add('conflict');
      txt.textContent = '冲突 ' + conflicts;
    } else if (pending > 0) {
      btn.classList.add('pending');
      txt.textContent = '待同步 ' + pending;
    } else if (navigator.onLine === false) {
      btn.classList.add('pending');
      txt.textContent = '离线暂存';
    } else {
      btn.classList.add('synced');
      txt.textContent = '已同步';
    }
  }

  function openMobileMoreSheet() {
    var u = State.getCurrentUser();
    var isDemo = State.getActiveTenantCode() === 'DEMO2026';
    var pro = State.isProMode();
    U.openModal({
      title: '工作台菜单与设置',
      bodyHtml:
        '<div style="display:grid;gap:10px;">' +
          '<button class="btn btn-gold btn-lg" id="mm-new-order" style="justify-content:flex-start;">' + U.icon('plus', 16) + '<span>快速开收货单</span></button>' +
          '<button class="btn btn-outline btn-lg" id="mm-new-daily" style="justify-content:flex-start;">' + U.icon('receipt', 16) + '<span>记一笔日常账</span></button>' +
          (pro ? '<button class="btn btn-outline btn-lg" id="mm-pricing" style="justify-content:flex-start;">' + U.icon('sliders', 16) + '<span>算价公式配置</span></button>' : '') +
          '<button class="btn btn-outline btn-lg" id="mm-toggle-mode" style="justify-content:flex-start;">' + U.icon('sliders', 16) + '<span>' + (pro ? '当前：专业模式（点此切极简）' : '当前：极简模式（点此切专业）') + '</span></button>' +
          '<button class="btn btn-outline btn-lg" id="mm-reports" style="justify-content:flex-start;">' + U.icon('barChart', 16) + '<span>经营报表与 Excel 导出</span></button>' +
          '<button class="btn btn-outline btn-lg" id="mm-admin" style="justify-content:flex-start;">' + U.icon('settings', 16) + '<span>门店 / 员工 / 货区 / 品牌设置</span></button>' +
          '<a href="./intro.html" target="_blank" rel="noopener" class="btn btn-outline btn-lg" style="justify-content:flex-start;">' + U.icon('globe', 16) + '<span>产品功能介绍页</span></a>' +
          '<button class="btn btn-outline btn-lg" id="mm-legal" style="justify-content:flex-start;">' + U.icon('shield', 16) + '<span>服务协议与免责声明</span></button>' +
          (isDemo ? (
            '<div style="border-top:1px solid #E6EBF2;padding-top:10px;margin-top:2px;">' +
              '<div style="font-size:12px;color:#64748B;margin-bottom:8px;font-weight:700;">演示角色切换（当前：' + U.escHtml(u.display_name) + '）</div>' +
              '<div style="display:grid;gap:6px;">' +
                '<button class="btn btn-sm ' + (u.username === 'boss' ? 'btn-primary' : 'btn-outline') + ' mm-role" data-du="boss">老板视角 · 王总（全部3门店）</button>' +
                '<button class="btn btn-sm ' + (u.username === 'sales1' ? 'btn-primary' : 'btn-outline') + ' mm-role" data-du="sales1">业务员 · 李明（深圳总店）</button>' +
                '<button class="btn btn-sm ' + (u.username === 'sales2' ? 'btn-primary' : 'btn-outline') + ' mm-role" data-du="sales2">业务员 · 陈强（东莞分店）</button>' +
                '<button class="btn btn-sm btn-outline" id="mm-reset-demo">' + U.icon('refresh', 13) + ' 重置演示沙盒数据</button>' +
              '</div>' +
            '</div>'
          ) : '') +
          '<button class="btn btn-soft-danger" id="mm-logout">' + U.icon('logout', 15) + '<span>退出登录</span></button>' +
        '</div>',
      onMount: function (root) {
        root.querySelector('#mm-new-order').onclick = function () {
          U.closeModal();
          openGlobalNewOrder();
        };
        var mmDaily = root.querySelector('#mm-new-daily');
        if (mmDaily) mmDaily.onclick = function () {
          U.closeModal();
          switchTab('daily');
          if (JinPan.Daily) JinPan.Daily.openDailyDrawer(null);
        };
        var mmPricing = root.querySelector('#mm-pricing');
        if (mmPricing) mmPricing.onclick = function () { U.closeModal(); switchTab('pricing'); };
        var mmMode = root.querySelector('#mm-toggle-mode');
        if (mmMode) mmMode.onclick = function () { U.closeModal(); toggleUiMode(); };
        root.querySelector('#mm-reports').onclick = function () { U.closeModal(); switchTab('reports'); };
        root.querySelector('#mm-admin').onclick = function () { U.closeModal(); switchTab('admin'); };
        var mmLegal = root.querySelector('#mm-legal');
        if (mmLegal) mmLegal.onclick = function () { U.closeModal(); openLegalModal('terms'); };
        root.querySelector('#mm-logout').onclick = function () { U.closeModal(); logout(); };
        var mmReset = root.querySelector('#mm-reset-demo');
        if (mmReset) mmReset.onclick = function () {
          State.resetDemoTenant();
          U.closeModal();
          U.toast('演示沙盒已恢复初始样板数据', 'success');
          renderHeaderUser();
          renderCurrentTab();
        };
        root.querySelectorAll('.mm-role').forEach(function (b) {
          b.onclick = function () {
            Api.login('DEMO2026', b.getAttribute('data-du'), '123456').then(function () {
              U.closeModal();
              U.toast('已切换演示视角', 'success');
              renderHeaderUser();
              renderCurrentTab();
            });
          };
        });
      }
    });
  }

  function openGlobalNewOrder() {
    if (_currentTab === 'daily' && JinPan.Daily && JinPan.Daily.openDailyDrawer) {
      JinPan.Daily.openDailyDrawer(null);
      return;
    }
    if (_currentTab !== 'receiving') {
      switchTab('receiving');
    }
    if (JinPan.Receiving && JinPan.Receiving.openOrderDrawer) {
      JinPan.Receiving.openOrderDrawer(null);
    }
  }

  /* ---------- Navigation Router ---------- */
  function renderCurrentTab() {
    if (_currentTab === 'receiving' && JinPan.Receiving) JinPan.Receiving.renderView();
    else if (_currentTab === 'finance' && JinPan.Finance) JinPan.Finance.renderView();
    else if (_currentTab === 'daily' && JinPan.Daily) JinPan.Daily.renderView();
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
      var isAct = bt === tab || (bt === 'more' && (tab === 'reports' || tab === 'admin' || tab === 'pricing'));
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
    btn.className = 'status-chip';
    var txt = btn.querySelector('.lic-text');
    if (lic.is_demo) {
      txt.innerHTML = U.icon('crown', 13) + ' 体验版';
    } else if (lic.suspended) {
      btn.classList.add('is-expired');
      txt.innerHTML = U.icon('shield', 13) + ' 账号已停用';
    } else if (lic.expired) {
      btn.classList.add('is-expired');
      txt.innerHTML = U.icon('key', 13) + ' 已到期 · 激活';
    } else if (lic.plan_tier === 'trial') {
      txt.innerHTML = U.icon('clock', 13) + ' 试用剩 ' + lic.days_left + ' 天';
    } else {
      btn.classList.add('is-paid');
      txt.innerHTML = U.icon('crown', 13) + ' ' + U.escHtml(lic.plan_label) + ' · ' + (lic.days_left > 3650 ? '永久' : ('剩' + lic.days_left + '天'));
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
      title: isExpiredPrompt ? '试用或套餐已到期 — 输入激活码解锁' : (lic.is_demo ? '开通专属企业账本' : '套餐授权与激活码续期'),
      bodyHtml:
        '<div class="notice-banner ' + (lic.expired ? 'notice-red' : 'notice-gold') + '">' +
          '<span>' + (lic.is_demo
            ? '<b>当前处于本地独立演示沙盒（DEMO2026）</b>：您可以随意开单、改价、删单体验，所有操作仅存本机、不串台；点击下方「免费注册 7 天试用」即可开通专属云端同步账本。'
            : lic.suspended
              ? '<b>您的企业账号已被暂停使用</b>，请联系客服处理。'
              : lic.expired
                ? '<b>您的 ' + U.escHtml(lic.plan_label) + ' 已到期</b>：历史单据与账本数据已 100% 安全保留（可随时查看），输入激活码即可立即恢复新开单与云同步。'
                : '当前套餐：<b>' + U.escHtml(lic.plan_label) + '</b> · 到期日 <b>' + U.escHtml(expStr) + '</b>（剩余 ' + lic.days_left + ' 天） · 配额：' + lic.max_stores + ' 门店 / ' + lic.max_users + ' 账号') +
          '</span>' +
        '</div>' +
        '<div style="background:#F8FAFC;border:1px solid #E6EBF2;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:13px;line-height:1.8;color:#334155;">' +
          '<div><b>当前企业邀请码：</b><code style="background:#0F1E36;color:#FDE6A4;padding:2px 8px;border-radius:5px;font-weight:700;">' + U.escHtml(code) + '</code></div>' +
          '<div><b>套餐资费：</b>' + U.escHtml(lic.pricing_notice || '个体老板版 ¥199/年 · 团队多店版 ¥580/年') + '</div>' +
          '<div><b>开通 / 续费联系：</b><b style="color:#B45309;">' + U.escHtml(wxDisplay) + '</b>' + (phDisplay ? (' &nbsp;|&nbsp; 电话：<b>' + U.escHtml(phDisplay) + '</b>') : '') + '</div>' +
        '</div>' +
        (lic.is_demo ? '' : (
          '<div class="field">' +
            '<label>输入激活码（卡密，如 JP365-XXXX-XXXX）*</label>' +
            '<input type="text" id="lic-redeem-input" placeholder="粘贴激活码，不区分大小写" style="font-family:Consolas,monospace;font-size:15px;letter-spacing:1px;text-transform:uppercase;">' +
          '</div>' +
          '<div style="font-size:11.5px;color:#64748B;margin-top:8px;line-height:1.6;">' +
            '购前须知：数字激活码一经核销绑定企业账号即视为交付完成，不支持无理由退换；请在免费试用满意后再购买。<a href="javascript:void(0)" id="lic-open-legal" style="color:#1D4ED8;font-weight:600;">查看完整免责声明</a>' +
          '</div>'
        )),
      footerHtml: lic.is_demo
        ? '<button class="btn btn-outline" id="lic-close">继续体验</button><button class="btn btn-gold" id="lic-go-reg">免费开通专属账本（试7天）</button>'
        : '<button class="btn btn-outline" id="lic-close">稍后再说</button><button class="btn btn-gold" id="lic-submit">' + U.icon('key', 14) + ' 立即激活解锁</button>',
      onMount: function (root) {
        root.querySelector('#lic-close').onclick = U.closeModal;
        var licLegal = root.querySelector('#lic-open-legal');
        if (licLegal) licLegal.onclick = function () { openLegalModal('terms'); };
        var goReg = root.querySelector('#lic-go-reg');
        if (goReg) {
          goReg.onclick = function () {
            U.closeModal();
            if (Market && Market.stopPolling) Market.stopPolling();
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
            btn.innerHTML = U.icon('key', 14) + ' 立即激活解锁';
            U.toast(err.message || '激活失败', 'error');
          });
        };
      }
    });
  }

  function applyUiMode() {
    var pro = State.isProMode();
    document.body.classList.toggle('ui-simple', !pro);
    var seg = document.getElementById('ui-mode-seg');
    if (seg) {
      seg.querySelectorAll('.seg-btn').forEach(function (b) {
        b.classList.toggle('active', (b.getAttribute('data-mode') === 'pro') === pro);
      });
    }
    if (!pro && _currentTab === 'pricing') {
      switchTab('receiving');
    }
  }

  function toggleUiMode(targetMode, silent) {
    var next = (targetMode === 'pro' || targetMode === 'simple') ? targetMode : (State.isProMode() ? 'simple' : 'pro');
    if ((next === 'pro') === State.isProMode() && !silent) return;
    State.setUiMode(next);
    applyUiMode();
    renderCurrentTab();
    if (!silent) {
      U.toast(next === 'pro'
        ? '已切换为专业模式：解锁多货区筛选、电子料号仓位与行情算价公式'
        : '已切换为极简模式：聚焦高频开单与清爽台账', 'info');
    }
  }

  function enterMainApp() {
    // Automatically migrate any old cloud-mode DEMO2026 session to isolated local sandbox
    var curSess = State.getSession();
    if (curSess && curSess.companyCode === 'DEMO2026' && curSess.mode !== 'sandbox') {
      State.resetDemoTenant();
    }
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
    if (!State.isDemoSandbox() && Api.isCloudMode()) {
      var sess = State.getSession();
      if (sess && sess.mode === 'cloud') {
        Api.syncNow(true).then(function () { updateLicenseBadge(); renderCurrentTab(); }).catch(function () {});
      }
    }
  }

  function logout() {
    if (Market && Market.stopPolling) Market.stopPolling();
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

    var btnNewSide = document.getElementById('btn-new-order-side');
    if (btnNewSide) btnNewSide.onclick = openGlobalNewOrder;
    var btnNewTop = document.getElementById('btn-new-order-top');
    if (btnNewTop) btnNewTop.onclick = openGlobalNewOrder;

    var seg = document.getElementById('ui-mode-seg');
    if (seg) {
      seg.querySelectorAll('.seg-btn').forEach(function (b) {
        b.onclick = function () { toggleUiMode(b.getAttribute('data-mode')); };
      });
    }

    var btnLogoutSide = document.getElementById('btn-logout-side');
    if (btnLogoutSide) btnLogoutSide.onclick = logout;
    var btnLegalSide = document.getElementById('btn-legal-side');
    if (btnLegalSide) btnLegalSide.onclick = function () { openLegalModal('terms'); };
    var btnPwaSide = document.getElementById('btn-pwa-install-side');
    if (btnPwaSide) btnPwaSide.onclick = promptPwaInstall;
    var btnSync = document.getElementById('sync-status-btn');
    if (btnSync) {
      btnSync.onclick = function () {
        if (State.isDemoSandbox()) {
          U.toast('演示沙盒数据仅存在本机，不影响他人；点上方「重置演示」可随时恢复初始数据', 'info');
        } else if (!Api.isCloudMode()) {
          switchTab('admin', 'sync');
          U.toast('当前为本地模式，可在此配置云同步服务器', 'info');
        } else {
          Api.syncNow(false).then(function () { renderCurrentTab(); });
        }
      };
    }
    var btnLic = document.getElementById('license-status-btn');
    if (btnLic) btnLic.onclick = function () { openLicenseModal(false); };
    var btnMobUser = document.getElementById('mobile-user-btn');
    if (btnMobUser) btnMobUser.onclick = openMobileMoreSheet;
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      var hadController = !!navigator.serviceWorker.controller;
      var reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController && !reloaded) {
          reloaded = true;
          global.location.reload();
        }
      });
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        if (reg && typeof reg.update === 'function') reg.update().catch(function () {});
      }).catch(function () {});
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
    openGlobalNewOrder: openGlobalNewOrder,
    getCurrentTab: function () { return _currentTab; },
    renderHeaderUser: renderHeaderUser,
    updateSyncBadge: updateSyncBadge,
    updateLicenseBadge: updateLicenseBadge,
    openLicenseModal: openLicenseModal,
    openLegalModal: openLegalModal,
    promptPwaInstall: promptPwaInstall,
    logout: logout
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
