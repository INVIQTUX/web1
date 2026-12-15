// 업무분장표 읽기: 학교마다 다른 모양(지어낸 이름). 호남중 꼴·호남고 꼴(맨 위 부장표 + 본표 + 행정실 표)
const C = require('../js/req/core.js'); const assert = require('assert');
// 1) 호남중 꼴(직위 칸 따로)
const a = C.parseDuty([['부서', '담당', '담당자', '업무내용'], ['➊교무기획부', '부장', '가 나', '…'], ['수업', '다라', '…'], ['❼1학년', '1(부장)', '마바', '…'], ['2', '사아', '…'], ['담임공통 업무', '…']]);
assert.deepStrictEqual(a.map((d) => [d.name, d.head, d.people.length]), [['교무기획부', '가나', 2], ['1학년부', '마바', 2]]);
assert.deepStrictEqual(C.dutyOfficial(a).list.map((d) => d.name), ['교무기획부', '1학년부']); // 부장표 없으면 그대로
// 2) 호남고 꼴: 맨 위 가로형 부장표, 담임표, 본표(부서 첫 줄만 4칸, '이름(부장)', 띄어쓰기 섞인 부서명, 가운뎃점 ‧)
const rows = [
  ['교무기획부장', '교육연구부장', '교육과정운영부장', '진로진학부장', '인성·인권부장', '창의적체험활동부장', 'AI에듀테크부장', '교육평가부장', '학생복지부장', '1학년 부장', '2학년 부장', '3학년 부장'],
  ['김가람(수학)', '이나래(국어)', '박다솜(영어)', '최라온(과학)', '정마루(사회)', '강바다(체육)', '조사랑(정보)', '윤아름(수학)', '장보라(국어)', '임새봄(영어)', '한소리(과학)', '오하늘(사회)'],
  ['반', '1학년', '2학년', '3학년'], ['1', '가가가', '나나나', '다다다'], ['2', '라라라', '마마마', '바바바'],
  ['부 서', '담 당', '업 무', '정보공시'],
  ['교 무기획부', '김가람(부장)', '• 교무 총괄', '○'], ['서하나', '• 학적', ''], ['정보T', '• 정보공시', ''], ['부장단', '• 회의', ''],
  ['교육연구부', '이나래(부장) ', '• 연구', ''], ['문두리•정보T', '• 연수', ''],
  ['교육과정운영부', '박다솜(부장)', '• 과정', ''], ['노세나(평가1)', '• 평가', ''],
  ['기숙사부', '최라온 (팀장)', '• 기숙사', ''], ['배여름', '• 사감', ''],
  ['미래교육부', '윤아름(부장)', '• 미래', ''], ['권가을', '• 행사', ''],
  ['진로진학부', '최라온(부장)', '• 진로', ''], ['안겨울', '• 진학', ''],
  ['창의적체험활동부', '강바다(부장)', '• 창체', ''],
  ['안전‧인성인권부', '정마루(부장)', '• 인권', ''], ['송다래', '• 학폭', ''],
  ['에듀테크부', '조사랑(부장)', '• 에듀테크', ''],
  ['학생복지부', '장보라(부장)', '• 복지', ''], ['유미리(사서)', '• 도서', ''],
  ['1학년부', '임새봄(부장)', '• 1학년', ''], ['2학년부', '한소리(부장)', '• 2학년', ''], ['3학년부', '오하늘(부장)', '• 3학년', ''],
  ['부 서', '담 당', '업 무', '정보공시'],
  ['국어교육부', '이나래(부장)', '• 국어', ''], ['사회 교육부', '정마루(부장)', '• 사회', ''], ['예체능교육부', '강바다(부장)', '• 예체능', '']
];
const b = C.parseDuty(rows);
const heads = Object.fromEntries(b.map((d) => [d.name, d.head]));
assert.strictEqual(heads['교무기획부'], '김가람'); assert.strictEqual(heads['교육연구부'], '이나래'); assert.strictEqual(heads['기숙사부'], '최라온');
assert.strictEqual(heads['안전·인성인권부'], '정마루'); assert.strictEqual(heads['사회교육부'], '정마루');
assert.ok(!b.some((d) => d.people.some((p) => /정보T|부장단/.test(p.name))), '정보T·부장단은 사람이 아니에요');
assert.ok(b.find((d) => d.name === '교육연구부').people.some((p) => p.name === '문두리'));
assert.strictEqual(b.length, 16);
assert.strictEqual(b.official.length, 12);
assert.deepStrictEqual(b.official.slice(9).map((d) => [d.name, d.head]), [['1학년부', '임새봄'], ['2학년부', '한소리'], ['3학년부', '오하늘']]);
const o = C.dutyOfficial(b);
const on = o.list.map((d) => d.name);
assert.deepStrictEqual(on, ['교무기획부', '교육연구부', '교육과정운영부', '진로진학부', '인성·인권부', '창의적체험활동부', 'AI에듀테크부', '교육평가부', '학생복지부', '1학년부', '2학년부', '3학년부']);
assert.ok(o.list.every((d) => d.head), '공식 부서 12개 모두 부서장');
assert.deepStrictEqual(o.list.find((d) => d.name === '인성·인권부').alias, ['안전·인성인권부']);
assert.deepStrictEqual(o.list.find((d) => d.name === 'AI에듀테크부').alias, ['에듀테크부']);
assert.deepStrictEqual(o.dropped.sort(), ['국어교육부', '기숙사부', '미래교육부', '사회교육부', '예체능교육부'].sort());
// 3) 행정실 표(부서 칸 없음, 이름 글자 사이 띄어쓰기)
const c = C.parseDuty([['행정실 업무분장'], ['직위 및 직급', '성 명', '담 당 업 무', '비고'], ['행정실장(5급대우)', '나 다 라', '• 행정 총괄', ''], ['주무관', '마바사', '• 회계', ''], ['주무관', '아 자 차', '• 시설', '']]);
assert.deepStrictEqual(c.map((d) => [d.name, d.head, d.people.length]), [['행정실', '나다라', 3]]);
// 4) 두 파일 합치기: 본표 결과 + 행정실 표 결과
const both = C.dutyOfficial(Object.assign(b.concat(c), { official: b.official }));
assert.ok(both.list.some((d) => d.name === '행정실' && d.head === '나다라'));
assert.strictEqual(both.list.length, 13);
console.log('duty: 모든 점검 통과');
// 부서 이름 규칙: 한글·영문·숫자만, 기본 부서 두 개는 그대로
assert.strictEqual(C.cleanDept(' 교무 기획부 '), '교무기획부');
assert.strictEqual(C.cleanDept('안전‧인성인권부'), '안전인성인권부');
assert.strictEqual(C.cleanDept('행정실(인건비)'), '행정실(인건비)');
assert.strictEqual(C.cleanDept('A·I 에듀테크부'), 'AI에듀테크부');
console.log('cleanDept: 통과');
// 비슷한 부서 이름
[['창의체험활동부', '창의적체험활동부', 'same'], ['1학년', '1학년부', 'same'], ['1학년', '2학년부', ''], ['AI에듀테크부', '에듀테크부', 'same'], ['인성·인권부', '안전인성인권부', 'maybe'],
  ['국어교육부', '수학교육부', ''], ['교육연구부', '교육과정운영부', ''], ['학생복지부', '학생생활복지부', ''], ['과학기가정보과', '과학기술정보과', '']].forEach(([a, b, w]) => assert.strictEqual(C.likeDept(a, b), w, a + ' ' + b));
console.log('likeDept: 통과');
