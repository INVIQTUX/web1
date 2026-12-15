/* node test/req-core.test.js — 온라인 요구서 계산·추천 함수 점검 */
const assert = require('assert');
const C = require('../js/req/core.js');
global.window = {}; require('../data/guide-jb-private-2027.js');
const g = window.GUIDES['jb-private-2027'];
assert.strictEqual(C.amount({ price: 30000, qty: 25, cnt: 2 }), 1500000);
assert.strictEqual(C.amount({ price: 2500, qty: 1107, cnt: 185 }), 511988000); // 1,000원 미만 올림
assert.strictEqual(C.amount({ price: 1, qty: 1, cnt: 1 }, 1), 1);
assert.strictEqual(C.amount({ price: 1000, qty: null, cnt: 1 }), 0);
assert.strictEqual(C.formula({ price: 30000, qty: 25, qtyU: '명', cnt: 2, cntU: '회' }), '30,000원×25명×2회');
assert.strictEqual(C.formula({ price: 30000, qty: 25, qtyU: '명', cnt: 1, cntU: '회' }), '30,000원×25명');
assert.strictEqual(C.formula({ price: 30000, qty: 1, qtyU: '명', cnt: 1, cntU: '월' }), '30,000원×1명×1월');
assert.deepStrictEqual(C.splitFormula('4,807,000원*23명*12월'), { price: 4807000, qty: 23, qtyU: '명', cnt: 12, cntU: '월' });
assert.deepStrictEqual(C.splitFormula('25,000원'), { price: 25000, qty: 1, qtyU: '식', cnt: 1, cntU: '회' });
assert.strictEqual(C.splitFormula('(1,000*5)+2,000'), null);
assert.strictEqual(C.splitFormula('1*2*3*4'), null);
assert.deepStrictEqual(C.problems({ price: 1000, qty: 0, cnt: 1 }), ['qty']);
const sc = (basis, s = '교무학사운영', item = '') => C.suggestCost({ s, item, basis }, g);
assert.strictEqual(sc('부서협의회 다과').cost, '일반업무추진비'); assert.ok(sc('부서협의회 다과').check);
assert.strictEqual(sc('외부강사 강사료').cost, '운영수당');
assert.strictEqual(sc('학교교육계획서 인쇄').cost, '일반수용비');
assert.strictEqual(sc('실험 재료 구입', '교과활동지원').cost, '교육운영비');
assert.ok(sc('노트북 구입').check);
const roster = C.parseRoster('이름,이메일,부서,관리자\n가,a@x.kr,1학년,O\n나\tb@x.kr\t교무기획부/행정실\n주소없는사람', ['교무기획부', '1학년부', '행정실']);
assert.deepStrictEqual(roster.rows.map((r) => [r.email, r.depts.join('+'), r.admin]), [['a@x.kr', '1학년부', true], ['b@x.kr', '교무기획부+행정실', false]]);
assert.deepStrictEqual(roster.bad, []); assert.deepStrictEqual(roster.names, [{ name: '주소없는사람', depts: [] }]); // 이메일 없는 줄은 이름만 먼저
const duty = C.parseDuty([['부서', '담당', '담당자', '업무내용'], ['➊교무기획부', '부장', '가 나', '…'], ['수업', '다라', '…'], ['❼1학년', '1(부장)', '마바', '…'], ['2', '사아', '…'], ['담임공통 업무', '…']]);
assert.deepStrictEqual(duty.map((d) => [d.name, d.head, d.people.length]), [['교무기획부', '가나', 2], ['1학년부', '마바', 2]]);
assert.ok(/owner@x\.kr/.test(C.rules('Owner@X.kr')));
assert.deepStrictEqual(C.parseConfig('const firebaseConfig = {\n apiKey: "AIza1",\n authDomain: "p.firebaseapp.com",\n projectId: "p",\n appId: "1:2:web:3"\n};'), { apiKey: 'AIza1', authDomain: 'p.firebaseapp.com', projectId: 'p', appId: '1:2:web:3' });
// 단위 칸: 영문 자판 → 한글
assert.deepStrictEqual(['qnsrl', 'aud', 'ghl', 'gkrrl', 'rodnjf', '명', '1식'].map(C.toHangul), ['분기', '명', '회', '학기', '개월', '명', '1식']);
assert.strictEqual(C.toHangul('ㅂㅜㄴr'), '분ㄱ');
console.log('req-core: 모든 점검 통과');

// 세부사업별 세출사업코드 목록(지어낸 예시)
(function () {
  const C = require('../js/req/core.js'); const assert = require('assert');
  const aoa = [['세부사업별 세출사업코드 목록'], [], ['정책사업', '단위사업', '세부사업', null, null, '관리주체', '세부항목', null, null], [null, null, '명', '담당자ID', '담당자명', null, '명', '담당자', '사용여부'],
    ['가 정책', '가 단위', '가사업', 'id1', '홍길동', '교육청', '항목1', '홍길동', 'Y'], [null, null, null, null, null, null, '항목2', '홍길동', 'N'], [null, null, null, null, null, '학교자율', '항목3', '홍길동', 'Y'],
    [null, null, '나사업', 'id2', '김철수', null, null, null, 'Y'], [null, '다 단위', '다사업', 'id2', '김철수', '교육청', '항목1', '김철수', 'Y']];
  const l = C.parseSubCatalog(aoa);
  assert.deepStrictEqual(l, [{ s: '가사업', items: ['항목1', '항목3'] }, { s: '다사업', items: ['항목1'] }]);
  assert.strictEqual(JSON.stringify(l).includes('홍길동'), false);
  assert.strictEqual(C.parseSubCatalog([['아무 표']]), null);
  const l2 = C.parseSubCatalog([['세부항목목록'], [], ['정책/단위/세부사업', '세부항목', null, null, null, '사용여부'], [null, '관리주체', '코드', '명', '담당자', null],
    ['가 정책/나 / 다 단위 / 교무학사운영', '교육청', 'E0001', '학적관리', '홍길동', 'Y'], ['가 정책/나 / 다 단위 / 교무학사운영', null, 'E0002', '안 쓰는 것', null, 'N'], ['가 정책/나 / 다 단위 / 독서활동운영', null, 'E0001', '도서 구입', null, 'Y']]);
  assert.deepStrictEqual(l2, [{ s: '교무학사운영', items: ['학적관리'] }, { s: '독서활동운영', items: ['도서 구입'] }]);
  console.log('parseSubCatalog ok');
})();
