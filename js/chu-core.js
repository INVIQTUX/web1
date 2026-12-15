/* 추경 도우미 계산·파일 읽기 (화면 없이 node로도 점검해요: test/chu-core.test.js)
 * 예전 방식(2022. 1. 호남고 추경 작업파일): 최종예산 = 원인행위액 + 집행예정액(1,000원 단위 올림), 추경액 = 최종예산 − 예산현액.
 * 집행예정액을 안 건드린 줄은 그대로(추경액 0)예요. */
(function (root) {
  'use strict';
  const clean = (v) => String(v == null ? '' : v)
    .replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, ' ').trim();
  const stripNo = (v) => clean(v).replace(/^\d+\.\s*/, '');
  const key = (v) => stripNo(v).replace(/[\s․·•ㆍ_]/g, '').replace(/^\[[^\]]*\]/, '');
  const num = (v) => {
    if (typeof v === 'number') return v;
    const s = clean(v).replace(/,/g, '');
    return /^-?\d+(\.\d+)?$/.test(s) ? +s : null;
  };
  const up1000 = (x) => Math.ceil(Math.round(x) / 1000) * 1000;

  /** 줄 이름으로 짧은 번호 만들기(파이어베이스 문서 이름에 써요) */
  function hash(s) {
    let a = 0x811c9dc5; let b = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 13); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }

  /* ---------- 재원 ---------- */
  const FUNDS = [['op', '운영비'], ['pur', '목적사업비'], ['fee', '수익자부담'], ['pay', '인건비 보조']];
  const FUND_NAME = Object.fromEntries(FUNDS);
  const FEE_WORDS = /수학여행|수련|현장체험|현장학습|소풍|졸업앨범|우유|급식비|해외\s*영어|영어\s*체험/;
  const PAY_SUB = /교원\s*보수|직원\s*보수|대체\s*인건비/;
  /** 줄의 처음 재원: 정산재원이 있는 세부항목은 목적사업비(이름에 수학여행·급식비 같은 말이 있으면 수익자부담).
   *  운영비가 섞인 세부항목에서 산출내역 앞이나 뒤에 '(운)'을 붙인 줄은 운영비. 교원·직원 보수는 인건비 보조 */
  function fund0(r) {
    if (r.settle > 0) {
      if (/^\s*\(운\)|\(운\)\s*$/.test(r.label)) return 'op';
      return FEE_WORDS.test(r.item) ? 'fee' : 'pur';
    }
    if (PAY_SUB.test(r.s)) return 'pay';
    return 'op';
  }

  /** 운영비가 섞인 세부항목('(운)' 표시가 없을 때): 예산현액을 더해 정산재원과 꼭 맞는 줄들을 목적사업비로 짐작해요.
   *  맞는 묶음이 없으면 모두 목적사업비로 두고 화면에서 고르게 해요 */
  function guessMixed(rows) {
    const settle = rows[0].settle; if (!settle) return;
    const purRows = rows.filter((x) => x.f0 === 'pur' || x.f0 === 'fee');
    const sumP = purRows.reduce((a, x) => a + x.A, 0);
    if (sumP === settle || purRows.length !== rows.length || rows.length > 16) return;
    const n = rows.length; let pick = -1;
    for (let m = 1; m < (1 << n) - 1; m++) {
      let t = 0; for (let i = 0; i < n; i++) if (m & (1 << i)) t += rows[i].A;
      if (t === settle) { pick = m; break; }
    }
    if (pick < 0) return;
    rows.forEach((x, i) => { if (!(pick & (1 << i))) x.f0 = PAY_SUB.test(x.s) ? 'pay' : 'op'; x.guess = 1; });
  }

  /* ---------- 사업관리카드(전체) › 현액일괄조회 파일 읽기 ---------- */
  function header(rows) {
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const r = (rows[i] || []).map((c) => clean(c).replace(/\s/g, ''));
      const f = (re) => r.findIndex((c) => re.test(c));
      const h = { s: f(/^세부사업(명)?$/), item: f(/^세부항목(명)?$/), cost: f(/원가통계/), label: f(/^산출내역$/), A: f(/^예산현액/), orig: f(/^예산액$/), B: f(/^원인행위액/), rest: f(/^예산잔액/), dept: f(/^부서(명)?$/), owner: f(/^(사업)?담당자$/), settle: f(/^정산재원$/), general: f(/^일반재원$/) };
      if (h.s >= 0 && h.item >= 0 && h.cost >= 0 && h.label >= 0 && h.A >= 0) return { row: i, h };
    }
    return null;
  }
  const SUBTOTAL = /^\[\s*.*(소\s*계|합\s*계|총\s*계)\s*\]$/;
  /** rows: 첫 시트를 줄 배열로(sheet_to_json header:1). 돌려주는 것: { lines, total, warn[] } */
  function parseRows(rows) {
    const found = header(rows);
    if (!found) throw new Error('사업관리카드(전체) 현액일괄조회 파일이 아니에요. 세부사업·세부항목·원가통계비목·산출내역·예산현액 칸이 있는 파일을 올려 주세요.');
    const { h } = found;
    if (h.B < 0) throw new Error('원인행위액 칸이 없어요. 사업관리카드(전체)에서 [현액일괄조회]로 받은 파일인지 봐 주세요.');
    const cur = { s: '', item: '', cost: '', dept: '', owner: '' };
    const lines = []; let total = null; const seen = {}; const items = {};
    rows.slice(found.row + 1).forEach((raw) => {
      const r = raw.map(clean);
      const sub = r.find((c) => SUBTOTAL.test(c));
      if (sub) { if (/총\s*계/.test(sub)) total = num(raw[h.A]); return; }
      if (h.dept >= 0 && r[h.dept]) { if (r[h.dept] !== cur.dept) cur.owner = ''; cur.dept = r[h.dept]; }
      if (h.owner >= 0 && r[h.owner]) cur.owner = r[h.owner];
      if (r[h.s]) { if (stripNo(r[h.s]) !== cur.s) { cur.item = ''; cur.cost = ''; } cur.s = stripNo(r[h.s]); }
      if (r[h.item]) { if (stripNo(r[h.item]) !== cur.item) cur.cost = ''; cur.item = stripNo(r[h.item]); }
      if (r[h.cost]) cur.cost = stripNo(r[h.cost]);
      const A = num(raw[h.A]);
      if (A == null || !cur.s || !cur.cost || (!r[h.cost] && !r[h.label])) return;
      const B = Math.round(num(raw[h.B]) || 0);
      const rest = h.rest >= 0 && num(raw[h.rest]) != null ? Math.round(num(raw[h.rest])) : Math.round(A) - B;
      const ik = key(cur.s) + '|' + key(cur.item);
      const it = items[ik] || (items[ik] = { settle: 0, general: 0 });
      if (h.settle >= 0) { const v = Math.round(num(raw[h.settle]) || 0); it.settle += v; if (v) (it.vals || (it.vals = [])).push(v); }
      if (h.general >= 0) it.general += Math.round(num(raw[h.general]) || 0);
      const lk = ik + '|' + key(cur.cost) + '|' + key(r[h.label]);
      seen[lk] = (seen[lk] || 0) + 1;
      lines.push({ id: 'r' + hash(lk + '#' + seen[lk]), o: lines.length, dept: cur.dept, owner: cur.owner, s: cur.s, item: cur.item, cost: cur.cost, label: r[h.label] || '', A: Math.round(A), B, rest, ik });
    });
    if (!lines.length) throw new Error('파일에서 읽을 수 있는 줄이 없어요.');
    // 세부항목마다 같은 정산재원 금액을 줄마다 되풀이해 적은 파일이면 한 번만 세요
    const byItem = {}; lines.forEach((x) => { (byItem[x.ik] || (byItem[x.ik] = [])).push(x); });
    Object.keys(byItem).forEach((ik) => {
      const it = items[ik]; const v = it.vals || [];
      const sumA = byItem[ik].reduce((a, x) => a + x.A, 0);
      if (v.length > 1 && v.every((n) => n === v[0]) && (it.settle > sumA || (v.length === byItem[ik].length && byItem[ik].some((x) => x.A < v[0])))) it.settle = v[0];
    });
    lines.forEach((x) => { const it = items[x.ik]; x.settle = it.settle; x.general = it.general; x.f0 = fund0(x); });
    Object.keys(byItem).forEach((ik) => guessMixed(byItem[ik]));
    lines.forEach((x) => { delete x.ik; });
    const sum = lines.reduce((a, x) => a + x.A, 0);
    const warn = [];
    if (total != null && Math.round(total) !== sum) warn.push('파일의 총계(' + Math.round(total).toLocaleString('ko-KR') + '원)와 읽은 줄 합계(' + sum.toLocaleString('ko-KR') + '원)가 달라요. 파일을 다시 받아 보세요.');
    lines.forEach((x) => { if (x.A - x.B !== x.rest) warn.push(x.s + ' › ' + x.label + ': 예산잔액이 예산현액−원인행위액과 달라요.'); });
    return { lines, total: sum, hasFund: h.settle >= 0, warn: warn.slice(0, 5) };
  }

  /* ---------- 한 줄 계산 ---------- */
  /** base: 파일 줄(없으면 새 줄), e: 고친 내용 { plan, fund, memo, add, ... } */
  function calc(base, e) {
    e = e || {};
    if (e.add) {
      const plan = Math.max(0, Math.round(e.plan || 0));
      const fin = up1000(plan);
      return { A: 0, B: 0, rest: 0, plan, fin, chg: fin, changed: fin !== 0, fund: e.fund || 'op' };
    }
    const A = base.A; const B = base.B; const rest = base.rest;
    const has = e.plan != null && Math.round(e.plan) !== rest;
    const plan = has ? Math.max(0, Math.round(e.plan)) : rest;
    const fin = has ? up1000(B + plan) : A;
    return { A, B, rest, plan, fin, chg: fin - A, changed: fin !== A, fund: e.fund || base.f0 || 'op' };
  }
  /** 추경액을 바로 적었을 때 집행예정액: 최종예산 = 예산현액 + 추경액이 되게. 원인행위액보다 적게는 못 줄여요 */
  function planFor(base, chg) {
    const plan = base.A + Math.round(chg) - base.B;
    return { plan: Math.max(0, plan), clipped: plan < 0 };
  }

  /* ---------- 금액 칸: 154000*2 같은 산출식도 받아요 ---------- */
  function amount(text) {
    const s = String(text == null ? '' : text).replace(/[,\s원]/g, '').replace(/[−–]/g, '-').replace(/[×xX]/g, '*').replace(/÷/g, '/');
    if (!s) return null;
    if (!/^[-+*/().\d]+$/.test(s)) return null;
    let i = 0;
    const peek = () => s[i];
    function factor() {
      if (peek() === '-') { i++; return -factor(); }
      if (peek() === '+') { i++; return factor(); }
      if (peek() === '(') { i++; const v = expr(); if (peek() !== ')') throw 0; i++; return v; }
      const m = /^\d+(\.\d+)?/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return +m[0];
    }
    function term() { let v = factor(); while (peek() === '*' || peek() === '/') { const o = s[i++]; const w = factor(); v = o === '*' ? v * w : v / w; } return v; }
    function expr() { let v = term(); while (peek() === '+' || peek() === '-') { const o = s[i++]; const w = term(); v = o === '+' ? v + w : v - w; } return v; }
    try { const v = expr(); if (i !== s.length || !isFinite(v)) return null; return Math.round(v); } catch (e) { return null; }
  }

  root.ChuCore = { parseRows, calc, planFor, amount, fund0, FUNDS, FUND_NAME, up1000, hash, key, stripNo };
  if (typeof module !== 'undefined') module.exports = root.ChuCore;
})(typeof window !== 'undefined' ? window : globalThis);
