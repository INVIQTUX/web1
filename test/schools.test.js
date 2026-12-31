/* 전북 사립중 현황표(data/schools-jb-private-2027.js)의 모든 학교에서
 * 도우미의 학교기본운영비 계산(js/calc.js)이 교육청 학교회계 전출액과 원 단위까지 같은지 확인해요.
 * 실행: node test/schools.test.js */
const assert = require('assert');
const C = require('../js/calc.js');
global.window = global; global.GUIDES = {};
require('../data/guide-jb-private-2027.js');
require('../data/schools-jb-private-2027.js');
const g = global.GUIDES['jb-private-2027'];
const L = global.SCHOOL_LIST;
assert.ok(L.schools.length >= 40, '학교 목록이 너무 적어요');
let n = 0;
for (const x of L.schools) {
  const s = { classes: x.classes, students: x.students, area: x.area, wage: x.wage, safety: x.safety, utility: x.utility, priceFactor: g.basicOp.priceFactor };
  const r = C.basicOp(s, g, x.allocs.map((a) => ({ amount: a[1] })));
  assert.strictEqual(r.transfer, x.ref2027.transfer, x.name + ' 전출액');
  assert.strictEqual(r.allocTotal, x.ref2027.allocTotal, x.name + ' 통합교부사업비');
  n++;
}
const h = L.schools.find((x) => x.name === '호남중');
assert.strictEqual(h.ref2027.transfer, 833827000); // 2026. 12. 15. 최종(체육관 청소비 3,000천원 없어짐)
console.log('ok: 학교 ' + n + '개 모두 교육청 현황표와 같아요');
