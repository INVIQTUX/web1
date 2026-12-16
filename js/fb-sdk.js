/* 파이어베이스 SDK 불러오기: 사이트 안에 같이 올린 파일(vendor/firebase)을 먼저 쓰고,
 * 그게 안 되면 구글 서버(gstatic)에서 받아요. 학교 PC 보안 장비가 gstatic을 막아도 로그인되게 하려는 것.
 * 세 파일은 꼭 같은 곳에서 함께 불러야 해요(섞이면 앱이 두 개로 갈라져요). */
(function () {
  var me = document.currentScript && document.currentScript.src;
  var LOCAL = new URL('../vendor/firebase/13.4.0/', me || location.href).href;
  var CDN = 'https://www.gstatic.com/firebasejs/13.4.0/';
  var three = function (b) { return Promise.all([import(b + 'firebase-app.js'), import(b + 'firebase-auth.js'), import(b + 'firebase-firestore.js')]); };
  var p = null;
  /** [app, auth, firestore] 모듈 */
  window.loadFirebase = function () {
    if (!p) p = three(LOCAL).catch(function (e) { console.warn('사이트 안 SDK 실패, gstatic으로', e); return three(CDN); });
    return p;
  };
})();
