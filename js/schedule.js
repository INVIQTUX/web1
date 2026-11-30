/* 사립학교(교비회계) 본예산 편성 절차: 단계, 기한, 체크리스트, 단계별 입력값, 내부결재 문구, 첨부파일 목록 */
(function (root) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const ymd = (y, m, d) => iso(new Date(y, m - 1, d));
  const fiscalStart = (Y) => new Date(Y, 2, 1);
  const beforeStart = (Y, days) => {
    const d = fiscalStart(Y);
    d.setDate(d.getDate() - days);
    return iso(d);
  };

  /*
   * 문구 안의 {이름}은 처음 입력값과 다른 단계 값으로 채워진다.
   *  {학교} {법인} {이사장} {교장} {교감} {행정실장} {예산담당} {관련} {교육청} {학년도} {다음해}
   *  {세입합계} {세출합계} {기본운영비} {부서목록} {조정위원} {회의장소}
   *  {계획:단계id}  단계 계획일,  {단계id.항목}  단계별 입력값
   * todo 의 auto 는 앱이 자동으로 판단해 체크하는 항목이다.
   */
  const STEPS = [
    {
      id: 'guide', short: '지침 검토', who: '행정실', title: '예산편성 지침 접수·검토',
      plan: (Y) => ymd(Y - 1, 11, 28),
      basis: '관할청 사학기관 예·결산 기준 시달',
      todo: [
        { t: '도교육청 사학기관 예산편성 및 운영지침(교비회계) 접수' },
        { t: '변경지침 확인(변경지침 우선 적용)' },
        { t: '학교기본운영비·총액배분사업비 예정액 확인', auto: 'basicopReflected' }
      ],
      fields: [],
      docTitle: '{학년도}학년도 사학기관 예산편성 및 운영지침 접수 및 업무 처리',
      docBody: '1. 관련: {관련}\n2. {학년도}학년도 교비회계 본예산 편성을 위하여 관할청에서 시달한 사학기관 예산편성 및 운영지침을 접수하고, 다음과 같이 업무를 처리하고자 합니다.\n  가. 적용 지침: {학년도}학년도 사학기관 예산편성 및 운영지침(교비회계)\n  나. 학교기본운영비(총액배분사업비 포함) 예정액: {기본운영비}원\n  다. 주요 변경내용: 붙임 참조\n  라. 향후 일정: {계획:plan} 예산편성 기본계획 수립 및 교직원 사전교육\n\n붙임  지침 주요 변경내용 1부.  끝.',
      attach: ['changes']
    },
    {
      id: 'rules', short: '편성요령', who: '법인 이사장', title: '예산편성요령 제정',
      plan: (Y) => ymd(Y - 1, 12, 1),
      legal: '예산편성 전', basis: '「사학기관 재무·회계 규칙」 제12조',
      todo: [
        { t: '법인에 예산편성요령 제정 요청' },
        { t: '법인 예산편성요령 접수' },
        { t: '학교 기본계획에 편성요령 반영' }
      ],
      fields: [],
      docTitle: '{학년도}학년도 {법인} 및 {학교} 예산편성요령 제정',
      docBody: '1. 관련: 「사학기관 재무·회계 규칙」 제12조(예산편성요령)\n2. {학년도}학년도 예산편성을 위하여 법인과 학교에 적용할 예산편성요령을 붙임과 같이 정하고자 합니다.\n\n붙임  {학년도}학년도 예산편성요령 1부.  끝.',
      attach: ['rules']
    },
    {
      id: 'plan', short: '기본계획·사전교육', who: '학교장(행정실)', title: '예산편성 기본계획 수립 및 교직원 사전교육',
      plan: (Y) => ymd(Y - 1, 12, 3),
      basis: '지침 Ⅱ-1-다 (예산요구서 제출 및 예산안의 편성)',
      todo: [
        { t: '편성 일정 확정(위 타임라인의 계획일 확인)' },
        { t: '예산편성 기본계획 결재' },
        { t: '교직원 사전교육 실시' },
        { t: '부서별 예산요구서 양식 배부' }
      ],
      fields: [
        { k: '시각', label: '연수 시각', def: '15:30' },
        { k: '장소', label: '연수 장소', def: '{회의장소}' }
      ],
      docTitle: '{학년도}학년도 교비회계 본예산 편성 기본계획 수립 및 교직원 사전교육 실시',
      docBody: '1. 관련: {관련}\n2. {학년도}학년도 교비회계 본예산 편성을 위하여 기본계획을 붙임과 같이 수립하고, 교직원 사전교육을 다음과 같이 실시하고자 합니다.\n  가. 일시: {계획:plan} {plan.시각}\n  나. 장소: {plan.장소}\n  다. 대상: 전 교직원\n  라. 내용: {학년도}학년도 예산편성 방향, 예산요구서 작성 방법 및 제출 기한\n  마. 예산요구서 제출 기한: {계획:request}까지\n\n붙임  1. {학년도}학년도 교비회계 본예산 편성 기본계획 1부.\n      2. 교직원 사전교육 자료 1부.\n      3. 예산요구서 양식 1부.  끝.',
      attach: ['basicPlan', 'training', 'reqForm']
    },
    {
      id: 'opinion', short: '의견수렴', who: '학교장', title: '학교구성원 의견수렴',
      plan: (Y) => ymd(Y - 1, 12, 4),
      basis: '지침 Ⅱ-1-나 (학교구성원 의견수렴)',
      todo: [
        { t: '가정통신문 발송·누리집 게시' },
        { t: '제안 사업 정리(반영 여부와 무관하게 기록)' },
        { t: '학운위 심의 때 설명할 자료 준비' }
      ],
      fields: [
        { k: '방법', label: '수렴 방법', def: '학교 누리집 게시 및 가정통신문 안내' }
      ],
      docTitle: '{학년도}학년도 교비회계 예산편성을 위한 학교구성원 의견수렴 실시',
      docBody: '1. {학년도}학년도 교비회계 예산편성 과정에 학교구성원이 참여할 수 있도록 다음과 같이 의견을 수렴하고자 합니다.\n  가. 기간: {계획:opinion} ~ {계획:request}\n  나. 대상: 학생, 학부모, 교직원\n  다. 방법: {opinion.방법}\n  라. 내용: {학년도}학년도 학교 교육활동 및 운영에 필요한 사업 제안\n2. 수렴된 의견은 예산 조정 과정에서 검토하고, 학교운영위원회 심의 시 설명하겠습니다.\n\n붙임  가정통신문(예산편성 의견수렴) 1부.  끝.',
      attach: ['letter']
    },
    {
      id: 'request', short: '요구서 제출', who: '부서(사업담당자)', title: '예산요구서 제출·확정',
      plan: (Y) => ymd(Y - 1, 12, 12),
      basis: '지침 Ⅱ-1-다',
      todo: [
        { t: '부서별 요구서 취합(내보내기 → 요구서 올리기)' },
        { t: '모든 부서 요구서 확정(예산요구서 탭)', auto: 'reqConfirmed' }
      ],
      fields: [],
      docTitle: '{학년도}학년도 교비회계 예산요구서 제출',
      docBody: '1. 관련: {학교} {학년도}학년도 교비회계 본예산 편성 기본계획\n2. {학년도}학년도 교육과정 운영 및 학교운영에 필요한 경비를 계상하여 예산요구서를 붙임과 같이 제출합니다.\n\n붙임  {학년도}학년도 예산요구서(부서명) 1부.  끝.',
      attach: ['reqSummary', 'reqForm']
    },
    {
      id: 'adjust1', short: '1차 조정', who: '예산조정위원회', title: '1차 예산조정',
      plan: (Y) => ymd(Y - 1, 12, 19),
      basis: '지침 Ⅱ-1-다 (가용재원 범위 내 조정위원회 조정)',
      todo: [
        { t: '세출 편성에서 단계를 "조정"으로 바꾸고 조정 산출식 입력' },
        { t: '세입과 세출 일치', auto: 'balanced' },
        { t: '검토 화면 오류 0건', auto: 'noErrors' },
        { t: '조정 결과·회의록 결재' }
      ],
      fields: [
        { k: '시각', label: '회의 시각', def: '16:00' },
        { k: '장소', label: '회의 장소', def: '{회의장소}' },
        { k: '참석', label: '참석 위원', def: '{조정위원}' }
      ],
      docTitle: '{학년도}학년도 교비회계 본예산 예산조정위원회 개최 결과 보고',
      docBody: '1. 관련: {학교} {학년도}학년도 교비회계 본예산 편성 기본계획\n2. {학년도}학년도 교비회계 본예산(안) 조정을 위하여 예산조정위원회를 개최하고 그 결과를 다음과 같이 보고합니다.\n  가. 일시: {계획:adjust1} {adjust1.시각}\n  나. 장소: {adjust1.장소}\n  다. 참석: {adjust1.참석}\n  라. 조정 결과: 세입·세출 각 {세입합계}원\n\n붙임  1. 예산조정 결과(총괄·조정내역) 1부.\n      2. 예산조정위원회 회의록 1부.  끝.',
      attach: ['adjResult', 'adjXlsx', 'minutes']
    },
    {
      id: 'adjust2', short: '2차 조정', who: '예산조정위원회', title: '교부계획 반영 2차 조정',
      plan: (Y) => ymd(Y, 1, 16),
      basis: '도의회 예산 확정 후 학교기본운영비 확정 안내 반영',
      todo: [
        { t: '확정 교부계획과 기본운영비 계산 비교' },
        { t: '세입 금액 수정(기본운영비 계산값 반영)' },
        { t: '차액만큼 세출 조정 후 세입과 세출 일치', auto: 'balanced' }
      ],
      fields: [],
      docTitle: '{학년도}학년도 교비회계 본예산(안) 2차 조정 결과 보고',
      docBody: '1. 관련: {관련}\n2. {학년도}학년도 학교기본운영비 확정 교부계획에 따라 교비회계 본예산(안)을 다음과 같이 2차 조정하였기에 보고합니다.\n  가. 조정 사유: 학교기본운영비(총액배분사업비 포함) 확정 교부액 반영\n  나. 조정 후 예산 규모: 세입·세출 각 {세입합계}원\n\n붙임  2차 조정 내역 1부.  끝.',
      attach: ['adjResult']
    },
    {
      id: 'council', short: '학운위 심의', who: '학교운영위원회', title: '학교운영위원회 심의',
      plan: (Y) => ymd(Y, 2, 6),
      basis: '「초·중등교육법」 제32조, 「사학기관 재무·회계 규칙」 제16조제2항',
      todo: [
        { t: '예산(안)과 부속서류 위원에게 사전 송부' },
        { t: '학교운영지원비 등 학부모 의견 청취' },
        { t: '구성원 요구사업 설명 후 회의록에 기록' },
        { t: '심의 결과 접수' }
      ],
      fields: [
        { k: '회차', label: '회차', def: '제○차' },
        { k: '장소', label: '장소', def: '{회의장소}' }
      ],
      docTitle: '{학년도}학년도 교비회계 세입·세출 예산(안) 학교운영위원회 심의 요청',
      docBody: '1. 관련: 「초·중등교육법」 제32조, 「사학기관 재무·회계 규칙」 제16조\n2. {학년도}학년도 교비회계 세입·세출 예산(안)을 붙임과 같이 편성하여 학교운영위원회에 심의를 요청하고자 합니다.\n  가. 예산 규모: 세입·세출 각 {세입합계}원\n  나. 심의: {council.회차} 학교운영위원회({계획:council}, {council.장소})\n\n붙임  1. {학년도}학년도 교비회계 세입·세출 예산(안) 1부.\n      2. 예산(안) 개요 1부.  끝.',
      attach: ['overview', 'budgetXlsx']
    },
    {
      id: 'submit', short: '이사장 제출', who: '학교장', title: '예산안 법인 이사장 제출',
      plan: (Y) => ymd(Y, 2, 10),
      legal: '회계연도 개시 전', deadline: (Y) => beforeStart(Y, 1),
      basis: '「사학기관 재무·회계 규칙」 제16조제2항',
      todo: [
        { t: '학운위 심의 결과를 반영한 예산(안) 확정' },
        { t: '이사장에게 예산(안)과 학운위 심의 결과 제출' }
      ],
      fields: [],
      docTitle: '{학년도}학년도 교비회계 세입·세출 예산(안) 제출',
      docBody: '1. 관련: 「사학기관 재무·회계 규칙」 제16조제2항\n2. {학년도}학년도 {학교} 교비회계 세입·세출 예산(안)을 학교운영위원회 심의를 거쳐 붙임과 같이 제출하오니 이사회 심의·의결하여 주시기 바랍니다.\n  가. 예산 규모: 세입·세출 각 {세입합계}원\n  나. 학교운영위원회 심의: {council.회차}({계획:council})\n\n붙임  1. {학년도}학년도 교비회계 세입·세출 예산(안) 1부.\n      2. 학교운영위원회 심의 결과 1부.  끝.',
      attach: ['overview', 'budgetXlsx']
    },
    {
      id: 'board', short: '이사회 의결', who: '법인 이사장(이사회)', title: '이사회 심의·의결 및 학교장 송부',
      plan: (Y) => ymd(Y, 2, 20),
      legal: '회계연도 개시 전', deadline: (Y) => beforeStart(Y, 1),
      basis: '「사학기관 재무·회계 규칙」 제16조제3항',
      todo: [
        { t: '이사회 심의·의결' },
        { t: '의결 결과 학교 접수' },
        { t: '의결 내용과 예산(안)이 다르면 세출 조정' }
      ],
      fields: [
        { k: '회차', label: '이사회 회차', def: '제○차' }
      ],
      docTitle: '{학년도}학년도 {학교} 교비회계 세입·세출 예산 이사회 의결 결과 송부',
      docBody: '1. 관련: {학교}-(예산안 제출 문서번호)\n2. {학년도}학년도 {학교} 교비회계 세입·세출 예산을 {board.회차} 이사회에서 의결하였기에 그 결과를 붙임과 같이 송부합니다.\n  가. 이사회 의결일: {계획:board}\n  나. 예산 규모: 세입·세출 각 {세입합계}원\n\n붙임  이사회 회의록(발췌) 1부.  끝.',
      attach: ['boardMinutes']
    },
    {
      id: 'report', short: '보고·공시', who: '법인 이사장', title: '관할청 보고 및 학교 누리집 공개',
      plan: (Y) => beforeStart(Y, 5),
      legal: '회계연도 개시 5일 전까지', deadline: (Y) => beforeStart(Y, 5),
      basis: '「사립학교법 시행령」 제14조제1항·제4항',
      todo: [
        { t: '예산서(부속서류 포함) 관할청 보고' },
        { t: '학교 누리집에 1년간 공개' },
        { t: '의견 반영 사업 안내(예산공개 시)' }
      ],
      fields: [
        { k: '게시', label: '누리집 게시 위치', def: '학교 누리집 > 학교정보 > 예산공개' }
      ],
      docTitle: '{학년도}학년도 {학교} 교비회계 예산 보고',
      docBody: '1. 관련: 「사립학교법」 제31조, 같은 법 시행령 제14조\n2. {학년도}학년도 {학교} 교비회계 세입·세출 예산을 붙임과 같이 보고합니다.\n  가. 예산 규모: 세입·세출 각 {세입합계}원\n  나. 이사회 의결: {board.회차}({계획:board})\n  다. 학교 누리집 공개: {계획:report}부터 1년간({report.게시})\n\n붙임  1. {학년도}학년도 교비회계 세입·세출 예산서 1부.\n      2. 이사회 회의록 사본 1부.  끝.',
      attach: ['budgetXlsx', 'publicSummary']
    },
    {
      id: 'edufine', short: '에듀파인 확정', who: '행정실', title: 'K-에듀파인 예산 등록·확정',
      plan: (Y) => beforeStart(Y, 3),
      legal: '회계연도 개시 전', deadline: (Y) => beforeStart(Y, 1),
      basis: '예산 미확정 시 준예산 집행(「사학기관 재무·회계 규칙」 제17조)',
      todo: [
        { t: '신규 세부항목 먼저 생성' },
        { t: '이사회 의결 예산 K-에듀파인 등록' },
        { t: '3월 1일 전 예산 확정' }
      ],
      fields: [],
      docTitle: '{학년도}학년도 교비회계 본예산 확정',
      docBody: '1. 관련: {학교}-(이사회 의결 결과 접수 문서번호)\n2. {학년도}학년도 교비회계 본예산을 이사회 의결 결과에 따라 다음과 같이 확정하고자 합니다.\n  가. 예산 규모: 세입·세출 각 {세입합계}원\n  나. 집행 기간: {학년도}. 3. 1. ~ {다음해}. 2. 말일\n\n붙임  {학년도}학년도 교비회계 세입·세출 예산서 1부.  끝.',
      attach: ['edufineCheck', 'budgetXlsx']
    }
  ];

  /** 주말이면 직전 금요일로 당긴다 */
  function toWeekday(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    const w = d.getDay();
    if (w === 6) d.setDate(d.getDate() - 1);
    if (w === 0) d.setDate(d.getDate() - 2);
    return iso(d);
  }

  function dday(dateStr, today) {
    if (!dateStr) return null;
    const t = today ? new Date(today) : new Date();
    t.setHours(0, 0, 0, 0);
    const d = new Date(dateStr + 'T00:00:00');
    return Math.round((d - t) / 86400000);
  }

  /** {키}를 vars 값으로 채운다. 값 안에 다시 {키}가 있으면 한 번 더 채운다. */
  function fill(tpl, vars) {
    const once = (s) => s.replace(/\{([^{}]+)\}/g, (m, k) => (vars[k] != null && vars[k] !== '' ? String(vars[k]) : m));
    return once(once(String(tpl)));
  }

  function korDate(s) {
    if (!s) return '';
    const [y, m, d] = s.split('-').map(Number);
    const w = '일월화수목금토'[new Date(y, m - 1, d).getDay()];
    return y + '. ' + m + '. ' + d + '.(' + w + ')';
  }

  const api = { STEPS, toWeekday, dday, fill, korDate, iso, fiscalStart, beforeStart };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Schedule = api;
})(typeof window !== 'undefined' ? window : globalThis);
