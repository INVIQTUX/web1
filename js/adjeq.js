/* 조정대상 계산식: 세입 · 검토·총괄 · 예산요구서가 같은 모양·같은 색·같은 순서로 그려요.
   통합교부 맞추기 + 자체 운영비 맞추기 (+ 다른 재원) = 조정대상
   숫자 부호는 '세출을 얼마나 바꿔야 하나'(+ 증액, − 감액)이고, 더하면 조정대상(세입 − 세출)이 돼요. */
(function () {
  // 요약 숫자라 '38억 672만'으로(js/won.js). 없으면 원 단위
  const fmt = (n) => (window.Won ? window.Won.eok(Math.abs(Math.round(+n || 0))) : Math.abs(Math.round(+n || 0)).toLocaleString('ko-KR'));
  const sg = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(n);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NAME = { alloc: '맞추기', own: '학교 자체 운영비 맞추기', pay: '인건비 맞추기', fee: '수익자부담 맞추기', etc: '그 밖의 재원 맞추기', rest: '그 밖의 차이' };
  /** off: 더하면 0이어도 사업끼리 안 맞는 경우(통합교부 한 곳은 모자라고 한 곳은 넘침) */
  const what = (v, off) => (!v && off ? '사업끼리 안 맞아요' : v > 0 ? '증액 필요' : v < 0 ? '감액 필요' : '딱 맞아요 ✓');
  /**
   * parts: [{k, v, sub}] — k는 alloc·own·pay·fee·etc. alloc·own은 0이어도 늘 보여요.
   * opt: { an: '통합교부', total: 조정대상(없으면 parts 합), say: 조정대상이 0일 때 쓸 문장(js/words.js), go: { alloc: 'data-…' } }
   */
  /** 한 칸만(예산요구서 교무 띠): 같은 색·같은 글자 */
  function term(p, opt) {
    opt = opt || {}; const v = Math.round(p.v);
    return '<div class="ae-t k-' + p.k + (v || p.off ? '' : ' zero') + '"><span class="ae-k"><i></i>' + esc(p.label || (p.k === 'alloc' ? String(opt.an || '통합교부').replace(/사업$/, '') + ' ' + NAME.alloc : NAME[p.k])) + '</span><b>' + sg(v) + '</b><small>' + what(v, p.off) + (p.sub ? ' · ' + esc(p.sub) : '') + '</small></div>';
  }
  function html(parts, opt) {
    opt = opt || {}; const an = String(opt.an || '통합교부').replace(/사업$/, '');
    const list = (parts || []).filter((p) => p.k === 'alloc' || p.k === 'own' || Math.round(p.v));
    const sum = list.reduce((a, p) => a + Math.round(p.v), 0);
    const total = opt.total == null ? sum : Math.round(opt.total);
    if (total !== sum) list.push({ k: 'rest', v: total - sum });
    const term = (p) => '<div class="ae-t k-' + p.k + (Math.round(p.v) || p.off ? '' : ' zero') + '"' + ((opt.go || {})[p.k] ? ' ' + opt.go[p.k] + ' role="button" tabindex="0"' : '') + '>' +
      '<span class="ae-k"><i></i>' + esc(p.k === 'alloc' ? an + ' ' + NAME.alloc : NAME[p.k]) + '</span><b>' + sg(p.v) + '</b>' +
      '<small>' + what(Math.round(p.v), p.off) + (p.sub ? ' · ' + esc(p.sub) : '') + '</small></div>';
    return '<div class="adj-eq' + (opt.cls ? ' ' + opt.cls : '') + '" role="group" aria-label="조정대상 계산식">' + list.map(term).join('<i class="ae-op">+</i>') +
      '<i class="ae-op">=</i><div class="ae-t k-total' + (total ? '' : ' zero') + '"><span class="ae-k"><i></i>조정대상</span><b>' + sg(total) + '</b><small>' +
      (total < 0 ? '세출 ' + fmt(total) + ' 감액 필요' : total > 0 ? '세출 ' + fmt(total) + ' 증액 필요' : String(opt.say || '').replace(/<\/?b>/g, '') || '세입과 세출 합계가 같아요') + '</small></div></div>';
  }
  window.AdjEq = { html, term, sg, fmt };
})();
