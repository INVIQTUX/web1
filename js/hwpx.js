/* 첨부문서(HTML)를 한글 파일(.hwpx)로 만든다. 서버 없이 브라우저에서 바로 만든다.
   - 줄 나눔은 한글 '글자' 단위(breakNonLatinWord="KEEP_WORD"; 한글 화면에서 KEEP_WORD가 '글자', BREAK_WORD가 '어절'로 보임)
   - ○ 항목은 한글 글머리표, 가. 나. 항목은 한글 문단 번호로 넣어 줄이 넘어가도 내어쓰기가 맞는다
   - 표는 내용 길이로 칸 너비를 정해 날짜·금액 칸이 줄바꿈되지 않게 하고, 셀 안 여백을 넉넉히 둔다 */
(function (root) {
  'use strict';
  const PAGE_W = 59528, PAGE_H = 84189, MARGIN_LR = 5669, MARGIN_TB = 4252;
  const TEXT_W = PAGE_W - MARGIN_LR * 2; // 48190
  const CELL_PAD_LR = 567, CELL_PAD_TB = 283; // 셀 안 여백 2mm / 1mm

  const F = { dotum: 0, batang: 1, head: 2, myeongjo: 3, malgun: 4 }; // 기본 머리 정보의 글꼴 순서
  const xe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- 머리 정보(header.xml): 글자·문단·테두리 모양 ---------- */
  function charPr(id, o) {
    const f = o.font, all = (v) => 'hangul="' + v + '" latin="' + v + '" hanja="' + v + '" japanese="' + v + '" other="' + v + '" symbol="' + v + '" user="' + v + '"';
    return '<hh:charPr id="' + id + '" height="' + o.size + '" textColor="' + (o.color || '#000000') + '" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2">' +
      '<hh:fontRef ' + all(f) + '/><hh:ratio ' + all(100) + '/><hh:spacing ' + all(o.spacing || 0) + '/><hh:relSz ' + all(100) + '/><hh:offset ' + all(0) + '/>' +
      (o.bold ? '<hh:bold/>' : '') + '<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>';
  }
  function paraPr(id, o) {
    const m = (k) => o[k] || 0;
    const margin = (x) => '<hh:margin><hc:intent value="' + m('intent') * x + '" unit="HWPUNIT"/><hc:left value="' + m('left') * x + '" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/><hc:prev value="' + m('prev') * x + '" unit="HWPUNIT"/><hc:next value="' + m('next') * x + '" unit="HWPUNIT"/></hh:margin><hh:lineSpacing type="PERCENT" value="' + (o.line || 160) + '" unit="HWPUNIT"/>';
    const heading = o.bullet ? '<hh:heading type="BULLET" idRef="' + o.bullet + '" level="0"/>' : o.number ? '<hh:heading type="NUMBER" idRef="1" level="' + o.number + '"/>' : '<hh:heading type="NONE" idRef="0" level="0"/>';
    return '<hh:paraPr id="' + id + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0" textDir="LTR">' +
      '<hh:align horizontal="' + (o.align || 'JUSTIFY') + '" vertical="BASELINE"/>' + heading +
      '<hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="' + (o.keepNext ? 1 : 0) + '" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/>' +
      '<hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hp:switch><hp:case hp:required-namespace="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar">' + margin(1) + '</hp:case><hp:default>' + margin(2) + '</hp:default></hp:switch>' +
      '<hh:border borderFillIDRef="2" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>';
  }
  function borderFill(id, o) {
    const b = (side) => '<hh:' + side + 'Border type="' + (o.line ? 'SOLID' : 'NONE') + '" width="' + (o.width || '0.12 mm') + '" color="' + (o.color || '#000000') + '"/>';
    return '<hh:borderFill id="' + id + '" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
      b('left') + b('right') + b('top') + b('bottom') + '<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>' +
      (o.fill ? '<hc:fillBrush><hc:winBrush faceColor="' + o.fill + '" hatchColor="#999999" alpha="0"/></hc:fillBrush>' : '') + '</hh:borderFill>';
  }

  // 기본 머리 정보 다음 번호부터 문서용 모양을 붙인다(글자 0~6, 문단 0~19, 테두리 1~2는 한글 기본값).
  const CH = { title: [7, { font: F.head, size: 1800 }], h2: [8, { font: F.head, size: 1350 }], body: [9, { font: F.myeongjo, size: 1200 }], bodyB: [10, { font: F.myeongjo, size: 1200, bold: true }],
    cell: [11, { font: F.malgun, size: 1000 }], cellB: [12, { font: F.malgun, size: 1000, bold: true }],
    bandNum: [13, { font: F.head, size: 1300, color: '#FFFFFF' }], band: [14, { font: F.head, size: 1350 }] };
  const PA = { title: [20, { align: 'CENTER', next: 600, line: 150 }], h2: [21, { prev: 700, next: 200, keepNext: true }], body: [22, {}], right: [23, { align: 'RIGHT' }],
    bullet: [24, { bullet: 2, left: 600 }], note: [25, { bullet: 3, left: 600 }], square: [33, { bullet: 1, prev: 300, keepNext: true }], dash: [34, { bullet: 4, left: 1600 }],
    band: [35, { prev: 900, next: 300, line: 100, keepNext: true }], num2: [26, { number: 1, left: 600 }], table: [27, { next: 400, line: 100 }],
    cellL: [28, { align: 'LEFT', line: 130 }], cellC: [29, { align: 'CENTER', line: 130 }], cellR: [30, { align: 'RIGHT', line: 130 }], footer: [31, { align: 'CENTER' }], center: [32, { align: 'CENTER' }] };
  const BF = { grid: [3, { line: true }], head: [4, { line: true, fill: '#E9EDF3' }], none: [5, {}],
    bandNum: [6, { line: true, color: '#1F3864', width: '0.4 mm', fill: '#1F3864' }], band: [7, { line: true, color: '#1F3864', width: '0.4 mm', fill: '#F3F6FB' }] };
  const id = (t, k) => t[k][0];
  // 한글은 id 값이 아니라 목록 순서로 모양을 찾으므로 번호가 빈틈없이 이어지는지 확인
  [[CH, 7], [PA, 20], [BF, 3]].forEach(([t, base]) => Object.values(t).map((x) => x[0]).sort((a, b) => a - b).forEach((v, i) => { if (v !== base + i) throw new Error('hwpx 모양 번호가 비었습니다: ' + v); }));

  function buildHeader() {
    let h = root.HWPX_HEADER_BASE;
    const put = (list, base, items, fn) => {
      h = h.replace('{{' + list + '}}', String(base + Object.keys(items).length)).replace('{{+' + list + '}}', Object.values(items).sort((x, y) => x[0] - y[0]).map(([i, o]) => fn(i, o)).join(''));
    };
    put('borderFills', 2, BF, borderFill);
    put('charProperties', 7, CH, charPr);
    put('paraProperties', 20, PA, paraPr);
    return h;
  }

  /* ---------- 본문(section0.xml) ---------- */
  let pid = 0;
  const nextId = () => String(1000000 + (++pid));
  const runs = (segs) => segs.map((s) => '<hp:run charPrIDRef="' + s.ch + '">' + (s.text ? '<hp:t>' + xe(s.text) + '</hp:t>' : '<hp:t/>') + '</hp:run>').join('');
  const para = (pa, segs, prefix) => '<hp:p id="' + nextId() + '" paraPrIDRef="' + pa + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' + (prefix || '') + (segs.length ? runs(segs) : '<hp:run charPrIDRef="' + id(CH, 'body') + '"><hp:t/></hp:run>') + '</hp:p>';

  function secPr() {
    return '<hp:run charPrIDRef="' + id(CH, 'body') + '"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">' +
      '<hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>' +
      '<hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>' +
      '<hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/>' +
      '<hp:pagePr landscape="WIDELY" width="' + PAGE_W + '" height="' + PAGE_H + '" gutterType="LEFT_ONLY"><hp:margin header="2835" footer="2835" gutter="0" left="' + MARGIN_LR + '" right="' + MARGIN_LR + '" top="' + MARGIN_TB + '" bottom="' + MARGIN_TB + '"/></hp:pagePr>' +
      '<hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr>' +
      '<hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr>' +
      ['BOTH', 'EVEN', 'ODD'].map((t) => '<hp:pageBorderFill type="' + t + '" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>').join('') +
      '</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>' +
      // 쪽 번호 "- 1 -"
      '<hp:ctrl><hp:footer id="1" applyPageType="BOTH"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="BOTTOM" linkListIDRef="0" linkListNextIDRef="0" textWidth="' + TEXT_W + '" textHeight="2835" hasTextRef="0" hasNumRef="0">' +
      '<hp:p id="' + nextId() + '" paraPrIDRef="' + id(PA, 'footer') + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="' + id(CH, 'cell') + '"><hp:t>- </hp:t></hp:run><hp:run charPrIDRef="' + id(CH, 'cell') + '"><hp:ctrl><hp:autoNum num="1" numType="PAGE"><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar="" supscript="0"/></hp:autoNum></hp:ctrl></hp:run><hp:run charPrIDRef="' + id(CH, 'cell') + '"><hp:t> -</hp:t></hp:run></hp:p>' +
      '</hp:subList></hp:footer></hp:ctrl></hp:run>';
  }

  // 글자 너비(10pt 기준 HWPUNIT): 한글·한자·전각 = 1em, 그 밖 = 0.6em
  function textWidth(s, size) {
    let w = 0;
    for (const ch of String(s)) { const c = ch.codePointAt(0); w += (c >= 0x1100 && c !== 0x00B7 && c !== 0x2027) ? 1 : (ch === ' ' ? 0.35 : 0.6); }
    return w * size;
  }
  // 칸 너비: 짧은 칸(번호·날짜·금액)은 내용 전체가 한 줄에 들어가게 주고, 남은 폭을 긴 칸끼리 나눈다
  function colWidths(rows) {
    const n = Math.max.apply(null, rows.map((r) => r.cells.length));
    const need = [];
    for (let i = 0; i < n; i++) {
      let mx = 0;
      rows.forEach((r) => { const c = r.cells[i]; if (c) mx = Math.max(mx, textWidth(c.text, 1000)); });
      need.push(Math.max(2600, Math.ceil(mx + CELL_PAD_LR * 2 + 500)));
    }
    const total = need.reduce((a, b) => a + b, 0);
    if (total <= TEXT_W) { // 남는 폭은 필요한 만큼 비례로
      const w = need.map((x) => Math.floor(x * TEXT_W / total));
      w[w.length - 1] += TEXT_W - w.reduce((a, b) => a + b, 0);
      return w;
    }
    const order = need.map((x, i) => i).sort((a, b) => need[a] - need[b]);
    const w = new Array(n); let left = TEXT_W, k = n;
    for (const i of order) { const cap = Math.floor(left / k); w[i] = Math.min(need[i], cap); left -= w[i]; k--; }
    w[order[n - 1]] += left;
    return w;
  }

  function table(rows) {
    const widths = colWidths(rows), n = widths.length;
    const rowH = (r) => Math.max.apply(null, r.cells.map((c, i) => Math.max(1, Math.ceil(textWidth(c.text, 1000) / Math.max(1000, widths[i] - CELL_PAD_LR * 2))))) * 1300 + CELL_PAD_TB * 2 + 300;
    const heights = rows.map(rowH);
    // 본문 칸이 모두 짧으면(□, 순번 등) 가운데 정렬
    const shortCol = widths.map((w, i) => rows.filter((r) => !r.head).every((r) => !r.cells[i] || textWidth(r.cells[i].text, 1) <= 3));
    const tr = rows.map((r, ri) => '<hp:tr>' + r.cells.slice(0, n).concat(new Array(Math.max(0, n - r.cells.length)).fill({ text: '' })).map((c, ci) => {
      const pa = r.head ? 'cellC' : c.align === 'right' ? 'cellR' : c.align === 'center' || shortCol[ci] ? 'cellC' : 'cellL';
      const ch = r.head || r.foot || c.bold ? 'cellB' : 'cell';
      return '<hp:tc name="" header="' + (r.head ? 1 : 0) + '" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="' + id(BF, r.head ? 'head' : 'grid') + '">' +
        '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
        para(id(PA, pa), c.segs && c.segs.length ? c.segs.map((s) => ({ ch: id(CH, s.bold || ch === 'cellB' ? 'cellB' : 'cell'), text: s.text })) : [{ ch: id(CH, ch), text: '' }]) +
        '</hp:subList><hp:cellAddr colAddr="' + ci + '" rowAddr="' + ri + '"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="' + widths[ci] + '" height="' + heights[ri] + '"/>' +
        '<hp:cellMargin left="' + CELL_PAD_LR + '" right="' + CELL_PAD_LR + '" top="' + CELL_PAD_TB + '" bottom="' + CELL_PAD_TB + '"/></hp:tc>';
    }).join('') + '</hp:tr>').join('');
    const H = heights.reduce((a, b) => a + b, 0);
    const tbl = '<hp:tbl id="' + nextId() + '" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="' + rows.length + '" colCnt="' + n + '" cellSpacing="0" borderFillIDRef="' + id(BF, 'grid') + '" noAdjust="0">' +
      '<hp:sz width="' + TEXT_W + '" widthRelTo="ABSOLUTE" height="' + H + '" heightRelTo="ABSOLUTE" protect="0"/>' +
      '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
      '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="' + CELL_PAD_LR + '" right="' + CELL_PAD_LR + '" top="' + CELL_PAD_TB + '" bottom="' + CELL_PAD_TB + '"/>' + tr + '</hp:tbl>';
    return '<hp:p id="' + nextId() + '" paraPrIDRef="' + id(PA, 'table') + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="' + id(CH, 'cell') + '">' + tbl + '</hp:run><hp:run charPrIDRef="' + id(CH, 'cell') + '"><hp:t/></hp:run></hp:p>';
  }

  // 장 띠: [Ⅰ][근거 및 적용 범위] 두 칸 표
  function bandTable(num, text) {
    const w = [3400, TEXT_W - 3400], H = 2600;
    const cell = (i, bf, pa, ch, t) => '<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="' + id(BF, bf) + '"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
      para(id(PA, pa), [{ ch: id(CH, ch), text: t }]) + '</hp:subList><hp:cellAddr colAddr="' + i + '" rowAddr="0"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="' + w[i] + '" height="' + H + '"/><hp:cellMargin left="' + CELL_PAD_LR + '" right="' + CELL_PAD_LR + '" top="' + CELL_PAD_TB + '" bottom="' + CELL_PAD_TB + '"/></hp:tc>';
    const tbl = '<hp:tbl id="' + nextId() + '" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="1" colCnt="2" cellSpacing="0" borderFillIDRef="' + id(BF, 'band') + '" noAdjust="0">' +
      '<hp:sz width="' + TEXT_W + '" widthRelTo="ABSOLUTE" height="' + H + '" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
      '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="' + CELL_PAD_LR + '" right="' + CELL_PAD_LR + '" top="' + CELL_PAD_TB + '" bottom="' + CELL_PAD_TB + '"/>' +
      '<hp:tr>' + cell(0, 'bandNum', 'cellC', 'bandNum', num) + cell(1, 'band', 'cellL', 'band', text) + '</hp:tr></hp:tbl>';
    return '<hp:p id="' + nextId() + '" paraPrIDRef="' + id(PA, 'band') + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="' + id(CH, 'body') + '">' + tbl + '</hp:run><hp:run charPrIDRef="' + id(CH, 'body') + '"><hp:t/></hp:run></hp:p>';
  }

  /* ---------- HTML → 문단 목록 ---------- */
  const clean = (s) => s.replace(/[\s ]+/g, (m) => (/　/.test(m) ? m.replace(/[^　]/g, '') || '　' : ' '));
  function segsOf(node, bold) {
    const out = [];
    (function walk(n, b) {
      if (n.nodeType === 3) { if (n.nodeValue) out.push({ text: n.nodeValue, bold: b }); return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'BR') { out.push({ text: '\n', bold: b }); return; }
      const nb = b || n.tagName === 'B' || n.tagName === 'STRONG' || /font-weight:\s*bold/.test(n.getAttribute('style') || '');
      n.childNodes.forEach((c) => walk(c, nb));
    })(node, !!bold);
    // 이어 붙이기·공백 정리
    const merged = [];
    out.forEach((s) => { const t = clean(s.text); if (merged.length && merged[merged.length - 1].bold === s.bold) merged[merged.length - 1].text += t; else merged.push({ text: t, bold: s.bold }); });
    if (merged.length) { merged[0].text = merged[0].text.replace(/^ +/, ''); merged[merged.length - 1].text = merged[merged.length - 1].text.replace(/[ \n]+$/, ''); }
    return merged.filter((s) => s.text !== '');
  }
  const plain = (segs) => segs.map((s) => s.text).join('');
  function stripPrefix(segs, re) {
    const s = segs.map((x) => Object.assign({}, x));
    if (s.length) s[0].text = s[0].text.replace(re, '');
    return s.filter((x) => x.text !== '');
  }

  function bodyFrom(container) {
    const out = [];
    const bodyRuns = (segs, chN, chB) => segs.map((s) => ({ ch: id(CH, s.bold ? chB : chN), text: s.text.replace(/\n/g, ' ') }));
    const blocks = container.children.length === 1 && container.firstElementChild.tagName === 'DIV' ? container.firstElementChild.children : container.children;
    Array.from(blocks).forEach((el) => {
      const tag = el.tagName;
      if (tag === 'H1') { out.push({ pa: 'title', segs: [{ ch: id(CH, 'title'), text: el.textContent.trim() }] }); return; }
      if (tag === 'H2' && el.children.length === 2 && el.children[0].tagName === 'SPAN') { out.push({ band: [el.children[0].textContent.trim(), el.children[1].textContent.trim()] }); return; }
      if (tag === 'H2' || tag === 'H3') { out.push({ pa: 'h2', segs: [{ ch: id(CH, 'h2'), text: el.textContent.trim() }] }); return; }
      if (tag === 'TABLE') {
        const rows = [];
        el.querySelectorAll('tr').forEach((tr) => {
          const sec = tr.parentElement.tagName;
          const cells = Array.from(tr.children).map((td) => {
            const segs = segsOf(td).map((s) => ({ text: s.text.replace(/\n/g, ' '), bold: s.bold }));
            const st = td.getAttribute('style') || '';
            return { segs, text: plain(segs), align: /text-align:\s*right/.test(st) ? 'right' : /text-align:\s*center/.test(st) ? 'center' : '' };
          });
          rows.push({ cells, head: sec === 'THEAD' || Array.from(tr.children).every((c) => c.tagName === 'TH'), foot: sec === 'TFOOT' });
        });
        if (rows.length) out.push({ table: rows });
        return;
      }
      // 문단
      const st = el.getAttribute('style') || '';
      const inner = el.querySelector('[style*="text-align:right"]') || el.querySelector('[style*="text-align: right"]');
      const segs = segsOf(el);
      const text = plain(segs).trim();
      // <p><div>…</div></p>는 브라우저가 빈 <p> 두 개로 쪼개므로, <br>이 없는 빈 문단은 건너뛴다
      if (!text) { if (el.querySelector('br')) out.push({ pa: 'body', segs: [] }); return; }
      if (inner || /text-align:\s*right/.test(st)) { out.push({ pa: 'right', segs: bodyRuns(segs, 'body', 'bodyB') }); return; }
      if (/text-align:\s*center/.test(st) || el.querySelector('[style*="text-align:center"]')) { out.push({ pa: 'center', segs: bodyRuns(segs, 'body', 'bodyB') }); return; }
      if (/^[　 ]*○\s*/.test(text)) { out.push({ pa: 'bullet', segs: bodyRuns(stripPrefix(segs, /^[　 ]*○\s*/), 'body', 'bodyB') }); return; }
      if (/^[　 ]*□\s*/.test(text)) { out.push({ pa: 'square', segs: bodyRuns(stripPrefix(segs, /^[　 ]*□\s*/), 'body', 'bodyB') }); return; }
      if (/^[　 ]*-\s+/.test(text)) { out.push({ pa: 'dash', segs: bodyRuns(stripPrefix(segs, /^[　 ]*-\s+/), 'body', 'bodyB') }); return; }
      if (/^[　 ]*※\s*/.test(text)) { out.push({ pa: 'note', segs: bodyRuns(stripPrefix(segs, /^[　 ]*※\s*/), 'body', 'bodyB') }); return; }
      if (/^[가-하]\.\s/.test(text)) { out.push({ pa: 'num2', segs: bodyRuns(stripPrefix(segs, /^[가-하]\.\s+/), 'body', 'bodyB') }); return; }
      out.push({ pa: 'body', segs: bodyRuns(segs, 'body', 'bodyB') });
    });
    return out;
  }

  function buildSection(blocks) {
    pid = 0;
    let first = true, xml = '';
    const sp = secPr();
    blocks.forEach((b) => {
      if (first && (b.table || b.band)) { xml += para(id(PA, 'body'), [], sp); first = false; }
      if (b.table) { xml += table(b.table); return; }
      if (b.band) { xml += bandTable(b.band[0], b.band[1]); return; }
      xml += para(id(PA, b.pa), b.segs, first ? sp : '');
      first = false;
    });
    if (first) xml += para(id(PA, 'body'), [], sp);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><hs:sec ' + NS + '>' + xml + '</hs:sec>';
  }

  const NS = 'xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:ooxmlchart="http://www.hancom.co.kr/hwpml/2016/ooxmlchart" xmlns:hwpunitchar="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"';
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>';

  function packageFiles(title, sectionXml, previewText) {
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return [
      ['mimetype', 'application/hwp+zip'],
      ['version.xml', X + '<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="Hancom Office Hangul" appVersion="13, 0, 0, 1408 WIN32LEWindows_10"/>'],
      ['Contents/header.xml', buildHeader()],
      ['Contents/section0.xml', sectionXml],
      ['Preview/PrvText.txt', previewText.slice(0, 1000)],
      ['settings.xml', X + '<ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>'],
      ['META-INF/container.xml', X + '<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/><ocf:rootfile full-path="META-INF/container.rdf" media-type="application/rdf+xml"/></ocf:rootfiles></ocf:container>'],
      ['META-INF/container.rdf', X + '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""><ns0:hasPart xmlns:ns0="http://www.hancom.co.kr/hwpml/2016/meta/pkg#" rdf:resource="Contents/header.xml"/></rdf:Description><rdf:Description rdf:about="Contents/header.xml"><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#HeaderFile"/></rdf:Description><rdf:Description rdf:about=""><ns0:hasPart xmlns:ns0="http://www.hancom.co.kr/hwpml/2016/meta/pkg#" rdf:resource="Contents/section0.xml"/></rdf:Description><rdf:Description rdf:about="Contents/section0.xml"><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#SectionFile"/></rdf:Description><rdf:Description rdf:about=""><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#Document"/></rdf:Description></rdf:RDF>'],
      ['META-INF/manifest.xml', X + '<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>'],
      ['Contents/content.hpf', X + '<opf:package ' + NS.replace(' xmlns:opf="http://www.idpf.org/2007/opf/"', '') + ' xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id=""><opf:metadata><opf:title>' + xe(title) + '</opf:title><opf:language>ko</opf:language><opf:meta name="creator" content="text"/><opf:meta name="subject" content="text"/><opf:meta name="description" content="text"/><opf:meta name="lastsaveby" content="text"/><opf:meta name="CreatedDate" content="text">' + now + '</opf:meta><opf:meta name="ModifiedDate" content="text">' + now + '</opf:meta><opf:meta name="date" content="text"/><opf:meta name="keyword" content="text"/></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>']
    ];
  }

  /* ---------- 압축 없는 zip ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)), dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate());
    files.forEach(([name, content]) => {
      const nb = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), nb, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), nb);
      off += 30 + nb.length + data.length;
    });
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/hwp+zip' });
  }

  /* 공개 함수: HTML 문자열 → .hwpx Blob */
  function fromHtml(html, title) {
    const box = document.createElement('div');
    box.innerHTML = html;
    const blocks = bodyFrom(box);
    return zip(packageFiles(title || '', buildSection(blocks), box.innerText || box.textContent || ''));
  }
  function download(html, title, fileName) {
    const blob = fromHtml(html, title);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (fileName || title || '문서').replace(/[\\/:*?"<>|]+/g, '_') + '.hwpx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  root.Hwpx = { fromHtml, download, _colWidths: colWidths, _textWidth: textWidth };
})(typeof window !== 'undefined' ? window : globalThis);
