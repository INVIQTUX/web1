/* 작년 세출예산명세서(K-에듀파인 엑셀) 읽기
 * 정책 > 단위 > 세부사업 > 세부항목 > 원가통계비목 계층과 예산액, 산출기초를 뽑는다.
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

  function parse(X, wb) {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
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
    if (!lv || amtCol < 0) throw new Error('세출예산명세서 형식이 아니에요. K-에듀파인에서 받은 "세출예산명세서" 엑셀을 올려 주세요.');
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
    return { title: title || '세출예산명세서', kind: clean(kind), items, total: total != null ? Math.round(total * mult) : sum, loadedAt: new Date().toISOString() };
  }

  root.PrevBudget = { parse, key, stripNo };
})(typeof window !== 'undefined' ? window : globalThis);
