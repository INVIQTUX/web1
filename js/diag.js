/* 화면이 멈췄을 때 이유를 쉬운 말로 보여 줘요(오래된 브라우저·막힌 연결·스크립트 오류).
 * 아주 오래된 브라우저에서도 돌도록 옛날 문법(ES5)만 써요. 화면이 정상으로 뜨면 window.__appOk = true */
(function () {
  var errs = [];
  var ua = navigator.userAgent || '';
  var m = ua.match(/(Edg|Chrome|Firefox|Whale)\/(\d+)/);
  var br = /Trident|MSIE/.test(ua) ? '인터넷 익스플로러(IE 모드)' : m ? ({ Edg: '엣지', Chrome: '크롬', Firefox: '파이어폭스', Whale: '웨일' }[m[1]] + ' ' + m[2]) : ua.slice(0, 60);
  function bar(main) {
    var b = document.getElementById('diag-bar');
    if (!b) {
      b = document.createElement('div'); b.id = 'diag-bar';
      b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;background:#fff4e5;color:#222;border:2px solid #f59e0b;border-radius:12px;padding:12px 16px;font:14px/1.5 sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)';
      (document.body || document.documentElement).appendChild(b);
    }
    var t = '<b>' + main + '</b><br><span style="font-size:12.5px;color:#555">브라우저: ' + br + (errs.length ? ' · 오류: ' + errs.slice(-3).join(' / ').replace(/</g, '&lt;').slice(0, 300) : '') + '</span>' +
      '<br><span style="font-size:12.5px">이 글을 사진 찍어 행정실에 보내 주세요. <a href="#" onclick="location.reload(true);return false">다시 불러오기</a> · <a href="#" onclick="document.getElementById(\'diag-bar\').remove();return false">닫기</a></span>';
    b.innerHTML = t;
  }
  window.diagShow = bar;
  window.addEventListener('error', function (e) {
    var s = e && (e.message || (e.target && (e.target.src || e.target.href)));
    if (!s) return; errs.push(String(s).slice(0, 140));
    if (window.__appOk) return; // 화면이 이미 잘 떴으면 작은 오류는 넘어가요
  }, true);
  window.addEventListener('unhandledrejection', function (e) { var r = e && e.reason; errs.push(String((r && (r.code || r.message)) || r).slice(0, 140)); });
  var old = /Trident|MSIE/.test(ua) || (m && m[1] !== 'Firefox' && +m[2] < 80);
  if (old) { setTimeout(function () { bar('이 브라우저는 너무 오래돼서 화면이 작동하지 않아요. 크롬이나 엣지 최신 버전으로 열어 주세요.'); }, 300); return; }
  setTimeout(function () {
    if (!window.__appOk) bar('화면을 다 불러오지 못했어요. 학교 보안 프로그램이 일부 파일을 막았을 수 있어요.');
  }, 12000);
})();
