/* 교육청 현황표 읽기(사립중·사립고 공용) — 호남고(go/)와 호남중이 같이 써요
 *  ① [붙임2] 학교기본운영비 현황.xlsx  (시트 '사립중'·'사립고', 제목 '…학교별 학교기본운영비 현황(사립○)')
 *  ② [붙임3] 통합교부사업비 학교별 현황.xlsx (같은 시트 이름, 사업 이름이 열마다, 학교가 줄마다 / 시트 '통합교부사업비 사업 목록'에 담당 부서)
 * 쓰는 법: EduStat.parse(시트들, 학교이름) → { kind: 'basic'|'alloc', basic | allocs, total } 또는 null
 *   시트들 = { 시트이름: sheet_to_json(header:1, raw:true, defval:'') 결과 }
 * 표는 천원 단위라 원으로 바꿔요. 시트를 표(행 배열)로 받아 순수 계산만 해요(브라우저·Node 테스트 공용). */
(function (root) {
  'use strict';
  const nz = (s) => String(s == null ? '' : s).replace(/\s+/g, '');
  const num = (v) => { const n = +String(v == null ? '' : v).replace(/[^\d.\-]/g, ''); return isFinite(n) ? n : 0; };
  const won = (v) => Math.round(num(v) * 1000);
  const findRow = (rows, school) => { const k = nz(school).replace(/등학교$|학교$/, ''); return rows.find((r) => r && nz(r[2]) === k) || rows.find((r) => r && nz(r[2]).replace(/등학교$|학교$/, '') === k) || null; };

  /** 학교 이름으로 볼 시트: 고등학교면 '사립고', 아니면 '사립중' */
  const sheetFor = (school) => (/고(등학교)?$/.test(nz(school)) ? '사립고' : '사립중');
  /** 어떤 현황표인지: 'basic' | 'alloc' | null. sheets = {시트이름: 행 배열} */
  function kindOf(sheets, sheet) {
    const rows = sheets[sheet || '사립고'] || sheets['사립고'] || sheets['사립중']; if (!rows) return null;
    const t = rows.slice(0, 4).map((r) => (r || []).join(' ')).join(' ').replace(/\s+/g, '');
    if (/학교기본운영비현황/.test(t)) return 'basic';
    if (/총액배분사업비|통합교부사업비/.test(t)) return 'alloc';
    return null;
  }

  /** ① 학교기본운영비 현황 → 우리 학교 값(원) */
  function parseBasic(rows, school) {
    const hi = rows.findIndex((r) => r && r.some((c) => nz(c) === '학교명'));
    if (hi < 0) return null;
    const h1 = rows[hi].map(nz); const h2 = (rows[hi + 1] || []).map(nz);
    const col1 = (re) => h1.findIndex((c) => re.test(c));
    const col2 = (re, from) => { for (let i = from || 0; i < h2.length; i++) if (re.test(h2[i])) return i; return -1; };
    const r = findRow(rows.slice(hi + 2), school); if (!r) return null;
    const size = col1(/^학교규모$/);
    const at = (i) => (i >= 0 ? r[i] : 0);
    const p = {
      perSchool: col2(/^교당경비$/), perClass: col2(/^급당경비$/), perStudent: col2(/^학생당경비$/), yearly: col2(/^보정지수$/),
      classActivity: col2(/^학급교육활동비$/), building: col2(/^건물유지비/), support: col2(/^학교운영지원비$/), utility: col2(/^공공요금/), wage: col2(/^학교회계직인건비$/)
    };
    const parts = {}; Object.keys(p).forEach((k) => { parts[k] = won(at(p[k])); });
    const mar = col1(/학교기본운영비$/); // '2027학년도 학교기본운영비' 아래 3~12월 / 1~2월
    const out = {
      classes: num(at(size >= 0 ? size : col2(/^학급수$/))), students: num(at(size >= 0 ? size + 1 : -1)), area: num(at(col2(/면적$/) >= 0 ? col2(/면적$/) : -1)), // 학교규모 아래 '가중면적'(사립중은 '급당학생수'가 끼어 있어요)
      parts,
      basicSubtotal: won(at(col1(/^기본운영비소계$/))),
      allocTotal: won(at(col1(/^통합교부사업비$/))),
      gross: won(at(col1(/운영비산출/))),
      safety: won(at(col1(/^학교안전공제회비/))),
      transfer: won(at(col1(/학교회계전출액/))),
      marDec: won(at(mar)), janFeb: won(at(mar >= 0 ? mar + 1 : -1))
    };
    return out.basicSubtotal ? out : null;
  }

  /** ② 통합교부사업비 학교별 현황 → [{name, amount(원), dept}] */
  function parseAlloc(rows, school, listRows) {
    const hi = rows.findIndex((r) => r && r.some((c) => nz(c) === '학교명'));
    if (hi < 0) return null;
    const names = rows[hi + 1] || [];
    const r = findRow(rows.slice(hi + 2), school); if (!r) return null;
    // 사업 목록 시트(순·부서명·사업명·대상…)에서 담당 부서를 찾아요. 이름이 조금 다르면 앞 다섯 글자가 같고 사립고가 대상인 사업으로
    const L = (listRows || []).filter((x) => x && x[1] && x[2] && !/부서명/.test(x[1])).map((x) => ({ n: nz(x[2]), d: String(x[1]).trim(), hi: /사립\s*고/.test(String(x[3] || '')) }));
    const deptOf = (name) => {
      const k = nz(name); const ex = L.find((x) => x.n === k); if (ex) return ex.d;
      const c = L.filter((x) => x.n.slice(0, 5) === k.slice(0, 5)); const h = c.filter((x) => x.hi);
      return (h.length === 1 ? h[0].d : c.length === 1 ? c[0].d : '');
    };
    // 머리줄은 학교명 칸 다음(4번째 칸)부터 사업명이 이어져요. 사업명 줄의 칸 위치 = 학교 줄의 칸 위치 + 3
    const off = names.length && !nz(names[0]) ? 0 : 3;
    const list = []; let total = 0;
    names.forEach((n, i) => {
      const name = String(n == null ? '' : n).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (!name) return;
      const v = r[i + off];
      if (name === '합계') { total = won(v); return; }
      const a = won(v); if (!a) return;
      list.push({ name, amount: a, dept: deptOf(name) });
    });
    return list.length ? { allocs: list, total } : null;
  }

  /** 한 파일(시트들)에서 우리 학교 값 꺼내기 */
  function parse(sheets, school) {
    const sh = sheetFor(school); const rows = sheets[sh]; if (!rows) return null;
    const kind = kindOf(sheets, sh);
    if (kind === 'basic') { const b = parseBasic(rows, school); return b ? { kind, basic: b } : null; }
    if (kind === 'alloc') { const lk = Object.keys(sheets).find((k) => /사업\s*목록/.test(k)); const a = parseAlloc(rows, school, lk ? sheets[lk] : null); return a ? { kind, allocs: a.allocs, total: a.total } : null; }
    return null;
  }
  const api = { kindOf, parseBasic, parseAlloc, parse, sheetFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EduStat = api;
})(typeof window !== 'undefined' ? window : globalThis);
