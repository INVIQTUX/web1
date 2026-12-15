/* 온라인 예산요구서용 구글 파이어베이스 웹 설정 (파이어베이스 콘솔 > 프로젝트 설정 > 내 앱).
 * 이 값은 원래 웹페이지에 공개되도록 만들어진 값이에요(비밀번호가 아님).
 * 누가 무엇을 읽고 쓸 수 있는지는 Firestore 보안 규칙과 로그인 허용 명단이 막아요.
 * 이 값이 있으면 선생님들은 https://inviqtux.github.io/web1/r 주소만 열고 로그인하면 돼요. */
/* 다른 학교가 이 사이트를 '우리 학교'로 쓸 때(처음 화면의 '다른 학교라면'), 또는 다른 학교 선생님용 주소(#cfg=…)로
 * 들어왔을 때는 이 학교(호남중)의 연결 정보를 쓰지 않아요. 그 학교는 관리 > 연결 설정에서 자기 파이어베이스를 연결해요. */
window.BUDGET_STANDALONE = (function () { try { return localStorage.getItem(SITE.b('budget-standalone')) === '1' || /[#&]cfg=/.test(location.hash); } catch (e) { return false; } })();
if (!window.BUDGET_STANDALONE) window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAXwGjPA47n-2tfiAruzLtUTymghCm1geo',
  authDomain: 'budget-req-2027-e6099.firebaseapp.com',
  projectId: 'budget-req-2027-e6099',
  messagingSenderId: '136420349043'
};
