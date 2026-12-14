/* 고르는 칸(세부사업·비목·통합교부)을 "치면 걸러지는" 칸으로: 누르면 목록이 뜨고, 글자를 치면 그 글자가 든 것만 남아요.
   원래 select는 그대로 두고 값만 바꾼 뒤 change를 보내므로, 화면 쪽 저장 코드는 손대지 않아요. */
(function () {
  var SEL = 'select[data-k="s"],select[data-k="cost"],select[data-k="alloc"],select[data-combo]';
  var cur = null;
  var css = '.cb-pop{position:fixed;z-index:9999;display:flex;flex-direction:column;font:inherit}'
    + '.cb-pop.up{flex-direction:column-reverse}'
    + '.cb-pop input{box-sizing:border-box;width:100%;padding:0 12px;border:1.5px solid var(--blue,#0071e3);border-radius:10px;background:var(--card,#fff);color:var(--text,#1d1d1f);font:inherit;font-size:14px;outline:none}'
    + '.cb-list{margin:4px 0;max-height:280px;overflow:auto;background:var(--card,#fff);color:var(--text,#1d1d1f);border:1px solid var(--line-2,rgba(0,0,0,.14));border-radius:12px;box-shadow:var(--shadow-lg,0 20px 60px rgba(0,0,0,.18));padding:4px;font-size:13.5px}'
    + '.cb-g{padding:6px 10px 2px;font-size:11.5px;color:var(--text-3,#86868b)}'
    + '.cb-o{padding:6px 10px;border-radius:8px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.cb-o.off{color:var(--text-3,#86868b);cursor:not-allowed}.cb-o.off .cb-why{color:#d70015}.cb-o.off.on{background:var(--fill,#f2f2f7);color:var(--text-3,#86868b)}.cb-o.off.on .cb-why{color:#d70015}'
    + '.cb-o.on{background:var(--blue,#0071e3);color:#fff}.cb-o.sel{font-weight:600}.cb-o mark{background:none;color:inherit;text-decoration:underline;font-weight:700}'
    + '.cb-none{padding:10px;color:var(--text-3,#86868b)}'
    + '.cb-g.fav{color:var(--text,#1d1d1f);font-weight:700}.cb-o .cb-h{display:block;font-size:11.5px;color:var(--text-3,#86868b);white-space:normal;line-height:1.35;margin-top:1px}.cb-o.on .cb-h{color:rgba(255,255,255,.85)}.cb-o.fav{white-space:normal}'
    + '.cb-help{margin:0 0 4px;padding:8px 12px;background:var(--card,#fff);color:var(--text-2,#424245);border:1px solid var(--line-2,rgba(0,0,0,.14));border-radius:10px;font-size:12.5px;line-height:1.45;box-shadow:var(--shadow-lg,0 20px 60px rgba(0,0,0,.18))}.cb-help[hidden]{display:none}.cb-help b{color:var(--text,#1d1d1f)}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var norm = function (s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); };

  function close(refocus) {
    if (!cur) return; var c = cur; cur = null;
    c.pop.remove(); document.removeEventListener('mousedown', outside, true); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', onResize);
    if (refocus && c.sel.isConnected) { try { c.sel.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }
  }
  function outside(e) { if (cur && !cur.pop.contains(e.target)) close(false); }
  function onScroll(e) { if (cur && !cur.pop.contains(e.target)) close(false); }
  function onResize() { close(false); }

  function open(sel, seed) {
    close(false);
    sel.dispatchEvent(new Event('focusin', { bubbles: true })); // 목록을 누를 때 채우는 칸이면 지금 채워요
    var items = [];
    for (var i = 0; i < sel.children.length; i++) {
      var ch = sel.children[i];
      if (ch.tagName === 'OPTGROUP') { for (var j = 0; j < ch.children.length; j++) items.push({ o: ch.children[j], g: ch.label, fav: !!ch.dataset.fav }); } else if (ch.tagName === 'OPTION') items.push({ o: ch, g: '' });
    }
    var r = sel.getBoundingClientRect();
    var pop = document.createElement('div'); pop.className = 'cb-pop';
    var w = Math.max(r.width, 280); var left = Math.min(r.left, window.innerWidth - w - 8);
    pop.style.left = Math.max(4, left) + 'px'; pop.style.width = w + 'px';
    var up = window.innerHeight - r.bottom < 360 && r.top > 360;
    if (up) { pop.classList.add('up'); pop.style.bottom = (window.innerHeight - r.bottom) + 'px'; } else pop.style.top = r.top + 'px';
    var selOpt = sel.options[sel.selectedIndex];
    pop.innerHTML = '<input type="text" autocomplete="off" spellcheck="false" style="height:' + Math.max(r.height, 30) + 'px" placeholder="' + esc(selOpt ? selOpt.textContent : '') + ' — 글자를 치면 찾아요"><div class="cb-list"></div><div class="cb-help" hidden></div>';
    document.body.appendChild(pop);
    var inp = pop.firstChild; var list = pop.children[1]; var help = pop.lastChild;
    cur = { sel: sel, pop: pop, items: items, shown: [], at: -1 };
    function draw() {
      var q = norm(inp.value); var html = ''; var g0 = null; var shown = [];
      items.forEach(function (it) {
        var t = it.o.textContent; if (q && norm(t).indexOf(q) < 0) return;
        if (it.g && it.g !== g0) html += '<div class="cb-g' + (it.fav ? ' fav' : '') + '">' + esc(it.g) + '</div>'; g0 = it.g;
        var h = it.o.dataset.help || ''; // 즐겨찾기 비목은 쉬운 설명을 이름 아래 늘 보여 줘요(휴대폰은 마우스를 올릴 수 없으니까)
        var why = it.o.disabled ? (it.o.dataset.why || '고를 수 없어요') : ''; // 막힌 항목은 회색으로, 이유를 이름 아래에
        html += '<div class="cb-o' + (it.o.selected ? ' sel' : '') + (why ? ' off' : '') + (it.fav && h ? ' fav' : '') + '" data-i="' + shown.length + '" title="' + esc(why ? t + ' — ' + why : h ? t + ' — ' + h : t) + '">' + esc(t) + (why ? '<span class="cb-h cb-why">' + esc(why) + '</span>' : it.fav && h ? '<span class="cb-h">' + esc(h) + '</span>' : '') + '</div>'; shown.push(it);
      });
      list.innerHTML = html || '<div class="cb-none">찾는 이름이 없어요</div>';
      // 빈 칸이면 바로 위 줄 담당자에 먼저 놓여요
      cur.shown = shown; var pref = !q && !cur.sel.value && cur.sel.dataset.pref; var at = q ? 0 : shown.findIndex(function (it) { return pref ? it.o.value === pref : it.o.selected; }); mark(shown.length ? Math.max(at, 0) : -1);
    }
    function mark(i) {
      cur.at = i; var els = list.querySelectorAll('.cb-o');
      for (var k = 0; k < els.length; k++) els[k].classList.toggle('on', k === i);
      if (els[i]) els[i].scrollIntoView({ block: 'nearest' });
      showHelp(i);
    }
    // 고른 줄(마우스를 올린 줄)의 도움말을 목록 아래에 보여 줘요
    function showHelp(i) { var it = cur && cur.shown[i]; var h = it && it.o.dataset.help; help.hidden = !h; if (h) help.innerHTML = '<b>' + esc(it.o.textContent) + '</b> · ' + esc(h); }
    function pick(i) {
      var it = cur.shown[i]; if (!it || it.o.disabled) return; var s = cur.sel; var changed = !it.o.selected;
      close(true);
      if (!changed) return;
      var tr = s.closest('tr[data-id]'); var id = tr && tr.dataset.id; var k = s.dataset.k;
      it.o.selected = true; s.dispatchEvent(new Event('change', { bubbles: true }));
      // 값이 바뀌어 줄이 다시 그려지면 같은 칸으로 돌아가요(Tab으로 이어서 넘어가게)
      setTimeout(function () { if (s.isConnected || !id || !k || (document.activeElement && document.activeElement !== document.body)) return; var n = document.querySelector('tr[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"] select[data-k="' + k + '"]'); if (n) { try { n.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } } }, 60);
    }
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); if (cur.shown.length) mark((cur.at + 1) % cur.shown.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (cur.shown.length) mark((cur.at - 1 + cur.shown.length) % cur.shown.length); }
      else if (e.key === 'Enter') { e.preventDefault(); if (cur.at >= 0) pick(cur.at); else close(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === 'Tab') { if (inp.value && cur.at >= 0) pick(cur.at); else close(true); } // 원래 칸으로 돌아간 뒤 Tab이 다음 칸으로 넘어가요
    });
    list.addEventListener('mousedown', function (e) { e.preventDefault(); var o = e.target.closest('.cb-o'); if (o) pick(+o.dataset.i); });
    list.addEventListener('mousemove', function (e) { var o = e.target.closest('.cb-o'); if (o && +o.dataset.i !== cur.at) { cur.at = +o.dataset.i; var els = list.querySelectorAll('.cb-o'); for (var k = 0; k < els.length; k++) els[k].classList.toggle('on', k === cur.at); showHelp(cur.at); } });
    if (seed) inp.value = seed;
    draw(); inp.focus({ preventScroll: true });
    setTimeout(function () { if (cur && cur.pop === pop) { document.addEventListener('mousedown', outside, true); window.addEventListener('scroll', onScroll, true); window.addEventListener('resize', onResize); } }, 0);
  }

  var target = function (e) { var t = e.target; return t && t.matches && t.matches(SEL) && !t.disabled ? t : null; };
  document.addEventListener('mousedown', function (e) {
    var s = target(e); if (!s || e.button !== 0) return;
    e.preventDefault(); open(s, '');
  }, true);
  document.addEventListener('keydown', function (e) {
    var s = target(e); if (!s || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.keyCode === 229 || e.key === 'Process') { open(s, ''); return; } // 한글 입력: 치던 글자가 찾기 칸으로 이어져요
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'F4') { e.preventDefault(); e.stopPropagation(); open(s, ''); return; }
    if (e.key && e.key.length === 1) { e.preventDefault(); e.stopPropagation(); open(s, e.key); }
  }, true);
})();
