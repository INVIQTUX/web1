// 처음 요구액(js/req/first.js)과 맨 위 문장(js/words.js)
const assert = require('assert'); const F = require('../js/req/first.js'); const W = require('../js/words.js'); const C = require('../js/req/core.js');
const amt = (r) => C.amount(r, 1000); const formula = C.formula; const off = (r) => r.item === '목적';
const row = (id, dept, price, ex) => Object.assign({ id, dept, s: '사업', item: '항목' + id, cost: '운영비', basis: '', price, qty: 1, cnt: 1, deleted: false }, ex || {});
const rows = [row('a', 'd1', 100000), row('b', 'd1', 200000), row('c', 'd1', 300000), row('z', 'd1', 900000, { item: '목적' }), row('e', 'd2', 50000)];
const status = { d1: { state: 'submitted', first: F.pack(rows.filter((r) => r.dept === 'd1'), { amt, formula, off, by: 'x' }) } };
assert.strictEqual(status.d1.first.sum, 600000);
const cmp = (rs, s) => F.compare({ rows: rs, status: s || status, depts: ['d1', 'd2'], amt, formula, off });
let r = cmp(rows); assert.strictEqual(r.ch.length, 0); assert.deepStrictEqual(r.miss, ['d2']);
// 일괄로 줄임 · 지움 · 새 줄 · 부서 옮김: adjFrom이 없어도 모두 잡혀요
const now = [Object.assign({}, rows[0], { price: 60000, adjNote: '실적 적음' }), Object.assign({}, rows[1], { deleted: true }), Object.assign({}, rows[2], { dept: 'd2' }), rows[3], rows[4], row('n', 'd1', 70000)];
r = cmp(now); const by = Object.fromEntries(r.ch.map((x) => [x.id, x]));
assert.deepStrictEqual([by.a.kind, by.a.a0, by.a.a1, by.a.note], ['edit', 100000, 60000, '실적 적음']);
assert.deepStrictEqual([by.b.kind, by.b.a0, by.b.a1], ['del', 200000, 0]);
assert.deepStrictEqual([by.c.kind, by.c.dept0, by.c.dept], ['move', 'd1', 'd2']);
assert.deepStrictEqual([by.n.kind, by.n.a0, by.n.a1], ['new', 0, 70000]);
assert.strictEqual(r.ch.length, 4);
// 줄 전체가 서버에서 사라져도(통째 되돌리기) 지운 줄로 남아요
assert.strictEqual(cmp(now.filter((x) => x.id !== 'b')).ch.find((x) => x.id === 'b').kind, 'del');
// 처음 요구액이 없는 부서: 예전에 남은 adjFrom만이라도
assert.strictEqual(cmp([Object.assign({}, rows[4], { price: 40000, adjBy: '행정실', adjFrom: 50000 })], {}).ch[0].a0, 50000);
// 이력으로 그때 줄 되살리기
const logs = [
  { at: '2026-12-22T02:00:00Z', rows: [{ id: 'a', ch: [{ k: 'price', b: 100000, a: 80000 }] }, { id: 'b', ch: [{ k: 'deleted', b: false, a: true }] }] },
  { at: '2026-12-23T02:00:00Z', rows: [{ id: 'a', ch: [{ k: 'price', b: 80000, a: 60000 }] }, { id: 'n', ch: [{ k: 'deleted', b: true, a: false }] }, { id: 'c', ch: [{ k: 'dept', b: 'd1', a: 'd2' }] }] }];
const at = (w) => F.rewind(now, logs, w).filter((x) => !x.deleted && x.dept === 'd1' && !off(x)).reduce((a, x) => a + amt(x), 0);
assert.strictEqual(at('2026-12-21T09:00:00Z'), 600000); assert.strictEqual(at('2026-12-22T09:00:00Z'), 80000 + 300000); assert.strictEqual(at('2026-12-24T00:00:00Z'), 60000 + 70000);
assert.strictEqual(now[0].price, 60000); // 지금 줄은 그대로
// 맨 위 문장
const say = (rt, et, bad) => W.say({ rt, et, bad }).html;
assert.strictEqual(say(0, 0, 0), '세입과 세출을 넣으면 여기서 맞춰 드려요'); assert.strictEqual(say(0, 5, 0), '세입을 넣으면 여기서 맞춰 드려요');
assert.ok(/줄여야 맞아요/.test(say(5, 8, 0))); assert.ok(/더 편성해야 맞아요/.test(say(8, 5, 3)));
assert.strictEqual(say(5, 5, 2), '합계는 맞아요. 고칠 것이 <b>2건</b> 남았어요'); assert.strictEqual(say(5, 5, 0), '세입과 세출이 딱 맞아요'); assert.strictEqual(say(5, 5, null), '세입과 세출 합계가 같아요');
console.log('first ok');
