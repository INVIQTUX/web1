/* 편성 도우미 첫 화면 로그인 + 예산요구서 탭 안의 온라인 요구서
 *  - 파이어베이스가 연결돼 있으면 한 번 로그인해야 편성 화면이 열려요.
 *    같은 사이트라 로그인이 요구서(request.html)와 함께 쓰여서, 다시 로그인하지 않아요.
 *  - 행정실(관리자)은 편성 도우미로, 선생님은 자기 부서 요구서로 바로 가요.
 *  - 예산요구서 탭에는 온라인 요구서를 그대로 넣어 보여 줘요(request.html?embed=1). */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const CFG_KEY = SITE.k('req-fb');
  const OWNER_KEY = SITE.k('req-owner');
  const MODE_KEY = SITE.k('req-mode');
  const html = document.documentElement;
  const emu = params.get('emu');
  const keep = (url) => (emu ? url + (url.includes('?') ? '&' : '?') + 'emu=' + encodeURIComponent(emu) : url);

  function config() {
    if (params.get('demo')) return null;
    if (window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey) return window.FIREBASE_CONFIG;
    try { const c = JSON.parse(localStorage.getItem(CFG_KEY)); if (c && c.apiKey) return c; } catch (e) { /* 무시 */ }
    return null;
  }

  /* ================= 로그인 ================= */
  const cfg = config();
  let store = null; let poll = null;
  const part = (which) => { ['wait', 'login', 'denied'].forEach((k) => ($('#gate-' + k).hidden = k !== which)); };
  const msg = (t) => ($('#gate-msg').textContent = t || '');
  function lock() { html.classList.add('gated'); $('#acct').hidden = true; }
  function open(u) {
    html.classList.remove('gated');
    $('#acct').hidden = false; $('#acct-email').textContent = u.email;
    if (window.ReqEmbed && $('#tab-requests').classList.contains('active')) window.ReqEmbed.show();
    else setTimeout(preload, 1200); // 안 읽은 대화 수를 메뉴에 보여 주려고 요구서를 미리 불러 둬요
  }
  function preload() { if (mode() === 'online' && !frame.src) load(); }

  async function startGate() {
    if (!cfg || !window.ReqStore) { html.classList.remove('gated'); setTimeout(preload, 1200); return; }
    lock(); part('wait');
    const slow = setTimeout(() => { $('#gate-wait-msg').textContent = '인터넷이 느리거나 끊겼어요…'; $('#gate-offline').hidden = false; }, 9000);
    store = window.ReqStore.createFirebase(cfg, emu ? { emulator: { auth: emu.split(',')[0], firestore: emu.split(',')[1] } } : null);
    try { await store.init(); } catch (e) {
      clearTimeout(slow); part(null); $('#gate-offline').hidden = false;
      msg('로그인 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요. (' + String((e && (e.code || e.message)) || e).slice(0, 120) + ')'); if (window.diagShow) window.diagShow('로그인 준비 파일을 불러오지 못했어요.'); return;
    }
    try { if (await store.completeLink()) msg(''); } catch (e) { msg('로그인 링크가 만료됐거나 잘못됐어요. 다시 받아 주세요.'); }
    store.onAuth(async (u) => {
      clearTimeout(slow); $('#gate-offline').hidden = true; clearInterval(poll);
      if (!u) { lock(); part('login'); return; }
      part('wait'); $('#gate-wait-msg').textContent = '등록된 계정인지 확인 중…';
      let allow = null;
      try {
        allow = await store.getAllow(u.email);
        if (!allow && localStorage.getItem(OWNER_KEY) === u.email) { allow = { name: u.name || '', depts: [], admin: true }; await store.setAllow(u.email, allow); }
      } catch (e) { allow = null; }
      if (allow && allow.admin) { part(null); msg(''); open(u); return; }
      if (allow) { $('#gate-wait-msg').textContent = '부서 요구서로 가는 중…'; location.replace(keep('request.html')); return; }
      lock(); part('denied');
      $('#gate-denied-email').textContent = u.email;
      store.requestAccess(u.name || '').then(() => ($('#gate-denied-msg').textContent = '행정실에 승인 요청을 보냈어요. 승인되면 이 화면이 저절로 바뀌어요.'), () => ($('#gate-denied-msg').textContent = '행정실에 이 이메일을 알려 주세요.'));
      poll = setInterval(async () => { try { if (await store.getAllow(u.email)) { clearInterval(poll); location.reload(); } } catch (e) { /* 무시 */ } }, 15000);
    });
  }

  $('#gate-google').onclick = () => (msg('구글 창에서 계정이 안 눌리면 그 창을 닫고 아래 \'로그인 링크 받기\'로 들어와 주세요.'), store ? store.signInGoogle() : Promise.reject({ code: 'not-ready' })).catch((e) => msg(/not-ready/.test(e.code || '') ? '아직 준비 중이에요. 잠시 뒤 다시 눌러 주세요.' : /network-request-failed|internal-error|timeout/i.test(e.code || '') ? '구글 로그인 서버에 연결하지 못했어요(학교 보안 장비가 막은 것 같아요). 아래 "로그인 링크 받기"로 메일 링크를 받아 들어와 주세요.' : /popup|cancel/i.test(e.code || '') ? '로그인 창이 닫혔어요. 다시 눌러 주세요.' : /unauthorized|disallowed|admin|policy|access/i.test((e.code || '') + (e.message || '')) ? '학교 계정에서 외부 로그인을 막아 두었어요. 아래 "로그인 링크 받기"를 써 주세요.' : '로그인하지 못했어요: ' + (e.code || e.message)));
  $('#gate-link').onsubmit = (e) => {
    e.preventDefault(); const em = $('#gate-email').value.trim().toLowerCase();
    store.sendLink(em).then(() => msg(em + ' 로 로그인 링크를 보냈어요. 메일의 링크를 이 컴퓨터에서 눌러 주세요. 안 보이면 스팸함도 확인해 주세요.'), (er) => msg('링크를 보내지 못했어요: ' + (er.code || er.message)));
  };
  $('#gate-other').onclick = () => store.signOut();
  $('#gate-retry').onclick = () => location.reload();
  // 다른 학교: 이 학교 로그인 없이 '우리 학교'로 시작(자료는 그 컴퓨터에만, 온라인 요구서는 자기 파이어베이스를 연결해서)
  const so = $('#gate-standalone');
  if (so) {
    // 2026-12-11 사용자: 다른 학교 사용은 나중에 → 주소에 ?setup= 이 있을 때만 보임
    so.hidden = !!window.BUDGET_STANDALONE || !/[?&]setup=/.test(location.search);
    so.onclick = () => { if (!confirm('이 도우미를 우리 학교용으로 시작할까요?\n\n· 학교를 고르면 교육청 현황표 금액이 저절로 들어가요.\n· 자료는 이 컴퓨터(브라우저)에만 저장돼요.\n· 선생님들과 온라인으로 함께 쓰려면 나중에 관리 › 연결 설정에서 학교 파이어베이스를 연결해요.')) return; try { const o = {}; [SITE.k('budget-v1'), SITE.k('req-demo-v1'), SITE.k('req-fb')].forEach((k) => { const v = localStorage.getItem(k); if (v != null) o[k] = v; }); if (!localStorage.getItem(SITE.b('budget-home-backup'))) localStorage.setItem(SITE.b('budget-home-backup'), JSON.stringify(o)); localStorage.setItem(SITE.b('budget-standalone'), '1'); localStorage.removeItem(SITE.k('req-fb')); } catch (e) { /* 무시 */ } location.reload(); };
  }
  $('#gate-local').onclick = () => { html.classList.remove('gated'); setMode('offline'); };
  $('#acct-out').onclick = () => { if (store) store.signOut().then(() => location.reload()); };

  /* ================= 예산요구서 탭 안의 온라인 요구서 ================= */
  const frame = $('#req-frame');
  let frameYear = null;
  const mode = () => { try { return localStorage.getItem(MODE_KEY) || 'online'; } catch (e) { return 'online'; } };
  function setMode(m) {
    try { localStorage.setItem(MODE_KEY, m); } catch (e) { /* 무시 */ }
    document.querySelectorAll('[data-req-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.reqMode === m); b.setAttribute('aria-selected', b.dataset.reqMode === m); });
    $('#req-online').hidden = m !== 'online'; $('#req-offline').hidden = m === 'online';
    $('#req-switch-hint').textContent = m === 'online' ? '선생님들이 학교 구글 계정으로 들어와 함께 써요. 쓰는 즉시 여기 모여요.' : '인터넷이 안 되는 부서만 엑셀 파일로 주고받을 때 써요.';
    $('#req-newwin').hidden = m !== 'online'; ['#req-go-mid', '#req-go-admin'].forEach((q) => { const b = $(q); if (b) b.hidden = m !== 'online'; });
    const back = $('#req-back-online'); if (back) back.hidden = m === 'online';
    if (m === 'online') load();
  }
  function load() {
    if (html.classList.contains('gated')) return; // 로그인 뒤에 불러요(요구서도 같은 로그인을 써요)
    const y = +($('#year-select') && $('#year-select').value) || frameYear || 2027;
    if (frameYear === y && frame.src) { fit(); return; }
    frameYear = y;
    const q = new URLSearchParams({ embed: '1', y: String(y) });
    if (window.APP_VERSION) q.set('_v', window.APP_VERSION); // 안쪽 화면도 예전 것이 남지 않게
    if (params.get('demo')) q.set('demo', '1');
    if (emu) q.set('emu', emu);
    frame.src = 'request.html?' + q.toString();
    $('#req-newwin').href = 'request.html?' + (params.get('demo') ? 'demo=1&' : '') + 'y=' + y;
    fit();
  }
  // 화면 아래 끝까지 채우기
  function fit() {
    if ($('#req-online').hidden || !$('#tab-requests').classList.contains('active')) return;
    const top = frame.getBoundingClientRect().top + window.scrollY;
    const tabs = document.querySelector('.tabs'); const tb = tabs && getComputedStyle(tabs).position === 'fixed' && tabs.getBoundingClientRect().top > innerHeight / 2 ? tabs.offsetHeight : 0;
    if ($('#req-online').classList.contains('full')) return;
    // 요구서 내용 높이만큼 늘려서 스크롤바는 페이지 하나만(안쪽 스크롤 없음)
    frame.style.height = Math.max(520, innerHeight - top - tb - 14, contentH) + 'px';
  }
  let contentH = 0;
  window.addEventListener('resize', fit);
  document.querySelectorAll('[data-req-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.reqMode)));
  // 요구서 안에서 보내는 신호: 상세 창 열림(바깥 흐리게), 다른 탭으로 가기
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.rq) return;
    if (e.data.rq === 'modal') {
      // 부서 상세 창은 브라우저 화면 전체를 써요(요구서 칸이 위에서 잘리지 않게)
      const box = $('#req-online'); const open = !!e.data.open;
      if (open && !box.classList.contains('full')) box.style.minHeight = box.offsetHeight + 'px';
      box.classList.toggle('full', open);
      if (!open) { box.style.minHeight = ''; fit(); }
      // 요구서 화면이 보일 때만 바깥을 흐리게 해요(다른 탭으로 옮겨 가면 풀고, 돌아오면 다시)
      window.__rqModal = open; const onReq = !!document.querySelector('#tab-requests.active');
      document.body.classList.toggle('rq-blur', open && onReq);
      document.body.classList.toggle('modal-open', open && onReq);
    }
    if (e.data.rq === 'unread') {
      const t = document.querySelector('#tabs [data-tab="requests"]'); if (!t) return;
      let bd = t.querySelector('.tab-badge'); if (!bd) { bd = document.createElement('em'); bd.className = 'tab-badge'; t.appendChild(bd); }
      bd.textContent = e.data.n > 99 ? '99+' : e.data.n; bd.hidden = !e.data.n; bd.title = '안 읽은 부서 대화 ' + e.data.n + '개';
    }
    if (e.data.rq === 'height') { const h = Math.ceil(+e.data.h || 0); if (Math.abs(h - contentH) > 2) { contentH = h; fit(); } }
    if (e.data.rq === 'tab') { const b = document.querySelector('#tabs [data-tab="' + e.data.tab + '"]'); if (b) b.click(); else if (window.BudgetApp) window.BudgetApp.showTab(e.data.tab); }
  });
  window.ReqEmbed = {
    setMode,
    show(year) {
      if (year && frameYear && +year !== frameYear) frameYear = null;
      setMode(mode());
      requestAnimationFrame(fit);
    }
  };
  if ($('#tab-requests').classList.contains('active')) window.ReqEmbed.show();

  window.__appOk = true;
  startGate();
})();
