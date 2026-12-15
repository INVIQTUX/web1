/* 이 브라우저가 쓰는 '우리 학교' 정보
 *  - 기본은 data/school-honam.js(호남중) 그대로예요. 호남중은 아무것도 달라지지 않아요.
 *  - 다른 학교가 처음 설정(학교 고르기)을 마치면 그 학교 정보가 localStorage SITE.b('budget-school')에 저장되고,
 *    이 파일이 window.SCHOOL_DEFAULT를 그 학교 정보로 바꿔 끼워요. 그래서 편성 도우미·온라인 요구서가
 *    모두 그 학교 이름·학급수·교육청 금액으로 열려요(코드 곳곳을 고치지 않아도 돼요).
 *  - 실명·이메일은 여기에 넣지 않아요(이 브라우저에만 저장, 저장소에는 없음). */
(function () {
  'use strict';
  const KEY = SITE.b('budget-school');
  const STANDALONE_KEY = SITE.b('budget-standalone');
  const HOME = SITE.b('budget-home-backup');
  const HOME_KEYS = [SITE.k('budget-v1'), SITE.k('req-demo-v1'), SITE.k('req-fb')];
  let standalone = false; let saved = null;
  try {
    standalone = localStorage.getItem(STANDALONE_KEY) === '1' || /[#&]cfg=/.test(location.hash);
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (e) { /* 무시 */ }
  window.BUDGET_STANDALONE = window.BUDGET_STANDALONE || standalone;
  const HONAM = window.SCHOOL_DEFAULT;
  if (standalone && saved && saved.name) {
    window.SCHOOL_DEFAULT = saved;
    const fix = () => { if (/호남[중고]/.test(document.title)) document.title = document.title.replace(/호남[중고](등학교|학교)?/, saved.shortName || saved.name); };
    fix(); document.addEventListener('DOMContentLoaded', fix);
  }

  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const shortOf = (n) => norm(n).replace(/등학교$/, '').replace(/학교$/, '');
  /** 교육청 현황표의 한 학교 → 도우미가 쓰는 학교 정보 */
  function fromList(x, extra) {
    const L = window.SCHOOL_LIST || {}; const dm = L.depts || {};
    const e = extra || {};
    return {
      name: e.name || x.name + '학교', shortName: x.name, corp: e.corp || '', region: x.region,
      office: e.office || '전북특별자치도' + x.region + '교육지원청', kind: L.kind || '사립 중학교',
      classes: x.classes, students: x.students, area: x.area,
      staff: +e.staff || 0, committee: +e.committee || 0, committeeQuota: +e.committeeQuota || 0, committeeBasis: 'quota',
      wage: x.wage, safety: x.safety, utility: x.utility,
      allocs: (x.allocs || []).map(([n, a]) => ({ name: n, amount: a, dept: dm[n] || '' })),
      ref2027: x.ref2027, depts: e.depts || null, from: 'list', setAt: new Date().toISOString()
    };
  }
  /** 목록에 없는 학교(직접 입력) */
  function blank(extra) {
    const e = extra || {};
    return {
      name: e.name || '', shortName: shortOf(e.name), corp: e.corp || '', region: '', office: e.office || '', kind: e.kind || '사립 중학교',
      classes: 0, students: 0, area: 0, staff: +e.staff || 0, committee: +e.committee || 0, committeeQuota: +e.committeeQuota || 0, committeeBasis: 'quota',
      wage: 0, safety: 0, utility: 0, allocs: [], depts: e.depts || null, from: 'manual', setAt: new Date().toISOString()
    };
  }
  function find(q) {
    const L = (window.SCHOOL_LIST && window.SCHOOL_LIST.schools) || []; const k = shortOf(q);
    if (!k) return [];
    return L.filter((x) => x.name.includes(k) || k.includes(x.name) || x.region.includes(k));
  }
  window.SchoolProfile = {
    KEY, STANDALONE_KEY, HONAM, saved, standalone,
    fromList, blank, find, shortOf,
    /** 고른 학교로 이 브라우저를 '우리 학교'로 바꿔요. 편성 작업(honam-budget-v1)은 학교가 바뀌면 새로 시작해요 */
    apply(profile, resetWork) {
      // 원래 학교(호남중) 작업은 지우지 않고 옆에 보관해 뒀다가 '원래 학교로 돌아가기'에서 되살려요
      if (!saved && !localStorage.getItem(HOME)) { const o = {}; HOME_KEYS.forEach((k) => { const v = localStorage.getItem(k); if (v != null) o[k] = v; }); localStorage.setItem(HOME, JSON.stringify(o)); }
      localStorage.setItem(KEY, JSON.stringify(profile));
      localStorage.setItem(STANDALONE_KEY, '1');
      if (resetWork) { localStorage.removeItem(SITE.k('budget-v1')); localStorage.removeItem(SITE.k('req-demo-v1')); }
    },
    /** 다른 학교 설정을 지우고 원래 학교(호남중) 화면과 작업으로 돌아가요 */
    clear() {
      [KEY, STANDALONE_KEY, SITE.k('budget-v1'), SITE.k('req-demo-v1')].forEach((k) => localStorage.removeItem(k));
      try { const o = JSON.parse(localStorage.getItem(HOME) || '{}'); Object.entries(o).forEach(([k, v]) => localStorage.setItem(k, v)); } catch (e) { /* 무시 */ }
      localStorage.removeItem(HOME);
    },
    hasHome() { try { return !!localStorage.getItem(HOME); } catch (e) { return false; } }
  };
})();
