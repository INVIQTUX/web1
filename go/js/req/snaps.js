/* 복원점: 요구서 줄·부서 상태·설정과 편성 도우미 작업을 통째로 이 컴퓨터(브라우저)에 저장해 두는 곳.
 * 파이어베이스 자료 구조는 바꾸지 않아요. 다른 컴퓨터로 옮길 때는 파일로 내려받아요. */
(function () {
  const DB = 'honamgo-budget-snaps'; const ST = 'snaps'; const KEEP_AUTO = 40;
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { const s = q.result.createObjectStore(ST, { keyPath: 'id' }); s.createIndex('year', 'year'); };
      q.onsuccess = () => res(q.result); q.onerror = () => { dbp = null; rej(q.error); };
    });
    return dbp;
  }
  const tx = (mode, fn) => open().then((db) => new Promise((res, rej) => {
    const t = db.transaction(ST, mode); const s = t.objectStore(ST); let out;
    Promise.resolve(fn(s, (v) => (out = v))).catch(rej);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  /** 그 학년도 복원점(가벼운 목록: 자료 빼고), 최근 것 먼저 */
  async function list(year) {
    const all = await tx('readonly', (s, set) => req(s.index('year').getAll(+year)).then(set));
    return (all || []).map((x) => ({ id: x.id, year: x.year, name: x.name, kind: x.kind, at: x.at, by: x.by, dept: x.dept || '', n: x.n, total: x.total, hasLocal: !!x.local })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }
  const get = (id) => tx('readonly', (s, set) => req(s.get(id)).then(set));
  const del = (id) => tx('readwrite', (s) => req(s.delete(id)));
  async function put(snap) {
    const o = Object.assign({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), kind: 'named' }, snap);
    o.year = +o.year;
    await tx('readwrite', (s) => req(s.put(o)));
    // 저절로 만든 복원점(확정·되돌리기 직전)은 최근 것만 남겨요. 이름 붙여 저장한 것은 지우지 않아요
    const auto = (await list(o.year)).filter((x) => x.kind !== 'named');
    for (const x of auto.slice(KEEP_AUTO)) await del(x.id);
    return o;
  }
  window.Snaps = { list, get, put, del, ok: typeof indexedDB !== 'undefined' };
})();
