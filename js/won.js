/* 요약 숫자 표시: 3,806,716,000 → '38억 672만', 8,037,000 → '803만 7천', 5,000 → '5천'
   (2026-12-12 사용자: 현황·합계·카드·휴대폰 요약에만. 표 줄 금액·입력 칸·산출식·인쇄·에듀파인 파일은 원 단위 그대로)
   예산은 천 원 단위라 만 원 아래는 'N천'으로, 천 원 단위가 아니면 원 단위 숫자를 그대로 붙여요. */
(function () {
  function eok(n) {
    n = Math.round(+n || 0); const neg = n < 0; let a = Math.abs(n);
    const e = Math.floor(a / 1e8); a -= e * 1e8; const m = Math.floor(a / 1e4); const r = a - m * 1e4;
    const p = [];
    if (e) p.push(e.toLocaleString('ko-KR') + '억');
    if (m) p.push(m.toLocaleString('ko-KR') + '만');
    if (r) p.push(r % 1000 === 0 ? r / 1000 + '천' : r.toLocaleString('ko-KR'));
    return (neg ? '−' : '') + (p.length ? p.join(' ') : '0');
  }
  /** '38억 672만 원' (천 원 단위가 아닌 끝자리는 '803만 1,234원') */
  const w = (n) => { const s = eok(n); return /\d$/.test(s) && Math.abs(Math.round(+n || 0)) % 1000 ? s + '원' : s + ' 원'; };
  const full = (n) => Math.round(+n || 0).toLocaleString('ko-KR') + '원';
  /** 마우스를 올리면 원 단위 전체 금액이 보이는 칸 */
  const h = (n, unit) => '<span class="won" title="' + full(n) + '">' + (unit ? w(n) : eok(n)) + '</span>';
  window.Won = { eok, w, h, full };
})();
