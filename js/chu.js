/* 추경 도우미 화면: 선생님 한 분씩 옆에 앉아 줄마다 쓸 돈(집행예정액)을 같이 고치면 추경액이 바로 계산돼요.
 * 로그인·서버는 본예산 편성 도우미와 같아요(파이어베이스). 자료는 supp/{학년도} 문서와 그 아래 lines에 저장해요(행정실만).
 * 계산은 js/chu-core.js */
const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const C = window.ChuCore;
const $ = (q, el) => (el || document).querySelector(q);
const $$ = (q, el) => Array.from((el || document).querySelectorAll(q));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const won = (n) => Math.round(n || 0).toLocaleString('ko-KR');
const sgn = (n) => (n > 0 ? '+' : '') + won(n);
const cls = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : '');
const NOBODY = '(담당자 없음)';
const RULES_URL = 'https://console.firebase.google.com/project/budget-req-2027-e6099/firestore/rules';

let toastT = 0;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3200); }
function saveState(t) { $('#save-state').textContent = t || ''; }

/* ---------- 테마(편성 도우미와 같은 저장 이름) ---------- */
function applyTheme(m) {
  if (m === 'light' || m === 'dark') document.documentElement.dataset.theme = m; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem(SITE.k('theme'), m); } catch (e) { /* 무시 */ }
  $$('#theme-seg button').forEach((b) => { const on = b.dataset.themeSet === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
}
applyTheme(SITE.theme0());
$('#theme-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-theme-set]'); if (b) applyTheme(b.dataset.themeSet); });

/* ---------- 학년도: 3월부터 새 학년도 ---------- */
const now = new Date();
const y0 = now.getMonth() + 1 >= 3 ? now.getFullYear() : now.getFullYear() - 1;
const ysel = $('#year-select');
[y0 - 1, y0, y0 + 1].forEach((y) => ysel.add(new Option(y + '학년도', y)));
ysel.value = String(y0);
try { const v = localStorage.getItem(SITE.k('chu-year')); if (v && [...ysel.options].some((o) => o.value === v)) ysel.value = v; } catch (e) { /* 무시 */ }

/* ---------- 상태 ---------- */
let group0 = 'dept'; try { if (localStorage.getItem(SITE.k('chu-group')) === 'owner') group0 = 'owner'; } catch (e) { /* 무시 */ }
// group: 'dept'(부서별, 기본) · 'owner'(선생님별). dept/owner: null=고르지 않음, ''=전체 보기
const S = { y: ysel.value, meta: {}, base: [], byId: {}, edits: {}, group: group0, dept: null, owner: null, view: 'work', onlyChanged: false, adding: false, focus: null, listOwner: '' };
const ownerOf = (x) => x.owner || NOBODY;
const NODEPT = '(부서 없음)';
const deptOf = (x) => x.dept || NODEPT;
const DEPT_DONE = (d) => '부서:' + d;

/* ---------- 파이어베이스 ---------- */
let cfg = window.FIREBASE_CONFIG;
try { const s = localStorage.getItem(SITE.k('req-fb')); if (!cfg && s) cfg = JSON.parse(s); } catch (e) { /* 무시 */ }
let A; let F; let auth; let fs;
const LINK_KEY = SITE.k('req-link-email');

const OWNER_KEY = SITE.k('req-owner');
// mode: 'login'(로그인 단추) · 'rules'(규칙 복사 단추) · 그 밖은 단추 없음
function showGate(title, msg, mode) {
  $('#gate').hidden = false; $('#upload').hidden = true; $('#work').hidden = true;
  $('#gate-title').textContent = title;
  $('#gate-msg').innerHTML = msg;
  $('#gate-login').hidden = mode !== 'login';
  $('#gate-rules').hidden = mode !== 'rules';
}

if (!cfg) {
  showGate('연결 설정이 없어요', '파이어베이스 연결 설정이 없어요. 먼저 본예산 편성 도우미 › 예산요구서 › 관리에서 연결해 주세요.', '');
} else {
  // window.CHU_FAKE: 화면을 점검할 때만 넣는 가짜 서버(평소에는 없음)
  const mods = window.CHU_FAKE || await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  A = mods[1]; F = mods[2];
  const fa = mods[0].initializeApp(cfg);
  auth = A.getAuth(fa); fs = F.getFirestore(fa);
  if (A.isSignInWithEmailLink(auth, location.href)) {
    let em = ''; try { em = localStorage.getItem(LINK_KEY) || ''; } catch (e) { /* 무시 */ }
    if (em) {
      try { await A.signInWithEmailLink(auth, em, location.href); localStorage.removeItem(LINK_KEY); } catch (e) { toast('로그인 링크가 지났거나 이미 썼어요. 다시 받아 주세요.'); }
    } else toast('링크를 받은 컴퓨터에서 열어 주세요. 아니면 아래에 이메일을 다시 적고 링크를 받아 주세요.');
    history.replaceState(null, '', location.pathname);
  }
  await auth.authStateReady();
  A.onAuthStateChanged(auth, (u) => { start(u); });
  $('#gate-google').addEventListener('click', async () => {
    try { const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await A.signInWithPopup(auth, p); } catch (e) {
      if (e && /popup-closed|cancelled-popup/.test(e.code || '')) return;
      toast('구글 로그인이 안 됐어요. 학교 계정이 막혀 있으면 "로그인 링크 받기"를 써 주세요.');
    }
  });
  $('#gate-link').addEventListener('submit', async (e) => {
    e.preventDefault();
    const em = $('#gate-email').value.trim().toLowerCase(); if (!em) return;
    try {
      await A.sendSignInLinkToEmail(auth, em, { url: location.origin + location.pathname, handleCodeInApp: true });
      localStorage.setItem(LINK_KEY, em);
      toast(em + '로 로그인 링크를 보냈어요. 이 컴퓨터에서 메일의 링크를 눌러 주세요.');
    } catch (err) { toast('링크를 못 보냈어요. 이메일 주소를 확인해 주세요.'); }
  });
  $('#acct-out').addEventListener('click', () => A.signOut(auth));
  $('#gate-out').addEventListener('click', () => A.signOut(auth));
  $('#gate-retry').addEventListener('click', () => { if (auth.currentUser) load(); });
  $('#gate-console').href = RULES_URL;
  $('#gate-copy').addEventListener('click', async () => {
    const owner = $('#gate-copy').dataset.owner;
    if (!owner || !window.ReqCore) { toast('편성 도우미 › 예산요구서 › 관리에서 [규칙 복사]를 써 주세요.'); return; }
    const txt = window.ReqCore.rules(owner);
    try { await navigator.clipboard.writeText(txt); toast('보안 규칙을 복사했어요(관리자: ' + owner + '). 콘솔 규칙 탭에 붙여 넣고 [게시]를 눌러 주세요.'); } catch (e) { toast('복사가 안 됐어요. 편성 도우미 › 관리 › 연결 설정의 [규칙 복사]를 써 주세요.'); }
  });
}

function start(u) {
  $('#acct').hidden = !u;
  if (!u) { showGate('행정실 계정으로 로그인해 주세요', '본예산 편성 도우미와 같은 계정이에요. 편성 도우미에서 로그인했다면 이 화면도 바로 열려요.', 'login'); return; }
  $('#acct-email').textContent = u.email || '';
  load();
}

const metaRef = () => F.doc(fs, 'supp', String(S.y));
const lineRef = (id) => F.doc(fs, 'supp', String(S.y), 'lines', id);

async function load() {
  saveState('불러오는 중…');
  let snap; let ls;
  try {
    [snap, ls] = await Promise.all([F.getDoc(metaRef()), F.getDocs(F.collection(fs, 'supp', String(S.y), 'lines'))]);
  } catch (e) {
    saveState('');
    if (e && e.code === 'permission-denied') {
      const me = (auth.currentUser.email || '').toLowerCase();
      // 관리자인지 따로 확인: allow 문서 목록 읽기는 예전 규칙에서도 관리자만 돼요
      let admin = null;
      try { await F.getDocs(F.query(F.collection(fs, 'allow'), F.limit(1))); admin = true; } catch (er) { if (er && er.code === 'permission-denied') admin = false; }
      if (admin === false) {
        showGate('행정실(관리자) 계정이 아니에요', '추경 도우미는 행정실 관리자 계정만 쓸 수 있어요. 지금 로그인한 계정: <b>' + esc(me) + '</b><br>편성 도우미에서 관리자로 쓰는 계정으로 다시 로그인해 주세요.', 'rules');
        $('#gate-copy').hidden = true; $('#gate-console').hidden = true;
        return;
      }
      const owner = String(localStorage.getItem(OWNER_KEY) || '').toLowerCase();
      showGate('보안 규칙에 추경 칸이 아직 없어요',
        '로그인은 됐어요(<b>' + esc(me) + '</b>). 서버 보안 규칙에 추경 자료 칸만 새로 넣으면 돼요(처음 한 번만).<br>' +
        (owner ? '1. 아래 <b>[보안 규칙 복사]</b>를 눌러요. 2. <b>[파이어베이스 콘솔 규칙 탭 열기]</b>에서 원래 내용을 모두 지우고 붙여 넣은 뒤 <b>[게시]</b>를 눌러요. 3. 1분쯤 기다렸다가 <b>[다시 확인]</b>을 눌러요.'
          : '편성 도우미 › 예산요구서 › 관리 › 연결 설정에서 <b>[규칙 복사]</b>를 누르고, 콘솔 규칙 탭에 붙여 넣은 뒤 <b>[게시]</b>를 눌러요. 편성 도우미 화면은 <b>Ctrl+F5</b>로 새로 고친 다음 복사해 주세요(예전 화면에서 복사하면 추경 칸이 빠져요).') +
        '<br><span class="small">붙여 넣었는데도 이 안내가 나오면, 콘솔 규칙 탭에서 <b>Ctrl+F</b>로 <b>supp</b>를 찾아보세요. 없으면 예전 규칙이 들어간 거예요.</span>', 'rules');
      $('#gate-copy').hidden = !owner; $('#gate-console').hidden = false;
      $('#gate-copy').dataset.owner = owner;
      return;
    }
    showGate('서버에서 불러오지 못했어요', '인터넷 연결을 보고 새로 고쳐 주세요.', '');
    return;
  }
  const m = snap.exists() ? snap.data() : {};
  let base = [];
  try { base = m.baseJson ? JSON.parse(m.baseJson) : []; } catch (e) { base = []; }
  S.meta = m; S.base = base; S.byId = {}; base.forEach((x) => { S.byId[x.id] = x; });
  S.edits = {}; ls.docs.forEach((d) => { S.edits[d.id] = d.data(); });
  if (S.owner && !owners().some((o) => o.name === S.owner)) S.owner = null;
  if (S.dept && !depts().some((d) => d.name === S.dept)) { S.dept = null; S.owner = null; }
  saveState(base.length ? '저장됨' : '');
  $('#gate').hidden = true; $('#upload').hidden = false;
  render();
}

/* ---------- 저장 ---------- */
const timers = {};
let pending = 0;
function persist(id) {
  clearTimeout(timers[id]);
  timers[id] = setTimeout(async () => {
    const e = S.edits[id];
    pending++; saveState('저장 중…');
    try {
      if (!e) await F.deleteDoc(lineRef(id));
      else {
        const b = S.byId[id];
        const data = Object.assign({}, e, b ? { s: b.s, item: b.item, cost: b.cost, label: b.label, owner: b.owner } : {}, { by: auth.currentUser.email, at: F.serverTimestamp() });
        Object.keys(data).forEach((k) => { if (data[k] === undefined) delete data[k]; });
        await F.setDoc(lineRef(id), data);
      }
      pending--; if (!pending) saveState('저장됨');
    } catch (err) { pending--; saveState('저장 못 함'); toast('서버에 저장하지 못했어요. 인터넷 연결을 보고 다시 해 주세요.'); }
  }, 400);
}
async function saveMeta(obj) {
  saveState('저장 중…');
  try { await F.setDoc(metaRef(), obj, { merge: true }); saveState('저장됨'); } catch (e) { saveState('저장 못 함'); toast('서버에 저장하지 못했어요.'); }
}
/** 고친 내용 바꾸기. 원래대로면 지워요 */
function setEdit(id, patch) {
  const e = Object.assign({}, S.edits[id] || {}, patch);
  const b = S.byId[id];
  if (b) {
    if (e.plan != null && Math.round(e.plan) === b.rest) delete e.plan;
    if (e.fund && e.fund === b.f0) delete e.fund;
  }
  Object.keys(e).forEach((k) => { if (e[k] === undefined || e[k] === '' || e[k] === false) delete e[k]; });
  if (!Object.keys(e).length) delete S.edits[id]; else S.edits[id] = e;
  persist(id);
}

/* ---------- 줄 모으기 ---------- */
/** 화면에 쓰는 줄 전체: 파일 줄 + 새로 넣은 줄, 파일 순서대로 */
function allLines() {
  const out = S.base.map((b) => ({ id: b.id, b, e: S.edits[b.id] || {} }));
  Object.keys(S.edits).forEach((id) => {
    const e = S.edits[id];
    if (e.add) out.push({ id, b: { id, o: e.o, dept: e.dept, owner: e.owner, s: e.s, item: e.item, cost: e.cost, label: e.label, A: 0, B: 0, rest: 0, settle: 0, general: 0, f0: 'op' }, e });
  });
  out.forEach((x) => { x.c = C.calc(x.b, x.e); });
  return out.sort((a, b) => a.b.o - b.b.o);
}
function owners() {
  const m = new Map();
  allLines().forEach((x) => {
    const k = ownerOf(x.b);
    if (!m.has(k)) m.set(k, { name: k, dept: x.b.dept || '', n: 0, ch: 0, sum: 0 });
    const o = m.get(k); o.n++; if (x.c.changed) { o.ch++; o.sum += x.c.chg; }
  });
  const order = (d) => { const i = SITE.depts.indexOf(d); return i < 0 ? 99 : i; };
  return [...m.values()].sort((a, b) => order(a.dept) - order(b.dept) || a.dept.localeCompare(b.dept, 'ko') || a.name.localeCompare(b.name, 'ko'));
}
function depts() {
  const m = new Map();
  allLines().forEach((x) => {
    const k = deptOf(x.b);
    if (!m.has(k)) m.set(k, { name: k, n: 0, ch: 0, sum: 0, os: new Map() });
    const d = m.get(k); d.n++; if (x.c.changed) { d.ch++; d.sum += x.c.chg; }
    const on = ownerOf(x.b);
    if (!d.os.has(on)) d.os.set(on, { name: on, n: 0, ch: 0, sum: 0 });
    const o = d.os.get(on); o.n++; if (x.c.changed) { o.ch++; o.sum += x.c.chg; }
  });
  const order = (d) => { const i = SITE.depts.indexOf(d); return i < 0 ? 99 : i; };
  return [...m.values()].map((d) => Object.assign(d, { os: [...d.os.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko')) }))
    .sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name, 'ko'));
}
/** 지금 고른 범위: 부서별이면 부서(그 안의 선생님), 선생님별이면 선생님 */
function sel() {
  if (S.group === 'dept') {
    if (S.dept == null) return { none: true };
    if (S.dept === '') return { all: true, test: () => true };
    const d = S.dept; const o = S.owner;
    return { test: (b) => deptOf(b) === d && (o == null || ownerOf(b) === o), title: d, sub: o == null ? '' : o + ' 선생님 줄만', doneKey: DEPT_DONE(d), doneLabel: '이 부서 끝', showOwner: o == null };
  }
  if (S.owner == null) return { none: true };
  if (S.owner === '') return { all: true, test: () => true };
  const o = S.owner; const oo = owners().find((x) => x.name === o);
  return { test: (b) => ownerOf(b) === o, title: o, sub: oo ? oo.dept : '', doneKey: o, doneLabel: '이 선생님 끝', showOwner: false };
}
const isDone = (k) => !!(S.meta.done && S.meta.done[k]);

/** 원래 파일에 없는(찾지 못한) 고친 줄: 파일을 다시 받아 줄 이름이 바뀐 경우 */
const lostEdits = () => Object.keys(S.edits).filter((id) => !S.edits[id].add && !S.byId[id] && S.edits[id].plan != null);

/* ---------- 그리기 ---------- */
function render() {
  const has = S.base.length > 0;
  const m = S.meta;
  $('#up-info').textContent = has ? (m.fileName || '파일') + ' · ' + (m.loadedAt ? new Date(m.loadedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '에 올림' : '') + ' · ' + S.base.length + '줄' : '';
  $('#up-steps').hidden = has;
  $('#drop-title').textContent = has ? '새로 받은 현액일괄조회 파일로 바꾸기' : '현액일괄조회 파일을 여기에 끌어다 놓거나 눌러서 고르세요';
  $('#drop-sub').textContent = has ? '지출이 생겨 다시 받은 파일을 올려도 지금까지 고친 내용은 그대로 남아요.' : '이 학년도 추경 자료가 서버에 저장돼서 다른 컴퓨터에서도 이어서 할 수 있어요.';
  $('#drop').classList.toggle('mini', has);
  const lost = lostEdits();
  const warns = (S.warn || []).concat(lost.length ? ['예전에 고친 줄 ' + lost.length + '개를 새 파일에서 찾지 못했어요(산출내역 이름이 바뀐 줄). 그 줄은 다시 고쳐 주세요: ' + lost.slice(0, 5).map((id) => S.edits[id].label || S.edits[id].item || '').join(', ')] : []);
  $('#up-warn').hidden = !warns.length;
  $('#up-warn').innerHTML = warns.map((w) => '<li>' + esc(w) + '</li>').join('');
  $('#work').hidden = !has;
  if (!has) return;
  renderSum(); renderOwners();
  $('#view-work').hidden = S.view !== 'work'; $('#view-list').hidden = S.view !== 'list';
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view));
  if (S.view === 'work') renderLines(); else renderList();
}

function renderSum() {
  const L = allLines();
  const exp = L.reduce((a, x) => a + x.c.chg, 0);
  const by = {}; L.forEach((x) => { if (x.c.chg) by[x.c.fund] = (by[x.c.fund] || 0) + x.c.chg; });
  const inc = Math.round(S.meta.income || 0);
  const diff = inc - exp;
  const byDept = S.group === 'dept';
  const keys = byDept ? depts().map((d) => DEPT_DONE(d.name)) : owners().map((o) => o.name);
  const done = keys.filter(isDone).length;
  $('#sum').innerHTML =
    '<div class="stat"><span>세출 증감 합계</span><b class="' + cls(exp) + '">' + sgn(exp) + '</b><small>' + L.filter((x) => x.c.changed).length + '줄 바뀜</small></div>' +
    '<div class="stat"><span>세입 증감 합계</span><input class="num chu-income" id="income" value="' + (inc ? sgn(inc) : '') + '" placeholder="세입 추경액(예: -1,200,000)"><small>세입 쪽에서 늘고 줄어드는 금액</small></div>' +
    '<div class="stat"><span>세입 − 세출</span><b>' + sgn(diff) + '</b><small>' + (diff === 0 ? '<i class="pill ok">맞음</i>' : '<i class="pill warn">' + (diff > 0 ? '세출을 ' + won(diff) + '원 더 늘릴 수 있어요' : '세출을 ' + won(-diff) + '원 더 줄여야 해요') + '</i>') + '</small></div>' +
    '<div class="stat"><span>재원별 세출 증감</span><div class="chu-funds">' + (C.FUNDS.filter(([k]) => by[k]).map(([k, n]) => '<em>' + n + ' <b class="' + cls(by[k]) + '">' + sgn(by[k]) + '</b></em>').join('') || '<em class="muted">아직 없음</em>') + '</div></div>' +
    '<div class="stat"><span>' + (byDept ? '끝난 부서' : '끝난 선생님') + '</span><b>' + done + '<small> / ' + keys.length + (byDept ? '개' : '명') + '</small></b><small>' + (done === keys.length ? '모두 끝났어요' : '왼쪽 목록에서 골라 같이 고쳐요') + '</small></div>';
}

function renderOwners() {
  const byDept = S.group === 'dept';
  const chip = (n, ch, sum) => '<span class="small ' + (ch ? cls(sum) : 'muted') + '">' + (ch ? ch + '줄 ' + sgn(sum) : n + '줄') + '</span>';
  const check = (d) => (d ? '<i class="chu-check" aria-label="끝남">✓</i>' : '');
  let h = '<div class="chu-group-seg" role="group" aria-label="목록 나누기"><button data-group="dept" class="' + (byDept ? 'on' : '') + '">부서별</button><button data-group="owner" class="' + (byDept ? '' : 'on') + '">선생님별</button></div>' +
    '<div class="chu-owners-head"><b>' + (byDept ? '부서' : '선생님') + '</b><label class="small"><input type="checkbox" id="only-changed"' + (S.onlyChanged ? ' checked' : '') + '> 바꾼 줄만</label></div>';
  if (byDept) {
    const ds = depts();
    h += '<button class="chu-owner' + (S.dept === '' ? ' on' : '') + '" data-dept="">전체 보기<span class="small muted">' + ds.reduce((a, d) => a + d.n, 0) + '줄</span></button>';
    ds.forEach((d) => {
      const dn = isDone(DEPT_DONE(d.name)); const open = S.dept === d.name;
      h += '<button class="chu-owner' + (open && S.owner == null ? ' on' : '') + (open ? ' open' : '') + (dn ? ' done' : '') + '" data-dept="' + esc(d.name) + '"><span class="chu-oname">' + check(dn) + esc(d.name) + '<small>선생님 ' + d.os.length + '명</small></span>' + chip(d.n, d.ch, d.sum) + '</button>';
      if (open && d.os.length > 1) {
        d.os.forEach((o) => {
          h += '<button class="chu-owner sub' + (S.owner === o.name ? ' on' : '') + '" data-dept="' + esc(d.name) + '" data-owner="' + esc(o.name) + '"><span class="chu-oname">' + esc(o.name) + '</span>' + chip(o.n, o.ch, o.sum) + '</button>';
        });
      }
    });
  } else {
    const os = owners();
    h += '<button class="chu-owner' + (S.owner === '' ? ' on' : '') + '" data-owner="">전체 보기<span class="small muted">' + os.reduce((a, o) => a + o.n, 0) + '줄</span></button>' +
      os.map((o) => {
        const dn = isDone(o.name);
        return '<button class="chu-owner' + (S.owner === o.name ? ' on' : '') + (dn ? ' done' : '') + '" data-owner="' + esc(o.name) + '"><span class="chu-oname">' + check(dn) + esc(o.name) + '<small>' + esc(o.dept) + '</small></span>' + chip(o.n, o.ch, o.sum) + '</button>';
      }).join('');
  }
  $('#owners').innerHTML = h;
}

const fundSelect = (v) => '<select class="fund" aria-label="재원">' + C.FUNDS.map(([k, n]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + n + '</option>').join('') + '</select>';

function rowHtml(x, showOwner) {
  const { b, e, c } = x;
  const isAdd = !!e.add;
  const act = isAdd ? '<button class="btn small danger" data-act="del">' + (S.delArm === x.id ? '지우기 확인' : '줄 빼기') + '</button>'
    : c.changed || e.plan != null ? '<button class="btn small" data-act="reset" title="고친 집행예정액을 지우고 원래대로">원래대로</button>'
      : c.rest > 0 ? '<button class="btn small ghost" data-act="zero" title="남은 돈을 모두 감액(집행예정 0원)">남은 돈 감액</button>' : '';
  return '<tr data-id="' + x.id + '" class="' + (c.changed ? 'changed' : '') + (isAdd ? ' added' : '') + '">' +
    '<td class="chu-label"><b>' + esc(b.label || '(산출내역 없음)') + '</b>' + (isAdd ? ' <i class="pill ok">새 줄</i>' : '') + '<small>' + esc(b.cost) + (showOwner ? ' · ' + esc(ownerOf(b)) : '') + '</small></td>' +
    '<td class="num">' + won(c.A) + '</td><td class="num muted">' + won(c.B) + '</td><td class="num muted">' + won(c.rest) + '</td>' +
    '<td class="in"><input class="num plan" value="' + won(c.plan) + '" aria-label="집행예정액"></td>' +
    '<td class="in"><input class="num chg ' + cls(c.chg) + '" value="' + (c.chg ? sgn(c.chg) : '0') + '" aria-label="추경액"></td>' +
    '<td class="num strong">' + won(c.fin) + '</td>' +
    '<td class="in">' + fundSelect(c.fund) + '</td>' +
    '<td class="in"><input class="memo" value="' + esc(e.memo || '') + '" placeholder="산출식·메모" aria-label="메모"></td>' +
    '<td class="chu-act">' + act + '</td></tr>';
}

/** 세부항목 재원 점검: 정산재원(목적사업 교부액)과 목적사업비로 표시한 줄 합계 */
function itemCheck(rows) {
  const b0 = rows.find((x) => !x.e.add);
  const settle = b0 ? b0.b.settle : 0;
  const pur = rows.filter((x) => x.c.fund === 'pur' || x.c.fund === 'fee');
  const op = rows.filter((x) => !(x.c.fund === 'pur' || x.c.fund === 'fee'));
  if (!settle && !pur.length) return '';
  const purA = pur.reduce((a, x) => a + x.c.A, 0);
  const dP = pur.reduce((a, x) => a + x.c.chg, 0); const dO = op.reduce((a, x) => a + x.c.chg, 0);
  let t = '';
  if (settle && purA !== settle) t += '<i class="pill warn">정산재원 ' + won(settle) + '원인데 목적사업비 줄 합계는 ' + won(purA) + '원이에요. 운영비를 섞은 줄은 재원을 운영비로 바꿔 주세요</i>';
  else if (settle) t += '<i class="pill ok">정산재원 ' + won(settle) + '원 맞음</i>' + (rows.some((x) => x.b.guess && !x.e.fund) ? '<i class="pill warn">운영비 섞은 줄은 금액으로 짐작했어요. 재원이 맞는지 봐 주세요</i>' : '');
  if (op.length && pur.length) t += '<i class="pill">운영비 섞임 ' + won(op.reduce((a, x) => a + x.c.A, 0)) + '원</i>';
  if (dP) t += '<i class="pill">목적사업비 증감 ' + sgn(dP) + '</i>';
  if (dO && pur.length) t += '<i class="pill">운영비 증감 ' + sgn(dO) + '</i>';
  return t;
}

function renderLines() {
  const v = sel(); const all = !!v.all;
  if (v.none) {
    const byDept = S.group === 'dept';
    $('#lines').innerHTML = '<div class="chu-empty"><b>왼쪽에서 ' + (byDept ? '부서를' : '선생님을') + ' 고르세요</b><p class="muted">고른 ' + (byDept ? '부서' : '선생님') + ' 사업 줄만 보여요. 줄마다 앞으로 쓸 돈(집행예정액)을 여쭤보고 고치면 추경액이 바로 계산돼요.' + (byDept ? ' 부서를 고르면 그 아래에서 선생님별로 나눠 볼 수도 있어요.' : '') + '</p></div>';
    return;
  }
  let L = allLines().filter((x) => v.test(x.b));
  const nAll = L.length;
  if (S.onlyChanged) L = L.filter((x) => x.c.changed || x.e.add);
  const done = !all && isDone(v.doneKey);
  let h = '<div class="card-head chu-lines-head"><div><h3>' + (all ? '전체 줄' : esc(v.title) + ' <small class="muted">' + esc(v.sub) + '</small>') + '</h3>' +
    '<p class="small muted">앞으로 쓸 돈을 집행예정액에 적으면 추경액이 계산돼요. 추경액에 바로 −500,000처럼 적어도 되고, 154000*2 같은 식도 돼요.</p></div><div class="chu-head-btns">' +
    (all ? '' : '<button class="btn small" data-act="add">+ 새 줄</button><button class="btn small ' + (done ? '' : 'primary') + '" data-act="done">' + (done ? '끝남 풀기' : v.doneLabel) + '</button>') + '</div></div>';
  if (S.adding && !all) h += addForm();
  if (!L.length) h += '<p class="muted chu-empty">' + (S.onlyChanged && nAll ? '아직 바꾼 줄이 없어요.' : '줄이 없어요.') + '</p>';
  else {
    h += '<div class="chu-table-wrap"><table class="chu-table chu-work"><colgroup><col class="c-label"><col class="c-n"><col class="c-n"><col class="c-n"><col class="c-in"><col class="c-in"><col class="c-n"><col class="c-fund"><col class="c-memo"><col class="c-act"></colgroup>' +
      '<thead><tr><th>산출내역</th><th class="num">예산현액</th><th class="num">원인행위액</th><th class="num">잔액</th><th class="num in">집행예정액</th><th class="num in">추경액</th><th class="num">최종예산</th><th class="in">재원</th><th class="in">메모</th><th></th></tr></thead><tbody>';
    const groups = [];
    L.forEach((x) => {
      let g = groups[groups.length - 1];
      if (!g || g.s !== x.b.s) { g = { s: x.b.s, items: [] }; groups.push(g); }
      let it = g.items[g.items.length - 1];
      if (!it || it.item !== x.b.item) { it = { item: x.b.item, rows: [] }; g.items.push(it); }
      it.rows.push(x);
    });
    groups.forEach((g) => {
      const d = g.items.reduce((a, it) => a + it.rows.reduce((b, x) => b + x.c.chg, 0), 0);
      h += '<tr class="chu-g"><th colspan="10">' + esc(g.s) + (d ? ' <span class="' + cls(d) + '">' + sgn(d) + '</span>' : '') + '</th></tr>';
      g.items.forEach((it) => {
        // 재원 점검은 세부항목 전체 줄로(바꾼 줄만 보기여도)
        const full = allLines().filter((x) => x.b.s === g.s && x.b.item === it.item);
        h += '<tr class="chu-i"><td colspan="10"><b>' + esc(it.item) + '</b>' + itemCheck(full) + '</td></tr>';
        it.rows.forEach((x) => { h += rowHtml(x, all || v.showOwner); });
      });
    });
    const t = L.reduce((a, x) => ({ A: a.A + x.c.A, B: a.B + x.c.B, rest: a.rest + x.c.rest, plan: a.plan + x.c.plan, chg: a.chg + x.c.chg, fin: a.fin + x.c.fin }), { A: 0, B: 0, rest: 0, plan: 0, chg: 0, fin: 0 });
    h += '</tbody><tfoot><tr><th>합계</th><th class="num">' + won(t.A) + '</th><th class="num muted">' + won(t.B) + '</th><th class="num muted">' + won(t.rest) + '</th><th class="num in">' + won(t.plan) + '</th><th class="num in ' + cls(t.chg) + '">' + sgn(t.chg) + '</th><th class="num">' + won(t.fin) + '</th><th colspan="3"></th></tr></tfoot></table></div>';
  }
  $('#lines').innerHTML = h;
  if (S.focus) {
    const f = S.focus; S.focus = null;
    const el = $('#lines tr[data-id="' + f.id + '"] input.' + f.cls);
    if (el) { el.focus(); el.select(); }
  }
}

/* ---------- 새 줄 ---------- */
function addForm() {
  const v = sel();
  const mine = [...new Set(allLines().filter((x) => v.test(x.b)).map((x) => x.b.s))];
  const others = [...new Set(S.base.map((x) => x.s))].filter((s) => !mine.includes(s));
  const s0 = S.addS || mine[0] || others[0] || '';
  const items = [...new Set(S.base.filter((x) => x.s === s0).map((x) => x.item))];
  const costs = [...new Set(S.base.map((x) => x.cost))].sort((a, b) => a.localeCompare(b, 'ko'));
  return '<form class="chu-add" id="add-form"><b>새 줄 넣기</b>' +
    '<label>세부사업<select id="add-s">' + mine.map((s) => '<option' + (s === s0 ? ' selected' : '') + '>' + esc(s) + '</option>').join('') +
    (others.length ? '<optgroup label="다른 사업">' + others.map((s) => '<option' + (s === s0 ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</optgroup>' : '') + '</select></label>' +
    '<label>세부항목<input id="add-item" list="add-items" value="' + esc(items[0] || '') + '" required><datalist id="add-items">' + items.map((i) => '<option value="' + esc(i) + '">').join('') + '</datalist></label>' +
    '<label>원가통계비목<input id="add-cost" list="add-costs" required><datalist id="add-costs">' + costs.map((i) => '<option value="' + esc(i) + '">').join('') + '</datalist></label>' +
    '<label>산출내역<input id="add-label" required></label>' +
    '<label>금액<input id="add-amt" class="num" placeholder="예: 154000*2" required></label>' +
    '<label>재원' + fundSelect('op') + '</label>' +
    '<span class="chu-add-btns"><button class="btn primary small">넣기</button><button type="button" class="btn small" data-act="add-cancel">취소</button></span></form>';
}
function submitAdd() {
  const s = $('#add-s').value; const item = $('#add-item').value.trim(); const cost = $('#add-cost').value.trim(); const label = $('#add-label').value.trim();
  const amt = C.amount($('#add-amt').value);
  if (!item || !cost || !label) { toast('세부항목·원가통계비목·산출내역을 모두 적어 주세요.'); return; }
  if (amt == null || amt <= 0) { toast('금액은 숫자나 154000*2 같은 식으로 적어 주세요.'); return; }
  const same = S.base.filter((x) => x.s === s && x.item === item); const sameS = S.base.filter((x) => x.s === s);
  const anchor = (same.length ? same : sameS.length ? sameS : S.base).reduce((a, x) => Math.max(a, x.o), -1);
  const n = Object.values(S.edits).filter((e) => e.add).length;
  const v = sel();
  const o0 = S.base.find((x) => x.s === s && v.test(x)) || S.base.find((x) => v.test(x)) || {};
  const who = S.owner != null && S.owner !== '' ? S.owner : ownerOf(o0);
  const id = 'n' + C.hash(s + item + label + Date.now());
  const memo = /[*×x/+]/.test($('#add-amt').value) ? $('#add-amt').value.trim() : '';
  S.edits[id] = { add: true, o: anchor + 0.001 * (n + 1), dept: o0.dept || (S.group === 'dept' && S.dept && S.dept !== NODEPT ? S.dept : ''), owner: who === NOBODY ? '' : who, s, item, cost, label, plan: amt, fund: $('#add-form select.fund').value, memo };
  persist(id);
  S.adding = false; S.addS = null;
  render();
}

/* ---------- 에듀파인 입력 목록 ---------- */
function listRows() {
  const by = S.group === 'dept' ? deptOf : ownerOf;
  return allLines().filter((x) => (x.c.changed || x.e.add) && (!S.listOwner || by(x.b) === S.listOwner));
}
function renderList() {
  const L = listRows(); const typed = L.filter((x) => x.e.typed).length;
  const byDept = S.group === 'dept';
  const os = (byDept ? depts() : owners()).filter((o) => o.ch);
  let h = '<div class="card-head"><div><h3>에듀파인 입력 목록</h3><p class="small muted">추경액이 있는 줄만 사업 순서대로 모았어요. 에듀파인에 넣은 줄은 체크해 두세요.</p></div>' +
    '<div class="chu-head-btns"><select id="list-owner"><option value="">' + (byDept ? '모든 부서' : '모든 선생님') + '</option>' + os.map((o) => '<option' + (o.name === S.listOwner ? ' selected' : '') + '>' + esc(o.name) + '</option>').join('') + '</select>' +
    '<span class="pill ' + (L.length && typed === L.length ? 'ok' : '') + '">넣음 ' + typed + ' / ' + L.length + '줄</span>' +
    '<button class="btn small" data-act="print">인쇄</button><button class="btn small primary" data-act="xlsx">엑셀로 받기</button></div></div>';
  if (!L.length) { $('#view-list').innerHTML = h + '<p class="muted chu-empty">아직 추경액이 있는 줄이 없어요.</p>'; return; }
  h += '<div class="chu-table-wrap"><table class="chu-table chu-list"><thead><tr><th>넣음</th><th>세부사업</th><th>세부항목</th><th>원가통계비목</th><th>산출내역</th><th class="num">예산현액</th><th class="num">추경액</th><th class="num">최종예산</th><th>재원</th><th>담당자</th><th>메모</th></tr></thead><tbody>';
  let ps = ''; let pi = '';
  L.forEach((x) => {
    const sh = x.b.s !== ps; const ih = sh || x.b.item !== pi; ps = x.b.s; pi = x.b.item;
    h += '<tr data-id="' + x.id + '" class="' + (x.e.typed ? 'typed' : '') + '"><td><input type="checkbox" class="typed"' + (x.e.typed ? ' checked' : '') + ' aria-label="에듀파인에 넣음"></td>' +
      '<td>' + (sh ? esc(x.b.s) : '') + '</td><td>' + (ih ? esc(x.b.item) : '') + '</td><td>' + esc(x.b.cost) + '</td><td>' + esc(x.b.label) + (x.e.add ? ' <i class="pill ok">새 줄</i>' : '') + '</td>' +
      '<td class="num">' + won(x.c.A) + '</td><td class="num strong ' + cls(x.c.chg) + '">' + sgn(x.c.chg) + '</td><td class="num">' + won(x.c.fin) + '</td>' +
      '<td>' + C.FUND_NAME[x.c.fund] + '</td><td>' + esc(ownerOf(x.b)) + '</td><td class="small">' + esc(x.e.memo || '') + '</td></tr>';
  });
  const t = L.reduce((a, x) => ({ A: a.A + x.c.A, chg: a.chg + x.c.chg, fin: a.fin + x.c.fin }), { A: 0, chg: 0, fin: 0 });
  h += '</tbody><tfoot><tr><th colspan="5">합계 ' + L.length + '줄</th><th class="num">' + won(t.A) + '</th><th class="num ' + cls(t.chg) + '">' + sgn(t.chg) + '</th><th class="num">' + won(t.fin) + '</th><th colspan="3"></th></tr></tfoot></table></div>';
  $('#view-list').innerHTML = h;
}
function downloadXlsx() {
  const L = listRows();
  const aoa = [['세부사업', '세부항목', '원가통계비목', '산출내역', '예산현액', '원인행위액', '집행예정액', '추경액', '최종예산', '재원', '담당자', '메모', '에듀파인 넣음']];
  L.forEach((x) => aoa.push([x.b.s, x.b.item, x.b.cost, x.b.label, x.c.A, x.c.B, x.c.plan, x.c.chg, x.c.fin, C.FUND_NAME[x.c.fund], ownerOf(x.b), x.e.memo || '', x.e.typed ? 'O' : '']));
  aoa.push(['합계', '', '', '', L.reduce((a, x) => a + x.c.A, 0), '', '', L.reduce((a, x) => a + x.c.chg, 0), L.reduce((a, x) => a + x.c.fin, 0)]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [28, 22, 14, 30, 12, 12, 12, 12, 12, 10, 10, 24, 8].map((w) => ({ wch: w }));
  for (let r = 1; r < aoa.length; r++) [4, 5, 6, 7, 8].forEach((c) => { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && typeof cell.v === 'number') cell.z = '#,##0'; });
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '추경 입력 목록');
  XLSX.writeFile(wb, S.y + '학년도 추경 입력 목록' + (S.listOwner ? '(' + S.listOwner + ')' : '') + '.xlsx');
}

/* ---------- 파일 올리기 ---------- */
async function readFile(f) {
  if (!f) return;
  let res;
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    res = C.parseRows(rows);
  } catch (e) { toast(e && e.message ? e.message : '파일을 읽지 못했어요.'); return; }
  const had = S.base.length;
  S.base = res.lines; S.byId = {}; res.lines.forEach((x) => { S.byId[x.id] = x; });
  S.warn = res.warn.concat(res.hasFund ? [] : ['이 파일에는 정산재원 칸이 없어서 재원은 모두 운영비(교원·직원 보수는 인건비 보조)로 놓았어요. 목적사업비 줄은 재원을 바꿔 주세요.']);
  // 새 줄은 새 파일에서 같은 사업 뒤에 오도록 자리 다시 잡기
  Object.keys(S.edits).forEach((id) => {
    const e = S.edits[id]; if (!e.add) return;
    const same = res.lines.filter((x) => x.s === e.s && x.item === e.item); const sameS = res.lines.filter((x) => x.s === e.s);
    const o = (same.length ? same : sameS.length ? sameS : res.lines).reduce((a, x) => Math.max(a, x.o), -1) + (e.o % 1 || 0.001);
    if (o !== e.o) { e.o = o; persist(id); }
  });
  const meta = { baseJson: JSON.stringify(res.lines), fileName: f.name, loadedAt: new Date().toISOString(), total: res.total, hasFund: res.hasFund };
  Object.assign(S.meta, meta);
  await saveMeta(meta);
  toast(res.lines.length + '줄을 읽었어요.' + (had ? ' 고친 내용은 그대로 남겼어요.' : ''));
  render();
}

/* ---------- 이벤트 ---------- */
ysel.addEventListener('change', () => { S.y = ysel.value; S.owner = null; S.dept = null; S.warn = []; try { localStorage.setItem(SITE.k('chu-year'), S.y); } catch (e) { /* 무시 */ } if (auth && auth.currentUser) load(); });
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (!b) return; S.view = b.dataset.view; render(); });
$('#file').addEventListener('change', (e) => { readFile(e.target.files[0]); e.target.value = ''; });
const drop = $('#drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); readFile(e.dataTransfer.files[0]); });

$('#sum').addEventListener('change', (e) => {
  if (e.target.id !== 'income') return;
  const v = e.target.value.trim() ? C.amount(e.target.value) : 0;
  if (v == null) { toast('숫자로 적어 주세요(예: -1,200,000).'); renderSum(); return; }
  S.meta.income = v; saveMeta({ income: v }); renderSum();
});
$('#owners').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-group],button[data-dept],button[data-owner]'); if (!b) return;
  if (b.dataset.group) {
    if (S.group === b.dataset.group) return;
    S.group = b.dataset.group; S.dept = null; S.owner = null; S.listOwner = '';
    try { localStorage.setItem(SITE.k('chu-group'), S.group); } catch (er) { /* 무시 */ }
    S.adding = false; render(); return;
  }
  if (b.dataset.dept != null) { S.dept = b.dataset.dept; S.owner = b.dataset.owner != null ? b.dataset.owner : null; }
  else S.owner = b.dataset.owner;
  S.adding = false; renderOwners(); renderLines();
});
$('#owners').addEventListener('change', (e) => { if (e.target.id === 'only-changed') { S.onlyChanged = e.target.checked; renderLines(); } });

function afterEdit() { renderSum(); renderOwners(); renderLines(); }
$('#lines').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-id]'); if (!tr) return;
  const id = tr.dataset.id; const x = allLines().find((y) => y.id === id); if (!x) return;
  const t = e.target;
  if (t.classList.contains('plan') || t.classList.contains('chg')) {
    const raw = t.value; const v = C.amount(raw);
    if (v == null) { toast('숫자나 154000*2 같은 식만 적을 수 있어요.'); renderLines(); return; }
    const patch = {};
    if (t.classList.contains('plan')) patch.plan = Math.max(0, v);
    else if (x.e.add) patch.plan = Math.max(0, v);
    else { const p = C.planFor(x.b, v); patch.plan = p.plan; if (p.clipped) toast('이미 쓴 돈(원인행위액)보다 적게는 줄일 수 없어요. 남은 돈을 모두 감액했어요.'); }
    if (/[*×/+]|\d\s*[-−]\s*\d/.test(raw.trim().replace(/^[+\-−]/, '')) && !x.e.memo) patch.memo = raw.trim();
    setEdit(id, patch);
  } else if (t.classList.contains('fund')) setEdit(id, { fund: t.value });
  else if (t.classList.contains('memo')) setEdit(id, { memo: t.value.trim() });
  else return;
  afterEdit();
});
$('#lines').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('input.plan, input.chg, input.memo')) return;
  if (e.target.closest('#add-form')) return;
  e.preventDefault();
  const tr = e.target.closest('tr[data-id]'); let nx = tr.nextElementSibling;
  while (nx && !nx.dataset.id) nx = nx.nextElementSibling;
  const c = ['plan', 'chg', 'memo'].find((k) => e.target.classList.contains(k));
  S.focus = nx ? { id: nx.dataset.id, cls: c } : null;
  e.target.blur();
  setTimeout(() => { if (S.focus) { const f = S.focus; S.focus = null; const el = $('#lines tr[data-id="' + f.id + '"] input.' + f.cls); if (el) { el.focus(); el.select(); } } }, 0);
});
$('#lines').addEventListener('focusin', (e) => { if (e.target.matches('input.plan, input.chg')) e.target.select(); });
$('#lines').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act; const tr = b.closest('tr[data-id]'); const id = tr && tr.dataset.id;
  if (act === 'zero') { setEdit(id, { plan: 0 }); afterEdit(); }
  else if (act === 'reset') { setEdit(id, { plan: undefined }); afterEdit(); }
  else if (act === 'del') {
    if (S.delArm !== id) { S.delArm = id; renderLines(); return; }
    S.delArm = null; delete S.edits[id]; persist(id); afterEdit();
  } else if (act === 'add') { S.adding = !S.adding; renderLines(); if (S.adding) $('#add-label').focus(); }
  else if (act === 'add-cancel') { S.adding = false; renderLines(); }
  else if (act === 'done') {
    const sv = sel(); if (!sv.doneKey) return;
    const v = !isDone(sv.doneKey);
    S.meta.done = Object.assign({}, S.meta.done, { [sv.doneKey]: v });
    saveMeta({ done: { [sv.doneKey]: v } });
    if (v) toast(S.group === 'dept' ? sv.title + ' 끝. 다음 부서를 골라 주세요.' : sv.title + ' 선생님 끝. 다음 선생님을 골라 주세요.');
    renderSum(); renderOwners(); renderLines();
  }
});
$('#lines').addEventListener('submit', (e) => { if (e.target.id === 'add-form') { e.preventDefault(); submitAdd(); } });
$('#lines').addEventListener('change', (e) => {
  if (e.target.id !== 'add-s') return;
  S.addS = e.target.value;
  const keep = { cost: $('#add-cost').value, label: $('#add-label').value, amt: $('#add-amt').value };
  renderLines(); $('#add-cost').value = keep.cost; $('#add-label').value = keep.label; $('#add-amt').value = keep.amt;
});
$('#view-list').addEventListener('change', (e) => {
  if (e.target.id === 'list-owner') { S.listOwner = e.target.value; renderList(); return; }
  if (!e.target.classList.contains('typed')) return;
  const id = e.target.closest('tr[data-id]').dataset.id;
  setEdit(id, { typed: e.target.checked }); renderList();
});
$('#view-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'print') window.print();
  if (b.dataset.act === 'xlsx') downloadXlsx();
});
window.addEventListener('beforeunload', (e) => { if (pending) { e.preventDefault(); e.returnValue = ''; } });
