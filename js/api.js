/* ==========================================================================
   金算盘 Pro — Dual-Engine API & Incremental Cloud Sync Controller
   Supports:
   1) Zero-server Local-First / Demo Mode (GitHub Pages & Offline APK)
   2) Live Cloud REST Server Mode (/api/v1/...) with offline queue & conflict detection
   ========================================================================== */
(function (global) {
  'use strict';
  var JinPan = global.JinPan = global.JinPan || {};
  var U = JinPan.Utils;
  var State = JinPan.State;

  var DEFAULT_CLOUD_API_BASE = 'https://dvwgitdlfkemcdcvijfh.supabase.co/functions/v1/api';
  var _cloudReachable = false;
  var _syncInFlight = false;

  function getApiBase() {
    var cfg = State.getConfig();
    if (cfg.apiBaseUrl) {
      return cfg.apiBaseUrl.replace(/\/+$/, '');
    }
    if (cfg.syncMode === 'local' && cfg.manualLocal) {
      return '';
    }
    return DEFAULT_CLOUD_API_BASE;
  }

  function isCloudMode() {
    var cfg = State.getConfig();
    return cfg.syncMode === 'cloud' && _cloudReachable;
  }

  function httpJson(method, path, body, opts) {
    var base = (opts && opts.baseUrl !== undefined) ? opts.baseUrl.replace(/\/+$/, '') : getApiBase();
    var url = base + path;
    var headers = { 'Content-Type': 'application/json' };
    var sess = State.getSession();
    if (sess && sess.token) {
      headers['Authorization'] = 'Bearer ' + sess.token;
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, (opts && opts.timeoutMs) || 8000) : null;
    return fetch(url, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.error || data.message || ('HTTP ' + res.status));
          err.status = res.status;
          err.data = data;
          if (res.status === 402 && data.license) {
            State.setLicense(data.license);
            if (JinPan.App && JinPan.App.updateLicenseBadge) JinPan.App.updateLicenseBadge();
            if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
          }
          throw err;
        }
        return data;
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  /**
   * Auto-detect if same-origin /api/v1/health or configured/default Supabase cloud URL is alive
   */
  function detectCloudServer(customUrl) {
    var cfg = State.getConfig();
    if (customUrl === undefined && cfg.syncMode === 'local' && cfg.manualLocal) {
      _cloudReachable = false;
      return Promise.resolve({ ok: false, reason: 'manual_local' });
    }
    var proto = global.location ? global.location.protocol : '';
    var host = global.location ? global.location.hostname : '';
    var isLocalHost = (host === 'localhost' || host === '127.0.0.1');
    var base = customUrl !== undefined ? customUrl.replace(/\/+$/, '') : (cfg.apiBaseUrl ? cfg.apiBaseUrl.replace(/\/+$/, '') : '');

    // If no custom URL on static/APK host, default directly to the live Supabase Cloud Edge API
    if (!base && (!isLocalHost || proto === 'file:' || host === 'appassets.androidplatform.net' || host.endsWith('github.io'))) {
      base = DEFAULT_CLOUD_API_BASE;
    }

    function probe(targetBase) {
      return httpJson('GET', '/api/v1/health', null, { baseUrl: targetBase, timeoutMs: 4500 }).then(function (res) {
        _cloudReachable = !!(res && (res.status === 'ok' || res.ok));
        if (_cloudReachable) {
          State.updateConfig({ syncMode: 'cloud', apiBaseUrl: targetBase, manualLocal: false });
        }
        return { ok: _cloudReachable, info: res, baseUrl: targetBase };
      });
    }

    return probe(base).catch(function () {
      if (!customUrl && base !== DEFAULT_CLOUD_API_BASE) {
        return probe(DEFAULT_CLOUD_API_BASE).catch(function () {
          _cloudReachable = false;
          return { ok: false };
        });
      }
      _cloudReachable = false;
      return { ok: false };
    });
  }

  function publicUser(user) {
    if (!user) return user;
    var copy = U.clone(user);
    delete copy.password;
    return copy;
  }

  /* ---------- Auth: Login & Register ---------- */
  function login(companyCode, username, password) {
    var code = String(companyCode || 'DEMO2026').replace(/\s+/g, '').toUpperCase();
    var uname = String(username || '').trim();
    var pwd = String(password || '');

    // DEMO2026 runs strictly as an isolated Pure Local Sandbox (zero cloud pollution or quota usage)
    if (code === 'DEMO2026') {
      return new Promise(function (resolve, reject) {
        var db = State.getDb();
        if (!db.tenants.DEMO2026 || db.tenants.DEMO2026._sandbox_v !== State.SANDBOX_VERSION) {
          db.tenants.DEMO2026 = State.createDemoTenantData();
          State.saveDb();
        }
        var bucket = db.tenants.DEMO2026;
        var user = (bucket.users || []).find(function (u) {
          return u.username === uname && u.status !== 'disabled';
        });
        if (!user || user.password !== pwd) {
          return reject(new Error('演示账号或密码不正确（演示密码均为 123456）'));
        }
        State.setSession({
          companyCode: 'DEMO2026',
          token: 'sandbox_' + U.genId('TK'),
          user: publicUser(user),
          mode: 'sandbox'
        });
        resolve({ user: user, tenant: bucket.tenant, stores: bucket.stores, sandbox: true });
      });
    }

    if (isCloudMode()) {
      return httpJson('POST', '/api/v1/auth/login', {
        company_code: code,
        invite_code: code,
        username: uname,
        password: pwd
      }).then(function (res) {
        var invCode = (res.tenant && res.tenant.invite_code) || code;
        State.ensureTenantBucket(invCode, res.tenant, res.stores);
        State.setSession({
          companyCode: invCode,
          token: res.token,
          user: publicUser(res.user),
          license: res.license || null,
          mode: 'cloud'
        });
        if (res.license) State.setLicense(res.license);
        // Push any queued offline ops for this tenant BEFORE full pull so offline orders are never overwritten
        var curBucket = State.getTenantBucket();
        var hasPending = !!(curBucket && curBucket.pending_ops && curBucket.pending_ops.length > 0);
        var prePush = hasPending ? syncPush().catch(function () { return null; }) : Promise.resolve();
        return prePush.then(function () {
          var stillPending = !!(curBucket && curBucket.pending_ops && curBucket.pending_ops.length > 0);
          return syncPull(!stillPending).then(function () { return res; }).catch(function () { return res; });
        });
      });
    }

    // Local multi-tenant auth
    return new Promise(function (resolve, reject) {
      var db = State.getDb();
      var bucket = db.tenants[code];
      if (!bucket) {
        return reject(new Error('未找到企业邀请码「' + code + '」，请检查或先注册开户'));
      }
      var user = (bucket.users || []).find(function (u) {
        return u.username === uname && u.status !== 'disabled';
      });
      if (!user || user.password !== pwd) {
        return reject(new Error('账号或密码不正确'));
      }
      State.setSession({
        companyCode: code,
        token: 'local_' + U.genId('TK'),
        user: U.clone(user),
        mode: 'local'
      });
      resolve({ user: user, tenant: bucket.tenant, stores: bucket.stores });
    });
  }

  function register(payload) {
    if (isCloudMode()) {
      return httpJson('POST', '/api/v1/auth/register', payload).then(function (res) {
        var code = (res.tenant && res.tenant.invite_code) || payload.invite_code;
        State.ensureTenantBucket(code, res.tenant, res.stores);
        State.setSession({
          companyCode: code,
          token: res.token,
          user: publicUser(res.user),
          license: res.license || null,
          mode: 'cloud'
        });
        if (res.license) State.setLicense(res.license);
        // Push any queued offline ops for this tenant BEFORE full pull so offline orders are never overwritten
        var curBucket = State.getTenantBucket();
        var hasPending = !!(curBucket && curBucket.pending_ops && curBucket.pending_ops.length > 0);
        var prePush = hasPending ? syncPush().catch(function () { return null; }) : Promise.resolve();
        return prePush.then(function () {
          var stillPending = !!(curBucket && curBucket.pending_ops && curBucket.pending_ops.length > 0);
          return syncPull(!stillPending).then(function () { return res; }).catch(function () { return res; });
        });
      });
    }

    return new Promise(function (resolve, reject) {
      try {
        var res = State.registerLocalTenant(
          payload.company_name,
          payload.display_name,
          payload.username,
          payload.password,
          payload.phone,
          payload.invite_code,
          payload.industry_mode
        );
        State.setSession({
          companyCode: res.code,
          token: 'local_' + U.genId('TK'),
          user: publicUser(res.user),
          mode: 'local'
        });
        resolve(res);
      } catch (e) {
        reject(e);
      }
    });
  }

  /* ---------- Merge Helper for Cloud Pull ---------- */
  function mergeListById(localArr, remoteArr) {
    var map = {};
    (localArr || []).forEach(function (item) { map[item.id] = item; });
    (remoteArr || []).forEach(function (r) {
      var prev = map[r.id];
      if (prev && prev.photo_data && !r.photo_data) {
        r = Object.assign({}, r, { photo_data: prev.photo_data });
      }
      map[r.id] = r;
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  function syncPull(fullReset) {
    if (State.isDemoSandbox()) return Promise.resolve({ skipped: true, sandbox: true });
    var sess = State.getSession();
    var bucket = State.getTenantBucket();
    if (!isCloudMode() || !sess || !sess.token || sess.mode !== 'cloud' || !bucket) {
      return Promise.resolve({ skipped: true });
    }
    var safeReset = !!fullReset && !(bucket.pending_ops && bucket.pending_ops.length > 0);
    var prevVersion = bucket.server_version || 0;
    var since = safeReset ? 0 : prevVersion;
    return httpJson('GET', '/api/v1/sync/pull?since_version=' + since).then(function (data) {
      var changedCount =
        (Array.isArray(data.stores) ? data.stores.length : 0) +
        (Array.isArray(data.zones) ? data.zones.length : 0) +
        (Array.isArray(data.strategies) ? data.strategies.length : 0) +
        (Array.isArray(data.records) ? data.records.length : 0) +
        (Array.isArray(data.payments) ? data.payments.length : 0) +
        (Array.isArray(data.daily_ledger) ? data.daily_ledger.length : 0);
      var versionAdvanced = typeof data.server_version === 'number' && data.server_version > prevVersion;
      var hasChanges = safeReset || changedCount > 0 || versionAdvanced;

      if (data.tenant) bucket.tenant = data.tenant;
      if (data.license) {
        State.setLicense(data.license);
        if (JinPan.App && JinPan.App.updateLicenseBadge) JinPan.App.updateLicenseBadge();
      }
      if (safeReset) {
        var localPhotos = {};
        (bucket.records || []).forEach(function (x) { if (x.photo_data) localPhotos[x.id] = x.photo_data; });
        if (Array.isArray(data.stores)) bucket.stores = data.stores;
        if (Array.isArray(data.zones)) bucket.zones = data.zones;
        if (Array.isArray(data.strategies)) bucket.strategies = data.strategies;
        if (Array.isArray(data.records)) {
          bucket.records = data.records.map(function (r) {
            return (!r.photo_data && localPhotos[r.id]) ? Object.assign({}, r, { photo_data: localPhotos[r.id] }) : r;
          });
        }
        if (Array.isArray(data.payments)) bucket.payments = data.payments;
        if (Array.isArray(data.daily_ledger)) bucket.daily_ledger = data.daily_ledger;
      } else {
        if (Array.isArray(data.stores)) bucket.stores = mergeListById(bucket.stores, data.stores);
        if (Array.isArray(data.zones)) bucket.zones = mergeListById(bucket.zones, data.zones);
        if (Array.isArray(data.strategies)) bucket.strategies = mergeListById(bucket.strategies, data.strategies);
        if (Array.isArray(data.records)) bucket.records = mergeListById(bucket.records, data.records);
        if (Array.isArray(data.payments)) bucket.payments = mergeListById(bucket.payments, data.payments);
        if (Array.isArray(data.daily_ledger)) bucket.daily_ledger = mergeListById(bucket.daily_ledger, data.daily_ledger);
      }
      if (typeof data.server_version === 'number') {
        bucket.server_version = data.server_version;
      }
      State.saveDb();
      State.updateConfig({ lastSyncAt: U.nowIso() });
      // Also refresh users list if boss (when fullReset or remote changes detected)
      if (State.isBoss() && hasChanges) {
        httpJson('GET', '/api/v1/users').then(function (ures) {
          if (Array.isArray(ures.users)) {
            bucket.users = ures.users;
            State.saveDb();
          }
        }).catch(function () {});
      }
      return Object.assign({}, data, { changed: hasChanges, changed_count: changedCount });
    });
  }

  function syncPush() {
    if (State.isDemoSandbox()) return Promise.resolve({ skipped: true, sandbox: true });
    var sess = State.getSession();
    var bucket = State.getTenantBucket();
    if (!isCloudMode() || !sess || sess.mode !== 'cloud' || !bucket) {
      return Promise.resolve({ skipped: true });
    }
    var ops = bucket.pending_ops || [];
    if (!ops.length) return Promise.resolve({ pushed: 0 });

    // Group queued mutations by entity arrays matching /api/v1/sync/push contract
    var body = { zones: [], strategies: [], records: [], payments: [], daily_ledger: [] };
    ops.forEach(function (op) {
      if (body[op.entity] && op.payload) {
        var item = U.clone(op.payload);
        if (op.entity === 'records') delete item.photo_data;
        item.client_version = op.client_version || item.version || 0;
        body[op.entity].push(item);
      }
    });

    return httpJson('POST', '/api/v1/sync/push', body).then(function (res) {
      bucket.pending_ops = [];
      if (Array.isArray(res.conflicts) && res.conflicts.length) {
        bucket.conflicts = (bucket.conflicts || []).concat(res.conflicts);
        U.toast('同步发现 ' + res.conflicts.length + ' 条版本冲突，请在管理设置中查看', 'warn');
      }
      if (typeof res.server_version === 'number') {
        bucket.server_version = res.server_version;
      }
      State.saveDb();
      State.updateConfig({ lastSyncAt: U.nowIso() });
      return res;
    });
  }

  function syncNow(silent) {
    if (_syncInFlight) return Promise.resolve();
    if (State.isDemoSandbox()) {
      if (!silent) U.toast('当前为本地独立演示沙盒，您的操作仅保存在本机，不会影响其他体验者', 'info');
      return Promise.resolve({ mode: 'sandbox' });
    }
    if (!isCloudMode()) {
      if (!silent) U.toast('当前为本地优先模式，数据已实时保存在本地', 'info');
      return Promise.resolve({ mode: 'local' });
    }
    _syncInFlight = true;
    return syncPush()
      .then(function () { return syncPull(false); })
      .then(function (res) {
        _syncInFlight = false;
        if (JinPan.App && JinPan.App.updateSyncBadge) JinPan.App.updateSyncBadge();
        if (!silent) U.toast('云端增量同步完成', 'success');
        return res;
      })
      .catch(function (err) {
        _syncInFlight = false;
        if (JinPan.App && JinPan.App.updateSyncBadge) JinPan.App.updateSyncBadge();
        if (!silent) U.toast('同步暂存本地：' + err.message, 'warn');
        throw err;
      });
  }

  /* ---------- Domain Mutations (Local-First + Cloud Push/Queue) ---------- */
  function stripLocalPhoto(item) {
    if (!item || typeof item !== 'object') return item;
    if (!Object.prototype.hasOwnProperty.call(item, 'photo_data')) return item;
    var copy = Object.assign({}, item);
    delete copy.photo_data;
    return copy;
  }

  function commitMutation(entity, action, item, directApiCall) {
    State.saveDb();
    var sess = State.getSession();
    var queueItem = entity === 'records' ? stripLocalPhoto(item) : item;
    if (isCloudMode() && sess && sess.mode === 'cloud') {
      if (navigator.onLine === false) {
        State.queueOp(entity, action, queueItem);
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        return Promise.resolve({ queued: true });
      }
      var req = typeof directApiCall === 'function' ? directApiCall() : null;
      if (req) {
        return req.then(function (res) {
          if (JinPan.App) JinPan.App.updateSyncBadge();
          return res;
        }).catch(function (err) {
          if (err && (err.status === 400 || err.status === 401 || err.status === 402 || err.status === 403 || err.status === 404 || err.status === 409)) {
            throw err;
          }
          State.queueOp(entity, action, queueItem);
          State.saveDb();
          if (JinPan.App) JinPan.App.updateSyncBadge();
          return { queued: true };
        });
      }
      State.queueOp(entity, action, queueItem);
      State.saveDb();
      return syncPush().catch(function () { return { queued: true }; });
    }
    return Promise.resolve({ local: true });
  }

  function fetchPlatformPublic() {
    var base = getApiBase() || DEFAULT_CLOUD_API_BASE;
    return httpJson('GET', '/api/v1/platform/public', null, { baseUrl: base, timeoutMs: 4000 }).then(function (info) {
      if (info) State.setPlatformPublic(info);
      return info;
    }).catch(function () { return State.getPlatformPublic(); });
  }

  function redeemActivationCode(code) {
    var clean = String(code || '').replace(/\s+/g, '').toUpperCase();
    if (!clean) return Promise.reject(new Error('请输入激活码'));
    if (!isCloudMode()) {
      return detectCloudServer(DEFAULT_CLOUD_API_BASE).then(function (d) {
        if (!d.ok) throw new Error('激活码核销需要联网验证，请检查网络后重试');
        return httpJson('POST', '/api/v1/license/redeem', { code: clean });
      }).then(function (res) {
        if (res.license) State.setLicense(res.license);
        if (JinPan.App && JinPan.App.updateLicenseBadge) JinPan.App.updateLicenseBadge();
        return res;
      });
    }
    return httpJson('POST', '/api/v1/license/redeem', { code: clean }).then(function (res) {
      if (res.license) State.setLicense(res.license);
      if (JinPan.App && JinPan.App.updateLicenseBadge) JinPan.App.updateLicenseBadge();
      return res;
    });
  }

  function isClientRejection(err) {
    return !!(err && (err.status === 400 || err.status === 401 || err.status === 402 || err.status === 403 || err.status === 404 || err.status === 409));
  }

  function outboundRecord(recordId, payload) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return Promise.reject(new Error('试用或套餐已到期，请先输入激活码解锁'));
    }
    var bucket = State.getTenantBucket();
    var u = State.getCurrentUser();
    var rec = bucket.records.find(function (r) { return r.id === recordId; });
    if (!rec) return Promise.reject(new Error('单据不存在'));
    var outQty = U.round3(U.num(payload.outbound_qty, 0));
    if (outQty <= 0) return Promise.reject(new Error('出库数量必须大于 0'));
    var st = U.getStockStats(rec);
    if (outQty > st.remainingQty + 0.0001) {
      return Promise.reject(new Error('出库数量不能超过当前在库剩余数量（当前余 ' + U.fmtQty(st.remainingQty) + ' ' + st.dispUnit + '）'));
    }

    var prevRecSnapshot = U.clone(rec);
    var now = U.nowIso();
    var outDate = payload.outbound_date || U.todayStr();
    var buyerName = String(payload.buyer_name || '').trim();
    var payMethod = payload.pay_method || '微信转账';
    var outNotes = String(payload.notes || '').trim();
    var saleAmt = U.round2(payload.sale_amount || 0);
    if (saleAmt < 0) return Promise.reject(new Error('出库金额不能为负数'));
    var unpaidShip = U.isUnpaidMethod(payMethod);
    if (!unpaidShip && saleAmt > 0 && !State.isBoss() && !State.getPerms().can_record_payment) {
      return Promise.reject(new Error('当前账号无权登记回款，请改选「暂未收款（先出货）」'));
    }
    if (unpaidShip) saleAmt = 0;
    var logId = U.genId('OB');
    var payId = saleAmt > 0 ? U.genId('PAY') : '';

    var newShipped = U.round3(Math.min(st.totalQty, st.shippedQty + outQty));
    var newRem = U.round3(Math.max(0, st.totalQty - newShipped));
    rec.shipped_qty = newShipped;
    rec.remaining_qty = newRem;
    rec.stock_status = newRem <= 0.0001 ? '已出货' : (newShipped > 0 ? '部分出货' : '在库');
    rec.outbound_logs = Array.isArray(rec.outbound_logs) ? rec.outbound_logs.slice() : [];
    var logEntry = {
      id: logId,
      date: outDate,
      qty: outQty,
      unit: rec.weight_unit || 'kg',
      buyer: buyerName,
      sale_amount: saleAmt,
      pay_method: payMethod,
      notes: outNotes,
      operator: (u && u.display_name) || '',
      payment_id: payId,
      created_at: now
    };
    rec.outbound_logs.unshift(logEntry);
    rec.version = (rec.version || 1) + 1;
    rec.updated_at = now;

    var createdPayObj = null;
    if (!unpaidShip && saleAmt > 0) {
      createdPayObj = {
        id: payId,
        tenant_id: bucket.tenant.id,
        store_id: rec.store_id,
        record_id: rec.id,
        client_name: buyerName || rec.client_name || '出货买家',
        direction: 'receivable_in',
        pay_type: 'collection',
        amount: saleAmt,
        pay_method: payMethod,
        pay_date: outDate,
        operator_id: u.id,
        operator_name: u.display_name,
        notes: '分批出库 ' + U.fmtQty(outQty) + ' ' + st.dispUnit + '（' + (rec.part_number || rec.item_name) + '）' + (outNotes ? (' · ' + outNotes) : ''),
        version: 1,
        created_at: now,
        updated_at: now,
        deleted: 0
      };
      bucket.payments.unshift(createdPayObj);
    }
    State.saveDb();
    var sess = State.getSession();
    if (isCloudMode() && sess && sess.mode === 'cloud') {
      if (navigator.onLine === false) {
        State.queueOp('records', 'update', stripLocalPhoto(rec));
        if (createdPayObj) State.queueOp('payments', 'create', createdPayObj);
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        return Promise.resolve({ record: rec, log: logEntry, queued: true });
      }
      var cloudBody = Object.assign({}, payload, { log_id: logId, payment_id: payId, sale_amount: saleAmt, pay_method: payMethod });
      return httpJson('POST', '/api/v1/records/' + encodeURIComponent(recordId) + '/outbound', cloudBody).then(function (res) {
        if (res && res.record) Object.assign(rec, res.record);
        if (res && res.payment && createdPayObj) Object.assign(createdPayObj, res.payment);
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        return res;
      }).catch(function (err) {
        if (isClientRejection(err)) {
          // Roll back local optimistic stock deduction & collection payment on server rejection
          Object.assign(rec, prevRecSnapshot);
          if (createdPayObj) {
            var pi = bucket.payments.findIndex(function (x) { return x.id === createdPayObj.id; });
            if (pi !== -1) bucket.payments.splice(pi, 1);
          }
          State.saveDb();
          throw err;
        }
        State.queueOp('records', 'update', stripLocalPhoto(rec));
        if (createdPayObj) State.queueOp('payments', 'create', createdPayObj);
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        return { record: rec, log: logEntry, queued: true };
      });
    }
    return Promise.resolve({ record: rec, log: logEntry });
  }

  function undoOutboundLog(recordId, logId) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return Promise.reject(new Error('试用或套餐已到期，请先输入激活码解锁'));
    }
    var bucket = State.getTenantBucket();
    var rec = bucket.records.find(function (r) { return r.id === recordId; });
    if (!rec) return Promise.reject(new Error('单据不存在'));
    var logs = Array.isArray(rec.outbound_logs) ? rec.outbound_logs : [];
    var target = logs.find(function (lg) { return lg && lg.id === logId; });
    if (!target) return Promise.reject(new Error('未找到该笔出库记录'));

    var prevRecSnapshot = U.clone(rec);
    var st = U.getStockStats(rec);
    var undoQty = U.round3(U.num(target.qty, 0));
    var newShipped = U.round3(Math.max(0, st.shippedQty - undoQty));
    var newRem = U.round3(Math.min(st.totalQty, Math.max(0, st.totalQty - newShipped)));
    rec.shipped_qty = newShipped;
    rec.remaining_qty = newRem;
    rec.stock_status = (newRem <= 0.0001 && st.totalQty > 0) ? '已出货' : (newShipped > 0.0001 ? '部分出货' : '在库');
    rec.outbound_logs = logs.filter(function (lg) { return lg && lg.id !== logId; });
    rec.version = (rec.version || 1) + 1;
    rec.updated_at = U.nowIso();

    var linkedPay = target.payment_id ? bucket.payments.find(function (p) { return p.id === target.payment_id; }) : null;
    var prevPaySnapshot = linkedPay ? U.clone(linkedPay) : null;
    if (linkedPay) {
      linkedPay.deleted = 1;
      linkedPay.updated_at = rec.updated_at;
    }
    State.saveDb();
    var sess = State.getSession();
    if (isCloudMode() && sess && sess.mode === 'cloud') {
      if (navigator.onLine === false) {
        State.queueOp('records', 'update', stripLocalPhoto(rec));
        if (linkedPay) State.queueOp('payments', 'delete', linkedPay);
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        return Promise.resolve({ record: rec, undone_log: target, queued: true });
      }
      return httpJson('DELETE', '/api/v1/records/' + encodeURIComponent(recordId) + '/outbound/' + encodeURIComponent(logId)).then(function (res) {
        if (res && res.record) Object.assign(rec, res.record);
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        return res;
      }).catch(function (err) {
        if (isClientRejection(err)) {
          Object.assign(rec, prevRecSnapshot);
          if (linkedPay && prevPaySnapshot) Object.assign(linkedPay, prevPaySnapshot);
          State.saveDb();
          throw err;
        }
        State.queueOp('records', 'update', stripLocalPhoto(rec));
        if (linkedPay) State.queueOp('payments', 'delete', linkedPay);
        State.saveDb();
        if (JinPan.App) JinPan.App.updateSyncBadge();
        return { record: rec, undone_log: target, queued: true };
      });
    }
    return Promise.resolve({ record: rec, undone_log: target });
  }

  function saveRecord(rec, isNew, initialPayment) {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return Promise.reject(new Error('试用或套餐已到期，请先输入激活码解锁'));
    }
    var bucket = State.getTenantBucket();
    var u = State.getCurrentUser();
    var now = U.nowIso();
    var wValNum = U.round3(U.num(rec.weight_value, 0));
    if (!rec.item_name || wValNum <= 0) {
      return Promise.reject(new Error('请填写货品名称和大于 0 的数量/重量'));
    }
    var initPayAmt = (isNew && initialPayment && U.num(initialPayment.amount, 0) > 0) ? U.round2(initialPayment.amount) : 0;
    if (initPayAmt > 0 && !State.isBoss() && !State.getPerms().can_record_payment) {
      return Promise.reject(new Error('当前账号无权登记收付款，请选择「先欠着」或联系老板开启收付款权限'));
    }

    var prevIdx = isNew ? -1 : bucket.records.findIndex(function (r) { return r.id === rec.id; });
    var prevSnapshot = (!isNew && prevIdx !== -1) ? U.clone(bucket.records[prevIdx]) : null;

    rec.tenant_id = bucket.tenant.id;
    rec.business_type = rec.business_type === 'inventory' ? 'inventory' : 'scrap';
    rec.weight_value = wValNum;
    rec.weight_kg = U.isWeightUnit(rec.weight_unit) ? U.toKg(wValNum, rec.weight_unit) : 0;
    rec.amount = U.round2(rec.amount);
    rec.unit_price_per_kg = U.round6(rec.unit_price_per_kg);
    if (rec.photo_data !== undefined) {
      rec.photo_data = U.safePhotoUrl(rec.photo_data);
    }
    if (rec.amount < 0 || rec.unit_price_per_kg < 0) {
      return Promise.reject(new Error('单价和总额不能为负数'));
    }
    if (rec.weight_unit !== '批') {
      var qtyBase = U.calcQtyForAmount(wValNum, rec.weight_unit);
      if (rec.unit_price_per_kg > 0 && rec.amount > 0) {
        var expectAmt = U.round2(qtyBase * rec.unit_price_per_kg);
        var tol = U.amountTolerance(wValNum, rec.weight_unit);
        if (Math.abs(rec.amount - expectAmt) > tol) {
          return Promise.reject(new Error('总额与数量×单价差距过大（按单价应为 ' + expectAmt.toFixed(2) + ' 元）'));
        }
      } else if (rec.unit_price_per_kg > 0) {
        rec.amount = U.round2(qtyBase * rec.unit_price_per_kg);
      } else if (rec.amount > 0 && qtyBase > 0) {
        rec.unit_price_per_kg = U.round6(rec.amount / qtyBase);
      }
    }
    if (initPayAmt > rec.amount + 0.001) {
      return Promise.reject(new Error('付款金额不能超过本单总额'));
    }
    rec.outbound_logs = Array.isArray(rec.outbound_logs) ? rec.outbound_logs.slice() : [];

    if (isNew) {
      if (rec.stock_status === '已出货') {
        rec.shipped_qty = wValNum;
        rec.remaining_qty = 0;
        if (rec.outbound_logs.length === 0 && wValNum > 0) {
          rec.outbound_logs.push({
            id: U.genId('OB'),
            date: rec.receive_date || U.todayStr(),
            qty: wValNum,
            unit: rec.weight_unit || 'kg',
            buyer: '',
            sale_amount: 0,
            pay_method: '微信转账',
            notes: '开单直接标记已出货',
            operator: (u && u.display_name) || '',
            payment_id: '',
            created_at: now
          });
        }
      } else {
        rec.shipped_qty = 0;
        rec.remaining_qty = wValNum;
      }
    } else if (prevSnapshot) {
      var prevSt = U.getStockStats(prevSnapshot);
      var hasPriorOutbound = prevSt.shippedQty > 0.0001 || prevSt.logs.length > 0;
      if (hasPriorOutbound) {
        var prevUnit = prevSnapshot.weight_unit === '斤' ? 'jin' : (prevSnapshot.weight_unit || '');
        var nextUnit = rec.weight_unit === '斤' ? 'jin' : (rec.weight_unit || '');
        if (prevUnit !== nextUnit) {
          return Promise.reject(new Error('该单据已有出库记录，不能再修改单位'));
        }
        if (wValNum < prevSt.shippedQty - 0.0001) {
          return Promise.reject(new Error('新入库总量不能小于已出库数量（当前已出 ' + U.fmtQty(prevSt.shippedQty) + ' ' + prevSt.dispUnit + '）'));
        }
        if (rec.stock_status === '已出货' && prevSt.remainingQty > 0.0001) {
          return Promise.reject(new Error('该单据已有分批出库记录且尚有剩余库存，请通过工作台「出库」扣减剩余数量，避免库存与出库明细不符'));
        }
        if (rec.stock_status === '在库' && prevSt.shippedQty > 0.0001) {
          return Promise.reject(new Error('该单据已有出库记录，如需恢复在库请点「记录 → 撤销」退回对应出库批次'));
        }
        rec.outbound_logs = prevSt.logs.slice();
        rec.shipped_qty = prevSt.shippedQty;
        rec.remaining_qty = U.round3(Math.max(0, wValNum - prevSt.shippedQty));
        rec.stock_status = (rec.remaining_qty <= 0.0001 && wValNum > 0) ? '已出货' : (rec.shipped_qty > 0.0001 ? '部分出货' : '在库');
      } else {
        if (rec.stock_status === '已出货') {
          rec.shipped_qty = wValNum;
          rec.remaining_qty = 0;
          rec.outbound_logs = [{
            id: U.genId('OB'),
            date: U.todayStr(),
            qty: wValNum,
            unit: rec.weight_unit || 'kg',
            buyer: '',
            sale_amount: 0,
            pay_method: '微信转账',
            notes: '编辑单据标记全部出货',
            operator: (u && u.display_name) || '',
            payment_id: '',
            created_at: now
          }];
        } else {
          rec.shipped_qty = 0;
          rec.remaining_qty = wValNum;
          rec.stock_status = rec.stock_status === '待检' ? '待检' : '在库';
        }
      }
    }

    rec.updated_at = now;
    rec.version = (rec.version || 0) + 1;

    if (isNew) {
      rec.id = rec.id || U.genId(rec.business_type === 'inventory' ? 'KC' : 'SH');
      rec.created_at = now;
      rec.salesperson_id = rec.salesperson_id || u.id;
      rec.salesperson_name = rec.salesperson_name || u.display_name;
      rec.paid_amount = 0;
      rec.debt_amount = rec.amount;
      rec.settle_status = '未结算';
      rec.deleted = 0;
      bucket.records.unshift(rec);

      var rollbackNew = function (payIdToDel) {
        var ri = bucket.records.findIndex(function (x) { return x.id === rec.id; });
        if (ri !== -1) bucket.records.splice(ri, 1);
        if (payIdToDel) {
          var pi = bucket.payments.findIndex(function (x) { return x.id === payIdToDel; });
          if (pi !== -1) bucket.payments.splice(pi, 1);
        }
        State.saveDb();
      };

      if (initPayAmt > 0) {
        var payObj = {
          id: U.genId('PAY'),
          tenant_id: bucket.tenant.id,
          store_id: rec.store_id,
          record_id: rec.id,
          client_name: rec.client_name,
          direction: 'payable_out',
          pay_type: initPayAmt >= rec.amount && rec.amount > 0 ? 'full' : 'deposit',
          amount: initPayAmt,
          pay_method: initialPayment.pay_method || '微信转账',
          pay_date: rec.receive_date || U.todayStr(),
          operator_id: u.id,
          operator_name: u.display_name,
          notes: initialPayment.notes || (initPayAmt >= rec.amount && rec.amount > 0 ? '开单即结清' : '开单首笔定金'),
          version: 1,
          created_at: now,
          updated_at: now,
          deleted: 0
        };
        bucket.payments.unshift(payObj);
        State.recalcRecordFinancials(rec.id);
        State.saveDb();

        var sess = State.getSession();
        if (isCloudMode() && sess && sess.mode === 'cloud') {
          if (navigator.onLine === false) {
            State.queueOp('records', 'create', stripLocalPhoto(rec));
            State.queueOp('payments', 'create', payObj);
            State.saveDb();
            if (JinPan.App) JinPan.App.updateSyncBadge();
            return Promise.resolve(rec);
          }
          var atomicPayload = Object.assign({}, stripLocalPhoto(rec), { initial_payment: payObj });
          return httpJson('POST', '/api/v1/records', atomicPayload).then(function (res) {
            if (res && res.record) Object.assign(rec, res.record);
            if (res && res.payment) Object.assign(payObj, res.payment);
            State.saveDb();
            if (JinPan.App) JinPan.App.updateSyncBadge();
            return rec;
          }).catch(function (err) {
            if (isClientRejection(err)) {
              rollbackNew(payObj.id);
              throw err;
            }
            State.queueOp('records', 'create', stripLocalPhoto(rec));
            State.queueOp('payments', 'create', payObj);
            State.saveDb();
            if (JinPan.App) JinPan.App.updateSyncBadge();
            return rec;
          });
        }
        return Promise.resolve(rec);
      }

      State.recalcRecordFinancials(rec.id);
      return commitMutation('records', 'create', rec, function () {
        return httpJson('POST', '/api/v1/records', stripLocalPhoto(rec));
      }).then(function (res) {
        if (res && res.record) { Object.assign(rec, res.record); State.saveDb(); }
        return rec;
      }).catch(function (err) {
        rollbackNew(null);
        throw err;
      });
    } else {
      if (prevIdx !== -1) bucket.records[prevIdx] = rec;
      State.recalcRecordFinancials(rec.id);
      return commitMutation('records', 'update', rec, function () {
        return httpJson('PUT', '/api/v1/records/' + encodeURIComponent(rec.id), stripLocalPhoto(rec));
      }).then(function (res) {
        if (res && res.record) { Object.assign(rec, res.record); State.saveDb(); }
        return rec;
      }).catch(function (err) {
        if (prevIdx !== -1 && prevSnapshot) {
          bucket.records[prevIdx] = prevSnapshot;
          State.recalcRecordFinancials(rec.id);
          State.saveDb();
        }
        throw err;
      });
    }
  }

  function checkWriteLicense() {
    if (State.isLicenseLocked()) {
      if (JinPan.App && JinPan.App.openLicenseModal) JinPan.App.openLicenseModal(true);
      return Promise.reject(new Error('试用或套餐已到期，请先输入激活码解锁'));
    }
    return null;
  }

  function deleteRecord(recordId) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板有权删除历史单据'));
    var bucket = State.getTenantBucket();
    var rec = bucket.records.find(function (r) { return r.id === recordId; });
    if (!rec) return Promise.resolve();
    var prevSnap = U.clone(rec);
    rec.deleted = 1;
    rec.version = (rec.version || 0) + 1;
    rec.updated_at = U.nowIso();
    var removedPays = [];
    bucket.payments.forEach(function (p) {
      if (!p.deleted && p.record_id === recordId) {
        removedPays.push({ item: p, snap: U.clone(p) });
        p.deleted = 1;
        p.version = (p.version || 0) + 1;
        p.updated_at = rec.updated_at;
      }
    });
    return commitMutation('records', 'delete', rec, function () {
      return httpJson('DELETE', '/api/v1/records/' + encodeURIComponent(recordId));
    }).then(function (res) {
      if (!removedPays.length) return res;
      if (res && res.queued) {
        removedPays.forEach(function (x) { State.queueOp('payments', 'delete', x.item); });
        return res;
      }
      if (!(isCloudMode() && State.getSession() && State.getSession().mode === 'cloud')) return res;
      return Promise.all(removedPays.map(function (x) {
        return httpJson('DELETE', '/api/v1/payments/' + encodeURIComponent(x.item.id)).catch(function () {
          State.queueOp('payments', 'delete', x.item);
        });
      })).then(function () { return res; });
    }).catch(function (err) {
      Object.assign(rec, prevSnap);
      removedPays.forEach(function (x) { Object.assign(x.item, x.snap); });
      State.saveDb();
      throw err;
    });
  }

  function addPayment(pay) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    var bucket = State.getTenantBucket();
    var u = State.getCurrentUser();
    var now = U.nowIso();
    var obj = Object.assign({
      id: U.genId('PAY'),
      tenant_id: bucket.tenant.id,
      store_id: pay.store_id || u.store_id,
      record_id: pay.record_id || '',
      client_name: pay.client_name || '',
      direction: pay.direction || 'payable_out',
      pay_type: pay.pay_type || 'installment',
      amount: U.round2(pay.amount),
      pay_method: pay.pay_method || '微信转账',
      pay_date: pay.pay_date || U.todayStr(),
      operator_id: u.id,
      operator_name: u.display_name,
      notes: pay.notes || '',
      version: 1,
      created_at: now,
      updated_at: now,
      deleted: 0
    }, pay);
    obj.amount = U.round2(obj.amount);
    if (!(obj.amount > 0)) return Promise.reject(new Error('付款金额必须大于 0'));
    if (obj.record_id && obj.direction === 'payable_out') {
      var recPay = bucket.records.find(function (r) { return r.id === obj.record_id && !r.deleted; });
      if (recPay) {
        var paidAlready = bucket.payments.filter(function (p) {
          return !p.deleted && p.record_id === obj.record_id && p.direction === 'payable_out';
        }).reduce(function (s, p) { return s + U.num(p.amount, 0); }, 0);
        if (paidAlready + obj.amount > U.num(recPay.amount, 0) + 0.001) {
          return Promise.reject(new Error('付款金额不能超过本单未付余额'));
        }
      }
    }
    bucket.payments.unshift(obj);
    if (obj.record_id && obj.direction === 'payable_out') {
      State.recalcRecordFinancials(obj.record_id);
    }
    return commitMutation('payments', 'create', obj, function () {
      return httpJson('POST', '/api/v1/payments', obj);
    }).then(function () { return obj; }).catch(function (err) {
      var pi = bucket.payments.findIndex(function (x) { return x.id === obj.id; });
      if (pi !== -1) bucket.payments.splice(pi, 1);
      if (obj.record_id && obj.direction === 'payable_out') State.recalcRecordFinancials(obj.record_id);
      State.saveDb();
      throw err;
    });
  }

  function deletePayment(paymentId) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板有权撤销资金流水'));
    var bucket = State.getTenantBucket();
    var p = bucket.payments.find(function (x) { return x.id === paymentId; });
    if (!p) return Promise.resolve();
    var prevSnap = U.clone(p);
    p.deleted = 1;
    p.version = (p.version || 0) + 1;
    p.updated_at = U.nowIso();
    if (p.record_id && p.direction === 'payable_out') {
      State.recalcRecordFinancials(p.record_id);
    }
    if (p.record_id && p.direction === 'receivable_in') {
      var recHit = bucket.records.find(function (r) { return r.id === p.record_id; });
      if (recHit && Array.isArray(recHit.outbound_logs)) {
        recHit.outbound_logs.forEach(function (lg) {
          if (lg && lg.payment_id === p.id) {
            lg.sale_amount = 0;
            lg.pay_method = '暂未收款';
            lg.payment_id = '';
          }
        });
        recHit.updated_at = p.updated_at;
        State.saveDb();
      }
    }
    return commitMutation('payments', 'delete', p, function () {
      return httpJson('DELETE', '/api/v1/payments/' + encodeURIComponent(paymentId));
    }).catch(function (err) {
      Object.assign(p, prevSnap);
      if (p.record_id && p.direction === 'payable_out') State.recalcRecordFinancials(p.record_id);
      State.saveDb();
      throw err;
    });
  }

  function calculateStrategy(strategy, metalGrade, weightKg, clientTier, overrideBasePrice) {
    if (!strategy) return Promise.resolve({ unit_price_per_kg: 0, amount: 0, snapshot: '' });
    var ov = U.num(overrideBasePrice, 0);
    var sess = State.getSession();
    if (isCloudMode() && sess && sess.mode === 'cloud' && (strategy.redacted || strategy.cost_hidden)) {
      return httpJson('POST', '/api/v1/strategies/calculate', {
        strategy_id: strategy.id,
        metal_grade: U.num(metalGrade, strategy.default_grade || 0),
        weight_kg: U.num(weightKg, 1),
        client_tier: clientTier || 'normal',
        override_base_price: ov > 0 ? ov : undefined
      });
    }
    var quote = JinPan.Market ? JinPan.Market.getQuote(strategy.metal_symbol) : null;
    var r = U.calcStrategyPrice(strategy, quote, metalGrade, clientTier, ov > 0 ? ov : undefined);
    r.amount = U.round2(r.unit_price_per_kg * U.num(weightKg, 0));
    return Promise.resolve(r);
  }

  function saveStrategy(st, isNew) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板可配置价格策略'));
    var bucket = State.getTenantBucket();
    var now = U.nowIso();
    st.tenant_id = bucket.tenant.id;
    st.updated_at = now;
    st.version = (st.version || 0) + 1;
    var prevStrategy = null;
    if (isNew) {
      st.id = st.id || U.genId('ps_');
      st.deleted = 0;
      bucket.strategies.push(st);
    } else {
      var idx = bucket.strategies.findIndex(function (x) { return x.id === st.id; });
      if (idx !== -1) {
        prevStrategy = U.clone(bucket.strategies[idx]);
        bucket.strategies[idx] = st;
      }
    }
    return commitMutation('strategies', isNew ? 'create' : 'update', st, function () {
      return isNew
        ? httpJson('POST', '/api/v1/strategies', st)
        : httpJson('PUT', '/api/v1/strategies/' + encodeURIComponent(st.id), st);
    }).catch(function (err) {
      if (isClientRejection(err)) {
        if (isNew) {
          bucket.strategies = bucket.strategies.filter(function (x) { return x.id !== st.id; });
        } else if (prevStrategy) {
          var back = bucket.strategies.findIndex(function (x) { return x.id === st.id; });
          if (back !== -1) bucket.strategies[back] = prevStrategy;
        }
        State.saveDb();
      }
      throw err;
    });
  }

  function saveDailyEntry(entry, isNew) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    var bucket = State.getTenantBucket();
    var u = State.getCurrentUser();
    var now = U.nowIso();
    bucket.daily_ledger = bucket.daily_ledger || [];
    var et = entry.entry_type === 'income' ? 'income' : 'expense';
    var obj = Object.assign({
      id: entry.id || U.genId('DL'),
      tenant_id: bucket.tenant.id,
      user_id: u.id,
      entry_type: et,
      category: entry.category || (et === 'income' ? '其他收入' : '其他支出'),
      amount: U.round2(entry.amount),
      account: entry.account || '微信',
      entry_date: entry.entry_date || U.todayStr(),
      note: entry.note || '',
      version: (entry.version || 0) + 1,
      created_at: entry.created_at || now,
      updated_at: now,
      deleted: 0
    }, entry);
    obj.amount = U.round2(obj.amount);
    obj.updated_at = now;
    obj.version = (entry.version || 0) + 1;
    if (isNew) {
      obj.deleted = 0;
      bucket.daily_ledger.unshift(obj);
      return commitMutation('daily_ledger', 'create', obj, function () {
        return httpJson('POST', '/api/v1/daily-ledger', obj);
      }).then(function () { return obj; }).catch(function (err) {
        var di = bucket.daily_ledger.findIndex(function (x) { return x.id === obj.id; });
        if (di !== -1) bucket.daily_ledger.splice(di, 1);
        State.saveDb();
        throw err;
      });
    } else {
      var idx = bucket.daily_ledger.findIndex(function (x) { return x.id === obj.id; });
      var prevD = idx !== -1 ? U.clone(bucket.daily_ledger[idx]) : null;
      if (idx !== -1) bucket.daily_ledger[idx] = obj;
      return commitMutation('daily_ledger', 'update', obj, function () {
        return httpJson('PUT', '/api/v1/daily-ledger/' + encodeURIComponent(obj.id), obj);
      }).then(function () { return obj; }).catch(function (err) {
        if (idx !== -1 && prevD) bucket.daily_ledger[idx] = prevD;
        State.saveDb();
        throw err;
      });
    }
  }

  function deleteDailyEntry(entryId) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    var bucket = State.getTenantBucket();
    bucket.daily_ledger = bucket.daily_ledger || [];
    var item = bucket.daily_ledger.find(function (x) { return x.id === entryId; });
    if (!item) return Promise.resolve();
    var prevSnap = U.clone(item);
    item.deleted = 1;
    item.version = (item.version || 0) + 1;
    item.updated_at = U.nowIso();
    return commitMutation('daily_ledger', 'delete', item, function () {
      return httpJson('DELETE', '/api/v1/daily-ledger/' + encodeURIComponent(entryId));
    }).catch(function (err) {
      Object.assign(item, prevSnap);
      State.saveDb();
      throw err;
    });
  }

  function deleteStrategy(id) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板可删除价格策略'));
    var bucket = State.getTenantBucket();
    var st = bucket.strategies.find(function (x) { return x.id === id; });
    if (!st) return Promise.resolve();
    st.deleted = 1;
    st.version = (st.version || 0) + 1;
    st.updated_at = U.nowIso();
    var prevStrategy = U.clone(st);
    prevStrategy.deleted = 0;
    return commitMutation('strategies', 'delete', st, function () {
      return httpJson('DELETE', '/api/v1/strategies/' + encodeURIComponent(id));
    }).catch(function (err) {
      if (isClientRejection(err)) {
        Object.assign(st, prevStrategy);
        State.saveDb();
      }
      throw err;
    });
  }

  function saveZone(zone, isNew, oldName) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板可管理货区'));
    var bucket = State.getTenantBucket();
    var now = U.nowIso();
    zone.tenant_id = bucket.tenant.id;
    zone.updated_at = now;
    zone.version = (zone.version || 0) + 1;
    var prevZone = null;
    var prevRecZones = null;
    var prevStZones = null;
    if (isNew) {
      zone.id = zone.id || U.genId('zn_');
      zone.deleted = 0;
      bucket.zones.push(zone);
    } else {
      var idx = bucket.zones.findIndex(function (x) { return x.id === zone.id; });
      if (idx !== -1) {
        prevZone = U.clone(bucket.zones[idx]);
        bucket.zones[idx] = zone;
      }
      if (oldName && oldName !== zone.name) {
        prevRecZones = bucket.records.map(function (r) { return r.zone; });
        prevStZones = bucket.strategies.map(function (s) { return s.zone_name; });
        bucket.records.forEach(function (r) {
          if (r.zone === oldName) { r.zone = zone.name; r.updated_at = now; }
        });
        bucket.strategies.forEach(function (s) {
          if (s.zone_name === oldName) { s.zone_name = zone.name; s.updated_at = now; }
        });
      }
    }
    return commitMutation('zones', isNew ? 'create' : 'update', zone, function () {
      return isNew
        ? httpJson('POST', '/api/v1/zones', zone)
        : httpJson('PUT', '/api/v1/zones/' + encodeURIComponent(zone.id), zone);
    }).catch(function (err) {
      if (isClientRejection(err)) {
        if (isNew) {
          bucket.zones = bucket.zones.filter(function (x) { return x.id !== zone.id; });
        } else if (prevZone) {
          var back = bucket.zones.findIndex(function (x) { return x.id === zone.id; });
          if (back !== -1) bucket.zones[back] = prevZone;
        }
        if (prevRecZones) bucket.records.forEach(function (r, i) { r.zone = prevRecZones[i]; });
        if (prevStZones) bucket.strategies.forEach(function (s, i) { s.zone_name = prevStZones[i]; });
        State.saveDb();
      }
      throw err;
    });
  }

  function deleteZone(zoneId, reassignTo) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板可删除货区'));
    var bucket = State.getTenantBucket();
    var z = bucket.zones.find(function (x) { return x.id === zoneId; });
    if (!z) return Promise.resolve();
    var oldName = z.name;
    z.deleted = 1;
    z.version = (z.version || 0) + 1;
    z.updated_at = U.nowIso();
    if (reassignTo) {
      bucket.records.forEach(function (r) {
        if (r.zone === oldName) { r.zone = reassignTo; r.updated_at = U.nowIso(); }
      });
      bucket.strategies.forEach(function (s) {
        if (s.zone_name === oldName) { s.zone_name = reassignTo; s.updated_at = U.nowIso(); }
      });
    }
    return commitMutation('zones', 'delete', z, function () {
      return httpJson('DELETE', '/api/v1/zones/' + encodeURIComponent(zoneId) + '?reassign_to=' + encodeURIComponent(reassignTo || ''));
    });
  }

  function saveStore(store, isNew) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板可管理门店'));
    var bucket = State.getTenantBucket();
    var lic = State.getLicense();
    var now = U.nowIso();
    if (isNew && !lic.is_demo) {
      var curStores = (bucket.stores || []).filter(function (s) { return !s.deleted; });
      var maxStores = Number(lic.max_stores) || Number(bucket.tenant && bucket.tenant.max_stores) || 1;
      if (curStores.length >= maxStores) {
        return Promise.reject(new Error('当前套餐（' + (lic.plan_label || '试用版') + '）最多支持 ' + maxStores + ' 家门店，请升级套餐解锁更多门店'));
      }
    }
    store.tenant_id = bucket.tenant.id;
    store.updated_at = now;
    store.version = (store.version || 0) + 1;
    if (isNew) {
      store.id = store.id || U.genId('st_');
      store.deleted = 0;
      bucket.stores.push(store);
      return commitMutation('stores', 'create', store, function () {
        return httpJson('POST', '/api/v1/stores', store);
      }).catch(function (err) {
        // Roll back optimistic local push if server rejected quota/validation
        var ri = bucket.stores.findIndex(function (x) { return x.id === store.id; });
        if (ri !== -1) {
          bucket.stores.splice(ri, 1);
          State.saveDb();
        }
        throw err;
      });
    } else {
      var idx = bucket.stores.findIndex(function (x) { return x.id === store.id; });
      var prev = idx !== -1 ? U.clone(bucket.stores[idx]) : null;
      if (idx !== -1) bucket.stores[idx] = store;
      return commitMutation('stores', 'update', store, function () {
        return httpJson('PUT', '/api/v1/stores/' + encodeURIComponent(store.id), store);
      }).catch(function (err) {
        if (idx !== -1 && prev) {
          bucket.stores[idx] = prev;
          State.saveDb();
        }
        throw err;
      });
    }
  }

  function saveUser(user, isNew) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板可管理员工账号'));
    var bucket = State.getTenantBucket();
    var lic = State.getLicense();
    var now = U.nowIso();
    var maxUsers = Number(lic.max_users) || Number(bucket.tenant && bucket.tenant.max_users) || 2;
    var activeUsers = (bucket.users || []).filter(function (u) { return u.status !== 'disabled'; });
    if (isNew && !lic.is_demo && activeUsers.length >= maxUsers) {
      return Promise.reject(new Error('当前套餐（' + (lic.plan_label || '试用版') + '）最多支持 ' + maxUsers + ' 个启用账号，请升级套餐解锁更多名额'));
    }
    if (!isNew && !lic.is_demo) {
      var existingU = (bucket.users || []).find(function (x) { return x.id === user.id; });
      if (existingU && existingU.status === 'disabled' && user.status !== 'disabled' && activeUsers.length >= maxUsers) {
        return Promise.reject(new Error('当前套餐最多支持 ' + maxUsers + ' 个启用账号，无法重新启用，请先升级套餐'));
      }
    }
    user.tenant_id = bucket.tenant.id;
    user.updated_at = now;
    user.version = (user.version || 0) + 1;
    if (isNew) {
      if (bucket.users.some(function (u) { return u.username === user.username; })) {
        return Promise.reject(new Error('登录账号 ' + user.username + ' 已存在'));
      }
      user.id = user.id || U.genId('usr_');
      bucket.users.push(user);
      return commitMutation('users', 'create', user, function () {
        return httpJson('POST', '/api/v1/users', user);
      }).catch(function (err) {
        var ri = bucket.users.findIndex(function (x) { return x.id === user.id; });
        if (ri !== -1) {
          bucket.users.splice(ri, 1);
          State.saveDb();
        }
        throw err;
      });
    } else {
      var idx = bucket.users.findIndex(function (x) { return x.id === user.id; });
      var prevU = idx !== -1 ? U.clone(bucket.users[idx]) : null;
      if (idx !== -1) bucket.users[idx] = Object.assign({}, bucket.users[idx], user);
      return commitMutation('users', 'update', user, function () {
        return httpJson('PUT', '/api/v1/users/' + encodeURIComponent(user.id), user);
      }).catch(function (err) {
        if (idx !== -1 && prevU) {
          bucket.users[idx] = prevU;
          State.saveDb();
        }
        throw err;
      });
    }
  }

  function updateTenant(patch) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    if (!State.isBoss()) return Promise.reject(new Error('仅老板可修改企业品牌配置'));
    var bucket = State.getTenantBucket();
    Object.assign(bucket.tenant, patch, { updated_at: U.nowIso() });
    return commitMutation('tenant', 'update', bucket.tenant, function () {
      return httpJson('PUT', '/api/v1/tenant', patch);
    });
  }

  function importLegacyXml(xmlText, targetStoreId) {
    var blocked = checkWriteLicense();
    if (blocked) return blocked;
    var bucket = State.getTenantBucket();
    var u = State.getCurrentUser();
    var parsed = U.parseLegacyXml(xmlText);
    var now = U.nowIso();
    var addedZones = 0;
    var addedRecords = 0;

    // Merge zones
    var existingZoneNames = {};
    bucket.zones.forEach(function (z) { if (!z.deleted) existingZoneNames[z.name] = true; });
    parsed.zones.forEach(function (z) {
      if (!existingZoneNames[z.name]) {
        bucket.zones.push({
          id: U.genId('zn_'),
          tenant_id: bucket.tenant.id,
          name: z.name,
          subtitle: z.subtitle || '',
          color_index: z.color_index || 0,
          sort_order: bucket.zones.length,
          version: 1,
          updated_at: now,
          deleted: 0
        });
        existingZoneNames[z.name] = true;
        addedZones++;
      }
    });

    // Merge records by ID deduplication
    var existingIds = {};
    bucket.records.forEach(function (r) { existingIds[r.id] = true; });
    parsed.records.forEach(function (r) {
      if (existingIds[r.id]) return;
      var fullRec = Object.assign({
        tenant_id: bucket.tenant.id,
        store_id: targetStoreId || u.store_id,
        salesperson_id: u.id,
        salesperson_name: u.display_name,
        strategy_id: '',
        strategy_snapshot: '',
        metal_grade: 0,
        client_phone: '',
        client_tier: 'normal',
        due_date: '',
        version: 1,
        created_at: now,
        updated_at: now,
        deleted: 0
      }, r);
      bucket.records.unshift(fullRec);
      if (fullRec.paid_amount > 0) {
        bucket.payments.unshift({
          id: U.genId('PAY'),
          tenant_id: bucket.tenant.id,
          store_id: fullRec.store_id,
          record_id: fullRec.id,
          client_name: fullRec.client_name,
          direction: 'payable_out',
          pay_type: 'full',
          amount: fullRec.paid_amount,
          pay_method: '历史结清',
          pay_date: fullRec.receive_date || U.todayStr(),
          operator_id: u.id,
          operator_name: u.display_name,
          notes: '旧版桌面账本迁入历史已结清记录',
          version: 1,
          created_at: now,
          updated_at: now,
          deleted: 0
        });
      }
      existingIds[r.id] = true;
      addedRecords++;
    });

    State.saveDb();
    if (isCloudMode()) {
      return httpJson('POST', '/api/v1/records/import-legacy', { xml_content: xmlText, store_id: targetStoreId || u.store_id }).then(function () {
        return { addedZones: addedZones, addedRecords: addedRecords, totalParsed: parsed.records.length };
      }).catch(function (err) {
        return { addedZones: addedZones, addedRecords: addedRecords, totalParsed: parsed.records.length, cloudError: (err && err.message) || '云端导入失败，这次只保存在本机' };
      });
    }
    return Promise.resolve({ addedZones: addedZones, addedRecords: addedRecords, totalParsed: parsed.records.length });
  }

  function pushRestoredBucket() {
    if (State.isDemoSandbox()) return Promise.resolve({ skipped: true, sandbox: true });
    var bucket = State.getTenantBucket();
    if (!isCloudMode() || !bucket) return Promise.resolve({ skipped: true });
    var entities = ['zones', 'strategies', 'records', 'payments', 'daily_ledger'];
    bucket.pending_ops = [];
    entities.forEach(function (ent) {
      var list = Array.isArray(bucket[ent]) ? bucket[ent] : [];
      list.forEach(function (item) {
        if (!item || !item.id) return;
        var payload = U.clone(item);
        payload.client_version = 0; // force restore upsert without version conflict
        delete payload.photo_data;
        bucket.pending_ops.push({ entity: ent, action: 'upsert', payload: payload, client_version: 0, at: U.nowIso() });
      });
    });
    State.saveDb();
    return syncPush().then(function (res) {
      return syncPull(false).then(function () { return res; }).catch(function () { return res; });
    });
  }

  // Listen for network reconnection to flush offline queue automatically
  global.addEventListener('online', function () {
    if (isCloudMode()) {
      syncNow(true);
    }
  });

  JinPan.Api = {
    detectCloudServer: detectCloudServer,
    isCloudMode: isCloudMode,
    getApiBase: getApiBase,
    httpJson: httpJson,
    login: login,
    register: register,
    syncPull: syncPull,
    syncPush: syncPush,
    syncNow: syncNow,
    pushRestoredBucket: pushRestoredBucket,
    saveRecord: saveRecord,
    outboundRecord: outboundRecord,
    undoOutboundLog: undoOutboundLog,
    deleteRecord: deleteRecord,
    fetchPlatformPublic: fetchPlatformPublic,
    redeemActivationCode: redeemActivationCode,
    addPayment: addPayment,
    saveDailyEntry: saveDailyEntry,
    deleteDailyEntry: deleteDailyEntry,
    deletePayment: deletePayment,
    calculateStrategy: calculateStrategy,
    saveStrategy: saveStrategy,
    deleteStrategy: deleteStrategy,
    saveZone: saveZone,
    deleteZone: deleteZone,
    saveStore: saveStore,
    saveUser: saveUser,
    updateTenant: updateTenant,
    importLegacyXml: importLegacyXml
  };
})(window);
