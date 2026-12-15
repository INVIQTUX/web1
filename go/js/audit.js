/* 숫자 대조 점검(읽기 전용): 서버에 저장된 요구서 줄로 합계를 따로 다시 셈해서,
 * 화면들이 쓰는 값(설정에 올려 둔 합계·교무실 몫, 이 컴퓨터 편성 도우미에 저장된 세출 거울)과 견줘요.
 * 화면 코드(js/app.js, js/req/app.js)는 건드리지 않고 같은 규칙을 여기서 독립적으로 다시 써요.
 * 브라우저와 Node 시험에서 함께 써요: Audit.run({ cfg, rows, status, local, ownSnap }, { C: ReqCore, K: Calc }) */
(function (root) {
  'use strict';
  const REV = 'rev';
  const PAY = /교원\s*보수|직원\s*보수|대체\s*인건비/;
  const dKey = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/^\d+\.\s*/, '').replace(/[\s․·•ㆍ_]/g, '').replace(/^\[[^\]]*\]/, '');
  const rA = (r) => [r.alloc].concat(Array.isArray(r.allocX) ? r.allocX : []).filter(Boolean);

  function run(d, lib) {
    const C = lib.C; const K = lib.K; const cfg = d.cfg || {}; const out = { checks: [], nums: {} };
    const add = (ok, title, detail, lv) => out.checks.push({ ok: !!ok, lv: ok ? 'ok' : lv || 'bad', title, detail: detail || '' });
    const ru = cfg.roundUnit || 1000;
    const amt = (r) => C.amount(r, ru);
    const depts = cfg.depts || [];
    const dn = (id) => { const x = depts.find((q) => q.id === id); return x ? x.name : id; };
    const dset = new Set(cfg.defer || []);
    const fee = new Map((cfg.fee || []).map((x) => { const i = x.lastIndexOf('::'); return [x.slice(0, i), x.slice(i + 2)]; }));
    const deferred = (r) => r.dept !== REV && !rA(r).length && dset.has(dKey(r.s) + '|' + dKey(r.item));
    const feeOf = (r) => (r.dept === REV ? '' : fee.get(dKey(r.s) + '|' + dKey(r.item)) || '');
    const kind = (r) => (deferred(r) ? 'defer' : rA(r).length ? 'alloc' : feeOf(r) ? 'fee' : PAY.test(r.s || '') ? 'pay' : 'own');
    const live = (d.rows || []).filter((r) => !r.deleted);
    const ex = live.filter((r) => r.dept !== REV);
    const isOffice = (id) => /^행정실/.test(dn(id) || '');

    // 1) 줄 하나하나: 칸·산출식
    const bad = ex.filter((r) => C.problems(r).length);
    add(!bad.length, '단가·수량·횟수가 빈 줄', bad.length ? bad.length + '줄은 금액이 0으로 셈돼요: ' + bad.slice(0, 8).map((r) => dn(r.dept) + ' ' + (r.item || r.s || '')).join(', ') : '모든 줄이 세 칸을 다 채웠어요', 'warn');
    const trans = live.filter((r) => { const a = amt(r); const v = K.evalFormula(C.formula(r)); const b = v == null ? 0 : K.roundUnit(v, ru); return a !== b; });
    add(!trans.length, '요구서 금액 = 편성 도우미로 넘기는 산출식 금액', trans.length ? trans.length + '줄이 달라요(단위에 숫자·천·만이 들어간 줄): ' + trans.slice(0, 8).map((r) => dn(r.dept) + ' ' + (r.item || '') + ' ' + C.formula(r)).join(', ') : live.length + '줄 모두 같아요');
    const edu = live.filter((r) => { const v = K.evalFormula(C.eduFormula(r)); return C.problems(r).length ? false : (v == null ? 0 : K.roundUnit(v, ru)) !== amt(r); });
    add(!edu.length, '요구서 금액 = 에듀파인에 붙일 산출식 금액', edu.length ? edu.length + '줄이 달라요: ' + edu.slice(0, 8).map((r) => C.eduFormula(r)).join(', ') : '모두 같아요');
    const riskU = [...new Set(live.flatMap((r) => [r.qtyU, r.cntU]).filter((u) => u && /^[\d천만]|\d/.test(u)))];
    add(!riskU.length, '단위 칸에 숫자·천·만으로 시작하는 글자', riskU.length ? '이 단위는 편성 도우미에서 금액이 부풀 수 있어요: ' + riskU.join(', ') : '없어요', 'warn');

    // 2) 겹친 줄 의심
    const sig = {}; ex.forEach((r) => { const k = [r.dept, dKey(r.s), dKey(r.item), dKey(r.basis), r.price, r.qty, r.cnt].join('|'); (sig[k] = sig[k] || []).push(r); });
    const dups = Object.values(sig).filter((v) => v.length > 1);
    add(!dups.length, '똑같은 줄이 두 번 들어간 곳', dups.length ? dups.length + '곳: ' + dups.slice(0, 8).map((v) => dn(v[0].dept) + ' ' + (v[0].item || '') + ' ' + amt(v[0]).toLocaleString('ko-KR') + '원 ×' + v.length).join(', ') : '없어요', 'warn');
    const orphanDept = ex.filter((r) => !depts.some((x) => x.id === r.dept));
    add(!orphanDept.length, '없는 부서에 달린 줄', orphanDept.length ? orphanDept.length + '줄 (합계 ' + orphanDept.reduce((a, r) => a + amt(r), 0).toLocaleString('ko-KR') + '원)' : '없어요');
    const allocNames = new Set((cfg.allocs || []).map((a) => a.n));
    const orphanAlloc = ex.filter((r) => rA(r).some((n) => !allocNames.has(n)));
    add(!orphanAlloc.length, '목록에 없는 통합교부 사업에 연결된 줄', orphanAlloc.length ? orphanAlloc.length + '줄 — 이 돈은 교무실 몫에도 통합교부에도 안 잡혀요: ' + orphanAlloc.slice(0, 6).map((r) => rA(r).join('+')).join(', ') : '없어요');

    // 3) 재원별 합계(서버 줄 기준)
    const g = { own: 0, alloc: 0, fee: 0, pay: 0, defer: 0, office: 0, gyo: 0 };
    ex.forEach((r) => { const k = kind(r); const a = amt(r); g[k] += a; if (k === 'own') g[isOffice(r.dept) ? 'office' : 'gyo'] += a; });
    const et = g.own + g.alloc + g.fee + g.pay;
    // 통합교부: 같은 줄을 나눠 쓰는 사업은 묶어서
    const pools = []; const seen = new Set();
    (cfg.allocs || []).forEach((al) => {
      if (seen.has(al.n)) return; const names = [al.n]; const rs = new Map();
      for (let i = 0; i < names.length; i++) ex.filter((r) => rA(r).includes(names[i])).forEach((r) => { rs.set(r.id, r); rA(r).forEach((n) => { if (!names.includes(n)) names.push(n); }); });
      names.forEach((n) => seen.add(n));
      const budget = names.reduce((a, n) => a + (((cfg.allocs || []).find((x) => x.n === n) || {}).a || 0), 0);
      const used = [...rs.values()].reduce((a, r) => a + amt(r), 0);
      pools.push({ names, budget, used, mix: names.some((n) => ((cfg.allocs || []).find((x) => x.n === n) || {}).m) });
    });
    const aBudget = pools.reduce((a, p) => a + p.budget, 0); const aUsed = pools.reduce((a, p) => a + p.used, 0);
    const mix = pools.filter((p) => p.mix && p.used > p.budget).reduce((a, p) => a + p.used - p.budget, 0);
    const ownRev = cfg.ownRev == null ? null : +cfg.ownRev;
    const left = ownRev == null ? null : ownRev - g.office - mix - g.gyo;
    out.nums = { et, g, aBudget, aUsed, allocTerm: aBudget - aUsed + mix, ownRev, left, pools };
    add(aUsed === g.alloc, '통합교부 줄 합계 = 사업별로 묶어 센 합계', aUsed === g.alloc ? '같아요' : '줄 합계 ' + g.alloc.toLocaleString('ko-KR') + ' / 사업별 ' + aUsed.toLocaleString('ko-KR'));

    // 4) 서버에 올려 둔 값(휴대폰·선생님 화면이 쓰는 값)과 견주기
    const sp = cfg.sumPc || null;
    if (sp) {
      add(+sp.et === et, '휴대폰 "학교 전체" 세출 = 지금 서버 줄 합계', '올려 둔 값 ' + (+sp.et).toLocaleString('ko-KR') + '원 · 지금 줄 합계 ' + et.toLocaleString('ko-KR') + '원' + (+sp.et === et ? '' : ' → 차이 ' + (et - +sp.et).toLocaleString('ko-KR') + '원. 행정실 컴퓨터의 편성 도우미가 요구서를 아직 다시 받지 않았어요'));
    } else add(false, '휴대폰 "학교 전체" 합계', '아직 올려 둔 값이 없어요', 'warn');

    // 5) 이 컴퓨터 편성 도우미(세입·검토 화면)의 세출 거울과 견주기
    const L = d.local;
    if (L && Array.isArray(L.expense) && +L.year === +d.year) {
      const iru = +((L.school || {}).roundUnit) || 1;
      add(iru === ru, '편성 도우미 "예산액 끝자리" = 요구서(1,000원 미만 올림)', iru === ru ? '같아요' : '편성 도우미는 ' + (iru === 1 ? '원 단위 그대로' : iru + '원') + ', 요구서는 ' + ru + '원 올림 → 세입 탭·검토 화면의 세출 합계가 요구서와 달라져요');
      const isDef = (e) => !!(L.fundMap && L.deferPurpose !== false && e.fund === '목적사업비');
      const eAmt = (e) => { const v = K.evalFormula(e.reqF); return v == null ? 0 : K.roundUnit(v, iru); };
      const lt = L.expense.reduce((a, e) => a + (isDef(e) ? 0 : eAmt(e)), 0);
      const by = new Map(L.expense.filter((e) => e.onlineId).map((e) => [e.onlineId, e]));
      const ids = new Set(ex.map((r) => r.id));
      const miss = ex.filter((r) => !by.has(r.id)); const gone = L.expense.filter((e) => !e.onlineId || !ids.has(e.onlineId));
      const diff = ex.filter((r) => by.has(r.id) && eAmt(by.get(r.id)) !== amt(r));
      const ik = (e) => { if (isDef(e)) return 'defer'; const f = e.fund || '일반재원'; if (f.indexOf('인건비') === 0) return 'pay'; if (f.indexOf('수익자부담') === 0) return 'fee'; if (f !== '일반재원') return 'etc'; return e.alloc ? 'alloc' : 'own'; };
      const kd = ex.filter((r) => by.has(r.id) && ik(by.get(r.id)) !== kind(r));
      const when = L.savedAt ? new Date(L.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '?';
      add(lt === et && !miss.length && !gone.length && !diff.length, '편성 도우미(이 컴퓨터) 세출 = 서버 요구서', lt === et && !miss.length && !gone.length && !diff.length ? '같아요 (' + ex.length + '줄)' : '편성 도우미 ' + lt.toLocaleString('ko-KR') + '원 · 요구서 ' + et.toLocaleString('ko-KR') + '원 (마지막 저장 ' + when + '). 금액 다른 줄 ' + diff.length + ', 편성 도우미에 없는 줄 ' + miss.length + ', 요구서에서 없어진 줄 ' + gone.length + '. 편성 도우미에서 예산요구서 탭을 열면 다시 받아요');
      add(!kd.length, '재원 구분이 두 화면에서 같은지', kd.length ? kd.length + '줄이 달라요(요구서 → 편성 도우미): ' + kd.slice(0, 8).map((r) => (r.item || '') + ' ' + kind(r) + '→' + ik(by.get(r.id))).join(', ') + '. 이름을 바꾸거나 통합교부에 연결한 줄은 편성 도우미 재원이 그대로 남아요' : '같아요');
      out.nums.localEt = lt;
    } else add(false, '편성 도우미(이 컴퓨터) 세출과 견주기', '이 컴퓨터에는 ' + d.year + '학년도 편성 도우미 저장값이 없어요', 'warn');

    // 6) 편성 도우미가 마지막으로 계산한 조정대상(이 컴퓨터)과 지금 서버 줄로 다시 셈한 값
    const o = d.ownSnap;
    if (o && +o.y === +d.year && L) {
      const revNonAuto = (L.revenue || []).filter((r) => r.src !== 'fund').reduce((a, r) => { const v = K.evalFormula(r.formula); return a + (v == null ? 0 : K.roundUnit(v, +((L.school || {}).roundUnit) || 1)); }, 0);
      const rt = revNonAuto + g.pay + g.fee; // 인건비·수익자부담 세입은 세출과 같은 금액으로 저절로 잡혀요
      out.nums.rt = rt; out.nums.adj = rt - et;
      add(+o.rt - +o.et === rt - et, '조정대상(세입 − 세출): 편성 도우미 마지막 계산 = 지금 서버 줄', '편성 도우미 ' + (+o.rt - +o.et).toLocaleString('ko-KR') + '원 · 지금 ' + (rt - et).toLocaleString('ko-KR') + '원 (세입 ' + rt.toLocaleString('ko-KR') + ' − 세출 ' + et.toLocaleString('ko-KR') + ')');
      add(ownRev === +o.v, '선생님 화면의 학교 자체 운영비 = 편성 도우미 계산', '선생님 화면 ' + (ownRev == null ? '없음' : ownRev.toLocaleString('ko-KR')) + ' · 편성 도우미 ' + (+o.v).toLocaleString('ko-KR'));
      const own = (o.p || []).find((q) => q.k === 'own'); const al = (o.p || []).find((q) => q.k === 'alloc');
      if (own && left != null) add(own.v === left, '"학교 자체 운영비 맞추기" 칸 = 선생님 교무 띠 "교무실 견주면"', '편성 도우미 ' + own.v.toLocaleString('ko-KR') + ' · 지금 서버 줄로 ' + left.toLocaleString('ko-KR'));
      if (al) add(al.v === out.nums.allocTerm, '"통합교부 맞추기" 칸 = 지금 서버 줄', '편성 도우미 ' + al.v.toLocaleString('ko-KR') + ' · 지금 ' + out.nums.allocTerm.toLocaleString('ko-KR'));
    }

    // 7) 부서 한도: 교감 조정 화면은 학교 자체 운영비 줄만, 부서 화면·휴대폰은 모든 줄로 견줘요
    const st = d.status || {}; const lim = Object.keys(st).filter((k) => st[k] && st[k].limit != null && st[k].limit !== '');
    const mism = lim.map((id) => { const rs = ex.filter((r) => r.dept === id); const all = rs.reduce((a, r) => a + (kind(r) === 'defer' ? 0 : amt(r)), 0); const own = rs.filter((r) => kind(r) === 'own').reduce((a, r) => a + amt(r), 0); return { id, all, own, l: +st[id].limit }; }).filter((x) => x.all !== x.own);
    add(!mism.length, '부서 한도: 교감 화면과 부서 화면이 같은 금액으로 견주는지', lim.length ? (mism.length ? mism.map((x) => dn(x.id) + ' 한도 ' + x.l.toLocaleString('ko-KR') + ' — 교감 화면 ' + x.own.toLocaleString('ko-KR') + ' / 부서 화면 ' + x.all.toLocaleString('ko-KR')).join(', ') : '같아요') : '아직 정한 한도가 없어요(정하면 통합교부·수익자부담 줄이 있는 부서는 두 화면 숫자가 달라져요)', lim.length ? 'bad' : 'warn');
    return out;
  }
  const api = { run, dKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Audit = api;
})(typeof window !== 'undefined' ? window : globalThis);
