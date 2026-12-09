/* 표준 산출식 제안기 — 금액(그대로 유지)을 단가 × 수량(단위) × 횟수(단위)로 나눠 규모가 보이게 한다.
 * 원칙: 금액은 절대 바꾸지 않는다(단가×수량×횟수 = 원래 금액 정확히). 나눠떨어지는 조합 중
 *       '그럴듯한 단가'에 가장 가깝고 단가가 둥근 수를 고른다.
 * 쓰는 법: suggestFormula({s, item, cost, basis, amount}) → {price, qty, qtyU, cnt, cntU, rule} 또는 null(그대로 둠)
 * 학교 기준값: 13학급, 학생 301명, 교직원 36명, 운영위원 12명(+간사 1).
 * 단가 근거: 서울 2026 학교회계 예산편성 기본지침 기준경비(간식 1회 5천원·식비 9천원 이내, 업무추진비 1인 4만원 이내,
 *   관내출장 1~2만원, 일·숙직 1일 6만원, 위원회 참석 기본 10만원, 보결 시간당 1.2만원 내외, 강사수당표),
 *   경기 2026 지침(생일 1인 3만원 이하), 익산고·부산 중학교·인천 학교 세출예산명세서 산출기초 모양. */
(function (root) {
  const SCH = { stu: 301, cls: 13, staff: 36, comm: 12 };
  const R = (a, b) => { const o = []; for (let i = a; i <= b; i++) o.push(i); return o; };
  // q/c: {u: 단위, a: 우선 후보(앞일수록 좋음), r: [최소,최대] 허용 범위}
  const RULES = [
    { id: 'keep', why: '공사·예비비는 1식이 맞음', m: (t, c) => /^(시설비|예비비)$/.test(c) || /공사|옹벽|패널교체/.test(t), keep: true },
    { id: 'welfare', m: (t, c) => c === '맞춤형복지비', P: 800000, q: { u: '명', a: [1, SCH.staff], r: [1, 60] }, c: { u: '회', a: [1] } },
    // 공무직·기간제 근로자 인건비(교무실무사·교육복지사·디지털튜터 등)
    { id: 'wage-2', m: (t, c) => /인건비|법정부담금/.test(c) && /명절|상여/.test(t), P: 1000000, q: { u: '명', a: [1] }, c: { u: '회', a: [2] } },
    { id: 'wage-1', m: (t, c) => /인건비|법정부담금/.test(c) && /퇴직|연차|성과|특수업무/.test(t), P: 2000000, q: { u: '명', a: [1] }, c: { u: '회', a: [1] } },
    { id: 'helper', m: (t) => /튜터|보조인력|지킴이|사회복무/.test(t), P: 1000000, q: { u: '명', a: [1, 2], r: [1, 4] }, c: { u: '월', a: [12, 10, 11] }, alt: { u: '회', a: [1] } },
    { id: 'wage-m', m: (t, c) => /인건비|법정부담금/.test(c), P: 1500000, q: { u: '명', a: [1] }, c: { u: '월', a: [12, 10, 11] }, alt: { u: '회', a: [1] } },
    { id: 'duty', m: (t, c) => c === '직책급업무수행경비', P: 250000, q: { u: '명', a: [1] }, c: { u: '월', a: [12] } },
    // 업무추진비: 1인 1회 4만원 이하
    { id: 'snack-biz', m: (t, c) => /업무추진비/.test(c) && /다과|간식|차구입|음료/.test(t), P: 5000, max: 10000, q: { u: '명', a: [10, 12, 13, 15, 20, SCH.staff], r: [5, 60] }, c: { u: '회', a: [1, 2, 4], r: [1, 30] } },
    { id: 'meet', m: (t, c) => /업무추진비/.test(c), P: 20000, max: 40000, q: { u: '명', a: [10, 12, 13, 15, 20, SCH.staff], r: [5, 60] }, c: { u: '회', a: [1, 2, 4], r: [1, 30] } },
    { id: 'birthday', m: (t) => /생일/.test(t), P: 30000, max: 30000, q: { u: '명', a: [SCH.staff], r: [20, 45] }, c: { u: '회', a: [1] } },
    // 수당·강사료
    { id: 'cover', m: (t) => /보결/.test(t), P: 15000, q: { u: '시간', r: [1, 400] }, c: { u: '회', a: [1] } },
    { id: 'tour', m: (t, c) => /순회수당/.test(t) && c !== '여비', P: 100000, q: { u: '명', a: [1] }, c: { u: '월', a: [12, 10], r: [1, 12] } },
    { id: 'night', m: (t) => /당직수당/.test(t), P: 60000, q: { u: '명', a: [1] }, c: { u: '일', r: [10, 365] } },
    { id: 'board', m: (t) => /위원회 ?수당|출제수당/.test(t), P: 100000, q: { u: '명', r: [3, 15] }, c: { u: '회', a: [1, 2, 4], r: [1, 10] } },
    { id: 'lecture-1', m: (t, c) => /컨설팅|심폐소생|특강/.test(t), P: 100000, q: { u: '시간', a: [2, 1, 3] }, c: { u: '회', r: [1, 50] } },
    { id: 'lecture', m: (t, c) => /강사|튜터/.test(t) || c === '운영수당', P: 40000, q: { u: '시간', a: [2, 1, 3, 4] }, c: { u: '회', r: [1, 400] } },
    // 여비
    { id: 'trip-comm', m: (t, c) => c === '여비' && /운영위원|회의참석/.test(t), P: 20000, q: { u: '명', a: [SCH.comm, SCH.comm + 1] }, c: { u: '회', r: [1, 12] } },
    { id: 'trip-tour', m: (t, c) => c === '여비' && /순회/.test(t), P: 20000, q: { u: '명', a: [1] }, c: { u: '회', r: [1, 300] } },
    { id: 'trip', m: (t, c) => c === '여비', P: 20000, q: { u: '명', a: [1, 2, SCH.staff], r: [1, 40] }, c: { u: '회', r: [1, 24] } },
    // 현장체험·수학여행 (학년 단위 인원)
    { id: 'abroad', m: (t) => /해외/.test(t), P: 900000, q: { u: '명', r: [1, 30] }, c: { u: '회', a: [1] } },
    { id: 'snack', m: (t, c) => /간식/.test(t) && !/업무추진비/.test(c), P: 5000, max: 5000, q: { u: '명', r: [10, 301] }, c: { u: '회', a: [1, 2, 3, 4], r: [1, 20] } },
    { id: 'tr-stay', m: (t) => /숙박/.test(t), P: 30000, q: { u: '명', r: [20, 130] }, c: { u: '박', a: [1, 2, 3] } },
    { id: 'tr-meal', m: (t) => /^식비$|급식비/.test(t) && !/교직원/.test(t), P: 9000, q: { u: '명', r: [20, 130] }, c: { u: '끼', r: [1, 8] } },
    { id: 'tr-bus', m: (t) => /차량|버스/.test(t), P: 700000, q: { u: '대', r: [1, 5] }, c: { u: '일', a: [1, 2, 3], r: [1, 6] } },
    { id: 'tr-air', m: (t) => /항공/.test(t), P: 100000, q: { u: '명', r: [10, 130] }, c: { u: '회', a: [1, 2] } },
    { id: 'tr-fee', m: (t) => /입장|체험비|체험활동비|이벤트/.test(t), P: 20000, q: { u: '명', r: [10, 130] }, c: { u: '회', a: [1, 2, 3] } },
    { id: 'tr-all', m: (t) => /수학여행|현장체험학습\)?비/.test(t), P: 300000, q: { u: '명', r: [10, 130] }, c: { u: '회', a: [1] } },
    { id: 'milk', m: (t) => /우유/.test(t), P: 500, q: { u: '명', r: [10, 301] }, c: { u: '일', r: [100, 200] } },
    { id: 'staff-meal', m: (t) => /교직원급식/.test(t), P: 5000, q: { u: '명', a: [SCH.staff], r: [20, 45] }, c: { u: '일', r: [100, 200] } },
    // 학생 1인 지원
    { id: 'uniform', m: (t) => /교복/.test(t), P: 300000, q: { u: '명', r: [50, 130] }, c: { u: '회', a: [1] } },
    { id: 'pe-wear', m: (t) => /체육복/.test(t), P: 60000, q: { u: '명', r: [50, 130] }, c: { u: '회', a: [1] } },
    { id: 'album', m: (t) => /앨범/.test(t), P: 80000, q: { u: '권', r: [50, 130] }, c: { u: '회', a: [1] } },
    { id: 'breakfast', m: (t) => /간편식구입|아침결식/.test(t) && !/소모품|보조인력/.test(t), P: 3000, q: { u: '명', a: [SCH.stu], r: [50, 301] }, c: { u: '일', r: [100, 200] } },
    { id: 'obesity', m: (t) => /비만/.test(t), P: 50000, q: { u: '명', r: [5, 100] }, c: { u: '회', a: [1, 2, 3] } },
    { id: 'health', m: (t) => /소변검사/.test(t), P: 2000, q: { u: '명', a: [SCH.stu], r: [50, 301] }, c: { u: '회', a: [1] } },
    { id: 'health2', m: (t) => /건강검사|검진/.test(t), P: 20000, q: { u: '명', r: [10, 301] }, c: { u: '회', a: [1] } },
    { id: 'test', m: (t) => /검사비|인성적성|진로검사|스크리닝/.test(t) && !/수질|공기/.test(t), P: 8000, q: { u: '명', a: [SCH.stu], r: [20, 301] }, c: { u: '회', a: [1, 2] } },
    { id: 'pad', m: (t) => /위생용품/.test(t), P: 5000, q: { u: '명', r: [50, 160] }, c: { u: '월', a: [12, 10], r: [1, 12] } },
    { id: 'counsel', m: (t) => /치료|상담비/.test(t), P: 60000, q: { u: '명', r: [1, 20] }, c: { u: '회', r: [1, 30] } },
    // 책
    { id: 'magazine', m: (t) => /간행물|구독/.test(t), P: 50000, q: { u: '종', r: [1, 10] }, c: { u: '월', a: [12] }, alt: { u: '회', a: [1] } },
    { id: 'booklet', m: (t) => /출석부|요람|책자|수첩/.test(t), P: 10000, q: { u: '권', r: [10, 500] }, c: { u: '회', a: [1] } },
    { id: 'book', m: (t, c) => c === '도서구입비' || (/도서|교재|워크북/.test(t) && !/도서관/.test(t)), P: 16000, q: { u: '권', r: [5, 2000] }, c: { u: '회', a: [1, 2] } },
    { id: 'prep', m: (t, c) => c === '학습준비물', P: 2000, q: { u: '명', a: [SCH.stu, 300, 100, 200], r: [30, 301] }, c: { u: '회', a: [1, 2] } },
    { id: 'class', m: (t) => /학급/.test(t), P: 300000, q: { u: '학급', a: [SCH.cls], r: [1, SCH.cls] }, c: { u: '회', a: [1] } },
    { id: 'club', m: (t) => /동아리/.test(t), P: 300000, q: { u: '팀', r: [1, 20] }, c: { u: '회', a: [1] } },
    { id: 'event', m: (t) => /행사용품|체육대회|학예회|입학식|졸업식/.test(t) && !/퇴임|개교/.test(t), P: 10000, q: { u: '명', a: [SCH.stu, 300], r: [30, 301] }, c: { u: '회', a: [1] } },
    { id: 'staff-ev', m: (t) => /퇴임|개교기념|문화체험|문화행사/.test(t), P: 30000, q: { u: '명', a: [SCH.staff], r: [5, 45] }, c: { u: '회', a: [1] } },
    { id: 'training', m: (t) => /연수|교육경비|워크숍/.test(t), P: 100000, q: { u: '명', r: [3, 40] }, c: { u: '회', a: [1, 2] } },
    // 행정·시설
    { id: 'utility', m: (t, c) => /전기요금|상하수도료|연료비|기타공공요금/.test(c) && !/보험/.test(t), P: 300000, q: { u: '', a: [1] }, c: { u: '월', a: [12] }, alt: { u: '회', a: [4, 2, 1] } },
    { id: 'insure', m: (t) => /보험/.test(t), P: 1000000, q: { u: '건', r: [1, 10] }, c: { u: '회', a: [1] } },
    { id: 'rental', m: (t) => /공기청정기|정수기/.test(t), P: 20000, q: { u: '대', r: [1, 60] }, c: { u: '월', a: [12] }, alt: { u: '회', a: [4, 1] } },
    { id: 'service', m: (t) => /용역|유지보수|유지관리|소독|경비|문자|통신|운영비지원/.test(t), P: 300000, q: { u: '', a: [1] }, c: { u: '월', a: [12] }, alt: { u: '회', a: [4, 2, 1] } },
    { id: 'inspect', m: (t) => /수질검사|측정|검사수수료/.test(t), P: 200000, q: { u: '곳', r: [1, 10] }, c: { u: '회', a: [1, 2, 4] } },
    { id: 'repair', m: (t) => /수선|수리/.test(t), P: 500000, q: { u: '건', r: [1, 100] }, c: { u: '회', a: [1] } },
    { id: 'office', m: (t) => /사무용품|토너|복사|청소용품|시설소모품|화장실소모품/.test(t), P: 300000, q: { u: '', a: [1] }, c: { u: '월', a: [12] }, alt: { u: '회', a: [4, 2, 1] } },
    { id: 'asset', m: (t, c) => /비품구입비|기타자산취득비/.test(c) || /교구|컴퓨터|모니터|장치/.test(t), P: 1000000, q: { u: '대', r: [1, 80] }, c: { u: '회', a: [1] } },
    { id: 'supply', m: (t) => /용품|소모품|재료/.test(t), P: 20000, q: { u: '개', r: [5, 300] }, c: { u: '회', a: [1, 2] } },
    // 남은 것: 학생 대상 프로그램 → 1인 단가, 그 밖 → 회당 단가
    { id: 'program', m: (t, c) => /교육운영비|학생복지비/.test(c), P: 10000, q: { u: '명', a: [SCH.stu, 300, 100, 50, 30, 20], r: [10, 301] }, c: { u: '회', a: [1, 2, 3, 4], r: [1, 10] } },
    { id: 'misc', m: () => true, P: 200000, q: { u: '', a: [1] }, c: { u: '회', r: [1, 50] } }
  ];
  const round = (p) => p % 10000 === 0 ? 0 : p % 5000 === 0 ? 0.05 : p % 1000 === 0 ? 0.12 : p % 500 === 0 ? 0.35 : p % 100 === 0 ? 0.7 : 1.3;
  const cands = (d) => { const a = d.a || []; const r = d.r ? R(d.r[0], d.r[1]) : []; const s = new Set(a.concat(r)); return [...s].map((n) => ({ n, pen: a.includes(n) ? a.indexOf(n) * 0.04 : 0.45 })); };
  function solve(amount, rule) {
    let best = null;
    const cs = [rule.c].concat(rule.alt ? [rule.alt] : []);
    for (const cd of cs) for (const q of cands(rule.q)) for (const c of cands(cd)) {
      const d = q.n * c.n; if (amount % d) continue; const p = amount / d;
      if (p % 10 || p < 100) continue; if (rule.max && p > rule.max) continue;
      const sc = Math.abs(Math.log(p / rule.P)) * 0.8 + round(p) + q.pen + c.pen + (cd === rule.alt ? 0.3 : 0);
      if (!best || sc < best.sc) best = { sc, price: p, qty: q.n, qtyU: rule.q.u, cnt: c.n, cntU: cd.u };
    }
    return best;
  }
  function suggestFormula(row) {
    const amount = Math.round(+row.amount || 0); if (amount <= 0) return null;
    const c = String(row.cost || '');
    // 산출내역(basis)만으로 먼저 찾고, 일반 규칙(program·misc)에만 걸리면 세부항목 이름까지 보고 다시 찾는다
    const GEN = ['program', 'misc'];
    const first = pick(String(row.basis || ''), c, amount);
    if (first && !GEN.includes(first.rule)) return first;
    const second = pick([row.basis, row.item].filter(Boolean).join(' '), c, amount);
    return second && !GEN.includes(second.rule) ? second : first || second;
  }
  function pick(t, c, amount) {
    for (const rule of RULES) {
      if (!rule.m(t, c)) continue;
      if (rule.keep) return { price: amount, qty: 1, qtyU: '식', cnt: 1, cntU: '회', rule: rule.id, keep: true };
      const b = solve(amount, rule);
      if (b && b.sc < 3) return { price: b.price, qty: b.qty, qtyU: b.qtyU, cnt: b.cnt, cntU: b.cntU, rule: rule.id, score: +b.sc.toFixed(2) };
      // 이 규칙으로 안 나눠지면 다음 규칙으로
    }
    return null;
  }
  const api = { suggestFormula, RULES, SCH };
  if (typeof module !== 'undefined') module.exports = api; else root.StdFormula = api;
})(this);
