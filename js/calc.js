/* 계산 관련 순수 함수 모음 (브라우저와 Node 테스트에서 함께 사용) */
(function (root) {
  'use strict';

  /** 산출식 문자열을 금액으로 계산한다.
   *  예) "30,000원×339명×2회" → 20,340,000
   *      "(5,000원×10명)+12,000원" → 62,000
   *  계산할 수 없으면 null */
  function evalFormula(text) {
    if (text == null) return null;
    let s = String(text).trim();
    if (!s) return null;
    s = s
      .replace(/[×xX＊*]/g, '*')
      .replace(/[÷／/]/g, '/')
      .replace(/[－−–]/g, '-')
      .replace(/[＋]/g, '+')
      .replace(/[（]/g, '(').replace(/[）]/g, ')')
      .replace(/(\d),(?=\d{3})/g, '$1');
    // 천원/만원 단위 표기 처리: "3천원" → 3*1000, "2만원" → 2*10000
    s = s.replace(/(\d+(?:\.\d+)?)\s*천/g, '($1*1000)').replace(/(\d+(?:\.\d+)?)\s*만/g, '($1*10000)');
    // 숫자, 연산자, 괄호, 소수점 외 문자 제거 (단위 글자 등)
    s = s.replace(/[^0-9+\-*/().]/g, ' ').replace(/\s+/g, ' ').trim();
    // 숫자 사이 공백은 곱셈으로 보지 않고 제거 불가 → 연산자 없는 숫자 나열은 오류 처리
    if (/\d\s+\d/.test(s) || /\)\s*\(/.test(s) || /\d\s*\(/.test(s) || /\)\s*\d/.test(s)) return null;
    s = s.replace(/\s/g, '');
    if (!s || !/^[0-9+\-*/().]+$/.test(s)) return null;
    try {
      const v = Function('"use strict";return (' + s + ')')();
      if (typeof v !== 'number' || !isFinite(v)) return null;
      return Math.round(v);
    } catch (e) {
      return null;
    }
  }

  function roundUnit(v, unit) {
    if (v == null) return null;
    if (!unit || unit <= 1) return Math.round(v);
    return Math.ceil(v / unit) * unit;
  }

  /** 학교기본운영비 산출 (지침 제3장, 중학교 기준) */
  function basicOp(school, guide, allocs) {
    const g = guide.basicOp;
    const k = g.middle;
    const classes = +school.classes || 0;
    const students = +school.students || 0;
    const perClassStudents = classes ? students / classes : 0;
    const factor = +school.priceFactor || g.priceFactor;
    const toK = (v) => Math.ceil(v / 1000 - 1e-9) * 1000; // 교육청 현황표는 천원 단위(올림)
    const parts = {
      perSchool: toK(k.perSchool),
      perClass: toK(k.perClass * classes),
      perStudent: toK(k.perStudent * students),
      yearly: toK(20 * factor * k.regConst * (classes + perClassStudents) * 1000),
      classActivity: toK(g.classActivity * classes),
      building: toK(g.buildingUnit * (+school.area || 0)),
      utility: +school.utility || 0, // 공공요금 등 추가 지원(2027 현황표 신설, 교육청 산정값 입력)
      wage: +school.wage || 0
    };
    const standardBasic = parts.perSchool + parts.perClass + parts.perStudent + parts.yearly;
    const standardSpecial = parts.classActivity + parts.building + parts.utility;
    const subtotal = standardBasic + standardSpecial + parts.wage;
    const allocTotal = (allocs || []).reduce((a, x) => a + (+x.amount || 0), 0);
    const gross = subtotal + allocTotal;
    const safety = +school.safety || 0;
    const transfer = gross - safety;
    return { parts, perClassStudents, standardBasic, standardSpecial, subtotal, allocTotal, gross, safety, transfer };
  }

  /** 업무추진비 한도에 쓰는 운영위원 수 (기본 정원 기준, 현원 선택 가능) */
  function committeeCount(school) {
    return +(school.committeeBasis === 'quota' && school.committeeQuota != null ? school.committeeQuota : school.committee) || 0;
  }

  /** 업무추진비 한도에 쓰는 운영위원 수. 2027 지침부터 학교운영위원회 간사를 포함한다 */
  function committeeForLimit(school, guide) {
    const sec = guide && guide.bizLimit && guide.bizLimit.secretary ? (+school.secretary || 0) : 0;
    return committeeCount(school) + sec;
  }

  /** 업무추진비 연간 편성 한도 */
  function bizLimit(school, guide) {
    const b = guide.bizLimit;
    return b.perSchool + b.perStaff * (+school.staff || 0) + b.perCommittee * committeeForLimit(school, guide);
  }

  /** 세입 과목 코드 → 재원 구분 */
  function fundOfRevenue(code, guide) {
    if (!code) return '일반재원';
    if (code === 'A310201') return '인건비재정결함보조금';
    if (code === 'A310203' || code === 'A320102') return '목적사업비';
    if (/^A1/.test(code) || /^A2/.test(code)) return '국고·지자체보조금';
    if (/^B12/.test(code)) {
      const r = (guide.revenue || []).find((x) => x.code === code);
      return '수익자부담:' + (r ? r.name : code);
    }
    if (code === 'C120101') return '정산대상재원사용잔액';
    if (code === 'C130101') return '이월사업비';
    return '일반재원';
  }

  /** 정산 대상(세입=세출이 맞아야 하는) 재원인지 */
  function isSettlementFund(f) {
    return f && f !== '일반재원';
  }

  const fmt = (v) => (v == null || isNaN(v) ? '' : Math.round(v).toLocaleString('ko-KR'));

  const api = { evalFormula, roundUnit, basicOp, bizLimit, committeeCount, committeeForLimit, fundOfRevenue, isSettlementFund, fmt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
