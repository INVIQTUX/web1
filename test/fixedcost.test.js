/* node test/fixedcost.test.js — 지어낸 숫자로만 시험해요 */
const F = require('../js/fixedcost.js'); const assert = require('assert');
const H = ['지출결의일자', '원인행위일자', '확정일자', '번호', '제목', '업무유형', '진행상태', '지출액', '세부사업', '세부항목', '산출내역', '목', '세목', '원가통계비목'];
const row = (d, amt, s, item, label, type) => [d, d, d, 1, 't', type || '지출결의', '완료', amt, s, item, label, '', '', '공공요금'];
const prev = [['지출실적조회'], [], H];
// 전기: 3월~다음 해 1월 달마다 100, 2월은 없음
['2025-03', '2025-04', '2025-05', '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01'].forEach((m) => prev.push(row(m + '-15', '100,000', '학교시설장비유지', '공공요금및제세공과금', '전기요금')));
prev.push(row('2025-05-02', 240000, '학교시설장비유지', '공공요금및제세공과금', '인터넷통신비'));
prev.push(row('2025-06-02', 500000, '시설일반관리', '시설일반관리', '소규모수선비'));
prev.push(row('2025-06-09', 100000, '시설일반관리', '시설일반관리', '소규모수선비', '반납결의'));
prev.push(row('2025-06-02', 900000, '교과활동', '국어', '도서'));
const P = F.parseSpend(prev); assert.strictEqual(P.n, 15); assert.strictEqual(P.from, '2025-03');
const cur = [H]; ['2026-03', '2026-04'].forEach((m) => cur.push(row(m + '-15', 110000, '학교시설장비유지', '공공요금및제세공과금', '전기요금')));
const C = F.parseContracts([['상태', '관리번호', '공공요금및용역명', '계약일자', '시작일자', '종료일자', '공급자', '총계약금액', '분납금액', '지급주기', '지급일', '품의생략'],
  ['', '1', '전기요금', '', '', '', 'x', 0, 1, '월'], ['', '2', '무인기계경비용역료', '', '', '', 'x', 0, 100000, '월'], ['', '3', '소방안전관리자 회비', '', '', '', 'x', 0, 50000, '년'], ['', '4', '소방안전관리자 회비', '', '', '', 'x', 0, 50000, '년'], ['', '5', '공기청정기임대료', '', '', '', 'x', 0, 300000, '년'], ['', '6', '직책급 업무추진비', '', '', '', 'x', 0, 1, '월']]);
assert.strictEqual(C.length, 6);
const R = F.compute({ prev: P, cur: F.parseSpend(cur), contracts: C, opt: { contract: 0, upkeep: 0 } });
const g = (id) => R.groups.find((x) => x.id === id);
const el = g('utility').lines.find((x) => x.name === '전기요금');
// 12달(2월은 앞뒤 평균 100) × 올해 +10% = 1,320,000
assert.strictEqual(el.amount, 1320000); assert.ok(/2월은 앞뒤 달 평균/.test(el.how));
assert.strictEqual(g('utility').lines.find((x) => x.name === '인터넷통신비').amount, 240000);
assert.strictEqual(g('upkeep').total, 400000); // 500,000 − 반납 100,000 (몇 번만 나간 돈은 한 번에)
const sv = g('service').lines; assert.strictEqual(sv.length, 4); // 경비 + 회비 2개(두 번째는 꺼짐) + 공기청정기(꺼짐)
assert.deepStrictEqual(sv.map((x) => x.on), [true, true, false, false]); assert.strictEqual(g('service').total, 1250000);
assert.strictEqual(R.total, 1320000 + 240000 + 400000 + 1250000);
const R2 = F.compute({ prev: P, contracts: C, opt: { contract: 3, upkeep: 0, reserve: 1000000 }, manual: { [el.key]: 2000000 }, extra: [{ g: 'facility', name: '창호 교체', amount: 5000000 }] });
assert.strictEqual(R2.groups.find((x) => x.id === 'service').total, 103000 * 12 + 52000);
assert.strictEqual(R2.groups.find((x) => x.id === 'utility').lines.find((x) => x.name === '전기요금').amount, 2000000);
assert.strictEqual(R2.groups.find((x) => x.id === 'facility').total, 5000000); assert.strictEqual(R2.reserve, 1000000);
console.log('fixedcost: 모든 점검 통과');
// 제목만 있는 지출결의목록(유형 칸으로 가려요)
const LH = ['결의번호', '결의일자', '구분', '유형', '제목', '원인행위금액', '결의금액', '지급금액', '예정일자', '지급일자', '상태'];
const lr = (d, kind, type, title, a) => ['1', d, kind, type, title, a, a, a];
const L = F.parseSpend([LH,
  lr('2025-03-28 00:00:00', '지출', '공공요금및용역', '전기요금외 2종 납부(3월분)', 100000), lr('2025-04-30', '지출', '공공요금및용역', '전기요금외 1종 납부(4월분)', 100000),
  lr('2026-03-03', '지출', '공공요금및용역', '전기요금외 1종 납부(2월분)', 100000), // 출납폐쇄 기간에 낸 2월분
  lr('2025-04-11', '지출', '공사/재산', '2025년 4월 교사동 소규모 수선', 300000), lr('2025-04-12', '반납', '공사/재산', '2025년 5월 교사동 소규모 수선', 50000),
  lr('2025-05-01', '지출', '공사/재산', '특별교실 증축 건축공사 시행(건축)', 9000000), lr('2025-05-02', '지출', '용역', '증축 설계용역(건축)', 500000),
  lr('2025-05-03', '지출', '공공요금및용역', '무인기계경비용역 연납서비스료 납부(10개월)', 600000), lr('2025-05-04', '지출', '공공요금및용역', '에듀파인 EFT수수료 납부(4월분)', 11000),
  lr('2025-05-05', '지출', '공공요금및용역', '직책급 업무추진비외 2종 지급(4월분)', 700000), lr('2025-05-06', '지출', '공공요금및용역', '공기청정기 임대료 납부(추가분-교무실외)', 90000),
  lr('2025-05-07', '지출', '기타', '행정실 협의회', 70000), lr('2025-05-08', '지출', '기타', '학교배상책임보험(가나화재) 납부', 50000),
  [null, null, null, null, '합계', 9, 9, 9]]);
assert.ok(L.simple); assert.strictEqual(L.n, 13); assert.strictEqual(L.from, '2025-03'); assert.strictEqual(L.to, '2026-03');
const lg = (name) => L.lines.find((x) => x.label === name);
assert.deepStrictEqual(lg('전기요금').months, { '2025-03': 100000, '2025-04': 100000, '2026-02': 100000 });
assert.strictEqual(lg('교사동 소규모 수선').total, 250000); assert.strictEqual(lg('교사동 소규모 수선').g, 'upkeep');
assert.ok(lg('특별교실 증축 건축공사 시행').off); assert.strictEqual(lg('특별교실 증축 건축공사 시행').g, 'facility'); assert.ok(lg('증축 설계용역').off);
assert.strictEqual(lg('무인기계경비용역 연납서비스료').g, 'service'); assert.strictEqual(lg('에듀파인 EFT수수료').g, 'office'); assert.strictEqual(lg('학교배상책임보험').g, 'office');
assert.ok(lg('공기청정기 임대료').off); assert.ok(!L.lines.some((x) => /업무추진비|협의회/.test(x.label)));
// 용역목록(계약금액만 있는 모양): 지출 목록과 겹칠 수 있어 꺼 둔 채로 보여 줘요. 1,000원 미만은 버려요
const C2 = F.parseContracts([['구분', '계약(용역)명', '계약일자', '공급(계약)자', 'H공급자ID', 'H지급방법', 'H증빙구분', '계약금액', '총지급금액'], ['공공요금 및 제세공과금', '살균소독', '', 'x', '', '', '', 2000000, 0], ['공공요금 및 제세공과금', '대형생활폐기물', '', 'x', '', '', '', 10, 0]]);
assert.strictEqual(C2.length, 1); assert.strictEqual(C2[0].annual, 2000000);
const R3 = F.compute({ prev: L, contracts: C2, opt: { contract: 0, upkeep: 0 } });
const g3 = (id) => R3.groups.find((x) => x.id === id);
assert.strictEqual(g3('utility').total, 1200000); // 석 달 실적 + 빈 달은 앞뒤 평균
assert.strictEqual(g3('upkeep').total, 250000); assert.strictEqual(g3('facility').total, 0); assert.strictEqual(g3('office').total, 11000 + 50000);
assert.strictEqual(g3('service').total, 600000); const sd = g3('service').lines.find((x) => x.name === '살균소독'); assert.strictEqual(sd.on, false); assert.ok(/못 찾았어요/.test(sd.warn));
const R4 = F.compute({ prev: L, contracts: [{ no: '9', name: '무인기계경비용역료', part: 50000, cycle: '월', times: 12, annual: 600000 }] });
assert.ok(/같은 돈/.test(R4.groups.find((x) => x.id === 'service').lines.find((x) => x.src === 'contract').warn));
// 계약 줄은 단가 × 수량 × 횟수: 대행·유지보수 12달, 시설물 점검 2회, 비데·정수기는 '대'
assert.deepStrictEqual(F.shape('전기안전관리대행수수료', 1200000, 1), { price: 100000, qty: 1, qtyU: '식', cnt: 12, cntU: '월' });
assert.deepStrictEqual(F.shape('3종시설물 정기안전점검', 1000000, 2), { price: 500000, qty: 1, qtyU: '식', cnt: 2, cntU: '회' });
assert.strictEqual(F.shape('화장실 비데사용료', 1200000, 1).qtyU, '대'); assert.strictEqual(F.shape('승강기 안전검사 수수료', 150000, 1).cnt, 1);
const k5 = g3('service').lines[0].key; const R5 = F.compute({ prev: L, opt: { contract: 0 }, manual: { [k5]: { price: 9900, qty: 20, qtyU: '대', cnt: 12, cntU: '월' } } });
const l5 = R5.groups.find((x) => x.id === 'service').lines[0]; assert.strictEqual(l5.amount, 9900 * 20 * 12); assert.ok(l5.manual); assert.strictEqual(l5.auto, 600000);
assert.ok(F.sameName('무인기계경비용역료', '무인기계경비용역 연납서비스료')); assert.ok(!F.sameName('살균소독', '화장실청소'));
console.log('fixedcost: 목록 형식도 통과');
