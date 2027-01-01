/* 호남중 교비회계 본예산 편성 도우미 - 화면 로직 */
(function () {
  'use strict';
  const { evalFormula, roundUnit, basicOp, bizLimit, committeeCount, fundOfRevenue, isSettlementFund, fmt } = window.Calc;
  // 요약 숫자(현황·합계·카드)는 '38억 672만'(js/won.js). 표 줄·입력·산출식·인쇄·에듀파인 파일은 fmt(원 단위) 그대로
  const fE = (n) => (window.Won ? window.Won.eok(n) : fmt(n)); const fH = (n) => (window.Won ? window.Won.h(n) : fmt(n));
  const S = window.Schedule;
  const D = window.Docs;
  const STORE_KEY = SITE.k('budget-v1');
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').replace(/[\s․·•]/g, '');
  const uid = () => Math.random().toString(36).slice(2, 9);
  const ICON = {
    check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    doc: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5l3 3v10H4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M9 1.5v3h3M6 8h4M6 10.5h4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    sheet: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 6h12M2 10h12M6 2v12" stroke="currentColor" stroke-width="1.3"/></svg>',
    copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M11 5V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h2" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
    lock: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    chev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /* ---------------- 지침 데이터 ---------------- */
  // 학년도에 맞는 지침을 고른다: 그 학년도 지침이 있으면 그것, 없으면 그 전 학년도 중 가장 최근 지침
  const GUIDE_LIST = Object.values(window.GUIDES).sort((a, b) => a.year - b.year);
  function pickGuide(year) {
    const y = +year || 2027; let g = GUIDE_LIST[0];
    GUIDE_LIST.forEach((x) => { if (x.year <= y) g = x; });
    return g;
  }
  const savedYear = (() => { try { return JSON.parse(localStorage.getItem(STORE_KEY)).year; } catch (e) { return null; } })();
  const guide = pickGuide(savedYear || 2027);
  const AN = guide.allocName || '총액배분사업비'; // 2027: 통합교부사업비
  const AS = guide.allocShort || '총액배분사업';
  const subIndex = [];
  guide.programs.forEach((p) => p.units.forEach((u) => u.subs.forEach((s) => subIndex.push({ p: p.name, u: u.name, s: s.name, desc: s.desc, items: s.items, note: s.note }))));
  const costByName = {};
  guide.cost.forEach((c) => { costByName[c.name] = c; });
  const revByCode = {};
  guide.revenue.forEach((r) => { revByCode[r.code] = r; });
  const LABOR_RE = /^A10/;
  const templatesFor = (sub) => { const k = norm(sub); return guide.templates.filter((t) => norm(t.s) === k); };
  const subMeta = (name) => subIndex.find((x) => x.s === name);

  /* ---------------- 상태 ---------------- */
  const OLD_DEFAULT_DEPTS = ['교무기획부', '교육연구부', '학생생활부', '진로진학부', '정보과학부', '행정실'];
  // 학교별 기본 부서(js/site.js): 호남중은 업무분장표 부서, 호남고는 행정실만 두고 업무분장표를 받으면 채워요
  const DEFAULT_DEPTS = SITE.depts;
  function defaultState() {
    const sd = JSON.parse(JSON.stringify(window.SCHOOL_DEFAULT));
    return {
      v: 1,
      year: 2027,
      guideId: guide.id,
      school: {
        name: sd.name, corp: sd.corp, office: sd.office, kind: sd.kind,
        classes: sd.classes, students: sd.students, area: sd.area, staff: sd.staff, committee: sd.committee, committeeQuota: sd.committeeQuota, committeeBasis: sd.committeeBasis, quotaBasisSet: true,
        wage: sd.wage, safety: sd.safety, utility: sd.utility || 0, basicManual: sd.basicManual || 0, ref2027: sd.ref2027 || null, secretary: 1, priceFactor: guide.basicOp.priceFactor, roundUnit: 1
      },
      setup: { chairman: '', principal: '', vice: '', adminChief: '', officer: '', place: '본관 회의실', placeAdj: '본관 회의실', placeCouncil: '본관 회의실', adjusters: '교감, 각 부장교사, 행정실장' },
      setupOpen: true,
      depts: (Array.isArray(sd.depts) && sd.depts.length ? sd.depts : DEFAULT_DEPTS).map((n) => ({ id: uid(), name: n, head: '' })),
      reqStatus: {},
      refDoc: guide.year >= 2027 ? '전북특별자치도교육청 예산과-14662(2026. 12. 1.) 2027학년도 사학기관 예산편성 및 운영지침 안내' : guide.sources[0].replace(' 2026학년도 사학기관 예산편성 및 운영지침 안내', ''),
      schedule: { plan: {}, todo: {}, fields: {} },
      selStep: 'guide',
      allocs: sd.allocs.map((a) => ({ id: uid(), name: a.name, amount: a.amount, dept: a.dept })),
      revenue: [],
      expense: [],
      stage: 'req',
      prevBudget: null,
      savedAt: null
    };
  }
  // 운영비재정결함보조금 세입 행(기본운영비 계산값)의 산출내역·산출식. 다음해 1~2월분 = (기본운영비 소계 - 공제) × 2/12, 천원 미만 올림
  const janFebOf = (r) => Math.ceil(((r.subtotal - r.safety) * 2) / 12 / 1000 - 1e-9) * 1000;
  // due: 법인이 내는 법정부담금만큼 교육청이 덜 보내는 돈(세입의 법인법정부담금 줄 합계). 총액은 같고 재원만 나뉘어요
  function basicOpRevText(r, due) {
    const jf = janFebOf(r); due = +due || 0;
    return { basis: '학교기본운영비(' + AN + ' 포함) 3~12월분 + 다음해 1~2월분' + (due ? ' (법인법정부담금 ' + fmt(due) + '원만큼 덜 받음)' : ''), formula: fmt(r.transfer - jf - due) + '원+' + fmt(jf) + '원' };
  }
  function migrate(s) {
    const d = defaultState();
    const basisSet = !!(s.school && s.school.quotaBasisSet);
    s.school = Object.assign({}, d.school, s.school || {});
    ['staff', 'committee', 'committeeQuota'].forEach((k) => { if (!+s.school[k]) s.school[k] = d.school[k]; });
    if (!s.school.corp || /○○/.test(s.school.corp)) s.school.corp = d.school.corp;
    // 호남고: 비어 있던 학교 숫자·통합교부는 교육청 현황표 기본값으로 채워요(직접 고친 값은 그대로)
    if (/고등/.test(String(s.school.kind || '')) && !+s.school.basicManual && +d.school.basicManual) ['classes', 'students', 'area', 'basicManual', 'safety', 'wage', 'utility', 'ref2027'].forEach((k) => { s.school[k] = d.school[k]; });
    // 견줘 보는 교육청 현황표 값이 예전 '예정' 값이면 최종 값으로(예산 금액은 그대로)
    { const sd = window.SCHOOL_DEFAULT; if (sd.refWas2027 && s.school.name === d.school.name && s.school.ref2027 && +s.school.ref2027.transfer === +sd.refWas2027 && d.school.ref2027) s.school.ref2027 = d.school.ref2027; }
    if (!(s.allocs || []).length && d.allocs.length) s.allocs = d.allocs;
    const hadAdj = s.setup && 'placeAdj' in s.setup;
    s.setup = Object.assign({}, d.setup, s.setup || {});
    // 회의 장소를 셋으로 나눔(2026-12-11): 예전 한 칸 값을 세 칸 모두에 그대로
    if (!hadAdj) { s.setup.placeAdj = s.setup.place; s.setup.placeCouncil = s.setup.place; }
    if (s.setupOpen == null) s.setupOpen = true;
    s.depts = s.depts || d.depts;
    // 예전 기본 부서를 손대지 않고 쓰던 경우에만 업무분장표 부서로 바꾼다
    const used = (n) => (s.expense || []).some((e) => e.dept === n) || (s.revenue || []).some((r) => r.dept === n) || (s.reqStatus || {})[n];
    if (s.depts.length === OLD_DEFAULT_DEPTS.length && s.depts.every((x, i) => x.name === OLD_DEFAULT_DEPTS[i] && !x.head) && !OLD_DEFAULT_DEPTS.some(used)) s.depts = d.depts;
    s.reqStatus = s.reqStatus || {};
    if (s.prevBudget === undefined) s.prevBudget = null;
    s.schedule = Object.assign({ plan: {}, todo: {}, fields: {} }, s.schedule || {});
    s.schedule.todo = s.schedule.todo || {}; s.schedule.fields = s.schedule.fields || {};
    s.selStep = s.selStep || 'guide';
    s.allocs = s.allocs || d.allocs;
    s.revenue = s.revenue || []; s.expense = s.expense || [];
    s.stage = s.stage || 'req';
    if (s.school.secretary == null) s.school.secretary = 1;
    // 2026-12-02 결정: 결원을 다시 뽑을 수 있으므로 업무추진비 한도는 운영위원 정원 기준으로 한다 (한 번만 바꾸고, 이후 사용자가 고른 값은 유지)
    if (!basisSet) { s.school.committeeBasis = 'quota'; s.school.quotaBasisSet = true; }
    if (s.school.utility == null) s.school.utility = 0;
    // 2026 기본값을 손대지 않고 쓰던 경우 2027 교육청 현황(예정)으로 바꾼다
    const y26 = window.SCHOOL_DEFAULT.y2026;
    if (guide.year >= 2027 && y26) {
      const sc = s.school;
      const ref26 = window.SCHOOL_DEFAULT.ref2026;
      // 세입 행이 기본운영비 계산값을 그대로 옮긴 것이었는지 (바꾸기 전 값 기준) 기억해 둔다
      const syncedBefore = [norm(basicOpRevText(basicOp(sc, guide, s.allocs || [])).formula)];
      if (ref26) syncedBefore.push(norm(fmt(ref26.marDec) + '원+' + fmt(ref26.janFeb) + '원'));
      if (+sc.classes === y26.classes && +sc.students === y26.students && +sc.wage === y26.wage && +sc.safety === y26.safety) applyDefault2027(s, false);
      else {
        // 학급수 등 일부만 고쳐 쓴 경우: 2026 값이 그대로 남은 칸만 2027 현황 값으로 바꾼다 (사용자가 고친 칸은 그대로)
        const sd = window.SCHOOL_DEFAULT;
        ['classes', 'students', 'wage', 'safety'].forEach((k) => { if (+sc[k] === +y26[k]) sc[k] = sd[k]; });
        if (!+sc.utility && sd.utility) sc.utility = sd.utility;
      }
      const sameAllocs = (s.allocs || []).length === y26.allocs.length && s.allocs.every((a, i) => a.name === y26.allocs[i].name && +a.amount === y26.allocs[i].amount);
      // 2026 통합교부사업으로 자동 생성만 하고 손대지 않은 세출 행(부서 지정 정도만 한 행)은 2027 목록으로 다시 만든다
      const autoRow = (e) => { const a = y26.allocs.find((x) => x.name === e.alloc); return a && norm(e.reqF) === norm(fmt(a.amount) + '원') && e.basis === e.alloc && !e.s && !e.cost && !(e.adjF && String(e.adjF).trim()) && !e.owner && !+e.prev && !e.memo; };
      const linkedRows = (s.expense || []).filter((e) => e.alloc);
      if (sameAllocs && linkedRows.every(autoRow)) {
        const deptOf = {}; linkedRows.forEach((e) => { if (e.dept) deptOf[e.alloc] = e.dept; });
        applyDefault2027(s, true);
        if (linkedRows.length) {
          s.expense = s.expense.filter((e) => !e.alloc);
          s.allocs.forEach((a) => s.expense.push({ id: uid(), p: '', u: '', s: '', item: a.name.replace(/\s+/g, '').slice(0, 20), cost: '', basis: a.name, reqF: fmt(a.amount) + '원', adjF: '', prev: 0, dept: deptOf[a.name] || '', owner: '', fund: '일반재원', alloc: a.name, memo: '' }));
        }
      }
      if (+sc.priceFactor === 1.9) sc.priceFactor = guide.basicOp.priceFactor;
      // 기본운영비 계산값을 그대로 옮겨 둔 세입 행(운영비재정결함보조금)은 바뀐 계산값으로 다시 맞춘다.
      // 2026 금액이 들어 있던 행은 그 금액이 2026 본예산액이므로, 전년도 칸이 비어 있으면 그 값을 넣는다.
      (s.revenue || []).forEach((rv) => {
        if (rv.src !== 'basicop' || !syncedBefore.includes(norm(rv.formula))) return;
        const was26 = ref26 && norm(rv.formula) === syncedBefore[1];
        Object.assign(rv, basicOpRevText(basicOp(sc, guide, s.allocs)));
        if (was26 && !+rv.prev) rv.prev = ref26.transfer;
      });
    }
    // 관련 공문을 손대지 않고 2026 기본값으로 쓰던 경우 새 학년도 지침 공문으로 바꾼다
    if (guide.year >= 2027 && (!s.refDoc || /예산과-14322|예산편성 교육자료/.test(s.refDoc))) s.refDoc = d.refDoc;
    // 지침이 바뀌며 이름이 바뀐 세부사업·비목을 새 이름으로 옮긴다 (예: 늘봄학교 운영 → 초등돌봄교육 운영)
    const rn = guide.renames || {};
    s.expense.forEach((e) => {
      if (rn.sub && rn.sub[e.s]) e.s = rn.sub[e.s];
      if (rn.cost && rn.cost[e.cost]) e.cost = rn.cost[e.cost];
    });
    return s;
  }
  /** 교육청 2027 현황표 값을 학교 정보(또는 통합교부사업 목록)에 넣는다 */
  function applyDefault2027(s, allocsToo) {
    const sd = window.SCHOOL_DEFAULT;
    if (allocsToo) { s.allocs = sd.allocs.map((a) => ({ id: uid(), name: a.name, amount: a.amount, dept: a.dept })); return; }
    ['classes', 'students', 'area', 'wage', 'safety', 'utility'].forEach((k) => { s.school[k] = sd[k]; });
    s.school.priceFactor = guide.basicOp.priceFactor;
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s && s.v === 1 ? migrate(s) : null;
    } catch (e) { return null; }
  }
  let state = load() || defaultState();
  if (state.school && state.school.ref2027) window.SCHOOL_DEFAULT.ref2027 = state.school.ref2027;

  /* ---------------- 되돌리기 · 다시 실행 ----------------
   * 저장할 때마다 바로 앞 상태를 기록해요. */
  const hist = { undo: [], redo: [], last: null, t: 0, el: null };
  const snap = () => JSON.stringify(state, (k, v) => (k === 'savedAt' ? undefined : v));
  function recordHistory() {
    const now = snap();
    if (hist.last == null) { hist.last = now; return; }
    if (now === hist.last) return;
    // 같은 입력칸에 이어서 타자 중이면 한 번으로 묶고, 그 밖의 변경(삭제·추가·선택)은 하나씩 기록해요
    const el = document.activeElement;
    const typing = el && el === hist.el && el.tagName === 'INPUT' && Date.now() - hist.t < 1500;
    if (!typing) { hist.undo.push(hist.last); if (hist.undo.length > 80) hist.undo.shift(); }
    hist.last = now; hist.t = Date.now(); hist.el = el; hist.redo = [];
    updateUndoButtons();
  }
  function updateUndoButtons() {
    const u = $('#btn-undo'); const r = $('#btn-redo'); if (!u) return;
    u.disabled = !hist.undo.length; r.disabled = !hist.redo.length;
    $$('[data-undo="undo"]').forEach((b) => (b.disabled = !hist.undo.length)); $$('[data-undo="redo"]').forEach((b) => (b.disabled = !hist.redo.length));
    u.title = '되돌리기 (Ctrl+Z)' + (hist.undo.length ? ' · ' + hist.undo.length + '번 가능' : '');
  }
  function travel(from, to, msg) {
    if (!from.length) { toast(msg[1]); return; }
    to.push(hist.last); hist.last = from.pop(); hist.t = 0;
    const keepSel = state.selStep; state = JSON.parse(hist.last); if (!state.selStep) state.selStep = keepSel;
    save(); renderAll(); updateUndoButtons(); toast(msg[0]);
  }
  const undo = () => travel(hist.undo, hist.redo, ['한 단계 되돌렸어요.', '더 되돌릴 내용이 없어요.']);
  const redo = () => travel(hist.redo, hist.undo, ['다시 실행했어요.', '다시 실행할 내용이 없어요.']);

  let saveTimer = null;
  let dirty = false; // 아직 브라우저에 적지 않은 변경이 있는지
  /** 지금 바로 브라우저에 적는다 */
  function writeNow() {
    state.savedAt = new Date().toISOString();
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    dirty = false;
    pubOwnRev();
  }
  /** 학교 자체 운영비 세입(일반재원 세입 − 통합교부 배부액)을 예산요구서에 알려요 → 교무실 몫 = 이 돈 − 학교 필수 유지비(행정실 줄) */
  function pubOwnRev() {
    try { if (!state.revenue || !state.revenue.length) return; const v = Math.round(dashData().ownRev); const x = dashData();
      // 학교 자체 운영비가 어디서 왔나(교육청 표와 같은 말): 학교기본운영비 전출액 − 통합교부 − 법인부담금으로 대신한 몫 + 그 밖의 일반 세입
      const boRow = sum(state.revenue.filter((r) => r.src === 'basicop'), revAmount); const tr = boRow ? boResult().transfer : 0;
      const b = boRow ? { t: tr, a: x.aTot, c: tr - boRow, o: x.R.gen - boRow } : null;
      const rb = sum(state.revenue.filter((r) => r.src !== 'fund'), revAmount); // 직접 넣은 세입(자동 세입 빼고)
      const s = JSON.stringify({ y: +state.year, v, rt: revTotal(), et: expTotal(), rb, b, p: adjParts(x).map((q) => ({ k: q.k, v: Math.round(q.v), sub: q.sub || '', off: !!q.off })), bad: nBadOf() });
      if (localStorage.getItem(SITE.k('own-rev')) !== s) localStorage.setItem(SITE.k('own-rev'), s); } catch (e) { /* 무시 */ }
  }
  /** 다른 탭(창)이 더 새로 저장했으면 그 값을 받아들인다. 이 탭의 예전 화면이 새 값을 덮어쓰지 않게 하려는 것 */
  function adoptNewer(raw, quiet) {
    if (dirty) return false; // 이 탭에서 방금 고친 내용이 있으면 그대로 둔다
    let s; try { s = JSON.parse(raw); } catch (e) { return false; }
    if (!s || s.v !== 1 || !s.savedAt || s.savedAt === state.savedAt) return false;
    if (state.savedAt && s.savedAt < state.savedAt) return false;
    if (pickGuide(s.year) !== guide) { location.reload(); return true; }
    const keepSel = state.selStep;
    state = migrate(s); if (!state.selStep) state.selStep = keepSel;
    hist.last = snap(); hist.undo = []; hist.redo = []; updateUndoButtons();
    renderAll();
    if (!quiet) toast('다른 창에서 바꾼 내용을 불러왔어요.');
    return true;
  }
  const checkNewer = () => { try { adoptNewer(localStorage.getItem(STORE_KEY)); } catch (e) { /* 무시 */ } };
  function save() {
    try { syncFundRev(); } catch (e) { /* 무시 */ }
    try { syncCorpDue(); } catch (e) { /* 무시 */ }
    recordHistory();
    dirty = true;
    $('#save-state').textContent = '저장 중…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        writeNow();
        $('#save-state').textContent = '자동 저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      } catch (e) { $('#save-state').textContent = '브라우저 저장 불가 · 작업파일로 저장하세요'; }
    }, 350);
  }
  function toast(msg, action) {
    const t = $('#toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button class="link">' + esc(action.label) + '</button>' : '');
    t.classList.add('show');
    if (action) $('button', t).onclick = () => { action.fn(); t.classList.remove('show'); };
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), action ? 7000 : 2600);
  }

  /* ---------------- 금액 ---------------- */
  const ru = () => +state.school.roundUnit || 1;
  const revAmount = (r) => { const v = evalFormula(r.formula); return v == null ? 0 : roundUnit(v, ru()); };
  /** 목적사업비 줄은 본예산 합계에서 빼 둔다(교부되면 성립전·추경으로). state.deferPurpose=false면 예전처럼 본예산에 넣는다 */
  const isDeferred = (e) => !!(state.fundMap && state.deferPurpose !== false && e && e.fund === '목적사업비');
  const expReqRaw = (e) => { const v = evalFormula(e.reqF); return v == null ? 0 : roundUnit(v, ru()); };
  const expAdjRaw = (e) => { if (e.adjF == null || String(e.adjF).trim() === '') return expReqRaw(e); const v = evalFormula(e.adjF); return v == null ? 0 : roundUnit(v, ru()); };
  const prevB = (e) => (isDeferred(e) ? 0 : +e.prev || 0); // 합계용 전년도 금액(추경 예정 줄은 뺌)
  const expReq = (e) => (isDeferred(e) ? 0 : expReqRaw(e));
  const expAdj = (e) => (isDeferred(e) ? 0 : expAdjRaw(e));
  const expCur = (e) => (state.stage === 'adj' ? expAdj(e) : expReq(e));
  const sum = (arr, f) => arr.reduce((a, x) => a + (f(x) || 0), 0);
  const revTotal = () => sum(state.revenue, revAmount);
  const expTotal = () => sum(state.expense, expCur);
  const revFund = (r) => fundOfRevenue(r.code, guide);
  function fundOptions() {
    const set = new Set(['일반재원', '인건비재정결함보조금', '목적사업비']);
    state.revenue.forEach((r) => set.add(revFund(r)));
    state.expense.forEach((e) => e.fund && set.add(e.fund));
    return Array.from(set);
  }
  /* ---------------- 재원 구분(정산재원) ----------------
   * 사업관리카드의 '정산재원' 칸에 금액이 있는 세부항목은 목적사업비나 수익자부담금으로 봐요(사용자 기준).
   * 그 줄들의 합계만큼 세입 줄을 자동으로 만들어 두 번 넣지 않게 해요. */
  const FEE_WORDS = [[/수학여행|수련|현장체험|현장학습|소풍/, 'B120301'], [/졸업앨범/, 'B120601'], [/우유/, 'B120102'], [/급식비/, 'B120101'], [/해외\s*영어|영어\s*체험/, 'B120901']]; // 해외영어체험비는 본예산에 수익자부담으로(2026-12-10 사용자 확인)
  const revNameOf = (code) => { const g = guide.revenue.find((x) => x.code === code); return g ? g.name : ''; };
  /** 정산재원인 줄의 재원 이름: 이름에 수학여행·급식 같은 말이 있으면 수익자부담, 아니면 목적사업비 */
  /** 사람이 세입 탭에서 줄 하나만 수익자부담으로 정한 것(세부항목 안에 학부모 돈 줄과 교육청 돈 줄이 섞일 때. 예: 방과후 강사비(교직원)만 수익자부담) */
  const lineKey = (e) => (e && (e.onlineId || e.id)) || '';
  const lineFund = (e) => (state.fundLine && state.fundLine[lineKey(e)]) || '';
  function settleFundOf(e) {
    if (lineFund(e)) return lineFund(e);
    const pick = state.feePick && state.feePick[fundKey(e.s, e.item)]; if (pick && revNameOf(pick)) return '수익자부담:' + revNameOf(pick); // 세입 탭에서 직접 고른 과목
    // 세부항목 이름으로만 봐요(세부사업 '학교급식'의 대체인건비·급식기구확충비 같은 목적사업비가 학생급식비로 잡히지 않게)
    const t = String(e.item || '');
    const hit = FEE_WORDS.find(([re, code]) => re.test(t) && revNameOf(code));
    return hit ? '수익자부담:' + revNameOf(hit[1]) : '목적사업비';
  }
  const fundCode = (f) => { if (f === '목적사업비') return 'A310203'; if (f === '인건비재정결함보조금') return 'A310201'; const m = /^수익자부담:(.+)$/.exec(f || ''); const g = m && guide.revenue.find((x) => /^B12/.test(x.code) && x.name === m[1]); return g ? g.code : ''; };
  const fundKey = (s, item) => pbKey(s) + '|' + pbKey(item);
  let alOpen = false; // 검토·총괄 통합교부사업 목록을 다 펼쳤는지
  const PAY_SUB = /교원\s*보수|직원\s*보수|대체\s*인건비/; // 인건비 재정결함보조금으로 잡는 세부사업
  /** 재원 구분표(state.fundMap)에 따라 세출 줄의 재원을 정한다. onlyNew: 재원을 아직 안 정한(일반재원) 줄만 */
  function applyFundMap(rows) {
    const fm = state.fundMap; const res = { n: 0, mixed: [] }; if (!fm) return res;
    const seenMixed = {};
    // 정산재원·일반재원이 섞인 세부항목: 산출내역이 '(운)'으로 시작하는 줄이 일반재원(학교 운영비), 나머지는 정산재원(사업관리카드 쓰는 법)
    const unKey = {}; state.expense.forEach((e) => { if (/^\(운\)/.test(String(e.basis || '').trim())) unKey[fundKey(e.s, e.item)] = 1; });
    (rows || state.expense).forEach((e) => {
      if (isLocked(e.dept) || e.alloc || (Array.isArray(e.allocX) && e.allocX.length)) return; // 통합교부사업비는 기본운영비(일반재원)
      if (lineFund(e)) { if (e.fund !== lineFund(e)) { e.fund = lineFund(e); res.n++; } return; }
      const x = fm[fundKey(e.s, e.item)];
      if (!x || !x.settle || x.general) {
        // 교원·직원 보수, 대체인건비 가운데 정산재원이 아닌 줄은 인건비 재정결함보조금으로
        if (PAY_SUB.test(e.s || '') && (e.fund || '일반재원') === '일반재원') { e.fund = '인건비재정결함보조금'; res.n++; res.pay = (res.pay || 0) + 1; return; }
      }
      if (!x || !x.settle) return;
      if (x.general && unKey[fundKey(e.s, e.item)]) { if (/^\(운\)/.test(String(e.basis || '').trim())) return; }
      else if (x.general) { const k = fundKey(e.s, e.item); if (!seenMixed[k]) { seenMixed[k] = 1; res.mixed.push((e.s || '') + ' › ' + (e.item || '')); } return; }
      if ((e.fund || '일반재원') !== '일반재원') return; // 이미 정한 재원은 그대로
      e.fund = settleFundOf(e); res.n++;
    });
    return res;
  }
  /** 법인법정부담금 세입 줄 합계: 이만큼 운영비재정결함보조금(기본운영비)이 덜 와요 */
  const corpDue = () => sum(state.revenue.filter((r) => r.code === 'A410101'), revAmount);
  /** 법인법정부담금이 바뀌면 기본운영비 세입 줄도 따라 고쳐요(계산값 그대로 쓰던 줄만). 두 번 넣지 않게 */
  function syncCorpDue() {
    const due = corpDue(); const t = boResult().transfer;
    state.revenue.forEach((row) => { if (row.src !== 'basicop' || (+row.due || 0) === due) return; if (revAmount(row) !== t - (+row.due || 0)) return; Object.assign(row, basicOpRevText(boResult(), due)); row.due = due; });
  }
  /** 정산재원 세출 합계만큼 세입 줄을 맞춘다(자동 줄: src 'fund'). 저장할 때마다 불러요 */
  function syncFundRev() {
    if (!state.fundMap) return;
    // 수익자부담으로 보는 이름이 늘면, 전에 목적사업비로 정해 둔 줄·구분표도 따라 고쳐요
    Object.keys(state.fundMap).forEach((k) => { const x = state.fundMap[k]; if (x && x.settle && !x.fee && FEE_WORDS.some(([re, code]) => re.test(k) && revNameOf(code))) x.fee = 1; });
    state.expense.forEach((e) => { if (lineFund(e)) { e.fund = lineFund(e); return; } if (e.fund === '목적사업비') { const f = settleFundOf(e); if (f !== '목적사업비') e.fund = f; } });
    // 수익자부담은 세부항목마다 세입 줄을 따로 잡아요(수학여행·수련활동처럼 정산을 따로 하니까요)
    const isFee = (f) => /^수익자부담:/.test(f || ''); const rk = (f, item) => (isFee(f) ? f + '\u0001' + (item || '') : f);
    const sums = {}; const meta = {}; state.expense.forEach((e) => { const f = e.fund || '일반재원'; if (f === '일반재원' || !fundCode(f)) return; const k = rk(f, e.item); sums[k] = (sums[k] || 0) + expCur(e); meta[k] = { f, item: isFee(f) ? e.item || '' : null }; });
    // 사용자가 직접 넣은 같은 재원의 세입 줄이 있으면 자동 줄을 만들지 않아요(두 번 잡히지 않게)
    const manual = {}; state.revenue.forEach((r) => { if (r.src !== 'fund' && r.code) manual[revFund(r)] = 1; });
    const rowK = (r) => (isFee(r.fundKey) ? (r.fundItem == null ? '' : rk(r.fundKey, r.fundItem)) : r.fundKey);
    state.revenue = state.revenue.filter((r) => r.src !== 'fund' || (sums[rowK(r)] && !manual[r.fundKey]));
    Object.keys(sums).forEach((k) => {
      const f = meta[k].f; const item = meta[k].item;
      if (manual[f] || !sums[k]) return;
      let r = state.revenue.find((x) => x.src === 'fund' && rowK(x) === k);
      if (!r) { r = { id: uid(), code: fundCode(f), dept: '', basis: '', formula: '', prev: 0, src: 'fund', fundKey: f }; if (item != null) r.fundItem = item; state.revenue.push(r); }
      r.code = fundCode(f); r.basis = item != null && state.revNote && state.revNote[pbKey(item)] ? state.revNote[pbKey(item)] : item ? item + ' (세출 줄 합계 · 자동)' : '세출의 ' + f.replace(/^수익자부담:/, '') + ' 줄 합계(자동)'; r.formula = fmt(sums[k]) + '원';
    });
  }
  async function loadFundFile(f) {
    if (!needXLSX()) return;
    try {
      const list = PB.parseFunds(XLSX, XLSX.read(await f.arrayBuffer(), { type: 'array' }));
      if (!list) { toast('이 파일에는 "정산재원" 칸이 없어요. 에듀파인 부서별 사업관리카드(현액) 엑셀을 올려 주세요.'); return; }
      const fm = {}; list.forEach((x) => { if (x.settle) fm[fundKey(x.s, x.item)] = { settle: 1, general: x.general ? 1 : 0, fee: settleFundOf(x) === '목적사업비' ? 0 : 1 }; });
      state.fundMap = fm;
      const res = applyFundMap(); state.fundInfo = { at: new Date().toISOString(), n: res.n, mixed: res.mixed };
      save(); renderAll();
      toast('재원 구분: 세출 ' + res.n + '줄의 재원을 정했어요. 인건비·수익자부담은 세입 줄을 자동으로 만들고, 목적사업비는 교부 예정으로 빼 뒀어요.' + (res.mixed.length ? ' 정산재원과 일반재원이 섞인 세부항목 ' + res.mixed.length + '개는 그대로 뒀어요.' : ''));
    } catch (err) { toast(err && err.message ? err.message : f.name + ' 파일을 읽지 못했어요.'); }
  }
  const boResult = () => basicOp(state.school, guide, state.allocs);
  const janFeb = janFebOf;
  const bizUsed = () => sum(state.expense.filter((e) => e.cost === '일반업무추진비'), expCur);
  const { committeeForLimit } = window.Calc;
  const C = window.Calc;
  // 도서관 자료 구입: 도서구입비(자산취득) + 독서활동의 연속간행물·전자자료 구독(교육운영비)
  const isLibraryRow = (e) => e.cost === '도서구입비' || (norm(e.s) === '독서활동운영' && /구독|간행물|전자자료|신문|잡지|도서/.test((e.item || '') + (e.basis || '')));
  const isStudentGovRow = (e) => /자치/.test(norm(e.s)) && /학생회|자치|공약|학급회|대의원/.test((e.item || '') + (e.basis || ''));
  // 필수 편성 비율의 기준: 학교기본운영비 중 교당·급당·학생당 표준기본경비(연차별 보정·통합교부사업비 제외)
  const standardBase = () => { const p = boResult().parts; return p.perSchool + p.perClass + p.perStudent; };

  /* ---------------- 부서·요구서 상태 ---------------- */
  const W = window.Words; // 화면 말은 js/words.js 한곳에서
  const STATUS = ['draft', 'submitted', 'confirmed'].map((k) => ({ k, label: W.state[k] }));
  // 예전 엑셀 접수의 '부서장 확인(reviewed)'은 부서 확정과 같은 단계로 봐요(저장값은 그대로)
  const statusOf = (dept) => { const k = (state.reqStatus[dept] && state.reqStatus[dept].status) || 'draft'; return k === 'reviewed' ? 'submitted' : k; };
  const isLocked = (dept) => statusOf(dept) === 'confirmed';
  /** 부서 요구서 상태를 바꿔요. to: STATUS 순번. 확정은 빈 칸이 없어야 해요. 성공하면 true */
  function setDeptStatus(name, to, quiet) {
    to = Math.max(0, Math.min(STATUS.length - 1, to));
    const d = deptStats().find((x) => x.name === name); if (!d) return false;
    if (STATUS[to].k === 'confirmed' && d.rows.some((r) => !r.s || !r.cost)) { if (!quiet) toast(name + ': 세부사업이나 원가통계비목이 빈 행이 있어 마감할 수 없어요.'); return false; }
    const k = STATUS[to].k;
    const by = k === 'confirmed' ? (state.setup.officer || '행정실') : k === 'submitted' ? (d.head || name) : '';
    state.reqStatus[name] = { status: k, by, at: new Date().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) };
    return true;
  }
  function deptStats() {
    const names = state.depts.map((d) => d.name);
    const extra = Array.from(new Set(state.expense.map((e) => e.dept || '').concat(state.revenue.map((r) => r.dept || '')))).filter((n) => !names.includes(n));
    const all = state.depts.map((d) => ({ name: d.name, head: d.head, id: d.id })).concat(extra.map((n) => ({ name: n, head: '', extra: true })));
    return all.map((d) => {
      const ex = state.expense.filter((e) => (e.dept || '') === d.name);
      const rv = state.revenue.filter((r) => (r.dept || '') === d.name);
      const st = statusOf(d.name);
      return Object.assign(d, { rows: ex, revRows: rv, req: sum(ex, expReq), prev: sum(ex, prevB), rev: sum(rv, revAmount), status: st, statusLabel: STATUS.find((s) => s.k === st).label, info: state.reqStatus[d.name] || {} });
    }).filter((d) => !d.extra || d.rows.length || d.revRows.length);
  }

  /* ---------------- 문구 변수 ---------------- */
  const blank = (v) => (v && String(v).trim() ? v : '○○○');
  let tlEdit = null; // 일정 조정 중이면 { draft: { 단계id: 'YYYY-MM-DD' } }
  const basePlan = (id) => { const st = S.STEPS.find((s) => s.id === id); return S.toWeekday(st.plan(+state.year)); };
  const movedCount = () => S.STEPS.filter((st) => (tlEdit ? tlEdit.draft[st.id] : (state.schedule.plan[st.id] || basePlan(st.id))) !== basePlan(st.id)).length;
  const planDate = (id) => { if (tlEdit && tlEdit.draft[id]) return tlEdit.draft[id]; const st = S.STEPS.find((s) => s.id === id); return state.schedule.plan[id] || S.toWeekday(st.plan(+state.year)); };
  /** 한 단계 날짜를 바꾸면 뒤 단계도 같은 날수만큼 옮길지 물어요. 법정기한이 있는 단계는 기한을 넘기지 않아요 */
  function shiftLater(id, before, after) {
    const day = 864e5; const toD = (x) => new Date(x + 'T00:00:00'); const iso = (d) => S.iso(d);
    if (!before || !after || Math.abs(toD(after) - toD(before)) > 200 * 864e5) return;
    const delta = Math.round((toD(after) - toD(before)) / day); if (!delta) return;
    const i = S.STEPS.findIndex((x) => x.id === id); const later = S.STEPS.slice(i + 1); if (!later.length) return;
    const Y = +state.year; const lastCap = S.beforeStart(Y, 1);
    if (!confirm('뒤 단계 ' + later.length + '개도 ' + Math.abs(delta) + '일씩 ' + (delta > 0 ? '미룰까요' : '앞당길까요') + '?' + (delta > 0 ? '\n법정기한이 있는 단계(보고·공시, 에듀파인 확정 등)는 기한을 넘기지 않게 맞춰요.' : ''))) return;
    // 각 단계가 넘으면 안 되는 날 = 자기와 뒤 단계 법정기한 중 가장 이른 날(평일로)
    const caps = []; let m = lastCap;
    for (let k = later.length - 1; k >= 0; k--) { const x = later[k]; if (x.deadline && x.deadline(Y) < m) m = x.deadline(Y); caps[k] = S.toWeekday(m); }
    let prev = after; let over = 0;
    later.forEach((x, k) => {
      const cur = planDate(x.id); const cap = caps[k];
      let d = new Date(toD(cur).getTime() + delta * day); let v = S.toWeekday(iso(d));
      if (v < prev) v = prev; // 앞 단계보다 앞서지 않게
      if (v > cap) { v = cap; over++; }
      state.schedule.plan[x.id] = v; prev = v;
    });
    toast('뒤 단계 ' + later.length + '개를 ' + Math.abs(delta) + '일 ' + (delta > 0 ? '미뤘어요' : '앞당겼어요') + '.' + (over ? ' 법정기한에 걸린 ' + over + '개는 기한 날짜로 맞췄어요.' : ''));
  }
  function vars() {
    const Y = +state.year; const su = state.setup; const bo = boResult();
    const v = {
      '학교': state.school.name, '법인': state.school.corp, '이사장': blank(su.chairman), '교장': blank(su.principal), '교감': blank(su.vice),
      '행정실장': blank(su.adminChief), '예산담당': blank(su.officer), '관련': state.refDoc, '교육청': state.school.office,
      '학년도': Y, '다음해': Y + 1, '세입합계': revTotal() ? fmt(revTotal()) : '○○○', '세출합계': expTotal() ? fmt(expTotal()) : '○○○',
      '기본운영비': fmt(bo.transfer), '배분사업비': AN, '부서목록': state.depts.map((d) => d.name).join(', '), '조정위원': su.adjusters, '회의장소': su.place, '연수장소': su.place, '조정장소': su.placeAdj || su.place, '운영위장소': su.placeCouncil || su.place
    };
    S.STEPS.forEach((st) => {
      v['계획:' + st.id] = S.korDate(planDate(st.id));
      (st.fields || []).forEach((f) => { const val = (state.schedule.fields[st.id] || {})[f.k]; v[st.id + '.' + f.k] = val != null && val !== '' ? val : S.fill(f.def, v); });
    });
    return v;
  }

  /* ---------------- 단계 진행 ---------------- */
  function autoCheck(key) {
    if (key === 'basicopReflected') return state.revenue.some((r) => r.src === 'basicop');
    if (key === 'reqConfirmed') { const ds = deptStats().filter((d) => d.rows.length || d.revRows.length); return ds.length > 0 && ds.every((d) => d.status === 'confirmed'); }
    if (key === 'balanced') return revTotal() > 0 && revTotal() === expTotal();
    if (key === 'noErrors') return state.expense.length > 0 && !runChecks().some((c) => c.lv === 'bad');
    return false;
  }
  function todoState(st) {
    const saved = state.schedule.todo[st.id] || [];
    return st.todo.map((t, i) => ({ t: t.t, auto: !!t.auto, done: t.auto ? autoCheck(t.auto) : !!saved[i] }));
  }
  const stepDone = (st) => todoState(st).every((t) => t.done);
  function progress() {
    let n = 0; let d = 0; let steps = 0;
    S.STEPS.forEach((st) => { const ts = todoState(st); n += ts.length; d += ts.filter((t) => t.done).length; if (ts.every((t) => t.done)) steps++; });
    return { n, d, steps, total: S.STEPS.length };
  }

  /* ---------------- 상단 ---------------- */
  function renderHeader() {
    { const bt = document.getElementById('btn-tools'); if (bt) bt.classList.toggle('need', !!numsEmpty().length); }
    $('#hdr-school').textContent = state.school.name || '학교';
    document.title = (window.SchoolProfile ? window.SchoolProfile.shortOf(state.school.name) || '' : '') + ' 본예산 편성 도우미';
    const ys = $('#year-select');
    if (!ys.options.length) for (let y = 2026; y <= 2031; y++) ys.add(new Option(y + '학년도', y));
    ys.value = state.year;
    const b = $('#year-banner');
    if (+state.year !== guide.year) {
      b.hidden = false;
      b.innerHTML = '<b>' + state.year + '학년도</b> 지침이 아직 없어 <b>' + esc(guide.title) + '</b> 기준으로 계산하고 있어요. 새 지침이 나오면 단가와 기본운영비를 다시 확인하세요.';
    } else b.hidden = true;
  }

  /* ================= ① 편성 진행 ================= */
  const SETUP_FIELDS = [
    ['school', 'name', '학교명'], ['school', 'corp', '학교법인'], ['setup', 'chairman', '이사장'], ['setup', 'principal', '교장'],
    ['setup', 'vice', '교감'], ['setup', 'adminChief', '행정실장'], ['setup', 'officer', '예산 담당'], ['setup', 'place', '교직원 연수 장소', '예: 본관 회의실'], ['setup', 'placeAdj', '예산조정위원회 장소', '예: 본관 교장실'], ['setup', 'placeCouncil', '학교운영위원회 장소', '예: 본관 회의실'],
    ['setup', 'adjusters', '예산조정위원'], ['root', 'refDoc', '관련 지침 공문']
  ];
  function getField(scope, k) { return scope === 'root' ? state[k] : state[scope][k]; }
  function updateSetupMeta() {
    const filled = SETUP_FIELDS.filter(([s, k]) => String(getField(s, k) || '').trim()).length;
    const m = $('#setup-card .setup-meta'); if (m) m.textContent = filled + ' / ' + SETUP_FIELDS.length + ' 입력됨';
  }
  // 기본 정보는 평소엔 접어 두고(한 줄 요약), 누를 때만 펼쳐요.
  let setupOpen = false;
  function renderSetup() {
    const filled = SETUP_FIELDS.filter(([s, k]) => String(getField(s, k) || '').trim()).length;
    const el = $('#setup-card');
    el.classList.toggle('open', setupOpen);
    el.innerHTML = '<button class="setup-head" data-act="toggle-setup"><span class="setup-title">처음 한 번만 입력하는 기본 정보</span>' +
      '<span class="setup-meta">' + filled + ' / ' + SETUP_FIELDS.length + ' 입력됨</span><span class="open-pill">' + (setupOpen ? '접기' : '정보 입력하기') + '<span class="chev">' + ICON.chev + '</span></span></button>' +
      '<div class="setup-body"><div class="setup-grid">' +
      SETUP_FIELDS.map(([s, k, l, ph]) => '<label class="field' + (k === 'refDoc' || k === 'adjusters' ? ' wide' : '') + '"' + (ph ? ' title="' + esc(ph) + '"' : '') + '><span>' + l + '</span><input data-scope="' + s + '" data-k="' + k + '" value="' + esc(getField(s, k)) + '" placeholder="' + (ph ? esc(ph) : s === 'setup' ? '이름' : '') + '"></label>').join('') +
      '</div><div class="setup-foot">학급·학생 수, 교직원 수 같은 숫자 정보는 <a href="#" data-goto="settings">행정실 도구 › 학교 정보·숫자</a>에서, 부서와 부서장은 <a href="#" data-goto="requests">예산요구서</a>에서 관리합니다.</div></div>' +
      (!setupOpen ? '<div class="setup-summary" data-act="toggle-setup" title="눌러서 정보 입력하기">' + SETUP_FIELDS.slice(0, 8).map(([s, k, l]) => '<span class="chip"><i>' + l + '</i>' + esc(getField(s, k) || '—') + '</span>').join('') + '</div>' : '');
  }
  // 일정 막대의 날짜 ↔ 위치(%)
  function tlScale() {
    const Y = +state.year;
    // 첫 단계 바로 앞에서 시작해 폭을 넓게 쓰고, 단계가 드문 달(1월 등)은 좁게 그려요.
    // 일정 조정 중에는 조정을 시작할 때의 날짜로 눈금을 고정해요(끄는 동안 눈금이 흔들리지 않게).
    const dates = S.STEPS.map((st) => (tlEdit ? tlEdit.orig[st.id] : planDate(st.id))).filter(Boolean).sort();
    // 첫 단계 날짜에서 바로 시작해요(호남고처럼 늦게 시작해도 왼쪽이 비지 않게)
    const first = dates[0] || (Y - 1) + '-12-01';
    const start = new Date(first + 'T00:00:00'); start.setDate(start.getDate() - 3);
    const end = new Date(Y, 2, 6);
    const span = end - start; const n = Math.round(span / 86400000);
    const cnt = {}; dates.forEach((d) => { const k = d.slice(0, 7); cnt[k] = (cnt[k] || 0) + 1; });
    const cum = [0];
    for (let i = 0; i < n; i++) { const d = new Date(start); d.setDate(d.getDate() + i); const k = S.iso(d).slice(0, 7); cum.push(cum[i] + 0.35 + 0.65 * Math.min(1, (cnt[k] || 0) / 4)); }
    const total = cum[n] || 1;
    const idx = (ds) => Math.max(0, Math.min(n, Math.round((new Date(ds + 'T00:00:00') - start) / 86400000)));
    const pos = (ds) => (cum[idx(ds)] / total) * 100;
    /** 위치(%) → 가장 가까운 날짜 */
    const dateAt = (pct) => { const t = (Math.max(0, Math.min(100, pct)) / 100) * total; let i = 0; while (i < n && cum[i + 1] <= t) i++; if (i < n && t - cum[i] > cum[i + 1] - t) i++; const d = new Date(start); d.setDate(d.getDate() + i); return S.iso(d); };
    return { Y, start, end, span, pos, dateAt };
  }
  function renderTimeline() {
    const { Y, start, end, span, pos } = tlScale();
    const months = [];
    for (let m = new Date(Y - 1, 11, 1); m <= end; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) months.push(m);
    const today = S.iso(new Date());
    // 날짜가 몰린 단계는 겹치지 않게 최소 간격만큼 벌리고, 실제 날짜에는 작은 눈금을 남긴다
    const gap = Math.min(6, 96 / S.STEPS.length);
    const px = S.STEPS.map((st) => pos(planDate(st.id)));
    for (let i = 1; i < px.length; i++) px[i] = Math.max(px[i], px[i - 1] + gap);
    // 모든 단계는 회계연도 시작(3월 1일) 전에 끝나야 하므로, 벌린 점도 3월 선을 넘지 않게 당긴다
    const cap = pos(Y + '-03-01') - 3.5;
    if (px[px.length - 1] > cap) { px[px.length - 1] = cap; for (let i = px.length - 2; i >= 0; i--) px[i] = Math.min(px[i], px[i + 1] - gap); }
    const pr = progress();
    const deg = Math.round((pr.d / (pr.n || 1)) * 360);
    const next = S.STEPS.find((st) => !stepDone(st));
    const nextDd = next ? S.dday(planDate(next.id)) : null;
    $('#hero').innerHTML =
      '<div class="hero-text"><div class="ring" style="--deg:' + deg + 'deg" title="할 일 진행률"><div><b>' + Math.round((pr.d / (pr.n || 1)) * 100) + '%</b><span>진행</span></div></div>' +
      '<div><div class="eyebrow">' + esc(state.school.name) + ' · 사립 · 교비회계</div><h1>' + Y + '학년도 본예산 편성</h1></div>' +
      '<p>' + (next ? '다음 할 일 <button class="next-link" data-step="' + next.id + '" title="이 단계 열기">' + esc(next.title) + '</button> ' + esc(S.korDate(planDate(next.id))) + ' ' + ddLabel(nextDd) : '모든 단계를 마쳤습니다.') + '</p></div>' +
      '<div class="hero-stats">' +
      '<div class="stat"><b>' + pr.steps + '<small>/' + pr.total + '</small></b><span>완료한 단계</span></div>' +
      '<div class="stat"><b>' + pr.d + '<small>/' + pr.n + '</small></b><span>체크한 할 일</span></div>' +
      '<div class="stat"><b>' + fH(revTotal()) + '</b><span>세입 합계</span></div></div>';
    $('#timeline').classList.toggle('editing', !!tlEdit);
    const changed = tlEdit ? Object.keys(tlEdit.draft).filter((k) => tlEdit.draft[k] !== tlEdit.orig[k]).length : 0;
    $('#timeline').innerHTML = '<div class="tl-head"><b>전체 편성 일정</b>' +
      (tlEdit ? '<span class="tl-edit-hint">점을 좌우로 끌면 하루씩 옮겨져요. 뒤로 밀면 뒤 단계도 같이 밀려요' + (changed ? ' · <b>' + changed + '개 바뀜</b>' : '') + '</span>' +
        '<span class="tl-actions"><button class="icon-btn" data-act="tl-sound" title="딸깍 소리 ' + (tlSound() ? '끄기' : '켜기') + '" aria-label="소리">' + (tlSound() ? '🔊' : '🔇') + '</button><button class="btn small ghost" data-act="tl-reset"' + (movedCount() ? '' : ' disabled') + ' title="모든 단계를 처음 정해진 날짜로">처음 일정으로</button><button class="btn small ghost" data-act="tl-cancel">취소</button><button class="btn small primary" data-act="tl-done">일정 수정 완료</button></span>'
        : '<span></span><span class="tl-legend"><i class="dot done"></i>완료 <i class="dot cur"></i>진행 <i class="dot"></i>예정 <i class="dot legal"></i>법정기한</span>' + (movedCount() ? '<button class="btn small ghost" data-act="tl-reset" title="조정한 날짜를 모두 처음 일정으로">처음 일정으로</button>' : '') + '<button class="btn small" data-act="tl-edit" title="점을 끌어서 단계 날짜를 바꿔요">일정 조정</button>') + '</div>' +
      '<div class="tl-track">' + months.filter((m) => pos(S.iso(m)) >= 0).map((m) => '<div class="tl-month' + (m.getMonth() === 2 ? ' fy' : '') + '" style="left:' + pos(S.iso(m)) + '%"><span>' + (m.getMonth() === 2 ? '3. 1. 회계연도 시작' : (m.getMonth() + 1) + '월') + '</span></div>').join('') +
      (today >= S.iso(start) && today <= S.iso(end) ? '<div class="tl-today" style="left:' + pos(today) + '%"><span>오늘</span></div>' : '') +
      '<div class="tl-line"><i style="width:' + (today >= S.iso(end) ? 100 : today <= S.iso(start) ? 0 : pos(today)) + '%"></i></div>' +
      S.STEPS.map((st, i) => {
        const done = stepDone(st); const cur = next && next.id === st.id; const dl = st.deadline ? st.deadline(Y) : null;
        const real = pos(planDate(st.id));
        return (Math.abs(px[i] - real) > 0.3 ? '<div class="tl-tick" style="left:' + real + '%"></div>' : '') +
          '<button class="tl-pt' + (done ? ' done' : '') + (cur ? ' cur' : '') + (state.selStep === st.id ? ' sel' : '') + (i % 2 ? ' low' : '') + '" style="left:' + px[i] + '%" data-step="' + st.id + '" title="' + esc(st.title + ' · ' + S.korDate(planDate(st.id))) + '">' +
          '<i>' + (done ? ICON.check : i + 1) + '</i><span>' + (state.selStep === st.id ? String.fromCharCode(0x2460 + i) + ' ' : '') + esc(st.short) + '</span></button>' +
          (dl ? '<div class="tl-dl" style="left:' + pos(dl) + '%" title="' + esc(st.legal + ' ' + S.korDate(dl)) + '"></div>' : '');
      }).join('') + '<div class="tl-bubble" id="tl-bubble" hidden></div></div>';
    requestAnimationFrame(aimNotch);
  }

  /** 아래 단계 카드 위쪽 꼬리가 고른 점을 가리키게 */
  function aimNotch() {
    const pt = document.querySelector('#timeline .tl-pt.sel'); const card = $('#step-detail'); if (!card) return;
    if (!pt) { card.classList.remove('has-notch'); return; }
    const a = pt.getBoundingClientRect(); const c = card.getBoundingClientRect();
    card.style.setProperty('--nx', Math.max(24, Math.min(c.width - 24, a.left + a.width / 2 - c.left)) + 'px'); card.classList.add('has-notch');
  }
  addEventListener('resize', () => requestAnimationFrame(aimNotch));

  /* ---------------- 일정 막대: 점을 끌어 날짜 조정 ---------------- */
  const tlSound = () => { try { return localStorage.getItem(SITE.k('tl-sound')) !== '0'; } catch (e) { return true; } };
  let audio = null;
  // 금속 버튼이 딸깍 걸리는 짧은 소리 (아주 작게)
  function tick(strong) {
    if (navigator.vibrate) try { navigator.vibrate(strong ? 12 : 5); } catch (e) { /* 무시 */ }
    if (!tlSound()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime; const out = audio.destination;
      const o = audio.createOscillator(); const g = audio.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(strong ? 2300 : 3300, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.035);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(strong ? 0.07 : 0.04, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.06);
      const len = Math.floor(audio.sampleRate * 0.012); const buf = audio.createBuffer(1, len, audio.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 5);
      const n = audio.createBufferSource(); n.buffer = buf; const bp = audio.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 1.5;
      const g2 = audio.createGain(); g2.gain.value = strong ? 0.14 : 0.09; n.connect(bp); bp.connect(g2); g2.connect(out); n.start(t);
    } catch (e) { /* 소리 못 내도 괜찮아요 */ }
  }
  const addDays = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return S.iso(d); };
  const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
  const md = (ds) => { const d = new Date(ds + 'T00:00:00'); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일(' + '일월화수목금토'[d.getDay()] + ')'; };
  function tlStartEdit() {
    const orig = {}; S.STEPS.forEach((st) => (orig[st.id] = planDate(st.id)));
    tlEdit = { orig, draft: Object.assign({}, orig) };
    renderTimeline();
  }
  function tlFinish(keep) {
    if (!tlEdit) return;
    const ed = tlEdit; tlEdit = null;
    if (keep) {
      let n = 0;
      S.STEPS.forEach((st) => { if (ed.draft[st.id] !== ed.orig[st.id]) { state.schedule.plan[st.id] = ed.draft[st.id]; n++; } });
      if (n) { save(); toast('일정 ' + n + '개를 바꿨어요. 체크리스트와 결재문구 날짜에도 들어갔어요.'); }
    }
    renderProgress();
  }
  /** 조정한 날짜를 모두 처음 일정(지침 기본값)으로 */
  function tlReset() {
    if (tlEdit) { // 조정 중: 점만 처음 자리로(완료를 눌러야 저장)
      S.STEPS.forEach((st) => (tlEdit.draft[st.id] = basePlan(st.id)));
      renderTimeline(); toast('점을 처음 일정으로 옮겼어요. "일정 수정 완료"를 누르면 저장돼요.');
      return;
    }
    const n = movedCount(); if (!n) return;
    if (!confirm('조정한 날짜 ' + n + '개를 모두 처음 일정으로 되돌릴까요?')) return;
    state.schedule.plan = {}; save(); renderProgress(); toast('처음 일정으로 되돌렸어요.');
  }
  function bindTimelineDrag() {
    const tl = $('#timeline');
    let drag = null;
    tl.addEventListener('pointerdown', (e) => {
      if (!tlEdit) return;
      const b = e.target.closest('.tl-pt'); if (!b) return;
      e.preventDefault();
      const id = b.dataset.step; const i = S.STEPS.findIndex((s) => s.id === id); const st = S.STEPS[i];
      const Y = +state.year; const d0 = planDate(id);
      // 앞 단계보다 앞으로는 못 가요. 뒤로 밀면 뒤 단계들도 같이 밀리고, 어느 단계든 법정기한(과 3월 1일)에 닿으면 거기서 멈춰요.
      const lo = i > 0 ? planDate(S.STEPS[i - 1].id) : null;
      const snap = S.STEPS.map((s) => planDate(s.id));
      const dls = S.STEPS.map((s) => (s.deadline ? s.deadline(Y) : null));
      const lastOk = addDays(Y + '-03-01', -1);
      /** 이 단계를 nd로 옮겼을 때 뒤 단계 날짜(밀린 것만 바뀜). 기한을 넘으면 null */
      const chain = (nd) => { const d = snap.slice(); d[i] = nd; for (let j = i + 1; j < d.length; j++) { const g = Math.min(1, Math.max(0, dayDiff(snap[j - 1], snap[j]))); let need = addDays(d[j - 1], g); if (d[j] < need) { while ([0, 6].includes(new Date(need + 'T00:00:00').getDay())) need = addDays(need, 1); d[j] = need; } } for (let j = i; j < d.length; j++) { if (d[j] === snap[j]) continue; if ((dls[j] && d[j] > dls[j]) || d[j] > lastOk) return null; } return d; };
      let hi = d0; for (let k = 1; k <= 120; k++) { const nd = addDays(d0, k); if (!chain(nd)) break; hi = nd; }
      const dl = dls[i];
      const lo2 = lo && lo > d0 ? d0 : lo;
      const track = $('.tl-track', tl);
      const pts = S.STEPS.map((s) => $('.tl-pt[data-step="' + s.id + '"]', tl));
      drag = { b, id, i, d0, cur: d0, lo: lo2, hi, dl, snap, chain, pts, lefts: pts.map((x) => (x ? parseFloat(x.style.left) : 0)), moved: snap.slice(), track, rect: track.getBoundingClientRect(), x0: e.clientX, left0: parseFloat(b.style.left) };
      b.setPointerCapture(e.pointerId); b.classList.add('dragging'); tl.classList.add('dragging');
      showBubble();
    });
    const showBubble = () => {
      const bub = $('#tl-bubble'); if (!bub || !drag) return;
      const diff = dayDiff(drag.d0, drag.cur);
      const w = new Date(drag.cur + 'T00:00:00').getDay();
      const atHi = drag.hi && drag.cur === drag.hi; const atLo = drag.lo && drag.cur === drag.lo;
      const pushed = drag.moved.filter((d, j) => j > drag.i && d !== drag.snap[j]).length;
      bub.hidden = false;
      bub.style.left = drag.b.style.left;
      bub.innerHTML = '<b>' + md(drag.cur) + '</b><span class="' + (diff > 0 ? 'plus' : diff < 0 ? 'minus' : '') + '">' + (diff === 0 ? '그대로' : (diff > 0 ? '+' : '−') + Math.abs(diff) + '일') + '</span>' +
        (atHi && diff > 0 ? '<em class="bad">' + (drag.dl && drag.hi === drag.dl ? '법정기한까지만' : '뒤 단계가 기한에 닿아요') + '</em>' : atLo ? '<em>앞 단계까지만</em>' : (w === 0 || w === 6) ? '<em class="warn">주말이에요</em>' : '') +
        (pushed ? '<em>뒤 단계 ' + pushed + '개도 같이 밀려요</em>' : '');
    };
    tl.addEventListener('pointermove', (e) => {
      if (!drag) return;
      // 처음 자리를 기준으로 끈 거리만큼 하루씩 딱딱 붙어요
      const sc = tlScale();
      let nd = sc.dateAt(sc.pos(drag.d0) + ((e.clientX - drag.x0) / drag.rect.width) * 100);
      if (drag.lo && nd < drag.lo) nd = drag.lo;
      if (drag.hi && nd > drag.hi) nd = drag.hi;
      if (nd !== drag.cur) {
        const hitWall = (drag.hi && nd === drag.hi) || (drag.lo && nd === drag.lo);
        drag.cur = nd; tick(hitWall);
        drag.b.classList.remove('click'); void drag.b.offsetWidth; drag.b.classList.add('click');
      }
      // 뒤 단계가 밀리면 그 점도 같이 움직여요(점끼리 겹치지 않게 최소 간격 유지)
      drag.moved = drag.chain(drag.cur) || drag.snap.slice();
      const gapPct = Math.min(6, 96 / S.STEPS.length); let prevLeft = null;
      drag.pts.forEach((x, j) => { if (!x || j < drag.i) return; let l = drag.lefts[j] + (sc.pos(drag.moved[j]) - sc.pos(drag.snap[j])); if (j > drag.i && prevLeft != null && l < prevLeft + gapPct) l = prevLeft + gapPct; x.style.left = l + '%'; x.classList.toggle('pushed', j > drag.i && drag.moved[j] !== drag.snap[j]); prevLeft = l; });
      showBubble();
    });
    const end = () => {
      if (!drag) return;
      const d = drag; drag = null;
      d.b.classList.remove('dragging'); tl.classList.remove('dragging');
      const bub = $('#tl-bubble'); if (bub) bub.hidden = true;
      if (d.cur !== d.d0) { const m = d.chain(d.cur) || d.snap; S.STEPS.forEach((s, j) => { if (j >= d.i && m[j] !== d.snap[j]) tlEdit.draft[s.id] = m[j]; }); const n = m.filter((x, j) => j > d.i && x !== d.snap[j]).length; if (n) toast('뒤 단계 ' + n + '개도 같이 밀었어요.'); }
      renderTimeline();
    };
    tl.addEventListener('pointerup', end);
    tl.addEventListener('pointercancel', end);
    tl.addEventListener('lostpointercapture', end);
    document.addEventListener('keydown', (e) => { if (tlEdit && e.key === 'Escape' && !drag) tlFinish(false); });
  }
  function ddLabel(dd) {
    if (dd == null) return '';
    const t = dd === 0 ? 'D-day' : dd > 0 ? 'D-' + dd : 'D+' + -dd;
    return '<span class="pill ' + (dd < 0 ? 'bad' : dd <= 7 ? 'warn' : '') + '">' + t + '</span>';
  }
  function renderStepList() {
    if (!$('#step-list')) return; // 세로 단계 목록은 없앴어요. 위 일정 막대에서 단계를 골라요.
    const next = S.STEPS.find((st) => !stepDone(st));
    $('#step-list').innerHTML = '<div class="list-title">편성 단계</div>' + S.STEPS.map((st, i) => {
      const done = stepDone(st); const ts = todoState(st);
      return '<button class="step-item' + (state.selStep === st.id ? ' sel' : '') + (done ? ' done' : '') + (next && next.id === st.id ? ' cur' : '') + '" data-step="' + st.id + '">' +
        '<span class="num">' + String(i + 1).padStart(2, '0') + '</span><span class="si-text"><b>' + esc(st.title) + '</b><small>' + esc(S.korDate(planDate(st.id))) + ' · ' + esc(st.who) + '</small></span>' +
        (done ? '<span class="done-mark" title="체크 완료">' + ICON.check + '</span>' : '<span class="si-count">' + ts.filter((t) => t.done).length + '/' + ts.length + '</span>') + '</button>';
    }).join('');
  }
  function renderStepDetail() {
    requestAnimationFrame(aimNotch);
    const st = S.STEPS.find((s) => s.id === state.selStep) || S.STEPS[0];
    const idx = S.STEPS.indexOf(st);
    const Y = +state.year; const v = vars();
    const p = planDate(st.id); const dl = st.deadline ? st.deadline(Y) : null;
    const ts = todoState(st); const done = ts.every((t) => t.done);
    const late = dl && p > dl;
    const fv = state.schedule.fields[st.id] || {};
    $('#step-detail').innerHTML =
      '<header class="sd-head"><div class="sd-title"><span class="badge-num lg">' + (idx + 1) + '</span><div><h2>' + esc(st.title) + (done ? ' <span class="done-pill">' + ICON.check + '체크 완료</span>' : '') + '</h2>' +
      '<div class="sd-meta"><span class="pill">' + esc(st.who) + '</span>' + (st.legal ? '<span class="pill bad">법정 ' + esc(st.legal) + (dl ? ' · ' + esc(S.korDate(dl)) : '') + '</span>' : '') + (late ? '<span class="pill bad">계획일이 법정기한보다 늦음</span>' : '') + '</div></div></div>' +
      '<label class="date-field"><span>계획일</span><input type="date" data-act="plan" value="' + p + '">' + ddLabel(S.dday(p)) + '</label></header>' +
      '<div class="sd-grid"><section class="sd-col">' +
      '<h3>해야 할 일 <span class="todo-count">' + ts.filter((t) => t.done).length + '/' + ts.length + '</span>' + (ts.some((t) => !t.auto) ? '<button class="btn small ' + (done ? 'ghost' : 'primary') + ' todo-all" data-act="todo-all">' + (ts.filter((t) => !t.auto).every((t) => t.done) ? '체크 모두 해제' : '모두 완료') + '</button>' : '') + '</h3><ul class="todo">' + ts.map((t, i) => '<li class="' + (t.done ? 'done' : '') + (t.auto ? ' auto' : '') + '"><label><input type="checkbox" data-todo="' + i + '"' + (t.done ? ' checked' : '') + (t.auto ? ' disabled' : '') + '><span class="box">' + ICON.check + '</span><span>' + esc(S.fill(t.t, v)) + (t.auto ? '<em>자동 확인</em>' : '') + '</span></label></li>').join('') + '</ul>' +
      ((st.fields || []).length ? '<h3>이 단계 입력값</h3><div class="sd-fields">' + st.fields.map((f) => '<label class="field' + (String(fv[f.k] != null && fv[f.k] !== '' ? fv[f.k] : S.fill(f.def, v)).length > 10 ? ' wide' : '') + '"><span>' + esc(f.label) + '</span><input data-field="' + f.k + '" value="' + esc(fv[f.k] != null ? fv[f.k] : '') + '" placeholder="' + esc(S.fill(f.def, v)) + '"></label>').join('') + '</div>' : '') +
      '<div class="basis">근거 · ' + esc(st.basis) + '</div>' +
      '</section><section class="sd-col">' +
      '<h3>내부결재</h3><div class="approval"><div class="ap-bar"><span class="tag">내부결재</span><span class="ap-name">' + esc(S.fill(st.docTitle, v)) + '</span></div>' +
      '<pre>' + esc(S.fill(st.docBody, v)) + '</pre><div class="ap-actions"><button class="btn" data-copy="title">' + ICON.copy + '제목 복사</button><button class="btn" data-copy="body">' + ICON.copy + '본문 복사</button></div></div>' +
      '<h3>첨부파일 <small>자동 작성</small></h3><ul class="attach">' + st.attach.map((a) => {
        const b = D.BUILDERS[a];
        return '<li><span class="ic ' + b.kind + '">' + (b.kind === 'xlsx' ? ICON.sheet : ICON.doc) + '</span><span class="at-name">' + esc(b.title) + '</span>' +
          (b.kind === 'doc' ? '<span class="btn-pair"><button class="btn small" data-doc="' + a + '">보기</button><button class="btn small" data-hwpx="' + a + '">한글 파일</button></span>' : '<button class="btn small" data-xlsx="' + b.action + '">엑셀로 받기</button>') + '</li>';
      }).join('') + '</ul></section></div>' +
      '<footer class="sd-nav">' + (idx > 0 ? '<button class="btn ghost" data-step="' + S.STEPS[idx - 1].id + '">‹ ' + esc(S.STEPS[idx - 1].short) + '</button>' : '<span></span>') +
      (idx < S.STEPS.length - 1 ? '<button class="btn ghost" data-step="' + S.STEPS[idx + 1].id + '">' + esc(S.STEPS[idx + 1].short) + ' ›</button>' : '<span></span>') + '</footer>';
  }
  function renderProgress() { hubAsk(); renderPrevCard(); renderSetup(); renderTimeline(); renderStepList(); renderStepDetail(); }
  /** 칸을 고친 뒤 화면을 다시 그리되, Tab으로 넘어간 다음 칸에 커서가 그대로 있게 해요(다시 그리면 커서를 잃던 문제) */
  function redrawKeepFocus(draw) {
    setTimeout(() => {
      const a = document.activeElement; const d = a && a.dataset ? a.dataset : {};
      const sel = d.field ? '[data-field="' + d.field + '"]' : d.act === 'plan' ? '[data-act="plan"]' : d.todo != null ? '[data-todo="' + d.todo + '"]' : d.scope && d.k ? '[data-scope="' + d.scope + '"][data-k="' + d.k + '"]' : '';
      // 이름으로 못 찾는 칸(버튼 등)은 화면 안 순서로 다시 찾아요
      const FOC = 'input, select, textarea, button, a[href]'; const root = document.querySelector('#tab-progress');
      const idx = !sel && root && a && root.contains(a) ? Array.from(root.querySelectorAll(FOC)).indexOf(a) : -1;
      draw();
      const n = sel ? document.querySelector('#tab-progress ' + sel) : idx >= 0 ? root.querySelectorAll(FOC)[idx] : null; if (!n) return;
      n.focus(); if (n.tagName === 'INPUT' && n.type === 'text' && n.select) n.select();
    }, 0);
  }
  function bindProgress() {
    const page = $('#tab-progress');
    page.addEventListener('click', (e) => {
      const t = e.target.closest('[data-step],[data-act],[data-copy],[data-doc],[data-hwpx],[data-xlsx],[data-goto]');
      if (!t) return;
      if (t.dataset.goto) { e.preventDefault(); if (t.dataset.goto === 'settings') goSettings(t.dataset.f); else showTab(t.dataset.goto); return; }
      if (t.dataset.act === 'todo-all') {
        const st = S.STEPS.find((s) => s.id === state.selStep); const ts = todoState(st);
        const manual = ts.map((x, i) => (x.auto ? -1 : i)).filter((i) => i >= 0);
        const allOn = manual.every((i) => ts[i].done);
        const arr = state.schedule.todo[st.id] = state.schedule.todo[st.id] || [];
        manual.forEach((i) => { arr[i] = !allOn; });
        save(); renderTimeline(); renderStepList(); renderStepDetail();
        if (!allOn) {
          const nx = S.STEPS.find((x) => !stepDone(x));
          toast('"' + st.title + '" 완료' + (stepDone(st) ? '' : ' · 자동 확인 항목이 남았어요'), nx && stepDone(st) ? { label: '다음 단계', fn: () => { state.selStep = nx.id; save(); renderTimeline(); renderStepDetail(); } } : null);
        }
        return;
      }
      if (t.dataset.act === 'toggle-setup') { setupOpen = !setupOpen; renderSetup(); return; }
      if (t.dataset.act === 'tl-edit') { tlStartEdit(); return; }
      if (t.dataset.act === 'tl-done') { tlFinish(true); return; }
      if (t.dataset.act === 'tl-cancel') { tlFinish(false); return; }
      if (t.dataset.act === 'tl-reset') { tlReset(); return; }
      if (t.dataset.act === 'tl-sound') { try { localStorage.setItem(SITE.k('tl-sound'), tlSound() ? '0' : '1'); } catch (er) { /* 무시 */ } if (tlSound()) tick(); renderTimeline(); return; }
      if (t.dataset.step && tlEdit && t.closest('#timeline')) return; // 일정 조정 중에는 끌기만
      if (t.dataset.step) { state.selStep = t.dataset.step; save(); renderTimeline(); renderStepList(); renderStepDetail(); if (window.innerWidth < 900) $('#step-detail').scrollIntoView({ behavior: 'smooth' }); return; }
      const st = S.STEPS.find((s) => s.id === state.selStep);
      if (t.dataset.copy) copyText(S.fill(t.dataset.copy === 'title' ? st.docTitle : st.docBody, vars()));
      if (t.dataset.doc) openDoc(t.dataset.doc);
      if (t.dataset.hwpx) { makeDoc(t.dataset.hwpx); downloadHwpx(); }
      if (t.dataset.xlsx) t.dataset.xlsx === 'reqForm' ? exportRequestForm() : exportXlsx();
    });
    page.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.scope) {
        if (t.dataset.scope === 'root') state[t.dataset.k] = t.value; else state[t.dataset.scope][t.dataset.k] = t.value;
        // 입력칸을 다시 그리지 않아야 Tab으로 다음 칸에 그대로 넘어가요. 입력 개수만 고쳐 써요.
        save(); renderHeader(); updateSetupMeta(); renderTimeline(); renderStepDetail(); return;
      }
      if (t.dataset.act === 'plan') { const before = planDate(state.selStep); state.schedule.plan[state.selStep] = t.value; shiftLater(state.selStep, before, t.value); save(); redrawKeepFocus(renderProgress); return; }
      if (t.dataset.todo != null) {
        const st = S.STEPS.find((s) => s.id === state.selStep);
        const arr = state.schedule.todo[st.id] = state.schedule.todo[st.id] || [];
        arr[+t.dataset.todo] = t.checked;
        save(); renderTimeline(); renderStepList(); renderStepDetail();
        if (stepDone(st)) toast('"' + st.title + '" 단계를 모두 체크했어요.');
        return;
      }
      if (t.dataset.field) {
        const f = state.schedule.fields[state.selStep] = state.schedule.fields[state.selStep] || {};
        f[t.dataset.field] = t.value; save(); redrawKeepFocus(renderStepDetail);
      }
    });
  }

  /* ---------------- 문서 보기 ---------------- */
  /** 처음 요구액과 지금 줄 견주기. 요구서가 보낸 것(reqOrig)이 있으면 그 값으로, 없으면 예전처럼 요구·조정 칸으로.
   * rows: [{dept, dept0, s, item, cost, f0, a0, f1, a1, memo, prev}] 지운 줄까지, miss: 처음 요구액이 없는 부서 */
  function firstVsNow() {
    const o = state.reqOrig || null; const by = new Map(((o && o.ch) || []).map((x) => [x.id, x])); const KIND = { new: '새로 넣은 줄', del: '지운 줄', move: '부서 옮김' };
    const f1 = (e) => ((e.adjF && e.adjF.trim()) ? e.adjF : e.reqF || '');
    const rows = state.expense.filter((e) => !isDeferred(e)).map((e) => { const c = e.onlineId ? by.get(e.onlineId) : null; if (c) by.delete(e.onlineId); const a1 = expAdj(e);
      return { dept: e.dept, dept0: c ? c.dept0 || e.dept : e.dept, s: e.s, item: e.item, cost: e.cost, f0: c ? c.f0 : e.reqF, a0: c ? c.a0 : expReq(e), f1: f1(e), a1, memo: (c && (c.note || KIND[c.kind])) || e.memo || '', prev: +e.prev || 0, ch: !!c }; });
    by.forEach((c) => { if (c.kind === 'del') rows.push({ dept: c.dept, dept0: c.dept0 || c.dept, s: c.s, item: c.item, cost: c.cost, f0: c.f0, a0: c.a0, f1: '', a1: 0, memo: c.note || KIND.del, prev: 0, ch: true }); });
    return { rows, changed: rows.filter((r) => r.a0 !== r.a1 || r.dept0 !== r.dept), miss: (o && o.miss) || [], known: !!o, total0: sum(rows, (r) => r.a0), byP: (p) => sum(rows.filter((r) => ((subMeta(r.s) || {}).p || '') === p), (r) => r.a0), byDept: (d) => sum(rows.filter((r) => r.dept0 === d), (r) => r.a0) };
  }
  function docContext() {
    const fv = firstVsNow();
    const bo = boResult();
    const policy = guide.programs.map((p) => { const rows = state.expense.filter((e) => (subMeta(e.s) || {}).p === p.name); return { name: p.name, prev: sum(rows, prevB), req: fv.byP(p.name), adj: sum(rows, expAdj) }; });
    const g = {};
    state.revenue.forEach((r) => { const m = revByCode[r.code]; const k = m ? m.gwan.replace(/^\w+\s*/, '') : '(과목 미지정)'; g[k] = (g[k] || 0) + revAmount(r); });
    const basic = state.revenue.find((r) => r.src === 'basicop');
    return {
      S, guide, state, fmt, v: vars(), planDate, bo, allocs: state.allocs, bizLimit: bizLimit(state.school, guide), bizUsed: bizUsed(),
      revTotal: revTotal(), revPrev: sum(state.revenue, (r) => +r.prev), expReqTotal: fv.total0, first: fv, expAdjTotal: sum(state.expense, expAdj), expPrev: sum(state.expense, prevB),
      expReq, expAdj, policy, revGroups: Object.entries(g).map(([name, amt]) => ({ name, amt })), basicRev: basic ? revAmount(basic) : 0,
      depts: state.depts, deptStats: deptStats().map((d) => Object.assign({}, d, { req: fv.byDept(d.name) }))
    };
  }
  let curDoc = null;
  function makeDoc(id) { const b = D.BUILDERS[id]; curDoc = { id, title: b.title, html: b.build(docContext()) }; return b; }
  function openDoc(id) {
    const b = makeDoc(id);
    $('#doc-title').textContent = b.title;
    $('#doc-paper').innerHTML = curDoc.html;
    $('#doc-modal').hidden = false;
    document.body.classList.add('modal-open');
  }
  function closeDoc() { $('#doc-modal').hidden = true; document.body.classList.remove('modal-open'); }
  function downloadHwpx() {
    const v = vars();
    try {
      window.Hwpx.download(curDoc.html, curDoc.title, v['학년도'] + '_' + curDoc.title + '_' + (curDoc.id === 'rules' ? v['법인'] : v['학교']));
      toast('한글 파일(.hwpx)을 내려받았어요. 한글에서 바로 열 수 있어요.');
    } catch (e) { console.error(e); toast('한글 파일을 만들지 못했어요. 인쇄 버튼으로 PDF 저장을 써 주세요.'); }
  }
  function printDoc() {
    const w = window.open('', '_blank');
    if (!w) { toast('팝업이 막혀 있어요. 팝업을 허용해 주세요.'); return; }
    w.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(curDoc.title) + '</title><style>@page{size:A4;margin:18mm}body{margin:0}</style></head><body>' + curDoc.html + '</body></html>');
    w.document.close(); w.focus(); setTimeout(() => w.print(), 200);
  }
  function copyText(t, msg) {
    const done = () => toast(msg || '복사했어요. K-에듀파인에 붙여넣으세요.');
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, () => fallbackCopy(t, done));
    else fallbackCopy(t, done);
  }
  function fallbackCopy(t, done) {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했어요.'); }
    ta.remove();
  }

  /* ================= ② 예산요구서 ================= */
  /* ---------- 작년 예산 자료 (세출예산명세서) ---------- */
  const PB = window.PrevBudget;
  const pbKey = (v) => (PB ? PB.key(v) : norm(v));
  function prevMatch(e) {
    const pb = state.prevBudget; if (!pb || !e.s || !e.item) return null;
    const ks = pbKey(e.s); const ki = pbKey(e.item); const kc = e.cost ? pbKey(e.cost) : '';
    const hit = pb.items.filter((x) => pbKey(x.s) === ks && pbKey(x.item) === ki && (!kc || pbKey(x.cost) === kc));
    if (!hit.length) return null;
    return { amount: hit.reduce((a, x) => a + x.amount, 0), basis: [].concat(...hit.map((x) => x.basis)) };
  }
  function prevTitle(e) {
    const m = prevMatch(e); if (!m) return '';
    return ' title="' + esc('작년 예산 ' + fmt(m.amount) + '원' + (m.basis.length ? '\n작년 산출기초\n' + m.basis.join('\n') : '')) + '"';
  }
  const guideSub = (name) => { const k = pbKey(name); const x = subIndex.find((y) => pbKey(y.s) === k); return x ? x.s : name; };
  const guideCost = (name) => { const k = pbKey(name); const c = guide.cost.find((y) => pbKey(y.name) === k); return c ? c.name : name; };
  const prevSkipKey = (x) => [pbKey(x.s), pbKey(x.item), pbKey(x.cost), x.amount].join('|');
  function prevMissing() {
    const pb = state.prevBudget; if (!pb) return [];
    // 세부항목 이름을 바꾸거나 다른 세부사업으로 옮긴 줄도 '있는 줄'로 봐요(같은 비목 + 같은 작년 금액). 안 그러면 다시 만들어 줄이 겹쳐요
    const skip = new Set(state.prevSkip || []); // '필요 없어요'로 숨긴 작년 항목
    return pb.items.filter((x) => { if (!(x.amount > 0) || skip.has(prevSkipKey(x))) return false; const ks = pbKey(x.s); const ki = pbKey(x.item); const kc = pbKey(x.cost);
      return !state.expense.some((e) => pbKey(e.cost) === kc && ((pbKey(e.s) === ks && pbKey(e.item) === ki) || ((+e.prev || 0) === x.amount && (pbKey(e.s) === ks || pbKey(e.item) === ki)))); });
  }
  /* ---------- 인건비 검산(A안): 사업관리카드의 지급액으로 내년 인건비 어림 ---------- */
  const PC = window.PayCalc;
  const payOpt = () => Object.assign({}, PC.DEFAULTS, (state.pay && state.pay.opt) || {}, { units: Object.assign({}, PC.DEFAULTS.units, (state.pay && state.pay.opt && state.pay.opt.units) || {}), n: (state.pay && state.pay.n) || {} });
  function payRows() {
    if (!state.pay || !Array.isArray(state.pay.items)) return [];
    return PC.calc(state.pay.items, payOpt()).map((x) => {
      const e = state.expense.find((y) => pbKey(y.s) === pbKey(x.s) && pbKey(y.item) === pbKey(x.item) && pbKey(y.cost) === pbKey(x.cost) && String(y.basis || '').replace(/\s/g, '') === String(x.label || '').replace(/\s/g, ''));
      return Object.assign(x, { e: e || null, req: e ? expReq(e) : null });
    });
  }
  function renderPay() {
    const el = $('#pay-body'); if (!el || !PC) return;
    const up = '<label class="btn' + (state.pay ? ' small' : ' primary') + '">' + (state.pay ? '파일 다시 올리기' : '사업관리카드(현액) 파일 올리기') + '<input type="file" id="file-pay" accept=".xlsx,.xls" hidden></label>';
    if (!state.pay) {
      el.innerHTML = '<p class="hint">에듀파인 <b>사업관리카드(현액)</b> 엑셀을 올리면 인건비 줄의 <b>지급액</b>만 읽어요. 개인별 자료는 쓰지 않고, 파일은 이 컴퓨터 밖으로 나가지 않아요.</p>' + up;
      $('#pay-fold-sum').textContent = '올해 실제 지급액으로 내년 인건비를 어림해 요구서 금액과 견줘 봐요'; return;
    }
    const o = payOpt(); const rows = payRows();
    const num1 = (k, label, unit, w) => '<label class="pay-opt"><span>' + label + '</span><input data-po="' + k + '" value="' + esc(o[k]) + '" inputmode="decimal" style="width:' + (w || 56) + 'px"><i>' + unit + '</i></label>';
    const unitIn = (k) => '<label class="pay-opt"><span>' + k + '</span><input data-pu="' + k + '" value="' + fmt(o.units[k]) + '" inputmode="numeric" style="width:84px"><i>원</i></label>';
    const subs = []; rows.forEach((x) => { if (subs.indexOf(x.s) < 0) subs.push(x.s); });
    const pct = (a, b) => (b ? (Math.round((a - b) / b * 1000) / 10) : null);
    const diffCell = (x) => { if (x.req == null) return '<td class="num muted small">요구서에 줄 없음</td><td></td>'; const d = x.amount - x.req; const p = pct(x.req, x.amount); return '<td class="num">' + fmt(x.req) + '</td><td class="num ' + (Math.abs(p || 0) >= 3 ? 'pay-off' : 'muted') + '">' + (d === 0 ? '같음' : (d > 0 ? '−' : '+') + fmt(Math.abs(d)) + (p == null ? '' : ' (' + (p > 0 ? '+' : '') + p + '%)')) + '</td>'; };
    let tA = 0; let tR = 0; let nDiff = 0;
    const body = subs.map((s) => {
      const rs = rows.filter((x) => x.s === s); const a = sum(rs, (x) => x.amount); const q = sum(rs, (x) => x.req || 0); tA += a; tR += q;
      return '<tr class="pay-sub"><td colspan="3"><b>' + esc(s) + '</b></td><td class="num"><b>' + fmt(a) + '</b></td><td class="num"><b>' + fmt(q) + '</b></td><td class="num">' + (q ? ((pct(q, a) > 0 ? '+' : '') + pct(q, a) + '%') : '') + '</td></tr>' +
        rs.map((x) => { if (x.e && x.e.onlineId && x.req !== x.amount) nDiff++; return '<tr data-pk="' + esc(x.key) + '"><td>' + esc(x.label || x.cost) + '<div class="crumb">' + esc(x.item) + '</div></td>' +
          '<td class="num">' + fmt(x.paid) + '</td>' +
          '<td class="small">' + (x.unit ? '<input class="pay-n" data-pn value="' + x.n + '" inputmode="numeric" title="저절로 센 사람 수는 ' + x.nAuto + '명이에요. 내년에 바뀌면 고치세요">명 × ' + fmt(x.unit) + '원 × 12월' : esc(x.how)) + '</td>' +
          '<td class="num"><b>' + fmt(x.amount) + '</b></td>' + diffCell(x) + '</tr>'; }).join('');
    }).join('');
    el.innerHTML = '<div class="pay-opts">' + num1('months', '지급된 개월 수', '개월', 44) + num1('r', (+state.year) + '년 인상률', '%') + num1('r28', (+state.year + 1) + '년 1~2월 인상률', '%') + num1('step', '승급분(봉급)', '%') + num1('margin', '여유율', '%') +
      '<label class="pay-opt chk"><input type="checkbox" data-pc="round"' + (o.round ? ' checked' : '') + '> 천원 올림</label><label class="pay-opt chk" title="기간제 4대보험 줄에 국민연금 요율 인상(4.75% → 5%)을 반영해요"><input type="checkbox" data-pc="np"' + (o.np ? ' checked' : '') + '> 국민연금 요율 인상</label></div>' +
      '<div class="pay-opts units"><span class="muted small">수당 단가</span>' + Object.keys(o.units).map(unitIn).join('') + '<span class="pay-right">' + up + '</span></div>' +
      '<div class="table-wrap flat"><table class="grid pay-table"><thead><tr><th>줄</th><th class="num">올해 지급액</th><th>계산</th><th class="num">검산 금액</th><th class="num">지금 요구서</th><th class="num">요구서가</th></tr></thead><tbody>' + body + '</tbody>' +
      '<tfoot><tr><td colspan="3">합계</td><td class="num">' + fmt(tA) + '</td><td class="num">' + fmt(tR) + '</td><td class="num">' + (tR ? ((pct(tR, tA) > 0 ? '+' : '') + pct(tR, tA) + '%') : '') + '</td></tr></tfoot></table></div>' +
      '<div class="pay-foot"><span class="muted small">검산은 어림값이에요. 3% 넘게 다른 줄은 색으로 표시했어요. 요구서를 바꾸면 세입의 인건비재정결함보조금도 저절로 따라 바뀌어요.</span>' +
      '<button class="btn primary" id="btn-pay-fill"' + (nDiff ? '' : ' disabled') + '>검산 금액으로 요구서 ' + nDiff + '줄 채우기</button></div>';
    $('#pay-fold-sum').innerHTML = '검산 <b>' + fmt(tA) + '</b>원 · 요구서 <b>' + fmt(tR) + '</b>원' + (tR ? ' · 요구서가 ' + (pct(tR, tA) > 0 ? '+' : '') + pct(tR, tA) + '%' : '');
  }
  async function loadPayFile(f) {
    try {
      const list = PB.parsePaid(XLSX, XLSX.read(await f.arrayBuffer(), { type: 'array' }), PC.isPaySub);
      if (!list) { toast('이 파일에는 지급액 칸이 없어요. 에듀파인 사업관리카드(현액)를 올려 주세요.'); return; }
      if (!list.length) { toast('인건비 세부사업 줄을 찾지 못했어요.'); return; }
      state.pay = { items: list, opt: (state.pay && state.pay.opt) || {}, n: {}, at: new Date().toISOString() };
      save(); renderPay(); toast('인건비 ' + list.length + '줄의 지급액을 읽었어요.');
    } catch (er) { toast('파일을 읽지 못했어요: ' + er.message); }
  }
  function bindPay() {
    const el = $('#pay-body'); if (!el) return;
    el.addEventListener('change', (e) => {
      const t = e.target;
      if (t.id === 'file-pay') { if (t.files[0]) loadPayFile(t.files[0]); t.value = ''; return; }
      if (!state.pay) return; state.pay.opt = state.pay.opt || {}; state.pay.n = state.pay.n || {};
      const v = +String(t.value).replace(/[^\d.]/g, '');
      if (t.dataset.po) state.pay.opt[t.dataset.po] = isFinite(v) ? v : 0;
      else if (t.dataset.pu) { state.pay.opt.units = Object.assign({}, state.pay.opt.units); state.pay.opt.units[t.dataset.pu] = v || 0; }
      else if (t.dataset.pc) state.pay.opt[t.dataset.pc] = t.checked;
      else if ('pn' in t.dataset) { const k = t.closest('tr').dataset.pk; if (String(t.value).trim() === '') delete state.pay.n[k]; else state.pay.n[k] = v || 0; }
      else return;
      save(); renderPay();
    });
    el.addEventListener('click', (e) => {
      if (e.target.id !== 'btn-pay-fill') return;
      const list = payRows().filter((x) => x.e && x.e.onlineId && x.req !== x.amount).map((x) => Object.assign({ id: x.e.onlineId }, x.fill));
      const fr = document.getElementById('req-frame'); if (!list.length || !fr) return;
      try { fr.contentWindow.postMessage({ rq: 'payfill', rows: list }, location.origin); } catch (er) { toast('요구서 화면이 아직 열리지 않았어요. 잠시 뒤 다시 눌러 주세요.'); return; }
      [1800, 4000].forEach((ms) => setTimeout(() => { importOnline(); renderPay(); }, ms));
    });
  }
  /* ================= 행정실 도구: 자료 올리기 =================
   * 에듀파인에서 받는 파일을 칸마다 하나씩 올려요. 칸마다 무엇을, 어디서 받는지 적어 두고
   * 올린 뒤에는 한 줄 상태만 보여 줘요(자세한 건 '자세히'를 눌러야 보여요). */
  // 세부항목 목록·부서장은 요구서 화면이 다 열린 뒤에 알려 줘요. 그 전에는 지난번에 받은 값으로 그려서 '남은 칸' 숫자가 잠깐 튀지 않게
  let hubInfo = (() => { try { return JSON.parse(localStorage.getItem(SITE.k('hub-info')) || 'null') || { cat: null, heads: null }; } catch (er) { return { cat: null, heads: null }; } })();
  const hubOpen = new Set();
  /** 온라인 요구서 쪽 자료(세부사업 목록·업무분장표)는 파일을 요구서로 넘겨 저장해요. 화면은 그대로 */
  async function hubSend(kind, file) {
    const buf = await file.arrayBuffer();
    revSend({ rq: 'hub-file', kind, name: file.name, buf });
  }
  function hubAsk() { const fr = document.getElementById('req-frame'); if (fr && fr.dataset.ready === '1') { try { fr.contentWindow.postMessage({ rq: 'hub-ask' }, location.origin); } catch (er) { /* 무시 */ } } }
  /* 칸마다 받는 곳: 맨 위 메뉴부터 누르는 순서를 하나도 빼지 않고(사용자 화면 사진으로 확인한 이름만) */
  const E = (t) => '<b>' + t + '</b>';
  const HUB_HOW = {
    prev: { title: '① 사업관리카드(전체) › [현액일괄조회] 파일', must: '회계연도 {P} · 조회구분 부서별 · 담당자 체크', kinds: ['card', 'prev'], img: ['menu-card.png', 'card-all.png', 'card-popup.png'],
      steps: ['에듀파인 맨 위 메뉴 ' + E('사업관리') + '를 누르고, ' + E('사업관리카드') + ' 아래 ' + E('사업관리카드(전체)') + '를 눌러요(사진 1).',
        '표 오른쪽 위 ' + E('[현액일괄조회]') + ' 단추를 눌러요(사진 2의 빨간 네모). 작은 창이 열려요.',
        '작은 창에서 회계연도 ' + E('{P}') + '(작년), 조회구분 ' + E('부서별') + '을 고르고 ' + E('담당자') + '에 체크해요(사진 3).',
        '작은 창 오른쪽 위 ' + E('[조회]') + '를 누르고, 표가 나오면 ' + E('[파일]') + '을 눌러 내려받아요.',
        '받은 파일을 아래 칸에 끌어다 놓아요.'] },
    cat: { title: '② 세부항목코드관리 › [파일]', must: '회계연도 {Y}', kinds: ['cat'], img: ['menu-item.png', 'item-code.png'],
      steps: ['에듀파인 맨 위 메뉴 ' + E('사업관리') + '를 누르고, ' + E('기준정보') + ' 아래 ' + E('세부항목코드관리') + '를 눌러요(사진 1).',
        '화면 위 회계연도 칸에서 ' + E('{Y}') + '(올해 편성할 해)를 고르고, 오른쪽 위 ' + E('[조회]') + '를 눌러요.',
        '표 오른쪽 위 ' + E('[파일]') + '을 눌러 내려받아요(사진 2의 빨간 네모).',
        '받은 파일을 아래 칸에 끌어다 놓아요.'] },
    duty: { title: '⑤ 부서와 부서장', must: '부서마다 부서장(사업관리카드 담당자 중에서 고르기)', kinds: ['duty'], acc: '.hwpx',
      steps: ['교무실에서 ' + E('{Y}학년도 업무분장표') + ' 한글 파일(.hwpx)을 받아요. 새 학년도 것이 아직 없으면 지금 업무분장표를 올려도 돼요.', '받은 파일을 아래 칸에 끌어다 놓아요. 찾은 부서·부서장이 후보로 나오면 골라서 넣어요(저절로 바뀌지 않아요).'] },
    upload: { title: '③ 세출예산관리 › [본예산업로드 서식다운] 파일', must: '회계연도 {Y} · 예산구분 본예산', kinds: ['form'], acc: '.xls,.xlsx', img: ['menu-yesan.png', 'upload-form.png'],
      steps: ['에듀파인 맨 위 메뉴 ' + E('예산관리') + '를 누르고, ' + E('예산편성') + ' 아래 ' + E('세출예산관리') + '를 눌러요(사진 1).',
        '화면 위 회계연도 칸이 ' + E('{Y}') + '(올해 편성할 해), 예산구분이 ' + E('본예산') + '인지 봐요. 아니면 바꾸고 [조회]를 눌러요.',
        '위쪽 초록 단추 ' + E('[본예산업로드 서식다운]') + '을 눌러 내려받아요(사진 2의 빨간 네모).',
        '받은 파일(budget.xls)을 아래 칸에 끌어다 놓아요.',
        '선생님들 입력이 끝나면 이 칸의 ' + E('[에듀파인에 올릴 파일 받기]') + '를 눌러 받은 파일을, 같은 화면 ' + E('[예산업로드]') + '(사진 2의 파란 네모)로 올려요.'] },
    stat: { title: '④ 교육청 현황표 [붙임2]·[붙임3]', must: '[붙임2]·[붙임3] 두 파일 모두', kinds: ['stat'], acc: '.xlsx,.xls',
      steps: ['교육청 공문 ' + E('{Y}학년도 사학기관 예산편성 및 운영지침 안내') + '의 붙임 파일 두 개를 내려받아요: ' + E('[붙임2] {Y}학년도 학교기본운영비 현황.xlsx') + ', ' + E('[붙임3] {Y}학년도 통합교부사업비 학교별 현황.xlsx') + '.',
        '두 파일을 하나씩 아래 칸에 끌어다 놓아요. 사전 작업 맨 위 큰 칸에 두 파일을 한꺼번에 놓아도 돼요.' + (SITE.auto ? '' : ' 지금 값과 다른 게 있으면 무엇이 바뀌는지 먼저 보여 줘요.')] }
  };
  const KIND_NAME = { stat: '교육청 현황표', form: '본예산업로드 서식', prev: '작년 예산서(예산내역·세출예산명세서)', card: '사업관리카드', spend: '지출결의목록', con: '공공요금및용역 목록', cat: '세부항목코드관리 목록', duty: '업무분장표', rev: '에듀파인 세입 목록', revbook: '세입예산서' };
  const KIND_SLOT = { form: '③', prev: '①', card: '①', cat: '②', duty: '⑤', stat: '④' };
  /* ⑤ 교육청 현황표(js/edustat.js, 시트는 학교별: 사립중/사립고). 학교기본운영비 현황 → 학교 규모·공제(고등학교는 기본운영비 소계도), 통합교부사업비 학교별 현황 → 통합교부 목록.
   * 저절로 채우는 학교(SITE.auto)는 바로 넣고, 아니면 지금 값과 다른 것을 먼저 보여 주고 확인받아요(호남중 입력 기간, 사용자 12-15) */
  const wbRows = (wb) => { const o = {}; wb.SheetNames.forEach((n) => { o[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }); }); return o; };
  const STAT_SHEET = SITE.sheet;
  const isHigh = () => /고등/.test(String(state.school.kind || ''));
  function statKind(wb) { return window.EduStat && wb.Sheets[STAT_SHEET] ? EduStat.kindOf({ [STAT_SHEET]: XLSX.utils.sheet_to_json(wb.Sheets[STAT_SHEET], { header: 1, raw: true, defval: '' }).slice(0, 5) }, STAT_SHEET) : null; }
  /** 현황표 한 파일을 읽어 우리 학교 값으로 채워요. 돌려주는 값: 결과 문장(못 읽으면 null) */
  async function loadStatFile(file) {
    let wb; try { wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); } catch (er) { return null; }
    const sh = wbRows(wb); const kind = EduStat.kindOf(sh, STAT_SHEET); const nm = state.school.name || window.SCHOOL_DEFAULT.name; const sc = state.school;
    state.statFiles = state.statFiles || {};
    if (kind === 'basic') {
      const b = EduStat.parseBasic(sh[STAT_SHEET], nm); if (!b) return null;
      const hi = isHigh();
      const nw = Object.assign({ classes: b.classes, students: b.students, area: b.area, wage: b.parts.wage, safety: b.safety, utility: b.parts.utility }, hi ? { basicManual: b.basicSubtotal } : {});
      const L = { classes: '학급 수', students: '학생 수', area: '학교 면적(㎡)', wage: '학교회계직원 인건비', safety: '안전관리비', utility: '공공요금 추가 지원', basicManual: '학교기본운영비 소계' };
      const ch = Object.keys(nw).filter((k) => nw[k] != null && +nw[k] !== +(sc[k] || 0)).map((k) => [L[k], fmt(+sc[k] || 0), fmt(+nw[k])]);
      const apply = (quiet) => {
        Object.assign(sc, nw);
        if (hi) {
          sc.ref2027 = { basicSubtotal: b.basicSubtotal, allocTotal: b.allocTotal, gross: b.gross, safety: b.safety, transfer: b.transfer, marDec: b.marDec, janFeb: b.janFeb, parts: b.parts };
          window.SCHOOL_DEFAULT.ref2027 = sc.ref2027;
          if (SITE.auto) { reflectBasicOp(); state.revSeedAuto = 1; } // 세입 교특전입금 줄도 바로(두 번 일 금지)
        }
        state.statFiles.basic = new Date().toISOString(); save(); renderPrevCard(); renderHeader(); if (!quiet) toast('학교기본운영비 현황을 넣었어요.');
      };
      if (!ch.length) { apply(true); return '학교기본운영비 현황: 지금 값과 모두 같아요(' + b.classes + '학급 ' + b.students + '명)'; }
      if (SITE.auto) { apply(true); return (hi ? '학교기본운영비 소계 ' + fmt(b.basicSubtotal) + '원 · ' : '') + b.classes + '학급 ' + b.students + '명을 넣었어요'; }
      statAsk('학교기본운영비 현황 [붙임2]', ch, [], () => apply(false)); return '학교기본운영비 현황: 바뀌는 값 ' + ch.length + '개를 확인해 주세요';
    }
    if (kind === 'alloc') {
      const lk = Object.keys(sh).find((k) => /사업\s*목록/.test(k));
      const a = EduStat.parseAlloc(sh[STAT_SHEET], nm, lk ? sh[lk] : null); if (!a) return null;
      const key = (n) => String(n).replace(/\s+/g, '');
      if (SITE.auto) {
        // 저절로 채우는 학교: 현황표 목록 그대로(같은 이름은 id·담당 부서 유지)
        const old = {}; (state.allocs || []).forEach((x) => { old[key(x.name)] = x; });
        state.allocs = a.allocs.map((x) => { const o = old[key(x.name)]; return { id: (o && o.id) || uid(), name: x.name, amount: x.amount, dept: x.dept || (o && o.dept) || '' }; });
        state.statFiles.alloc = new Date().toISOString(); save(); renderPrevCard();
        return '통합교부사업 ' + a.allocs.length + '개 ' + fmt(a.allocs.reduce((t, x) => t + x.amount, 0)) + '원을 넣었어요';
      }
      const { ch, gone } = allocDiff(a.allocs);
      const apply = (drop) => { withBasicRev(() => applyAllocs(a.allocs, drop || [])); state.statFiles.alloc = new Date().toISOString(); save(); renderPrevCard(); toast('통합교부사업비 현황을 넣었어요.'); };
      if (!ch.length && !gone.length) { state.statFiles.alloc = new Date().toISOString(); save(); return '통합교부사업비 현황: 지금 ' + a.allocs.length + '개 사업 금액과 모두 같아요'; }
      statAsk('통합교부사업비 현황 [붙임3]', ch, gone, apply); return '통합교부사업비 현황: 바뀌는 값 ' + (ch.length + gone.length) + '개를 확인해 주세요';
    }
    return null;
  }
  const allocKey = (n) => String(n).replace(/\s+/g, '');
  /** 지금 통합교부 목록과 현황표를 견줘요: ch 표에 보일 줄, gone 현황표에 없는 사업(금액이 남은 것만) */
  function allocDiff(list) {
    const cur = state.allocs || []; const byN = new Map(cur.map((x) => [allocKey(x.name), x])); const ch = [];
    list.forEach((x) => { const o = byN.get(allocKey(x.name)); if (!o) ch.push(['새 사업 ' + x.name, '—', fmt(x.amount)]); else if (+o.amount !== +x.amount) ch.push([x.name, fmt(+o.amount || 0), fmt(x.amount)]); });
    const gone = cur.filter((o) => +o.amount && !list.some((x) => allocKey(x.name) === allocKey(o.name)));
    return { ch, gone };
  }
  /** 현황표 목록을 넣어요. drop: 뺄 사업 이름들. 세출 줄이 연결된 사업은 줄을 건드리지 않고 정해진 돈만 0원으로(그 줄은 '넘친 돈'으로 보여요) */
  function applyAllocs(list, drop) {
    const byN = new Map(state.allocs.map((x) => [allocKey(x.name), x]));
    list.forEach((x) => { const o = byN.get(allocKey(x.name)); if (o) o.amount = x.amount; else state.allocs.push({ id: uid(), name: x.name, amount: x.amount, dept: x.dept || '' }); });
    const used = (n) => state.expense.some((e) => e.alloc === n || (Array.isArray(e.allocX) && e.allocX.includes(n)));
    state.allocs = state.allocs.filter((a) => { if (!drop.includes(a.name)) return true; if (!used(a.name)) return false; a.amount = 0; return true; });
  }
  /** 기본운영비 계산이 바뀌는 일(fn)을 하고, 계산값 그대로 쓰던 세입 줄도 새 값으로 맞춰요. 돌려주는 값: 되돌리기 함수 */
  function withBasicRev(fn) {
    const before = JSON.stringify({ school: state.school, allocs: state.allocs, revenue: state.revenue });
    const t0 = boResult().transfer; const rows = state.revenue.filter((r) => r.src === 'basicop' && revAmount(r) === t0 - (+r.due || 0));
    fn();
    if (boResult().transfer !== t0) rows.forEach((r) => { const due = corpDue(); Object.assign(r, basicOpRevText(boResult(), due)); r.due = due; });
    return () => { Object.assign(state, JSON.parse(before)); save(); renderBasicOp(); renderRevenue(); };
  }
  /** 바뀌는 값을 표로 보여 주고 [반영]을 눌러야 바꿔요. gone(현황표에 없는 사업)은 표시한 것만 빼요 */
  function statAsk(title, ch, gone, apply) {
    const known = window.SCHOOL_DEFAULT.dropped2027 || [];
    let m = $('#stat-ask'); if (!m) { m = document.createElement('div'); m.id = 'stat-ask'; m.className = 'stat-ask'; document.body.appendChild(m); }
    m.innerHTML = '<div class="sa-in"><h3>' + esc(title) + ' · 바뀌는 값</h3><p class="muted small">선생님들이 입력 중이라, 반영하면 요구서 화면 숫자도 바뀌어요.</p>' + (ch.length ? '<table><thead><tr><th>항목</th><th class="num">지금</th><th class="num">현황표</th></tr></thead><tbody>' +
      ch.map((r) => '<tr><td>' + esc(r[0]) + '</td><td class="num">' + r[1] + '</td><td class="num"><b>' + r[2] + '</b></td></tr>').join('') + '</tbody></table>' : '') +
      (gone.length ? '<p class="small">현황표에 없는 사업이에요. 표시한 사업만 빼요(세출 줄은 그대로).</p>' + gone.map((o, i) => '<label class="sa-gone"><input type="checkbox" data-gone="' + i + '"' + (known.includes(o.name) ? ' checked' : '') + '> ' + esc(o.name) + ' <b>' + fmt(o.amount) + '원</b></label>').join('') : '') +
      '<div class="sa-act"><button class="btn" data-sa="no">그대로 두기</button><button class="btn primary" data-sa="ok">반영하기</button></div></div>';
    m.hidden = false;
    m.onclick = (e) => { const b = e.target.closest('[data-sa]'); if (!b && e.target !== m) return; m.hidden = true; if (b && b.dataset.sa === 'ok') apply(gone.filter((o, i) => { const c = m.querySelector('[data-gone="' + i + '"]'); return c && c.checked; }).map((o) => o.name)); };
  }
  /** 파일 종류 알아보기(머리글·시트 이름으로) */
  async function detectFile(file) {
    if (/\.hwpx$/i.test(file.name)) return { k: 'duty' };
    let wb; try { wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); } catch (er) { return { k: 'bad' }; }
    const ws = wb.Sheets[wb.SheetNames[0]];
    const head = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }).slice(0, 8).map((r) => r.join(' ')).join(' ').replace(/\s+/g, '');
    const has = (re) => re.test(head) || re.test(wb.SheetNames.join(' '));
    if (statKind(wb)) return { k: 'stat' };
    if (wb.Sheets['세출예산서식'] || /전년산출식/.test(head)) { const fh = XLSX.utils.sheet_to_json(wb.Sheets['세출예산서식'] || ws, { header: 1, defval: '' })[0] || []; return { k: 'form', head: fh.map((x) => String(x).trim()).filter(Boolean) }; }
    if (has(/지출결의목록|결의일자/)) return { k: 'spend' };
    if (has(/공공요금및용역|계약\(용역\)명/)) return { k: 'con' };
    if (has(/사업관리카드/)) return { k: 'card', settle: /정산재원/.test(head) };
    if (has(/예산내역|세출예산명세서|세출예산서/)) return { k: 'prev' };
    if (has(/세출사업코드|세부항목목록/)) return { k: 'cat' };
    if (has(/일반예산목록/)) return { k: 'rev' };
    if (has(/세입예산/)) return { k: 'revbook' };
    return { k: 'unknown' };
  }
  /* ⑦ 에듀파인 본예산업로드 서식(세출예산서식): 부서명·세부사업명·세부항목명·원가통계비목명·산출내역·산출식·요구금액·사업담당자·전년산출식·전년요구금액·증감 */
  const EDU_FORM_HEAD = ['부서명', '세부사업명', '세부항목명', '원가통계비목명', '산출내역', '산출식', '요구금액', '사업담당자', '전년산출식', '전년요구금액', '증감'];
  function eduFormTake(head, name) {
    const miss = EDU_FORM_HEAD.filter((h) => !(head || []).includes(h));
    if (miss.length) { toast('양식 칸이 달라요(없는 칸: ' + miss.join(', ') + '). 에듀파인에서 다시 받아 주세요.'); return; }
    state.eduForm = { head: head.slice(), name: name || 'budget.xls', at: new Date().toISOString() }; save();
    toast('본예산업로드 서식을 확인했어요. ⑥ 칸의 \'에듀파인에 올릴 파일 받기\'를 누르면 요구서 내용을 채운 파일이 나와요.');
  }
  /** 업로드 파일에 넣을 줄: 본예산에 들어가는 줄(교부 예정 목적사업비는 빼요) */
  function eduUploadRows() { return state.expense.filter((e) => !isDeferred(e) && (e.s || e.item) && expCur(e) > 0); }
  /** 산출식: 30,000원×25명×2회 → 30,000원*25명*2회 (에듀파인 양식은 * 로 곱해요) */
  const eduExpF = (e) => String((state.stage === 'adj' && e.adjF && String(e.adjF).trim()) ? e.adjF : e.reqF || '').replace(/[×xX✕]/g, '*').replace(/\s+/g, '').replace(/=+$/, '');
  function makeEduUpload() {
    if (!needXLSX()) return;
    const rows = eduUploadRows();
    if (!rows.length) { toast('요구서에 금액이 들어간 줄이 없어요.'); return; }
    const order = (e) => { const i = subIndex.findIndex((x) => x.s === e.s); return i < 0 ? 9999 : i; };
    const di = (e) => { const i = state.depts.findIndex((d) => d.name === e.dept); return i < 0 ? 999 : i; };
    const list = rows.slice().sort((a, b) => di(a) - di(b) || order(a) - order(b));
    const aoa = [EDU_FORM_HEAD].concat(list.map((e) => { const a = expCur(e); const pv = +e.prev || 0; return [e.dept || '', e.s || '', e.item || '', e.cost || '', e.basis || '', eduExpF(e), a, e.owner || '', '', pv, a - pv]; }));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [12, 18, 20, 16, 30, 26, 13, 10, 26, 13, 12].map((w) => ({ wch: w }));
    for (let R = 1; R < aoa.length; R++) [6, 9, 10].forEach((C) => { const c = ws[XLSX.utils.encode_cell({ r: R, c: C })]; if (c) c.z = '#,##0_ '; });
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '세출예산서식');
    XLSX.writeFile(wb, state.year + '_세출예산_본예산업로드.xls', { bookType: 'biff8' });
    const noOwner = list.filter((e) => !e.owner).length; const noCost = list.filter((e) => !e.cost).length;
    toast(list.length + '줄로 업로드 파일을 만들었어요.' + (noCost ? ' 원가통계비목이 빈 줄 ' + noCost + '개는 에듀파인에서 막힐 수 있어요.' : '') + (noOwner ? ' 담당자가 빈 줄 ' + noOwner + '개.' : ''));
  }
  /** 사업관리카드(현액일괄조회) 한 파일: 작년 예산(부서·담당자 포함)·재원 구분·인건비 지급액을 한 번에.
   *  이미 산출식이 있는 예산내역을 올려 뒀으면 작년 예산은 그대로 두고 재원·지급액만 채워요 */
  async function loadCardAll(file) {
    const keep = state.prevBudget && state.prevBudget.type === 'detail';
    if (!keep) await loadPrevFile(file);
    await loadFundFile(file);
    try { const list = PB.parsePaid(XLSX, XLSX.read(await file.arrayBuffer(), { type: 'array' }), PC.isPaySub); if (list && list.length) { state.pay = { items: list, opt: (state.pay && state.pay.opt) || {}, n: {}, at: new Date().toISOString() }; save(); } } catch (er) { /* 지급액 칸이 없으면 그냥 넘어가요 */ }
    if (noDeptCard()) { toast('이 파일에는 부서 칸이 없어요. [현액일괄조회] 작은 창에서 조회구분을 부서별로 고르고 담당자에 체크해 다시 받아 올려 주세요.'); return; }
    toast('사업관리카드를 읽었어요. 작년 예산' + (keep ? '(산출식이 있는 예산내역은 그대로 둠)' : '') + ' · 재원 구분' + (state.pay ? ' · 인건비 지급액' : '') + '을 채웠어요.');
  }
  /** 작년 예산 줄이 있는데 부서가 모두 비었으면(현액일괄조회에서 '부서별'을 안 고른 파일) 요구서에 넣을 수 없어요 */
  const noDeptCard = () => { const it = (state.prevBudget && state.prevBudget.type === 'card' && state.prevBudget.items) || []; return it.length > 0 && it.every((x) => !String(x.dept || '').trim()); };
  let popSlot = null; let popFile = null;
  function openHubPop(id) {
    const h = HUB_HOW[id]; if (!h) return; popSlot = id; popFile = null;
    $('#hp-title').textContent = h.title;
    { const m = $('#hp-must'); if (m) { m.hidden = !h.must; m.innerHTML = h.must ? '<b>꼭 이렇게 받아요</b> ' + esc(h.must.replace(/\{Y\}/g, state.year).replace(/\{P\}/g, state.year - 1)) : ''; } }
    $('#hp-steps').innerHTML = h.steps.map((t) => '<li>' + t.replace(/\{Y\}/g, state.year).replace(/\{P\}/g, state.year - 1) + '</li>').join('');
    $('#hp-file').accept = h.acc || '.xlsx,.xls';
    const sh = $('#hp-shot'); sh.hidden = !h.img; sh.innerHTML = (h.img || []).map((f, i) => '<figure class="' + (/^menu-/.test(f) ? 'menu' : 'scr') + '"><figcaption>사진 ' + (i + 1) + '</figcaption><img src="img/edufine/' + f + '" alt="에듀파인 화면 ' + (i + 1) + '"></figure>').join('');
    $('#hp-msg').innerHTML = ''; $('#hub-pop').hidden = false; document.body.classList.add('modal-open');
  }
  function closeHubPop() { $('#hub-pop').hidden = true; document.body.classList.remove('modal-open'); popSlot = null; popFile = null; }
  async function popTake(file) {
    if (!popSlot || !file) return;
    if (!/\.hwpx$/i.test(file.name) && !needXLSX()) return;
    const h = HUB_HOW[popSlot]; const d = await detectFile(file); const msg = $('#hp-msg');
    if (!h.kinds.includes(d.k)) {
      popFile = file;
      const nm = KIND_NAME[d.k];
      msg.innerHTML = '<p class="hp-warn">' + (nm ? '이건 <b>' + nm + '</b> 파일이에요. 이 칸에는 ' + '<b>' + h.title.replace(/^[①-⑩]\s*/, '') + '</b>' + ' 파일이 필요해요.' : d.k === 'bad' ? '엑셀 파일을 읽지 못했어요.' : '어떤 파일인지 알아보지 못했어요. 에듀파인에서 받은 원래 파일인지 확인해 주세요.') + '</p>' +
        (KIND_SLOT[d.k] ? '<button class="btn small" id="hp-route">' + KIND_SLOT[d.k] + ' 칸에 넣기</button>' : '');
      return;
    }
    msg.innerHTML = '<p class="muted small">올리는 중…</p>';
    if (popSlot === 'prev') { if (d.k === 'card') await loadCardAll(file); else await loadPrevFile(file); }
    else if (popSlot === 'cat' || popSlot === 'duty') await hubSend(popSlot, file);
    else if (popSlot === 'upload') eduFormTake(d.head, file.name);
    else if (popSlot === 'stat') { const m = await loadStatFile(file); toast(m || '이 파일에서 우리 학교 줄을 찾지 못했어요.'); renderHeader(); }
    renderPrevCard(); closeHubPop();
  }
  const hubShut = new Set();
  /** 칸 하나: 제목 줄(누르면 접고 펼침) · 상태 · 단추. 다 올린 칸은 처음엔 접혀 있어요 */
  function hubSlot(o) {
    const open = hubOpen.has(o.id) || (!hubShut.has(o.id) && o.state !== 'done');
    return '<div class="hub-slot s-' + o.state + (open ? '' : ' shut') + '" id="hub-' + o.id + '"><button type="button" class="hub-head" aria-expanded="' + open + '"><i class="hub-n">' + (o.state === 'done' ? ICON.check : o.n) + '</i><b>' + o.title + '</b>' + (o.yr ? '<em class="hub-yr" title="에듀파인 회계연도를 이 해로 골라 받은 파일">' + o.yr + '학년도</em>' : '') +
      (o.state === 'done' ? '<span class="hub-st">' + o.status + '</span>' : '<span class="pill' + (o.need === '필수' ? ' warn' : '') + '">' + o.need + '</span>') + '<i class="fold-chev" aria-hidden="true"></i></button>' +
      '<div class="hub-acts">' + (o.acts || '') + '</div>' + (o.state !== 'done' && HUB_HOW[o.id] && HUB_HOW[o.id].must ? '<p class="hub-must"><b>꼭</b> ' + esc(HUB_HOW[o.id].must.replace(/\{Y\}/g, state.year).replace(/\{P\}/g, state.year - 1)) + '</p>' : '') + '</div>';
  }
  function renderPrevCard() { // 예전 이름 그대로(여러 곳에서 불러요): 사전 작업 칸들을 그려요
    const el = $('#data-hub'); if (!el) return;
    const pb = state.prevBudget;
    const up = (id, label, primary) => '<button class="btn small' + (primary ? ' primary' : '') + '" data-pop="' + id + '">' + label + '</button>';
    const look = (t, label) => '<button class="link small" data-hub-go="' + t + '">' + label + ' ›</button>';
    const ok = (t) => '<span class="hub-ok">' + ICON.check + '올림</span>' + (t ? ' · ' + t : '');
    const slots = [];
    const seeded = state.expense.some((e) => e.src === 'prev');
    const nd = pb && noDeptCard();
    slots.push({ id: 'prev', n: 1, yr: state.year - 1, title: HUB_HOW.prev.title.slice(2), need: '필수', state: pb && !nd ? 'done' : 'todo', status: pb && !nd ? ok(pb.items.length + '줄') : '',
      acts: up('prev', pb ? '다시 올리기' : '파일 올리기', !pb || nd) + (nd ? '<span class="bad-text small">부서 칸이 없는 파일이에요. [현액일괄조회]에서 조회구분 <b>부서별</b>, <b>담당자</b> 체크로 다시 받아 주세요</span>' : pb && !seeded ? '<button class="btn small primary" data-prev="make">요구서에 넣기</button>' : '') });
    const hc = hubInfo.cat; const hh = hubInfo.heads || state.depts; const catOk = !!(hc && hc.s);
    slots.push({ id: 'cat', n: 2, yr: state.year, title: HUB_HOW.cat.title.slice(2), need: '권장', state: catOk ? 'done' : 'todo', status: catOk ? ok('세부항목 ' + hc.i + '개') : '',
      acts: up('cat', catOk ? '다시 올리기' : '파일 올리기', !catOk) });
    const ef = state.eduForm; const nUp = eduUploadRows().length;
    slots.push({ id: 'upload', n: 3, yr: state.year, title: HUB_HOW.upload.title.slice(2), need: '권장', state: ef ? 'done' : 'todo', status: ef ? ok('') : '',
      acts: up('upload', ef ? '다시 올리기' : '파일 올리기', !ef) + (ef ? '<button class="btn small primary" data-prev="edu-make"' + (nUp ? '' : ' disabled') + '>에듀파인에 올릴 파일 받기</button>' : '') });
    { const sf = state.statFiles || {}; const stB = !!(sf.basic || (isHigh() && state.school.ref2027 && +state.school.basicManual)); const stA = !!(sf.alloc || (SITE.auto && (state.allocs || []).length)); const both = stB && stA;
      slots.push({ id: 'stat', n: 4, yr: state.year, title: HUB_HOW.stat.title.slice(2), need: isHigh() ? '필수' : '권장', state: both ? 'done' : 'todo', status: both ? ok('기본운영비 · 통합교부 ' + (state.allocs || []).length + '개') : '',
        acts: up('stat', both ? '다시 올리기' : '파일 올리기', !both) + (stB && !stA ? ' <span class="muted small">[붙임3]도 올려 주세요</span>' : !stB && stA ? ' <span class="muted small">[붙임2]도 올려 주세요</span>' : '') }); }
    const hn = hh.filter((d) => d.name !== '세입'); const heads = hn.filter((d) => d.head).length; const allHead = hn.length > 0 && heads >= hn.length;
    slots.push({ id: 'duty', n: 5, yr: state.year, title: HUB_HOW.duty.title.slice(2), need: '필수', state: allHead ? 'done' : 'todo', status: hn.length ? (allHead ? '<span class="hub-ok">' + ICON.check + '다 적음</span> · ' : '<span class="small" style="color:var(--orange)">') + hn.length + '개 중 부서장 ' + heads + '명' + (allHead ? '' : '</span>') : '',
      acts: look('admin', allHead ? '부서와 부서장 고치기' : '부서와 부서장 적기') });
    el.innerHTML = slots.map(hubSlot).join('');
    // 사전 작업: 남은 칸 수(필수·권장만)를 편성 진행 탭에 숫자로, 다 끝나면 납작하게
    const left = slots.filter((o) => o.state === 'todo' && (o.need === '필수' || o.need === '권장')).length;
    const pw = $('#prework');
    if (pw) {
      pw.classList.toggle('all-done', !left);
      let fold = null; try { fold = localStorage.getItem('pw-fold'); } catch (er) { /* 무시 */ }
      const folded = fold == null ? !left : fold === '1';
      pw.classList.toggle('folded', folded);
      $('#pw-toggle').setAttribute('aria-expanded', String(!folded));
      $('#pw-sum').innerHTML = left ? '<b class="pw-left">' + left + '개 남았어요</b>' : '<span class="pw-ok">' + ICON.check + '다 올렸어요</span>';
    }
    const tb = document.querySelector('#tabs [data-tab="progress"]');
    if (tb) { let bd = tb.querySelector('.tab-count'); if (!bd) { bd = document.createElement('em'); bd.className = 'tab-count'; tb.querySelector('span').after(bd); } bd.textContent = left; bd.hidden = !left; bd.title = '사전 작업 ' + left + '개 남음'; }
    const nb = $('#req-nudge');
    if (nb) { nb.hidden = !!pb; nb.innerHTML = pb ? '' : '작년 예산 파일을 아직 안 올렸어요. <a href="#progress" data-tab-go="progress">사전 작업에서 올리기 ›</a>'; }
  }
  /** 여러 파일을 한꺼번에 받아 종류를 알아보고 알맞은 칸에 넣어요. 사업관리카드(현액) 한 파일로 작년 예산·재원·인건비를 함께 채워요 */
  async function hubDrop(files) {
    if (!needXLSX()) return;
    const out = []; const jobs = [];
    for (const file of files) {
      const name = file.name;
      if (/\.hwpx$/i.test(name)) { await hubSend('duty', file); out.push([name, '⑤ 업무분장표 후보로 보냈어요', 'ok']); continue; }
      let wb; try { wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); } catch (er) { out.push([name, '엑셀 파일을 읽지 못했어요', 'bad']); continue; }
      const ws = wb.Sheets[wb.SheetNames[0]];
      const head = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }).slice(0, 8).map((r) => r.join(' ')).join(' ').replace(/\s+/g, '');
      const has = (re) => re.test(head) || re.test(wb.SheetNames.join(' '));
      if (statKind(wb)) { const m = await loadStatFile(file); out.push([name, m ? '④ ' + m : '우리 학교 줄을 찾지 못했어요', m ? 'ok' : 'bad']); continue; }
      if (has(/세출예산서식|전년산출식/)) { const rows = XLSX.utils.sheet_to_json(wb.Sheets['세출예산서식'] || ws, { header: 1, defval: '' }); const hr = rows.find((x) => x.includes('부서명')) || []; eduFormTake(hr.map((x) => String(x).trim()), name); out.push([name, '③ 본예산업로드 서식에 넣었어요', 'ok']); }
      else if (has(/사업관리카드/)) jobs.push({ k: 'card', file, name });
      else if (has(/예산내역|세출예산명세서|세출예산서/)) jobs.push({ k: 'prev', file, name });
      else if (has(/세출사업코드|세부항목목록/)) { await hubSend('cat', file); out.push([name, '② 세부항목코드관리 목록에 넣었어요', 'ok']); }
      else out.push([name, '여기서 쓰는 파일이 아니에요', 'skip']);
    }
    jobs.sort((a, b) => (a.k === 'prev' ? 0 : 1) - (b.k === 'prev' ? 0 : 1)); // 산출식이 있는 예산내역을 먼저
    for (const j of jobs) {
      if (j.k === 'prev') { await loadPrevFile(j.file); out.push([j.name, '① 작년 예산에 넣었어요', 'ok']); }
      else { await loadCardAll(j.file); out.push([j.name, '① 사업관리카드에 넣었어요', 'ok']); }
    }
    const r = $('#hub-result'); r.hidden = !out.length;
    r.innerHTML = out.map(([n, m, c]) => '<li class="' + c + '"><b>' + esc(n) + '</b> ' + m + '</li>').join('');
    renderPrevCard();
  }
  async function loadPrevFile(f) {
    if (!needXLSX()) return;
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      state.prevBudget = PB.parse(XLSX, wb);
      // 전에 부서 칸 없는 파일로 만든 작년 줄(부서가 모두 빈 줄)은, 부서가 있는 새 파일이 오면 새로 만들어요. 부서가 하나라도 있는 줄이 있으면 손대지 않아요
      const oldPrev = state.expense.filter((e) => e.src === 'prev');
      if (oldPrev.length && oldPrev.every((e) => !String(e.dept || '').trim()) && (state.prevBudget.items || []).some((x) => String(x.dept || '').trim())) state.expense = state.expense.filter((e) => e.src !== 'prev');
      save(); // 여기까지 한 단계(되돌리기로 표 만들기만 취소할 수 있게)
      // 올리면 바로 올해 표를 채워요: 맞는 행은 전년도 칸을, 없는 항목은 작년 산출식으로 새 행을
      let filled = 0;
      state.expense.forEach((e) => { if (+e.prev || isLocked(e.dept)) return; const m = prevMatch(e); if (m) { e.prev = m.amount; filled++; } });
      hist.t = 0; hist.el = null;
      const made = makeFromPrev();
      save(); renderRequests(); renderExpense();
      // 온라인 요구서(같은 탭 안)에도 바로 넣어요: 부서별 창이 비어 있지 않게
      const fr = document.getElementById('req-frame');
      const online = fr && fr.src && !document.getElementById('req-online').hidden;
      if (online) { try { clearTimeout(saveTimer); writeNow(); fr.contentWindow.postMessage({ rq: 'seed', made }, location.origin); } catch (er) { /* 무시 */ } }
      if (!online) toast((state.prevBudget.type === 'card' ? '사업관리카드(' + state.prevBudget.kind + ')를' : state.prevBudget.type === 'detail' ? '예산내역(' + state.prevBudget.kind + ')을' : '작년 예산서를') + ' 읽어 세출 ' + made + '행을 만들었어요' + (filled ? ' · 전년도 ' + filled + '칸 채움' : '') + '. 작년 합계 ' + fmt(state.prevBudget.total) + '원', made || filled ? { label: '되돌리기', fn: undo } : null);
    } catch (err) { toast(err && err.message ? err.message : f.name + ' 파일을 읽지 못했어요.'); }
  }
  /** 작년 산출기초 한 줄 → { basis, reqF, amount }.  "○ 학습준비물 : 3,000원*300명 = 900,000원" */
  function parsePrevLine(line) {
    const t = String(line).replace(/^[\s○●◦▪■□\-·*]+/, '').trim();
    const m = t.match(/^(.*?)\s*[:：]\s*(.*?)(?:\s*=\s*([\d,]+)\s*원?)?\s*$/);
    const tail = t.match(/=\s*([\d,]+)\s*원?\s*$/);
    const amount = tail ? +tail[1].replace(/,/g, '') : null;
    if (!m) return { basis: t.replace(/\s*=\s*[\d,]+\s*원?\s*$/, ''), reqF: amount ? fmt(amount) + '원' : '', amount };
    let f = m[2].trim();
    const o = C.splitFormula(f);
    f = o && o.price != null ? C.joinFormula(o) : (C.evalFormula(f) != null ? f : (amount ? fmt(amount) + '원' : ''));
    return { basis: m[1].trim() || t, reqF: f, amount: amount != null ? amount : C.evalFormula(f) };
  }
  /** 작년 세출예산명세서로 올해 세출 표 만들기: 산출기초 한 줄 = 세출 한 행, 작년 산출식 그대로 → 바뀐 단가·수량만 고치면 돼요 */
  function makeFromPrev() {
    const miss = prevMissing(); let n = 0;
    miss.forEach((x) => {
      const base = { s: guideSub(x.s), item: x.item, cost: guideCost(x.cost), src: 'prev' };
      if (x.dept) base.dept = x.dept; // 예산내역에는 부서·사업담당자가 있어요
      if (x.owner) base.owner = x.owner;
      const lines = (x.basis || []).map(parsePrevLine).filter((l) => l.basis || l.reqF);
      if (!lines.length) { state.expense.push(newExp(Object.assign({}, base, { basis: x.item, reqF: fmt(x.amount) + '원', prev: x.amount }))); n++; return; }
      const known = lines.reduce((a, l) => a + (l.amount || 0), 0);
      lines.forEach((l, i) => {
        // 줄별 금액이 없으면 항목 금액을 첫 줄에 둬서 전년도 합계가 맞게
        const prev = known === x.amount ? (l.amount || 0) : (i === 0 ? x.amount : 0);
        state.expense.push(newExp(Object.assign({}, base, { basis: l.basis, reqF: l.reqF, prev }))); n++;
      });
    });
    return n;
  }
  function prevAction(act) {
    if (act === 'skip') { const L = prevMissing(); state.prevSkip = (state.prevSkip || []).concat(L.map(prevSkipKey)); save(); renderAll(); toast('작년에만 있는 항목 ' + L.length + '개 알림을 숨겼어요.', { label: '되돌리기', fn: () => { const ks = new Set(L.map(prevSkipKey)); state.prevSkip = (state.prevSkip || []).filter((k) => !ks.has(k)); save(); renderAll(); } }); return; }
    if (act === 'defer-off' || act === 'defer-on') { state.deferPurpose = act === 'defer-on'; save(); renderAll(); toast(state.deferPurpose ? '목적사업비 줄을 본예산 합계에서 뺐어요.' : '목적사업비 줄을 본예산에 넣고 세입 줄도 만들었어요.'); return; }
    if (act === 'basis-cur' || act === 'basis-orig') {
      const k = act.slice(6);
      PB.setBasis(state.prevBudget, k);
      // 작년 자료로 채운 전년도 칸도 새 기준으로 다시 맞춰요
      state.expense.forEach((e) => {
        if (isLocked(e.dept)) return;
        if (e.src === 'prev') {
          const x = state.prevBudget.items.find((y) => pbKey(y.s) === pbKey(e.s) && pbKey(y.item) === pbKey(e.item) && pbKey(y.cost) === pbKey(e.cost) && y.label === e.basis);
          if (x) { e.prev = x.amount; return; }
        }
        if (!(+e.prev)) return;
        const m = prevMatch(e); if (m) e.prev = m.amount;
      });
      save(); renderRequests(); renderExpense(); toast('작년 금액을 ' + state.prevBudget.kind + ' 기준으로 바꿨어요. 합계 ' + fmt(state.prevBudget.total) + '원');
      return;
    }
    if (act === 'fill') {
      let n = 0;
      state.expense.forEach((e) => { if (+e.prev || isLocked(e.dept)) return; const m = prevMatch(e); if (m) { e.prev = m.amount; n++; } });
      save(); renderRequests(); renderExpense(); toast('전년도 예산 ' + n + '칸을 채웠어요.');
    } else if (act === 'make') {
      const n = makeFromPrev();
      save(); renderRequests(); renderExpense(); toast('작년 산출식 그대로 줄 ' + n + '개를 만들었어요. 바뀐 단가·수량만 고치세요.', { label: '되돌리기', fn: undo });
    } else if (act === 'undo') {
      const before = state.expense.length;
      state.expense = state.expense.filter((e) => !(e.src === 'prev' && !String(e.reqF || '').trim()));
      save(); renderRequests(); renderExpense(); toast('산출식이 비어 있는 작년 행 ' + (before - state.expense.length) + '개를 지웠어요.');
    } else if (act === 'clear') {
      state.prevBudget = null; save(); renderRequests(); renderExpense(); toast('작년 자료를 지웠어요. 이미 채운 전년도 예산은 그대로 있어요.');
    }
  }

  function renderRequests() {
    if (window.ReqEmbed) window.ReqEmbed.show(state.year); // 온라인 요구서(같은 탭 안)
    renderPrevCard();
    const ds = deptStats();
    const active = ds.filter((d) => d.rows.length || d.revRows.length);
    const conf = active.filter((d) => d.status === 'confirmed').length;
    $('#req-summary').innerHTML =
      '<div class="stat"><b>' + conf + '<small>/' + active.length + '</small></b><span>' + W.state.confirmed + '</span></div>' +
      '<div class="stat"><b>' + fH(sum(ds, (d) => d.req)) + '</b><span>요구 금액 합계</span></div>' +
      '<div class="stat"><b>' + fH(sum(ds, (d) => d.rev)) + '</b><span>수입(세입) 요구</span></div>' +
      '<div class="stat"><b>' + fH(sum(ds, (d) => d.req) - sum(ds, (d) => d.prev)) + '</b><span>작년보다</span></div>' +
      '<div class="flow">' + STATUS.map((s, i) => '<span class="flow-step">' + (i + 1) + '. ' + s.label + '</span>').join('<i>' + ICON.chev + '</i>') + '</div>';
    const ordered = active.concat(ds.filter((d) => !active.includes(d)));
    const T = { req: 0, prev: 0 };
    $('#req-cards').innerHTML = '<div class="card"><table class="grid req-table"><thead><tr><th>부서</th><th>부서장</th><th class="num">줄 수</th><th class="num">요구액</th><th class="num">작년</th><th class="num">작년보다</th><th>상태</th><th>행정실 처리</th><th></th></tr></thead><tbody>' +
      ordered.map((d) => {
        const has = d.rows.length || d.revRows.length; T.req += d.req; T.prev += d.prev;
        const diff = d.req - d.prev;
        const admin = !has && d.status === 'draft' ? '' :
          (d.status === 'draft' ? '<button class="btn small primary" data-act="next" title="부서장이 확정한 요구서를 받았으면 눌러요">' + W.act.submit + '</button>' :
            d.status === 'submitted' ? '<button class="btn small ghost" data-act="back" title="작성 중으로 돌려요">' + W.act.back + '</button><button class="btn small primary" data-act="next" title="마감하면 이 부서 내용이 잠겨서 바뀌지 않아요">' + W.act.close + '</button>' :
              '<button class="btn small ghost" data-act="back" title="잠금을 풀고 다시 고칠 수 있게 해요">' + W.act.reopen + '</button>');
        return '<tr class="req-row s-' + d.status + '" data-dept="' + esc(d.name) + '"><td><b>' + (d.name ? esc(d.name) : '부서 미지정') + '</b>' + (d.status === 'confirmed' ? ' <span class="lock">' + ICON.lock + '</span>' : '') + '</td>' +
          '<td>' + (d.name ? esc(d.head || '') || '<span class="muted">미지정</span>' : '<span class="muted small">부서가 없는 줄</span>') + '</td>' +
          '<td class="num">' + d.rows.length + '</td><td class="num"><b>' + fmt(d.req) + '</b></td><td class="num">' + fmt(d.prev) + '</td>' +
          '<td class="num ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : '') + '">' + (diff > 0 ? '+' : '') + fmt(diff) + '</td>' +
          '<td><span class="pill">' + esc(d.statusLabel) + '</span>' + (d.info.by ? '<div class="muted small">' + esc(d.info.by) + ' · ' + esc(d.info.at) + '</div>' : '') + '</td>' +
          '<td class="td-act">' + admin + '</td>' +
          '<td class="td-act"><button class="btn small" data-act="view" title="이 부서가 요구한 항목을 한 줄씩 보고 고쳐요">상세보기 ›</button><button class="btn ghost small" data-act="form" title="이 부서 요구서만 엑셀 파일로 받아요">엑셀로 받기</button></td></tr>';
      }).join('') + '</tbody><tfoot><tr><td colspan="3">합계</td><td class="num"><b>' + fmt(T.req) + '</b></td><td class="num">' + fmt(T.prev) + '</td><td class="num">' + (T.req - T.prev > 0 ? '+' : '') + fmt(T.req - T.prev) + '</td><td colspan="3"></td></tr></tfoot></table></div>';
    $('#dept-table').innerHTML = state.depts.map((d) => '<div class="dept-row" data-id="' + d.id + '"><input data-k="name" value="' + esc(d.name) + '" placeholder="부서명"><input data-k="head" value="' + esc(d.head) + '" placeholder="부서장 이름"><button class="icon" data-act="del-dept" title="삭제">×</button></div>').join('');
    $('#dl-depts').innerHTML = state.depts.map((d) => '<option value="' + esc(d.name) + '">').join('');
  }
  function bindRequests() {
    bindPay();
    $('#data-hub').addEventListener('click', (e) => {
      const b = e.target.closest('[data-prev]');
      const pp = e.target.closest('[data-pop]'); if (pp) { openHubPop(pp.dataset.pop); return; }
      if (b && b.dataset.prev === 'edu-make') { makeEduUpload(); return; }
      if (b && b.dataset.prev === 'seed') { showTab('requests'); revSend({ rq: 'seed' }); return; }
      if (b) { prevAction(b.dataset.prev); return; }
      const h = e.target.closest('.hub-head'); if (!h) return; // 칸 제목 줄을 누르면 접고 펼쳐요
      const sl = h.closest('.hub-slot'); const id = sl.id.replace('hub-', ''); const shut = !sl.classList.contains('shut');
      if (shut) { hubOpen.delete(id); hubShut.add(id); } else { hubShut.delete(id); hubOpen.add(id); }
      sl.classList.toggle('shut', shut); h.setAttribute('aria-expanded', String(!shut));
    });
    $('#hp-close').addEventListener('click', closeHubPop);
    $('#hub-pop').addEventListener('click', (e) => { if (e.target.id === 'hub-pop') closeHubPop(); if (e.target.id === 'hp-route' && popFile) { const f = popFile; closeHubPop(); hubDrop([f]); } });
    $('#hp-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) popTake(f); });
    const hd = $('#hp-drop');
    ['dragenter', 'dragover'].forEach((k) => hd.addEventListener(k, (e) => { e.preventDefault(); hd.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((k) => hd.addEventListener(k, (e) => { e.preventDefault(); hd.classList.remove('over'); }));
    hd.addEventListener('drop', (e) => { const f = (e.dataTransfer.files || [])[0]; if (f) popTake(f); });
    // 안내 사진을 누르면 화면 가득 크게(다시 누르거나 Esc로 닫기)
    const zoom = document.createElement('div'); zoom.id = 'img-zoom'; zoom.hidden = true; zoom.setAttribute('role', 'dialog'); zoom.setAttribute('aria-label', '사진 크게 보기'); document.body.appendChild(zoom);
    const zoomClose = () => { zoom.hidden = true; zoom.innerHTML = ''; };
    zoom.addEventListener('click', zoomClose);
    $('#hp-shot').addEventListener('click', (e) => { const im = e.target.closest('img'); if (!im) return; zoom.innerHTML = '<img src="' + im.getAttribute('src') + '" alt="' + esc(im.alt) + '"><span class="iz-hint">누르면 닫혀요</span>'; zoom.hidden = false; });
    document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!zoom.hidden) { zoomClose(); return; } if (!$('#hub-pop').hidden) closeHubPop(); });
    $('#pw-toggle').addEventListener('click', () => { const f = !$('#prework').classList.contains('folded'); try { localStorage.setItem('pw-fold', f ? '1' : '0'); } catch (er) { /* 무시 */ } $('#prework').classList.toggle('folded', f); $('#pw-toggle').setAttribute('aria-expanded', String(!f)); });
    $('#data-hub').addEventListener('change', (e) => { if (e.target.id === 'file-prev' && e.target.files[0]) { loadPrevFile(e.target.files[0]); e.target.value = ''; } if (e.target.id === 'file-fund' && e.target.files[0]) { loadFundFile(e.target.files[0]); e.target.value = ''; }
      const f1 = e.target.files && e.target.files[0]; if (!f1) return;
      if (e.target.id === 'file-cat') hubSend('cat', f1);
      if (e.target.id === 'file-duty') hubSend('duty', f1);
      if (e.target.id === 'file-spend') loadAvailFile('prev', f1).then(() => renderPrevCard());
      if (e.target.id === 'file-pay') Promise.resolve(loadPayFile(f1)).then(() => renderPrevCard());
      if (/^file-(cat|duty|spend|pay)$/.test(e.target.id)) e.target.value = '';
    });
    $('#req-cards').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const name = b.closest('[data-dept]').dataset.dept;
      const d = deptStats().find((x) => x.name === name);
      const i = STATUS.findIndex((s) => s.k === statusOf(name));
      if (b.dataset.act === 'form') { exportRequestForm(name); return; }
      if (b.dataset.act === 'view') { openRows(name ? { dept: name } : {}); return; }
      const ni = b.dataset.act === 'confirm' ? STATUS.length - 1 : b.dataset.act === 'next' ? i + 1 : i - 1;
      if (!d || !setDeptStatus(name, ni)) return;
      save(); renderRequests();
      toast(name + ': ' + STATUS[ni].label + (STATUS[ni].k === 'confirmed' ? ' · 이 부서 요구 내역은 이제 잠겨요.' : ''));
    });
    $('#dept-table').addEventListener('change', (e) => {
      const row = e.target.closest('.dept-row'); if (!row) return;
      const d = state.depts.find((x) => x.id === row.dataset.id); const k = e.target.dataset.k;
      if (k === 'name') {
        const old = d.name; const nn = e.target.value.trim();
        if (!nn) { e.target.value = old; return; }
        state.expense.forEach((x) => { if (x.dept === old) x.dept = nn; }); state.revenue.forEach((x) => { if (x.dept === old) x.dept = nn; });
        if (state.reqStatus[old]) { state.reqStatus[nn] = state.reqStatus[old]; delete state.reqStatus[old]; }
        d.name = nn;
      } else d[k] = e.target.value;
      save(); renderRequests();
    });
    $('#dept-table').addEventListener('click', (e) => {
      if (e.target.dataset.act !== 'del-dept') return;
      const id = e.target.closest('.dept-row').dataset.id; const idx = state.depts.findIndex((x) => x.id === id);
      const [rm] = state.depts.splice(idx, 1); save(); renderRequests();
      toast('"' + rm.name + '" 부서 삭제', { label: '되돌리기', fn: () => { state.depts.splice(idx, 0, rm); save(); renderRequests(); } });
    });
    $('#btn-add-dept').onclick = () => { state.depts.push({ id: uid(), name: '새 부서', head: '' }); save(); renderRequests(); };
  }

  /* ================= ③ 기본운영비 ================= */
  function renderBasicOp() {
    const r = boResult(); const k = guide.basicOp.middle; const g = guide.basicOp; const s = state.school;
    // 우리 학교의 교육청 현황표 값(직접 입력한 학교는 없음 → 비교 칸을 비워 둬요)
    const ref = (s.ref2027 && guide.year === 2027 ? s.ref2027 : null) || window.SCHOOL_DEFAULT['ref' + guide.year] || window.SCHOOL_DEFAULT.ref2026 || { parts: {} };
    const row = (label, formula, v, refv) => '<tr><td>' + label + '</td><td class="muted small">' + formula + '</td><td class="num">' + fmt(v) + '</td><td class="num muted">' + (refv != null ? fmt(refv) : '') + '</td></tr>';
    const jf = janFeb(r);
    $('#bo-hero').innerHTML = '<div class="stat big"><b>' + fH(r.transfer) + '</b><span>학교회계 전출액</span></div><div class="stat"><b>' + fH(r.transfer - jf) + '</b><span>3~12월분</span></div><div class="stat"><b>' + fH(jf) + '</b><span>다음해 1~2월분</span></div><div class="stat"><b>' + fH(r.allocTotal) + '</b><span>' + AS + ' ' + state.allocs.filter((a) => +a.amount).length + '개</span></div>';
    $('#bo-match').innerHTML = ref.transfer == null ? '<span class="muted small">교육청 현황표 값이 없어 계산값만 보여 줘요.</span>' : (r.transfer === ref.transfer ? '<div class="match">' + ICON.check + '교육청 ' + guide.year + ' 현황표와 같아요</div>' : guide.year < 2027 ? '' : '<button class="btn small" id="btn-bo-default">교육청 ' + guide.year + ' 현황 값 불러오기</button>');
    const pend = (k) => (g.pending && g.pending[k] ? ' <span class="pill warn" title="' + esc(g.pending[k]) + '">교부계획 확인</span>' : '');
    if (r.manual) {
      // 고등학교: 교육청 현황표의 학교기본운영비 소계를 그대로 써요(중학교 산식을 쓰지 않음)
      const rp = ref.parts || {}; const sub = (label, k) => (rp[k] ? row('<span class="muted">· ' + label + '</span>', '교육청 현황표', null, rp[k]) : '');
      $('#basicop-calc').innerHTML = '<table class="grid"><thead><tr><th>구분</th><th>산식</th><th>쓰는 값</th><th>교육청 ' + guide.year + '</th></tr></thead><tbody>' +
        sub('교당경비', 'perSchool') + sub('급당경비', 'perClass') + sub('학생당경비', 'perStudent') + sub('보정지수', 'yearly') + sub('학급교육활동비', 'classActivity') + sub('건물유지비', 'building') + sub('학교운영지원비', 'support') + sub('공공요금 등 추가 지원', 'utility') + sub('학교회계직 인건비', 'wage') +
        '<tr class="sub"><td colspan="2">기본운영비 소계 <span class="muted small">(설정 입력값)</span></td><td class="num">' + fmt(r.subtotal) + '</td><td class="num muted">' + (ref.basicSubtotal != null ? fmt(ref.basicSubtotal) : '') + '</td></tr>' +
        row(AN, state.allocs.filter((a) => +a.amount).length + '개 사업 합계', r.allocTotal, ref.allocTotal) +
        row('(공제) 학교안전공제회비', '설정 입력값', -r.safety, ref.safety != null ? -ref.safety : null) +
        '<tr class="total"><td colspan="2">학교회계 전출액</td><td class="num">' + fmt(r.transfer) + '</td><td class="num muted">' + (ref.transfer != null ? fmt(ref.transfer) : '') + '</td></tr></tbody></table>' +
        (r.subtotal ? '' : '<p class="note">편성 진행 › 사전 작업 ④에 교육청 현황표를 올려 주세요.</p>');
    } else
    $('#basicop-calc').innerHTML = '<table class="grid"><thead><tr><th>구분</th><th>산식</th><th>계산값</th><th>' + '교육청 ' + guide.year + '</th></tr></thead><tbody>' +
      row('교당경비', fmt(k.perSchool) + '원', r.parts.perSchool, ref.parts.perSchool) +
      row('급당경비', fmt(k.perClass) + '원 × ' + s.classes + '학급', r.parts.perClass, ref.parts.perClass) +
      row('학생당경비' + pend('perStudent'), fmt(k.perStudent) + '원 × ' + s.students + '명', r.parts.perStudent, ref.parts.perStudent) +
      row('연차별 보정', '20 × ' + s.priceFactor + ' × ' + k.regConst + ' × (' + s.classes + ' + ' + r.perClassStudents.toFixed(2) + ') × 1,000', r.parts.yearly, ref.parts.yearly) +
      row('학급교육활동비', fmt(g.classActivity) + '원 × ' + s.classes + '학급', r.parts.classActivity, ref.parts.classActivity) +
      row('건물유지비', fmt(g.buildingUnit) + '원 × ' + fmt(s.area) + '㎡', r.parts.building, ref.parts.building) +
      (r.parts.utility || ref.parts.utility ? row(g.utilityLabel || '공공요금 등 추가 지원', '설정 입력값(교육청 현황표)', r.parts.utility, ref.parts.utility) : '') +
      row('학교회계직 인건비', '설정 입력값', r.parts.wage, ref.parts.wage) +
      '<tr class="sub"><td colspan="2">기본운영비 소계</td><td class="num">' + fmt(r.subtotal) + '</td><td class="num muted">' + fmt(ref.basicSubtotal) + '</td></tr>' +
      row(AN, state.allocs.filter((a) => +a.amount).length + '개 사업 합계', r.allocTotal, ref.allocTotal) +
      row('(공제) 학교안전공제회비', '설정 입력값', -r.safety, -ref.safety) +
      '<tr class="total"><td colspan="2">학교회계 전출액</td><td class="num">' + fmt(r.transfer) + '</td><td class="num muted">' + fmt(ref.transfer) + '</td></tr>' +
      '</tbody></table><p class="note">천원 미만 올림. 1~2월분 = (기본운영비 소계 − 공제) × 2/12. 자체수입이 반영되지 않은 금액이므로 실제 교부액은 교부계획으로 확인하세요.' +
      (guide.year >= 2027 ? ' <b>2027 지침:</b> 중학교 학생당경비 ' + fmt(k.perStudent) + '원, 건물유지비 ㎡당 ' + fmt(g.buildingUnit) + '원, 물가 보정계수 ' + g.priceFactor + '. 학교 규모는 중기학생배치계획(본예산) 기준이고, 도의회 확정 후 다시 안내되면 그 값으로 바꾸세요. 학교안전공제회비는 1회 추경 때 실제 납부액으로 바로잡아요.' : '') + '</p>';
    const linked = allocLinkedSums();
    $('#alloc-table').innerHTML = '<thead><tr><th>사업명</th><th>교육청 부서</th><th class="num">금액</th><th class="num">세출 연결</th><th></th></tr></thead><tbody>' +
      state.allocs.map((a) => '<tr data-id="' + a.id + '"><td><input class="plain" data-k="name" value="' + esc(a.name) + '"></td><td><input class="plain w8" data-k="dept" value="' + esc(a.dept) + '"></td>' +
        '<td><input class="plain num w9" data-k="amount" value="' + fmt(a.amount) + '"></td><td class="num small">' + (linked[a.name] ? fmt(linked[a.name]) : '<span class="muted">미연결</span>') + '</td>' +
        '<td><button class="icon" data-act="del" title="삭제">×</button></td></tr>').join('') +
      '</tbody><tfoot><tr><td colspan="2">합계</td><td class="num">' + fmt(sum(state.allocs, (a) => +a.amount)) + '</td><td colspan="2"></td></tr></tfoot>';
  }
  function bindBasicOp() {
    $('#alloc-table').addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const a = state.allocs.find((x) => x.id === tr.dataset.id); const k = e.target.dataset.k;
      if (k === 'amount') a.amount = +e.target.value.replace(/[^\d]/g, '') || 0;
      else { if (k === 'name') state.expense.forEach((x) => { if (x.alloc === a.name) x.alloc = e.target.value; }); a[k] = e.target.value; }
      save(); renderBasicOp();
    });
    $('#alloc-table').addEventListener('click', (e) => {
      if (e.target.dataset.act !== 'del') return;
      const id = e.target.closest('tr').dataset.id; const idx = state.allocs.findIndex((x) => x.id === id);
      const [removed] = state.allocs.splice(idx, 1); save(); renderBasicOp();
      toast('"' + removed.name + '" 삭제', { label: '되돌리기', fn: () => { state.allocs.splice(idx, 0, removed); save(); renderBasicOp(); } });
    });
    $('#btn-add-alloc').onclick = () => { state.allocs.push({ id: uid(), name: '새 사업', amount: 0, dept: '' }); save(); renderBasicOp(); };
    $('#btn-bo-to-rev').onclick = () => { reflectBasicOp(); renderRevenue(); };
    $('#bo-match').addEventListener('click', (e) => {
      if (e.target.id !== 'btn-bo-default') return;
      const before = { school: Object.assign({}, state.school), allocs: state.allocs.slice() };
      const linked = state.expense.some((x) => x.alloc);
      if (linked && guide.year === 2027) {
        // 세출에 연결된 사업이 있으면: 무엇이 바뀌는지 먼저 보여 주고, 세입 줄까지 한 번에
        const list = window.SCHOOL_DEFAULT.allocs; const { ch, gone } = allocDiff(list);
        statAsk('교육청 ' + guide.year + ' 현황표', ch, gone, (drop) => {
          const undo = withBasicRev(() => { applyDefault2027(state, false); applyAllocs(list, drop); });
          save(); renderBasicOp(); renderRevenue(); toast('교육청 ' + guide.year + ' 현황표대로 바꿨어요.', { label: '되돌리기', fn: undo });
        });
        return;
      }
      applyDefault2027(state, false);
      if (!linked) applyDefault2027(state, true);
      save(); renderBasicOp();
      toast('교육청 ' + guide.year + ' 현황 값을 넣었어요' + (linked ? ' (세출에 연결된 사업이 있어 ' + AS + ' 목록은 그대로 두었어요)' : '') + '.', { label: '되돌리기', fn: () => { state.school = before.school; state.allocs = before.allocs; save(); renderBasicOp(); } });
    });
  }
  function reflectBasicOp(id) {
    const r = boResult();
    let row = state.revenue.find((x) => x.src === 'basicop' && (!id || x.id === id));
    if (!row) { row = { id: uid(), code: 'A310202', basis: '', formula: '', prev: 0, dept: '행정실', src: 'basicop' }; state.revenue.unshift(row); }
    row.code = 'A310202';
    const due = corpDue(); Object.assign(row, basicOpRevText(r, due)); row.due = due;
    save();
    toast('운영비재정결함보조금 ' + fmt(r.transfer - due) + '원을 세입에 반영했어요.' + (due ? ' (법인법정부담금 ' + fmt(due) + '원을 뺀 금액)' : ''));
  }

  /* ================= ④ 세입 ================= */
  function revOptions(sel, tab) {
    let html = '<option value="">원가통계비목 선택</option>'; let cur = null;
    const list = tab ? guide.revenue.filter((r) => r.code === sel || codeTab(r.code) === tab) : guide.revenue;
    (list.length > 1 || !tab ? list : guide.revenue).forEach((r) => {
      if (r.gwan !== cur) { if (cur !== null) html += '</optgroup>'; html += '<optgroup label="' + esc(r.jang.replace(/^\w+\s*/, '') + ' › ' + r.gwan.replace(/^\w+\s*/, '')) + '">'; cur = r.gwan; }
      html += '<option value="' + r.code + '"' + (r.code === sel ? ' selected' : '') + '>' + esc(r.name) + '</option>';
    });
    return html + '</optgroup>';
  }
  /* 에듀파인 세입예산관리 화면과 같은 탭. 줄에 tab이 있으면 그대로, 없으면 과목 코드로 가려요. */
  const REV_TABS = ['교특전입금', '수익자부담금', '보조금및지원금', '일반', '법인/타학교전입금', '발전기금전입금', '기금전입금'];
  let revTab = '';
  const codeTab = (c) => { c = String(c || ''); if (/^A31/.test(c)) return '교특전입금'; if (/^B12/.test(c)) return '수익자부담금'; if (/^A1|^A2|^A43/.test(c)) return '보조금및지원금'; if (/^A4102|^A4202|^A4203/.test(c)) return '법인/타학교전입금'; if (/^A4201/.test(c)) return '발전기금전입금'; if (/^A32/.test(c)) return '기금전입금'; return '일반'; };
  const revTabOf = (r) => (REV_TABS.indexOf(r.tab) >= 0 ? r.tab : codeTab(r.code));
  const revName = (r) => { const m = revByCode[r.code]; return m ? m.name : (r.name || ''); };
  /** 에듀파인 산출식 칸에 그대로 붙일 글자 (× 대신 *, 끝에 =) */
  /** 수익자부담 세입 산출식을 세출 줄 산출식으로: 수량·횟수가 같으면 단가를 더해 한 식으로(예: 1인 210,000원×120명), 아니면 줄마다 더한 식 */
  function feeFormula(src, total) {
    const parts = src.map((e) => ({ p: +e.price, q: +e.qty || 1, qu: e.qtyU || '', c: +e.cnt || 1, cu: e.cntU || '' }));
    const ok = parts.length && parts.every((x) => x.p > 0);
    const one = (x, p) => fmt(p) + '원' + (x.q !== 1 || (x.qu && x.qu !== '식') ? '×' + fmt(x.q) + x.qu : '') + (x.c !== 1 ? '×' + fmt(x.c) + x.cu : '');
    if (ok) {
      const a = parts[0]; const same = parts.every((x) => x.q === a.q && x.qu === a.qu && x.c === a.c && x.cu === a.cu);
      const f = same && (a.q !== 1 || a.c !== 1) ? one(a, parts.reduce((t, x) => t + x.p, 0)) : parts.length <= 6 ? parts.map((x) => one(x, x.p)).join('+') : '';
      if (f && evalFormula(f) === total) return f;
    }
    return fmt(total) + '원×1식';
  }
  const eduF = (r) => { const f = String(r.formula || '').replace(/\s/g, '').replace(/[×xX]/g, '*').replace(/=+$/, ''); return f ? f + '=' : ''; };
  const revFixed = (r) => r.src === 'fund';
  /** 요구서(온라인)에 저장되는 세입 줄을 고치기: 세입 탭에서 고친 값을 그대로 보내요(자료는 한 곳에만) */
  function revSend(msg) {
    const fr = document.getElementById('req-frame');
    if (window.ReqEmbed && fr && fr.dataset.ready !== '1') { try { window.ReqEmbed.show(state.year); } catch (er) { /* 무시 */ } }
    const send = () => { try { fr.contentWindow.postMessage(msg, location.origin); } catch (er) { /* 무시 */ } };
    if (!fr) { toast('온라인 요구서에 연결되지 않아 저장하지 못했어요.'); return; }
    if (fr.dataset.ready === '1') send(); else { let n = 0; const t = setInterval(() => { if (fr.dataset.ready === '1' || ++n > 60) { clearInterval(t); if (fr.dataset.ready === '1') send(); else toast('온라인 요구서가 아직 열리지 않아 저장하지 못했어요. 잠시 뒤 다시 해 주세요.'); } }, 250); }
  }
  function paintRevSum() {
    const rt = revTotal(); const et = expTotal(); const d = rt - et;
    // 조정대상 숫자는 아래 계산식 끝 칸에 한 번만
    const eq = rt || et ? adjEq() : '';
    $('#rev-sum').innerHTML = '<div><span>세입예산</span><b>' + fH(rt) + '</b></div><i class="rs-op">−</i><div><span>세출예산</span><b>' + fH(et) + '</b></div>' +
      (eq ? '<i class="rs-op">=</i><div class="rs-go"><span>조정대상 ↓</span></div>' + eq : '<i class="rs-op">=</i><div class="' + (d ? 'off' : 'ok') + '"><span>조정대상</span><b>' + fH(d) + '</b></div>');
    $$('#rev-tabs button').forEach((b) => { const rows = state.revenue.filter((r) => revTabOf(r) === b.dataset.rt); const e = $('em', b); if (e) e.textContent = rows.length ? fE(sum(rows, revAmount)) : ''; });
    const tt = $('#rev-total'); if (tt) tt.textContent = fmt(sum(state.revenue.filter((r) => revTabOf(r) === revTab), revAmount));
  }
  /** 목적사업비로 빠진 세출 줄 가운데 학부모가 내는 돈인 줄을 골라 수익자부담으로(세입 자동 줄이 그 합계로 생겨요) */
  function openFeeLine() {
    const cand = state.expense.filter((e) => e.fund === '목적사업비' || lineFund(e));
    const opts = guide.revenue.filter((x) => /^B12/.test(x.code));
    const dlg = document.createElement('dialog'); dlg.className = 'fee-line-dlg';
    dlg.innerHTML = '<form method="dialog"><h3>세출 줄을 수익자부담으로</h3><p class="muted small">목적사업비(추경 예정)로 빠진 줄 가운데 학부모가 내는 돈인 줄을 골라요. 세입에 그 합계로 자동 줄이 생겨요.</p>' +
      '<label class="small">세입 과목 <select data-fl-code>' + opts.map((x) => '<option value="' + x.code + '"' + (x.code === 'B120201' ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>' +
      '<div class="fl-list">' + (cand.length ? cand.map((e) => '<label class="fl-it"><input type="checkbox" data-fl="' + esc(lineKey(e)) + '"' + (lineFund(e) ? ' checked' : '') + '><span>' + esc([e.dept, e.s, e.item].filter(Boolean).join(' › ')) + ' · <b>' + esc(e.basis || '') + '</b></span><span class="num">' + fmt(expReqRaw(e)) + '</span>' + (lineFund(e) ? '<small class="muted">' + esc(lineFund(e).replace(/^수익자부담:/, '')) + '</small>' : '') + '</label>').join('') : '<p class="muted">목적사업비 줄이 없어요.</p>') + '</div>' +
      '<div class="actions"><button class="btn primary" value="ok">적용</button><button class="btn ghost" value="">닫기</button></div></form>';
    document.body.appendChild(dlg); dlg.showModal();
    dlg.addEventListener('close', () => {
      if (dlg.returnValue === 'ok') {
        const code = dlg.querySelector('[data-fl-code]').value; const f = '수익자부담:' + revNameOf(code);
        state.fundLine = state.fundLine || {}; let n = 0;
        dlg.querySelectorAll('[data-fl]').forEach((c) => {
          const k = c.dataset.fl; const e = state.expense.find((x) => lineKey(x) === k); if (!e) return;
          if (c.checked && state.fundLine[k] !== f && !(state.fundLine[k] && !c.defaultChecked)) { if (!state.fundLine[k]) { state.fundLine[k] = f; e.fund = f; n++; } }
          else if (!c.checked && state.fundLine[k]) { delete state.fundLine[k]; e.fund = '목적사업비'; e.fund = settleFundOf(e); n++; }
        });
        if (n) { save(); renderAll(); toast('세출 ' + n + '줄의 재원을 바꿨어요. 세입 자동 줄이 따라 바뀌어요.'); }
      }
      dlg.remove();
    });
  }
  function renderRevenue() {
    // 운영비재정결함보조금(기본운영비) 줄이 없으면 계산값으로 한 번 넣어요(어느 학교든, 인건비 줄이 먼저 있어도). 사람이 지운 뒤에는 다시 안 넣어요
    if (!state.revSeedAuto && !state.revenue.some((x) => x.src === 'basicop') && boResult().transfer > 0) { state.revSeedAuto = 1; reflectBasicOp(); }
    renderBasicOp();
    const bo = boResult(); const synced = state.revenue.some((r) => r.src === 'basicop');
    $('#bo-fold-sum').innerHTML = '전출액 <b>' + fmt(bo.transfer) + '</b>원 · ' + (synced ? '세입에 반영됨' : '<span class="bad-text">아직 세입에 없음</span>') + ($('#btn-bo-default') && guide.year === 2027 ? ' · <span class="bad-text">교육청 현황표와 달라요</span>' : '');
    const ae = document.activeElement; const keep = ae && ae.closest && ae.closest('#rev-table tr[data-id]') ? { id: ae.closest('tr').dataset.id, k: ae.dataset.k, a: ae.selectionStart, b: ae.selectionEnd } : null;
    if (keep) setTimeout(() => { const el = $('#rev-table tr[data-id="' + keep.id + '"] [data-k="' + keep.k + '"]'); if (el && document.activeElement !== el) { el.focus(); try { el.setSelectionRange(keep.a, keep.b); } catch (er) { /* select 등 */ } } }, 0);
    if (autoFeeUse()) save();
    if (!revTab) revTab = REV_TABS.find((t) => state.revenue.some((r) => revTabOf(r) === t)) || REV_TABS[0];
    $('#rev-tabs').innerHTML = REV_TABS.map((t) => '<button data-rt="' + t + '"' + (t === revTab ? ' class="on"' : '') + '>' + t + '<em></em></button>').join('');
    const rows = state.revenue.filter((r) => revTabOf(r) === revTab);
    $('#rev-list-title').textContent = revTab + '예산 목록';
    $('#btn-fee-line').hidden = revTab !== '수익자부담금';
    $('#rev-table').innerHTML = '<colgroup>' + ['48px', '22%', '', '24%', '15%', '64px'].map((w) => '<col' + (w ? ' style="width:' + w + '"' : '') + '>').join('') + '</colgroup>' +
      '<thead><tr><th>순번</th><th>원가통계비목</th><th>산출내역</th><th>산출식</th><th class="num">요구액</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map((r, i) => revRowHtml(r, i)).join('') : '<tr><td colspan="6" class="empty">이 탭에는 아직 세입이 없어요.' + (!state.revenue.length ? ' <button class="btn small primary" id="btn-rev-seed">기본운영비 계산값으로 시작하기</button>' : '') + '</td></tr>') +
      '</tbody><tfoot><tr><td colspan="4">' + esc(revTab) + ' 합계</td><td class="num" id="rev-total"></td><td></td></tr></tfoot>';
    const seed = $('#btn-rev-seed'); if (seed) seed.onclick = () => { reflectBasicOp(); revTab = '교특전입금'; renderRevenue(); };
    paintRevSum();
    try { renderUseSum(); } catch (e) { /* 표만 안 보여요 */ }
  }
  /* 수익자부담 세입 ↔ 세출 세부항목 금액 연결(사용자 12-15): 급식재료구입비처럼 한 줄에 학부모 돈과 교육청·학교 돈이 섞인 세부항목에
   * 세입 줄을 붙여 "세출 얼마 중 수익자부담 얼마"를 보여 줘요. 세출 재원·합계는 바꾸지 않아요. state.feeUse = { 세입 줄 열쇠: 세출 fundKey } */
  const useKey = (r) => r.onlineId || r.id;
  const feeLike = (r) => /^B12|^A4202/.test(r.code || '') && r.src !== 'fund';
  function expItems() {
    const m = new Map();
    state.expense.forEach((e) => { if (!e.s && !e.item) return; const k = fundKey(e.s, e.item); const g = m.get(k) || { k, s: e.s || '', item: e.item || '', sum: 0 }; g.sum += expReqRaw(e); m.set(k, g); });
    return m;
  }
  /** 이름으로 고르는 후보: 급식비·급식 전입금 → 급식재료구입비, 기숙사비 → 기숙사운영비, 방과후 → 교과프로그램 */
  const USE_HINTS = [[/급식/, /급식재료|식품비/], [/기숙사/, /기숙사운영비/], [/방과후/, /교과프로그램|방과후/], [/수학여행|수련|소풍|현장/, /수학여행|수련|현장/], [/졸업앨범/, /졸업앨범/], [/해외|탐방/, /해외|탐방/]];
  function useGuess(r, items) {
    const t = (revName(r) || '') + ' ' + (r.basis || '');
    const h = USE_HINTS.find(([a]) => a.test(t)); if (!h) return '';
    const hit = [...items.values()].filter((g) => h[1].test(g.item)).sort((a, b) => b.sum - a.sum)[0];
    return hit ? hit.k : '';
  }
  function useHtml(r) {
    if (!feeLike(r)) return '';
    const items = expItems(); const cur = (state.feeUse || {})[useKey(r)] || '';
    const g = items.get(cur);
    const linked = cur ? state.revenue.filter((x) => feeLike(x) && (state.feeUse || {})[useKey(x)] === cur) : [];
    const used = linked.reduce((a, x) => a + revAmount(x), 0);
    const list = [...items.values()].sort((a, b) => (a.s + a.item).localeCompare(b.s + b.item, 'ko'));
    return '<div class="rev-use"><label>쓰는 세출 <select data-k="use"><option value="">고르기</option>' + list.map((x) => '<option value="' + esc(x.k) + '"' + (x.k === cur ? ' selected' : '') + '>' + esc(x.s + ' › ' + x.item) + '</option>').join('') + '</select></label>' +
      (g ? '<small class="' + (used > g.sum ? 'bad-text' : 'muted') + '">세출 ' + fmt(g.sum) + '원 중 수익자부담 ' + fmt(used) + '원' + (used > g.sum ? ' · 세출보다 많아요' : ' · 나머지 ' + fmt(g.sum - used) + '원') + '</small>' : cur ? '<small class="bad-text">그 세출 세부항목이 없어요</small>' : '') + '</div>';
  }
  /** 저절로 채우는 학교만: 연결이 비어 있는 수익자부담 세입 줄에 이름으로 후보를 붙여요(사람이 고른 건 그대로) */
  function autoFeeUse() {
    if (!SITE.auto) return false;
    const items = expItems(); let n = 0; state.feeUse = state.feeUse || {};
    state.revenue.forEach((r) => { if (!feeLike(r) || state.feeUse[useKey(r)] != null) return; const k = useGuess(r, items); if (k) { state.feeUse[useKey(r)] = k; n++; } });
    return n > 0;
  }
  function renderUseSum() {
    let box = $('#rev-use-sum'); if (!box) { $('#rev-table').closest('.table-wrap').insertAdjacentHTML('afterend', '<div id="rev-use-sum" class="rev-use-sum"></div>'); box = $('#rev-use-sum'); }
    const fu = state.feeUse || {}; const items = expItems(); const by = {};
    state.revenue.forEach((r) => { const k = feeLike(r) && fu[useKey(r)]; if (k) (by[k] = by[k] || []).push(r); });
    const ks = Object.keys(by);
    if (revTab !== '수익자부담금' || !ks.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<h4>수익자부담이 섞인 세출</h4><table class="grid"><thead><tr><th>세출 세부항목</th><th class="num">세출</th><th>연결한 세입</th><th class="num">수익자부담</th><th class="num">나머지(교육청·학교)</th></tr></thead><tbody>' +
      ks.map((k) => { const g = items.get(k) || { s: '', item: k, sum: 0 }; const u = by[k].reduce((a, r) => a + revAmount(r), 0);
        return '<tr><td>' + esc(g.s + ' › ' + g.item) + '</td><td class="num">' + fmt(g.sum) + '</td><td>' + by[k].map((r) => esc(r.basis || revName(r))).join(', ') + '</td><td class="num">' + fmt(u) + '</td><td class="num' + (u > g.sum ? ' bad-text' : '') + '">' + fmt(g.sum - u) + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  function revRowHtml(r, i) {
    const amt = revAmount(r); const bad = r.formula && evalFormula(r.formula) == null;
    const lock = r.dept && isLocked(r.dept); const fixed = revFixed(r);
    const boT = r.src === 'basicop' ? boResult().transfer - corpDue() : null;
    const stale = boT != null && amt !== boT ? '<div class="stale">기본운영비 계산값 ' + fmt(boT) + '원과 달라요 <button class="link" data-act="rebo">다시 반영</button></div>' : '';
    const tag = r.src === 'fund' ? '<span class="tag auto" title="세출 줄의 재원을 보고 저절로 맞춰요">자동</span>' : r.src === 'basicop' ? '<span class="tag auto" title="학교기본운영비 계산값이에요">계산</span>' : '';
    // 수익자부담 자동 줄: 어느 세출 줄에서 온 금액인지 보여 줘요
    const feeSrc = r.src === 'fund' && /^수익자부담:/.test(r.fundKey || '') ? state.expense.filter((e) => e.fund === r.fundKey && (r.fundItem == null || (e.item || '') === r.fundItem)) : [];
    const feeFrom = feeSrc.length ? '<div class="rev-from" title="' + esc(feeSrc.map((e) => (e.dept || '') + ' › ' + (e.s || '') + ' › ' + (e.item || '') + ' · ' + (e.basis || '') + ' ' + fmt(expCur(e)) + '원').join('\n')) + '">세출 ' + feeSrc.length + '줄에서: ' + esc([...new Set(feeSrc.map((e) => (e.dept || '') + ' › ' + (e.item || '')))].join(', ')) + '</div>' : '';
    const cp = (k, t) => (t ? '<button class="rev-cp" data-cp="' + k + '" title="에듀파인에 붙일 수 있게 복사해요">복사</button>' : '');
    const prev = +r.prev ? '<div class="amt2">작년 ' + fmt(r.prev) + ' ' + diffHtml(amt - (+r.prev || 0)) + '</div>' : '';
    if (feeSrc.length) {
      // 수익자부담 자동 줄: 과목·산출내역은 여기서 고치고, 산출식은 세출 줄이 하나면 여기서 고쳐도 요구서가 같이 바뀌어요
      const one = feeSrc.length === 1 && feeSrc[0].onlineId ? feeSrc[0] : null;
      const f1 = one && evalFormula(one.reqF) === amt ? String(one.reqF || '') : '';
      const opts = guide.revenue.filter((x) => /^B12/.test(x.code)).map((x) => '<option value="' + x.code + '"' + (x.code === r.code ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('');
      return '<tr data-id="' + r.id + '" data-fee="1"><td class="muted">' + (i + 1) + '</td>' +
        '<td><select data-k="feecode" title="세입 과목을 바꾸면 이 세출 줄의 재원도 같이 바뀌어요">' + opts + '</select> ' + tag + feeFrom + '</td>' +
        '<td><div class="rev-txt"><input data-k="feebasis" value="' + esc(r.basis) + '" placeholder="산출내역" title="' + esc(r.basis) + '">' + cp('basis', 1) + '</div></td>' +
        '<td><div class="rev-txt">' + (one
          ? '<input data-k="feeformula" value="' + esc(f1 || r.formula) + '" placeholder="30,000원×339명" title="여기서 고치면 예산요구서의 그 줄도 같이 바뀌어요">'
          : '<span data-feef="' + esc(eduF({ formula: feeFormula(feeSrc, amt) })) + '" title="세출 ' + feeSrc.length + '줄의 산출식을 합친 식이에요. 고치려면 예산요구서에서 고쳐요">' + esc(eduF({ formula: feeFormula(feeSrc, amt) })) + '</span>') + cp('formula', 1) + '</div></td>' +
        '<td class="num"><div class="amt" data-c="amt">' + fmt(amt) + '</div>' + prev + '</td><td class="rev-act"></td></tr>';
    }
    return '<tr data-id="' + r.id + '"' + (lock ? ' class="locked"' : '') + '><td class="muted">' + (i + 1) + '</td>' +
      (fixed
        ? '<td><b class="rev-item">' + esc(revName(r) || '(비목 없음)') + '</b> ' + tag + feeFrom + '</td>' +
          '<td><div class="rev-txt"><span title="' + esc(r.basis) + '">' + esc(r.basis) + '</span>' + cp('basis', r.basis) + '</div></td>' +
          '<td><div class="rev-txt"><span>' + esc(eduF(r)) + '</span>' + cp('formula', eduF(r)) + '</div></td>'
        : '<td><select data-k="code" data-combo>' + revOptions(r.code, revTab) + '</select> ' + tag + useHtml(r) + '</td>' +
          '<td><div class="rev-txt"><input data-k="basis" value="' + esc(r.basis) + '" placeholder="산출내역" title="' + esc(r.basis) + '">' + cp('basis', 1) + '</div></td>' +
          '<td><div class="rev-txt"><input data-k="formula" class="' + (bad ? 'invalid' : '') + '" value="' + esc(r.formula) + '" placeholder="30,000원×339명"' + (lock ? ' readonly' : '') + '>' + cp('formula', 1) + '</div></td>') +
      '<td class="num"><div class="amt" data-c="amt">' + fmt(amt) + '</div>' + prev + stale + '</td>' +
      '<td class="rev-act">' + (r.src === 'fund' ? '' : '<button class="icon" data-act="del" title="삭제">×</button>') + '</td></tr>';
  }
  function bindRevenue() {
    const tbl = $('#rev-table');
    $('#rev-tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-rt]'); if (!b) return; revTab = b.dataset.rt; renderRevenue(); });
    tbl.addEventListener('input', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr || e.target.tagName === 'SELECT') return;
      const r = state.revenue.find((x) => x.id === tr.dataset.id); const k = e.target.dataset.k; if (!r || !k) return;
      if (k === 'feebasis') { if (r.fundItem != null) { state.revNote = state.revNote || {}; const v = e.target.value.trim(); if (v) state.revNote[pbKey(r.fundItem)] = v; else delete state.revNote[pbKey(r.fundItem)]; } r.basis = e.target.value; save(); return; }
      if (/^fee/.test(k)) return;
      r[k] = e.target.value; if (r.src === 'online') r.dirty = true;
      if (k === 'formula') e.target.classList.toggle('invalid', !!r.formula && evalFormula(r.formula) == null);
      $('[data-c=amt]', tr).textContent = fmt(revAmount(r));
      save(); paintRevSum();
    });
    tbl.addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const r = state.revenue.find((x) => x.id === tr.dataset.id);
      const k = e.target.dataset.k;
      if (k === 'use') { state.feeUse = state.feeUse || {}; state.feeUse[useKey(r)] = e.target.value; save(); renderRevenue(); return; }
      if (/^fee/.test(k || '')) {
        const src = state.expense.filter((x) => x.fund === r.fundKey && (r.fundItem == null || (x.item || '') === r.fundItem));
        if (k === 'feecode') {
          const nm = revNameOf(e.target.value); if (!nm) return;
          state.feePick = state.feePick || {}; src.forEach((x) => { state.feePick[fundKey(x.s, x.item)] = e.target.value; x.fund = '수익자부담:' + nm; });
          save(); renderRevenue(); toast('세입 과목을 「' + nm + '」(으)로 바꿨어요. 세출 ' + src.length + '줄의 재원도 같이 바뀌었어요.');
        } else if (k === 'feeformula') {
          const one = src.length === 1 && src[0].onlineId ? src[0] : null; const o = C.splitFormula(e.target.value);
          if (!one) { renderRevenue(); return; }
          if (!o || o.price == null) { toast('산출식은 단가×수량×횟수 꼴로 적어 주세요. 예: 5,000원×300명×12월'); renderRevenue(); return; }
          revSend({ rq: 'payfill', label: '세입 탭', rows: [{ id: one.onlineId, price: o.price, qty: o.qty, qtyU: o.qtyU || '', cnt: o.cnt, cntU: o.cntU || '회' }] });
        } else if (k === 'feebasis') renderRevenue();
        return;
      }
      if (r.src === 'online' && r.onlineId) {
        if (k === 'code') { r.code = e.target.value; const m = revByCode[r.code]; r.name = m ? m.name : ''; revSend({ rq: 'rev-set', id: r.onlineId, patch: { item: r.name } }); save(); renderRevenue(); return; }
        if (k === 'basis' || k === 'formula') { delete r.dirty; revSend({ rq: 'rev-set', id: r.onlineId, patch: k === 'basis' ? { basis: r.basis } : { formula: r.formula } }); if (k === 'formula') renderRevenue(); return; }
      }
      if (k === 'code') { r.code = e.target.value; r.tab = revTab; save(); renderRevenue(); }
      else if (k === 'formula') renderRevenue();
    });
    tbl.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const r = state.revenue.find((x) => x.id === tr.dataset.id); if (!r) return;
      if (e.target.dataset.cp) {
        const fin = tr.querySelector('input[data-k="feeformula"]');
        const ff = tr.querySelector('[data-feef]');
        const t = e.target.dataset.cp === 'formula' ? (fin ? eduF({ formula: fin.value }) : ff ? ff.dataset.feef : eduF(r)) : String(r.basis || '');
        const done = () => { e.target.textContent = '복사됨'; e.target.classList.add('done'); setTimeout(() => { e.target.textContent = '복사'; e.target.classList.remove('done'); }, 1200); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => toast('복사하지 못했어요. 글자를 끌어서 복사해 주세요.')); else toast('복사하지 못했어요. 글자를 끌어서 복사해 주세요.');
        return;
      }
      if (e.target.dataset.act === 'rebo') { reflectBasicOp(tr.dataset.id); renderRevenue(); return; }
      if (e.target.dataset.act !== 'del') return;
      const idx = state.revenue.indexOf(r);
      if (r.dept && isLocked(r.dept)) { toast('행정실이 마감한 부서의 요구 내역이에요. 예산요구서 탭에서 마감을 푼 뒤 지우세요.'); return; }
      const [removed] = state.revenue.splice(idx, 1); save(); renderRevenue();
      if (removed.src === 'online' && removed.onlineId) { revSend({ rq: 'rev-del', id: removed.onlineId }); return; }
      toast('세입 행 삭제', { label: '되돌리기', fn: () => { state.revenue.splice(idx, 0, removed); save(); renderRevenue(); } });
    });
    $('#btn-add-rev').onclick = () => { revSend({ rq: 'rev-add', tab: revTab }); };
    $('#btn-fee-line').onclick = openFeeLine;
  }

  /* ================= ⑤ 세출 ================= */
  let subOptionsCache = null;
  function subOptions(sel) {
    if (!subOptionsCache) {
      let html = ''; let cur = null;
      subIndex.forEach((x) => { const g = x.p + ' › ' + x.u; if (g !== cur) { if (cur) html += '</optgroup>'; html += '<optgroup label="' + esc(g) + '">'; cur = g; } html += '<option value="' + esc(x.s) + '">' + esc(x.s) + '</option>'; });
      subOptionsCache = html + '</optgroup>';
    }
    const base = '<option value="">세부사업 선택</option>' + (sel && !subMeta(sel) ? '<option value="' + esc(sel) + '" selected>' + esc(sel) + ' (작년 사업)</option>' : '') + subOptionsCache;
    return sel && subMeta(sel) ? base.replace('<option value="' + esc(sel) + '">', '<option value="' + esc(sel) + '" selected>') : base;
  }
  let costAllCache = null;
  function costOptions(sub, sel) {
    if (!costAllCache) {
      let html = ''; let cur = null;
      guide.cost.forEach((c) => { if (c.mok !== cur) { if (cur) html += '</optgroup>'; html += '<optgroup label="' + esc(c.mok) + '">'; cur = c.mok; } html += '<option value="' + esc(c.name) + '">' + esc(c.name) + '</option>'; });
      costAllCache = html + '</optgroup>';
    }
    const rec = Array.from(new Set(templatesFor(sub).map((t) => t.cost))).filter((n) => costByName[n]);
    let html = '<option value="">비목 선택</option>';
    if (rec.length) html += '<optgroup label="표준안 추천">' + rec.map((n) => '<option value="' + esc(n) + '"' + (n === sel ? ' selected' : '') + '>★ ' + esc(n) + '</option>').join('') + '</optgroup>';
    let all = costAllCache;
    if (sel && !rec.includes(sel)) all = all.replace('<option value="' + esc(sel) + '">', '<option value="' + esc(sel) + '" selected>');
    return html + all;
  }
  function filteredExpense() {
    const q = $('#exp-search').value.trim().toLowerCase();
    const d = $('#exp-filter-dept').value; const p = $('#exp-filter-policy').value;
    return state.expense.filter((e) => {
      if (focusIds && !focusIds.ids.has(e.id)) return false;
      if (d && (e.dept || '(미지정)') !== d) return false;
      const m = subMeta(e.s);
      if (p && (!m || m.p !== p)) return false;
      if (q && ![e.s, e.item, e.basis, e.reqF, e.adjF, e.dept, e.owner, e.cost, e.alloc].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
  }
  function renderExpenseFilters() {
    const depts = Array.from(new Set(state.depts.map((d) => d.name).concat(state.expense.map((e) => e.dept || '(미지정)'))));
    const dsel = $('#exp-filter-dept'); const dv = dsel.value;
    dsel.innerHTML = '<option value="">전체 부서</option>' + depts.map((d) => '<option' + (d === dv ? ' selected' : '') + '>' + esc(d) + '</option>').join('');
    const psel = $('#exp-filter-policy'); const pv = psel.value;
    psel.innerHTML = '<option value="">전체 정책사업</option>' + guide.programs.map((p) => '<option' + (p.name === pv ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
  }
  function renderExpense() {
    renderExpenseFilters();
    const adj = state.stage === 'adj';
    $$('#stage-seg button').forEach((b) => b.classList.toggle('on', b.dataset.stage === state.stage));
    const all = filteredExpense();
    // 추경 예정(목적사업비) 줄은 맨 아래로 모아요
    const dfr = all.filter(isDeferred); const rows = all.filter((e) => !isDeferred(e)).concat(dfr);
    const cols = adj ? ['30px', '11%', '13%', '12%', '17%', '14%', '11%', '10%', '12%', '68px'] : ['30px', '12%', '16%', '15%', '23%', '11%', '11%', '12%', '68px'];
    const head = '<colgroup>' + cols.map((w) => '<col style="width:' + w + '">').join('') + '</colgroup>' +
      '<thead><tr><th>#</th><th>부서 · 담당</th><th>세부사업</th><th>세부항목 · 비목</th><th>산출내역 · 요구 산출식</th>' + (adj ? '<th>조정 산출식 · 사유</th>' : '') +
      '<th class="num">' + (adj ? '요구액 → 조정액' : '요구액') + '</th><th class="num">전년도 · 증감</th><th>재원 · ' + (guide.year >= 2027 ? '통합교부' : '총액배분') + '</th><th></th></tr></thead>';
    const fopts = fundOptions();
    const dfrHead = dfr.length ? '<tr class="defer-sep"><td colspan="' + (adj ? 10 : 9) + '"><b>목적사업비 교부 예정</b> ' + dfr.length + '줄 · ' + fmt(sum(dfr, (e) => (adj ? expAdjRaw(e) : expReqRaw(e)))) + '원 <span class="muted">목적사업비라서 본예산 세입·세출 합계에 넣지 않았어요. 교부되면 성립전예산·추경에 이 줄을 그대로 써요.</span></td></tr>' : '';
    const body = rows.length ? rows.map((e, i) => (dfr.length && i === rows.length - dfr.length ? dfrHead : '') + expRowHtml(e, adj, fopts)).join('') :
      '<tr><td colspan="' + (adj ? 10 : 9) + '" class="empty">' + (state.expense.length ? '조건에 맞는 행이 없어요.' : '<div class="empty-start"><b>세출이 비어 있어요. 어떻게 시작할까요?</b><div><label class="btn primary">작년 세출예산명세서 올려서 시작 (추천)<input type="file" id="file-prev-exp" accept=".xlsx,.xls" hidden></label>' +
        '<button class="btn" id="btn-seed-alloc">' + AS + ' ' + state.allocs.length + '개로 시작</button></div><p class="muted small">K-에듀파인 › 예산서현황 › 세출예산명세서를 엑셀로 받아 올리면, 작년 산출식이 그대로 들어와요. 바뀐 단가·수량만 고치면 돼요.</p></div>') + '</td></tr>';
    $('#exp-table').innerHTML = head + '<tbody>' + body + '</tbody>';
    renderExpContext();
    updateExpSum();
    const seed = $('#btn-seed-alloc'); if (seed) seed.onclick = seedAllocRows;
    const fp = $('#file-prev-exp'); if (fp) fp.onchange = (ev) => { if (ev.target.files[0]) loadPrevFile(ev.target.files[0]); };
  }
  /* 세출 위 막대: ← 예산요구서, 부서 칩(한 번 눌러 부서 바꾸기), 고른 부서의 상태와 다음 처리 버튼 */
  function renderExpContext() {
    const el = $('#exp-context'); if (!el) return;
    if (focusIds) {
      el.innerHTML = '<button class="btn small ghost back" data-ctx="review">‹ 검토·총괄</button><span class="ctx-title">점검 결과 · ' + esc(focusIds.label) + '</span>' +
        '<span class="muted small">' + filteredExpense().length + '행만 보는 중</span><button class="btn small" data-ctx="clear">전체 보기 ×</button>';
      return;
    }
    const dv = $('#exp-filter-dept').value;
    const ds = deptStats();
    const chip = (n, label, st) => '<button class="dchip' + (dv === n ? ' on' : '') + '" data-dept="' + esc(n) + '">' + (st ? '<i class="sd s-' + st + '"></i>' : '') + esc(label) + '</button>';
    let html = '<button class="btn small ghost back" data-ctx="requests" title="부서별 예산요구서로">‹ 예산요구서</button><div class="dchips">' + chip('', '전체', '') +
      ds.filter((d) => d.name || d.rows.length).map((d) => chip(d.name || '(미지정)', d.name || '부서 미지정', d.status)).join('') + '</div>'; // 부서 없는 세출 줄이 있을 때만 '부서 미지정' 칩
    const d = ds.find((x) => (x.name || '(미지정)') === dv);
    if (d && d.name) {
      const i = STATUS.findIndex((s) => s.k === d.status);
      html += '<div class="ctx-dept"><span class="status s-' + d.status + '">' + esc(d.statusLabel) + '</span><span class="muted small">요구 <b>' + fmt(d.req) + '</b>원</span>' +
        (d.status === 'confirmed' ? '<button class="btn small ghost" data-ctx="back">' + W.act.reopen + '</button>' :
          (i > 0 ? '<button class="btn small ghost" data-ctx="back">되돌리기</button>' : '') +
          (i < STATUS.length - 2 ? '<button class="btn small" data-ctx="next">' + esc(STATUS[i + 1].label) + '</button>' : '') +
          '<button class="btn small primary" data-ctx="confirm">' + W.act.close + '</button>') + '</div>';
    }
    el.innerHTML = html;
  }
  function expRowHtml(e, adj, fopts) {
    const dfr = isDeferred(e);
    const m = subMeta(e.s); const req = expReqRaw(e); const cur = adj ? expAdjRaw(e) : req;
    const badR = e.reqF && evalFormula(e.reqF) == null; const badA = e.adjF && evalFormula(e.adjF) == null;
    const lock = e.dept && isLocked(e.dept);
    const idx = state.expense.indexOf(e) + 1;
    const ro = lock ? ' readonly' : '';
    const dis = lock ? ' disabled' : '';
    const t = (v) => ' title="' + esc(v) + '"';
    return '<tr data-id="' + e.id + '" class="' + (LABOR_RE.test((costByName[e.cost] || {}).code || '') ? 'labor' : '') + (lock ? ' locked' : '') + (dfr ? ' deferred' : /^수익자부담:/.test(e.fund || '') ? ' fee' : '') + '">' +
      '<td class="muted c-idx"' + (LABOR_RE.test((costByName[e.cost] || {}).code || '') ? ' title="주황 줄: 인건비 비목이에요. 인건비는 다른 비목으로 돌려쓸 수 없어요."' : '') + '>' + (lock ? '' : '<span class="grip" title="끌어서 순서 바꾸기 (Alt+↑↓)" aria-label="순서 바꾸기">⋮⋮</span>') + idx + (lock ? '<span class="lock" title="행정실이 마감한 부서">' + ICON.lock + '</span>' : '') + '</td>' +
      '<td><input data-k="dept" list="dl-depts" value="' + esc(e.dept) + '" placeholder="부서"' + t(e.dept) + ro + '><input data-k="owner" value="' + esc(e.owner) + '" placeholder="담당"' + ro + '></td>' +
      '<td><select data-k="s" data-lazy="1"' + t(e.s) + dis + '>' + (e.s ? '<option value="' + esc(e.s) + '" selected>' + esc(e.s) + (m ? '' : ' (작년 사업)') + '</option>' : '<option value="">세부사업 선택</option>') + '</select>' + (m ? '<div class="crumb"' + t(m.p + ' › ' + m.u) + '>' + esc(m.p) + ' › ' + esc(m.u) + '</div>' : '') + '</td>' +
      '<td><input data-k="item" list="dl-item-' + e.id + '" value="' + esc(e.item) + '" placeholder="세부항목"' + t(e.item) + ro + '><select data-k="cost" data-lazy="1"' + t(e.cost) + dis + '>' + (e.cost ? '<option value="' + esc(e.cost) + '" selected>' + (templatesFor(e.s).some((x) => x.cost === e.cost) ? '★ ' : '') + esc(e.cost) + '</option>' : '<option value="">비목 선택</option>') + '</select></td>' +
      '<td><input data-k="basis" value="' + esc(e.basis) + '" placeholder="산출내역 (무엇을 사는지)"' + t(e.basis) + ro + '>' + f3Html(e, 'req', adj || lock) + (badR ? '' : '') + '</td>' +
      (adj ? '<td>' + f3Html(e, 'adj', false) + '<input data-k="memo" value="' + esc(e.memo) + '" placeholder="조정 사유"></td>' : '') +
      '<td class="num"><div class="amt" data-c="req">' + fmt(req) + '</div>' + (adj ? '<div class="amt2">→ <b data-c="adj" class="' + (expAdjRaw(e) !== req ? 'changed' : '') + '">' + fmt(expAdjRaw(e)) + '</b></div>' : '') + (dfr ? '<span class="defer-tag" title="목적사업비라서 본예산 합계에는 넣지 않았어요. 교부되면 성립전예산·추경에 이 줄을 그대로 써요.">목적사업비 교부 예정</span>' : /^수익자부담:/.test(e.fund || '') ? '<span class="fee-tag" title="학부모가 내는 돈으로 쓰는 줄이에요. 세입의 수익자부담 줄에 같은 금액이 저절로 잡혀요.">수익자부담 · ' + esc(e.fund.slice(6)) + '</span>' : '') + '</td>' +
      '<td class="num"><input data-k="prev" class="num" value="' + fmt(e.prev) + '"' + ro + prevTitle(e) + '><div class="amt2" data-c="diff">' + diffHtml(cur - (+e.prev || 0)) + '</div></td>' +
      '<td><select data-k="fund">' + fopts.map((f) => '<option' + ((e.fund || '일반재원') === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select>' +
      '<select data-k="alloc" data-lazy="1"' + t(e.alloc || '') + '>' + (e.alloc ? '<option selected>' + esc(e.alloc) + '</option>' : '<option value="">' + (guide.year >= 2027 ? '통합교부' : '총액배분') + ' 아님</option>') + '</select></td>' +
      '<td class="row-acts"><button class="icon" data-act="dup" title="아래에 복제">⧉</button><button class="icon" data-act="del" title="삭제">×</button></td></tr>';
  }
  /* ---- 산출식 세 칸: 단가 × 수량 × 횟수 ----
   * 기준은 reqF/adjF 문자열(엑셀·한글·작업파일 그대로). 세 칸 값(price, qty, qtyU, cnt, cntU /
   * adjPrice, adjQty, adjQtyU, adjCnt, adjCntU)도 같이 적어 두어 온라인 요구서와 형식을 맞춰요. */
  const F3 = { req: { f: 'reqF', k: ['price', 'qty', 'qtyU', 'cnt', 'cntU'] }, adj: { f: 'adjF', k: ['adjPrice', 'adjQty', 'adjQtyU', 'adjCnt', 'adjCntU'] } };
  function setF3(e, stage, o) {
    const d = F3[stage]; const f = C.joinFormula(o);
    e[d.f] = f;
    [o.price, o.qty, o.qtyU, o.cnt, o.cntU].forEach((v, i) => { e[d.k[i]] = f ? (v == null ? (i === 1 || i === 3 ? 1 : '') : v) : null; });
    if (f && !e[d.k[4]]) e[d.k[4]] = '회';
  }
  function syncF3(e) { ['req', 'adj'].forEach((st) => { const o = C.splitFormula(e[F3[st].f]); if (o && o.price != null) setF3(e, st, o); }); }
  function f3Html(e, stage, ro) {
    const text = e[F3[stage].f] || '';
    const o = C.splitFormula(text);
    const r = ro ? ' readonly' : '';
    if (!o) { // 예전에 + 나 괄호로 쓴 식: 그대로 두되 세 칸으로 바꿀 수 있게
      return '<div class="f3 legacy"><input data-k="' + F3[stage].f + '" value="' + esc(text) + '" title="' + esc(text) + '"' + r + (C.evalFormula(text) == null ? ' class="invalid"' : '') + '>' +
        (ro ? '' : '<button class="link small" data-act="to-f3" data-stage="' + stage + '" title="계산된 금액을 단가 칸에 넣고 세 칸으로 바꿔요">세 칸으로</button>') + '</div>';
    }
    const qv = o.qty == null || (o.qty === 1 && !o.qtyU) ? '' : fmt(o.qty) + (o.qtyU || '');
    const cv = o.cnt == null || (o.cnt === 1 && o.cntU === '회') ? '' : fmt(o.cnt) + o.cntU;
    return '<div class="f3" data-stage="' + stage + '">' +
      '<label class="f3-p"><input data-f3="price" inputmode="numeric" value="' + (o.price == null ? '' : fmt(o.price)) + '" placeholder="' + (stage === 'adj' ? '비우면 요구대로' : '단가') + '"' + r + '><i>원</i></label><b>×</b>' +
      '<input data-f3="qty" value="' + esc(qv) + '" placeholder="수량 1" title="예: 25명, 3개"' + r + '><b>×</b>' +
      '<input data-f3="cnt" value="' + esc(cv) + '" placeholder="1회" title="예: 2회, 12월"' + r + '></div>';
  }
  function readF3(box) {
    const g = (k) => $('[data-f3=' + k + ']', box).value;
    const p = String(g('price')).replace(/[^\d.]/g, '');
    const q = C.numUnit(g('qty'), ''); const c = C.numUnit(g('cnt'), '회');
    return { price: p === '' ? null : +p, qty: q.n == null ? 1 : q.n, qtyU: q.n == null ? '' : q.u, cnt: c.n == null ? 1 : c.n, cntU: c.n == null ? '회' : c.u };
  }
  const diffHtml = (d) => (d === 0 ? '<span class="muted">0</span>' : '<span class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '−') + fmt(Math.abs(d)) + '</span>');
  function itemSuggestions(sub) {
    const set = new Set(templatesFor(sub).map((t) => t.item.replace(/\s+/g, '')));
    const m = subMeta(sub); if (m && m.items) m.items.split(/\s+/).forEach((x) => x && set.add(x));
    return Array.from(set).map((x) => '<option value="' + esc(x) + '">').join('');
  }
  function updateExpSum() {
    const rows = filteredExpense(); const adj = state.stage === 'adj'; const diff = revTotal() - expTotal();
    $('#exp-sum').innerHTML = '<span>' + rows.length + '행</span><span>요구 <b>' + fmt(sum(rows, expReq)) + '</b></span>' + (adj ? '<span>조정 <b>' + fmt(sum(rows, expAdj)) + '</b></span>' : '') +
      '<span class="' + (diff === 0 ? 'ok' : 'bad') + '">' + (diff === 0 ? '세입과 일치' : '세입에 맞추려면 ' + fmt(Math.abs(diff)) + '원 ' + (diff > 0 ? '증액 필요' : '감액 필요')) + '</span>';
  }
  /** 세출 행 순서 바꾸기: id 행을 beforeId 행 앞으로(null이면 보이는 마지막 행 뒤로) */
  function moveExp(id, beforeId, afterId) {
    const i = state.expense.findIndex((e) => e.id === id); if (i < 0) return;
    const [x] = state.expense.splice(i, 1);
    let at = beforeId ? state.expense.findIndex((e) => e.id === beforeId) : -1;
    if (at < 0 && afterId) at = state.expense.findIndex((e) => e.id === afterId) + 1;
    if (at < 0) at = state.expense.length;
    state.expense.splice(at, 0, x);
    save(); renderExpense();
  }
  function bindExpenseDrag(tbl) {
    let d = null; let raf = 0;
    const line = document.createElement('div'); line.className = 'drop-line'; line.hidden = true; document.body.appendChild(line);
    const target = (y) => {
      const trs = $$('tbody tr[data-id]', tbl).filter((t) => t.dataset.id !== d.id); const gr = tbl.getBoundingClientRect();
      for (const t of trs) { const r = t.getBoundingClientRect(); if (y < r.top + r.height / 2) return { before: t.dataset.id, y: r.top, x: gr.left, w: gr.width }; }
      const last = trs[trs.length - 1]; return last ? { before: null, after: last.dataset.id, y: last.getBoundingClientRect().bottom, x: gr.left, w: gr.width } : null;
    };
    const move = (y) => { d.y = y; d.t = target(y); if (d.t) { line.hidden = false; line.style.top = (d.t.y - 1) + 'px'; line.style.left = d.t.x + 'px'; line.style.width = d.t.w + 'px'; } else line.hidden = true; };
    const auto = () => { if (!d) return; const v = d.y < 90 ? -14 : d.y > innerHeight - 60 ? 14 : 0; if (v) { window.scrollBy(0, v); move(d.y); } raf = requestAnimationFrame(auto); };
    tbl.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('.grip'); if (!g || e.button > 0) return;
      e.preventDefault();
      const tr = g.closest('tr'); d = { id: tr.dataset.id, el: tr };
      tr.classList.add('dragging'); document.body.classList.add('rq-dragging');
      try { g.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
      move(e.clientY); raf = requestAnimationFrame(auto);
      const mv = (ev) => move(ev.clientY);
      const up = () => {
        g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
        cancelAnimationFrame(raf); line.hidden = true; tr.classList.remove('dragging'); document.body.classList.remove('rq-dragging');
        const t = d.t; const id = d.id; d = null; if (t) moveExp(id, t.before, t.after);
      };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
    // Alt+↑↓: 보이는 행 기준으로 한 칸씩
    tbl.addEventListener('keydown', (e) => {
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      e.preventDefault();
      const k = e.target.dataset.k; const id = tr.dataset.id;
      const vis = $$('tbody tr[data-id]', tbl).map((t) => t.dataset.id); const i = vis.indexOf(id);
      if (e.key === 'ArrowUp' && i > 0) moveExp(id, vis[i - 1]);
      else if (e.key === 'ArrowDown' && i < vis.length - 1) moveExp(id, vis[i + 2] || null, vis[i + 1]);
      else return;
      const el = $('tr[data-id="' + id + '"] [data-k="' + k + '"]', tbl); if (el) el.focus();
    });
  }
  function bindExpense() {
    const tbl = $('#exp-table');
    // 고르는 칸(세부사업·비목·통합교부)의 긴 목록은 누를 때 채워요. 줄마다 미리 넣으면 수백 줄에서 화면이 몇 초씩 멈춰요.
    const fillLazy = (ev) => {
      const el = ev.target; if (!el || !el.closest) return;
      const tr = el.closest('tr[data-id]'); if (!tr) return; const x = state.expense.find((y) => y.id === tr.dataset.id); if (!x) return;
      if (el.tagName === 'INPUT' && el.dataset.k === 'item' && !document.getElementById('dl-item-' + x.id)) { const dl = document.createElement('datalist'); dl.id = 'dl-item-' + x.id; dl.innerHTML = itemSuggestions(x.s); el.after(dl); return; }
      if (el.tagName !== 'SELECT' || !el.dataset.lazy) return;
      const k = el.dataset.k;
      el.innerHTML = k === 's' ? subOptions(x.s) : k === 'cost' ? costOptions(x.s, x.cost) : '<option value="">' + (guide.year >= 2027 ? '통합교부' : '총액배분') + ' 아님</option>' + state.allocs.map((a) => '<option' + (x.alloc === a.name ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + (x.alloc && !state.allocs.some((a) => a.name === x.alloc) ? '<option selected>' + esc(x.alloc) + '</option>' : '');
      el.removeAttribute('data-lazy');
    };
    ['pointerdown', 'mousedown', 'focusin', 'keydown'].forEach((t) => tbl.addEventListener(t, fillLazy, true));
    bindExpenseDrag(tbl);
    tbl.addEventListener('input', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr || e.target.tagName === 'SELECT' || e.target.readOnly) return;
      const x = state.expense.find((r) => r.id === tr.dataset.id); const box = e.target.closest('.f3[data-stage]');
      const k = e.target.dataset.k || (box ? 'f3' : ''); if (!k) return;
      if (k === 'f3') setF3(x, box.dataset.stage, readF3(box));
      else if (k === 'prev') x.prev = +e.target.value.replace(/[^\d-]/g, '') || 0; else x[k] = e.target.value;
      if (k === 'reqF' || k === 'adjF') e.target.classList.toggle('invalid', !!x[k] && evalFormula(x[k]) == null);
      $('[data-c=req]', tr).textContent = fmt(expReqRaw(x));
      const ac = $('[data-c=adj]', tr); if (ac) { ac.textContent = fmt(expAdj(x)); ac.classList.toggle('changed', expAdj(x) !== expReq(x)); }
      $('[data-c=diff]', tr).innerHTML = diffHtml(expCur(x) - (+x.prev || 0));
      updateExpSum(); save();
    });
    tbl.addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const x = state.expense.find((r) => r.id === tr.dataset.id); const k = e.target.dataset.k;
      if (e.target.tagName === 'SELECT') {
        x[k] = e.target.value;
        if (k === 's') { const m = subMeta(x.s); x.p = m ? m.p : ''; x.u = m ? m.u : ''; const t = templatesFor(x.s); if (t.length && !x.cost) x.cost = t[0].cost; }
        if (k === 'alloc' && x.alloc && !x.basis) x.basis = x.alloc;
        save(); tr.outerHTML = expRowHtml(x, state.stage === 'adj', fundOptions()); updateExpSum();
      }
      if (k === 'prev') e.target.value = fmt(x.prev);
      if (e.target.dataset.f3 === 'price' && e.target.value) e.target.value = fmt(+e.target.value.replace(/[^\d.]/g, ''));
      if (k === 'dept') { renderExpenseFilters(); if (isLocked(x.dept)) toast(x.dept + '는 행정실이 마감한 부서예요. 새 행은 마감을 푼 뒤 추가하는 게 좋아요.'); }
    });
    tbl.addEventListener('click', (e) => {
      const act = e.target.dataset.act; if (!act) return;
      const id = e.target.closest('tr').dataset.id; const idx = state.expense.findIndex((x) => x.id === id);
      if (act === 'to-f3') {
        const x = state.expense[idx]; const st = e.target.dataset.stage; const v = C.evalFormula(x[F3[st].f]);
        if (!x.memo && x[F3[st].f]) x.memo = '예전 식: ' + x[F3[st].f];
        setF3(x, st, { price: v == null ? null : v, qty: 1, qtyU: '', cnt: 1, cntU: '회' });
        save(); renderExpense(); toast('세 칸으로 바꿨어요. 예전 식은 메모에 남겨 두었어요.'); return;
      }
      if (state.expense[idx].dept && isLocked(state.expense[idx].dept)) { toast('행정실이 마감한 부서의 행이에요. 예산요구서 탭에서 마감을 푼 뒤 고치세요.'); return; }
      if (act === 'del') {
        const [removed] = state.expense.splice(idx, 1); save(); renderExpense();
        toast('세출 행 삭제', { label: '되돌리기', fn: () => { state.expense.splice(idx, 0, removed); save(); renderExpense(); } });
      }
      if (act === 'dup') { state.expense.splice(idx + 1, 0, Object.assign({}, state.expense[idx], { id: uid(), prev: 0, adjF: '', memo: '' })); save(); renderExpense(); }
    });
    $('#btn-add-exp').onclick = () => {
      const d = $('#exp-filter-dept').value;
      state.expense.push(newExp({ dept: d && d !== '(미지정)' && !isLocked(d) ? d : '' }));
      save(); renderExpense();
      const last = $('#exp-table tbody tr:last-child select[data-k=s]'); if (last) last.focus();
    };
    $('#exp-context').addEventListener('click', (e) => {
      const c = e.target.closest('[data-ctx],[data-dept]'); if (!c) return;
      if (c.dataset.dept != null) { $('#exp-filter-dept').value = c.dataset.dept; renderExpense(); return; }
      const a = c.dataset.ctx;
      if (a === 'requests' || a === 'review') { focusIds = null; showTab(a); return; }
      if (a === 'clear') { focusIds = null; renderExpense(); return; }
      const name = $('#exp-filter-dept').value; const i = STATUS.findIndex((s) => s.k === statusOf(name));
      const to = a === 'confirm' ? STATUS.length - 1 : a === 'next' ? i + 1 : i - 1;
      if (setDeptStatus(name, to)) { save(); renderExpense(); toast(name + ': ' + STATUS[Math.max(0, Math.min(STATUS.length - 1, to))].label + (to >= STATUS.length - 1 ? ' · 이 부서 행은 이제 잠겨요.' : '')); }
    });
    $('#stage-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-stage]'); if (!b) return; state.stage = b.dataset.stage; save(); renderExpense(); });
    SITE.quiet($('#exp-search'), () => renderExpense()); ['#exp-filter-dept', '#exp-filter-policy'].forEach((s) => $(s).addEventListener('change', renderExpense));
  }
  const newExp = (o) => { const e = Object.assign({ id: uid(), p: '', u: '', s: '', item: '', cost: '', basis: '', reqF: '', adjF: '', prev: 0, dept: '', owner: '', fund: '일반재원', alloc: '', memo: '' }, o || {}); syncF3(e); return e; };
  function seedAllocRows() {
    state.allocs.forEach((a) => { if (!state.expense.some((e) => e.alloc === a.name)) state.expense.push(newExp({ alloc: a.name, basis: a.name, reqF: fmt(a.amount) + '원', item: a.name.replace(/\s+/g, '').slice(0, 20) })); });
    save(); renderExpense(); toast(AS + ' 행을 만들었어요. 부서, 세부사업, 원가통계비목을 골라 주세요.');
  }

  /* ================= ⑥ 검토 ================= */
  function allocLinkedSums() {
    const m = {}; const pools = {};
    state.expense.forEach((e) => { if (!e.alloc) return; const xs = Array.isArray(e.allocX) ? e.allocX.filter(Boolean) : []; if (!xs.length) { m[e.alloc] = (m[e.alloc] || 0) + expCur(e); return; } const k = [e.alloc].concat(xs).join('\n'); pools[k] = (pools[k] || 0) + expCur(e); });
    // 여러 사업이 한 줄을 함께 쓰면: 뒤 사업부터 배부액만큼 채우고 나머지는 첫 사업에 셈해요
    Object.keys(pools).forEach((k) => { const names = k.split('\n'); let left = pools[k]; names.slice(1).forEach((n) => { const a = state.allocs.find((x) => x.name === n); const take = Math.min(left, a ? +a.amount || 0 : 0); m[n] = (m[n] || 0) + take; left -= take; }); m[names[0]] = (m[names[0]] || 0) + left; });
    return m;
  }
  // 점검을 더하려면: CHECK_RULES에 함수를 넣거나(자유로운 계산), data/check-rules.js에 조건 한 줄을 넣어요(줄 조건 + 재원)
  const CHECK_RULES = [];
  function runChecks() {
    const out = []; const rt = revTotal(); const et = expTotal();
    if (!state.revenue.length) out.push({ lv: 'warn', msg: '세입이 비어 있어요.' });
    if (!state.expense.length) out.push({ lv: 'warn', msg: '세출이 비어 있어요.' });
    if (rt !== et) out.push({ go: 'requests', lv: 'bad', msg: '세입(' + fmt(rt) + '원)과 세출(' + fmt(et) + '원)이 달라요. ' + (rt > et ? '세출 증액 필요 ' : '세출 감액 필요 ') + fmt(Math.abs(rt - et)) + '원' + (rt > et ? ': 그만큼 더 편성하거나 예비비로 두세요.' : ': 그만큼 세출을 줄이거나, 빠진 세입(인건비 보조금·목적사업비·수익자부담금)이 없는지 보세요.') });
    else if (rt) out.push({ lv: 'ok', msg: '세입과 세출 합계가 ' + fmt(rt) + '원으로 같아요.' });
    const fr = {}; const fe = {};
    state.revenue.forEach((r) => { const f = revFund(r); fr[f] = (fr[f] || 0) + revAmount(r); });
    state.expense.forEach((e) => { const f = e.fund || '일반재원'; fe[f] = (fe[f] || 0) + expCur(e); });
    new Set(Object.keys(fr).concat(Object.keys(fe))).forEach((f) => {
      if (!isSettlementFund(f)) return; const a = fr[f] || 0; const b = fe[f] || 0;
      if (b > a) out.push({ lv: 'bad', msg: '[' + f + '] 세출 ' + fmt(b) + '원이 세입 ' + fmt(a) + '원보다 많아요. ' + fmt(b - a) + '원을 감액하세요. 정산재원은 다른 재원으로 메울 수 없어요.' });
      else if (a > b) out.push({ lv: 'warn', msg: '[' + f + '] 세입 중 ' + fmt(a - b) + '원이 세출에 편성되지 않았어요.' });
    });
    // 통합교부사업비와 학교 자체 운영비: 맨 위 계산식(dashData)과 같은 셈법으로 봐요. 통합교부는 사업마다 따로(모자란 사업과 넘친 사업을 서로 메우지 않아요)
    if (state.allocs.length) {
      const x = dashData(); const names = (k) => x.al.filter((a) => a[k]); const list = (L) => L.slice(0, 4).map((a) => a.name).join(', ') + (L.length > 4 ? ' 외 ' + (L.length - 4) + '개' : '');
      const idsOf = (L) => { const n = new Set(L.map((a) => a.name)); return state.expense.filter((e) => [e.alloc].concat(Array.isArray(e.allocX) ? e.allocX : []).some((q) => q && n.has(q))).map((e) => e.id); };
      const un = names('under'); const ov = names('over');
      if (un.length) { const ids = idsOf(un); out.push(Object.assign({ lv: 'bad', msg: AS + ' ' + un.length + '개 사업에 ' + W.alloc.more + ' ' + fmt(x.under) + '원: ' + list(un) }, ids.length ? { ids } : { go: 'requests' })); }
      if (ov.length) out.push({ ids: idsOf(ov), lv: 'bad', msg: AS + ' ' + ov.length + '개 사업에서 ' + W.alloc.less + ' ' + fmt(x.over) + '원: ' + list(ov) + '. 일부러 학교 돈을 보탠 사업이면 위 표에서 [학교 돈 보탬이에요]를 눌러 주세요.' });
      if (!un.length && !ov.length) out.push({ lv: 'ok', msg: AS + ': 모든 사업이 ' + W.alloc.set + '과 맞아요(' + fmt(x.aTot) + '원).' });
      if (x.R.gen) {
        const own = adjParts(x).find((p) => p.k === 'own').v; const use = x.ownRev - own;
        if (!own) out.push({ lv: 'ok', msg: '학교 자체 운영비: 세입 ' + fmt(x.ownRev) + '원과 세출이 딱 맞아요.' });
        else out.push({ go: 'requests', lv: 'bad', msg: '학교 자체 운영비(기본운영비 등 일반재원에서 ' + AS + '비를 뺀 돈): 세입 ' + fmt(x.ownRev) + '원 · 세출 ' + fmt(use) + '원. ' + (own < 0 ? fmt(-own) + '원을 감액하세요.' : fmt(own) + '원을 더 증액하세요(또는 예비비로 두세요).') });
      }
    }
    const lim = bizLimit(state.school, guide); const biz = bizUsed();
    if (biz > lim) out.push({ ids: state.expense.filter((e) => e.cost === '일반업무추진비').map((e) => e.id), lv: 'bad', msg: '일반업무추진비 ' + fmt(biz) + '원이 한도 ' + fmt(lim) + '원을 넘어요.' });
    else if (biz) out.push({ lv: 'ok', msg: '일반업무추진비 ' + fmt(biz) + '원 · 한도 ' + fmt(lim) + '원 이내' });
    const kr = guide.keyRules;
    if (kr && state.expense.length) {
      const base = standardBase();
      const lib = sum(state.expense.filter(isLibraryRow), expCur); const libNeed = Math.ceil(base * kr.libraryPct / 100);
      out.push(lib >= libNeed ? { lv: 'ok', msg: '도서관 자료 구입 ' + fmt(lib) + '원 · 필수 ' + kr.libraryPct + '%(' + fmt(libNeed) + '원) 이상' }
        : { lv: 'warn', msg: '도서관 자료 구입 ' + fmt(lib) + '원이 필수 ' + kr.libraryPct + '%(' + fmt(libNeed) + '원)보다 ' + fmt(libNeed - lib) + '원 적어요. 도서구입비와 연속간행물·전자자료 구독이 포함돼요.' });
      const gov = sum(state.expense.filter(isStudentGovRow), expCur); const govNeed = Math.ceil(base * kr.studentGovPct / 100);
      out.push(gov >= govNeed ? { lv: 'ok', msg: '학생자치 예산 ' + fmt(gov) + '원 · 필수 ' + kr.studentGovPct + '%(' + fmt(govNeed) + '원) 이상' }
        : { lv: 'warn', msg: '학생자치 예산 ' + fmt(gov) + '원이 필수 ' + kr.studentGovPct + '%(' + fmt(govNeed) + '원)보다 ' + fmt(govNeed - gov) + '원 적어요. 학생회 공약이행비 편성도 권장돼요.' });
      const unitPrice = (f) => { const m = String(f || '').match(/([\d,]+)\s*원/); return m ? +m[1].replace(/,/g, '') : 0; };
      const meal = state.expense.filter((e) => /식사|다과|간담회/.test((e.item || '') + (e.basis || '')) && unitPrice(e.reqF) > kr.mealPerPerson);
      if (meal.length) out.push({ ids: meal.map((e) => e.id), lv: 'info', msg: '회의·간담회 식사 단가가 1인 ' + fmt(kr.mealPerPerson) + '원을 넘는 행 ' + meal.length + '개 (#' + meal.map((e) => state.expense.indexOf(e) + 1).slice(0, 15).join(', ') + ') — 넘기면 증빙에 사유를 적어야 해요.' });
    }
    const linked = allocLinkedSums();
    const miss = state.allocs.filter((a) => !linked[a.name]);
    if (kr && state.expense.some((e) => e.fund === '목적사업비')) out.push({ lv: 'info', msg: '목적사업비 집행잔액이 ' + fmt(kr.residualNoReturn) + '원 미만이면 반납 없이 다른 용도로 쓸 수 있어요(2027 지침).' });
    if (kr) out.push({ lv: 'info', msg: '업무추진비·소모성 경비·간식비 같은 간접교육비는 최소로 편성하세요(2027 지침).' });
    if (miss.length) out.push({ go: 'basicop', lv: 'warn', msg: '세출에 연결되지 않은 ' + AS + ' ' + miss.length + '개: ' + miss.slice(0, 4).map((a) => a.name).join(', ') + (miss.length > 4 ? ' 외 ' + (miss.length - 4) + '개' : '') });
    const no = (arr) => arr.map((e) => state.expense.indexOf(e) + 1).slice(0, 15).join(', ') + (arr.length > 15 ? ' 외' : '');
    const noSub = state.expense.filter((e) => !e.s); const noCost = state.expense.filter((e) => !e.cost);
    const badF = state.expense.filter((e) => (e.reqF && evalFormula(e.reqF) == null) || (e.adjF && evalFormula(e.adjF) == null));
    const zero = state.expense.filter((e) => !expCur(e));
    if (noSub.length) out.push({ ids: noSub.map((e) => e.id), lv: 'bad', msg: '세부사업이 빈 행 ' + noSub.length + '개 (#' + no(noSub) + ')' });
    if (noCost.length) out.push({ ids: noCost.map((e) => e.id), lv: 'bad', msg: '원가통계비목이 빈 행 ' + noCost.length + '개 (#' + no(noCost) + ')' });
    if (badF.length) out.push({ ids: badF.map((e) => e.id), lv: 'bad', msg: '계산할 수 없는 산출식 ' + badF.length + '개 (#' + no(badF) + ')' });
    if (zero.length) out.push({ ids: zero.map((e) => e.id), lv: 'warn', msg: '금액이 0원인 행 ' + zero.length + '개 (#' + no(zero) + ')' });
    if (state.revenue.some((r) => !r.code)) out.push({ go: 'revenue', lv: 'bad', msg: '과목이 빈 세입 행이 있어요.' });
    const ds = deptStats().filter((d) => d.rows.length || d.revRows.length); const unconf = ds.filter((d) => d.status !== 'confirmed');
    if (unconf.length) out.push({ go: 'requests', lv: 'info', msg: '행정실이 아직 마감하지 않은 부서 ' + unconf.length + '개: ' + unconf.map((d) => d.name + '(' + d.statusLabel + ')').join(', ') });
    const hasPrev = state.expense.some(prevB);
    const fresh = state.expense.filter((e) => !(+e.prev) && expCur(e) && e.item && e.s);
    if (hasPrev && fresh.length) out.push({ ids: fresh.map((e) => e.id), lv: 'info', msg: '전년도 예산이 없는 세부항목 ' + fresh.length + '개 — K-에듀파인에 먼저 만들어야 할 수 있어요.' });
    const big = state.expense.filter((e) => +e.prev && Math.abs(expCur(e) - e.prev) >= 1000000 && Math.abs(expCur(e) - e.prev) / e.prev >= 0.5);
    if (big.length) out.push({ ids: big.map((e) => e.id), lv: 'info', msg: '전년 대비 50% 이상·100만원 이상 바뀐 행 ' + big.length + '개 (#' + no(big) + ')' });
    const loose = state.expense.filter((e) => !e.onlineId && expCur(e));
    if (loose.length) out.push({ go: 'requests', lv: 'warn', msg: '예산요구서에 아직 안 들어간 줄 ' + loose.length + '개(' + fmt(sum(loose, expCur)) + '원)가 합계에 들어 있어요. 예산요구서 › 부서 현황 위 [부서별 표에 넣기]를 눌러 주세요.' });
    // 지침·감사 지적사례 규칙(data/check-rules.js): 줄이 조건에 맞는데 재원이 다르면 알려 줘요
    (window.BUDGET_CHECK_RULES || []).forEach((R) => {
      try {
        const re = (k) => (R.match && R.match[k] ? new RegExp(R.match[k]) : null); const M = { s: re('s'), item: re('item'), basis: re('basis'), cost: re('cost'), any: re('any'), alloc: re('alloc') };
        const hit = state.expense.filter((e) => expCur(e) && (!M.s || M.s.test(e.s || '')) && (!M.item || M.item.test(e.item || '')) && (!M.basis || M.basis.test(e.basis || '')) && (!M.cost || M.cost.test(e.cost || '')) && (!M.any || M.any.test([e.s, e.item, e.basis].join(' '))) && (!M.alloc || [e.alloc].concat(Array.isArray(e.allocX) ? e.allocX : []).some((n) => n && M.alloc.test(n))));
        const lv = R.lv === 'info' ? 'info' : 'warn'; // 낱말로 찾은 것이라 '오류'로 막지는 않아요
        if (R.need) { if (!hit.length) out.push({ go: 'requests', lv, msg: R.msg + (R.src ? ' (' + R.src + ')' : '') }); return; }
        if (R.ratioMax != null) {
          // 같은 세부사업 안에서: 비목 조건만 뺀 줄 합계(사업 전체) 대비 맞는 줄 합계
          const base = state.expense.filter((e) => expCur(e) && (!M.s || M.s.test(e.s || '')) && (!M.item || M.item.test(e.item || '')) && (!M.any || M.any.test([e.s, e.item, e.basis].join(' '))) && (!M.alloc || [e.alloc].concat(Array.isArray(e.allocX) ? e.allocX : []).some((n) => n && M.alloc.test(n))));
          const gs = {}; base.forEach((e) => { const g = gs[e.s || ''] = gs[e.s || ''] || { all: 0, rows: [] }; g.all += expCur(e); }); hit.forEach((e) => { const g = gs[e.s || '']; if (g) g.rows.push(e); });
          Object.keys(gs).forEach((k) => { const g = gs[k]; const used = sum(g.rows, expCur); const cap = Math.floor(g.all * R.ratioMax); if (used > cap) out.push({ ids: g.rows.map((e) => e.id), lv, msg: R.msg + ' — ' + (k || '세부사업 없음') + ': 최대 ' + fmt(cap) + '원인데 ' + fmt(used) + '원이에요. ' + fmt(used - cap) + '원을 감액하세요' + (R.src ? ' (' + R.src + ')' : '') }); });
          return;
        }
        const bad = hit.filter((e) => (R.fund && (e.fund || '일반재원').split(':')[0] !== R.fund) || (R.noAlloc && e.alloc) || (R.max != null && expCur(e) > R.max) || (R.unitMax != null && (+e.price || 0) > R.unitMax) || R.tip);
        if (bad.length) out.push({ ids: bad.map((e) => e.id), lv, msg: R.msg + ' — ' + bad.length + '줄' + (R.src ? ' (' + R.src + ')' : '') });
      } catch (er) { /* 규칙 하나가 잘못돼도 나머지는 계속 */ }
    });
    CHECK_RULES.forEach((fn) => { try { (fn({ state, guide, expCur, revAmount, revFund, fmt, sum }) || []).forEach((c) => out.push(c)); } catch (er) { /* 무시 */ } });
    out.forEach((c) => { c.msg = String(c.msg).replace(/\s*\(#[^)]*\)/, ''); });
    const reserve = sum(state.expense.filter((e) => e.cost === '예비비'), expCur);
    out.push({ lv: 'info', msg: reserve ? '예비비 ' + fmt(reserve) + '원 (세출의 ' + (et ? ((reserve / et) * 100).toFixed(1) : 0) + '%)' : '예비비가 없어요. 학교 여건에 맞게 검토하세요.' });
    return out;
  }
  // 점검 결과를 누르면: 그 행들만 세출 표에 모아 보여 주거나, 고칠 화면으로 가요
  let lastChecks = [];
  let focusIds = null;
  function goCheck(i) {
    const c = lastChecks[i]; if (!c) return;
    if (c.ids && c.ids.length) {
      focusIds = { ids: new Set(c.ids), label: c.msg.replace(/\s*\(#.*$/, '').replace(/ —.*$/, '') };
      openRows({ ids: c.ids.map((id) => { const e = state.expense.find((x) => x.id === id); return e && e.onlineId; }).filter(Boolean), label: focusIds.label });
      focusIds = null;
    } else if (c.go) showTab(c.go);
  }
  /* 검토·총괄 대시보드: ① 수지 한 줄 ② 재원 카드 ③ 순수 운영비 ④ 통합교부 배부액과 다른 사업 */
  const expCat = (e) => { if (isDeferred(e)) return 'defer'; const f = e.fund || '일반재원'; if (f.indexOf('인건비') === 0) return 'pay'; if (f.indexOf('수익자부담') === 0) return 'fee'; if (f !== '일반재원') return 'etc'; if (e.alloc) return 'alloc'; return /\(인건비\)\s*$/.test(e.dept || '') || LABOR_RE.test((costByName[e.cost] || {}).code || '') ? 'labor' : 'pure'; };
  function dashData() {
    const G = {}; ['pay', 'fee', 'etc', 'alloc', 'labor', 'pure', 'defer'].forEach((k) => { G[k] = { cur: 0, prev: 0, rows: [] }; });
    state.expense.forEach((e) => { const g = G[expCat(e)]; g.rows.push(e); if (g === G.defer) { g.cur += expReq(e); return; } g.cur += expCur(e); g.prev += prevB(e); });
    const R = { pay: 0, fee: 0, etc: 0, gen: 0 };
    state.revenue.forEach((r) => { const f = revFund(r); const k = f.indexOf('인건비') === 0 ? 'pay' : f.indexOf('수익자부담') === 0 ? 'fee' : f === '일반재원' ? 'gen' : 'etc'; R[k] += revAmount(r); });
    const linked = allocLinkedSums();
    // mix: 학교 돈을 일부러 보태 쓰는 사업(행정실이 표시) → 배부액을 넘긴 돈은 '학교 돈 보탬'으로 자체 운영비에서 셈해요
    const al = state.allocs.map((a) => { const amt = +a.amount || 0; const exp = linked[a.name] || 0; const ov = Math.max(0, exp - amt); return { name: a.name, amt, exp, mix: !!a.mix, under: Math.max(0, amt - exp), over: a.mix ? 0 : ov, mixOver: a.mix ? ov : 0 }; });
    const aTot = sum(al, (a) => a.amt); const aExp = sum(al, (a) => a.exp); const under = sum(al, (a) => a.under); const over = sum(al, (a) => a.over); const mixOver = sum(al, (a) => a.mixOver);
    const ownRev = R.gen - aTot; const ownExp = G.pure.cur + G.labor.cur + G.alloc.cur - (aExp - over);
    const overOwn = ownExp - G.pure.cur - G.labor.cur; // 통합교부 배부액을 넘겨 편성해 자체 운영비에서 나가는 돈
    const dept = {}; const subs = {};
    G.pure.rows.forEach((e) => { const d = e.dept || '부서 없음'; const x = dept[d] = dept[d] || { name: d, cur: 0, prev: 0, ids: [] }; x.cur += expCur(e); x.prev += prevB(e); if (e.onlineId) x.ids.push(e.onlineId);
      const k = d + ' › ' + (e.s || '미분류'); const y = subs[k] = subs[k] || { name: k, d: 0, ids: [] }; y.d += expCur(e) - prevB(e); if (e.onlineId) y.ids.push(e.onlineId); });
    return { G, R, al, aTot, aExp, aUsed: aExp - over - mixOver, under, over, mixOver, ownRev, ownExp, overOwn, pureCap: ownRev - G.labor.cur - mixOver,
      depts: (() => { const od = state.deptOrder || state.depts.map((d) => d.name); const ix = (n) => { const i = od.indexOf(n); return i < 0 ? 999 : i; }; return Object.values(dept).filter((x) => x.cur || x.prev).sort((a, b) => ix(a.name) - ix(b.name) || b.cur - a.cur); })(), subs: Object.values(subs).filter((x) => x.d).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)),
      rt: revTotal(), et: expTotal(), prevT: sum(state.expense, prevB) };
  }
  /** 조정대상 계산식의 항: 재원마다 '세입 − 세출'(+ 증액 필요, − 감액 필요). 더하면 조정대상 */
  function adjParts(x) {
    x = x || dashData();
    return [
      { k: 'alloc', v: x.under - x.over, off: !!(x.under || x.over), sub: x.under || x.over ? [x.al.filter((a) => a.under || a.over).length + '개 사업', x.under ? W.alloc.more + ' ' + fE(x.under) : '', x.over ? W.alloc.less + ' ' + fE(x.over) : ''].filter(Boolean).join(' · ') : '' },
      { k: 'own', v: x.ownRev - x.G.pure.cur - x.G.labor.cur - x.mixOver, sub: x.mixOver ? AS.replace(/사업$/, '') + '에 학교 돈 보탬 ' + fmt(x.mixOver) + ' 포함' : '' },
      { k: 'pay', v: x.R.pay - x.G.pay.cur }, { k: 'fee', v: x.R.fee - x.G.fee.cur }, { k: 'etc', v: x.R.etc - x.G.etc.cur }
    ];
  }
  const nBadOf = (checks) => (checks || runChecks()).filter((c) => c.lv === 'bad').length;
  /** 맨 위 한 문장(js/words.js). 검토·총괄 · 세입 · 예산요구서 · 휴대폰이 같은 기능을 써요 */
  const sayOf = (x, checks) => W.say({ rt: x.rt, et: x.et, bad: nBadOf(checks), won: (n) => (window.Won ? window.Won.w(n) : fE(n) + '원') });
  const adjEq = (x0, opt) => { if (!window.AdjEq) return ''; const x = x0 || dashData(); const o = opt || {}; return window.AdjEq.html(adjParts(x), Object.assign({ an: AS, total: x.rt - x.et, say: o.say || sayOf(x).html }, o)); };
  /** 통합교부 사업에 학교 돈을 일부러 보태 쓰는지(행정실 표시). 예산요구서도 같은 값을 써요 */
  function setAllocMix(names, on) {
    names = [].concat(names); const list = state.allocs.filter((x) => names.includes(x.name) && !!x.mix !== !!on); if (!list.length) return;
    list.forEach((a) => { if (on) a.mix = true; else delete a.mix; }); save(); refreshAfterMix();
    toast('"' + names[0] + '"' + (names.length > 1 ? ' 등' : '') + (on ? ': ' + W.alloc.set + '을 넘긴 돈을 학교 돈 보탬(학교 자체 운영비)으로 셈해요.' : ': 다시 ' + W.alloc.set + '에 맞출 사업으로 셈해요.'), { label: '되돌리기', fn: () => setAllocMix(list.map((a) => a.name), !on) });
  }
  function refreshAfterMix() { if (curTab === 'review') renderReview(); if (curTab === 'revenue') paintRevSum(); }
  let dashIds = [];
  function renderDash(checks) {
    const el = $('#dash'); if (!el) return; const x = dashData(); dashIds = [];
    const won = (n) => (window.Won ? window.Won.w(n) : fE(n) + '원');
    const delta = (n) => (n > 0 ? '<span class="dl up">▲ ' + fE(n) + '</span>' : n < 0 ? '<span class="dl down">▼ ' + fE(-n) + '</span>' : '<span class="dl">같음</span>');
    // 세입이 많으면 세출 증액, 세출이 많으면 세출 감액
    const chip = (rev, exp) => (rev === exp ? '<span class="chip ok">' + ICON.check + ' 딱 맞아요</span>' : exp > rev ? '<span class="chip bad">! ' + fE(exp - rev) + ' 감액 필요</span>' : '<span class="chip bad">! ' + fE(rev - exp) + ' 증액 필요</span>');
    const meter = (rev, exp, key) => { const m = Math.max(rev, exp, 1); const lim = Math.max(0, Math.min(100, (rev / m) * 100)); const w = Math.max(0, Math.min(100, (exp / m) * 100));
      return '<div class="meter" title="세입 ' + won(rev) + ' · 세출 ' + won(exp) + '"><i class="s-' + key + '" style="width:' + Math.min(w, lim) + '%"></i>' + (exp > rev ? '<i class="over" style="left:' + lim + '%;width:' + (w - lim) + '%"></i>' : '') + (exp > rev ? '<u style="left:' + lim + '%"></u>' : '') + '</div>'; };
    const go = (ids, label) => { dashIds.push({ ids, label }); return ' data-dash-go="' + (dashIds.length - 1) + '" role="button" tabindex="0" title="눌러서 이 줄들만 보기"'; };
    const nBad = checks.filter((c) => c.lv === 'bad').length; const nWarn = checks.filter((c) => c.lv === 'warn').length;
    const src = [
      { k: 'pay', name: '인건비', sub: '인건비 재정결함보조금으로 주는 교직원 보수', rev: x.R.pay, exp: x.G.pay.cur, prev: x.G.pay.prev },
      { k: 'alloc', name: AS + '비', sub: x.al.length + '개 사업', rev: x.aTot, exp: x.aExp, prev: null },
      { k: 'own', name: '학교 자체 운영비', sub: '기본운영비 등 학교가 정해서 쓰는 돈', rev: x.ownRev, exp: x.ownExp - x.overOwn, prev: null },
      { k: 'fee', name: '수익자부담', sub: '학부모가 내는 돈 (급식·체험학습 등)', rev: x.R.fee, exp: x.G.fee.cur, prev: x.G.fee.prev }
    ];
    if (x.R.etc || x.G.etc.cur) src.push({ k: 'etc', name: '그 밖의 재원', sub: '', rev: x.R.etc, exp: x.G.etc.cur, prev: x.G.etc.prev });
    const live = src.filter((c) => c.rev || c.exp);
    const dy = x.et - x.prevT; const say = sayOf(x, checks);
    const hero = '<div class="card dash-hero ' + (say.lv === 'up' ? 'bad' : say.lv) + '"><div class="dh-main"><span class="dh-kicker">' + esc(String(state.year || '')) + ' 본예산 · 세입과 세출 맞추기</span>' +
      '<h3>' + (say.lv === 'ok' ? '<span class="dh-ic ok">' + ICON.check + '</span>' : say.lv === 'none' ? '' : '<span class="dh-ic bad">!</span>') + '<span>' + say.html.replace(/<(\/?)b>/g, '<$1em>') + '</span></h3>' +
      adjEq(x, { say: say.html, go: { alloc: 'data-ae-go="alloc"', own: 'data-ae-go="own"' } }) + '</div>' +
      '<div class="dh-nums"><div><span>세입</span><b>' + fE(x.rt) + '</b></div><div><span>세출</span><b>' + fE(x.et) + '</b></div><div><span>작년보다</span><b>' + (x.prevT ? (dy > 0 ? '+' : dy < 0 ? '−' : '') + fE(Math.abs(dy)) + ' <small>' + ((dy / x.prevT) * 100).toFixed(1) + '%</small>' : '—') + '</b></div>' +
      '<a class="dh-todo ' + (nBad ? 'bad' : nWarn ? 'warn' : 'ok') + '" href="#check-card"><span>고칠 것</span><b>' + (nBad ? '오류 ' + nBad + '건' : nWarn ? '확인 ' + nWarn + '건' : '없음') + ' ›</b></a></div>' +
      '<div class="dh-bar" role="img" aria-label="세출이 어느 재원으로 이루어졌는지">' + live.map((c) => '<i class="s-' + c.k + '" style="flex:' + Math.max(c.exp, x.et * 0.004) + '" title="' + esc(c.name) + ' ' + won(c.exp) + ' (' + (x.et ? ((c.exp / x.et) * 100).toFixed(1) : 0) + '%)"></i>').join('') + '</div></div>';
    // 순수 운영비
    const P = x.G.pure; const pd = P.cur - P.prev; const pGap = P.cur - x.pureCap; const mx = Math.max(1, ...x.depts.map((t) => Math.max(t.cur, t.prev)));
    const pure = '<div class="card dash-pure"><h3><i class="h-dot k-own"></i>순수 운영비 <small>인건비·' + esc(AS) + '·수익자부담을 뺀 돈</small></h3>' +
      '<div class="pu-head"><div><span>올해 편성</span><b>' + fE(P.cur) + '</b></div><div><span>작년</span><b class="soft">' + fE(P.prev) + '</b></div><div><span>작년보다</span><b>' + delta(pd) + (P.prev ? ' <small>' + (pd > 0 ? '+' : '') + ((pd / P.prev) * 100).toFixed(1) + '%</small>' : '') + '</b></div></div>' +
      '<div class="pu-eq"><div><span>자체 운영비로 쓸 수 있는 돈</span><b>' + fE(x.ownRev) + '</b></div><i>−</i><div><span>자체 재원 인건비</span><b>' + fE(x.G.labor.cur) + '</b></div>' + (x.mixOver ? '<i>−</i><div><span>' + esc(AS.replace(/사업$/, '')) + '에 학교 돈 보탬</span><b>' + fE(x.mixOver) + '</b></div>' : '') + '<i>=</i><div class="res"><span>순수 운영비로 쓸 수 있는 돈</span><b>' + fE(x.pureCap) + '</b></div>' +
      '<div class="act">' + (pGap === 0 ? '<span class="chip ok">' + ICON.check + ' 딱 맞아요</span>' : '<span class="chip own-t" title="위 \'학교 자체 운영비 맞추기\'와 같은 숫자예요">' + (pGap > 0 ? '−' : '+') + fE(Math.abs(pGap)) + ' ' + (pGap > 0 ? '감액' : '증액') + ' 필요</span>') + '</div></div>' +
      (x.depts.length ? '<h4>부서별 <small>막대 = 올해 · 세로줄 = 작년 · 누르면 그 줄들만 보여요</small></h4><ul class="pu-list">' + x.depts.map((t) => '<li' + go(t.ids, '순수 운영비 · ' + t.name) + '><span class="nm">' + esc(t.name) + '</span><span class="bar2" title="올해 ' + won(t.cur) + ' · 작년 ' + won(t.prev) + '"><i class="s-own" style="width:' + (t.cur / mx) * 100 + '%"></i>' + (t.prev ? '<u style="left:' + (t.prev / mx) * 100 + '%"></u>' : '') + '</span><span class="amt">' + fE(t.cur) + '</span>' + delta(t.cur - t.prev) + '</li>').join('') + '</ul>' : '<p class="hint">아직 순수 운영비 줄이 없어요.</p>') +
      (x.subs.length ? '<h4>크게 달라진 세부사업</h4><ul class="pu-list sub">' + x.subs.slice(0, 5).map((t) => '<li' + go(t.ids, t.name) + '><span class="nm">' + esc(t.name) + '</span>' + delta(t.d) + '</li>').join('') + '</ul>' : '') + '</div>';
    // 통합교부: 배부액과 다른 사업
    const AL_SHOW = 5; // 차이가 큰 순서로 이만큼만 먼저 보여요
    const badA = x.al.filter((a) => a.amt !== a.exp).sort((a, b) => (b.under + b.over) - (a.under + a.over)); const good = x.al.length - badA.length;
    const alloc = !x.al.length ? '' : '<div class="card dash-alloc"><h3><i class="h-dot k-alloc"></i>' + esc(AS) + ' <small>' + W.alloc.set + ' ' + fE(x.aTot) + ' · ' + W.alloc.put + ' ' + fE(x.aExp) + '</small></h3>' +
      '<div class="al-sum"><div><span>' + W.alloc.more + '</span><b class="' + (x.under ? 'bad' : '') + '">' + fE(x.under) + '</b></div><div><span>' + W.alloc.less + '</span><b class="' + (x.over ? 'warn' : '') + '">' + fE(x.over) + '</b></div><div><span>딱 맞는 사업</span><b>' + good + '<small> / ' + x.al.length + '개</small></b></div>' + (x.mixOver ? '<div class="mix"><span>학교 돈 보탬</span><b>' + fE(x.mixOver) + '</b><small>자체 운영비에서</small></div>' : '') + '</div>' +
      (badA.length ? '<h4>' + W.alloc.set + '과 다른 사업 ' + badA.length + '개 <small>누르면 그 사업 줄만 보여요</small></h4><ul class="al-list' + (alOpen ? ' all' : '') + '">' + badA.map((a, i) => '<li' + (badA.length > AL_SHOW + 1 && i >= AL_SHOW ? ' class="extra"' : '') + ' data-alloc-go="' + esc(a.name) + '" role="button" tabindex="0"><span class="nm">' + esc(a.name) + '<small>' + W.alloc.set + ' ' + fE(a.amt) + ' · ' + W.alloc.put + ' ' + fE(a.exp) + '</small></span>' + (a.under ? '<span class="chip bad sm">' + W.alloc.more + ' ' + fE(a.under) + '</span>' : a.mix ? '<span class="chip mix sm" title="' + W.alloc.set + '을 넘긴 돈은 학교 자체 운영비로 셈해요">학교 돈 보탬 ' + fE(a.mixOver) + '</span><button class="link small" data-mix="' + esc(a.name) + '" data-on="0">되돌리기</button>' : '<span class="chip warn sm">' + W.alloc.less + ' ' + fE(a.over) + '</span><button class="link small" data-mix="' + esc(a.name) + '" data-on="1" title="일부러 학교 돈을 보태 쓰는 사업이면 눌러요. 넘는 돈을 학교 자체 운영비로 셈해요">학교 돈 보탬이에요</button>') + '</li>').join('') + (badA.length > AL_SHOW + 1 ? '<li class="more" data-al-more role="button" tabindex="0"><span class="m-open">' + (badA.length - AL_SHOW) + '개 더 보기 ▾</span><span class="m-close">접기 ▴</span></li>' : '') + '</ul>' : '<p class="hint">모든 사업이 ' + W.alloc.set + '과 딱 맞아요.</p>') + '</div>';
    // 재원별 카드는 아래 순수 운영비·통합교부 카드와 같은 숫자라 뺐어요(어디서 달라졌는지는 위 한 줄에)
    const cards = x.G.defer.cur ? '<p class="dash-note">목적사업비(교부 예정) ' + won(x.G.defer.cur) + '은 본예산 합계에서 빼 두었어요.</p>' : '';
    el.innerHTML = hero + cards; $('#dash-pure').innerHTML = pure; $('#dash-alloc').innerHTML = alloc;
  }
  function renderReview() {
    const rt = revTotal(); const et = expTotal(); const prevT = sum(state.expense, prevB);
    const lim = bizLimit(state.school, guide); const checks = runChecks(); const nBad = checks.filter((c) => c.lv === 'bad').length;
    renderDash(checks);
    const icon = { bad: '!', warn: '!', info: 'i', ok: ICON.check };
    lastChecks = checks;
    const nMinor = checks.filter((c) => c.lv === 'ok' || c.lv === 'info').length; const nMajor = checks.length - nMinor;
    $('#check-title').innerHTML = '고칠 것 <small>' + (nBad ? nBad + '건' : '없어요 ✓') + (nMajor > nBad ? ' · 살펴볼 것 ' + (nMajor - nBad) + '건' : '') + '</small>';
    $('#check-list').innerHTML = (nMajor ? '' : '<li class="ok"><span class="ci">' + ICON.check + '</span><span class="cm">고칠 것이 없어요.</span></li>') + checks.map((c, i) => [c, i]).sort((p, q) => ({ bad: 0, warn: 1, info: 2, ok: 3 }[p[0].lv] - { bad: 0, warn: 1, info: 2, ok: 3 }[q[0].lv])).map(([c, i], n, arr) => { const go = (c.ids && c.ids.length) || c.go; const minor = c.lv === 'ok' || c.lv === 'info';
      return (minor && (n === 0 || !(arr[n - 1][0].lv === 'ok' || arr[n - 1][0].lv === 'info')) ? '<li class="more" data-more role="button" tabindex="0"><span class="m-open">맞게 된 것·참고 ' + nMinor + '개 보기 ▾</span><span class="m-close">맞게 된 것·참고 접기 ▴</span></li>' : '') + '<li class="' + c.lv + (minor ? ' minor' : '') + (go ? ' go' : '') + '"' + (go ? ' data-check="' + i + '" role="button" tabindex="0" title="눌러서 고칠 곳으로 가기"' : '') + '><span class="ci">' + icon[c.lv] + '</span><span class="cm">' + esc(c.msg) + '</span>' + (go ? '<span class="go-arrow">' + (c.ids && c.ids.length ? c.ids.length + '행 보기 ' : '고치러 가기 ') + '›</span>' : '') + '</li>'; }).join('');
    const pol = guide.programs.map((p) => { const rows = state.expense.filter((e) => (subMeta(e.s) || {}).p === p.name); return { name: p.name, prev: sum(rows, prevB), req: sum(rows, expReq), adj: sum(rows, expAdj) }; });
    const unknown = state.expense.filter((e) => !subMeta(e.s));
    if (unknown.length) pol.push({ name: '(세부사업 미지정)', prev: sum(unknown, prevB), req: sum(unknown, expReq), adj: sum(unknown, expAdj) });
    const totAdj = sum(pol, (p) => p.adj) || 1;
    $('#sum-policy').innerHTML = '<thead><tr><th>정책사업</th><th class="num">전년도</th><th class="num">요구액</th><th class="num">조정액</th><th class="num">증감</th><th>구성비</th></tr></thead><tbody>' +
      pol.map((p) => '<tr><td>' + esc(p.name) + '</td><td class="num">' + fmt(p.prev) + '</td><td class="num">' + fmt(p.req) + '</td><td class="num">' + fmt(p.adj) + '</td><td class="num">' + diffHtml(p.adj - p.prev) + '</td><td><div class="bar"><i style="width:' + ((p.adj / totAdj) * 100).toFixed(1) + '%"></i></div><small>' + ((p.adj / totAdj) * 100).toFixed(1) + '%</small></td></tr>').join('') +
      '</tbody><tfoot><tr><td>합계</td><td class="num">' + fmt(sum(pol, (p) => p.prev)) + '</td><td class="num">' + fmt(sum(pol, (p) => p.req)) + '</td><td class="num">' + fmt(sum(pol, (p) => p.adj)) + '</td><td class="num">' + diffHtml(sum(pol, (p) => p.adj - p.prev)) + '</td><td></td></tr></tfoot>';
    const g = {};
    state.revenue.forEach((r) => { const m = revByCode[r.code]; const k = m ? m.gwan.replace(/^\w+\s*/, '') : '(과목 미지정)'; g[k] = g[k] || { prev: 0, amt: 0 }; g[k].prev += +r.prev || 0; g[k].amt += revAmount(r); });
    $('#sum-revenue').innerHTML = '<thead><tr><th>관</th><th class="num">전년도</th><th class="num">예산액</th><th class="num">구성비</th></tr></thead><tbody>' +
      Object.entries(g).map(([k, v]) => '<tr><td>' + esc(k) + '</td><td class="num">' + fmt(v.prev) + '</td><td class="num">' + fmt(v.amt) + '</td><td class="num">' + (rt ? ((v.amt / rt) * 100).toFixed(1) : 0) + '%</td></tr>').join('') +
      '</tbody><tfoot><tr><td>합계</td><td class="num">' + fmt(sum(state.revenue, (r) => +r.prev)) + '</td><td class="num">' + fmt(rt) + '</td><td></td></tr></tfoot>';
    const linked = allocLinkedSums();
    $('#sum-alloc').innerHTML = '<thead><tr><th>' + AS + '</th><th class="num">' + W.alloc.set + '</th><th class="num">' + W.alloc.put + '</th><th>상태</th></tr></thead><tbody>' +
      state.allocs.map((a) => { const l = linked[a.name] || 0; const st = l < a.amount ? '<span class="pill warn">' + W.alloc.more + ' ' + fmt(a.amount - l) + '원</span>' : l > a.amount ? (a.mix ? '<span class="pill">학교 돈 보탬 ' + fmt(l - a.amount) + '원</span>' : '<span class="pill warn">' + W.alloc.less + ' ' + fmt(l - a.amount) + '원</span>') : '<span class="pill ok">일치</span>'; return '<tr><td><button class="link alloc-go" data-alloc-go="' + esc(a.name) + '" title="예산요구서에서 이 사업의 줄을 고쳐요">' + esc(a.name) + '</button></td><td class="num">' + fmt(a.amount) + '</td><td class="num">' + fmt(l) + '</td><td>' + st + ' <button class="btn small ghost" data-alloc-go="' + esc(a.name) + '">고치러 가기 ›</button></td></tr>'; }).join('') + '</tbody>' +
      (() => {
        if (!state.allocs.length) return '';
        const tA = sum(state.allocs, (x) => +x.amount || 0); const tL = sum(state.allocs, (x) => linked[x.name] || 0);
        const lack = state.allocs.filter((x) => (linked[x.name] || 0) < x.amount); const over = state.allocs.filter((x) => !x.mix && (linked[x.name] || 0) > x.amount); const mixed = state.allocs.filter((x) => x.mix && (linked[x.name] || 0) > x.amount);
        const nLack = sum(lack, (x) => x.amount - (linked[x.name] || 0)); const nOver = sum(over, (x) => (linked[x.name] || 0) - x.amount); const nMix = sum(mixed, (x) => (linked[x.name] || 0) - x.amount);
        const parts = [];
        if (nLack) parts.push('<span class="pill warn">' + lack.length + '개 사업 ' + W.alloc.more + ' ' + fmt(nLack) + '원</span>');
        if (nOver) parts.push('<span class="pill warn">' + over.length + '개 사업 ' + W.alloc.less + ' ' + fmt(nOver) + '원</span>');
        if (nMix) parts.push('<span class="pill">' + mixed.length + '개 사업 학교 돈 보탬 ' + fmt(nMix) + '원</span>');
        if (!parts.length) parts.push('<span class="pill ok">모두 일치</span>');
        return '<tfoot><tr><td>합계 <span class="muted small">' + state.allocs.length + '개 사업</span></td><td class="num">' + fmt(tA) + '</td><td class="num">' + fmt(tL) + '</td><td>' + parts.join(' ') + '' + '</td></tr></tfoot>';
      })();
    const biz = bizUsed();
    $('#biz-limit').innerHTML = '<p>교당 ' + fmt(guide.bizLimit.perSchool) + '원 + 교직원 ' + (+state.school.staff || 0) + '명 × ' + fmt(guide.bizLimit.perStaff) + '원 + 운영위원 ' + committeeForLimit(state.school, guide) + '명(' + (state.school.committeeBasis === 'quota' ? '정원' : '현원') + (guide.bizLimit.secretary ? ', 간사 ' + (+state.school.secretary || 0) + '명 포함' : '') + ') × ' + fmt(guide.bizLimit.perCommittee) + '원 = <b>' + fmt(lim) + '원</b></p>' +
      '<div class="bar big"><i style="width:' + Math.min(100, lim ? (biz / lim) * 100 : 0) + '%" class="' + (biz > lim ? 'over' : '') + '"></i></div><p class="muted small">현재 편성 ' + fmt(biz) + '원 (' + (lim ? ((biz / lim) * 100).toFixed(0) : 0) + '%) · 업무추진비에 충당하기 위한 전용 불가</p>' + (numsEmpty().length ? '<p class="set-need">' + numsEmpty().join('·') + '가 비어 있어요. <a href="#" data-goto="settings" data-f="' + (numsEmpty()[0] === '교직원 수' ? 'staff' : 'committeeQuota') + '">학교 정보·숫자에서 입력</a></p>' : '');
  }

  /* ================= ⑦ 설정·내보내기 ================= */
  const SCHOOL_FIELDS = [
    ['office', '관할청(예산 보고처)', 'text'], ['kind', '학교급', 'text', true],
    ['classes', '학급수', 'number'], ['students', '학생수', 'number'], ['area', '가중 건물 노후면적(㎡)', 'number'],
    ['staff', '교직원 수 (' + (guide.bizLimit.staffBasis || '3. 1. 정원') + ' 기준)', 'number'], ['committeeQuota', '학교운영위원 정원', 'number'], ['committee', '학교운영위원 현원', 'number'],
    ['committeeBasis', '업무추진비 한도 운영위원 기준', 'select', false, [['quota', '정원 기준 (결원 보충 대비, 권장)'], ['current', '현원 기준']]],
    ['secretary', '학교운영위원회 간사 수 (2027부터 한도에 포함)', 'number'],
    ['basicManual', '학교기본운영비 소계(교육청 현황표 값, 원)', 'money'],
    ['wage', '학교회계직 인건비(원)', 'money'], ['utility', '공공요금 등 추가 지원(원)', 'money'], ['safety', '학교안전공제회비 공제액(원)', 'money'],
    ['priceFactor', '물가 보정계수 (1.37+누계/10)', 'number'],
    ['roundUnit', '예산액 끝자리', 'select', false, [[1, '원 단위 그대로'], [1000, '천원 미만 올림']]]
  ];
  function renderSettings() {
    $('#school-form').innerHTML = SCHOOL_FIELDS.filter((x) => x[0] !== 'basicManual' || isHigh()).map(([k, label, type, ro, opts]) => {
      const v = state.school[k]; let input;
      if (type === 'select') input = '<select data-k="' + k + '">' + opts.map(([ov, ol]) => '<option value="' + ov + '"' + (String(v) === String(ov) ? ' selected' : '') + '>' + ol + '</option>').join('') + '</select>';
      else if (type === 'money') input = '<input data-k="' + k + '" class="num" inputmode="numeric" value="' + fmt(v) + '">';
      else input = '<input data-k="' + k + '" type="' + (type === 'number' ? 'number' : 'text') + '" step="any" value="' + esc(v) + '"' + (ro ? ' readonly' : '') + '>';
      return '<label class="field"><span>' + label + '</span>' + input + '</label>';
    }).join('');
    $('#guide-info').innerHTML = '<b>' + esc(guide.title) + '</b><p class="muted small">' + esc(guide.revisedNote) + '</p><p class="muted small">세입 과목 ' + guide.revenue.length + ' · 세부사업 ' + subIndex.length + ' · 원가통계비목 ' + guide.cost.length + ' · 표준안 ' + guide.templates.length + '줄 (사립 사용 과목만)</p>' +
      (guide.changes ? '<button class="btn small" data-doc="changes">' + guide.year + ' 변경사항 ' + guide.changes.length + '건 보기</button>' : '');
  }
  function bindSettings() {
    $('#guide-info').addEventListener('click', (e) => { const b = e.target.closest('[data-doc]'); if (b) openDoc(b.dataset.doc); });
    $('#school-form').addEventListener('change', (e) => {
      const el = e.target; const k = el.dataset.k; if (!k) return; let v = el.value;
      if (['classes', 'students', 'area', 'staff', 'committee', 'committeeQuota', 'secretary', 'priceFactor', 'roundUnit'].includes(k)) v = +v || 0;
      if (['wage', 'safety', 'utility', 'basicManual'].includes(k)) { v = +String(v).replace(/[^\d]/g, '') || 0; el.value = fmt(v); }
      // 교육청 현황표와 맞던 값을 바꾸면 한 번 물어봐요 (실수로 바뀌어 금액이 달라지는 일을 막으려는 것)
      const ref = window.SCHOOL_DEFAULT['ref' + guide.year];
      if (ref && ['classes', 'students', 'area', 'wage', 'safety', 'utility', 'priceFactor', 'basicManual'].includes(k) && v !== state.school[k] && boResult().transfer === ref.transfer) {
        const after = basicOp(Object.assign({}, state.school, { [k]: v }), guide, state.allocs).transfer; const d = after - ref.transfer;
        if (d && !confirm('지금은 교육청 ' + guide.year + ' 현황표(' + fmt(ref.transfer) + '원)와 딱 맞아요.\n이 값을 바꾸면 학교기본운영비가 현황표보다 ' + fmt(Math.abs(d)) + '원 ' + (d > 0 ? '많아져요' : '적어져요') + '.\n\n그래도 바꿀까요?')) { renderSettings(); return; }
      }
      state.school[k] = v; save(); renderHeader(); renderTools(); if (k === 'basicManual' && typeof renderBasicOp === 'function') renderBasicOp();
    });
  }
  function needXLSX() { if (!window.XLSX) { toast('엑셀 라이브러리(js/vendor/xlsx-js-style.min.js)를 불러오지 못했어요.'); return false; } return true; }
  function sheet(aoa, widths, moneyCols) {
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = widths.map((w) => ({ wch: w }));
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let R = 1; R <= range.e.r; R++) (moneyCols || []).forEach((C) => { const c = ws[XLSX.utils.encode_cell({ r: R, c: C })]; if (c && typeof c.v === 'number') c.z = '#,##0'; });
    return ws;
  }
  function exportXlsx() {
    if (!needXLSX()) return;
    const fv = firstVsNow(); const wb = XLSX.utils.book_new(); const Y = state.year; const sn = state.school.name; const strip = (s) => String(s || '').replace(/^\w+\s*/, '');
    const rev = [['장', '관', '항', '목', '원가코드', '원가통계비목', '부서', '산출내역', '산출식', '예산액', '전년도예산액', '증감']].concat(state.revenue.map((r) => { const m = revByCode[r.code] || {}; const a = revAmount(r); return [strip(m.jang), strip(m.gwan), strip(m.hang), strip(m.mok), r.code, m.name || '', r.dept || '', r.basis, r.formula, a, +r.prev || 0, a - (+r.prev || 0)]; }));
    rev.push(['합계', '', '', '', '', '', '', '', '', revTotal(), sum(state.revenue, (r) => +r.prev), revTotal() - sum(state.revenue, (r) => +r.prev)]);
    XLSX.utils.book_append_sheet(wb, sheet(rev, [10, 16, 16, 18, 10, 22, 10, 30, 30, 14, 14, 14], [9, 10, 11]), '세입예산명세서');
    const ordered = state.expense.filter((e) => !isDeferred(e)).sort((a, b) => subIndex.findIndex((x) => x.s === a.s) - subIndex.findIndex((x) => x.s === b.s));
    const exp = [['정책사업', '단위사업', '세부사업', '세부항목', '원가통계비목', '산출내역', '산출식', '예산액', '전년도예산액', '증감', '부서', '담당', '재원', AS]].concat(ordered.map((e) => { const m = subMeta(e.s) || {}; const a = expAdj(e); return [m.p || '', m.u || '', e.s, e.item, e.cost, e.basis, (e.adjF && e.adjF.trim()) ? e.adjF : e.reqF, a, +e.prev || 0, a - (+e.prev || 0), e.dept, e.owner, e.fund || '일반재원', e.alloc]; }));
    exp.push(['합계', '', '', '', '', '', '', sum(state.expense, expAdj), sum(state.expense, prevB), sum(state.expense, expAdj) - sum(state.expense, prevB)]);
    XLSX.utils.book_append_sheet(wb, sheet(exp, [14, 16, 18, 16, 16, 28, 34, 14, 14, 14, 10, 8, 14, 22], [7, 8, 9]), '세출예산명세서');
    const adj = [['부서', '세부사업', '세부항목', '원가통계비목', '요구 산출식', '요구액', '조정 산출식', '조정액', '조정증감', '조정사유', '전년도']].concat(fv.rows.slice().sort((a, b) => subIndex.findIndex((x) => x.s === a.s) - subIndex.findIndex((x) => x.s === b.s)).map((r) => [r.dept, r.s, r.item, r.cost, r.f0, r.a0, r.f1 === r.f0 ? '' : r.f1, r.a1, r.a1 - r.a0, r.memo, r.prev]));
    if (fv.miss.length) adj.push(['처음 요구액이 없어 지금 금액으로 적은 부서: ' + fv.miss.join(', ')]);
    XLSX.utils.book_append_sheet(wb, sheet(adj, [10, 18, 16, 16, 34, 14, 34, 14, 14, 20, 14], [5, 7, 8, 10]), '조정내역');
    const pol = [['정책사업', '전년도', '요구액', '조정액', '증감(조정-전년)', '구성비(%)']]; const total = sum(state.expense, expAdj) || 1;
    guide.programs.forEach((p) => { const rows = state.expense.filter((e) => (subMeta(e.s) || {}).p === p.name); const a = sum(rows, expAdj); const pv = sum(rows, prevB); pol.push([p.name, pv, fv.byP(p.name), a, a - pv, +((a / total) * 100).toFixed(1)]); });
    XLSX.utils.book_append_sheet(wb, sheet(pol, [22, 14, 14, 14, 14, 10], [1, 2, 3, 4]), '정책사업별총괄');
    const dept = [['부서', '부서장', '상태', '세입 요구', '세출 요구', '전년도', '증감']].concat(deptStats().map((d) => { const q = fv.byDept(d.name); return [d.name, d.head, d.statusLabel, d.rev, q, d.prev, q - d.prev]; }));
    XLSX.utils.book_append_sheet(wb, sheet(dept, [14, 10, 10, 14, 14, 14, 14], [3, 4, 5, 6]), '부서별요구');
    const info = [[sn + ' ' + Y + '학년도 교비회계 본예산'], ['법인', state.school.corp], ['관할청', state.school.office], ['적용 지침', guide.title], ['변경지침', guide.revisedNote], ['세입 합계', revTotal()], ['세출 합계(조정)', sum(state.expense, expAdj)], ['작성일', new Date().toLocaleDateString('ko-KR')]];
    XLSX.utils.book_append_sheet(wb, sheet(info, [16, 70], [1]), '표지');
    wb.SheetNames.unshift(wb.SheetNames.pop());
    XLSX.writeFile(wb, sn + '_' + Y + '학년도_본예산.xlsx');
  }
  function exportRequestForm(only) {
    if (!needXLSX()) return;
    const order = (e) => subIndex.findIndex((x) => x.s === e.s);
    const rowsByDept = {};
    state.expense.forEach((e) => { const d = e.dept || '미지정'; (rowsByDept[d] = rowsByDept[d] || []).push(e); });
    Object.values(rowsByDept).forEach((arr) => arr.sort((a, b) => order(a) - order(b)));
    let depts = state.depts.map((d) => ({ name: d.name, head: d.head }));
    if (rowsByDept['미지정'] && !only) depts.push({ name: '미지정', head: '' });
    if (only) depts = depts.filter((d) => d.name === only);
    const wb = window.ReqForm.build({ X: XLSX, school: state.school, year: state.year, deadline: S.korDate(planDate('request')), depts, rowsByDept, subIndex, cost: guide.cost, expReq, blankRows: 15, prev: state.prevBudget });
    window.ReqForm.write(XLSX, wb, state.school.name + '_' + state.year + '_예산요구서' + (only ? '_' + only : '') + '.xlsx');
  }
  let pendingMerge = null;
  async function importRequests(files) {
    if (!needXLSX()) return;
    const changes = [];
    const keys = ['s', 'item', 'cost', 'basis', 'reqF', 'owner'];
    for (const f of files) {
      let wb;
      try { wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }); } catch (err) { toast(f.name + ' 파일을 읽지 못했어요.'); continue; }
      window.ReqForm.parse(XLSX, wb).forEach((x) => {
        if (x.id) {
          const cur = state.expense.find((e) => e.id === x.id); if (!cur) return;
          const diff = {}; keys.forEach((k) => { if (k === 'owner' && !x.fields.owner) return; if ((cur[k] || '') !== x.fields[k]) diff[k] = x.fields[k]; });
          if (Object.keys(diff).length) changes.push({ type: 'update', id: x.id, dept: x.dept || x.sheet, diff, file: f.name, locked: isLocked(cur.dept) });
        } else changes.push({ type: 'add', dept: x.dept === '미지정' ? '' : x.dept, fields: x.fields, file: f.name, locked: isLocked(x.dept) });
      });
    }
    const byId = {}; changes.filter((c) => c.type === 'update').forEach((c) => (byId[c.id] = byId[c.id] || []).push(c));
    changes.forEach((c, i) => { c.i = i; c.conflict = c.type === 'update' && byId[c.id].length > 1 && byId[c.id].some((o) => JSON.stringify(o.diff) !== JSON.stringify(c.diff)); });
    pendingMerge = changes; renderMergePreview();
  }
  function renderMergePreview() {
    const c = pendingMerge || []; const el = $('#merge-preview');
    if (!c.length) { el.innerHTML = '<p class="muted">바뀐 내용이 없어요.</p>'; return; }
    const label = { s: '세부사업', item: '세부항목', cost: '비목', basis: '산출내역', reqF: '요구 산출식', owner: '담당' };
    el.innerHTML = '<p>' + c.length + '건 변경. 반영할 항목을 고르세요.' + (c.some((x) => x.conflict) ? ' <b class="bad-text">충돌은 하나만 고르세요.</b>' : '') + (c.some((x) => x.locked) ? ' <b class="bad-text">행정실이 마감한 부서 항목은 반영되지 않아요.</b>' : '') + '</p>' +
      '<table class="grid small"><thead><tr><th></th><th>구분</th><th>파일 · 시트</th><th>내용</th></tr></thead><tbody>' +
      c.map((x) => {
        const cur = x.type === 'update' ? state.expense.find((e) => e.id === x.id) : null;
        const txt = x.type === 'update' ? Object.entries(x.diff).map(([k, v]) => label[k] + ': <s>' + esc(cur[k]) + '</s> → <b>' + esc(v) + '</b>' + (k === 'reqF' ? ' (' + fmt(evalFormula(v)) + '원)' : '')).join('<br>') : esc([x.fields.s, x.fields.item, x.fields.basis, x.fields.reqF].filter(Boolean).join(' / ')) + ' (' + fmt(evalFormula(x.fields.reqF)) + '원)';
        return '<tr class="' + (x.conflict ? 'conflict' : '') + '"><td><input type="checkbox" data-i="' + x.i + '"' + (x.conflict || x.locked ? '' : ' checked') + (x.locked ? ' disabled' : '') + '></td><td>' + (x.type === 'add' ? '새 행' : '수정') + (x.conflict ? ' · 충돌' : '') + (x.locked ? ' · 잠김' : '') + '</td><td>' + esc(x.file) + '<br><span class="muted">' + esc(x.dept) + '</span></td><td>' + txt + '</td></tr>';
      }).join('') + '</tbody></table><button class="btn primary" id="btn-apply-merge">선택한 항목 반영</button>';
    $('#btn-apply-merge').onclick = applyMerge;
  }
  function applyMerge() {
    const chosen = $$('#merge-preview input[data-i]:checked').map((el) => pendingMerge[+el.dataset.i]);
    const ids = chosen.filter((c) => c.type === 'update').map((c) => c.id);
    if (new Set(ids).size !== ids.length) { toast('같은 행의 변경을 두 개 이상 골랐어요.'); return; }
    let nu = 0; let na = 0;
    chosen.forEach((c) => {
      if (c.type === 'update') { const e = state.expense.find((x) => x.id === c.id); Object.assign(e, c.diff); const m = subMeta(e.s); e.p = m ? m.p : ''; e.u = m ? m.u : ''; nu++; }
      else { const m = subMeta(c.fields.s); state.expense.push(newExp(Object.assign({}, c.fields, { dept: c.dept, p: m ? m.p : '', u: m ? m.u : '' }))); na++; }
      const dn = c.type === 'update' ? state.expense.find((x) => x.id === c.id).dept : c.dept;
      if (dn && statusOf(dn) === 'draft') state.reqStatus[dn] = { status: 'submitted', by: dn, at: new Date().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) };
    });
    pendingMerge = null; $('#merge-preview').innerHTML = '';
    save(); toast('수정 ' + nu + '건, 새 행 ' + na + '건 반영. 해당 부서는 "' + W.state.submitted + '"으로 표시했어요.');
  }
  // 온라인 예산요구서(request.html)에서 "편성 도우미로 보내기"로 넘긴 내용 반영. 같은 행은 고치고(조정액·메모 유지) 새 행은 추가
  const HANDOFF_KEY = SITE.k('req-handoff');
  function importOnline() {
    let h = null;
    try { h = JSON.parse(localStorage.getItem(HANDOFF_KEY)); } catch (e) { h = null; }
    if (!h || !Array.isArray(h.rows)) return;
    if (+h.year !== +state.year) { toast(h.year + '학년도 온라인 요구서가 와 있어요. 위에서 학년도를 ' + h.year + '로 바꾸면 반영돼요.'); return; }
    localStorage.removeItem(HANDOFF_KEY);
    const full = !!h.full; // 요구서가 원본: 요구서에 있는 그대로 맞춰요(확정 부서도, 지운 줄도)
    const before = full ? JSON.stringify([state.expense, state.revenue, state.reqStatus, state.depts, state.reqOrig || null]) : '';
    if (full) state.reqOrig = h.orig || null; // 처음 요구액과 달라진 줄(조정 결과 문서·엑셀)
    let nu = 0; let na = 0; let nl = 0;
    h.rows.forEach((x) => {
      const cur = state.expense.find((e) => (x.srcId && e.id === x.srcId) || e.onlineId === x.id);
      if (!full && cur && isLocked(cur.dept)) { nl++; return; }
      const m = subMeta(x.s);
      const f = { s: x.s, item: x.item, cost: x.cost, basis: x.basis, reqF: x.reqF, dept: x.dept, onlineId: x.id, p: m ? m.p : '', u: m ? m.u : '' };
      if (x.owner) f.owner = x.owner;
      // 세출 탭 3칸 산출식(price·qty·qtyU·cnt·cntU)과 같은 이름으로 넘긴다
      f.alloc = x.alloc || '';   // 요구서에서 연결을 풀면 여기서도 풀려요
      f.allocX = Array.isArray(x.allocX) ? x.allocX : [];
      if (x.price != null) Object.assign(f, { price: x.price, qty: x.qty, qtyU: x.qtyU || '', cnt: x.cnt, cntU: x.cntU || '회' });
      // 요구서에서 새로 만든 줄의 작년 금액은 요구서 값을 따라가요(예전 '전년도 예산 채우기'로 겹쳐 들어간 금액도 이때 바로잡혀요)
      if (cur) { Object.assign(cur, f); if (full && x.prev != null) cur.prev = +x.prev || 0; nu++; } else { if (!full && isLocked(x.dept)) { nl++; return; } const ne = newExp(Object.assign(f, { prev: +x.prev || 0, src: 'online' })); state.expense.push(ne); applyFundMap([ne]); na++; }
    });
    // 온라인 요구서에서 이미 부서 줄에 연결한 통합교부 사업: 세출 탭에 남아 있던 한 줄짜리는 뺀다(두면 이중으로 잡힘)
    const linkedAlloc = new Set(); h.rows.forEach((x) => { if (x.alloc) linkedAlloc.add(x.alloc); (Array.isArray(x.allocX) ? x.allocX : []).forEach((n) => linkedAlloc.add(n)); });
    const nBefore = state.expense.length;
    state.expense = state.expense.filter((e) => !(e.alloc && !e.onlineId && linkedAlloc.has(e.alloc) && (full || !isLocked(e.dept))));
    if (full) {
      // 요구서에서 지운 줄은 여기서도 없애요. 작년 자료로 만든 줄을 '넣기 되돌리기' 한 경우만 다시 넣을 수 있게 남겨요
      const liveIds = new Set(h.rows.map((x) => x.id)); const gone = new Set(h.deleted || []);
      state.expense = state.expense.filter((e) => !gone.has(e.id) && (!e.onlineId || liveIds.has(e.onlineId) || (e.src === 'prev' && (delete e.onlineId, true))));
    }
    const nDup = nBefore - state.expense.length;
    // 온라인 요구서 순서(세부사업 박스·줄 순서) 그대로: 온라인 행이 있던 자리들을 그 순서로 다시 채워요
    const seq = {}; h.rows.forEach((x, i) => (seq[x.id] = x.seq != null ? x.seq : i));
    const slots = []; state.expense.forEach((e, i) => { if (e.onlineId && seq[e.onlineId] != null) slots.push(i); });
    const sorted = slots.map((i) => state.expense[i]).sort((a, b) => seq[a.onlineId] - seq[b.onlineId]);
    slots.forEach((i, k) => (state.expense[i] = sorted[k]));
    // 온라인 세입 칸 → 세입 탭 (같은 줄은 고치고, 온라인에서 없어진 줄은 뺀다)
    let nr = 0;
    if (Array.isArray(h.revenue)) {
      const byName = {}; guide.revenue.forEach((g) => { byName[String(g.name).replace(/\s/g, '')] = g.code; });
      const ids = new Set(h.revenue.map((x) => x.id));
      state.revenue = state.revenue.filter((r) => !r.onlineId || ids.has(r.onlineId));
      h.revenue.forEach((x) => {
        const f = { code: byName[String(x.name || '').replace(/\s/g, '')] || '', basis: [x.basis || x.name, x.sub ? '(' + x.sub + ')' : ''].filter(Boolean).join(' '), formula: x.formula || '', onlineId: x.id, tab: x.tab || '', name: x.name || '' };
        const cur = state.revenue.find((r) => r.onlineId === x.id);
        if (cur) { if (!cur.dirty) Object.assign(cur, f); } else state.revenue.push(Object.assign({ id: uid(), prev: +x.prev || 0, dept: '', src: 'online' }, f));
        nr++;
      });
    }
    if (!full) (h.deleted || []).forEach((id) => { const e = state.expense.find((x) => x.id === id); if (e && !isLocked(e.dept)) { e.reqF = '0원'; e.memo = (e.memo ? e.memo + ' / ' : '') + '온라인 요구서에서 삭제'; } });
    const at = new Date().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    if (full) Object.entries(h.status || {}).forEach(([name, s]) => { if (statusOf(name) !== s) state.reqStatus[name] = { status: s, by: s === 'confirmed' ? state.setup.officer || '행정실' : name, at }; });
    else Object.entries(h.status || {}).forEach(([name, s]) => { if (s === 'submitted' && statusOf(name) === 'draft') state.reqStatus[name] = { status: 'submitted', by: name, at }; if (s === 'confirmed' && statusOf(name) !== 'confirmed') state.reqStatus[name] = { status: 'confirmed', by: state.setup.officer || '행정실', at }; });
    if (full && Array.isArray(h.heads) && h.heads.length) state.deptOrder = h.heads.map((x) => x.name); // 요구서 부서 현황의 순서
    (h.heads || []).forEach((x) => { const d = state.depts.find((y) => y.name === x.name); if (d && x.head) d.head = x.head; else if (!d && x.name) state.depts.push({ id: uid(), name: x.name, head: x.head || '' }); });
    if (full) {
      if (JSON.stringify([state.expense, state.revenue, state.reqStatus, state.depts]) === before) return;
      save(); renderHeader(); if (curTab !== 'requests') renders[curTab](); else renderPrevCard();
      return;
    }
    save(); renderAll();
    toast('온라인 요구서 반영: 수정 ' + nu + '행, 새 행 ' + na + '행' + (nr ? ', 세입 ' + nr + '행' : '') + (nDup ? ', 겹치는 통합교부 줄 ' + nDup + '행 뺌' : '') + (nl ? ', 마감한 부서라 건너뜀 ' + nl + '행' : ''));
  }

  function saveFile(s, name) {
    const blob = new Blob([JSON.stringify(s || state, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = name || (state.school.name + '_' + state.year + '학년도_예산작업_' + new Date().toISOString().slice(0, 10) + '.json');
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function rollover() {
    if (!confirm(state.year + '학년도 작업을 파일로 저장한 뒤 ' + (+state.year + 1) + '학년도 작업을 시작할까요?')) return;
    saveFile();
    const n = JSON.parse(JSON.stringify(state)); n.year = +state.year + 1;
    n.expense.forEach((e) => { e.prev = expAdj(e); e.reqF = (e.adjF && e.adjF.trim()) ? e.adjF : e.reqF; e.adjF = ''; e.memo = ''; });
    n.revenue.forEach((r) => { r.prev = revAmount(r); });
    n.schedule = { plan: {}, todo: {}, fields: {} }; n.reqStatus = {}; n.stage = 'req'; n.selStep = 'guide';
    state = n; save(); renderAll(); toast(n.year + '학년도 작업을 시작했어요.');
  }

  /* ---------------- 탭 ---------------- */
  /* ---------------- 가용 예산: 일반 세입에서 통합교부 사업과 고정비를 빼고 교무 쪽에 줄 수 있는 돈 ---------------- */
  const FC = window.FixedCost;
  const fx = () => { const f = state.fixed = state.fixed || {}; f.opt = f.opt || {}; f.off = f.off || {}; f.manual = f.manual || {}; f.extra = f.extra || []; return f; };
  const availOpen = {};
  function availCalc() {
    const f = fx(); const R = FC.compute({ prev: f.prev, cur: f.cur, contracts: f.contracts, opt: f.opt, off: f.off, manual: f.manual, extra: f.extra });
    const gen = state.revenue.filter((r) => revFund(r) === '일반재원'); const rev = sum(gen, revAmount);
    const alloc = sum(state.allocs, (a) => +a.amount || 0);
    const own = state.expense.filter((e) => (e.fund || '일반재원') === '일반재원' && !e.alloc);
    const office = sum(own.filter((e) => /^행정실/.test(e.dept || '')), expCur);
    // 교감선생님 조정 화면은 부서의 모든 줄을 더해 견줘요 → 교무 쪽 부서에 있는 통합교부 사업 줄만큼은 얹어서 보내요
    const allocT = sum(state.expense.filter((e) => e.alloc && !/^행정실/.test(e.dept || '')), expCur);
    const avail = rev - alloc - R.total;
    return { R, rev, nRev: gen.length, alloc, avail, allocT, send: avail + allocT, reqOffice: office, reqOther: sum(own, expCur) - office };
  }
  const fyOf = (p) => (p && p.from ? (+p.from.slice(5) >= 3 ? +p.from.slice(0, 4) : +p.from.slice(0, 4) - 1) : 0);
  function renderAvail() {
    const el = $('#avail-body'); if (!el || !FC) return;
    const f = fx(); const c = availCalc(); const o = Object.assign({}, FC.DEFAULTS, f.opt);
    const has = !!(f.prev && f.prev.lines);
    $('#avail-sum').innerHTML = '<div><span>일반 세입</span><b>' + fmt(c.rev) + '</b></div><div><span>− ' + AS + '</span><b>' + fmt(c.alloc) + '</b></div><div><span>− 고정비</span><b>' + (has || c.R.total ? fmt(c.R.total) : '?') + '</b></div>' +
      '<div class="' + (c.avail < 0 ? 'off' : 'ok') + '"><span>= 교무 쪽 가용 예산</span><b>' + (has || c.R.total ? fmt(c.avail) : '?') + '</b></div>' +
      '<p>' + (!has && !c.R.total ? '아래에 지출 파일을 올리면 고정비를 계산해요.' : !c.rev ? '세입 탭에 일반 세입(기본운영비 등)을 먼저 넣어 주세요.' : c.avail < 0 ? '고정비가 세입보다 ' + fmt(-c.avail) + '원 많아요. 고정비를 ' + fmt(-c.avail) + '원 감액하세요.' : c.allocT ? '교감선생님 조정 화면은 ' + AS + ' 줄도 함께 세니까, 교무 쪽 부서의 ' + AS + ' ' + fmt(c.allocT) + '원을 더한 <b>' + fmt(c.send) + '원</b>을 보내요.' : '이 금액을 교감선생님 조정 화면의 가용 예산으로 보낼 수 있어요.') +
      (has && c.avail > 0 ? ' <button class="btn small primary" id="btn-avail-send">교감선생님 조정 화면에 보내기</button>' : '') + '</p>';
    const upBtn = (id, label, done, primary) => '<label class="btn' + (primary ? ' primary' : ' small') + '">' + label + '<input type="file" id="' + id + '" accept=".xlsx,.xls" hidden></label>' + (done ? '<span class="muted small">' + done + '</span>' : '');
    const span = (p) => p.from.replace('-', '.') + '.~' + p.to.replace('-', '.') + '. · ' + fmt(p.n) + '건';
    let html = '<div class="card av-files"><div class="av-file"><b>① 지난 학년도 지출</b>' + upBtn('file-av-prev', has ? '다시 올리기' : '지출결의목록 파일 올리기', has ? span(f.prev) + '에서 고정비 ' + f.prev.lines.length + '가지를 추렸어요' : '', !has) + '</div>' +
      '<div class="av-file"><b>② 올해 지출 <i>선택</i></b>' + upBtn('file-av-cur', f.cur ? '다시 올리기' : '올리기', f.cur ? span(f.cur) : '전기·수도가 올해 얼마나 늘었는지 반영해요') + '</div>' +
      '<div class="av-file"><b>③ 공공요금·용역 목록 <i>선택</i></b>' + upBtn('file-av-con', f.contracts ? '다시 올리기' : '올리기', f.contracts ? f.contracts.length + '건 · 지출에 빠진 계약이 있는지 볼 때 써요' : '지출에 빠진 계약이 있는지 볼 때 써요') + '</div>' +
      '<p class="hint small">에듀파인에서 엑셀로 받은 파일을 그대로 올리면 돼요. 파일은 이 컴퓨터 밖으로 나가지 않고, 고정비로 추린 줄의 합계만 남겨요.' + (has && f.prev.simple ? ' 제목만 있는 목록이라 <b>제목과 유형으로</b> 추렸어요. 잘못 들어갔거나 빠진 줄은 아래에서 체크하거나 직접 넣으세요.' : '') + '</p></div>';
    if (has || f.contracts || f.extra.length) {
      const optIn = (k, label, unit, w) => '<label class="pay-opt"><span>' + label + '</span><input data-av-opt="' + k + '" value="' + (k === 'reserve' ? fmt(o[k]) : esc(o[k])) + '" inputmode="decimal" style="width:' + (w || 52) + 'px"><i>' + unit + '</i></label>';
      html += '<div class="card av-opts">' + optIn('util', '전기·수도 요금 인상', '%') + optIn('contract', '용역·수수료 물가', '%') + optIn('upkeep', '수선 물가', '%') + optIn('reserve', '예비로 남길 돈', '원', 110) + '<span class="muted small">비율을 바꾸면 아래 금액이 바로 다시 계산돼요</span></div>';
      const py = fyOf(f.prev); const showCur = !!f.cur;
      // 행정실 요구서에 같은 이름의 줄이 딱 하나 있으면 그 줄에 산출식을 그대로 넣을 수 있게 해요
      const cands = state.expense.filter((e) => e.onlineId && /^행정실/.test(e.dept || ''));
      const reqNote = (L) => { if (!L.on || !L.amount) return ''; const m = cands.filter((e) => FC.sameName(L.name, e.basis || '') || FC.sameName(L.name, e.item || '')); if (m.length !== 1) return ''; const a = expCur(m[0]);
        return '<div class="av-req">요구서 줄 <b>' + esc(m[0].basis || m[0].item) + '</b> ' + fmt(a) + '원 · ' + (a === L.amount ? '같아요 ✓' : '<a href="#" data-av-fill="' + esc(m[0].onlineId) + '">이 산출식으로 바꾸기</a>') + '</div>'; };
      html += c.R.groups.map((g) => {
        if (!g.lines.length) return '';
        const nOn = g.lines.filter((L) => L.on).length; const open = availOpen[g.id] != null ? availOpen[g.id] : false;
        return '<details class="card fold av-g" data-av-g="' + g.id + '"' + (open ? ' open' : '') + '><summary><b>' + esc(g.name) + '</b><span class="muted small">' + nOn + '줄' + (nOn < g.lines.length ? ' · 꺼 둔 줄 ' + (g.lines.length - nOn) : '') + '</span><span class="av-tot">' + fmt(g.total) + '원</span><span class="fold-more" data-open="접기">열기</span></summary>' +
          '<div class="table-wrap"><table class="av-table"><thead><tr><th></th><th>내용</th><th class="num">' + (py ? py + '학년도 실적' : '지난 실적') + '</th>' + (showCur ? '<th class="num">올해 지금까지</th>' : '') + '<th>단가 × 수량 × 횟수</th><th class="num">' + state.year + '학년도</th><th>어떻게 계산했나</th></tr></thead><tbody>' +
          g.lines.map((L) => '<tr data-av-k="' + esc(L.key) + '"' + (L.on ? '' : ' class="av-off"') + '><td><input type="checkbox" data-av-on' + (L.on ? ' checked' : '') + ' aria-label="넣기"></td>' +
            '<td>' + (L.src === 'extra' ? '<input data-av-xn="' + L.xi + '" value="' + esc(L.name) + '" placeholder="내용">' : esc(L.name) + (L.src === 'contract' ? ' <span class="chip">계약 목록</span>' : '')) + (L.warn ? '<div class="av-warn">' + esc(L.warn) + '</div>' : '') + '</td>' +
            '<td class="num">' + (L.last == null ? '' : fmt(L.last)) + '</td>' + (showCur ? '<td class="num">' + (L.cur == null ? '' : fmt(L.cur)) + '</td>' : '') +
            '<td class="av-f' + (L.manual ? ' manual' : '') + '"><input class="num" data-av-f="price" value="' + fmt(L.fill.price) + '" inputmode="numeric" aria-label="단가"><i>원 ×</i><input class="num n" data-av-f="qty" value="' + esc(L.fill.qty) + '" inputmode="decimal" aria-label="수량"><input class="u" data-av-f="qtyU" value="' + esc(L.fill.qtyU) + '" aria-label="수량 단위"><i>×</i><input class="num n" data-av-f="cnt" value="' + esc(L.fill.cnt) + '" inputmode="decimal" aria-label="횟수"><input class="u" data-av-f="cntU" value="' + esc(L.fill.cntU) + '" aria-label="횟수 단위"></td>' +
            '<td class="num av-amt"><b>' + fmt(L.amount) + '</b></td>' +
            '<td class="small muted">' + (L.manual ? '직접 고친 값 · <a href="#" data-av-auto>계산값 ' + fmt(L.auto) + '원으로</a>' : esc(L.how)) + (L.src === 'extra' ? ' <a href="#" data-av-xdel="' + L.xi + '">지우기</a>' : '') + reqNote(L) + '</td></tr>').join('') +
          '</tbody></table></div><div class="av-add"><button class="btn small ghost" data-av-add="' + g.id + '">+ 줄 직접 넣기</button></div></details>';
      }).join('');
      const empty = c.R.groups.filter((g) => !g.lines.length);
      if (empty.length) html += '<div class="av-more"><span class="muted small">파일에 없는 돈 직접 넣기</span>' + empty.map((g) => '<button class="btn small ghost" data-av-add="' + g.id + '">+ ' + esc(g.name) + '</button>').join('') + '</div>';
      html += '<p class="hint small av-ref">참고로 지금 예산요구서의 학교 자체 운영비(' + AS + '·인건비·목적사업 뺀 것)는 행정실 <b>' + fmt(c.reqOffice) + '</b>원, 그 밖 부서 <b>' + fmt(c.reqOther) + '</b>원이에요. 고정비 합계(' + fmt(c.R.total) + '원)가 행정실 요구액과 많이 다르면 빠진 줄이 있는지 보세요.</p>';
    }
    const ae = document.activeElement; const keep = ae && ae.closest && ae.closest('#avail-body') && ae.dataset ? (ae.dataset.avOpt ? '[data-av-opt="' + ae.dataset.avOpt + '"]' : ae.dataset.avXn ? '[data-av-xn="' + ae.dataset.avXn + '"]' : ae.dataset.avF && ae.closest('tr') ? 'tr[data-av-k="' + CSS.escape(ae.closest('tr').dataset.avK) + '"] [data-av-f="' + ae.dataset.avF + '"]' : null) : null;
    el.innerHTML = html;
    if (keep) { const t = $(keep, el); if (t) { t.focus(); if (t.select) t.select(); } }
  }
  async function loadAvailFile(kind, file) {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      const f = fx();
      if (kind === 'con') {
        const list = FC.parseContracts(aoa); if (!list) { toast('공공요금·용역 목록 파일이 아닌 것 같아요. 계약(용역)명·계약금액 칸이 있어야 해요.'); return; }
        f.contracts = list; toast('계약 ' + list.length + '건을 읽었어요.');
      } else {
        const p = FC.parseSpend(aoa); if (!p) { toast('지출 파일이 아닌 것 같아요. 결의일자·제목·지급금액 칸이 있어야 해요.'); return; }
        if (!p.lines.length) { toast('이 파일에서 고정비로 볼 지출을 찾지 못했어요.'); return; }
        if (kind === 'prev') { f.prev = p; f.off = {}; f.manual = {}; } else f.cur = p;
        toast(fmt(p.n) + '건을 읽어 고정비 ' + p.lines.length + '가지를 추렸어요.');
      }
      f.at = new Date().toISOString(); save(); renderAvail();
    } catch (er) { toast('파일을 읽지 못했어요: ' + er.message); }
  }
  function bindAvail() {
    const el = $('#avail-body'); if (!el) return;
    el.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset && d.dataset.avG) availOpen[d.dataset.avG] = d.open; }, true);
    el.addEventListener('change', (e) => {
      const t = e.target; const f = fx();
      if (/^file-av-/.test(t.id)) { if (t.files[0]) loadAvailFile(t.id.slice(8), t.files[0]); t.value = ''; return; }
      const tr = t.closest('tr[data-av-k]'); const k = tr && tr.dataset.avK; const n = +String(t.value).replace(/[^\d.]/g, '') || 0;
      if (t.dataset.avOpt) f.opt[t.dataset.avOpt] = n;
      else if ('avOn' in t.dataset && k) f.off[k] = !t.checked;
      else if (t.dataset.avXn != null && f.extra[+t.dataset.avXn]) f.extra[+t.dataset.avXn].name = t.value.trim();
      else if (t.dataset.avF && k) { const v = (q) => $('[data-av-f="' + q + '"]', tr).value.trim(); const nn = (q) => +v(q).replace(/[^\d.]/g, '') || 0; f.manual[k] = { price: nn('price'), qty: nn('qty'), qtyU: v('qtyU') || '식', cnt: nn('cnt'), cntU: v('cntU') || '회' }; }
      else return;
      save(); setTimeout(renderAvail, 0); // 다음 칸으로 넘어간 뒤에 다시 그려 입력 흐름이 끊기지 않게
    });
    el.addEventListener('click', (e) => {
      const t = e.target; const f = fx();
      if (t.dataset.avAdd) { e.preventDefault(); f.extra.push({ g: t.dataset.avAdd, name: '', amount: 0 }); availOpen[t.dataset.avAdd] = true; save(); renderAvail(); const i = $('[data-av-xn="' + (f.extra.length - 1) + '"]', el); if (i) i.focus(); return; }
      if (t.dataset.avXdel != null) { e.preventDefault(); f.extra[+t.dataset.avXdel] = null; save(); renderAvail(); return; }
      if (t.dataset.avFill) { e.preventDefault(); const tr = t.closest('tr'); const L = [].concat(...availCalc().R.groups.map((g) => g.lines)).find((x) => x.key === tr.dataset.avK); if (L) revSend({ rq: 'payfill', label: '가용 예산', rows: [Object.assign({ id: t.dataset.avFill }, L.fill)] }); return; }
      if ('avAuto' in t.dataset) { e.preventDefault(); delete f.manual[t.closest('tr').dataset.avK]; save(); renderAvail(); }
    });
    $('#avail-sum').addEventListener('click', (e) => {
      if (e.target.id !== 'btn-avail-send') return;
      const c = availCalc(); if (c.avail > 0) revSend({ rq: 'cap-set', amount: c.send });
    });
  }
  const renders = { tools: renderTools, progress: renderProgress, requests: renderRequests, basicop: renderBasicOp, avail: renderAvail, pay: renderPay, revenue: renderRevenue, expense: renderExpense, review: renderReview, settings: renderSettings };
  let curTab = 'progress';
  /** 예산요구서 탭의 '모든 줄'(또는 한 부서)을 열어요. 세출 탭이 하던 일은 요구서 안으로 옮겼어요 */
  function openRows(m) {
    showTab('requests');
    const on = document.querySelector('[data-req-mode="online"]'); if (on && !on.classList.contains('on')) on.click();
    const fr = document.getElementById('req-frame'); if (!fr) return;
    const send = () => { try { fr.contentWindow.postMessage(Object.assign({ rq: 'goto' }, m || {}), location.origin); } catch (er) { /* 무시 */ } };
    if (fr.dataset.ready === '1') send(); else { let n = 0; const t = setInterval(() => { if (fr.dataset.ready === '1' || ++n > 40) { clearInterval(t); send(); } }, 250); }
  }
  function showTab(t) {
    if (t === 'expense') { openRows({}); return; }
    // 기본운영비는 세입 화면 안으로 합쳤어요(펼친 상태로 열기)
    if (t === 'basicop') { t = 'revenue'; const f = $('#bo-fold'); if (f) f.open = true; }
    if (!renders[t]) t = 'progress';
    curTab = t;
    $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $('#btn-tools').classList.toggle('on', ['tools', 'settings', 'avail', 'pay'].includes(t));
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + t));
    // 요구서 안의 창(부서 상세 등)이 열린 채 다른 탭으로 가면 맨 위가 흐린 채 남지 않게 해요
    const rqm = t === 'requests' && window.__rqModal === true; document.body.classList.toggle('rq-blur', rqm); document.body.classList.toggle('modal-open', rqm);
    renders[t]();
    try { sessionStorage.setItem(SITE.k('tab'), t); } catch (e) { /* 무시 */ }
    // 주소 끝(#expense 등)을 탭과 맞춰 두면 브라우저 '뒤로 가기'가 이전 탭으로 돌아가요.
    if (location.hash.slice(1) !== t) history.pushState(null, '', '#' + t);
    window.scrollTo({ top: 0 });
  }
  /* ---------------- 테마: 라이트 · 다크 · 시스템 ---------------- */
  function applyTheme(m) {
    if (m === 'light' || m === 'dark') document.documentElement.dataset.theme = m; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(SITE.k('theme'), m); } catch (e) { /* 무시 */ }
    $$('#theme-seg button').forEach((b) => { const on = b.dataset.themeSet === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    const tb = $('#btn-theme'); if (tb) tb.title = '화면 테마: ' + ({ light: '라이트', dark: '다크', system: '시스템 설정' }[m] || '시스템 설정') + ' (누르면 바뀌어요)';
  }
  /** 협의회비 한도에 쓰는 숫자 중 빈 것 */
  const numsEmpty = () => { const sc = state.school || {}; const a = []; if (!(+sc.staff)) a.push('교직원 수'); if (!(+(sc.committeeBasis === 'current' ? sc.committee : sc.committeeQuota) || +sc.committee)) a.push('운영위원 수'); return a; };
  /** 행정실 도구 › 학교 정보·숫자를 열고 그 칸으로 가요 */
  function goSettings(f) {
    showTab('settings');
    setTimeout(() => { const el = document.querySelector('#school-form [data-k="' + (f || 'staff') + '"]'); if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true }); const l = el.closest('.field'); if (l) { l.classList.add('flash'); setTimeout(() => l.classList.remove('flash'), 2400); } }, 80);
  }
  /* ================= 행정실 도구 ================= */
  function renderTools() {
    const sc = state.school;
    const tb = document.querySelector('[data-tool="settings"]'); if (tb) { const em = numsEmpty(); tb.classList.toggle('need', !!em.length); let w = tb.querySelector('.need-note'); if (em.length) { if (!w) { w = document.createElement('em'); w.className = 'need-note'; tb.appendChild(w); } w.textContent = em.join('·') + ' 비어 있음'; } else if (w) w.remove(); }
    const bt = $('#btn-tools'); if (bt) bt.classList.toggle('need', !!numsEmpty().length);
    const ts = $('#tool-school-sum'); if (ts) ts.textContent = (sc.name || '학교') + ' · ' + (+sc.classes || 0) + '학급 · 학생 ' + (+sc.students || 0) + '명 · 교직원 ' + (+sc.staff || 0) + '명';
    sizeSegOn();
  }
  /** 요구서 안의 화면(관리·조정)을 열어요 */
  /** 행정실 도구 › 복원점: 요구서 화면 위에 복원점 창을 띄워요 */
  function openSnapPoints() {
    showTab('requests');
    const on = document.querySelector('[data-req-mode="online"]'); if (on && !on.classList.contains('on')) on.click();
    const fr = document.getElementById('req-frame'); if (!fr) return;
    const send = () => { try { fr.contentWindow.postMessage({ rq: 'snap-open' }, location.origin); } catch (er) { /* 무시 */ } };
    if (fr.dataset.ready === '1') send(); else { let n = 0; const t = setInterval(() => { if (fr.dataset.ready === '1' || ++n > 40) { clearInterval(t); send(); } }, 250); }
  }
  function openReqView(v) {
    showTab('requests');
    const fr = document.getElementById('req-frame'); if (!fr) return;
    const go = () => { try { fr.contentWindow.location.hash = '#' + v; } catch (er) { /* 무시 */ } };
    if (fr.dataset.ready === '1') go(); else { let n = 0; const t = setInterval(() => { if (fr.dataset.ready === '1' || ++n > 40) { clearInterval(t); go(); } }, 250); }
  }
  function bindTools() {
    const toolClick = (e) => {
      const g = e.target.closest('[data-hub-go],[data-tool]'); if (!g) return;
      const t = g.dataset.hubGo || g.dataset.tool; e.preventDefault();
      if (t === 'admin' || t === 'mid') openReqView(t);
      else if (t === 'snap') openSnapPoints();
      else if (t === 'basicop') showTab('basicop');
      else if (t === 'offline') { showTab('requests'); const b = document.querySelector('[data-req-mode-set="offline"]'); if (window.ReqEmbed && window.ReqEmbed.setMode) window.ReqEmbed.setMode('offline'); }
      else if (t === 'wizard') openWizard();
      else showTab(t);
    };
    $('#tab-tools').addEventListener('click', toolClick);
    $('#prework').addEventListener('click', toolClick);
    const drop = $('#hub-drop');
    $('#hub-files').addEventListener('change', (e) => { const fs = Array.from(e.target.files); e.target.value = ''; if (fs.length) hubDrop(fs); });
    ['dragenter', 'dragover'].forEach((k) => drop.addEventListener(k, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((k) => drop.addEventListener(k, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => { const fs = Array.from(e.dataTransfer.files || []); if (fs.length) hubDrop(fs); });
    $('#hub-result').addEventListener('click', (e) => { const g = e.target.closest('[data-hub-go]'); if (g) { e.preventDefault(); e.stopPropagation(); openReqView(g.dataset.hubGo); } });
    // 테마: 상단 단추 하나로 라이트 → 다크 → 시스템 순서로 바꿔요
    $('#size-seg').addEventListener('click', (e) => { const b = e.target.closest('[data-size]'); if (!b) return; try { localStorage.setItem('budget-ui-size', b.dataset.size); } catch (er) { /* 무시 */ } window.applyUiSize && window.applyUiSize(); sizeSegOn(); });
  }
  function sizeSegOn() { let v = '1'; try { v = localStorage.getItem('budget-ui-size') || '1'; if (v === 'auto') v = '1'; } catch (e) { /* 무시 */ } $$('#size-seg button').forEach((b) => { const on = b.dataset.size === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }

  /* ================= 처음 설정(다른 학교용) =================
   * 학교를 고르면 교육청 현황표(전북 사립중)의 학급·학생·기본운영비·통합교부사업비가 그대로 들어가요.
   * 호남중은 지금처럼 쓰고(아무것도 바뀌지 않음), 다른 학교만 이 화면을 거쳐요. */
  const GENERIC_DEPTS = ['교무기획부', '교육연구부', '학생생활부', '진로진학부', '창의체험부', '정보부', '1학년부', '2학년부', '3학년부', '행정실'];
  const wz = { step: 0, pick: null, manual: false, q: '', f: {} };
  function openWizard(force) {
    const SP = window.SchoolProfile; if (!SP) return;
    const cur = SP.standalone && SP.saved;
    wz.step = 0; wz.manual = false; wz.q = cur ? SP.shortOf(cur.name) : '';
    wz.pick = cur && cur.from === 'list' ? (SP.find(cur.shortName)[0] || null) : null;
    wz.f = { name: cur ? cur.name : '', corp: cur ? cur.corp : '', office: cur ? cur.office : '', staff: cur ? cur.staff : '', committeeQuota: cur ? cur.committeeQuota : '', committee: cur ? cur.committee : '', depts: ((cur && cur.depts) || GENERIC_DEPTS).join('\n') };
    wz.force = !!force;
    $('#wiz').hidden = false; document.body.classList.add('modal-open'); renderWizard();
  }
  function closeWizard() { $('#wiz').hidden = true; document.body.classList.remove('modal-open'); }
  function renderWizard() {
    const SP = window.SchoolProfile; const L = window.SCHOOL_LIST || { schools: [] };
    $$('#wiz-dots li').forEach((li, i) => { li.classList.toggle('on', i === wz.step); li.classList.toggle('done', i < wz.step); });
    $('#wiz-back').style.visibility = wz.step ? 'visible' : 'hidden';
    $('#wiz-close').hidden = !!wz.force;
    $('#wiz-next').textContent = wz.step === 2 ? '시작하기' : '다음';
    $('#wiz-msg').textContent = '';
    const b = $('#wiz-body');
    if (wz.step === 0) {
      const res = wz.q ? SP.find(wz.q) : L.schools;
      b.innerHTML = '<p class="wiz-lead">학교 이름을 넣으면 <b>교육청 ' + (L.year || '') + ' 현황표</b>의 학급·학생 수와 학교기본운영비·통합교부사업비가 저절로 들어가요.</p>' +
        '<input class="wiz-search" id="wiz-q" placeholder="학교 이름 또는 지역 (예: 완산, 정읍)" value="' + esc(wz.q) + '" autocomplete="off">' +
        '<div class="wiz-list">' + (res.length ? res.slice(0, 60).map((x) => '<button class="wiz-school' + (wz.pick === x ? ' on' : '') + '" data-pick="' + esc(x.name) + '"><b>' + esc(x.name) + '</b><span>' + esc(x.region) + ' · ' + x.classes + '학급 · 학생 ' + x.students + '명</span><em>' + fmt(x.ref2027.transfer) + '원</em></button>').join('') : '<p class="muted">찾는 학교가 없어요.</p>') + '</div>' +
        '<p class="muted small">' + esc(L.kind || '') + ' ' + L.schools.length + '개교 · ' + esc(L.source || '') + '. 목록에 없는 학교(고등학교·특수학교 등)는 <button class="link" id="wiz-manual">직접 입력하기</button></p>' +
        (SP.standalone ? '<p class="muted small">원래 쓰던 학교(로그인 화면)로 돌아가려면 <button class="link" id="wiz-home">원래 학교로 돌아가기</button></p>' : '');
      const q = $('#wiz-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length);
    } else if (wz.step === 1) {
      const x = wz.pick;
      if (x && !wz.f.name) wz.f.name = x.name + '학교';
      if (x && !wz.f.office) wz.f.office = '전북특별자치도' + x.region + '교육지원청';
      const fld = (k, l, ph, type) => '<label class="field"><span>' + l + '</span><input data-wf="' + k + '" value="' + esc(wz.f[k]) + '" placeholder="' + esc(ph || '') + '"' + (type ? ' inputmode="numeric"' : '') + '></label>';
      b.innerHTML = (x ? '<div class="wiz-pick"><b>' + esc(x.name) + '</b> · ' + x.classes + '학급 · 학생 ' + x.students + '명 · 학교회계 전출액 <b>' + fmt(x.ref2027.transfer) + '원</b> · 통합교부사업 ' + x.allocs.length + '개 ' + fmt(x.ref2027.allocTotal) + '원 <span class="muted small">(교육청 현황표 값, 나중에 설정에서 고칠 수 있어요)</span></div>' : '<div class="wiz-pick muted">직접 입력: 학급·학생 수와 교육청 금액은 시작한 뒤 <b>행정실 도구 › 학교 정보</b>에서 넣어요.</div>') +
        '<div class="form-grid wiz-grid">' + fld('name', '학교명', '예: ○○중학교') + fld('corp', '학교법인', '예: 학교법인 ○○학원') + fld('office', '관할청(예산 보고처)', '예: 전북특별자치도○○교육지원청') +
        fld('staff', '교직원 수 (3. 1. 정원)', '업무추진비 한도에 써요', 1) + fld('committeeQuota', '학교운영위원 정원', '', 1) + fld('committee', '학교운영위원 현원', '', 1) + '</div>' +
        '<p class="muted small">이사장·교장 이름 같은 결재 정보는 시작한 뒤 첫 화면 "기본 정보"에서 넣어요.</p>';
    } else {
      b.innerHTML = '<p class="wiz-lead">예산을 요구할 <b>부서</b>를 한 줄에 하나씩 적어 주세요. 에듀파인 부서 이름과 같게 쓰면 나중에 옮길 때 편해요.</p>' +
        '<textarea id="wiz-depts" rows="11">' + esc(wz.f.depts) + '</textarea>' +
        '<p class="muted small">부서장·담당 선생님은 시작한 뒤 <b>행정실 도구 › 요구서 관리</b>에서 정해요. 업무분장표(.hwpx)를 올리면 한 번에 채워져요.</p>';
    }
  }
  function bindWizard() {
    const w = $('#wiz');
    w.addEventListener('input', (e) => {
      if (e.target.id === 'wiz-q') { wz.q = e.target.value; const pos = e.target.selectionStart; renderWizard(); const q = $('#wiz-q'); q.setSelectionRange(pos, pos); }
      if (e.target.dataset.wf) wz.f[e.target.dataset.wf] = e.target.value;
      if (e.target.id === 'wiz-depts') wz.f.depts = e.target.value;
    });
    w.addEventListener('click', (e) => {
      const pk = e.target.closest('[data-pick]');
      if (pk) { const SP = window.SchoolProfile; const x = (window.SCHOOL_LIST.schools || []).find((y) => y.name === pk.dataset.pick); if (wz.pick !== x) { wz.f.name = ''; wz.f.office = ''; } wz.pick = x; wz.manual = false; wz.step = 1; renderWizard(); return; }
      if (e.target.id === 'wiz-home') { if (confirm('이 컴퓨터의 ' + (state.school.name || '이 학교') + ' 작업을 지우고 원래 학교 화면으로 돌아갈까요? (필요하면 먼저 작업 파일로 저장하세요)')) { dirty = false; window.SchoolProfile.clear(); location.hash = ''; location.reload(); } return; }
      if (e.target.id === 'wiz-manual') { wz.pick = null; wz.manual = true; wz.step = 1; renderWizard(); return; }
    });
    w.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'wiz-q') { const f = w.querySelector('[data-pick]'); if (f) f.click(); } if (e.key === 'Escape' && !wz.force) closeWizard(); });
    $('#wiz-close').onclick = closeWizard;
    $('#wiz-back').onclick = () => { if (wz.step) { wz.step--; renderWizard(); } };
    $('#wiz-next').onclick = () => {
      const msg = (t) => ($('#wiz-msg').textContent = t);
      if (wz.step === 0) { if (!wz.pick && !wz.manual) { msg('학교를 골라 주세요.'); return; } wz.step = 1; renderWizard(); return; }
      if (wz.step === 1) { if (!String(wz.f.name || '').trim()) { msg('학교명을 넣어 주세요.'); return; } wz.step = 2; renderWizard(); return; }
      const depts = String(wz.f.depts || '').split(/\n/).map((x) => x.trim()).filter(Boolean);
      if (!depts.length) { msg('부서를 하나 이상 넣어 주세요.'); return; }
      const SP = window.SchoolProfile;
      const extra = { name: wz.f.name.trim(), corp: String(wz.f.corp || '').trim(), office: String(wz.f.office || '').trim(), staff: +String(wz.f.staff).replace(/[^\d]/g, '') || 0, committeeQuota: +String(wz.f.committeeQuota).replace(/[^\d]/g, '') || 0, committee: +String(wz.f.committee).replace(/[^\d]/g, '') || 0, depts };
      const prof = wz.pick ? SP.fromList(wz.pick, extra) : SP.blank(extra);
      const had = (state.expense || []).length || (state.revenue || []).length;
      if (had && !confirm('이 컴퓨터에 있던 편성 작업(' + (state.school.name || '') + ')을 지우고 ' + prof.name + '(으)로 새로 시작해요.\n먼저 작업 파일을 저장할까요? [확인]을 누르면 저장한 뒤 시작해요.')) return;
      if (had) { try { saveFile(); } catch (er) { /* 무시 */ } }
      SP.apply(prof, true);
      try { clearTimeout(saveTimer); } catch (er) { /* 무시 */ }
      dirty = false;
      location.hash = '#progress'; location.reload();
    };
  }
  function renderAll() { renderHeader(); renders[curTab](); }

  function init() {
    $('#alloc-title').textContent = AN; $('#alloc-sum-title').textContent = AS + ' 편성 현황';
    state.expense.forEach(syncF3); // 산출식 세 칸 값을 채워 둬요(온라인 요구서와 같은 형식)
    renderHeader();
    bindProgress(); bindTimelineDrag(); bindRequests(); bindBasicOp(); bindRevenue(); bindAvail(); bindExpense(); bindSettings();
    $('#btn-tools').addEventListener('click', () => showTab('tools'));
    bindTools();
    $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab); });
    document.addEventListener('click', (e) => { const a = e.target.closest('[data-tab-go]'); if (a) { e.preventDefault(); showTab(a.dataset.tabGo); } });
    window.BudgetApp = { showTab, openWizard };
    // 로고: 처음 화면(편성 진행)으로, 다음 할 일 단계를 열어 둬요.
    $('#brand').addEventListener('click', (e) => {
      e.preventDefault();
      const nx = S.STEPS.find((x) => !stepDone(x)); if (nx) { state.selStep = nx.id; save(); }
      showTab('progress');
    });
    $('#btn-undo').onclick = undo; $('#btn-redo').onclick = redo;
    $$('[data-undo]').forEach((b) => (b.onclick = b.dataset.undo === 'redo' ? redo : undo));
    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
      // 글자를 고치는 중이면 입력칸 자체의 되돌리기를 써요
      const a = document.activeElement;
      if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/checkbox|radio|file|button/.test(a.type)))) return;
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redo(); else undo();
    });
    hist.last = snap(); updateUndoButtons();
    window.addEventListener('popstate', () => { const h = location.hash.slice(1); if (renders[h] && h !== curTab) showTab(h); });
    let theme = 'system';
    try { theme = localStorage.getItem(SITE.k('theme')) || SITE.theme; } catch (e) { /* 무시 */ }
    applyTheme(theme);
    $('#theme-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-theme-set]'); if (b) applyTheme(b.dataset.themeSet); });
    $('#year-select').addEventListener('change', (e) => {
      state.year = +e.target.value;
      if (pickGuide(state.year) !== guide) { // 다른 학년도 지침으로 바꿔야 하면 저장 후 다시 연다
        try { clearTimeout(saveTimer); writeNow(); } catch (err) { /* 무시 */ }
        location.reload(); return;
      }
      save(); renderAll();
    });
    $('#btn-save-file').onclick = () => { saveFile(); toast('작업파일을 저장했어요.'); };
    $('#file-load').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const s = JSON.parse(await f.text()); if (s.v !== 1) throw new Error(); state = migrate(s);
        if (pickGuide(state.year) !== guide) { clearTimeout(saveTimer); writeNow(); location.reload(); return; }
        save(); renderAll(); toast('작업파일을 불러왔어요.');
      } catch (err) { toast('이 도우미의 작업파일이 아니에요.'); }
      e.target.value = '';
    });
    $('#btn-export-xlsx').onclick = exportXlsx;
    $('#btn-export-req').onclick = () => exportRequestForm();
    // 표 머리행이 상단바 바로 아래에 붙도록 상단바 높이를 CSS에 알려 줘요.
    const topbar = document.querySelector('.topbar');
    const setTopbarH = () => document.documentElement.style.setProperty('--topbar-h', topbar.offsetHeight + 'px');
    setTopbarH();
    if (window.ResizeObserver) new ResizeObserver(setTopbarH).observe(topbar);
    $('#file-req').addEventListener('change', (e) => { importRequests(Array.from(e.target.files)); e.target.value = ''; });
    $('#btn-rollover').onclick = rollover;
    $('#check-list').addEventListener('click', (e) => { if (e.target.closest('[data-more]')) { $('#check-list').classList.toggle('all'); return; } const li = e.target.closest('[data-check]'); if (li) goCheck(+li.dataset.check); });
    const allocGo = (n) => { const ids = state.expense.filter((x) => x.onlineId && (x.alloc === n || (Array.isArray(x.allocX) && x.allocX.includes(n)))).map((x) => x.onlineId);
      if (ids.length) openRows({ ids, label: n }); else { openRows({ view: 'all' }); toast('"' + n + '"은(는) 아직 연결된 줄이 없어요. 전체 화면 아래 통합교부사업 표에서 부서 줄에 연결해 주세요.'); } };
    const dashGo = (e) => { const mx = e.target.closest('[data-mix]'); if (mx) { setAllocMix(mx.dataset.mix, mx.dataset.on === '1'); return true; } const mo = e.target.closest('[data-al-more]'); if (mo) { alOpen = !alOpen; mo.parentNode.classList.toggle('all', alOpen); return true; } const a = e.target.closest('[data-alloc-go]'); if (a) { allocGo(a.dataset.allocGo); return true; } const g = e.target.closest('[data-dash-go]'); if (g) { const m = dashIds[+g.dataset.dashGo]; if (m && m.ids.length) openRows({ ids: m.ids, label: m.label }); return true; } return false; };
    ['#dash-pure', '#dash-alloc'].forEach((q) => { $(q).addEventListener('click', dashGo); $(q).addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-alloc-go],[data-dash-go],[data-al-more]')) { e.preventDefault(); dashGo(e); } }); });
    const aeGo = (e) => { const a = e.target.closest('[data-ae-go]'); if (!a) return false; const c = $(a.dataset.aeGo === 'alloc' ? '#dash-alloc' : '#dash-pure'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); return true; };
    $('#dash').addEventListener('click', (e) => { if (aeGo(e)) return; const t = e.target.closest('.dh-todo'); if (t) { e.preventDefault(); const c = $('#check-card'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } dashGo(e); });
    $('#dash').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-alloc-go],[data-dash-go],[data-ae-go]')) { e.preventDefault(); if (!aeGo(e)) dashGo(e); } });
    window.addEventListener('beforeprint', () => { document.querySelectorAll('#tab-review details').forEach((dt) => { dt.open = true; }); const cl = $('#check-list'); if (cl) cl.classList.add('all'); });
    $('#check-list').addEventListener('keydown', (e) => { if (e.target.matches('[data-more]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('#check-list').classList.toggle('all'); return; } const li = e.target.closest('[data-check]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); goCheck(+li.dataset.check); } });
    $('#sum-alloc').addEventListener('click', (e) => {
      const b = e.target.closest('[data-alloc-go]'); if (!b) return; const n = b.dataset.allocGo;
      const ids = state.expense.filter((x) => x.onlineId && (x.alloc === n || (Array.isArray(x.allocX) && x.allocX.includes(n)))).map((x) => x.onlineId);
      if (ids.length) openRows({ ids, label: n }); else { openRows({ view: 'all' }); toast('"' + n + '"은(는) 아직 연결된 줄이 없어요. 전체 화면 아래 통합교부사업 표에서 부서 줄에 연결해 주세요.'); }
    });
    $('#btn-print').onclick = () => { showTab('review'); setTimeout(() => window.print(), 100); };
    if (!SITE.wipe) { const rc = $('#btn-reset').closest('.card'); if (rc) { const h = $('h3', rc); const p = $('p', rc); if (h) h.textContent = '초기화'; if (p) p.textContent = '이 브라우저에 저장된 작업을 지우고 ' + SITE.short + ' 기본값으로 다시 시작합니다.'; $('#btn-reset').textContent = '처음부터 다시'; } }
    $('#btn-reset').onclick = () => {
      // 서버 자료를 지우지 않는 학교(호남중 입력 기간): 이 브라우저 작업만
      if (!SITE.wipe) { if (confirm('이 브라우저의 작업을 지우고 처음부터 시작할까요?')) { state = defaultState(); save(); renderAll(); toast('초기화했어요.'); } return; }
      const t = prompt('사전 작업에 올린 자료, 부서·부서장, 예산요구서 줄, 통합교부 연결을 모두 지우고 처음부터 시작해요.\n선생님 로그인 명단은 그대로 둬요. 지우기 직전 상태는 복원점으로 남겨요.\n\n계속하려면 지우기 라고 적어 주세요.');
      if ((t || '').trim() !== '지우기') { if (t != null) toast('지우지 않았어요.'); return; }
      const local = () => { state = defaultState(); Object.keys(localStorage).filter((k) => k.startsWith(SITE.k('alloc-auto-')) || k.startsWith(SITE.k('autoseed-'))).forEach((k) => localStorage.removeItem(k)); save(); renderAll(); };
      const fr = document.getElementById('req-frame');
      if (!fr || !window.ReqEmbed) { local(); toast('처음부터 다시 시작해요.'); return; }
      toast('지우는 중이에요…');
      const done = (e) => { if (e.origin !== location.origin || !e.data || e.data.rq !== 'wiped') return; window.removeEventListener('message', done); local(); toast(e.data.ok ? '모두 지웠어요(요구서 ' + e.data.n + '줄). 사전 작업에서 파일을 다시 올려 주세요.' : '이 브라우저 자료만 지웠어요. 요구서 자료는 관리자 로그인 뒤 다시 눌러 주세요.'); };
      window.addEventListener('message', done);
      revSend({ rq: 'wipe-year' });
    };
    $('#doc-close').onclick = closeDoc; $('#doc-hwpx').onclick = downloadHwpx; $('#doc-print').onclick = printDoc;
    $('#doc-modal').addEventListener('click', (e) => { if (e.target.id === 'doc-modal') closeDoc(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#doc-modal').hidden) closeDoc(); });
    // 고친 내용이 남아 있을 때만 적어요. (예전 화면을 닫으면서 다른 창의 새 값을 덮어쓰던 문제)
    window.addEventListener('beforeunload', () => { if (!dirty) return; try { clearTimeout(saveTimer); writeNow(); } catch (e) { /* 무시 */ } });
    window.addEventListener('storage', (e) => { if (e.key === STORE_KEY && e.newValue) adoptNewer(e.newValue); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNewer(); });
    window.addEventListener('focus', checkNewer);
    let t = location.hash.slice(1);
    if (!renders[t]) { try { t = sessionStorage.getItem(SITE.k('tab')) || 'progress'; } catch (e) { t = 'progress'; } }
    history.replaceState(null, '', '#' + t);
    state.stage = 'req'; // 조정 단계는 세출 탭과 함께 없앴어요
    showTab(t);
    bindWizard();
    // 다른 학교로 들어왔는데 아직 학교를 고르지 않았으면 처음 설정부터
    const SP = window.SchoolProfile;
    if (SP && ((SP.standalone && !SP.saved) || new URLSearchParams(location.search).get('setup'))) openWizard(SP.standalone && !SP.saved);
    if (!state.savedAt) save();
    importOnline();
    window.addEventListener('storage', (e) => { if (e.key === HANDOFF_KEY && e.newValue) importOnline(); });
    // 온라인 요구서(같은 탭 안 창)가 보내는 부탁: 알림 띄우기, 세부사업별 부서 정하기
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-req-go]'); if (!b) return; const f = document.getElementById('req-frame'); try { if (f && f.contentWindow) f.contentWindow.location.hash = '#' + b.dataset.reqGo; } catch (er) { /* 무시 */ } });
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || !e.data.rq || !e.source) return;
      const reply = (m) => { try { e.source.postMessage(Object.assign({ rq: '' }, m), location.origin); } catch (er) { /* 무시 */ } };
      if (e.data.rq === 'toast') toast(e.data.msg, e.data.label ? { label: e.data.label, fn: () => reply({ rq: 'toast-act', id: e.data.id }) } : null);
      if (e.data.rq === 'set-depts') {
        const map = {}; Object.entries(e.data.map || {}).forEach(([k, v]) => (map[pbKey(k)] = v)); let n = 0;
        state.expense.forEach((x) => { const d = map[pbKey(x.s || x.item)]; if (d && !x.dept && !isLocked(d)) { x.dept = d; n++; } });
        save(); try { clearTimeout(saveTimer); writeNow(); } catch (er) { /* 무시 */ }
        if (curTab === 'expense') renderExpense();
        reply({ rq: 'depts-set', n });
      }
      if (e.data.rq === 'view') { document.querySelectorAll('[data-req-go]').forEach((b) => b.classList.toggle('on', b.dataset.reqGo === e.data.v)); ['req-go-n', 'tool-admin-n'].forEach((id) => { const bn = document.getElementById(id); if (bn) { bn.hidden = !e.data.n; bn.textContent = e.data.n || ''; bn.title = '승인을 기다리는 로그인 요청 ' + (e.data.n || 0) + '건'; } }); }
      if (e.data.rq === 'go-settings') goSettings(e.data.f);
      if (e.data.rq === 'staff-fill' && +e.data.n > 0 && !(+state.school.staff)) { state.school.staff = +e.data.n; save(); renderTools(); toast('교직원 수를 로그인 명단 인원 ' + e.data.n + '명으로 넣었어요. 3월 1일 정원과 다르면 학교 정보·숫자에서 고쳐 주세요.', { label: '고치기', fn: () => goSettings('staff') }); }
      if (e.data.rq === 'ready') { const f0 = document.getElementById('req-frame'); if (f0) f0.dataset.ready = '1'; hubAsk(); }
      if (e.data.rq === 'hub-duty-cand') { closeHubPop(); openReqView('admin'); }
      if (e.data.rq === 'hub-duty-bad') { const nm = String(e.data.name || ''); toast(nm + ' 파일은 업무분장표가 아닌 것 같아요. 부서와 부장 이름이 있는 업무분장표 한글 파일(.hwpx)을 올려 주세요.'); const r = $('#hub-result'); if (r) { r.hidden = false; r.insertAdjacentHTML('beforeend', '<li class="bad"><b>' + esc(nm) + '</b> 업무분장표가 아니라서 넣지 않았어요</li>'); } }
      if (e.data.rq === 'hub-state') { hubInfo = { cat: e.data.cat || null, heads: Array.isArray(e.data.heads) ? e.data.heads : null }; try { localStorage.setItem(SITE.k('hub-info'), JSON.stringify(hubInfo)); } catch (er) { /* 무시 */ } if (curTab === 'progress') renderPrevCard(); }
      if (e.data.rq === 'snap-local' && e.data.raw) { let o = null; try { o = JSON.parse(e.data.raw); } catch (er) { o = null; } if (o && o.v === 1 && +o.year === +state.year) { const keepSel = state.selStep; state = migrate(o); if (!state.selStep) state.selStep = keepSel; hist.undo = []; hist.redo = []; hist.last = null; dirty = true; save(); clearTimeout(saveTimer); writeNow(); renderAll(); updateUndoButtons(); } }
      if (e.data.rq === 'alloc-mix' && Array.isArray(e.data.ns)) setAllocMix(e.data.ns.map(String), !!e.data.on);
      if (e.data.rq === 'fill-done') toast('행정실 요구서 ' + e.data.n + '줄을 이 산출식으로 바꿨어요. 되돌리려면 예산요구서 탭에서 되돌리기를 누르세요.');
      if (e.data.rq === 'cap-done') toast('교감선생님 조정 화면의 가용 예산을 ' + fmt(e.data.amount) + '원으로 정했어요.' + (e.data.prev ? ' (전에는 ' + fmt(e.data.prev) + '원)' : ''));
      if (e.data.rq === 'show-prev') { showTab('progress'); $('#prework').classList.remove('folded'); const c = $('#hub-prev'); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); } }
      if (e.data.rq === 'req-mode') { const b = document.querySelector('[data-req-mode="' + e.data.mode + '"]'); if (b) b.click(); }
    });
    window.addEventListener('focus', importOnline);
  }
  /** 저절로 채우는 학교(SITE.auto)만: 열 때 재원 구분을 다시 맞춰요(세부사업 이름 때문에 잘못 잡힌 수익자부담 되돌리기, 섞인 세부항목 나누기).
   *  사람이 세입 탭에서 고른 과목(feePick)은 그대로 */
  function fixFundAuto() {
    if (!SITE.auto || !state.fundMap) return;
    let n = 0;
    state.expense.forEach((e) => {
      if (lineFund(e)) return;
      if (!/^수익자부담:|^목적사업비$/.test(e.fund || '') || (state.feePick && state.feePick[fundKey(e.s, e.item)])) return;
      const f = settleFundOf(e); if (f !== e.fund) { e.fund = f; n++; }
    });
    Object.keys(state.fundMap).forEach((k) => { const x = state.fundMap[k]; if (x && x.settle) x.fee = settleFundOf({ s: k.split('|')[0], item: k.split('|').slice(1).join('|') }) === '목적사업비' ? 0 : 1; });
    n += applyFundMap().n;
    if (n) { save(); renderAll(); }
  }
  window.__app = { get state() { return state; }, runChecks, boResult, revTotal, expTotal, deptStats, progress };
  init();
  try { fixFundAuto(); } catch (e) { /* 재원 구분은 사전 작업에서 다시 올려도 돼요 */ }
  pubOwnRev();
})();
