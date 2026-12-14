/* node test/audit.test.js — 숫자 대조 점검(js/audit.js) */
const assert = require('assert');
const C = require('../js/req/core.js'); const K = require('../js/calc.js'); const Audit = require('../js/audit.js');
const cfg = { roundUnit: 1000, depts: [{ id: 'd1', name: '교무기획부' }, { id: 'd10', name: '행정실' }, { id: 'rev', name: '세입' }],
  allocs: [{ n: '사업A', a: 1000000 }], defer: ['방과후학교운영|방과후학교운영'], fee: ['현장체험학습활동|수학여행::현장체험학습비'], ownRev: 5000000, sumPc: { rt: 0, et: 0 } };
const rows = [
  { id: 'a', dept: 'd1', s: '교무학사운영', item: '협의회', price: 4500, qty: 25, qtyU: '명', cnt: 1, cntU: '회' }, // 112,500 → 113,000
  { id: 'b', dept: 'd10', s: '공공요금', item: '전기요금', price: 4000000, qty: 1, qtyU: '식', cnt: 12, cntU: '월' },
  { id: 'c', dept: 'd1', s: '사업A', item: 'x', price: 900000, qty: 1, qtyU: '식', cnt: 1, cntU: '회', alloc: '사업A' },
  { id: 'd', dept: 'd1', s: '방과후학교운영', item: '방과후학교운영', price: 1000000, qty: 1, cnt: 1 },
  { id: 'e', dept: 'd1', s: '현장체험학습활동', item: '수학여행', price: 100000, qty: 10, qtyU: '명', cnt: 1 },
  { id: 'f', dept: 'd1', s: '교원보수', item: '본봉', price: 3000000, qty: 1, qtyU: '명', cnt: 12, cntU: '월' },
  { id: 'g', dept: 'd1', s: 'x', item: '종이', price: 1000, qty: 3, qtyU: '천장', cnt: 1 }, // 단위 위험
  { id: 'h', dept: 'd1', s: 'x', item: 'del', price: 1, qty: 1, cnt: 1, deleted: true }
];
const r = Audit.run({ cfg, rows, status: { d1: { state: 'draft', limit: 100000 } }, year: 2027 }, { C, K });
const n = r.nums;
assert.strictEqual(n.g.gyo, 113000 + 3000); assert.strictEqual(n.g.office, 48000000);
assert.strictEqual(n.g.alloc, 900000); assert.strictEqual(n.g.defer, 1000000); assert.strictEqual(n.g.fee, 1000000); assert.strictEqual(n.g.pay, 36000000);
assert.strictEqual(n.et, 113000 + 3000 + 48000000 + 900000 + 1000000 + 36000000);
assert.strictEqual(n.allocTerm, 100000); assert.strictEqual(n.left, 5000000 - 48000000 - 116000);
const t = (title) => r.checks.find((x) => x.title.indexOf(title) === 0);
assert.ok(!t('요구서 금액 = 편성 도우미로').ok, '천장 단위는 부풀어야 해요');
assert.ok(!t('단위 칸에').ok);
assert.ok(!t('부서 한도').ok, '통합교부 줄이 있는 부서는 두 화면 숫자가 달라요');
assert.ok(!t('휴대폰').ok);
// 거울(편성 도우미) 견주기: 끝자리 원 단위면 다르다고 알려요
const local = { year: 2027, school: { roundUnit: 1 }, fundMap: {}, expense: rows.filter((x) => !x.deleted).map((x) => ({ onlineId: x.id, reqF: C.formula(x), alloc: x.alloc || '', fund: x.id === 'd' ? '목적사업비' : x.id === 'e' ? '수익자부담:현장체험학습비' : x.id === 'f' ? '인건비재정결함보조금' : '일반재원' })), revenue: [] };
const r2 = Audit.run({ cfg, rows, status: {}, local, year: 2027 }, { C, K });
assert.ok(!r2.checks.find((x) => x.title.indexOf('편성 도우미 "예산액') === 0).ok);
assert.ok(r2.checks.find((x) => x.title.indexOf('재원 구분') === 0).ok);
console.log('audit ok');
