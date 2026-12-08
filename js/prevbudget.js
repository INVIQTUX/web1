/* 작년 예산 자료(K-에듀파인 엑셀) 읽기
 * ① 세출예산명세서: 정책 > 단위 > 세부사업 > 세부항목 > 원가통계비목 계층과 예산액, 산출기초
 * ② 사업관리카드(현액): 세부사업 > 세부항목 > 원가통계비목 > 산출내역 줄마다 예산액·예산현액(산출기초·부서는 없음)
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
      const h = { s: f(/^세부사업$/), item: f(/^세부항목$/), cost: f(/원가통계/), label: f(/^산출내역$/), cur: f(/^예산현액/), orig: f(/^예산액$/), diff: f(/^증감액$/) };
      if (h.s >= 0 && h.item >= 0 && h.cost >= 0 && h.label >= 0 && (h.cur >= 0 || h.orig >= 0)) return { row: i, h };
    }
    return null;
  }
  const SUBTOTAL = /^\[\s+.*(소\s*계|합\s*계|총\s*계)\s*\]$/;
  /** basis: 'cur' 예산현액(추경 반영, 기본) | 'orig' 예산액 */
  function parseCard(X, ws, rows, found) {
    const { h } = found;
    const cur = { s: '', item: '' }; const items = []; let total = null;
    rows.slice(found.row + 1).forEach((raw) => {
      const r = raw.map(clean);
      const sub = r.find((c) => SUBTOTAL.test(c));
      if (sub) { if (/총\s*계/.test(sub)) total = { cur: num(raw[h.cur]), orig: num(raw[h.orig]) }; return; }
      if (r[h.s]) { cur.s = stripNo(r[h.s]); cur.item = ''; }
      if (r[h.item]) cur.item = stripNo(r[h.item]);
      const vCur = h.cur >= 0 ? num(raw[h.cur]) : null; const vOrig = h.orig >= 0 ? num(raw[h.orig]) : null;
      if (!r[h.cost] || (vCur == null && vOrig == null) || !cur.s) return;
      items.push({ p: '', u: '', s: cur.s, item: cur.item, cost: stripNo(r[h.cost]), label: r[h.label] || '', cur: Math.round(vCur != null ? vCur : vOrig), orig: Math.round(vOrig != null ? vOrig : vCur), amount: 0, basis: [] });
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

  function parse(X, wb) {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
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
    if (!lv || amtCol < 0) throw new Error('읽을 수 있는 형식이 아니에요. K-에듀파인에서 받은 "세출예산명세서"나 "사업관리카드(현액)" 엑셀을 올려 주세요.');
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

  root.PrevBudget = { parse, setBasis, key, stripNo };
})(typeof window !== 'undefined' ? window : globalThis);
