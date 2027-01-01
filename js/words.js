/* 화면에서 쓰는 말 한곳: 편성 도우미·예산요구서·휴대폰·추경, 호남중·호남고가 모두 여기 말을 읽어요.
 * 저장하는 값(draft·submitted·confirmed)은 그대로 두고 화면 말만 정해요.
 * 공문 서식과 에듀파인 공식 용어는 여기 말로 바꾸지 않아요. */
(function (root) {
  'use strict';
  const W = {
    /* 부서 요구서 상태: 작성 중 → 부서 확정 → 행정실 마감 → 본예산 확정 */
    state: { draft: '작성 중', submitted: '부서 확정', confirmed: '행정실 마감', final: '본예산 확정' },
    act: { submit: '부서 확정', undo: '확정 풀기', close: '행정실 마감', back: '돌려보내기', reopen: '마감 풀기' },
    /* 통합교부 사업마다: 정해진 돈과 넣은 돈을 견줘요 */
    alloc: { set: '정해진 돈', put: '넣은 돈', more: '더 넣을 돈', less: '줄일 돈' },
    /* 한도(부서 한도·교무실 몫·협의회비)와 견줄 때 */
    room: '더 쓸 수 있는 돈', over: '넘은 돈',
    unspent: '안 쓴 돈', // 추경: 예산에서 이미 쓴 돈을 뺀 나머지
    first: '처음 요구액'
  };
  /** 상태 말. 예전 엑셀 접수의 '부서장 확인(reviewed)'도 부서 확정으로 보여요 */
  W.stateOf = (k) => W.state[k === 'reviewed' ? 'submitted' : k] || W.state.draft;

  /** 맨 위 한 문장: 검토·총괄 · 세입 · 예산요구서 · 휴대폰이 같이 써요.
   *  rt·et: 세입·세출 합계, bad: 점검 오류 수(모르면 null), won: 금액 글자 함수 */
  W.say = function (o) {
    const rt = Math.round(+o.rt || 0); const et = Math.round(+o.et || 0); const d = rt - et; const won = o.won || ((n) => n.toLocaleString('ko-KR') + '원');
    if (!rt || !et) return { k: 'empty', lv: 'none', html: (!rt && !et ? '세입과 세출을' : !rt ? '세입을' : '세출을') + ' 넣으면 여기서 맞춰 드려요' };
    if (d) return { k: 'diff', lv: d < 0 ? 'bad' : 'up', html: '세출을 <b>' + won(Math.abs(d)) + '</b> ' + (d < 0 ? '줄여야' : '더 편성해야') + ' 맞아요' };
    if (o.bad == null) return { k: 'same', lv: 'ok', html: '세입과 세출 합계가 같아요' };
    if (o.bad > 0) return { k: 'left', lv: 'bad', html: '합계는 맞아요. 고칠 것이 <b>' + o.bad + '건</b> 남았어요' };
    return { k: 'ok', lv: 'ok', html: '세입과 세출이 딱 맞아요' };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = W; else root.Words = W;
})(typeof window !== 'undefined' ? window : globalThis);
