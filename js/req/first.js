/* 처음 요구액: 부서가 확정한 순간의 줄 전체를 부서 상태 문서(status/{부서})에 한 벌 남기고(first),
 * 행정실이 마감한 순간도 한 벌 남겨요(last). 조정 결과 문서·엑셀은 처음 요구액과 지금 줄을 견줘요.
 * 요구서 줄(rows)은 건드리지 않아요. 브라우저와 Node 시험에서 함께 써요. */
(function (root) {
  'use strict';
  const S = (v) => String(v == null ? '' : v);
  /** 줄 여러 개를 한 벌로. o = { amt, formula, off(합계에서 빼는 줄인지), by, at, src } */
  function pack(rows, o) {
    const list = rows.filter((r) => !r.deleted).map((r) => { const x = { i: r.id, d: S(r.dept), s: S(r.s), m: S(r.item), c: S(r.cost), b: S(r.basis), f: o.formula(r), a: o.amt(r) }; if (o.off && o.off(r)) x.x = 1; return x; });
    return { at: o.at || new Date().toISOString(), by: S(o.by), src: S(o.src), n: list.length, sum: list.reduce((a, x) => a + (x.x ? 0 : x.a), 0), rows: JSON.stringify(list) };
  }
  function unpack(p) { if (!p || typeof p.rows !== 'string') return null; try { const l = JSON.parse(p.rows); return Array.isArray(l) ? l : null; } catch (e) { return null; } }
  const has = (x) => !!unpack(x && x.first);

  /** 변경 이력을 거꾸로 따라가 그 시각의 줄로. rows: 지금 줄(지운 줄 포함), logs: 이력, when: ISO 시각 */
  function rewind(rows, logs, when) {
    const t = +new Date(when); const m = new Map(rows.map((r) => [r.id, Object.assign({}, r)]));
    logs.filter((x) => +new Date(x.at) > t).sort((a, b) => +new Date(b.at) - +new Date(a.at)).forEach((x) => (x.rows || []).forEach((q) => {
      const r = m.get(q.id); if (!r) return;
      (q.ch || []).forEach((c) => {
        // 이력의 글은 80자까지만 남아요: 잘린 글이면 지금 글을 그대로 둬요
        if (typeof c.b === 'string' && c.b.length >= 80) return;
        r[c.k] = c.b;
      });
    }));
    return [...m.values()];
  }

  /** 처음 요구액과 지금 줄을 견줘요.
   * o = { rows(지금 줄, 지운 줄 포함), status, depts:[id], amt, formula, off }
   * → { depts:{부서id: 시각}, miss:[처음 요구액이 없는 부서 id], ch:[달라진 줄] } */
  function compare(o) {
    const st = o.status || {}; const first = new Map(); const at = {};
    Object.keys(st).filter((d) => has(st[d])).sort((a, b) => S(st[a].first.at).localeCompare(S(st[b].first.at)))
      .forEach((d) => { at[d] = st[d].first.at; unpack(st[d].first).forEach((x) => { if (!first.has(x.i)) first.set(x.i, x); }); });
    const ch = []; const cur = new Map(o.rows.map((r) => [r.id, r])); const live = o.rows.filter((r) => !r.deleted);
    const note = (r) => S(r && r.adjNote);
    live.forEach((r) => {
      if (o.off && o.off(r)) return; const a1 = o.amt(r); const x = first.get(r.id);
      const base = { id: r.id, dept: r.dept, s: S(r.s), item: S(r.item), cost: S(r.cost), a1, note: note(r) };
      if (x) { if (x.a !== a1 || x.d !== r.dept) ch.push(Object.assign(base, { kind: x.a !== a1 ? 'edit' : 'move', dept0: x.d, f0: x.f, a0: x.a })); }
      else if (at[r.dept]) { if (a1) ch.push(Object.assign(base, { kind: 'new', dept0: r.dept, f0: '', a0: 0 })); }
      else if (r.adjBy && r.adjFrom != null && +r.adjFrom !== a1) ch.push(Object.assign(base, { kind: 'edit', dept0: r.dept, f0: '', a0: +r.adjFrom || 0 })); // 예전 방식으로 남은 처음 금액
    });
    first.forEach((x, id) => { const r = cur.get(id); if ((r && !r.deleted) || x.x || !x.a) return; ch.push({ id, kind: 'del', dept: x.d, dept0: x.d, s: x.s, item: x.m, cost: x.c, f0: x.f, a0: x.a, a1: 0, note: note(r) }); });
    const withRows = new Set(live.filter((r) => !(o.off && o.off(r))).map((r) => r.dept));
    return { depts: at, miss: (o.depts || []).filter((d) => withRows.has(d) && !at[d]), ch };
  }
  const api = { pack, unpack, has, rewind, compare };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReqFirst = api;
})(typeof window !== 'undefined' ? window : globalThis);
