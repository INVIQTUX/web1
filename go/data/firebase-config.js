/* 호남고등학교 온라인 예산요구서용 구글 파이어베이스 웹 설정 (파이어베이스 콘솔 > 프로젝트 설정 > 내 앱).
 * 호남중(budget-req-2027-e6099)과 완전히 다른 프로젝트예요. 자료가 섞이지 않아요.
 * 이 값은 원래 웹페이지에 공개되도록 만들어진 값이에요(비밀번호가 아님).
 * 누가 무엇을 읽고 쓸 수 있는지는 Firestore 보안 규칙과 로그인 허용 명단이 막아요.
 * 선생님들은 https://inviqtux.github.io/web1/go/r 주소만 열고 로그인하면 돼요. */
window.BUDGET_STANDALONE = (function () { try { return localStorage.getItem('honamgo-standalone') === '1' || /[#&]cfg=/.test(location.hash); } catch (e) { return false; } })();
if (!window.BUDGET_STANDALONE) window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDIDEo9AIbMe-sZZ2TwY9ACBkEoCGzo2ms',
  authDomain: 'honamgo-2027-budget-c2bae.firebaseapp.com',
  projectId: 'honamgo-2027-budget-c2bae',
  storageBucket: 'honamgo-2027-budget-c2bae.firebasestorage.app',
  messagingSenderId: '560189792848',
  appId: '1:560189792848:web:48b229fec7df298e306755'
};
