/* 행정실 '가용 예산' 계산: 에듀파인 지출실적조회(지출결의)·공공요금및용역관리 파일로 내년 고정비를 어림해요.
 * 파일에서 읽은 값은 브라우저에만 두고, 이 파일에는 계산 규칙만 있어요. 브라우저와 node 시험에서 같이 써요. */
(function (root) {
  'use strict';
  const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const sp = (v) => clean(v).replace(/\s/g, '');
  const num = (v) => { if (typeof v === 'number') return v; const n = parseFloat(String(v == null ? '' : v).replace(/[,\s원]/g, '')); return isFinite(n) ? n : 0; };
  const up = (v) => Math.ceil(v / 1000 - 1e-9) * 1000;
  const DEFAULTS = { util: 0, contract: 3, upkeep: 3, reserve: 0 };
  const GROUPS = [['utility', '공공요금'], ['service', '용역·임대'], ['upkeep', '건물유지비'], ['office', '행정실 운영'], ['labor', '학교 돈으로 주는 인건비'], ['facility', '시설확충(학교 돈)']];
  const CYCLE = { 월: 12, 분기: 4, 반기: 2, 년: 1, 연: 1 };

  /** 날짜 칸(글자·엑셀 날짜 숫자·Date) → 'YYYY-MM' */
  function ym(v) {
    if (v instanceof Date) return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0');
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
    const m = String(v || '').match(/(\d{4})\D{0,2}(\d{1,2})\D{0,2}(\d{1,2})?/); return m ? m[1] + '-' + String(+m[2]).padStart(2, '0') : '';
  }
  function headerRow(aoa, need) {
    for (let i = 0; i < Math.min((aoa || []).length, 40); i++) {
      const r = (aoa[i] || []).map(sp); const ix = {}; let ok = true;
      Object.keys(need).forEach((k) => { ix[k] = r.findIndex((c) => need[k].test(c)); if (ix[k] < 0 && !need[k].opt) ok = false; });
      if (ok) return { row: i, ix };
    }
    return null;
  }
  const optional = (re) => { re.opt = true; return re; };

  /** 지출실적조회(지출결의 탭) → 세부사업|세부항목|산출내역마다 합계와 달별 합계. 못 읽으면 null */
  function parseSpend(aoa) {
    const h = headerRow(aoa, { date: /^지출결의일자$/, amt: /^지출액$/, s: /^세부사업$/, item: /^세부항목$/, label: /^산출내역$/, type: optional(/^업무유형$/), cost: optional(/^원가통계비목$/) });
    if (!h) return parseSpendList(aoa);
    const map = {}; let n = 0; let from = ''; let to = '';
    aoa.slice(h.row + 1).forEach((raw) => {
      const s = clean(raw[h.ix.s]); const item = clean(raw[h.ix.item]); if (!s || !item) return;
      let a = num(raw[h.ix.amt]); if (!a) return;
      if (h.ix.type >= 0 && /반납/.test(clean(raw[h.ix.type])) && a > 0) a = -a;
      const m = ym(raw[h.ix.date]); const label = clean(raw[h.ix.label]);
      const k = [sp(s), sp(item), sp(label)].join('|');
      const x = map[k] = map[k] || { key: k, s, item, label, cost: h.ix.cost >= 0 ? clean(raw[h.ix.cost]) : '', total: 0, n: 0, months: {} };
      x.total += a; x.n++; if (m) { x.months[m] = (x.months[m] || 0) + a; if (!from || m < from) from = m; if (!to || m > to) to = m; }
      n++;
    });
    return { n, from, to, lines: Object.keys(map).map((k) => map[k]) };
  }
  /** 제목에서 달·번호·'외 2종' 같은 꼬리를 떼어 같은 지출끼리 모아요 */
  function titleKey(t) {
    return clean(String(t || '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/외\s*\d*\s*종/g, ' ').replace(/\d{4}\s*[.\-년학]\S*/g, ' ').replace(/\d+\s*(월분?|분기|차|회차)/g, ' ').replace(/(^|\s)[\d.,~\-]+(?=\s|$)/g, ' ').replace(/납부|지급|지출|대금|청구/g, ' '));
  }
  const UTIL = /전기요금|상.?하수도|수도요금|전화요금|스쿨넷|인터넷|우편료|수신료|M2M/i;
  /** 지출결의목록의 '유형'과 제목으로 묶음을 가려요. 고정비가 아니면 null */
  function listGroup(type, title) {
    const t = sp(type); const n = sp(title);
    if (/업무추진비|반납$/.test(n)) return null;
    if (t === '공공요금및용역') {
      if (UTIL.test(n) && !/전기안전|뱅킹/.test(n)) return { g: 'utility' };
      if (/공기청정기|산업안전보건/.test(n)) return { g: 'service', off: true, why: '통합교부 사업비로 나가는 돈일 수 있어 꺼 두었어요' };
      if (/수수료|신문|일보|구독|회비|보험|방송료/.test(n) && !/검사|점검|대행/.test(n)) return { g: 'office' };
      return { g: 'service' };
    }
    if (t === '공사/재산') return /수선/.test(n) ? { g: 'upkeep' } : { g: 'facility', off: true, why: '작년에 한 공사예요. 내년에도 할 것만 켜세요' };
    if (t === '용역') {
      if (/설계|공사|건설|증축/.test(n)) return { g: 'facility', off: true, why: '작년 공사에 딸린 용역이에요. 내년에도 할 것만 켜세요' };
      if (/차량임차|워크숍|연수/.test(n)) return null;
      return /인증/.test(n) ? { g: 'service', off: true, why: '해마다 나가는 돈인지 확인하세요' } : { g: 'service' };
    }
    if (/수선/.test(sp(titleKey(title)))) return { g: 'upkeep' };
    if (/보험료?|공제회비/.test(n) && /납부/.test(n)) return { g: 'office' };
    if (/렌탈|임대료|대청소|수질검사/.test(n)) return { g: 'service' };
    return null;
  }
  /** 지출결의목록(제목만 있는 목록)도 읽어요. 세부사업 칸이 없어 '유형'과 제목으로 추려요 → simple: true */
  function parseSpendList(aoa) {
    const h = headerRow(aoa, { date: /^결의일자$/, title: /^제목$/, amt: /^지급금액$/, kind: optional(/^구분$/), type: optional(/^유형$/) });
    if (!h) return null;
    const rows = [];
    aoa.slice(h.row + 1).forEach((raw) => {
      const title = clean(raw[h.ix.title]); const m = ym(raw[h.ix.date]); if (!title || !m) return; // 맨 아래 합계 줄은 날짜가 없어요
      let a = num(raw[h.ix.amt]); if (!a) return;
      if (h.ix.kind >= 0 && /반납/.test(clean(raw[h.ix.kind])) && a > 0) a = -a;
      rows.push({ title, m, a, type: h.ix.type >= 0 ? clean(raw[h.ix.type]) : '' });
    });
    if (!rows.length) return { n: 0, from: '', to: '', simple: true, lines: [] };
    const from = rows.reduce((p, r) => (r.m < p ? r.m : p), rows[0].m); const to = rows.reduce((p, r) => (r.m > p ? r.m : p), rows[0].m);
    const fy = +from.slice(5) >= 3 ? +from.slice(0, 4) : +from.slice(0, 4) - 1; const last = (fy + 1) + '-02';
    const map = {};
    rows.forEach((r) => {
      const c = listGroup(r.type, r.title); if (!c) return;
      const label = titleKey(r.title); const k = '||' + sp(label);
      // 'N월분'이라고 적힌 지출은 그 달 것으로 세요(다음 달 초에 내는 요금·출납폐쇄 기간 지출도 제 달에 들어가요)
      const mm = r.title.match(/(\d{1,2})\s*월분/); let m = r.m;
      if (mm && +mm[1] >= 1 && +mm[1] <= 12) m = (+mm[1] >= 3 ? fy : fy + 1) + '-' + String(+mm[1]).padStart(2, '0'); else if (m > last) m = last;
      const x = map[k] = map[k] || { key: k, s: '', item: '', label, cost: '', g: c.g, off: !!c.off, why: c.why || '', total: 0, n: 0, months: {} };
      x.total += r.a; x.n++; x.months[m] = (x.months[m] || 0) + r.a;
    });
    return { n: rows.length, from, to, simple: true, lines: Object.keys(map).map((k) => map[k]) };
  }
  /** 공공요금및용역관리 목록 → [{ no, name, part, cycle, times, annual }]. 못 읽으면 null */
  function parseContracts(aoa) {
    const h = headerRow(aoa, { name: /^공공요금및용역명$/, part: /^분납금액$/, cycle: /^지급주기/, no: optional(/^관리번호$/) });
    const out = [];
    if (!h) {
      // '용역목록' 파일: 계약(용역)명·계약금액만 있어요(지급주기 없음) → 한 해 금액으로 봐요
      const h2 = headerRow(aoa, { name: /^계약\(용역\)명$/, amt: /^계약금액$/ }); if (!h2) return null;
      aoa.slice(h2.row + 1).forEach((raw) => { const name = clean(raw[h2.ix.name]); const a = num(raw[h2.ix.amt]); if (!name || a < 1000) return; out.push({ no: '', name, part: a, cycle: '', times: 1, annual: a }); });
      return out;
    }
    aoa.slice(h.row + 1).forEach((raw) => {
      const name = clean(raw[h.ix.name]); if (!name) return;
      const cycle = sp(raw[h.ix.cycle]); const times = CYCLE[cycle] || 1; const part = num(raw[h.ix.part]);
      out.push({ no: h.ix.no >= 0 ? clean(raw[h.ix.no]) : '', name, part, cycle, times, annual: part * times });
    });
    return out;
  }

  /** 실적 줄이 어느 묶음인지(쓰지 않는 줄은 '') */
  function spendGroup(x) {
    if (x.g) return x.g;
    const s = sp(x.s); const it = sp(x.item);
    if (/공공요금/.test(it)) return 'utility';
    if (/시설일반관리/.test(s + it) || (/화장실관리/.test(s + it) && /소모품/.test(sp(x.label)))) return 'upkeep';
    return '';
  }
  /** 계약 이름으로 묶음과 주의할 점을 가려요 */
  function contractGroup(c) {
    const n = sp(c.name);
    if (/업무추진비/.test(n)) return { g: '', why: '고정비가 아니에요' };
    if (/전기요금|상.?하수도|전화요금|인터넷|스쿨넷|우편|수신료|비즈메카/.test(n) && !/전기안전/.test(n)) return { g: '', why: '공공요금은 지출 실적으로 계산해요' };
    if (/공기청정기/.test(n) || /산업안전보건/.test(n)) return { g: 'service', off: true, why: '통합교부 사업비로 나가는 돈이라 뺐어요' };
    if (/당직수당/.test(n)) return { g: 'labor' };
    if (/수수료|보험|방송료|신문|일보|구독|회비/.test(n) && !/검사|점검|소방/.test(n)) return { g: 'office' };
    return { g: 'service' };
  }
  const isMonthly = (x) => /전기|수도/.test(sp(x.label));
  /** 학년도(3월~다음 해 2월) 12달 */
  function schoolMonths(y) { const o = []; for (let i = 0; i < 12; i++) { const m = ((2 + i) % 12) + 1; o.push((m >= 3 ? y : y + 1) + '-' + String(m).padStart(2, '0')); } return o; }

  /** 계약으로 정해진 돈은 단가 × 수량 × 횟수로 풀어요: 대행·유지보수·임대는 12달, 시설물 점검은 상·하반기 2회 */
  function shape(name, raw, n) {
    const k = sp(name); const U = /비데|정수기|공기청정기|복사기/.test(k) ? '대' : '식';
    if (/시설물.*(점검|진단)/.test(k)) return { price: up(raw / 2), qty: 1, qtyU: '식', cnt: 2, cntU: '회' };
    if (n >= 10 || /대행|유지보수|비데|정수기|렌탈|임대|경비|청소용역/.test(k)) return { price: up(raw / 12), qty: 1, qtyU: U, cnt: 12, cntU: '월' };
    return { price: up(raw), qty: 1, qtyU: '식', cnt: 1, cntU: '회' };
  }
  const core = (v) => sp(v).replace(/\([^)]*\)/g, '').replace(/^호남[중고](등학교|학교)?/, '').replace(/^제/, '');
  /** 이름 앞 네 글자가 서로 들어 있으면 같은 것으로 봐요(어림 맞추기라 화면에서 사람이 확인해요) */
  function sameName(a, b) { a = core(a); b = core(b); return a.length >= 4 && b.length >= 4 && (a.indexOf(b.slice(0, 4)) >= 0 || b.indexOf(a.slice(0, 4)) >= 0); }
  /** d: { prev:{lines,from}, cur:{lines}|null, contracts:[]|null, opt, off:{key:bool}, manual:{key:amount}, extra:[{g,name,amount}] }
   *  → { groups:[{id,name,lines:[...],total}], total, notes:[] } */
  function compute(d) {
    const o = Object.assign({}, DEFAULTS, d.opt || {}); const off = d.off || {}; const manual = d.manual || {};
    const lines = []; const notes = [];
    const prev = d.prev && d.prev.lines ? d.prev.lines : []; const curBy = {}; ((d.cur && d.cur.lines) || []).forEach((x) => { curBy[x.key] = x; });
    const py = d.prev && d.prev.from ? (+d.prev.from.slice(5) >= 3 ? +d.prev.from.slice(0, 4) : +d.prev.from.slice(0, 4) - 1) : 0;
    prev.forEach((x) => {
      const g = spendGroup(x); if (!g || x.total <= 0) return;
      const cur = curBy[x.key]; const L = { key: 's:' + x.key, g, name: x.label || x.item, s: x.s, item: x.item, label: x.label, cost: x.cost, last: Math.round(x.total), cur: cur ? Math.round(cur.total) : null, src: 'spend', offDefault: !!x.off, warn: x.why || '' };
      if (g === 'utility' && isMonthly(x) && py) {
        const ms = schoolMonths(py); const vals = ms.map((m) => x.months[m] || 0); const filled = [];
        vals.forEach((v, i) => { if (v > 0) return; const a = vals[(i + 11) % 12]; const b = vals[(i + 1) % 12]; const avg = [a, b].filter((n) => n > 0); if (avg.length) { vals[i] = avg.reduce((p, q) => p + q, 0) / avg.length; filled.push(+ms[i].slice(5)); } });
        let grow = 0;
        if (cur) { const cm = schoolMonths(py + 1); let a = 0; let b = 0; cm.forEach((m, i) => { const pv = x.months[ms[i]] || 0; const cv = cur.months[m] || 0; if (pv > 0 && cv > 0) { a += cv; b += pv; } }); if (b > 0) grow = a / b - 1; }
        const raw = vals.reduce((p, q) => p + q, 0) * (1 + grow) * (1 + o.util / 100);
        L.fill = { price: up(raw / 12), qty: 1, qtyU: '식', cnt: 12, cntU: '월' };
        L.how = '작년 달마다 실적' + (filled.length ? '(' + filled.join('·') + '월은 앞뒤 달 평균)' : '') + (cur ? ' × 올해 늘어난 만큼 ' + (grow >= 0 ? '+' : '') + (Math.round(grow * 1000) / 10) + '%' : '') + (o.util ? ' × 요금 인상 ' + o.util + '%' : '');
      } else {
        const rate = g === 'upkeep' ? o.upkeep : (g === 'service' || g === 'office') ? o.contract : 0; const raw = x.total * (1 + rate / 100);
        L.fill = shape(x.label || x.item, raw, x.n);
        L.how = '작년 실적' + (rate ? ' × 물가 ' + rate + '%' : '') + ' (' + x.n + '번 지출)';
      }
      lines.push(L);
    });
    const seen = {}; const simple = !!(d.prev && d.prev.simple);
    (d.contracts || []).forEach((c, i) => {
      const cg = contractGroup(c); if (!cg.g || c.annual < 1000) return;
      const nk = sp(c.name).replace(/\([^)]*\)/g, ''); const dup = seen[nk]; seen[nk] = true;
      const nc = core(c.name);
      const hit = simple ? prev.find((x) => { const a = core(x.label); const nk = nc; return a.length >= 4 && nk.length >= 4 && (a.indexOf(nk.slice(0, 4)) >= 0 || nk.indexOf(a.slice(0, 4)) >= 0); }) : null;
      const key = 'c:' + (c.no || i) + ':' + sp(c.name); const part = up(c.part * (1 + o.contract / 100));
      const L = { key, g: cg.g, name: c.name, label: c.name, last: Math.round(c.annual), cur: null, src: 'contract', no: c.no, offDefault: !!cg.off || !!dup || simple, warn: cg.why || (dup ? '같은 이름이 두 번 들어 있어요. 하나만 남길지 확인하세요' : hit ? '지출 목록의 \'' + hit.label + '\' 줄과 같은 돈으로 보여 꺼 두었어요' : simple ? '지난 지출 목록에서 못 찾았어요. 새로 생긴 계약이면 켜세요' : ''),
        fill: c.times === 1 ? shape(c.name, c.part * (1 + o.contract / 100), 1) : { price: part, qty: 1, qtyU: /비데|정수기|공기청정기/.test(sp(c.name)) ? '대' : '식', cnt: c.times, cntU: c.times === 12 ? '월' : '회' },
        how: '계약 ' + Math.round(c.part).toLocaleString('ko-KR') + '원 × ' + c.times + (c.times === 12 ? '월' : '회') + (o.contract ? ' × 물가 ' + o.contract + '%' : '') };
      lines.push(L);
    });
    (d.extra || []).forEach((e, i) => { if (!e) return; lines.push({ key: 'x:' + i, g: e.g || 'facility', name: e.name || '', label: e.name || '', last: null, cur: null, src: 'extra', xi: i, fill: { price: up(+e.amount || 0), qty: 1, qtyU: '식', cnt: 1, cntU: '회' }, how: '직접 넣은 줄' }); });
    lines.forEach((L) => {
      L.auto = L.fill.price * L.fill.qty * L.fill.cnt; L.autoFill = L.fill;
      L.on = off[L.key] != null ? !off[L.key] : !L.offDefault;
      const m = manual[L.key];
      if (m && typeof m === 'object') { L.manual = true; L.fill = { price: Math.round(+m.price || 0), qty: +m.qty || 0, qtyU: m.qtyU || '식', cnt: +m.cnt || 0, cntU: m.cntU || '회' }; }
      else if (m != null && m !== '') { L.manual = true; L.fill = { price: up(+m || 0), qty: 1, qtyU: '식', cnt: 1, cntU: '회' }; }
      L.amount = L.fill.price * L.fill.qty * L.fill.cnt;
    });
    const groups = GROUPS.map(([id, name]) => { const ls = lines.filter((L) => L.g === id); return { id, name, lines: ls, total: ls.filter((L) => L.on).reduce((a, L) => a + L.amount, 0), last: ls.reduce((a, L) => a + (L.last || 0), 0) }; });
    const reserve = up(+o.reserve || 0);
    return { groups, reserve, total: groups.reduce((a, g) => a + g.total, 0) + reserve, notes };
  }
  const api = { titleKey, listGroup, shape, sameName, parseSpend, parseContracts, compute, spendGroup, contractGroup, schoolMonths, DEFAULTS, GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FixedCost = api;
})(typeof window !== 'undefined' ? window : globalThis);
