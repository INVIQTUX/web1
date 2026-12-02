/* 단계별 첨부파일(붙임) 문서 생성기. 한글에 붙여넣기 좋은 단순한 HTML(표 포함)을 만든다. */
(function (root) {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const T = 'border-collapse:collapse;width:100%;margin:6px 0 12px;font-size:10pt';
  const TH = 'border:1px solid #000;background:#e9edf3;padding:4px 6px;text-align:center;font-weight:bold';
  const TD = 'border:1px solid #000;padding:4px 6px';
  const TDN = TD + ';text-align:right';
  function table(head, rows, numCols, foot) {
    numCols = numCols || [];
    const cell = (v, i, tag) => '<' + tag + ' style="' + (tag === 'th' ? TH : numCols.includes(i) ? TDN : TD) + '">' + (v == null ? '' : v) + '</' + tag + '>';
    return '<table style="' + T + '"><thead><tr>' + head.map((h, i) => cell(esc(h), i, 'th')).join('') + '</tr></thead><tbody>' +
      rows.map((r) => '<tr>' + r.map((v, i) => cell(v, i, 'td')).join('') + '</tr>').join('') + '</tbody>' +
      (foot ? '<tfoot><tr>' + foot.map((v, i) => cell('<b>' + (v == null ? '' : v) + '</b>', i, 'td')).join('') + '</tr></tfoot>' : '') + '</table>';
  }
  const h1 = (t) => '<h1 style="font-size:16pt;text-align:center;margin:0 0 14px">' + esc(t) + '</h1>';
  const h2 = (t) => '<h2 style="font-size:12pt;margin:14px 0 6px">' + esc(t) + '</h2>';
  const p = (t) => '<p style="margin:3px 0;font-size:10.5pt;line-height:1.6">' + t + '</p>';
  const ul = (items) => items.map((x) => p('　○ ' + x)).join('');
  const wrap = (body) => '<div style="font-family:\'맑은 고딕\',\'Malgun Gothic\',sans-serif;color:#000">' + body + '</div>';
  const sign = (c) => p('<br>') + p('<div style="text-align:right">' + esc(c.v['학년도'] - 1 + '. ') + '　　.　　.</div>') + p('<div style="text-align:right;font-weight:bold">' + esc(c.v['학교']) + '</div>');

  const AN = (c) => c.guide.allocName || '총액배분사업비';
  const AS = (c) => c.guide.allocShort || '총액배분사업';

  function scheduleTable(c) {
    return table(['순', '추진 단계', '주체', '계획일', '법정기한'], c.S.STEPS.map((s, i) => [i + 1, esc(s.title), esc(s.who), esc(c.S.korDate(c.planDate(s.id))), esc(s.legal || '')]));
  }

  const BUILDERS = {
    changes: {
      title: '지침 주요 변경내용', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 예산편성 지침 주요 변경내용') +
        p('적용 지침: ' + esc(c.guide.title)) + p('변경지침: ' + esc(c.guide.revisedNote)) +
        h2('1. 예산 이·전용 제한') + ul(c.guide.transferRules.map(esc)) +
        h2('2. 업무추진비 연간 편성 한도') + p('교당 ' + c.fmt(c.guide.bizLimit.perSchool) + '원 + 교직원 1인당 ' + c.fmt(c.guide.bizLimit.perStaff) + '원 + 운영위원' + (c.guide.bizLimit.secretary ? '(간사 포함)' : '') + ' 1인당 ' + c.fmt(c.guide.bizLimit.perCommittee) + '원 → 우리 학교 ' + c.fmt(c.bizLimit) + '원 (교직원 ' + (+c.state.school.staff || 0) + '명 정원 기준, 운영위원 ' + (c.state.school.committeeBasis === 'quota' ? '정원 ' : '현원 ') + window.Calc.committeeCount(c.state.school) + '명' + (c.guide.bizLimit.secretary ? '+간사 ' + (+c.state.school.secretary || 0) + '명' : '') + ' 기준)') +
        h2('3. 학교기본운영비(' + AN(c) + ' 포함) 예정액') + p('학교회계 전출액 ' + c.fmt(c.bo.transfer) + '원 (기본운영비 ' + c.fmt(c.bo.subtotal) + '원, ' + AN(c) + ' ' + c.fmt(c.bo.allocTotal) + '원, 안전공제회비 공제 ' + c.fmt(c.bo.safety) + '원)') +
        p('※ 사립학교는 세입 과목 운영비재정결함보조금으로 편성') +
        (c.guide.changes ? h2('4. ' + c.guide.year + ' 주요 변경내용') + table(c.guide.changeHead, c.guide.changes.map((r) => r.map(esc))) : '') +
        (c.guide.unitRef ? h2('5. 바뀐 기준 단가(교육공무직 등, 참고)') + table(['구분', '전년', c.guide.year], c.guide.unitRef.map((r) => r.map(esc))) : '') +
        (c.guide.returnSteps ? h2('6. 목적사업비 집행잔액 반납(사립 중학교, ' + c.fmt(c.guide.keyRules.residualNoReturn) + '원 미만은 반납 없이 사용 가능)') + table(['반납 시기', '절차', 'K-에듀파인'], c.guide.returnSteps.map((r) => r.map(esc))) : '') +
        h2((c.guide.changes ? '7' : '4') + '. 근거 공문') + ul(c.guide.sources.map(esc)))
    },
    rules: {
      title: '예산편성요령(안)', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 ' + c.v['법인'] + ' 및 ' + c.v['학교'] + ' 예산편성요령(안)') +
        h2('1. 목적') + p('「사학기관 재무·회계 규칙」 제4조 및 제12조에 따라 ' + esc(c.v['학년도']) + '학년도 법인과 학교의 예산편성에 필요한 사항을 정한다.') +
        h2('2. 기본원칙') + ul(['학교교육계획과 연계한 사업 중심 편성', '가용재원 범위에서 사업 우선순위에 따른 편성', '수익자부담경비·목적사업비 등 정산재원은 목적에 맞게 편성', '업무추진비 등 간접경비 최소화, 교육활동 직접경비 우선', '학교구성원 의견수렴 결과 검토·반영']) +
        h2('3. 편성 일정') + scheduleTable(c) +
        h2('4. 편성 기준') + ul(['세입: 장-관-항-목-원가통계비목 구조, 사립학교 사용 과목만 편성', '세출: 정책사업-단위사업-세부사업-세부항목-원가통계비목 구조(사업 추가·변경 불가)', '산출기초는 단가×수량×횟수로 명확히 기재', '업무추진비 연간 한도 ' + c.fmt(c.bizLimit) + '원 이내']) + sign(c))
    },
    basicPlan: {
      title: '본예산 편성 기본계획', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 교비회계 본예산 편성 기본계획') +
        h2('1. 목적') + p('학교교육계획과 연계한 합리적인 예산편성으로 교육과정 운영을 지원하고, 학교구성원의 참여를 통해 투명하고 효율적인 예산을 편성하고자 함.') +
        h2('2. 근거') + ul(['「사립학교법」 제29조, 제31조 및 같은 법 시행령 제14조', '「사학기관 재무·회계 규칙」 제12조, 제16조', esc(c.v['관련']) + ' ' + esc(c.guide.title)]) +
        h2('3. 기본 방향') + ul(['학교교육계획과 연계한 사업 중심 예산 편성', '학교구성원(학생·학부모·교직원) 의견 수렴 및 반영', '가용재원 범위 안에서 사업 우선순위에 따른 편성', AN(c) + '는 사업 목적에 맞게 전액 편성', '업무추진비 한도(' + c.fmt(c.bizLimit) + '원) 준수'].concat(c.guide.keyRules ? ['도서관 자료 구입 학교기본운영비(' + AN(c) + ' 제외)의 ' + c.guide.keyRules.libraryPct + '% 이상, 학생자치 ' + c.guide.keyRules.studentGovPct + '% 이상 필수 편성', '업무추진비·소모성 경비·간식비 등 간접교육비 최소화', '도교육청 2027 9대 역점과제(독서 300, 기초학력 책임제, AI 미래교육 등)와 연계'] : [])) +
        h2('4. 예산 규모 전망') + table(['구분', '금액(원)', '비고'], [
          ['학교기본운영비(운영비재정결함보조금)', c.fmt(c.bo.transfer), AN(c) + ' ' + c.fmt(c.bo.allocTotal) + '원 포함'],
          ['그 밖의 세입', c.fmt(c.revTotal - (c.basicRev || 0)), (c.guide.year >= 2027 ? '사용자부담수입' : '수익자부담수입') + ', 이자수입 등'],
          ['계', c.fmt(c.revTotal || c.bo.transfer), '']
        ], [1]) +
        h2('5. 추진 일정') + scheduleTable(c) +
        h2('6. 추진 조직') + table(['역할', '담당', '업무'], [['총괄', '교장 ' + esc(c.v['교장']), '예산편성 총괄·결재'], ['부총괄', '교감 ' + esc(c.v['교감']), '예산조정위원회 운영, 사업 우선순위 조정'], ['실무 총괄', '행정실장 ' + esc(c.v['행정실장']), '세입 추계, 요구서 취합·조정안 작성'], ['예산 담당', esc(c.v['예산담당']), '요구서 배부·접수, K-에듀파인 등록']]) +
        h2('7. 부서별 역할') + table(['부서', '부서장', '역할'], c.depts.map((d) => [esc(d.name), esc(d.head), d.name === '행정실' ? '예산 총괄, 세입 편성, 요구서 취합·조정' : '소관 사업 예산요구서 작성·제출'])) +
        h2('8. 행정사항') + ul(['예산요구서는 ' + esc(c.S.korDate(c.planDate('request'))) + '까지 제출', '요구서는 단가×수량×횟수의 산출식으로 작성하고 전년도 집행실적을 고려', '신규 사업은 사업 목적과 효과를 비고란에 기재']) + sign(c))
    },
    training: {
      title: '교직원 사전교육 자료', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 예산편성 교직원 사전교육 자료') +
        p('일시: ' + esc(c.S.korDate(c.planDate('plan'))) + ' ' + esc(c.v['plan.시각']) + '　장소: ' + esc(c.v['plan.장소'])) + p('설명: 행정실장 ' + esc(c.v['행정실장']) + '　문의: ' + esc(c.v['예산담당'])) +
        h2('1. 올해 꼭 알아야 할 것') + ul(['예산요구서 제출 기한: <b>' + esc(c.S.korDate(c.planDate('request'))) + '</b>까지', '학교기본운영비(' + AN(c) + ' 포함) 예정액: ' + c.fmt(c.bo.transfer) + '원', AS(c) + ' ' + c.allocs.length + '개는 사업 목적에 맞게 반드시 편성(미편성 시 다음 해 감액)', '인건비는 다른 목으로 전용할 수 없음(변경지침)', '업무추진비 연간 한도 ' + c.fmt(c.bizLimit) + '원, 업무추진비로의 전용 불가'].concat(c.guide.keyRules ? [
          '회의·간담회 식사(다과·음료 포함)는 1인 1회 ' + c.fmt(c.guide.keyRules.mealPerPerson) + '원 이하',
          '학생 인솔 교직원 여비는 수익자부담경비에 넣지 말고 예산에 편성',
          '새 세부항목 예시: 교직원교육활동보호지원, 학생맞춤통합지원운영, 인공지능교육, 발명교실운영',
          '학생자치(학생회 공약이행비 포함) ' + c.guide.keyRules.studentGovPct + '% 이상, 도서관 자료(연속간행물·전자자료 구독 포함) ' + c.guide.keyRules.libraryPct + '% 이상 필수 편성'] : [])) +
        h2('2. 요구서 작성 요령') + ul(['세부사업·원가통계비목은 요구서의 "사업목록" 시트에 있는 이름 그대로 사용', '산출식은 단가×수량×횟수로 작성 (예: 30,000원×339명×2회)', '새 사업은 시트 아래 빈 줄에 작성하고 ID 칸은 비워 둠', '수익자부담경비는 세입과 세출을 같은 금액으로 요구']) +
        h2('3. 요구서 점검표') + table(['점검 항목', '확인'], [['전년도 집행실적과 비교했는가', '□'], ['산출식에 단가·수량·횟수가 모두 있는가', '□'], [AS(c) + '은 교부액만큼 편성했는가', '□'], ['자산취득(50만원 이상 비품)은 비품구입비로 했는가', '□'], ['업무추진비성 경비를 다른 비목에 넣지 않았는가', '□']]))
    },
    letter: {
      title: '가정통신문(의견수렴)', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 학교 예산편성 의견수렴 안내') +
        p('학부모님, 안녕하십니까?') + p(esc(c.v['학교']) + '는 ' + esc(c.v['학년도']) + '학년도 학교 예산을 편성하면서 학생·학부모·교직원의 의견을 듣고자 합니다. 학교 교육활동과 운영에 필요한 사업이나 개선할 점이 있으면 아래 방법으로 알려 주시기 바랍니다.') +
        table(['구분', '내용'], [['기간', esc(c.S.korDate(c.planDate('opinion'))) + ' ~ ' + esc(c.S.korDate(c.planDate('request')))], ['방법', esc(c.v['opinion.방법'])], ['내용', '교육활동, 학생복지, 시설환경 등 필요한 사업 제안'], ['문의', '행정실 ' + esc(c.v['예산담당'])]]) +
        p('보내 주신 의견은 예산 조정 과정에서 검토하고, 학교운영위원회 심의 때 설명하겠습니다. 예산 공개 시 의견이 반영된 사업도 함께 안내하겠습니다.') +
        p('<br>') + table(['학년 반 번호', '성명', '제안 사업', '제안 이유'], [['', '', '', ''], ['', '', '', '']]) + sign(c).replace(esc(c.v['학교']), esc(c.v['학교']) + '장'))
    },
    reqSummary: {
      title: '부서별 예산요구 취합 현황', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 부서별 예산요구 취합 현황') +
        table(['부서', '부서장', '세입 요구', '세출 요구', '전년도 세출', '증감', '상태'], c.deptStats.map((d) => [esc(d.name), esc(d.head), c.fmt(d.rev), c.fmt(d.req), c.fmt(d.prev), c.fmt(d.req - d.prev), esc(d.statusLabel)]), [2, 3, 4, 5],
          ['계', '', c.fmt(c.deptStats.reduce((a, d) => a + d.rev, 0)), c.fmt(c.deptStats.reduce((a, d) => a + d.req, 0)), c.fmt(c.deptStats.reduce((a, d) => a + d.prev, 0)), c.fmt(c.deptStats.reduce((a, d) => a + d.req - d.prev, 0)), '']))
    },
    adjResult: {
      title: '예산조정 결과(총괄·조정내역)', kind: 'doc',
      build: (c) => {
        const changed = c.state.expense.filter((e) => c.expAdj(e) !== c.expReq(e));
        return wrap(h1(c.v['학년도'] + '학년도 교비회계 본예산 조정 결과') +
          h2('1. 총괄') + table(['구분', '요구액', '조정액', '조정증감'], [['세입', c.fmt(c.revTotal), c.fmt(c.revTotal), '0'], ['세출', c.fmt(c.expReqTotal), c.fmt(c.expAdjTotal), c.fmt(c.expAdjTotal - c.expReqTotal)]], [1, 2, 3]) +
          h2('2. 정책사업별') + table(['정책사업', '전년도', '요구액', '조정액', '증감(조정-전년)'], c.policy.map((x) => [esc(x.name), c.fmt(x.prev), c.fmt(x.req), c.fmt(x.adj), c.fmt(x.adj - x.prev)]), [1, 2, 3, 4]) +
          h2('3. 조정 내역 (' + changed.length + '건)') + (changed.length ? table(['부서', '세부사업', '세부항목', '요구액', '조정액', '증감', '사유'], changed.map((e) => [esc(e.dept), esc(e.s), esc(e.item), c.fmt(c.expReq(e)), c.fmt(c.expAdj(e)), c.fmt(c.expAdj(e) - c.expReq(e)), esc(e.memo || '')]), [3, 4, 5]) : p('조정된 항목 없음')));
      }
    },
    minutes: {
      title: '예산조정위원회 회의록', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 예산조정위원회 회의록') +
        table(['구분', '내용'], [['일시', esc(c.S.korDate(c.planDate('adjust1'))) + ' ' + esc(c.v['adjust1.시각'])], ['장소', esc(c.v['adjust1.장소'])], ['위원장', '교감 ' + esc(c.v['교감'])], ['참석', esc(c.v['adjust1.참석'])], ['안건', esc(c.v['학년도']) + '학년도 교비회계 본예산(안) 조정']]) +
        h2('1. 회의 내용') + p('가. 예산편성 기본방향 및 가용재원 설명(행정실장 ' + esc(c.v['행정실장']) + ')') + p('나. 부서별 요구사업 설명 및 우선순위 협의') + p('다. 조정 결과: 세입 ' + c.fmt(c.revTotal) + '원, 세출 요구 ' + c.fmt(c.expReqTotal) + '원 → 조정 ' + c.fmt(c.expAdjTotal) + '원') +
        p('라. 학교구성원 의견수렴 결과 검토') +
        h2('2. 주요 발언') + table(['발언자', '내용'], [['', ''], ['', ''], ['', '']]) +
        h2('3. 결정 사항') + p('붙임 예산조정 결과와 같이 조정하여 학교운영위원회 심의에 부의함.') + p('<br>') + table(['구분', '직위', '성명', '서명'], [['위원장', '교감', esc(c.v['교감']), ''], ['간사', '예산 담당', esc(c.v['예산담당']), '']]))
    },
    overview: {
      title: '세입·세출 예산(안) 개요', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 ' + c.v['학교'] + ' 교비회계 세입·세출 예산(안)') +
        h2('1. 총괄') + table(['구분', c.v['학년도'] + '학년도', '전년도', '증감'], [['세입', c.fmt(c.revTotal), c.fmt(c.revPrev), c.fmt(c.revTotal - c.revPrev)], ['세출', c.fmt(c.expAdjTotal), c.fmt(c.expPrev), c.fmt(c.expAdjTotal - c.expPrev)]], [1, 2, 3]) +
        h2('2. 세입 예산') + table(['관', '예산액', '구성비(%)'], c.revGroups.map((g) => [esc(g.name), c.fmt(g.amt), c.revTotal ? ((g.amt / c.revTotal) * 100).toFixed(1) : '0']), [1, 2]) +
        h2('3. 세출 예산(정책사업별)') + table(['정책사업', '예산액', '전년도', '증감', '구성비(%)'], c.policy.map((x) => [esc(x.name), c.fmt(x.adj), c.fmt(x.prev), c.fmt(x.adj - x.prev), c.expAdjTotal ? ((x.adj / c.expAdjTotal) * 100).toFixed(1) : '0']), [1, 2, 3, 4]) +
        h2('4. 주요 사항') + ul(['학교기본운영비(' + AN(c) + ' 포함) ' + c.fmt(c.bo.transfer) + '원 반영', AS(c) + ' ' + c.allocs.length + '개 사업 목적에 맞게 편성', '업무추진비 ' + c.fmt(c.bizUsed) + '원(한도 ' + c.fmt(c.bizLimit) + '원 이내)', '학교구성원 의견수렴 결과 검토·반영']))
    },
    boardMinutes: {
      title: '이사회 회의록(발췌) 양식', kind: 'doc',
      build: (c) => wrap(h1(c.v['법인'] + ' ' + c.v['board.회차'] + ' 이사회 회의록(발췌)') +
        table(['구분', '내용'], [['일시', esc(c.S.korDate(c.planDate('board')))], ['장소', ''], ['출석 이사', '　명 (재적 이사 　명)'], ['안건', esc(c.v['학년도']) + '학년도 ' + esc(c.v['학교']) + ' 교비회계 세입·세출 예산(안) 심의']]) +
        h2('심의 내용') + p('이사장(' + esc(c.v['이사장']) + '): ' + esc(c.v['학년도']) + '학년도 ' + esc(c.v['학교']) + ' 교비회계 세입·세출 예산(안)을 상정합니다.') + p('(학교장 ' + esc(c.v['교장']) + ' 제안 설명) 세입·세출 각 ' + c.fmt(c.revTotal) + '원') +
        h2('의결 결과') + p('원안 가결 (찬성 　명, 반대 　명)') + p('<br>') + table(['구분', '성명', '서명'], [['이사장', esc(c.v['이사장']), ''], ['이사', '', ''], ['이사', '', '']]))
    },
    publicSummary: {
      title: '예산 공개용 요약', kind: 'doc',
      build: (c) => wrap(h1(c.v['학년도'] + '학년도 ' + c.v['학교'] + ' 교비회계 예산 공개') +
        p('회계연도: ' + esc(c.v['학년도']) + '. 3. 1. ~ ' + esc(c.v['다음해']) + '. 2. 말일　/　예산 규모: ' + c.fmt(c.revTotal) + '원') +
        h2('세입') + table(['관', '예산액'], c.revGroups.map((g) => [esc(g.name), c.fmt(g.amt)]), [1]) +
        h2('세출') + table(['정책사업', '예산액', '구성비(%)'], c.policy.map((x) => [esc(x.name), c.fmt(x.adj), c.expAdjTotal ? ((x.adj / c.expAdjTotal) * 100).toFixed(1) : '0']), [1, 2]) +
        h2('학교구성원 의견 반영 사업') + p('(의견수렴 결과 반영 사업을 적어 주세요)'))
    },
    edufineCheck: {
      title: 'K-에듀파인 등록 점검표', kind: 'doc',
      build: (c) => {
        const fresh = c.state.expense.filter((e) => !(+e.prev) && e.s && e.item);
        return wrap(h1(c.v['학년도'] + '학년도 본예산 K-에듀파인 등록 점검표') +
          table(['점검 항목', '결과'], [['세입 합계 = 세출 합계', c.revTotal === c.expAdjTotal ? '일치(' + c.fmt(c.revTotal) + '원)' : '불일치'], ['이사회 의결 금액과 등록 금액 일치', '□'], ['신규 세부항목 생성', fresh.length + '개'], ['업무추진비 한도 준수', c.bizUsed <= c.bizLimit ? '준수' : '초과'], ['3월 1일 전 확정', '□']]) +
          h2('먼저 만들어야 할 세부항목') + (fresh.length ? table(['세부사업', '세부항목', '원가통계비목', '금액'], fresh.map((e) => [esc(e.s), esc(e.item), esc(e.cost), c.fmt(c.expAdj(e))]), [3]) : p('없음')));
      }
    },
    reqForm: { title: '예산요구서 양식(엑셀)', kind: 'xlsx', action: 'reqForm' },
    adjXlsx: { title: '조정 결과(엑셀)', kind: 'xlsx', action: 'budget' },
    budgetXlsx: { title: '세입·세출 예산서(엑셀)', kind: 'xlsx', action: 'budget' }
  };

  const api = { BUILDERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Docs = api;
})(typeof window !== 'undefined' ? window : globalThis);
