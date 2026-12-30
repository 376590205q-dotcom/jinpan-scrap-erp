/* ==========================================================================
   金算盘 Pro v5.3.0 — Commercial App Bootstrap, Auth Gate, Router & Shell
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
  var _cloudSyncTimer = null;
  var _cloudSyncListenersBound = false;
  var _lastBgSyncMs = 0;
  var _dismissedApkVer = '';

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

  /* ---------- Commercial Legal Terms, Disclaimers & Privacy Modal (PRC Law Hardened) ---------- */
  function openLegalModal(initialTab) {
    var tab = initialTab === 'privacy' ? 'privacy' : 'terms';
    function renderBody(active) {
      if (active === 'privacy') {
        return (
          '<div class="legal-doc">' +
            '<div class="legal-version-bar"><span>版本：v2026.12</span><span>生效日期：2026 年 12 月 27 日</span></div>' +
            '<div class="legal-highlight-box">' +
              '<b>隐私与数据安全核心摘要：</b>本软件坚持最小必要原则，<b>绝不接入任何广告 SDK 或行为追踪统计</b>，<b>绝不索取通讯录、定位、通话记录、短信、麦克风等无关权限</b>；您对账本数据拥有完整所有权，可随时一键导出全部数据，亦可申请注销账号并在 <b>15 个工作日内</b>彻底清除云端数据。' +
            '</div>' +
            '<h4>一、数据归属、同步说明与敏感信息禁录</h4>' +
            '<p>1. 您在金算盘 Pro 中录入的收货明细、客户档案、往来欠款、价格公式及日常收支记录，其完整所有权归属于您本人及所属企业。<strong>账本存在你的手机里。换机或电脑一起用时，会加密传到云数据库，只为同步。照片不上传。可以随时导出，也可以联系客服微信 xww_199 或 QQ 客服 3047736605 在 15 个工作日内删掉。</strong></p>' +
            '<p>2. 不同企业账套之间按企业号逻辑隔离，数据互不可见。</p>' +
            '<p>3. <strong>敏感信息禁录提醒：</strong>本软件仅用于日常经营收货与记账，<strong>请勿在客户名称、备注或任何输入框内录入身份证号、银行卡密码、支付密码、生物特征或国家秘密/涉密文件</strong>；如用户自行违规录入导致的相关风险，由用户自行承担。</p>' +
            '<h4>二、最小必要信息收集与零广告声明</h4>' +
            '<p>1. 我们仅在提供账号注册登录、多端云同步、套餐授权校验及技术支持所必需的范围内，收集您主动填写的企业/档口名称、联系人称呼、联系电话及您自行录入的业务台账数据。</p>' +
            '<p>2. <strong>郑重承诺：本软件不接入任何商业广告 SDK、大数据杀熟或跨应用行为追踪，未经您的明确授权或法律法规及司法行政机关依法强制要求，绝不向任何无关第三方出售、出租、共享或泄露您的客户名单与经营数据。</strong></p>' +
            '<h4>三、设备权限最小化清单</h4>' +
            '<p>1. 本软件在网页端与安卓端仅在您<strong>主动触发</strong>对应操作时申请必要权限：点击「拍照留底」时调用相机/相册权限；点击「保存收货凭证 / 导出 Excel」时调用本地文件存储/分享能力。</p>' +
            '<p>2. <strong>本软件绝不申请、不采集</strong>您的地理位置（GPS）、手机通讯录、短信内容、通话记录、麦克风录音及后台静默自启动权限。</p>' +
            '<h4>四、数据自主导出、账号注销与彻底删除权</h4>' +
            '<p>1. 您可随时在「经营报表」「日常记账」或「系统设置」中自主导出全部 Excel、CSV 及 JSON 离线备份文件。</p>' +
            '<p>2. <strong>账号注销权：</strong>您有权随时通过官方客服微信 <strong>xww_199</strong> 或 QQ 客服 <strong>3047736605</strong> 联系运营方，申请注销您的企业账套并彻底删除云端全部历史数据。运营方将在核验身份后的 <strong>15 个工作日内</strong>完成账号注销及云端数据不可逆清除（法律法规另有留存要求的除外）。<strong>注销前请务必先自行导出备份，清除后数据无法找回。</strong></p>' +
            '<h4>五、账号安全与员工离职权限管控</h4>' +
            '<p>1. 请妥善保管您的企业号、老板密码及业务员账号。如员工离职或岗位变动，老板应及时在「系统设置 → 员工与权限」中一键禁用其账号，防止内部泄密。</p>' +
            '<h4>六、隐私咨询、注销与投诉渠道</h4>' +
            '<p>如您对本指引有任何疑问、意见，或需行使数据查询、更正、注销删除权利，请联系官方客服：<strong>微信 xww_199 / QQ客服 3047736605</strong>，我们将及时核实处理。</p>' +
          '</div>'
        );
      }
      return (
        '<div class="legal-doc">' +
          '<div class="legal-version-bar"><span>版本：v2026.12 商用加固版</span><span>生效日期：2026 年 12 月 29 日</span></div>' +
          '<div class="legal-highlight-box">' +
            '<b>重要条款显著提示（请务必加粗阅读）：</b>' +
            '① 本软件为<b>商业生产经营辅助工具（B2B）</b>，仅限年满 18 周岁完全民事行为能力人使用；' +
            '② 24h 国际折算、上金所现货、期货行情与自设点差/公式<b>仅供内部参考</b>，实际买卖盈亏由使用方自负；' +
            '③ 本软件按“现状”提供，<b>请定期导出备份</b>，因清理手机缓存、卸载未备份或设备损坏致本地数据/照片丢失的由使用方自担；' +
            '④ <b>责任上限：</b>运营方累计赔偿总额<b>不超过争议前 12 个月内实付软件服务费</b>（免费试用用户上限 ¥0），不承担间接经营损失；' +
            '⑤ <b>停服保障：</b>如未来停服将<b>提前至少 30 日公告</b>，保障免费导出，未到期付费用户按剩余天数退费；' +
            '⑥ 激活码核销即交付完成，<b>不支持七天无理由退换</b>；著作权归制作者本人所有，严禁转租、破解或倒卖；' +
            '⑦ 争议由<b>软件运营方所在地人民法院</b>管辖；在法律允许范围内，本协议及功能规则的说明与修订权归制作者及运营方所有。' +
          '</div>' +

          '<h4>一、软件性质与适用对象（商事经营工具声明）</h4>' +
          '<p>1. 「金算盘 Pro」（以下简称“本软件”）是一款面向企业、个体工商户及回收/库存贸易从业者的<strong>商业生产经营与内部记账辅助工具（B2B）</strong>，不面向未成年人及纯个人消费金融场景。您注册或使用本软件，即确认您已年满 <strong>18 周岁</strong>、具备完全民事行为能力，且系基于商业经营管理需要使用本软件。</p>' +
          '<p>2. 本软件仅为纯记录型效率工具，<strong>不提供任何资金代收、资金托管、支付结算、撮合交易或担保服务</strong>；一切货款往来均由买卖双方线下或通过各自合法支付渠道自行完成。</p>' +

          '<h4>二、行情数据（含 24h 国际折算 / 现货 / 期货）与算价公式免责声明</h4>' +
          '<p>1. 本软件展示的国内金属期货主连（沪金、沪银、沪铜、沪锡、沪铝、沪镍、沪锌、沪铅、广期钯、广期铂）、上金所现货及 <strong>24 小时国际贵金属折算人民币参考价</strong>，均源自公开市场数据并结合公开汇率按通用公式换算，<strong>仅作内部参考，可能因网络状况、汇率波动、国内增值税率差异（如铂钯内外盘税差）、交易所休市或第三方接口波动存在延迟、偏差或中断</strong>。</p>' +
          '<p>2. 本软件内的参考行情、老板自设回购点差、价格策略公式及试算结果<strong>不构成任何交易承诺、投资建议、价格担保或正式报价依据</strong>。实际收购单价、品位成色认定与货款结算应以买卖双方当面验货并协商一致的结果为准，<strong>因参考行情、点差或公式计算产生的经营盈亏均由使用方自行承担，软件制作及运营方不承担任何直接或间接赔偿责任</strong>。</p>' +

          '<h4>三、台账辅助性质、设备兼容与定期备份规则</h4>' +
          '<p>1. 本软件（含收货台账、电子库存、往来欠款、日常记账及生成的 PNG 凭证/对账单）仅作为日常内部记账与对账辅助工具，<strong>不替代国家规定的正规税务发票、法定会计凭证、书面买卖合同或行业监管备案文件</strong>。</p>' +
          '<p>2. <strong>“按现状”提供与本地数据备份义务：</strong>本软件按现有技术条件“按现状”提供，不承诺适配所有老旧、深度定制或魔改终端系统。受不可抗力、电信网络故障、第三方云服务波动或设备问题影响，任何软件均无法保证绝对零故障。<strong>使用方务必定期通过「导出 Excel / 导出全量 JSON 备份」做好本地多份存档；因用户自行清理浏览器/手机缓存、使用无痕模式、卸载重装前未备份、设备遗失损坏或误删操作导致的本地照片或缓存数据丢失，由使用方自行承担责任。</strong></p>' +
          '<p>3. <strong>到期留存与清理规则：</strong>免费试用期或付费套餐到期后，您的历史数据将<strong>默认免费安全保留至少 90 日</strong>（期间可随时登录只读查阅及导出备份，仅暂停新增和修改）。<strong>对于到期超过 90 日仍未续费且长期不活跃的免费试用账套，运营方有权提前通知后予以清理以释放云存储资源。</strong></p>' +

          '<h4>四、合法合规经营承诺与货源免责</h4>' +
          '<p>1. 使用方承诺其从事的废旧物资、贵金属、有色金属或二手电子元器件回收与贸易活动完全符合国家法律法规、环保、税务及特种行业管理规定，<strong>严禁利用本软件记录、协助或掩饰任何违法违规、销赃或无证违规交易行为</strong>。</p>' +
          '<p>2. 运营方不审核亦无法核验用户录入货品的真实来源、合法性及交易真实性；<strong>因使用方经营资质、货源合法性、税费缴纳、环保安全或与上下游客户之间的质量/货款纠纷所引发的一切法律责任与经济纠纷，均由使用方自行承担，与软件制作及运营方无关</strong>。</p>' +

          '<h4>五、免费试用、数字激活码与套餐授权说明</h4>' +
          '<p>1. 本软件为新注册企业提供免费试用期，请您在试用期内充分体验各项功能、确认完全符合业务需求后再自愿购买正式版激活码。</p>' +
          '<p>2. <strong>数字卡密交付规则：激活码（卡密）属于一次性数字化虚拟商品，一经输入核销并绑定企业账套即视为服务交付完成；除经核实存在软件核心功能完全无法使用且运营方在合理期限内无法修复的情形外，不支持七天无理由退换或折现。</strong></p>' +
          '<p>3. <strong>非永久云端承诺说明：</strong>年费套餐仅涵盖约定有效期内的软件使用与云端同步服务；如未来提供本地离线买断方案，亦仅指当前版本在用户本地设备上的使用授权，不代表永久免费无限期提供云端服务器托管。</p>' +
          '<p>4. <strong>知识产权与严禁倒卖声明：</strong>本软件全部程序代码、界面设计、图标文案、算价引擎及安卓安装包的完整知识产权与著作权均归<strong>软件制作者本人</strong>所有。用户仅获得约定有效期内的合法使用许可；<strong>严禁对本软件进行逆向工程、反编译破解、恶意攻击/爬取接口、篡改名称冒充自有软件、共享转租账号或二次打包倒卖</strong>，违者运营方有权立即停用账号且不予退费，并依法追究法律责任。</p>' +

          '<h4>六、服务变更、有序停服退出机制与责任上限</h4>' +
          '<p>1. <strong>有序停服保障机制：</strong>如因运营方业务战略调整、不可抗力、法律法规变化或运营成本等原因需要终止本软件云端服务的，运营方承诺<strong>至少提前 30 日</strong>在软件登录页及顶栏显著位置发布公告；在 30 日过渡期内保障用户免费完整导出全部账本数据（Excel / CSV / 全量 JSON）并提供本地离线使用指引。</p>' +
          '<p>2. <strong>停服剩余费用退还规则：</strong>如发生上述主动终止云端服务情形，对<strong>仍在付费有效期内的周期套餐用户</strong>，运营方将按<strong>「剩余未服务天数 ÷ 套餐总天数 × 该期实付软件费」</strong>折算退还剩余费用（或由用户自愿选择转为本地离线版本继续使用）。上述退费或离线交付完成后，双方基于本协议的全部权利义务即告终止，运营方不再承担其他违约金或额外赔偿。</p>' +
          '<p>3. <strong>最高赔偿责任上限：除中国大陆法律法规另有强制性规定外，因本软件服务中断、数据延误/异常或其他任何事由导致运营方需向您承担违约或赔偿责任的，运营方的累计赔偿总额最高不超过争议发生前 12 个月内您就本软件实际支付给运营方的软件服务费总额（免费试用用户累计赔偿上限为人民币 0 元），且在任何情况下均不包含您的预期利润、营业额损失、客户流失、商誉损害或其他任何间接、附带或惩罚性损失。</strong></p>' +

          '<h4>七、法律适用、争议管辖、解释修订权与可分割性</h4>' +
          '<p>1. 本协议的订立、执行、解释及争议解决均适用<strong>中华人民共和国大陆地区法律</strong>（不含冲突法规则）。</p>' +
          '<p>2. <strong>争议解决与管辖约定：因本协议或使用本软件产生的任何争议，双方应首先本着诚实信用原则友好协商解决；协商不成的，任何一方均同意提交至软件运营方所在地有管辖权的人民法院通过诉讼解决。</strong></p>' +
          '<p>3. <strong>解释说明与适时修订权：</strong>在中华人民共和国法律允许的范围内，<strong>本协议及本软件各项功能规则、套餐说明与版本更新的解释说明及修订权归软件制作者及运营方本人所有</strong>。运营方有权根据法律法规变化或产品升级适时修订本协议并更新版本号，修订后在软件内公示；若您在公示后继续使用本软件，即视为接受修订后的协议。</p>' +
          '<p>4. <strong>条款可分割性：</strong>若本协议中的任何条款在特定情形下被司法机关认定为无效或不可执行，不影响本协议其余条款的继续有效与履行。</p>' +
        '</div>'
      );
    }

    U.openModal({
      title: '用户服务协议、免责声明与隐私指引',
      large: true,
      bodyHtml:
        '<div class="sub-tabs" id="legal-tabs" style="margin-bottom:12px;">' +
          '<button type="button" class="sub-tab ' + (tab === 'terms' ? 'active' : '') + '" data-lt="terms">用户服务协议与免责声明</button>' +
          '<button type="button" class="sub-tab ' + (tab === 'privacy' ? 'active' : '') + '" data-lt="privacy">隐私与数据安全保护指引</button>' +
        '</div>' +
        '<div id="legal-content-slot">' + renderBody(tab) + '</div>',
      footerHtml: '<button type="button" class="btn btn-primary" id="legal-ok">我已充分阅读并知悉</button>',
      onMount: function (root) {
        root.querySelector('#legal-ok').onclick = function () { U.closeModal(); };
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

  /* ---------- 1-Minute Quick-Start Guide Modal ---------- */
  function openGuideModal() {
    var pubNow = State.getPlatformPublic() || {};
    var rawWx = String(pubNow.contact_wechat || '').trim();
    var wxId = (!rawWx || rawWx.indexOf('请在制作者后台') !== -1) ? 'xww_199' : rawWx;
    var qqId = String(pubNow.contact_qq || '3047736605').trim() || '3047736605';

    U.openModal({
      title: '金算盘 Pro · 1 分钟上手指南',
      large: true,
      bodyHtml:
        '<div class="guide-list">' +
          '<div class="guide-item">' +
            '<span class="guide-badge">1</span>' +
            '<div class="guide-body">' +
              '<h4>5 秒开收货单（按斤 / 公斤 / 颗 / 盘 / 一口价）</h4>' +
              '<p>点「记一笔」选常用货品（没有的填一次自动记住），填数量单价或点「统货一口价」，选全付 / 定金 / 先欠着，点「入账并出凭证」直接发微信。</p>' +
            '</div>' +
          '</div>' +
          '<div class="guide-item">' +
            '<span class="guide-badge">2</span>' +
            '<div class="guide-body">' +
              '<h4>把收货凭证改成自己档口招牌</h4>' +
              '<p>进「系统设置 → 凭证抬头与品牌」改公司名、电话和底部落款；对外收货凭证默认隐藏内部算价公式，防泄底价。</p>' +
            '</div>' +
          '</div>' +
          '<div class="guide-item">' +
            '<span class="guide-badge">3</span>' +
            '<div class="guide-body">' +
              '<h4>分批出库 &amp; 老板看利润</h4>' +
              '<p>工作台点单据「出库」支持 100 盘卖 50 盘、5000 颗卖 1000 颗，余量自动扣减，误操作可点「记录 → 撤销」；老板在「经营报表」顶部可直接看已出货毛利与扣日常开支后的净利（对业务员隐藏）。</p>' +
            '</div>' +
          '</div>' +
          '<div class="guide-item">' +
            '<span class="guide-badge">4</span>' +
            '<div class="guide-body">' +
              '<h4>行情自动算价 &amp; 电子料号（专业模式）</h4>' +
              '<p>点顶部「专业」一键切换，解锁 24h 国际现货 + 10 大国内期货联动算价公式，以及二手 IC 料号、封装、批次 DC、仓位管理。</p>' +
            '</div>' +
          '</div>' +
          '<div class="guide-item">' +
            '<span class="guide-badge">5</span>' +
            '<div class="guide-body">' +
              '<h4>手机电脑同步 &amp; 员工防泄密</h4>' +
              '<p>手机与电脑登录同一个<b>企业号</b>和账号即可自动增量同步（单据、欠款、记账实时上云；货品照片存本机省流量，换机前请自行留存）。老板可在「系统设置 → 员工与权限」为业务员关闭看底价、删单和导出权限。</p>' +
            '</div>' +
          '</div>' +
          '<div class="guide-item">' +
            '<span class="guide-badge">6</span>' +
            '<div class="guide-body">' +
              '<h4>试用 3 天到期怎么办 &amp; 客服帮助</h4>' +
              '<p>到期历史账本默认保留 90 天，随时可查可导 Excel；购买激活码（月卡 ¥29 / 年卡 ¥199 / 团队版 ¥580）或找回密码请联系客服：<br>' +
                '微信 <b class="num">' + U.escHtml(wxId) + '</b> <button type="button" class="wx-copy-pill" id="gd-copy-wx">复制微信号</button>' +
                ' &nbsp;·&nbsp; QQ <b class="num">' + U.escHtml(qqId) + '</b> <button type="button" class="wx-copy-pill" id="gd-copy-qq">复制QQ号</button>' +
              '</p>' +
            '</div>' +
          '</div>' +
        '</div>',
      footerHtml:
        '<button type="button" class="btn btn-gold" id="gd-new-order">立即试开一单</button>' +
        '<button type="button" class="btn btn-primary" id="gd-ok">我知道了</button>',
      onMount: function (root) {
        var cpWx = root.querySelector('#gd-copy-wx');
        if (cpWx) cpWx.onclick = function () { JinPan.Bridge.copyText(wxId, cpWx); };
        var cpQq = root.querySelector('#gd-copy-qq');
        if (cpQq) cpQq.onclick = function () { JinPan.Bridge.copyText(qqId, cpQq); };
        var goNew = root.querySelector('#gd-new-order');
        if (goNew) goNew.onclick = function () { U.closeModal(); openGlobalNewOrder(); };
        var okBtn = root.querySelector('#gd-ok');
        if (okBtn) okBtn.onclick = function () { U.closeModal(); };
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
    if (JinPan.Bridge && JinPan.Bridge.setStatusBarStyle) JinPan.Bridge.setStatusBarStyle(false);

    var cloudBadge = Api.isCloudMode()
      ? '<span class="badge badge-green">' + U.icon('cloud', 13) + ' 云端实时同步已就绪</span>'
      : '<span class="badge badge-gold">' + U.icon('zap', 13) + ' 本地离线优先模式</span>';

    var pub = State.getPlatformPublic();
    var trialDays = pub.default_trial_days || 3;
    var showDemo = pub.show_demo_entry !== false;
    var allowReg = pub.allow_public_register !== false;
    var rawWx = String(pub.contact_wechat || '').trim();
    var resolvedWx = (!rawWx || rawWx.indexOf('请在制作者后台') !== -1) ? 'xww_199' : rawWx;
    var resolvedQq = String(pub.contact_qq || '3047736605').trim() || '3047736605';
    var wxText = '客服微信：' + resolvedWx + ' · QQ：' + resolvedQq;

    authEl.innerHTML =
      '<div class="auth-container">' +
        '<div class="auth-hero">' +
          '<div>' +
            '<div class="auth-brand-row">' +
              '<img src="./icons/icon-192.png" alt="金算盘">' +
              '<div><h1>金算盘 Pro</h1><div class="sub">通用商业收货与库存云台账 · 双端同步</div></div>' +
            '</div>' +
            '<ul class="auth-features">' +
              '<li><span class="feat-dot">' + U.icon('zap', 13) + '</span><span><b>极简工作台 · 5秒开单</b>：按斤/公斤/颗/盘/一口价随心记，支持拍照留底与高清微信凭证。</span></li>' +
              '<li><span class="feat-dot">' + U.icon('trend', 13) + '</span><span><b>24h现货 + 10大国内期货</b>：国际金/银/铂/钯折算人民币收盘不断档、上金所现货及本店回购点差。</span></li>' +
              '<li><span class="feat-dot">' + U.icon('layers', 13) + '</span><span><b>一键切换专业模式</b>：按需开启极简算价公式、二手电子 IC/阻容分批出库与多店分权防泄密。</span></li>' +
              '<li><span class="feat-dot">' + U.icon('shield', 13) + '</span><span><b>免费注册试用 ' + trialDays + ' 天</b>：到期历史账本默认保留 90 天可查可导出，输激活码 1 秒续期，双端同步。</span></li>' +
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
          '<div class="auth-cloud-badge mb-12">' + cloudBadge + '</div>' +
          '<div class="auth-tabs">' +
            '<button class="auth-tab ' + (mode === 'login' ? 'active' : '') + '" data-mode="login">账号登录</button>' +
            (allowReg ? ('<button class="auth-tab ' + (mode === 'register' ? 'active' : '') + '" data-mode="register">免费注册试用 ' + trialDays + ' 天</button>') : '') +
          '</div>' +

          (mode === 'login' ? (
            '<form id="login-form">' +
              '<div class="field mb-12"><label>企业号 / 账套码' + (showDemo ? '（演示码 DEMO2026）' : '') + '</label><input type="text" id="lg-code" value="' + (showDemo ? 'DEMO2026' : '') + '" placeholder="输入专属企业号" required></div>' +
              '<div class="field mb-12"><label>登录账号 / 手机号</label><input type="text" id="lg-user" value="' + (showDemo ? 'boss' : '') + '" placeholder="输入登录账号或手机号" required></div>' +
              '<div class="field mb-12"><label>登录密码</label><div class="pwd-input-wrap"><input type="password" id="lg-pwd" value="' + (showDemo ? '123456' : '') + '" placeholder="输入密码" required><button type="button" class="pwd-eye-btn" data-pwd-target="lg-pwd">显示</button></div></div>' +
              '<div class="auth-forgot-row"><button type="button" class="auth-forgot-link" id="btn-forgot-pwd">忘记企业号或密码？</button></div>' +
              '<button type="submit" class="btn btn-primary btn-lg" id="lg-submit-btn" style="width:100%;">登录工作台</button>' +
              (showDemo ? (
                '<div class="mobile-demo-cta">' +
                  '<div class="mdc-divider"><span>或免注册直接试玩</span></div>' +
                  '<button type="button" class="btn btn-gold btn-lg" data-demo-user="boss" style="width:100%;">立即体验本地演示沙盒 →</button>' +
                '</div>'
              ) : '') +
              '<div class="legal-agree-hint">登录即代表同意 <a href="javascript:void(0)" class="act-open-terms">《服务协议与免责》</a> 及 <a href="javascript:void(0)" class="act-open-privacy">《隐私指引》</a></div>' +
            '</form>'
          ) : (
            '<form id="register-form">' +
              '<div class="reg-fast-tip">3 步 10 秒建账 · 注册即送 <b>' + trialDays + ' 天</b> 全功能免费试用</div>' +
              '<div class="field mb-12"><label>档口 / 企业名称 *</label><input type="text" id="rg-company" placeholder="如：旺达金属回收 / 鑫源电子" required></div>' +
              '<div class="field mb-12"><label>手机号 / 登录账号 *</label><input type="text" id="rg-user" placeholder="填手机号或字母数字（用于登录）" required></div>' +
              '<div class="field mb-12"><label>设置登录密码 *</label><div class="pwd-input-wrap"><input type="password" id="rg-pwd" placeholder="至少 4 位，建议好记的密码" required><button type="button" class="pwd-eye-btn" data-pwd-target="rg-pwd">显示</button></div></div>' +
              '<details class="reg-more-opts mb-12">' +
                '<summary>选填：自定义企业号 / 老板称呼</summary>' +
                '<div class="form-grid-2 mt-8">' +
                  '<div class="field"><label>自定义企业号</label><input type="text" id="rg-code" placeholder="留空自动生成"></div>' +
                  '<div class="field"><label>老板称呼</label><input type="text" id="rg-name" placeholder="默认：老板"></div>' +
                '</div>' +
              '</details>' +
              '<label class="legal-agree-row"><input type="checkbox" id="rg-agree" required><span>我已满 18 周岁用于商业记账，同意 <a href="javascript:void(0)" class="act-open-terms">《用户服务协议与免责声明》</a>（含加粗的<b>责任上限、停服退费、卡密及管辖条款</b>）与 <a href="javascript:void(0)" class="act-open-privacy">《隐私指引》</a></span></label>' +
              '<button type="submit" class="btn btn-gold btn-lg" id="rg-submit-btn" style="width:100%;">免费注册并试用 ' + trialDays + ' 天</button>' +
              (showDemo ? (
                '<div class="mobile-demo-cta">' +
                  '<div class="mdc-divider"><span>想先免注册逛逛？</span></div>' +
                  '<button type="button" class="btn btn-outline btn-lg" data-demo-user="boss" style="width:100%;">进入本地演示沙盒 →</button>' +
                '</div>'
              ) : '') +
            '</form>'
          )) +

          '<div class="auth-footer-links">' +
            '<a href="./intro.html" target="_blank" rel="noopener">' + U.icon('globe', 13) + ' 产品介绍页</a>' +
            '<span>' + (mode === 'login' && showDemo ? '演示密码：123456' : U.escHtml(wxText)) + '</span>' +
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

    authEl.querySelectorAll('.pwd-eye-btn').forEach(function (eye) {
      eye.onclick = function () {
        var inp = authEl.querySelector('#' + eye.getAttribute('data-pwd-target'));
        if (!inp) return;
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        eye.textContent = show ? '隐藏' : '显示';
      };
    });

    var btnForgot = authEl.querySelector('#btn-forgot-pwd');
    if (btnForgot) {
      btnForgot.onclick = function () {
        var curPub = State.getPlatformPublic();
        var fWx = String(curPub.contact_wechat || '').trim();
        if (!fWx || fWx.indexOf('请在制作者后台') !== -1) fWx = 'xww_199';
        var fQq = String(curPub.contact_qq || '3047736605').trim() || '3047736605';
        U.openModal({
          title: '找回企业号 / 重置登录密码',
          bodyHtml:
            '<div style="font-size:13.5px;color:#334155;line-height:1.75;">' +
              '<p style="margin-top:0;">为保护老板账本数据安全，密码重置与企业号找回由官方客服人工核实后<b>尽快为您处理</b>：</p>' +
              '<div style="background:#FFFBEB;border:1px solid #F3D27A;border-radius:10px;padding:12px 14px;margin:10px 0;display:grid;gap:6px;">' +
                '<div>官方客服微信：<b class="num" style="color:#92400E;font-size:15.5px;">' + U.escHtml(fWx) + '</b><button type="button" class="wx-copy-pill" id="fg-copy-wx">复制微信号</button></div>' +
                '<div>官方 QQ 客服：<b class="num" style="color:#92400E;font-size:15.5px;">' + U.escHtml(fQq) + '</b><button type="button" class="wx-copy-pill" id="fg-copy-qq">复制QQ号</button></div>' +
                '<div style="font-size:12px;color:#78350F;margin-top:2px;">添加时请发送您的<b>档口/企业名称</b>和<b>注册手机号</b>即可快速找回或重置密码。</div>' +
              '</div>' +
              '<p style="font-size:12px;color:#64748B;margin-bottom:0;">提示：如果您是业务员忘记密码，直接找自家老板在「系统设置 → 员工与权限」里重置即可。</p>' +
            '</div>',
          footerHtml: '<button type="button" class="btn btn-primary" id="fg-ok">我知道了</button>',
          onMount: function (mr) {
            mr.querySelector('#fg-ok').onclick = function () { U.closeModal(); };
            var cp = mr.querySelector('#fg-copy-wx');
            if (cp) cp.onclick = function () { JinPan.Bridge.copyText(fWx, cp); };
            var cpQq = mr.querySelector('#fg-copy-qq');
            if (cpQq) cpQq.onclick = function () { JinPan.Bridge.copyText(fQq, cpQq); };
          }
        });
      };
    }

    var lgForm = authEl.querySelector('#login-form');
    if (lgForm) {
      lgForm.onsubmit = function (ev) {
        ev.preventDefault();
        var btn = authEl.querySelector('#lg-submit-btn');
        if (btn && btn.disabled) return;
        if (btn) { btn.disabled = true; btn.textContent = '正在登录...'; }
        Api.login(
          authEl.querySelector('#lg-code').value,
          authEl.querySelector('#lg-user').value,
          authEl.querySelector('#lg-pwd').value
        ).then(function () {
          U.toast('登录成功，欢迎回来', 'success');
          enterMainApp();
        }).catch(function (err) {
          if (btn) { btn.disabled = false; btn.textContent = '登录工作台'; }
          U.toast(err.message, 'error');
        });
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
        var companyVal = authEl.querySelector('#rg-company').value.trim();
        var userVal = authEl.querySelector('#rg-user').value.trim();
        var pwd = authEl.querySelector('#rg-pwd').value;
        var codeEl = authEl.querySelector('#rg-code');
        var nameEl = authEl.querySelector('#rg-name');
        if (!companyVal) { U.toast('请填写档口或企业名称', 'warn'); return; }
        if (!userVal) { U.toast('请填写手机号或登录账号', 'warn'); return; }
        if (pwd.length < 4) { U.toast('登录密码至少 4 位', 'warn'); return; }
        var isPhone = /^1\d{10}$/.test(userVal);
        var rgBtn = authEl.querySelector('#rg-submit-btn');
        if (rgBtn && rgBtn.disabled) return;
        if (rgBtn) { rgBtn.disabled = true; rgBtn.textContent = '正在开通账本...'; }
        Api.register({
          company_name: companyVal,
          invite_code: codeEl ? codeEl.value.trim() : '',
          display_name: (nameEl && nameEl.value.trim()) ? nameEl.value.trim() : '老板',
          username: userVal,
          password: pwd,
          phone: isPhone ? userVal : '',
          industry_mode: 'both'
        }).then(function (res) {
          var newCode = res.code || (res.tenant && res.tenant.invite_code) || '';
          enterMainApp();
          if (newCode) {
            setTimeout(function () {
              U.openModal({
                title: '开通成功 · 请截图或复制您的登录凭证',
                bodyHtml:
                  '<div class="notice-banner notice-gold" style="margin-bottom:12px;">' +
                    '<span>已赠送 <b>' + trialDays + ' 天</b> 全功能免费试用！电脑和手机均用以下信息同步登录：</span>' +
                  '</div>' +
                  '<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;font-size:14px;line-height:2;">' +
                    '<div>企业号 / 账套码：<b class="num" style="color:#0F1E36;font-size:16px;">' + U.escHtml(newCode) + '</b></div>' +
                    '<div>老板登录账号：<b class="num">' + U.escHtml(userVal) + '</b></div>' +
                  '</div>',
                footerHtml:
                  '<button type="button" class="btn btn-outline" id="reg-ok-copy">一键复制信息</button>' +
                  '<button type="button" class="btn btn-gold" id="reg-ok-go">立即开始记账 →</button>',
                onMount: function (mr) {
                  var copyInfoBtn = mr.querySelector('#reg-ok-copy');
                  copyInfoBtn.onclick = function () {
                    JinPan.Bridge.copyText('金算盘Pro 登录信息\n企业号：' + newCode + '\n账号：' + userVal + '\n网址：https://jinpan-pro.github.io/', copyInfoBtn);
                  };
                  mr.querySelector('#reg-ok-go').onclick = function () { U.closeModal(); };
                }
              });
            }, 250);
          }
        }).catch(function (err) {
          if (rgBtn) { rgBtn.disabled = false; rgBtn.textContent = '免费注册并试用 ' + trialDays + ' 天'; }
          U.toast(err.message, 'error');
        });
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
            U.confirmAction({
              title: '确认重置演示沙盒',
              message: '将清空您在演示沙盒里的测试单据与改动，一键恢复为初始样板数据。',
              confirmText: '确认重置',
              danger: true,
              onConfirm: function () {
                State.resetDemoTenant();
                U.toast('演示沙盒已恢复初始样板数据', 'success');
                renderHeaderUser();
                renderCurrentTab();
              }
            });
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
    var lic = State.getLicense();
    var licSummary = isDemo
      ? '本地演示沙盒 · 免费开通正式版'
      : (lic.expired ? '套餐已到期 · 点此输入激活码' : (lic.plan_label + ' · 剩 ' + (lic.days_left > 3650 ? '长期' : (lic.days_left + '天'))));
    U.openModal({
      title: '工作台菜单与设置',
      bodyHtml:
        '<div style="display:grid;gap:9px;">' +
          '<button class="btn btn-soft-gold btn-lg" id="mm-license" style="justify-content:space-between;"><span>' + U.icon('crown', 15) + ' ' + U.escHtml(licSummary) + '</span><span>›</span></button>' +
          '<button class="btn btn-gold btn-lg" id="mm-new-order" style="justify-content:flex-start;">' + U.icon('plus', 16) + '<span>快速开收货单</span></button>' +
          '<button class="btn btn-outline btn-lg" id="mm-new-daily" style="justify-content:flex-start;">' + U.icon('receipt', 16) + '<span>记一笔日常账</span></button>' +
          (pro ? '<button class="btn btn-outline btn-lg" id="mm-pricing" style="justify-content:flex-start;">' + U.icon('sliders', 16) + '<span>算价公式配置</span></button>' : '') +
          '<button class="btn btn-outline btn-lg" id="mm-toggle-mode" style="justify-content:flex-start;">' + U.icon('sliders', 16) + '<span>' + (pro ? '当前：专业模式（点此切极简）' : '当前：极简模式（点此切专业）') + '</span></button>' +
          '<button class="btn btn-outline btn-lg" id="mm-reports" style="justify-content:flex-start;">' + U.icon('barChart', 16) + '<span>经营报表与 Excel 导出</span></button>' +
          '<button class="btn btn-outline btn-lg" id="mm-admin" style="justify-content:flex-start;">' + U.icon('settings', 16) + '<span>门店 / 员工 / 货区 / 品牌设置</span></button>' +
          '<button class="btn btn-outline btn-lg" id="mm-guide" style="justify-content:flex-start;">' + U.icon('zap', 16) + '<span>1 分钟上手指南</span></button>' +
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
        var mmLic = root.querySelector('#mm-license');
        if (mmLic) mmLic.onclick = function () { U.closeModal(); openLicenseModal(false); };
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
        var mmGuide = root.querySelector('#mm-guide');
        if (mmGuide) mmGuide.onclick = function () { U.closeModal(); openGuideModal(); };
        var mmLegal = root.querySelector('#mm-legal');
        if (mmLegal) mmLegal.onclick = function () { U.closeModal(); openLegalModal('terms'); };
        root.querySelector('#mm-logout').onclick = function () { U.closeModal(); logout(); };
        var mmReset = root.querySelector('#mm-reset-demo');
        if (mmReset) mmReset.onclick = function () {
          U.confirmAction({
            title: '确认重置演示沙盒',
            message: '将清空您在演示沙盒里的测试单据与改动，一键恢复为初始样板数据。',
            confirmText: '确认重置',
            danger: true,
            onConfirm: function () {
              State.resetDemoTenant();
              U.closeAllModals();
              U.toast('演示沙盒已恢复初始样板数据', 'success');
              renderHeaderUser();
              renderCurrentTab();
            }
          });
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
    if (JinPan.Bridge && JinPan.Bridge.haptic) JinPan.Bridge.haptic('tap');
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
    if (tab === 'market' && Market && Market.fetchQuotes) {
      Market.fetchQuotes(false);
    }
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
      txt.innerHTML = U.icon('crown', 13) + ' ' + U.escHtml(lic.plan_label) + ' · ' + (lic.days_left > 3650 ? '长期授权' : ('剩' + lic.days_left + '天'));
    }
  }

  function openLicenseModal(isExpiredPrompt) {
    var lic = State.getLicense();
    var code = State.getActiveTenantCode();
    var expStr = (lic.expires_at || '').slice(0, 10) || '—';
    var pubNow = State.getPlatformPublic() || {};
    var rawWx = String(lic.contact_wechat || pubNow.contact_wechat || '').trim();
    var wxDisplay = (!rawWx || rawWx.indexOf('请在制作者后台') !== -1) ? 'xww_199' : rawWx;
    var qqDisplay = String(lic.contact_qq || pubNow.contact_qq || '3047736605').trim() || '3047736605';
    var rawPh = String(lic.contact_phone || '').trim();
    var phDisplay = (!rawPh || rawPh.indexOf('请在制作者后台') !== -1) ? '' : rawPh;
    U.openModal({
      preventBackdropClose: true,
      title: isExpiredPrompt ? '试用或套餐已到期 — 输入激活码解锁' : (lic.is_demo ? '开通专属企业账本' : '套餐授权与激活码续期'),
      bodyHtml:
        '<div class="notice-banner ' + (lic.expired ? 'notice-red' : 'notice-gold') + '">' +
          '<span>' + (lic.is_demo
            ? '<b>当前处于本地独立演示沙盒（DEMO2026）</b>：您可以随意开单、改价、删单体验，所有操作仅存本机、不串台；点击下方「免费注册 3 天试用」即可开通专属云端同步账本。'
            : lic.suspended
              ? '<b>您的企业账号已被暂停使用</b>，请联系客服处理。'
              : lic.expired
                ? '<b>您的 ' + U.escHtml(lic.plan_label) + ' 已到期</b>：历史单据与账本数据已 100% 安全保留（可随时查看），输入激活码即可立即恢复新开单与云同步。'
                : '当前套餐：<b>' + U.escHtml(lic.plan_label) + '</b> · 到期日 <b>' + U.escHtml(expStr) + '</b>（剩余 ' + lic.days_left + ' 天） · 配额：' + lic.max_stores + ' 门店 / ' + lic.max_users + ' 账号') +
          '</span>' +
        '</div>' +
        '<div style="background:#F8FAFC;border:1px solid #E6EBF2;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:13px;line-height:1.8;color:#334155;">' +
          '<div><b>当前企业邀请码：</b><code style="background:#0F1E36;color:#FDE6A4;padding:2px 8px;border-radius:5px;font-weight:700;">' + U.escHtml(code) + '</code></div>' +
          '<div><b>套餐资费：</b>' + U.escHtml(lic.pricing_notice || '30天体验月卡 ¥29（1店2号） · 个体档口版 ¥199/年（1店2号） · 团队多店版 ¥580/年（10店30号）') + '</div>' +
          '<div><b>开通 / 续费联系：</b><b style="color:#B45309;">微信 ' + U.escHtml(wxDisplay) + '</b><button type="button" class="wx-copy-pill" id="lic-copy-wx">复制微信号</button></div>' +
          '<div><b>QQ 客服：</b><b class="num" style="color:#B45309;">' + U.escHtml(qqDisplay) + '</b><button type="button" class="wx-copy-pill" id="lic-copy-qq">复制QQ号</button>' + (phDisplay ? (' &nbsp;|&nbsp; 电话：<b>' + U.escHtml(phDisplay) + '</b>') : '') + '</div>' +
        '</div>' +
        (lic.is_demo ? '' : (
          '<div class="field">' +
            '<label>输入激活码（卡密，如 JP365-XXXX-XXXX）*</label>' +
            '<input type="text" id="lic-redeem-input" placeholder="粘贴激活码，不区分大小写" style="font-family:Consolas,monospace;font-size:15px;letter-spacing:1px;text-transform:uppercase;">' +
          '</div>' +
          '<div style="font-size:11.5px;color:#64748B;margin-top:8px;line-height:1.6;">' +
            '购前须知：请在免费试用满意后再购码；激活码核销即交付完成不支持七天无理由退换；如未来停服将提前 30 日公告并按剩余天数退费。<a href="javascript:void(0)" id="lic-open-legal" style="color:#1D4ED8;font-weight:600;">查看完整服务协议与免责声明</a>' +
          '</div>'
        )),
      footerHtml: lic.is_demo
        ? '<button class="btn btn-outline" id="lic-close">继续体验</button><button class="btn btn-gold" id="lic-go-reg">免费开通专属账本（试3天）</button>'
        : '<button class="btn btn-outline" id="lic-close">稍后再说</button><button class="btn btn-gold" id="lic-submit">' + U.icon('key', 14) + ' 立即激活解锁</button>',
      onMount: function (root) {
        root.querySelector('#lic-close').onclick = function () { U.closeModal(); };
        var licCopyWx = root.querySelector('#lic-copy-wx');
        if (licCopyWx) licCopyWx.onclick = function () { JinPan.Bridge.copyText(wxDisplay, licCopyWx); };
        var licCopyQq = root.querySelector('#lic-copy-qq');
        if (licCopyQq) licCopyQq.onclick = function () { JinPan.Bridge.copyText(qqDisplay, licCopyQq); };
        var licLegal = root.querySelector('#lic-open-legal');
        if (licLegal) licLegal.onclick = function () { openLegalModal('terms'); };
        var goReg = root.querySelector('#lic-go-reg');
        if (goReg) {
          goReg.onclick = function () {
            U.closeAllModals();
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

  function compareSemver(a, b) {
    var pa = String(a || '0').replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    var pb = String(b || '0').replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    for (var i = 0; i < 3; i++) {
      if ((pa[i] || 0) > (pb[i] || 0)) return 1;
      if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    }
    return 0;
  }

  function checkAndroidAppUpdate() {
    if (!JinPan.Bridge || !JinPan.Bridge.isAndroid()) return;
    var info = JinPan.Bridge.getAppInfo() || {};
    var curVer = info.version || '5.8.0';
    var pub = State.getPlatformPublic() || {};
    var latestVer = String(pub.latest_app_version || '').trim();
    var apkUrl = String(pub.latest_apk_url || 'https://jinpan-pro.github.io/downloads/jinpan-pro-v5.8.apk').trim();
    var existing = document.getElementById('apk-update-banner');
    if (!latestVer || compareSemver(latestVer, curVer) <= 0 || _dismissedApkVer === latestVer) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;
    var mainEl = document.getElementById('main-content');
    if (!mainEl) return;
    var bar = document.createElement('div');
    bar.id = 'apk-update-banner';
    bar.className = 'apk-update-banner';
    bar.innerHTML =
      '<div>发现新版金算盘 Pro <b>v' + U.escHtml(latestVer) + '</b>（当前 v' + U.escHtml(curVer) + '）' +
        (pub.release_notes ? (' · ' + U.escHtml(pub.release_notes)) : '') +
      '</div>' +
      '<div class="apk-update-actions">' +
        '<button type="button" class="btn btn-gold btn-xs" id="btn-apk-dl-now">下载新版覆盖安装</button>' +
        '<button type="button" class="btn btn-outline btn-xs" id="btn-apk-dl-dismiss" style="color:#CBD5E1;border-color:rgba(255,255,255,0.25);background:transparent;">稍后</button>' +
      '</div>';
    mainEl.insertBefore(bar, mainEl.firstChild);
    bar.querySelector('#btn-apk-dl-now').onclick = function () {
      JinPan.Bridge.openExternalUrl(apkUrl);
    };
    bar.querySelector('#btn-apk-dl-dismiss').onclick = function () {
      _dismissedApkVer = latestVer;
      bar.remove();
    };
  }

  function isUserTyping() {
    var ae = document.activeElement;
    if (!ae) return false;
    var tag = (ae.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function runBgCloudSync(force) {
    if (State.isDemoSandbox() || !Api.isCloudMode() || !State.getSession()) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (navigator.onLine === false) return;
    var now = Date.now();
    if (!force && now - _lastBgSyncMs < 5000) return;
    _lastBgSyncMs = now;
    Api.syncNow(true).then(function (res) {
      updateLicenseBadge();
      if (res && res.changed && !U.isModalOpen() && !isUserTyping()) {
        renderHeaderUser();
        renderCurrentTab();
      }
    }).catch(function () {});
  }

  function startCloudAutoSync() {
    stopCloudAutoSync();
    if (State.isDemoSandbox() || !Api.isCloudMode()) return;
    _cloudSyncTimer = setInterval(function () {
      runBgCloudSync(false);
    }, 20000);
    if (!_cloudSyncListenersBound && typeof document !== 'undefined') {
      _cloudSyncListenersBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && State.getSession() && !State.isDemoSandbox()) {
          runBgCloudSync(false);
        }
      });
      global.addEventListener('focus', function () {
        if (State.getSession() && !State.isDemoSandbox()) {
          runBgCloudSync(false);
        }
      });
    }
  }

  function stopCloudAutoSync() {
    if (_cloudSyncTimer) {
      clearInterval(_cloudSyncTimer);
      _cloudSyncTimer = null;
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
    if (JinPan.Bridge && JinPan.Bridge.setStatusBarStyle) JinPan.Bridge.setStatusBarStyle(true);
    applyUiMode();
    renderHeaderUser();
    updateSyncBadge();
    updateLicenseBadge();
    checkAndroidAppUpdate();
    Market.fetchQuotes(false);
    Market.startPolling();
    switchTab('receiving');
    if (State.isLicenseLocked()) {
      setTimeout(function () { openLicenseModal(true); }, 350);
    }
    if (!State.isDemoSandbox() && Api.isCloudMode()) {
      var sess = State.getSession();
      if (sess && sess.mode === 'cloud') {
        startCloudAutoSync();
        runBgCloudSync(true);
      }
    }
  }

  function logout() {
    stopCloudAutoSync();
    if (U.closeAllModals) U.closeAllModals();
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
    var btnGuideSide = document.getElementById('btn-guide-side');
    if (btnGuideSide) btnGuideSide.onclick = openGuideModal;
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

    // Inside Android APK, open product intro links in external browser so live download/share links work
    if (JinPan.Bridge && JinPan.Bridge.isAndroid()) {
      document.addEventListener('click', function (ev) {
        var link = ev.target && ev.target.closest ? ev.target.closest('a[href="./intro.html"]') : null;
        if (link) {
          ev.preventDefault();
          JinPan.Bridge.openExternalUrl('https://jinpan-pro.github.io/intro.html');
        }
      });
    }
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

    var urlAction = '';
    try {
      var sp = new URLSearchParams(global.location.search || '');
      urlAction = (sp.get('action') || sp.get('tab') || '').toLowerCase();
      if (sp.get('demo') === '1') urlAction = 'demo';
      if (urlAction && global.history && global.history.replaceState) {
        sp.delete('action');
        sp.delete('tab');
        sp.delete('demo');
        var restQs = sp.toString();
        var cleanUrl = global.location.pathname + (restQs ? ('?' + restQs) : '') + (global.location.hash || '');
        global.history.replaceState(null, '', cleanUrl);
      }
    } catch (e) {}

    Promise.all([
      Api.detectCloudServer().catch(function () {}),
      Api.fetchPlatformPublic().catch(function () {})
    ]).then(function () {
      var sess = State.getSession();
      var hasRealUser = !!(sess && State.getCurrentUser() && !State.isDemoSandbox());

      if (urlAction === 'register') {
        if (hasRealUser) {
          enterMainApp();
          U.toast('您当前已登录正式账本；如需新开其他企业账本，请先退出当前账号', 'info');
        } else {
          if (sess) State.clearSession();
          renderAuthScreen('register');
        }
        return;
      }

      if (urlAction === 'demo') {
        Api.login('DEMO2026', 'boss', '123456').then(function () {
          U.toast('已进入本地独立演示沙盒（数据仅存本机）', 'success');
          enterMainApp();
        }).catch(function () {
          renderAuthScreen('login');
        });
        return;
      }

      if (urlAction === 'login') {
        if (hasRealUser) {
          enterMainApp();
        } else {
          if (sess) State.clearSession();
          renderAuthScreen('login');
        }
        return;
      }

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
    openGuideModal: openGuideModal,
    promptPwaInstall: promptPwaInstall,
    logout: logout
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
