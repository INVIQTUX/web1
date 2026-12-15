/* node test/chu-core.test.js — 추경 도우미 계산·파일 읽기 점검 */
const assert = require('assert');
const C = require('../js/chu-core.js');

// 금액 칸: 산출식도 받아요
assert.strictEqual(C.amount('154,000*2'), 308000);
assert.strictEqual(C.amount('(1000+500)×3원'), 4500);
assert.strictEqual(C.amount('−500,000'), -500000);
assert.strictEqual(C.amount('abc'), null);
assert.strictEqual(C.amount(''), null);

// 한 줄 계산: 최종예산 = 원인행위액 + 집행예정액(1,000원 올림), 안 건드린 줄은 그대로
const b = { A: 6957000, B: 6956130, rest: 870, f0: 'op' };
assert.deepStrictEqual([C.calc(b, {}).fin, C.calc(b, {}).chg], [6957000, 0]);
assert.strictEqual(C.calc(b, { plan: 0 }).fin, 6957000); // 870원 남은 줄은 감액해도 천원 올림이라 그대로
const b2 = { A: 1000000, B: 300000, rest: 700000, f0: 'op' };
assert.strictEqual(C.calc(b2, { plan: 0 }).chg, -700000);
assert.strictEqual(C.calc(b2, { plan: 200500 }).fin, 501000);
assert.strictEqual(C.calc(b2, { plan: 900000 }).chg, 200000);
assert.deepStrictEqual(C.planFor(b2, -500000), { plan: 200000, clipped: false });
assert.deepStrictEqual(C.planFor(b2, -800000), { plan: 0, clipped: true });
assert.strictEqual(C.calc(null, { add: true, plan: 45200 }).chg, 46000);

// 파일 읽기: 칸이 비면 위 줄 값을 이어 받고, 소계 줄은 건너뛰어요
const H = ['부서', '담당자', '세부사업', '세부항목', '원가통계비목', '산출내역', '예산액', '증감액', '예산현액(A)', '지출품의액', '원인행위액(B)', '집행률(B/A)', '예산잔액', '정산재원'];
const rows = [['사업관리카드(전체)'], [], H,
  ['교무부', '가', '예술교과', '교과운영', '일반수용비', '음악용품', 200000, 0, 200000, 0, 50000, 25, 150000, 0],
  ['', '', '', '', '', '노후악기 교체', 3000000, 0, 3000000, 0, 0, 0, 3000000, 0],
  ['', '', '', '', '일반수용비', '합창대회', 300000, 0, 300000, 0, 0, 0, 300000, 3000000],
  ['', '', '', '', '', '', '', '', '', '', '', '', '', ''],
  ['[ 소계 ]', '', '', '', '', '', 3500000, 0, 3500000, 0, 50000, 0, 3450000, 3000000],
  ['행정실', '나', '교원보수', '교원인건비', '보수', '본봉', 9000000, 0, 9000000, 0, 9000000, 100, 0, 0],
  ['[ 총계 ]', '', '', '', '', '', 12500000, 0, 12500000, 0, 9050000, 0, 3450000, 3000000]];
const p = C.parseRows(rows);
assert.strictEqual(p.lines.length, 4);
assert.deepStrictEqual(p.warn, []);
assert.strictEqual(p.lines[1].cost, '일반수용비'); // 원가통계비목이 빈 줄은 위 줄 것
assert.strictEqual(p.lines[3].owner, '나');
// 운영비를 섞은 세부항목: 정산재원 300만 원과 꼭 맞는 줄(노후악기 교체)만 목적사업비로 짐작
assert.deepStrictEqual(p.lines.slice(0, 3).map((x) => x.f0), ['op', 'pur', 'op']);
assert.ok(p.lines[1].guess);
assert.strictEqual(p.lines[3].f0, 'pay'); // 교원 보수는 인건비 보조
// 같은 줄 이름이 두 번 나와도 줄 번호는 따로
const dup = C.parseRows([H, ['a', 'b', 's', 'i', 'c', '같은이름', 1000, 0, 1000, 0, 0, 0, 1000, 0], ['', '', '', '', 'c', '같은이름', 2000, 0, 2000, 0, 0, 0, 2000, 0]]);
assert.notStrictEqual(dup.lines[0].id, dup.lines[1].id);
// '(운)' 표시가 있으면 그 줄은 운영비
const un = C.parseRows([H, ['a', 'b', 's', 'i', 'c', '물품(운)', 1000, 0, 1000, 0, 0, 0, 1000, 5000], ['', '', '', '', 'c', '방역', 5000, 0, 5000, 0, 0, 0, 5000, 0]]);
assert.deepStrictEqual(un.lines.map((x) => x.f0), ['op', 'pur']);
// 원인행위액 칸이 없으면 알려 줘요
assert.throws(() => C.parseRows([['세부사업', '세부항목', '원가통계비목', '산출내역', '예산현액']]), /원인행위액/);
console.log('chu-core ok');
