/* 온라인 예산요구서 — 계산·추천·파싱 순수 함수 (브라우저와 Node 테스트에서 함께 사용) */
(function (root) {
  'use strict';

  const fmt = (n) => (n == null || n === '' || isNaN(n) ? '' : Number(n).toLocaleString('ko-KR'));
  const key = (s) => String(s || '').replace(/[\s()（）·․•\-_/]/g, '').toLowerCase();

  /* ---------- 산출식: 단가 × 수량 × 횟수 ---------- */
  const QTY_UNITS = ['명', '개', '식', '권', '대', '부', '학급', '팀', '세트', '건', '장', '박스', '인', '곳', '종'];
  const CNT_UNITS = ['회', '월', '개월', '분기', '학기', '일', '차', '년', '식', '주', '끼', '박', '시간'];
  // 에듀파인 품의등록 단위 목록(화면에서 확인한 것) + 자주 쓰는 단위. 여기 없는 단위는 주의 표시
  const EDU_UNITS = ['동', '개소', '학급', '교', '회', '시간', '시수', '종목', '개월', '점수', '과정', '기관', '종', '연구회', '점', '팀'];
  const UNIT_OK = new Set([...QTY_UNITS, ...CNT_UNITS, ...EDU_UNITS, '매', '켤레', '벌', '통', '병', '롤', '개월분', '인분', '명분', '학년', '반', '박', '편', '쪽', '면', '대수', '台', '끼']);
  const unitOk = (u) => { const t = String(u || '').trim().replace(/\(.*\)$/, ''); return !t || UNIT_OK.has(t); };

  /** 숫자 칸 값 읽기: "4,807,000원" → 4807000, "2.5" → 2.5. 못 읽으면 null */
  function num(v) {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v).replace(/[,\s원]/g, '');
    if (!s) return null;
    const m = s.match(/^-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }

  /** 칸에 쓴 식 계산: 6410000/23, 30000*25, 1,200×3 같은 사칙연산. 식이 아니면 null */
  function calc(v) {
    if (v == null) return null;
    const s = String(v).replace(/[,\s원]/g, '').replace(/^=/, '').replace(/[×xX]/g, '*').replace(/÷/g, '/');
    if (!/[-+*/]/.test(s.replace(/^-/, '')) || !/^[\d.+\-*/()]+$/.test(s)) return null;
    try { const n = Function('"use strict";return (' + s + ')')(); return typeof n === 'number' && isFinite(n) ? n : null; } catch (e) { return null; }
  }

  /** 행 금액 = 단가×수량×횟수, 에듀파인처럼 1,000원 미만 올림(roundUnit) */
  function amount(row, roundUnit) {
    const p = num(row.price); const q = num(row.qty); const c = num(row.cnt);
    if (p == null || q == null || c == null) return 0;
    const raw = Math.round(p * q * c * 100) / 100;
    const u = roundUnit == null ? 1000 : +roundUnit || 1;
    return u <= 1 ? Math.round(raw) : Math.ceil(raw / u - 1e-9) * u;
  }

  /** 에듀파인·관리자 화면에 넘길 산출식 문자열: 30,000원×25명×2회 */
  function formula(row) {
    const p = num(row.price); const q = num(row.qty); const c = num(row.cnt);
    if (p == null || q == null || c == null) return '';
    // 한 번(1회)뿐이면 횟수는 적지 않아요: 30,000원×25명
    return fmt(p) + '원×' + fmt(q) + (row.qtyU || '') + (c === 1 && (row.cntU || '회') === '회' ? '' : '×' + fmt(c) + (row.cntU || ''));
  }

  /** 칸이 비었거나 잘못된 곳 */
  function problems(row) {
    const out = [];
    if (num(row.price) == null) out.push('price'); else if (num(row.price) < 0) out.push('price');
    if (num(row.qty) == null || num(row.qty) <= 0) out.push('qty');
    if (num(row.cnt) == null || num(row.cnt) <= 0) out.push('cnt');
    return out;
  }

  /** 기존 산출식 문자열을 3칸으로 나눈다. "4,807,000원*23명*12월" → {price,qty,qtyU,cnt,cntU}
   *  + − ( ) 이 들어 있거나 곱하기가 3개를 넘으면 null (다시 입력 필요) */
  function splitFormula(text) {
    let s = String(text || '').trim();
    if (!s) return null;
    s = s.replace(/\s*=\s*[\d,]*\s*원?\s*$/, ''); // 에듀파인 산출식 끝의 '=' (예: 30,000원*10명=)
    s = s.replace(/[＊xX✕]/g, '×').replace(/\*/g, '×');
    if (/[+＋()（）\[\]{}÷/]|[^\d]-|^-/.test(s)) return null;
    const parts = s.split('×').map((x) => x.trim()).filter(Boolean);
    if (!parts.length || parts.length > 3) return null;
    const read = (t) => { const m = t.replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*(.*)$/); return m ? { n: parseFloat(m[1]), u: m[2].trim().replace(/^개교$/, '교') } : null; }; // 에듀파인 산출식의 '1개교'는 단위 '교'
    const r = parts.map(read);
    if (r.some((x) => !x)) return null;
    // 천원·만원 표기
    const mul = (x) => (/^천원/.test(x.u) ? 1000 : /^만원/.test(x.u) ? 10000 : 1);
    const price = r[0].n * mul(r[0]);
    const q = r[1] || { n: 1, u: '식' };
    const c = r[2] || { n: 1, u: '회' };
    return { price, qty: q.n, qtyU: q.u || '', cnt: c.n, cntU: c.u || '' };
  }

  /* ---------- 원가통계비목 추천 ---------- */
  // 위에서부터 먼저 맞는 규칙을 쓴다. check: 한도·자산 판단이 필요해 사람이 확인해야 하는 비목
  const RULES = [
    [/업무추진|협의회|간담회|격려|축하|화환|조화|조의|경조/, '일반업무추진비', true],
    [/맞춤형복지/, '맞춤형복지비'],
    [/교직원.*(연수|체육|생일|건강|복지|동호회|식사)|직무연수|교직원\s*피복/, '교직원복지비'],
    [/식재료/, '급식용식재료비'],
    [/우유/, '우유급식비'],
    [/전기\s*요금|전기료/, '전기요금'],
    [/상하수도|수도\s*요금/, '상하수도료'],
    [/가스|난방유|등유|경유|휘발유|연료|주유/, '연료비'],
    [/통신|전화|인터넷|우편|보험료|자동차세|등기/, '기타공공요금'],
    [/출장|여비|숙박비\(교직원\)/, '여비'],
    [/강사|강의|심사|자문|원고|보결|수당|사례/, '운영수당'],
    [/장학금|교복|졸업앨범|체육복|학생증|교과서|학생.*(검진|검사)|정서행동/, '학생복지비'],
    [/학습준비물|준비물/, '학습준비물'],
    [/도서\s*구입|장서|신간|도서관\s*자료/, '도서구입비'],
    [/공사|설계|감리|증축|개축|리모델링/, '시설비', true],
    [/노트북|컴퓨터|태블릿|프린터|복합기|냉장고|에어컨|빔|프로젝터|칠판|비품|책상|의자|사물함|카메라|악기/, '비품구입비', true],
    [/인쇄|복사|사무용품|소모품|토너|잉크|용지|수선|수리|임차|위탁|용역|수수료|청소|소독|방역|유지보수|정수기|사용료/, '일반수용비'],
    [/체험|견학|수련|숙박|차량|버스|입장료|재료|교구|기자재|대회|행사|간식|다과|상품|시상|교재|프로그램|동아리|축제|캠프|활동/, '교육운영비']
  ];
  const CHECK = /업무추진비|업무수행경비|시설비|비품구입비/;

  /** 작년 예산(에듀파인 세출예산명세서)에서 같은 줄을 찾아 그 비목을 써요.
   *  prev: [{ s, item, cost, b: 산출기초 }]. 맞는 비목이 하나로 정해질 때만 돌려줘요. */
  function prevCost(row, prev, ok) {
    if (!prev || !prev.length) return null;
    const ks = key(row.s); const ki = key(row.item); const kb = key(row.basis);
    const one = (list) => { const c = [...new Set(list.map((x) => x.cost).filter((n) => n && ok(n)))]; return c.length === 1 ? c[0] : null; };
    const byBasis = (list) => (kb.length >= 2 ? list.filter((x) => x.b && (key(x.b).includes(kb) || kb.includes(key(x.b).replace(/=.*$/, '')))) : []);
    if (ki) {
      const same = prev.filter((x) => key(x.item) === ki && (!ks || key(x.s) === ks));
      let c = one(byBasis(same)) || one(same);
      if (c) return { cost: c, check: false, why: '작년 예산(같은 세부항목)' };
      // 세부사업 이름을 세부항목 칸에 적은 경우
      const asSub = prev.filter((x) => key(x.s) === ki);
      c = one(byBasis(asSub)) || one(asSub);
      if (c) return { cost: c, check: false, why: '작년 예산(같은 세부사업)' };
    }
    if (kb.length >= 3) {
      const c = one(byBasis(ks ? prev.filter((x) => key(x.s) === ks) : prev));
      if (c) return { cost: c, check: false, why: '작년 예산(비슷한 산출내역)' };
    }
    return null;
  }

  /** {s 세부사업, item 세부항목, basis 산출내역} → { cost, check, why }. prev: 작년 예산 비목표(있으면 먼저 봐요) */
  function suggestCost(row, guide, prev) {
    const costs = new Set(((guide && guide.cost) || []).filter((c) => c.pri !== false).map((c) => c.name));
    const ok = (n) => !costs.size || costs.has(n);
    const text = [row.item, row.basis].join(' ');
    // 0) 업무추진비처럼 꼭 살펴야 하는 낱말은 작년 값보다 먼저 확인 표시
    const p0 = prevCost(row, prev, ok);
    if (p0) { const chk = RULES.find(([re, , c]) => c && re.test(text)); return chk ? Object.assign(p0, { check: true }) : Object.assign(p0, { check: CHECK.test(p0.cost) }); }
    // 세부사업 칸이 비었는데 세부항목에 세부사업 이름을 적었으면 그 세부사업으로 봐요
    const subName = !row.s && row.item ? ((guide && guide.templates) || []).find((t) => key(t.s) === key(row.item)) : null;
    const sKey = key(row.s || (subName && subName.s));
    const tpl = ((guide && guide.templates) || []).filter((t) => key(t.s) === sKey);
    // 1) 같은 세부사업·세부항목의 표준안 비목이 하나뿐이면 그대로
    const same = [...new Set(tpl.filter((t) => key(t.item) === key(row.item)).map((t) => t.cost))].filter(ok);
    // 2) 산출내역 낱말 규칙
    for (const [re, cost, chk] of RULES) {
      if (re.test(text) && ok(cost)) {
        if (same.length && !same.includes(cost) && same.length === 1 && !chk) break; // 표준안이 분명하면 표준안 우선
        return { cost, check: !!chk || CHECK.test(cost), why: '산출내역 낱말' };
      }
    }
    if (same.length === 1) return { cost: same[0], check: CHECK.test(same[0]), why: '표준안' };
    // 3) 산출내역이 표준안 산출내역과 겹치면
    const kb = key(row.basis);
    if (kb) {
      const hit = tpl.find((t) => t.basis && (key(t.basis).includes(kb) || kb.includes(key(t.basis))));
      if (hit && ok(hit.cost)) return { cost: hit.cost, check: CHECK.test(hit.cost), why: '표준안 산출내역' };
    }
    // 4) 그 세부사업에서 가장 많이 쓰는 비목
    if (tpl.length && (row.item || row.basis)) {
      const cnt = {}; tpl.forEach((t) => { if (ok(t.cost) && !CHECK.test(t.cost)) cnt[t.cost] = (cnt[t.cost] || 0) + 1; });
      const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
      if (best) return { cost: best[0], check: true, why: '세부사업에서 많이 쓰는 비목' };
    }
    return { cost: '', check: true, why: '' };
  }

  /** 지침 표준 세부사업 목록 [{s, p, u}] */
  function subList(guide) {
    const out = [];
    ((guide && guide.programs) || []).forEach((p) => (p.units || []).forEach((u) => (u.subs || []).forEach((s) => out.push({ s: s.name, p: p.name, u: u.name, items: s.items || '' }))));
    return out;
  }

  /* ---------- 업무분장표(.hwpx) 읽기 ---------- */
  const DEPT_MARK = /^[➊-➓❶-❿①-⑳\s]*/;
  /** 표 행 배열([[셀,…],…]) → [{name, head, people:[{role,name}]}] */
  /** 부서 이름으로 쓸 만한지(업무분장표가 아닌 표의 '…송부', '예산교부', '외부' 같은 글자를 걸러요) */
  const okDept = (n) => /^[가-힣0-9()·A-Za-z]{1,16}(부|실|과|팀|\))$/.test(n) && n.length >= 2 && !/교부$|송부$|^외부$|심의|의결|확정|제출|^실$/.test(n);
  const NOT_NAME = /^(부장|교사|교감|교장|실장|주무관|담임|부담임|기간제|강사|실무사|교무|행정|업무|담당|성명|직위|직책|비고|계|합계|학년|전담|협력|보건|사서|상담|영양|특수|교과|교육|운영|총괄|지원|관리|기획|연구|학생|학부모|정보|진로|진학|안전|생활|인권|방과후|기숙사|평가|학적|학사|홍보|계약|회계|시설|급식|도서|방송|체육|예술|과학|수학|국어|영어|사회|음악|미술)$/;
  const isPerson = (n) => /^[가-힣]{2,4}$/.test(n) && !NOT_NAME.test(n) && !/^부장|(부|실|과|팀|업무|담당|교사|관리|운영|지원|실장|부장|팀장|교장|교감|주무관|대우)$/.test(n);
  const sq = (t) => String(t || '').replace(/\s+/g, '');
  /** 사람 칸 → 이름: '홍길동(부장)', '홍길동 (팀장)', '홍길동•정보T', '홍 길 동' 모두 '홍길동'으로 */
  const cellName = (t) => sq(t).replace(/[(（][^)）]*[)）]?/g, '').split(/[•·,/]/)[0];
  const cellTag = (t) => (sq(t).match(/[(（]([^)）]*)/) || [])[1] || '';
  /** 부서 이름 고르기: 띄어쓰기·가운뎃점 모양(‧·ㆍ)·번호 표시를 같게 */
  const normDept = (t) => { let n = String(t || '').replace(DEPT_MARK, '').replace(/\s+/g, '').replace(/[‧ㆍ∙・]/g, '·'); if (/^\d학년$/.test(n)) n += '부'; return n; };
  /** 같은 부서인지(이름이 조금 달라도): 한글만 남겨 한쪽이 다른 쪽을 품으면 같다고 봐요. 예) 인성·인권부 ⊂ 안전‧인성인권부, AI에듀테크부 ~ 에듀테크부 */
  const deptCore = (n) => normDept(n).replace(/[^가-힣0-9]/g, '').replace(/부$/, '');
  /** 두 부서 이름이 같은 부서인지: 'same'(글자 하나 차이·AI 같은 영문·'부' 차이) | 'maybe'(한쪽이 다른 쪽을 품음, 사람이 확인) | '' */
  function likeDept(a, b) {
    const x = deptCore(a); const y = deptCore(b); if (!x || !y) return '';
    if (x === y) return 'same';
    if (Math.min(x.length, y.length) >= 5 && Math.abs(x.length - y.length) === 1) { // 한 글자 더 들어간 것만(창의체험활동 ↔ 창의적체험활동)
      const s1 = x.length > y.length ? x : y; const s2 = s1 === x ? y : x;
      let i = 0; while (i < s2.length && s1[i] === s2[i]) i++;
      if (s1.slice(i + 1) === s2.slice(i)) return 'same';
    }
    if (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x))) return 'maybe';
    return '';
  }
  /** 업무분장표 사람별 업무 글에서 이 줄(세부사업·세부항목·산출내역)과 가장 맞는 사람 찾기.
   *  글자 두 개씩 묶어(bigram) 겹치는 수로 재요. 흔한 말(교육·운영·학교…)은 빼요. 같은 부서 사람만, 1등이 하나이고 2개 이상 겹칠 때만 */
  const DUTY_STOP = new Set(['교육', '운영', '학교', '지원', '사업', '관리', '활동', '구입', '업무', '학생', '교사', '계획', '행사', '기타', '경비', '물품', '일반', '수용', '운영비', '교직', '직원', '부서', '담당', '추진', '실시', '협의', '비용']);
  const bigrams = (t) => { const out = new Set(); String(t || '').split(/[^가-힣A-Za-z0-9]+/).forEach((w) => { for (let i = 0; i + 1 < w.length; i++) { const g = w.slice(i, i + 2); if (/[가-힣]{2}/.test(g) && !DUTY_STOP.has(g)) out.add(g); } }); return out; };
  function dutyGuess(row, idx, deptName) {
    const want = bigrams([row.s, row.item, row.basis].join(' ')); if (!want.size) return null;
    const pool = (idx || []).filter((p) => p.w && (!deptName || key(p.d) === key(deptName) || likeDept(p.d, deptName) === 'same'));
    const sc = new Map();
    pool.forEach((p) => { const have = bigrams(p.w); let n = 0; want.forEach((g) => { if (have.has(g)) n++; }); if (n > (sc.get(p.n) || 0)) sc.set(p.n, n); });
    const top = [...sc.entries()].sort((a, b) => b[1] - a[1]);
    if (!top.length || top[0][1] < 2 || (top[1] && top[1][1] === top[0][1])) return null;
    return { name: top[0][0], score: top[0][1] };
  }
  /** 부서 이름 규칙: 한글·영문·숫자만(띄어쓰기·특수문자 뺌). 기본 부서 두 개는 그대로 */
  const BUILTIN_DEPTS = ['행정실', '행정실(인건비)'];
  const cleanDept = (s) => { const t = String(s || '').trim(); return BUILTIN_DEPTS.includes(t) ? t : t.replace(/[^가-힣A-Za-z0-9]/g, ''); };
  const sameDept = (a, b) => { const x = deptCore(a); const y = deptCore(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)))); };
  /** 맨 위 가로형 부장표(제목 줄 '교무기획부장|교육연구부장|…', 다음 줄 이름) → 공식 부서 목록 */
  function dutyHeads(rows) {
    for (let i = 0; i + 1 < rows.length; i++) {
      const h = rows[i].map(sq); const hits = h.filter((t) => /^.{2,14}부장$/.test(t) && !/^부장/.test(t));
      if (hits.length < 3 || hits.length < h.filter(Boolean).length * 0.6) continue;
      const nx = rows[i + 1];
      return h.map((t, k) => (/^.{2,14}부장$/.test(t) ? { name: normDept(t.replace(/장$/, '')), head: isPerson(cellName(nx[k])) ? cellName(nx[k]) : '', people: [] } : null)).filter((x) => x && okDept(x.name));
    }
    return [];
  }
  /** 표 행 배열([[셀,…],…]) → [{name, head, people:[{role,name}]}]. 맨 위 부장표가 있으면 결과.official에 공식 부서 목록 */
  function parseDuty(rows) {
    const out = []; let cur = null; let staff = false; // staff: '직위|성명|업무' 꼴(부서 칸 없는 행정실 표)
    const all = rows.map((r) => r.map(sq).join('|')).join('\n');
    for (const r of rows) {
      const cells = r.map((c) => String(c || '').trim());
      if (!cells.length) continue;
      const head0 = sq(cells[0]);
      if (head0 === '부서' || /업무분장표/.test(cells.join(''))) { staff = false; continue; }
      // 부서 칸이 없는 '직위 및 직급 | 성 명 | 담당 업무' 표: 행정실 표로 읽어요
      if (cells.map(sq).includes('성명') && !cells.map(sq).some((t) => /^부서/.test(t))) { if (/행정실/.test(all)) { staff = true; cur = out.find((d) => d.name === '행정실') || null; if (!cur) { cur = { name: '행정실', head: '', people: [] }; out.push(cur); } } continue; }
      if (/담임공통|^담임|^학년반/.test(cells[0])) { cur = null; continue; }
      let role; let name; let rest;
      if (staff && cur) { rest = cells; } else if (cells.length >= 4 && !cells[0] && cur) { rest = cells.slice(1); } else if (cells.length >= 4) {
        if (!/부$|학년$|실$/.test(head0)) { cur = null; continue; }
        cur = { name: normDept(cells[0]), head: '', people: [] }; out.push(cur);
        rest = cells.slice(1);
      } else if (cur && cells.length >= 2) { rest = cells; } else continue;
      // 학교마다 칸 순서가 달라요(직위·성명·업무 / 성명·업무 / 업무·성명). 사람 이름처럼 생긴 칸을 찾아 쓰고, 업무 내용(•…)은 이름으로 쓰지 않아요
      const ni = rest.findIndex((t) => !/^[•·\-※○◦▪]/.test(String(t).trim()) && isPerson(cellName(t)));
      if (ni < 0) continue;
      name = cellName(rest[ni]); const tag = cellTag(rest[ni]);
      role = [tag].concat(rest.slice(0, ni), rest.slice(ni + 1)).filter((t) => t && t.length <= 12 && !/^[•·\-※○◦▪]/.test(t)).join(' ');
      if (/부장|실장|팀장/.test(tag) && !cur.head) cur.head = name;
      if (/부장|실장/.test(role) && !cur.head) cur.head = name;
      if (!cur.head && /부장|실장/.test(rest.join(' ').slice(0, 40)) && ni <= 1) cur.head = name;
      cur.people.push({ role: role.replace(/\s+/g, ''), name, work: rest.filter((t, i) => i !== ni).join(' ').replace(/\s+/g, ' ').trim() });
    }
    // 업무분장표가 아닌 표(지침의 일정표 등)에서 '…송부', '예산교부', '외부' 같은 글자가 부서로 잡히지 않게: 부서 이름은 짧은 한글, 사람 이름은 2~4글자
    const okName = (n) => /^[가-힣]{2,4}$/.test(n);
    const list = out.filter((d) => okDept(d.name) && d.people.some((x) => okName(x.name)) && (d.head ? okName(d.head) : true));
    // 같은 이름 부서가 두 번(쪽이 넘어가며) 나오면 하나로
    const uniq = []; list.forEach((d) => { const o = uniq.find((x) => x.name === d.name); if (o) { o.people = o.people.concat(d.people); if (!o.head) o.head = d.head; } else uniq.push(d); });
    uniq.official = dutyHeads(rows);
    return uniq;
  }
  /** 업무분장표 결과를 공식 부서 기준으로 정리: 맨 위 부장표가 있으면 그 부서들만(본표의 이름이 조금 다른 부서는 합침), 행정실은 늘 둠.
   *  돌려주는 값: { list, dropped:[본표에만 있고 공식 목록에 없는 부서 이름] } */
  function dutyOfficial(res) {
    const off = (res && res.official) || [];
    if (off.length < 3) return { list: res || [], dropped: [] };
    const list = off.map((o) => ({ name: o.name, head: o.head, people: [], official: true }));
    const dropped = [];
    (res || []).forEach((d) => {
      if (d.name === '행정실') { list.push(d); return; }
      const o = list.find((x) => x.official && sameDept(x.name, d.name));
      if (o) { o.people = o.people.concat(d.people); if (!o.head) o.head = d.head; if (d.name !== o.name) (o.alias = o.alias || []).push(d.name); } else dropped.push(d.name);
    });
    return { list, dropped };
  }

  /** hwpx section XML 문자열 → 표 행 배열 */
  function hwpxRows(xml) {
    const rows = [];
    const trRe = /<hp:tr\b[^>]*>([\s\S]*?)<\/hp:tr>/g; let m;
    while ((m = trRe.exec(xml))) {
      const cells = []; const tcRe = /<hp:tc\b[^>]*>([\s\S]*?)<\/hp:tc>/g; let c;
      while ((c = tcRe.exec(m[1]))) {
        const t = []; const tRe = /<hp:t>([^<]*)<\/hp:t>/g; let x;
        while ((x = tRe.exec(c[1]))) t.push(x[1]);
        cells.push(t.join('').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      }
      rows.push(cells);
    }
    return rows;
  }

  /* ---------- 명단 붙여넣기 (이름, 이메일, 부서, 관리자) ---------- */
  function parseRoster(text, deptNames) {
    const dn = (deptNames || []).map((d) => ({ d, k: key(d) }));
    const findDept = (t) => { const k = key(t); if (!k) return null; const hit = dn.find((x) => x.k === k) || dn.find((x) => x.k.startsWith(k) || k.startsWith(x.k)); return hit ? hit.d : null; };
    const out = []; const bad = []; const names = [];
    String(text || '').split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const cells = line.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').trim());
      const email = (cells.find((c) => /@/.test(c)) || '').toLowerCase();
      if (/이메일|email/i.test(line) && !email) return; // 머리줄
      const name = cells.find((c) => c && !/@/.test(c) && !findDept(c) && !/^(o|O|관리자|예|y|Y)$/.test(c) && !/^\d+$/.test(c)) || '';
      const depts = [];
      cells.forEach((c) => c.split(/[;/·]/).forEach((p) => { const d = findDept(p); if (d && !depts.includes(d)) depts.push(d); }));
      const admin = cells.some((c) => /^(o|O|관리자|예|y|Y)$/.test(c));
      if (!email && name && /^[가-힣A-Za-z\s]{2,20}$/.test(name)) { const nm = name.replace(/\s+/g, ''); const was = names.find((x) => x.name === nm); if (was) depts.forEach((d) => { if (!was.depts.includes(d)) was.depts.push(d); }); else names.push({ name: nm, depts }); return; } // 이메일 없이 이름만: 나중에 이메일 적기
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { bad.push(i + 1); return; }
      out.push({ email, name, depts, admin });
    });
    return { rows: out, bad, names };
  }

  /* ---------- 세입: 에듀파인 세입예산관리 화면의 탭과 산출식 ---------- */
  const REV_TABS = ['교특전입금', '수익자부담금', '보조금및지원금', '일반', '법인/타학교전입금', '발전기금전입금', '기금전입금'];
  // 세부사업까지 적는 탭(수익자부담금은 줄마다, 보조금및지원금은 아래 '세부사업 상세내용'에)
  const REV_SUB_TABS = ['수익자부담금', '보조금및지원금'];
  /** 에듀파인 산출식 칸에 그대로 붙일 글자: 5,000원*10명*100일=  (에듀파인이 쓰는 모양 그대로, 끝에 '=') */
  function eduFormula(row) {
    const p = num(row.price); const q = num(row.qty); const c = num(row.cnt);
    if (p == null || q == null || c == null) return '';
    const third = c === 1 && (!row.cntU || row.cntU === '회') ? '' : '*' + fmt(c) + (row.cntU || '');
    return fmt(p) + '원*' + fmt(q) + (row.qtyU || '') + third + '=';
  }
  /** 에듀파인 세입예산관리에서 [파일]로 내려받은 목록(예: 일반예산목록.xlsx)을 읽어요.
   *  aoa: 시트의 줄 배열. 돌려주는 값: { tab, rows: [{ sub, item, basis, prevF, prev }] } 또는 null */
  function parseEduRevenue(aoa) {
    const txt = (v) => String(v == null ? '' : v).replace(/^\*\s*/, '').trim();
    const hi = (aoa || []).findIndex((r) => (r || []).some((v) => txt(v) === '원가통계비목'));
    if (hi < 0) return null;
    const title = txt(((aoa.find((r) => (r || []).some((v) => txt(v))) || []).find((v) => txt(v))) || '').replace(/\s/g, '').replace(/목록$/, '');
    const tab = REV_TABS.find((t) => title.indexOf(t.replace(/\s/g, '')) === 0) || REV_TABS.find((t) => title.replace(/예산$/, '') === t) || title.replace(/예산$/, '');
    const h = aoa[hi].map(txt); const col = (name) => h.findIndex((x) => x === name);
    const cItem = col('원가통계비목'); const cBasis = col('산출내역'); const cSub = h.findIndex((x) => x === '세부사업');
    let cPrev = col('전년 최종예산'); if (cPrev < 0) cPrev = col('전년 본예산');
    const rows = [];
    for (let i = hi + 1; i < aoa.length; i++) {
      const r = aoa[i] || []; const item = txt(r[cItem]); if (!item || item === '원가통계비목') continue;
      const prev = cPrev >= 0 ? Math.round(+String(r[cPrev + 1] == null ? 0 : r[cPrev + 1]).replace(/,/g, '') || 0) : 0;
      rows.push({ sub: cSub >= 0 ? txt(r[cSub]) : '', item, basis: cBasis >= 0 ? txt(r[cBasis]) : '', prevF: cPrev >= 0 ? txt(r[cPrev]) : '', prev });
    }
    return { tab, rows };
  }

  /* ---------- 인건비 종류(내 담당 화면의 묶음) ---------- */
  const PAY_KINDS = ['교원보수', '직원보수', '대체인건비', '교육공무직'];
  /** 세부사업·세부항목 이름으로 인건비 종류를 가려요. 인건비가 아니면 '' */
  function payKind(r) {
    const head = String((r && r.s) || '') + ' ' + String((r && r.item) || '');
    if (!/인건비|보수|급여|임금/.test(head)) return '';
    const t = head + ' ' + String((r && r.basis) || '');
    if (/실무사|복지사|공무직|무기계약|조리|영양사|사서|상담사|지킴이/.test(t)) return '교육공무직';
    if (/기간제|대체|시간강사|강사/.test(t)) return '대체인건비';
    if (/사무직원|직원|행정/.test(head)) return '직원보수';
    if (/교원|교사|교장|교감/.test(head)) return '교원보수';
    return '';
  }

  /* ---------- 파이어베이스 보안 규칙 ---------- */
  function rules(ownerEmail) {
    const owner = String(ownerEmail || '').trim().toLowerCase().replace(/[^a-z0-9@._+\-]/g, '');
    return [
      "rules_version = '2';",
      '// ' + ((typeof window !== 'undefined' && window.SITE && window.SITE.short) || '') + ' 온라인 예산요구서 보안 규칙. 관리자 이메일만 바꿔 넣고 그대로 붙여 넣으세요.',
      'service cloud.firestore {',
      '  match /databases/{database}/documents {',
      '    function signedIn() { return request.auth != null && request.auth.token.email != null && request.auth.token.email_verified == true; }',
      '    // 옛 도메인 g.jbedu.kr과 ai.jbedu.kr은 @ 앞이 같으면 같은 사람: 명단에 있는 쪽 주소로 봐요(이 두 도메인만)',
      '    function rawEmail() { return request.auth.token.email.lower(); }',
      "    function altEmail() { return rawEmail().matches('.*@g[.]jbedu[.]kr') ? rawEmail().split('@')[0] + '@ai.jbedu.kr' : (rawEmail().matches('.*@ai[.]jbedu[.]kr') ? rawEmail().split('@')[0] + '@g.jbedu.kr' : rawEmail()); }",
      '    // 한 사람 여러 주소: alias/{로그인 주소} = { to: 명단 주소 } (관리자가 명단 합치기·주소 더하기로 만들어요)',
      '    function aliasDoc() { return /databases/$(database)/documents/alias/$(rawEmail()); }',
      '    function email() { return exists(/databases/$(database)/documents/allow/$(rawEmail())) ? rawEmail() : (exists(aliasDoc()) ? get(aliasDoc()).data.to : ((altEmail() != rawEmail() && exists(/databases/$(database)/documents/allow/$(altEmail()))) ? altEmail() : rawEmail())); }',
      "    function owner() { return signedIn() && email() == '" + owner + "'; }",
      '    function allowDoc() { return /databases/$(database)/documents/allow/$(email()); }',
      '    function allowed() { return signedIn() && exists(allowDoc()); }',
      '    function admin() { return owner() || (allowed() && get(allowDoc()).data.admin == true); }',
      '    function inDept(d) { return allowed() && d in get(allowDoc()).data.depts; }',
      '    function stDoc(y, d) { return /databases/$(database)/documents/years/$(y)/status/$(d); }',
      "    function open(y, d) { return !exists(stDoc(y, d)) || get(stDoc(y, d)).data.state == 'draft'; }",
      '    // 조정자(교감선생님): 맡은 부서는 제출 뒤에도(확정 전까지) 고치고, 부서 한도를 정해요',
      "    function mid() { return allowed() && get(allowDoc()).data.get('mid', false) == true; }",
      "    function notConfirmed(y, d) { return !exists(stDoc(y, d)) || get(stDoc(y, d)).data.state != 'confirmed'; }",
      "    function sameLimit() { return request.resource.data.get('limit', null) == (resource == null ? null : resource.data.get('limit', null)); }",
      '    // 통합교부 연결은 행정실만 바꿔요. 작년 예산이 있는 줄은 선생님이 지우지 못하고 빼 달라고만 해요(delReq)',
      "    function sameAlloc() { return request.resource.data.get('alloc', null) == resource.data.get('alloc', null) && request.resource.data.get('allocX', null) == resource.data.get('allocX', null); }",
      "    function keptRow() { return resource.data.get('prev', 0) is number && resource.data.get('prev', 0) > 0; }",
      "    function dropsKept() { return request.resource.data.get('deleted', false) == true && resource.data.get('deleted', false) != true && keptRow(); }",
      '    // 줄 완료: 그 줄 담당자 본인만 켜고 꺼요. 완료된 줄은 완료를 풀기 전까지 다른 칸을 못 고쳐요(행정실은 예외)',
      "    function doneKeys() { return request.resource.data.diff(resource.data).affectedKeys().hasAny(['done', 'doneBy', 'doneAt']); }",
      "    function doneOk() { return (!doneKeys() || resource.data.get('owner', '') == email() || get(allowDoc()).data.get('boss', false) == true) && (resource.data.get('done', false) != true || request.resource.data.diff(resource.data).affectedKeys().hasOnly(['done', 'doneBy', 'doneAt', 'updatedBy', 'updatedAt'])); }",
      '    function stamped() { return request.resource.data.updatedBy == email() && request.resource.data.updatedAt == request.time; }',
      '',
      '    match /allow/{e} {',
      '      allow read: if admin() || (signedIn() && e == email());',
      '      allow write: if admin();',
      '    }',
      '    // 로그인 기록: 누가 어느 주소로 들어왔는지(관리자만 읽어요)',
      '    match /logins/{e} {',
      '      allow read: if admin();',
      "      allow create, update: if signedIn() && e == email() && request.resource.data.keys().hasOnly(['via', 'name', 'at']) && request.resource.data.via == rawEmail() && request.resource.data.at == request.time;",
      '    }',
      '    // 사람마다 화면 설정(증감 기준): 본인 것만',
      '    match /prefs/{e} {',
      "      allow read: if signedIn() && e == email();",
      "      allow create, update: if signedIn() && e == email() && request.resource.data.keys().hasOnly(['diff', 'at']) && request.resource.data.diff in ['own', 'all'];",
      '    }',
      '    match /alias/{e} {',
      '      allow read: if admin() || (signedIn() && e == rawEmail());',
      '      allow write: if admin();',
      '    }',
      '    match /requests/{e} {',
      '      allow read, delete: if admin();',
      "      allow create, update: if signedIn() && e == email() && request.resource.data.keys().hasOnly(['name', 'at']) && request.resource.data.name is string && request.resource.data.name.size() <= 40;",
      '    }',
      '    // 추경 도우미(chu.html): 행정실만 읽고 써요',
      '    match /supp/{y} {',
      '      allow read, write: if admin();',
      '      match /lines/{id} {',
      '        allow read, write: if admin();',
      '      }',
      '    }',
      '    match /years/{y} {',
      '      allow read: if allowed() || admin();',
      '      allow write: if admin();',
      '      match /rows/{id} {',
      '        // 등록된 교직원은 모든 부서의 줄을 볼 수 있어요. 담당자(owner)는 부서원이 아니어도 자기 줄을 고칠 수 있어요(부서·담당자는 못 바꿈)',
      '        allow read: if admin() || allowed();',
      '        allow create: if admin() || (inDept(request.resource.data.dept) && (open(y, request.resource.data.dept) || (mid() && notConfirmed(y, request.resource.data.dept))) && stamped());',
      '        allow update: if admin() || ((inDept(resource.data.dept) || (allowed() && resource.data.owner == email() && request.resource.data.owner == email())) && (request.resource.data.dept == resource.data.dept || (inDept(resource.data.dept) && open(y, request.resource.data.dept))) && (open(y, resource.data.dept) || (mid() && inDept(resource.data.dept) && notConfirmed(y, resource.data.dept))) && sameAlloc() && doneOk() && !dropsKept() && stamped());',
      "        // 아직 제출 전인 부서 줄은 누구나 담당자만 바꿀 수 있어요(내 사업이면 나로)",
      "        allow update: if allowed() && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['owner', 'updatedBy', 'updatedAt']) && resource.data.get('done', false) != true && open(y, resource.data.dept) && stamped();",
      '        allow delete: if admin();',
      '      }',
      '      match /status/{d} {',
      '        allow read: if admin() || allowed();',
      "        allow write: if admin() || (inDept(d) && request.resource.data.state in ['draft', 'submitted'] && (resource == null || resource.data.state != 'confirmed') && request.resource.data.by == email() && (mid() || sameLimit()));",
      '      }',
      '      // 수정 이력: 등록된 사람은 읽고 자기 이름으로 쌓기만 해요. 아무도 고치거나 지우지 못해요',
      '      match /log/{id} {',
      '        allow read: if admin() || allowed();',
      "        allow create: if (admin() || allowed()) && request.resource.data.by == email() && request.resource.data.at == request.time && request.resource.data.keys().hasOnly(['by', 'at', 'name', 'label', 'kind', 'how', 'ids', 'depts', 'rows']) && request.resource.data.ids is list && request.resource.data.ids.size() <= 300;",
      '        allow update, delete: if false;',
      '      }',
      '      match /chat/{id} {',
      '        allow read: if admin() || inDept(resource.data.dept);',
      '        allow create: if (admin() || inDept(request.resource.data.dept)) && request.resource.data.by == email() && request.resource.data.text is string && request.resource.data.text.size() <= 1000 && request.resource.data.at == request.time;',
      '      }',
      '    }',
      '  }',
      '}'
    ].join('\n');
  }


  /* ---------- 단위 칸: 영문 자판으로 친 글자를 한글로 (두벌식) ---------- */
  const KEYMAP = { q: 'ㅂ', w: 'ㅈ', e: 'ㄷ', r: 'ㄱ', t: 'ㅅ', y: 'ㅛ', u: 'ㅕ', i: 'ㅑ', o: 'ㅐ', p: 'ㅔ', a: 'ㅁ', s: 'ㄴ', d: 'ㅇ', f: 'ㄹ', g: 'ㅎ', h: 'ㅗ', j: 'ㅓ', k: 'ㅏ', l: 'ㅣ', z: 'ㅋ', x: 'ㅌ', c: 'ㅊ', v: 'ㅍ', b: 'ㅠ', n: 'ㅜ', m: 'ㅡ', Q: 'ㅃ', W: 'ㅉ', E: 'ㄸ', R: 'ㄲ', T: 'ㅆ', O: 'ㅒ', P: 'ㅖ' };
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const VCOMB = { 'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ' };
  const CCOMB = { 'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ' };
  const SPLIT = {}; Object.entries(Object.assign({}, VCOMB, CCOMB)).forEach(([k, v]) => (SPLIT[v] = k));
  const isV = (j) => JUNG.includes(j);
  function toJamo(text) {
    const out = [];
    for (const ch of String(text || '')) {
      const c = ch.charCodeAt(0);
      if (c >= 0xac00 && c <= 0xd7a3) {
        const n = c - 0xac00; const jo = JONG[n % 28]; const ju = JUNG[Math.floor(n / 28) % 21]; const ch0 = CHO[Math.floor(n / 588)];
        out.push(ch0); (SPLIT[ju] || ju).split('').forEach((x) => out.push(x)); if (jo) (SPLIT[jo] || jo).split('').forEach((x) => out.push(x));
      } else if (KEYMAP[ch] || KEYMAP[ch.toLowerCase()]) out.push(KEYMAP[ch] || KEYMAP[ch.toLowerCase()]);
      else if (SPLIT[ch]) SPLIT[ch].split('').forEach((x) => out.push(x));
      else out.push(ch);
    }
    return out;
  }
  /** 영문 자판으로 친 글자(예: qnsrl)를 한글(분기)로. 한글·숫자·기호는 그대로 */
  function toHangul(text) {
    const js = toJamo(text); let out = ''; let cho = ''; let jung = ''; let jong = '';
    const flush = () => {
      if (cho && jung) out += String.fromCharCode(0xac00 + CHO.indexOf(cho) * 588 + JUNG.indexOf(jung) * 28 + JONG.indexOf(jong));
      else out += cho + jung + jong;
      cho = ''; jung = ''; jong = '';
    };
    js.forEach((j) => {
      if (isV(j)) {
        if (jong) { const sp = SPLIT[jong]; let mv; if (sp) { jong = sp[0]; mv = sp[1]; } else { mv = jong; jong = ''; } flush(); cho = mv; jung = j; }
        else if (jung && VCOMB[jung + j]) jung = VCOMB[jung + j];
        else if (cho && !jung) jung = j;
        else { flush(); jung = j; }
      } else if (CHO.includes(j) || JONG.includes(j)) {
        if (cho && jung) {
          if (!jong && JONG.includes(j)) jong = j;
          else if (jong && CCOMB[jong + j]) jong = CCOMB[jong + j];
          else { flush(); cho = CHO.includes(j) ? j : ''; if (!cho) out += j; }
        } else { flush(); if (CHO.includes(j)) cho = j; else out += j; }
      } else { flush(); out += j; }
    });
    flush();
    return out;
  }

  /* ---------- 이름이 얼마나 닮았나(0~1): 통합교부 사업명 ↔ 세부항목 이름 ---------- */
  function nameSim(a, b) {
    const n = (s) => key(s).replace(/지원|운영비|운영|사업|구입비|활동비/g, '');
    const x = n(a); const y = n(b); if (!x || !y) return 0;
    if (x === y) return 1;
    const bi = (s) => { const o = []; for (let i = 0; i < s.length - 1; i++) o.push(s.slice(i, i + 2)); return o; };
    const p = bi(x); const q = bi(y); if (!p.length || !q.length) return 0;
    const rest = q.slice(); let hit = 0; p.forEach((g) => { const i = rest.indexOf(g); if (i >= 0) { hit++; rest.splice(i, 1); } });
    const dice = (2 * hit) / (p.length + q.length);
    return (x.includes(y) || y.includes(x)) && Math.min(x.length, y.length) >= 3 ? Math.max(dice, 0.7) : dice;
  }

  /* ---------- 에듀파인 '세부사업별 세출사업코드 목록' 읽기 ----------
   * 머리줄: 정책사업 | 단위사업 | 세부사업(명·담당자ID·담당자명) | 관리주체 | 세부항목(명·담당자·사용여부)
   * 합친 칸은 아래로 비어 있어서 위 값을 이어 받아요. 이름만 꺼내고 담당자 칸은 버려요. */
  function parseSubCatalog(aoa) {
    const t = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    let h = -1; let cs = -1; let ci = -1;
    for (let i = 0; i < Math.min(aoa.length, 15) && h < 0; i++) {
      const r = (aoa[i] || []).map(t); const a = r.indexOf('세부사업'); const b = r.indexOf('세부항목');
      if (a >= 0 && b > a) { h = i; cs = a; ci = b; }
    }
    if (h < 0) {
      // 에듀파인 「세부항목목록」: 첫 칸이 '정책/단위/세부사업'(한 칸에 ' / '로 이어 씀), 아래 줄에 관리주체·코드·명·담당자, 끝에 사용여부
      for (let i = 0; i < Math.min(aoa.length, 15); i++) {
        const r = (aoa[i] || []).map((x) => t(x).replace(/\s/g, '')); const a = r.findIndex((x) => /^정책\/단위\/세부사업$/.test(x));
        if (a < 0 || r.indexOf('세부항목') < 0) continue;
        const sub2 = (aoa[i + 1] || []).map(t); const cn = sub2.indexOf('명'); if (cn < 0) continue;
        const cu2 = r.indexOf('사용여부') >= 0 ? r.indexOf('사용여부') : sub2.indexOf('사용여부');
        const out2 = [];
        for (let k = i + 2; k < aoa.length; k++) {
          const row = aoa[k] || []; const path = t(row[a]); const it = t(row[cn]); if (!path || !it) continue;
          if (cu2 >= 0 && t(row[cu2]).toUpperCase() === 'N') continue;
          const sName = t(path.split(' / ').pop()); let cur2 = out2.find((x) => x.s === sName); if (!cur2) out2.push((cur2 = { s: sName, items: [] }));
          if (!cur2.items.includes(it)) cur2.items.push(it);
        }
        return out2.length ? out2 : null;
      }
      return null;
    }
    const sub = (aoa[h + 1] || []).map(t); let cu = -1;
    for (let j = ci; j < sub.length; j++) if (sub[j] === '사용여부') cu = j;
    const start = sub.some((x) => x === '명') ? h + 2 : h + 1;
    const out = []; let cur = null;
    for (let i = start; i < aoa.length; i++) {
      const r = aoa[i] || []; const s = t(r[cs]); const it = t(r[ci]);
      if (s) { cur = out.find((x) => x.s === s); if (!cur) out.push((cur = { s, items: [] })); }
      if (!cur || !it) continue;
      if (cu >= 0 && t(r[cu]).toUpperCase() === 'N') continue;
      if (!cur.items.includes(it)) cur.items.push(it);
    }
    const list = out.filter((x) => x.items.length);
    return list.length ? list : null;
  }

  /* ---------- 파이어베이스 웹 설정 붙여넣기 읽기 ---------- */
  function parseConfig(text) {
    const s = String(text || '');
    const pick = (k) => { const m = s.match(new RegExp('["\']?' + k + '["\']?\\s*:\\s*["\']([^"\']+)["\']')); return m ? m[1] : ''; };
    const c = { apiKey: pick('apiKey'), authDomain: pick('authDomain'), projectId: pick('projectId'), appId: pick('appId') };
    return c.apiKey && c.projectId ? c : null;
  }

  const api = { nameSim, parseSubCatalog, fmt, key, num, calc, amount, formula, problems, splitFormula, suggestCost, subList, parseDuty, dutyOfficial, sameDept, okDept, cleanDept, BUILTIN_DEPTS, likeDept, dutyGuess, hwpxRows, parseRoster, rules, parseConfig, toHangul, prevCost, QTY_UNITS, CNT_UNITS, EDU_UNITS, unitOk, payKind, PAY_KINDS, REV_TABS, REV_SUB_TABS, eduFormula, parseEduRevenue };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReqCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
