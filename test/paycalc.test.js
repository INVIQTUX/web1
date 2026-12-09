/* node test/paycalc.test.js — 지어낸 숫자로만 시험해요 */
const P = require('../js/paycalc.js'); const assert = require('assert');
const items = [
  { s: '사립학교 교원보수', item: '기본급', cost: '봉급', label: '봉급', cur: 1200000000, paid: 900000000 },
  { s: '사립학교 교원보수', item: '정액수당', cost: '교직수당', label: '교직수당', cur: 60000000, paid: 45000000 },
  { s: '사립학교 교원보수', item: '실비변상 등', cost: '명절휴가비', label: '명절휴가비', cur: 120000000, paid: 60000000 },
  { s: '사립학교 교원보수', item: '정액수당', cost: '정근수당', label: '정근수당,(추가)가산금', cur: 120000000, paid: 60000000 },
  { s: '사립학교 교원보수', item: '정액수당', cost: '성과상여금', label: '성과상여금', cur: 100000000, paid: 99000000 },
  { s: '사립학교 직원보수', item: '실비변상 등', cost: '연가보상비', label: '연가보상비', cur: 10000000, paid: 0 },
  { s: '교직원대체인건비', item: '기간제교원인건비', cost: '기간제교원법정부담금', label: '4대보험기관부담금', cur: 16000000, paid: 9500000 },
  { s: '학생복지운영', item: '교복', cost: '운영비', label: '교복', cur: 1, paid: 1 }
];
const out = P.calc(items, { margin: 0, round: false });
assert.strictEqual(out.length, 7);
const by = (l) => out.find((x) => x.label === l);
// 문서의 예시: 월평균 1억 → 10억 3,900만 + 2억 1,403.4만, 여기에 승급 1.5%
const base = (100000000 * 1.039 * 10 + 100000000 * 1.039 * 1.03 * 2) * 1.015;
assert.ok(Math.abs(by('봉급').amount - base) < 12, 'base');
assert.deepStrictEqual([by('교직수당').n, by('교직수당').amount], [20, 20 * 250000 * 12]);
assert.ok(Math.abs(by('명절휴가비').amount - base / 12 * 0.6 * 2) < 4, 'holiday');
assert.ok(Math.abs(by('정근수당,(추가)가산금').amount - base * 0.1) < 4, 'jeong');
assert.strictEqual(by('성과상여금').amount, Math.round(99000000 * 1.039));
assert.strictEqual(by('연가보상비').amount, Math.round(10000000 * 1.039));
const np = by('4대보험기관부담금'); const avg = 9500000 / 9;
assert.ok(Math.abs(np.amount - (avg * 1.039 * 10 + avg * 1.039 * 1.03 * 2) * 5 / 4.75) < 12, 'np');
const o2 = P.calc(items, { n: { [by('교직수당').key]: 22 } });
assert.strictEqual(o2.find((x) => x.label === '교직수당').amount, 22 * 250000 * 12);
o2.forEach((x) => { assert.strictEqual(x.amount, x.fill.price * x.fill.qty * x.fill.cnt); if (!x.unit) assert.strictEqual(x.fill.price % 1000, 0); });
console.log('paycalc: 모든 점검 통과');
