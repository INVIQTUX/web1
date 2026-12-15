/* 지금 화면의 버전: 배포할 때마다 숫자를 올려요(data/version.json과 같게).
   서버의 최신 버전과 다르면 "새 버전 있어요"를 띄워 새로고침을 권해요. */
(function () {
  var V = "214";
  var DATE = '12.15';
  window.APP_VERSION = V;
  function paint() {
    var els = document.querySelectorAll('[data-app-ver]');
    for (var i = 0; i < els.length; i++) { els[i].textContent = 'v' + V + ' · ' + DATE; els[i].title = '지금 보고 있는 버전이에요. 업데이트 후 숫자가 바뀌었는지 보세요.'; }
    try {
      fetch((window.SITE ? SITE.base : '') + 'data/version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || String(j.v) === V) return;
        // 예전 화면이 남아 있으면(브라우저·서버 캐시) 주소에 버전을 붙여 한 번 자동으로 새로 불러와요
        try {
          var KEY = SITE.k('ver-tried');
          if (sessionStorage.getItem(KEY) !== String(j.v)) {
            sessionStorage.setItem(KEY, String(j.v));
            var u = new URL(location.href); u.searchParams.set('_v', String(j.v));
            location.replace(u.toString()); return;
          }
        } catch (e2) { /* 무시 */ }
        for (var k = 0; k < els.length; k++) {
          var el = els[k]; el.textContent = 'v' + V + ' → v' + j.v + ' 새로고침'; el.classList.add('stale');
          el.title = '새 버전이 나왔어요. 누르면 새로 불러와요.';
          el.onclick = function (e) { e.preventDefault(); e.stopPropagation(); var u = new URL(location.href); u.searchParams.set('_v', String(j.v) + '-' + Date.now()); location.replace(u.toString()); };
        }
      }).catch(function () {});
    } catch (e) { /* 무시 */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint); else paint();
})();
