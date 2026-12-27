/* Hello dear Sunny — 한글(.hwpx) 파일 만들기: 편집기 글(HTML)을 한글 문서로 바꿔 브라우저 안에서 바로 내려받아요(어디에도 올리지 않아요).
   빈 문서 뼈대(hwpx-skeleton.js)는 [한글로 저장]을 처음 누를 때만 불러와요.
   글자 모양(굵게 · 기울임 · 밑줄 · 취소선 · 크기 · 색), 문단 정렬, 줄간격, 목록(• / 1.)을 옮겨요. 글꼴은 함초롬바탕으로 맞춰요. */
(function (App) {
  "use strict";
  var H = App.h;
  var SKELETON_SRC = "assets/hwpx-skeleton.js?v=20261227a";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  }

  /* ---------- 편집기 HTML → 문단 [{ align, runs: [{ text, b, i, u, s, size, color }] }] ---------- */
  var BLOCK = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE|UL|OL|TABLE|TR|SECTION|ARTICLE|HEADER|FOOTER)$/;
  function cssColor(v) {
    var m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(v || "");
    if (m) { return "#" + [m[1], m[2], m[3]].map(function (n) { return ("0" + Number(n).toString(16)).slice(-2); }).join("").toUpperCase(); }
    m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((v || "").trim());
    if (!m) { return ""; }
    var h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    return "#" + h.toUpperCase();
  }
  function ptOf(v) {
    var m = /^([\d.]+)(pt|px)$/.exec((v || "").trim());
    if (!m) { return 0; }
    var n = Number(m[1]) * (m[2] === "px" ? 0.75 : 1);
    return n >= 4 && n <= 96 ? Math.round(n * 2) / 2 : 0;
  }
  function parse(html) {
    var t = document.createElement("template");
    t.innerHTML = String(html || "");
    var paras = [], cur = null;
    function para(align) { cur = { align: align || "", runs: [] }; }
    function end(force) {
      if (cur && (cur.runs.length || force)) { paras.push(cur); }
      cur = null;
    }
    function styleOf(node, st) {
      var s = Object.assign({}, st), tag = node.tagName, cs = node.style || {};
      if (tag === "B" || tag === "STRONG" || /^H[1-6]$/.test(tag)) { s.b = true; }
      if (tag === "I" || tag === "EM") { s.i = true; }
      if (tag === "U" || tag === "INS") { s.u = true; }
      if (tag === "S" || tag === "STRIKE" || tag === "DEL") { s.s = true; }
      if (cs.fontWeight === "bold" || Number(cs.fontWeight) >= 600) { s.b = true; }
      if (cs.fontWeight === "normal" || (Number(cs.fontWeight) && Number(cs.fontWeight) < 600)) { s.b = false; }
      if (cs.fontStyle === "italic") { s.i = true; }
      var deco = (cs.textDecorationLine || cs.textDecoration || "");
      if (/underline/.test(deco)) { s.u = true; }
      if (/line-through/.test(deco)) { s.s = true; }
      var pt = ptOf(cs.fontSize); if (pt) { s.size = pt; }
      var col = cssColor(cs.color || (tag === "FONT" ? node.getAttribute("color") : "")); if (col) { s.color = col; }
      return s;
    }
    function alignOf(node, inherited) {
      var a = (node.style && node.style.textAlign) || node.getAttribute("align") || "";
      a = a.toLowerCase();
      return a === "center" || a === "right" || a === "left" || a === "justify" ? a : inherited;
    }
    function text(s, st, align) {
      s = s.replace(/[\r\n\t]+/g, " ");
      if (!s) { return; }
      if (!cur) { para(align); }
      var last = cur.runs[cur.runs.length - 1];
      var key = [st.b, st.i, st.u, st.s, st.size, st.color].join("|");
      if (last && last.key === key) { last.text += s; return; }
      cur.runs.push({ text: s, b: !!st.b, i: !!st.i, u: !!st.u, s: !!st.s, size: st.size || 0, color: st.color || "", key: key });
    }
    function walk(node, st, align, list) {
      Array.prototype.forEach.call(node.childNodes, function (n, idx) {
        if (n.nodeType === 3) { text(n.nodeValue, st, align); return; }
        if (n.nodeType !== 1) { return; }
        var tag = n.tagName;
        if (tag === "BR") {
          /* a <br> that only keeps an empty line open, or ends a line that has text, is not an extra blank line */
          var lastInBlock = !n.nextSibling && n.parentNode !== t.content && BLOCK.test(n.parentNode.tagName);
          if (lastInBlock && cur && cur.runs.length) { end(); return; }
          if (!cur) { para(align); }
          end(true); return;
        }
        var s2 = styleOf(n, st), a2 = alignOf(n, align);
        if (tag === "UL" || tag === "OL") {
          end();
          walk(n, s2, a2, { ordered: tag === "OL", n: 0 });
          end(); return;
        }
        if (BLOCK.test(tag)) {
          end();
          if (tag === "LI") {
            para(a2);
            var mark = list && list.ordered ? (++list.n) + ". " : "• ";
            cur.runs.push({ text: mark, b: false, i: false, u: false, s: false, size: s2.size || 0, color: "", key: "mark" });
          }
          walk(n, s2, a2, list);
          end(tag === "LI"); return;
        }
        walk(n, s2, a2, list);
      });
    }
    walk(t.content, {}, "", null);
    end();
    /* blank lines at the very end are dropped */
    while (paras.length && !paras[paras.length - 1].runs.some(function (r) { return r.text.trim(); })) { paras.pop(); }
    return paras;
  }

  /* ---------- 문서 만들기 ---------- */
  var ALIGN = { left: "LEFT", center: "CENTER", right: "RIGHT", justify: "JUSTIFY" };
  function buildXml(o) {
    var SK = App.HWPX_SKELETON;
    var base = Number(o.size) || 11, lh = String(Number(o.lh) || 160);
    var paras = parse(o.html);
    if (o.title) {
      paras.unshift({ align: "", runs: [] });
      paras.unshift({ align: "center", runs: [{ text: o.title, b: true, i: false, u: false, s: false, size: base + 5, color: "" }] });
    }
    var header = SK.header;
    /* 글자 모양: 기본 모양(id 0)을 본떠 필요한 조합마다 하나씩 덧붙여요 */
    var charTpl = /<hh:charPr id="0"[\s\S]*?<\/hh:charPr>/.exec(header)[0];
    var charCount = Number(/<hh:charProperties itemCnt="(\d+)"/.exec(header)[1]);
    var chars = {}, charXml = "";
    function charId(r) {
      var size = r.size || base, key = [r.b, r.i, r.u, r.s, size, r.color].join("|");
      if (chars[key] !== undefined) { return chars[key]; }
      var id = charCount++;
      var x = charTpl.replace('id="0"', 'id="' + id + '"').replace(/height="\d+"/, 'height="' + Math.round(size * 100) + '"');
      if (r.color) { x = x.replace(/textColor="[^"]*"/, 'textColor="' + r.color + '"'); }
      x = x.replace("<hh:underline ", (r.i ? "<hh:italic/>" : "") + (r.b ? "<hh:bold/>" : "") + "<hh:underline ");
      if (r.u) { x = x.replace(/<hh:underline type="NONE"/, '<hh:underline type="BOTTOM"'); }
      if (r.s) { x = x.replace(/<hh:strikeout shape="NONE"/, '<hh:strikeout shape="SOLID"'); }
      charXml += x; chars[key] = id;
      return id;
    }
    /* 문단 모양: 기본 문단(id 0)의 줄간격을 편집기와 같게, 정렬마다 하나씩 */
    var paraTpl = /<hh:paraPr id="0"[\s\S]*?<\/hh:paraPr>/.exec(header)[0].replace(/(<hh:lineSpacing type="PERCENT" value=")\d+/g, "$1" + lh);
    var paraCount = Number(/<hh:paraProperties itemCnt="(\d+)"/.exec(header)[1]);
    var aligns = {}, paraXml = "";
    function paraId(a) {
      if (!a || a === "justify") { return 0; }
      if (aligns[a] !== undefined) { return aligns[a]; }
      var id = paraCount++;
      paraXml += paraTpl.replace('id="0"', 'id="' + id + '"').replace(/horizontal="[A-Z]+"/, 'horizontal="' + ALIGN[a] + '"');
      aligns[a] = id;
      return id;
    }
    var empty = charId({ size: base });
    var body = paras.map(function (p, n) {
      var runs = p.runs.filter(function (r) { return r.text; }).map(function (r) {
        return '<hp:run charPrIDRef="' + charId(r) + '"><hp:t>' + esc(r.text) + "</hp:t></hp:run>";
      }).join("") || '<hp:run charPrIDRef="' + empty + '"><hp:t/></hp:run>';
      var open = '<hp:p id="0" paraPrIDRef="' + paraId(p.align) + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">';
      return n === 0 ? { open: open, runs: runs } : open + runs + "</hp:p>";
    });
    if (!body.length) { body = [{ open: '<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">', runs: '<hp:run charPrIDRef="' + empty + '"><hp:t/></hp:run>' }]; }
    /* the first paragraph carries the page setup (secPr) the skeleton starts with */
    var first = body.shift();
    var head = SK.secHead.replace(/<hp:p id="0" paraPrIDRef="0"[^>]*>/, first.open);
    var section = head + first.runs + "</hp:p>" + body.join("") + "</hs:sec>";
    header = header
      .replace(/<hh:paraPr id="0"[\s\S]*?<\/hh:paraPr>/, paraTpl)
      .replace(/(<hh:charProperties itemCnt=")\d+/, "$1" + charCount).replace("</hh:charProperties>", charXml + "</hh:charProperties>")
      .replace(/(<hh:paraProperties itemCnt=")\d+/, "$1" + paraCount).replace("</hh:paraProperties>", paraXml + "</hh:paraProperties>");
    var now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    var plain = paras.map(function (p) { return p.runs.map(function (r) { return r.text; }).join(""); }).join("\r\n");
    return {
      "mimetype": "application/hwp+zip",
      "version.xml": SK.version,
      "Contents/header.xml": header,
      "Contents/section0.xml": section,
      "Preview/PrvText.txt": plain.slice(0, 1000),
      "settings.xml": SK.settings,
      "META-INF/container.rdf": SK.rdf,
      "Contents/content.hpf": SK.hpf.replace("{TITLE}", esc(o.title || "")).split("{DATE}").join(now),
      "META-INF/container.xml": SK.container,
      "META-INF/manifest.xml": SK.manifest
    };
  }

  /* ---------- zip (압축 없이 저장 · mimetype이 맨 앞) ---------- */
  var CRC = (function () {
    var t = [];
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) { c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; } t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) { c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); } return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    var d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    Object.keys(files).forEach(function (name) {
      var data = enc.encode(files[name]), nm = enc.encode(name), crc = crc32(data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), nm, data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), nm);
      offset += 30 + nm.length + data.length;
    });
    var csize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: "application/hwp+zip" });
  }

  function loadSkeleton() {
    if (App.HWPX_SKELETON) { return Promise.resolve(); }
    return new Promise(function (ok, fail) {
      var s = document.createElement("script"); s.src = SKELETON_SRC;
      s.onload = function () { App.HWPX_SKELETON ? ok() : fail(new Error("한글 문서 뼈대를 읽지 못했어요.")); };
      s.onerror = function () { fail(new Error("한글 문서 뼈대를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.")); };
      document.head.appendChild(s);
    });
  }
  /* 파일 이름에 못 쓰는 글자만 빼요 */
  function fileName(title) {
    var n = String(title || "").replace(/[\\/:*?"<>|\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    return (n || "제목 없음") + ".hwpx";
  }
  /* o: { title, html, lh, size } → 내려받기. Promise는 만든 Blob으로 끝나요 */
  function save(o) {
    return loadSkeleton().then(function () {
      var blob = zip(buildXml(o));
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = fileName(o.title);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      return blob;
    });
  }

  App.hwpx = { parse: parse, build: function (o) { return loadSkeleton().then(function () { return zip(buildXml(o)); }); }, save: save, fileName: fileName };
})(window.App);
