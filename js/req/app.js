/* 온라인 예산요구서 — 화면 */
(function () {
  'use strict';
  const C = window.ReqCore;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  /** 모든 작은 창(팝업) 공통 위치: 누른 것 아래(자리 없으면 위), 화면 밖으로 안 나가고, 화면보다 길면 안에서 스크롤 */
  function placePop(pop, anchor, align) {
    if (pop.id !== 'unit-pop' && !pop.querySelector(':scope > .pop-x')) pop.insertAdjacentHTML('afterbegin', '<button type="button" class="icon pop-x" data-pop-x title="닫기 (Esc)">×</button>');
    const r = anchor.getBoundingClientRect(); const W = window.innerWidth; const H = window.innerHeight; const m = 8;
    pop.style.maxWidth = (W - m * 2) + 'px'; pop.style.maxHeight = ''; pop.style.overflowY = '';
    const w = pop.offsetWidth; let h = pop.offsetHeight;
    const below = H - r.bottom - m - 6; const above = r.top - m - 6;
    const up = h > below && above > below;
    const room = up ? above : below; if (h > room) { pop.style.maxHeight = Math.max(160, room) + 'px'; pop.style.overflowY = 'auto'; h = pop.offsetHeight; }
    const x = align === 'right' ? r.right - w : align === 'center' ? r.left + r.width / 2 - w / 2 : r.left;
    pop.style.left = Math.max(m, Math.min(x, W - w - m)) + 'px';
    pop.style.top = Math.max(m, Math.min(up ? r.top - h - 6 : r.bottom + 6, H - h - m)) + 'px';
  }
  /** 여러 줄 입력칸: 글 길이에 맞게 높이가 늘어나요 */
  const autoGrow = (ta) => { const f = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, Math.round(window.innerHeight * 0.5)) + 'px'; }; ta.addEventListener('input', f); f(); };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = C.fmt;
  // 요약 숫자(현황·합계·카드·휴대폰)는 '38억 672만', 마우스를 올리면 원 단위. 표 줄·입력·산출식·인쇄·에듀파인 파일은 fmt(원 단위) 그대로
  const won = (n) => (window.Won ? window.Won.h(n) : fmt(n)); const wonP = (n) => (window.Won ? window.Won.eok(n) : fmt(n)); const wonW = (n) => (window.Won ? window.Won.h(n, 1) : fmt(n) + '원'); const wonS = (n) => (n > 0 ? '+' : '') + won(n);
  const ADMIN_KEY = SITE.k('budget-v1'); // 편성 도우미(index.html) 저장 키
  const OWNREV_KEY = SITE.k('own-rev'); // 편성 도우미가 계산한 학교 자체 운영비 세입 {y, v}
  const HANDOFF_KEY = SITE.k('req-handoff');
  const CFG_KEY = SITE.k('req-fb');
  const OWNER_KEY = SITE.k('req-owner');
  const CONSOLE_KEY = SITE.k('req-console-acct'); // 파이어베이스 콘솔을 열 구글 계정(학교마다, 관리 › 연결 설정에서 바꿔요)
  const rulesUrl = (pid, acct) => 'https://console.firebase.google.com/project/' + encodeURIComponent(pid) + '/firestore/rules' + (acct ? '?authuser=' + encodeURIComponent(acct) : '');
  const DEFAULT_DEPTS = SITE.depts; // 학교별(js/site.js). 호남고는 행정실만 두고 관리 화면에서 채워요
  const WD = window.Words; // 화면 말은 js/words.js 한곳에서
  const STATUS = { draft: [WD.state.draft, ''], submitted: [WD.state.submitted, 'warn'], confirmed: [WD.state.confirmed, 'ok'] };

  /* ---------------- 지침·학교 ---------------- */
  const GUIDES = Object.values(window.GUIDES || {}).sort((a, b) => a.year - b.year);
  const guideOf = (y) => { let g = GUIDES[0]; GUIDES.forEach((x) => { if (x.year <= y) g = x; }); return g; };
  const school = window.SCHOOL_DEFAULT || { name: '학교' };
  const adminState = () => { try { return JSON.parse(localStorage.getItem(ADMIN_KEY)) || null; } catch (e) { return null; } };

  /* ---------------- 상태 ---------------- */
  const params = new URLSearchParams(location.search);
  const st = {
    year: +(params.get('y') || (adminState() || {}).year || 2027),
    user: null, allow: null, admin: false,
    config: null, rows: [], status: {}, chat: [], allowList: [], requests: [], reqErr: false,
    view: null, // 부서 id | 'all' | 'admin' | 'me'(내 담당)
    meOpen: new Set(), autoMe: !/^#\w/.test(location.hash),
    gfold: new Set(), subFilter: '', pending: {}, wantFocus: null, unread: {}, chatAll: {}, chatReply: null, fold: new Set(), mine: false
  };
  let guide = guideOf(st.year);
  let subs = C.subList(guide);
  let store = null; let unsubs = [];
  const REV = 'rev'; // 세입 칸(부서처럼 다루지만 세출 합계에는 넣지 않아요)
  const depts = () => ((st.config && st.config.depts) || []);
  const expDepts = () => depts().filter((d) => d.id !== REV);
  /** 지우거나 합친 부서 이름 → 옮겨 간 부서 id(없으면 ''): 사업관리카드에 그 이름이 있어도 다시 만들지 않고 옮긴 부서로 넣어요 */
  const deptMap = () => (st.config && st.config.deptMap) || {};
  const nameMap = () => { const m = {}; const ids = new Set(expDepts().map((d) => d.id)); Object.entries(deptMap()).forEach(([k, v]) => { if (v && ids.has(v)) m[k] = v; }); expDepts().forEach((d) => (m[C.key(d.name)] = d.id)); return m; };
  const gone = (n) => Object.prototype.hasOwnProperty.call(deptMap(), C.key(n));
  /** 교과 부서(국어과·영어과처럼 이름이 '과'로 끝나는 편의용 부서): 탭을 공식 부서 뒤에 모아요 */
  const isSubj = (d) => /과$/.test(String((d && d.name) || '').trim());
  const isSubjId = (id) => isSubj(depts().find((d) => d.id === id));
  const deptName = (id) => { const d = depts().find((x) => x.id === id); return d ? d.name : id; };
  const myDepts = () => (st.admin ? depts().map((d) => d.id) : ((st.allow && st.allow.depts) || []).filter((id) => depts().some((d) => d.id === id)));
  const roundUnit = () => (st.config && st.config.roundUnit) || 1000;
  // 세입도 1,000원 미만 올림(에듀파인 세입 요구액도 그렇게 계산돼요: 1,234,200원*1교= → 1,235,000)
  const amt = (r) => C.amount(r, roundUnit());
  /** 담당자: 이메일이 있으면 이메일, 아직 이메일이 없는 사람(명단의 이름만)은 'n:이름' */
  const ownKey = (r) => (r && (r.owner || (r.ownerName ? 'n:' + r.ownerName : ''))) || '';
  const ownPatch = (r, v) => (String(v || '').startsWith('n:') ? { owner: '', ownerName: v.slice(2) } : Object.assign({ owner: v || '' }, r && r.ownerName ? { ownerName: '' } : {}));
  const ownBefore = (r, after) => { const o = {}; Object.keys(after).forEach((k) => (o[k] = (r && r[k]) || '')); return o; };
  /** 예산은 천원 단위: 작년 금액도 같은 단위로 올림(끝전 때문에 ▲260 같은 증감이 생기지 않게) */
  const unitUp = (v) => { const u = roundUnit(); return !v || u <= 1 ? v : Math.ceil(v / u - 1e-9) * u; };
  /* 목적사업비(추경 예정) 줄: 행정실이 재원 구분 파일을 올리면 config.defer에 세부사업|세부항목 열쇠가 와요. 합계에서는 빼고 줄은 흐리게 남겨요 */
  const dKey = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/^\d+\.\s*/, '').replace(/[\s․·•ㆍ_]/g, '').replace(/^\[[^\]]*\]/, '');
  let deferSet = null; let deferSig = '';
  const deferred = (r) => { const d = (st.config && st.config.defer) || []; if (!d.length || !r || r.dept === REV || ((st.config.deferNot || []).includes(r.id)) || r.alloc || (Array.isArray(r.allocX) && r.allocX.length)) return false; const sig = d.length + ':' + d[0]; if (sig !== deferSig || !deferSet) { deferSet = new Set(d); deferSig = sig; } return deferSet.has(dKey(r.s) + '|' + dKey(r.item)); };
  /* 수익자부담 줄: 편성 도우미의 재원 구분에서 와요(config.fee = '세부사업|세부항목::세입 이름'). 세입에 같은 금액이 자동으로 잡히는 줄이라 따로 표시해요 */
  let feeMap = null; let feeSig = '';
  const feeOf = (r) => { const d = (st.config && st.config.fee) || []; if (!d.length || !r || r.dept === REV) return ''; const sig = d.join('\n'); if (sig !== feeSig || !feeMap) { feeMap = new Map(d.map((x) => { const i = x.lastIndexOf('::'); return [x.slice(0, i), x.slice(i + 2)]; })); feeSig = sig; } return feeMap.get(dKey(r.s) + '|' + dKey(r.item)) || ''; };
  /* 인건비 재정결함보조금으로 주는 줄(교원·직원 보수, 대체인건비). 편성 도우미의 재원 규칙과 같은 이름 기준이에요 */
  const PAY_SUB = /교원\s*보수|직원\s*보수|대체\s*인건비/;
  const payOf = (r) => !!r && r.dept !== REV && PAY_SUB.test(r.s || '') && !deferred(r) && !feeOf(r) && !r.alloc && !(Array.isArray(r.allocX) && r.allocX.length);
  const amtB = (r) => (deferred(r) ? 0 : amt(r)); // 본예산 합계용
  const prevB = (r) => (deferred(r) ? 0 : +r.prev || 0);
  const live = (r) => !r.deleted;
  const deptRows = (id) => st.rows.filter((r) => r.dept === id && live(r)).sort((a, b) => (a.order || 0) - (b.order || 0));
  const myRows = () => (st.user ? st.rows.filter((r) => live(r) && r.dept !== 'rev' && r.owner === st.user.email) : []); // 세입은 편성 도우미의 세입 탭에서만 넣어요
  const statusOf = (id) => (st.status[id] && st.status[id].state) || 'draft';
  const prevCosts = () => (st.config && st.config.prevCosts) || [];
  /* 통합교부사업비: 사업마다 교육청이 정해 준 돈(배부액). 줄에 alloc(사업 이름)을 달아 두면 소계 옆에서 배부액과 맞는지 보여요 */
  const allocList = () => { const c = st.config && st.config.allocs; if (c && c.length) return c; const a = st.admin && adminState(); if (a && a.allocs && a.allocs.length) return a.allocs.map((x) => (x.mix ? { n: x.name, a: +x.amount || 0, m: 1 } : { n: x.name, a: +x.amount || 0 })); const d = st.year >= 2027 && window.SCHOOL_DEFAULT && window.SCHOOL_DEFAULT.allocs; return (d || []).map((x) => ({ n: x.name, a: +x.amount || 0 })); };
  const allocOf = (name) => allocList().find((x) => x.n === name);
  /** 줄에 달린 사업들: alloc(첫 사업) + allocX(같은 줄에 함께 연결한 사업들) */
  const rowAllocs = (r) => [r.alloc].concat(Array.isArray(r.allocX) ? r.allocX : []).filter(Boolean);
  const allocRows = (name) => st.rows.filter((r) => live(r) && rowAllocs(r).includes(name));
  /** 같은 줄을 나눠 쓰는 사업 묶음: 배부액을 합쳐서 그 줄들의 합계와 견줘요 */
  function allocPool(name) {
    const names = [name]; const rows = new Map();
    for (let i = 0; i < names.length; i++) allocRows(names[i]).forEach((r) => { rows.set(r.id, r); rowAllocs(r).forEach((n) => { if (!names.includes(n)) names.push(n); }); });
    const list = [...rows.values()];
    return { names, rows: list, budget: names.reduce((a, n) => a + ((allocOf(n) || {}).a || 0), 0), used: list.reduce((a, r) => a + amt(merged(r)), 0) };
  }
  const allocUsed = (name) => allocPool(name).used;
  function publishDefer() {
    const a = adminState(); if (!st.admin || !st.config || !a || +a.year !== st.year || !a.fundMap) return;
    const t = a.deferPurpose === false ? [] : Object.keys(a.fundMap).filter((k) => { const x = a.fundMap[k]; return x.settle && !x.general && !x.fee; }).sort();
    if (JSON.stringify(st.config.defer || []) !== JSON.stringify(t)) store.saveConfig(st.year, { defer: t }).catch(() => {});
    // 세부항목은 목적사업비지만 줄 하나만 수익자부담으로 정한 줄(편성 도우미 세입 탭)은 합계에 넣어요
    const not = Object.keys(a.fundLine || {}).filter((k) => /^수익자부담:/.test(a.fundLine[k])).sort();
    if (JSON.stringify(st.config.deferNot || []) !== JSON.stringify(not) && (not.length || (st.config.deferNot || []).length)) store.saveConfig(st.year, { deferNot: not }).catch(() => {});
    const fee = [...new Set((a.expense || []).filter((e) => /^수익자부담:/.test(e.fund || '')).map((e) => dKey(e.s) + '|' + dKey(e.item) + '::' + e.fund.slice(6)))].sort();
    if (JSON.stringify(st.config.fee || []) !== JSON.stringify(fee)) store.saveConfig(st.year, { fee }).catch(() => {});
  }
  /** 편성 도우미가 계산한 학교 자체 운영비 세입을 설정에 올려요(선생님 화면의 교무실 몫). 조정할 부서도 행정실 빼고 모두로 맞춰요 */
  function publishOwnRev() {
    if (!st.admin || !st.config) return; let o = null; try { o = JSON.parse(localStorage.getItem(OWNREV_KEY)); } catch (e) { o = null; }
    if (!o || +o.y !== st.year || !isFinite(+o.v)) return; const v = Math.round(+o.v);
    if ((st.config.ownRev == null ? null : +st.config.ownRev) !== v) store.saveConfig(st.year, { ownRev: v }).catch(() => {});
    // 휴대폰 첫 화면 '학교 전체' 카드용: PC 세입 화면과 같은 세입·세출 합계
    // 휴대폰·다른 화면용: 직접 넣은 세입(rb)만 올리고, 세출·자동 세입(인건비·수익자부담)은 보는 쪽이 서버 줄로 바로 셈해요
    if (o.rt != null && o.et != null) { const c0 = st.config.sumPc || {}; const rb = o.rb != null ? Math.round(+o.rb) : null; if (c0.rb !== rb || c0.rt == null) { const L = liveTotals(rb); const sp = { rt: Math.round(L ? L.rt : +o.rt), et: Math.round(L ? L.et : +o.et), rb }; store.saveConfig(st.year, { sumPc: sp }).catch(() => {}); } }
    if (!v) return; const ids = gyoDepts().map((d) => d.id).sort(); const cur = (cap().depts || []).slice().sort();
    if (JSON.stringify(ids) !== JSON.stringify(cur)) store.saveConfig(st.year, { cap: { amount: +cap().amount || 0, depts: ids } }).then(() => syncMid(ids)).catch(() => {});
  }
  function publishAllocs() {
    const a = adminState(); if (!st.admin || !st.config || !a || !a.allocs || !a.allocs.length || +a.year !== st.year) return;
    const t = a.allocs.map((x) => (x.mix ? { n: x.name, a: +x.amount || 0, m: 1 } : { n: x.name, a: +x.amount || 0 })); const sig = JSON.stringify(t);
    if (JSON.stringify(st.config.allocs || []) !== sig) store.saveConfig(st.year, { allocs: t }).catch(() => {});
  }
  /** 정해진 돈과 넣은 돈 비교 글 */
  function allocNote(name, rs) {
    const a = allocOf(name); if (!a) return '';
    const pl = allocPool(name); const d = pl.budget - pl.used; const many = pl.names.length > 1;
    // 같은 사업이 여러 세부항목에 나뉘어 연결돼 있으면, 이 묶음 몫과 다른 곳 줄 수를 같이 알려요(묶음마다 '딱 맞아요'로 보이지 않게)
    const ids = new Set((rs || []).map((r) => r.id)); const mine = pl.rows.filter((r) => ids.has(r.id)); const others = rs ? pl.rows.length - mine.length : 0;
    const loose = rs ? rs.length - mine.length : 0; const mineSum = fmt(mine.reduce((x, r) => x + amt(merged(r)), 0));
    const part = (loose > 0 ? '연결된 ' + mine.length + '줄 ' + mineSum + ' · <b>연결 안 된 ' + loose + '줄</b>은 빼고 · ' : '') + (others > 0 ? (loose > 0 ? '' : '이 묶음 ' + mineSum + ' + ') + '다른 곳 ' + others + '줄 · 합쳐서 ' : '');
    return '<span class="alloc-note ' + (d === 0 ? 'ok' : d > 0 ? 'short' : 'over') + '" title="통합교부사업비 ' + esc(pl.names.map((n) => '「' + n + '」 ' + fmt((allocOf(n) || {}).a || 0) + '원').join(' + ')) + ': 교육청이 정해 준 돈' + (many ? '을 합쳐서' : '과') + ' 여기 넣은 돈을 견줘요">통합교부 ' + (many ? pl.names.length + '개 사업 ' : '') + fmt(pl.budget) + ' · ' + part + (d === 0 ? WD.alloc.set + '과 딱 맞아요 ✓' : d > 0 ? WD.alloc.more + ' <b>' + fmt(d) + '원</b>' : WD.alloc.less + ' <b>' + fmt(-d) + '원</b>') + '</span>';
  }
  /** 세부항목 맨 위 한 줄: 통합교부 사업의 정해진 돈 · 넣은 돈 · 더 넣을 돈(줄일 돈). 줄을 나눠 적어도 계산하지 않게 */
  function allocHead(name, rs) {
    const a = allocOf(name); if (!a) return '';
    const pl = allocPool(name); const d = pl.budget - pl.used; const many = pl.names.length > 1;
    const ids = new Set((rs || []).map((r) => r.id)); const mine = pl.rows.filter((r) => ids.has(r.id)); const others = pl.rows.length - mine.length; const loose = rs.length - mine.length;
    const hint = others > 0 ? '다른 곳 ' + others + '줄 포함' : ''; // 띠가 연결된 줄 바로 위라 '연결 안 된 줄은 빼고'는 안 써요(12-15)
    // 여러 사업이 걸린 묶음: 사업마다 자기 줄(그 사업만 고른 줄)을 자기 한도와 따로 견줘요. 두 사업 이상 걸린 줄은 '사업 고르기 필요'(사용자 12-21)
    if (many) {
      const own = (n) => pl.rows.filter((r) => { const x = rowAllocs(r); return x.length === 1 && x[0] === n; });
      // 이 묶음(rs)에 실제로 있는 줄의 사업만, 순서는 통합교부 목록 순서로 고정(사용자 12-21: 띠가 반복·순서 바뀜)
      const inRs = new Set(); (rs || []).forEach((r) => rowAllocs(r).forEach((n) => inRs.add(n)));
      const order = allocList().map((a) => a.n); const shown = pl.names.filter((n) => inRs.has(n)).sort((p, q) => order.indexOf(p) - order.indexOf(q));
      const pend = (rs || []).filter((r) => rowAllocs(r).length > 1); const ps = pend.reduce((x, r) => x + amt(merged(r)), 0);
      const one = (n) => { const b = (allocOf(n) || {}).a || 0; const rs1 = own(n); const u = rs1.reduce((x, r) => x + amt(merged(r)), 0); const dd = b - u;
        if (dd < 0 && (allocOf(n) || {}).m) return alMixHtml(n, b, u, rs1);
        return '<span class="al-h ' + (dd === 0 ? 'ok' : dd > 0 ? 'short' : 'over') + '" data-al="' + esc(n) + '" title="통합교부사업비 「' + esc(n) + '」 ' + fmt(b) + '원: 이 사업으로 고른 줄만 견줘요"><span class="al-n">통합교부 ' + esc(n) + '</span><span class="al-k">' + WD.alloc.set + ' <b>' + fmt(b) + '</b></span><span class="al-k">' + WD.alloc.put + ' <b>' + fmt(u) + '</b> <small>' + rs1.length + '줄</small></span>' +
          '<span class="al-k al-d">' + (dd === 0 ? '딱 맞아요 ✓' : dd > 0 ? WD.alloc.more + ' <b>' + fmt(dd) + '</b>' : WD.alloc.less + ' <b>' + fmt(-dd) + '</b>') + '</span>' + (dd < 0 ? alFixBtns(n) : '') + '</span>'; };
      return '<span class="al-multi">' + shown.map(one).join('') + (pend.length ? '<span class="al-h pick"><span class="al-n">사업 고르기 필요 ' + pend.length + '줄 <b>' + fmt(ps) + '</b></span><span class="al-x">' + pend.map((r) => esc(r.basis || r.item || '')).join(', ') + ' · 사업 돈인지 학교 돈인지 ' + (st.admin ? '줄 끝 ⇄에서 골라요' : '행정실이 정해요') + '</span></span>' : '') + '</span>';
    }
    if (d < 0 && (allocOf(name) || {}).m) return alMixHtml(name, pl.budget, pl.used, pl.rows);
    return '<span class="al-h ' + (d === 0 ? 'ok' : d > 0 ? 'short' : 'over') + '" data-al="' + esc(name) + '" title="통합교부사업비 ' + esc(pl.names.map((n) => '「' + n + '」 ' + fmt((allocOf(n) || {}).a || 0) + '원').join(' + ')) + ': 교육청이 정해 준 돈. 아래 줄들의 합을 견줘요">' +
      '<span class="al-n">통합교부 ' + esc(many ? pl.names.join(' + ') : pl.names[0]) + '</span>' +
      '<span class="al-k">' + WD.alloc.set + ' <b>' + fmt(pl.budget) + '</b></span><span class="al-k">' + WD.alloc.put + ' <b>' + fmt(pl.used) + '</b></span>' +
      '<span class="al-k al-d">' + (d === 0 ? '딱 맞아요 ✓' : d > 0 ? WD.alloc.more + ' <b>' + fmt(d) + '</b>' : WD.alloc.less + ' <b>' + fmt(-d) + '</b>') + '</span>' +
      (hint ? '<span class="al-x">' + hint + '</span>' : '') + (d < 0 ? alFixBtns(name) : '') + '</span>';
  }
  const isPurposeBiz = (r) => /목적사업업무추진비/.test(r.cost || '');
  /** 줄일 돈 처리 단추: 학교 돈으로 메우기(행정실) · 줄여서 맞추기(그 사업 줄로) */
  const alFixBtns = (n) => '<span class="al-fix">' + (st.admin && EMBED ? '<button type="button" data-al-mix="' + esc(n) + '" data-on="1" title="정해진 돈보다 더 넣은 만큼을 학교 자체 운영비에서 보태요. 부서 현황·교무실 몫 계산에도 그대로 들어가요">학교 돈으로 메우기</button>' : '') + '<button type="button" data-al-cut="' + esc(n) + '" title="이 사업 줄을 보여 줘요. 금액을 줄이면 바로 다시 견줘요">줄여서 맞추기</button></span>';
  /** 학교 돈 보탬으로 정한 사업: '사업 돈 + 학교 돈' (빨간 경고 없음). 목적사업업무추진비 줄은 학교 돈으로 못 메워 따로 알려요 */
  function alMixHtml(n, b, u, rows) {
    const pb = rows.filter(isPurposeBiz).reduce((x, r) => x + amt(merged(r)), 0);
    return '<span class="al-h mix" data-al="' + esc(n) + '" title="정해진 돈보다 더 넣은 만큼은 학교 자체 운영비에서 보태요"><span class="al-n">통합교부 ' + esc(n) + '</span><span class="al-k">' + WD.alloc.put + ' <b>' + fmt(u) + '</b></span><span class="al-k al-d">사업 <b>' + fmt(b) + '</b> + 학교 돈 <b>' + fmt(u - b) + '</b></span>' +
      (pb ? '<span class="al-x al-pb">⚠ 목적사업업무추진비 ' + fmt(pb) + '원은 학교 돈으로 못 메워요. 사업 한도 안인지 확인하세요</span>' : '') +
      (st.admin && EMBED ? '<span class="al-fix"><button type="button" data-al-mix="' + esc(n) + '" data-on="0" title="학교 돈 보탬을 풀어요">보탬 풀기</button></span>' : '') + '</span>';
  }
  /** 비목 칸 아래 주의 문구: 목적사업업무추진비는 사업별 한도 확인, 한도를 아는 사업(점검 규칙의 ratioMax)은 '최대 ○원'까지 */
  function costTip(r) {
    if (!r || !/업무추진비/.test(r.cost || '')) return '';
    const names = rowAllocs(r);
    const R = (window.BUDGET_CHECK_RULES || []).find((x) => { try { return x.ratioMax != null && x.match && x.match.alloc && (!x.match.cost || new RegExp(x.match.cost).test(r.cost)) && names.some((n) => new RegExp(x.match.alloc).test(n)); } catch (e) { return false; } });
    if (R) {
      const re = new RegExp(R.match.alloc); const cre = R.match.cost ? new RegExp(R.match.cost) : null;
      const same = st.rows.filter((x) => live(x) && x.dept === r.dept && (x.s || '') === (r.s || '') && rowAllocs(x).some((n) => re.test(n)));
      const all = same.reduce((a, x) => a + amt(x), 0); const used = same.filter((x) => !cre || cre.test(x.cost || '')).reduce((a, x) => a + amt(x), 0); const cap = Math.floor(all * R.ratioMax);
      return '<div class="cost-tip' + (used > cap ? ' over' : '') + '" title="' + esc(R.msg + (R.src ? ' (' + R.src + ')' : '')) + '">' + Math.round(R.ratioMax * 100) + '% 이내 · 최대 ' + fmt(cap) + '원' + (used > cap ? ' · <b>' + fmt(used - cap) + '원을 감액하세요</b>' : '') + '</div>';
    }
    if (!/목적사업업무추진비/.test(r.cost)) return '';
    // 사업비 대비 비율(사용자 12-24): 그 사업에 연결된 목적사업업무추진비 줄을 합쳐 '정해진 돈'으로 나눠요. 한도(%)는 행정실이 사업마다 넣어요(config.bizPct)
    const ns = names.filter((n) => allocOf(n)); if (!ns.length) return '<div class="cost-tip mute">사업에 연결하면 사업비 대비 비율이 나와요</div>';
    return ns.map((n) => {
      const b = (allocOf(n) || {}).a || 0; const used = st.rows.filter((x) => live(x) && /목적사업업무추진비/.test(x.cost || '') && rowAllocs(x).includes(n)).reduce((a, x) => a + amt(merged(x)), 0);
      const pct = b ? used / b * 100 : 0; const lim = st.config && st.config.bizPct && +st.config.bizPct[n] > 0 ? +st.config.bizPct[n] : 0; const over = lim && used > Math.floor(b * lim / 100);
      const p1 = (v) => (Math.round(v * 10) / 10).toLocaleString('ko-KR');
      return '<div class="cost-tip biz' + (over ? ' over' : ' mute') + '" title="「' + esc(n) + '」 목적사업업무추진비 합 ÷ 정해진 돈' + (ns.length > 1 ? '' : '') + '">' + (ns.length > 1 ? esc(n) + ' · ' : '') + '사업비의 <b>' + p1(pct) + '%</b> · ' + fmt(used) + ' / ' + fmt(b) +
        (lim ? (over ? ' · <b>한도 ' + p1(lim) + '% 넘음</b> (' + fmt(used - Math.floor(b * lim / 100)) + '원)' : ' · 한도 ' + p1(lim) + '%') : '') +
        (st.admin ? ' <button type="button" class="biz-lim" data-biz-lim="' + esc(n) + '">' + (lim ? '한도 고치기' : '한도 확인') + '</button>' : '') + '</div>';
    }).join('');
  }
  /** 통합교부 줄 그대로 한 줄로 들어온 것(세출 탭에서 온 뭉뚱그린 줄) */
  const isLump = (r, name) => live(r) && !r.s && !r.g && r.basis === name && C.num(r.qty) === 1 && C.num(r.cnt) === 1;
  /** 세부항목 묶음 목록(부서·세부사업·세부항목) */
  function itemGroups() {
    const out = [];
    const names = allocList().map((a) => a.n); // 세부사업을 아직 안 정한 줄(미분류)도 고를 수 있어요. 통합교부를 한 줄로 넣은 임시 줄만 빼요
    expDepts().forEach((d) => deptBoxes(d.id).forEach((b) => { const m = new Map(); b.rows.forEach((r) => { const k = C.key(r.item); if (!k) return; if (b.key === '' && names.some((n) => isLump(r, n))) return; let g = m.get(k); if (!g) { m.set(k, (g = { dept: d.id, deptName: d.name, s: b.name || '미분류', item: r.item, rows: [], id: d.id + '|' + b.key + '|' + k })); out.push(g); } g.rows.push(r); }); }));
    return out;
  }
  // 이름이 달라도 해마다 같은 곳에 들어가는 사업: 추천으로만 골라 둬요(자동 연결은 안 함)
  const ALLOC_HINT = [[/무상급식|급식비/, /급식재료|급식운영/], [/기숙/, /기숙사/], [/체육시설.*개방/, /체육시설|시설개방/], [/교과용도서|교과서/, /교과서/], [/현장\s*체험|체험학습/, /현장체험|수학여행|현장학습/], [/예술교육/, /예술|문화예술/], [/스포츠클럽/, /스포츠클럽|체육/], [/심장충격기|AED/i, /AED|심장/i], [/체육관|강당/, /청소|체육관|강당/], [/기계설비/, /기계설비|시설관리/], [/두드림/, /두드림|기초학력/], [/위생용품/, /위생|보건/], [/독서|논술/, /독서|논술/], [/학부모/, /학부모/], [/기후/, /기후|환경/], [/사회정서|마음|생명/, /상담|정서|생명/], [/산업안전/, /산업안전|안전보건/], [/공약/, /학생회/], [/인권/, /인권/], [/도전\s*학교/, /도전학교/]];
  const hintSc = (n, g) => ALLOC_HINT.some(([a, b]) => a.test(n) && (b.test(g.item || '') || b.test(g.s || ''))) ? (ALLOC_HINT.some(([a, b]) => a.test(n) && b.test(g.item || '')) ? 0.64 : 0.6) : 0;
  function allocState() {
    const groups = itemGroups();
    return allocList().map((a) => {
      const linked = allocRows(a.n); const pool = allocPool(a.n);
      const lump = st.rows.filter((r) => isLump(r, a.n) && !linked.some((x) => x.id === r.id));
      const cand = linked.length ? [] : groups.filter((g) => !g.rows.some((r) => rowAllocs(r).length)).map((g) => ({ g, sc: Math.max(hintSc(a.n, g), C.nameSim(a.n, g.item), C.nameSim(a.n, g.s) * 0.85, ...g.rows.slice(0, 6).map((r) => C.nameSim(a.n, r.basis) * 0.9)) })).filter((x) => x.sc >= 0.34).sort((x, y) => y.sc - x.sc).slice(0, 4);
      const used = pool.used; const budget = pool.budget; const mates = pool.names.filter((n) => n !== a.n);
      const wm = new Map(); linked.forEach((r) => { const k = deptName(r.dept) + ' › ' + (r.s || '미분류') + ' › ' + (r.item || ''); const w = wm.get(k) || { t: k, dept: r.dept, n: 0 }; w.n++; wm.set(k, w); });
      const where = [...wm.keys()]; const places = [...wm.values()]; // 줄을 옮기면 옮긴 곳을 따라가요. 나뉘어 있으면 곳마다 한 줄씩
      return { a, linked, lump, cand, used, budget, mates, where, places, groups };
    });
  }
  /** 교육청 현황표에 적힌 담당 부서(있으면)를 요구서 부서 id로 */
  function homeDept(name) {
    const a = adminState(); const src = (a && a.allocs && a.allocs.length ? a.allocs : (window.SCHOOL_DEFAULT && window.SCHOOL_DEFAULT.allocs) || []).find((x) => x.name === name);
    const k = src && C.key(src.dept || ''); if (!k) return '';
    const d = expDepts().find((dd) => C.key(dd.name) === k); return d ? d.id : '';
  }
  function renderAllocs() {
    const el = $('#av-alloc'); if (!el) return;
    const list = st.admin ? allocState() : []; el.hidden = !list.length; if (!list.length) return;
    const am = autoGet(); const done = list.filter((x) => x.linked.length).length; const sure = list.filter((x) => !x.linked.length && x.cand[0] && x.cand[0].sc >= 0.75);
    const open = el.querySelector('details') ? el.querySelector('details').open : done < list.length;
    const total = list.reduce((s, x) => s + x.a.a, 0);
    el.innerHTML = '<details' + (open ? ' open' : '') + '><summary><b>통합교부사업비 부서에 나눠 넣기</b> <span class="muted small">' + list.length + '개 사업 ' + fmt(total) + '원 · ' + done + '개 연결됨' + (done < list.length ? ' · <em class="bad-text">' + (list.length - done) + '개는 아직 안 넣었어요</em>' : ' ✓') + '</span></summary>' +
      '<p class="hint small">사업마다 쓸 부서·세부항목을 골라 <b>연결</b>하거나 <b>새 줄</b>로 넣어요.' + (sure.length ? ' <button class="btn small primary" data-alloc-all>추천이 확실한 ' + sure.length + '개 한꺼번에 연결</button>' : '') + (done < list.length && st.rows.some(live) ? ' <button class="btn small" data-alloc-rest title="표에 골라 둔 대로 남은 사업을 모두 넣어요. 작년 줄이 없으면 교육청 현황표의 담당 부서에 새 줄로 넣어요">골라 둔 대로 남은 ' + (list.length - done) + '개 모두 넣기</button>' : '') + '</p>' +
      '<div class="table-wrap flat"><table class="grid rq-alloc"><thead><tr><th>사업</th><th class="num">' + WD.alloc.set + '</th><th>어디에</th><th class="num">' + WD.alloc.put + '</th><th>상태</th><th></th></tr></thead><tbody>' +
      list.map((x, i) => { const d = (x.linked.length ? x.budget : x.a.a) - x.used;
        if (x.linked.length) return '<tr class="on"><td>' + esc(x.a.n) + (am['auto:' + x.a.n] ? ' <span class="tag auto" title="이름이 같은 작년 줄에 저절로 연결했어요. 맞지 않으면 연결 풀기를 눌러요">자동</span>' : '') + '</td><td class="num">' + fmt(x.a.a) + '</td><td>' + x.places.map((w) => '<a href="#' + w.dept + '" data-al-at="' + esc(x.a.n) + '" data-al-dept="' + esc(w.dept) + '">' + esc(w.t) + '</a> <span class="muted small">' + w.n + '줄</span>').join('<br>') + (x.mates.length ? '<br><span class="muted small" title="같은 줄을 함께 쓰는 사업이에요. 정해진 돈을 합쳐서(' + fmt(x.budget) + '원) 견줘요">함께 견주는 사업: ' + esc(x.mates.join(', ')) + ' · 합쳐서 ' + fmt(x.budget) + '원</span>' : '') + '</td><td class="num">' + fmt(x.used) + '</td><td>' + (d === 0 ? '<span class="pill ok">맞음</span>' : d > 0 ? '<span class="pill warn">' + WD.alloc.more + ' ' + fmt(d) + '원</span>' : x.mates.concat([x.a.n]).some((n) => (allocOf(n) || {}).m) ? '<span class="pill mix" title="정해진 돈보다 더 넣은 만큼은 학교 자체 운영비로 셈해요">학교 돈 보탬 ' + fmt(-d) + '원</span>' + (EMBED ? ' <button class="link small" data-alloc-mix="' + esc(x.a.n) + '" data-on="0">되돌리기</button>' : '') : '<span class="pill warn">' + WD.alloc.less + ' ' + fmt(-d) + '원</span>' + (EMBED ? ' <button class="link small" data-alloc-mix="' + esc(x.a.n) + '" data-on="1" title="일부러 학교 돈을 보태 쓰는 사업이면 눌러요. 넘는 돈을 학교 자체 운영비로 셈해요">학교 돈 보탬이에요</button>' : '')) + '</td><td><button class="btn small ghost" data-alloc-off="' + i + '">연결 풀기</button></td></tr>';
        const opts = (x.cand.length ? '<optgroup label="추천: 작년 줄에 연결">' + x.cand.map((c, j) => '<option value="g:' + esc(c.g.id) + '"' + (j === 0 && c.sc >= 0.5 ? ' selected' : '') + '>' + esc(c.g.deptName + ' › ' + c.g.s + ' › ' + c.g.item) + ' (' + c.g.rows.length + '줄)</option>').join('') + '</optgroup>' : '') +
          '<optgroup label="새 줄로 넣기">' + expDepts().map((dd) => '<option value="d:' + dd.id + '"' + (!(x.cand[0] && x.cand[0].sc >= 0.5) && (x.lump[0] ? x.lump[0].dept === dd.id : homeDept(x.a.n) === dd.id) ? ' selected' : '') + '>' + esc(dd.name) + '에 새 줄</option>').join('') + '</optgroup>' +
          expDepts().map((dd) => { const gs = x.groups.filter((g) => g.dept === dd.id); return gs.length ? '<optgroup label="' + esc(dd.name) + '의 세부항목에 연결">' + gs.map((g) => '<option value="g:' + esc(g.id) + '">' + esc(g.s + ' › ' + g.item) + '</option>').join('') + '</optgroup>' : ''; }).join('');
        return '<tr><td>' + esc(x.a.n) + (x.lump.length ? ' <span class="tag need" title="한 줄로 뭉뚱그려 들어와 있어요. 연결하면 이 줄은 정리돼요">한 줄로 있음</span>' : '') + '</td><td class="num">' + fmt(x.a.a) + '</td><td><select data-alloc-sel="' + i + '"><option value="">어디에 넣을지 골라요</option>' + opts + '</select></td><td class="num"></td><td>' + (x.cand[0] && x.cand[0].sc >= 0.34 ? '<span class="pill warn" title="비슷한 작년 줄을 골라 뒀어요. 맞으면 넣기를 눌러요">확인</span>' : '<span class="pill">아직</span>') + '</td><td><button class="btn small" data-alloc-go="' + i + '">넣기</button></td></tr>'; }).join('') +
      '</tbody></table></div></details>';
  }
  /** 사업 하나를 연결하거나 새 줄로 넣어요. v = 'g:묶음id' | 'd:부서id' */
  async function allocApply(x, v, quiet) {
    if (!v) { toast('어디에 넣을지 먼저 골라 주세요.'); return false; }
    const ch = []; let joined = '';
    if (v.startsWith('g:')) {
      const g = x.groups.find((k) => k.id === v.slice(2)); if (!g) return false;
      const other = g.rows.map((r) => rowAllocs(r).find((n) => n !== x.a.n)).find(Boolean);
      if (other && quiet) return false;   // 한꺼번에 연결할 때는 이미 연결된 곳에 얹지 않아요
      if (other) { g.rows.forEach((r) => { if (!rowAllocs(r).includes(x.a.n)) ch.push([r.id, pick(r, ['alloc', 'allocX']), r.alloc ? { allocX: (Array.isArray(r.allocX) ? r.allocX : []).concat(x.a.n) } : { alloc: x.a.n }]); }); joined = other; }
      else g.rows.forEach((r) => ch.push([r.id, { alloc: r.alloc || null }, { alloc: x.a.n }]));
      x.lump.forEach((r) => ch.push([r.id, { deleted: false }, { deleted: true }]));   // 뭉뚱그린 한 줄은 정리(이중 계산 방지)
    } else {
      const dept = v.slice(2);
      if (x.lump.length) x.lump.forEach((r) => ch.push([r.id, pick(r, ['alloc', 'dept']), { alloc: x.a.n, dept }]));
      else { try { await store.addRows(st.year, [{ dept, s: '', g: null, item: x.a.n.replace(/\s+/g, ''), basis: x.a.n, price: x.a.a, qty: 1, qtyU: '식', cnt: 1, cntU: '회', cost: '', costAuto: true, prev: 0, deleted: false, owner: headOwner(dept) || '', alloc: x.a.n, order: Math.max(0, ...deptRows(dept).map((r) => r.order || 0)) + 1024 }]); } catch (e) { fail(e); return false; } }
    }
    if (ch.length) { try { await store.updateRows(st.year, ch.map(([id, , p]) => [id, p])); pushHist({ label: '통합교부 연결', rows: ch }); } catch (e) { fail(e); return false; } }
    if (!quiet && joined) { toast('「' + x.a.n + '」을(를) 「' + joined + '」와 같은 줄에 함께 연결했어요. 두 사업의 정해진 돈을 합쳐서 견줘요.'); return true; }
    if (!quiet) toast('「' + x.a.n + '」을(를) ' + (v.startsWith('g:') ? '작년 줄에 연결했어요.' : '새 줄로 넣었어요. 그 부서에서 세부사업을 정하고 나눠 적으면 돼요.'));
    return true;
  }
  /** 잘못 고르기 쉬운 두 경우는 한 번 물어요: 이름이 전혀 다른 줄에 연결, 비슷한 작년 줄이 있는데 새 줄로 넣기 */
  function allocSure(x, v) {
    if (!x || !v) return true;
    if (v.startsWith('g:')) {
      const g = x.groups.find((k) => k.id === v.slice(2)); if (!g) return true;
      const sc = Math.max(C.nameSim(x.a.n, g.item), ...g.rows.slice(0, 6).map((r) => C.nameSim(x.a.n, r.basis) * 0.9));
      return sc >= 0.34 || confirm('「' + x.a.n + '」을(를) 이름이 많이 다른 「' + g.s + ' › ' + g.item + '」(' + g.deptName + ')에 연결하려고 해요.\n맞으면 확인, 잘못 골랐으면 취소를 눌러 주세요.');
    }
    return true;
  }
  /** '새 줄로 넣기'를 골랐는데 비슷한 줄이 이미 있으면, 새 줄을 만들지 않고 그 줄을 고른 부서로 옮겨서 연결해요(같은 돈이 두 번 잡히지 않게). null: 해당 없음, 'cancel': 그만둠 */
  function allocMoveInstead(x, v) {
    if (!x || !v || !v.startsWith('d:') || x.lump.length) return null;
    const c = x.cand[0]; if (!(c && c.sc >= 0.5)) return null;
    const dept = v.slice(2); const where = '「' + c.g.deptName + ' › ' + c.g.s + ' › ' + c.g.item + '」(' + c.g.rows.length + '줄)';
    const ok = confirm(c.g.dept === dept
      ? '이 부서에 비슷한 줄이 이미 있어요: ' + where + '\n새 줄을 만들면 같은 돈이 두 번 잡혀요.\n\n확인: 새 줄을 만들지 않고 그 줄에 연결해요.'
      : '비슷한 줄이 이미 있어요: ' + where + '\n새 줄을 만들면 같은 돈이 두 번 잡혀요.\n\n확인: 새 줄을 만들지 않고, 그 줄을 「' + deptName(dept) + '」(으)로 옮겨서 연결해요.');
    return ok ? { g: c.g, dept } : 'cancel';
  }
  async function allocMove(x, mv) {
    const base = Math.max(0, ...deptRows(mv.dept).map((r) => r.order || 0));
    const ch = mv.g.rows.map((r, k) => (r.dept === mv.dept ? [r.id, pick(r, ['alloc']), { alloc: x.a.n }] : [r.id, pick(r, ['dept', 'alloc', 'order']), { dept: mv.dept, alloc: x.a.n, order: base + 1024 * (k + 1) }]));
    try { await store.updateRows(st.year, ch.map(([id, , p]) => [id, p])); pushHist({ label: '통합교부: 있는 줄을 옮겨서 연결', rows: ch }); toast('새 줄을 만들지 않고 있는 줄 ' + ch.length + '개를 ' + deptName(mv.dept) + '에 두고 연결했어요.'); } catch (e) { fail(e); }
  }
  /* 통합교부 자동 연결: 작년 줄이 들어오면 이름이 확실히 닮은 줄에 사람이 누르지 않아도 연결해요.
   * 덜 확실한 건 연결하지 않고 표에서 '확인' 표시와 추천만 골라 둬요. 사람이 끊은 사업은 다시 잇지 않아요 */
  const AUTO_KEY = () => SITE.k('alloc-auto-') + st.year;
  const autoGet = () => { try { return JSON.parse(localStorage.getItem(AUTO_KEY()) || '{}'); } catch (e) { return {}; } };
  const autoSet = (o) => { try { localStorage.setItem(AUTO_KEY(), JSON.stringify(o)); } catch (e) { /* 저장 못 해도 괜찮아요 */ } };
  const autoSure = (x) => { const c = x.cand[0]; if (!c || c.sc < 0.7) return false; const d = x.cand[1]; return !d || c.sc - d.sc >= 0.12 || c.sc >= 0.95; };
  let autoT = null; let autoBusy = false;
  function queueAutoAlloc() { if (!SITE.auto || !st.admin || !st.ready) return; clearTimeout(autoT); autoT = setTimeout(autoAlloc, 1200); }
  async function autoAlloc() {
    if (autoBusy || !st.admin || !st.rows.some(live)) return;
    const mem = autoGet(); const list = allocState().filter((x) => !x.linked.length && !mem['off:' + x.a.n] && !mem['try:' + x.a.n] && autoSure(x));
    if (!list.length) return;
    autoBusy = true; let n = 0;
    try { for (const x of list) { mem['try:' + x.a.n] = 1; if (await allocApply(x, 'g:' + x.cand[0].g.id, true)) { n++; mem['auto:' + x.a.n] = 1; } } } finally { autoSet(mem); autoBusy = false; }
    if (n) { toast('통합교부 ' + n + '개를 이름이 같은 작년 줄에 자동으로 연결했어요. 「통합교부사업비 부서에 나눠 넣기」에서 확인만 해 주세요.'); renderAllocs(); }
  }
  function bindAllocs() {
    const el = $('#av-alloc'); if (!el) return;
    el.addEventListener('click', async (e) => {
      const mx = e.target.closest('[data-alloc-mix]'); if (mx) { const x = allocState().find((q) => q.a.n === mx.dataset.allocMix); tellParent({ rq: 'alloc-mix', ns: x ? [x.a.n].concat(x.mates) : [mx.dataset.allocMix], on: mx.dataset.on === '1' }); return; }
      const go = e.target.closest('[data-alloc-go]'); const off = e.target.closest('[data-alloc-off]'); const all = e.target.closest('[data-alloc-all]'); const rest = e.target.closest('[data-alloc-rest]');
      if (!go && !off && !all && !rest) return;
      const list = allocState();
      if (go) { const i = +go.dataset.allocGo; const v = $('[data-alloc-sel="' + i + '"]', el).value; const mv = allocMoveInstead(list[i], v); if (mv === 'cancel') return; if (mv) await allocMove(list[i], mv); else { if (!allocSure(list[i], v)) return; await allocApply(list[i], v); } }
      else if (off) { const x = list[+off.dataset.allocOff]; { const m = autoGet(); m['off:' + x.a.n] = 1; delete m['auto:' + x.a.n]; autoSet(m); } const ch = x.linked.map((r) => { const rest = rowAllocs(r).filter((n) => n !== x.a.n); return [r.id, { alloc: r.alloc || null, allocX: Array.isArray(r.allocX) ? r.allocX : [] }, { alloc: rest[0] || null, allocX: rest.slice(1) }]; }); try { await store.updateRows(st.year, ch.map(([id, , p]) => [id, p])); pushHist({ label: '통합교부 연결 풀기', rows: ch }); toast('연결을 풀었어요. 줄은 그대로 있어요.'); } catch (er) { fail(er); } }
      else if (rest) { const picks = list.map((x, i) => [x, ($('[data-alloc-sel="' + i + '"]', el) || {}).value || '']).filter(([x, v]) => !x.linked.length && v); const skip = list.filter((x) => !x.linked.length).length - picks.length; let n = 0; for (const [x, v] of picks) { if (await allocApply(x, v, true)) n++; } toast(n + '개 사업을 넣었어요.' + (skip ? ' 어디에 넣을지 안 고른 ' + skip + '개는 그대로 뒀어요.' : '')); }
      else { let n = 0; for (const x of list) { if (!x.linked.length && x.cand[0] && x.cand[0].sc >= 0.75 && (await allocApply(x, 'g:' + x.cand[0].g.id, true))) n++; } toast(n + '개 사업을 작년 줄에 연결했어요. 아래 표에서 맞는지 한 번 봐 주세요.'); }
      renderAllocs();
    });
  }
  function hubState() { if (!st.admin) return; tellParent({ rq: 'hub-state', cat: { s: subCat().length, i: subCat().reduce((n, x) => n + x.items.length, 0) }, heads: depts().map((d) => ({ name: d.name, head: d.head || '' })) }); }
  // 작년 세부사업 목록(에듀파인 '세부사업별 세출사업코드 목록'): [{ s, items[] }] — 이름만 있어요
  const subCat = () => (st.config && st.config.subCat) || [];
  const catItems = (name) => { const k = C.key(name); const c = k ? subCat().find((x) => C.key(x.s) === k) : null; return c ? c.items : []; };
  function refreshSubs() { const have = new Set(subs.map((s) => C.key(s.s))); $('#dl-subs').innerHTML = subCat().filter((x) => !have.has(C.key(x.s))).map((x) => '<option value="' + esc(x.s) + '">작년 세부사업</option>').join('') + subs.map((s) => '<option value="' + esc(s.s) + '">' + esc(s.u) + '</option>').join(''); }
  async function catUpload(f) {
    try {
      await loadScript(SITE.base + 'js/vendor/xlsx-js-style.min.js?v=18');
      const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
      let list = null; for (const n of wb.SheetNames) { list = C.parseSubCatalog(window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null })); if (list) break; }
      if (!list) { toast('세부사업 목록을 찾지 못했어요. 에듀파인에서 내려받은 「세부사업별 세출사업코드 목록」이나 「세부항목목록」 파일인지 확인해 주세요.'); return; }
      await store.saveConfig(st.year, { subCat: list });
      toast('세부사업 ' + list.length + '개 · 세부항목 ' + list.reduce((a, x) => a + x.items.length, 0) + '개를 올렸어요. 이제 부서 화면에서 골라 넣을 수 있어요.');
      renderCatMiss();
    } catch (e) { fail(e); }
  }
  /** 표준 산출식: ×1식·×1교로만 적힌 줄을 금액 그대로 단가×수량×횟수로 나눠요(행정실이 한 번, 미리 보고, 되돌릴 수 있게) */
  const STD_UNDO = SITE.k('std-undo');
  const STD_SKIP = /사립학교\s*교원\s*보수|사립학교\s*직원\s*보수|교직원\s*대체\s*인건비/;
  function stdPlan() {
    if (!window.StdFormula) return [];
    const out = [];
    st.rows.forEach((r0) => {
      const r = merged(r0); if (!live(r) || r.dept === REV || STD_SKIP.test(r.s || '')) return;
      if (C.num(r.qty) !== 1 || C.num(r.cnt) !== 1 || !['', '식', '교', '개교'].includes(r.qtyU || '')) return;
      const a = amt(r); if (!(a > 0)) return;
      let g = null; try { g = window.StdFormula.suggestFormula({ s: r.s, item: r.item, cost: r.cost, basis: r.basis, amount: a }); } catch (e) { g = null; }
      if (!g || g.keep) return;
      const p = { price: g.price, qty: g.qty, qtyU: g.qtyU || '', cnt: g.cnt, cntU: g.cntU || '회' };
      if (!p.qtyU && p.qty === 1) { p.qty = p.cnt; p.qtyU = p.cntU; p.cnt = 1; p.cntU = '회'; } // 300,000원×12월
      if (p.cntU === '끼') p.cntU = '회';
      if (p.qty === 1 && p.cnt === 1) return;
      if (amt(Object.assign({}, r, p)) !== a) return; // 금액이 달라지면 안 바꿔요
      out.push({ r, p });
    });
    return out;
  }
  function stdUndoList() { try { const u = JSON.parse(localStorage.getItem(STD_UNDO)); return u && +u.year === +st.year && Array.isArray(u.rows) ? u.rows : []; } catch (e) { return []; } }
  function renderStd() {
    const box = $('#ad-std'); if (!box) return;
    const plan = stdPlan(); st.stdPlan = plan; const undo = stdUndoList();
    $('#ad-std-count').textContent = plan.length ? '바꿀 수 있는 줄 ' + plan.length + '개' : '바꿀 줄이 없어요';
    const open = box.querySelector('details') ? box.querySelector('details').open : false;
    const dn = (id) => { const d = depts().find((x) => x.id === id); return d ? d.name : '부서 없음'; };
    box.innerHTML = (plan.length ? '<details class="std-prev"' + (open ? ' open' : '') + '><summary>미리 보기 (' + plan.length + '줄)</summary><div class="std-list">' + plan.map((x) => '<div class="std-row"><span><small>' + esc(dn(x.r.dept)) + ' · ' + esc(x.r.item || '') + '</small> ' + esc(x.r.basis || '') + '</span><span class="std-f"><s>' + esc(C.formula(x.r)) + '</s> → <b>' + esc(C.formula(Object.assign({}, x.r, x.p))) + '</b> <small>= ' + fmt(amt(x.r)) + '원</small></span></div>').join('') + '</div></details>' +
      '<div class="actions"><button class="btn primary small" data-std="go">' + plan.length + '줄 바꾸기</button><span class="muted small">금액 합계는 그대로예요. 선생님들은 자기 줄을 보고 실제에 맞게 고치면 돼요.</span></div>' : '') +
      (undo.length ? '<div class="actions"><button class="btn small" data-std="undo">바꾸기 전으로 되돌리기 (' + undo.length + '줄)</button><span class="muted small">그 뒤에 선생님이 고친 줄은 건드리지 않아요.</span></div>' : '');
  }
  async function stdApply() {
    const plan = stdPlan(); if (!plan.length) return;
    const keys = ['price', 'qty', 'qtyU', 'cnt', 'cntU'];
    const changes = plan.map((x) => [x.r.id, pick(x.r, keys), x.p]);
    try {
      flushAll();
      await store.updateRows(st.year, changes.map(([id, , q]) => [id, q]));
      changes.forEach(([id, , q]) => Object.assign(st.rows.find((r) => r.id === id) || {}, q));
      const old = stdUndoList(); const seen = new Set(changes.map((c) => c[0]));
      try { localStorage.setItem(STD_UNDO, JSON.stringify({ year: st.year, rows: old.filter((o) => !seen.has(o[0])).concat(changes) })); } catch (e) { /* 무시 */ }
      pushHist({ label: '표준 산출식(' + changes.length + '줄)', rows: changes });
      toast(changes.length + '줄의 산출식을 단가 × 수량 × 횟수로 나눴어요. 금액은 그대로예요.');
      renderStd();
    } catch (e) { fail(e); }
  }
  /** 편성 도우미 세입 탭에서 고친 세입 줄을 저장해요(세입 자료는 요구서 저장소 한 곳에만 있어요) */
  async function revFromAdmin(m) {
    try {
      if (m.rq === 'rev-add') {
        const tab = C.REV_TABS.includes(m.tab) ? m.tab : '일반'; const ti = C.REV_TABS.indexOf(tab);
        const last = deptRows(REV).filter((r) => (r.s || '') === tab).reduce((a, r) => Math.max(a, +r.order || 0), (ti + 1) * 1000000);
        await store.addRows(st.year, [{ dept: REV, s: tab, g: null, owner: defaultOwner(REV, null), item: '', basis: '', price: 0, qty: 1, qtyU: '교', cnt: 1, cntU: '회', cost: '', costAuto: false, prev: 0, deleted: false, order: last + 1024 }]);
      } else {
        const r = st.rows.find((x) => x.id === m.id && x.dept === REV && live(x)); if (!r) return;
        let q = {};
        if (m.rq === 'rev-del') q = { deleted: true };
        else {
          const p = m.patch || {};
          if ('item' in p) q.item = String(p.item || '');
          if ('basis' in p) q.basis = String(p.basis || '');
          if ('formula' in p) { const sp = C.splitFormula(p.formula); if (!sp) { toast('산출식을 읽지 못했어요. 500,000원×1교 처럼 단가×수량(×횟수)으로 적어 주세요.'); lastSync = ''; queueSync(); return; } Object.assign(q, { price: sp.price, qty: sp.qty, qtyU: sp.qtyU || '교', cnt: sp.cnt, cntU: sp.cntU || '회' }); }
        }
        const before = pick(r, Object.keys(q));
        await store.updateRows(st.year, [[r.id, q]]); Object.assign(r, q);
        pushHist({ label: m.rq === 'rev-del' ? '세입 줄 지움' : '세입 줄 고침', rows: [[r.id, before, q]] });
        if (m.rq === 'rev-del') toast('세입 줄을 지웠어요.', { label: '되돌리기', fn: undoOp });
      }
      clearTimeout(syncT); syncT = setTimeout(() => sendToAdmin(true), 300);
    } catch (e) { fail(e); }
  }
  /** 편성 도우미의 '인건비 검산'에서 보낸 금액을 인건비 줄에 채워요(단가·수량·횟수만 바꿈, 되돌릴 수 있음) */
  async function payFill(list, label) {
    const what = label || '인건비 검산';
    const keys = ['price', 'qty', 'qtyU', 'cnt', 'cntU'];
    const changes = list.map((x) => { const r = st.rows.find((y) => y.id === x.id && live(y)); return r ? [r.id, pick(r, keys), pick(x, keys)] : null; }).filter(Boolean);
    if (!changes.length) return;
    try {
      flushAll();
      await store.updateRows(st.year, changes.map(([id, , q]) => [id, q]));
      changes.forEach(([id, , q]) => Object.assign(st.rows.find((r) => r.id === id) || {}, q));
      pushHist({ label: what + ' 금액(' + changes.length + '줄)', rows: changes });
      renderView(); queueSync();
      toast(label ? '요구서 ' + changes.length + '줄을 ' + label + ' 산출식으로 바꿨어요.' : '인건비 ' + changes.length + '줄을 검산 금액으로 채웠어요.', { label: '되돌리기', fn: undoOp }); if (label) tellParent({ rq: 'fill-done', n: changes.length });
    } catch (e) { fail(e); }
  }
  async function stdUndo() {
    const keys = ['price', 'qty', 'qtyU', 'cnt', 'cntU'];
    // 바꾼 뒤 그대로인 줄만 되돌려요(선생님이 그 뒤에 고친 줄은 둠)
    const back = stdUndoList().filter(([id, , after]) => { const r = st.rows.find((x) => x.id === id); return r && live(r) && keys.every((k) => String(r[k] == null ? '' : r[k]) === String(after[k] == null ? '' : after[k])); });
    try {
      if (back.length) { await store.updateRows(st.year, back.map(([id, before]) => [id, before])); back.forEach(([id, before]) => Object.assign(st.rows.find((r) => r.id === id) || {}, before)); }
      localStorage.removeItem(STD_UNDO);
      toast(back.length + '줄을 바꾸기 전으로 되돌렸어요.');
      renderStd();
    } catch (e) { fail(e); }
  }
  /** 올린 목록에 없는 세부항목 이름을 쓰는 줄 묶음: 관리 화면에서 목록의 이름을 골라 한 번에 바꿔요 */
  function catMiss() {
    const cat = subCat(); if (!cat.length) return [];
    const have = new Set(); cat.forEach((c) => c.items.forEach((i) => have.add(C.key(c.s) + '|' + C.key(i))));
    const m = new Map();
    st.rows.forEach((r) => {
      if (r.deleted || r.dept === REV || !String(r.item || '').trim()) return;
      const k = C.key(r.s) + '|' + C.key(r.item); if (have.has(k)) return;
      if (!m.has(k)) m.set(k, { k, s: r.s || '', item: r.item, rows: [], depts: new Set() });
      const g = m.get(k); g.rows.push(r); g.depts.add(r.dept);
    });
    return Array.from(m.values()).map((g) => {
      let best = null;
      cat.forEach((c) => c.items.forEach((i) => { const sc = C.nameSim(i, g.item) + (C.key(c.s) === C.key(g.s) ? 0.1 : 0); if (sc >= 0.5 && (!best || sc > best.sc)) best = { sc, s: c.s, i }; }));
      g.best = best; return g;
    });
  }
  function renderCatMiss() {
    const box = $('#ad-cat-miss'); if (!box) return;
    if (box.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
    const list = catMiss(); st.catMiss = list;
    if (!list.length) { box.innerHTML = subCat().length ? '<p class="hint small ok">모든 줄의 세부항목 이름이 목록과 같아요.</p>' : ''; return; }
    const open = box.querySelector('details') ? box.querySelector('details').open : false;
    const dn = (id) => { const d = depts().find((x) => x.id === id); return d ? d.name : '부서 없음'; };
    box.innerHTML = '<details class="cat-miss"' + (open ? ' open' : '') + '><summary>목록에 없는 세부항목 이름 <b>' + list.length + '개</b> (' + list.reduce((a, g) => a + g.rows.length, 0) + '줄) — 눌러서 맞추기</summary>'
      + '<p class="hint small">에듀파인에 그 이름으로 새로 만들 거면 그대로 두세요. 목록에 있는 이름으로 쓸 거면 골라서 [바꾸기]를 누르면 그 줄들이 한 번에 바뀌어요(바로 되돌릴 수 있어요).</p>'
      + list.map((g, i) => '<div class="cm-row"><span class="cm-name"><small>' + esc(g.s || '세부사업 없음') + ' ›</small> ' + esc(g.item) + ' <small>' + esc(Array.from(g.depts).map(dn).join('·')) + ' ' + g.rows.length + '줄</small></span>'
        + '<select data-cm="' + i + '"><option value="">그대로 두기</option>' + (g.best ? '<option value="' + esc(g.best.s + '\u0001' + g.best.i) + '">추천: ' + esc(g.best.s + ' › ' + g.best.i) + '</option>' : '') + '</select>'
        + '<button class="btn small" data-cm-go="' + i + '">바꾸기</button></div>').join('') + '</details>';
  }
  function fillCatSel(sel) {
    if (sel.dataset.full) return; sel.dataset.full = '1';
    const v = sel.value;
    sel.insertAdjacentHTML('beforeend', subCat().map((c) => '<optgroup label="' + esc(c.s) + '">' + c.items.map((i) => '<option value="' + esc(c.s + '\u0001' + i) + '">' + esc(i) + '</option>').join('') + '</optgroup>').join(''));
    sel.value = v;
  }
  async function catMissApply(i, val) {
    const g = (st.catMiss || [])[i]; if (!g) return;
    if (!val) { toast('바꿀 이름을 먼저 골라 주세요.'); return; }
    const p = val.split('\u0001'); const patch = { s: p[0], item: p[1] };
    const changes = g.rows.map((r) => [r.id, pick(r, ['s', 'item']), patch]);
    try {
      await store.updateRows(st.year, changes.map(([id, , q]) => [id, q]));
      pushHist({ label: '세부항목 이름 맞춤(' + changes.length + '줄)', rows: changes });
      changes.forEach(([id, , q]) => Object.assign(st.rows.find((r) => r.id === id) || {}, q));
      toast('‘' + g.item + '’ ' + changes.length + '줄을 ‘' + p[1] + '’(으)로 바꿨어요.'.replace('(으)로', /[가-힣]$/.test(p[1]) && ((p[1].charCodeAt(p[1].length - 1) - 0xAC00) % 28) && ((p[1].charCodeAt(p[1].length - 1) - 0xAC00) % 28) !== 8 ? '으로' : '로'), { label: '되돌리기', fn: async () => { await undoOp(); renderCatMiss(); } });
      renderCatMiss();
    } catch (e) { fail(e); }
  }
  /** 박스 머리 '작년 세부항목': 아직 없는 세부항목을 골라 줄로 넣어요 */
  function openCatPop(btn, key) {
    closeCatPop();
    const b = deptBoxes(st.view).find((x) => x.key === key); if (!b) return;
    const have = new Set(b.rows.map((r) => C.key(r.item))); const miss = catItems(b.name).filter((x) => !have.has(C.key(x)));
    if (!miss.length) return;
    const pop = document.createElement('div'); pop.id = 'cat-pop'; pop.className = 'cat-pop';
    pop.innerHTML = '<p>작년에 있던 세부항목이에요. 누르면 줄이 생겨요.</p>' + (miss.length > 1 ? '<button class="all" data-all="1">' + miss.length + '개 모두 넣기</button>' : '') + miss.map((x) => '<button data-item="' + esc(x) + '">' + esc(x) + '</button>').join('');
    document.body.appendChild(pop);
    placePop(pop, btn, 'left');
    pop.onclick = async (e) => {
      const x = e.target.closest('button'); if (!x) return;
      const list = x.dataset.all ? miss : [x.dataset.item]; closeCatPop();
      // 빈 줄 하나만 있는 새 박스면 그 줄부터 채워요
      const blank = b.rows.filter((r) => !r.item && !r.basis && !amt(r) && !r.prev);
      const rest = list.slice();
      if (blank.length) { const first = rest.shift(); edit(blank[0].id, 'item', first); flush(blank[0].id); }
      if (rest.length) await addRows(rest.map((it) => ({ item: it })), list.length === 1 ? 'basis' : false, key);
      toast('세부항목 ' + list.length + '개를 넣었어요. 산출내역과 단가·수량을 적어 주세요.');
    };
    setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
  }
  /** 행정실: 세부항목(같은 이름 묶음)을 다른 부서로 보내요. 통합교부 연결·담당자·산출식은 그대로 */
  function openSendPop(btn, id) {
    closeCatPop(); flush(id);
    const src = st.rows.find((x) => x.id === id); if (!src || !st.admin) return;
    const k = C.key(src.item); const bk = boxKey(src);
    // 통합교부에 연결된 줄도 연결을 그대로 가진 채 옮겨요(연결을 풀고 다시 넣지 않아도 돼요, 사용자 12-14)
    const group = k ? deptRows(src.dept).filter((r) => boxKey(r) === bk && C.key(r.item) === k) : [src];
    const pop = document.createElement('div'); pop.id = 'cat-pop'; pop.className = 'cat-pop send-pop';
    let one = group.length > 1; let toDept = null; // 여러 줄인 세부항목은 '이 줄만'이 기본이에요
    const nm = (b) => b.name || '미분류';
    const paint = () => {
      const n = one ? 1 : group.length;
      const scope = group.length > 1 ? '<div class="seg2"><button data-sc="1" class="' + (one ? 'on' : '') + '">이 줄만</button><button data-sc="0" class="' + (one ? '' : 'on') + '">' + esc(src.item || '세부항목') + ' ' + group.length + '줄 모두</button></div>' : '';
      if (toDept) {
        const boxes = deptBoxes(toDept).filter((b) => b.key !== '');
        pop.innerHTML = '<p><a href="#" data-back>‹</a> ' + esc(deptName(toDept)) + '의 어느 세부사업에 넣을까요?</p><button data-box="=">세부사업 그대로 <small>' + esc(src.s || '미분류') + '</small></button>' + boxes.filter((b) => C.key(b.name) !== C.key(src.s || '')).map((b) => '<button data-box="' + esc(b.key) + '">' + esc(nm(b)) + '</button>').join('');
      } else {
        const here = deptBoxes(src.dept).filter((b) => b.key !== '' && b.key !== bk);
        // 통합교부 연결만 풀어 학교 운영비 줄로(작년 금액·세부항목은 그대로, 사용자 12-15)
        const ra = rowAllocs(src); const pn = ra.length ? allocPool(ra[0]).names : [];
        const pick = pn.length > 1 ? '<h6>이 줄은 어느 사업 돈인가요?</h6>' + pn.map((n) => '<button data-pickal="' + esc(n) + '"' + (ra.length === 1 && ra[0] === n ? ' class="on"' : '') + '>' + (ra.length === 1 && ra[0] === n ? '✓ ' : '') + esc(n) + ' <small>' + fmt((allocOf(n) || {}).a || 0) + '원</small></button>').join('') : '';
        const un = ra.length ? pick + (pick ? '' : '<h6>' + esc(AN0()) + '</h6>') + '<button data-unalloc>' + (pick ? '학교 돈 <small>사업에서 빼기</small>' : esc(AN0()) + '에서 빼기 <small>이 줄만 학교 운영비로</small>') + '</button>' : '';
        pop.innerHTML = '<p>' + (n > 1 ? esc(src.item || '이 세부항목') + ' ' + n + '줄을' : '이 줄을') + ' 어디로 보낼까요?</p>' + un + scope +
          (here.length ? '<h6>이 부서의 다른 세부사업</h6>' + here.map((b) => '<button data-box="' + esc(b.key) + '">' + esc(nm(b)) + '</button>').join('') : '') +
          '<h6>다른 부서</h6>' + expDepts().filter((d) => d.id !== src.dept).map((d) => '<button data-to="' + esc(d.id) + '">' + esc(d.name) + (statusOf(d.id) === 'confirmed' ? ' (' + WD.state.confirmed + ')' : '') + ' ›</button>').join('');
      }
      placePop(pop, btn, 'right');
    };
    pop.style.maxHeight = '440px'; document.body.appendChild(pop); paint();
    pop.onclick = async (e) => {
      const sc = e.target.closest('button[data-sc]'); if (sc) { one = sc.dataset.sc === '1'; paint(); return; }
      if (e.target.closest('[data-back]')) { e.preventDefault(); toDept = null; paint(); return; }
      const dx = e.target.closest('button[data-to]'); if (dx) { toDept = dx.dataset.to; paint(); return; }
      if (e.target.closest('button[data-unalloc]')) { closeCatPop(); unAlloc(src, group); return; }
      const pk = e.target.closest('button[data-pickal]'); if (pk) { closeCatPop(); pickAlloc(one ? [src] : group.filter((q) => rowAllocs(q).length), pk.dataset.pickal); return; }
      const x = e.target.closest('button[data-box]'); if (!x) return; const to = toDept || src.dept; const key = x.dataset.box; closeCatPop();
      const tb = key === '=' ? null : deptBoxes(to).find((b) => b.key === key); const bf = tb ? boxFields(tb) : null;
      const list = one ? [src] : group;
      const base = Math.max(0, ...deptRows(to).map((q) => q.order || 0));
      const changes = list.map((q, i) => [q.id, { dept: q.dept, s: q.s || '', g: q.g || null, order: q.order || 0 }, Object.assign({ dept: to, order: base + 1024 * (i + 1) }, bf ? { s: bf.s, g: bf.g } : { s: q.s || '', g: q.s ? null : q.g || null })]);
      changes.forEach(([rid, , p2]) => Object.assign(st.rows.find((y) => y.id === rid), p2));
      renderView(); pushHist({ label: '다른 곳으로 보내기', rows: changes });
      const where = (to !== src.dept ? deptName(to) + ' › ' : '') + (bf ? bf.s || '미분류' : src.s || '미분류');
      try { await store.updateRows(st.year, changes.map(([rid, , p2]) => [rid, p2])); toast(list.length + '줄을 "' + where + '" 칸으로 보냈어요. 되돌리기로 취소할 수 있어요.'); } catch (er) { fail(er); }
    };
    setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
  }
  const AN0 = () => (st.config && st.config.allocShort) || '통합교부';
  /** 줄을 한 사업에만 연결해요(여러 사업에 함께 걸려 있던 줄 → 그 사업 돈으로, 사용자 12-21) */
  async function pickAlloc(list, name) {
    const ch = list.map((q) => [q.id, { alloc: q.alloc || null, allocX: Array.isArray(q.allocX) ? q.allocX : [] }, { alloc: name, allocX: [] }]);
    ch.forEach(([rid, , p2]) => Object.assign(st.rows.find((y) => y.id === rid), p2)); renderView(); pushHist({ label: '사업 고르기', rows: ch });
    try { await store.updateRows(st.year, ch.map(([rid, , p2]) => [rid, p2])); toast(list.length + '줄을 「' + name + '」 돈으로 정했어요. 되돌리기로 취소할 수 있어요.'); } catch (er) { fail(er); }
  }
  /** 줄 하나의 통합교부 연결을 풀어요. 같은 세부항목 묶음의 맨 아래로 옮겨 통합교부 괄호 밖에 두어요 */
  async function unAlloc(src, group) {
    const g = group.slice().sort((a, b) => (a.order || 0) - (b.order || 0)); const last = g[g.length - 1];
    let order = src.order || 0;
    if (last && last.id !== src.id) { const lo = last.order || 0; const nx = deptRows(src.dept).map((q) => q.order || 0).filter((o) => o > lo).sort((a, b) => a - b)[0]; order = nx != null ? (lo + nx) / 2 : lo + 1024; }
    const was = rowAllocs(src).join(', ');
    const ch = [[src.id, { alloc: src.alloc || null, allocX: Array.isArray(src.allocX) ? src.allocX : [], order: src.order || 0 }, { alloc: null, allocX: [], order }]];
    Object.assign(src, ch[0][2]); renderView(); pushHist({ label: AN0() + '에서 빼기', rows: ch });
    try { await store.updateRows(st.year, [[src.id, ch[0][2]]]); toast('"' + (src.basis || src.item || '이 줄') + '"을 ' + AN0() + ' 「' + was + '」에서 뺐어요. 되돌리기로 취소할 수 있어요.'); } catch (er) { fail(er); }
  }
  /** 행정실: 세부사업을 통째로 다른 부서로 보내요. 줄에 붙은 통합교부 연결·담당자·산출식·작년 금액이 그대로 따라가요(새 줄을 만들지 않아요) */
  function openSendBoxPop(btn, key) {
    closeCatPop(); flushAll();
    const from = st.view; if (!editable(from)) return;
    const bx = deptBoxes(from).find((x) => x.key === key); if (!bx || !bx.rows.length) return;
    const ids = bx.rows.map((q) => q.id); const rows = st.rows.filter((q) => ids.includes(q.id) && !q.deleted && q.dept === from); if (!rows.length) return;
    const linked = []; rows.forEach((q) => rowAllocs(q).forEach((a) => { if (!linked.includes(a)) linked.push(a); }));
    const pop = document.createElement('div'); pop.id = 'cat-pop'; pop.className = 'cat-pop send-pop';
    pop.innerHTML = popX + '<p>' + esc(bx.name || '이 세부사업') + ' ' + rows.length + '줄을 통째로 어느 부서로 보낼까요?</p>' +
      (linked.length ? '<h6>' + esc(AN0()) + ' 연결 ' + linked.length + '개도 같이 따라가요</h6>' : '') +
      expDepts().filter((d) => d.id !== from).map((d) => '<button data-to="' + esc(d.id) + '">' + esc(d.name) + (statusOf(d.id) === 'confirmed' ? ' (' + WD.state.confirmed + ')' : '') + '</button>').join('');
    pop.style.maxHeight = '440px'; document.body.appendChild(pop);
    placePop(pop, btn, 'right');
    setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
    pop.onclick = async (e) => {
      const x = e.target.closest('button[data-to]'); if (!x) return; const to = x.dataset.to; closeCatPop();
      const base = Math.max(0, ...deptRows(to).map((q) => q.order || 0));
      const sorted = rows.slice().sort((a, b2) => (a.order || 0) - (b2.order || 0));
      const changes = sorted.map((q, i) => [q.id, { dept: q.dept, order: q.order || 0 }, { dept: to, order: base + 1024 * (i + 1) }]);
      changes.forEach(([rid, , p2]) => Object.assign(st.rows.find((y) => y.id === rid), p2));
      renderView(); pushHist({ label: '세부사업 통째로 보내기', rows: changes });
      try { await store.updateRows(st.year, changes.map(([rid, , p2]) => [rid, p2]));
        toast('"' + (bx.name || '세부사업') + '" ' + rows.length + '줄을 ' + deptName(to) + '(으)로 보냈어요.' + (linked.length ? ' ' + AN0() + ' 연결 ' + linked.length + '개(' + linked.slice(0, 2).join(', ') + (linked.length > 2 ? ' 등' : '') + ')도 같이 따라갔어요.' : '') + ' 되돌리기로 취소할 수 있어요.', { label: deptName(to) + ' 보기', fn: () => { location.hash = '#' + to; } });
      } catch (er) { fail(er); }
    };
    setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
  }
  function catOut(e) { if (!e.target.closest || !e.target.closest('#cat-pop')) closeCatPop(); }
  // 작은 창은 모두 Esc·바깥 누르기·× 로 닫혀요
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#cat-pop')) closeCatPop(); });
  // 작은 창의 오른쪽 위 ×: 어느 창이든 같은 단추로 닫혀요
  document.addEventListener('click', (e) => { const x = e.target.closest && e.target.closest('[data-pop-x]'); if (!x) return; const p = x.parentElement; e.stopPropagation();
    if (p.id === 'cat-pop') closeCatPop(); else if (p.id === 'note-pop' && p._close) p._close(); else p.remove(); }, true);
  const popX = '<button class="icon pop-x" data-pop-x title="닫기 (Esc)">×</button>';
  function closeCatPop() { const p = $('#cat-pop'); if (p) p.remove(); document.removeEventListener('mousedown', catOut, true); }
  // 학교 규칙(사용자 12-14): 산출내역에 강사비 → 운영수당, 비품구입비 → 비품구입비, 협의회 + 통합교부 → 목적사업업무추진비. 무조건 이 비목
  const costRule = (r) => { const b = String((r && r.basis) || ''); if (/강사(비|료|수당)/.test(b)) return '운영수당'; if (/비품\s*구입/.test(b)) return '비품구입비'; if (/협의회/.test(b) && rowAllocs(r).length) return '목적사업업무추진비'; return ''; };
  const suggest = (r) => { if (r && r.dept === REV) return { cost: '', check: false, why: '' }; const k = costRule(r); return k ? { cost: k, check: false, why: '산출내역 규칙' } : C.suggestCost(r, guide, prevCosts()); };
  const ME = 'me'; // 내 담당: 부서와 상관없이 내가 담당자인 줄을 부서 상세와 같은 화면으로 모아 봐요(값만 고침)
  /* 조정자(교감선생님): 행정실이 정한 가용 예산 안에서 맡은 부서의 한도를 나누고, 확정 전까지 줄도 고쳐요 */
  const MID = 'mid';
  const BIZ = 'biz'; // 협의회비(일반업무추진비) 한도 관리: 행정실만
  const ALLR = 'rows'; // 모든 줄(행정실): 모든 부서의 줄을 한 표로 봐요. 내 담당과 같은 화면(값만 고침)
  const cap = () => (st.config && st.config.cap) || { amount: 0, depts: [] };
  /* 세 덩어리: 인건비(행정실(인건비)) · 행정실 · 교무실(그 밖의 모든 부서). 교무실 몫 = 학교 자체 운영비 세입 − 행정실 쪽 자체 운영비 */
  const isOffice = (id) => /^행정실/.test(deptName(id) || '');
  const gyoDepts = () => expDepts().filter((d) => !isOffice(d.id));
  /** 줄이 어느 돈에서 나가나: own(학교 자체 운영비) · alloc(통합교부 지정) · fee(수익자부담) · pay(인건비 보조금) · ''(목적사업비 교부 예정) */
  const ownKind = (r) => (deferred(r) ? '' : rowAllocs(r).length ? 'alloc' : feeOf(r) ? 'fee' : payOf(r) ? 'pay' : 'own');
  /** 통합교부 묶음별로 배부액과 편성액을 견줘요. 학교 돈 보탬(행정실 표시)으로 넘긴 돈은 따로(mix) */
  function allocSummary() {
    const x = { n: 0, under: 0, over: 0, budget: 0, used: 0, mixN: 0, mix: 0, all: 0 }; const seen = new Set();
    allocList().forEach((al) => { const pl = allocPool(al.n); const key = pl.names.slice().sort().join('|'); if (seen.has(key)) return; seen.add(key);
      x.budget += pl.budget; x.used += pl.used;
      const add = (d, m) => { x.all++; if (!d) return; if (d < 0 && m) { x.mixN++; x.mix -= d; return; } x.n++; if (d > 0) x.under += d; else x.over -= d; };
      if (pl.names.length < 2) { add(pl.budget - pl.used, pl.names.some((n) => (allocOf(n) || {}).m)); return; }
      // 여러 사업이 걸린 묶음은 사업마다 자기 줄로 따로(사용자 12-21). 사업을 아직 안 고른 줄은 넘친 돈으로 셈해요
      pl.names.forEach((n) => { const u = pl.rows.filter((r) => { const q = rowAllocs(r); return q.length === 1 && q[0] === n; }).reduce((a, r) => a + amt(merged(r)), 0); add(((allocOf(n) || {}).a || 0) - u, (allocOf(n) || {}).m); });
      const P = pl.rows.filter((r) => rowAllocs(r).length > 1).reduce((a, r) => a + amt(merged(r)), 0); if (P) { x.n++; x.over += P; } });
    return x;
  }
  function gyoShare() {
    const R0 = st.config && st.config.ownRev; if (R0 == null || !+R0) return null;
    if (!st.admin && !st.allRead) return null; // 모든 부서 줄을 못 받으면 행정실 줄이 빠져 숫자가 틀려요 → 안 보여요
    const x = { rev: +R0, office: 0, gyo: 0, fixed: 0, dept: {} };
    // 통합교부는 배부액대로 편성된다고 보고 교무실 몫과 완전히 따로 셈해요. 배부액과 다른 사업은 따로 알려요(그 부서 화면에서 맞추기)
    st.rows.forEach((r) => { if (!live(r) || r.dept === REV) return; const k = ownKind(r); if (!k) return; const a = amtB(r); const off = isOffice(r.dept);
      if (k === 'own') { if (off) x.office += a; else { x.gyo += a; x.dept[r.dept] = (x.dept[r.dept] || 0) + a; } } else if (!off && k !== 'pay') x.fixed += a; });
    // 학교 돈 보탬(행정실이 표시한 사업): 배부액을 넘긴 돈은 그 줄이 있는 쪽(행정실/교무실) 몫에서 빼요
    x.alloc = allocSummary(); x.mix = x.alloc.mix; x.avail = x.rev - x.office - x.mix; x.left = x.avail - x.gyo; return x;
  }
  /** 교무 부서 화면 맨 위: 교무실이 쓸 수 있는 돈과 지금 요구 합계 */
  function gyoBar(el, deptId, side) {
    if (!el) return; const x = gyoShare(); const show = !!x && (!deptId || !isOffice(deptId)); el.hidden = !show; if (!show) return;
    const AN = (st.config && st.config.allocShort) || '통합교부'; const T = window.AdjEq ? window.AdjEq.term : null;
    // 아랫줄(조정대상 카드)은 부서 현황·조정에서만. 부서 화면은 교무실 몫 한 줄 + 우리 부서
    // 조정 화면도 부서 현황과 같은 숫자(사용자 12-14)
    const o = st.admin && (el.id === 'av-gyo' || el.id === 'mv-gyo') ? ownRevSnap() : null; const eqOn = !!(o && o.p && T);
    const sg = (n) => (n > 0 ? '+' : '') + won(n);
    const W = (t, cls, attr) => '<div class="adj-eq gy-c ' + (cls || '') + '"' + (attr || '') + '>' + t + '</div>';
    // 윗줄: 교무실 몫 계산(숫자만, 같은 간격). 끝 칸(파랑)은 아랫줄 가운데 파란 카드와 같은 숫자예요
    const n = (lbl, v, cls) => '<div class="gy-n ' + (cls || '') + '"><span>' + lbl + '</span><b>' + v + '</b></div>';
    const opi = (t) => '<i class="gy-op">' + t + '</i>';
    // 학교 자체 운영비가 어디서 왔나: 총 운영비(일반재원 세입) − 통합교부 배부
    // 교육청 '학교기본운영비 현황'과 같은 말로: 학교기본운영비(전출액) − 통합교부 − 법인부담금 대체 + 그 밖의 세입
    const ob = st.admin ? ownRevSnap() : null; const B = ob && ob.b;
    const from = B ? '<div class="gy-from">학교기본운영비 <b>' + won(B.t) + '</b> − ' + esc(AN) + ' <b>' + won(B.a) + '</b>' + (B.c ? ' − 법인부담금 대체 <b>' + won(B.c) + '</b>' : '') + '</div>' +
      (B.o ? '<div class="gy-from">+ 그 밖의 세입 <b>' + won(B.o) + '</b> <small>(사용료·이자·잉여금 등)</small></div>' : '') : '';
    const rowA = '<div class="gy-line">' + '<div class="gy-n src"><span>학교 자체 운영비 <small>학교가 정해서 쓰는 돈</small></span><b>' + won(x.rev) + '</b>' + from + '</div>' + opi('−') + n('학교 필수 유지비 <small>' + (x.mix ? '공과금·시설·용역 + ' + esc(AN) + ' 보탬' : '공과금·시설·용역') + '</small>', won(x.office + x.mix)) + opi('=') +
      n('교무실이 쓸 수 있는 돈', won(x.avail), 'big') + opi('−') + n('교무 부서 요구 합계', won(x.gyo)) + opi('=') + n('교무실 견주면', sg(x.left) + '<em>' + (x.left < 0 ? '감액 필요' : x.left > 0 ? WD.room : '딱 맞아요 ✓') + '</em>', 'own') +
      ((st.admin || st.mid) && st.view !== MID ? '<a class="gy-go" href="#mid">부서별로 보기 ›</a>' : '') + '</div>';
    // 아랫줄(행정실): 다른 재원 + 통합교부 맞추기 + 교무실 견주면 = 조정대상 — 같은 폭 카드
    let rowB = '';
    if (eqOn) {
      const parts = o.p.filter((q) => q.k !== 'own' && q.k !== 'alloc' && Math.round(q.v));
      const total = +o.rt - +o.et; const al = { k: 'alloc', v: x.alloc.under - x.alloc.over, off: x.alloc.n > 0, sub: WD.alloc.set + ' ' + wonP(x.alloc.budget) + ' · ' + WD.alloc.put + ' ' + wonP(x.alloc.used) + (x.alloc.n ? ' · ' + x.alloc.n + '개 사업 다름' : '') };
      const rest = total - parts.reduce((a2, q) => a2 + Math.round(q.v), 0) - al.v - x.left; if (rest) parts.push({ k: 'rest', v: rest });
      const cards = parts.map((q) => W(T(q, { an: AN }))).concat([W(T(al, { an: AN }), 'gg-al', ' data-gy-alloc role="button" tabindex="0" title="누르면 사업별로 보여요"'), W(T({ k: 'own', v: x.left, label: '교무실 견주면', sub: '윗줄 결과' + (x.mix ? ' · ' + AN + ' 보탬 포함' : '') }))]);
      rowB = '<div class="gy-cards" style="--n:' + (cards.length + 1) + '">' + cards.join(opi('+')) + opi('=') + W(T({ k: 'total', v: total, label: '조정대상 (세입 − 세출)' }), 'gg-tot') + '</div>';
    }
    // 맨 위 한 문장: 3초 안에 '얼마 줄여야(늘려야) 하나'. 오른쪽에 작은 현황(부서 현황 화면)
    // 행정실: 편성 도우미와 같은 문장(js/words.js). 오류 수는 편성 도우미가 같은 합계로 점검했을 때만 믿어요
    const raw = eqOn ? ownRevRaw() : null; const same = !!raw && raw.bad != null && Math.round(raw.rt) === Math.round(o.rt) && Math.round(raw.et) === Math.round(o.et);
    const say = eqOn ? WD.say({ rt: o.rt, et: o.et, bad: same ? raw.bad : null, won: wonW })
      : !x.gyo ? { lv: 'none', html: '교무 부서 요구를 넣으면 여기서 견줘 드려요' }
        : { lv: x.left < 0 ? 'bad' : x.left > 0 ? 'up' : 'ok', html: x.left < 0 ? '교무실 요구를 <b>' + wonW(-x.left) + '</b> 줄여야 맞아요' : x.left > 0 ? '교무실이 <b>' + wonW(x.left) + '</b> 더 쓸 수 있어요' : '교무실 몫과 요구가 딱 맞아요' };
    const head = '<div class="gy-top"><div class="gy-head ' + say.lv + '">' + say.html + '</div>' + (side ? '<div class="gy-side">' + side + '</div>' : '') + '</div>';
    el.innerHTML = head + rowA + rowB;
    el.onclick = (e) => { if (!e.target.closest('[data-gy-alloc]')) return; location.hash = '#all'; setTimeout(() => { const t = $('#av-alloc'); if (t) { t.hidden = false; const dt = t.querySelector('details'); if (dt) dt.open = true; t.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, 300); };
  }
  /** 편성 도우미가 점검을 다시 마치면 맨 위 문장도 새 오류 수로(현황 숫자는 그대로 둬요) */
  function gyoAgain() { const el = $('#av-gyo'); if (!el || el.hidden) return; const s = el.querySelector('.gy-side'); gyoBar(el, null, s ? s.innerHTML : ''); }
  const midIds = () => (gyoShare() ? gyoDepts().map((d) => d.id) : cap().depts || []);
  const midDepts = () => { const c = midIds(); return expDepts().filter((d) => c.includes(d.id) && (st.admin || myDepts().includes(d.id))); };
  const limitOf = (id) => { const v = st.status[id] && st.status[id].limit; return v == null || v === '' ? null : +v; };
  const midCan = (id) => st.mid && myDepts().includes(id) && statusOf(id) !== 'confirmed';
  const editable = (id) => id !== ME && id !== ALLR && id !== MID && (st.admin || statusOf(id) === 'draft' || midCan(id));
  const rowOpen = (r) => st.admin || statusOf(r.dept) === 'draft' || midCan(r.dept);
  // 줄 내용은 우리 부서 줄이나 내가 맡은 줄만 고쳐요. 담당자 칸은 아직 제출 전인 부서면 누구나 바꿀 수 있어요
  /* 진행상황(사용자 12-15): 줄마다 담당자 본인이 '완료' → 그 줄 잠김. 부서 확정은 부서장만(부서장이 비어 있으면 부서원 누구나) */
  const myEmail = () => (st.user ? st.user.email : '');
  const doneLocked = (r) => !!(r && r.done) && !st.admin;
  const boss = () => st.admin || !!(st.allow && st.allow.boss); // 행정실·교감·실장은 담당자가 아니어도 완료를 눌러요(사용자 12-15)
  const canDone = (r) => !!r && statusOf(r.dept) === 'draft' && (boss() ? !!r.owner || st.admin : !!r.owner && r.owner === myEmail());
  const myName = () => (st.allow && st.allow.name) || '';
  const amHead = (dId) => { if (st.admin) return true; const d = depts().find((x) => x.id === dId); const h = d && String(d.head || '').replace(/\s/g, ''); return h ? !!myName() && h === myName().replace(/\s/g, '') : myDepts().includes(dId); };
  const doneCount = (rows) => ({ n: rows.length, k: rows.filter((r) => r.done).length });
  async function setDone(rows, on) {
    const list = rows.filter((r) => canDone(r) && !!r.done !== on); if (!list.length) { toast(on ? '완료할 내 줄이 없어요.' : '풀 줄이 없어요.'); return; }
    flushAll(); const at = new Date().toISOString();
    const patch = on ? { done: true, doneBy: myEmail(), doneAt: at } : { done: false, doneBy: null, doneAt: null };
    const hist = list.map((r) => [r.id, { done: !!r.done, doneBy: r.doneBy || null, doneAt: r.doneAt || null }, patch]);
    list.forEach((r) => Object.assign(r, patch)); renderView(); if (list.length > 1) pushHist({ label: on ? '줄 완료' : '완료 풀기', rows: hist });
    try { await store.updateRows(st.year, list.map((r) => [r.id, patch])); toast(on ? list.length + '줄을 완료했어요. 다시 누르면 풀려요.' : list.length + '줄 완료를 풀었어요.'); } catch (er) { fail(er); }
  }
  /** 세부사업 머리 줄의 완료 단추 하나(사용자 12-22): 그 아래 줄(내가 완료할 수 있는 줄)을 한꺼번에. 일부만이면 반쯤 + 'k/n' */
  function boxDone(b) {
    const rs = b.rows.filter((r) => live(r) && r.owner); if (!rs.length) return ''; const can = rs.filter(canDone); const k = rs.filter((r) => r.done).length; const n = rs.length;
    const all = k === n; const part = k > 0 && !all;
    return '<button class="done-chk box-done' + (all ? ' on' : part ? ' part' : '') + '" data-act="done-box"' + (can.length ? '' : ' disabled') + ' title="' + (all ? '이 세부사업 ' + n + '줄 모두 완료됨 · 누르면 모두 풀어요' : '이 세부사업 줄 ' + n + '개 중 ' + k + '개 완료 · 누르면 ' + (can.length < n ? '내가 완료할 수 있는 ' + can.length + '줄을' : '모두') + ' 완료해요') + '">✓</button>' + (part ? '<em class="box-dn">' + k + '/' + n + '</em>' : '');
  }
  const rowMine = (r) => st.admin || myDepts().includes(r.dept) || !!(st.user && r.owner === st.user.email);
  // 부서 한도는 교감 조정 화면과 같은 기준(학교 자체 운영비 줄)으로 견줘요
  const limSum = (id) => { const G = gyoShare(); return deptRows(id).filter((r) => !G || ownKind(r) === 'own').reduce((a, r) => a + amtB(r), 0); };
  function limitNote(id, t) {
    const l = limitOf(id); if (l == null) return '';
    const d = l - t;
    return '<span class="limit-note ' + (d < 0 ? 'over' : 'ok') + '" title="교감선생님이 정한 이 부서의 한도예요">한도 ' + fmt(l) + '원 · ' + (d < 0 ? '<b>' + wonW(-d) + '을 감액하세요</b>' : d === 0 ? '한도와 딱 맞아요 ✓' : WD.room + ' ' + wonW(d)) + '</span>';
  }
  function renderMid() {
    const c = cap(); const G = gyoShare(); const A0 = G ? G.avail : +c.amount || 0;
    // 교무실 몫과 견주는 건 학교 자체 운영비 줄만(통합교부 지정·수익자부담·목적사업비·인건비 보조금 줄은 따로)
    const isOwn = (r) => !G || ownKind(r) === 'own';
    const list = midDepts().map((d) => { const rows = deptRows(d.id); const own = rows.filter(isOwn); return { d, t: own.reduce((a, r) => a + amtB(r), 0), p: own.reduce((a, r) => a + prevB(r), 0), f: rows.filter((r) => !isOwn(r) && ownKind(r) !== 'pay').reduce((a, r) => a + amtB(r), 0), l: limitOf(d.id), s: statusOf(d.id), adj: rows.filter((r) => r.adjBy).length }; });
    gyoBar($('#mv-gyo'));
    const T = list.reduce((a, x) => a + x.t, 0); const P = list.reduce((a, x) => a + x.p, 0); const L = list.reduce((a, x) => a + (x.l || 0), 0);
    const left = A0 - T;
    // 교무 띠가 같은 숫자를 보여 주면 위 칩은 빼요
    $('#mv-stats').innerHTML = G ? '' : stat(A0 ? won(A0) : '—', G ? '교무실 몫' : '가용 예산') + stat(won(T), '요구 합계') + stat('<span class="' + (left < 0 ? 'up' : 'down') + '">' + (A0 ? (left < 0 ? won(-left) + ' 감액 필요' : left === 0 ? '딱 맞아요 ✓' : WD.room + ' ' + won(left)) : '—') + '</span>', G ? '교무실 몫과 견주면' : '가용 예산과 견주면');
    $('#mv-note').innerHTML = (!A0 || !list.length ? (st.admin ? '세입을 넣으면 교무실 몫이 계산돼요.' : '교무실 몫이 아직 정해지지 않았어요.')
      : '부서마다 <b>한도</b>를 적으면 그 부서 화면에 보여요.' + (A0 - L !== 0 && L ? ' 지금 한도 합계는 <b>' + fmt(L) + '원</b>, ' + (A0 - L > 0 ? '아직 <b>' + fmt(A0 - L) + '원</b>을 더 나눌 수 있어요.' : '가용 예산보다 <b class="bad-text">' + fmt(L - A0) + '원</b> 많아요.') : ''));
    const active = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.limit;
    if (active) return; // 한도를 적는 중에는 표를 다시 그리지 않아요
    $('#mv-table').innerHTML = '<thead><tr><th>부서</th><th>부서장</th><th class="num" title="학교 자체 운영비 줄만">요구액</th><th class="num">작년</th><th class="num">한도</th><th class="num">한도와 견주면</th><th>상태</th><th></th></tr></thead><tbody>' +
      list.map((x) => { const d = x.l == null ? null : x.l - x.t; const lock = x.s === 'confirmed' && !st.admin;
        return '<tr><td><a href="#' + x.d.id + '"><b>' + esc(x.d.name) + '</b></a>' + (x.adj ? ' <span class="tag adj" title="조정한 줄 수">조정 ' + x.adj + '</span>' : '') + '</td><td>' + esc(x.d.head || '') + '</td><td class="num"><b>' + fmt(x.t) + '</b>' + (x.f ? '<small class="muted" title="통합교부 지정 사업·수익자부담 등 돈이 정해진 줄은 따로 셈해요">따로 ' + fmt(x.f) + '</small>' : '') + '</td><td class="num">' + fmt(x.p) + '</td>' +
          '<td class="num"><input class="num lim" data-limit="' + x.d.id + '" inputmode="numeric" placeholder="한도 적기" value="' + (x.l == null ? '' : fmt(x.l)) + '"' + (lock ? ' disabled' : '') + '></td>' +
          '<td class="num">' + (d == null ? '<span class="muted">—</span>' : d < 0 ? '<b class="bad-text">' + fmt(-d) + '원을 감액하세요</b>' : d === 0 ? '한도와 딱 맞아요 ✓' : WD.room + ' ' + fmt(d) + '원') + '</td>' +
          '<td><span class="pill ' + STATUS[x.s][1] + '">' + STATUS[x.s][0] + '</span></td><td><a class="btn small" href="#' + x.d.id + '">열기</a></td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td colspan="2">합계</td><td class="num"><b>' + fmt(T) + '</b></td><td class="num">' + fmt(P) + '</td><td class="num">' + (L ? fmt(L) : '') + '</td><td class="num">' + (L && list.every((x) => x.l != null) ? (L - T < 0 ? fmt(T - L) + '원을 감액하세요' : L === T ? '딱 맞아요 ✓' : WD.room + ' ' + fmt(L - T) + '원') : '') + '</td><td colspan="2"></td></tr></tfoot>';
  }
  function bindMid() {
    const tb = $('#mv-table'); if (!tb) return;
    tb.addEventListener('input', (e) => { const i = e.target; if (!i.dataset.limit) return; const n = C.num(i.value); i.value = n == null ? '' : fmt(n); });
    tb.addEventListener('change', (e) => {
      const i = e.target; if (!i.dataset.limit) return; const id = i.dataset.limit; const n = C.num(i.value);
      store.setStatus(st.year, id, { state: statusOf(id), limit: n == null ? null : n }).then(() => { saving(false); i.blur(); renderMid(); }, fail);
    });
    tb.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.limit) e.target.blur(); });
  }

  /* ---------------- 공통 ---------------- */
  const toastActs = {};
  function toast(msg, action) {
    // 같은 탭 안 창일 때는 편성 도우미 화면에 띄워요(창이 길어 아래 알림이 화면 밖에 있을 수 있어서)
    if (EMBED && !document.body.classList.contains('rq-sheet')) {
      const id = String(Date.now()) + Math.random(); if (action) toastActs[id] = action.fn;
      tellParent({ rq: 'toast', msg, label: action ? action.label : '', id });
      return;
    }
    const t = $('#toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button class="link">' + esc(action.label) + '</button>' : '');
    t.classList.add('show');
    if (action) $('button', t).onclick = () => { action.fn(); t.classList.remove('show'); };
    t.onclick = (e) => { if (!e.target.closest('button')) t.classList.remove('show'); }; clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), action ? 7000 : 2800);
  }
  function saving(on, err) {
    const el = $('#rq-save');
    el.textContent = err ? '저장 실패 · ' + err : on ? '저장 중…' : '저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    el.classList.toggle('bad-text', !!err);
  }
  const fail = (e) => { console.error(e); const m = e && e.code === 'permission-denied' ? '권한이 없어요(부서 확정이나 행정실 마감으로 잠긴 요구서이거나 담당 부서가 아니에요)' : (e && e.message) || '오류'; saving(false, m); toast(m); };
  function copy(text, msg) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(msg || '복사했어요.'), () => { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(msg || '복사했어요.'); }); }

  /* ---------------- 파이어베이스 설정 찾기 ---------------- */
  function firebaseConfig() {
    const m = location.hash.match(/cfg=([A-Za-z0-9+/=_-]+)/);
    if (m) {
      try { const c = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); if (c.apiKey) { localStorage.setItem(CFG_KEY, JSON.stringify(c)); localStorage.setItem(SITE.b('budget-standalone'), '1'); history.replaceState(null, '', location.pathname + location.search); } } catch (e) { /* 무시 */ }
    }
    if (window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey) return window.FIREBASE_CONFIG;
    try { const c = JSON.parse(localStorage.getItem(CFG_KEY)); if (c && c.apiKey) return c; } catch (e) { /* 무시 */ }
    return null;
  }
  const teacherLink = (cfg) => (window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey ? location.origin + location.pathname.replace(/request\.html$/, 'r') : location.origin + location.pathname) + (cfg && !window.FIREBASE_CONFIG ? '#cfg=' + btoa(unescape(encodeURIComponent(JSON.stringify(cfg)))).replace(/\+/g, '-').replace(/\//g, '_') : '');

  /* ---------------- 시작 ---------------- */
  const EMBED = params.get('embed') === '1' && window.parent !== window;
  const M = params.get('m') === '1' && !EMBED; // 휴대폰 화면(/web1/m): 부서별 한도·요구서 조정·대화만
  /** 편성 도우미 계산값(이 브라우저에 저장된 것)을 요구서 설정에 올려도 되는 기기인가: 휴대폰에는 편성 도우미 자료가 없거나 옛것이라 올리지 않아요 */
  const PUB_DEV = !M && !(() => { try { return matchMedia('(max-width: 760px)').matches && matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } })();
  // 편성 도우미 값(세입·통합교부 등)은 최종관리자(보안 규칙의 관리자 이메일을 이 컴퓨터에서 정한 사람) 컴퓨터에서만 올려요.
  // 다른 관리자(교감선생님 등) 컴퓨터의 빈 편성 도우미 값이 덮어쓰지 않게
  const pubMine = () => { if (store.mode !== 'firebase') return true; const o = String(localStorage.getItem(OWNER_KEY) || '').toLowerCase(); return !!(o && st.user && String(st.user.email || '').toLowerCase() === o); };
  const PUB_OK_ = () => PUB_DEV && pubMine();
  const tellParent = (msg) => { if (EMBED) try { window.parent.postMessage(Object.assign({ rq: '' }, msg), location.origin); } catch (e) { /* 무시 */ } };
  async function start() {
    if (EMBED) {
      document.body.classList.add('rq-embed');
      // 내용 높이를 편성 도우미에 알려서 바깥 페이지 스크롤 하나로만 움직여요(부서 창이 열려 있을 땐 제외)
      let lastH = 0;
      const tellH = () => { if (document.body.classList.contains('rq-sheet')) return; const h = document.body.offsetHeight; if (Math.abs(h - lastH) > 2) { lastH = h; tellParent({ rq: 'height', h }); } };
      if (window.ResizeObserver) new ResizeObserver(tellH).observe(document.body);
      window.addEventListener('load', tellH); setInterval(tellH, 1500);
    }
    // 편성 도우미에서 테마를 바꾸면 같이 바뀌어요
    window.addEventListener('storage', (e) => { if (e.key !== SITE.k('theme')) return; const t = e.newValue; if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); });
    $('#rq-school').textContent = school.name || '';
    $('#rq-year').innerHTML = [st.year - 1, st.year, st.year + 1].map((y) => '<option value="' + y + '"' + (y === st.year ? ' selected' : '') + '>' + y + '학년도</option>').join('');
    $('#rq-year').onchange = (e) => { params.set('y', e.target.value); location.search = params.toString(); };
    $('#dl-qty').innerHTML = [...new Set([...C.QTY_UNITS, ...C.EDU_UNITS])].map((u) => '<option value="' + u + '">').join('');
    $('#dl-cnt').innerHTML = C.CNT_UNITS.map((u) => '<option value="' + u + '">').join('');
    $('#dl-revtabs').innerHTML = C.REV_TABS.map((t) => '<option value="' + t + '">').join('');
    $('#dl-revcost').innerHTML = (guide.revenue || []).filter((r) => r.pri !== false).map((r) => '<option value="' + esc(r.name) + '">' + esc(String(r.hang || '').replace(/^\w+\s*/, '')) + '</option>').join('');
    $('#dl-subs').innerHTML = subs.map((s) => '<option value="' + esc(s.s) + '">' + esc(s.u) + '</option>').join('');
    bind(); if (M) bindM();
    const cfg = params.get('demo') ? null : firebaseConfig(); // ?demo=1 이면 체험 모드
    const emu = params.get('emu');
    store = cfg ? window.ReqStore.createFirebase(cfg, emu ? { emulator: { auth: emu.split(',')[0], firestore: emu.split(',')[1] } } : null) : window.ReqStore.createLocal();
    if (store.mode === 'local') { $('#rq-banner').hidden = false; $('#rq-banner').innerHTML = '<b>체험 모드</b> 아직 구글 파이어베이스에 연결하지 않아 이 브라우저에만 저장돼요. 선생님들과 함께 쓰려면 <a href="#" data-go="admin">관리 → 연결 설정</a>을 따라 해 주세요.'; }
    try { await store.init(); } catch (e) { $('#rq-banner').hidden = false; $('#rq-banner').textContent = '파이어베이스를 불러오지 못했어요: ' + (e.message || e); return; }
    try { if (await store.completeLink()) toast('이메일 링크로 로그인했어요.'); } catch (e) { $('#rq-login-msg').textContent = '로그인 링크가 만료됐거나 잘못됐어요. 다시 받아 주세요.'; }
    store.onAuth(onUser);
  }

  async function onUser(u) {
    unsubs.forEach((f) => f && f()); unsubs = [];
    st.user = u; st.allow = null; st.admin = false; st.diffMode = null; if (u) loadDiffMode();
    $('#rq-user').textContent = u ? (u.email) : '';
    $('#rq-out').hidden = !u || store.mode === 'local';
    show(u ? null : 'login');
    if (!u) return;
    try {
      st.allow = await store.getAllow(u.email);
      // 처음 설정한 관리자: 규칙에 적은 이메일이면 자기 자신을 명단에 관리자로 넣는다
      if (!st.allow && localStorage.getItem(OWNER_KEY) === u.email) {
        st.allow = { name: u.name || '', depts: [], admin: true };
        await store.setAllow(u.email, st.allow);
      }
    } catch (e) { st.allow = null; }
    if (!st.allow) {
      $('#rq-denied-email').textContent = u.email; show('denied');
      // 처음 설정: 보안 규칙에 적은 관리자 이메일이면 스스로 명단에 관리자로 들어가요(다른 사람이 누르면 규칙이 막아요)
      $('#rq-denied-owner').onclick = async () => {
        try { await store.setAllow(u.email, { name: u.name || '', depts: [], admin: true }); localStorage.setItem(OWNER_KEY, u.email); onUser(u); }
        catch (e) { toast('관리자로 등록하지 못했어요. 파이어베이스 보안 규칙에 이 이메일이 관리자로 들어가 있는지 확인해 주세요.'); }
      };
      $('#rq-denied-msg').textContent = '';
      store.requestAccess(u.name || '').then(() => ($('#rq-denied-msg').textContent = '행정실에 승인 요청을 보냈어요. 승인되면 이 화면이 저절로 바뀌어요.'), () => ($('#rq-denied-msg').textContent = '행정실에 이 이메일을 알려 주세요.'));
      // 승인되면 저절로 들어가도록 내 명단 문서를 지켜본다
      const t = setInterval(async () => { try { if (await store.getAllow(u.email)) { clearInterval(t); onUser(u); } } catch (e) { /* 무시 */ } }, 15000);
      unsubs.push(() => clearInterval(t));
      return;
    }
    st.admin = !!st.allow.admin; st.mid = !st.admin && !!st.allow.mid;
    show('main');
    const y = st.year; loadHist();
    unsubs.push(store.watchConfig(y, (c) => {
      st.config = c;
      if (!c && st.admin) { setTimeout(initConfig, 0); return; }
      if (st.admin && PUB_OK_()) { publishPrevCosts(); publishAllocs(); publishDefer(); publishOwnRev(); }
      refreshSubs();
      // 세입 칸이 없으면 한 번 만들어 둬요
      if (st.admin && c && Array.isArray(c.depts) && !c.depts.some((d) => d.id === REV)) store.saveConfig(y, { depts: c.depts.concat([{ id: REV, name: '세입', head: '' }]) }).catch(() => {});
      route(); renderTabs();
    }, fail));
    if (st.admin) {
      unsubs.push(store.watchRows(y, null, (rows) => { st.rows = normOwners(rows); if (!st.ready) tellParent({ rq: 'ready' }); st.ready = true; renderView(); if (st.admin) renderTabs(); queueSync(); queueAutoAlloc(); queueAutoSeed(); queueAutoTidy(); if (gotoQueued) { const m = gotoQueued; gotoQueued = null; window.postMessage(m, location.origin); } if (seedQueued) { const f = seedQueued; seedQueued = null; f(); } }, fail));
      unsubs.push(store.watchStatus(y, (s) => { st.status = s; renderView(); renderTabs(); queueSync(); }, fail));
      unsubs.push(store.watchRequests((list) => { st.requests = list.filter((r) => !st.allowList.some((a) => a.email === r.email)); st.reqErr = false; renderTabs(); if (st.view === 'admin') renderAdmin(); }, () => { st.reqErr = true; if (st.view === 'admin') renderAdmin(); }));
      if (store.watchLogins) unsubs.push(store.watchLogins((list) => { st.logins = list; renderLogins(); }));
      if (store.watchAliases) unsubs.push(store.watchAliases((list) => { st.aliases = list; st.rows = normOwners(st.rows || []); if (st.view === 'admin') renderAdmin(); }));
      unsubs.push(store.watchAllow((list) => { st.allowList = list.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'ko')); publishPeople(); if (st.view === 'admin') renderAdmin(); else renderView(); }));
    } else {
      // 선생님: 모든 줄을 받아 봐요(새 보안 규칙). 규칙이 아직 옛것이면 자기 부서·내 줄만 받아요
      const afterMine = () => {
        if (st.autoMe) { st.autoMe = false; if (myRows().length > 10) { go(ALLR); return; } }
        if (!st.view && st.config) route(); else { renderView(); renderTabs(); }
      };
      let fell = false;
      const perDept = () => {
      const rowsBy = {}; let extra = []; const stSub = new Set(st.allow.depts || []);
      const mix = () => { const m = new Map(); [].concat(...Object.values(rowsBy), extra).forEach((r) => m.set(r.id, r)); st.rows = [...m.values()]; };
      (st.allow.depts || []).forEach((d) => {
        unsubs.push(store.watchRows(y, d, (rows) => { rowsBy[d] = normOwners(rows); mix(); renderView(); }, fail));
        unsubs.push(store.watchStatus(y, (s) => { Object.assign(st.status, s); renderView(); renderTabs(); }, fail, d));
      });
      // 내가 담당자인 줄은 다른 부서 것도 받아요. (보안 규칙을 아직 새로 안 붙였으면 조용히 넘어가요)
      unsubs.push(store.watchMine(y, u.email, (rows) => {
        extra = rows; mix();
        rows.forEach((r) => { if (r.dept && !stSub.has(r.dept)) { stSub.add(r.dept); unsubs.push(store.watchStatus(y, (s) => { Object.assign(st.status, s); renderView(); }, () => {}, r.dept)); } });
        afterMine();
      }, () => {}));
      };
      unsubs.push(store.watchRows(y, null, (rows) => { st.allRead = true; st.rows = normOwners(rows); afterMine(); }, () => { if (fell) return; fell = true; st.allRead = false; perDept(); }));
      unsubs.push(store.watchStatus(y, (s) => { Object.assign(st.status, s); renderView(); renderTabs(); }, () => {}));
    }
  }

  // 행정실 브라우저에 올린 작년 세출예산명세서의 비목표를 선생님들도 쓰도록 요구서 설정에 넣어 둬요
  function prevTable() {
    const a = adminState(); const items = (a && a.prevBudget && a.prevBudget.items) || [];
    return items.filter((x) => x.cost).map((x) => ({ s: x.s || '', item: x.item || '', cost: x.cost, b: String(x.label || (x.basis || [])[0] || '').slice(0, 80) })).slice(0, 1500);
  }
  function publishPrevCosts() {
    const t = prevTable(); if (!t.length || !st.config) return;
    const sig = t.length + ':' + t.map((x) => x.cost).join('').length;
    if (st.config.prevSig === sig) return;
    store.saveConfig(st.year, { prevCosts: t, prevSig: sig }).catch(() => {});
  }
  function initConfig() {
    const a = adminState();
    const list = a && a.depts && a.depts.length ? a.depts.map((d) => ({ name: d.name, head: d.head || '' })) : DEFAULT_DEPTS.map((n) => ({ name: n, head: '' }));
    store.saveConfig(st.year, { depts: list.map((d, i) => ({ id: 'd' + (i + 1), name: d.name, head: d.head })), approval: '담당, 부장, 교감, 교장', roundUnit: 1000 }).catch(fail);
  }

  function show(which) {
    $('#rq-login').hidden = which !== 'login';
    $('#rq-denied').hidden = which !== 'denied';
    $('#rq-main').hidden = which !== 'main';
    $('#rq-tabs').hidden = which !== 'main';
  }

  /* ---------------- 탭 ---------------- */
  function route() {
    let h = (location.hash.match(/^#(d\w+|rev|all|rows|admin|me|mid|biz)$/) || [])[1];
    const mine = myDepts(); const midOk = st.admin || st.mid;
    if (h === 'me') h = ALLR; // '내 담당'은 '전체 보기'(내 이름표)로 합쳤어요
    let v = h && (h === 'all' || h === 'admin' || h === BIZ ? st.admin : h === 'mid' ? midOk : h === ALLR || mine.includes(h)) ? h : st.view; if (v === 'me') v = ALLR;
    if (!v || (v !== 'all' && v !== 'admin' && v !== BIZ && v !== ALLR && v !== 'me' && v !== 'mid' && !mine.includes(v))) v = st.admin ? 'all' : st.mid ? 'mid' : mine[0] || (myRows().length ? ALLR : null);
    if (M) v = h && mine.includes(h) && h !== REV ? h : (!st.admin && !st.mid && mine.filter((d) => d !== REV).length === 1 ? mine.filter((d) => d !== REV)[0] : null);
    if (v !== st.view) { st.view = v; st.subFilter = ''; watchChat(); }
    renderView();
  }
  function go(v) { location.hash = v; }
  /** 옛 도메인(g.jbedu.kr)·새 도메인(ai.jbedu.kr)은 @ 앞이 같으면 같은 사람: 명단에 있는 주소로 맞춰 보여요(저장 자료는 그대로) */
  const altMail = (e) => { const m = String(e || '').toLowerCase().match(/^(.+)@(g|ai)\.jbedu\.kr$/); return m ? m[1] + (m[2] === 'g' ? '@ai.jbedu.kr' : '@g.jbedu.kr') : ''; };
  function normOwners(rows) {
    const L = st.allowList || []; if (!L.length) return rows; const has = (e) => L.some((a) => a.email === e);
    const al = st.aliases || [];
    rows.forEach((r) => { const o = String(r.owner || '').toLowerCase(); if (!o || has(o)) return; const x = al.find((q) => q.email === o); if (x && x.to) { r.owner = x.to; return; } const a = altMail(o); if (a && has(a)) r.owner = a; });
    return rows;
  }
  /** 명단의 다른 로그인 주소(alias) */
  const akaOf = (e) => (st.aliases || []).filter((a) => a.to === e).map((a) => a.email);
  /** 같은 사람으로 보이는 명단 줄: 이름이 같거나, g/ai.jbedu.kr의 @ 앞이 같아요 */
  function dupGroups() {
    const L = st.allowList || []; const out = []; const used = new Set();
    const nm = (p) => String(p.name || '').replace(/\s/g, '');
    L.forEach((p) => { if (used.has(p.email)) return; const g = L.filter((q) => q !== p && !used.has(q.email) && ((nm(p) && nm(q) === nm(p)) || altMail(q.email) === p.email)); if (!g.length) return; const all = [p].concat(g); all.forEach((x) => used.add(x.email)); out.push(all); });
    return out;
  }
  const ownedBy = (e) => st.rows.filter((r) => live(r) && (r.owner === e || r.doneBy === e)).length;
  function renderDups() {
    const el = $('#ad-dups'); if (!el) return; const G = dupGroups(); el.hidden = !G.length; if (!G.length) { el.innerHTML = ''; return; }
    const isAi = (e) => (/@ai\.jbedu\.kr$/.test(e) ? 1 : 0);
    el.innerHTML = '<b>같은 사람으로 보이는 명단 ' + G.length + '건</b><span class="muted small"> 한 줄로 합치면 어느 주소로 들어와도 한 사람이에요. 담당·완료는 남는 주소로 옮기고, 빠지는 줄은 기록으로 남겨요.</span>' +
      G.map((g, i) => { const keep = g.slice().sort((a, b) => ownedBy(b.email) - ownedBy(a.email) || isAi(b.email) - isAi(a.email))[0].email;
        return '<div class="rq-dup" data-g="' + i + '"><b>' + esc(g[0].name || '(이름 없음)') + '</b><span class="small muted">남길 주소</span><select data-k="keep">' + g.map((p) => '<option value="' + esc(p.email) + '"' + (p.email === keep ? ' selected' : '') + '>' + esc(p.email) + ' · 담당 ' + ownedBy(p.email) + '줄</option>').join('') + '</select><button class="btn small primary" data-act="merge">합치기</button></div>'; }).join('');
  }
  async function mergePeople(keep, others) {
    const K = st.allowList.find((x) => x.email === keep) || {}; const Os = st.allowList.filter((x) => others.includes(x.email));
    const nk = Object.assign({}, K); delete nk.email;
    nk.depts = [...new Set([].concat(K.depts || [], ...Os.map((o) => o.depts || [])))];
    ['admin', 'mid', 'boss'].forEach((k) => { if (K[k] || Os.some((o) => o[k])) nk[k] = true; });
    if (!nk.name) nk.name = (Os.find((o) => o.name) || {}).name || '';
    await store.setAllow(keep, nk);
    const at = new Date().toISOString();
    for (const o of Os) { const prev = Object.assign({}, o); delete prev.email; await store.setAlias(o.email, { to: keep, prev, by: myEmail(), at }); }
    for (const a of (st.aliases || []).filter((x) => others.includes(x.to))) { const v = Object.assign({}, a, { to: keep }); delete v.email; await store.setAlias(a.email, v); }
    const low = (v) => String(v || '').toLowerCase();
    const list = st.rows.filter((r) => others.includes(low(r.owner)) || others.includes(low(r.doneBy))).map((r) => { const p = {}; if (others.includes(low(r.owner))) p.owner = keep; if (others.includes(low(r.doneBy))) p.doneBy = keep; return [r.id, p]; });
    if (list.length) await store.updateRows(st.year, list);
    for (const o of Os) await store.removeAllow(o.email);
    if (store.addLog) store.addLog(st.year, { name: askName(), label: '명단 합치기: ' + String(nk.name || keep).slice(0, 30), kind: 'people', how: 'merge', ids: list.slice(0, 300).map((x) => x[0]), depts: [], rows: [] }).catch(() => {});
    return list.length;
  }
  /** 관리 › 명단 아래 '로그인 기록': 누가 어느 주소로 들어왔는지 */
  function renderLogins() {
    const t = $('#ad-logins'); if (!t) return; const L = (st.logins || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const nm = (e) => { const a = (st.allowList || []).find((x) => x.email === e); return a ? a.name || '' : ''; };
    $('#ad-logins-n').textContent = L.length ? L.length + '명 · 다른 주소로 들어온 사람 ' + L.filter((x) => x.via && x.via !== x.email).length + '명' : '';
    t.innerHTML = '<thead><tr><th>이름</th><th>명단 주소</th><th>들어온 주소</th><th>마지막 로그인</th></tr></thead><tbody>' + (L.length ? L.map((x) => '<tr><td>' + esc(nm(x.email) || x.name || '') + '</td><td>' + esc(x.email) + '</td><td' + (x.via && x.via !== x.email ? ' class="lg-alt"' : '') + '>' + esc(x.via || x.email) + '</td><td>' + esc(x.at ? whenS(x.at) : '') + '</td></tr>').join('') : '<tr><td colspan="4" class="muted">아직 기록이 없어요. 보안 규칙을 새로 붙여 넣은 뒤부터 쌓여요.</td></tr>') + '</tbody>';
  }
  /** 줄 하나로 이동해 잠깐 빛나게(대화방의 의견 글에서) */
  function gotoRow(id) {
    const r = st.rows.find((x) => x.id === id && live(x)); if (!r) { toast('지워진 줄이에요.'); return; }
    st.focusIds = null;
    const show = () => { const tr = $('#dv-grid tr[data-id="' + CSS.escape(id) + '"]'); if (!tr) return false; tr.scrollIntoView({ block: 'center', behavior: 'smooth' }); tr.classList.remove('row-flash'); void tr.offsetWidth; tr.classList.add('row-flash'); return true; };
    if (st.view === r.dept || st.view === ALLR || st.view === ME) { st.fold.delete && [...st.fold].forEach((k) => { if (String(k).includes(r.s || '')) st.fold.delete(k); }); renderView(); if (show()) return; }
    if (st.view !== r.dept) go(r.dept);
    let n = 0; const t = setInterval(() => { if (show() || ++n > 20) clearInterval(t); }, 150);
  }
  /** 행정실: 에듀파인 세출예산관리처럼 세입예산 · 세출예산 · 조정대상을 위쪽에 늘 보여요(편성 도우미가 계산한 값) */
  /** 편성 도우미가 계산해 둔 세입·세출·조정대상 계산식(같은 브라우저). 올해 것이 아니면 null */
  function ownRevRaw() { let o = null; try { o = JSON.parse(localStorage.getItem(OWNREV_KEY)); } catch (e) { o = null; } return o && +o.y === st.year && o.rt != null && o.et != null ? o : null; }
  /** 세입·세출 합계를 서버 줄로 바로 셈해요. 세입 = 직접 넣은 세입(rb) + 인건비·수익자부담 줄(세출과 같은 금액으로 저절로 잡히는 세입) */
  function liveTotals(rb) {
    if (rb == null || !(st.admin || st.allRead)) return null;
    let et = 0, auto = 0; st.rows.forEach((r) => { if (!live(r) || r.dept === REV) return; const a = amtB(r); et += a; const k = ownKind(r); if (k === 'pay' || k === 'fee') auto += a; });
    return { rt: +rb + auto, et };
  }
  // 이 컴퓨터 편성 도우미가 마지막으로 셈한 값. 세입·세출 합계는 서버 줄로 다시 셈해 덮어써요(편성 도우미가 닫혀 있어도 지금 줄 기준)
  function ownRevSnap() { const o = ownRevRaw(); if (!o) return null; const L = liveTotals(o.rb != null ? o.rb : null); return L ? Object.assign({}, o, L) : o; }
  function sumBox() {
    if (!st.admin || st.view === 'all') return ''; const o = ownRevSnap(); if (!o) return ''; const d = +o.rt - +o.et; // 부서 현황은 아래 큰 문장이 같은 숫자를 보여요
    return '<span class="rq-sum-top" title="세입예산 − 세출예산. 0이 되어야 해요"><span>세입예산</span><b>' + won(o.rt) + '</b><span>세출예산</span><b>' + won(o.et) + '</b><span>조정대상</span><b class="' + (d ? 'bad-text' : 'ok-text') + '">' + wonS(d) + '</b></span>';
  }
  /* 협의회비: 일반업무추진비 줄 합을 지침 한도(교당 + 교직원 × + 운영위원(정원)·간사 ×)와 견줘요 */
  function bizLim() {
    const b = guide && guide.bizLimit; if (!b) return 0;
    const a = adminState(); const sc = Object.assign({}, window.SCHOOL_DEFAULT || {}, (a && a.school) || {});
    const com = +(sc.committeeBasis !== 'current' && sc.committeeQuota != null ? sc.committeeQuota : sc.committee) || 0;
    const sec = b.secretary ? (sc.secretary == null ? 1 : +sc.secretary || 0) : 0;
    return { lim: b.perSchool + b.perStaff * (+sc.staff || 0) + b.perCommittee * (com + sec), staff: +sc.staff || 0, com, sec, b };
  }
  /** '학교 정보·숫자' 화면으로 바로 가는 단추(편성 도우미 안이면 그 화면을 열고, 따로 열었으면 새 창) */
  const setLink = (f) => EMBED ? '<button type="button" class="btn small primary" data-go-set="' + f + '">학교 정보·숫자에서 입력</button>' : '<a class="btn small primary" href="index.html#settings" target="_top">학교 정보·숫자에서 입력</a>';
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-go-set]'); if (!b) return; e.preventDefault(); tellParent({ rq: 'go-settings', f: b.dataset.goSet }); });
  /** 점검 화면에서 줄을 누르면: 전체 보기에서 그 줄(들)만. 걸러내기는 줄 id로 하고, 검색창엔 지울 수 있는 칩(세부항목·담당자 등)으로 보여요 */
  function focusRows(ids, label, dept) {
    const rs = st.rows.filter((r) => ids.includes(r.id) && live(r));
    if (!rs.length) { st.focusIds = null; if (st.view === ALLR) renderView(); else go(ALLR); return; }
    const same = (f) => { const v = rs.map(f); return v.every((x) => x && x === v[0]) ? v[0] : ''; };
    const chips = [dept ? deptName(dept) : rs.length > 1 ? same((r) => deptName(r.dept)) : '', same((r) => r.item || r.s), rs.length === 1 && !(rs[0].item) ? rs[0].basis : '', same((r) => personName(ownKey(r)))].map((x) => String(x || '').trim()).filter((x, i, a) => x && a.indexOf(x) === i);
    st.focusIds = { ids: new Set(rs.map((r) => r.id)), label: label || '', chips };
    st.q = ''; const q = $('#dv-q'); if (q) q.value = '';
    if (st.view === ALLR) renderView(); else go(ALLR);
  }
  const bizRows = (cost) => st.rows.filter((r) => live(r) && r.dept !== REV && r.cost === cost);
  const bizOver = () => { const L = bizLim(); return !!(L && L.lim && bizRows('일반업무추진비').reduce((x, r) => x + amtB(r), 0) > L.lim); };
  function renderBiz() {
    const L = bizLim(); const rs = bizRows('일반업무추진비'); const ps = bizRows('목적사업업무추진비');
    const used = rs.reduce((x, r) => x + amtB(r), 0); const left = L ? L.lim - used : 0;
    if (L && !L.staff && st.admin && EMBED && !st.staffAsked) { const n = allPeople().length; if (n) { st.staffAsked = true; tellParent({ rq: 'staff-fill', n }); } }
    const need = L && (!L.staff || !L.com) ? '<div class="bz-need">' + (!L.staff ? '교직원 수' : '') + (!L.staff && !L.com ? '와 ' : '') + (!L.com ? '운영위원 수' : '') + '가 비어 있어서 한도가 작게 나와요. ' + setLink(!L.staff ? 'staff' : 'committeeQuota') + '</div>' : '';
    $('#bz-sum').innerHTML = need + (L ? '<div class="bz-card"><span>한도</span><b>' + fmt(L.lim) + '</b><small>' + fmt(L.b.perSchool) + ' + 교직원 ' + L.staff + '명 × ' + fmt(L.b.perStaff) + ' + 운영위원 ' + L.com + (L.sec ? '·간사 ' + L.sec : '') + '명 × ' + fmt(L.b.perCommittee) + '</small></div>' +
      '<div class="bz-card"><span>편성</span><b>' + fmt(used) + '</b><small>일반업무추진비 ' + rs.length + '줄</small></div>' +
      '<div class="bz-card ' + (left < 0 ? 'over' : 'ok') + '"><span>' + (left < 0 ? WD.over : WD.room) + '</span><b>' + fmt(Math.abs(left)) + '</b><small>' + (L.lim ? Math.round(used / L.lim * 100) : 0) + '% 씀</small></div>' : '');
    const byDept = depts().map((d) => { const x = rs.filter((r) => r.dept === d.id); return { d, x, a: x.reduce((y, r) => y + amtB(r), 0) }; }).filter((o) => o.x.length).sort((p, q) => q.a - p.a);
    const line = (r) => '<tr data-bz="' + r.id + '"><td>' + esc(deptName(r.dept)) + '</td><td>' + esc(r.s || '') + '</td><td>' + esc(r.item || '') + '</td><td>' + esc(r.basis || '') + '</td><td class="num"><b>' + fmt(amtB(r)) + '</b></td><td class="muted small">' + esc(personName(ownKey(r)) || '') + '</td></tr>';
    const order = (a) => a.slice().sort((p, q) => depts().findIndex((d) => d.id === p.dept) - depts().findIndex((d) => d.id === q.dept) || String(p.s).localeCompare(String(q.s)) || amtB(q) - amtB(p));
    const head = '<thead><tr><th>부서</th><th>세부사업</th><th>세부항목</th><th>산출내역</th><th class="num">금액</th><th>담당자</th></tr></thead>';
    $('#bz-dept').innerHTML = '<thead><tr><th>부서</th><th class="num">줄 수</th><th class="num">금액</th><th class="num">한도 대비</th></tr></thead><tbody>' + byDept.map((o) => '<tr data-bzd="' + o.d.id + '"><td><b>' + esc(o.d.name) + '</b></td><td class="num">' + o.x.length + '</td><td class="num"><b>' + fmt(o.a) + '</b></td><td class="num muted">' + (L && L.lim ? (o.a / L.lim * 100).toFixed(1) + '%' : '') + '</td></tr>').join('') + '</tbody><tfoot><tr><td>합계</td><td class="num">' + rs.length + '</td><td class="num"><b>' + fmt(used) + '</b></td><td class="num">' + (L && L.lim ? (used / L.lim * 100).toFixed(1) + '%' : '') + '</td></tr></tfoot>';
    $('#bz-rows').innerHTML = head + '<tbody>' + order(rs).map(line).join('') + '</tbody>';
    $('#bz-pur').innerHTML = head + '<tbody>' + order(ps).map(line).join('') + '</tbody><tfoot><tr><td colspan="4">합계 · 한도에 안 들어가요</td><td class="num"><b>' + fmt(ps.reduce((x, r) => x + amtB(r), 0)) + '</b></td><td></td></tr></tfoot>';
    $('#bz-pur-h').textContent = '목적사업업무추진비 ' + ps.length + '줄';
  }
  function renderTabs() {
    if (!st.config) return;
    const mine = myDepts();
    const tab = (v, label, extra) => '<button data-v="' + v + '" class="' + (st.view === v ? 'on' : '') + '">' + label + (extra || '') + '</button>';
    const dot = (id) => { const s = statusOf(id); return s === 'confirmed' ? '<i class="dot ok"></i>' : s === 'submitted' ? '<i class="dot warn"></i>' : ''; };
    const unread = (id) => (st.unread[id] ? '<em class="badge">' + st.unread[id] + '</em>' : '');
    const nMe = myRows().length; tellParent({ rq: 'view', v: st.view, n: st.admin ? st.requests.length : 0 });
    // 첫 줄: 부서 현황 · 전체 보기 · 내 것만 보기(+ 조정 · 관리), 둘째 줄: 부서별 단추
    const me = st.user ? st.user.email : ''; const onRows = st.view === ALLR; const mineOn = onRows && !st.focusIds && (st.who || []).length === 1 && st.who[0] === me;
    const rowsTab = st.admin || nMe || onRows || st.allRead ? '<button data-v="' + ALLR + '" data-who="all" class="' + (onRows && !mineOn ? 'on' : '') + '"' + (st.admin ? '' : ' title="모든 부서의 줄을 봐요. 내 사업이면 담당자를 나로 바꾸세요"') + '>전체 보기</button>' : '';
    const mineTab = nMe ? '<button data-v="' + ALLR + '" data-who="me" class="' + (mineOn ? 'on' : '') + '" title="내 이름이 붙은 줄만 모아 봐요">내 것만 보기</button>' : '';
    const nDel = st.admin ? st.rows.filter((r) => live(r) && r.delReq && r.dept !== REV).length : 0;
    const trashBtn = st.admin ? '<button class="trash-tab" data-trash-tab title="지운 줄 되살리기 · 선생님이 빼 달라는 줄 승인">🗑 휴지통' + (nDel ? '<em class="badge">' + nDel + '</em>' : '') + '</button>' : '';
    const tail = (st.mid || st.admin ? tab('mid', '조정') : '') + (st.admin ? tab(BIZ, '협의회비', bizOver() ? '<em class="badge">!</em>' : '') : '') + trashBtn + (st.admin ? tab('admin', '관리', st.requests.length ? '<em class="badge">' + st.requests.length + '</em>' : '') : '');
    const head = (st.admin ? tab('all', '부서 현황') : '') + rowsTab + mineTab + sumBox() + tail;
    const deptTabs = mine.slice().sort((x, y) => { const k = (id) => (/^행정실/.test(deptName(id)) ? 2 : isSubjId(id) ? 1 : 0); return k(x) - k(y); }).filter((id) => id !== REV && (!st.mid || id === st.view || !midIds().includes(id))).map((id) => tab(id, esc(deptName(id)), dot(id) + unread(id))).join('');
    $('#rq-tabs').innerHTML = head + (head && deptTabs ? '<i class="tabs-br" aria-hidden="true"></i>' : '') + deptTabs;
  }
  function renderView() {
    if (!st.config || !st.user) return;
    if (M) { renderM(); return; }
    const v = st.view;
    const isDept = !!(v && v !== 'all' && v !== 'admin' && v !== MID && v !== BIZ);
    const sheet = isDept && st.admin; // 행정실은 부서 상세를 전체 현황 위의 창으로 봐요
    if (document.body.classList.contains('rq-sheet') !== sheet) { document.body.classList.toggle('rq-sheet', sheet); tellParent({ rq: 'modal', open: sheet }); }
    $('#view-dept').hidden = !isDept;
    $('#view-all').hidden = !(v === 'all' || sheet);
    $('#view-admin').hidden = v !== 'admin'; $('#view-mid').hidden = v !== MID; $('#view-biz').hidden = v !== BIZ;
    document.body.classList.toggle('me-view', v === ME || v === ALLR);
    $('#view-none').hidden = !!v;
    $('#dv-guide').hidden = st.admin;
    if (st.admin) { trashCount(); firstNote(); if (!$('#first-modal').hidden) renderFirst(); if (!$('#trash-modal').hidden) renderTrash(); }
    if (!v) return;
    if (v === 'all') renderAll(); else if (v === BIZ) renderBiz(); else if (v === 'admin') renderAdmin(); else if (v === MID) renderMid(); else { if (sheet) renderAll(); renderDept(v); }
    if (isDept && v !== ME && v !== ALLR && v !== lastView && openChatDefault) openChatDefault();
    lastView = v;
    // 부서마다 창 색을 아주 옅게 다르게(어느 부서 창인지 한눈에)
    const di = depts().findIndex((d) => d.id === v);
    document.body.style.setProperty('--dept-hue', di >= 0 ? String((di * 137 + 250) % 360) : '');
    document.body.classList.toggle('dept-tint', isDept && di >= 0);
    measureBars(); placeChat();
    renderTabs();
  }

  // 표 머리글이 위 막대 바로 아래에 붙어 있도록 높이를 재 둬요
  function measureBars() {
    const top = $('.rq-top'); if (top) document.body.style.setProperty('--top-h', top.offsetHeight + 'px');
    const bar = $('#view-dept .rq-bar'); if (bar && !$('#view-dept').hidden) $('#view-dept').style.setProperty('--sheet-bar', bar.offsetHeight + 'px');
  }
  window.addEventListener('resize', () => measureBars());

  /* ================= 세입: 에듀파인에 옮기기 ================= */
  async function revStart() {
    if (!editable(REV)) return;
    const own = defaultOwner(REV, null);
    const list = ['수익자부담금', '보조금및지원금', '일반'].map((t, i) => ({ dept: REV, s: t, g: null, owner: own, item: '', basis: '', price: null, qty: null, qtyU: '교', cnt: 1, cntU: '회', cost: '', costAuto: false, prev: 0, deleted: false, order: (i + 1) * 1024 }));
    try { await store.addRows(st.year, list); saving(false); } catch (e) { fail(e); }
  }
  /* 에듀파인 세입예산관리에서 내려받은 목록 파일 → 세입 줄(작년 값으로 미리 채움) */
  const loadScript = (src) => new Promise((ok, no) => { if (window.XLSX) return ok(); const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => no(new Error('엑셀 읽기 도구를 불러오지 못했어요.')); document.head.appendChild(el); });
  async function revUpload(files) {
    if (!editable(REV) || !files.length) return;
    try {
      await loadScript(SITE.base + 'js/vendor/xlsx-js-style.min.js?v=18');
      const own = defaultOwner(REV, null); const adds = []; const ups = []; const dels = []; const msgs = [];
      for (const f of files) {
        const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const p = C.parseEduRevenue(window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null }));
        if (!p || !p.rows.length) { msgs.push(f.name + ': 세입 목록을 찾지 못했어요'); continue; }
        const cur = deptRows(REV).filter((r) => (r.s || '') === p.tab); const ti = Math.max(0, C.REV_TABS.indexOf(p.tab));
        const k = (r) => [r.sub || '', r.item || '', r.basis || ''].join('|').replace(/\s/g, '');
        let na = 0; let nu = 0;
        p.rows.forEach((x, i) => {
          const hit = cur.find((r) => k(r) === k(x));
          if (hit) { ups.push([hit.id, { prev: x.prev, prevF: x.prevF }]); nu++; return; }
          const sp = C.splitFormula(x.prevF) || {};
          adds.push({ dept: REV, s: p.tab, g: null, sub: x.sub, owner: own, item: x.item, basis: x.basis, price: sp.price == null ? null : sp.price, qty: sp.qty == null ? null : sp.qty, qtyU: sp.qtyU || '교', cnt: sp.cnt == null ? 1 : sp.cnt, cntU: sp.cntU || '회', cost: '', costAuto: false, prev: x.prev, prevF: x.prevF, deleted: false, order: (ti + 1) * 1000000 + (i + 1) * 1024, src: 'edufine' }); na++;
        });
        cur.filter((r) => !r.item && !r.basis && C.num(r.price) == null).forEach((r) => dels.push([r.id, { deleted: true }])); // 빈 줄 정리
        msgs.push(p.tab + ' ' + (na ? na + '줄 넣음' : '') + (na && nu ? ', ' : '') + (nu ? nu + '줄은 이미 있어 작년 값만 맞춤' : ''));
      }
      if (adds.length) await store.addRows(st.year, adds);
      if (ups.length || dels.length) await store.updateRows(st.year, ups.concat(dels));
      saving(false); toast(msgs.join(' · ') || '넣을 줄이 없어요.');
    } catch (e) { fail(e); }
  }

  const eduDoneKey = () => SITE.k('req-edu-done-') + st.year;
  const eduDone = () => { try { return JSON.parse(localStorage.getItem(eduDoneKey())) || {}; } catch (e) { return {}; } };
  function renderEdu() {
    const boxes = deptBoxes(REV).filter((b) => b.rows.some((r) => r.item || r.basis || C.num(r.price) != null));
    const done = eduDone(); let n = 0; let nd = 0;
    // 에듀파인 탭 순서대로
    const ti = (b) => { const i = C.REV_TABS.indexOf(b.name); return i < 0 ? 99 : i; };
    boxes.sort((a, b) => ti(a) - ti(b));
    $('#edu-body').innerHTML = boxes.length ? boxes.map((b) => {
      const sub = C.REV_SUB_TABS.includes(b.name); const sum = b.rows.reduce((a, r) => a + amtB(r), 0);
      return '<section class="edu-tab"><h4><span class="edu-tabname">' + esc(b.name || '미분류') + '</span> 탭 <span class="muted small">' + b.rows.length + '줄 · 합계 ' + fmt(sum) + '원</span>' + (C.REV_TABS.includes(b.name) ? '' : ' <span class="tag need">에듀파인 탭 이름이 아니에요</span>') + '</h4>' +
        '<table class="edu-grid"><thead><tr><th>순번</th>' + (sub ? '<th>세부사업</th>' : '') + '<th>원가통계비목</th><th>산출내역</th><th>산출식 (이 글자를 붙여요)</th><th class="num">요구액</th><th></th></tr></thead><tbody>' +
        b.rows.map((r, i) => { const f = C.eduFormula(r); const sig = f + '|' + amt(r); const ok = done[r.id] === sig; n++; if (ok) nd++;
          return '<tr data-id="' + r.id + '" class="' + (ok ? 'done' : '') + '"><td class="c">' + (i + 1) + '</td>' + (sub ? '<td>' + esc(r.sub || '') + '</td>' : '') + '<td>' + esc(r.item || '') + '</td><td>' + esc(r.basis || '') + '</td><td class="f">' + (f ? '<code>' + esc(f) + '</code>' : '<span class="warn">단가·수량·횟수가 비었어요</span>') + '</td><td class="num"><b>' + fmt(amt(r)) + '</b></td>' +
            '<td class="c">' + (f ? '<button class="btn small ' + (ok ? '' : 'primary') + '" data-edu-copy="' + esc(f) + '" data-sig="' + esc(sig) + '">' + (ok ? '✓ 옮김 · 다시 복사' : '복사') + '</button>' : '') + '</td></tr>'; }).join('') +
        '</tbody></table></section>';
    }).join('') : '<p class="empty-note">세입 줄이 아직 없어요.</p>';
    $('#edu-count').textContent = n ? nd + ' / ' + n + '줄 옮김' : '';
  }
  function openEdu() { flushAll(); renderEdu(); $('#edu-modal').hidden = false; }
  function bindEdu() {
    $('#dv-edu').onclick = openEdu;
    $('#dv-rev-up').onclick = () => $('#dv-rev-file').click();
    $('#dv-rev-file').onchange = (e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; revUpload(fs); };
    $('#edu-close').onclick = () => ($('#edu-modal').hidden = true);
    $('#edu-modal').addEventListener('click', (e) => { if (e.target.id === 'edu-modal') e.currentTarget.hidden = true; });
    $('#edu-body').addEventListener('click', (e) => {
      const b = e.target.closest('[data-edu-copy]'); if (!b) return;
      const tr = b.closest('tr'); const d = eduDone(); d[tr.dataset.id] = b.dataset.sig; localStorage.setItem(eduDoneKey(), JSON.stringify(d));
      copy(b.dataset.eduCopy, '산출식을 복사했어요. 에듀파인 ' + (tr.rowIndex) + '번 줄 산출식 칸에 붙여 넣으세요.');
      renderEdu();
      const next = $('#edu-body tr:not(.done) [data-edu-copy]'); if (next) next.focus();
    });
  }

  /* ================= 부서 요구서 ================= */
  const COLS = [
    { k: 'item', h: '세부항목', cls: 'c-item', area: true, t: '사업 안에서 무엇을 하는지 짧게 (예: 학년 체험학습)' },
    { k: 'basis', h: '산출내역', cls: 'c-basis', area: true, t: '무엇을 사거나 누구에게 주는지 (예: 버스 임차료). 이걸 보고 비목을 자동으로 골라요' },
    { k: 'price', h: '단가', cls: 'c-num', num: true, t: '하나에 얼마인지' },
    { k: 'qty', h: '수량', cls: 'c-q', num: true, unit: 'qtyU', list: 'dl-qty', t: '몇 개·몇 명인지' },
    { k: 'cnt', h: '횟수', cls: 'c-q', num: true, unit: 'cntU', list: 'dl-cnt', t: '몇 번인지 (한 번이면 1)' }
  ];
  const FIELDS = ['s', 'item', 'basis', 'price', 'qty', 'qtyU', 'cnt', 'cntU'];
  const val = (r, k) => { const p = st.pending[r.id]; return p && k in p ? p[k] : r[k]; };
  const merged = (r) => { const o = Object.assign({}, r, st.pending[r.id] || {}); return o; };

  /* ---------------- 세부사업 박스와 줄 순서 ----------------
   * 박스 = 세부사업. 새로 만든 박스는 g(박스 id), 예전 줄·작년 줄은 세부사업 이름으로 묶어요.
   * 순서는 줄마다 order(소수 가능). 박스 순서 = 박스 안 가장 작은 order.
   * 한 줄을 옮기면 그 줄 order만 이웃 사이 값으로 바꿔요(여럿이 동시에 고쳐도 서로 안 덮어써요). */
  const byOrd = (a, b) => (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id));
  const boxKey = (r) => r.g || (r.s ? 's:' + C.key(r.s) : '');
  /** 박스 안에서는 사업관리카드처럼 세부항목 > 원가통계비목 순으로 모아요(처음 나온 순서대로, 이름 없는 줄은 제자리). 세입은 에듀파인 줄 순서 그대로 */
  const itemKey = (r) => (r.dept === REV ? '' : C.key(r.item));
  function groupSort(rows) {
    const gi = new Map();
    const keyed = rows.map((r, i) => {
      const ik = itemKey(r); const gk = ik === '' ? '#' + i : ik;
      let g = gi.get(gk); if (!g) gi.set(gk, (g = { i: gi.size, c: new Map() }));
      const ck = '#' + i; // 같은 세부항목 안에서는 사람이 정한 순서 그대로(비목끼리 강제로 모으지 않아요)
      if (!g.c.has(ck)) g.c.set(ck, g.c.size);
      return [g.i, g.c.get(ck), i, r];
    });
    keyed.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    return keyed.map((x) => x[3]);
  }
  /** 보이는 줄마다: 세부항목 묶음의 첫 줄인지(head), 묶음 줄 수(n), 이름을 흐리게 할지(rep·crep), 묶음 끝인지(last) */
  function groupFlags(rows) {
    const out = rows.map(() => ({ head: true, n: 1, rep: false, crep: false, last: false }));
    for (let i = 0; i < rows.length;) {
      const k = itemKey(rows[i]); let j = i + 1;
      if (k !== '') while (j < rows.length && itemKey(rows[j]) === k) j++;
      for (let x = i; x < j; x++) { out[x].n = j - i; out[x].head = x === i; out[x].rep = x > i; out[x].crep = x > i && !!rows[x].cost && rows[x].cost === rows[x - 1].cost; }
      out[j - 1].last = j - i > 1 || rows.slice(i, j).some((r) => rowAllocs(r).length);
      i = j;
    }
    return out;
  }
  function boxesOf(rows) {
    const m = new Map();
    rows.forEach((r) => { const k = boxKey(r); let b = m.get(k); if (!b) m.set(k, (b = { key: k, name: '', rows: [], min: Infinity })); b.rows.push(r); b.min = Math.min(b.min, r.order || 0); if (!b.name && r.s) b.name = r.s; });
    const list = [...m.values()]; list.forEach((b) => { b.rows.sort(byOrd); b.rows = groupSort(b.rows); b.defer = b.rows.length > 0 && b.rows.every(deferred); });
    // 추경 예정(목적사업비) 줄은 아래로: 줄이 모두 추경 예정인 세부사업은 맨 아래, 섞인 세부사업 안에서는 그 줄들이 아래
    list.forEach((b) => { if (!b.defer && b.rows.some(deferred)) b.rows = b.rows.filter((r) => !deferred(r)).concat(b.rows.filter(deferred)); });
    return list.sort((a, b) => (a.defer ? 1 : 0) - (b.defer ? 1 : 0) || (a.key === '' ? 1 : 0) - (b.key === '' ? 1 : 0) || a.min - b.min || a.key.localeCompare(b.key));
  }
  const deptBoxes = (id) => boxesOf(deptRows(id).map(merged));
  const orderedRows = (id) => deptBoxes(id).flatMap((b) => b.rows);
  const boxFields = (b) => (b.key === '' ? { s: '', g: null } : b.key.startsWith('s:') ? { s: b.name, g: null } : { s: b.name || '', g: b.key });
  /** 줄 순서 저장: desired = 부서 전체 줄 id(보이는 순서), moved = 옮긴 줄, extra = 줄별 추가 변경(세부사업 이동) */
  async function applyOrder(id, desired, moved, extra, label) {
    extra = extra || {};
    const cur = new Map(deptRows(id).map((r) => [r.id, r]));
    const want = desired.join(',');
    const sim = (ord) => boxesOf(desired.map((x) => Object.assign({}, cur.get(x), extra[x] || {}, { order: ord[x] }))).flatMap((b) => b.rows.map((r) => r.id)).join(',');
    const ord = {}; desired.forEach((x) => (ord[x] = cur.get(x).order || 0));
    const mv = new Set(moved);
    // 1) 옮긴 줄만 앞뒤 줄 사이 값으로
    for (let i = 0; i < desired.length;) {
      if (!mv.has(desired[i])) { i++; continue; }
      let j = i; while (j < desired.length && mv.has(desired[j])) j++;
      const lo = i > 0 ? ord[desired[i - 1]] : null; const hi = j < desired.length ? ord[desired[j]] : null;
      const n = j - i;
      const a = lo != null ? lo : (hi != null ? hi - 1024 * (n + 1) : 0); const b = hi != null ? hi : a + 1024 * (n + 1);
      for (let k = 0; k < n; k++) ord[desired[i + k]] = a + ((b - a) * (k + 1)) / (n + 1);
      i = j;
    }
    let ok = sim(ord) === want;
    for (let i = 1; ok && i < desired.length; i++) if (!(ord[desired[i]] - ord[desired[i - 1]] > 1e-7)) ok = false;
    // 2) 안 되면 부서 전체 번호를 다시 매겨요
    if (!ok) desired.forEach((x, i) => (ord[x] = (i + 1) * 1024));
    const changes = [];
    desired.forEach((x) => {
      const r = cur.get(x); const patch = Object.assign({}, extra[x] || {});
      if ((r.order || 0) !== ord[x]) patch.order = ord[x];
      Object.keys(patch).forEach((k) => { if ((r[k] == null ? null : r[k]) === patch[k]) delete patch[k]; });
      if (Object.keys(patch).length) changes.push([x, pick(r, Object.keys(patch)), patch]);
    });
    if (!changes.length) return;
    // 화면 먼저 반영
    changes.forEach(([x, , p2]) => Object.assign(cur.get(x), p2));
    renderView();
    if (label) pushHist({ label, rows: changes });
    try { await store.updateRows(st.year, changes.map(([x, , p2]) => [x, p2])); saving(false); } catch (e) { fail(e); }
  }
  async function moveRow(rowId, toKey, beforeId, unlink, join) {
    const id = st.view; if (!editable(id)) return;
    const boxes = deptBoxes(id);
    const from = boxes.find((b) => b.rows.some((r) => r.id === rowId)); const to = boxes.find((b) => b.key === toKey);
    if (!from || !to) return;
    const row = from.rows.find((r) => r.id === rowId);
    from.rows = from.rows.filter((r) => r.id !== rowId);
    let at = beforeId ? to.rows.findIndex((r) => r.id === beforeId) : -1; if (at < 0) at = to.rows.length;
    to.rows.splice(at, 0, row);
    const desired = boxes.flatMap((b) => b.rows.map((r) => r.id));
    const extra = from === to ? {} : { [rowId]: boxFields(to) };
    if (unlink) extra[rowId] = Object.assign(extra[rowId] || {}, { alloc: null, allocX: [] }); // 통합교부 괄호 밖으로 끌면 연결이 빠져요
    let jmsg = '';
    if (join) { const j = { alloc: join.name, allocX: [] }; if (join.item != null && (join.item || '') !== (row.item || '')) { j.item = join.item; row.item = join.item; }
      if (row.cost === '일반업무추진비') { j.cost = '목적사업업무추진비'; jmsg = ' 비목은 목적사업업무추진비로 바꿨어요.'; }
      extra[rowId] = Object.assign(extra[rowId] || {}, j); }
    const pv = to.rows[at - 1]; const nx = to.rows[at + 1];
    const adopt = join ? null : id !== REV && pv && nx && itemKey(pv) !== '' && itemKey(pv) === itemKey(nx) && itemKey(row) !== itemKey(pv) ? pv.item : null;
    if (adopt) { extra[rowId] = Object.assign(extra[rowId] || {}, { item: adopt }); row.item = adopt; }
    if (from !== to && row.costAuto !== false && !row.cost) { const sg = suggest(Object.assign({}, row, boxFields(to))); if (sg && sg.cost) Object.assign(extra[rowId], { cost: sg.cost, costCheck: sg.check, costWhy: sg.why, costAuto: true }); }
    await applyOrder(id, desired, [rowId], extra, join ? AN0() + ' 「' + join.name + '」에 넣음' : unlink ? AN0() + '에서 빼고 옮김' : from === to ? '줄 순서 바꿈' : '줄을 다른 세부사업으로 옮김');
    if (join) { toast(AN0() + ' 「' + join.name + '」에 넣었어요.' + jmsg, { label: '되돌리기', fn: undoOp }); return; }
    if (unlink) toast(AN0() + ' 연결을 뺐어요. 되돌리기로 취소할 수 있어요.', { label: '되돌리기', fn: undoOp });
    if (adopt) toast('세부항목을 「' + adopt + '」(으)로 바꿨어요.', { label: '되돌리기', fn: undoOp });
    else if (orderedRows(id).map((r) => r.id).join(',') !== desired.join(',')) toast('같은 세부항목끼리 모여요. 다른 묶음 줄 사이에 놓아 주세요.');
  }
  function moveBox(key, beforeKey) {
    const id = st.view; if (!editable(id)) return;
    const boxes = deptBoxes(id); const b = boxes.find((x) => x.key === key); if (!b || key === '') return;
    const rest = boxes.filter((x) => x !== b);
    let at = beforeKey != null ? rest.findIndex((x) => x.key === beforeKey) : -1; if (at < 0) at = rest.length;
    // 미분류는 늘 맨 아래
    const unk = rest.findIndex((x) => x.key === ''); if (unk >= 0 && at > unk) at = unk;
    rest.splice(at, 0, b);
    applyOrder(id, rest.flatMap((x) => x.rows.map((r) => r.id)), b.rows.map((r) => r.id), {}, '세부사업 순서 바꿈');
  }
  /** 키보드로 옮기기: 줄은 한 칸, 박스는 한 박스씩 */
  function nudgeRow(rowId, dir) {
    const boxes = deptBoxes(st.view); const bi = boxes.findIndex((b) => b.rows.some((r) => r.id === rowId)); if (bi < 0) return;
    const b = boxes[bi]; const i = b.rows.findIndex((r) => r.id === rowId);
    if (dir < 0) { if (i > 0) moveRow(rowId, b.key, b.rows[i - 1].id); else if (bi > 0) moveRow(rowId, boxes[bi - 1].key, null); else return; }
    else { if (i < b.rows.length - 1) moveRow(rowId, b.key, b.rows[i + 2] ? b.rows[i + 2].id : null); else if (bi < boxes.length - 1) moveRow(rowId, boxes[bi + 1].key, boxes[bi + 1].rows[0] ? boxes[bi + 1].rows[0].id : null); else return; }
  }
  function nudgeBox(key, dir) {
    const boxes = deptBoxes(st.view).filter((b) => b.key !== ''); const i = boxes.findIndex((b) => b.key === key); if (i < 0) return;
    if (dir < 0 && i > 0) moveBox(key, boxes[i - 1].key);
    if (dir > 0 && i < boxes.length - 1) moveBox(key, boxes[i + 2] ? boxes[i + 2].key : (deptBoxes(st.view).some((b) => b.key === '') ? '' : null));
  }
  async function renameBox(key, name) {
    const id = st.view; if (!editable(id)) return;
    const b = deptBoxes(id).find((x) => x.key === key); if (!b) return;
    name = String(name || '').trim(); if (name === (b.name || '')) return;
    const changes = b.rows.map((r) => {
      const patch = { s: name };
      if (key === '' && !name) return null;
      if (r.costAuto !== false && !r.cost) { const sg = suggest(Object.assign({}, r, { s: name })); Object.assign(patch, { cost: sg.cost, costCheck: sg.check, costWhy: sg.why, costAuto: true }); }
      return [r.id, pick(st.rows.find((x) => x.id === r.id) || r, Object.keys(patch)), patch];
    }).filter(Boolean);
    if (!changes.length) return;
    pushHist({ label: '세부사업 이름 바꿈', rows: changes });
    changes.forEach(([x, , p2]) => Object.assign(st.rows.find((r) => r.id === x) || {}, p2));
    renderView();
    try { await store.updateRows(st.year, changes.map(([x, , p2]) => [x, p2])); saving(false); } catch (e) { fail(e); }
  }
  /** 박스 사업담당 정하기: 빈 줄과 예전 사업담당이 맡던 줄을 새 사람으로 */
  /** 줄 하나에 담당자를 고르면: 같은 박스 빈 줄도 한 번에 */
  function offerSameOwner(rowId, owner) {
    const id = st.view; const b = deptBoxes(id).find((x) => x.rows.some((r) => r.id === rowId)); if (!b) return;
    const empty = b.rows.filter((r) => r.id !== rowId && !ownKey(r));
    if (!empty.length) return;
    toast(personName(owner) + ' 선생님으로 골랐어요. 이 세부사업의 담당자 빈 줄 ' + empty.length + '개도 같게 할까요?', { label: '모두 같게', fn: () => fillOwners(empty.map((r) => r.id), owner) });
  }
  async function fillOwners(ids, owner) {
    const changes = ids.map((x) => st.rows.find((r) => r.id === x)).filter((r) => r && !ownKey(r)).map((r) => { const a = ownPatch(r, owner || defaultOwner(st.view, deptBoxes(st.view).find((b) => b.rows.some((y) => y.id === r.id)))); return [r.id, ownBefore(r, a), a]; }).filter((c) => c[2].owner || c[2].ownerName);
    if (!changes.length) { toast('채울 담당자를 찾지 못했어요. 관리에서 부서 담당자를 먼저 정해 주세요.'); return; }
    pushHist({ label: '담당자 채움', rows: changes });
    changes.forEach(([x, , p2]) => Object.assign(st.rows.find((r) => r.id === x) || {}, p2));
    renderView();
    try { await store.updateRows(st.year, changes.map(([x, , p2]) => [x, p2])); saving(false); toast(changes.length + '줄의 담당자를 채웠어요.'); } catch (e) { fail(e); }
  }
  async function setBoxOwner(key, owner) {
    const id = st.view; if (!editable(id)) return;
    const b = deptBoxes(id).find((x) => x.key === key); if (!b) return;
    const old = boxOwner(b);
    const changes = b.rows.filter((r) => !ownKey(r) || ownKey(r) === old).filter((r) => ownKey(r) !== owner).map((r) => { const a = ownPatch(r, owner); return [r.id, ownBefore(r, a), a]; });
    if (!changes.length) return;
    pushHist({ label: '사업담당 바꿈', rows: changes });
    changes.forEach(([x, , p2]) => Object.assign(st.rows.find((r) => r.id === x) || {}, p2));
    renderView();
    try { await store.updateRows(st.year, changes.map(([x, , p2]) => [x, p2])); saving(false); toast((owner ? personName(owner) + ' 선생님을' : '담당자 없음으로') + ' ' + changes.length + '줄에 넣었어요.'); } catch (e) { fail(e); }
  }
  async function delBox(key) {
    const id = st.view; const b = deptBoxes(id).find((x) => x.key === key); if (!b || !editable(id)) return;
    const at = new Date().toISOString(); let nReq = 0;
    const changes = b.rows.map((r) => (!st.admin && keepRow(r) ? (nReq++, [r.id, { delReq: r.delReq || null, delReqAt: r.delReqAt || null }, { delReq: askName(), delReqAt: at }]) : [r.id, { deleted: false }, { deleted: true }]));
    pushHist({ label: '세부사업 지움', rows: changes });
    try { await store.updateRows(st.year, changes.map(([x, , p2]) => [x, p2])); toast(nReq ? (b.name || '이 세부사업') + ': ' + (b.rows.length - nReq ? (b.rows.length - nReq) + '줄은 지우고, ' : '') + '작년 예산이 있던 ' + nReq + '줄은 행정실에 "빼 주세요"를 보냈어요.' : (b.name || '이 세부사업') + '의 줄 ' + b.rows.length + '개를 지웠어요.', { label: '되돌리기', fn: undoOp }); } catch (e) { fail(e); }
  }
  const newBoxKey = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function renderDept(id) {
    { const gEl = $('#dv-grid'); if (gEl) { gEl.classList.toggle('adm', !!st.admin); gEl.classList.toggle('notes', !!st.admin || !!(st.mid && midCan(id))); } }
    const d = depts().find((x) => x.id === id) || { name: id };
    const isAll = id === ALLR; const isMe = id === ME || isAll; if (isMe) st.mine = false;
    if (!isAll) st.focusIds = null;
    const s = isMe ? 'draft' : statusOf(id); const can = editable(id);
    const allRows = isAll ? st.rows.filter((r) => live(r) && r.dept !== REV) : null;
    const qEl = $('#dv-q'); const fEl = $('#dv-find'); if (fEl) fEl.hidden = !isAll; if (qEl && !isAll) { st.q = ''; qEl.value = ''; }
    // 전체 보기: 이름표(사람)로 걸러요. 처음엔 내 이름이 들어가 있고, ×로 끄면 모든 줄이 보여요
    if (isAll && !st.who && st.user && st.rows.some((r) => live(r) && r.owner === st.user.email)) st.who = [st.user.email]; // 줄이 다 불러와진 뒤에 한 번만
    const who = isAll && !st.focusIds ? (st.who || []) : [];
    if (isAll) { const ch = $('#dv-chips'); if (ch) ch.innerHTML = (st.focusIds ? (st.focusIds.chips || []).map((w, i) => '<button class="chip focus" data-focus-x="' + i + '" title="이 칩을 지우면 같은 글자가 들어간 다른 줄도 보여요">' + esc(w) + ' <i>×</i></button>').join('') : '') + (st.focusIds ? [] : st.who || []).map((e) => '<button class="chip" data-who-x="' + esc(e) + '" title="누르면 이 사람 걸러 보기를 꺼요">' + esc(personName(e)) + ' <i>×</i></button>').join('');
      const dl = $('#dl-who'); if (dl) dl.innerHTML = whoList().filter((p) => !(st.who || []).includes(p.e)).map((p) => '<option value="' + esc(p.n) + '">').join(''); }
    const qs = isAll ? String(st.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean) : [];
    const qHit = (r) => { const t = [personName(ownKey(r)), deptName(r.dept), r.s, r.item, r.cost, r.basis].join(' ').toLowerCase(); return qs.every((w) => t.indexOf(w) >= 0); };
    const rows = (isAll ? (st.focusIds ? allRows.filter((r) => st.focusIds.ids.has(r.id)) : allRows).filter((r) => (!who.length || who.includes(ownKey(r))) && (!qs.length || qHit(r))) : isMe ? myRows() : deptRows(id)).map(merged);
    const total = rows.reduce((a, r) => a + amtB(r), 0); const prev = rows.reduce((a, r) => a + prevB(r), 0);
    $('#dv-title').textContent = isAll ? '전체 보기' : isMe ? '내 담당' : d.name;
    $('#dv-head').innerHTML = isAll ? (st.focusIds ? (st.focusIds.label ? '<b>점검</b> ' + esc(st.focusIds.label) + ' · ' : '') + '이 ' + rows.length + '줄만 보는 중 <a href="#" data-focus-clear>모든 부서 줄 다 보기</a>' : (qs.length || who.length ? (who.length ? esc(who.map(personName).join(', ')) + ' 담당 ' : '찾은 줄 ') + rows.length + '줄 · 합계는 보이는 줄만 더한 값이에요' : '' + (st.admin ? '모든 부서의' : '내가 볼 수 있는') + ' 줄을 한 표로 모았어요. 값은 여기서 바로 고치고, 줄 추가·순서 바꾸기는 그 부서 화면에서 해요')) : isMe ? (rows.length ? '부서 ' + new Set(rows.map((r) => r.dept)).size + '곳에 있는 내 줄을 모았어요. 값은 여기서 바로 고치고, 줄 추가·순서 바꾸기는 그 부서 화면에서 해요' : '내가 담당자로 된 줄이 아직 없어요') : (st.mid && (cap().depts || []).includes(id) ? '<a class="back-mid" href="#mid">‹ 조정으로</a> ' : '') + (d.head ? '부서장 ' + esc(d.head) : '') + limitNote(id, limSum(id));
    $('#dv-status').style.display = isMe ? 'none' : ''; ['dv-mine', 'dv-chat-btn', 'dv-print', 'dv-submit'].forEach((x) => { $('#' + x).style.display = isMe && !chatId() ? 'none' : ''; }); $('#dv-add').style.display = 'none';
    $('#dv-status').textContent = STATUS[s][0]; $('#dv-status').className = 'pill ' + STATUS[s][1];
    gyoBar($('#dv-gyo'), isAll ? null : id);
    $('#dv-stats').innerHTML = stat(won(total), '요구액') + stat(won(prev), '작년') + diffStat(rows) + stat(rows.length, '줄');
    $('#dv-add').disabled = !can;
    const isRev = id === REV;
    $('#dv-add').textContent = isRev ? '+ 세입 구분 추가' : '+ 세부사업 추가';
    $('#dv-edu').style.display = isRev && rows.length ? '' : 'none';
    $('#dv-rev-up').style.display = isRev && can ? '' : 'none';
    $('#dv-guide').hidden = st.admin || isRev || isMe;
    const ft = $('#view-dept .rq-foot'); if (ft) { if (!ft.dataset.exp) ft.dataset.exp = ft.innerHTML; const h = isRev ? '세입은 에듀파인 <b>세입예산관리</b> 화면과 같은 모양이에요. 박스 = 에듀파인 탭, 줄 = 원가통계비목·산출내역. <b>에듀파인 목록 올리기</b>로 에듀파인에서 내려받은 목록 파일을 올리면 줄이 작년 값으로 채워져요. 바뀐 <b>단가 × 수량 × 횟수</b>만 고치면 금액이 계산되고(에듀파인처럼 1,000원 미만 올림), <b>에듀파인에 옮기기</b>에서 산출식을 줄 순서대로 복사할 수 있어요. 교특전입금은 교육청 교부계획이 에듀파인에 바로 들어오니 적지 않아도 돼요.' : ft.dataset.exp; if (ft.innerHTML !== h) ft.innerHTML = h; }
    { const sid = isMe ? chatId() : id; const s2 = sid ? statusOf(sid) : s; const pre = isMe && sid ? deptName(sid) + ' ' : '';
      $('#dv-submit').textContent = pre + (s2 === 'draft' ? WD.act.submit : s2 === 'submitted' ? WD.act.undo : WD.state.confirmed);
      { const hd = sid ? amHead(sid) : false; if (!hd && !st.admin) $('#dv-submit').style.display = 'none'; }
      { const mr = (isMe ? myRows() : rows).filter((r) => r.owner && r.owner === myEmail() && r.dept !== REV); const dc = doneCount(mr); const mb = $('#dv-done-all');
        if (mb) { mb.hidden = !mr.length; mb.innerHTML = (dc.k === dc.n && dc.n ? '✓ 내 줄 모두 완료됨' : '✓ 내 줄 모두 완료') + ' <em>' + dc.k + '/' + dc.n + '</em>'; mb.className = 'btn ' + (dc.k === dc.n && dc.n ? '' : 'done-all'); mb.disabled = !mr.some((r) => canDone(r)); mb.title = dc.k === dc.n ? '누르면 내 줄 완료를 모두 풀어요' : '내가 담당인 줄을 모두 완료로 바꿔요(잠겨요)'; } }
      $('#dv-submit').disabled = s2 === 'confirmed' && !st.admin;
      $('#dv-submit').className = 'btn ' + (s2 === 'draft' ? 'primary' : '');
      $('#dv-print').textContent = pre ? pre + '인쇄' : '인쇄'; }
    const note = $('#dv-note');
    note.hidden = s === 'draft';
    if (st.mid && !isMe && midCan(id)) $('#dv-submit').style.display = 'none'; // 부서 확정·풀기는 부서가 해요
    note.innerHTML = s === 'submitted' && st.mid && midCan(id) ? '부서가 확정한 요구서예요. 교감선생님은 행정실이 마감하기 전까지 여기서 바로 고칠 수 있어요. 고친 줄에는 <b>조정</b> 표시가 남아요.' : s === 'submitted' ? '부서장이 확정했어요. 행정실이 확인 중이에요. 고칠 게 있으면 부서장이 <b>확정 풀기</b>를 누르세요.' + (st.admin ? ' (행정실은 그대로 고칠 수 있어요)' : '') : s === 'confirmed' ? '행정실이 마감해서 잠겼어요. 바꿀 게 있으면 대화방에 남겨 주세요.' : '';
    { const nn = rows.filter((r) => r.adjNote).length; if (nn) { note.hidden = false; note.innerHTML += (note.innerHTML ? ' ' : '') + '<button class="note-go" data-go-note>의견 ' + nn + '줄</button> 행정실·교감선생님이 남긴 말은 담당자 옆 💬를 누르면 보여요.'; } }
    // 세부사업 박스(왼쪽 목록은 바로 가기)
    // 내 담당: 부서별로 박스를 만들고(부서 순서 → 박스 순서) 어느 부서 것인지 달아 둬요
    const boxes = isMe ? depts().concat([{ id: '', name: '' }]).flatMap((dd) => { const rs = rows.filter((r) => (dd.id ? r.dept === dd.id : !depts().some((x) => x.id === r.dept))); return rs.length ? boxesOf(rs).map((b) => Object.assign(b, { raw: b.key, key: (dd.id || '-') + '|' + b.key, dept: dd.id, deptName: dd.id ? dd.name : '(부서 없음)' })) : []; }) : boxesOf(rows);
    const bName = (b) => (b.key === '' ? '미분류' : b.name || '(이름 없음)');
    const bSum = (b) => b.rows.reduce((a, r) => a + amtB(r), 0); const bPrev = (b) => b.rows.reduce((a, r) => a + prevB(r), 0);
    $('#dv-subs').innerHTML = '<button data-sub=""><span>전체</span><b>' + fmt(total) + '</b></button>' +
      boxes.map((b) => { const t = bSum(b); const p0 = bPrev(b); return '<button data-sub="' + esc(b.key) + '"' + (can && b.key !== '' && !st.mine ? ' class="mv" title="누르면 바로 가기 · 끌면 순서 바꾸기"' : '') + '><span>' + (isMe ? '<em class="sd">' + esc(b.deptName) + '</em>' : '') + esc(bName(b)) + '</span><b>' + fmt(t) + '</b>' + (p0 !== t ? '<small class="' + (t > p0 ? 'up' : 'down') + '">' + (t > p0 ? '+' : '') + fmt(t - p0) + '</small>' : '') + '</button>'; }).join('') +
      (can && !st.mine && boxes.filter((b) => b.key !== '').length > 1 ? '<p class="subs-hint"><i>⋮⋮</i> 끌어서 순서를 바꿔요</p>' : '');
    // 표
    if (st.mine && st.user) boxes.forEach((b) => (b.rows = b.rows.filter((r) => r.owner === st.user.email)));
    if (st.mine) for (let i = boxes.length - 1; i >= 0; i--) if (!boxes[i].rows.length) boxes.splice(i, 1);
    const shown = boxes.flatMap((b) => (st.fold.has(b.key) ? [] : b.rows));
    const noOwner = rows.filter((r) => !ownKey(r)).length;
    const mineOn2 = isAll ? (st.who || []).length === 1 && st.who[0] === (st.user && st.user.email) : !!st.mine;
    $('#dv-mine').classList.toggle('on', mineOn2);
    // '내 것만 보기'는 혼자 보는 화면이라 대화방 단추는 보이되 눌리지 않아요
    { const cb = $('#dv-chat-btn'); const off = isAll && mineOn2; cb.disabled = off; cb.title = off ? '내 것만 보기에서는 대화방을 쓰지 않아요. 부서 화면이나 전체 보기에서 열어요' : '부서원끼리 의견을 나누는 대화방을 열고 닫아요';
      if (off && $('.rq-body').classList.contains('chat-open')) { $('.rq-body').classList.remove('chat-open'); cb.classList.remove('on'); } }
    $('#dv-mine').innerHTML = (mineOn2 ? '✓ ' : '') + '내 줄만' + (noOwner ? ' <em class="badge soft" title="담당자가 없는 줄">' + noOwner + '</em>' : '');
    $('#dv-fill-own').style.display = noOwner && can && !isMe ? '' : 'none';
    $('#dv-fill-own').innerHTML = '담당자 빈 칸 채우기 <em class="badge soft">' + noOwner + '</em>';
    const costOpts = guide.cost.filter((c) => c.pri !== false);
    const groups = {}; costOpts.forEach((c) => { const g = (c.group || '').replace(/^\w+\s*/, ''); (groups[g] = groups[g] || []).push(c.name); });
    let rowCan = can; let ownCan = can; // 내 담당에서는 줄마다 그 부서가 열려 있는지로 정해요
    const costSelect = (r) => '<select data-k="cost" data-lazy="1"' + (rowCan ? '' : ' disabled') + '>' + (r.cost ? '<option selected>' + esc(r.cost) + '</option>' : '<option value="">비목 선택</option>') + '</select>';
    // 자주 쓰는 비목을 맨 위에 모아요(올해 요구서 줄 + 작년 예산에서 많이 쓴 순). 인건비 비목은 맨 아래로
    const useCnt = new Map(); const bump = (n, w) => { if (n && costOpts.some((c) => c.name === n)) useCnt.set(n, (useCnt.get(n) || 0) + w); };
    st.rows.forEach((r) => { if (live(r) && r.dept !== REV && !payOf(r)) bump(r.cost, 1); }); prevCosts().forEach((x) => bump(x.cost, 1));
    const PIN = ['교육운영비', '비품구입비', '운영수당'].filter((n) => costOpts.some((c) => c.name === n));
    const freq = PIN.concat([...useCnt.entries()].filter(([n, c]) => c >= 2 && !/인건비/.test((costOpts.find((x) => x.name === n) || {}).group || '')).sort((x, y) => y[1] - x[1]).map(([n]) => n).filter((n) => !PIN.includes(n))).slice(0, 12);
    const gOrder = Object.entries(groups).sort((x, y) => (/인건비/.test(x[0]) ? 1 : 0) - (/인건비/.test(y[0]) ? 1 : 0));
    // 비목 도움말: 선생님이 자주 쓰는 것은 쉬운 말로, 나머지는 지침 설명을 줄여서 보여 줘요(마우스를 올리거나 화살표로 고르면 목록 아래에)
    const COST_HELP = {
      '교육운영비': '학생 교육활동에 드는 돈. 수업 재료·교구, 행사·대회·체험학습 차량·식비, 상품 등. 가장 많이 써요',
      '비품구입비': '오래 쓰고 학교 물품 대장에 올리는 물건. 예: 노트북·프로젝터·책상. 산출내역에 비품구입이면 이것',
      '운영수당': '외부 강사비, 강사 교통비·숙박비. 산출내역에 강사비가 있으면 이것',
      '일반수용비': '사무용품·인쇄·소모품, 작은 수선, 각종 사용료·수수료 (교육활동이 아닌 일반 운영)',
      '학습준비물': '수업 시간에 학생이 쓰는 학습준비물',
      '학생복지비': '장학금, 동아리·학생자치 지원, 졸업앨범, 학생 검사비 등 학생을 위한 지원',
      '목적사업업무추진비': '교육청 지원(통합교부) 사업의 협의회 다과·식사. 협의회 + 통합교부면 이것',
      '일반업무추진비': '학교 자체 돈으로 하는 협의회·회의 다과·식사',
      '교직원복지비': '교직원 연수비, 피복비, 보건검사, 생일 경비 등 (맞춤형복지비는 빼고)',
      '여비': '교직원 출장비',
      '도서구입비': '도서관 장서로 등록하는 책',
      '기타공공요금': '우편·전화·인터넷 요금, 보험료 등',
      '맞춤형복지비': '교직원 맞춤형복지 포인트'
    };
    const costHelp = (n) => { if (COST_HELP[n]) return COST_HELP[n]; const c = costOpts.find((x) => x.name === n); const d = (c && c.desc) || ''; return d.length > 90 ? d.slice(0, 88) + '…' : d; };
    // 업무추진비: 통합교부·목적사업비(추경 예정) 사업은 목적사업업무추진비, 학교 자체 사업은 일반업무추진비만 고를 수 있어요(사용자 12-14)
    const costBlock = (n, al) => (al && n === '일반업무추진비' ? '통합교부·목적사업은 목적사업업무추진비예요' : !al && n === '목적사업업무추진비' ? '학교 자체 사업은 일반업무추진비예요' : '');
    const costOpt = (n, cur, al) => { const why = costBlock(n, al); return '<option' + (n === cur ? ' selected' : '') + (why ? ' disabled data-why="' + esc(why) + '"' : '') + (costHelp(n) ? ' data-help="' + esc(costHelp(n)) + '"' : '') + '>' + esc(n) + '</option>'; };
    st.costFull = (cur, al) => '<option value="">비목 선택</option>' + (freq.length ? '<optgroup label="⭐ 즐겨찾기 · 선생님이 많이 쓰는 비목" data-fav="1">' + freq.map((n) => costOpt(n, cur, al)).join('') + '</optgroup>' : '') + gOrder.map(([g, list]) => [g, list.filter((n) => !freq.includes(n))]).filter(([, l]) => l.length).map(([g, list]) => '<optgroup label="' + esc(g) + '">' + list.map((n) => costOpt(n, cur, al)).join('') + '</optgroup>').join('') + (cur && !costOpts.some((c) => c.name === cur) ? '<option selected>' + esc(cur) + '</option>' : '');
    // 담당자: 우리 부서 사람을 먼저, 그 아래 다른 부서 교직원도 고를 수 있어요. 글자를 치면 찾아 줘요(명단에 있는 사람만 고를 수 있음)
    const everyone = allPeople();
    // 바로 윗줄 담당자, 그다음 같은 세부사업 박스에서 이미 맡은 사람을 목록 맨 위에(자주 같은 사람을 고르니까)
    const nearOf = {}; boxes.forEach((bx) => { const cnt = new Map(); bx.rows.forEach((y) => { const k = ownKey(y); if (k) cnt.set(k, (cnt.get(k) || 0) + 1); });
      const byUse = [...cnt.keys()].sort((p, q) => cnt.get(q) - cnt.get(p)); bx.rows.forEach((y, i) => { const up = i > 0 ? ownKey(bx.rows[i - 1]) : ''; nearOf[y.id] = [...new Set([up].concat(byUse).filter(Boolean))].slice(0, 4); }); });
    const ownSelect = (r0, cls) => { const r = Object.assign({}, r0, { owner: ownKey(r0) }); const near = (r.id && nearOf[r.id]) || []; const known = (e) => everyone.find((x) => x.e === e) || deptPeople(isMe ? r.dept : id).find((x) => x.e === e) || { e, n: personName(e) };
      const top = near.map(known); const people = deptPeople(isMe ? r.dept : id).filter((x) => !near.includes(x.e)); const others = everyone.filter((x) => !near.includes(x.e) && !people.some((y) => y.e === x.e));
      const has = !r.owner || near.includes(r.owner) || people.some((x) => x.e === r.owner) || others.some((x) => x.e === r.owner);
      const opt = (x) => '<option value="' + esc(x.e) + '"' + (x.e === r.owner ? ' selected' : '') + '>' + esc(x.n || x.e.split('@')[0]) + '</option>';
      const guess = r0.ownerSrc === 'duty' && r0.ownerAuto && (r0.owner || r0.ownerName) === r0.ownerAuto;
      return '<select data-k="owner" data-combo="1" class="own' + (r.owner || r.ownerName ? '' : ' empty') + (guess ? ' own-guess' : '') + (cls ? ' ' + cls : '') + '"' + (ownCan ? '' : ' disabled') + (!r.owner && top.length ? ' data-pref="' + esc(top[0].e) + '"' : '') + ' title="' + (guess ? '업무분장표로 찾은 담당자예요. 맞는지 봐 주세요. ' : '') + '이 줄을 맡은 사람(에듀파인 사업담당 권한 기준). 이름을 치면 전 교직원 중에서 찾아요">' + (top.length && !r.owner ? '' : '<option value="">담당자 없음</option>') + (top.length ? '<optgroup label="바로 위·이 박스">' + top.map(opt).join('') + '</optgroup>' : '') + (top.length && !r.owner ? '<option value="" selected>담당자 없음</option>' : '') + (people.length ? (top.length ? '<optgroup label="우리 부서">' + people.map(opt).join('') + '</optgroup>' : people.map(opt).join('')) : '') + (others.length ? '<optgroup label="다른 부서">' + others.map(opt).join('') + '</optgroup>' : '') + (has ? '' : '<option value="' + esc(r.owner) + '" selected>' + esc(personName(r.owner)) + '</option>') + '</select>'; };
    const colsRow = '<tr class="box-cols"><th class="c-no" title="⋮⋮ 손잡이를 끌거나 Alt+↑↓로 순서를 바꿔요"><button class="g-all" data-fold-all title="소계가 있는 세부항목을 모두 접거나 모두 펴요" aria-label="모두 접기·펴기">▸▾</button></th>' + COLS.map((c, ci) => (ci === 1 ? '<th class="c-cost" title="' + (isRev ? '수익자부담금·보조금및지원금은 어느 세부사업에 쓰는 돈인지 적어요' : '회계 분류예요. 저절로 골라지니 보통은 그대로 두면 돼요') + '">' + (isRev ? '세부사업' : '원가통계비목') + '</th>' : '') + '<th class="' + c.cls + '" title="' + esc(isRev && c.k === 'item' ? '에듀파인 세입예산관리의 원가통계비목 이름 그대로 (예: 이자수입)' : c.t || '') + '">' + (c.unit ? '<span class="qh">' + c.h + '</span><span class="uh">단위</span>' : isRev && c.k === 'item' ? '원가통계비목' : c.h) + '</th>').join('') + '<th class="c-amt" title="' + '단가×수량×횟수, 1,000원 미만은 올려요. 저절로 계산돼요' + '">요구금액</th><th class="c-own" title="이 줄을 맡은 사람. 박스 머리에서 사업담당을 고르면 한꺼번에 채워져요">담당자</th><th class="c-prev" title="작년 금액과 올해 요구금액의 차이. 칸에 마우스를 올리면 작년 산출식이 보여요">작년<span class="dh">증감 <button type="button" class="dk-tog" data-diff-tog title="누르면 증감 기준이 바뀌어요(운영비만 ⇄ 통합교부 포함). 사람마다 기억해요">' + (diffMode() === 'own' ? '운영비만' : (((st.config && st.config.allocShort) || '통합교부') + ' 포함')) + ' ⇄</button></span></th><th class="c-x"></th></tr>';
    // 칸 폭은 colgroup으로(첫 줄이 세부사업 책갈피라 칸이 합쳐져 있어서)
    const head = '<colgroup><col class="c-no">' + COLS.map((c, ci) => (ci === 1 ? '<col class="c-cost">' : '') + '<col class="' + c.cls + '">').join('') + '<col class="c-amt"><col class="c-own"><col class="c-prev"><col class="c-x"></colgroup><thead>' + colsRow.replace(' class="box-cols"', '') + '</thead>';
    const flags = {}; boxes.forEach((b) => { const f = groupFlags(b.rows); b.rows.forEach((r, i) => (flags[r.id] = f[i])); });
    // 세부항목이 하나뿐인 세부사업은 소계를 안 보여요(머리 줄 합계와 같은 숫자라서). 통합교부 안내만 남겨요
    const oneItem = (b) => b.rows.filter((r) => flags[r.id].head).length < 2;
    // 소계 줄은 세부항목 줄이 2개 이상일 때만(한 줄이면 그 줄 금액이 곧 소계). 세부사업 합계는 보이는 소계가 2개 이상일 때만
    const fullSum = (b, f) => !oneItem(b) && f.n > 1;
    // 소계가 있는 묶음(같은 세부항목 2줄 이상)은 소계 줄의 화살표로 접고 펴요. 접으면 소계 한 줄만 남아요
    boxes.forEach((b) => { for (let i = b.rows.length - 1, on = false; i >= 0; i--) { const f = flags[b.rows[i].id]; if (f.last) on = true; if (on) { let j = i; while (!flags[b.rows[j].id].head) j--; f.gid = b.rows[j].id; f.hide = fullSum(b, f) && st.gfold.has(f.gid); } if (f.head) on = false; } });
    // 통합교부에 연결된 줄을 소계 줄의 '통합교부 …' 표시까지 왼쪽 꺾쇠로 이어 줘요(연결된 줄만: 한 줄이면 짧게, 여러 줄이면 길게)
    const alMark = {}; const alSum = {}; const alHead = {};
    boxes.forEach((b) => { let j = 0; b.rows.forEach((r, i) => { if (flags[r.id].head) j = i; if (!flags[r.id].last) return; const rs = b.rows.slice(j, i + 1); const li = rs.map((x) => rowAllocs(x).length > 0); const f = li.indexOf(true); if (f < 0) return; const pl = allocPool(rowAllocs(rs[f])[0]); const cls = pl.budget === pl.used ? ' al-ok' : ' al-warn'; const lastL = li.lastIndexOf(true);
      const seen = []; const names = rs.map((x) => rowAllocs(x)[0]).filter(Boolean).filter((n) => { if (seen.some((k) => allocPool(k).names.includes(n))) return false; seen.push(n); return true; });
      alHead[rs[f].id] = { names, rs, cls }; rs.forEach((x, k) => { if (k >= f && k <= lastL) alMark[x.id] = (li[k] ? ' al-on' : ' al-pass') + (k === lastL ? ' al-end' : '') + cls + (rowAllocs(x).length > 1 ? ' al-need' : ''); }); }); });
    const headRow = (r) => { const h = alHead[r.id]; if (!h) return ''; // 연결된 첫 줄 바로 위(사용자 12-15)
 return '<tr class="al-head al-first' + h.cls + '" data-ah="' + r.id + '"><td class="c-no"></td><td colspan="10" class="lbl">' + h.names.map((n) => allocHead(n, h.rs)).join('') + '</td></tr>'; };
    const sumRow = (b, i) => { let j = i; while (j > 0 && !flags[b.rows[j].id].head) j--; const rs = b.rows.slice(j, i + 1); const t = rs.reduce((x, r) => x + amtB(r), 0); const p0 = rs.reduce((x, r) => x + prevB(r), 0); const dz = deferNote(rs);
      const notes = ''; // 통합교부 정해진 돈·남은 돈은 세부항목 맨 위 한 줄(headRow)에 있어요
      if (!fullSum(b, flags[rs[0].id])) return notes ? '<tr class="item-sum note-only' + (alSum[rs[0].id] || '') + '" data-g="' + rs[0].id + '"><td class="c-no"></td><td colspan="6" class="lbl">' + notes + '</td><td class="c-amt"></td><td></td><td class="c-prev"></td><td></td></tr>' : '';
      if (st.gfold.has(rs[0].id)) { return '<tr class="item-sum fold" data-g="' + rs[0].id + '" title="누르면 이 세부항목의 줄을 펼쳐요"><td class="c-no"><button class="g-arrow" aria-expanded="false" aria-label="펼치기">▸</button></td><td colspan="6" class="lbl"><span>' + esc(rs[0].item) + '</span> <em>' + rs.length + '줄</em>' + notes + '</td><td class="c-amt num"><b class="sub"><i class="sig">Σ</i>' + fmt(t) + '</b></td><td></td><td class="c-prev num">' + (p0 ? fmt(p0) : t ? '<span class="newrow">새로</span>' : '') + (p0 ? diffOf(rs) : '') + '</td><td></td></tr>'; }
      return '<tr class="item-sum' + dz.cls + (alSum[rs[0].id] || '') + '" data-g="' + rs[0].id + '"><td class="c-no"><button class="g-arrow" aria-expanded="true" title="이 세부항목의 줄을 접고 소계만 봐요" aria-label="접기">▾</button></td><td colspan="6" class="lbl">' + notes + '<span>' + esc(rs[0].item) + '</span> 소계 <em>' + rs.length + '줄</em>' + dz.note + '</td><td class="c-amt num"><b class="sub"><i class="sig">Σ</i>' + fmt(t) + '</b></td><td></td><td class="c-prev num">' + (p0 ? fmt(p0) + diffOf(rs) : '') + '</td><td></td></tr>'; };
    /** 조정 의견: 행정실·교감선생님이 줄에 남긴 말(줄 바로 아래 한 줄로 보여요) */
    const noteCan = (r) => r.dept !== REV && (st.admin || midCan(r.dept));
    const noteRow = () => ''; // 의견은 줄 사이 띠 대신 담당자 옆 말풍선 → 누르면 팝업(사용자 12-17)
    const rowHtml = (r, i) => {
      const bad = C.problems(r); const a = amt(r); const diff = a - unitUp(+r.prev || 0); const gf = flags[r.id] || { head: true, n: 1 };
      rowCan = isMe ? rowMine(r) && rowOpen(r) : can; ownCan = isMe ? rowOpen(r) : can; const isRev = r.dept === REV; const dl = doneLocked(r); if (dl) { rowCan = false; ownCan = false; }
      const cell = (c) => {
        const v = val(r, c.k); const dis = rowCan ? '' : ' disabled';
        const revItem = isRev && c.k === 'item';
        const inp = c.area && !revItem ? '<textarea data-k="' + c.k + '" rows="1"' + dis + '>' + esc(v) + '</textarea>'
          : '<input data-k="' + c.k + '" value="' + esc(c.num ? (v === '' || v == null ? '' : fmt(C.num(v))) : v) + '"' + (revItem ? ' list="dl-revcost" placeholder="세입 과목"' : c.list && !c.unit ? ' list="' + c.list + '"' : '') + (c.num ? ' inputmode="decimal" class="num"' : '') + (c.k === 's' && v ? ' title="' + esc(v) + '"' : '') + dis + '>';
        const uv = c.unit ? val(r, c.unit) : ''; const uok = C.unitOk(uv);
        const u = c.unit ? '<input data-k="' + c.unit + '" class="unit' + (uok ? '' : ' unk') + '" lang="ko" autocomplete="off" value="' + esc(uv) + '" data-units="' + c.list + '" title="' + (uok ? '단위: 직접 치거나 목록에서 골라요 (영문 자판으로 쳐도 한글로 바뀌어요)' : '에듀파인 단위 목록에 없는 단위예요. 목록에서 골라 주세요') + '"' + dis + '>' : '';
        const won = c.k === 'price' ? '<div class="won-wrap">' + inp + '<span class="won" aria-hidden="true">원</span></div>' : '';
        return '<td class="' + c.cls + (bad.includes(c.k) && r.touched ? ' bad' : '') + (c.k === 'item' && gf.rep ? ' rep' : '') + '"' + (c.k === 'item' && gf.rep ? ' title="위 줄과 같은 세부항목이에요 (누르면 이 줄만 바꿀 수 있어요)"' : c.k === 'item' && gf.head && gf.n > 1 && !isMe && !st.mine ? ' title="이름을 고치면 이 묶음 ' + gf.n + '줄이 함께 바뀌어요"' : '') + '>' + (u ? '<div class="pair">' + inp + u + '</div>' : won || inp) + '</td>';
      };
      const chip = !r.cost ? (r.s || r.item || r.basis ? '<span class="tag need" title="작년 예산과 표준안에서 비목을 찾지 못했어요. 골라 주세요.">확인 필요</span>' : '') : r.cost ? (r.costCheck ? '<span class="tag check" title="' + esc(r.costWhy || '') + '">확인</span>' : r.costAuto !== false ? '<span class="tag auto" title="' + esc(r.costWhy || '') + '">자동</span>' : '') : '';
      const cells = COLS.map(cell); cells.splice(1, 0, '<td class="c-cost' + (gf.crep ? ' rep' : '') + '"' + (gf.crep ? ' title="위 줄과 같은 비목이에요"' : '') + '>' + (isRev ? (C.REV_SUB_TABS.includes(r.s || '') ? '<input data-k="sub" list="dl-subs" value="' + esc(val(r, 'sub') || '') + '" placeholder="세부사업"' + (rowCan ? '' : ' disabled') + '>' : '') : '<div class="pair">' + costSelect(r) + chip + '</div>' + costTip(r)) + '</td>');
      return '<tr data-id="' + r.id + '"' + (r.delReq ? ' title="' + esc(r.delReq) + ' 선생님이 이 줄을 빼 달라고 했어요"' : '') + ' class="' + (r.need ? 'need' : '') + (r.delReq ? ' del-req' : '') + (gf.head && i ? ' g-start' : '') + (gf.head && gf.n > 1 ? ' g-head' : '') + (gf.hide ? ' g-hide' : '') + (deferred(r) ? ' deferred' : feeOf(r) ? ' fee' : payOf(r) ? ' pay' : '') + (alMark[r.id] || '') + (isMe && !rowCan ? ' row-locked' : '') + (r.done ? ' row-done' : '') + '"' + (isMe && !rowCan ? ' title="이 부서는 ' + (statusOf(r.dept) === 'confirmed' ? '행정실이 마감해서' : '부서가 확정해서') + ' 잠겨 있어요"' : '') + '><td class="c-no">' + (can ? '<span class="grip" data-grip="row" title="끌어서 순서 바꾸기 (Alt+↑↓)" aria-label="순서 바꾸기">⋮⋮</span>' : '') + '<span class="no">' + (i + 1) + '</span></td>' + cells.join('') +
        '<td class="c-amt num">' + amtCell(r, a) + '</td>' +
        '<td class="c-own"><div class="own-done">' + ownSelect(r) + noteBub(r) + (isRev ? '' : '<button class="done-chk' + (r.done ? ' on' : '') + (r.done && r.doneBy && r.doneBy !== r.owner ? ' proxy' : '') + '" data-act="done"' + (canDone(r) ? '' : ' disabled') + ' title="' + (r.done ? '완료 · ' + esc(personName(r.doneBy) || r.doneBy || '') + (r.doneBy && r.doneBy !== r.owner ? '(담당자 대신)' : '') + (r.doneAt ? ' · ' + new Date(r.doneAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '') + (canDone(r) ? ' — 누르면 풀려요' : '') : canDone(r) ? '다 썼으면 눌러요. 이 줄이 잠겨요' : '이 줄 담당자 본인만 눌러요') + '" aria-label="완료">✓</button>') + '</div></td>' +
        '<td class="c-prev num">' + prevCell(r, a) + '</td>' +
        '<td class="c-x">' + (can ? '<button class="icon add-below" data-act="add-below" title="' + (r.item && !isRev ? '이 세부항목에 줄 추가' + (rowAllocs(r).length ? '(통합교부 연결도 같이)' : '') : '바로 아래에 줄 추가') + ' (마지막 줄에서 Enter도 돼요)">+</button>' + (!isRev && !dl ? '<button class="icon send" data-act="send" title="다른 세부사업·다른 부서로 보내기">⇄</button>' : '') + (dl ? '' : r.delReq && !st.admin ? '<button class="icon del-req on" data-act="del" title="빼 달라는 요청을 거둬요">↺</button>' : '<button class="icon" data-act="del" title="' + (!st.admin && keepRow(r) ? '행정실에 이 줄을 빼 달라고 해요(작년 예산·' + AN0() + '에 이어진 줄)' : '이 줄 지우기') + '">×</button>') : '') + '<button class="icon hist" data-act="hist" title="이 줄 수정 이력 (언제·누가·무엇을)">🕘</button>' + '</td></tr>';
    };
    const foot = '<tr class="grand"><td></td><td colspan="6">이 화면 전체 합계 <b class="grand-narrow">' + fmt(total) + '원</b></td><td class="num"><b>' + fmt(total) + '</b></td><td></td><td class="c-prev num">' + fmt(prev) + diffOf(rows) + '</td><td></td></tr>';
    const boxHead = (b) => { const t = bSum(b); const p0 = bPrev(b); const f = st.fold.has(b.key);
      return '<tr class="box-head" data-box="' + esc(b.key) + '"><td class="c-no">' + (can && b.key !== '' ? '<span class="grip" data-grip="box" tabindex="0" title="끌어서 세부사업 순서 바꾸기 (Alt+↑↓)" aria-label="세부사업 순서 바꾸기">⋮⋮</span>' : '') + '</td>' +
        '<td colspan="3" class="tab"><div class="box-title"><button class="fold-btn" data-act="fold" title="' + (f ? '펼치기' : '접기') + '" aria-expanded="' + !f + '">' + (f ? '▸' : '▾') + '</button>' +
        (b.key === '' ? '<span class="box-label">미분류</span><input class="box-name" data-box-name value="" placeholder="' + (isRev ? '세입 구분을 정하면 이 줄들이 그 박스로 옮겨져요' : '세부사업을 정하면 이 줄들이 그 박스로 옮겨져요') + '" list="' + (isRev ? 'dl-revtabs' : 'dl-subs') + '"' + (can ? '' : ' disabled') + '>'
          : (isMe ? '<span class="box-dept" title="이 부서의 예산이에요">' + esc(b.deptName) + '</span>' + (rowOpen({ dept: b.dept }) ? '' : '<span class="tag lockt">' + STATUS[statusOf(b.dept)][0] + ' 🔒</span>') : '') + '<span class="box-label">' + (isRev || b.dept === REV ? '세입 구분' : '세부사업') + '</span><input class="box-name" data-box-name value="' + esc(b.name) + '" placeholder="' + (isRev ? '에듀파인 탭 이름을 골라요 (예: 일반)' : '세부사업 이름을 고르거나 적어요') + '" list="' + (isRev ? 'dl-revtabs' : 'dl-subs') + '"' + (can ? '' : ' disabled') + '>') +
        '<span class="muted small">' + b.rows.length + '줄</span></div></td><td colspan="3" class="shelf">' + (can ? '<button class="box-plus" data-act="add-item" title="줄을 하나 더해요 (마지막 줄에서 Enter도 돼요)">' + (isRev ? '+ 줄 추가' : '+ 세부항목') + '</button>' + catBtn(b) : '') + '</td>' +
        '<td class="c-amt num"><b>' + fmt(t) + '</b></td>' +
        '<td class="c-own"><div class="own-done">' + (isMe ? (b.dept && (st.admin || myDepts().includes(b.dept)) ? '<a class="box-go" href="#' + b.dept + '" title="줄 추가·순서 바꾸기는 부서 화면에서 해요">부서 화면 ›</a>' : '') : '<label class="box-own" title="사업담당: 고르면 이 세부사업의 빈 줄(과 예전 사업담당 줄)이 이 사람으로 채워져요">' + ownSelect({ owner: boxOwner(b) }, 'box-owner').replace('data-k="owner"', 'data-box-owner') + '</label>') + (isRev ? '' : boxDone(b)) + '</div></td>' +
        '<td class="c-prev num">' + (p0 ? fmt(p0) + diffOf(b.rows) : '') + '</td><td class="c-x">' + (can && !isRev && b.key !== '' && b.rows.length && b.rows.every((q) => q.dept === st.view) ? '<button class="icon send" data-act="send-box" title="이 세부사업을 통째로 다른 부서로 보내기 (' + AN0() + ' 연결도 같이 따라가요)">⇄</button>' : '') + (can ? '<button class="icon" data-act="del-box" title="이 세부사업과 줄을 모두 지우기">×</button>' : '') + '</td></tr>'; };
    const catBtn = (b) => { if (isRev || isMe || b.key === '') return ''; const have = new Set(b.rows.map((r) => C.key(r.item))); const n = catItems(b.name).filter((x) => !have.has(C.key(x))).length; return n ? '<button class="box-plus cat" data-act="cat-items" title="작년 세부사업 목록에 있는데 여기 아직 없는 세부항목을 골라 넣어요">작년 세부항목 ' + n + ' ▾</button>' : ''; };
    // 세부사업 박스 맨 아래 합계 줄(세부항목이 2개 이상일 때만 — 하나면 소계와 같은 숫자라 겹쳐요)
    // 목적사업비(교부 예정) 줄은 합계에서 빠져요: 그런 줄만 있으면 소계를 흐리게, 섞여 있으면 '목적사업비 ○원 별도'를 작게
    const deferNote = (rs) => { const z = rs.filter(deferred).reduce((x, r) => x + amt(r), 0); if (!z) return { cls: '', note: '' }; const all = rs.every(deferred); return { cls: all ? ' defer-sum' : '', note: '<em class="defer-note" title="목적사업비는 교부되면 추경에 넣어요. 그래서 이 합계에는 안 들어가요">' + (all ? '목적사업비 교부 예정 ' + fmt(z) + ' · 합계 제외' : '목적사업비 ' + fmt(z) + ' 별도') + '</em>' }; };
    const boxSum = (b) => { if (st.fold.has(b.key) || b.rows.filter((r) => flags[r.id].head && flags[r.id].n > 1).length < 2 || oneItem(b)) return ''; const t = bSum(b); const p0 = bPrev(b); const dz = deferNote(b.rows);
      return '<tr class="item-sum box-sum' + dz.cls + '" data-bsum="' + esc(b.key) + '"><td class="c-no"></td><td colspan="6" class="lbl"><span>' + esc(b.key === '' ? '세부사업' : b.name) + '</span> 세부사업 합계' + dz.note + '</td><td class="c-amt num"><b class="sub"><i class="sig">Σ</i>' + fmt(t) + '</b></td><td></td><td class="c-prev num">' + (p0 ? fmt(p0) + diffOf(b.rows) : '') + '</td><td></td></tr>'; };
    // 세부사업 맨 아래: 통합교부와 이어지지 않은 새 세부항목 줄(줄 끝 +는 같은 세부항목·같은 연결로 더해요, 사용자 12-15)
    const boxAdd = (b) => (can && !isRev && b.key !== '' && !st.fold.has(b.key) ? '<tr class="box-add" data-box="' + esc(b.key) + '"><td></td><td colspan="10"><button class="btn small ghost" data-act="add-item">+ 새 세부항목</button></td></tr>' : '');
    const body = () => boxes.map((b) => '<tbody class="box' + (st.fold.has(b.key) ? ' folded' : '') + (b.key === '' ? ' unk' : '') + '" data-box="' + esc(b.key) + '">' + boxHead(b) + (st.fold.has(b.key) ? '' : b.rows.map((r, i) => headRow(r) + rowHtml(r, i) + noteRow(r) + (flags[r.id].last ? sumRow(b, i) : '')).join('') + boxSum(b)) + boxAdd(b) + '</tbody>').join('<tbody class="box-gap" aria-hidden="true"><tr><td colspan="11"></td></tr></tbody>') +
      (can ? '<tbody class="box-new"><tr><td></td><td colspan="10"><button class="btn primary" data-act="add-box">' + (isRev ? '+ 세입 구분 추가' : '+ 세부사업 추가') + '</button><span class="muted small"> ' + (isRev ? '에듀파인 탭(교특전입금, 수익자부담금, 일반 …)마다 박스를 만들고, 그 안에 원가통계비목 줄을 늘려요' : '세부사업마다 박스가 생기고, 그 안에서 세부항목 줄을 늘려요') + '</span></td></tr></tbody>' : '');
    const grid = $('#dv-grid');
    const sig = id + '|' + can + '|' + (st.mine ? 'm' : '') + 'F' + [...st.gfold].join(',') + (isMe ? rows.map((r) => (rowOpen(r) ? '' : 'L')).join('') : deptPeople(id).map((x) => x.e).join(',')) + '|' + boxes.map((b) => b.key + (st.fold.has(b.key) ? '~' : '') + ':' + b.rows.map((r) => r.id + (alHead[r.id] ? '@' : '') + (flags[r.id].head ? '^' + flags[r.id].n : '') + (flags[r.id].last ? '$' : '') + (r.adjNote ? '"' + r.adjNote + '"' + (r.adjNoteBy || '') + (noteCan(r) ? '!' : '') : '')).join(',')).join('|');
    const active = document.activeElement && document.activeElement.closest && document.activeElement.closest('#dv-grid tr[data-id]') ? document.activeElement : null;
    if (grid.dataset.sig === sig && boxes.length) {
      // 행 구성이 그대로면 바뀐 행만 고친다. 입력 중인 칸은 건드리지 않는다
      const idx = {}; boxes.forEach((b) => b.rows.forEach((r, i) => (idx[r.id] = i)));
      shown.forEach((r) => {
        const i = idx[r.id];
        const tr = $('tr[data-id="' + r.id + '"]', grid); if (!tr) return;
        const html = rowHtml(r, i);
        if (tr._html === html) return;
        const tmp = document.createElement('tbody'); tmp.innerHTML = html; const nt = tmp.firstChild;
        // 입력칸은 그대로 두고 값만 맞춘다(지금 입력 중인 칸 제외). 나머지 칸은 내용 교체
        Array.from(nt.children).forEach((td, j) => {
          const old = tr.children[j]; if (!old) return;
          old.className = td.className;
          const ins = $$('input,select,textarea', td);
          if (!ins.length) { if (old.innerHTML !== td.innerHTML) old.innerHTML = td.innerHTML; return; }
          ins.forEach((x) => { const o = $('[data-k="' + x.dataset.k + '"]', old); if (!o) return; o.disabled = x.disabled; if (o.tagName === 'SELECT' && o !== active && ((o.dataset.pref || '') !== (x.dataset.pref || '') || o.innerHTML !== x.innerHTML)) { o.innerHTML = x.innerHTML; o.className = x.className; if (x.dataset.pref) o.dataset.pref = x.dataset.pref; else delete o.dataset.pref; o.value = x.value; return; } if ((o !== active || o.tagName === 'SELECT') && o.value !== x.value) { if (o.tagName === 'SELECT') { o.innerHTML = x.innerHTML; o.className = x.className; } o.value = x.value; } });
          { const nd = $('.done-chk', td); const od = $('.done-chk', old); if (nd && od && od.outerHTML !== nd.outerHTML) od.replaceWith(nd); }
          { const nt2 = $$('.cost-tip', td).map((x) => x.outerHTML).join(''); const ot = $$('.cost-tip', old); if (ot.map((x) => x.outerHTML).join('') !== nt2) { ot.forEach((x) => x.remove()); if (nt2) old.insertAdjacentHTML('beforeend', nt2); } }
          const nTag = $('.tag', td); const oTag = $('.tag', old);
          if (oTag && !nTag) oTag.remove(); else if (nTag && !oTag) $('.pair', old).appendChild(nTag); else if (nTag && oTag && oTag.outerHTML !== nTag.outerHTML) oTag.replaceWith(nTag);
        });
        tr.className = nt.className; tr._html = html;
      });
      // 박스 머리: 이름(입력 중 아니면)·합계
      boxes.forEach((b) => {
        const tr = $('tr.box-head[data-box="' + CSS.escape(b.key) + '"]', grid); if (!tr) return;
        const tmp = document.createElement('tbody'); tmp.innerHTML = boxHead(b); const nt = tmp.firstChild;
        [2, 3, 5].forEach((j) => { if (j === 2 && tr.children[2].contains(document.activeElement)) return; if (tr.children[j] && tr.children[j].innerHTML !== nt.children[j].innerHTML) tr.children[j].innerHTML = nt.children[j].innerHTML; });
        const bo = $('[data-box-owner]', tr); const bn = $('[data-box-owner]', nt); if (bo && bn && document.activeElement !== bo && bo.value !== bn.value) { bo.innerHTML = bn.innerHTML; bo.value = bn.value; bo.classList.toggle('empty', !bn.value); }
        const ni = $('.box-name', tr); if (ni && ni !== active && document.activeElement !== ni && b.key !== '' && ni.value !== b.name) ni.value = b.name;
        const cnt = $('.box-title .muted', tr); if (cnt) cnt.textContent = b.rows.length + '줄';
        { const od = $('.box-done', tr); const nd = $('.box-done', nt); const oc = $('.box-dn', tr); const nc = $('.box-dn', nt); if (od && nd && od.outerHTML !== nd.outerHTML) od.replaceWith(nd); else if (!od && nd) { const w = $('.c-own .own-done', tr); if (w) w.appendChild(nd); } else if (od && !nd) od.remove(); if (oc) oc.remove(); if (nc) { const d0 = $('.box-done', tr); if (d0) d0.after(nc); } }
      });
      const sums = boxes.flatMap((b) => (st.fold.has(b.key) ? [] : b.rows.map((r, i) => (flags[r.id].last ? sumRow(b, i) : '')).filter(Boolean)));
      $$('tr.al-head', grid).forEach((tr) => { const r = st.rows.find((x) => x.id === tr.dataset.ah); const h = r ? headRow(r) : ''; if (h && tr.outerHTML !== h) { const tmp = document.createElement('tbody'); tmp.innerHTML = h; tr.replaceWith(tmp.firstChild); } });
      $$('tr.item-sum:not(.box-sum)', grid).forEach((tr, i) => { if (sums[i] && tr.outerHTML !== sums[i]) { const tmp = document.createElement('tbody'); tmp.innerHTML = sums[i]; tr.replaceWith(tmp.firstChild); } });
      boxes.forEach((b) => { const tr = $('tr.box-sum[data-bsum="' + CSS.escape(b.key) + '"]', grid); const h = boxSum(b); if (tr && h && tr.outerHTML !== h) { const tmp = document.createElement('tbody'); tmp.innerHTML = h; tr.replaceWith(tmp.firstChild); } });
      growAll(grid);
      $('tfoot', grid).innerHTML = foot;
    } else {
      const focus = active ? { id: active.closest('tr').dataset.id, k: active.dataset.k, s: active.selectionStart } : null;
      grid.innerHTML = head + (boxes.length ? body() : '<tbody><tr><td colspan="11" class="empty-note">' + (can ? (isRev ? '<button class="btn primary big" data-act="rev-start">에듀파인 탭대로 시작하기</button><p><b>가장 쉬운 방법:</b> 에듀파인 세입예산관리의 탭마다 표 오른쪽 위 <b>파일</b>을 눌러 받은 엑셀을, 위 <b>에듀파인 목록 올리기</b>로 올리면 줄이 작년 값으로 채워져요.<br>직접 넣으려면 이 버튼이 수익자부담금·보조금및지원금·일반 박스를 만들어 줘요.<br>교특전입금은 교육청 교부계획이 에듀파인에 바로 들어오니 여기에 적지 않아도 돼요.</p>' : '') + '<button class="btn primary big" data-act="add-box"' + (isRev ? ' hidden' : '') + '>+ 세부사업 추가</button><p' + (isRev ? ' hidden' : '') + '>먼저 세부사업을 하나 만들고, 그 안에서 <b>+ 세부항목 추가</b>로 줄을 늘려요.</p>' : isMe ? '내가 담당자로 된 줄이 아직 없어요. 부서 요구서에서 줄의 담당자 칸에 내 이름이 들어가면 여기에 모여요.' : '요구 내역이 없어요.') + '</td></tr></tbody>') + '<tfoot>' + foot + '</tfoot>';
      const idx2 = {}; boxes.forEach((b) => b.rows.forEach((r, i) => (idx2[r.id] = [r, i])));
      $$('tr[data-id]', grid).forEach((tr) => { const x = idx2[tr.dataset.id]; if (x) tr._html = rowHtml(x[0], x[1]); });
      grid.dataset.sig = sig;
      growAll(grid);
      const want = st.wantFocus || focus;
      if (want && want.id) {
        const el = $('tr[data-id="' + want.id + '"] [data-k="' + want.k + '"]', grid);
        if (el) { el.focus(); if (want.s != null) try { el.setSelectionRange(want.s, want.s); } catch (e) { /* 무시 */ } }
      }
    }
    if (st.wantFocus && st.wantFocus.box != null) { const el = $('tr.box-head[data-box="' + CSS.escape(st.wantFocus.box) + '"] .box-name', grid); if (el) { el.focus(); st.wantFocus = null; } }
    if (st.wantFocus && st.wantFocus.grip) { const el = $('tr[data-id="' + st.wantFocus.grip + '"] [data-k="item"]', grid); if (el) { el.focus(); st.wantFocus = null; } }
    if (st.wantFocus && st.wantFocus.id) { const el = $('tr[data-id="' + st.wantFocus.id + '"] [data-k="' + st.wantFocus.k + '"]', grid); if (el) { el.focus(); st.wantFocus = null; } }
  }
  let tipTr = null;
  function hideTip() { tipTr = null; const t = $('#prev-tip'); if (t) t.hidden = true; }
  /** show=true면 띄우고, 아니면 이미 떠 있는 줄일 때만 내용을 고쳐요 */
  function tipFor(tr, show) {
    if (!show && tipTr !== tr) return;
    const r0 = st.rows.find((x) => x.id === tr.dataset.id); if (!r0) return hideTip();
    const r = merged(r0); const p = unitUp(+r.prev || 0); const a = amt(r);
    if (!p && !r.prevF && !r.adjBy && !a) return hideTip();
    let t = $('#prev-tip'); if (!t) { t = document.createElement('div'); t.id = 'prev-tip'; t.className = 'prev-tip'; t.setAttribute('role', 'tooltip'); document.body.appendChild(t); }
    const d = a - p;
    t.innerHTML = (!p && !r.prevF ? '<span class="k">작년</span><b>없음(신규)</b><span class="eq"></span>' : '<span class="k">작년</span><b>' + esc(String(r.prevF || '').replace(/\s*=\s*$/, '') || '산출식 없음') + '</b><span class="eq">= ' + fmt(p) + '원</span>') +
      '<span class="k">올해</span><b>' + esc(C.formula(r) || '아직 안 적었어요') + '</b><span class="eq">= ' + fmt(a) + '원</span>' +
      '<span class="k">증감</span><b class="' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (!p ? '<span class="new-amt">신규 +' + fmt(a) + '원</span>' : d > 0 ? '▲ ' + fmt(d) + '원 늘었어요' : d < 0 ? '▼ ' + fmt(-d) + '원 줄었어요' : '작년과 같아요') + '</b><span></span>' +
      (r.adjBy ? '<span class="k">조정</span><b>' + esc(r.adjBy) + ' 님이 고쳤어요</b><span class="eq">처음 ' + fmt(+r.adjFrom || 0) + '원</span>' : '');
    t.hidden = false; tipTr = tr;
    const from = $('td.c-num', tr).getBoundingClientRect(); const to = $('td.c-prev', tr).getBoundingClientRect(); const w = t.offsetWidth; const h = t.offsetHeight;
    let x = Math.min(Math.max(8, from.left), window.innerWidth - w - 8); if (to.right - w > x) x = Math.max(8, Math.min(x, to.right - w));
    const below = from.bottom + 4 + h < window.innerHeight;
    t.style.left = x + 'px'; t.style.top = (below ? from.bottom + 4 : from.top - h - 4) + 'px';
  }
  /** 요구금액 칸: 교감선생님이 고친 줄에는 '조정' 표시(처음 요구액은 마우스를 올리면) */
  const amtCell = (r, a) => '<b>' + fmt(a) + '</b>' + (r.delReq ? '<small class="delreq-tag" title="' + esc(r.delReq) + ' 선생님이 이 줄을 빼 달라고 했어요. 행정실이 관리 › 휴지통에서 빼기를 승인하면 빠져요. 다시 ×를 누르면 요청을 거둬요">빼 달라고 함 · ' + esc(r.delReq) + '</small>' : '') + (deferred(r) ? '<small class="defer" title="목적사업비라서 본예산 합계에는 넣지 않아요. 교육청에서 돈이 오면 이 줄을 그대로 써요.">목적사업비 교부 예정</small>' : feeOf(r) ? '<small class="fee" title="학부모가 내는 돈으로 쓰는 줄이에요. 세입의 수익자부담 「' + esc(feeOf(r)) + '」에 같은 금액이 저절로 잡혀요.">수익자부담 · ' + esc(feeOf(r)) + '</small>' : payOf(r) ? '<small class="pay" title="교육청이 인건비 재정결함보조금으로 주는 돈이에요. 세입에 같은 금액이 저절로 잡혀요.">인건비 재정결함</small>' : isPayDept(r.dept) && !rowAllocs(r).length ? '<small class="opr" title="학교 운영비(운영비 재정결함보조금)에서 나가는 인건비예요.">운영비 재정결함</small>' : '') + (r.adjBy ? '<small class="adj" title="' + esc(r.adjBy) + ' 님이 고쳤어요. 처음 요구액 ' + fmt(+r.adjFrom || 0) + '원">조정</small>' : '');
  /** 작년 칸: 작년 금액 아래에 증감(작년 산출식은 칸에 마우스를 올리면 떠요) */
  /* 증감 기준(사용자 12-24): 'all' 통합교부 포함(모든 줄) · 'own' 운영비만(통합교부·수익자부담·인건비 줄 빼고). 사람마다 저장 */
  const diffKind = (r) => (deferred(r) ? '' : rowAllocs(r).length ? 'alloc' : feeOf(r) ? 'fee' : isLaborRow(r) ? 'labor' : 'own');
  const DK_NAME = { alloc: () => (st.config && st.config.allocShort) || '통합교부', fee: () => '수익자부담', labor: () => '인건비' };
  const diffMode = () => (st.diffMode === 'own' ? 'own' : 'all');
  const inDiff = (r) => diffMode() === 'all' || diffKind(r) === 'own';
  const dSum = (rs) => { let t = 0, p = 0; rs.forEach((r) => { if (!inDiff(r)) return; t += amtB(r); p += prevB(r); }); return [t, p]; };
  const diffOf = (rs) => { const [t, p] = dSum(rs); return diffHtml(t, p); };
  function setDiffMode(m) { m = m === 'own' ? 'own' : 'all'; if (diffMode() === m) return; st.diffMode = m; try { localStorage.setItem(SITE.k('req-diff-') + ((st.user && st.user.email) || ''), m); } catch (e) { /* 무시 */ } if (st.user) store.setPref({ diff: m }); renderView(); dkLabel(); }
  const dkLabel = () => { const t = (diffMode() === 'own' ? '운영비만' : (((st.config && st.config.allocShort) || '통합교부') + ' 포함')) + ' ⇄'; document.querySelectorAll('.dk-tog').forEach((b) => { b.textContent = t; }); };
  function loadDiffMode() { try { const v = localStorage.getItem(SITE.k('req-diff-') + ((st.user && st.user.email) || '')); if (v) st.diffMode = v; } catch (e) { /* 무시 */ } store.getPref().then((p) => { if (p && (p.diff === 'own' || p.diff === 'all') && p.diff !== diffMode()) { st.diffMode = p.diff; try { renderView(); dkLabel(); } catch (e) { /* 화면 전 */ } } }); }
  const diffHtml = (a, p) => { const d = a - p; return !p && !a ? '' : '<small class="' + (d > 0 ? 'up' : d < 0 ? 'down' : 'same') + '">' + (d > 0 ? '▲ ' + fmt(d) : d < 0 ? '▼ ' + fmt(-d) : '–') + '</small>'; };
  const prevCell = (r, a) => (r.prev ? (r.prevSet ? '<button class="prev-set has" data-act="prev-set" title="직접 적은 작년 금액이에요. 누르면 고칠 수 있어요">' + fmt(r.prev) + '</button>' : fmt(r.prev)) : a ? '<button class="newrow prev-set" data-act="prev-set" title="작년에도 있던 사업이면 눌러서 작년 금액을 적어요. 증감이 같이 나와요">새로</button>' : '') + (r.need ? '<small class="bad-text">다시 입력</small>' : !inDiff(r) && (r.prev || a) ? '<small class="dk-skip" title="운영비만 보기에서는 이 줄을 증감에 넣지 않아요">' + (DK_NAME[diffKind(r)] || (() => ''))() + '</small>' : r.prev ? diffHtml(a, +r.prev || 0) : a ? '<small class="new-amt" title="작년에 없던 줄이라 이 금액이 그대로 증감에 더해져요">신규 +' + fmt(a) + '</small>' : '');
  /* 작년보다 얼마나 늘었는지를 재원별로 나눠 봐요: 통합교부에 연결된 줄 / 수익자부담 줄 / 그 밖(자체 운영비·인건비) */
  const sgn = (n) => (n > 0 ? '+' : '') + fmt(n); const udc = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : '');
  /* 인건비 줄: 원가통계비목이 인건비(A10…)이거나, 이름이 '(인건비)'로 끝나는 부서의 줄(보험료·법정부담금도 인건비로 셈 — 2026-12-10 결정) */
  let laborNames = null; let laborFor = null;
  const isPayDept = (id) => /\(인건비\)\s*$/.test(deptName(id) || '');
  const isLaborRow = (r) => { if (laborFor !== guide) { laborFor = guide; laborNames = new Set(((guide && guide.cost) || []).filter((c) => /^A10/.test(c.code || '')).map((c) => c.name)); } return isPayDept(r.dept) || laborNames.has(r.cost); };
  function diffParts(rows) {
    const mk = () => ({ n: 0, t: 0, p: 0, newN: 0, newT: 0 }); const P = { alloc: mk(), fee: mk(), labor: mk(), own: mk() }; const by = new Map(); const multi = new Set(rows.map((r) => r.dept)).size > 1;
    rows.forEach((r) => { const t = amtB(r); const p0 = prevB(r); if (deferred(r)) return; const k = rowAllocs(r).length ? 'alloc' : feeOf(r) ? 'fee' : isLaborRow(r) ? 'labor' : 'own'; const g = P[k]; g.n++; g.t += t; g.p += p0; if (!p0 && t) { g.newN++; g.newT += t; }
      if (k === 'own' && t !== p0) { const nm = (multi ? deptName(r.dept) + ' › ' : '') + (r.s || '미분류') + (r.item ? ' › ' + r.item : ''); by.set(nm, (by.get(nm) || 0) + t - p0); } });
    const top = Array.from(by.entries()).filter((x) => x[1]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    return { P, top, d: P.alloc.t + P.fee.t + P.labor.t + P.own.t - P.alloc.p - P.fee.p - P.labor.p - P.own.p };
  }
  function diffStat(rows) {
    st.diffRows = rows; const x = diffParts(rows); const own = x.P.own.t - x.P.own.p;
    const split = x.P.alloc.n + x.P.fee.n + x.P.labor.n > 0 && x.P.own.n > 0;
    return '<div class="rq-stat diff' + (split ? ' two' : '') + '" role="button" tabindex="0" data-diff title="누르면 어디서 늘고 줄었는지 재원별로 나눠 보여요">' + (split
      ? '<div class="dm' + (diffMode() === 'own' ? ' on' : '') + '" data-dmode="own" title="통합교부·수익자부담·인건비 줄을 뺀 순수 운영비가 작년보다 얼마나 달라졌는지예요. 누르면 표의 증감도 이 기준으로 바뀌어요(켜진 쪽을 다시 누르면 자세히)"><span>순수 운영비 작년보다</span><b class="' + udc(own) + '">' + wonS(own) + '</b></div><div class="ds' + (diffMode() === 'all' ? ' on' : '') + '" data-dmode="all" title="통합교부(교육청이 정해 준 돈)·수익자부담·인건비까지 모두 합친 증감이에요. 누르면 표의 증감도 이 기준으로 바뀌어요(켜진 쪽을 다시 누르면 자세히)"><span>통합교부 포함 작년보다</span><b class="' + udc(x.d) + '">' + wonS(x.d) + '</b></div>'
      : '<b><span class="' + udc(x.d) + '">' + wonS(x.d) + '</span></b><span>작년보다 ▾</span>') + '</div>';
  }
  function openDiffPop(btn) {
    closeCatPop(); const x = diffParts(st.diffRows || []); const AN = (st.config && st.config.allocShort) || '통합교부';
    const line = (nm, g, note) => (g.n ? '<tr><td>' + nm + ' <small>' + g.n + '줄</small>' + (note || '') + '</td><td class="num">' + fmt(g.t) + '</td><td class="num">' + fmt(g.p) + '</td><td class="num ' + udc(g.t - g.p) + '">' + sgn(g.t - g.p) + '</td></tr>' : '');
    const newNote = (g) => (g.newN ? '<div class="muted">작년 본예산에 없던 ' + g.newN + '줄 ' + sgn(g.newT) + ' 포함</div>' : '');
    const pop = document.createElement('div'); pop.id = 'cat-pop'; pop.className = 'cat-pop diff-pop';
    pop.innerHTML = '<p>작년보다 <b class="' + udc(x.d) + '">' + sgn(x.d) + '원</b>, 어디서 달라졌을까요?</p>' +
      '<table><thead><tr><th></th><th class="num">요구액</th><th class="num">작년</th><th class="num">증감</th></tr></thead><tbody>' +
      line(esc(AN) + '에 연결된 줄', x.P.alloc, newNote(x.P.alloc)) + line('수익자부담 줄', x.P.fee, newNote(x.P.fee)) + line('인건비 줄', x.P.labor, newNote(x.P.labor)) + line('순수 운영비 <small>(위 세 가지를 뺀 줄)</small>', x.P.own, newNote(x.P.own)) + '</tbody></table>' +
      (x.top.length ? '<h6>순수 운영비에서 크게 달라진 곳</h6><ul>' + x.top.slice(0, 8).map((t) => '<li><span>' + esc(t[0]) + '</span><b class="' + udc(t[1]) + '">' + sgn(t[1]) + '</b></li>').join('') + (x.top.length > 8 ? '<li class="muted"><span>그 밖 ' + (x.top.length - 8) + '곳</span><b>' + sgn(x.top.slice(8).reduce((a, t) => a + t[1], 0)) + '</b></li>' : '') + '</ul>' : '<h6>순수 운영비 줄은 작년과 같아요</h6>');
    document.body.appendChild(pop); placePop(pop, btn, 'left');
    setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
  }
  document.addEventListener('click', (e) => { if (!e.target.closest) return; const tg = e.target.closest('[data-diff-tog]'); if (tg) { e.preventDefault(); setDiffMode(diffMode() === 'own' ? 'all' : 'own'); return; }
    const dm = e.target.closest('[data-dmode]'); if (dm && dm.dataset.dmode !== diffMode()) { setDiffMode(dm.dataset.dmode); return; } const b = e.target.closest('[data-diff]'); if (b) openDiffPop(b); });
  const adjGo = () => { const t = $('#av-gyo .gy-eq') || $('#av-gyo'); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); } };
  const alGo = () => { const t = $('#av-alloc'); if (!t) return; t.hidden = false; const dt = t.querySelector('details'); if (dt) dt.open = true; t.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  document.addEventListener('click', (e) => { if (!e.target.closest) return; if (e.target.closest('[data-adj-go]')) adjGo(); if (e.target.closest('[data-al-go]')) alGo();
    const at = e.target.closest('a[data-al-at]'); if (at) { e.preventDefault(); alLocate(at.dataset.alAt, at.dataset.alDept); return; }
    const am = e.target.closest('button[data-al-mix]'); if (am) { e.preventDefault(); tellParent({ rq: 'alloc-mix', ns: [am.dataset.alMix], on: am.dataset.on === '1' }); return; }
    const ac = e.target.closest('button[data-al-cut]'); if (ac) { e.preventDefault(); alCut(ac.dataset.alCut); return; }
    const bl = e.target.closest('button[data-biz-lim]'); if (bl && st.admin) { e.preventDefault(); const n = bl.dataset.bizLim; const cur = (st.config && st.config.bizPct && st.config.bizPct[n]) || '';
      const v = prompt('「' + n + '」 목적사업업무추진비 한도(사업비의 몇 %)를 적어요.\n교부 공문·사업 운영계획서의 숫자를 넣어요. 지우려면 비워요.', cur); if (v == null) return; const k = parseFloat(String(v).replace(/[^0-9.]/g, ''));
      const m = Object.assign({}, (st.config && st.config.bizPct) || {}); if (k > 0 && k <= 100) m[n] = k; else delete m[n];
      store.saveConfig(st.year, { bizPct: m }).then(() => toast('「' + n + '」 한도를 ' + (m[n] ? m[n] + '%로 정했어요.' : '지웠어요.'))).catch(fail); } });
  /** 줄여서 맞추기: 이 화면에 그 사업 줄이 있으면 네모로 보여 주고, 아니면 그 줄만 모아 보여요 */
  function alCut(n) {
    const ids = st.rows.filter((r) => live(r) && rowAllocs(r).includes(n)).map((r) => r.id); if (!ids.length) return;
    const grid = $('#dv-grid'); const trs = grid ? $$('tr[data-id]', grid).filter((tr) => ids.includes(tr.dataset.id)) : [];
    if (trs.length) { trs[0].scrollIntoView({ block: 'center', behavior: 'smooth' }); alBox(trs, trs); toast('「' + n + '」 줄이에요. 금액을 줄이면 바로 다시 견줘요.'); }
    else focusRows(ids, n);
  }
  /** 통합교부사업 목록에서 위치를 누르면: 그 부서로 가서 사업 띠와 연결된 줄을 가운데로, 테두리로 잠깐 강조하고 '목록으로' 단추를 띄워요(사용자 12-21) */
  /** 위치 강조: 사업 띠~연결 줄 전체를 덮는 네모 하나(줄마다 조각 아님). 연결 괄호 칸은 비켜 가고, 표 상자 밖으로는 안 나가요. 3.2초 뒤 사라짐 */
  function alBox(els, rows) {
    const old = $('#al-box'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'al-box'; box.className = 'al-box'; document.body.appendChild(box);
    const wrap = els[0].closest('.rq-table-wrap');
    const edge = (tr) => { const c = tr.querySelector('td.c-no'); const nx = c && c.nextElementSibling; return (nx || tr.cells[0]).getBoundingClientRect().left; };
    const t0 = performance.now();
    const place = () => {
      if (!box.isConnected) return;
      const a = els[0].getBoundingClientRect(), z = els[els.length - 1].getBoundingClientRect();
      const last = rows[rows.length - 1].cells; const r = last[last.length - 1].getBoundingClientRect().right;
      let L = edge(rows[0]) - 2, T = a.top - 2, R = r + 2, B = z.bottom + 2;
      if (wrap && getComputedStyle(wrap).overflow !== 'visible') { const w = wrap.getBoundingClientRect(); const th = wrap.querySelector('thead'); const top = th ? th.getBoundingClientRect().bottom : w.top; L = Math.max(L, w.left); R = Math.min(R, w.right); T = Math.max(T, top); B = Math.min(B, w.bottom); }
      if (B - T < 6 || R - L < 6) box.style.visibility = 'hidden'; else Object.assign(box.style, { visibility: '', left: L + 'px', top: T + 'px', width: (R - L) + 'px', height: (B - T) + 'px' });
      if (performance.now() - t0 < 3300) requestAnimationFrame(place); else box.remove();
    };
    place();
  }
  function alLocate(name, dept) {
    const back = { view: st.view, y: window.scrollY };
    st.focusIds = null; if (st.view !== dept) go(dept); else renderView();
    let n = 0; const t = setInterval(() => {
      const grid = $('#dv-grid'); const rows = grid ? $$('tr[data-id]', grid).filter((tr) => { const r = st.rows.find((x) => x.id === tr.dataset.id); return r && rowAllocs(r).includes(name); }) : [];
      if (!rows.length && ++n < 25) return; clearInterval(t); if (!rows.length) return;
      const band = rows[0].previousElementSibling && rows[0].previousElementSibling.classList.contains('al-head') ? rows[0].previousElementSibling : null;
      const els = (band ? [band] : []).concat(rows);
      els[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
      alBox(els, rows);
      let bb = $('#al-back'); if (bb) bb.remove();
      bb = document.createElement('button'); bb.id = 'al-back'; bb.type = 'button'; bb.className = 'al-back'; bb.textContent = '← 통합교부사업 목록으로'; document.body.appendChild(bb);
      const hide = () => { bb.classList.add('out'); setTimeout(() => bb.remove(), 400); };
      const tm = setTimeout(hide, 10000);
      bb.onclick = () => { clearTimeout(tm); bb.remove(); go(back.view); setTimeout(() => { const al = $('#av-alloc'); if (al) al.scrollIntoView({ block: 'start', behavior: 'smooth' }); else window.scrollTo(0, back.y); }, 400); };
    }, 120);
  }
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-adj-go],[data-al-go]')) { e.preventDefault(); if (e.target.matches('[data-al-go]')) alGo(); else adjGo(); } });
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-diff]')) { e.preventDefault(); openDiffPop(e.target); } });
  /** 부서 현황 카드 줄 끝: 조정대상(세입 − 세출). 누르면 아래 계산식으로 */
  const stat = (v, l) => '<div class="rq-stat"><b>' + v + '</b><span>' + l + '</span></div>';

  // 세부항목·산출내역: 긴 글은 칸 안에서 줄을 바꿔 다 보여요
  const AUTO_GROW = window.CSS && CSS.supports && CSS.supports('field-sizing', 'content');
  function grow(el) { if (AUTO_GROW || !el) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  function growAll(grid) { if (!AUTO_GROW) $$('textarea', grid).forEach(grow); }

  /* ---------------- 되돌리기·다시 실행 (행 단위) ---------------- */
  const H = { undo: [], redo: [] };
  // 되돌리기 기록은 이 컴퓨터에 남겨 둬요(화면을 나갔다 와도, 새로 고쳐도 되돌릴 수 있게). 사람·학년도마다 따로
  const histKey = () => SITE.k('req-hist-') + st.year + '-' + ((st.user && st.user.email) || '');
  function saveHist() { const keep = (a) => a.slice(-60); try { localStorage.setItem(histKey(), JSON.stringify({ undo: keep(H.undo), redo: keep(H.redo) })); } catch (e) { try { localStorage.setItem(histKey(), JSON.stringify({ undo: H.undo.slice(-10), redo: [] })); } catch (e2) { /* 자리가 없으면 이번 화면에서만 */ } } }
  function loadHist() { let o = null; try { o = JSON.parse(localStorage.getItem(histKey())); } catch (e) { o = null; } H.undo = (o && Array.isArray(o.undo)) ? o.undo : []; H.redo = (o && Array.isArray(o.redo)) ? o.redo : []; histButtons(); }
  function pushHist(op) { op.at = Date.now(); H.undo.push(op); if (H.undo.length > 100) H.undo.shift(); H.redo = []; histButtons(); saveHist(); logOp(op.label, op.rows, 'do'); }
  /* ---------------- 수정 이력(서버에 쌓기만, 아무도 못 지움) ---------------- */
  const LOG_SKIP = new Set(['order', 'g', 'costAuto', 'costCheck', 'touched', 'updatedBy', 'updatedAt', 'srcId', 'delReqAt', 'adjNoteBy', 'adjNoteAt', 'adjBy', 'prevSet', 'allocX']);
  const short = (v) => (v == null ? null : typeof v === 'string' ? v.slice(0, 80) : typeof v === 'number' || typeof v === 'boolean' ? v : JSON.stringify(v).slice(0, 80));
  function logKind(list) {
    const has = (k) => list.some(([, b, a]) => a && k in a);
    if (list.some(([, b, a]) => a && a.deleted === false && b && b.deleted === true)) return /추가/.test(String(list.label || '')) ? 'new' : 'restore';
    if (list.some(([, , a]) => a && a.deleted === true)) return 'del';
    if (has('delReq')) return 'delreq';
    if (list.some(([, b, a]) => a && 'dept' in a && b && a.dept !== b.dept)) return 'move';
    if (has('alloc')) return 'alloc';
    if (list.every(([, , a]) => a && Object.keys(a).every((k) => k === 'owner'))) return 'owner';
    if (has('adjNote')) return 'note';
    return 'edit';
  }
  /** 저장이 서버에 반영됐는지 잠깐 뒤 확인하고(거절된 수정은 빼고) 이력을 한 건 남겨요 */
  function logOp(label, list, how) {
    if (!st.user || !store.addLog || !list || !list.length) return;
    const lst = list.slice(0, 300); lst.label = label;
    setTimeout(() => {
      const same = (x, y) => JSON.stringify(x == null || x === '' ? null : x) === JSON.stringify(y == null || y === '' ? null : y);
      const rows = [];
      lst.forEach(([id, b, a]) => {
        const want = how === 'undo' ? b : a; const was = how === 'undo' ? a : b; const cur = st.rows.find((x) => x.id === id); if (!cur || !want) return;
        if (Object.keys(want).some((k) => !LOG_SKIP.has(k) && !same(cur[k], want[k]))) return; // 반영 안 된 줄
        const ch = Object.keys(want).filter((k) => !LOG_SKIP.has(k) && !same((was || {})[k], want[k])).map((k) => ({ k, b: short((was || {})[k]), a: short(want[k]) })); // 파이어베이스는 배열 안 배열을 못 받아요
        if (!ch.length) return;
        rows.push({ id, dept: cur.dept || '', s: short(cur.s || ''), item: short(cur.item || ''), basis: short(cur.basis || ''), a: amt(cur), ch });
      });
      if (!rows.length) return;
      const kind = how === 'do' ? logKind(lst) : 'undo';
      store.addLog(st.year, { name: askName(), label: (how === 'undo' ? '되돌리기: ' : how === 'redo' ? '다시 실행: ' : '') + String(label || '').slice(0, 60), kind, how, ids: rows.map((r) => r.id), depts: [...new Set(rows.map((r) => r.dept))], rows }).catch((e) => { console.error(e); if (st.logWarned) return; st.logWarned = true; toast('금액은 저장됐는데 변경 이력이 남지 않았어요. ' + (st.admin ? '관리 › 연결 설정에서 규칙을 확인해 주세요.' : '행정실에 알려 주세요.')); });
    }, 2500);
  }
  const LOG_KIND = { new: '새 줄', edit: '고침', del: '지움', restore: '되살림', delreq: '빼 주세요', move: '부서·사업 옮김', owner: '담당자', alloc: '통합교부 연결', note: '의견', undo: '되돌리기' };
  const LOG_FIELD = { price: '단가', qty: '수량', qtyU: '수량 단위', cnt: '횟수', cntU: '횟수 단위', item: '세부항목', basis: '산출내역', s: '세부사업', cost: '원가통계비목', owner: '담당자', dept: '부서', deleted: '지움', delReq: '빼 주세요', alloc: '통합교부', adjNote: '의견', prev: '작년', sub: '구분' };
  function logVal(k, v) {
    if (v == null || v === '') return k === 'owner' ? '없음' : '빈 칸';
    if (k === 'owner') return personName(v) || v; if (k === 'dept') return deptName(v);
    if (k === 'deleted') return v ? '지움' : '살아 있음'; if (k === 'delReq') return v ? '요청(' + v + ')' : '취소';
    if (['price', 'qty', 'cnt', 'prev'].includes(k) && !isNaN(+v)) return fmt(+v);
    return String(v);
  }
  const logCh = (ch) => ch.map((c) => [c.k, c.b, c.a]).map(([k, b, a]) => (k === 'deleted' ? (a ? '줄 지움' : '줄 되살림') : k === 'delReq' ? (a ? '빼 달라고 함' : '빼 주세요 취소') : '<b>' + esc(LOG_FIELD[k] || k) + '</b> ' + esc(logVal(k, b)) + ' → ' + esc(logVal(k, a)))).join(', ');
  const logWhen = (v) => { const t = new Date(v); return isNaN(t) ? '' : t.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  async function openRowHist(btn, id) {
    closeCatPop();
    const pop = document.createElement('div'); pop.id = 'cat-pop'; pop.className = 'cat-pop hist-pop'; pop.innerHTML = '<p class="muted small">이력을 불러오는 중…</p>';
    document.body.appendChild(pop);
    const place = () => { placePop(pop, btn, 'right'); };
    place(); setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
    let L = []; try { L = await store.rowLog(st.year, id); } catch (e) { pop.innerHTML = '<p class="muted small">이력을 읽지 못했어요. 보안 규칙을 새로 붙였는지 확인해 주세요.</p>'; place(); return; }
    const r0 = st.rows.find((x) => x.id === id) || {};
    pop.innerHTML = '<p><b>이 줄 수정 이력</b> <span class="muted small">' + esc(r0.item || r0.s || '') + '</span></p>' + (L.length ? L.map((x) => { const rr = (x.rows || []).find((q) => q.id === id) || { ch: [] }; return '<div class="hl"><span class="hl-t">' + esc(logWhen(x.at)) + ' · ' + esc(x.name || personName(x.by) || x.by || '') + '</span><span class="hl-c">' + (x.how !== 'do' ? '<em>' + esc(LOG_KIND[x.kind] || '') + '</em> ' : '') + logCh(rr.ch || []) + '</span></div>'; }).join('') : '<p class="muted small">아직 기록이 없어요. 기록은 12월 14일 오후부터 쌓여요.</p>');
    place();
  }
  /* 행정실 '변경 이력' 화면 */
  let logUnsub = null; let logList = []; const logF = { dept: '', who: '', kind: '' };
  function renderLog() {
    const L = logList.filter((x) => (!logF.dept || (x.depts || []).includes(logF.dept)) && (!logF.who || x.by === logF.who) && (!logF.kind || x.kind === logF.kind));
    const whos = [...new Map(logList.map((x) => [x.by, x.name || personName(x.by) || x.by])).entries()];
    const sel = (k, opts, all) => '<select data-lf="' + k + '"><option value="">' + all + '</option>' + opts.map(([v, t]) => '<option value="' + esc(v) + '"' + (logF[k] === v ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
    $('#log-filters').innerHTML = sel('dept', expDepts().map((d) => [d.id, d.name]), '모든 부서') + sel('who', whos, '모든 사람') + sel('kind', Object.entries(LOG_KIND), '모든 종류') + '<span class="muted small">' + L.length + '건' + (logList.length >= 500 ? ' (최근 500건)' : '') + '</span>';
    $('#log-list').innerHTML = L.length ? L.map((x) => { const rs = x.rows || []; return '<div class="lg-it"><div class="lg-h"><span class="lg-t">' + esc(logWhen(x.at)) + '</span><b>' + esc(x.name || personName(x.by) || x.by || '') + '</b><span class="chip sm lg-' + esc(x.kind || '') + '">' + esc(LOG_KIND[x.kind] || x.kind || '') + '</span><span class="muted small">' + esc(x.label || '') + (rs.length > 1 ? ' · ' + rs.length + '줄' : '') + '</span></div>' +
      rs.slice(0, 4).map((r) => '<div class="lg-r"><span class="lg-w">' + esc(deptName(r.dept)) + ' › ' + esc(r.s || '') + ' › ' + esc(r.item || '') + '</span><span>' + logCh(r.ch || []) + '</span></div>').join('') + (rs.length > 4 ? '<div class="lg-r muted small">외 ' + (rs.length - 4) + '줄</div>' : '') + '</div>'; }).join('') : '<p class="muted small">아직 기록이 없어요. 기록은 12월 14일 오후부터 쌓여요.</p>';
  }
  function openLog() {
    if (!st.admin) return; const m = $('#log-modal');
    if (!m.dataset.bound) {
      m.dataset.bound = '1';
      $('#log-close').onclick = () => { m.hidden = true; if (logUnsub) { logUnsub(); logUnsub = null; } };
      m.addEventListener('change', (e) => { const f = e.target.closest('[data-lf]'); if (f) { logF[f.dataset.lf] = f.value; renderLog(); } });
    }
    m.hidden = false; $('#log-list').innerHTML = '<p class="muted small">불러오는 중…</p>';
    if (!logUnsub) logUnsub = store.watchLog(st.year, (L) => { logList = L; renderLog(); }, () => { $('#log-list').innerHTML = '<p class="muted small">이력을 읽지 못했어요. 보안 규칙을 새로 붙였는지 확인해 주세요.</p>'; }, 500);
  }
  // 편성 도우미 안에서는 요구서가 길게 늘어나 있어요. 창(휴지통·변경 이력 등)이 열리면 바깥에 알려 화면 전체로 띄워요(안 그러면 페이지 한참 아래에 떠요)
  (function watchModals() {
    const ms = Array.from(document.querySelectorAll('[id$="-modal"]')); if (!ms.length || !window.MutationObserver) return; let was = null;
    const sync = () => { const open = ms.some((m) => !m.hidden) || document.body.classList.contains('rq-sheet'); if (open !== was) { was = open; tellParent({ rq: 'modal', open }); } };
    const ob = new MutationObserver(sync); ms.forEach((m) => ob.observe(m, { attributes: true, attributeFilter: ['hidden'] }));
  })();
  function histButtons() { const u = $('#dv-undo'); const r = $('#dv-redo'); if (!u) return; u.disabled = !H.undo.length; r.disabled = !H.redo.length; }
  async function travel(from, to, dir) {
    flushAll();
    const op = from.pop(); if (!op) { toast(dir === 'undo' ? '더 되돌릴 내용이 없어요.' : '다시 실행할 내용이 없어요.'); return; }
    try {
      // 그 사이 다른 사람이 같은 칸을 고친 줄은 건너뛰어요(남이 고친 값을 지우지 않게)
      const same = (x, y) => JSON.stringify(x == null || x === '' ? null : x) === JSON.stringify(y == null || y === '' ? null : y);
      let skip = 0; const go2 = [];
      for (const [id, before, after] of op.rows) { const cur = st.rows.find((x) => x.id === id); const want = dir === 'undo' ? after : before; if (cur && Object.keys(want).some((k) => !same(cur[k], want[k]))) { skip++; continue; } go2.push([id, dir === 'undo' ? before : after]); }
      if (go2.length) { await store.updateRows(st.year, go2); const keep = new Set(go2.map((g) => g[0])); logOp(op.label, op.rows.filter((x) => keep.has(x[0])), dir); }
      to.push(op); histButtons(); saveHist(); toast((dir === 'undo' ? '되돌렸어요: ' : '다시 실행했어요: ') + op.label + (skip ? ' · 그 사이 다른 사람이 고친 ' + skip + '줄은 그대로 뒀어요' : ''));
    } catch (e) { from.push(op); histButtons(); saveHist(); fail(e); }
  }
  const undoOp = () => travel(H.undo, H.redo, 'undo');
  const redoOp = () => travel(H.redo, H.undo, 'redo');
  const pick = (r, keys) => { const o = {}; keys.forEach((k) => (o[k] = r[k] == null ? null : r[k])); return o; };

  // 입력 → 화면 즉시 반영, 0.6초 뒤 저장
  const timers = {};
  /** 식 계산 결과: 단가는 원 단위로 내려요(천 원 미만은 금액에서 올리므로 목표 금액에 맞아요), 수량·횟수는 소수 둘째 자리까지 */
  function calcFix(k, n) { return k === 'price' ? Math.floor(n + 1e-9) : Math.round(n * 100) / 100; }
  function calcPreview(tr, t) { const r = st.rows.find((x) => x.id === tr.dataset.id); if (!r) return; const m = Object.assign({}, merged(r), { [t.dataset.k]: calcFix(t.dataset.k, C.calc(t.value)) }); const a = amt(m); $('.c-amt', tr).innerHTML = amtCell(m, a) + '<small class="calc-hint">= ' + fmt(m[t.dataset.k]) + '</small>'; }
  /** 요구금액 칸을 눌러 맞출 금액을 적으면, 수량·횟수는 그대로 두고 단가를 거꾸로 계산해 넣어요 */
  function openTarget(tr) {
    const id = tr.dataset.id; const r = st.rows.find((x) => x.id === id); if (!r) return;
    const pi = $('input[data-k="price"]', tr); if (!pi || pi.disabled) return;
    const m = merged(r); const q = C.num(m.qty) || 1; const c = C.num(m.cnt) || 1; const td = $('.c-amt', tr);
    td.innerHTML = '<input class="num tgt" inputmode="decimal" placeholder="맞출 금액" value="' + (amt(m) ? fmt(amt(m)) : '') + '" title="금액을 적고 Enter: 수량 ' + fmt(q) + ' × 횟수 ' + fmt(c) + '로 나눠 단가를 넣어요. 식도 돼요(예: 6410000-500000)">';
    const inp = $('input', td); inp.focus(); inp.select(); let done = false;
    const onBlur = () => finish(true);
    const finish = (ok) => {
      if (done) return; done = true; inp.removeEventListener('blur', onBlur); if (document.activeElement === inp) inp.blur();
      const v = C.calc(inp.value); const want = v != null ? v : C.num(inp.value);
      if (ok && want != null && want > 0 && want !== amt(m)) {
        const price = Math.floor(want / (q * c) + 1e-9);
        if (!(C.num(m.qty) > 0)) edit(id, 'qty', '1'); if (!(C.num(m.cnt) > 0)) edit(id, 'cnt', '1');
        edit(id, 'price', String(price)); pi.value = fmt(price); flush(id);
        const got = amt(Object.assign({}, m, { price, qty: q, cnt: c }));
        toast(fmt(want) + '원 ÷ ' + fmt(q * c) + ' = 단가 ' + fmt(price) + '원' + (got === want ? '으로 맞췄어요.' : '. 끝수 때문에 금액은 ' + fmt(got) + '원이에요.'));
      } else { td.innerHTML = amtCell(m, amt(m)); }
    };
    inp.addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('blur', onBlur);
  }
  function edit(id, k, v) {
    st.pending[id] = st.pending[id] || {};
    st.pending[id][k] = v;
    const r = st.rows.find((x) => x.id === id); if (!r) return;
    const m = merged(r);
    const tr = $('#dv-grid tr[data-id="' + id + '"]');
    if (tr) { const a = amt(m); $('.c-amt', tr).innerHTML = amtCell(m, a); $('.c-prev', tr).innerHTML = prevCell(m, a); tipFor(tr); }
    clearTimeout(timers[id]); timers[id] = setTimeout(() => lazyFlush(id), 600);
    saving(true);
  }
  /** 세부항목 이름을 치는 동안에는 저장하지 않아요: 이름이 반쯤 저장되면 묶음이 갈라지고 화면이 다시 그려져 한글이 낱자로 깨져요. 칸을 떠날 때(change) 저장해요 */
  function lazyFlush(id) {
    const a = document.activeElement; const tr = a && a.closest ? a.closest('#dv-grid tr[data-id]') : null;
    const typing = tr && tr.dataset.id === id && (st.composing || (a.dataset && a.dataset.k === 'item' && st.pending[id] && 'item' in st.pending[id]));
    if (typing) { clearTimeout(timers[id]); timers[id] = setTimeout(() => lazyFlush(id), 600); return; }
    flush(id);
  }
  function flush(id) {
    const p = st.pending[id]; if (!p) return;
    const r = st.rows.find((x) => x.id === id); if (!r) return;
    const patch = Object.assign({}, p);
    ['price', 'qty', 'cnt'].forEach((k) => { if (k in patch) patch[k] = C.num(patch[k]); });
    const m = Object.assign({}, r, patch);
    if ('basis' in p && costRule(m) && costRule(m) !== r.cost) { patch.cost = costRule(m); patch.costCheck = false; patch.costWhy = '산출내역 규칙'; patch.costAuto = true; } // 규칙은 손으로 고른 비목보다 먼저
    else if (('s' in p || 'item' in p || 'basis' in p) && r.costAuto !== false) {
      const sg = suggest(m);
      patch.cost = sg.cost; patch.costCheck = sg.check; patch.costWhy = sg.why; patch.costAuto = true;
    }
    if (r.need && ('price' in p || 'qty' in p || 'cnt' in p) && !C.problems(m).length) patch.need = false;
    if ((st.mid || (st.admin && r.dept !== REV && statusOf(r.dept) !== 'draft')) && ('price' in p || 'qty' in p || 'cnt' in p) && amt(m) !== amt(r)) {
      const from = r.adjBy ? +r.adjFrom || 0 : amt(r);
      if (amt(m) === from) { patch.adjBy = ''; patch.adjFrom = null; } else { patch.adjBy = (st.allow && st.allow.name) || (st.mid ? '교감선생님' : '행정실'); patch.adjFrom = from; }
    }
    patch.touched = true;
    delete st.pending[id];
    const keys = Object.keys(patch).filter((k) => k !== 'touched');
    // 묶음 첫 줄의 세부항목 이름을 고치면 같은 묶음 줄도 함께 바꿔요(화면에는 이름이 한 번만 보이니까)
    const sib = [];
    if ('item' in p && String(p.item || '').trim() && st.view === r.dept && r.dept !== REV && !st.mine && C.key(p.item) !== C.key(r.item) && C.key(r.item) !== '') {
      const bx = boxesOf(deptRows(r.dept)).find((b) => b.rows.some((x) => x.id === id));
      const g = bx ? bx.rows.filter((x) => C.key(x.item) === C.key(r.item)) : [];
      if (g.length > 1 && g[0].id === id) g.slice(1).forEach((x) => { if (!(st.pending[x.id] && 'item' in st.pending[x.id])) sib.push([x.id, { item: x.item }, { item: p.item }]); });
    }
    if (keys.length) pushHist({ label: sib.length ? '세부항목 이름 바꿈(' + (sib.length + 1) + '줄)' : '입력 고침', rows: [[id, pick(r, keys), pick(Object.assign({}, r, patch), keys)]].concat(sib) });
    if (sib.length) store.updateRows(st.year, sib.map(([x, , a]) => [x, a])).catch(fail);
    return store.updateRow(st.year, id, patch).then(() => { saving(false); return true; }, (e) => { st.pending[id] = Object.assign(p, st.pending[id] || {}); fail(e); return false; });
  }
  function flushAll() { return Promise.all(Object.keys(st.pending).map((id) => { clearTimeout(timers[id]); return flush(id); })); }
  /** [저장] 단추: 치는 중인 칸까지 바로 저장하고 결과를 알려요 */
  async function saveNow() {
    const a = document.activeElement; if (a && a.closest && a.closest('#dv-grid') && a.blur) a.blur();
    const n = Object.keys(st.pending).length; saving(true);
    const ok = (await flushAll()).every((x) => x !== false); if (ok) { saving(false); toast(n ? '저장했어요.' : '모두 저장되어 있어요.'); } else toast('저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.');
  }

  /** 줄 추가. boxKey: 넣을 세부사업 박스(없으면 마지막 박스), afterId: 이 줄 바로 아래에 */
  async function addRows(list, focusK, boxKey, afterId) {
    const id = st.view; if (!editable(id)) return [];
    const boxes = deptBoxes(id);
    let b = boxKey != null ? boxes.find((x) => x.key === boxKey) : null;
    if (!b && boxKey == null) b = boxes.filter((x) => x.key !== '').slice(-1)[0] || boxes.slice(-1)[0];
    const flat = boxes.flatMap((x) => x.rows);
    let lo; let hi;
    if (b && b.rows.length) {
      const at = afterId ? b.rows.findIndex((r) => r.id === afterId) : b.rows.length - 1;
      const last = b.rows[at < 0 ? b.rows.length - 1 : at];
      lo = last.order || 0; const nx = flat[flat.indexOf(last) + 1]; hi = nx ? nx.order || 0 : null;
      if (hi != null && !(hi > lo)) hi = null;
    } else { lo = Math.max(0, ...flat.map((r) => r.order || 0)); hi = null; }
    // 새 줄 담당자: 바로 위 줄(같은 세부항목이면 그 사람)을 먼저, 없으면 박스에서 많이 맡은 사람
    const aft = afterId ? st.rows.find((r) => r.id === afterId) : null; const nearOwner = (aft && aft.owner) || '';
    const n = (list || [{}]).length;
    const ordAt = (k) => (hi != null ? lo + ((hi - lo) * (k + 1)) / (n + 1) : lo + 1024 * (k + 1));
    const bf = b ? boxFields(b) : { s: '', g: null };
    const base = Object.assign({ dept: id, item: '', basis: '', price: null, qty: null, qtyU: '명', cnt: 1, cntU: '회', cost: '', costAuto: true, prev: 0, deleted: false, owner: nearOwner || defaultOwner(id, b) }, bf);
    const rows = (list || [{}]).map((o, k) => { const r = Object.assign({}, base, o, { order: ordAt(k) }); if (r.s || r.item || r.basis) { const sg = suggest(r); if (r.costAuto !== false && !o.cost) Object.assign(r, { cost: sg.cost, costCheck: sg.check, costWhy: sg.why }); } return r; });
    try { const ids = await store.addRows(st.year, rows); pushHist({ label: '줄 추가', rows: ids.map((x) => [x, { deleted: true }, { deleted: false }]) }); if (focusK !== false) st.wantFocus = { id: ids[0], k: focusK || 'item' }; renderView(); saving(false); return ids; } catch (e) { fail(e); return []; }
  }
  /** 세부사업 박스 만들기: 빈 줄 하나와 함께, 이름 칸에 바로 커서 */
  async function addBox() {
    const id = st.view; if (!editable(id)) return;
    const flat = orderedRows(id); const unk = deptBoxes(id).find((b) => b.key === '');
    const real = flat.filter((r) => boxKey(r) !== '');
    const lo = real.length ? Math.max(...real.map((r) => r.order || 0)) : 0;
    const hiRow = unk && unk.rows.length ? Math.min(...unk.rows.map((r) => r.order || 0)) : null;
    const key = newBoxKey();
    const order = hiRow != null && hiRow > lo ? (lo + hiRow) / 2 : lo + 1024;
    const r = { dept: id, g: key, owner: defaultOwner(id, null), s: '', item: '', basis: '', price: null, qty: null, qtyU: '명', cnt: 1, cntU: '회', cost: '', costAuto: true, prev: 0, deleted: false, order };
    try { const ids = await store.addRows(st.year, [r]); pushHist({ label: '세부사업 추가', rows: ids.map((x) => [x, { deleted: true }, { deleted: false }]) }); st.fold.delete(key); st.wantFocus = { box: key }; renderView(); saving(false); } catch (e) { fail(e); }
  }

  /** 의견 처리됨: 의견을 남긴 뒤 그 줄이 다시 고쳐졌으면(15초 넘게 뒤) */
  const noteDone = (r) => { const u = +new Date(r.updatedAt || 0); return !!(r.adjNote && r.adjNoteAt && ((u && u - +r.adjNoteAt > 15000) || noteReplies(r).length)); };
  /** 의견 = 부서 대화방 글 하나: 의견 글(kind note)과 그 답(kind reply)은 rowId로 그 줄에 이어져요 */
  const chatOf = (d) => (st.chatAll && st.chatAll[d]) || (chatId() === d ? st.chat : []) || [];
  const noteReplies = (r) => chatOf(r.dept).filter((m) => m.rowId === r.id && m.kind === 'reply' && (!r.adjNoteAt || +new Date(m.at || Date.now()) >= +r.adjNoteAt - 1000));
  const whenS = (t) => (t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  /** 대화방에 답이 오면 표의 💬 색만 바로 바꿔요(주황 → 회색) */
  function refreshBubs() {
    $$('.note-bub:not(.add)').forEach((b) => { const tr = b.closest('tr[data-id]'); const r = tr && st.rows.find((x) => x.id === tr.dataset.id); if (!r) return;
      const d = noteDone(r); b.classList.toggle('done', d); b.title = (d ? '처리된 의견' : '아직 답이 없는 의견') + ' · 눌러서 보기'; });
  }
  function sendNoteChat(r, text, kind, replyTo) {
    const ex = { rowId: r.id, kind: kind }; if (replyTo) ex.replyTo = replyTo;
    return store.sendChat(st.year, r.dept, text, myName() || (st.mid ? '교감선생님' : '행정실'), ex);
  }
  /** 담당자 옆 작은 말풍선: 답 없는 의견 주황, 처리된 의견 회색 */
  const noteBub = (r) => (r.adjNote ? '<button type="button" class="note-bub' + (noteDone(r) ? ' done' : '') + '" data-act="note-see" title="' + (noteDone(r) ? '처리된 의견' : '아직 답이 없는 의견') + ' · 눌러서 보기">💬</button>'
    : r.dept !== REV && (st.admin || midCan(r.dept)) ? '<button type="button" class="note-bub add" data-act="note-see" title="이 줄에 의견 남기기 (선생님 화면에 보여요)">💬</button>' : '');
  /** 의견 팝업 하나: 열면 읽기(전체 줄바꿈), '고치기'를 누르면 여러 줄 입력, 의견 없는 줄은 바로 빈 입력 */
  function openNote(btn, id, edit) {
    const r0 = st.rows.find((x) => x.id === id); if (!r0) return;
    const can = r0.dept !== REV && (st.admin || midCan(r0.dept));
    let pop = $('#note-pop'); if (pop) pop.remove();
    pop = document.createElement('div'); pop.id = 'note-pop'; pop.className = 'note-pop see'; pop.setAttribute('role', 'dialog');
    document.body.appendChild(pop);
    const when = whenS(r0.adjNoteAt ? +r0.adjNoteAt : 0);
    const close = () => { pop.remove(); document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', key, true); };
    pop._close = close; pop._dept = r0.dept;
    // 대화방을 아직 안 보고 있는 부서(관리자 등)도 답을 보이게
    if (!(st.chatAll && st.chatAll[r0.dept]) && chatId() !== r0.dept && !chatUnsubs['n:' + r0.dept]) chatUnsubs['n:' + r0.dept] = store.watchChat(st.year, r0.dept, (msgs) => { st.chatAll[r0.dept] = msgs; const np = $('#note-pop'); if (np && np._refresh) np._refresh(); }, () => {});
    const out = (e) => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const save = (t) => {
      t = String(t || '').trim(); close();
      if (t === (r0.adjNote || '')) return;
      const after = t ? { adjNote: t, adjNoteBy: (st.allow && st.allow.name) || (st.mid ? '교감선생님' : '행정실'), adjNoteAt: Date.now() } : { adjNote: '', adjNoteBy: '', adjNoteAt: null };
      pushHist({ label: t ? '의견 남김' : '의견 지움', rows: [[id, { adjNote: r0.adjNote || '', adjNoteBy: r0.adjNoteBy || '', adjNoteAt: r0.adjNoteAt || null }, after]] });
      store.updateRow(st.year, id, after).then(() => { saving(false); toast(t ? '의견을 남겼어요. 부서 대화방에도 올라가요.' : '의견을 지웠어요.', { label: '되돌리기', fn: undoOp }); if (t) sendNoteChat(r0, t, 'note').catch(() => {}); }, fail);
    };
    const reply = (t) => { t = String(t || '').trim(); if (!t) return; const n = (chatOf(r0.dept).filter((m) => m.rowId === id && m.kind === 'note').slice(-1)[0] || {}).id;
      sendNoteChat(r0, t, 'reply', n).then(() => toast('답을 남겼어요. 부서 대화방에도 올라가요.'), fail); };
    const repHtml = () => noteReplies(r0).map((m) => '<div class="nv-msg"><div class="nv-meta">' + esc(m.name || m.by || '') + (m.at ? ' · ' + whenS(m.at) : '') + '</div><p class="nv-t">' + esc(m.text) + '</p></div>').join('');
    const canReply = r0.dept !== REV && (st.admin || myDepts().includes(r0.dept));
    const view = () => {
      const keep = $('.nv-in textarea', pop); const draft = keep ? keep.value : ''; const had = keep && document.activeElement === keep;
      pop.classList.add('nv');
      pop.innerHTML = '<div class="nv-top"><span class="nv-meta">' + esc(r0.adjNoteBy || '') + (when ? ' · ' + when : '') + '</span><span class="nv-chip' + (noteDone(r0) ? ' done' : '') + '">' + (noteDone(r0) ? '처리됨' : '답 기다림') + '</span></div>' +
        '<div class="nv-body"><p class="nv-t">' + esc(r0.adjNote) + '</p>' + (can ? '<button type="button" class="nv-more" data-np="menu" title="의견 수정·지우기" aria-haspopup="menu">⋯</button>' : '') +
        (can ? '<div class="nv-menu" hidden role="menu"><button type="button" data-np="ed" role="menuitem">의견 수정</button><button type="button" data-np="del" role="menuitem" class="nv-del">지우기</button></div>' : '') + '</div>' +
        '<div class="nv-thread">' + repHtml() + '</div>' +
        (canReply ? '<div class="nv-in"><textarea rows="1" maxlength="1000" placeholder="답 쓰기 · Enter로 보내기"></textarea></div>' : '');
      const ta = $('.nv-in textarea', pop); if (ta) { ta.value = draft; autoGrow(ta); if (had) ta.focus(); ta.addEventListener('input', () => placePop(pop, btn, 'left')); ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); reply(ta.value); ta.value = ''; autoGrow(ta); } }); }
      placePop(pop, btn, 'left');
    };
    pop._refresh = () => { if (!pop.classList.contains('nv')) return; view(); };
    const editor = () => {
      pop.classList.remove('nv');
      pop.innerHTML = '<div class="ns-h"><b>' + (r0.adjNote ? '의견 고치기' : '의견 남기기') + '</b><small class="muted">담당자 옆 💬와 부서 대화방에 보여요</small></div>' +
        '<textarea rows="3" maxlength="300" placeholder="예) 작년 실적이 적어 30만 원으로 줄였어요"></textarea>' +
        '<div class="np-b"><small class="muted np-k">Ctrl+Enter 남기기</small><button class="btn" data-np="' + (r0.adjNote ? 'back' : 'no') + '">취소</button><button class="btn primary" data-np="ok">남기기</button></div>';
      const ta = $('textarea', pop); ta.value = r0.adjNote || ''; autoGrow(ta); placePop(pop, btn, 'left');
      ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); save(ta.value); } });
      ta.addEventListener('input', () => placePop(pop, btn, 'left'));
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); // 글 선택 없이 끝에 커서
    };
    pop.addEventListener('click', (e) => { const b = e.target.closest('[data-np]'); if (!b) return; const k = b.dataset.np;
      if (k === 'ed') editor(); else if (k === 'back') view(); else if (k === 'ok') save($('textarea', pop).value);
      else if (k === 'menu') { const m = $('.nv-menu', pop); m.hidden = !m.hidden; }
      else if (k === 'del') { if (confirm('이 의견을 지울까요?')) save(''); } else close(); });
    if (r0.adjNote && !edit) view(); else if (can) editor(); else { close(); return; }
    setTimeout(() => { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', key, true); });
  }
  const openNoteSee = (btn, id) => openNote(btn, id);
  const openNotePop = (btn, id) => openNote(btn, id, true);
  /** 작년 예산이 있는 줄은 선생님이 바로 지우지 않고 행정실에 '빼 주세요'를 보내요. 새로 넣은 줄은 통합교부에 이어져 있어도 바로 지워요(사용자 12-14) */
  const keepRow = (r) => (+r.prev || 0) > 0;
  const askName = () => (st.allow && st.allow.name) || (st.user && st.user.email) || '';
  function delRow(id) {
    const r = st.rows.find((x) => x.id === id); if (!r) return;
    if (!st.admin && r.delReq) { // 다시 누르면 요청 취소
      pushHist({ label: '빼 주세요 취소', rows: [[id, { delReq: r.delReq, delReqAt: r.delReqAt || null }, { delReq: null, delReqAt: null }]] });
      store.updateRow(st.year, id, { delReq: null, delReqAt: null }).then(() => toast('빼 달라는 요청을 거뒀어요.'), fail); return;
    }
    if (!st.admin && keepRow(r)) {
      const after = { delReq: askName(), delReqAt: new Date().toISOString() };
      pushHist({ label: '빼 주세요 요청', rows: [[id, { delReq: null, delReqAt: null }, after]] });
      store.updateRow(st.year, id, after).then(() => toast('작년 예산이 있던 줄이라 바로 지우지 않고 행정실에 "빼 주세요"를 보냈어요. 행정실이 확인하면 빠져요.'), fail); return;
    }
    const after = st.admin ? { deleted: true, delReq: null, delReqAt: null } : { deleted: true };
    pushHist({ label: '줄 지움', rows: [[id, st.admin ? { deleted: false, delReq: r.delReq || null, delReqAt: r.delReqAt || null } : { deleted: false }, after]] });
    store.updateRow(st.year, id, after).then(() => toast('줄을 지웠어요. 되돌리려면 ↶ 되돌리기(Ctrl+Z)', { label: '되돌리기', fn: undoOp }), fail);
  }

  // 엑셀 붙여넣기: 지금 칸부터 오른쪽·아래로 채운다
  function paste(e) {
    const t = e.clipboardData && e.clipboardData.getData('text/plain');
    if (!t || !/[\t\n]/.test(t.trim())) return;
    const input = e.target; const tr = input.closest('tr[data-id]'); if (!tr) return;
    e.preventDefault();
    const order = ['item', 'basis', 'price', 'qty', 'cnt'];
    let start = order.indexOf(input.dataset.k); if (start < 0) start = 0;
    const lines = t.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    const box = deptBoxes(st.view).find((b) => b.rows.some((r) => r.id === tr.dataset.id)) || { key: null, rows: [] };
    const rows = box.rows; const at = rows.findIndex((r) => r.id === tr.dataset.id);
    const toFields = (cells) => {
      const o = {};
      cells.forEach((c, j) => {
        const k = order[start + j]; if (!k) return; c = c.trim();
        if (k === 'qty' || k === 'cnt') { const m = c.replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*(.*)$/); if (m) { o[k] = +m[1]; if (m[2]) o[k === 'qty' ? 'qtyU' : 'cntU'] = m[2]; } }
        else if (k === 'price') o[k] = C.num(c);
        else o[k] = c;
      });
      return o;
    };
    const extra = [];
    lines.forEach((cells, i) => {
      const f = toFields(cells); const r = rows[at + i];
      if (r) Object.entries(f).forEach(([k, v]) => edit(r.id, k, v)); else extra.push(f);
    });
    Object.keys(st.pending).forEach((id) => { clearTimeout(timers[id]); flush(id); });
    if (extra.length) addRows(extra, false, box.key, rows[rows.length - 1] && rows[rows.length - 1].id);
    toast(lines.length + '줄을 붙여 넣었어요.');
  }

  async function toggleSubmit() {
    const id = chatId(); if (!id) return; const s = statusOf(id);
    if (!amHead(id)) { toast('부서 확정은 부서장만 할 수 있어요.'); return; }
    if ((await flushAll()).some((x) => x === false)) return; // 저장 못 한 칸이 있으면 확정하지 않아요
    if (s === 'draft') {
      const rows = deptRows(id);
      if (!rows.length) { toast('요구 내역이 없어요.'); return; }
      const bad = rows.filter((r) => !r.s || !r.item || !r.cost || C.problems(r).length);
      if (bad.length) { bad.forEach((r) => (r.touched = true)); renderView(); toast('빈 칸이 있는 줄이 ' + bad.length + '개 있어요. 빨갛게 표시된 칸을 채워 주세요.'); return; }
      const notDone = rows.filter((r) => !r.done).length;
      if (notDone && !confirm('아직 완료 전인 줄이 ' + notDone + '개 있어요.\n그래도 부서 확정할까요? (확정하면 부서 줄이 모두 잠겨요)')) return;
      const noOwn = rows.filter((r) => !ownKey(r)).length;
      if (noOwn && !confirm('담당자가 없는 줄이 ' + noOwn + '개 있어요. 담당자는 나중에 에듀파인 권한을 줄 때 써요.\n그래도 부서 확정할까요? (취소하면 돌아가서 채울 수 있어요)')) return;
      // 처음 확정할 때 줄 전체를 '처음 요구액'으로 한 벌 남겨요(다시 확정해도 처음 것을 지켜요)
      const mk = !ReqFirst.has(st.status[id]); const d = { state: 'submitted' }; if (mk) d.first = firstPack(rows, '부서 확정');
      await store.setStatus(st.year, id, d).then(() => toast('부서 확정했어요.', { label: WD.act.undo, fn: () => store.setStatus(st.year, id, Object.assign({ state: 'draft' }, mk ? { first: null } : {})).catch(fail) }), fail);
    } else if (s === 'submitted' || st.admin) {
      await store.setStatus(st.year, id, { state: 'draft' }).then(() => toast('확정을 풀었어요. 다시 고칠 수 있어요.'), fail);
    }
  }

  /* ---------------- 대화방 ---------------- */
  let chatUnsub = null; const chatUnsubs = {};
  const seenKey = (d) => SITE.k('req-seen-') + st.year + '-' + d;
  // 전체 보기·내 담당에서는 대화방·인쇄·제출이 '내 부서'(여럿이면 고른 부서)를 향해요
  const multiView = () => st.view === ALLR || st.view === ME;
  function chatId() {
    if (!multiView()) return st.view;
    const ms = myDepts().filter((d) => d !== REV); if (!ms.includes(st.chatDept)) st.chatDept = ms[0] || '';
    return st.chatDept;
  }
  function watchChat() {
    if (chatUnsub) { chatUnsub(); chatUnsub = null; }
    const id = chatId(); renderChatDept(); if (!id || id === 'all' || id === 'admin' || id === 'me' || id === MID) return;
    chatUnsub = store.watchChat(st.year, id, (msgs) => { st.chat = msgs; renderChat(); refreshBubs(); }, fail);
  }
  function watchUnread() {
    Object.values(chatUnsubs).forEach((f) => f());
    myDepts().forEach((d) => {
      chatUnsubs[d] = store.watchChat(st.year, d, (msgs) => {
        st.chatAll[d] = msgs; const np = $('#note-pop'); if (np && np._dept === d && np._refresh) np._refresh(); refreshBubs();
        const seen = localStorage.getItem(seenKey(d)) || '';
        st.unread[d] = chatId() === d && chatOpen() ? 0 : msgs.filter((m) => String(m.at) > seen && m.by !== st.user.email).length;
        renderTabs(); renderChatBadge(); tellUnread();
        if (st.view === 'all' || document.body.classList.contains('rq-sheet')) renderAll();
      }, () => {});
    });
  }
  function renderChat() {
    if (M) { renderM(); return; }
    const box = $('#dv-msgs'); const me = st.user.email;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.innerHTML = st.chat.length ? st.chat.map((m) => {
      const t = m.at ? new Date(m.at) : null;
      return '<div class="msg' + (m.by === me ? ' me' : '') + (m.rowId ? ' m-note' : '') + '"><span class="who">' + esc(m.name || m.by) + (t ? ' · ' + t.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '') + '</span>' + chatRowTag(m) + '<p>' + esc(m.text) + '</p>' +
        (m.kind === 'note' && st.rows.some((r) => r.id === m.rowId) ? '<button type="button" class="m-rep" data-chat-rep="' + esc(m.id) + '">답하기</button>' : '') + '</div>';
    }).join('') : '<p class="muted small rq-chat-empty">부서원끼리 의견을 나누는 곳이에요. 어떤 사업에 얼마를 쓸지 먼저 맞춰 보세요.</p>';
    if (atBottom || !box.dataset.init) { box.scrollTop = box.scrollHeight; box.dataset.init = 1; }
    const last = st.chat.slice(-1)[0];
    if (last && chatOpen()) { localStorage.setItem(seenKey(chatId()), String(last.at)); st.unread[chatId()] = 0; }
    renderChatBadge(); tellUnread(); renderTabs();
  }
  const chatOpen = () => $('.rq-body').classList.contains('chat-open');
  // 편성 도우미의 '예산요구서' 메뉴에도 안 읽은 대화 수를 보여 줘요
  function tellUnread() { tellParent({ rq: 'unread', n: Object.values(st.unread).reduce((a, n) => a + (n || 0), 0) }); }
  function renderChatBadge() { const n = st.unread[chatId()] || 0; const b = $('#dv-chat-badge'); b.hidden = !n || chatOpen(); b.textContent = n; }
  /** 의견에서 온 글: 그 줄 이름(누르면 그 줄로) */
  function chatRowTag(m) {
    if (!m.rowId) return ''; const r = st.rows.find((x) => x.id === m.rowId);
    const nm = r ? [r.item, r.basis].filter(Boolean).join(' › ') : '지워진 줄';
    return '<button type="button" class="m-row-go" data-chat-row="' + esc(m.rowId) + '"' + (r ? '' : ' disabled') + '>' + (m.kind === 'reply' ? '↳ 의견에 답 · ' : '💬 의견 · ') + esc(nm) + '</button>';
  }
  function renderChatReply() {
    const el = $('#dv-reply'); if (!el) return; const m = st.chatReply;
    el.hidden = !m; if (m) el.innerHTML = '<span>↳ 의견에 답하는 중: ' + esc(String(m.text).slice(0, 40)) + '</span><button type="button" class="icon" data-chat-rep-x title="답 취소">×</button>';
  }
  function sendChat() {
    const ta = $('#dv-text'); const t = ta.value.trim(); if (!t) return;
    ta.value = ''; const rp = st.chatReply; st.chatReply = null; renderChatReply();
    const ex = rp ? { rowId: rp.rowId, kind: 'reply', replyTo: rp.id } : null;
    store.sendChat(st.year, chatId(), t, (st.allow && st.allow.name) || st.user.name || '', ex).catch((e) => { ta.value = t; fail(e); });
  }
  /** 대화방 제목: 전체 보기에서 부서가 여럿이면 고르는 칸 */
  function renderChatDept() {
    const el = $('#dv-chat-dept'); if (!el) return; const ms = myDepts().filter((d) => d !== REV);
    const on = multiView() && ms.length > 1; el.hidden = !on;
    if (on) el.innerHTML = ms.map((d) => '<option value="' + esc(d) + '"' + (d === chatId() ? ' selected' : '') + '>' + esc(deptName(d)) + '</option>').join('');
    const t = $('#dv-chat-title'); if (t) t.textContent = multiView() && !on && chatId() ? deptName(chatId()) + ' 대화방' : '부서 대화방';
  }

  /* ---------------- 인쇄 ---------------- */
  function printHtml(id, approval) {
    const d = depts().find((x) => x.id === id) || { name: id };
    const rows = orderedRows(id); const s = statusOf(id);
    const boxes = String(approval || '').split(/[,，、]/).map((x) => x.trim()).filter(Boolean);
    const total = rows.reduce((a, r) => a + amtB(r), 0); const prev = rows.reduce((a, r) => a + prevB(r), 0);
    const bySub = deptBoxes(id).map((b) => ({ s: b.key === '' ? '(미분류)' : b.name, rows: b.rows }));
    const sign = (v) => (v > 0 ? '+' : '') + fmt(v);
    return '<div class="pp' + (s === 'draft' ? ' draft' : '') + '">' +
      '<div class="pp-top"><div><h1>' + st.year + '학년도 본예산 세출 예산요구서</h1><p>' + esc(school.name || '') + ' · ' + esc(d.name) + (d.head ? ' · 부서장 ' + esc(d.head) : '') + ' · ' + new Date().toLocaleDateString('ko-KR') + '</p></div>' +
      (boxes.length ? '<table class="pp-sign"><tr><th rowspan="2">결<br>재</th>' + boxes.map((b) => '<td class="h">' + esc(b) + '</td>').join('') + '</tr><tr>' + boxes.map(() => '<td class="s"></td>').join('') + '</tr></table>' : '') + '</div>' +
      '<table class="pp-grid"><thead><tr><th>세부사업</th><th>세부항목</th><th>원가통계비목</th><th>산출내역</th><th>산출식</th><th>요구액</th><th>작년</th><th>증감</th><th>담당</th></tr></thead><tbody>' +
      bySub.map((g) => g.rows.map((r, i) => '<tr>' + (i ? '' : '<td rowspan="' + (g.rows.length + 1) + '" class="sub">' + esc(g.s) + '</td>') + '<td' + (i && C.key(r.item) && C.key(r.item) === C.key(g.rows[i - 1].item) ? ' class="same">' : '>' + esc(r.item)) + '</td><td' + (i && r.cost && r.cost === g.rows[i - 1].cost && C.key(r.item) === C.key(g.rows[i - 1].item) ? ' class="same">' : '>' + esc(r.cost)) + '</td><td>' + esc(r.basis) + '</td><td>' + esc(C.formula(r)) + '</td><td class="n">' + fmt(amt(r)) + '</td><td class="n">' + fmt(+r.prev || 0) + '</td><td class="n">' + sign(amt(r) - (+r.prev || 0)) + '</td><td>' + esc(personName(ownKey(r))) + '</td></tr>').join('') +
        '<tr class="subt"><td colspan="4">소계</td><td class="n">' + fmt(g.rows.reduce((a, r) => a + amtB(r), 0)) + '</td><td class="n">' + fmt(g.rows.reduce((a, r) => a + prevB(r), 0)) + '</td><td class="n">' + sign(g.rows.reduce((a, r) => a + amt(r) - (+r.prev || 0), 0)) + '</td><td></td></tr>').join('') +
      '</tbody><tfoot><tr><td colspan="5">합계</td><td class="n">' + fmt(total) + '</td><td class="n">' + fmt(prev) + '</td><td class="n">' + sign(total - prev) + '</td><td></td></tr></tfoot></table>' +
      (s === 'draft' ? '<p class="pp-mark">작성 중 · 부서 확정 전 검토용</p>' : '') + '</div>';
  }
  function openPrint() {
    flushAll();
    const id = chatId(); if (!id) return; const saved = st.status[id] && st.status[id].approval;
    $('#pv-approval').value = saved || (st.config && st.config.approval) || '담당, 부장, 교감, 교장';
    $('#pv-paper').innerHTML = printHtml(id, $('#pv-approval').value);
    $('#pv-modal').hidden = false;
  }
  function doPrint() {
    const id = chatId(); const ap = $('#pv-approval').value;
    $('#rq-print').innerHTML = printHtml(id, ap);
    if (editable(id) && ap !== ((st.status[id] || {}).approval || '')) store.setStatus(st.year, id, { state: statusOf(id), approval: ap }).catch(() => {});
    window.print();
  }

  /* ================= 전체 현황 ================= */
  // 조정 권한이 있는 사람은 모든 부서가 켜져 있어 담당자 목록에서 빼되, 그 부서의 부서장이면 넣어요
  const isHead = (x, id) => { const d = depts().find((q) => q.id === id); const h = d && String(d.head || '').replace(/\s/g, ''); return !!h && String(x.name || '').replace(/\s/g, '') === h; };
  const peopleOf = (id) => st.allowList.filter((x) => (x.depts || []).includes(id) && (!x.mid || isHead(x, id)));
  /** 부서 담당자(이름·이메일) — 선생님 화면에서 줄 담당자를 고를 때 써요. 파이어베이스 설정 문서에만 있어요 */
  const deptPeople = (id) => {
    const fromCfg = st.config && st.config.deptPeople && st.config.deptPeople[id];
    const list = st.admin && st.allowList.length ? peopleOf(id).map((x) => ({ e: x.email, n: x.name || '' })) : (fromCfg || []);
    if (st.user && !list.some((x) => x.e === st.user.email) && (st.admin || myDepts().includes(id))) list.push({ e: st.user.email, n: (st.allowList.find((x) => x.email === st.user.email) || {}).name || '' });
    roster().forEach((p) => { if (p.name && (p.depts || []).includes(id) && !list.some((x) => x.n === p.name)) list.push({ e: 'n:' + p.name, n: p.name }); });
    return list;
  };
  /** 전 교직원(로그인 명단에 이름이 있는 사람). 선생님 화면은 설정에 올린 부서별 명단을 합쳐요 */
  const allPeople = () => {
    const m = new Map();
    if (st.admin && st.allowList.length) st.allowList.forEach((x) => { if (x.name) m.set(x.email, { e: x.email, n: x.name }); });
    else Object.values((st.config && st.config.deptPeople) || {}).forEach((l) => (l || []).forEach((x) => { if (x && x.e && x.n && !m.has(x.e)) m.set(x.e, { e: x.e, n: x.n }); }));
    roster().forEach((p) => { if (p.name && ![...m.values()].some((x) => x.n === p.name)) m.set('n:' + p.name, { e: 'n:' + p.name, n: p.name }); });
    return [...m.values()].sort((a, b) => a.n.localeCompare(b.n, 'ko'));
  };
  /** 이메일 → 이름. 부서 담당자 목록에 없는 사람(조정 권한만 있는 부장·교감 등)도 이름으로 보여요 */
  /** 이름표로 고를 수 있는 사람들: 명단 + 줄에 담당자로 적힌 사람 */
  const whoList = () => { const m = new Map(); st.allowList.forEach((x) => { if (x.email) m.set(x.email, x.name || x.email.split('@')[0]); }); st.rows.forEach((r) => { const k = ownKey(r); if (live(r) && k && !m.has(k)) m.set(k, personName(k)); }); return [...m].map(([e, n]) => ({ e, n })).sort((a, b) => a.n.localeCompare(b.n, 'ko')); };
  const personName = (e) => { if (!e) return ''; if (String(e).startsWith('n:')) return e.slice(2); const a = st.allowList.find((x) => x.email === e && x.name); if (a) return a.name; for (const d of depts()) { const p = deptPeople(d.id).find((x) => x.e === e && x.n); if (p) return p.n; } const m = ((st.config && st.config.deptPeople && st.config.deptPeople._mid) || []).find((x) => x.e === e && x.n); return m ? m.n : e.split('@')[0]; };
  function publishPeople() {
    if (!st.admin || !st.config || !st.allowList.length) return;
    const map = {}; depts().forEach((d) => (map[d.id] = peopleOf(d.id).map((x) => ({ e: x.email, n: x.name || '' }))));
    map._mid = st.allowList.filter((x) => x.mid && x.name).map((x) => ({ e: x.email, n: x.name }));
    const sig = JSON.stringify(map);
    if (JSON.stringify(st.config.deptPeople || {}) === sig) return;
    store.saveConfig(st.year, { deptPeople: map }).catch(() => {});
  }
  /** 박스 사업담당: 그 박스 줄에서 가장 많이 맡은 사람 */
  const boxOwner = (b) => { const c = {}; b.rows.forEach((r) => { const k = ownKey(r); if (k) c[k] = (c[k] || 0) + 1; }); return Object.entries(c).sort((a, x) => x[1] - a[1])[0]?.[0] || ''; };
  /** 새 줄 기본 담당자: 박스 사업담당 → 부서 담당자가 한 명이면 그 사람 → 지금 쓰는 사람(그 부서 담당일 때) */
  /** 부서장(현황의 부서장 이름)을 담당자 목록에서 찾아 이메일로 */
  function headOwner(id) {
    const d = depts().find((x) => x.id === id); const h = d && String(d.head || '').replace(/\s/g, ''); if (!h) return '';
    const hit = deptPeople(id).find((x) => x.n && x.n.replace(/\s/g, '') === h); return hit ? hit.e : '';
  }
  function defaultOwner(id, b) {
    const own = b ? boxOwner(b) : ''; if (own) return own;
    const hd = headOwner(id); if (hd) return hd;
    const ps = deptPeople(id); if (ps.length === 1) return ps[0].e;
    return st.user && ps.some((x) => x.e === st.user.email) ? st.user.email : '';
  }
  /** 부서·부서장·담당자 목록(에듀파인 사업담당 권한 줄 때 참고) */
  function peopleTable() {
    const out = [['부서', '부서장', '담당자', '이메일']];
    depts().forEach((d) => { const ps = peopleOf(d.id); if (!ps.length) out.push([d.name, d.head || '', '(미지정)', '']); ps.forEach((x) => out.push([d.name, d.head || '', x.name || '', x.email])); });
    return out;
  }
  function renderPeople(list) {
    const el = $('#av-people'); if (!el) return;
    const miss = list.filter((x) => !x.people.length);
    el.hidden = !miss.length; if (!miss.length) { el.innerHTML = ''; el.className = 'rq-people'; return; } // 다 정했으면 알릴 것이 없어요
    el.className = 'rq-people' + (miss.length ? ' warn' : '');
    el.innerHTML = '<div><b>담당자</b> ' + (list.length - miss.length) + '/' + list.length + '개 부서 지정됨' +
      (miss.length ? ' · <span class="bad-text">아직 없는 부서: ' + miss.map((x) => esc(x.d.name)).join(', ') + '</span>' : '') +
      '</div>' +
      '<div class="actions">' + (miss.length ? '<a class="btn small primary" href="#admin">관리에서 정하기</a>' : '') +
      '</div>';
  }
  /** 작년 예산 중 아직 부서별 표에 안 들어간 줄 */
  /** 세출 탭의 통합교부 한 줄: 그 사업이 온라인 요구서에 이미 연결돼 있으면 더 정할 게 없어요(넣으면 이중) */
  const allocDone = (e) => !!(e && e.alloc && !e.s && allocRows(e.alloc).length);
  function seedPending() {
    const a = adminState(); const expense = (a && a.expense) || [];
    if (!expense.length) return { n: 0, loose: 0, total: 0 };
    const byName = nameMap();
    const src = new Set(st.rows.map((r) => r.srcId).filter(Boolean)); const liveIds = new Set(st.rows.filter(live).map((r) => r.id));
    let n = 0; let loose = 0;
    expense.forEach((e) => {
      if (src.has(e.id) || !(e.s || e.item || e.basis) || allocDone(e)) return;
      if (e.src === 'online' || (e.onlineId && liveIds.has(e.onlineId))) return; // 요구서에서 만든 줄은 이미 들어 있어요
      const d = byName[C.key(e.dept)];
      if (!d) { loose++; return; }
      if (statusOf(d) === 'draft') n++;
    });
    return { n, loose, total: expense.length };
  }
  function renderSeedBar() {
    const el = $('#av-seedbar'); if (!el) return;
    const p = seedPending();
    // 부서 없는 줄만 남았으면(인건비 등) 한 번 닫으면 다시 안 띄워요
    el.hidden = !(p.n || (p.loose && st.seedHide !== p.loose));
    if (el.hidden) return;
    el.innerHTML = p.n
      ? '<div><b>작년 예산 ' + (p.n + p.loose) + '줄이 아직 부서별 표에 안 들어갔어요.</b>' +
        '</div>' +
        '<div class="actions"><button class="btn small primary" data-seed="1">부서별 표에 넣기</button></div>'
      : '<div><b>부서를 안 정한 작년 예산 ' + p.loose + '줄이 있어요.</b></div>' +
        '<div class="actions"><button class="btn small" data-seed="1">부서 고르기</button><button class="btn small ghost" data-seed-hide="' + p.loose + '">닫기</button></div>';
  }
  const progBar = (k, n) => '<span class="pg"><i style="width:' + (n ? Math.round(k / n * 100) : 0) + '%"></i></span><span class="pg-n">' + k + '/' + n + '</span>';
  const progCell = (rows, dId) => { const c = doneCount(rows); return '<button class="pg-btn" data-prog="' + dId + '" data-stop="1" title="누르면 담당자별로 펼쳐요">' + progBar(c.k, c.n) + '</button>'; };
  const progRows = (x) => { if (!x || !st.progOpen || !st.progOpen.has(x.d.id)) return ''; const by = new Map(); x.rows.forEach((r) => { const k = r.owner || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
    return [...by.entries()].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || doneCount(a[1]).k / a[1].length - doneCount(b[1]).k / b[1].length).map(([e, rs]) => { const c = doneCount(rs); return '<tr class="pg-sub"><td colspan="3">└ ' + esc(e ? personName(e) || e.split('@')[0] : '담당자 없음') + '</td><td>' + progBar(c.k, c.n) + '</td><td colspan="7"></td></tr>'; }).join(''); };
  function renderAll() {
    renderSeedBar();
    const list = expDepts().map((d) => { const rows = deptRows(d.id); return { d, rows, t: rows.reduce((a, r) => a + amtB(r), 0), p: rows.reduce((a, r) => a + prevB(r), 0), s: statusOf(d.id), people: peopleOf(d.id) }; });
    list.forEach((x) => { const o = diffParts(x.rows).P.own; x.o = o.t - o.p; });
    const ownCell = (v) => '<td class="num own-d ' + (v > 0 ? 'up' : v < 0 ? 'down' : '') + '" title="통합교부·수익자부담·인건비 줄을 뺀 순수 운영비가 작년보다 얼마나 달라졌는지예요">' + (v ? (v > 0 ? '+' : '') + fmt(v) : '<span class="muted">0</span>') + '</td>';
    const T = list.reduce((a, x) => a + x.t, 0); const P = list.reduce((a, x) => a + x.p, 0); const O = list.reduce((a, x) => a + x.o, 0);
    const stats = stat(list.filter((x) => x.s !== 'draft').length + '<small>/' + list.length + '</small>', WD.state.submitted) + stat(list.filter((x) => x.s === 'confirmed').length, WD.state.confirmed) + stat(won(T), '요구 합계') + diffStat(list.reduce((a, x) => a.concat(x.rows), []));
    // 교무 띠가 보이면 현황 숫자는 그 첫 줄 오른쪽에 작게(제목 줄은 숨김). 아니면 예전처럼 제목 줄에
    gyoBar($('#av-gyo'), null, '<div class="rq-stats mini">' + stats + '</div>');
    const gOn = !$('#av-gyo').hidden; const bar = $('#view-all > .rq-bar'); if (bar) bar.hidden = gOn;
    $('#av-stats').innerHTML = gOn ? '' : stats;
    renderPeople(list); renderAllocs();
    const who2 = (ps) => ps.length ? '<span title="' + esc(ps.map((x) => (x.name || '') + ' ' + x.email).join('\n')) + '">' + esc(ps.slice(0, 2).map((x) => x.name || x.email.split('@')[0]).join(', ')) + (ps.length > 2 ? ' 외 ' + (ps.length - 2) : '') + '</span>' : '<a class="pill need" href="#admin" data-stop="1">미지정</a>';
    // 인건비 부서는 맨 아래로: 인건비 뺀 소계 → 인건비 부서 → 총합계(사용자 12-14)
    const ownL = list.filter((x) => !isPayDept(x.d.id)); const payL = list.filter((x) => isPayDept(x.d.id)); const ordered = ownL.concat(payL);
    const sT = ownL.reduce((a, x) => a + x.t, 0); const sP = ownL.reduce((a, x) => a + x.p, 0);
    const subRow = '<tr class="sub-row"><td colspan="4"><b>소계</b> <small class="muted">인건비 빼고</small></td><td class="num"><b>' + fmt(sT) + '</b></td><td class="num">' + fmt(sP) + '</td><td class="num">' + (sT - sP > 0 ? '+' : '') + fmt(sT - sP) + '</td>' + ownCell(ownL.reduce((a, x) => a + x.o, 0)) + '<td colspan="3"></td></tr>';
    $('#av-table').innerHTML = '<thead><tr><th>부서</th><th>부서장</th><th>담당자</th><th>줄 완료</th><th class="num">요구액</th><th class="num">작년</th><th class="num">작년보다</th><th class="num" title="통합교부·수익자부담·인건비를 뺀 순수 운영비의 작년 대비 증감">순수 운영비<br>작년보다</th><th>상태</th><th>마지막 수정</th><th></th></tr></thead><tbody>' +
      ordered.concat(depts().filter((d) => false && d.id === REV).map((d) => { const rows = deptRows(d.id); return { d, rows, t: rows.reduce((a, r) => a + amtB(r), 0), p: rows.reduce((a, r) => a + prevB(r), 0), s: statusOf(d.id), people: peopleOf(d.id) }; })).map((x) => {
        const last = x.rows.map((r) => r.updatedAt || '').sort().slice(-1)[0];
        const lastBy = last ? (x.rows.find((r) => r.updatedAt === last) || {}).updatedBy : '';
        const who = lastBy ? (st.allowList.find((a) => a.email === lastBy) || {}).name || lastBy : '';
        return '<tr data-d="' + x.d.id + '"' + (x.d.id === REV ? ' class="rev-row" title="세입은 위 요구 합계(세출)에 들어가지 않아요"' : '') + '><td>' + (st.admin ? '<span class="dgrip" draggable="true" data-stop title="끌어서 부서 순서 바꾸기. 탭과 검토·총괄도 이 순서를 따라가요">⋮⋮</span>' : '') + '<a href="#' + x.d.id + '" draggable="false"><b>' + esc(x.d.name) + '</b></a>' + (x.d.id === REV ? ' <span class="tag auto">세입</span>' : '') + (st.unread[x.d.id] ? ' <em class="badge" title="안 읽은 대화 ' + st.unread[x.d.id] + '개">💬 ' + st.unread[x.d.id] + '</em>' : '') + '</td><td>' + esc(x.d.head || '') + '</td><td class="who">' + who2(x.people) + '</td><td>' + progCell(x.rows, x.d.id) + '</td><td class="num"><b>' + fmt(x.t) + '</b></td><td class="num">' + fmt(x.p) + '</td><td class="num ' + (x.t - x.p > 0 ? 'up' : x.t - x.p < 0 ? 'down' : '') + '">' + (x.t - x.p > 0 ? '+' : '') + fmt(x.t - x.p) + '</td>' + ownCell(x.o) +
          '<td><span class="pill ' + STATUS[x.s][1] + '">' + STATUS[x.s][0] + '</span></td><td class="muted small">' + (last ? esc(who) + ' · ' + new Date(last).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '') + '</td>' +
          '<td class="' + (x.s === 'draft' ? 'td-empty' : 'actions') + '">' + (x.s === 'submitted' ? '<button class="btn small primary" data-act="confirm">' + WD.act.close + '</button><button class="btn small ghost" data-act="draft">돌려보내기</button>' : x.s === 'confirmed' ? '<button class="btn small ghost" data-act="draft">' + WD.act.reopen + '</button>' : '') + '</td></tr>';
      }).map((h, i) => (i === ownL.length && payL.length && ownL.length ? subRow : '') + h + progRows(ordered[i])).join('') + '</tbody><tfoot><tr><td colspan="4">' + (payL.length ? '총합계' : '합계') + '</td><td class="num"><b>' + fmt(T) + '</b></td><td class="num">' + fmt(P) + '</td><td class="num">' + (T - P > 0 ? '+' : '') + fmt(T - P) + '</td>' + ownCell(O) + '<td colspan="3"></td></tr></tfoot>';
  }

  // 편성 도우미 세출 탭에서 부서가 정해진 행을 부서별 요구서의 시작 행으로 넣는다
  async function seedFromAdmin(skipAsk, fromUpload) {
    if (fromUpload) seedFromUpload = true;
    const a = adminState();
    const expense = (a && a.expense) || [];
    if (!expense.length) {
      toast('작년 예산 자료가 아직 없어요. 먼저 에듀파인 세출예산명세서나 사업관리카드 엑셀을 올려 주세요.', EMBED ? { label: '작년 자료 올리는 곳 보기', fn: () => tellParent({ rq: 'show-prev' }) } : null);
      return;
    }
    // 사업관리카드에 적힌 부서가 아직 없으면 그 이름 그대로 만들어요(부서를 하나하나 고를 일 없게)
    const have = new Set(depts().map((d) => C.key(d.name)).concat(Object.keys(deptMap())));
    const add = [...new Set(expense.map((e) => String(e.dept || '').trim()).filter((n) => n && n.length <= 20 && !have.has(C.key(n)) && !/^(합계|소계|계|부서)$/.test(n)))];
    if (add.length && SITE.auto) {
      // 업무분장표로 먼저 만든 비슷한 이름의 빈 부서(줄 없음)가 있으면 새로 만들지 않고 에듀파인 이름으로 바꿔요(부서장은 그대로)
      const list = depts().map((d) => Object.assign({}, d)); const cardNames = new Set(expense.map((e) => C.key(e.dept)));
      add.forEach((n, i) => {
        const twin = list.find((d) => d.id !== REV && !isBuilt(d) && !cardNames.has(C.key(d.name)) && !deptRows(d.id).length && C.likeDept(d.name, n) === 'same');
        if (twin) twin.name = n; else insertDept(list, { id: 'd' + Date.now().toString(36) + i, name: n, head: '' });
      });
      try { await store.saveConfig(st.year, { depts: list }); st.config = Object.assign({}, st.config, { depts: list }); renderTabs(); queueSync(); toast('작년 예산에 있는 부서 ' + add.length + '개(' + add.slice(0, 3).join('·') + (add.length > 3 ? ' 등' : '') + ')를 만들었어요.'); } catch (e) { fail(e); return; }
    }
    if (!skipAsk) {
      const byName0 = new Set(Object.keys(nameMap()));
      const loose = expense.filter((e) => !byName0.has(C.key(e.dept)) && (e.s || e.item) && !allocDone(e));
      if (loose.length) { openDeptPicker(loose, expense); return; }
    }
    publishPrevCosts();
    const byName = nameMap();
    const bySrc = {}; st.rows.forEach((r) => { if (r.srcId) bySrc[r.srcId] = r; });
    const liveIds = new Set(st.rows.filter(live).map((r) => r.id));
    const list = []; const fills = []; let noDept = 0; let need = 0;
    // 작년 행 하나를 요구서 한 줄로: 세부사업·세부항목·산출내역·단가·수량·횟수·단위·원가통계비목까지
    const fromPrev = (e) => {
      const has3 = C.num(e.price) != null;
      const sp = has3 ? { price: C.num(e.price), qty: C.num(e.qty), qtyU: e.qtyU || '', cnt: C.num(e.cnt), cntU: e.cntU || '' } : C.splitFormula(e.reqF);
      const o = Object.assign({ s: e.s || '', item: e.item || '', basis: e.basis || '', prev: unitUp(+e.prev || 0), prevF: e.reqF || '' }, sp || { price: null, qty: null, cnt: 1 });
      if (C.num(o.price) != null && (C.num(o.qty) == null ? 1 : C.num(o.qty)) === 1 && (C.num(o.cnt) == null ? 1 : C.num(o.cnt)) === 1) o.price = unitUp(C.num(o.price));
      if (e.alloc) o.alloc = e.alloc;
      if (!o.qtyU) o.qtyU = '식'; if (!o.cntU) o.cntU = '회'; if (o.qty == null && sp) o.qty = 1; if (o.cnt == null) o.cnt = 1;
      if (e.owner) { const ps = deptPeople(byName[C.key(e.dept)]); const hit = ps.find((x) => x.n && x.n.replace(/\s/g, '') === String(e.owner).replace(/\s/g, '')); if (hit) o.owner = hit.e; }
      if (!o.owner) { const hd = headOwner(byName[C.key(e.dept)]); if (hd) o.owner = hd; }
      if (e.cost) Object.assign(o, { cost: e.cost, costAuto: false, costCheck: false, costWhy: '작년 예산 그대로' });
      else { const g = suggest(o); Object.assign(o, g ? { cost: g.cost, costAuto: true, costCheck: !!g.check, costWhy: g.why || '' } : { cost: '', costAuto: true }); }
      o.need = !sp && !!String(e.reqF || '').trim();
      return o;
    };
    expense.forEach((e) => {
      if (allocDone(e) && !bySrc[e.id]) return;   // 이미 연결된 통합교부 사업의 한 줄짜리는 건너뜀
      // 요구서에서 만들어져 편성 도우미에 비친 줄은 다시 넣지 않아요(넣으면 같은 줄이 두 개가 돼요)
      if (!bySrc[e.id] && (e.src === 'online' || (e.onlineId && liveIds.has(e.onlineId)))) return;
      const dept = byName[C.key(e.dept)]; if (!dept) { noDept++; return; }
      const o = fromPrev(e);
      const cur = bySrc[e.id];
      if (cur) {
        // 이미 넣은 줄: 비어 있는 칸만 채워요(선생님이 고친 값은 그대로)
        if (cur.deleted || statusOf(cur.dept) !== 'draft') return;
        const patch = {};
        ['s', 'item', 'basis', 'qtyU', 'cntU'].forEach((k) => { if (!String(cur[k] || '').trim() && o[k]) patch[k] = o[k]; });
        ['price', 'qty', 'cnt'].forEach((k) => { if (C.num(cur[k]) == null && o[k] != null) patch[k] = o[k]; });
        if (!cur.cost && o.cost) Object.assign(patch, { cost: o.cost, costAuto: o.costAuto, costCheck: !!o.costCheck, costWhy: o.costWhy || '' });
        if (!cur.prev && o.prev) Object.assign(patch, { prev: o.prev, prevF: o.prevF });
        if (Object.keys(patch).length) fills.push([cur.id, patch]);
        return;
      }
      if (o.need) need++;
      list.push(Object.assign(o, { dept, srcId: e.id, deleted: false }));
    });
    // 부서가 직접 쓴 줄도 비목이 비어 있으면 작년 예산·표준안으로 채워요
    const filled = new Set(fills.map((f) => f[0]));
    st.rows.forEach((r) => {
      if (r.deleted || r.cost || filled.has(r.id) || statusOf(r.dept) !== 'draft' || !(r.s || r.item || r.basis)) return;
      const g = suggest(r); if (g && g.cost) fills.push([r.id, { cost: g.cost, costAuto: true, costCheck: !!g.check, costWhy: g.why || '' }]);
    });
    if (!list.length && !fills.length) { toast('이미 다 채워져 있어요. 새로 넣을 줄이 없어요' + (noDept ? ' (부서를 안 정한 ' + noDept + '줄은 건너뜀)' : '') + '.'); return; }
    const order = {}; list.forEach((r) => { order[r.dept] = (order[r.dept] || Math.max(0, ...deptRows(r.dept).map((x) => x.order || 0))) + 1024; r.order = order[r.dept]; });
    try {
      const ids = list.length ? await store.addRows(st.year, list) : [];
      for (const [id, patch] of fills) await store.updateRow(st.year, id, patch);
      const up = seedFromUpload; seedFromUpload = false;
      toast((up ? '작년 예산 파일을 읽어 ' : '') + (list.length ? list.length + '줄을 부서별 요구서에 넣었어요.' : '') + (fills.length ? (list.length ? ' ' : '') + '이미 있던 ' + fills.length + '줄의 빈 칸(원가통계비목·단위 등)을 채웠어요.' : '') + (need ? ' 산출식을 3칸으로 못 나눈 ' + need + '줄은 "다시 입력" 표시가 있어요.' : '') + (noDept ? ' 부서가 정해지지 않은 ' + noDept + '줄은 건너뛰었어요.' : ''), ids.length ? { label: '넣은 줄 빼기', fn: () => unseed(ids) } : null);
    } catch (e) { seedFromUpload = false; fail(e); }
  }

  let seedFromUpload = false;
  /** 작년 예산을 올려 두었는데 아직 부서별 표에 안 들어갔으면 한 번은 저절로 넣어요(같은 파일로는 한 번만: 사람이 뺀 줄을 다시 넣지 않게) */
  let autoSeedT = null;
  function queueAutoSeed() { if (!SITE.auto || !st.admin || !st.ready) return; clearTimeout(autoSeedT); autoSeedT = setTimeout(autoSeed, 900); }
  async function autoSeed() {
    const a = adminState(); const ex = (a && a.expense) || []; if (!ex.length || !st.admin) return;
    const sig = st.year + ':' + ((a.prevBudget && (a.prevBudget.at || a.prevBudget.kind)) || '') + ':' + ex.length;
    const K = SITE.k('autoseed-') + st.year; if (localStorage.getItem(K) === sig) return;
    const p = seedPending(); const have = new Set(depts().map((d) => C.key(d.name)).concat(Object.keys(deptMap())));
    const newDept = ex.some((e) => e.dept && !have.has(C.key(e.dept)));
    if (!p.n && !newDept) return;
    try { localStorage.setItem(K, sig); } catch (e) { /* 괜찮아요 */ }
    await seedFromAdmin(true, true);
    try { await autoOwners(true); } catch (e) { /* 담당자는 관리 화면 단추로 다시 채울 수 있어요 */ }
  }
  /** SITE.auto 학교만: 관리자가 열면(브라우저마다 학년도에 한 번) 작년에서 온 끝전 줄을 천원 단위로 맞추고 빈 담당자를 채워요 */
  let autoTidyT = null;
  function queueAutoTidy() { if (!SITE.auto || !st.admin || !st.ready) return; clearTimeout(autoTidyT); autoTidyT = setTimeout(autoTidy, 1500); }
  async function autoTidy() {
    const K = SITE.k('autotidy-') + st.year; if (localStorage.getItem(K) === '1' || !st.admin) return;
    try { localStorage.setItem(K, '1'); } catch (e) { /* 괜찮아요 */ }
    const fix = [];
    st.rows.filter((r) => live(r) && r.srcId && statusOf(r.dept) === 'draft').forEach((r) => {
      const p = +r.prev || 0; const patch = {};
      if (p && unitUp(p) !== p) patch.prev = unitUp(p);
      const pr = C.num(r.price);
      if (pr != null && pr === p && unitUp(pr) !== pr && (C.num(r.qty) == null ? 1 : C.num(r.qty)) === 1 && (C.num(r.cnt) == null ? 1 : C.num(r.cnt)) === 1) patch.price = unitUp(pr);
      if (Object.keys(patch).length) fix.push([r.id, patch]);
    });
    if (fix.length) { await store.updateRows(st.year, fix); fix.forEach(([id, p]) => Object.assign(st.rows.find((q) => q.id === id) || {}, p)); }
    if (st.rows.some((r) => live(r) && r.dept !== REV && !r.owner && !r.ownerName && !r.ownerSrc)) await autoOwners(true);
  }
  /** 호남고 자료 처음부터: 요구서 줄·부서·부서장·통합교부·세부사업 목록을 지워요. 로그인 허용 명단은 그대로. 지우기 직전 상태는 복원점으로 */
  async function wipeYear() {
    if (!st.admin || !st.ready) { tellParent({ rq: 'wiped', ok: false }); return; }
    const y = st.year;
    try {
      await snapSave('처음부터 다시 직전', 'named');
      const ids = st.rows.map((r) => r.id);
      for (let i = 0; i < ids.length; i += 400) await store.deleteRows(y, ids.slice(i, i + 400));
      for (const d of Object.keys(st.status || {})) await store.setStatus(y, d, { state: 'draft', first: null, last: null });
      await store.saveConfig(y, { depts: [{ id: REV, name: '세입', head: '' }, { id: 'd1', name: '행정실', head: '' }, { id: 'd2', name: '행정실(인건비)', head: '' }], deptPeople: null, allocs: [], allocShort: null, cap: { amount: 0, depts: [] }, defer: [], fee: [], ownRev: null, prevCosts: [], prevSig: null, subCat: [], sumPc: null });
      Object.keys(localStorage).filter((k) => k.startsWith(SITE.k('alloc-auto-')) || k.startsWith(SITE.k('autoseed-'))).forEach((k) => localStorage.removeItem(k));
      tellParent({ rq: 'wiped', ok: true, n: ids.length });
    } catch (e) { fail(e); tellParent({ rq: 'wiped', ok: false }); }
  }
  // 방금 넣은 작년 줄 되돌리기(srcId도 지워서 세출 탭 행은 건드리지 않아요)
  async function unseed(ids) {
    try { await store.updateRows(st.year, ids.map((id) => [id, { deleted: true, srcId: '' }])); toast(ids.length + '줄을 부서별 표에서 뺐어요.'); } catch (e) { fail(e); }
  }

  /** 작년 행에 부서가 없을 때: 세부사업마다 부서를 한 번에 정해요(사업관리카드·명세서에는 부서가 없어서) */
  function openDeptPicker(loose, expense) {
    const groups = new Map();
    loose.forEach((e) => { const k = C.key(e.s || e.item); const g = groups.get(k) || { name: e.s || e.item, n: 0, sum: 0 }; g.n++; g.sum += +e.prev || 0; groups.set(k, g); });
    // 짐작: 같은 세부사업에 이미 부서가 있는 줄(세출 탭·온라인 요구서)
    const guess = {}; const names = expDepts().map((d) => d.name);
    expense.forEach((e) => { if (e.dept && names.includes(e.dept)) guess[C.key(e.s)] = guess[C.key(e.s)] || e.dept; });
    st.rows.forEach((r) => { if (live(r) && r.s) guess[C.key(r.s)] = guess[C.key(r.s)] || deptName(r.dept); });
    const opts = (k) => '<option value="">(나중에)</option>' + names.map((n) => '<option' + (guess[k] === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
    const list = [...groups.entries()].sort((a, b) => b[1].sum - a[1].sum);
    const m = $('#dp-modal');
    $('#dp-list').innerHTML = list.map(([k, g]) => '<tr data-name="' + esc(g.name) + '"><td>' + esc(g.name) + '</td><td class="num">' + g.n + '줄</td><td class="num">' + fmt(g.sum) + '</td><td><select>' + opts(k) + '</select></td></tr>').join('');
    $('#dp-count').textContent = '세부사업 ' + list.length + '개 · ' + loose.length + '줄';
    m.hidden = false; tellParent({ rq: 'modal', open: true });
    const close = () => { m.hidden = true; if (!document.body.classList.contains('rq-sheet')) tellParent({ rq: 'modal', open: false }); };
    $('#dp-cancel').onclick = close;
    $('#dp-skip').onclick = () => { close(); seedFromAdmin(true); };
    $('#dp-ok').onclick = () => {
      const map = {}; document.querySelectorAll('#dp-list tr').forEach((tr) => { const v = tr.querySelector('select').value; if (v) map[tr.dataset.name] = v; });
      if (!Object.keys(map).length) { close(); seedFromAdmin(true); return; }
      if (!EMBED) { toast('편성 도우미 안의 예산요구서 탭에서 해 주세요.'); return; }
      $('#dp-ok').disabled = true;
      pendingDepts = () => { $('#dp-ok').disabled = false; close(); seedFromAdmin(true); };
      tellParent({ rq: 'set-depts', map });
    };
  }
  let pendingDepts = null; let seedQueued = null; let gotoQueued = null;
  let openChatDefault = null; let lastView = '';
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data) return;
    if (e.data.rq === 'toast-act' && toastActs[e.data.id]) { toastActs[e.data.id](); delete toastActs[e.data.id]; }
    if (e.data.rq === 'wipe-year' && SITE.wipe) { const go = () => wipeYear(); if (st.ready) go(); else setTimeout(go, 3000); return; }
    if (e.data.rq === 'seed' && st.admin) { const go = () => seedFromAdmin(false, true); if (st.ready) go(); else seedQueued = go; }
    if (e.data.rq === 'goto' && !st.ready) { gotoQueued = e.data; return; }
    if (e.data.rq === 'goto' && st.admin) { const ids = Array.isArray(e.data.ids) ? e.data.ids.filter((x) => st.rows.some((r) => r.id === x && live(r))) : []; if (e.data.dept) { const d = depts().find((x) => x.name === e.data.dept || x.id === e.data.dept); if (d) { st.focusIds = null; go(d.id); return; } } if (e.data.view === 'all') { st.focusIds = null; go('all'); return; } if (!ids.length) { st.focusIds = null; if (st.view === ALLR) renderView(); else go(ALLR); return; } focusRows(ids, String(e.data.label || '')); }
    if (/^rev-(set|add|del)$/.test(e.data.rq || '') && st.admin && st.ready) revFromAdmin(e.data);
    if (e.data.rq === 'cap-set' && st.admin && st.ready && +e.data.amount > 0) { const prev = +cap().amount || 0; const a = Math.floor(+e.data.amount); store.saveConfig(st.year, { cap: { amount: a, depts: cap().depts || [] } }).then(() => tellParent({ rq: 'cap-done', amount: a, prev }), fail); }
    if (e.data.rq === 'payfill' && st.admin && st.ready && Array.isArray(e.data.rows)) payFill(e.data.rows, e.data.label ? String(e.data.label).slice(0, 20) : '');
    // 행정실 도구 '자료 올리기'에서 보낸 파일(세부사업 목록·업무분장표): 화면 이동 없이 여기서 저장하고 결과를 알려요
    if (e.data.rq === 'hub-file' && st.ready && e.data.buf) { if (!st.admin) { toast('관리자만 올릴 수 있어요.'); return; } const f = new File([e.data.buf], String(e.data.name || 'file')); (e.data.kind === 'duty' ? importDuty(f) : catUpload(f)).then(() => setTimeout(hubState, 600)); }
    if (e.data.rq === 'hub-ask' && st.ready) hubState();
    if (e.data.rq === 'snap-open' && st.ready) openSnap();
    if (e.data.rq === 'depts-set' && pendingDepts) { const f = pendingDepts; pendingDepts = null; f(); }
  });

  // 편성 도우미(index.html)로 보내기: 같은 사이트 브라우저 저장소를 통해 넘기고, 편성 도우미가 열릴 때 반영
  let syncT = null; let lastSync = '';
  /** 부서 순서 바꾸기: 부서 현황 표에서 끌면 config.depts 순서가 바뀌고, 탭·검토·총괄이 같은 순서를 따라가요 */
  function moveDept(from, to, before) {
    const list = depts().map((d) => Object.assign({}, d)); const i = list.findIndex((d) => d.id === from); if (i < 0) return; const [m] = list.splice(i, 1);
    let j = list.findIndex((d) => d.id === to); if (j < 0) return; if (!before) j++; list.splice(j, 0, m);
    if (list.map((d) => d.id).join() === depts().map((d) => d.id).join()) return;
    st.config = Object.assign({}, st.config, { depts: list }); renderView(); renderTabs(); queueSync();
    store.saveConfig(st.year, { depts: list }).then(() => toast(m.name + ' 순서를 바꿨어요.'), fail);
  }
  function queueSync() { if (!st.admin || !st.ready || !st.config) return; clearTimeout(syncT); syncT = setTimeout(() => sendToAdmin(true), 1200); }
  function sendToAdmin(auto) {
    if (auto !== true) flushAll();
    const rows = expDepts().flatMap((d) => orderedRows(d.id)).concat(st.rows.filter((r) => live(r) && !depts().some((d) => d.id === r.dept))).map((r, i) => ({ seq: i, id: r.id, srcId: r.srcId || '', allocX: Array.isArray(r.allocX) ? r.allocX : [], alloc: r.alloc || '', dept: deptName(r.dept), owner: personName(ownKey(r)), s: r.s || '', item: r.item || '', cost: r.cost || '', basis: r.basis || '', reqF: C.formula(r), price: C.num(r.price), qty: C.num(r.qty), qtyU: r.qtyU || '', cnt: C.num(r.cnt), cntU: r.cntU || '', amount: amt(r), prev: +r.prev || 0 }));
    // 세입 칸은 세입 탭으로
    const revenue = orderedRows(REV).filter((r) => r.item || r.basis || C.num(r.price) != null).map((r) => ({ id: r.id, tab: r.s || '', name: r.item || '', sub: r.sub || '', basis: r.basis || '', formula: C.formula(r), amount: amt(r), prev: +r.prev || 0 }));
    const deleted = st.rows.filter((r) => r.deleted && r.srcId).map((r) => r.srcId);
    const status = {}; expDepts().forEach((d) => (status[d.name] = statusOf(d.id)));
    const c0 = firstCompare(); const nm = (id) => deptName(id) || '';
    const orig = { ch: c0.ch.map((x) => Object.assign({}, x, { dept: nm(x.dept), dept0: nm(x.dept0) || nm(x.dept) })), miss: c0.miss.map(nm) };
    const body = JSON.stringify({ rows, deleted, status, revenue, orig, heads: expDepts().map((d) => ({ name: d.name, head: d.head || '' })) });
    if (auto === true && body === lastSync) return;
    lastSync = body;
    try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(Object.assign({ year: st.year, at: new Date().toISOString(), auto: true, full: true }, JSON.parse(body)))); } catch (e) { if (auto !== true) fail(e); return; }
    if (auto === true) return;
    const rvN = revenue.length ? ', 세입 ' + revenue.length + '줄을 세입 탭에' : '';
    if (EMBED) toast(rows.length + '줄을 검토 화면에' + rvN + ' 반영했어요.');
    else toast(rows.length + '줄을 편성 도우미로' + (revenue.length ? ', 세입 ' + revenue.length + '줄을 세입 탭으로' : '') + ' 보냈어요. 편성 도우미를 열면 들어가 있어요.', { label: '편성 도우미 열기', fn: () => window.open('index.html', SITE.k('budget')) });
  }

  /* ================= 관리 ================= */
  /* ---------------- 복원점(행정실): 이름 붙여 통째로 저장해 두고, 필요하면 그 시점으로 되돌려요 ----------------
   * 저장 위치는 이 컴퓨터(브라우저, js/req/snaps.js). 행정실이 마감하면 저절로 하나 저장해요. */
  const LOCAL_KEY = SITE.k('budget-v1');
  const SNAP_KIND = { named: '', confirm: '마감 때 저절로', before: '되돌리기 직전', file: '파일에서', hourly: '한 시간마다 저절로' };
  // 최종관리자 컴퓨터에서 요구서가 열려 있으면 한 시간마다 복원점을 저절로 남겨요(오래된 자동 복원점은 저절로 정리)
  function hourlySnap() {
    if (!st.admin || !st.ready || !PUB_OK_() || !window.Snaps || !Snaps.ok) return;
    const k = SITE.k('req-snap-hourly-') + st.year; const last = +localStorage.getItem(k) || 0;
    if (Date.now() - last < 60 * 60 * 1000) return;
    localStorage.setItem(k, String(Date.now()));
    const t = new Date(); snapSave((t.getMonth() + 1) + '/' + t.getDate() + ' ' + t.getHours() + '시 자동', 'hourly').catch(() => {});
  }
  setTimeout(hourlySnap, 60 * 1000); setInterval(hourlySnap, 5 * 60 * 1000);
  const snapClean = (r) => { const o = Object.assign({}, r); delete o.updatedAt; delete o.updatedBy; return o; };
  const stable = (v) => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v);
  const rowSig = (r) => { const o = snapClean(r); delete o.id; return stable(o); };
  const snapTotal = (rows) => rows.filter((r) => live(r) && r.dept !== REV).reduce((a, r) => a + amtB(r), 0);
  const snapWhen = (iso) => { try { return new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return String(iso || ''); } };
  function snapTake() {
    let local = null;
    try { local = localStorage.getItem(LOCAL_KEY); const o = JSON.parse(local); if (!o || +o.year !== st.year) local = null; } catch (e) { local = null; }
    const rows = st.rows.map(snapClean);
    return { year: st.year, by: (st.allow && st.allow.name) || (st.user && st.user.email) || '', n: rows.filter((r) => live(r) && r.dept !== REV).length, total: snapTotal(rows), req: { rows, status: JSON.parse(JSON.stringify(st.status || {})), config: JSON.parse(JSON.stringify(st.config || {})) }, local };
  }
  async function snapSave(name, kind, dept, patch) {
    if (!st.admin || !window.Snaps || !Snaps.ok || !st.ready) return null;
    const s = snapTake(); if (patch) patch(s);
    const o = await Snaps.put(Object.assign(s, { name: String(name || '').slice(0, 40) || '이름 없음', kind: kind || 'named', dept: dept || '' }));
    if (!$('#snap-modal').hidden) renderSnaps();
    return o;
  }
  /** 복원점과 지금이 다른 줄 수(범위: 부서 하나 또는 전체) */
  function snapDiff(s, dept) {
    const inS = (r) => !dept || r.dept === dept;
    const want = s.req.rows.filter(inS); const wantIds = new Set(want.map((r) => r.id)); const cur = new Map(st.rows.map((r) => [r.id, r]));
    const del = st.rows.filter((r) => inS(r) && !wantIds.has(r.id)).map((r) => r.id);
    const put = want.filter((r) => { const c = cur.get(r.id); return !c || rowSig(c) !== rowSig(r); });
    return { del, put };
  }
  async function snapRestore(id, dept, withLocal) {
    const s = await Snaps.get(id); if (!s || !s.req) { toast('복원점을 찾지 못했어요.'); return; }
    const before = await snapSave('"' + s.name + '" 되돌리기 직전', 'before', dept);
    const y = st.year; const { del, put } = snapDiff(s, dept);
    saving(true);
    try {
      for (let i = 0; i < del.length; i += 400) await store.deleteRows(y, del.slice(i, i + 400));
      if (put.length) await store.putRows(y, put);
      const was = s.req.status || {};
      const ds = dept ? [dept] : [...new Set(Object.keys(was).concat(Object.keys(st.status || {})))];
      for (const d of ds) {
        const w = Object.assign({}, was[d] || {}); delete w.by; delete w.at; w.state = w.state || 'draft';
        const c = st.status[d] || {}; ['first', 'last'].forEach((k) => { if (c[k] || !w[k]) delete w[k]; }); // 처음 요구액은 서버에 있는 것을 지켜요
        if (c.state !== w.state || (c.limit == null ? null : c.limit) !== (w.limit == null ? null : w.limit)) await store.setStatus(y, d, w);
      }
      if (!dept && s.req.config) await store.saveConfig(y, s.req.config);
      if (!dept && withLocal && s.local) {
        if (EMBED) tellParent({ rq: 'snap-local', raw: s.local });
        else { try { const o = JSON.parse(s.local); o.savedAt = new Date().toISOString(); localStorage.setItem(LOCAL_KEY, JSON.stringify(o)); } catch (e) { /* 무시 */ } }
      }
      saving(false);
      toast('"' + s.name + '"' + (dept ? ' (' + deptName(dept) + ')' : '') + '으로 되돌렸어요. 줄 ' + put.length + '개 고침' + (del.length ? ', ' + del.length + '개 지움' : '') + '.', before ? { label: '되돌리기 취소', fn: () => snapRestore(before.id, dept, withLocal) } : null);
    } catch (e) { fail(e); }
    if (!$('#snap-modal').hidden) renderSnaps();
  }
  function snapFile(s) {
    const blob = new Blob([JSON.stringify(Object.assign({ type: 'budget-snap' }, s))], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = '복원점_' + st.year + '_' + String(s.name).replace(/[\\/:*?"<>|\s]+/g, '_') + '_' + String(s.at).slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function snapImport(f) {
    let o = null; try { o = JSON.parse(await f.text()); } catch (e) { o = null; }
    if (!o || o.type !== 'budget-snap' || !o.req || !Array.isArray(o.req.rows)) { toast('복원점 파일이 아니에요.'); return; }
    if (+o.year !== st.year) { toast(o.year + '학년도 복원점이에요. 지금은 ' + st.year + '학년도예요.'); return; }
    delete o.type; delete o.id; o.kind = 'file';
    await Snaps.put(o); renderSnaps(); toast('"' + o.name + '" 복원점을 불러왔어요.');
  }
  let snapOpenId = null;
  async function renderSnaps() {
    const L = await Snaps.list(st.year);
    $('#snap-count').textContent = st.year + '학년도 · ' + L.length + '개';
    const opts = '<option value="">전체</option>' + expDepts().map((d) => '<option value="' + esc(d.id) + '">' + esc(d.name) + '만</option>').join('');
    $('#snap-list').innerHTML = L.length ? L.map((x) => '<div class="snap-it' + (x.id === snapOpenId ? ' open' : '') + '" data-id="' + esc(x.id) + '"><div class="snap-main"><b>' + esc(x.name) + '</b>' + (SNAP_KIND[x.kind] ? '<span class="chip sm">' + SNAP_KIND[x.kind] + '</span>' : '') + '<small>' + esc(snapWhen(x.at)) + ' · 줄 ' + (x.n || 0) + ' · ' + won(x.total || 0) + '</small></div>' +
      '<div class="snap-act"><button class="btn small" data-a="open">되돌리기…</button><button class="btn small ghost" data-a="file" title="파일로 내려받기">파일</button><button class="icon" data-a="del" title="지우기">×</button></div>' +
      (x.id === snapOpenId ? '<div class="snap-go"><label>범위 <select data-k="dept">' + opts + '</select></label>' + (x.hasLocal ? '<label class="snap-loc"><input type="checkbox" data-k="local" checked> 편성 도우미 작업(세입·학교 정보·일정)도</label>' : '') + '<span class="snap-diff muted small"></span><button class="btn small danger" data-a="go">이 시점으로 되돌리기</button></div>' : '') + '</div>').join('')
      : '<p class="muted snap-empty">아직 없어요. 이름을 적고 <b>지금 저장</b>을 누르세요.</p>';
    if (snapOpenId) snapPreview();
  }
  async function snapPreview() {
    const it = $('#snap-list .snap-it.open'); if (!it) return;
    const dept = $('select[data-k="dept"]', it).value; const loc = $('.snap-loc', it); if (loc) loc.hidden = !!dept;
    const s = await Snaps.get(it.dataset.id); if (!s) return; const d = snapDiff(s, dept);
    const el = $('.snap-diff', it); el.textContent = d.put.length + d.del.length ? '지금과 다른 줄 ' + (d.put.length + d.del.length) + '개' : '줄은 지금과 같아요';
  }
  /* ---------------- 휴지통: 지운 줄 · 빼 달라는 줄 (행정실) ---------------- */
  const trashSel = new Set();
  function trashCount() { const el = $('#av-trash-note'); if (!el) return; const n = st.rows.filter((r) => live(r) && r.delReq).length; el.hidden = !n; if (n) el.innerHTML = '선생님이 빼 달라는 줄이 <b>' + n + '개</b> 있어요. <button class="btn small primary" data-trash-open>휴지통에서 보기</button>'; }
  function renderTrash() {
    const when = (v) => { if (!v) return ''; const t = v && v.toDate ? v.toDate() : new Date(v); return isNaN(t) ? '' : t.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
    const tm = (v) => { if (!v) return 0; const t = v && v.toDate ? v.toDate() : new Date(v); return +t || 0; };
    const line = (r, extra) => '<label class="tr-it"><input type="checkbox" data-tid="' + esc(r.id) + '"' + (trashSel.has(r.id) ? ' checked' : '') + '><span class="tr-d">' + esc(deptName(r.dept)) + '</span><span class="tr-s">' + esc(r.s || '') + ' › ' + esc(r.item || '') + (r.basis ? ' <small>' + esc(r.basis) + '</small>' : '') + (rowAllocs(r).length ? ' <span class="chip sm">' + esc(AN0()) + '</span>' : '') + '</span><b class="tr-a">' + won(amt(r)) + '</b><span class="tr-w">' + extra + '</span></label>';
    const req = st.rows.filter((r) => live(r) && r.delReq).sort((a, b) => String(b.delReqAt || '').localeCompare(String(a.delReqAt || '')));
    const del = st.rows.filter((r) => r.deleted && r.dept !== REV).sort((a, b) => tm(b.updatedAt) - tm(a.updatedAt));
    $('#trash-count').textContent = '빼 달라는 줄 ' + req.length + ' · 지운 줄 ' + del.length;
    $('#trash-list').innerHTML =
      '<h6>선생님이 빼 달라는 줄 ' + req.length + '</h6>' + (req.length ? req.map((r) => line(r, esc(r.delReq) + ' · ' + when(r.delReqAt))).join('') + '<div class="tr-btns"><button class="btn primary small" data-tr="ok">고른 줄 빼기</button><button class="btn small" data-tr="no">고른 요청 거절(그대로 두기)</button></div>' : '<p class="muted small">없어요.</p>') +
      '<h6>지운 줄 ' + del.length + ' <small class="muted">(누가 · 언제 지웠나, 최근 것부터)</small></h6>' + (del.length ? '<div class="tr-btns"><button class="btn small" data-tr="all">모두 고르기</button><button class="btn primary small" data-tr="back">고른 줄 되살리기</button></div>' + del.slice(0, 400).map((r) => line(r, esc(personName(r.updatedBy) || r.updatedBy || '') + ' · ' + when(r.updatedAt))).join('') : '<p class="muted small">없어요.</p>');
  }
  function openTrash() {
    if (!st.admin) return; const m = $('#trash-modal');
    if (!m.dataset.bound) {
      m.dataset.bound = '1';
      $('#trash-close').onclick = () => { m.hidden = true; };
      m.addEventListener('mousedown', (e) => { if (e.target === m) m.hidden = true; });
      m.addEventListener('change', (e) => { const c = e.target.closest('[data-tid]'); if (!c) return; if (c.checked) trashSel.add(c.dataset.tid); else trashSel.delete(c.dataset.tid); });
      m.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-tr]'); if (!b) return; const k = b.dataset.tr;
        if (k === 'all') { st.rows.filter((r) => r.deleted && r.dept !== REV).forEach((r) => trashSel.add(r.id)); renderTrash(); return; }
        const pickRows = (f) => st.rows.filter((r) => trashSel.has(r.id) && f(r));
        let ch = [], label = '';
        if (k === 'back') { ch = pickRows((r) => r.deleted).map((r) => [r.id, { deleted: true }, { deleted: false }]); label = '지운 줄 되살림'; }
        if (k === 'ok') { ch = pickRows((r) => live(r) && r.delReq).map((r) => [r.id, { deleted: false, delReq: r.delReq, delReqAt: r.delReqAt || null }, { deleted: true, delReq: null, delReqAt: null }]); label = '빼 달라는 줄 뺌'; }
        if (k === 'no') { ch = pickRows((r) => live(r) && r.delReq).map((r) => [r.id, { delReq: r.delReq, delReqAt: r.delReqAt || null }, { delReq: null, delReqAt: null }]); label = '빼 달라는 요청 거절'; }
        if (!ch.length) { toast('먼저 줄을 골라 주세요.'); return; }
        pushHist({ label: label + '(' + ch.length + '줄)', rows: ch });
        try { await store.updateRows(st.year, ch.map(([x, , p2]) => [x, p2])); ch.forEach(([x]) => trashSel.delete(x)); toast(label + ': ' + ch.length + '줄. 되돌리기로 취소할 수 있어요.'); } catch (er) { fail(er); }
        renderTrash();
      });
    }
    m.hidden = false; renderTrash();
  }
  /* ---------------- 처음 요구액(행정실): 부서가 확정한 순간의 금액. 조정 결과 문서·엑셀이 지금 금액과 견줘요 ---------------- */
  const firstOff = (r) => deferred(r) || r.dept === REV;
  const firstPack = (rows, src, o) => ReqFirst.pack(rows, Object.assign({ amt, formula: C.formula, off: firstOff, by: myName() || myEmail(), src }, o || {}));
  const firstCompare = () => ReqFirst.compare({ rows: st.rows.filter((r) => r.dept !== REV), status: st.status, depts: expDepts().map((d) => d.id), amt, formula: C.formula, off: firstOff });
  function firstNote() {
    const el = $('#av-first'); if (!el) return; const ds = expDepts().filter((d) => deptRows(d.id).length); const no = ds.filter((d) => !ReqFirst.has(st.status[d.id])).length;
    // 아직 한 곳도 확정하지 않았으면 알리지 않아요(확정할 때 저절로 남아요)
    el.hidden = !no || no === ds.length && !ds.some((d) => statusOf(d.id) !== 'draft'); if (el.hidden) return;
    el.innerHTML = '<b>' + WD.first + '</b>이 없는 부서가 <b>' + no + '곳</b> 있어요. <button class="btn small" data-first-open>처음 요구액 남기기</button>';
  }
  const firstSt = { sel: null, at: '', rows: null, busy: false };
  const firstRows = () => firstSt.rows || st.rows; // 고른 날짜가 있으면 그때 줄, 아니면 지금 줄
  const sumOwn = (rows) => rows.reduce((a, r) => a + amtB(r), 0);
  function renderFirst() {
    const ds = expDepts().filter((d) => deptRows(d.id).length || ReqFirst.has(st.status[d.id])); if (!firstSt.sel) firstSt.sel = new Set(ds.filter((d) => !ReqFirst.has(st.status[d.id])).map((d) => d.id));
    const past = firstRows(); const cell = (p) => (p ? fmt(p.sum) + '<small class="muted">' + esc(snapWhen(p.at)) + '</small>' : '<span class="muted">없음</span>');
    $('#first-list').innerHTML = '<table class="grid first-t"><thead><tr><th></th><th>부서</th><th>상태</th><th class="num">' + WD.first + '</th><th class="num">' + WD.state.confirmed + '</th><th class="num">지금</th><th class="num">처음보다</th><th class="num">남길 금액</th></tr></thead><tbody>' + ds.map((d) => {
      const s = st.status[d.id] || {}; const f = ReqFirst.has(s) ? s.first : null; const l = s.last && ReqFirst.unpack(s.last) ? s.last : null; const now = sumOwn(deptRows(d.id)); const k = f ? now - f.sum : null; const on = firstSt.sel.has(d.id);
      return '<tr><td><input type="checkbox" data-first="' + esc(d.id) + '"' + (on ? ' checked' : '') + ' aria-label="' + esc(d.name) + ' 고르기"></td><td><b>' + esc(d.name) + '</b></td><td><span class="pill ' + STATUS[statusOf(d.id)][1] + '">' + STATUS[statusOf(d.id)][0] + '</span></td><td class="num">' + cell(f) + '</td><td class="num">' + cell(l) + '</td><td class="num">' + fmt(now) + '</td><td class="num">' + (k == null ? '' : k ? '<b class="' + (k < 0 ? 'down' : 'up') + '">' + (k > 0 ? '+' : '') + fmt(k) + '</b>' : '0') + '</td><td class="num">' + (on ? '<b>' + fmt(sumOwn(past.filter((r) => r.dept === d.id && live(r)))) + '</b>' : '') + '</td></tr>'; }).join('') + '</tbody></table>';
    const n = firstSt.sel.size; $('#first-save').disabled = !n || firstSt.busy; $('#first-save').textContent = '고른 ' + n + '개 부서 남기기';
    $('#first-when').textContent = firstSt.rows ? snapWhen(firstSt.at) + ' 금액으로 남겨요.' : '지금 금액으로 남겨요.';
  }
  async function firstWhen() {
    const v = $('#first-at').value; firstSt.at = ''; firstSt.rows = null; if (!v) { renderFirst(); return; }
    const t = new Date(v); if (isNaN(t)) return; if (t > new Date()) { toast('지난 날짜와 시각을 골라 주세요.'); $('#first-at').value = ''; renderFirst(); return; }
    firstSt.busy = true; $('#first-when').textContent = '그때 금액을 찾고 있어요…'; $('#first-save').disabled = true;
    try { const logs = await store.logSince(st.year, t.toISOString()); if ($('#first-at').value !== v) return; firstSt.at = t.toISOString(); firstSt.rows = ReqFirst.rewind(st.rows, logs, firstSt.at); } catch (e) { fail(e); $('#first-at').value = ''; }
    firstSt.busy = false; renderFirst();
  }
  async function firstSave() {
    const ids = [...firstSt.sel]; if (!ids.length || firstSt.busy) return;
    const old = ids.filter((d) => ReqFirst.has(st.status[d])); if (old.length && !confirm('이미 처음 요구액이 있는 부서예요: ' + old.map(deptName).join(', ') + '\n새 금액으로 바꿀까요?')) return;
    const past = firstRows(); const at = firstSt.at || new Date().toISOString(); firstSt.busy = true; renderFirst(); let n = 0;
    try { for (const d of ids) { await store.setStatus(st.year, d, { state: statusOf(d), first: firstPack(past.filter((r) => r.dept === d), firstSt.rows ? '지난 금액' : '행정실', { at }) }); n++; } toast(n + '개 부서의 처음 요구액을 남겼어요. 요구서 금액은 그대로예요.'); firstSt.sel = null; } catch (e) { fail(e); }
    firstSt.busy = false; renderFirst();
  }
  function openFirst() {
    if (!st.admin) return; const m = $('#first-modal');
    if (!m.dataset.bound) {
      m.dataset.bound = '1'; const close = () => { m.hidden = true; };
      $('#first-close').onclick = close; m.addEventListener('mousedown', (e) => { if (e.target === m) close(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) close(); });
      m.addEventListener('change', (e) => { const c = e.target.closest('[data-first]'); if (c) { if (c.checked) firstSt.sel.add(c.dataset.first); else firstSt.sel.delete(c.dataset.first); renderFirst(); } else if (e.target.id === 'first-at') firstWhen(); });
      $('#first-save').onclick = firstSave;
    }
    flushAll(); firstSt.sel = null; firstSt.at = ''; firstSt.rows = null; $('#first-at').value = ''; m.hidden = false; renderFirst();
  }
  function openSnap() {
    if (!st.admin) { toast('행정실만 쓸 수 있어요.'); return; }
    if (!window.Snaps || !Snaps.ok) { toast('이 브라우저는 복원점을 저장할 수 없어요.'); return; }
    const m = $('#snap-modal');
    if (!m.dataset.bound) {
      m.dataset.bound = '1';
      const close = () => { m.hidden = true; snapOpenId = null; if (!document.body.classList.contains('rq-sheet')) tellParent({ rq: 'modal', open: false }); };
      $('#snap-close').onclick = close;
      m.addEventListener('click', (e) => { if (e.target === m) close(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) close(); });
      const saveNow = () => { const n = $('#snap-name').value.trim(); if (!n) { $('#snap-name').focus(); toast('이름을 적어 주세요.'); return; } snapSave(n, 'named').then((o) => { if (o) { $('#snap-name').value = ''; toast('"' + o.name + '" 복원점을 저장했어요.'); } }); };
      $('#snap-save').onclick = saveNow;
      $('#snap-name').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) saveNow(); });
      $('#snap-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) snapImport(f); });
      $('#snap-list').addEventListener('change', (e) => { if (e.target.dataset.k === 'dept') snapPreview(); });
      $('#snap-list').addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-a]'); if (!b) return; const id = b.closest('.snap-it').dataset.id;
        if (b.dataset.a === 'open') { snapOpenId = snapOpenId === id ? null : id; renderSnaps(); }
        if (b.dataset.a === 'file') { const s = await Snaps.get(id); if (s) snapFile(s); }
        if (b.dataset.a === 'del') { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '지울까요?'; b.classList.add('sure'); return; } await Snaps.del(id); renderSnaps(); }
        if (b.dataset.a === 'go') {
          const it = b.closest('.snap-it'); const dept = $('select[data-k="dept"]', it).value; const lc = $('input[data-k="local"]', it);
          if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = (dept ? deptName(dept) + ' 줄을' : '전체를') + ' 정말 되돌릴까요?'; return; }
          b.disabled = true; snapOpenId = null; await snapRestore(id, dept, !!(lc && lc.checked));
        }
      });
    }
    m.hidden = false; tellParent({ rq: 'modal', open: true }); renderSnaps(); setTimeout(() => $('#snap-name').focus(), 50);
  }
  function renderAdmin() {
    // '세입' 칸은 세입을 편성 도우미 세입 탭에서만 넣게 된 뒤로 안 써요. 줄이 없으면 관리 화면에서 안 보여요(자료는 그대로)
    const ds = depts().filter((d) => d.id !== REV || deptRows(REV).length);
    const ap = $('#ad-approval'); if (document.activeElement !== ap) ap.value = (st.config && st.config.approval) || '';
    renderDepts(ds);
    // 업무분장표가 아닌 파일에서 잘못 들어온 부서(예: '…학교장송부', '예산교부', '외부')
    const junk = ds.filter((d) => d.id !== REV && !C.okDept(String(d.name || '').replace(/\s+/g, '')) && d.name !== '새 부서');
    const tb = $('#ad-twin-dept'); if (tb) { const n = deptTwins().length; tb.hidden = !n; tb.textContent = '같은 부서 ' + n + '쌍 합치기'; }
    const jb = $('#ad-junk-dept'); if (jb) { jb.hidden = !junk.length; jb.textContent = '잘못 들어온 부서 ' + junk.length + '개 정리'; }
    const L = st.allowList;
    $('#ad-count').textContent = L.length + '명';
    $('#ad-cat-count').textContent = subCat().length ? '세부사업 ' + subCat().length + '개 · 세부항목 ' + subCat().reduce((a, x) => a + x.items.length, 0) + '개' : '아직 안 올렸어요';
    renderCatMiss(); renderStd();
    const R = st.requests;
    $('#ad-requests').hidden = !R.length && !st.reqErr;
    $('#ad-requests').innerHTML = st.reqErr ? '<p class="small">승인 대기 목록을 보려면 <b>연결 설정 → 규칙 복사하고 이 페이지 열기</b>로 보안 규칙을 한 번 더 붙여 넣어 주세요(승인 요청 기능이 새로 들어갔어요).</p>' :
      '<b>승인 대기 ' + R.length + '명</b><span class="muted small"> 명단에 없는 계정이 로그인을 시도했어요. 학교 선생님이 맞으면 부서를 골라 승인하세요.</span>' +
      R.map((r) => '<div class="rq-req" data-e="' + esc(r.email) + '"><b>' + esc(r.name || '(이름 없음)') + '</b><span class="muted small">' + esc(r.email) + '</span><select data-k="dept"><option value="">부서 없이</option>' + ds.map((d) => '<option value="' + d.id + '">' + esc(d.name) + '</option>').join('') + '</select><button class="btn small primary" data-act="ok">승인</button><button class="btn small ghost" data-act="no">거절</button></div>').join('');
    $('#ad-allow').innerHTML = '<thead><tr><th>이름</th><th>이메일</th>' + ds.map((d) => '<th class="c" title="' + esc(d.name) + '">' + esc(d.name.replace(/부$/, '').replace(/^(\d)학년$/, '$1학년')) + '</th>').join('') + '<th class="c" title="교감선생님처럼 부서별 한도를 나누고 요구서를 고치는 사람">조정</th><th class="c" title="담당자가 아니어도 줄 완료를 눌러요(교장·교감·실장)">완료 대신</th><th class="c">관리</th><th></th></tr></thead><tbody>' +
      L.map((p) => '<tr data-e="' + esc(p.email) + '"><td><input data-k="name" value="' + esc(p.name || '') + '"></td><td class="muted small">' + esc(p.email) + akaOf(p.email).map((a) => '<div class="aka">또는 ' + esc(a) + '</div>').join('') + '<button type="button" class="link-btn aka-add" data-act="aka" title="이 사람이 다른 주소로도 들어와요">+ 다른 주소</button></td>' +
        ds.map((d) => '<td class="c"><input type="checkbox" data-dept="' + d.id + '"' + ((p.depts || []).includes(d.id) ? ' checked' : '') + '></td>').join('') +
        '<td class="c"><input type="checkbox" data-k="mid"' + (p.mid ? ' checked' : '') + '></td>' +
        '<td class="c"><input type="checkbox" data-k="boss"' + (p.boss || p.admin ? ' checked' : '') + (p.admin ? ' disabled title="관리자는 늘 돼요"' : '') + '></td>' +
        '<td class="c"><input type="checkbox" data-k="admin"' + (p.admin ? ' checked' : '') + (p.email === st.user.email ? ' disabled' : '') + '></td><td>' + (p.email === st.user.email ? '' : '<button class="icon" data-act="del" title="명단에서 빼기">×</button>') + '</td></tr>').join('') + '</tbody>';
    renderDups();
    const R0 = roster();
    if (R0.length) $('#ad-allow tbody').insertAdjacentHTML('beforeend', R0.map((p, i) => '<tr class="pend" data-pend="' + i + '"><td>' + esc(p.name) + '</td><td><input data-k="pemail" placeholder="이메일 적으면 로그인 돼요"></td>' +
      ds.map((d) => '<td class="c"><input type="checkbox" data-pdept="' + d.id + '"' + ((p.depts || []).includes(d.id) ? ' checked' : '') + '></td>').join('') + '<td></td><td></td><td></td><td><button class="icon" data-act="pdel" title="명단에서 빼기">×</button></td></tr>').join(''));
    $('#ad-count').textContent = L.length + '명' + (R0.length ? ' · 이메일 기다림 ' + R0.length + '명' : '');
    renderConn();
  }
  /** 이메일 없이 이름·부서만 먼저 넣어 둔 사람(이메일을 적으면 로그인 명단으로 옮겨요). 파이어베이스 설정 문서에만 있어요 */
  const roster = () => (st.config && Array.isArray(st.config.roster) ? st.config.roster : []);
  const saveRoster = (list) => store.saveConfig(st.year, { roster: list });
  // 부서와 부서장: 직접 적기(이름은 한글·영문·숫자만), 행정실·행정실(인건비)는 기본 부서로 맨 아래 고정
  const BUILT = C.BUILTIN_DEPTS;
  const isBuilt = (d) => BUILT.includes(d.name);
  const kindOf = (d) => (isBuilt(d) ? '기본' : d.id === REV ? '세입' : d.kind || (/과$/.test(d.name) ? '교과' : '부서'));
  let deptFocus = null; let builtAsked = false; let prevHeads = null; let prevHeadsYear = null;
  /** 작년 부서장을 한 번 읽어 두고(이름이 같은 부서) 부서장 칸 목록 맨 위에 둬요 */
  function loadPrevHeads() {
    if (prevHeadsYear === st.year) return; prevHeadsYear = st.year; prevHeads = null;
    let un = null; let done = false;
    try { un = store.watchConfig(st.year - 1, (c) => { if (done) return; done = true; const m = {}; ((c && c.depts) || []).forEach((d) => { if (d.head) m[C.key(d.name)] = d.head; }); prevHeads = m; if (un) setTimeout(() => un(), 0); if (st.view === 'admin' && Object.keys(m).length) renderAdmin(); }, () => {}); } catch (e) { /* 작년 자료 없음 */ }
  }
  function renderDepts(ds) {
    loadPrevHeads();
    const main = ds.filter((d) => !isBuilt(d) && d.id !== REV); const rev = ds.find((d) => d.id === REV);
    const need = main.concat(BUILT.map((n) => ds.find((d) => d.name === n)).filter(Boolean));
    const heads = need.filter((d) => (d.head || '').trim()).length;
    const pc = $('#ad-dept-count'); if (pc) { pc.textContent = '필수 · ' + need.length + '개 중 부서장 ' + heads + '명'; pc.className = 'pill ' + (heads === need.length ? 'ok' : 'warn'); }
    // 부서장 고르기 목록: 그 부서의 사업관리카드 담당자 → 작년 부서장 → 로그인 명단(직접 적어도 돼요)
    const ex = ((adminState() || {}).expense) || []; const names = {};
    ex.forEach((e) => { const o = String(e.owner || '').replace(/\s+/g, ''); if (!o || !e.dept) return; const k = C.key(e.dept); (names[k] = names[k] || {})[o] = (names[k][o] || 0) + 1; });
    const people = st.allowList.map((p) => String(p.name || '').replace(/\s+/g, '')).concat(roster().map((p) => p.name)).filter(Boolean);
    const lastHead = (d) => (prevHeads && prevHeads[C.key(d.name)]) || '';
    const opts = (d) => { const own = Object.entries(names[C.key(d.name)] || {}).sort((a, b) => b[1] - a[1]).map((x) => x[0]); const lh = lastHead(d); return [...new Set((lh ? [lh] : []).concat(own, people))]; };
    const headIn = (d) => '<input data-k="head" list="ad-h-' + esc(d.id) + '" value="' + esc(d.head || '') + '" placeholder="' + (d.id === REV ? '세입 담당' : lastHead(d) ? '작년: ' + esc(lastHead(d)) : '부서장 고르기') + '"' + (d.id === REV || (d.head || '').trim() ? '' : ' class="need"') + '>' +
      '<datalist id="ad-h-' + esc(d.id) + '">' + opts(d).map((n) => '<option value="' + esc(n) + '">').join('') + '</datalist>';
    const row = (d) => '<div class="dept-row" data-id="' + d.id + '"><span class="dr-ic">' + (isBuilt(d) || d.id === REV ? '🔒' : '') + '</span>' +
      (isBuilt(d) || d.id === REV ? '<input value="' + esc(d.name) + '" readonly tabindex="-1">' : '<input data-k="name" value="' + esc(d.name) + '" placeholder="부서 이름">') +
      (isBuilt(d) || d.id === REV ? '<span class="dr-kind' + (d.name === '행정실(인건비)' ? ' v' : '') + '">' + (d.name === '행정실(인건비)' ? '기본 · 인건비' : kindOf(d)) + '</span>' :
        '<select data-k="kind"><option' + (kindOf(d) === '부서' ? ' selected' : '') + '>부서</option><option' + (kindOf(d) === '교과' ? ' selected' : '') + '>교과</option></select>') +
      headIn(d) + (isBuilt(d) || d.id === REV ? '<span></span>' : '<button class="icon" data-act="del-dept" title="부서 삭제">×</button>') + '</div>';
    const miss = BUILT.filter((n) => !ds.some((d) => d.name === n));
    $('#ad-depts').innerHTML = '<div class="dept-row dr-h"><span></span><span>부서 이름</span><span>종류</span><span>부서장</span><span></span></div>' +
      main.map(row).join('') + (rev ? row(rev) : '') + BUILT.map((n) => { const d = ds.find((x) => x.name === n); return d ? row(d) : '<div class="dept-row"><span class="dr-ic">🔒</span><input value="' + esc(n) + '" readonly tabindex="-1"><span class="dr-kind">기본</span><button class="btn small" data-act="add-built" data-n="' + esc(n) + '">넣기</button><span></span></div>'; }).join('') +
      '';
    // 새로 세우는 학교(자동 채우기 켠 학교)는 빠진 기본 부서를 한 번 넣어 둬요. 호남중은 손대지 않아요
    if (miss.length && SITE.auto && st.admin && !builtAsked) { builtAsked = true; addBuilt(miss); }
    if (deptFocus) { const el = $('#ad-depts .dept-row[data-id="' + deptFocus + '"] input[data-k="name"]'); deptFocus = null; if (el) { el.focus(); el.select(); } }
    renderDutyCand();
  }
  function addBuilt(names) {
    const list = depts().slice(); names.forEach((n, i) => { if (!list.some((d) => d.name === n)) list.push({ id: 'd' + Date.now().toString(36) + 'b' + i, name: n, head: '' }); });
    return store.saveConfig(st.year, { depts: list }).catch(fail);
  }
  /** 같은 부서가 이름만 달라 둘로 나뉜 것: 한쪽이 줄이 없을 때만 합쳐요(줄 있는 쪽 이름을 남기고 부서장은 비어 있으면 가져와요) */
  function deptTwins() {
    const ds = depts().filter((d) => d.id !== REV && !isBuilt(d)); const out = []; const used = new Set();
    ds.forEach((a, i) => ds.slice(i + 1).forEach((b) => {
      if (used.has(a.id) || used.has(b.id)) return;
      const how = C.likeDept(a.name, b.name); if (how !== 'same') return; // 글자만 겹치는 것(국어↔외국어)은 짝으로 안 봐요
      const na = deptRows(a.id).length; const nb = deptRows(b.id).length; if (na && nb) return;
      const keep = na || (!nb && a.head) ? a : b; const drop = keep === a ? b : a;
      used.add(a.id); used.add(b.id); out.push({ keep, drop, how });
    }));
    return out;
  }
  /** 합칠 짝 고르기: 확실한 짝만 미리 체크, '이름 비슷'은 사람이 골라야 들어가요 */
  function openTwins(btn) {
    closeCatPop(); const all = deptTwins(); if (!all.length) return;
    const pop = document.createElement('div'); pop.id = 'cat-pop'; pop.className = 'cat-pop send-pop twin-pop';
    pop.innerHTML = popX + '<p>같은 부서로 보이는 짝이에요. 합칠 것만 체크하세요. 왼쪽 이름이 남고 오른쪽은 지워져요(오른쪽은 요구 줄이 없어요).</p>' +
      all.map((t, i) => '<label class="twin-it"><input type="checkbox" data-tw="' + i + '"' + (t.how === 'same' ? ' checked' : '') + '><span>' + esc(t.keep.name) + ' ← ' + esc(t.drop.name) + (t.drop.head && !t.keep.head ? ' <small>(부서장 ' + esc(t.drop.head) + ')</small>' : '') + (t.how === 'maybe' ? ' <small class="warn">이름만 비슷</small>' : '') + '</span></label>').join('') +
      '<div class="actions"><button class="btn small primary" data-tw-go>고른 짝 합치기</button></div>';
    document.body.appendChild(pop);
    placePop(pop, btn, 'left');
    setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
    pop.onclick = (e) => {
      if (!e.target.closest('[data-tw-go]')) return;
      const pick = [...pop.querySelectorAll('[data-tw]:checked')].map((x) => all[+x.dataset.tw]); closeCatPop();
      if (pick.length) mergeTwins(pick).catch(fail);
    };
  }
  async function mergeTwins(tw) {
    if (!tw || !tw.length) return;
    const drop = new Map(tw.map((t) => [t.drop.id, t.keep.id]));
    const list = depts().filter((d) => !drop.has(d.id)).map((d) => { const t = tw.find((x) => x.keep.id === d.id); return t && !d.head && t.drop.head ? Object.assign({}, d, { head: t.drop.head }) : d; });
    const dm = Object.assign({}, deptMap()); tw.forEach((t) => { dm[C.key(t.drop.name)] = t.keep.id; });
    const ro = roster().map((p) => Object.assign({}, p, { depts: [...new Set((p.depts || []).map((x) => drop.get(x) || x))] }));
    await store.saveConfig(st.year, Object.assign({ depts: list, deptMap: dm }, roster().length ? { roster: ro } : {}));
    for (const p of st.allowList) {
      if (!(p.depts || []).some((x) => drop.has(x))) continue;
      const nd = [...new Set((p.depts || []).map((x) => drop.get(x) || x))];
      await store.setAllow(p.email, Object.assign({}, p, { email: undefined, depts: nd }));
    }
    toast('부서 ' + tw.length + '쌍을 합쳤어요.');
  }
  /** 줄이 있는 부서 지우기: 줄을 고른 부서로 모두 옮긴 뒤 지워요(담당자·통합교부 연결·산출식은 그대로 따라가요) */
  function openMoveDel(btn, id) {
    closeCatPop(); const rows = deptRows(id); const name = deptName(id);
    const pop = document.createElement('div'); pop.id = 'cat-pop'; pop.className = 'cat-pop send-pop';
    pop.innerHTML = popX + '<p>' + esc(name) + '에 요구 줄 ' + rows.length + '개가 있어요. 어느 부서로 옮기고 지울까요?</p>' +
      expDepts().filter((d) => d.id !== id).map((d) => '<button data-to="' + esc(d.id) + '">' + esc(d.name) + (C.likeDept(d.name, name) === 'same' ? ' <small>같은 부서?</small>' : '') + '</button>').join('');
    pop.style.maxHeight = '440px'; document.body.appendChild(pop);
    placePop(pop, btn, 'right');
    setTimeout(() => document.addEventListener('mousedown', catOut, true), 0);
    pop.onclick = async (e) => {
      const x = e.target.closest('button[data-to]'); if (!x) return; const to = x.dataset.to; closeCatPop();
      if (!confirm(name + ' 줄 ' + rows.length + '개를 ' + deptName(to) + '(으)로 옮기고 ' + name + ' 부서를 지울까요?')) return;
      const base = Math.max(0, ...deptRows(to).map((q) => q.order || 0));
      const changes = rows.map((q, i) => [q.id, { dept: q.dept, order: q.order || 0 }, { dept: to, order: base + 1024 * (i + 1) }]);
      try {
        await store.updateRows(st.year, changes.map(([rid, , p2]) => [rid, p2]));
        changes.forEach(([rid, , p2]) => { const y = st.rows.find((q) => q.id === rid); if (y) Object.assign(y, p2); });
        const old = depts().find((d) => d.id === id) || {}; const list = depts().filter((d) => d.id !== id).map((d) => (d.id === to && !d.head && old.head ? Object.assign({}, d, { head: old.head }) : d));
        const ro = roster().map((p) => Object.assign({}, p, { depts: [...new Set((p.depts || []).map((q) => (q === id ? to : q)))] }));
        await store.saveConfig(st.year, Object.assign({ depts: list, deptMap: Object.assign({}, deptMap(), { [C.key(name)]: to }) }, roster().length ? { roster: ro } : {}));
        for (const p of st.allowList) { if (!(p.depts || []).includes(id)) continue; await store.setAllow(p.email, Object.assign({}, p, { email: undefined, depts: [...new Set(p.depts.map((q) => (q === id ? to : q)))] })); }
        toast(name + ' 줄 ' + rows.length + '개를 ' + deptName(to) + '(으)로 옮기고 지웠어요.');
      } catch (er) { fail(er); }
    };
  }
  /** 담당자 자동 채우기(사용자 12-15): 빈 담당자 줄만. ① 작년 사업관리카드 담당자 ② 업무분장표에서 업무가 가장 맞는 사람(같은 부서) ③ 부서장.
   *  명단(로그인·이메일 기다림)에 없는 사람(퇴직 등)은 건너뛰어요. 이메일이 아직 없는 사람은 이름만 붙여 두고, 이메일을 넣으면 연결돼요.
   *  ownerAuto·ownerSrc: 자동으로 넣은 값과 어디서 찾았는지(사람이 바꾸면 owner가 달라져 표시가 사라져요) */
  const nameKey = (n) => String(n || '').replace(/\s+/g, '');
  function personOf(name) {
    const n = nameKey(name); if (!n) return null;
    const a = st.allowList.find((x) => nameKey(x.name) === n); if (a) return { email: a.email, name: n };
    const r = roster().find((x) => x.name === n); return r ? { email: '', name: n } : null;
  }
  async function autoOwners(quiet) {
    const ex = ((adminState() || {}).expense) || []; const exById = {}; ex.forEach((e) => { if (e.id) exById[e.id] = e; });
    const bySub = {}; ex.forEach((e) => { if (!e.owner) return; const k = C.key(e.dept) + '|' + C.key(e.s) + '|' + C.key(e.item); (bySub[k] = bySub[k] || {})[nameKey(e.owner)] = ((bySub[k] || {})[nameKey(e.owner)] || 0) + 1; });
    const nm = nameMap(); const idOfName = {}; Object.entries(nm).forEach(([k, v]) => { (idOfName[v] = idOfName[v] || []).push(k); });
    const idx = (st.config && st.config.dutyIdx) || [];
    const n = { prev: 0, duty: 0, head: 0, none: 0, gone: 0 }; const changes = [];
    st.rows.filter((r) => live(r) && r.dept !== REV && !r.owner && !r.ownerName && !(quiet && r.ownerSrc)).forEach((r) => {
      let p = null; let src = '';
      const e = r.srcId && exById[r.srcId];
      let prevName = e && e.owner;
      if (!prevName) { const keys = idOfName[r.dept] || []; for (const k of keys) { const m = bySub[k + '|' + C.key(r.s) + '|' + C.key(r.item)]; if (m) { prevName = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; break; } } }
      if (prevName) { p = personOf(prevName); if (p) src = 'prev'; else n.gone++; }
      if (!p && idx.length) { const g = C.dutyGuess(r, idx, deptName(r.dept)); if (g) { p = personOf(g.name); if (p) src = 'duty'; } }
      if (!p) { const d = depts().find((x) => x.id === r.dept); p = d && personOf(d.head); if (p) src = 'head'; }
      if (!p) { n.none++; return; }
      n[src]++;
      changes.push([r.id, p.email ? { owner: p.email, ownerAuto: p.email, ownerSrc: src } : { ownerName: p.name, ownerAuto: p.name, ownerSrc: src }]);
    });
    if (!changes.length) { if (!quiet) toast('채울 빈 담당자 줄이 없어요.' + (n.none ? ' (찾지 못한 줄 ' + n.none + '개)' : '')); return; }
    for (let i = 0; i < changes.length; i += 200) await store.updateRows(st.year, changes.slice(i, i + 200));
    changes.forEach(([id, p]) => { const y = st.rows.find((q) => q.id === id); if (y) Object.assign(y, p); });
    toast('담당자 ' + changes.length + '줄을 채웠어요: 작년 ' + n.prev + ' · 업무분장표 추정 ' + n.duty + ' · 부서장 ' + n.head + (n.none ? ' · 못 찾음 ' + n.none : '') + (n.gone ? ' (작년 담당자가 명단에 없어 건너뛴 줄 ' + n.gone + ')' : '') + '.');
    renderView();
  }
  /** 새 부서는 기본 부서(맨 아래) 바로 위에 */
  function insertDept(list, d) { const i = list.findIndex((x) => isBuilt(x)); if (i < 0) list.push(d); else list.splice(i, 0, d); return list; }
  const deptTaken = (name, exceptId) => depts().some((d) => d.id !== exceptId && (d.name === name || C.key(d.name) === C.key(name)));
  // 업무분장표 후보(여러 파일 가능). 고른 것만 넣어요
  let dutyCand = null;
  function renderDutyCand() {
    const box = $('#ad-duty-cand'); if (!box) return;
    if (!dutyCand || !dutyCand.items.length) { box.hidden = true; box.innerHTML = ''; return; }
    const on = dutyCand.items.filter((x) => x.on).length;
    box.hidden = false;
    box.innerHTML = '<div class="dc-head"><b>업무분장표에서 찾은 후보</b><span class="muted small">' + dutyCand.files.map(esc).join(' · ') + '</span></div>' +
      '<p class="muted small">골라서 [넣기]를 누르면 위 표에 들어가요. 이미 있는 부서는 부서장만 바꿔요.</p><div class="dc-list">' +
      dutyCand.items.map((x, i) => '<label class="dc-it"><input type="checkbox" data-dc="' + i + '"' + (x.on ? ' checked' : '') + '><span>' + (x.from !== x.name ? '<s class="muted">' + esc(x.from) + '</s> → ' : '') + '<b>' + esc(x.name) + '</b></span><span>' + esc(x.head || '—') + '</span><span class="dc-note">' + esc(x.note) + '</span></label>').join('') +
      '</div><div class="actions"><button class="btn small primary" data-dc-go' + (on ? '' : ' disabled') + '>고른 ' + on + '개 넣기</button><button class="btn small ghost" data-dc-close>닫기</button></div>';
  }
  function dutyToCand(list, fileName) {
    const ds = depts(); const off = !!(list.official && list.official.length >= 3);
    const res = off ? C.dutyOfficial(list) : { list, dropped: [] };
    const src = res.list.map((x) => Object.assign({}, x, { ok: true })).concat(res.dropped.map((n) => Object.assign({}, list.find((y) => y.name === n) || { name: n }, { ok: false })));
    const items = (dutyCand && dutyCand.items) || [];
    src.forEach((x) => {
      const name = C.cleanDept(x.name); if (!name) return;
      const hit = ds.find((d) => C.key(d.name) === C.key(name)) || ds.find((d) => d.id !== REV && C.likeDept(d.name, name) === 'same');
      const notes = [];
      if (name !== x.name) notes.push(/\s/.test(x.name) && name === x.name.replace(/\s+/g, '') ? '띄어쓰기 뺌' : '특수문자 뺌');
      if (hit && hit.name !== name && C.likeDept(hit.name, name) === 'maybe') notes.push('이름 비슷 · 확인');
      if (hit) notes.push(hit.name === name ? ((hit.head || '') === (x.head || '') ? '이미 같아요' : hit.head ? '부서장 바꿈(' + hit.head + ')' : '부서장 넣기') : "'" + hit.name + "'에 합치기");
      if (!x.ok) notes.push('부장표에 없음');
      const it = { from: x.name, name: hit ? hit.name : name, head: x.head || '', id: hit ? hit.id : null, note: notes.join(' · '), on: x.ok && !(hit && (hit.head || '') === (x.head || '')) && !!(x.head || !hit) };
      const same = items.findIndex((y) => y.name === it.name);
      if (same >= 0) { if (!items[same].head && it.head) items[same] = it; } else items.push(it);
    });
    dutyCand = { files: ((dutyCand && dutyCand.files) || []).filter((f) => f !== fileName).concat([fileName]), items };
  }
  async function dutyApply() {
    const pick = dutyCand.items.filter((x) => x.on); const list = depts().map((d) => Object.assign({}, d)); let n = 0; let add = 0;
    pick.forEach((x, i) => {
      const hit = (x.id && list.find((d) => d.id === x.id)) || list.find((d) => d.name === x.name);
      if (hit) { if (x.head && hit.head !== x.head) { hit.head = x.head; n++; } } else { insertDept(list, { id: 'd' + Date.now().toString(36) + i, name: x.name, head: x.head }); add++; }
    });
    await store.saveConfig(st.year, { depts: list });
    let linked = 0;
    for (const p of st.allowList) {
      const ids = pick.filter((x) => x.head && x.head === (p.name || '').replace(/\s/g, '')).map((x) => (list.find((d) => d.name === x.name) || {}).id).filter(Boolean);
      const nd = [...new Set((p.depts || []).concat(ids))];
      if (nd.length !== (p.depts || []).length) { await store.setAllow(p.email, Object.assign({}, p, { email: undefined, depts: nd })); linked++; }
    }
    dutyCand = null; renderAdmin();
    toast((add ? '새 부서 ' + add + '개 · ' : '') + '부서장 ' + n + '명 반영' + (linked ? ' · 부서장 ' + linked + '명을 그 부서 담당으로' : ''));
  }
  /** 조정자가 조정할 부서를 열 수 있게, 명단의 담당 부서에 조정할 부서를 더해 둬요 */
  async function syncMid(ds) {
    for (const p of st.allowList.filter((x) => x.mid)) {
      const nd = [...new Set((p.depts || []).concat(ds))];
      if (nd.length !== (p.depts || []).length) await store.setAllow(p.email, { name: p.name || '', depts: nd, admin: !!p.admin, mid: true });
    }
  }
  function renderConn() {
    const cfg = firebaseConfig(); const owner = localStorage.getItem(OWNER_KEY) || (store.mode === 'firebase' ? st.user.email : '');
    const host = esc(location.hostname || 'inviqtux.github.io');
    const find = '<span class="find">못 찾겠으면 화면 맨 위 검색창에 <code>%</code> 입력</span>';
    const steps = [
      ['프로젝트 만들기', ['<a href="https://console.firebase.google.com/" target="_blank" rel="noopener">파이어베이스 콘솔</a>을 선생님 구글 계정으로 열기', '<em>프로젝트 만들기</em>(또는 <em>Firebase 프로젝트 시작하기</em>) 누르기', '이름은 <code>budget-req-2027</code>처럼 학교가 안 드러나게, Gemini·애널리틱스는 꺼도 됨', '요금제는 무료(Spark) 그대로']],
      ['로그인 켜기', ['왼쪽 메뉴 <em>보안(Security)</em> → <em>Authentication</em> → <em>시작하기</em>', '<em>로그인 방법</em> 탭에서 <em>Google</em> 누르고 <em>사용 설정</em> 스위치 켜기 → 지원 이메일에 선생님 메일 고르고 <em>저장</em>', '<em>새 제공업체 추가</em> → <em>이메일/비밀번호</em> → 위 스위치와 <em>이메일 링크(비밀번호 없는 로그인)</em> 스위치 둘 다 켜고 <em>저장</em>', '<em>설정</em> 탭 → <em>승인된 도메인</em> → <em>도메인 추가</em>에 <code>' + host + '</code>', find.replace('%', 'Authentication')]],
      ['데이터베이스 만들기', ['왼쪽 메뉴 <em>데이터베이스 및 스토리지(Databases &amp; Storage)</em> → <em>Firestore</em>', '<em>데이터베이스 만들기</em> 누르기 → 버전은 <em>Standard</em>', '위치는 <code>asia-northeast3 (Seoul)</code>', '<em>프로덕션 모드</em>로 시작 → <em>만들기</em>', find.replace('%', 'Firestore')]],
      ['보안 규칙 붙여 넣기', ['아래 <em>관리자 이메일</em>이 선생님 학교 메일인지 확인하고 <em>규칙 복사</em>(연결한 뒤에는 <em>규칙 복사하고 이 페이지 열기</em>)', 'Firestore 화면 위쪽 <em>규칙(Rules)</em> 탭 → 있던 글을 모두 지우고 붙여 넣기 → <em>게시</em>', '한 번만 하면 돼요. 담당자가 바뀌어도 다시 안 해요']],
      ['웹 앱 연결', ['왼쪽 맨 위 <em>프로젝트 개요</em> 옆 톱니 → <em>프로젝트 설정</em>', '아래쪽 <em>내 앱</em>에서 <code>&lt;/&gt;</code>(웹) 아이콘 → 앱 이름 아무거나(예: 요구서) → <em>앱 등록</em>(호스팅 체크는 안 함)', '나오는 <code>const firebaseConfig = { … };</code> 부분을 통째로 복사해 아래 칸에 붙여 넣고 <em>연결</em>']]
    ];
    $('#ad-conn').innerHTML = '<div class="card-head"><h3>연결 설정 <small>' + (store.mode === 'firebase' ? '파이어베이스 연결됨 · ' + esc(cfg && cfg.projectId) : '체험 모드') + '</small></h3>' + (store.mode === 'local' ? '<button class="btn small ghost" id="ad-reset-demo">체험 자료 지우기</button>' : '') + '</div>' +
      (store.mode === 'firebase' ? '<details class="rq-conn-more"><summary>처음 연결하는 방법 보기</summary>' : '') + '<ol class="rq-steps">' + steps.map((s) => '<li><b>' + s[0] + '</b><ul>' + s[1].map((x) => '<li>' + x + '</li>').join('') + '</ul></li>').join('') + '</ol>' + (store.mode === 'firebase' ? '</details>' : '') +
      '<div class="rq-field"><label>관리자 이메일</label><input id="ad-owner" value="' + esc(owner) + '" placeholder="선생님 학교 구글 이메일"><button class="btn small" id="ad-copy-rules">규칙 복사</button></div>' +
      (cfg && cfg.projectId ? '<div class="rq-field"><label>콘솔 계정</label><input id="ad-console-acct" value="' + esc(localStorage.getItem(CONSOLE_KEY) || owner) + '" placeholder="파이어베이스 콘솔에 들어가는 구글 계정"><button class="btn small primary" id="ad-copy-rules-open">규칙 복사하고 이 페이지 열기</button></div>' +
        '<p class="hint small">규칙이 바뀌었다는 안내가 오면 이 단추 하나만 누르세요. 규칙이 복사되고, 이 학교 규칙 페이지가 위 계정으로 새 탭에 열려요. 거기서 있던 글을 모두 지우고 붙여 넣은 뒤 <b>게시</b>를 누르면 끝이에요.</p>' : '') +
      '<div class="rq-field top"><label>firebaseConfig</label><textarea id="ad-cfg" rows="4" placeholder="const firebaseConfig = { apiKey: &quot;…&quot;, authDomain: &quot;…&quot;, projectId: &quot;…&quot;, … };">' + (cfg ? esc(JSON.stringify(cfg, null, 1)) : '') + '</textarea><button class="btn small primary" id="ad-connect">연결</button></div>' +
      (cfg ? '<div class="rq-field"><label>선생님용 주소</label><input readonly value="' + esc(teacherLink(cfg)) + '"><button class="btn small" id="ad-copy-link">주소 복사</button></div><p class="hint small">이 주소를 메신저로 보내면 선생님들은 로그인만 하면 돼요.' + (window.FIREBASE_CONFIG ? '' : ' 주소에 연결 정보가 들어 있어요(공개돼도 되는 값이고, 실제 접근은 허용 명단이 막아요).') + '</p>' : '') +
      '<p class="hint small">요금: 무료(Spark) 한도는 하루 읽기 5만·쓰기 2만 건이라 교직원 40명이 써도 1%도 안 써요. 자료는 구글 서버에 암호화되어 저장되고, 오가는 길도 HTTPS로 암호화돼요.</p>';
  }

  async function importDuty(file) {
    try {
      const xml = await readHwpxSection(file);
      const list = C.parseDuty(C.hwpxRows(xml));
      if ((list.length < 3 || !list.some((x) => x.head)) && !list.some((x) => x.name === '행정실' && x.head)) { toast('업무분장표가 아닌 것 같아요. 부서와 부장 이름이 있는 업무분장표 한글 파일(.hwpx)을 올려 주세요.'); tellParent({ rq: 'hub-duty-bad', name: file.name }); return; }
      // 사람별 업무 글은 담당자 찾기에 써요(이름은 파이어베이스 설정 문서에만)
      const idx = []; list.forEach((d) => (d.people || []).forEach((p) => { if (p.name && p.work) idx.push({ n: p.name, d: d.name, w: String(p.work).slice(0, 400) }); }));
      if (idx.length) { const keep = ((st.config && st.config.dutyIdx) || []).filter((x) => !idx.some((y) => y.n === x.n && y.d === x.d)); await store.saveConfig(st.year, { dutyIdx: keep.concat(idx) }); }
      dutyToCand(list, file.name);
      if (st.view !== 'admin') go('admin'); else renderAdmin();
      tellParent({ rq: 'hub-duty-cand', n: dutyCand.items.length });
      toast('업무분장표에서 부서 후보 ' + dutyCand.items.length + '개를 찾았어요. 관리 화면 아래에서 골라 넣어 주세요.');
    } catch (e) { fail(e); }
  }
  // .hwpx(zip)에서 Contents/section0.xml 꺼내기
  async function readHwpxSection(file) {
    const buf = new Uint8Array(await file.arrayBuffer()); const dv = new DataView(buf.buffer);
    let eocd = -1; for (let i = buf.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('hwpx 파일이 아니에요.');
    let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true);
    const out = [];
    for (let k = 0; k < n; k++) {
      const method = dv.getUint16(p + 10, true); const csize = dv.getUint32(p + 20, true); const nl = dv.getUint16(p + 28, true); const el = dv.getUint16(p + 30, true); const cl = dv.getUint16(p + 32, true); const off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl));
      if (/^Contents\/section\d+\.xml$/.test(name)) {
        const ln = dv.getUint16(off + 26, true); const le = dv.getUint16(off + 28, true); const data = buf.subarray(off + 30 + ln + le, off + 30 + ln + le + csize);
        let raw = data;
        if (method === 8) raw = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        out.push(new TextDecoder().decode(raw));
      }
      p += 46 + nl + el + cl;
    }
    return out.join('');
  }

  /* ---------------- 끌어서 순서 바꾸기 (마우스·터치) ---------------- */
  function bindDrag(grid) {
    let d = null;
    const side = $('#dv-subs');
    const line = document.createElement('div'); line.className = 'drop-line'; line.hidden = true; document.body.appendChild(line);
    const follow = document.createElement('div'); follow.className = 'follow-line'; follow.hidden = true; document.body.appendChild(follow); // 마우스를 그대로 따라오는 얇은 선
    const ghost = document.createElement('div'); ghost.className = 'drag-ghost'; ghost.hidden = true; document.body.appendChild(ghost);
    const SNAP = 30; // 이 거리 안으로 오면 띠가 놓일 자리에 딱 붙어요
    const scroller = () => (document.body.classList.contains('rq-sheet') ? $('#view-dept') : document.scrollingElement);
    const showLine = (y, x0, w, tag) => { line.hidden = false; line.style.top = (y - 1) + 'px'; line.style.left = x0 + 'px'; line.style.width = w + 'px'; line.innerHTML = tag ? '<span class="drop-tag">여기: ' + esc(tag) + '</span>' : ''; };
    function target(y) {
      if (d.kind === 'side') {
        const sr = side.getBoundingClientRect(); const x = sr.left + 6; const w = sr.width - 12;
        const bs = $$('button[data-sub]', side).filter((t) => t.dataset.sub !== '' && t.dataset.sub !== d.key);
        for (const t of bs) { const r = t.getBoundingClientRect(); if (y < r.top + r.height / 2) return { before: t.dataset.sub, y: r.top, x, w }; }
        const unk = $$('button[data-sub]', side).some((t) => t.dataset.sub === '' && t.previousElementSibling);
        const last = bs[bs.length - 1];
        return { before: unk ? '' : null, y: last ? last.getBoundingClientRect().bottom : sr.top, x, w };
      }
      const gr = grid.getBoundingClientRect();
      if (d.kind === 'row') {
        // 놓을 자리 후보: 세부사업마다 '각 줄 바로 위' + '그 세부사업 맨 아래'. 마우스와 가장 가까운 자리에 붙어요(사용자 12-15)
        // 통합교부 줄은 괄호 안 자리면 연결 그대로, 괄호 끝에서 조금 더 내리면(한 칸) 연결이 빠지고, 더 내리면 다음 자리로 가요
        const slots = []; const rowsAll = orderedRows(st.view); const me = rowsAll.find((r) => r.id === d.id) || {};
        const myAl = st.admin ? rowAllocs(me) : []; const mate = (r) => r && rowAllocs(r).some((n) => myAl.includes(n));
        $$('tbody.box', grid).forEach((tb) => {
          if (tb.classList.contains('unk') && !tb.querySelector('tr[data-id]')) return;
          const bname = (deptBoxes(st.view).find((b) => b.key === tb.dataset.box) || {}).name || '미분류';
          const trs = $$('tr[data-id]', tb).filter((t) => t.dataset.id !== d.id); const rs = trs.map((t) => rowsAll.find((r) => r.id === t.dataset.id));
          // 이 박스에서 내 통합교부 괄호 범위(남은 같은 연결 줄의 처음~끝). 남은 줄이 없으면 내 원래 자리
          let fi = rs.findIndex(mate); let li = rs.length - 1 - rs.slice().reverse().findIndex(mate); if (fi < 0) { fi = li = -1; }
          const home = myAl.length && fi < 0 && tb.contains(d.el) ? (() => { let k = 0; for (const t of $$('tr[data-id]', tb)) { if (t === d.el) break; if (t.dataset.id !== d.id) k++; } return k; })() : -1;
          trs.forEach((t, k) => { const r = t.getBoundingClientRect(); const al = t.previousElementSibling && t.previousElementSibling.classList.contains('al-head'); const inA = fi >= 0 ? k >= fi && k <= li + 1 : k === home;
            // 다른 통합교부 괄호 안 줄 사이에 놓으면 그 통합교부에 들어가요(사용자 12-15)
            const sh = !inA && k > 0 && !al ? rowAllocs(rs[k - 1] || {}).find((n) => rowAllocs(rs[k] || {}).includes(n) && !myAl.includes(n) && !rowAllocs(me).includes(n)) : null;
            slots.push(Object.assign({ box: tb.dataset.box, before: t.dataset.id, y: al ? t.previousElementSibling.getBoundingClientRect().top : r.top, bname, inA }, sh ? { join: sh, item: rs[k].item } : {})); });
          const lastTr = trs[trs.length - 1]; const hd = tb.querySelector('tr'); const yb = lastTr ? lastTr.getBoundingClientRect().bottom : hd ? hd.getBoundingClientRect().bottom : null;
          if (yb != null) slots.push({ box: tb.dataset.box, before: null, y: yb, bname, inA: fi >= 0 ? li === trs.length - 1 : home === trs.length });
          // 통합교부 띠(제목) 위로 가져오면 그 통합교부에 넣어요(사용자 12-15)
          $$('tr.al-head', tb).forEach((ah) => { const fr = rowsAll.find((r) => r.id === ah.dataset.ah); const nm = fr && rowAllocs(fr)[0]; if (!nm || rowAllocs(me).includes(nm)) return;
            const r = ah.getBoundingClientRect(); slots.push({ box: tb.dataset.box, before: fr.id === d.id ? null : fr.id, y: r.top + r.height / 2, ly: r.bottom, top: r.top, bot: r.bottom, bname, join: nm, ah, item: fr.item }); });
          // 괄호 끝 바로 아래 '빼기' 자리: 같은 위치지만 한 칸(24px) 아래
          if (myAl.length && (fi >= 0 || home >= 0)) { const endK = fi >= 0 ? li : home - 1; const endTr = trs[endK]; const nxt = trs[endK + 1];
            if (endTr) { const yb2 = endTr.getBoundingClientRect().bottom; slots.push({ box: tb.dataset.box, before: nxt ? nxt.dataset.id : null, y: yb2 + 24, ly: yb2 + 3, bname, inA: false, out: true }); } }
        });
        let best = null; slots.forEach((sl) => { const dd = sl.join && y >= sl.top && y <= sl.bot ? -1 : Math.abs(y - sl.y) - (sl.out ? 0.5 : 0); if (!best || dd < best.dd) best = Object.assign({ dd }, sl); });
        if (!best) return null;
        if (best.join) { const ok = st.admin; return { box: best.box, before: best.before, y: best.ly != null ? best.ly : best.y, x: gr.left, w: gr.width, join: best.join, item: best.item, ah: best.ah, joinNo: !ok, inA: ok,
          tag: ok ? (best.ah ? '' : best.bname + ' · ' + (() => { const bf = rowsAll.find((r) => r.id === best.before) || {}; return '「' + (bf.basis || bf.item || '빈 줄') + '」 위 · '; })()) + AN0() + ' 「' + best.join + '」에 넣어요' + (myAl.length ? ' (지금 연결은 빠져요)' : '') : AN0() + ' 연결은 행정실만 바꿀 수 있어요' }; }
        const unlink = myAl.length > 0 && !best.inA; const bf = best.before && rowsAll.find((r) => r.id === best.before);
        const where = best.bname + ' · ' + (bf ? '「' + (bf.basis || bf.item || '빈 줄') + '」 위' : '맨 아래') + (myAl.length ? (unlink ? ' · ' + AN0() + '에서 빠져요' : ' · ' + AN0() + ' 안') : '');
        return { box: best.box, before: best.before, y: best.ly != null ? best.ly : best.y, x: gr.left, w: gr.width, tag: where, unlink, inA: myAl.length && !unlink };
      }
      const bs = $$('tbody.box', grid).filter((t) => t.dataset.box !== d.key && t.dataset.box !== '');
      for (const t of bs) { const r = t.getBoundingClientRect(); if (y < r.top + r.height / 2) return { before: t.dataset.box, y: r.top, x: gr.left, w: gr.width }; }
      const all = $$('tbody.box', grid).filter((t) => t.dataset.box !== '' && t.dataset.box !== d.key); const last = all[all.length - 1];
      const unk = $('tbody.box.unk', grid);
      return { before: unk ? '' : null, y: last ? last.getBoundingClientRect().bottom : gr.top, x: gr.left, w: gr.width };
    }
    let raf = 0;
    function autoScroll() {
      if (!d) return;
      if (d.kind !== 'side') {
        const sc = scroller(); const top = document.body.classList.contains('rq-sheet') ? $('#view-dept').getBoundingClientRect().top + 60 : 40;
        const v = d.y < top + 40 ? -14 : d.y > innerHeight - 50 ? 14 : 0;
        if (v) { sc.scrollTop += v; move(d.x, d.y); }
      } else {
        const sr = side.getBoundingClientRect(); const v = d.y < sr.top + 24 ? -8 : d.y > sr.bottom - 24 ? 8 : 0;
        if (v) { side.scrollTop += v; move(d.x, d.y); }
      }
      raf = requestAnimationFrame(autoScroll);
    }
    /* 띠는 마우스를 따라다니다가, 놓일 자리 가까이 오면 그 자리에 딱 붙어요 */
    function move(x, y) {
      d.x = x; d.y = y; d.t = target(y);
      if (d.kind !== 'side') { const gr = grid.getBoundingClientRect(); follow.hidden = false; follow.style.top = Math.round(y) + 'px'; follow.style.left = gr.left + 'px'; follow.style.width = gr.width + 'px'; }
      const gh = ghost.offsetHeight || 30; const gw = ghost.offsetWidth || 200;
      const near = d.t && Math.abs(y - d.t.y) <= (d.kind === 'side' ? 15 : SNAP);
      if (d.t) showLine(d.t.y, d.t.x, d.t.w, d.t.tag); else line.hidden = true; line.classList.toggle('in-al', !!(d.t && d.t.inA)); line.classList.toggle('out-al', !!(d.t && d.t.unlink)); line.classList.toggle('no-al', !!(d.t && d.t.joinNo));
      $$('tr.al-head.join-on', grid).forEach((t) => { if (!d.t || t !== d.t.ah) t.classList.remove('join-on'); }); if (d.t && d.t.ah) d.t.ah.classList.add('join-on');
      line.classList.toggle('near', !!near); ghost.classList.toggle('snap', !!near);
      let gx; let gy;
      if (near) { gx = d.kind === 'side' ? d.t.x : Math.min(Math.max(d.t.x + 8, x - 24), d.t.x + d.t.w - gw - 8); gy = d.t.y - gh / 2; }
      else { gx = x - 24; gy = y - gh / 2; }
      ghost.style.transform = 'translate(' + Math.round(Math.max(4, Math.min(gx, innerWidth - gw - 4))) + 'px,' + Math.round(gy) + 'px)';
    }
    function begin(e, g, nd, label, sum) {
      flushAll(); d = nd;
      d.el.classList.add('dragging'); document.body.classList.add('rq-dragging');
      if (d.kind !== 'row') { const k = d.key; const tw = $('tbody.box[data-box="' + CSS.escape(k) + '"]', grid); const sb = $$('button[data-sub]', side).find((t) => t.dataset.sub === k); d.twins = [tw, sb].filter((x) => x && x !== d.el); d.twins.forEach((x) => x.classList.add('dragging')); }
      ghost.className = 'drag-ghost ' + (d.kind === 'row' ? 'row' : 'box') + (d.kind === 'side' ? ' side' : '');
      ghost.innerHTML = '<i>⋮⋮</i><span>' + esc(label) + '</span><b>' + esc(sum) + '</b>';
      ghost.style.width = d.kind === 'side' ? (side.getBoundingClientRect().width - 12) + 'px' : '';
      ghost.hidden = false; ghost.classList.add('pop'); void ghost.offsetWidth;
      try { g.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
      // 처음엔 원래 자리에서 띠로 줄어들며 시작
      const r0 = d.el.getBoundingClientRect(); ghost.style.transition = 'none';
      ghost.style.transform = 'translate(' + Math.round(d.kind === 'side' ? r0.left : e.clientX - 24) + 'px,' + Math.round(Math.max(0, Math.min(r0.top, e.clientY - 15))) + 'px)';
      void ghost.offsetWidth; ghost.style.transition = ''; ghost.classList.remove('pop');
      move(e.clientX, e.clientY); raf = requestAnimationFrame(autoScroll);
    }
    function finish() {
      if (!d) return;
      cancelAnimationFrame(raf); line.hidden = true; follow.hidden = true; line.classList.remove('near'); $$('tr.al-head.join-on', grid).forEach((t) => t.classList.remove('join-on'));
      d.el.classList.remove('dragging'); (d.twins || []).forEach((x) => x.classList.remove('dragging')); document.body.classList.remove('rq-dragging');
      const t = d.t; const x = d; d = null;
      // 띠가 놓일 자리로 쏙 들어간 뒤 사라져요
      if (t) { ghost.classList.add('snap', 'drop'); const gw = ghost.offsetWidth; ghost.style.transform = 'translate(' + Math.round(x.kind === 'side' ? t.x : Math.min(Math.max(t.x + 8, x.x - 24), t.x + t.w - gw - 8)) + 'px,' + Math.round(t.y - ghost.offsetHeight / 2) + 'px)'; setTimeout(() => { if (!d) ghost.hidden = true; }, 160); } else ghost.hidden = true;
      if (!t) return;
      if (x.kind === 'row' && t.joinNo) { toast(AN0() + ' 연결은 행정실만 바꿀 수 있어요. 대화방에 말씀해 주세요.'); return; }
      if (x.kind === 'row') moveRow(x.id, t.box, t.before, t.unlink, t.join ? { name: t.join, item: t.item } : null); else moveBox(x.key, t.before);
    }
    /* 끌다가 창을 벗어나거나 다른 창으로 갔다 오면 손을 뗀 신호가 안 와서 띠가 화면에 남았어요 → 그럴 땐 옮기지 않고 끌기를 그만둬요 */
    const cancelDrag = () => { if (!d) return; d.t = null; finish(); ghost.hidden = true; };
    window.addEventListener('blur', cancelDrag); window.addEventListener('hashchange', cancelDrag);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelDrag(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && d) { e.preventDefault(); e.stopPropagation(); cancelDrag(); } }, true);
    // 손잡이가 화면에서 사라져(다시 그려짐) 손 뗀 신호를 못 받은 경우: 창 전체에서 한 번 더 받아요
    ['pointerup', 'pointercancel'].forEach((t) => window.addEventListener(t, () => setTimeout(cancelDrag, 0)));
    window.addEventListener('pointermove', (e) => { if (d && e.pointerType === 'mouse' && e.buttons === 0) cancelDrag(); });
    const boxInfo = (key) => { const b = deptBoxes(st.view).find((x) => x.key === key); return b ? [b.name || '(이름 없음)', fmt(b.rows.reduce((a, r) => a + amtB(r), 0)) + '원 · ' + b.rows.length + '줄'] : ['', '']; };
    grid.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('.grip'); if (!g || e.button > 0) return;
      e.preventDefault();
      const tr = g.closest('tr'); let nd; let info;
      if (g.dataset.grip === 'box') { nd = { kind: 'box', key: tr.dataset.box, el: tr.closest('tbody') }; info = boxInfo(nd.key); }
      else { nd = { kind: 'row', id: tr.dataset.id, el: tr }; const r = orderedRows(st.view).find((x) => x.id === nd.id) || {}; info = [r.item || r.desc || '(빈 줄)', fmt(amt(r)) + '원']; }
      begin(e, g, nd, info[0], info[1]);
      const mv = (ev) => move(ev.clientX, ev.clientY);
      const up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); finish(); };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
    /* 왼쪽 세부사업 카드: 누른 채 조금 움직이면 끌기 시작(그냥 누르면 바로 가기) */
    side.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-sub]'); if (!b || e.button > 0 || b.dataset.sub === '' || !editable(st.view) || st.mine) return;
      const x0 = e.clientX; const y0 = e.clientY; let on = false; const touch = e.pointerType === 'touch'; let hold = null;
      const start = (ev) => { on = true; const info = boxInfo(b.dataset.sub); begin(ev, b, { kind: 'side', key: b.dataset.sub, el: b }, info[0], info[1].split('원')[0]); };
      if (touch) hold = setTimeout(() => start(e), 350);
      const mv = (ev) => {
        if (!on) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; if (touch) { clearTimeout(hold); return; } start(ev); }
        ev.preventDefault(); move(ev.clientX, ev.clientY);
      };
      const up = () => {
        clearTimeout(hold); b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up);
        if (on) { side.dataset.dragged = '1'; setTimeout(() => delete side.dataset.dragged, 0); finish(); }
      };
      b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    });
    side.addEventListener('dragstart', (e) => e.preventDefault());
  }

  /* ---------------- 이벤트 ---------------- */

  /* ================= 휴대폰 화면(?m=1) =================
   * 모든 기능 대신: 부서별 요구액·한도 보기, 줄 금액 조정(단가·수량·횟수), 조정 의견, 부서 대화방.
   * 계산·권한·저장은 PC 화면과 같은 함수(flush·gyoShare·editable)를 그대로 써요. */
  st.mTab = 'rows';
  function mBar(x) {
    // 막대는 색으로 비율만, 이름·금액은 아래 줄에 다 적어요(좁은 칸에서 글자가 잘리지 않게)
    const al = x.alloc ? x.alloc.budget : 0; const fix = x.office + x.mix; const gy = Math.max(0, x.avail); const tot = al + x.rev; if (!tot) return '';
    const req = x.gyo; const over = req - gy; const AN = (st.config && st.config.allocShort) || '통합교부';
    const seg = (cls, v) => (v > 0 ? '<i class="mb-s ' + cls + '" style="flex:' + v + '"></i>' : '');
    const key = (cls, lbl, v, strong) => '<div class="mb-k' + (strong ? ' strong' : '') + '"><span><i class="mb-d ' + cls + '"></i>' + lbl + '</span><b>' + wonW(v) + '</b></div>';
    const one = '<div class="m-card m-sum"><div class="m-lbl"><span>1년 운영비 <small>인건비 빼고</small></span><b>' + wonW(tot) + '</b></div>' +
      '<div class="mb-line">' + seg('al', al) + seg('fx', fix) + seg('gy', gy) + '</div>' +
      (al ? key('al', esc(AN) + ' <small>사업별로 정해진 돈</small>', al) : '') + key('fx', '학교 필수 유지비 <small>공과금·시설·용역</small>', fix) + key('gy', '교무실 몫', gy, true) + '</div>';
    if (!req) return one;
    const max = Math.max(req, gy);
    const two = '<div class="m-card m-sum"><div class="m-lbl"><span>교무 부서 요구</span><b>' + wonW(req) + '</b></div>' +
      '<div class="mb-line mb-cmp"><i class="mb-s gy" style="flex:' + Math.min(req, gy) + '"></i>' + (over > 0 ? '<i class="mb-s ov" style="flex:' + over + '"></i>' : '<i class="mb-s rest" style="flex:' + (max - req) + '"></i>') + '</div>' +
      key('gy', '교무실 몫 안', Math.min(req, gy)) + (over > 0 ? key('ov', WD.over, over, true) : over < 0 ? key('rest', WD.room, -over, true) : '') +
      '<div class="m-say ' + (over > 0 ? 'bad' : 'ok') + '">' + (over > 0 ? '교무 요구를 <b>' + wonW(over) + '</b> 줄여야 해요' : over < 0 ? '교무실이 <b>' + wonW(-over) + '</b> 더 쓸 수 있어요' : '교무실 몫과 <b>딱 맞아요</b>') + '</div></div>';
    return one + two;
  }

  function renderM() {
    const el = $('#view-m'); if (!el) return;
    ['#view-dept', '#view-all', '#view-admin', '#view-mid', '#view-none'].forEach((q) => { const e = $(q); if (e) e.hidden = true; });
    el.hidden = false; document.body.classList.add('rq-m');
    const v = st.view; const isDept = !!(v && depts().some((d) => d.id === v) && v !== REV);
    const keep = document.activeElement && el.contains(document.activeElement) && document.activeElement.matches('textarea,input') ? { id: document.activeElement.id, val: document.activeElement.value } : null;
    el.innerHTML = isDept ? mDept(v) : mHome();
    if (keep && keep.id) { const t = $('#' + keep.id, el); if (t) { t.value = keep.val; t.focus(); } }
    if (isDept && st.mTab === 'chat') { const box = $('#m-msgs', el); if (box) box.scrollTop = box.scrollHeight; const last = st.chat.slice(-1)[0]; if (last) { localStorage.setItem(seenKey(v), String(last.at)); st.unread[v] = 0; } }
  }
  function mHome() {
    const x = st.admin ? gyoShare() : null;
    const list = expDepts().filter((d) => myDepts().includes(d.id));
    const card = (d) => { const rows = deptRows(d.id); const t = rows.reduce((a, r) => a + amtB(r), 0); const l = limitOf(d.id); const s = statusOf(d.id); const nn = rows.filter((r) => r.adjNote).length; const un = st.unread[d.id] || 0;
      return '<a class="m-dept" href="#' + d.id + '"><div><b>' + esc(d.name) + '</b><span class="pill ' + s + '">' + STATUS[s][0] + '</span>' + (nn ? '<span class="m-nn">의견 ' + nn + '</span>' : '') + (un ? '<span class="m-un">' + un + '</span>' : '') + '</div><div class="m-amt"><b>' + won(t) + '</b>' + (l != null ? '<small class="' + (limSum(d.id) > l ? 'bad' : '') + '">한도 ' + won(l) + '</small>' : '') + '</div></a>'; };
    return (st.admin ? mTotal() : '') + (x ? mBar(x) : '') + '<div class="m-h">부서별 요구서</div><div class="m-list">' + (list.length ? list.map(card).join('') : '<p class="muted">담당 부서가 아직 없어요.</p>') + '</div><p class="m-pc"><a href="' + (st.admin ? 'index.html' : 'request.html') + '?pc=1" data-m-pc>PC 화면으로 보기</a></p>';
  }
  /** 행정실: 학교 전체 세입·세출과 차이(조정대상), 인건비 — 요구서에 저장된 줄로 바로 셈해요 */
  function mTotal() {
    const L = st.rows.filter(live); const sp = (st.config && st.config.sumPc) || null;
    const ex = L.filter((r) => r.dept !== REV); const LT = sp ? liveTotals(sp.rb != null ? sp.rb : null) : null; const rev = LT ? LT.rt : sp ? +sp.rt : 0; const exp = LT ? LT.et : sp ? +sp.et : ex.reduce((a, r) => a + amtB(r), 0); if (!rev && !exp) return '';
    const pay = ex.filter((r) => /인건비/.test(deptName(r.dept))).reduce((a, r) => a + amtB(r), 0); const W1 = WD.say({ rt: rev, et: exp, bad: null, won: wonW });
    const line = (lbl, v) => '<div class="mt-l"><span>' + lbl + '</span><b>' + wonW(v) + '</b></div>';
    const say = '<div class="m-say ' + W1.lv + '">' + W1.html + '</div>';
    return '<div class="m-card m-total"><div class="m-lbl"><span>' + st.year + ' 학교 전체</span></div>' + (rev ? line('세입예산', rev) : '') + line('세출예산', exp) +
      (pay ? '<div class="mt-sub"><span>인건비 ' + won(pay) + '</span><span>그 밖의 세출 ' + won(exp - pay) + '</span></div>' : '') + say + '</div>';
  }

  function mDept(id) {
    const rows = deptRows(id); const t = rows.reduce((a, r) => a + amtB(r), 0); const l = limitOf(id); const can = editable(id);
    const un = st.unread[id] || 0;
    const head = '<div class="m-top"><a class="m-back" href="#home" data-m-home>‹ 부서</a><b>' + esc(deptName(id)) + '</b><span class="m-tot">' + won(t) + (l != null ? '<small class="' + (limSum(id) > l ? 'bad' : '') + '">/ ' + won(l) + '</small>' : '') + '</span></div>' +
      '<div class="m-seg"><button data-m-tab="rows" class="' + (st.mTab === 'rows' ? 'on' : '') + '">요구서</button><button data-m-tab="chat" class="' + (st.mTab === 'chat' ? 'on' : '') + '">대화' + (un && st.mTab !== 'chat' ? ' <em>' + un + '</em>' : '') + '</button></div>';
    if (st.mTab === 'chat') {
      const me = st.user.email;
      return head + '<div class="m-chat"><div id="m-msgs" class="m-msgs">' + (st.chat.length ? st.chat.map((m) => { const tt = m.at ? new Date(m.at) : null; return '<div class="msg' + (m.by === me ? ' me' : '') + '"><span class="who">' + esc(m.name || m.by) + (tt ? ' · ' + tt.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '') + '</span><p>' + esc(m.text) + '</p></div>'; }).join('') : '<p class="muted small">부서원끼리 의견을 나누는 곳이에요.</p>') + '</div>' +
        '<form class="m-send" data-m-send><textarea id="m-text" rows="1" placeholder="메시지"></textarea><button class="btn primary">보내기</button></form></div>';
    }
    const boxes = deptBoxes(id);
    return head + boxes.map((b) => '<div class="m-box"><div class="m-bh"><span>' + esc(b.key === '' ? '미분류' : b.name || '(이름 없음)') + '</span><b>' + fmt(b.rows.reduce((a, r) => a + amtB(r), 0)) + '</b></div>' +
      b.rows.map((r) => { const a = amt(r); return '<button class="m-row' + (deferred(r) ? ' defer' : '') + '" data-m-row="' + r.id + '"><span class="m-it">' + esc(r.item || '') + (r.basis ? ' · ' + esc(r.basis) : '') + '</span><span class="m-f">' + esc(C.formula(r) || '') + '</span><b>' + fmt(a) + (r.adjBy ? '<small class="adj">조정</small>' : '') + '</b>' + (r.adjNote ? '<span class="m-note"><i>의견</i>' + esc(r.adjNote) + '</span>' : '') + '</button>'; }).join('') + '</div>').join('') +
      (rows.length ? '' : '<p class="muted">요구 내역이 없어요.</p>') + (can ? '' : '<p class="m-lock">' + (statusOf(id) === 'confirmed' ? '행정실이 마감해서 잠겼어요.' : '부서가 확정해서 잠겼어요. 고치려면 PC에서 부서장이 확정 풀기를 눌러요.') + '</p>');
  }
  function mEdit(id) {
    const r = st.rows.find((x) => x.id === id); if (!r) return;
    const can = editable(r.dept) && r.dept !== REV && !doneLocked(r); const nc = r.dept !== REV && (st.admin || midCan(r.dept));
    let sh = $('#m-sheet'); if (sh) sh.remove();
    sh = document.createElement('div'); sh.id = 'm-sheet'; sh.className = 'm-sheet';
    const f = (k, lbl, v, u) => '<label><span>' + lbl + '</span><input id="ms-' + k + '" inputmode="decimal" value="' + esc(v == null || v === '' ? '' : fmt(C.num(v))) + '"' + (can ? '' : ' disabled') + '>' + (u ? '<em>' + esc(u) + '</em>' : '') + '</label>';
    sh.innerHTML = '<div class="ms-in"><div class="ms-h"><b>' + esc(r.item || '') + '</b><span>' + esc(r.basis || '') + '</span></div>' +
      '<div class="ms-f">' + f('price', '단가', r.price, '원') + f('qty', '수량', r.qty, r.qtyU) + f('cnt', '횟수', r.cnt, r.cntU) + '</div>' +
      '<div class="ms-amt">= <b id="ms-amt">' + fmt(amt(r)) + '</b>원' + (r.adjBy ? '<small>처음 ' + fmt(+r.adjFrom || 0) + '원 · ' + esc(r.adjBy) + '</small>' : '') + '</div>' +
      (nc ? '<label class="ms-note"><span>의견 <small>선생님 화면에 보여요</small></span><textarea id="ms-note" rows="3" maxlength="300" placeholder="예) 작년 실적이 적어 줄였어요">' + esc(r.adjNote || '') + '</textarea></label>' : r.adjNote ? '<div class="ms-nv"><i>의견</i>' + esc(r.adjNote) + ' <small>' + esc(r.adjNoteBy || '') + '</small></div>' : '') +
      '<div class="ms-b"><button class="btn" data-ms="no">닫기</button>' + (can || nc ? '<button class="btn primary" data-ms="ok">저장</button>' : '') + '</div></div>';
    document.body.appendChild(sh);
    const val = (k) => { const e = $('#ms-' + k, sh); return e ? C.num(e.value) : null; };
    sh.addEventListener('input', () => { const m = Object.assign({}, r, { price: val('price'), qty: val('qty'), cnt: val('cnt') }); $('#ms-amt', sh).textContent = fmt(amt(m)); });
    sh.addEventListener('click', (e) => {
      if (e.target === sh || e.target.closest('[data-ms="no"]')) { sh.remove(); return; }
      if (!e.target.closest('[data-ms="ok"]')) return;
      if (can) { const p = {}; ['price', 'qty', 'cnt'].forEach((k) => { const n = val(k); if (n !== C.num(r[k])) p[k] = n; }); if (Object.keys(p).length) { st.pending[id] = Object.assign(st.pending[id] || {}, p); flush(id); } }
      if (nc) { const t = String($('#ms-note', sh).value || '').trim(); if (t !== (r.adjNote || '')) { const after = t ? { adjNote: t, adjNoteBy: (st.allow && st.allow.name) || (st.mid ? '교감선생님' : '행정실'), adjNoteAt: Date.now() } : { adjNote: '', adjNoteBy: '', adjNoteAt: null }; pushHist({ label: t ? '의견 남김' : '의견 지움', rows: [[id, { adjNote: r.adjNote || '', adjNoteBy: r.adjNoteBy || '', adjNoteAt: r.adjNoteAt || null }, after]] }); store.updateRow(st.year, id, after).then(() => saving(false), fail); } }
      sh.remove(); toast('저장했어요.');
    });
  }
  function bindM() {
    const el = $('#view-m'); if (!el) return;
    el.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-m-tab]'); if (tb) { st.mTab = tb.dataset.mTab; renderM(); return; }
      const rw = e.target.closest('[data-m-row]'); if (rw) { mEdit(rw.dataset.mRow); return; }
      if (e.target.closest('[data-m-home]') || e.target.closest('.m-dept')) st.mTab = 'rows';
      if (e.target.closest('[data-m-pc]')) { try { sessionStorage.setItem('budget-pc', '1'); } catch (er) { /* 무시 */ } }
    });
    el.addEventListener('submit', (e) => { if (!e.target.matches('[data-m-send]')) return; e.preventDefault(); const ta = $('#m-text'); const t = ta.value.trim(); if (!t) return; ta.value = ''; store.sendChat(st.year, st.view, t, (st.allow && st.allow.name) || st.user.name || '').catch((er) => { ta.value = t; fail(er); }); });
  }

  function bind() {
    window.addEventListener('hashchange', () => { if (st.config) route(); });
    document.addEventListener('click', (e) => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); go(a.dataset.go); } });
    $('#rq-tabs').addEventListener('click', (e) => { if (e.target.closest('[data-trash-tab]')) { flushAll(); openTrash(); return; } const b = e.target.closest('button[data-v]'); if (!b) return; flushAll();
      if (b.dataset.who) { st.who = b.dataset.who === 'me' && st.user ? [st.user.email] : []; st.focusIds = null; if (st.view === ALLR) { renderView(); return; } } // 전체 보기 = 모든 줄, 내 것만 보기 = 내 이름표
      go(b.dataset.v); });
    $('#rq-google').onclick = () => ($('#rq-login-msg').textContent = '구글 창에서 계정이 안 눌리면 그 창을 닫고 아래 \'로그인 링크 받기\'로 들어와 주세요.', store.signInGoogle()).catch((e) => { $('#rq-login-msg').textContent = /network-request-failed|internal-error|timeout/i.test(e.code || '') ? '구글 로그인 서버에 연결하지 못했어요(학교 보안 장비가 막은 것 같아요). 아래 "로그인 링크 받기"로 메일 링크를 받아 들어와 주세요.' : /popup|cancel/i.test(e.code || '') ? '로그인 창이 닫혔어요. 다시 눌러 주세요.' : /unauthorized|disallowed|admin|policy|access/i.test((e.code || '') + (e.message || '')) ? '학교 계정에서 외부 로그인을 막아 두었어요. 아래 "로그인 링크 받기"를 써 주세요.' : '로그인하지 못했어요: ' + (e.code || e.message); });
    $('#rq-link-form').onsubmit = (e) => { e.preventDefault(); const em = $('#rq-link-email').value.trim().toLowerCase(); store.sendLink(em).then(() => ($('#rq-login-msg').innerHTML = '<b>' + esc(em) + '</b>로 로그인 링크를 보냈어요. 메일의 링크를 이 컴퓨터에서 눌러 주세요. 안 보이면 스팸함도 확인해 주세요.'), (er) => ($('#rq-login-msg').textContent = '링크를 보내지 못했어요: ' + (er.code || er.message))); };
    $('#rq-out').onclick = () => { flushAll(); store.signOut(); };
    $('#rq-denied-out').onclick = () => store.signOut();

    const grid = $('#dv-grid');
    // 비목 목록은 누를 때 채워요(줄마다 미리 넣으면 줄이 많을 때 화면이 느려져요)
    ['pointerdown', 'mousedown', 'focusin', 'keydown'].forEach((t) => grid.addEventListener(t, (e) => { const el = e.target; if (el && el.tagName === 'SELECT' && el.dataset.lazy && el.dataset.k === 'cost' && st.costFull) { const tr = el.closest('tr[data-id]'); const row = tr && st.rows.find((x) => x.id === tr.dataset.id); el.innerHTML = st.costFull(el.value, !!(row && (rowAllocs(row).length || deferred(row)))); el.removeAttribute('data-lazy'); } }, true));
    { const q = $('#dv-q'); const f = $('#dv-find');
      const addWho = (txt) => { const t = String(txt || '').trim(); if (!t) return false; const hit = whoList().filter((p) => !(st.who || []).includes(p.e) && p.n === t); if (hit.length !== 1) return false; st.who = (st.who || []).concat(hit[0].e); st.q = ''; q.value = ''; renderView(); q.focus(); return true; };
      // 검색: 글자를 만드는 동안·치는 동안은 안 거르고, 멈추면(0.4초)·Enter·목록에서 고르면 한 번(사용자 12-22). 보던 자리 유지
      if (q) { SITE.quiet(q, (v) => { if (addWho(v)) return; st.q = v; if (st.view !== ALLR) return; const w = $('#dv-grid') && $('#dv-grid').closest('.rq-table-wrap'); const y = window.scrollY, wy = w ? w.scrollTop : 0; renderView(); window.scrollTo(0, y); if (w) w.scrollTop = wy; });
        q.addEventListener('keydown', (e) => { if (e.isComposing) return;
          if (e.key === 'Enter') { const t = q.value.trim(); const L = whoList().filter((p) => !(st.who || []).includes(p.e) && t && p.n.indexOf(t) >= 0); if (L.length === 1) { e.preventDefault(); addWho(L[0].n); } }
          else if (e.key === 'Backspace' && !q.value && (st.who || []).length) { st.who = st.who.slice(0, -1); renderView(); q.focus(); } }); }
      if (f) f.addEventListener('click', (e) => { const fx = e.target.closest('[data-focus-x]'); if (fx && st.focusIds) { const rest = (st.focusIds.chips || []).filter((w, i) => i !== +fx.dataset.focusX); st.focusIds = null; st.q = rest.join(' '); q.value = st.q; renderView(); return; } const x = e.target.closest('[data-who-x]'); if (x) { st.who = (st.who || []).filter((y) => y !== x.dataset.whoX); renderView(); } else if (e.target === f || e.target.id === 'dv-chips') q.focus(); }); }
    $('#view-biz').addEventListener('click', (e) => { // 줄·부서를 누르면 전체 보기에서 그 줄만
      const t = e.target.closest('[data-bz],[data-bzd]'); if (!t) return;
      const ids = t.dataset.bz ? [t.dataset.bz] : bizRows('일반업무추진비').filter((r) => r.dept === t.dataset.bzd).map((r) => r.id);
      focusRows(ids, '협의회비', t.dataset.bzd || '');
    });
    $('#dv-head').addEventListener('click', (e) => { if (e.target.closest('[data-focus-clear]')) { e.preventDefault(); st.focusIds = null; renderView(); } });
    grid.addEventListener('input', (e) => {
      const t = e.target; const tr = t.closest('tr[data-id]'); if (!tr || !t.dataset.k || t.dataset.k === 'cost') return;
      // 단위 칸: 영문 자판 그대로 쳐도 한글로 (qnsrl → 분기). 목록에서 고른 값은 그대로
      if (t.classList.contains('unit') && !e.isComposing && e.inputType !== 'insertReplacementText' && /[A-Za-z]/.test(t.value)) t.value = C.toHangul(t.value);
      if (t.classList.contains('unit')) { const ok = C.unitOk(t.value); t.classList.toggle('unk', !ok); t.title = ok ? '단위: 직접 치거나 목록에서 골라요' : '에듀파인 단위 목록에 없는 단위예요. 목록에서 골라 주세요'; }
      if (t.tagName === 'TEXTAREA') grow(t);
      if (['price', 'qty', 'cnt'].includes(t.dataset.k) && C.calc(t.value) != null) { calcPreview(tr, t); return; } // 식을 치는 중: 다 치고 나가면 계산해서 넣어요
      edit(tr.dataset.id, t.dataset.k, t.value);
    });
    grid.addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const k = e.target.dataset.k;
      if (k === 'owner') { const r0 = st.rows.find((x) => x.id === tr.dataset.id) || {}; const after = ownPatch(r0, e.target.value); e.target.classList.toggle('empty', !e.target.value); pushHist({ label: '담당자 바꿈', rows: [[tr.dataset.id, ownBefore(r0, after), after]] }); store.updateRow(st.year, tr.dataset.id, after).then(() => saving(false), fail); return; }
      if (k === 'cost') { const r0 = st.rows.find((x) => x.id === tr.dataset.id) || {}; const after = { cost: e.target.value, costAuto: false, costCheck: false }; pushHist({ label: '비목 바꿈', rows: [[tr.dataset.id, pick(r0, Object.keys(after)), after]] }); store.updateRow(st.year, tr.dataset.id, after).then(() => saving(false), fail); return; }
      if (['price', 'qty', 'cnt'].includes(k)) { const c = C.calc(e.target.value); const n = c != null ? calcFix(k, c) : C.num(e.target.value); if (c != null) { edit(tr.dataset.id, k, String(n)); toast((k === 'price' ? '단가' : k === 'qty' ? '수량' : '횟수') + '를 계산해서 ' + fmt(n) + '(으)로 넣었어요.'); } e.target.value = n == null ? '' : fmt(n); }
      flush(tr.dataset.id);
    });
    grid.addEventListener('keydown', (e) => {
      // Alt+↑↓: 줄(또는 세부사업 박스) 순서 바꾸기
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.isComposing) {
        const dir = e.key === 'ArrowUp' ? -1 : 1;
        const head = e.target.closest('tr.box-head'); const tr = e.target.closest('tr[data-id]');
        if (head) { e.preventDefault(); flushAll(); const k = head.dataset.box; st.wantFocus = { box: k }; nudgeBox(k, dir); return; }
        if (tr) { e.preventDefault(); flushAll(); const rid = tr.dataset.id; const kk = e.target.dataset.k || 'item'; st.wantFocus = { id: rid, k: kk }; nudgeRow(rid, dir); return; }
      }
      if (e.key !== 'Enter' || e.isComposing) return;
      if (e.target.classList.contains('box-name')) { e.preventDefault(); e.target.blur(); return; }
      const inp = e.target; const tr = inp.closest('tr[data-id]'); if (!tr) return;
      e.preventDefault();
      let next = tr.nextElementSibling; while (next && next.classList.contains('note-row')) next = next.nextElementSibling;
      if (next && next.dataset.id) { const el = $('[data-k="' + inp.dataset.k + '"]', next); if (el) el.focus(); }
      else { flush(tr.dataset.id); addRows([{}], 'item', tr.closest('tbody').dataset.box, tr.dataset.id); }
    });
    // 단위 칸: 누르면 고를 수 있는 단위가 바로 아래에 다 나와요(브라우저 기본 목록은 이미 적힌 글자와 맞는 것만 보여서, 없는 단위를 적으면 목록이 안 떴어요)
    { const pop = document.createElement('div'); pop.id = 'unit-pop'; pop.hidden = true; document.body.appendChild(pop); let cur = null;
      const hide = () => { pop.hidden = true; cur = null; };
      const show = (inp) => { const dl = $('#' + inp.dataset.units); if (!dl || inp.disabled) return; cur = inp; const v = inp.value.trim();
        pop.innerHTML = (v && !C.unitOk(v) ? '<p>「' + esc(v) + '」은(는) 에듀파인 단위 목록에 없어요. 아래에서 골라 주세요.</p>' : '') + $$('option', dl).map((o) => '<button type="button" data-u="' + esc(o.value) + '"' + (o.value === v ? ' class="on"' : '') + '>' + esc(o.value) + '</button>').join('');
        pop.hidden = false; placePop(pop, inp, 'center'); };
      grid.addEventListener('focusin', (e) => { if (e.target.classList && e.target.classList.contains('unit')) show(e.target); });
      grid.addEventListener('click', (e) => { if (e.target.classList && e.target.classList.contains('unit') && pop.hidden) show(e.target); });
      grid.addEventListener('focusout', (e) => { if (e.target === cur) hide(); });
      grid.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) hide(); });
      window.addEventListener('scroll', () => { if (!pop.hidden) hide(); }, true);
      pop.addEventListener('mousedown', (e) => { e.preventDefault(); const b = e.target.closest('[data-u]'); if (!b || !cur) return; const inp = cur; inp.value = b.dataset.u; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); hide(); }); }
    grid.addEventListener('compositionstart', () => { st.composing = true; });
    grid.addEventListener('compositionend', () => { st.composing = false; });
    grid.addEventListener('paste', paste);
    grid.addEventListener('change', (e) => {
      if (e.target.classList.contains('box-name')) renameBox(e.target.closest('tr').dataset.box, e.target.value);
      if (e.target.dataset.k === 'owner' && e.target.value) offerSameOwner(e.target.closest('tr').dataset.id, e.target.value);
      if (e.target.hasAttribute('data-box-owner')) setBoxOwner(e.target.closest('tr').dataset.box, e.target.value);
    });
    grid.addEventListener('click', (e) => {
      const ac = e.target.closest('tr[data-id] > td.c-amt'); if (ac && !e.target.closest('input,button,a')) { openTarget(ac.closest('tr')); return; }
      const sg = e.target.closest('tr.item-sum.fold, tr.item-sum .g-arrow'); if (sg) { flushAll(); const g = sg.closest('tr').dataset.g; if (st.gfold.has(g)) st.gfold.delete(g); else st.gfold.add(g); renderView(); return; }
      if (e.target.closest('[data-fold-all]')) { flushAll(); const all = $$('tr.item-sum[data-g]', grid).map((t) => t.dataset.g); if (all.some((g) => !st.gfold.has(g))) all.forEach((g) => st.gfold.add(g)); else st.gfold.clear(); renderView(); return; }
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const act = b.dataset.act; const key = b.closest('[data-box]') ? b.closest('[data-box]').dataset.box : null;
      if (act === 'prev-set') {
        // '새로' 줄에 작년 금액을 직접 적어요(이름이 바뀌었거나 연중에 받은 사업처럼 작년 줄과 이어지지 않은 경우)
        const tr = b.closest('tr[data-id]'); const id = tr.dataset.id; const r0 = st.rows.find((x) => x.id === id); if (!r0) return;
        if (!editable(r0.dept)) { toast('지금은 고칠 수 없는 줄이에요.'); return; }
        const inp = document.createElement('input'); inp.className = 'prev-in'; inp.inputMode = 'numeric'; inp.placeholder = '작년 금액'; inp.value = r0.prev ? fmt(r0.prev) : '';
        let done = false;
        const save = () => { if (done) return; done = true; const n = C.num(inp.value); const after = { prev: n || 0, prevSet: !!n }; if ((+r0.prev || 0) !== after.prev) { pushHist({ label: '작년 금액 적음', rows: [[id, pick(r0, ['prev', 'prevSet']), after]] }); store.updateRow(st.year, id, after).then(() => saving(false), fail); } else if (inp.isConnected) inp.replaceWith(b); };
        inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); inp.blur(); } else if (ev.key === 'Escape') { done = true; if (inp.isConnected) inp.replaceWith(b); } });
        inp.addEventListener('input', (ev) => ev.stopPropagation()); inp.addEventListener('change', (ev) => { ev.stopPropagation(); }); inp.addEventListener('blur', save);
        b.replaceWith(inp); inp.focus(); inp.select(); return;
      }
      if (act === 'note-see') { const tr = b.closest('tr'); openNote(b, tr.dataset.id); return; }
      if (act === 'note') { const tr = b.closest('tr'); openNotePop(b, tr.dataset.id || tr.dataset.note); return; }
      if (act === 'del') delRow(b.closest('tr').dataset.id);
      else if (act === 'hist') openRowHist(b, b.closest('tr').dataset.id);
      else if (act === 'done') { const r = st.rows.find((x) => x.id === b.closest('tr').dataset.id); if (r) setDone([r], !r.done); }
      else if (act === 'done-box') { const ids = new Set($$('tr[data-id]', b.closest('tbody')).map((tr) => tr.dataset.id)); const rs = st.rows.filter((r) => ids.has(r.id) && live(r) && r.owner); const all = rs.length && rs.every((r) => r.done);
        if (all) { const can = rs.filter(canDone); if (!can.length || !confirm(can.length + '줄을 모두 풀까요?')) return; setDone(can, false); } else setDone(rs, true); }
      else if (act === 'send') openSendPop(b, b.closest('tr').dataset.id);
      else if (act === 'send-box') openSendBoxPop(b, key);
      else if (act === 'add-below') { const tr = b.closest('tr'); flush(tr.dataset.id); const src = st.rows.find((x) => x.id === tr.dataset.id) || {}; const same = src.item && src.dept !== REV; addRows([same ? Object.assign({ item: src.item, cost: src.cost || '', costCheck: !!src.costCheck, costWhy: src.costWhy || '' }, src.alloc ? { alloc: src.alloc, allocX: Array.isArray(src.allocX) ? src.allocX : [] } : {}) : {}], same ? 'basis' : 'item', key, tr.dataset.id); }
      else if (act === 'add-box') addBox();
      else if (act === 'rev-start') revStart();
      else if (act === 'add-item') addRows([{}], 'item', key);
      else if (act === 'cat-items') openCatPop(b, key);
      else if (act === 'fold') { if (st.fold.has(key)) st.fold.delete(key); else st.fold.add(key); renderView(); }
      else if (act === 'del-box') { const bx = deptBoxes(st.view).find((x) => x.key === key); if (bx && confirm((bx.name || '이 세부사업') + '의 줄 ' + bx.rows.length + '개를 모두 지울까요? (되돌리기로 살릴 수 있어요)')) delBox(key); }
    });
    bindDrag(grid);
    bindEdu(); bindAllocs(); bindMid();
    // 작년 산출식: 단가·수량·횟수·금액·작년 칸에 마우스를 올리거나 칸에 들어가면 바로 떠요(칸을 따로 두지 않아요)
    const tipCell = (e) => { const td = e.target.closest && e.target.closest('td.c-num, td.c-q, td.c-amt, td.c-prev'); const tr = td && td.closest('tr[data-id]'); return tr && grid.contains(tr) ? tr : null; };
    grid.addEventListener('mouseover', (e) => { const tr = tipCell(e); if (tr) tipFor(tr, true); else if (!tipCell({ target: document.activeElement })) hideTip(); });
    grid.addEventListener('mouseleave', () => { const tr = tipCell({ target: document.activeElement }); if (tr) tipFor(tr, true); else hideTip(); });
    grid.addEventListener('focusin', (e) => { const tr = tipCell(e); if (tr) tipFor(tr, true); else hideTip(); });
    grid.addEventListener('focusout', () => hideTip());
    window.addEventListener('scroll', hideTip, true);
    $('#dv-note').addEventListener('click', (e) => { if (!e.target.closest('[data-go-note]')) return; const nb = $('.note-bub:not(.done)', grid) || $('.note-bub', grid); const tr = nb && nb.closest('tr'); if (tr) { tr.scrollIntoView({ behavior: 'smooth', block: 'center' }); tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash'); } });
    $('#dv-subs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-sub]'); if (!b || e.currentTarget.dataset.dragged) return;
      const k = b.dataset.sub; if (st.fold.has(k)) { st.fold.delete(k); renderView(); }
      const el = k ? $('tbody.box[data-box="' + CSS.escape(k) + '"]', grid) : grid;
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    });
    $('#dv-add').onclick = () => addBox();
    $('#dv-fill-own').onclick = () => fillOwners(deptRows(st.view).filter((r) => !ownKey(r)).map((r) => r.id), '');
    $('#dv-mine').onclick = () => { if (multiView()) { const me = st.user.email; const only = (st.who || []).length === 1 && st.who[0] === me; st.who = only ? [] : [me]; st.focusIds = null; renderView(); renderTabs(); return; } st.mine = !st.mine; renderView(); if (st.mine && !deptRows(st.view).some((r) => r.owner === st.user.email)) toast('내가 맡은 줄이 아직 없어요. 줄의 담당자 칸에서 내 이름을 고르세요.'); };
    $('#dv-undo').onclick = undoOp; $('#dv-redo').onclick = redoOp;
    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || $('#view-dept').hidden) return;
      const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
      const a = document.activeElement;
      // 글자를 고치는 중(아직 저장 전)이면 입력칸 자체 되돌리기를 써요
      if (a && a.tagName === 'INPUT' && a.closest('tr[data-id]') && st.pending[a.closest('tr').dataset.id]) return;
      if (a && a.tagName === 'TEXTAREA') return;
      e.preventDefault(); if (k === 'y' || e.shiftKey) redoOp(); else undoOp();
    });
    $('#dv-submit').onclick = toggleSubmit;
    $('#dv-done-all').onclick = () => { const id = st.view; const mr = (id === ME ? myRows() : id === ALLR ? st.rows.filter(live) : deptRows(id)).filter((r) => r.owner && r.owner === myEmail() && r.dept !== REV); const all = mr.length && mr.every((r) => r.done); setDone(mr, !all); };
    $('#dv-save').onclick = saveNow;
    $('#dv-print').onclick = openPrint;
    $('#pv-close').onclick = () => ($('#pv-modal').hidden = true);
    $('#pv-approval').oninput = () => ($('#pv-paper').innerHTML = printHtml(chatId(), $('#pv-approval').value));
    $('#pv-print').onclick = doPrint;
    const CHAT_KEY = SITE.k('req-chat-open');
    const setChat = (open, save) => { $('.rq-body').classList.toggle('chat-open', open); $('#dv-chat-btn').classList.toggle('on', open); $('#dv-chat-btn').setAttribute('aria-pressed', open ? 'true' : 'false'); if (save !== false) localStorage.setItem(CHAT_KEY, open ? '1' : '0'); if (open) { const last = st.chat.slice(-1)[0]; if (last) localStorage.setItem(seenKey(chatId()), String(last.at)); st.unread[chatId()] = 0; renderTabs(); renderChatBadge(); tellUnread(); if (document.body.classList.contains('rq-sheet')) renderAll(); } };
    // 대화방: 처음 한 번만 열렸다가 버튼 쪽으로 접혀 들어가요(어디 있는지 보이게). 그다음부터는 마지막에 둔 대로
    const INTRO_KEY = SITE.k('req-chat-intro');
    let introT = null;
    const minimizeChat = () => {
      const c = $('#dv-chat'); const btn = $('#dv-chat-btn');
      if (!chatOpen()) return;
      const a = c.getBoundingClientRect(); const b = btn.getBoundingClientRect();
      if (!a.width || !b.width || matchMedia('(prefers-reduced-motion: reduce)').matches) { setChat(false); return; }
      c.style.transformOrigin = 'top left';
      c.style.transition = 'transform .45s cubic-bezier(.4,0,.2,1), opacity .45s';
      c.style.transform = 'translate(' + (b.left - a.left) + 'px,' + (b.top - a.top) + 'px) scale(' + (b.width / a.width) + ',' + (b.height / a.height) + ')';
      c.style.opacity = '0';
      setTimeout(() => { setChat(false); c.style.transition = c.style.transform = c.style.opacity = c.style.transformOrigin = ''; btn.classList.add('ping'); setTimeout(() => btn.classList.remove('ping'), 1600); }, 460);
    };
    const chatStart = () => {
      if (!localStorage.getItem(INTRO_KEY)) {
        localStorage.setItem(INTRO_KEY, '1');
        setChat(true, false); placeChat();
        // 대화방을 만지면 그대로 둬요
        const keep = () => { clearTimeout(introT); introT = null; };
        $('#dv-chat').addEventListener('pointerdown', keep, { once: true }); $('#dv-chat').addEventListener('focusin', keep, { once: true });
        introT = setTimeout(() => { introT = null; minimizeChat(); }, 2600);
        return;
      }
      setChat(localStorage.getItem(CHAT_KEY) === '1', false); placeChat();
    };
    openChatDefault = chatStart;
    setChat(localStorage.getItem(CHAT_KEY) === '1', false);
    $('#dv-chat-btn').onclick = () => { clearTimeout(introT); introT = null; setChat(!$('.rq-body').classList.contains('chat-open')); placeChat(); };
    bindChatWindow();
    $('#dv-chat-dept').onchange = (e) => { st.chatDept = e.target.value; watchChat(); renderChatBadge(); renderView(); };
    $('#dv-chat-dept').onmousedown = (e) => e.stopPropagation();
    $('#dv-chat-close').onclick = () => { clearTimeout(introT); introT = null; minimizeChat(); };
    $('#dv-send').onsubmit = (e) => { e.preventDefault(); sendChat(); };
    // 대화방 속 의견 글: 줄 이름을 누르면 그 줄로, '답하기'는 그 의견에 답(의견 창에도 붙어요)
    $('#dv-msgs').addEventListener('click', (e) => {
      const g = e.target.closest('[data-chat-row]'); if (g) { gotoRow(g.dataset.chatRow); return; }
      const rb = e.target.closest('[data-chat-rep]'); if (rb) { const m = st.chat.find((x) => x.id === rb.dataset.chatRep); if (m) { st.chatReply = m; renderChatReply(); $('#dv-text').focus(); } }
    });
    $('#dv-reply').addEventListener('click', (e) => { if (e.target.closest('[data-chat-rep-x]')) { st.chatReply = null; renderChatReply(); } });
    $('#dv-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat(); } });

    const closeSheet = () => { flushAll(); go('all'); };
    $('#dv-close').onclick = closeSheet;
    $('#rq-backdrop').onclick = closeSheet;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('rq-sheet') && $('#pv-modal').hidden) closeSheet(); });
    { const tb = $('#av-table'); let dragId = null; const clear = () => $$('tr.drop-up, tr.drop-down, tr.dragging', tb).forEach((t) => t.classList.remove('drop-up', 'drop-down', 'dragging'));
      tb.addEventListener('dragstart', (e) => { const g = e.target.closest && e.target.closest('.dgrip'); if (!g || !st.admin) { e.preventDefault(); return; } const tr = g.closest('tr'); dragId = tr.dataset.d; tr.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.setDragImage(tr, 20, 16); } catch (er) { /* 무시 */ } });
      tb.addEventListener('dragover', (e) => { if (!dragId) return; const tr = e.target.closest('tbody tr[data-d]'); if (!tr) return; e.preventDefault(); const r = tr.getBoundingClientRect(); const up = e.clientY < r.top + r.height / 2; $$('tr.drop-up, tr.drop-down', tb).forEach((t) => t.classList.remove('drop-up', 'drop-down')); if (tr.dataset.d !== dragId) tr.classList.add(up ? 'drop-up' : 'drop-down'); });
      tb.addEventListener('drop', (e) => { if (!dragId) return; const tr = e.target.closest('tbody tr[data-d]'); const from = dragId; dragId = null; if (!tr || tr.dataset.d === from) { clear(); return; } e.preventDefault(); const r = tr.getBoundingClientRect(); const up = e.clientY < r.top + r.height / 2; clear(); moveDept(from, tr.dataset.d, up); });
      tb.addEventListener('dragend', () => { dragId = null; clear(); }); }
    $('#av-table').addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-act]');
      { const pb = e.target.closest('[data-prog]'); if (pb) { e.preventDefault(); st.progOpen = st.progOpen || new Set(); const k = pb.dataset.prog; if (st.progOpen.has(k)) st.progOpen.delete(k); else st.progOpen.add(k); renderAll(); return; } }
      if (e.target.closest('[data-stop]')) return;
      if (!b) { const tr = e.target.closest('tr[data-d]'); if (tr) { e.preventDefault(); go(tr.dataset.d); } return; }
      const d = b.closest('tr').dataset.d;
      const cf = b.dataset.act === 'confirm';
      if (cf && (await flushAll()).some((x) => x === false)) return;
      const to = { state: cf ? 'confirmed' : 'draft' };
      // 마감한 순간의 줄도 서버에 한 벌. 부서 확정 없이 바로 마감한 부서는 지금 줄이 처음 요구액이에요
      if (cf) { to.last = firstPack(deptRows(d), WD.act.close); if (statusOf(d) === 'draft' && !ReqFirst.has(st.status[d])) to.first = firstPack(deptRows(d), WD.act.close); }
      store.setStatus(st.year, d, to).then(() => { toast(deptName(d) + ': ' + (cf ? '마감했어요. 이제 잠겨요. 마감본은 복원점에도 저장했어요.' : '다시 고칠 수 있게 풀었어요.')); if (cf) snapSave('마감: ' + deptName(d), 'confirm', d, (s) => { s.req.status[d] = Object.assign({}, s.req.status[d], { state: 'confirmed' }); }).catch((e) => console.error(e)); }, fail);
    });
    $('#av-seed').onclick = () => seedFromAdmin(false);
    $('#av-seedbar').addEventListener('click', (e) => { const h = e.target.closest('[data-seed-hide]'); if (h) { st.seedHide = +h.dataset.seedHide; renderSeedBar(); return; } if (e.target.closest('[data-seed]')) seedFromAdmin(false); });
    // 편성 도우미에서 작년 자료가 바뀌면 안내 막대도 다시
    window.addEventListener('storage', (e) => { if (e.key === ADMIN_KEY && st.view === BIZ) renderBiz(); });
    window.addEventListener('storage', (e) => { if (e.key === OWNREV_KEY && st.admin && PUB_OK_()) { publishOwnRev(); renderTabs(); if (st.view === 'all') gyoAgain(); } if (e.key === ADMIN_KEY && st.admin && PUB_OK_()) { publishDefer(); publishAllocs(); } if (e.key === ADMIN_KEY && st.admin && st.view === 'all') renderSeedBar(); });
    $('#av-people').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pp]'); if (!b) return;
      const t = peopleTable();
      if (b.dataset.pp === 'copy') copy(t.map((r) => r.join('\t')).join('\n'), '담당자 목록을 복사했어요. 엑셀에 붙여 넣으세요.');
      else {
        const csv = '\ufeff' + t.map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = st.year + '_부서별_담당자.csv'; document.body.appendChild(a); a.click(); a.remove();
        toast('담당자 목록 파일을 받았어요.');
      }
    });

    // 관리
    $('#ad-approval').onchange = (e) => store.saveConfig(st.year, { approval: e.target.value }).catch(fail);
    $('#ad-depts').addEventListener('change', (e) => {
      const row = e.target.closest('.dept-row'); if (!row) return;
      const list = depts().map((d) => Object.assign({}, d)); const d = list.find((x) => x.id === row.dataset.id); if (!d) return;
      const k = e.target.dataset.k;
      if (k === 'name') {
        if (isBuilt(d) || d.id === REV) { renderAdmin(); return; }
        const raw = e.target.value.trim(); const nm = C.cleanDept(raw);
        if (!nm) { toast('부서 이름을 적어 주세요. 한글·영문·숫자만 돼요.'); renderAdmin(); return; }
        if (BUILT.includes(nm) || deptTaken(nm, d.id)) { toast("'" + nm + "'은(는) 이미 있는 부서예요."); renderAdmin(); return; }
        if (nm === d.name) { e.target.value = nm; return; }
        if (nm !== raw) toast("띄어쓰기·특수문자는 빼고 '" + nm + "'(으)로 저장했어요.");
        d.name = nm;
        if (gone(nm)) { store.saveConfig(st.year, { depts: list, deptMap: Object.assign({}, deptMap(), { [C.key(nm)]: d.id }) }).catch(fail); return; } // 지웠던 이름을 다시 쓰면 그 부서로
      } else if (k === 'kind') d.kind = e.target.value;
      else if (k === 'head') { const v = e.target.value.replace(/\s+/g, ''); if (!v || v === (d.head || '')) return; d.head = v; }
      else return;
      store.saveConfig(st.year, { depts: list }).catch(fail);
    });
    // 부서장 칸: 누르면 적힌 이름을 잠깐 비워 목록 전체가 보이게(아무것도 안 고르고 나가면 원래 이름 그대로)
    $('#ad-depts').addEventListener('focusin', (e) => { const i = e.target.closest('input[data-k="head"]'); if (!i || i.dataset.was != null) return; i.dataset.was = i.value; if (i.value) { i.placeholder = i.value; i.value = ''; } });
    $('#ad-depts').addEventListener('focusout', (e) => { const i = e.target.closest('input[data-k="head"]'); if (!i || i.dataset.was == null) return; if (!i.value.trim()) i.value = i.dataset.was; delete i.dataset.was; });
    $('#ad-depts').addEventListener('click', (e) => {
      if (e.target.dataset.act === 'add-built') { addBuilt([e.target.dataset.n]); return; }
      if (e.target.dataset.act !== 'del-dept') return;
      const id = e.target.closest('.dept-row').dataset.id;
      if (id === REV || isBuilt(depts().find((d) => d.id === id) || {})) return;
      if (deptRows(id).length) { openMoveDel(e.target, id); return; }
      const nm = (depts().find((d) => d.id === id) || {}).name || '';
      store.saveConfig(st.year, { depts: depts().filter((d) => d.id !== id), deptMap: Object.assign({}, deptMap(), nm ? { [C.key(nm)]: '' } : {}) }).catch(fail);
    });
    $('#ad-snap').onclick = openSnap; $('#ad-log').onclick = openLog;
    $('#av-first').onclick = (e) => { if (e.target.closest('[data-first-open]')) openFirst(); };
    $('#ad-first').onclick = openFirst; $('#ad-trash').onclick = openTrash; $('#av-trash-note').onclick = (e) => { if (e.target.closest('[data-trash-open]')) openTrash(); };
    $('#ad-junk-dept').onclick = () => {
      const junk = depts().filter((d) => d.id !== REV && !C.okDept(String(d.name || '').replace(/\s+/g, '')) && d.name !== '새 부서');
      const keep = junk.filter((d) => deptRows(d.id).length); const del = junk.filter((d) => !deptRows(d.id).length);
      if (!del.length) { toast('요구 줄이 있는 부서뿐이라 지우지 않았어요. 줄을 다른 부서로 옮긴 뒤 다시 눌러 주세요.'); return; }
      if (!confirm('이 부서 ' + del.length + '개를 지울까요?\n\n' + del.map((d) => '· ' + d.name).join('\n') + (keep.length ? '\n\n(요구 줄이 있는 ' + keep.length + '개는 남겨요)' : ''))) return;
      const ids = new Set(del.map((d) => d.id));
      store.saveConfig(st.year, { depts: depts().filter((d) => !ids.has(d.id)) }).then(() => toast('부서 ' + del.length + '개를 지웠어요.')).catch(fail);
    };
    const addDept = (kind) => { let nm = kind === '교과' ? '새교과' : '새부서'; for (let i = 2; deptTaken(nm); i++) nm = nm.replace(/\d*$/, '') + i; const id = 'd' + Date.now().toString(36); deptFocus = id; store.saveConfig(st.year, { depts: insertDept(depts().slice(), { id, name: nm, head: '', kind }) }).catch(fail); };
    $('#ad-add-dept').onclick = () => addDept('부서'); $('#ad-add-sub').onclick = () => addDept('교과');
    $('#ad-duty-btn').onclick = () => $('#ad-duty').click();
    $('#ad-fill-own').onclick = (e) => { e.currentTarget.disabled = true; const b = e.currentTarget; autoOwners().catch(fail).finally(() => { b.disabled = false; }); };
    $('#ad-twin-dept').onclick = (e) => openTwins(e.currentTarget);
    $('#ad-duty-cand').addEventListener('change', (e) => { const c = e.target.closest('[data-dc]'); if (c && dutyCand) { dutyCand.items[+c.dataset.dc].on = c.checked; renderDutyCand(); } });
    $('#ad-duty-cand').addEventListener('click', (e) => { if (e.target.closest('[data-dc-close]')) { dutyCand = null; renderDutyCand(); } else if (e.target.closest('[data-dc-go]')) { e.target.disabled = true; dutyApply().catch(fail); } });
    $('#ad-cat-miss').addEventListener('pointerdown', (e) => { const s = e.target.closest('select[data-cm]'); if (s) fillCatSel(s); });
    $('#ad-cat-miss').addEventListener('focusin', (e) => { const s = e.target.closest('select[data-cm]'); if (s) fillCatSel(s); });
    $('#ad-cat-miss').addEventListener('click', (e) => { const b = e.target.closest('[data-cm-go]'); if (b) catMissApply(+b.dataset.cmGo, b.parentNode.querySelector('select').value); });
    $('#ad-std').addEventListener('click', (e) => { const b = e.target.closest('[data-std]'); if (!b) return; b.disabled = true; if (b.dataset.std === 'go') stdApply(); else stdUndo(); });
    $('#ad-cat').onchange = (e) => { if (e.target.files[0]) catUpload(e.target.files[0]); e.target.value = ''; };
    $('#ad-duty').onchange = (e) => { if (e.target.files[0]) importDuty(e.target.files[0]); e.target.value = ''; };
    const allowOf = (email) => { const p = st.allowList.find((x) => x.email === email) || {}; return Object.assign({ name: p.name || '', depts: (p.depts || []).slice(), admin: !!p.admin }, p.mid ? { mid: true } : {}, p.boss ? { boss: true } : {}); };
    $('#ad-allow').addEventListener('change', (e) => {
      const pt = e.target.closest('tr[data-pend]');
      if (pt) {
        const list = roster().map((x) => Object.assign({}, x, { depts: (x.depts || []).slice() })); const p = list[+pt.dataset.pend]; if (!p) return;
        if (e.target.dataset.pdept) { const id = e.target.dataset.pdept; p.depts = e.target.checked ? [...new Set(p.depts.concat(id))] : p.depts.filter((x) => x !== id); saveRoster(list).catch(fail); return; }
        if (e.target.dataset.k === 'pemail') {
          const em = e.target.value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { toast('이메일 모양이 아니에요.'); return; }
          const cur = allowOf(em);
          const mine = st.rows.filter((r) => live(r) && !r.owner && nameKey(r.ownerName) === p.name).map((r) => [r.id, Object.assign({ owner: em, ownerName: '' }, r.ownerAuto === r.ownerName ? { ownerAuto: em } : {})]);
          store.setAllow(em, Object.assign(cur, { name: cur.name || p.name, depts: [...new Set((cur.depts || []).concat(p.depts))] })).then(() => saveRoster(list.filter((x) => x !== p))).then(() => (mine.length ? store.updateRows(st.year, mine) : null)).then(() => toast(p.name + ' 선생님을 로그인 명단에 넣었어요.' + (mine.length ? ' 맡은 줄 ' + mine.length + '개도 연결했어요.' : '')), fail);
        }
        return;
      }
      const tr = e.target.closest('tr[data-e]'); if (!tr) return; const em = tr.dataset.e; const v = allowOf(em);
      if (e.target.dataset.dept) { const id = e.target.dataset.dept; v.depts = e.target.checked ? [...new Set(v.depts.concat(id))] : v.depts.filter((x) => x !== id); }
      else if (e.target.dataset.k === 'admin') v.admin = e.target.checked;
      else if (e.target.dataset.k === 'boss') { if (e.target.checked) v.boss = true; else delete v.boss; }
      else if (e.target.dataset.k === 'mid') { if (e.target.checked) { v.mid = true; v.depts = [...new Set(v.depts.concat(cap().depts || []))]; } else delete v.mid; }
      else if (e.target.dataset.k === 'name') v.name = e.target.value.trim();
      store.setAllow(em, v).then(() => saving(false), fail);
    });
    $('#ad-allow').addEventListener('click', (e) => {
      if (e.target.dataset.act === 'pdel') { const i = +e.target.closest('tr').dataset.pend; const p = roster()[i]; saveRoster(roster().filter((x, j) => j !== i)).then(() => toast(p.name + ' 을(를) 뺐어요.'), fail); return; }
      if (e.target.dataset.act === 'aka') { const em = e.target.closest('tr').dataset.e; const a = String(prompt((allowOf(em).name || em) + ' 선생님이 함께 쓰는 다른 로그인 주소를 적어 주세요.') || '').trim().toLowerCase(); if (!a) return;
        if (!/^[^@\s]+@[^@\s]+$/.test(a)) { toast('주소 모양이 아니에요.'); return; }
        if (st.allowList.some((x) => x.email === a)) { toast('그 주소는 명단에 따로 있어요. 위 [합치기]로 한 줄로 합쳐 주세요.'); return; }
        store.setAlias(a, { to: em, by: myEmail(), at: new Date().toISOString() }).then(() => toast(a + ' 로 들어와도 같은 사람이에요.'), fail); return; }
      if (e.target.dataset.act !== 'del') return; const em = e.target.closest('tr').dataset.e; const v = allowOf(em);
      store.removeAllow(em).then(() => toast(em + ' 을(를) 명단에서 뺐어요.', { label: '되돌리기', fn: () => store.setAllow(em, v) }), fail);
    });
    $('#ad-dups').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act="merge"]'); if (!b) return; const g = dupGroups()[+b.closest('.rq-dup').dataset.g]; if (!g) return;
      const keep = $('select', b.closest('.rq-dup')).value; const others = g.map((p) => p.email).filter((x) => x !== keep);
      if (!confirm((g[0].name || keep) + ' 선생님을 한 줄로 합칠까요?\n\n남는 주소: ' + keep + '\n같이 쓰는 주소: ' + others.join(', ') + '\n\n부서·권한은 합치고, 담당·완료 표시는 남는 주소로 옮겨요. 어느 주소로 들어와도 같은 사람이에요.')) return;
      b.disabled = true; mergePeople(keep, others).then((n) => toast('합쳤어요. 담당·완료 ' + n + '줄을 옮겼어요.'), (er) => { b.disabled = false; fail(er); });
    });
    $('#ad-requests').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b) return; const row = b.closest('.rq-req'); const em = row.dataset.e;
      const r = st.requests.find((x) => x.email === em) || {};
      if (b.dataset.act === 'ok') { const d = $('select', row).value; store.setAllow(em, { name: r.name || '', depts: d ? [d] : [], admin: false }).then(() => store.removeRequest(em)).then(() => toast(em + ' 승인했어요.'), fail); }
      else store.removeRequest(em).then(() => toast(em + ' 요청을 지웠어요. 다시 로그인하면 다시 요청이 와요.'), fail);
    });
    $('#ad-add-person').onsubmit = (e) => {
      e.preventDefault(); const em = $('#ad-new-email').value.trim().toLowerCase(); if (!em) return;
      store.setAllow(em, Object.assign(allowOf(em), { name: $('#ad-new-name').value.trim() || allowOf(em).name })).then(() => { $('#ad-new-email').value = ''; $('#ad-new-name').value = ''; }, fail);
    };
    $('#ad-paste-btn').onclick = () => { $('#ad-paste').hidden = false; $('#ad-paste-text').focus(); };
    $('#ad-paste-cancel').onclick = () => ($('#ad-paste').hidden = true);
    $('#ad-paste-ok').onclick = async () => {
      const r = C.parseRoster($('#ad-paste-text').value, depts().map((d) => d.name));
      const idOf = (n) => (depts().find((d) => d.name === n) || {}).id;
      try {
        for (const p of r.rows) { const cur = allowOf(p.email); await store.setAllow(p.email, { name: p.name || cur.name, depts: [...new Set(cur.depts.concat(p.depts.map(idOf).filter(Boolean)))], admin: cur.admin || p.admin }); }
        // 이메일 없는 줄: 이름·부서만 먼저(이미 명단에 같은 이름이 있으면 부서만 더해요)
        let nn = 0; const list = roster().map((x) => Object.assign({}, x, { depts: (x.depts || []).slice() }));
        for (const p of r.names || []) {
          const ids = p.depts.map(idOf).filter(Boolean);
          const known = st.allowList.find((x) => String(x.name || '').replace(/\s+/g, '') === p.name);
          if (known) { const nd = [...new Set((known.depts || []).concat(ids))]; if (nd.length !== (known.depts || []).length) await store.setAllow(known.email, Object.assign(allowOf(known.email), { depts: nd })); continue; }
          const was = list.find((x) => x.name === p.name); if (was) was.depts = [...new Set(was.depts.concat(ids))]; else { list.push({ name: p.name, depts: ids }); nn++; }
        }
        if ((r.names || []).length) await saveRoster(list);
        $('#ad-paste-msg').textContent = r.rows.length + '명 넣음' + (nn ? ' · 이메일 없이 ' + nn + '명(표 아래에서 이메일 적기)' : '') + (r.bad.length ? ' · 못 읽은 줄: ' + r.bad.join(', ') : '');
        if (!r.bad.length) { $('#ad-paste-text').value = ''; }
      } catch (e) { fail(e); }
    };
    $('#ad-conn').addEventListener('click', (e) => {
      const id = e.target.id;
      if (id === 'ad-copy-rules-open') { const em = $('#ad-owner').value.trim().toLowerCase(); if (!/@/.test(em)) { toast('관리자 이메일을 적어 주세요.'); return; }
        const acct = $('#ad-console-acct').value.trim().toLowerCase(); localStorage.setItem(OWNER_KEY, em); if (acct) localStorage.setItem(CONSOLE_KEY, acct); else localStorage.removeItem(CONSOLE_KEY);
        const cfg = firebaseConfig(); window.open(rulesUrl(cfg.projectId, acct), '_blank', 'noopener'); // 클릭 바로 그때 열어야 새 탭이 막히지 않아요
        copy(C.rules(em), '보안 규칙을 복사했어요. 새 탭의 규칙 화면에서 있던 글을 지우고 붙여 넣은 뒤 게시하세요.'); return; }
      if (id === 'ad-copy-rules') { const em = $('#ad-owner').value.trim().toLowerCase(); if (!/@/.test(em)) { toast('관리자 이메일을 적어 주세요.'); return; } localStorage.setItem(OWNER_KEY, em); copy(C.rules(em), '보안 규칙을 복사했어요. Firestore 규칙 탭에 붙여 넣고 게시하세요.'); }
      if (id === 'ad-connect') { const c = C.parseConfig($('#ad-cfg').value); if (!c) { toast('apiKey와 projectId를 찾지 못했어요. firebaseConfig 부분을 통째로 붙여 넣어 주세요.'); return; } const em = $('#ad-owner').value.trim().toLowerCase(); if (em) localStorage.setItem(OWNER_KEY, em); localStorage.setItem(CFG_KEY, JSON.stringify(c)); toast('연결 정보를 저장했어요. 다시 열어 로그인할게요.'); setTimeout(() => location.reload(), 900); }
      if (id === 'ad-copy-link') copy(teacherLink(firebaseConfig()), '선생님용 주소를 복사했어요.');
      if (id === 'ad-reset-demo') store.resetDemo().then(() => location.reload());
    });
    window.addEventListener('beforeunload', flushAll);
    window.addEventListener('afterprint', () => ($('#rq-print').innerHTML = ''));
  }

  /* ---------- 떠 있는 대화방: 제목줄을 끌어 옮기고, 오른쪽 아래 모서리로 크기 조절. 위치·크기는 이 브라우저에 기억 ---------- */
  const BOX_KEY = SITE.k('req-chat-box');
  const floating = () => { const c = $('#dv-chat'); return c && getComputedStyle(c).position === 'fixed' && window.innerWidth > 760; };
  function placeChat() {
    const c = $('#dv-chat'); if (!c) return;
    if (!floating()) { c.style.left = c.style.top = c.style.width = c.style.height = c.style.right = c.style.bottom = ''; return; }
    let b = null; try { b = JSON.parse(localStorage.getItem(BOX_KEY)); } catch (e) { /* 무시 */ }
    if (!b) { c.style.left = c.style.top = c.style.width = c.style.height = c.style.right = c.style.bottom = ''; return; }
    const W = window.innerWidth; const H = window.innerHeight;
    const w = Math.min(Math.max(260, b.w), W - 16); const h = Math.min(Math.max(260, b.h), H - 16);
    const x = Math.min(Math.max(8, b.x), W - w - 8); const y = Math.min(Math.max(8, b.y), H - h - 8);
    Object.assign(c.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', right: 'auto', bottom: 'auto' });
  }
  function saveBox() { const r = $('#dv-chat').getBoundingClientRect(); localStorage.setItem(BOX_KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) })); }
  function bindChatWindow() {
    const c = $('#dv-chat'); const head = $('#dv-chat-head');
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (!floating() || e.target.closest('button')) return;
      const r = c.getBoundingClientRect();
      Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto', bottom: 'auto' });
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height };
      head.setPointerCapture(e.pointerId); c.classList.add('moving'); e.preventDefault();
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const x = Math.min(Math.max(8, e.clientX - drag.dx), window.innerWidth - drag.w - 8);
      const y = Math.min(Math.max(8, e.clientY - drag.dy), window.innerHeight - drag.h - 8);
      c.style.left = x + 'px'; c.style.top = y + 'px';
    });
    const end = () => { if (!drag) return; drag = null; c.classList.remove('moving'); saveBox(); };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
    // 크기: CSS resize 손잡이로 바꾸면 저장
    let t = null;
    if (window.ResizeObserver) new ResizeObserver(() => { if (!floating() || !c.style.width) return; clearTimeout(t); t = setTimeout(saveBox, 300); }).observe(c);
    c.addEventListener('pointerdown', (e) => {
      // 오른쪽 아래 손잡이를 처음 잡을 때 위치를 고정해 둬야 손잡이 방향으로 커져요
      if (!floating() || c.style.width) return;
      const r = c.getBoundingClientRect();
      if (e.clientX > r.right - 22 && e.clientY > r.bottom - 22) Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto', bottom: 'auto' });
    });
    window.addEventListener('resize', placeChat);
  }

  // 부서 목록이 생기면 대화방 안 읽음 구독
  const _route = route;
  route = function () { _route(); if (!watchUnread._on && st.config) { watchUnread._on = true; watchUnread(); } }; // eslint-disable-line no-func-assign

  window.__appOk = true;
  start();
})();
