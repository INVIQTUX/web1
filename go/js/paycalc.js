/* 인건비 검산(A안): 올해 실제 지급액으로 내년 인건비를 어림해요.
 * 입력은 사업관리카드(현액)의 인건비 세부사업 줄 [{ s, item, cost, label, cur(예산현액), paid(지급액) }] 뿐이고,
 * 개인별 자료는 쓰지 않아요. 브라우저와 node 시험에서 같이 써요. */
(function (root) {
  'use strict';
  const PAY_SUBS = /사립학교\s*교원\s*보수|사립학교\s*직원\s*보수|교직원\s*대체\s*인건비|행정\s*지원\s*인력/;
  const DEFAULTS = { months: 9, r: 3.9, r28: 3, step: 1.5, margin: 1, round: true, np: true, units: { 교직수당: 250000, 담임: 200000, 보직: 150000, 정액급식비: 160000 }, n: {} };
  const sp = (v) => String(v == null ? '' : v).replace(/\s/g, '');
  const rowKey = (x) => [sp(x.s), sp(x.item), sp(x.cost), sp(x.label)].join('|');
  const isPaySub = (s) => PAY_SUBS.test(String(s || ''));

  /** 줄 이름으로 계산 유형을 가려요 */
  function kindOf(x) {
    const t = sp(x.label) + ' ' + sp(x.cost);
    if (/퇴직|성과상여|연가보상|연차수당|정기상여|맞춤형복지/.test(t)) return 'once';
    if (/명절/.test(t)) return /보전금/.test(t) ? 'once' : 'holiday';
    if (/정근수당/.test(t)) return 'jeong';
    if (/봉급|기본급/.test(sp(x.label))) return 'base';
    if (/시간외|연장근로|관리업무|대우|부담금|4대보험/.test(t)) return 'linked';
    return 'flat';
  }
  function unitOf(x, units) {
    const l = sp(x.label).replace(/^\(정원외\)/, '');
    if (/담임/.test(l)) return ['담임', units.담임];
    if (/보직/.test(l)) return ['보직', units.보직];
    if (/^교직수당$/.test(l)) return ['교직수당', units.교직수당];
    if (/정액급식비/.test(l)) return ['정액급식비', units.정액급식비];
    return null;
  }
  const up = (v, on) => (on ? Math.ceil(v / 1000 - 1e-9) * 1000 : Math.round(v));
  const won = (v) => Math.round(v).toLocaleString('ko-KR');

  /** items → [{ key, s, item, cost, label, kind, cur, paid, amount, how, fill:{price,qty,qtyU,cnt,cntU}, unit, n }] */
  function calc(items, opt) {
    const o = Object.assign({}, DEFAULTS, opt || {}); o.units = Object.assign({}, DEFAULTS.units, (opt && opt.units) || {}); o.n = (opt && opt.n) || {};
    const m = Math.min(12, Math.max(1, +o.months || 9)); const r = 1 + (+o.r || 0) / 100; const r28 = 1 + (+o.r28 || 0) / 100; const step = 1 + (+o.step || 0) / 100; const mg = 1 + (+o.margin || 0) / 100;
    const yearOf = (avg) => avg * r * 10 + avg * r * r28 * 2; // 3~12월 10개월 + 다음 해 1~2월
    const list = (items || []).filter((x) => isPaySub(x.s)).map((x) => ({ key: rowKey(x), s: x.s, item: x.item, cost: x.cost, label: x.label, cur: +x.cur || 0, paid: +x.paid || 0, kind: kindOf(x) }));
    // 봉급 줄: 같은 세부사업에 하나면 그것, 여럿이면 같은 세부항목 것
    const bases = list.filter((x) => x.kind === 'base');
    bases.forEach((b) => { b.raw = yearOf(b.paid / m) * step; });
    const baseOf = (x) => { const inS = bases.filter((b) => sp(b.s) === sp(x.s)); return inS.length <= 1 ? inS[0] : inS.find((b) => sp(b.item) === sp(x.item)) || null; };
    list.forEach((x) => {
      const avg = x.paid / m; let price; let qty = 1; let qtyU = '식'; let cnt = 12; let cntU = '월';
      if (x.kind === 'base' || x.kind === 'linked') {
        let raw = x.kind === 'base' ? x.raw : yearOf(avg);
        const np = o.np && x.kind === 'linked' && /4대보험/.test(sp(x.label)) && /기간제/.test(sp(x.s) + sp(x.item));
        if (np) raw *= 5 / 4.75;
        price = up(raw * mg / 12, o.round);
        x.how = '월평균 ' + won(avg) + '원 × ' + (+o.r) + '% 인상(10개월) + 다음 해 1~2월 ' + (+o.r28) + '% 더' + (x.kind === 'base' ? ', 승급 ' + (+o.step) + '%' : '') + (np ? ', 국민연금 요율 5/4.75' : '');
      } else if (x.kind === 'flat') {
        const u = unitOf(x, o.units);
        if (u && u[1] > 0) {
          const auto = Math.max(0, Math.round(avg / u[1])); const n = o.n[x.key] != null && o.n[x.key] !== '' ? Math.max(0, +o.n[x.key] || 0) : auto;
          x.unit = u[1]; x.n = n; x.nAuto = auto; price = u[1]; qty = n; qtyU = '명';
          x.how = n + '명 × ' + won(u[1]) + '원 × 12월';
        } else { price = up(avg * mg, o.round); x.how = '월평균 ' + won(avg) + '원 × 12월 (정액)'; }
      } else if (x.kind === 'holiday' || x.kind === 'jeong') {
        const b = baseOf(x); cnt = 2; cntU = '회';
        if (b && b.raw > 0 && x.kind === 'holiday') { price = up(b.raw / 12 * 0.6 * mg, o.round); x.how = '봉급 예상 월액 ' + won(b.raw / 12) + '원 × 60% × 2회'; }
        else if (b && b.raw > 0 && b.cur > 0 && x.cur > 0) { price = up(b.raw * (x.cur / b.cur) / 2 * mg, o.round); x.how = '봉급 예상액 × 올해 예산의 봉급 대비 비율 ' + (Math.round(x.cur / b.cur * 1000) / 10) + '%'; }
        else { price = up(Math.max(x.paid, x.cur) * r / 2 * mg, o.round); x.how = '올해 금액 × ' + (+o.r) + '% 인상'; }
      } else {
        const src = x.paid >= x.cur * 0.5 ? x.paid : x.cur; cnt = 1; cntU = '회';
        price = up(src * r * mg, o.round);
        x.how = (src === x.paid ? '올해 지급액 ' : '올해 예산 ') + won(src) + '원 × ' + (+o.r) + '% 인상';
      }
      x.fill = { price, qty, qtyU, cnt, cntU }; x.amount = Math.round(price * qty * cnt);
    });
    return list;
  }
  const api = { calc, kindOf, isPaySub, rowKey, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PayCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
