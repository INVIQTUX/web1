/* 온라인 예산요구서 — 저장소 어댑터
 *  - firebase: 구글 파이어베이스(Auth + Firestore). 실시간 동기화
 *  - local   : 파이어베이스 연결 전 체험용. 이 브라우저에만 저장, 같은 브라우저의 다른 탭과는 실시간 동기화
 *  두 어댑터는 같은 메서드를 가진다. */
(function () {
  'use strict';
  // 로그인 링크에 붙는 값을 뺀 주소
  const cleanUrl = () => { const u = new URL(location.href); ['mode', 'oobCode', 'apiKey', 'lang', 'continueUrl', 'tenantId'].forEach((k) => u.searchParams.delete(k)); return u; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ================= 체험(로컬) ================= */
  function createLocal() {
    const KEY = SITE.k('req-demo-v1');
    const ch = 'BroadcastChannel' in window ? new BroadcastChannel(KEY) : null;
    const subs = new Set();
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
    let db = load();
    const commit = () => { localStorage.setItem(KEY, JSON.stringify(db)); if (ch) ch.postMessage(1); subs.forEach((f) => f()); };
    if (ch) ch.onmessage = () => { db = load(); subs.forEach((f) => f()); };
    const yr = (y) => (db['y' + y] = db['y' + y] || { config: null, rows: {}, status: {}, chat: [] });
    const watch = (fn) => { subs.add(fn); fn(); return () => subs.delete(fn); };
    const me = { email: 'demo@체험', name: '체험 사용자' };
    const now = () => new Date().toISOString();
    return {
      mode: 'local',
      async init() {},
      async getPref() { return null; },
      async setPref() {},
      onAuth(cb) { setTimeout(() => cb(me), 0); return () => {}; },
      async signInGoogle() {}, async sendLink() {}, async completeLink() { return false; }, async signOut() {},
      async getAllow() { return { name: me.name, depts: [], admin: true }; },
      watchAllow(cb) { return watch(() => cb(Object.entries(db.allow || {}).map(([email, v]) => Object.assign({ email }, v)))); },
      async setAllow(email, v) { db.allow = db.allow || {}; db.allow[email] = v; commit(); },
      async requestAccess() {},
      watchRequests(cb) { return watch(() => cb(Object.entries(db.requests || {}).map(([email, v]) => Object.assign({ email }, v)))); },
      async removeRequest(email) { if (db.requests) delete db.requests[email]; commit(); },
      async removeAllow(email) { if (db.allow) delete db.allow[email]; commit(); },
      watchAliases(cb) { return watch(() => cb(Object.entries(db.alias || {}).map(([email, v]) => Object.assign({ email }, v)))); },
      async setAlias(email, v) { db.alias = db.alias || {}; db.alias[email] = v; commit(); },
      async removeAlias(email) { if (db.alias) delete db.alias[email]; commit(); },
      watchConfig(y, cb) { return watch(() => cb(yr(y).config)); },
      async saveConfig(y, data) { yr(y).config = Object.assign({}, yr(y).config, data); commit(); },
      watchRows(y, dept, cb) { return watch(() => cb(Object.entries(yr(y).rows).map(([id, r]) => Object.assign({ id }, r)).filter((r) => !dept || r.dept === dept))); },
      watchMine(y, email, cb) { return watch(() => cb(Object.entries(yr(y).rows).map(([id, r]) => Object.assign({ id }, r)).filter((r) => r.owner === email))); },
      async addRows(y, list) { const ids = list.map((r) => { const id = r.id || uid(); const o = Object.assign({}, r, { updatedBy: me.email, updatedAt: now() }); delete o.id; yr(y).rows[id] = o; return id; }); commit(); return ids; },
      async updateRow(y, id, patch) { const r = yr(y).rows[id]; if (!r) return; Object.assign(r, patch, { updatedBy: me.email, updatedAt: now() }); commit(); },
      async updateRows(y, list) { list.forEach(([id, patch]) => { const r = yr(y).rows[id]; if (r) Object.assign(r, patch, { updatedBy: me.email, updatedAt: now() }); }); commit(); },
      async deleteRows(y, ids) { ids.forEach((id) => delete yr(y).rows[id]); commit(); },
      // 복원점 되돌리기: 줄을 원래 id 그대로 다시 써요
      async putRows(y, list) { list.forEach((r) => { const o = Object.assign({}, r, { updatedBy: me.email, updatedAt: now() }); delete o.id; yr(y).rows[r.id] = o; }); commit(); },
      watchStatus(y, cb) { return watch(() => cb(Object.assign({}, yr(y).status))); },
      async setStatus(y, dept, data) { yr(y).status[dept] = Object.assign({}, yr(y).status[dept], data, { by: me.email, at: now() }); commit(); },
      watchChat(y, dept, cb) { return watch(() => cb(yr(y).chat.filter((m) => m.dept === dept))); },
      async sendChat(y, dept, text, name, ex) { yr(y).chat.push(Object.assign({ id: uid(), dept, text, by: me.email, name: name || me.name, at: now() }, ex || {})); commit(); },
      // 수정 이력(지우거나 고치지 않고 쌓기만)
      async addLog(y, o) { const L = (yr(y).log = yr(y).log || []); L.push(Object.assign({}, o, { id: uid(), by: me.email, at: now() })); if (L.length > 3000) L.splice(0, L.length - 3000); commit(); },
      watchLog(y, cb, err, n) { return watch(() => cb((yr(y).log || []).slice(-(n || 500)).reverse())); },
      async rowLog(y, id) { return (yr(y).log || []).filter((x) => (x.ids || []).includes(id)).reverse(); },
      async logSince(y, iso) { return (yr(y).log || []).filter((x) => String(x.at) > iso); },
      async resetDemo() { db = {}; commit(); }
    };
  }

  /* ================= 파이어베이스 ================= */
  function createFirebase(cfg, opt) {
    let A; let F; let auth; let fs; let user = null;
    const emu = opt && opt.emulator;
    const ts = (v) => (v && v.toDate ? v.toDate().toISOString() : v || '');
    const snapList = (snap) => snap.docs.map((d) => { const o = d.data(); o.id = d.id; if (o.updatedAt) o.updatedAt = ts(o.updatedAt); if (o.at) o.at = ts(o.at); return o; });
    const raw = () => (user && user.email ? user.email.toLowerCase() : '');
    // 옛 도메인 g.jbedu.kr과 새 도메인 ai.jbedu.kr은 @ 앞이 같으면 같은 사람: 명단에 있는 쪽 주소로 일해요(보안 규칙 email()과 같은 기준)
    let alias = '';
    const me = () => alias || raw();
    async function resolveMe() {
      alias = ''; const r = raw(); const m = r.match(/^(.+)@(g|ai)\.jbedu\.kr$/); const alt = m ? m[1] + (m[2] === 'g' ? '@ai.jbedu.kr' : '@g.jbedu.kr') : '';
      if (!r) return;
      const has = async (e) => { try { return (await F.getDoc(F.doc(fs, 'allow', e))).exists(); } catch (e2) { return null; } };
      if (await has(r)) return;
      try { const a = await F.getDoc(F.doc(fs, 'alias', r)); if (a.exists() && a.data().to) { alias = String(a.data().to).toLowerCase(); return; } } catch (e) { /* 옛 규칙 */ }
      if (alt && await has(alt)) alias = alt;
    }
    return {
      mode: 'firebase',
      async init() {
        const B = 'https://www.gstatic.com/firebasejs/13.4.0/';
        const [app, a, f] = await (window.loadFirebase ? window.loadFirebase() : Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]));
        A = a; F = f;
        const fa = app.initializeApp(cfg);
        auth = A.getAuth(fa); auth.languageCode = 'ko';
        fs = F.getFirestore(fa);
        if (emu) { A.connectAuthEmulator(auth, 'http://' + emu.auth, { disableWarnings: true }); const [h, p] = emu.firestore.split(':'); F.connectFirestoreEmulator(fs, h, +p); }
      },
      onAuth(cb) { return A.onAuthStateChanged(auth, async (u) => { user = u; if (u) await resolveMe();
        if (u) F.setDoc(F.doc(fs, 'logins', me()), { via: raw(), name: String(u.displayName || '').slice(0, 40), at: F.serverTimestamp() }).catch(() => {}); // 누가 어느 주소로 들어왔는지(관리 화면)
        cb(u ? { email: me(), via: raw(), name: u.displayName || '' } : null); }); },
      // 사람마다 화면 설정(증감 기준 등): 다른 PC에서도 같게. 규칙을 안 붙였으면 조용히 실패(그 PC에는 남음)
      async getPref() { try { const d = await F.getDoc(F.doc(fs, 'prefs', me())); return d.exists() ? d.data() : null; } catch (e) { return null; } },
      async setPref(v) { try { await F.setDoc(F.doc(fs, 'prefs', me()), Object.assign({}, v, { at: F.serverTimestamp() }), { merge: true }); } catch (e) { /* 규칙 전이면 무시 */ } },
      watchLogins(cb, err) { return F.onSnapshot(F.collection(fs, 'logins'), (s) => cb(s.docs.map((d) => { const o = d.data(); return { email: d.id, via: o.via || '', name: o.name || '', at: ts(o.at) }; })), err || (() => cb([]))); },
      async signInGoogle() {
        const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
        try { await A.signInWithPopup(auth, p); } catch (e) {
          // 팝업이 막힌 PC: 같은 창에서 구글 로그인으로 넘어갔다 돌아와요
          if (/popup-blocked|operation-not-supported|web-storage-unsupported/.test(e.code || '')) { await A.signInWithRedirect(auth, p); return; }
          throw e;
        }
      },
      async sendLink(email) {
        const url = cleanUrl(); url.hash = '';
        await A.sendSignInLinkToEmail(auth, email, { url: url.toString(), handleCodeInApp: true });
        localStorage.setItem(SITE.k('req-link-email'), email);
      },
      async completeLink() {
        if (!A.isSignInWithEmailLink(auth, location.href)) return false;
        let email = localStorage.getItem(SITE.k('req-link-email'));
        if (!email) email = window.prompt('로그인 링크를 받은 이메일 주소를 다시 적어 주세요.');
        if (!email) return false;
        await A.signInWithEmailLink(auth, email, location.href);
        localStorage.removeItem(SITE.k('req-link-email'));
        history.replaceState(null, '', cleanUrl().toString());
        return true;
      },
      async signOut() { await A.signOut(auth); },
      async getAllow(email) { const d = await F.getDoc(F.doc(fs, 'allow', email)); return d.exists() ? d.data() : null; },
      watchAllow(cb) { return F.onSnapshot(F.collection(fs, 'allow'), (s) => cb(s.docs.map((d) => Object.assign({ email: d.id }, d.data()))), () => cb([])); },
      async setAllow(email, v) { await F.setDoc(F.doc(fs, 'allow', email), v); },
      async requestAccess(name) { await F.setDoc(F.doc(fs, 'requests', me()), { name: String(name || '').slice(0, 40), at: new Date().toISOString() }); },
      watchRequests(cb, err) { return F.onSnapshot(F.collection(fs, 'requests'), (s) => cb(s.docs.map((d) => Object.assign({ email: d.id }, d.data()))), err); },
      async removeRequest(email) { await F.deleteDoc(F.doc(fs, 'requests', email)); },
      async removeAllow(email) { await F.deleteDoc(F.doc(fs, 'allow', email)); },
      // 다른 로그인 주소 → 명단의 그 사람(합친 옛 명단 줄은 prev로 보관)
      watchAliases(cb) { return F.onSnapshot(F.collection(fs, 'alias'), (s) => cb(s.docs.map((d) => Object.assign({ email: d.id }, d.data()))), () => cb([])); },
      async setAlias(email, v) { await F.setDoc(F.doc(fs, 'alias', email), v); },
      async removeAlias(email) { await F.deleteDoc(F.doc(fs, 'alias', email)); },
      watchConfig(y, cb, err) { return F.onSnapshot(F.doc(fs, 'years', String(y)), (d) => cb(d.exists() ? d.data() : null), err); },
      async saveConfig(y, data) { await F.setDoc(F.doc(fs, 'years', String(y)), data, { merge: true }); },
      watchRows(y, dept, cb, err) {
        const col = F.collection(fs, 'years', String(y), 'rows');
        return F.onSnapshot(dept ? F.query(col, F.where('dept', '==', dept)) : col, (s) => cb(snapList(s)), err);
      },
      // 내가 담당자인 줄(부서와 상관없이). 규칙이 owner == 내 이메일인 줄 읽기를 허용해요
      watchMine(y, email, cb, err) { return F.onSnapshot(F.query(F.collection(fs, 'years', String(y), 'rows'), F.where('owner', '==', email)), (s) => cb(snapList(s)), err); },
      async addRows(y, list) {
        const ids = []; const chunks = [];
        for (let i = 0; i < list.length; i += 400) chunks.push(list.slice(i, i + 400));
        for (const part of chunks) {
          const b = F.writeBatch(fs);
          part.forEach((r) => { const ref = F.doc(F.collection(fs, 'years', String(y), 'rows')); ids.push(ref.id); const o = Object.assign({}, r, { updatedBy: me(), updatedAt: F.serverTimestamp() }); delete o.id; b.set(ref, o); });
          await b.commit();
        }
        return ids;
      },
      async updateRow(y, id, patch) { await F.updateDoc(F.doc(fs, 'years', String(y), 'rows', id), Object.assign({}, patch, { updatedBy: me(), updatedAt: F.serverTimestamp() })); },
      async updateRows(y, list) {
        for (let i = 0; i < list.length; i += 400) {
          const b = F.writeBatch(fs);
          list.slice(i, i + 400).forEach(([id, patch]) => b.update(F.doc(fs, 'years', String(y), 'rows', id), Object.assign({}, patch, { updatedBy: me(), updatedAt: F.serverTimestamp() })));
          await b.commit();
        }
      },
      // 복원점 되돌리기(행정실만): 줄을 원래 id 그대로 통째로 다시 써요
      async putRows(y, list) {
        for (let i = 0; i < list.length; i += 400) {
          const b = F.writeBatch(fs);
          list.slice(i, i + 400).forEach((r) => { const o = Object.assign({}, r, { updatedBy: me(), updatedAt: F.serverTimestamp() }); delete o.id; b.set(F.doc(fs, 'years', String(y), 'rows', r.id), o); });
          await b.commit();
        }
      },
      async deleteRows(y, ids) { const b = F.writeBatch(fs); ids.forEach((id) => b.delete(F.doc(fs, 'years', String(y), 'rows', id))); await b.commit(); },
      watchStatus(y, cb, err, dept) {
        if (dept) return F.onSnapshot(F.doc(fs, 'years', String(y), 'status', dept), (d) => cb(d.exists() ? { [dept]: d.data() } : {}), err);
        return F.onSnapshot(F.collection(fs, 'years', String(y), 'status'), (s) => { const o = {}; s.docs.forEach((d) => (o[d.id] = d.data())); cb(o); }, err);
      },
      async setStatus(y, dept, data) { await F.setDoc(F.doc(fs, 'years', String(y), 'status', dept), Object.assign({}, data, { by: me(), at: new Date().toISOString() }), { merge: true }); },
      watchChat(y, dept, cb, err) {
        const q = F.query(F.collection(fs, 'years', String(y), 'chat'), F.where('dept', '==', dept));
        return F.onSnapshot(q, (s) => cb(snapList(s).sort((a, b) => String(a.at).localeCompare(String(b.at)))), err);
      },
      async sendChat(y, dept, text, name, ex) { await F.addDoc(F.collection(fs, 'years', String(y), 'chat'), Object.assign({}, ex || {}, { dept, text, by: me(), name: name || '', at: F.serverTimestamp() })); },
      async addLog(y, o) { await F.addDoc(F.collection(fs, 'years', String(y), 'log'), Object.assign({}, o, { by: me(), at: F.serverTimestamp() })); },
      watchLog(y, cb, err, n) { return F.onSnapshot(F.query(F.collection(fs, 'years', String(y), 'log'), F.orderBy('at', 'desc'), F.limit(n || 500)), (s) => cb(snapList(s)), err); },
      async rowLog(y, id) { const s = await F.getDocs(F.query(F.collection(fs, 'years', String(y), 'log'), F.where('ids', 'array-contains', id))); return snapList(s).sort((a, b) => String(b.at).localeCompare(String(a.at))); },
      async logSince(y, iso) { return snapList(await F.getDocs(F.query(F.collection(fs, 'years', String(y), 'log'), F.where('at', '>', new Date(iso))))); }
    };
  }

  window.ReqStore = { createLocal, createFirebase, uid };
})();
