/* 호남중 교비회계 본예산 편성 도우미 - 화면 로직 */
(function () {
  'use strict';
  const { evalFormula, roundUnit, basicOp, bizLimit, committeeCount, fundOfRevenue, isSettlementFund, fmt } = window.Calc;
  const S = window.Schedule;
  const STORE_KEY = 'honam-budget-v1';
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').replace(/[\s․·•]/g, '');
  const uid = () => Math.random().toString(36).slice(2, 9);

  /* ---------------- 지침 데이터 ---------------- */
  let guide = window.GUIDES['jb-private-2026'];
  const subIndex = []; // {p,u,s,desc,items,note}
  function buildIndex() {
    subIndex.length = 0;
    guide.programs.forEach((p) => p.units.forEach((u) => u.subs.forEach((s) => subIndex.push({ p: p.name, u: u.name, s: s.name, desc: s.desc, items: s.items, note: s.note }))));
  }
  buildIndex();
  const costByName = {};
  guide.cost.forEach((c) => { costByName[c.name] = c; });
  const revByCode = {};
  guide.revenue.forEach((r) => { revByCode[r.code] = r; });
  const LABOR_RE = /^A10/; // 인건비 목

  function templatesFor(sub) {
    const k = norm(sub);
    return guide.templates.filter((t) => norm(t.s) === k);
  }

  /* ---------------- 상태 ---------------- */
  function defaultState() {
    const sd = JSON.parse(JSON.stringify(window.SCHOOL_DEFAULT));
    return {
      v: 1,
      year: 2027,
      guideId: guide.id,
      school: {
        name: sd.name, corp: sd.corp, office: sd.office, kind: sd.kind,
        classes: sd.classes, students: sd.students, area: sd.area, staff: sd.staff, committee: sd.committee, committeeQuota: sd.committeeQuota, committeeBasis: sd.committeeBasis,
        wage: sd.wage, safety: sd.safety, priceFactor: guide.basicOp.priceFactor, roundUnit: 1
      },
      refDoc: guide.sources[0].replace(' 2026학년도 사학기관 예산편성 및 운영지침 안내', ''),
      schedule: { plan: {}, done: {} },
      allocs: sd.allocs.map((a) => ({ id: uid(), name: a.name, amount: a.amount, dept: a.dept })),
      revenue: [],
      expense: [],
      stage: 'req',
      savedAt: null
    };
  }

  let state = load() || defaultState();
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s && s.v === 1 ? migrate(s) : null;
    } catch (e) {
      return null;
    }
  }
  function migrate(s) {
    const d = defaultState();
    s.school = Object.assign({}, d.school, s.school || {});
    ['staff', 'committee', 'committeeQuota'].forEach((k) => { if (!+s.school[k]) s.school[k] = d.school[k]; });
    if (!s.school.corp || /○○/.test(s.school.corp)) s.school.corp = d.school.corp;
    s.schedule = s.schedule || d.schedule;
    s.allocs = s.allocs || d.allocs;
    s.revenue = s.revenue || [];
    s.expense = s.expense || [];
    s.stage = s.stage || 'req';
    return s;
  }
  let saveTimer = null;
  function save() {
    $('#save-state').textContent = '저장 중…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      state.savedAt = new Date().toISOString();
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(state));
        $('#save-state').textContent = '자동저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      } catch (e) {
        $('#save-state').textContent = '브라우저 저장 불가: 작업파일로 저장하세요';
      }
    }, 400);
  }

  function toast(msg, action) {
    const t = $('#toast');
    t.innerHTML = esc(msg) + (action ? ' <button class="link">' + esc(action.label) + '</button>' : '');
    t.classList.add('show');
    if (action) $('button', t).onclick = () => { action.fn(); t.classList.remove('show'); };
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), action ? 7000 : 2600);
  }

  /* ---------------- 금액 계산 ---------------- */
  const ru = () => +state.school.roundUnit || 1;
  function revAmount(r) { const v = evalFormula(r.formula); return v == null ? 0 : roundUnit(v, ru()); }
  function expReq(e) { const v = evalFormula(e.reqF); return v == null ? 0 : roundUnit(v, ru()); }
  function expAdj(e) {
    if (e.adjF == null || String(e.adjF).trim() === '') return expReq(e);
    const v = evalFormula(e.adjF); return v == null ? 0 : roundUnit(v, ru());
  }
  function expCur(e) { return state.stage === 'adj' ? expAdj(e) : expReq(e); }
  const sum = (arr, f) => arr.reduce((a, x) => a + (f(x) || 0), 0);
  const revTotal = () => sum(state.revenue, revAmount);
  const expTotal = () => sum(state.expense, expCur);

  function revFund(r) { return fundOfRevenue(r.code, guide); }
  function fundOptions() {
    const set = new Set(['일반재원', '인건비재정결함보조금', '목적사업비']);
    state.revenue.forEach((r) => set.add(revFund(r)));
    state.expense.forEach((e) => e.fund && set.add(e.fund));
    return Array.from(set);
  }

  /* ---------------- 공통 렌더 ---------------- */
  function renderHeader() {
    $('#hdr-school').textContent = state.school.name || '학교';
    $('#hdr-guide').textContent = guide.title + ' · ' + guide.revisedNote.split(':')[0];
    const ys = $('#year-select');
    if (!ys.options.length) {
      for (let y = 2026; y <= 2031; y++) ys.add(new Option(y + '학년도', y));
    }
    ys.value = state.year;
    const b = $('#year-banner');
    if (+state.year !== guide.year) {
      b.hidden = false;
      b.innerHTML = '<b>' + state.year + '학년도</b> 편성 중입니다. ' + state.year + '학년도 지침이 아직 들어오지 않아 <b>' + guide.year + '학년도 지침(2026. 5. 변경 포함)</b>의 과목·단가로 계산합니다. 새 지침이 나오면 단가와 기본운영비를 꼭 다시 확인하세요.';
    } else b.hidden = true;
  }

  /* ---------------- ① 학교정보 ---------------- */
  const SCHOOL_FIELDS = [
    ['name', '학교명', 'text'], ['corp', '학교법인명', 'text'], ['office', '관할청(예산 보고처)', 'text'], ['kind', '학교급', 'text', true],
    ['classes', '학급수', 'number'], ['students', '학생수', 'number'], ['area', '가중 건물 노후면적(㎡)', 'number'],
    ['staff', '교직원 수(업무추진비 한도용, 3. 1. 정원 기준)', 'number'], ['committeeQuota', '학교운영위원 정원', 'number'], ['committee', '학교운영위원 현원', 'number'],
    ['committeeBasis', '업무추진비 한도에 쓸 운영위원 수', 'select', false, [['quota', '정원 기준'], ['current', '현원 기준']]],
    ['wage', '학교회계직 인건비(원)', 'money'], ['safety', '학교안전공제회비 공제액(원)', 'money'],
    ['priceFactor', '표준기본경비 물가 보정계수 (1.37+물가상승률누계/10)', 'number'],
    ['roundUnit', '예산액 끝자리', 'select', false, [[1, '원 단위 그대로'], [1000, '천원 미만 올림']]]
  ];
  function renderSchool() {
    $('#school-form').innerHTML = SCHOOL_FIELDS.map(([k, label, type, ro, opts]) => {
      const v = state.school[k];
      let input;
      if (type === 'select') input = '<select data-k="' + k + '">' + opts.map(([ov, ol]) => '<option value="' + ov + '"' + (String(v) === String(ov) ? ' selected' : '') + '>' + ol + '</option>').join('') + '</select>';
      else if (type === 'money') input = '<input data-k="' + k + '" class="num" inputmode="numeric" value="' + fmt(v) + '">';
      else input = '<input data-k="' + k + '" type="' + (type === 'number' ? 'number' : 'text') + '" step="any" value="' + esc(v) + '"' + (ro ? ' readonly' : '') + '>';
      return '<label><span>' + label + '</span>' + input + '</label>';
    }).join('');
    $$('#school-form [data-k]').forEach((el) => {
      el.addEventListener('change', () => {
        const k = el.dataset.k;
        let v = el.value;
        if (['classes', 'students', 'area', 'staff', 'committee', 'committeeQuota', 'priceFactor', 'roundUnit'].includes(k)) v = +v || 0;
        if (['wage', 'safety'].includes(k)) { v = +String(v).replace(/[^\d]/g, '') || 0; el.value = fmt(v); }
        state.school[k] = v;
        save(); renderHeader();
      });
    });
    $('#guide-info').innerHTML =
      '<p><b>' + esc(guide.title) + '</b></p><p class="small">' + esc(guide.revisedNote) + '</p>' +
      '<ul class="small">' + guide.sources.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul>' +
      '<p class="small">세입 과목 ' + guide.revenue.length + '개, 세출 세부사업 ' + subIndex.length + '개, 원가통계비목 ' + guide.cost.length + '개, 표준안 ' + guide.templates.length + '줄이 들어 있습니다(사립 사용 과목만).</p>' +
      '<details class="small"><summary>예산 이·전용 제한 (변경지침 반영)</summary><ul>' + guide.transferRules.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ul></details>';
  }

  /* ---------------- ② 일정 ---------------- */
  function scheduleVars() {
    const Y = +state.year;
    const vars = {
      '학교': state.school.name, '법인': state.school.corp, '학년도': Y, '다음해': Y + 1, '관련': state.refDoc,
      '교육청': state.school.office, '세입합계': fmt(revTotal()) || '○○○'
    };
    S.STEPS.forEach((st) => { vars['계획:' + st.id] = S.korDate(planDate(st)); });
    return vars;
  }
  function planDate(st) { return state.schedule.plan[st.id] || S.toWeekday(st.plan(+state.year)); }
  function renderSchedule() {
    $('#ref-doc').value = state.refDoc;
    const Y = +state.year;
    const vars = scheduleVars();
    $('#schedule-list').innerHTML = S.STEPS.map((st, i) => {
      const p = planDate(st);
      const dl = st.deadline ? st.deadline(Y) : null;
      const dd = S.dday(dl || p);
      const late = dl && p > dl;
      const done = !!state.schedule.done[st.id];
      const ddTxt = dd == null ? '' : dd === 0 ? 'D-day' : dd > 0 ? 'D-' + dd : 'D+' + -dd;
      return '<article class="step' + (done ? ' done' : '') + (late ? ' late' : '') + '" data-id="' + st.id + '">' +
        '<div class="step-head"><label class="chk"><input type="checkbox" data-act="done"' + (done ? ' checked' : '') + '><span class="num">' + (i + 1) + '</span></label>' +
        '<div class="step-title"><b>' + esc(st.title) + '</b><span class="who">' + esc(st.who) + '</span></div>' +
        '<div class="step-dates">' +
        (st.legal ? '<span class="legal">법정: ' + esc(st.legal) + (dl ? ' (' + S.korDate(dl) + '까지)' : '') + '</span>' : '') +
        '<label>계획일 <input type="date" data-act="plan" value="' + p + '"></label>' +
        (done ? '<span class="badge ok">완료</span>' : '<span class="badge' + (dd != null && dd < 0 ? ' bad' : dd != null && dd <= 7 ? ' warn' : '') + '">' + ddTxt + '</span>') +
        (late ? '<span class="badge bad">법정기한 지남</span>' : '') +
        '</div></div>' +
        '<div class="step-body"><div class="basis">근거: ' + esc(st.basis) + '</div>' +
        '<ul class="todo">' + st.todo.map((t) => '<li>' + esc(S.fill(t, vars)) + '</li>').join('') + '</ul>' +
        '<details><summary>내부결재 문구 보기</summary>' +
        '<div class="doc"><div class="doc-title">' + esc(S.fill(st.docTitle, vars)) + '</div><pre>' + esc(S.fill(st.docBody, vars)) + '</pre></div>' +
        '</details>' +
        '<div class="copy-row"><button class="btn small" data-act="copy-title">제목 복사</button><button class="btn small" data-act="copy-body">본문 복사</button></div>' +
        '</div></article>';
    }).join('');
  }
  function bindSchedule() {
    $('#ref-doc').addEventListener('change', (e) => { state.refDoc = e.target.value; save(); renderSchedule(); });
    $('#schedule-list').addEventListener('change', (e) => {
      const art = e.target.closest('.step'); if (!art) return;
      const id = art.dataset.id;
      if (e.target.dataset.act === 'done') state.schedule.done[id] = e.target.checked;
      if (e.target.dataset.act === 'plan') state.schedule.plan[id] = e.target.value;
      save(); renderSchedule();
    });
    $('#schedule-list').addEventListener('click', (e) => {
      const act = e.target.dataset.act; if (!act || !act.startsWith('copy')) return;
      const st = S.STEPS.find((s) => s.id === e.target.closest('.step').dataset.id);
      const vars = scheduleVars();
      copyText(S.fill(act === 'copy-title' ? st.docTitle : st.docBody, vars));
    });
  }
  function copyText(t) {
    const done = () => toast('복사했습니다. K-에듀파인에 붙여넣으세요.');
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, () => fallbackCopy(t, done));
    else fallbackCopy(t, done);
  }
  function fallbackCopy(t, done) {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했습니다. 직접 선택해 복사하세요.'); }
    ta.remove();
  }

  /* ---------------- ③ 기본운영비 ---------------- */
  function boResult() { return basicOp(state.school, guide, state.allocs); }
  function janFeb(r) { return Math.ceil(((r.subtotal - r.safety) * 2) / 12 / 1000 - 1e-9) * 1000; }
  function renderBasicOp() {
    const r = boResult();
    const k = guide.basicOp.middle; const g = guide.basicOp; const s = state.school;
    const ref = window.SCHOOL_DEFAULT.ref2026;
    const isDefault = +s.classes === window.SCHOOL_DEFAULT.classes && +s.students === window.SCHOOL_DEFAULT.students;
    const row = (label, formula, v, refv) => '<tr><td>' + label + '</td><td class="small">' + formula + '</td><td class="num">' + fmt(v) + '</td><td class="num muted">' + (refv != null ? fmt(refv) : '') + '</td></tr>';
    const jf = janFeb(r);
    $('#basicop-calc').innerHTML =
      '<h3>산출 내역 <small>(천원 미만 올림)</small></h3>' +
      '<table class="grid"><thead><tr><th>구분</th><th>산식</th><th>계산값(원)</th><th>교육청 2026 현황</th></tr></thead><tbody>' +
      row('교당경비', fmt(k.perSchool) + '원', r.parts.perSchool, ref.parts.perSchool) +
      row('급당경비', fmt(k.perClass) + '원 × ' + s.classes + '학급', r.parts.perClass, ref.parts.perClass) +
      row('학생당경비', fmt(k.perStudent) + '원 × ' + s.students + '명', r.parts.perStudent, ref.parts.perStudent) +
      row('연차별 보정', '20 × ' + s.priceFactor + ' × ' + k.regConst + ' × (' + s.classes + ' + ' + r.perClassStudents.toFixed(2) + ') × 1,000', r.parts.yearly, ref.parts.yearly) +
      row('학급교육활동비', fmt(g.classActivity) + '원 × ' + s.classes + '학급', r.parts.classActivity, ref.parts.classActivity) +
      row('건물유지비', fmt(g.buildingUnit) + '원 × ' + fmt(s.area) + '㎡', r.parts.building, ref.parts.building) +
      row('학교회계직 인건비', '학교정보 입력값', r.parts.wage, ref.parts.wage) +
      '<tr class="sub"><td colspan="2">기본운영비 소계</td><td class="num">' + fmt(r.subtotal) + '</td><td class="num muted">' + fmt(ref.basicSubtotal) + '</td></tr>' +
      row('총액배분사업비', state.allocs.length + '개 사업 합계', r.allocTotal, ref.allocTotal) +
      row('(공제) 학교안전공제회비', '학교정보 입력값', -r.safety, -ref.safety) +
      '<tr class="total"><td colspan="2">학교회계 전출액</td><td class="num">' + fmt(r.transfer) + '</td><td class="num muted">' + fmt(ref.transfer) + '</td></tr>' +
      '<tr><td>　3~12월분</td><td class="small">전출액 − 1~2월분</td><td class="num">' + fmt(r.transfer - jf) + '</td><td class="num muted">' + fmt(ref.marDec) + '</td></tr>' +
      '<tr><td>　다음해 1~2월분</td><td class="small">(기본운영비 소계 − 공제) × 2/12</td><td class="num">' + fmt(jf) + '</td><td class="num muted">' + fmt(ref.janFeb) + '</td></tr>' +
      '</tbody></table>' +
      (isDefault && +state.year === 2026 && r.transfer === ref.transfer ? '<p class="ok-text">교육청 2026 현황표와 금액이 일치합니다.</p>' : '<p class="hint small">교육청 현황 열은 2026학년도 본예산 예정액입니다. ' + state.year + '학년도 학급·학생 수와 새 단가를 넣으면 계산값이 바뀝니다. 도의회 확정 후 안내되는 금액으로 2차 조정하세요.</p>') +
      '<p class="hint small">자체수입(입학금·수업료 등)이 반영되지 않은 금액입니다. 실제 교부되는 운영비재정결함보조금은 교부계획을 확인하세요.</p>';
    renderAllocTable();
  }
  function renderAllocTable() {
    const linked = allocLinkedSums();
    $('#alloc-table').innerHTML = '<thead><tr><th>사업명</th><th>교육청 부서</th><th>금액(원)</th><th>세출 연결</th><th></th></tr></thead><tbody>' +
      state.allocs.map((a) => '<tr data-id="' + a.id + '"><td><input data-k="name" value="' + esc(a.name) + '"></td><td><input data-k="dept" value="' + esc(a.dept) + '" class="w10"></td>' +
        '<td><input data-k="amount" class="num w10" value="' + fmt(a.amount) + '"></td><td class="num small">' + (linked[a.name] ? fmt(linked[a.name]) : '<span class="muted">미연결</span>') + '</td>' +
        '<td><button class="icon" data-act="del" title="삭제">×</button></td></tr>').join('') +
      '</tbody><tfoot><tr><td colspan="2">합계</td><td class="num">' + fmt(sum(state.allocs, (a) => +a.amount)) + '</td><td></td><td></td></tr></tfoot>';
  }
  function bindBasicOp() {
    $('#alloc-table').addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const a = state.allocs.find((x) => x.id === tr.dataset.id);
      const k = e.target.dataset.k;
      if (k === 'amount') a.amount = +e.target.value.replace(/[^\d]/g, '') || 0;
      else {
        if (k === 'name') state.expense.forEach((x) => { if (x.alloc === a.name) x.alloc = e.target.value; });
        a[k] = e.target.value;
      }
      save(); renderBasicOp();
    });
    $('#alloc-table').addEventListener('click', (e) => {
      if (e.target.dataset.act !== 'del') return;
      const id = e.target.closest('tr').dataset.id;
      const idx = state.allocs.findIndex((x) => x.id === id);
      const [removed] = state.allocs.splice(idx, 1);
      save(); renderBasicOp();
      toast('"' + removed.name + '" 삭제', { label: '되돌리기', fn: () => { state.allocs.splice(idx, 0, removed); save(); renderBasicOp(); } });
    });
    $('#btn-add-alloc').onclick = () => { state.allocs.push({ id: uid(), name: '새 사업', amount: 0, dept: '' }); save(); renderBasicOp(); };
  }

  /* ---------------- ④ 세입 ---------------- */
  function revOptions(sel) {
    let html = '<option value="">과목 선택</option>';
    let curGwan = null;
    guide.revenue.forEach((r) => {
      if (r.gwan !== curGwan) { if (curGwan !== null) html += '</optgroup>'; html += '<optgroup label="' + esc(r.jang.replace(/^\w+\s*/, '') + ' › ' + r.gwan.replace(/^\w+\s*/, '')) + '">'; curGwan = r.gwan; }
      html += '<option value="' + r.code + '"' + (r.code === sel ? ' selected' : '') + '>' + esc(r.name) + ' (' + r.code + ')</option>';
    });
    return html + '</optgroup>';
  }
  function renderRevenue() {
    const rows = state.revenue;
    $('#rev-table').innerHTML = '<thead><tr><th>#</th><th>세입 과목(원가통계비목)</th><th>장 › 관 › 항</th><th>산출내역</th><th>산출식</th><th>예산액</th><th>전년도</th><th>증감</th><th>재원 구분</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map((r, i) => revRowHtml(r, i)).join('') : '<tr><td colspan="10" class="empty">세입 행이 없습니다. [기본운영비 계산값 반영]이나 [+ 세입 행 추가]로 시작하세요.</td></tr>') +
      '</tbody><tfoot><tr><td colspan="5">세입 합계</td><td class="num" id="rev-total">' + fmt(revTotal()) + '</td><td class="num">' + fmt(sum(rows, (r) => +r.prev)) + '</td><td class="num">' + fmt(revTotal() - sum(rows, (r) => +r.prev)) + '</td><td colspan="2"></td></tr></tfoot>';
  }
  function revRowHtml(r, i) {
    const m = revByCode[r.code];
    const amt = revAmount(r);
    const bad = r.formula && evalFormula(r.formula) == null;
    return '<tr data-id="' + r.id + '"><td class="muted">' + (i + 1) + '</td>' +
      '<td><select data-k="code" class="w16">' + revOptions(r.code) + '</select></td>' +
      '<td class="small muted">' + (m ? esc([m.jang, m.gwan, m.hang].map((x) => x.replace(/^\w+\s*/, '')).join(' › ')) : '') + '</td>' +
      '<td><input data-k="basis" class="w16" value="' + esc(r.basis) + '"></td>' +
      '<td><input data-k="formula" class="w16' + (bad ? ' invalid' : '') + '" value="' + esc(r.formula) + '" placeholder="예) 30,000원×339명"></td>' +
      '<td class="num" data-c="amt">' + fmt(amt) + '</td>' +
      '<td><input data-k="prev" class="num w10" value="' + fmt(r.prev) + '"></td>' +
      '<td class="num" data-c="diff">' + fmt(amt - (+r.prev || 0)) + '</td>' +
      '<td class="small">' + esc(revFund(r)) + '</td>' +
      '<td><button class="icon" data-act="del" title="삭제">×</button></td></tr>';
  }
  function bindRevenue() {
    const tbl = $('#rev-table');
    tbl.addEventListener('input', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const r = state.revenue.find((x) => x.id === tr.dataset.id);
      const k = e.target.dataset.k;
      if (k === 'basis' || k === 'formula') r[k] = e.target.value;
      if (k === 'prev') r.prev = +e.target.value.replace(/[^\d-]/g, '') || 0;
      if (k === 'formula') e.target.classList.toggle('invalid', !!r.formula && evalFormula(r.formula) == null);
      $('[data-c=amt]', tr).textContent = fmt(revAmount(r));
      $('[data-c=diff]', tr).textContent = fmt(revAmount(r) - (+r.prev || 0));
      $('#rev-total').textContent = fmt(revTotal());
      save();
    });
    tbl.addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const r = state.revenue.find((x) => x.id === tr.dataset.id);
      if (e.target.dataset.k === 'code') { r.code = e.target.value; save(); renderRevenue(); }
      if (e.target.dataset.k === 'prev') { e.target.value = fmt(r.prev); renderRevenue(); }
    });
    tbl.addEventListener('click', (e) => {
      if (e.target.dataset.act !== 'del') return;
      const id = e.target.closest('tr').dataset.id;
      const idx = state.revenue.findIndex((x) => x.id === id);
      const [removed] = state.revenue.splice(idx, 1);
      save(); renderRevenue();
      toast('세입 행 삭제', { label: '되돌리기', fn: () => { state.revenue.splice(idx, 0, removed); save(); renderRevenue(); } });
    });
    $('#btn-add-rev').onclick = () => { state.revenue.push({ id: uid(), code: '', basis: '', formula: '', prev: 0 }); save(); renderRevenue(); };
    $('#btn-rev-basicop').onclick = () => {
      const r = boResult(); const jf = janFeb(r);
      let row = state.revenue.find((x) => x.src === 'basicop');
      if (!row) { row = { id: uid(), code: 'A310202', basis: '', formula: '', prev: 0, src: 'basicop' }; state.revenue.unshift(row); }
      row.code = 'A310202';
      row.basis = '학교기본운영비(총액배분사업비 포함) 3~12월분 + 다음해 1~2월분';
      row.formula = fmt(r.transfer - jf) + '원+' + fmt(jf) + '원';
      save(); renderRevenue();
      toast('운영비재정결함보조금 ' + fmt(r.transfer) + '원을 세입에 반영했습니다.');
    };
  }

  /* ---------------- ⑤ 세출 ---------------- */
  let subOptionsCache = null;
  function subOptions(sel) {
    if (!subOptionsCache) {
      let html = ''; let cur = null;
      subIndex.forEach((x) => {
        const g = x.p + ' › ' + x.u;
        if (g !== cur) { if (cur) html += '</optgroup>'; html += '<optgroup label="' + esc(g) + '">'; cur = g; }
        html += '<option value="' + esc(x.s) + '">' + esc(x.s) + '</option>';
      });
      subOptionsCache = html + '</optgroup>';
    }
    const base = '<option value="">세부사업 선택</option>' + subOptionsCache;
    return sel ? base.replace('<option value="' + esc(sel) + '">', '<option value="' + esc(sel) + '" selected>') : base;
  }
  let costAllCache = null;
  function costOptions(sub, sel) {
    if (!costAllCache) {
      let html = ''; let cur = null;
      guide.cost.forEach((c) => {
        if (c.mok !== cur) { if (cur) html += '</optgroup>'; html += '<optgroup label="' + esc(c.mok) + '">'; cur = c.mok; }
        html += '<option value="' + esc(c.name) + '">' + esc(c.name) + '</option>';
      });
      costAllCache = html + '</optgroup>';
    }
    const rec = Array.from(new Set(templatesFor(sub).map((t) => t.cost))).filter((n) => costByName[n]);
    let html = '<option value="">비목 선택</option>';
    if (rec.length) html += '<optgroup label="표준안 추천">' + rec.map((n) => '<option value="' + esc(n) + '"' + (n === sel ? ' selected' : '') + '>★ ' + esc(n) + '</option>').join('') + '</optgroup>';
    let all = costAllCache;
    if (sel && !rec.includes(sel)) all = all.replace('<option value="' + esc(sel) + '">', '<option value="' + esc(sel) + '" selected>');
    return html + all;
  }
  function subMeta(name) { return subIndex.find((x) => x.s === name); }

  function filteredExpense() {
    const q = $('#exp-search').value.trim().toLowerCase();
    const d = $('#exp-filter-dept').value; const p = $('#exp-filter-policy').value;
    return state.expense.filter((e) => {
      if (d && (e.dept || '(미지정)') !== d) return false;
      const m = subMeta(e.s);
      if (p && (!m || m.p !== p)) return false;
      if (q && ![e.s, e.item, e.basis, e.reqF, e.adjF, e.dept, e.owner, e.cost, e.alloc].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
  }
  function renderExpenseFilters() {
    const depts = Array.from(new Set(state.expense.map((e) => e.dept || '(미지정)'))).sort();
    const dsel = $('#exp-filter-dept'); const dv = dsel.value;
    dsel.innerHTML = '<option value="">전체 부서</option>' + depts.map((d) => '<option' + (d === dv ? ' selected' : '') + '>' + esc(d) + '</option>').join('');
    const psel = $('#exp-filter-policy'); const pv = psel.value;
    psel.innerHTML = '<option value="">전체 정책사업</option>' + guide.programs.map((p) => '<option' + (p.name === pv ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
    $('#dl-depts').innerHTML = Array.from(new Set(state.expense.map((e) => e.dept).filter(Boolean))).map((d) => '<option value="' + esc(d) + '">').join('');
  }
  function renderExpense() {
    renderExpenseFilters();
    const adj = state.stage === 'adj';
    $('#stage-select').value = state.stage;
    const rows = filteredExpense();
    const head = '<thead><tr><th>#</th><th>부서 / 담당</th><th>세부사업</th><th>세부항목</th><th>원가통계비목</th><th>산출내역</th>' +
      '<th>요구 산출식</th><th>요구액</th>' + (adj ? '<th>조정 산출식</th><th>조정액</th>' : '') +
      '<th>전년도</th><th>증감</th><th>재원 / 총액배분사업</th><th></th></tr></thead>';
    const fopts = fundOptions();
    const body = rows.length ? rows.map((e) => expRowHtml(e, adj, fopts)).join('') :
      '<tr><td colspan="' + (adj ? 14 : 12) + '" class="empty">' + (state.expense.length ? '조건에 맞는 행이 없습니다.' : '세출 행이 없습니다. [+ 세출 행 추가]를 누르거나, 아래 버튼으로 총액배분사업 행을 먼저 만들어 보세요.<br><button class="btn small" id="btn-seed-alloc">총액배분사업 ' + state.allocs.length + '개로 세출 행 만들기</button>') + '</td></tr>';
    $('#exp-table').innerHTML = head + '<tbody>' + body + '</tbody>';
    updateExpSum();
    const seed = $('#btn-seed-alloc');
    if (seed) seed.onclick = seedAllocRows;
  }
  function expRowHtml(e, adj, fopts) {
    const m = subMeta(e.s);
    const req = expReq(e); const cur = adj ? expAdj(e) : req;
    const badR = e.reqF && evalFormula(e.reqF) == null;
    const badA = e.adjF && evalFormula(e.adjF) == null;
    const idx = state.expense.indexOf(e) + 1;
    return '<tr data-id="' + e.id + '"' + (LABOR_RE.test((costByName[e.cost] || {}).code || '') ? ' class="labor"' : '') + '>' +
      '<td class="muted">' + idx + '</td>' +
      '<td><input data-k="dept" class="w7" list="dl-depts" value="' + esc(e.dept) + '" placeholder="부서"><input data-k="owner" class="w7" value="' + esc(e.owner) + '" placeholder="담당"></td>' +
      '<td><select data-k="s" class="w14">' + subOptions(e.s) + '</select>' + (m ? '<div class="crumb">' + esc(m.p) + ' › ' + esc(m.u) + '</div>' : '') + '</td>' +
      '<td><input data-k="item" class="w10" list="dl-item-' + e.id + '" value="' + esc(e.item) + '" placeholder="세부항목"><datalist id="dl-item-' + e.id + '">' + itemSuggestions(e.s) + '</datalist></td>' +
      '<td><select data-k="cost" class="w12">' + costOptions(e.s, e.cost) + '</select></td>' +
      '<td><input data-k="basis" class="w14" value="' + esc(e.basis) + '" placeholder="무엇을 사는지"></td>' +
      '<td><input data-k="reqF" class="w16' + (badR ? ' invalid' : '') + '" value="' + esc(e.reqF) + '"' + (adj ? ' readonly title="조정 단계에서는 요구 산출식을 바꾸지 않습니다"' : '') + ' placeholder="단가×수량×횟수"></td>' +
      '<td class="num" data-c="req">' + fmt(req) + '</td>' +
      (adj ? '<td><input data-k="adjF" class="w16' + (badA ? ' invalid' : '') + '" value="' + esc(e.adjF) + '" placeholder="비우면 요구액 그대로"></td><td class="num' + (expAdj(e) !== req ? ' changed' : '') + '" data-c="adj">' + fmt(expAdj(e)) + '</td>' : '') +
      '<td><input data-k="prev" class="num w9" value="' + fmt(e.prev) + '"></td>' +
      '<td class="num" data-c="diff">' + diffHtml(cur - (+e.prev || 0)) + '</td>' +
      '<td><select data-k="fund" class="w10">' + fopts.map((f) => '<option' + ((e.fund || '일반재원') === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select>' +
      '<select data-k="alloc" class="w10"><option value="">총액배분 아님</option>' + state.allocs.map((a) => '<option' + (e.alloc === a.name ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + '</select></td>' +
      '<td class="row-acts"><button class="icon" data-act="dup" title="아래에 복제">⧉</button><button class="icon" data-act="del" title="삭제">×</button></td></tr>';
  }
  function diffHtml(d) { return d === 0 ? '0' : '<span class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '▲' : '▼') + fmt(Math.abs(d)) + '</span>'; }
  function itemSuggestions(sub) {
    const set = new Set(templatesFor(sub).map((t) => t.item.replace(/\s+/g, '')));
    const m = subMeta(sub);
    if (m && m.items) m.items.split(/\s+/).forEach((x) => x && set.add(x));
    return Array.from(set).map((x) => '<option value="' + esc(x) + '">').join('');
  }
  function updateExpSum() {
    const rows = filteredExpense();
    const adj = state.stage === 'adj';
    $('#exp-sum').innerHTML = '보이는 행 ' + rows.length + '개 · 요구 ' + fmt(sum(rows, expReq)) + '원' + (adj ? ' · 조정 ' + fmt(sum(rows, expAdj)) + '원' : '') +
      ' · 세입 ' + fmt(revTotal()) + '원 대비 차액 <b class="' + (revTotal() - expTotal() === 0 ? 'ok-text' : 'bad-text') + '">' + fmt(revTotal() - expTotal()) + '</b>';
  }
  function bindExpense() {
    const tbl = $('#exp-table');
    tbl.addEventListener('input', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const x = state.expense.find((r) => r.id === tr.dataset.id);
      const k = e.target.dataset.k;
      if (!k || e.target.tagName === 'SELECT') return;
      if (k === 'prev') x.prev = +e.target.value.replace(/[^\d-]/g, '') || 0; else x[k] = e.target.value;
      if (k === 'reqF' || k === 'adjF') e.target.classList.toggle('invalid', !!x[k] && evalFormula(x[k]) == null);
      $('[data-c=req]', tr).textContent = fmt(expReq(x));
      const ac = $('[data-c=adj]', tr); if (ac) { ac.textContent = fmt(expAdj(x)); ac.classList.toggle('changed', expAdj(x) !== expReq(x)); }
      $('[data-c=diff]', tr).innerHTML = diffHtml(expCur(x) - (+x.prev || 0));
      updateExpSum(); save();
    });
    tbl.addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const x = state.expense.find((r) => r.id === tr.dataset.id);
      const k = e.target.dataset.k;
      if (e.target.tagName === 'SELECT') {
        x[k] = e.target.value;
        if (k === 's') {
          const m = subMeta(x.s); x.p = m ? m.p : ''; x.u = m ? m.u : '';
          const t = templatesFor(x.s);
          if (t.length && !x.cost) x.cost = t[0].cost;
        }
        if (k === 'alloc' && x.alloc && !x.basis) x.basis = x.alloc;
        save();
        tr.outerHTML = expRowHtml(x, state.stage === 'adj', fundOptions());
        updateExpSum();
      }
      if (k === 'prev') e.target.value = fmt(x.prev);
      if (k === 'dept') renderExpenseFilters();
    });
    tbl.addEventListener('click', (e) => {
      const act = e.target.dataset.act; if (!act) return;
      const id = e.target.closest('tr').dataset.id;
      const idx = state.expense.findIndex((x) => x.id === id);
      if (act === 'del') {
        const [removed] = state.expense.splice(idx, 1);
        save(); renderExpense();
        toast('세출 행 삭제', { label: '되돌리기', fn: () => { state.expense.splice(idx, 0, removed); save(); renderExpense(); } });
      }
      if (act === 'dup') {
        const c = Object.assign({}, state.expense[idx], { id: uid(), prev: 0, adjF: '' });
        state.expense.splice(idx + 1, 0, c); save(); renderExpense();
      }
    });
    $('#btn-add-exp').onclick = () => {
      const d = $('#exp-filter-dept').value;
      state.expense.push(newExp({ dept: d && d !== '(미지정)' ? d : '' }));
      save(); renderExpense();
      const last = $('#exp-table tbody tr:last-child select[data-k=s]'); if (last) last.focus();
    };
    $('#stage-select').addEventListener('change', (e) => { state.stage = e.target.value; save(); renderExpense(); });
    ['#exp-search', '#exp-filter-dept', '#exp-filter-policy'].forEach((s) => $(s).addEventListener(s === '#exp-search' ? 'input' : 'change', renderExpense));
  }
  function newExp(o) { return Object.assign({ id: uid(), p: '', u: '', s: '', item: '', cost: '', basis: '', reqF: '', adjF: '', prev: 0, dept: '', owner: '', fund: '일반재원', alloc: '', memo: '' }, o || {}); }
  function seedAllocRows() {
    state.allocs.forEach((a) => {
      if (state.expense.some((e) => e.alloc === a.name)) return;
      state.expense.push(newExp({ alloc: a.name, basis: a.name, reqF: fmt(a.amount) + '원', item: a.name.replace(/\s+/g, '').slice(0, 20) }));
    });
    save(); renderExpense();
    toast('총액배분사업 행을 만들었습니다. 세부사업과 원가통계비목을 골라 주세요.');
  }

  /* ---------------- ⑥ 검토 ---------------- */
  function allocLinkedSums() {
    const m = {};
    state.expense.forEach((e) => { if (e.alloc) m[e.alloc] = (m[e.alloc] || 0) + expCur(e); });
    return m;
  }
  function runChecks() {
    const out = []; // {lv:'bad'|'warn'|'info'|'ok', msg}
    const rt = revTotal(); const et = expTotal();
    const stageName = state.stage === 'adj' ? '조정액' : '요구액';
    if (!state.revenue.length) out.push({ lv: 'warn', msg: '세입이 비어 있습니다. ④ 세입 편성에서 과목을 넣으세요.' });
    if (!state.expense.length) out.push({ lv: 'warn', msg: '세출이 비어 있습니다.' });
    if (rt !== et) out.push({ lv: 'bad', msg: '세입(' + fmt(rt) + '원)과 세출 ' + stageName + '(' + fmt(et) + '원)이 다릅니다. 차액 ' + fmt(rt - et) + '원' + (rt > et ? '을 세출에 더 편성하거나 예비비로 두세요.' : '만큼 세출을 줄이세요.') });
    else if (rt) out.push({ lv: 'ok', msg: '세입과 세출 ' + stageName + '이 ' + fmt(rt) + '원으로 같습니다.' });
    // 재원별
    const fr = {}; const fe = {};
    state.revenue.forEach((r) => { const f = revFund(r); fr[f] = (fr[f] || 0) + revAmount(r); });
    state.expense.forEach((e) => { const f = e.fund || '일반재원'; fe[f] = (fe[f] || 0) + expCur(e); });
    new Set(Object.keys(fr).concat(Object.keys(fe))).forEach((f) => {
      if (!isSettlementFund(f)) return;
      const a = fr[f] || 0; const b = fe[f] || 0;
      if (b > a) out.push({ lv: 'bad', msg: '[' + f + '] 세출 ' + fmt(b) + '원이 세입 ' + fmt(a) + '원보다 많습니다(재원 부족 ' + fmt(b - a) + '원). 정산재원은 다른 재원으로 메울 수 없습니다.' });
      else if (a > b) out.push({ lv: 'warn', msg: '[' + f + '] 세입 ' + fmt(a) + '원 중 ' + fmt(a - b) + '원이 세출에 편성되지 않았습니다. 세출 행의 재원을 확인하세요.' });
    });
    // 업무추진비
    const lim = bizLimit(state.school, guide);
    const biz = sum(state.expense.filter((e) => e.cost === '일반업무추진비'), expCur);
    if (!+state.school.staff) out.push({ lv: 'warn', msg: '교직원 수가 비어 있어 업무추진비 한도를 정확히 계산할 수 없습니다(① 학교정보).' });
    if (biz > lim) out.push({ lv: 'bad', msg: '일반업무추진비 ' + fmt(biz) + '원이 연간 한도 ' + fmt(lim) + '원을 넘습니다.' });
    else if (biz) out.push({ lv: 'ok', msg: '일반업무추진비 ' + fmt(biz) + '원 (한도 ' + fmt(lim) + '원 이내)' });
    // 총액배분사업
    const linked = allocLinkedSums();
    const miss = state.allocs.filter((a) => !linked[a.name]);
    const short = state.allocs.filter((a) => linked[a.name] && linked[a.name] < a.amount);
    if (miss.length) out.push({ lv: 'warn', msg: '세출에 연결되지 않은 총액배분사업 ' + miss.length + '개: ' + miss.map((a) => a.name).join(', ') + ' (미편성 시 다음 해 기본운영비 조정)' });
    if (short.length) out.push({ lv: 'warn', msg: '교부액보다 적게 편성된 총액배분사업: ' + short.map((a) => a.name + ' (' + fmt(linked[a.name]) + ' / ' + fmt(a.amount) + ')').join(', ') });
    // 행 단위
    const noSub = state.expense.filter((e) => !e.s); const noCost = state.expense.filter((e) => !e.cost);
    const badF = state.expense.filter((e) => (e.reqF && evalFormula(e.reqF) == null) || (e.adjF && evalFormula(e.adjF) == null));
    const zero = state.expense.filter((e) => !expCur(e));
    const no = (arr) => arr.map((e) => state.expense.indexOf(e) + 1).slice(0, 15).join(', ') + (arr.length > 15 ? ' 외' : '');
    if (noSub.length) out.push({ lv: 'bad', msg: '세부사업이 비어 있는 행 ' + noSub.length + '개 (#' + no(noSub) + ')' });
    if (noCost.length) out.push({ lv: 'bad', msg: '원가통계비목이 비어 있는 행 ' + noCost.length + '개 (#' + no(noCost) + ')' });
    if (badF.length) out.push({ lv: 'bad', msg: '계산할 수 없는 산출식 ' + badF.length + '개 (#' + no(badF) + '). 숫자와 ×, +, (, ) 만 쓰세요.' });
    if (zero.length) out.push({ lv: 'warn', msg: '금액이 0원인 행 ' + zero.length + '개 (#' + no(zero) + ')' });
    const noCode = state.revenue.filter((r) => !r.code);
    if (noCode.length) out.push({ lv: 'bad', msg: '과목이 비어 있는 세입 행 ' + noCode.length + '개' });
    // 신규 세부항목
    const hasPrev = state.expense.some((e) => +e.prev);
    const fresh = state.expense.filter((e) => !(+e.prev) && expCur(e) && e.item && e.s);
    if (hasPrev && fresh.length) out.push({ lv: 'info', msg: '전년도 예산이 없는 세부항목 ' + fresh.length + '개 — K-에듀파인에 먼저 만들어야 할 수 있습니다: ' + Array.from(new Set(fresh.map((e) => e.s + '/' + e.item))).slice(0, 12).join(', ') });
    // 큰 증감
    const big = state.expense.filter((e) => +e.prev && Math.abs(expCur(e) - e.prev) >= 1000000 && Math.abs(expCur(e) - e.prev) / e.prev >= 0.5);
    if (big.length) out.push({ lv: 'info', msg: '전년 대비 50% 이상, 100만원 이상 바뀐 행 ' + big.length + '개 (#' + no(big) + ') — 학운위·이사회 설명 자료를 준비하세요.' });
    const reserve = sum(state.expense.filter((e) => e.cost === '예비비'), expCur);
    out.push({ lv: 'info', msg: reserve ? '예비비 ' + fmt(reserve) + '원 (세출의 ' + (et ? ((reserve / et) * 100).toFixed(1) : 0) + '%). 예비비는 업무추진비에 쓸 수 없습니다.' : '예비비가 편성되지 않았습니다. 학교 여건에 맞게 적정 편성을 검토하세요.' });
    if (+state.year !== guide.year) out.push({ lv: 'warn', msg: state.year + '학년도 지침이 아직 반영되지 않았습니다. ' + guide.year + '학년도 지침 기준 계산입니다.' });
    return out;
  }
  function renderReview() {
    const rt = revTotal(); const et = expTotal();
    const prevT = sum(state.expense, (e) => +e.prev);
    const lim = bizLimit(state.school, guide);
    const checks = runChecks();
    const nBad = checks.filter((c) => c.lv === 'bad').length;
    $('#kpis').innerHTML = [
      ['세입 합계', fmt(rt) + '원'], ['세출 합계(' + (state.stage === 'adj' ? '조정' : '요구') + ')', fmt(et) + '원'],
      ['차액', fmt(rt - et) + '원', rt === et ? 'ok' : 'bad'], ['전년 대비', (prevT ? (((et - prevT) / prevT) * 100).toFixed(1) + '%' : '-')],
      ['확인 필요', nBad ? '오류 ' + nBad + '건' : '오류 없음', nBad ? 'bad' : 'ok']
    ].map(([l, v, c]) => '<div class="kpi ' + (c || '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div></div>').join('');
    const icon = { bad: '⛔', warn: '⚠️', info: 'ℹ️', ok: '✅' };
    $('#check-list').innerHTML = checks.map((c) => '<li class="' + c.lv + '"><span>' + icon[c.lv] + '</span>' + esc(c.msg) + '</li>').join('');
    // 정책사업별
    const pol = guide.programs.map((p) => {
      const rows = state.expense.filter((e) => (subMeta(e.s) || {}).p === p.name);
      return { name: p.name, prev: sum(rows, (e) => +e.prev), req: sum(rows, expReq), adj: sum(rows, expAdj) };
    });
    const unknown = state.expense.filter((e) => !subMeta(e.s));
    if (unknown.length) pol.push({ name: '(세부사업 미지정)', prev: sum(unknown, (e) => +e.prev), req: sum(unknown, expReq), adj: sum(unknown, expAdj) });
    const totAdj = sum(pol, (p) => p.adj) || 1;
    $('#sum-policy').innerHTML = '<thead><tr><th>정책사업</th><th>전년도</th><th>요구액</th><th>조정액</th><th>증감(조정−전년)</th><th>구성비</th></tr></thead><tbody>' +
      pol.map((p) => '<tr><td>' + esc(p.name) + '</td><td class="num">' + fmt(p.prev) + '</td><td class="num">' + fmt(p.req) + '</td><td class="num">' + fmt(p.adj) + '</td><td class="num">' + diffHtml(p.adj - p.prev) + '</td><td class="num"><div class="bar"><i style="width:' + ((p.adj / totAdj) * 100).toFixed(1) + '%"></i></div>' + ((p.adj / totAdj) * 100).toFixed(1) + '%</td></tr>').join('') +
      '</tbody><tfoot><tr><td>합계</td><td class="num">' + fmt(sum(pol, (p) => p.prev)) + '</td><td class="num">' + fmt(sum(pol, (p) => p.req)) + '</td><td class="num">' + fmt(sum(pol, (p) => p.adj)) + '</td><td class="num">' + diffHtml(sum(pol, (p) => p.adj - p.prev)) + '</td><td></td></tr></tfoot>';
    // 세입 관별
    const g = {};
    state.revenue.forEach((r) => { const m = revByCode[r.code]; const k = m ? m.gwan.replace(/^\w+\s*/, '') : '(과목 미지정)'; g[k] = g[k] || { prev: 0, amt: 0 }; g[k].prev += +r.prev || 0; g[k].amt += revAmount(r); });
    $('#sum-revenue').innerHTML = '<thead><tr><th>관</th><th>전년도</th><th>예산액</th><th>구성비</th></tr></thead><tbody>' +
      Object.entries(g).map(([k, v]) => '<tr><td>' + esc(k) + '</td><td class="num">' + fmt(v.prev) + '</td><td class="num">' + fmt(v.amt) + '</td><td class="num">' + (rt ? ((v.amt / rt) * 100).toFixed(1) : 0) + '%</td></tr>').join('') +
      '</tbody><tfoot><tr><td>합계</td><td class="num">' + fmt(sum(state.revenue, (r) => +r.prev)) + '</td><td class="num">' + fmt(rt) + '</td><td></td></tr></tfoot>';
    // 총액배분
    const linked = allocLinkedSums();
    $('#sum-alloc').innerHTML = '<thead><tr><th>사업명</th><th>교부(예정)액</th><th>세출 편성액</th><th>상태</th></tr></thead><tbody>' +
      state.allocs.map((a) => { const l = linked[a.name] || 0; const st = !l ? '<span class="badge warn">미편성</span>' : l < a.amount ? '<span class="badge warn">부족</span>' : l > a.amount ? '<span class="badge">자체재원 추가</span>' : '<span class="badge ok">일치</span>'; return '<tr><td>' + esc(a.name) + '</td><td class="num">' + fmt(a.amount) + '</td><td class="num">' + fmt(l) + '</td><td>' + st + '</td></tr>'; }).join('') + '</tbody>';
    const biz = sum(state.expense.filter((e) => e.cost === '일반업무추진비'), expCur);
    $('#biz-limit').innerHTML = '<p>연간 편성 한도 = 교당 ' + fmt(guide.bizLimit.perSchool) + '원 + 교직원 ' + (+state.school.staff || 0) + '명 × ' + fmt(guide.bizLimit.perStaff) + '원 + 운영위원 ' + committeeCount(state.school) + '명(' + (state.school.committeeBasis === 'current' ? '현원' : '정원') + ') × ' + fmt(guide.bizLimit.perCommittee) + '원 = <b>' + fmt(lim) + '원</b></p>' +
      '<p>현재 일반업무추진비 편성: <b class="' + (biz > lim ? 'bad-text' : 'ok-text') + '">' + fmt(biz) + '원</b> (' + (lim ? ((biz / lim) * 100).toFixed(0) : 0) + '%)</p><div class="bar big"><i style="width:' + Math.min(100, lim ? (biz / lim) * 100 : 0) + '%" class="' + (biz > lim ? 'over' : '') + '"></i></div>' +
      '<p class="hint small">교직원 수는 3월 1일 정원 기준(계약제교원·교육공무직 중 계약기간 1년 이상 포함). 업무추진비에 충당하기 위한 전용은 할 수 없습니다.</p>';
  }

  /* ---------------- ⑦ 내보내기 ---------------- */
  function needXLSX() { if (!window.XLSX) { toast('엑셀 라이브러리(js/vendor/xlsx.full.min.js)를 불러오지 못했습니다.'); return false; } return true; }
  function sheet(aoa, widths, moneyCols) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = widths.map((w) => ({ wch: w }));
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let R = 1; R <= range.e.r; R++) (moneyCols || []).forEach((C) => { const c = ws[XLSX.utils.encode_cell({ r: R, c: C })]; if (c && typeof c.v === 'number') c.z = '#,##0'; });
    return ws;
  }
  function exportXlsx() {
    if (!needXLSX()) return;
    const wb = XLSX.utils.book_new();
    const Y = state.year; const sn = state.school.name;
    const strip = (s) => String(s || '').replace(/^\w+\s*/, '');
    const rev = [['장', '관', '항', '목', '원가코드', '원가통계비목', '산출내역', '산출식', '예산액', '전년도예산액', '증감']].concat(state.revenue.map((r) => {
      const m = revByCode[r.code] || {}; const a = revAmount(r);
      return [strip(m.jang), strip(m.gwan), strip(m.hang), strip(m.mok), r.code, m.name || '', r.basis, r.formula, a, +r.prev || 0, a - (+r.prev || 0)];
    }));
    rev.push(['합계', '', '', '', '', '', '', '', revTotal(), sum(state.revenue, (r) => +r.prev), revTotal() - sum(state.revenue, (r) => +r.prev)]);
    XLSX.utils.book_append_sheet(wb, sheet(rev, [10, 16, 16, 18, 10, 22, 30, 30, 14, 14, 14], [8, 9, 10]), '세입예산명세서');
    const ordered = state.expense.slice().sort((a, b) => subIndex.findIndex((x) => x.s === a.s) - subIndex.findIndex((x) => x.s === b.s));
    const exp = [['정책사업', '단위사업', '세부사업', '세부항목', '원가통계비목', '산출내역', '산출식', '예산액', '전년도예산액', '증감', '부서', '담당', '재원', '총액배분사업']].concat(ordered.map((e) => {
      const m = subMeta(e.s) || {}; const a = expAdj(e);
      return [m.p || '', m.u || '', e.s, e.item, e.cost, e.basis, (e.adjF && e.adjF.trim()) ? e.adjF : e.reqF, a, +e.prev || 0, a - (+e.prev || 0), e.dept, e.owner, e.fund || '일반재원', e.alloc];
    }));
    exp.push(['합계', '', '', '', '', '', '', sum(state.expense, expAdj), sum(state.expense, (e) => +e.prev), sum(state.expense, expAdj) - sum(state.expense, (e) => +e.prev)]);
    XLSX.utils.book_append_sheet(wb, sheet(exp, [14, 16, 18, 16, 16, 28, 34, 14, 14, 14, 10, 8, 14, 22], [7, 8, 9]), '세출예산명세서');
    const adj = [['부서', '세부사업', '세부항목', '원가통계비목', '요구 산출식', '요구액', '조정 산출식', '조정액', '조정증감', '전년도']].concat(ordered.map((e) => [e.dept, e.s, e.item, e.cost, e.reqF, expReq(e), e.adjF || '', expAdj(e), expAdj(e) - expReq(e), +e.prev || 0]));
    XLSX.utils.book_append_sheet(wb, sheet(adj, [10, 18, 16, 16, 34, 14, 34, 14, 14, 14], [5, 7, 8, 9]), '조정내역');
    const pol = [['정책사업', '전년도', '요구액', '조정액', '증감(조정-전년)', '구성비(%)']];
    const total = sum(state.expense, expAdj) || 1;
    guide.programs.forEach((p) => { const rows = state.expense.filter((e) => (subMeta(e.s) || {}).p === p.name); const a = sum(rows, expAdj); const pv = sum(rows, (e) => +e.prev); pol.push([p.name, pv, sum(rows, expReq), a, a - pv, +((a / total) * 100).toFixed(1)]); });
    XLSX.utils.book_append_sheet(wb, sheet(pol, [22, 14, 14, 14, 14, 10], [1, 2, 3, 4]), '정책사업별총괄');
    const info = [[sn + ' ' + Y + '학년도 교비회계 본예산'], ['법인', state.school.corp], ['관할청', state.school.office], ['적용 지침', guide.title], ['변경지침', guide.revisedNote], ['세입 합계', revTotal()], ['세출 합계(조정)', sum(state.expense, expAdj)], ['작성일', new Date().toLocaleDateString('ko-KR')]];
    XLSX.utils.book_append_sheet(wb, sheet(info, [16, 70], [1]), '표지');
    wb.SheetNames.unshift(wb.SheetNames.pop());
    XLSX.writeFile(wb, sn + '_' + Y + '학년도_본예산.xlsx');
  }

  const REQ_HEAD = ['ID(지우지 마세요)', '세부사업', '세부항목', '원가통계비목', '산출내역', '전년도예산액', '요구 산출식', '요구액(자동계산)', '담당', '비고'];
  function exportRequestForm() {
    if (!needXLSX()) return;
    const wb = XLSX.utils.book_new();
    const guideRows = [[state.school.name + ' ' + state.year + '학년도 예산요구서 작성 안내'], [''], ['1. 자기 부서 시트에서 "요구 산출식" 칸만 고칩니다. 예) 30,000원×339명×2회'], ['2. 새 사업은 시트 아래 빈 줄에 적습니다(ID 칸은 비워 두세요).'], ['3. 세부사업·원가통계비목은 "사업목록" 시트에 있는 이름 그대로 씁니다.'], ['4. ID 칸과 시트 이름은 바꾸지 마세요. 다 쓰면 파일을 그대로 돌려주세요.'], ['5. 제출 기한: ' + S.korDate(planDate(S.STEPS.find((s) => s.id === 'request')))]];
    XLSX.utils.book_append_sheet(wb, sheet(guideRows, [90]), '안내');
    const byDept = {};
    state.expense.forEach((e) => { const d = e.dept || '미지정'; (byDept[d] = byDept[d] || []).push(e); });
    if (!Object.keys(byDept).length) byDept['미지정'] = [];
    Object.entries(byDept).forEach(([d, rows]) => {
      const aoa = [REQ_HEAD].concat(rows.map((e) => [e.id, e.s, e.item, e.cost, e.basis, +e.prev || 0, e.reqF, expReq(e), e.owner, '']));
      for (let i = 0; i < 15; i++) aoa.push(['', '', '', '', '', '', '', '', '', '']);
      XLSX.utils.book_append_sheet(wb, sheet(aoa, [12, 20, 18, 18, 28, 14, 34, 14, 8, 20], [5, 7]), safeSheetName(d));
    });
    const list = [['정책사업', '단위사업', '세부사업', '사업해설', '세부항목 예시']].concat(subIndex.map((x) => [x.p, x.u, x.s, x.desc, x.items]));
    list.push([]); list.push(['원가통계비목(사립)']); guide.cost.forEach((c) => list.push([c.mok, c.name, c.code]));
    XLSX.utils.book_append_sheet(wb, sheet(list, [18, 20, 22, 50, 40]), '사업목록');
    XLSX.writeFile(wb, state.school.name + '_' + state.year + '_예산요구서.xlsx');
  }
  function safeSheetName(s) { return String(s).replace(/[\\/?*[\]:]/g, '').slice(0, 31) || '미지정'; }

  let pendingMerge = null;
  async function importRequests(files) {
    if (!needXLSX()) return;
    const changes = []; // {type:'update'|'add', id, dept, fields, file, sheet}
    for (const f of files) {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      wb.SheetNames.forEach((sn) => {
        if (sn === '안내' || sn === '사업목록') return;
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' });
        if (!rows.length || String(rows[0][0]).indexOf('ID') !== 0) return;
        rows.slice(1).forEach((r) => {
          const [id, s, item, cost, basis, prev, reqF, , owner, memo] = r.map((v) => (typeof v === 'string' ? v.trim() : v));
          const fields = { s: String(s || ''), item: String(item || ''), cost: String(cost || ''), basis: String(basis || ''), reqF: String(reqF || ''), owner: String(owner || '') };
          if (id) {
            const cur = state.expense.find((e) => e.id === id);
            if (!cur) return;
            const diff = {};
            Object.keys(fields).forEach((k) => { if ((cur[k] || '') !== fields[k]) diff[k] = fields[k]; });
            if (Object.keys(diff).length) changes.push({ type: 'update', id, dept: sn, diff, file: f.name, memo });
          } else if (fields.s || fields.reqF || fields.item) {
            changes.push({ type: 'add', dept: sn === '미지정' ? '' : sn, fields: Object.assign(fields, { prev: +prev || 0 }), file: f.name });
          }
        });
      });
    }
    // 같은 행을 두 파일이 다르게 고친 경우 표시
    const byId = {};
    changes.filter((c) => c.type === 'update').forEach((c) => (byId[c.id] = byId[c.id] || []).push(c));
    changes.forEach((c, i) => { c.i = i; c.conflict = c.type === 'update' && byId[c.id].length > 1 && byId[c.id].some((o) => JSON.stringify(o.diff) !== JSON.stringify(c.diff)); });
    pendingMerge = changes;
    renderMergePreview();
  }
  function renderMergePreview() {
    const c = pendingMerge || [];
    const el = $('#merge-preview');
    if (!c.length) { el.innerHTML = '<p class="hint">바뀐 내용이 없습니다.</p>'; return; }
    const label = { s: '세부사업', item: '세부항목', cost: '비목', basis: '산출내역', reqF: '요구 산출식', owner: '담당' };
    el.innerHTML = '<p>' + c.length + '건의 변경이 있습니다. 반영할 항목을 고르세요.' + (c.some((x) => x.conflict) ? ' <b class="bad-text">같은 행을 다르게 고친 충돌은 하나만 고르세요.</b>' : '') + '</p>' +
      '<table class="grid small"><thead><tr><th></th><th>구분</th><th>파일/시트</th><th>내용</th></tr></thead><tbody>' +
      c.map((x) => {
        const cur = x.type === 'update' ? state.expense.find((e) => e.id === x.id) : null;
        const txt = x.type === 'update'
          ? Object.entries(x.diff).map(([k, v]) => label[k] + ': <s>' + esc(cur[k]) + '</s> → <b>' + esc(v) + '</b>' + (k === 'reqF' ? ' (' + fmt(evalFormula(v)) + '원)' : '')).join('<br>')
          : esc([x.fields.s, x.fields.item, x.fields.basis, x.fields.reqF].filter(Boolean).join(' / ')) + ' (' + fmt(evalFormula(x.fields.reqF)) + '원)';
        return '<tr class="' + (x.conflict ? 'conflict' : '') + '"><td><input type="checkbox" data-i="' + x.i + '"' + (x.conflict ? '' : ' checked') + '></td><td>' + (x.type === 'add' ? '새 행' : '수정') + (x.conflict ? ' ⚠️충돌' : '') + '</td><td>' + esc(x.file) + '<br><span class="muted">' + esc(x.dept) + '</span></td><td>' + txt + '</td></tr>';
      }).join('') + '</tbody></table><button class="btn primary" id="btn-apply-merge">선택한 항목 반영</button>';
    $('#btn-apply-merge').onclick = applyMerge;
  }
  function applyMerge() {
    const chosen = $$('#merge-preview input[data-i]:checked').map((el) => pendingMerge[+el.dataset.i]);
    const ids = chosen.filter((c) => c.type === 'update').map((c) => c.id);
    if (new Set(ids).size !== ids.length) { toast('같은 행의 변경을 두 개 이상 골랐습니다. 하나만 고르세요.'); return; }
    let nu = 0; let na = 0;
    chosen.forEach((c) => {
      if (c.type === 'update') { const e = state.expense.find((x) => x.id === c.id); Object.assign(e, c.diff); const m = subMeta(e.s); e.p = m ? m.p : ''; e.u = m ? m.u : ''; nu++; }
      else { const m = subMeta(c.fields.s); state.expense.push(newExp(Object.assign({}, c.fields, { dept: c.dept, p: m ? m.p : '', u: m ? m.u : '' }))); na++; }
    });
    pendingMerge = null; $('#merge-preview').innerHTML = '';
    save(); toast('수정 ' + nu + '건, 새 행 ' + na + '건을 반영했습니다. ⑤ 세출 편성에서 확인하세요.');
  }

  function saveFile(s, name) {
    const blob = new Blob([JSON.stringify(s || state, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = name || (state.school.name + '_' + state.year + '학년도_예산작업_' + new Date().toISOString().slice(0, 10) + '.json');
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function rollover() {
    if (!confirm(state.year + '학년도 작업을 파일로 저장한 뒤 ' + (+state.year + 1) + '학년도 작업을 시작할까요?')) return;
    saveFile();
    const n = JSON.parse(JSON.stringify(state));
    n.year = +state.year + 1;
    n.expense.forEach((e) => { e.prev = expAdj(e); e.reqF = (e.adjF && e.adjF.trim()) ? e.adjF : e.reqF; e.adjF = ''; });
    n.revenue.forEach((r) => { r.prev = revAmount(r); });
    n.schedule = { plan: {}, done: {} };
    n.stage = 'req';
    state = n; save(); renderAll();
    toast(n.year + '학년도 작업을 시작했습니다. 지침과 기본운영비를 새로 확인하세요.');
  }

  /* ---------------- 탭 / 초기화 ---------------- */
  const renders = { school: renderSchool, schedule: renderSchedule, basicop: renderBasicOp, revenue: renderRevenue, expense: renderExpense, review: renderReview, export: () => {} };
  let curTab = 'school';
  function showTab(t) {
    curTab = t;
    $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + t));
    renders[t]();
    try { sessionStorage.setItem('honam-tab', t); } catch (e) { /* 무시 */ }
  }
  function renderAll() { renderHeader(); renders[curTab](); }

  function init() {
    renderHeader();
    bindSchedule(); bindBasicOp(); bindRevenue(); bindExpense();
    $('#tabs').addEventListener('click', (e) => { if (e.target.dataset.tab) showTab(e.target.dataset.tab); });
    $('#year-select').addEventListener('change', (e) => { state.year = +e.target.value; save(); renderAll(); });
    $('#btn-save-file').onclick = () => { saveFile(); toast('작업파일을 저장했습니다.'); };
    $('#file-load').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const s = JSON.parse(await f.text()); if (s.v !== 1) throw new Error(); state = migrate(s); save(); renderAll(); toast('작업파일을 불러왔습니다.'); }
      catch (err) { toast('이 도우미의 작업파일이 아닙니다.'); }
      e.target.value = '';
    });
    $('#btn-export-xlsx').onclick = exportXlsx;
    $('#btn-export-req').onclick = exportRequestForm;
    $('#file-req').addEventListener('change', (e) => { importRequests(Array.from(e.target.files)); e.target.value = ''; });
    $('#btn-rollover').onclick = rollover;
    $('#btn-print').onclick = () => { showTab('review'); setTimeout(() => window.print(), 100); };
    $('#btn-reset').onclick = () => { if (confirm('이 브라우저의 작업을 지우고 처음부터 시작할까요?')) { state = defaultState(); save(); renderAll(); toast('초기화했습니다.'); } };
    window.addEventListener('beforeunload', () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ } });
    let t = 'school';
    try { t = sessionStorage.getItem('honam-tab') || 'school'; } catch (e) { /* 무시 */ }
    showTab(renders[t] ? t : 'school');
    if (!state.savedAt) save();
  }
  // 테스트용 노출
  window.__app = { get state() { return state; }, runChecks, boResult, revTotal, expTotal };
  init();
})();
