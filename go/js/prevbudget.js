/* 작년 예산 자료(K-에듀파인 엑셀) 읽기
 * ① 세출예산명세서: 정책 > 단위 > 세부사업 > 세부항목 > 원가통계비목 계층과 예산액, 산출기초
 * ② 사업관리카드(현액): 세부사업 > 세부항목 > 원가통계비목 > 산출내역 줄마다 예산액·예산현액(산출식은 없음).
 *    사업관리카드(전체) › [현액일괄조회] › 부서별·담당자 로 받으면 부서·담당자 칸도 있어요
 * ③ 예산내역(세출예산관리 → 예산내역 다운로드): 부서·세부사업·세부항목·비목·산출내역·산출식·사업담당자까지 줄마다
 * 읽은 내용은 이 브라우저와 작업파일에만 저장하고 어디에도 보내지 않는다.
 */
(function (root) {
  'use strict';

  const clean = (v) => String(v == null ? '' : v)
    .replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, ' ').trim();
  const stripNo = (v) => clean(v).replace(/^\d+\.\s*/, '');
  const num = (v) => {
    if (typeof v === 'number') return v;
    const s = clean(v).replace(/,/g, '');
    return /^-?\d+(\.\d+)?$/.test(s) ? +s : null;
  };
  /** 이름 비교용 열쇠: 번호·공백·가운뎃점 차이를 무시 */
  const key = (v) => stripNo(v).replace(/[\s․·•ㆍ_]/g, '').replace(/^\[[^\]]*\]/, '');

  /** 사업관리카드 머리줄 찾기: 세부사업·세부항목·원가통계비목·산출내역이 한 줄에 다 있는 줄 */
  function cardHeader(rows) {
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const r = rows[i].map((c) => clean(c).replace(/\s/g, ''));
      const f = (re) => r.findIndex((c) => re.test(c));
      const h = { s: f(/^세부사업$/), item: f(/^세부항목$/), cost: f(/원가통계/), label: f(/^산출내역$/), cur: f(/^예산현액/), orig: f(/^예산액$/), diff: f(/^증감액$/), dept: f(/^부서(명)?$/), owner: f(/^(사업)?담당자$/) };
      if (h.s >= 0 && h.item >= 0 && h.cost >= 0 && h.label >= 0 && (h.cur >= 0 || h.orig >= 0)) return { row: i, h };
    }
    return null;
  }
  const SUBTOTAL = /^\[\s+.*(소\s*계|합\s*계|총\s*계)\s*\]$/;
  /** basis: 'cur' 예산현액(추경 반영, 기본) | 'orig' 예산액 */
  function parseCard(X, ws, rows, found) {
    const { h } = found;
    const cur = { s: '', item: '', dept: '', owner: '' }; const items = []; let total = null;
    rows.slice(found.row + 1).forEach((raw) => {
      const r = raw.map(clean);
      const sub = r.find((c) => SUBTOTAL.test(c));
      if (sub) { if (/총\s*계/.test(sub)) total = { cur: num(raw[h.cur]), orig: num(raw[h.orig]) }; return; }
      if (h.dept >= 0 && r[h.dept]) { cur.dept = r[h.dept]; cur.owner = ''; }
      if (h.owner >= 0 && r[h.owner]) cur.owner = r[h.owner];
      if (r[h.s]) { cur.s = stripNo(r[h.s]); cur.item = ''; }
      if (r[h.item]) cur.item = stripNo(r[h.item]);
      const vCur = h.cur >= 0 ? num(raw[h.cur]) : null; const vOrig = h.orig >= 0 ? num(raw[h.orig]) : null;
      if (!r[h.cost] || (vCur == null && vOrig == null) || !cur.s) return;
      items.push({ p: '', u: '', s: cur.s, item: cur.item, cost: stripNo(r[h.cost]), label: r[h.label] || '', cur: Math.round(vCur != null ? vCur : vOrig), orig: Math.round(vOrig != null ? vOrig : vCur), amount: 0, basis: [], dept: cur.dept, owner: cur.owner });
    });
    if (!items.length) throw new Error('사업관리카드에서 읽을 수 있는 줄이 없어요.');
    const title = clean((rows[0] || []).find((c) => clean(c)) || '사업관리카드');
    const pb = { type: 'card', title: /사업관리카드/.test(title) ? title : '사업관리카드', kind: '', items, totals: total, loadedAt: new Date().toISOString() };
    return setBasis(pb, h.cur >= 0 ? 'cur' : 'orig');
  }
  /** 사업관리카드: 작년 금액을 예산현액/예산액 중 무엇으로 볼지 바꾸기 */
  function setBasis(pb, which) {
    if (!pb || pb.type !== 'card') return pb;
    pb.basisOf = which === 'orig' ? 'orig' : 'cur';
    pb.kind = pb.basisOf === 'orig' ? '예산액(추경 전)' : '예산현액(추경 반영)';
    pb.items.forEach((x) => {
      x.amount = x[pb.basisOf];
      x.basis = x.label || x.amount ? [(x.label || x.item) + ' = ' + x.amount.toLocaleString('ko-KR') + '원'] : [];
    });
    const sum = pb.items.reduce((a, x) => a + x.amount, 0);
    const t = pb.totals && pb.totals[pb.basisOf];
    pb.total = t != null ? Math.round(t) : sum;
    return pb;
  }

  /** 예산내역: 머리줄에 부서명·세부사업명·세부항목명·산출내역·산출식이 있는 표 */
  function detailHeader(rows) {
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const r = rows[i].map((c) => clean(c).replace(/\s/g, ''));
      const f = (re) => r.findIndex((c) => re.test(c));
      const h = { dept: f(/^부서(명)?$/), s: f(/^세부사업(명)?$/), item: f(/^세부항목(명)?$/), cost: f(/^원가통계비목(명)?$/), label: f(/^산출내역$/), formula: f(/^산출식$/), amount: f(/^(요구금액|예산액|확정액)$/), owner: f(/^사업담당자?$/), pf: f(/^전년(도)?산출식$/), pa: f(/^전년(도)?(요구금액|예산액)$/) };
      if (h.dept >= 0 && h.s >= 0 && h.item >= 0 && h.label >= 0 && (h.formula >= 0 || h.pf >= 0)) return { row: i, h };
    }
    return null;
  }
  /** 전년 산출식·금액이 있으면 그걸 작년으로(에듀파인 '전년복사' 뒤에 받은 파일), 없으면 산출식·요구금액 */
  function parseDetail(rows, found) {
    const { h } = found; const items = [];
    const usePrev = h.pf >= 0 && h.pa >= 0 && rows.slice(found.row + 1).some((r) => num(r[h.pa]));
    rows.slice(found.row + 1).forEach((raw) => {
      const r = raw.map(clean);
      const f = (usePrev ? r[h.pf] : r[h.formula] || '').replace(/\s*=\s*$/, '');
      const a = num(usePrev ? raw[h.pa] : raw[h.amount]);
      if (!r[h.s] || (!r[h.label] && !a)) return; // 비어 있는 세부항목 틀은 건너뛰어요
      const amount = Math.round(a || 0);
      items.push({ p: '', u: '', s: stripNo(r[h.s]), item: stripNo(r[h.item]), cost: h.cost >= 0 ? stripNo(r[h.cost]) : '', label: r[h.label] || '', dept: r[h.dept] || '', owner: h.owner >= 0 ? r[h.owner] : '', formula: f, amount,
        basis: [(r[h.label] || r[h.item]) + ' : ' + (f || amount.toLocaleString('ko-KR') + '원') + ' = ' + amount.toLocaleString('ko-KR') + '원'] });
    });
    if (!items.length) throw new Error('예산내역에서 읽을 수 있는 줄이 없어요.');
    return { type: 'detail', title: '예산내역', kind: usePrev ? '전년 산출식 기준' : '산출식 기준', items, total: items.reduce((x, i) => x + i.amount, 0), loadedAt: new Date().toISOString() };
  }

  function parse(X, wb) {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    const det = detailHeader(rows);
    if (det) return parseDetail(rows, det);
    const card = cardHeader(rows);
    if (card) return parseCard(X, ws, rows, card);
    let title = ''; let kind = ''; let mult = 1;
    let lv = null; let amtCol = -1; let basisCol = -1; let basisAmtCol = -1;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const r = rows[i].map(clean);
      r.forEach((c, j) => {
        if (!title && /세출예산명세서/.test(c)) title = c;
        if (/예산구분/.test(c)) kind = r.slice(j + 1).find((x) => x) || '';
        if (/단위\s*:\s*천원/.test(c)) mult = 1000;
        if (amtCol < 0 && /(경정|예산액)/.test(c)) amtCol = j;
        if (basisCol < 0 && /산출기초/.test(c)) basisCol = j;
      });
      if (!lv && r.includes('세부항목') && r.some((c) => /원가통계/.test(c))) {
        lv = { p: r.indexOf('정책'), u: r.indexOf('단위'), s: r.indexOf('세부'), item: r.indexOf('세부항목'), cost: r.findIndex((c) => /원가통계/.test(c)) };
      }
    }
    if (!lv || amtCol < 0) throw new Error('읽을 수 있는 형식이 아니에요. K-에듀파인에서 받은 "예산내역", "세출예산명세서", "사업관리카드(현액)" 엑셀 중 하나를 올려 주세요.');
    // 산출기초 금액 열: 산출기초 열 오른쪽에서 숫자가 가장 많이 나오는 열
    if (basisCol >= 0) {
      let best = -1; let bestN = 0;
      for (let j = basisCol + 1; j < basisCol + 6; j++) { const n = rows.filter((r) => num(r[j]) != null).length; if (n > bestN) { bestN = n; best = j; } }
      basisAmtCol = best;
    }
    const order = ['p', 'u', 's', 'item', 'cost'];
    const cur = { p: '', u: '', s: '', item: '' };
    const items = []; let last = null; let total = null;
    rows.forEach((raw) => {
      const r = raw.map(clean);
      const amt = num(raw[amtCol]);
      if (r[0] === '세출합계') { total = amt; return; }
      const levelIdx = order.findIndex((k) => lv[k] >= 0 && r[lv[k]] && amt != null);
      if (levelIdx >= 0) {
        const k = order[levelIdx]; const name = stripNo(r[lv[k]]);
        if (k === 'cost') {
          last = { p: cur.p, u: cur.u, s: cur.s, item: cur.item, cost: name, amount: Math.round(amt * mult), basis: [] };
          items.push(last);
        } else {
          cur[k] = name; order.slice(levelIdx + 1, 4).forEach((d) => { cur[d] = ''; }); last = null;
        }
      }
      if (basisCol >= 0 && r[basisCol] && !/^\(단위|^산출기초/.test(r[basisCol]) && last && (levelIdx < 0 || order[levelIdx] === 'cost')) {
        const t = r[basisCol].replace(/\s*=\s*$/, '');
        const a = basisAmtCol >= 0 ? num(raw[basisAmtCol]) : null;
        last.basis.push(a != null ? t + ' = ' + Math.round(a).toLocaleString('ko-KR') + '원' : t);
      }
    });
    if (!items.length) throw new Error('읽을 수 있는 세출 항목이 없어요.');
    const sum = items.reduce((a, x) => a + x.amount, 0);
    return { type: 'spec', title: title || '세출예산명세서', kind: clean(kind), items, total: total != null ? Math.round(total * mult) : sum, loadedAt: new Date().toISOString() };
  }

  /** 부서별 사업관리카드(현액)의 '정산재원'·'일반재원' 칸 읽기 → 세부항목마다 [{s, item, settle, general}]
   *  정산재원에 금액이 있으면 목적사업비·수익자부담금처럼 따로 맞춰야 하는 돈이에요. 칸이 없는 파일이면 null */
  function parseFunds(X, wb) {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    const found = cardHeader(rows); if (!found) return null;
    const hd = rows[found.row].map((c) => clean(c).replace(/\s/g, ''));
    const cs = hd.findIndex((c) => /^정산재원$/.test(c)); const cg = hd.findIndex((c) => /^일반재원$/.test(c));
    if (cs < 0) return null;
    const { h } = found; const out = []; let cur = null; let s = '';
    rows.slice(found.row + 1).forEach((raw) => {
      const r = raw.map(clean);
      if (r.some((c) => SUBTOTAL.test(c))) return;
      if (r[h.s]) s = stripNo(r[h.s]);
      if (r[h.item]) { cur = { s, item: stripNo(r[h.item]), settle: 0, general: 0 }; out.push(cur); }
      if (!cur || !r[h.cost]) return;
      // 합친 칸이면 첫 줄에만, 아니면 줄마다 금액이 있어요. 어느 쪽이든 더하면 세부항목 합계
      cur.settle += Math.round(num(raw[cs]) || 0); if (cg >= 0) cur.general += Math.round(num(raw[cg]) || 0);
    });
    return out.filter((x) => x.s && x.item);
  }

  /** 사업관리카드(현액)의 '지급액' 칸 읽기 → 줄마다 [{ s, item, cost, label, cur, paid }]. 칸이 없는 파일이면 null
   *  only(세부사업 이름)를 주면 그 함수가 참인 세부사업만 돌려줘요. */
  function parsePaid(X, wb, only) {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    const found = cardHeader(rows); if (!found) return null;
    const hd = rows[found.row].map((c) => clean(c).replace(/\s/g, ''));
    const cp = hd.findIndex((c) => /^지급액/.test(c)); if (cp < 0) return null;
    const { h } = found; const out = []; let s = ''; let item = '';
    rows.slice(found.row + 1).forEach((raw) => {
      const r = raw.map(clean);
      if (r.some((c) => SUBTOTAL.test(c))) return;
      if (r[h.s]) { s = stripNo(r[h.s]); item = ''; }
      if (r[h.item]) item = stripNo(r[h.item]);
      if (!r[h.cost] || !s || (only && !only(s))) return;
      out.push({ s, item, cost: stripNo(r[h.cost]), label: r[h.label] || '', cur: Math.round(num(raw[h.cur >= 0 ? h.cur : h.orig]) || 0), paid: Math.round(num(raw[cp]) || 0) });
    });
    return out;
  }

  root.PrevBudget = { parse, parseFunds, parsePaid, setBasis, key, stripNo };
})(typeof window !== 'undefined' ? window : globalThis);
