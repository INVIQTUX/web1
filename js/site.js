/* 학교별 설정 하나: 호남중(/web1/)과 호남고(/web1/go/)는 같은 코드를 쓰고 여기 값만 달라요.
 * 저장 이름(localStorage)은 학교마다 따로라 두 학교 자료가 섞이지 않아요. 화면보다 먼저 읽어요. */
(function () {
  var go = /\/go(\/|$)/.test(location.pathname);
  var S = go ? {
    id: 'honamgo', P: 'honamgo-', name: '호남고등학교', short: '호남고', sheet: '사립고', theme: 'dark',
    depts: ['행정실', '행정실(인건비)'],
    auto: true, // 올리자마자 저절로 채우기(통합교부 자동 연결·작년 예산 자동 넣기·부서 만들기·세입 기본운영비)
    wipe: true, // '처음부터 다시'가 서버 요구서 자료까지 지움
    // 호남중에서 'budget-…'으로 쓰던 이름들
    alias: { 'budget-school': 'honamgo-school', 'budget-standalone': 'honamgo-standalone', 'budget-home-backup': 'honamgo-home-backup', 'budget-snaps': 'honamgo-budget-snaps' }
  } : {
    id: 'honam', P: 'honam-', name: '호남중학교', short: '호남중', sheet: '사립중', theme: 'system',
    depts: ['교무기획부', '교육연구부', '학생생활복지부', '미래교육정보부', '창의체험부', '교육지원부', '1학년부', '2학년부', '3학년부', '행정실', '행정실(인건비)'],
    auto: false, // 입력 기간(12-14~12-21) 중: 서버 자료를 저절로 바꾸는 기능은 끔(사용자 결정 전까지)
    wipe: false, // '처음부터 다시'는 이 컴퓨터 자료만
    alias: {}
  };
  /** 학교별 저장 이름: k('budget-v1') → 'honam-budget-v1' / 'honamgo-budget-v1' */
  S.base = go ? '../' : ''; // 같이 쓰는 js·css·data가 있는 곳(페이지 기준)
  S.k = function (s) { return S.P + s; };
  /** 'budget-…' 이름(호남중 원래 이름)을 학교별로 */
  S.b = function (s) { return S.alias[s] || s; };
  S.theme0 = function () { try { return localStorage.getItem(S.k('theme')) || S.theme; } catch (e) { return S.theme; } };
  /** 검색칸 공통(사용자 12-22): 한글 글자를 만드는 동안은 안 거르고, 치기를 0.4초 멈추거나 Enter면 한 번만 걸러요 */
  S.quiet = function (el, fn, ms) {
    if (!el) return; var comp = false, t = null, last = null;
    var run = function () { clearTimeout(t); if (el.value === last) return; last = el.value; fn(el.value); };
    el.addEventListener('compositionstart', function () { comp = true; clearTimeout(t); });
    el.addEventListener('compositionend', function () { comp = false; clearTimeout(t); t = setTimeout(run, ms || 400); });
    el.addEventListener('input', function (e) { if (comp || e.isComposing) return; clearTimeout(t); if (!e.inputType || e.inputType === 'insertReplacementText') { run(); return; } t = setTimeout(run, ms || 400); }); // 목록에서 고르면 바로
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) run(); });
    el.addEventListener('change', run);
    return { now: run, reset: function () { last = el.value; } };
  };
  window.SITE = S;
})();
