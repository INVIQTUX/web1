/* 부서별 예산요구서 엑셀 — 만들기(build)와 읽기(parse)
 * 서식은 xlsx-js-style(SheetJS 기반)로 넣는다.
 * 교직원은 노란 칸(산출내역·산출식·담당·비고)만 채우고, 요구액·증감은 엑셀 수식이 계산한다.
 * 산출식 계산: "10,000원*30명*2회"처럼 *(또는 ×, x)로 이은 숫자 최대 4개를 곱한다. 숨긴 보조 열(L~S)에서 나눈다.
 */
(function (root) {
  'use strict';

  const FONT = '맑은 고딕';
  const C = {
    text: '1D1D1F', sub: '6E6E73', line: 'D1D1D6', lineStrong: '8E8E93',
    head: 'F2F2F7', input: 'FFF6D4', note: 'EEF4FF', noteText: '1F4E99',
    total: 'EAF2FF', dark: '3A3A3C', red: 'C0392B', blue: '0B57D0'
  };
  const thin = { style: 'thin', color: { rgb: C.line } };
  const box = { top: thin, bottom: thin, left: thin, right: thin };
  const st = (o) => {
    const s = { font: Object.assign({ name: FONT, sz: 10, color: { rgb: C.text } }, o.font || {}), alignment: Object.assign({ vertical: 'center', wrapText: !!o.wrap }, o.align || {}) };
    if (o.fill) s.fill = { patternType: 'solid', fgColor: { rgb: o.fill } };
    if (o.border !== false) s.border = o.border || box;
    if (o.fmt) s.numFmt = o.fmt;
    return s;
  };
  const S = {
    title: st({ font: { sz: 18, bold: true }, border: false, align: { horizontal: 'left' } }),
    label: st({ font: { bold: true, color: { rgb: C.sub } }, fill: C.head, align: { horizontal: 'center' } }),
    value: st({ font: { sz: 12, bold: true }, align: { horizontal: 'center' } }),
    due: st({ font: { bold: true, color: { rgb: C.red } }, border: false, align: { horizontal: 'left' } }),
    sign: st({ font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: C.dark, align: { horizontal: 'center' } }),
    signHead: st({ font: { bold: true, sz: 9.5 }, fill: C.head, align: { horizontal: 'center' } }),
    stamp: st({}),
    note: st({ font: { bold: true, sz: 10.5, color: { rgb: C.noteText } }, fill: C.note, border: false, wrap: true, align: { horizontal: 'left', indent: 1 } }),
    th: st({ font: { bold: true }, fill: C.head, align: { horizontal: 'center' }, border: { top: thin, left: thin, right: thin, bottom: { style: 'medium', color: { rgb: C.lineStrong } } } }),
    thInput: st({ font: { bold: true }, fill: 'FFE8A3', align: { horizontal: 'center' }, border: { top: thin, left: thin, right: thin, bottom: { style: 'medium', color: { rgb: C.lineStrong } } } }),
    cell: st({ align: { horizontal: 'left' } }),
    cellSub: st({ font: { color: { rgb: C.sub } }, align: { horizontal: 'left' } }),
    input: st({ fill: C.input, align: { horizontal: 'left' } }),
    money: st({ fmt: '#,##0', align: { horizontal: 'right' } }),
    moneyCalc: st({ fmt: '#,##0', font: { bold: true, color: { rgb: C.blue } }, align: { horizontal: 'right' } }),
    moneyDiff: st({ fmt: '#,##0;[Red]-#,##0;0', align: { horizontal: 'right' } }),
    totalLabel: st({ font: { bold: true }, fill: C.total, align: { horizontal: 'center' }, border: { top: { style: 'double', color: { rgb: C.lineStrong } }, bottom: thin, left: thin, right: thin } }),
    totalMoney: st({ font: { bold: true }, fill: C.total, fmt: '#,##0', align: { horizontal: 'right' }, border: { top: { style: 'double', color: { rgb: C.lineStrong } }, bottom: thin, left: thin, right: thin } }),
    foot: st({ font: { sz: 9.5, color: { rgb: C.sub } }, border: false, align: { horizontal: 'left' } }),
    hidden: st({ border: false, font: { color: { rgb: 'BBBBBB' } } }),
    gTitle: st({ font: { sz: 18, bold: true }, border: false }),
    gNum: st({ font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: '0071E3', align: { horizontal: 'center' }, border: false }),
    gText: st({ font: { sz: 11 }, border: false, wrap: true }),
    gStrong: st({ font: { sz: 11, bold: true }, border: false, wrap: true }),
    lHead: st({ font: { bold: true }, fill: C.head, align: { horizontal: 'center' } }),
    lCell: st({ wrap: true, align: { vertical: 'top' } })
  };

  const COLS = [
    { k: 's', h: '세부사업', w: 22 },
    { k: 'item', h: '세부항목', w: 22 },
    { k: 'cost', h: '원가통계비목', w: 14 },
    { k: 'basis', h: '산출내역', w: 28, input: true },
    { k: 'reqF', h: '산출식', w: 30, input: true },
    { k: 'req', h: '요구액', w: 14 },
    { k: 'prev', h: '전년도 예산', w: 14 },
    { k: 'diff', h: '증감', w: 13 },
    { k: 'owner', h: '담당', w: 10, input: true },
    { k: 'note', h: '비고', w: 18, input: true },
    { k: 'id', h: 'ID', w: 9 }
  ];
  const HELP_FROM = 11; // L열부터 보조 열(숨김)
  const L = (c) => { let s = ''; c++; while (c) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
  const NUM = (ref) => 'IFERROR(LOOKUP(9.9E307,--LEFT(' + ref + ',{1;2;3;4;5;6;7;8;9;10;11;12;13;14;15})),"")';

  function helperFormulas(r) {
    const E = 'E' + r;
    return [
      'SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(' + E + ',",","")," ",""),"×","*"),"x","*"),"X","*"),"＊","*")',
      'IF(ISERR(FIND("*",L' + r + ')),L' + r + ',LEFT(L' + r + ',FIND("*",L' + r + ')-1))',
      'IF(ISERR(FIND("*",L' + r + ')),"",MID(L' + r + ',FIND("*",L' + r + ')+1,999))',
      'IF(N' + r + '="","",IF(ISERR(FIND("*",N' + r + ')),N' + r + ',LEFT(N' + r + ',FIND("*",N' + r + ')-1)))',
      'IF(N' + r + '="","",IF(ISERR(FIND("*",N' + r + ')),"",MID(N' + r + ',FIND("*",N' + r + ')+1,999)))',
      'IF(P' + r + '="","",IF(ISERR(FIND("*",P' + r + ')),P' + r + ',LEFT(P' + r + ',FIND("*",P' + r + ')-1)))',
      'IF(P' + r + '="","",IF(ISERR(FIND("*",P' + r + ')),"",MID(P' + r + ',FIND("*",P' + r + ')+1,999)))',
      'R' + r
    ];
  }
  const reqFormula = (r) => 'IF(E' + r + '="","",IF(ISNUMBER(FIND("+",E' + r + ')),"취합 때 계산",IFERROR(' + NUM('M' + r) + '*IF(O' + r + '="",1,' + NUM('O' + r) + ')*IF(Q' + r + '="",1,' + NUM('Q' + r) + ')*IF(S' + r + '="",1,' + NUM('S' + r) + '),"")))';
  // 구글 시트용: 보조 열 없이 정규식으로 *로 이은 숫자를 모두 곱한다
  const googleReqFormula = (r) => 'IF(E' + r + '="","",IF(ISNUMBER(FIND("+",E' + r + ')),"취합 때 계산",IFERROR(PRODUCT(ARRAYFORMULA(VALUE(REGEXEXTRACT(SPLIT(REGEXREPLACE(REGEXREPLACE(E' + r + ',",| ",""),"[×xX＊]","*"),"*"),"[0-9.]+")))),"")))';
  const diffFormula = (r) => 'IF(ISNUMBER(F' + r + '),F' + r + '-N(G' + r + '),"")';

  function put(ws, ref, v, s, extra) {
    const c = typeof v === 'number' ? { t: 'n', v } : { t: 's', v: v == null ? '' : String(v) };
    if (s) c.s = s;
    if (extra) Object.assign(c, extra);
    ws[ref] = c;
  }

  /** 부서 한 곳의 요구서 시트 */
  function deptSheet(X, ctx, dept, rows) {
    const ws = {}; const merges = [];
    const title = ctx.school.name + ' ' + ctx.year + '학년도 본예산 예산요구서';
    // 1~2행: 제목 · 부서 · 결재
    put(ws, 'A1', title, S.title); for (let c = 1; c < 6; c++) put(ws, L(c) + '1', '', S.title);
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } });
    put(ws, 'G1', '결재', S.sign); put(ws, 'G2', '', S.sign); merges.push({ s: { r: 0, c: 6 }, e: { r: 1, c: 6 } });
    ['담당', '부서장', '행정실장'].forEach((h, i) => { put(ws, L(7 + i) + '1', h, S.signHead); put(ws, L(7 + i) + '2', '', S.stamp); });
    put(ws, 'A2', '부서', S.label); put(ws, 'B2', dept.name, S.value);
    put(ws, 'C2', '담당자', S.label); put(ws, 'D2', '', S.input);
    put(ws, 'E2', '제출 기한  ' + ctx.deadline, S.due); put(ws, 'F2', '', S.due); merges.push({ s: { r: 1, c: 4 }, e: { r: 1, c: 5 } });
    // 3행: 안내
    put(ws, 'A3', '노란 칸만 채우면 됩니다 — 산출내역 · 산출식 · 담당 · 비고.   산출식 예) 10,000원*30명*2회   →   요구액과 증감은 자동으로 계산돼요.', S.note);
    for (let c = 1; c < 10; c++) put(ws, L(c) + '3', '', S.note);
    merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 9 } });
    // 4행: 머리글
    COLS.forEach((col, c) => put(ws, L(c) + '4', col.h, col.input ? S.thInput : S.th));
    if (!ctx.google) ['정리', '1', '나머지', '2', '나머지', '3', '나머지', '4'].forEach((h, i) => put(ws, L(HELP_FROM + i) + '4', h, S.hidden));
    // 5행부터: 자료
    const blanks = ctx.blankRows;
    const all = rows.map((e) => ({ e })).concat(Array.from({ length: blanks }, () => ({ e: null })));
    all.forEach((x, i) => {
      const r = 5 + i; const e = x.e; const isNew = !e;
      const amt = e ? ctx.expReq(e) : null; const prev = e ? (+e.prev || 0) : null;
      put(ws, 'A' + r, e ? e.s : '', isNew ? S.input : S.cell);
      put(ws, 'B' + r, e ? e.item : '', isNew ? S.input : S.cell);
      put(ws, 'C' + r, e ? e.cost : '', isNew ? S.input : S.cellSub);
      put(ws, 'D' + r, e ? e.basis : '', S.input);
      put(ws, 'E' + r, e ? e.reqF : '', S.input);
      ws['F' + r] = { t: amt == null ? 's' : 'n', v: amt == null ? '' : amt, f: ctx.google ? googleReqFormula(r) : reqFormula(r), s: S.moneyCalc };
      if (e) put(ws, 'G' + r, prev, S.money); else put(ws, 'G' + r, '', S.money);
      ws['H' + r] = { t: e ? 'n' : 's', v: e ? (amt || 0) - prev : '', f: diffFormula(r), s: S.moneyDiff };
      put(ws, 'I' + r, e ? e.owner : '', S.input);
      put(ws, 'J' + r, '', S.input);
      put(ws, 'K' + r, e ? e.id : '', S.hidden);
      if (!ctx.google) helperFormulas(r).forEach((f, j) => { ws[L(HELP_FROM + j) + r] = { t: 's', v: '', f, s: S.hidden }; });
    });
    const last = 4 + all.length; const tr = last + 1;
    put(ws, 'A' + tr, '합계', S.totalLabel); ['B', 'C', 'D', 'E'].forEach((c) => put(ws, c + tr, '', S.totalLabel));
    merges.push({ s: { r: tr - 1, c: 0 }, e: { r: tr - 1, c: 4 } });
    const sumReq = rows.reduce((a, e) => a + (ctx.expReq(e) || 0), 0); const sumPrev = rows.reduce((a, e) => a + (+e.prev || 0), 0);
    ws['F' + tr] = { t: 'n', v: sumReq, f: 'SUM(F5:F' + last + ')', s: S.totalMoney };
    ws['G' + tr] = { t: 'n', v: sumPrev, f: 'SUM(G5:G' + last + ')', s: S.totalMoney };
    ws['H' + tr] = { t: 'n', v: sumReq - sumPrev, f: 'SUM(H5:H' + last + ')', s: S.totalMoney };
    put(ws, 'I' + tr, '', S.totalLabel); put(ws, 'J' + tr, '', S.totalLabel);
    put(ws, 'A' + (tr + 2), '※ 새 사업은 아래쪽 노란 빈 줄에 적어요. 세부사업·원가통계비목 이름은 "사업목록"·"원가통계비목" 시트에서 그대로 복사해 붙여 넣으세요.', S.foot);
    put(ws, 'A' + (tr + 3), '※ 회색 ID 열과 오른쪽 숨긴 열은 지우지 마세요. 취합할 때 쓰여요.', S.foot);
    ws['!ref'] = (ctx.google ? 'A1:K' : 'A1:S') + (tr + 3);
    ws['!merges'] = merges;
    ws['!autofilter'] = { ref: 'A4:J' + last };
    ws['!cols'] = COLS.map((c) => ({ wch: c.w, hidden: c.k === 'id' })).concat(Array.from({ length: 8 }, () => ({ wch: 8, hidden: true })));
    const rowsH = [{ hpt: 34 }, { hpt: 34 }, { hpt: 30 }, { hpt: 24 }];
    for (let r = 5; r <= tr; r++) rowsH.push({ hpt: 21 });
    ws['!rows'] = rowsH;
    return ws;
  }

  function guideSheet(ctx) {
    const ws = {};
    put(ws, 'B1', ctx.school.name + ' ' + ctx.year + '학년도 예산요구서 작성 안내', S.gTitle);
    put(ws, 'B2', '제출 기한  ' + ctx.deadline + '   ·   제출처  행정실', S.due);
    const steps = [
      ['내 부서 시트를 엽니다.', '아래쪽 시트 탭에서 부서 이름을 누르세요.' + (ctx.google ? ' 학교 구글 계정으로 로그인한 상태여야 해요.' : '')],
      ['맨 위 노란 칸에 담당자 이름을 적습니다.', ''],
      ['노란 칸만 채웁니다.', '산출내역(무엇을 사는지), 산출식, 담당, 비고'],
      ['산출식은 단가*수량*횟수로 적습니다.', '예) 10,000원*30명*2회   ·   쉼표와 원·명·회 같은 단위는 그대로 적어도 돼요. ×, x 도 됩니다.'],
      ['요구액과 증감은 자동으로 계산됩니다.', '파란 숫자는 직접 고치지 마세요.'],
      ['새 사업은 아래쪽 노란 빈 줄에 적습니다.', '세부사업·원가통계비목 이름은 "사업목록"·"원가통계비목" 시트에서 복사해 붙여 넣으세요.'],
      ['필요 없는 사업은 산출식을 지우면 됩니다.', '행을 지우지 말고 산출식만 비워 주세요.'],
      ctx.google ? ['따로 저장하거나 보낼 필요가 없어요.', '구글 시트는 자동으로 저장돼요. 다 썼으면 행정실에 말씀만 해 주세요. 내 부서 탭만 고칠 수 있어요.'] : ['다 쓰면 저장해서 행정실에 보냅니다.', '파일 이름은 바꿔도 괜찮아요.']
    ];
    steps.forEach(([a, b], i) => {
      const r = 4 + i * 2;
      put(ws, 'A' + r, i + 1, S.gNum); put(ws, 'B' + r, a, S.gStrong);
      if (b) put(ws, 'B' + (r + 1), b, st({ font: { sz: 10, color: { rgb: C.sub } }, border: false, wrap: true }));
    });
    const er = 4 + steps.length * 2 + 1;
    put(ws, 'B' + er, '작성 예시', S.gStrong);
    put(ws, 'B' + (er + 1), '산출내역: 학생 체험활동 버스 임차   ·   산출식: 450,000원*3대*2회   →   요구액 2,700,000', st({ fill: C.input, wrap: true }));
    ws['!ref'] = 'A1:B' + (er + 1);
    ws['!cols'] = [{ wch: 5 }, { wch: 100 }];
    const rh = []; for (let r = 0; r <= er + 1; r++) rh.push({ hpt: r === 0 ? 34 : 22 });
    ws['!rows'] = rh;
    return ws;
  }

  function listSheet(X, head, rows, widths) {
    const ws = {};
    head.forEach((h, c) => put(ws, L(c) + '1', h, S.lHead));
    rows.forEach((row, i) => row.forEach((v, c) => put(ws, L(c) + (i + 2), v == null ? '' : v, S.lCell)));
    ws['!ref'] = 'A1:' + L(head.length - 1) + (rows.length + 1);
    ws['!cols'] = widths.map((w) => ({ wch: w }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    ws['!rows'] = [{ hpt: 24 }];
    return ws;
  }

  const sheetName = (n) => String(n || '미지정').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || '미지정';

  function permSheet(ctx) {
    const ws = {};
    put(ws, 'A1', '부서', S.lHead); put(ws, 'B1', '편집할 선생님 이메일 (여러 명은 쉼표로)', S.lHead); put(ws, 'C1', '메모', S.lHead);
    ctx.depts.forEach((d, i) => { put(ws, 'A' + (i + 2), d.name, S.cell); put(ws, 'B' + (i + 2), '', S.input); put(ws, 'C' + (i + 2), '', S.cell); });
    const n = ctx.depts.length + 3;
    put(ws, 'A' + n, '※ 학교 계정 이메일(예: 아이디@ai.jbedu.kr)을 적고, 메뉴 "예산요구서 → 부서 탭 잠그기·공유하기"를 누르면 각 부서 탭은 그 선생님만 고칠 수 있어요.', S.foot);
    ws['!ref'] = 'A1:C' + n;
    ws['!cols'] = [{ wch: 16 }, { wch: 60 }, { wch: 24 }];
    ws['!rows'] = [{ hpt: 24 }];
    return ws;
  }

  const APPS_SCRIPT = [
    '/** 호남중 예산요구서 — 부서 탭 잠그기·공유하기',
    ' *  "권한 목록" 탭에 적은 선생님만 자기 부서 탭을 고칠 수 있게 하고, 그 선생님들에게만 파일을 공유합니다. */',
    'function onOpen() {',
    "  SpreadsheetApp.getUi().createMenu('예산요구서').addItem('부서 탭 잠그기·공유하기', 'lockDeptSheets').addToUi();",
    '}',
    '',
    'function lockDeptSheets() {',
    '  const ss = SpreadsheetApp.getActive();',
    '  const me = Session.getEffectiveUser().getEmail();',
    "  const list = ss.getSheetByName('권한 목록');",
    "  if (!list) throw new Error('권한 목록 탭이 없어요.');",
    '  const rows = list.getRange(2, 1, Math.max(list.getLastRow() - 1, 1), 2).getValues();',
    '  const everyone = new Set();',
    '  const lock = (sh, editors, memo) => {',
    '    sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach((p) => p.remove());',
    '    const p = sh.protect().setDescription(memo);',
    '    if (p.canDomainEdit()) p.setDomainEdit(false);',
    '    const others = p.getEditors().map((u) => u.getEmail()).filter((e) => e && e !== me);',
    '    if (others.length) p.removeEditors(others);',
    '    if (editors.length) p.addEditors(editors);',
    '  };',
    '  let n = 0;',
    '  rows.forEach(([dept, emails]) => {',
    '    const sh = ss.getSheetByName(String(dept).trim());',
    "    const people = String(emails).split(/[,;\s]+/).map((e) => e.trim()).filter((e) => e.includes('@'));",
    '    if (!sh || !people.length) return;',
    "    lock(sh, people, dept + ' 선생님만 편집');",
    '    people.forEach((e) => everyone.add(e));',
    '    n++;',
    '  });',
    "  ['작성 안내', '사업목록', '원가통계비목', '권한 목록'].forEach((name) => { const sh = ss.getSheetByName(name); if (sh) lock(sh, [], '행정실만 편집'); });",
    '  if (everyone.size) ss.addEditors(Array.from(everyone));',
    "  SpreadsheetApp.getUi().alert(n + '개 부서 탭을 잠그고, 선생님 ' + everyone.size + '명에게만 파일을 공유했어요.');",
    '}'
  ].join('\n');

  /** ctx: { X, school, year, deadline, depts:[{name, head}], rowsByDept:{name:[expense]}, subIndex, cost, expReq, blankRows } */
  function build(ctx) {
    const X = ctx.X; const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, guideSheet(ctx), '작성 안내');
    ctx.depts.forEach((d) => X.utils.book_append_sheet(wb, deptSheet(X, ctx, d, ctx.rowsByDept[d.name] || []), sheetName(d.name)));
    X.utils.book_append_sheet(wb, listSheet(X, ['정책사업', '단위사업', '세부사업', '사업 해설', '세부항목 예시'], ctx.subIndex.map((x) => [x.p, x.u, x.s, x.desc, x.items]), [18, 20, 24, 60, 40]), '사업목록');
    X.utils.book_append_sheet(wb, listSheet(X, ['목', '원가통계비목', '코드'], ctx.cost.map((c) => [c.mok, c.name, c.code]), [18, 24, 12]), '원가통계비목');
    if (ctx.google) X.utils.book_append_sheet(wb, permSheet(ctx), '권한 목록');
    return wb;
  }

  /** 돌려받은 요구서 읽기. 새 서식과 예전 서식(ID가 첫 열) 모두 읽는다.
   *  반환: [{ sheet, dept, id, fields:{s,item,cost,basis,reqF,owner,prev} }] */
  function parse(X, wb) {
    const out = [];
    wb.SheetNames.forEach((sn) => {
      if (['작성 안내', '안내', '사업목록', '원가통계비목', '권한 목록'].includes(sn)) return;
      const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: true });
      let hi = -1;
      for (let i = 0; i < Math.min(rows.length, 8); i++) { const r = rows[i].map((v) => String(v).trim()); if (r.includes('세부사업') && r.some((v) => /산출식$/.test(v))) { hi = i; break; } }
      if (hi < 0) return;
      const h = rows[hi].map((v) => String(v).trim());
      const col = (re) => h.findIndex((v) => re.test(v));
      const ix = { id: col(/^ID/), s: col(/^세부사업$/), item: col(/^세부항목$/), cost: col(/^원가통계비목$/), basis: col(/^산출내역$/), reqF: col(/산출식$/), owner: col(/^담당$/), prev: col(/^전년도/) };
      let dept = sn === '미지정' ? '' : sn; let owner = '';
      for (let i = 0; i < hi; i++) {
        const r = rows[i].map((v) => String(v).trim());
        const di = r.indexOf('부서'); if (di >= 0 && r[di + 1]) dept = r[di + 1];
        const oi = r.indexOf('담당자'); if (oi >= 0 && r[oi + 1]) owner = r[oi + 1];
      }
      for (let i = hi + 1; i < rows.length; i++) {
        const r = rows[i];
        const first = String(r[0] || '').trim();
        if (first === '합계' || first.startsWith('※')) break;
        const g = (k) => (ix[k] >= 0 ? (typeof r[ix[k]] === 'string' ? r[ix[k]].trim() : r[ix[k]]) : '');
        const id = String(g('id') || '');
        // 시트 맨 위 담당자는 새로 적은 줄에만 채운다(기존 줄의 담당을 덮어쓰지 않음)
        const fields = { s: String(g('s') || ''), item: String(g('item') || ''), cost: String(g('cost') || ''), basis: String(g('basis') || ''), reqF: String(g('reqF') || ''), owner: String(g('owner') || (id ? '' : owner) || ''), prev: +g('prev') || 0 };
        if (!id && !fields.s && !fields.reqF && !fields.item && !fields.basis) continue;
        out.push({ sheet: sn, dept, id, fields, writer: owner });
      }
    });
    return out;
  }

  root.ReqForm = { build, parse, APPS_SCRIPT };
})(typeof window !== 'undefined' ? window : globalThis);
