/* Hello dear Sunny — 박사 › 논문 › 선행 논문 분석 (IAS 척도 타당화 · 비선형 공격성 임계점, 연구마다 따로)
   탭: [분석] 왼쪽 PDF 전문(드래그 → 서론 · 방법 · 논의 · 기타로 저장) | 오른쪽 요약(내 논문에 쓸 만한 점 · 서론 · 연구방법 · 의의 · 한계)
       [번역 전문] 원문 | 번역 나란히(또는 번역만)   [모은 문장] 드래그로 모은 문장 + APA 인용 · 참고문헌
   - PDF는 이 브라우저 안에서만 열어요(어디에도 올리지 않아요). pdf.js · JSZip은 이 페이지를 쓸 때만 cdnjs에서 불러와요.
   - 요약 · 번역은 Claude Code가 만든 JSON 파일을 [요약 불러오기]로 넣어요(형식은 GEMINI.md "선행 논문 분석 JSON").
   - 논문 목록 research/lit_<p>, 논문별 요약 · 번역 research/lit_<p>_p_<논문id>, 모은 문장 research/lit_<p>_hl (p = ias | diss).
   - [Word로 저장]은 .docx를 브라우저 안에서 만들어 바로 내려받아요. */
(function (App) {
  "use strict";
  var ui = App.ui, H = App.h, el = H.el, clear = H.clear;

  var PROJ = {
    ias: { key: "ias", name: "IAS 척도 타당화", short: "IAS", base: "lit-ias" },
    diss: { key: "diss", name: "비선형 공격성 임계점", short: "비선형", base: "lit-diss" }
  };
  var SECTIONS = ["서론", "방법", "논의", "기타"];
  /* 논문 분류(papers[].use): where in my thesis a paper is used */
  var USES = ["서론", "방법", "논의"];
  function useLabel(u) { return u === "방법" ? "방법론" : u; }
  var SUM_PARTS = [
    { key: "intro", label: "서론" },
    { key: "method", label: "연구방법" },
    { key: "meaning", label: "의의" },
    { key: "limits", label: "한계" }
  ];

  /* ---------- libraries (loaded on first use) ---------- */
  var LIBS = {
    pdfjsLib: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    pdfjsWorker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    JSZip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"
  };
  var PDF_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  var loading = {};
  function loadLib(name) {
    if (window[name]) { return Promise.resolve(window[name]); }
    if (!loading[name]) {
      loading[name] = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = LIBS[name]; s.async = true;
        s.onload = function () { if (window[name]) { resolve(window[name]); } else { reject(new Error(name)); } };
        s.onerror = function () { delete loading[name]; reject(new Error(name + "을(를) 불러오지 못했어요. 인터넷 연결을 확인해 주세요.")); };
        document.head.appendChild(s);
      });
    }
    return loading[name];
  }
  var workerReady = null;
  function loadPdfjs() {
    return loadLib("pdfjsLib").then(function (lib) {
      if (!workerReady && location.protocol === "file:") {
        /* local self-test: workers can't start from file://, so load the worker code into the page (pdf.js then uses it directly) */
        lib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
        workerReady = loadLib("pdfjsWorker").catch(function () { /* pdf.js tries its own fallback */ });
      }
      if (!workerReady) {
        /* a cross-origin worker can't start from a github.io page, so run it from a same-origin blob copy */
        workerReady = fetch(PDF_WORKER).then(function (r) { return r.text(); }).then(function (code) {
          lib.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
        }).catch(function () { lib.GlobalWorkerOptions.workerSrc = PDF_WORKER; });
      }
      return workerReady.then(function () { return lib; });
    });
  }

  /* ---------- data refs ---------- */
  function R(p) {
    return {
      list: App.doc("research/lit_" + p),
      hl: App.doc("research/lit_" + p + "_hl"),
      paper: function (id) { return App.doc("research/lit_" + p + "_p_" + id); }
    };
  }
  /* per-project memory while the site stays open: which paper is selected, the opened PDF */
  var S = {};
  function savedZoom(p) { var z = Number(H.safeGet("hds_lit_zoom_" + p)); return z >= 0.5 && z <= 3 ? z : 1; }
  function st(p) {
    if (!S[p]) { S[p] = { slots: {}, papers: [], hl: [], zoom: savedZoom(p), mode: H.safeGet("hds_lit_trmode") === "side" ? "side" : "ko" }; }
    return S[p];
  }
  /* 한국 논문 분석 (ko) and 해외 논문 분석 (en) each keep their own selected paper and opened PDF */
  function curKey(p, side) { return "hds_lit_cur_" + p + (side === "en" ? "_en" : ""); }
  function slot(p, side) {
    side = side === "en" ? "en" : "ko";
    var s0 = st(p);
    if (!s0.slots[side]) { s0.slots[side] = { cur: H.safeGet(curKey(p, side)) || "", pdf: null }; }
    return s0.slots[side];
  }
  /* which tab a paper belongs to: lang "ko" → 한국, any other lang → 해외, no lang → 한글 제목이면 한국 */
  function sideOf(x) {
    if (!x) { return "ko"; }
    if (x.lang === "ko") { return "ko"; }
    if (x.lang) { return "en"; }
    return /[가-힣]/.test(String(x.title || x.file || "")) ? "ko" : "en";
  }
  /* 모은 문장 being fixed by hand: id → draft (kept across redraws) */
  var EDIT = {};
  /* PDFs stay only in this browser: IndexedDB "hds-lit" keeps the last few files so a page change or reload doesn't lose them */
  var IDB_KEEP = 12;
  function idb() {
    if (!window.indexedDB) { return Promise.reject(new Error("no indexedDB")); }
    return new Promise(function (res, rej) {
      var rq = window.indexedDB.open("hds-lit", 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore("pdfs"); };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  function idbReq(mode, fn) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction("pdfs", mode), store = tx.objectStore("pdfs"), out;
        var r = fn(store);
        if (r) { r.onsuccess = function () { out = r.result; }; }
        tx.oncomplete = function () { db.close(); res(out); };
        tx.onerror = tx.onabort = function () { db.close(); rej(tx.error); };
      });
    });
  }
  function pdfKey(p, paperId) { return p + ":" + paperId; }
  function rememberPdf(p, paperId, name, bytes) {
    return idbReq("readwrite", function (store) { store.put({ name: name, bytes: bytes, savedAt: Date.now() }, pdfKey(p, paperId)); })
      .then(function () {
        return idbReq("readonly", function (store) { return store.getAll ? store.getAllKeys() : null; }).then(function (keys) {
          keys = (keys || []).filter(function (k) { return String(k).indexOf("dir:") !== 0; });
          if (keys.length <= IDB_KEEP) { return; }
          return Promise.all(keys.map(function (k) { return idbReq("readonly", function (st0) { return st0.get(k); }).then(function (v) { return { k: k, t: v && v.savedAt || 0 }; }); }))
            .then(function (xs) {
              xs.sort(function (a, b) { return a.t - b.t; });
              var drop = xs.slice(0, xs.length - IDB_KEEP);
              return idbReq("readwrite", function (store) { drop.forEach(function (x) { store.delete(x.k); }); });
            });
        });
      }).catch(function (e) { console.warn("pdf memory", e && e.message); });
  }
  function recallPdf(p, paperId) {
    return idbReq("readonly", function (store) { return store.get(pdfKey(p, paperId)); }).catch(function () { return null; });
  }
  /* 선행연구 폴더 연결 (Chrome · Edge): pick the folder once → a paper's PDF opens by its file name, nothing is uploaded.
     The folder handle stays in IndexedDB ("dir:<p>"); the browser asks to allow reading again once per visit (one click). */
  var CAN_FOLDER = !!window.showDirectoryPicker;
  function getDir(p) { return idbReq("readonly", function (store) { return store.get("dir:" + p); }).catch(function () { return null; }); }
  function setDir(p, h) { return idbReq("readwrite", function (store) { store.put(h, "dir:" + p); }); }
  /* look for the file in the folder, then in sub-folders (2 levels) */
  function findInDir(dir, name, depth) {
    if (!dir || !name) { return Promise.resolve(null); }
    return Promise.resolve().then(function () { return dir.getFileHandle(name); }).catch(function () { return null; }).then(function (fh) {
      if (fh || !(depth > 0) || !dir.values) { return fh; }
      var subs = [];
      return (function walk(it) {
        return it.next().then(function (r) {
          if (r.done) { return null; }
          if (r.value && r.value.kind === "directory") { subs.push(r.value); }
          return walk(it);
        });
      })(dir.values()).then(function () {
        return subs.reduce(function (acc, sub) { return acc.then(function (hit) { return hit || findInDir(sub, name, depth - 1); }); }, Promise.resolve(null));
      });
    });
  }
  /* returns "granted" | "prompt" | "none"; ask=true (inside a click) asks the browser for read permission */
  function dirAccess(p, ask) {
    return getDir(p).then(function (h) {
      if (!h || !h.queryPermission) { return { state: "none" }; }
      return h.queryPermission({ mode: "read" }).then(function (st0) {
        if (st0 === "granted" || !ask) { return { state: st0 === "granted" ? "granted" : "prompt", dir: h }; }
        return h.requestPermission({ mode: "read" }).then(function (st1) { return { state: st1 === "granted" ? "granted" : "prompt", dir: h }; });
      });
    }).catch(function () { return { state: "none" }; });
  }
  /* 파일 이름을 "논문연도_첫저자성_제목.pdf"로 바꿔도 같은 논문으로 알아봐요.
     Letters and digits only are compared, so spaces, "?" or ":" taken out of the name don't matter, and a shortened title is fine */
  function nameKey(s) { return String(s || "").replace(/\.pdf$/i, "").toLowerCase().replace(/[^0-9a-z\u00c0-\u024f\uac00-\ud7a3]/g, ""); }
  function fitsName(fileName, x) {
    if (!x || !x.year || !x.title) { return false; }
    var last = lastName((x.authors || []).filter(Boolean)[0] || "");
    if (!last) { return false; }
    var stem = nameKey(fileName), t = nameKey(x.title), heads = [nameKey(x.year + last)];
    /* 한국 이름은 성 한 글자만 써도 돼요: 김연구 → 김 */
    if (/^[\uac00-\ud7a3]{2,4}$/.test(last)) { heads.push(nameKey(x.year + last.charAt(0))); }
    return heads.some(function (head) {
      if (stem.indexOf(head) !== 0) { return false; }
      var rest = stem.slice(head.length), k = Math.min(12, rest.length, t.length);
      return k >= 5 && rest.slice(0, k) === t.slice(0, k);
    });
  }
  /* a PDF in the folder (and its sub-folders) whose new-style name fits the paper */
  function findRenamed(dir, paper, depth) {
    if (!dir || !dir.values) { return Promise.resolve(null); }
    var subs = [], hit = null;
    return (function walk(it) {
      return it.next().then(function (r) {
        if (r.done) { return null; }
        var v = r.value;
        if (v && v.kind === "file" && !hit && /\.pdf$/i.test(v.name) && fitsName(v.name, paper)) { hit = v; }
        else if (v && v.kind === "directory") { subs.push(v); }
        return walk(it);
      });
    })(dir.values()).then(function () {
      if (hit || !(depth > 0)) { return hit; }
      return subs.reduce(function (acc, sub) { return acc.then(function (h) { return h || findRenamed(sub, paper, depth - 1); }); }, Promise.resolve(null));
    });
  }
  /* paper given: when its old file name is gone, a renamed PDF is used and the paper's file name is updated to it */
  function fileFromDir(p, name, ask, paper) {
    return dirAccess(p, ask).then(function (a) {
      if (a.state !== "granted") { return { state: a.state }; }
      return findInDir(a.dir, name, 2).then(function (fh) {
        if (fh || !paper) { return fh; }
        return findRenamed(a.dir, paper, 2).then(function (rh) {
          if (rh) { relinkFile(p, paper, rh.name); }
          return rh;
        });
      }).then(function (fh) { return fh ? fh.getFile().then(function (f) { return { state: "found", file: f }; }) : { state: "missing", dir: a.dir }; });
    });
  }
  function relinkFile(p, paper, fileName) {
    if (!paper || paper.file === fileName) { return Promise.resolve(); }
    paper.file = fileName;
    return savePapers(p, st(p).papers.map(function (y) { return y.id === paper.id ? Object.assign({}, y, { file: fileName }) : y; })).catch(function (e) { console.warn("relink", e && e.message); });
  }
  /* JSON 폴더 (선행연구/json): connect once → files that are new or changed since the last look are loaded by themselves.
     The handle is kept in IndexedDB as dir:json:<p>; what was already read is remembered per browser in hds_lit_jseen_<p> */
  function getJdir(p) { return idbReq("readonly", function (store) { return store.get("dir:json:" + p); }).catch(function () { return null; }); }
  function setJdir(p, h) { return idbReq("readwrite", function (store) { store.put(h, "dir:json:" + p); }); }
  function syncJsonFrom(p, dir) {
    var seen = {};
    try { seen = JSON.parse(H.safeGet("hds_lit_jseen_" + p) || "{}") || {}; } catch (e) { seen = {}; }
    var files = [];
    return (function walk(it) {
      return it.next().then(function (r) {
        if (r.done) { return; }
        if (r.value && r.value.kind === "file" && /\.json$/i.test(r.value.name)) { files.push(r.value); }
        return walk(it);
      });
    })(dir.values()).then(function () {
      files.sort(function (a, b) { return a.name.localeCompare(b.name); });
      return files.reduce(function (acc, fh) {
        return acc.then(function (n) {
          return fh.getFile().then(function (f) {
            var sig = f.size + ":" + f.lastModified;
            if (seen[f.name] === sig) { return n; }
            return f.text().then(function (t) {
              var d = JSON.parse(t);
              if (!d || d.type !== "hds-lit" || (d.project && d.project !== p)) { seen[f.name] = sig; return n; }
              return importJson(p, d, { keepCur: true, since: f.lastModified }).then(function (k) { seen[f.name] = sig; return n + k; });
            });
          }).catch(function (e) { console.warn("json folder", fh.name, e && e.message); return n; });
        });
      }, Promise.resolve(0));
    }).then(function (n) { H.safeSet("hds_lit_jseen_" + p, JSON.stringify(seen)); return { state: "ok", n: n, files: files.length, dir: dir }; });
  }
  /* the JSON folder sits inside the 선행연구 folder (선행연구/json) → once that folder is allowed, reach it from there */
  function viaPdfDir(p, h) {
    return getDir(p).then(function (d) {
      if (!d || !d.resolve || !d.queryPermission) { return null; }
      return d.queryPermission({ mode: "read" }).then(function (s0) {
        if (s0 !== "granted") { return null; }
        return d.resolve(h).then(function (path) {
          if (!path) { return null; }
          return path.reduce(function (acc, name) { return acc.then(function (x) { return x.getDirectoryHandle(name); }); }, Promise.resolve(d));
        });
      });
    }).catch(function () { return null; });
  }
  function syncJsonDir(p, ask) {
    return getJdir(p).then(function (h) {
      if (!h) { return { state: "none" }; }
      return h.queryPermission({ mode: "read" }).then(function (st0) {
        if (st0 === "granted") { return syncJsonFrom(p, h); }
        return viaPdfDir(p, h).then(function (sub) {
          if (sub) { return syncJsonFrom(p, sub); }
          if (!ask) { return { state: "prompt", dir: h }; }
          return h.requestPermission({ mode: "read" }).then(function (perm) { return perm === "granted" ? syncJsonFrom(p, h) : { state: "prompt", dir: h }; });
        });
      });
    }).catch(function (e) { console.warn("json folder", e && e.message); return { state: "error" }; });
  }
  function forgetPdf(p, paperId) { return idbReq("readwrite", function (store) { store.delete(pdfKey(p, paperId)); }).catch(function () {}); }
  function openDoc(bytes) {
    return loadPdfjs().then(function (lib) {
      var task = lib.getDocument({ data: new Uint8Array(bytes).slice() });
      return Promise.race([task.promise, new Promise(function (res, rej) {
        setTimeout(function () { rej(new Error("30초가 지나도 열리지 않았어요. 잠긴 PDF이거나 파일이 너무 클 수 있어요.")); }, 30000);
      })]);
    });
  }
  /* where I was reading: { paperId: { page, frac } } */
  function posOf(p, paperId) {
    var all = st(p).pos || (st(p).pos = (function () { try { return JSON.parse(H.safeGet("hds_lit_pos_" + p) || "{}") || {}; } catch (e) { return {}; } })());
    return all[paperId] || null;
  }
  function savePos(p, paperId, page, frac) {
    posOf(p, paperId);
    st(p).pos[paperId] = { page: page, frac: Math.round(frac * 1000) / 1000 };
    H.safeSet("hds_lit_pos_" + p, JSON.stringify(st(p).pos));
  }
  function setCur(p, id, side) { slot(p, side).cur = id || ""; H.safeSet(curKey(p, side), id || ""); }
  function paperById(p, id) { return st(p).papers.filter(function (x) { return x.id === id; })[0] || null; }

  /* ---------- APA 7 ---------- */
  var HANGUL = /[가-힣]/;
  function lastName(a) { return String(a || "").split(",")[0].trim(); }
  function journalPage(paper, pdfPage) {
    if (!pdfPage) { return null; }
    var off = paper && paper.offset !== undefined && paper.offset !== "" && paper.offset !== null ? Number(paper.offset) : null;
    if (off === null || isNaN(off)) {
      var m = /^(\d+)/.exec(String(paper && paper.pages || ""));
      off = m ? Number(m[1]) - 1 : 0;
    }
    return pdfPage + off;
  }
  function apaInText(paper, pdfPage) {
    paper = paper || {};
    var au = (paper.authors || []).filter(Boolean), names;
    var ko = HANGUL.test(au.join(""));
    if (!au.length) { names = paper.title ? String(paper.title).slice(0, 30) : "저자 미상"; }
    else if (au.length === 1) { names = lastName(au[0]); }
    else if (au.length === 2) { names = lastName(au[0]) + (ko ? ", " : " & ") + lastName(au[1]); }
    else { names = lastName(au[0]) + (ko ? " 외" : " et al."); }
    var s = "(" + names + ", " + (paper.year || "n.d.");
    var jp = journalPage(paper, pdfPage);
    if (jp) { s += ", p. " + jp; }
    return s + ")";
  }
  /* reference entry as runs: [{ text, italic }] */
  function apaRefRuns(paper) {
    paper = paper || {};
    var au = (paper.authors || []).filter(Boolean), names;
    if (!au.length) { names = ""; }
    else if (au.length === 1) { names = au[0]; }
    else if (au.length <= 20) { names = au.slice(0, -1).join(", ") + ", & " + au[au.length - 1]; }
    else { names = au.slice(0, 19).join(", ") + ", . . . " + au[au.length - 1]; }
    var title = String(paper.title || "제목 없음").replace(/\.\s*$/, "");
    var head = (names ? names + " " : "") + "(" + (paper.year || "n.d.") + "). " + title + ". ";
    if (!names) { head = title + ". (" + (paper.year || "n.d.") + "). "; }
    var runs = [{ text: head }];
    if (paper.journal) {
      runs.push({ text: paper.journal + (paper.volume ? ", " : ""), italic: true });
      if (paper.volume) { runs.push({ text: String(paper.volume), italic: true }); }
      var tail = (paper.issue ? "(" + paper.issue + ")" : "") + (paper.pages ? ", " + String(paper.pages).replace(/-/g, "–") : "") + ".";
      runs.push({ text: tail });
    }
    if (paper.doi) {
      var d = String(paper.doi).trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
      runs.push({ text: " https://doi.org/" + d });
    }
    return runs;
  }
  function apaRef(paper) { return apaRefRuns(paper).map(function (r) { return r.text; }).join(""); }
  function refEl(paper) {
    var d = el("div", "lit-ref");
    apaRefRuns(paper).forEach(function (r) { d.appendChild(r.italic ? el("i", "", r.text) : document.createTextNode(r.text)); });
    return d;
  }
  function fileTag(paper) {
    var a = (paper && paper.authors && paper.authors[0]) ? lastName(paper.authors[0]) : "논문";
    return String(a + (paper && paper.year ? paper.year : "")).replace(/[\\/:*?"<>|\s]+/g, "");
  }
  function paperLabel(paper) {
    var hasAu = (paper.authors || []).filter(Boolean).length;
    var cite = apaInText(Object.assign({}, paper, { offset: 0 }), null).slice(1, -1);
    var cut = cite.lastIndexOf(", ");
    var who = hasAu ? cite.slice(0, cut) + " (" + cite.slice(cut + 2) + ") · " : "";
    return who + (paper.title || paper.file || "제목 없음");
  }
  function norm(s) { return String(s || "").replace(/-\s*\n\s*(?=[a-z])/g, "").replace(/\s+/g, " ").trim(); }

  /* text copied out of a PDF → clean sentence: line breaks, hyphenated words, ligatures, letter-spaced words, stray spaces */
  var LIGS = { "\uFB00": "ff", "\uFB01": "fi", "\uFB02": "fl", "\uFB03": "ffi", "\uFB04": "ffl", "\uFB05": "ft", "\uFB06": "st" };
  var KO_TAIL = "을|를|은|는|의|에|에서|에게|에는|에서는|와|과|으로|으로서|까지|부터|이다|였다|이었다|이며";
  function tidy(t) {
    t = String(t || "").replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "").replace(/[\uFB00-\uFB06]/g, function (c) { return LIGS[c] || c; });
    t = t.replace(/\r/g, "");
    t = t.replace(/([A-Za-z])[-\u2010]\s*\n\s*([a-z])/g, "$1$2");
    t = t.replace(/\s*\n\s*/g, " ").replace(/[ \t\u00A0\u3000]+/g, " ");
    /* "I n d i r e c t" / "간 접 공 격" → one word (4+ single letters in a row) */
    t = t.replace(/(^|\s)((?:[A-Za-z\uAC00-\uD7A3] ){3,}[A-Za-z\uAC00-\uD7A3])(?=\s|$|[.,;:!?)])/g, function (m, a, w) { return a + w.replace(/ /g, ""); });
    /* Korean particle pushed to the next line: "척도 를" → "척도를" */
    t = t.replace(new RegExp("([\\uAC00-\\uD7A3]) (" + KO_TAIL + ")(?=[\\s.,;:!?)]|$)", "g"), "$1$2");
    t = t.replace(/ (?!\.\d)([,.;:!?%)\]}\u201D\u2019])/g, "$1").replace(/([(\[{\u201C\u2018]) /g, "$1");
    return t.trim();
  }
  /* the selected text, rebuilt from the PDF text layer so words split across lines or spans get the right spacing */
  function selText(sel, pane) {
    var range = sel.getRangeAt(0);
    var spans = Array.prototype.filter.call(pane.querySelectorAll(".textLayer span"), function (sp) {
      return !sp.querySelector("span") && sp.firstChild && range.intersectsNode(sp);
    });
    if (!spans.length) { return tidy(sel.toString()); }
    var out = "", prev = null;
    /* chars from the span's start up to (node, off): works when a 형광펜 <mark> splits the span into several text nodes */
    function upTo(sp, node, off) { var r = document.createRange(); r.setStart(sp, 0); r.setEnd(node, off); return r.toString().length; }
    spans.forEach(function (sp) {
      var t = sp.textContent;
      var a = sp.contains(range.startContainer) ? upTo(sp, range.startContainer, range.startOffset) : 0;
      var b = sp.contains(range.endContainer) ? upTo(sp, range.endContainer, range.endOffset) : t.length;
      t = t.slice(a, b);
      if (!t) { return; }
      var r = sp.getBoundingClientRect();
      if (prev) {
        var h = Math.max(r.height, prev.r.height) || 1;
        var sameLine = sp.parentNode === prev.sp.parentNode && Math.abs(r.top - prev.r.top) < h * 0.5;
        if (!sameLine) { out += "\n"; }
        else if (r.left - prev.r.right > h * 0.18 && !/\s$/.test(out) && !/^\s/.test(t)) { out += " "; }
      }
      out += t; prev = { sp: sp, r: r };
    });
    return tidy(out);
  }

  /* ---------- matching text across the PDF, the translation and saved sentences.
     "key" = lowercase letters, digits and 한글 only, so spaces, line breaks, hyphens, ligatures and punctuation don't matter ---------- */
  var KEY_RE = /[a-z0-9가-힣]/;
  function charKey(ch) { if (LIGS[ch]) { return LIGS[ch]; } var l = ch.toLowerCase(); return l.length === 1 && KEY_RE.test(l) ? l : ""; }
  function keyOf(s) { return String(s || "").replace(/[ﬀ-ﬆ]/g, function (c) { return LIGS[c] || c; }).toLowerCase().replace(/[^a-z0-9가-힣]/g, ""); }
  /* where does needle nd sit in hay (both keys)? → list of [start, end). Exact match first; otherwise anchor on the first / last
     12 chars and grow while they agree (a sentence cut by a page or column, or a few letters the PDF wrote differently) */
  function findKey(hay, nd) {
    if (!hay || nd.length < 4) { return null; }
    var i = hay.indexOf(nd);
    if (i !== -1) { return [[i, i + nd.length]]; }
    if (nd.length < 24) { return null; }
    var A = 12, rs = [];
    var s = hay.indexOf(nd.slice(0, A));
    if (s !== -1) { var k = A; while (k < nd.length && s + k < hay.length && hay[s + k] === nd[k]) { k++; } rs.push([s, s + k]); }
    var e = hay.lastIndexOf(nd.slice(-A));
    if (e !== -1) { var j = e + A, k2 = A; while (k2 < nd.length && j - k2 - 1 >= 0 && hay[j - k2 - 1] === nd[nd.length - k2 - 1]) { k2++; } rs.push([j - k2, j]); }
    rs.sort(function (x, y) { return x[0] - y[0]; });
    if (rs.length === 2 && rs[1][0] <= rs[0][1]) { rs = [[rs[0][0], Math.max(rs[0][1], rs[1][1])]]; }
    /* a partial match must be a real piece of the sentence, not just a shared opening word */
    rs = rs.filter(function (r) { return r[1] - r[0] >= Math.min(30, nd.length) || r[1] - r[0] >= nd.length / 2; });
    return rs.length ? rs : null;
  }
  /* translation rows: pageTo = the paragraph runs on to that PDF page; kind "fig" = text of a figure / table (caption, note), not body.
     Older files have no kind, so it is read from how the English starts ("Table 3. …", but not "Table 3 shows …") */
  function trOnPage(t, n) { return !!t.page && n >= t.page && n <= (t.pageTo || t.page); }
  /* cut = { en, ko }: where (characters) the part on page pageTo starts → a sentence picked there is cited with that page */
  function trPage(t, text, from) {
    if (!t.pageTo || !t.cut || !t.cut[from]) { return t.page || null; }
    var rs = findKey(keyOf(t[from]), keyOf(text));
    return rs && rs[0][0] >= keyOf(String(t[from]).slice(0, t.cut[from])).length ? t.pageTo : t.page;
  }
  function trIsFig(t) {
    if (t.kind) { return t.kind === "fig"; }
    var e = String(t.en || "");
    return /^((Figure|Fig\.|Table)\s*\d|Notes?\.)/i.test(e) && !/^(Figure|Table)\s*\d+[a-z]?\s+(shows|displays|lists|summarizes|presents)\b/.test(e);
  }
  function sentences(s) {
    return String(s || "").replace(/([.?!])(["”’)]?)\s+(?=[A-Z“"(가-힣])/g, "$1$2\u0001").split("\u0001").map(function (x) { return x.trim(); }).filter(Boolean);
  }
  /* the other-language sentence(s) for a dragged sentence: find its paragraph in the translation, then the same sentence
     number in the other language. When the two paragraphs don't have the same number of sentences, give the whole paragraph.
     src = "en" (PDF or English line) → Korean; "ko" → English. row = the paragraph index when known */
  function pairFor(tr, h, src, row) {
    if (!tr || !tr.length || !h || !h.text) { return null; }
    var from = src === "ko" ? "ko" : "en", to = from === "en" ? "ko" : "en", nd = keyOf(h.text);
    var cands = row !== undefined && row !== null ? [row] : tr.map(function (t, i) { return i; }).filter(function (i) { return !h.page || !tr[i].page || trOnPage(tr[i], h.page) || tr[i].page === h.page + 1; });
    var best = null;
    cands.forEach(function (i) {
      var t = tr[i]; if (!t || !t[from] || !t[to]) { return; }
      var rs = findKey(keyOf(t[from]), nd); if (!rs) { return; }
      var len = rs.reduce(function (a, r) { return a + r[1] - r[0]; }, 0);
      if (!best || len > best.len) { best = { i: i, rs: rs, len: len }; }
    });
    if (!best) { return null; }
    var t0 = tr[best.i], A = sentences(t0[from]), B = sentences(t0[to]);
    var lo = best.rs[0][0], hi = best.rs[best.rs.length - 1][1], total = keyOf(t0[from]).length;
    if (lo <= 3 && hi >= total - 3) { return { text: t0[to], aligned: true }; }
    if (A.length !== B.length) {
      /* the translation merged or split sentences: take the other-language sentence(s) at the same place in the paragraph
         (a best guess, so it is kept but not highlighted) */
      var tot2 = keyOf(t0[to]).length, f0 = lo / total, f1 = hi / total, at2 = 0, near = [];
      B.forEach(function (s0, j) {
        var k = keyOf(s0).length, a = at2 / tot2, b = (at2 + k) / tot2; at2 += k;
        var ov = Math.min(b, f1) - Math.max(a, f0);
        if (ov > 0 && (ov >= (b - a) * 0.4 || ov >= (f1 - f0) * 0.4)) { near.push(s0); }
      });
      return { text: near.length ? near.join(" ") : t0[to], aligned: false };
    }
    var pos = 0, pick = [];
    A.forEach(function (s0, j) {
      var k = keyOf(s0).length, a = pos, b = pos + k; pos = b;
      var ov = Math.min(b, hi) - Math.max(a, lo);
      if (ov > 0 && (ov >= 6 || ov >= k / 2)) { pick.push(j); }
    });
    if (!pick.length) { return { text: t0[to], aligned: false }; }
    return { text: pick.map(function (j) { return B[j]; }).join(" "), aligned: true };
  }
  /* the texts of a saved sentence that should glow: what I dragged, plus its matched other-language sentence */
  function needlesOf(h) {
    var out = [h.text];
    if (h.raw) { out.push(h.raw); }
    if (h.pair) { out.push(h.orig || "", h.ko || ""); }
    return out.map(keyOf).filter(function (k) { return k.length >= 4; });
  }
  /* 형광펜: wrap every part of root's text that matches one of the needle keys in <mark class="lit-mark"> (old marks removed first) */
  function markText(root, nds) {
    Array.prototype.forEach.call(root.querySelectorAll("mark.lit-mark"), function (m) { m.parentNode.replaceChild(document.createTextNode(m.textContent), m); });
    root.normalize();
    if (!nds.length) { return 0; }
    var nodes = [], key = "", map = [];
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var ni = nodes.push(n) - 1, s = n.nodeValue;
      for (var c = 0; c < s.length; c++) { var kc = charKey(s[c]); for (var q = 0; q < kc.length; q++) { key += kc[q]; map.push([ni, c]); } }
    }
    var spans = {};
    nds.forEach(function (nd) {
      (findKey(key, nd) || []).forEach(function (r) {
        for (var x = r[0]; x < r[1]; x++) {
          var m = map[x], sp = spans[m[0]] || (spans[m[0]] = []);
          var last = sp[sp.length - 1];
          if (last && last[2] === r && m[1] >= last[0]) { last[1] = m[1] + 1; } else { sp.push([m[1], m[1] + 1, r]); }
        }
      });
    });
    var count = 0;
    Object.keys(spans).forEach(function (ni2) {
      var node = nodes[ni2], s2 = node.nodeValue;
      var iv = spans[ni2].map(function (a) { return [a[0], a[1]]; }).sort(function (a, b) { return a[0] - b[0]; });
      var merged = [];
      iv.forEach(function (a) { var l = merged[merged.length - 1]; if (l && a[0] <= l[1]) { l[1] = Math.max(l[1], a[1]); } else { merged.push(a.slice()); } });
      var frag = document.createDocumentFragment(), at = 0;
      merged.forEach(function (a) {
        if (a[0] > at) { frag.appendChild(document.createTextNode(s2.slice(at, a[0]))); }
        var mk = document.createElement("mark"); mk.className = "lit-mark"; mk.textContent = s2.slice(a[0], a[1]);
        frag.appendChild(mk); at = a[1]; count++;
      });
      if (at < s2.length) { frag.appendChild(document.createTextNode(s2.slice(at))); }
      node.parentNode.replaceChild(frag, node);
    });
    return count;
  }

  /* APA reference pasted from Google Scholar ([인용] → APA) → fields.
     e.g. "Forrest, S., Eatough, V., & Shevlin, M. (2005). Title. Aggressive Behavior, 31(1), 84-97."
          "김선영, & 이철수. (2020). 제목. 한국심리학회지: 법, 11(2), 1-20." */
  function parseAuthors(s) {
    s = String(s || "").trim().replace(/[\s,]+$/, "");
    var out;
    if (/[A-Za-z]/.test(s) && /,\s*[A-Z][a-z]?\./.test(s)) {
      out = (s.match(/[^,&]+?,\s*(?:[A-Z][a-z]?\.\s*-?\s*)+/g) || []).map(function (x) { return x.replace(/^[\s,&.]+/, "").trim(); });
    } else {
      out = s.split(/\s*(?:,|&|·|;)\s*/).map(function (x) { return x.replace(/\.$/, "").trim(); });
    }
    return out.filter(function (x) { return x && !/^[.\s…]+$/.test(x); });
  }
  function parseApa(text) {
    var s = String(text || "").replace(/\s+/g, " ").trim();
    var ym = /\(\s*(\d{4}[a-z]?|n\.\s?d\.)\s*(?:,[^)]*)?\)\.?/.exec(s);
    if (!ym) { return null; }
    var out = { authors: parseAuthors(s.slice(0, ym.index)), year: ym[1].replace(/\s/g, "") };
    var rest = s.slice(ym.index + ym[0].length).trim();
    var dm = /\s*(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)(10\.\S+?)\.?\s*$/i.exec(rest);
    if (dm) { out.doi = dm[1]; rest = rest.slice(0, dm.index); }
    rest = rest.replace(/[.\s]+$/, "");
    var PG = "([A-Za-z]?\\d+(?:\\s*[-–—]\\s*[A-Za-z]?\\d+)?)";
    var m = new RegExp("^(.*),\\s*(\\d+[A-Za-z]?)\\s*(?:\\(([^)]*)\\))?\\s*,\\s*" + PG + "$").exec(rest) ||
      /^(.*),\s*(\d+[A-Za-z]?)\s*(?:\(([^)]*)\))?$/.exec(rest);
    var head = rest;
    if (m) { head = m[1]; out.volume = m[2]; if (m[3]) { out.issue = m[3]; } if (m[4]) { out.pages = m[4].replace(/\s*[–—]\s*|\s+-\s+/g, "-"); } }
    var tm = /^(.*[.?!])\s+([^.?!]+)$/.exec(head);
    if (tm) { out.title = tm[1].replace(/\.$/, "").trim(); out.journal = tm[2].trim(); }
    else { out.title = head.trim(); }
    return out.title ? out : null;
  }

  /* ---------- 논문 순서: 모은 문장 in the order they stand in the paper, not the order I marked them ----------
     The place on the page is read from the PDF's text and remembered in this browser (hds_lit_at_<p> = { id: 0~1, 1~2 = next page }).
     A sentence whose place isn't known yet goes after the known ones of its page, oldest first. */
  var AT = {}, AT_TRIED = {};
  function atOf(p) { if (!AT[p]) { try { AT[p] = JSON.parse(H.safeGet("hds_lit_at_" + p) || "{}") || {}; } catch (e) { AT[p] = {}; } } return AT[p]; }
  function inOrder(p, items) {
    var at = atOf(p);
    function place(h) { return (h.page || 0) + (typeof at[h.id] === "number" ? at[h.id] : 0.9999); }
    return items.slice().sort(function (a, b) { return place(a) - place(b) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")); });
  }
  function pageKey(doc, n) {
    var c = doc._litKeys || (doc._litKeys = {});
    if (!c[n]) {
      c[n] = doc.getPage(n).then(function (page) {
        return page.getTextContent().then(function (tc) {
          var vp = page.getViewport({ scale: 1 }), key = "", its = [];
          tc.items.forEach(function (it) {
            var k = keyOf(it.str); if (!k) { return; }
            var pt = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
            its.push({ s: key.length, x: pt[0] / vp.width, y: pt[1] / vp.height }); key += k;
          });
          return { key: key, its: its };
        });
      });
    }
    return c[n];
  }
  function atText(key, nds) {
    var best = null;
    nds.forEach(function (nd) {
      if (best !== null) { return; }
      var rs = findKey(key, nd), i = rs ? rs[0][0] : nd.length >= 24 ? key.indexOf(nd.slice(0, 24)) : -1;
      if (i !== -1) { best = i; }
    });
    return best;
  }
  /* a figure stands where its own text starts; without text, where the next line below it starts */
  function atBox(its, b, len) {
    var inn = its.filter(function (t) { return t.x >= b[0] - 0.01 && t.x <= b[0] + b[2] && t.y >= b[1] && t.y <= b[1] + b[3] + 0.01; });
    if (inn.length) { return Math.min.apply(null, inn.map(function (t) { return t.s; })); }
    var below = its.filter(function (t) { return t.x >= b[0] - 0.05 && t.x <= b[0] + b[2] && t.y > b[1] + b[3]; }).sort(function (a, c) { return a.y - c.y; });
    return below.length ? below[0].s : len;
  }
  /* find the place of this paper's sentences that don't have one yet → true when something new was found */
  function placeHl(p, paperId, doc) {
    var at = atOf(p), found = 0;
    var todo = st(p).hl.filter(function (h) { return h.paperId === paperId && h.page && at[h.id] === undefined && !AT_TRIED[h.id] && (!h.fig || h.box); });
    return todo.reduce(function (acc, h) {
      return acc.then(function () {
        AT_TRIED[h.id] = 1;
        if (h.page > doc.numPages) { return; }
        return pageKey(doc, h.page).then(function (pk) {
          var len = pk.key.length || 1;
          if (h.fig) { at[h.id] = atBox(pk.its, h.box, len) / len * 0.999; found++; return; }
          var nds = needlesOf(h); if (h.orig) { nds.push(keyOf(h.orig)); }
          nds = nds.filter(function (k) { return k.length >= 4; });
          var i = atText(pk.key, nds);
          if (i !== null) { at[h.id] = i / len * 0.999; found++; return; }
          if (h.page >= doc.numPages) { return; }
          return pageKey(doc, h.page + 1).then(function (pk2) {
            var i2 = atText(pk2.key, nds);
            if (i2 !== null) { at[h.id] = 1 + i2 / (pk2.key.length || 1) * 0.999; found++; }
          });
        });
      }).catch(function (e) { console.warn("lit order", e && e.message); });
    }, Promise.resolve()).then(function () {
      if (found) { H.safeSet("hds_lit_at_" + p, JSON.stringify(at)); }
      return found > 0;
    });
  }
  /* 모은 문장 tab: no PDF is open there, so read the remembered copy (or the connected folder) of papers with unplaced sentences */
  function placeAll(p, onFound) {
    var at = atOf(p), ids = {};
    st(p).hl.forEach(function (h) { if (h.page && at[h.id] === undefined && !AT_TRIED[h.id] && (!h.fig || h.box)) { ids[h.paperId] = 1; } });
    return Object.keys(ids).reduce(function (acc, id) {
      return acc.then(function () {
        var paper = paperById(p, id); if (!paper) { return; }
        return recallPdf(p, id).then(function (rec) {
          if (rec && rec.bytes) { return rec.bytes; }
          if (!CAN_FOLDER || !paper.file) { return null; }
          return fileFromDir(p, paper.file, false, paper).then(function (r) { return r.state === "found" ? r.file.arrayBuffer() : null; });
        }).then(function (bytes) {
          if (!bytes) { return; }
          return openDoc(bytes).then(function (doc) {
            return placeHl(p, id, doc).then(function (ok) { if (doc.destroy) { doc.destroy(); } if (ok) { onFound(); } });
          });
        }).catch(function (e) { console.warn("lit order", e && e.message); });
      });
    }, Promise.resolve());
  }

  /* ---------- saving ---------- */
  function savePapers(p, papers) { return App.setDoc(R(p).list, { papers: papers }); }
  /* the day a JSON file first brought this paper in (papers[].jsonAt). Papers from before this was kept show the day they were added */
  function jsonDay(x) {
    var iso = x.jsonAt || x.addedAt || "", d = new Date(iso), span = el("span", "lit-prow-day");
    if (!iso || isNaN(d)) { return span; }
    var thisYear = d.getFullYear() === new Date().getFullYear();
    span.textContent = (thisYear ? "" : String(d.getFullYear()).slice(2) + ".") + (d.getMonth() + 1) + "." + d.getDate();
    span.title = (x.jsonAt ? "JSON을 처음 불러온 날: " : "목록에 넣은 날: ") + d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일";
    if (!x.jsonAt) { span.classList.add("old"); }
    return span;
  }
  function addHighlight(p, h) {
    var item = {
      id: H.uid(), paperId: h.paperId, text: norm(h.text), orig: h.orig ? norm(h.orig) : "", page: h.page || null,
      section: SECTIONS.indexOf(h.section) !== -1 ? h.section : "기타", memo: h.memo || "", createdAt: new Date().toISOString()
    };
    if (h.ko) { item.ko = norm(h.ko); }
    if (h.pair && (item.orig || item.ko)) { item.pair = true; }
    if (h.figId) { item.fig = true; item.figId = h.figId; item.w = h.w || 0; item.h = h.h || 0; if (h.box) { item.box = h.box; } }
    return R(p).hl.get().then(function (snap) {
      var items = snap.exists && snap.data().items ? snap.data().items : [];
      return App.setDoc(R(p).hl, { items: items.concat([item]) });
    }).then(function () { return item; });
  }
  /* ---------- 그림 · 표 캡처: the picture lives in its own doc research/lit_<p>_fig_<id> = { img (data URL), w, h }
     (one doc each, so the 모은 문장 list stays small); the 모은 문장 item keeps fig, figId, caption in text ---------- */
  var FIG = {};
  function figRef(p, id) { return App.doc("research/lit_" + p + "_fig_" + id); }
  function loadFig(p, id) {
    if (FIG[id]) { return Promise.resolve(FIG[id]); }
    return figRef(p, id).get().then(function (snap) { var d = snap.exists ? snap.data() : null; if (d && d.img) { FIG[id] = d; } return d; });
  }
  function dataUrlBlob(url) {
    var m = /^data:([^;]+);base64,(.*)$/.exec(url || "");
    if (!m) { return null; }
    var bin = atob(m[2]), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) { arr[i] = bin.charCodeAt(i); }
    return new Blob([arr], { type: m[1] });
  }
  /* copy a picture to the clipboard as PNG (Chrome · Edge); false when the browser can't */
  function copyImage(url) {
    if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) { return Promise.resolve(false); }
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () {
        var cv = document.createElement("canvas"); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
        cv.getContext("2d").drawImage(im, 0, 0);
        cv.toBlob(function (b) { navigator.clipboard.write([new window.ClipboardItem({ "image/png": b })]).then(function () { res(true); }, function () { res(false); }); }, "image/png");
      };
      im.onerror = function () { res(false); };
      im.src = url;
    });
  }
  /* crop a rectangle (CSS px of the page) out of a rendered page canvas → data URL small enough for one Firestore doc */
  function cropCanvas(cv, cssW, x, y, w, h) {
    var k = cv.width / cssW;
    var sx = Math.max(0, Math.round(x * k)), sy = Math.max(0, Math.round(y * k));
    var sw = Math.min(cv.width - sx, Math.round(w * k)), sh = Math.min(cv.height - sy, Math.round(h * k));
    var scale = Math.min(1, 1800 / sw);
    for (var tries = 0; tries < 6; tries++) {
      var out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(sw * scale)); out.height = Math.max(1, Math.round(sh * scale));
      var g = out.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, out.width, out.height);
      g.drawImage(cv, sx, sy, sw, sh, 0, 0, out.width, out.height);
      var url = out.toDataURL("image/png");
      if (url.length > 650000) { url = out.toDataURL("image/jpeg", 0.9); }
      if (url.length <= 650000 || tries === 5) { return { img: url, w: out.width, h: out.height }; }
      scale *= 0.75;
    }
  }
  function saveFigure(p, fig, ctx) {
    var id = H.uid();
    FIG[id] = { img: fig.img, w: fig.w, h: fig.h };
    return App.setDoc(figRef(p, id), { img: fig.img, w: fig.w, h: fig.h, paperId: ctx.paperId, page: ctx.page || null })
      .then(function () { return addHighlight(p, { paperId: ctx.paperId, page: ctx.page, section: ctx.section, text: ctx.caption || "그림 · 표", memo: "", figId: id, w: fig.w, h: fig.h, box: fig.box }); });
  }
  function updateHighlights(p, fn) {
    return R(p).hl.get().then(function (snap) {
      var items = snap.exists && snap.data().items ? snap.data().items : [];
      return App.setDoc(R(p).hl, { items: fn(items) });
    });
  }

  /* JSON made by Claude Code → papers + summaries (+ translation). Highlights are kept. */
  /* opts.keepCur: don't switch to the imported paper; opts.since (ms): skip a paper whose summary was saved on the site after that */
  function importJson(p, data, opts) {
    opts = opts || {};
    var list = data && (Array.isArray(data.papers) ? data.papers : (data.paper ? [Object.assign({}, data.paper, { summary: data.summary, translation: data.translation })] : null));
    if (!list || !list.length) { return Promise.reject(new Error("선행 논문 분석 파일이 아니에요 ('paper' 또는 'papers' 항목이 없어요).")); }
    return R(p).list.get().then(function (snap) {
      var papers = snap.exists && snap.data().papers ? snap.data().papers.slice() : [];
      var writes = [], lastId = "";
      list.forEach(function (src) {
        var info = {};
        ["authors", "year", "title", "journal", "volume", "issue", "pages", "doi", "lang", "file", "offset"].forEach(function (k) { if (src[k] !== undefined && src[k] !== null && src[k] !== "") { info[k] = src[k]; } });
        if (typeof info.authors === "string") { info.authors = info.authors.split(/\n|;/).map(function (s) { return s.trim(); }).filter(Boolean); }
        var t = norm(info.title).toLowerCase(), doi = String(info.doi || "").toLowerCase();
        var hit = papers.filter(function (x) {
          return (src.id && x.id === src.id) || (doi && String(x.doi || "").toLowerCase() === doi) || (t && norm(x.title).toLowerCase() === t) || (info.file && x.file === info.file);
        })[0];
        var id, nowIso = new Date().toISOString();
        if (hit && hit.file && info.file && info.file !== hit.file && fitsName(hit.file, Object.assign({}, hit, info))) { delete info.file; }
        if (hit) { id = hit.id; Object.assign(hit, info); if (!hit.jsonAt) { hit.jsonAt = nowIso; } }
        else { id = String(src.id || H.uid()).replace(/[^A-Za-z0-9_-]/g, ""); papers.push(Object.assign({ id: id, addedAt: nowIso, jsonAt: nowIso }, info)); }
        var body = {};
        if (src.summary) { body.summary = src.summary; }
        if (Array.isArray(src.translation)) { body.translation = src.translation; }
        if (Object.keys(body).length) {
          var ref = R(p).paper(id), put = function () { return ref.set(Object.assign(body, body.summary ? { updatedAt: new Date().toISOString() } : {}), { merge: true }); };
          /* a file with only a translation can't undo a summary I edited on the site, so it is always read */
          writes.push(hit && opts.since && body.summary ? ref.get().then(function (snap) {
            var at = snap.exists && Date.parse(snap.data().updatedAt || "");
            return at && at > opts.since ? null : put();
          }) : put());
        }
        lastId = id;
      });
      writes.push(savePapers(p, papers));
      return Promise.all(writes).then(function () { if (!opts.keepCur) { setCur(p, lastId, sideOf(papers.filter(function (x) { return x.id === lastId; })[0])); } return list.length; });
    });
  }

  /* ---------- Word (.docx) — built here with JSZip, nothing uploaded ---------- */
  function xmlEsc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  /* blocks: { kind: "title"|"h2"|"h3"|"p"|"ref"|"small"|"bullet", runs: [{ text, italic, bold, small, color }] | text } · "table" · "toc" · "newpage" · "image" */
  function stylesXml() {
    var KF = '<w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕" w:cs="맑은 고딕"/>', LN = "4F81BD";
    function ps(id, name, ppr, rpr) { return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>' + ppr + "</w:pPr><w:rPr>" + rpr + "</w:rPr></w:style>"; }
    function line(k, sz) { return "<w:" + k + ' w:val="single" w:sz="' + (sz || 8) + '" w:space="0" w:color="' + LN + '"/>'; }
    var navy = '<w:b/><w:color w:val="1F3864"/>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' + KF + '<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      ps("Title", "Title", '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="' + LN + '"/></w:pBdr><w:spacing w:after="300" w:line="264" w:lineRule="auto"/>', navy + '<w:sz w:val="36"/>') +
      ps("Heading1", "heading 1", '<w:keepNext/><w:keepLines/><w:spacing w:before="480" w:after="40"/><w:outlineLvl w:val="0"/>', navy + '<w:sz w:val="28"/>') +
      ps("Heading2", "heading 2", '<w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="20"/><w:outlineLvl w:val="1"/>', navy + '<w:sz w:val="24"/>') +
      ps("ListBullet", "List Bullet", '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>', "") +
      ps("LitBullet2", "글머리표 2", '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>', "") +
      ps("LitSmall", "작은 글", '<w:spacing w:after="60"/>', '<w:color w:val="595959"/><w:sz w:val="19"/>') +
      ps("LitRef", "참고문헌", '<w:ind w:left="454" w:hanging="454"/>', '<w:sz w:val="19"/>') +
      '<w:style w:type="table" w:styleId="LitGrid"><w:name w:val="정리 표"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblStyleRowBandSize w:val="1"/><w:tblBorders>' + line("top") + line("left") + line("bottom") + line("right") + line("insideH") + line("insideV") + '</w:tblBorders></w:tblPr>' +
      '<w:tblStylePr w:type="firstRow"><w:tcPr><w:tcBorders>' + line("bottom", 18) + '</w:tcBorders></w:tcPr></w:tblStylePr><w:tblStylePr w:type="band1Horz"><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="D3DFEE"/></w:tcPr></w:tblStylePr></w:style></w:styles>';
  }
  var NUMBERING = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="–"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="300"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
  function docxXml(blocks) {
    /* the look of the user's own "IAS_분석방법론_정리.docx": navy title with a line under it, numbered headings (1. → 1.1),
       body text, real bullets, light-blue grid tables, small hanging references. The styles are real Word styles (STYLES below) */
    var P = {
      title: '<w:pStyle w:val="Title"/>', h2: '<w:pStyle w:val="Heading1"/>', h3: '<w:pStyle w:val="Heading2"/>', p: "",
      bullet: '<w:pStyle w:val="ListBullet"/>', bullet2: '<w:pStyle w:val="LitBullet2"/>', group: '<w:pStyle w:val="ListBullet"/><w:keepNext/>', small: '<w:pStyle w:val="LitSmall"/>', ref: '<w:pStyle w:val="LitRef"/>'
    };
    var n1 = 0, n2 = 0;
    function headNo(kind) {
      if (kind === "h2") { n1 += 1; n2 = 0; return n1 + ". "; }
      if (kind === "h3" && n1) { n2 += 1; return n1 + "." + n2 + " "; }
      return "";
    }
    /* { kind: "table", head: [..], rows: [[..]], widths: [twips] } */
    function tableXml(b) {
      function row(cells, head) {
        return "<w:tr><w:trPr><w:cantSplit/>" + (head ? "<w:tblHeader/>" : "") + "</w:trPr>" + cells.map(function (t, i) {
          return '<w:tc><w:tcPr><w:tcW w:w="' + b.widths[i] + '" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="40" w:line="276" w:lineRule="auto"/></w:pPr><w:r><w:rPr>' + (head || !i ? "<w:b/>" : "") + '<w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(t) + "</w:t></w:r></w:p></w:tc>";
        }).join("") + "</w:tr>";
      }
      return '<w:tbl><w:tblPr><w:tblStyle w:val="LitGrid"/><w:tblW w:w="' + b.widths.reduce(function (x, y) { return x + y; }, 0) + '" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>' +
        b.widths.map(function (x) { return '<w:gridCol w:w="' + x + '"/>'; }).join("") + "</w:tblGrid>" + row(b.head, true) + b.rows.map(function (r) { return row(r, false); }).join("") + "</w:tbl><w:p/>";
    }
    /* 목차: "05  큰 제목" with small gray "서론 · 방법" under the title, no dotted line. The number is Word's own page number
       (PAGEREF, filled in when Word opens the file), so it is never made up here; the gaps shrink so the list stays on one page */
    var marks = 0, tocN = blocks.filter(function (b) { return b.kind === "toc"; }).length;
    /* rough height of the list: long titles take two lines; many papers → smaller type */
    var tight = tocN > 8, lh = tight ? 380 : 500, tocH = 0;
    blocks.forEach(function (b) {
      if (b.kind !== "toc") { return; }
      var w = 0; String(b.runs).split("").forEach(function (ch) { w += ch.charCodeAt(0) > 255 ? 1 : 0.58; });
      tocH += (tight ? 560 : 690) + (Math.ceil(w / (tight ? 31 : 27)) - 1) * (tight ? 460 : 540) + (b.sub ? 330 : 0);
    });
    var gap = Math.max(60, Math.min(520, Math.floor((10700 - tocH) / Math.max(1, tocN))));
    function run(rpr, inner) { return "<w:r><w:rPr>" + rpr + "</w:rPr>" + inner + "</w:r>"; }
    function tocXml(b) {
      var num = '<w:b/><w:sz w:val="' + (tight ? 32 : 40) + '"/>', fc = function (t) { return run(num, '<w:fldChar w:fldCharType="' + t + '"/>'); };
      return '<w:p><w:pPr>' + (b.sub ? "<w:keepNext/>" : "") + '<w:tabs><w:tab w:val="left" w:pos="1080"/></w:tabs><w:spacing w:before="' + gap + '" w:after="0" w:line="' + lh + '" w:lineRule="atLeast"/><w:ind w:left="1080" w:hanging="1080"/></w:pPr>' +
        fc("begin") + run(num, '<w:instrText xml:space="preserve"> PAGEREF ' + b.mark + ' \\# "00" \\h </w:instrText>') + fc("separate") + run(num, "<w:t>–</w:t>") + fc("end") +
        run("", "<w:tab/>") + run('<w:b/><w:sz w:val="' + (tight ? 24 : 28) + '"/>', '<w:t xml:space="preserve">' + xmlEsc(b.runs) + "</w:t>") + "</w:p>" +
        (b.sub ? '<w:p><w:pPr><w:spacing w:after="0"/><w:ind w:left="1080"/></w:pPr>' + run('<w:sz w:val="18"/><w:color w:val="7F7F7F"/>', '<w:t xml:space="preserve">' + xmlEsc(b.sub) + "</w:t>") + "</w:p>" : "");
    }
    var body = blocks.map(function (b) {
      if (b.kind === "toc") { return tocXml(b); }
      if (b.kind === "table") { return tableXml(b); }
      if (b.kind === "newpage") { return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; }
      var runs = typeof b.runs === "string" ? [{ text: b.runs }] : (b.runs || []), no = headNo(b.kind);
      if (no) { runs = [{ text: no }].concat(runs); }
      var rs = runs.map(function (r) {
        var rpr = (r.bold ? "<w:b/>" : "") + (r.italic ? "<w:i/>" : "") + (r.color ? '<w:color w:val="' + r.color + '"/>' : "") + (r.small ? '<w:sz w:val="19"/>' : "");
        return String(r.text).split("\n").map(function (line, i) {
          return "<w:r>" + (rpr ? "<w:rPr>" + rpr + "</w:rPr>" : "") + (i ? "<w:br/>" : "") + '<w:t xml:space="preserve">' + xmlEsc(line) + "</w:t></w:r>";
        }).join("");
      }).join("");
      if (b.kind === "image") {
        if (!b.rid) { return ""; }
        /* px at 96 dpi → EMU, no wider than the text column (about 16.4 cm) */
        var cx = Math.round((b.w || 600) * 9525), cy = Math.round((b.h || 400) * 9525), maxCx = 5900000 - (b.ind || 0) * 635;
        if (cx > maxCx) { cy = Math.round(cy * maxCx / cx); cx = maxCx; }
        rs = '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + b.n + '" name="그림 ' + b.n + '"/>' +
          '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:nvPicPr><pic:cNvPr id="' + b.n + '" name="' + b.file + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + b.rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
          '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
        return '<w:p><w:pPr><w:spacing w:before="80" w:after="160"/>' + (b.ind ? '<w:ind w:left="' + b.ind + '"/>' : "") + "</w:pPr>" + rs + "</w:p>";
      }
      if (b.mark) { marks += 1; rs = '<w:bookmarkStart w:id="' + marks + '" w:name="' + b.mark + '"/>' + rs + '<w:bookmarkEnd w:id="' + marks + '"/>'; }
      return "<w:p><w:pPr>" + (P[b.kind] || "") + (b.keep ? "<w:keepNext/>" : "") + "</w:pPr>" + rs + "</w:p>";
    }).join("");
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1247" w:right="1247" w:bottom="1247" w:left="1247" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
  }
  /* image blocks: { kind: "image", img (data URL) | load() → Promise of { img, w, h }, w, h } */
  function buildDocx(blocks) {
    return Promise.all(blocks.map(function (b) {
      if (b.kind !== "image" || b.img || !b.load) { return null; }
      return Promise.resolve(b.load()).then(function (d) { if (d && d.img) { b.img = d.img; b.w = b.w || d.w; b.h = b.h || d.h; } }).catch(function () {});
    })).then(function () { return loadLib("JSZip"); }).then(function (JSZip) {
      var z = new JSZip(), add = z.file;
      z.file = function (name, data) { return add.call(z, name, data, { createFolders: false }); };
      /* a 목차 needs Word to fill in the page numbers when it opens the file (Word asks once) */
      var hasToc = blocks.some(function (b) { return b.kind === "toc"; });
      var rels = hasToc ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' : "", n = 0;
      if (hasToc) { z.file("word/settings.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/></w:settings>'); }
      blocks.forEach(function (b) {
        if (b.kind !== "image" || !b.img) { return; }
        var m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(b.img);
        if (!m) { return; }
        n += 1; b.n = n; b.rid = "rIdImg" + n; b.file = "image" + n + (m[1] === "png" ? ".png" : ".jpeg");
        add.call(z, "word/media/" + b.file, m[2], { base64: true, createFolders: false });
        rels += '<Relationship Id="' + b.rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + b.file + '"/>';
      });
      z.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' + (hasToc ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' : "") + '</Types>');
      z.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      z.file("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' + rels + '</Relationships>');
      z.file("word/styles.xml", stylesXml());
      z.file("word/numbering.xml", NUMBERING);
      z.file("word/document.xml", docxXml(blocks));
      return z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    });
  }
  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = el("a"); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }
  /* onSaved runs after the file is made; b._label = a label that may change meanwhile */
  function wordButton(label, makeBlocks, makeName, onSaved) {
    var b = el("button", "tool-btn lit-word", label || "Word로 저장"); b.type = "button";
    b.addEventListener("click", function () {
      var blocks;
      try { blocks = makeBlocks(); } catch (e) { window.alert(e.message); return; }
      if (!blocks) { return; }
      var old = b.textContent; b.disabled = true;
      if (b._busy) { b._busy(true); } else { b.textContent = "만드는 중…"; }
      buildDocx(blocks).then(function (blob) { saveBlob(blob, makeName()); if (onSaved) { return onSaved(); } })
        .catch(function (err) { window.alert("Word 파일을 만들지 못했어요: " + err.message); })
        .then(function () { b.disabled = false; if (b._busy) { b._busy(false); } else { b.textContent = b._label || old; } });
    });
    return b;
  }
  /* Word only: the same sentence kept twice, or a piece of a longer kept sentence (same paper), is written once.
     Only when every word of it is really inside the longer one, so nothing is lost; its pages, 묶음 and memos move to the longer one */
  function mergeDup(items) {
    function flat(s) { return String(s || "").replace(/[\s“”"]+/g, "").replace(/[.,;:]+$/, ""); }
    function parts(h) { return [h.text, h.orig, h.ko].map(flat).filter(Boolean); }
    var order = items.map(function (h, i) { return { h: h, i: i, f: parts(h) }; });
    order.forEach(function (x) { x.len = x.f.join("").length; });
    var keep = [];
    order.slice().sort(function (a, b) { return b.len - a.len || a.i - b.i; }).forEach(function (x) {
      var into = !x.h.fig && x.f.length ? keep.filter(function (k) {
        return !k.h.fig && k.h.paperId === x.h.paperId && x.f.every(function (t) { return k.f.some(function (u) { return u.indexOf(t) !== -1; }); });
      })[0] : null;
      if (!into) { keep.push(Object.assign(x, { pages: [x.h.page], secs: [], memos: x.h.memo ? [x.h.memo] : [] })); return; }
      if (x.h.page && into.pages.indexOf(x.h.page) === -1) { into.pages.push(x.h.page); }
      if (x.h.section !== into.h.section && into.secs.indexOf(x.h.section) === -1) { into.secs.push(x.h.section); }
      if (x.h.memo && into.memos.indexOf(x.h.memo) === -1) { into.memos.push(x.h.memo); }
    });
    return keep.sort(function (a, b) { return a.i - b.i; }).map(function (k) {
      return Object.assign({}, k.h, { pages: k.pages.filter(Boolean).sort(function (a, b) { return a - b; }), alsoIn: k.secs, memo: k.memos.join(" / ") });
    });
  }
  /* Word only: spacing slips of older saved sentences. Only spaces (and a stray ")." left in front by the drag) change, never a word.
     words = how often each word stands in all saved sentences and translations. "변별 도는" is joined only when "변별도는" is a
     word there and one of the two halves never stands next to anything else, so "문항 변별도" stays as it is */
  function wordStats(p) {
    var o = { n: Object.create(null), next: Object.create(null), prev: Object.create(null) };
    function mark(m, k, v) { (m[k] = m[k] || Object.create(null))[v] = 1; }
    function add(t) {
      var ws = String(t || "").split(/[^가-힣]+/).filter(Boolean);
      ws.forEach(function (w) { o.n[w] = (o.n[w] || 0) + 1; });
      String(t || "").replace(/([가-힣]+)(?= ([가-힣]+))/g, function (m, a, b) { mark(o.next, a, b); mark(o.prev, b, a); return m; });
    }
    st(p).hl.forEach(function (h) { add(h.text); add(h.ko); });
    st(p).papers.forEach(function (x) { (x.translation || []).forEach(function (t) { add(t.ko); }); });
    return o;
  }
  function wordClean(t, o) {
    function stem(w) { return w.replace(/(.)(?:에서는|에서|으로|에는|은|는|이|가|을|를|의|에|로|와|과)$/, "$1"); }
    t = String(t || "").replace(/^[\s).,;:\]]+(?=[^\s\d])/, "").replace(/([가-힣,])\.(?=\d)/g, "$1 .");
    return t.replace(/([가-힣]+) (?=([가-힣]+))/g, function (m, a, b) {
      /* two whole words ("응답 범주") are never joined: one half must be a single syllable, or 하다/되다 */
      if (a.length > 1 && stem(b).length > 1 && !/^[하되]/.test(b)) { return m; }
      return (o.n[a + b] || (stem(a + b).length > a.length && o.n[stem(a + b)])) && (Object.keys(o.next[a] || {}).length < 2 || Object.keys(o.prev[b] || {}).length < 2) ? a : m;
    });
  }
  /* a paper with no 서지 정보 is named by its file: "김승주_2024_한글 …" → title "한글 …", from "김승주 · 2024" */
  function fileName(paper) {
    var who = "", year = paper.year || "", parts = String(paper.title || paper.file || "제목 없음").replace(/\.pdf$/i, "").split("_").map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length > 1) {
      parts = parts.filter(function (s, i) {
        if (/^(19|20)\d\d$/.test(s)) { year = year || s; return false; }
        if (!who && (i === 0 || i === parts.length - 1) && /^[가-힣]{2,4}$/.test(s)) { who = s; return false; }
        return true;
      });
    }
    return { title: parts.join(" ") || paper.title, from: [who, year].filter(Boolean).join(" · ") };
  }
  /* the Korean of a 모은 문장: its translation, or the sentence itself when that is Korean; "" = no Korean yet */
  function koOf(h) { return h.ko || (/[가-힣]/.test(h.text || "") ? h.text : ""); }
  /* opts.pageOnly: the paper is named once above, so each sentence carries only (p. 84); opts.koOnly: no English, except where there is no Korean */
  function hlBlocks(p, items, opts) {
    opts = opts || {};
    items = mergeDup(items);
    function citeFor(paper, h) {
      var also = h.alsoIn && h.alsoIn.length ? " · " + h.alsoIn.join(" · ") + "에도 모음" : "";
      if (!opts.pageOnly) { return apaInText(paper, h.page) + also; }
      var ns = (h.pages && h.pages.length ? h.pages : [h.page]).filter(Boolean).map(function (n) { return paper ? journalPage(paper, n) : n; });
      return (ns.length ? "(" + (ns.length > 1 ? "pp. " : "p. ") + ns.join(", ") + ")" : "") + also;
    }
    var out = [], words = wordStats(p);
    function memoOf(h) { return String(h.memo || "").trim(); }
    SECTIONS.forEach(function (sec) {
      var xs = items.filter(function (h) { return h.section === sec; });
      if (!xs.length) { return; }
      out.push({ kind: "h3", runs: sec });
      xs = inOrder(p, xs);
      xs.forEach(function (h, i) {
        var paper = paperById(p, h.paperId), memo = memoOf(h);
        /* the same memo on sentences in a row is written once, as a bold line with those sentences under it;
           a short memo on one sentence leads it in bold; a long one goes under it */
        var same = memo && ((i && memoOf(xs[i - 1]) === memo) || (i + 1 < xs.length && memoOf(xs[i + 1]) === memo));
        if (same && !(i && memoOf(xs[i - 1]) === memo)) { out.push({ kind: "group", runs: [{ text: memo, bold: true }] }); }
        var lead = memo && !same && memo.length <= 30 && memo.indexOf("\n") === -1;
        var text = h.fig ? String(h.text || "").replace(/ ?\(PDF \d+쪽\)$/, "") || "그림 · 표" : wordClean(opts.koOnly ? koOf(h) || "[번역 없음] " + h.text : h.text, words);
        if (h.fig && text.indexOf("그림 · 표") !== 0) { text = "그림 · 표: " + text; }
        var runs = (lead ? [{ text: memo.replace(/\.$/, "") + ". ", bold: true }] : []).concat([{ text: text + " " }, { text: citeFor(paper, h), color: "7F7F7F" }]);
        if (h.orig && !opts.koOnly) { runs.push({ text: "\n원문: " + h.orig, small: true, color: "7F7F7F" }); }
        if (h.ko && !opts.koOnly) { runs.push({ text: "\n번역: " + wordClean(h.ko, words), small: true, color: "595959" }); }
        if (memo && !same && !lead) { runs.push({ text: "\n메모. ", bold: true }, { text: memo }); }
        out.push({ kind: same ? "bullet2" : "bullet", runs: runs, keep: !!h.fig });
        if (h.fig) { out.push({ kind: "image", ind: same ? 720 : 360, w: Math.round((h.w || 1200) / 2), h: Math.round((h.h || 800) / 2), load: function () { return loadFig(p, h.figId); } }); }
      });
    });
    return out;
  }

  /* ---------- shared header: tabs + paper bar ---------- */
  function tabsFor(view, p, which) {
    var b = PROJ[p].base;
    App.rkit.pageTabs(view, [b, b + "-tr", b + "-hl"], which === "an" ? b : b + "-" + which);
  }
  /* [요약 불러오기 (JSON)] — a button + hidden file input; messages go to statusEl() */
  function jsonButton(p, statusEl) {
    var wrap = el("span", "lit-json");
    var jsonIn = el("input"); jsonIn.type = "file"; jsonIn.accept = ".json,application/json"; jsonIn.hidden = true; jsonIn.className = "lit-json-input";
    var jsonBtn = el("button", "tool-btn", "요약 불러오기 (JSON)"); jsonBtn.type = "button";
    jsonBtn.addEventListener("click", function () { jsonIn.click(); });
    jsonIn.addEventListener("change", function () {
      var f = jsonIn.files && jsonIn.files[0];
      if (!f) { return; }
      f.text().then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (e) { throw new Error("JSON 형식이 아니에요: " + e.message); }
        if (data.project && data.project !== p && !window.confirm("이 파일은 '" + (PROJ[data.project] ? PROJ[data.project].name : data.project) + "'용이에요. 그래도 '" + PROJ[p].name + "'에 넣을까요?")) { return null; }
        return importJson(p, data);
      }).then(function (n) { if (n && statusEl()) { statusEl().textContent = "불러오기 완료 · 논문 " + n + "편 (모은 문장은 그대로예요)"; } })
        .catch(function (err) { window.alert("불러오기 실패: " + err.message); })
        .then(function () { jsonIn.value = ""; });
    });
    wrap.appendChild(jsonBtn); wrap.appendChild(jsonIn);
    return wrap;
  }

  /* papers: a drop-down (번역 탭) or a 10-row list (분석 탭, opts.list). onChange(paper) runs whenever the list or the choice changes */
  function paperBar(view, p, opts) {
    var side = opts.side === "en" ? "en" : "ko", SL = slot(p, side);
    function here() { return st(p).papers.filter(function (x) { return sideOf(x) === side; }); }
    var c = ui.card(view, { tab: "Papers", tone: "t-1", title: opts.list ? "논문 목록" : "논문", wide: true });
    c.el.classList.add("lit-bar");
    var row = el("div", "lit-bar-row");
    var sel = null, plist = null;
    if (opts.list) {
      plist = el("div", "lit-plist lit-fs"); plist.setAttribute("role", "listbox"); plist.setAttribute("aria-label", "논문 고르기");
    } else {
      sel = el("select", "lit-select"); sel.setAttribute("aria-label", "논문 고르기");
      row.appendChild(sel);
    }
    var tools = el("div", "lit-bar-tools");
    row.appendChild(tools);
    c.body.appendChild(row);
    var status = opts.status || el("p", "hint lit-status");
    if (!opts.status) { c.body.appendChild(status); }
    var infoBox = el("div", "lit-info"); infoBox.hidden = true;
    c.body.appendChild(infoBox);
    if (plist) { c.body.appendChild(plist); }

    if (opts.json !== false) { tools.appendChild(jsonButton(p, function () { return status; })); }
    var infoBtn = el("button", "tool-btn lit-info-btn", "서지 정보"); infoBtn.type = "button";
    infoBtn.addEventListener("click", function () { infoBox.hidden = !infoBox.hidden; if (!infoBox.hidden) { drawInfo(); } });
    tools.appendChild(infoBtn);
    if (opts.word) { tools.appendChild(opts.word); }

    if (sel) {
      sel.addEventListener("change", function () {
        setCur(p, sel.value, side);
        infoBox.hidden = true;
        fire();
      });
    }
    function choose(id) { setCur(p, id, side); if (sel) { sel.value = id; } infoBox.hidden = true; drawList(); fire(); }
    function drawList() {
      if (!plist) { return; }
      clear(plist);
      var papers = here();
      if (!papers.length) { plist.appendChild(ui.empty("아직 " + (side === "en" ? "해외" : "한국") + " 논문이 없어요. 위의 [PDF 열기]나 요약 JSON으로 시작하세요.")); return; }
      papers.forEach(function (x) {
        var r = el("button", "lit-prow" + (x.id === SL.cur ? " active" : "")); r.type = "button";
        r.setAttribute("role", "option"); r.setAttribute("aria-selected", x.id === SL.cur ? "true" : "false"); r.setAttribute("data-id", x.id);
        var hasAu = (x.authors || []).filter(Boolean).length;
        r.appendChild(el("span", "lit-prow-cite", hasAu ? apaInText(Object.assign({}, x, { offset: 0 }), null).slice(1, -1) : "저자 미입력"));
        var tt = el("span", "lit-prow-title", x.title || x.file || "제목 없음"); tt.title = x.title || x.file || "";
        r.appendChild(tt);
        r.appendChild(jsonDay(x));
        var n = st(p).hl.filter(function (h) { return h.paperId === x.id; }).length;
        r.appendChild(el("span", "lit-prow-n", n ? "문장 " + n : ""));
        r.addEventListener("click", function () { if (x.id !== SL.cur) { choose(x.id); } });
        plist.appendChild(r);
      });
    }
    function current() { return paperById(p, SL.cur); }
    function fire() {
      var paper = current();
      infoBtn.disabled = !paper;
      opts.onChange(paper);
    }
    function drawInfo() {
      clear(infoBox);
      var paper = current();
      if (!paper) { infoBox.hidden = true; return; }
      var f = el("form", "lit-info-form");
      /* main path: paste the APA reference from Google Scholar */
      var pasteLab = el("label", "lit-f wide lit-apa-paste");
      pasteLab.appendChild(el("span", "f-label", "구글 스콜라에서 논문 아래 [인용] → APA를 복사해 여기에 붙여 넣으세요"));
      var paste = el("textarea", "lit-apa-in"); paste.rows = 3;
      paste.placeholder = "Forrest, S., Eatough, V., & Shevlin, M. (2005). Measuring adult indirect aggression … Aggressive Behavior, 31(1), 84-97.";
      pasteLab.appendChild(paste); f.appendChild(pasteLab);
      var pasteMsg = el("p", "hint lit-apa-msg", ""); f.appendChild(pasteMsg);
      var more = el("details", "lit-f wide lit-info-more");
      more.appendChild(el("summary", "", "직접 고치기 (저자 · 연도 · 학술지 · 쪽 등)"));
      /* 논문 제목: always visible at the top, so it can be fixed without opening 직접 고치기 */
      var top = el("div", "lit-info-grid lit-info-top");
      f.insertBefore(top, f.firstChild);
      var grid = el("div", "lit-info-grid"); more.appendChild(grid);
      var FIELDS = [
        { k: "authors", l: "저자 (한 줄에 한 명, 예: Forrest, S.)", area: true },
        { k: "year", l: "연도" }, { k: "title", l: "논문 제목", wide: true }, { k: "journal", l: "학술지", wide: true },
        { k: "volume", l: "권" }, { k: "issue", l: "호" }, { k: "pages", l: "쪽 (예: 84-97)" }, { k: "doi", l: "DOI" },
        { k: "offset", l: "PDF 1쪽 = 논문 몇 쪽 − 1 (비우면 '쪽'의 첫 쪽으로 계산)" }
      ];
      var inputs = {};
      var langLab = el("label", "lit-f lit-f-lang");
      langLab.appendChild(el("span", "f-label", "어느 탭의 논문"));
      var langSel = el("select", "lit-lang-sel");
      [["ko", "한국 논문"], ["en", "해외 논문"]].forEach(function (o) { var op = el("option", "", o[1]); op.value = o[0]; langSel.appendChild(op); });
      langSel.value = sideOf(paper);
      langLab.appendChild(langSel); top.appendChild(langLab);
      FIELDS.forEach(function (fd) {
        var lab = el("label", "lit-f" + (fd.wide || fd.area ? " wide" : ""));
        lab.appendChild(el("span", "f-label", fd.l));
        var inp = fd.area ? el("textarea") : el("input");
        if (fd.area) { inp.rows = 3; inp.value = (paper.authors || []).join("\n"); }
        else { inp.value = paper[fd.k] === undefined || paper[fd.k] === null ? "" : String(paper[fd.k]); }
        inputs[fd.k] = inp; lab.appendChild(inp); (fd.k === "title" ? top : grid).appendChild(lab);
      });
      f.appendChild(more);
      paste.addEventListener("input", function () {
        var v = paste.value.trim();
        if (!v) { pasteMsg.textContent = ""; return; }
        var r = parseApa(v);
        if (!r) { pasteMsg.textContent = "APA 형식으로 읽지 못했어요. 연도가 (2005)처럼 괄호 안에 있는지 확인하거나, 아래 [직접 고치기]로 넣어 주세요."; pasteMsg.classList.add("bad"); return; }
        pasteMsg.classList.remove("bad");
        inputs.authors.value = (r.authors || []).join("\n");
        ["year", "title", "journal", "volume", "issue", "pages", "doi"].forEach(function (k) { if (k === "doi" && !r.doi) { return; } inputs[k].value = r[k] || ""; });
        pasteMsg.textContent = "읽었어요 · 저자 " + (r.authors || []).length + "명" + (r.pages ? " · 쪽 " + r.pages : " · 쪽 번호 없음(인용 쪽은 PDF 쪽으로 계산돼요)") + ". 아래 미리 보기를 확인하고 [저장]을 누르세요.";
        preview();
      });
      var acts = el("div", "lit-f wide lit-info-acts");
      var save = el("button", "tool-btn", "저장"); save.type = "submit";
      var del = el("button", "tool-btn lit-danger", "이 논문 지우기"); del.type = "button";
      acts.appendChild(save); acts.appendChild(del); f.appendChild(acts);
      var prev = el("div", "lit-info-prev"); f.appendChild(prev);
      function preview() { clear(prev); prev.appendChild(el("span", "f-label", "APA 참고문헌 미리 보기")); prev.appendChild(refEl(collect())); }
      function collect() {
        var x = Object.assign({}, paper);
        FIELDS.forEach(function (fd) {
          var v = inputs[fd.k].value.trim();
          if (fd.k === "authors") { x.authors = v.split("\n").map(function (s) { return s.trim(); }).filter(Boolean); }
          else { x[fd.k] = v; }
        });
        if (langSel.value !== sideOf(paper) || x.lang) { x.lang = langSel.value; }
        return x;
      }
      f.addEventListener("input", preview); preview();
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var x = collect();
        var moved = sideOf(x) !== side;
        savePapers(p, st(p).papers.map(function (y) { return y.id === x.id ? x : y; })).then(function () { status.textContent = moved ? "'" + paperLabel(x) + "'을(를) " + (side === "en" ? "한국" : "해외") + " 논문 분석으로 옮겼어요." : "서지 정보를 저장했어요."; infoBox.hidden = true; });
      });
      del.addEventListener("click", function () {
        var n = st(p).hl.filter(function (h) { return h.paperId === paper.id; }).length;
        if (!window.confirm("'" + paperLabel(paper) + "'을(를) 지울까요? 요약 · 번역" + (n ? "과 모은 문장 " + n + "개" : "") + "도 함께 지워져요.")) { return; }
        Promise.all([
          savePapers(p, st(p).papers.filter(function (y) { return y.id !== paper.id; })),
          R(p).paper(paper.id).delete(), forgetPdf(p, paper.id),
          n ? updateHighlights(p, function (items) { return items.filter(function (h) { return h.paperId !== paper.id; }); }) : null
        ]).then(function () { setCur(p, "", side); infoBox.hidden = true; status.textContent = "논문을 지웠어요."; });
      });
      infoBox.appendChild(f);
      paste.focus();
    }

    App.watchDoc(R(p).list, function (d) {
      var papers = (d && d.papers ? d.papers : []).slice().sort(function (a, b) { return String(b.addedAt || "").localeCompare(String(a.addedAt || "")); });
      st(p).papers = papers;
      var mine = paperById(p, SL.cur);
      if (!mine || sideOf(mine) !== side) { var hs0 = here(); setCur(p, hs0[0] ? hs0[0].id : "", side); }
      papers = here();
      if (sel) {
        clear(sel);
        if (!papers.length) { var o = el("option", "", "아직 논문이 없어요 — PDF를 열거나 요약 JSON을 불러오세요"); o.value = ""; sel.appendChild(o); }
        papers.forEach(function (x) { var o2 = el("option", "", paperLabel(x)); o2.value = x.id; sel.appendChild(o2); });
        sel.value = SL.cur;
      }
      drawList();
      if (!infoBox.hidden) { drawInfo(); }
      fire();
    });
    App.watchDoc(R(p).hl, function (d) { st(p).hl = d && d.items ? d.items : []; drawList(); if (opts.onHl) { opts.onHl(st(p).hl); } });
    return { side: side, status: status, current: current, openInfo: function () { if (current()) { infoBox.hidden = false; drawInfo(); c.el.scrollIntoView({ behavior: "smooth", block: "start" }); } },
      select: function (id) { setCur(p, id, side); if (sel) { sel.value = id; } drawList(); fire(); } };
  }

  /* one collected sentence (used by the 분석 side panel and the 모은 문장 tab). opts.onGo(h) → jump to its PDF page */
  function hlItem(p, h, opts) {
    opts = opts || {};
    var paper = paperById(p, h.paperId);
    var d = el("div", "lit-hl-item" + (h.fig ? " lit-hl-fig" : "")); d.setAttribute("data-id", h.id);
    var figImg = null;
    if (h.fig) {
      d.appendChild(el("div", "lit-hl-text", "🖼 " + h.text));
      var fb = el("button", "lit-fig-thumb"); fb.type = "button"; fb.title = "크게 보기 / 작게 보기";
      figImg = el("img"); figImg.alt = h.text; figImg.loading = "lazy";
      fb.appendChild(figImg);
      fb.addEventListener("click", function () { d.classList.toggle("big"); });
      d.appendChild(fb);
      loadFig(p, h.figId).then(function (f) { if (f && f.img) { figImg.src = f.img; } else { fb.replaceWith(el("div", "hint", "그림을 불러오지 못했어요.")); } });
    } else {
      d.appendChild(el("div", "lit-hl-text", "“" + h.text + "”"));
    }
    if (opts.isNew) { var nt = el("span", "lit-hl-new", "새 문장"); nt.title = "아직 Word로 저장하지 않은 문장"; d.insertBefore(nt, d.firstChild); }
    /* 모은 문장 tab: a box to tick instead of the bullet */
    if (opts.pick) {
      var pl = el("label", "lit-hl-picklab"), pi = el("input", "lit-hl-pick"); pi.type = "checkbox"; pi.checked = opts.pick.on(h.id);
      pi.setAttribute("aria-label", "이 문장 고르기: " + String(h.text || "").slice(0, 40));
      pi.addEventListener("change", function () { opts.pick.set([h.id], pi.checked); });
      pl.appendChild(pi); d.classList.add("pickable"); d.insertBefore(pl, d.firstChild);
    }
    var draft = EDIT[h.id];
    if (draft) { d.classList.add("editing"); d.appendChild(editBox()); }
    if (h.orig && !draft) { d.appendChild(el("div", "lit-hl-orig", "원문 · " + h.orig)); }
    if (h.ko && !draft) { d.appendChild(el("div", "lit-hl-orig lit-hl-ko", "번역 · " + h.ko)); }
    function redraw() { d.replaceWith(hlItem(p, h, opts)); }
    function startEdit() {
      if (!EDIT[h.id]) { EDIT[h.id] = { text: h.text || "", orig: h.orig || "", ko: h.ko || "" }; }
      var nd = hlItem(p, h, opts); d.replaceWith(nd);
      var t0 = nd.querySelector(".lit-hl-edit-text"); if (t0) { t0.focus(); }
    }
    /* the sentence (and its 원문 / 번역) in boxes: [저장] keeps it, [취소] or Esc leaves it as it was */
    function editBox() {
      var box = el("div", "lit-hl-editbox");
      function area(k, cls, label) {
        var lab = el("label", "lit-f wide");
        lab.appendChild(el("span", "f-label", label));
        var ta = el("textarea", cls); ta.rows = k === "text" ? 3 : 2; ta.value = draft[k];
        ta.addEventListener("input", function () { draft[k] = ta.value; });
        ta.addEventListener("keydown", function (e) {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
        });
        lab.appendChild(ta); box.appendChild(lab);
      }
      area("text", "lit-hl-edit-text", h.fig ? "그림 설명" : "문장");
      if (h.orig) { area("orig", "lit-hl-edit-orig", "원문"); }
      if (h.ko) { area("ko", "lit-hl-edit-ko", "번역"); }
      var acts = el("div", "lit-hl-edit-acts");
      var ok = el("button", "tool-btn lit-hl-edit-save", "저장"), no = el("button", "tool-btn lit-hl-edit-cancel", "취소");
      ok.type = no.type = "button";
      acts.appendChild(ok); acts.appendChild(no); acts.appendChild(el("span", "hint", "Ctrl + Enter 저장 · Esc 취소"));
      box.appendChild(acts);
      function save() {
        var v = String(draft.text || "").trim();
        if (!v) { window.alert("문장이 비어 있어요. 빼려면 × 를 누르세요."); return; }
        var o = String(draft.orig || "").trim(), k = String(draft.ko || "").trim();
        delete EDIT[h.id];
        updateHighlights(p, function (items) {
          return items.map(function (x) {
            if (x.id !== h.id) { return x; }
            var y = Object.assign({}, x, { text: v, editedAt: new Date().toISOString() });
            /* keep what was dragged from the PDF, so the 형광펜 and the jump still find it */
            if (v !== x.text && !x.raw && !x.fig) { y.raw = x.text; }
            if (x.orig) { y.orig = o; }
            if (x.ko) { y.ko = k; }
            return y;
          });
        }).catch(function (e) { EDIT[h.id] = draft; window.alert("저장하지 못했어요: " + e.message); });
      }
      function cancel() { delete EDIT[h.id]; redraw(); }
      ok.addEventListener("click", save); no.addEventListener("click", cancel);
      return box;
    }
    var citeText = opts.pageOnly ? (h.page ? "p. " + journalPage(paper, h.page) : "쪽 없음") : apaInText(paper, h.page) + (paper ? "" : " · 지워진 논문");
    var cite = el(opts.onGo && h.page ? "button" : "div", "lit-hl-cite", citeText);
    if (opts.onGo && h.page) { cite.type = "button"; cite.title = "PDF " + h.page + "쪽으로 가기"; cite.addEventListener("click", function () { opts.onGo(h); }); }
    var textEl = d.querySelector(".lit-hl-text");
    if (textEl && draft) { textEl.hidden = true; }
    if (textEl && !h.fig) { textEl.appendChild(document.createTextNode(" ")); textEl.appendChild(cite); } else { d.appendChild(cite); }
    if (textEl && !draft) { textEl.title = "두 번 누르면 고칠 수 있어요"; textEl.addEventListener("dblclick", function (e) { if (e.target === cite) { return; } var s0 = window.getSelection && window.getSelection(); if (s0 && s0.removeAllRanges) { s0.removeAllRanges(); } startEdit(); }); }
    if (draft && cite.parentNode === textEl) { d.insertBefore(cite, d.querySelector(".lit-hl-editbox")); }
    var meta = el("div", "lit-hl-meta");
    var ss = el("select", "lit-hl-sec"); ss.setAttribute("aria-label", "묶음 바꾸기");
    SECTIONS.forEach(function (s) { var o = el("option", "", s); o.value = s; ss.appendChild(o); });
    ss.value = h.section;
    ss.addEventListener("change", function () { updateHighlights(p, function (items) { return items.map(function (x) { return x.id === h.id ? Object.assign({}, x, { section: ss.value }) : x; }); }); });
    var memo = el("input", "lit-hl-memo"); memo.placeholder = "+ 메모"; memo.value = h.memo || ""; memo.setAttribute("aria-label", "메모");
    memo.addEventListener("change", function () { updateHighlights(p, function (items) { return items.map(function (x) { return x.id === h.id ? Object.assign({}, x, { memo: memo.value.trim() }) : x; }); }); });
    var cp = el("button", "icon-btn", "⧉"); cp.type = "button"; cp.title = h.fig ? "그림 복사 (한글 · Word에 붙여 넣기)" : "인용과 함께 복사";
    cp.addEventListener("click", function () {
      if (!h.fig) { H.copyText("“" + h.text + "” " + apaInText(paper, h.page), cp); return; }
      loadFig(p, h.figId).then(function (f) { return f ? copyImage(f.img) : false; }).then(function (ok0) {
        var old = cp.textContent; cp.textContent = ok0 ? "✓" : "!"; cp.title = ok0 ? "복사했어요" : "이 브라우저는 그림 복사가 안 돼요. ⤓로 받아 주세요.";
        setTimeout(function () { cp.textContent = old; }, 1400);
      });
    });
    var ed = el("button", "icon-btn lit-hl-editbtn", "✎"); ed.type = "button"; ed.title = "문장 고치기"; ed.setAttribute("aria-label", "문장 고치기");
    ed.addEventListener("click", function () { if (EDIT[h.id]) { delete EDIT[h.id]; redraw(); } else { startEdit(); } });
    var del = el("button", "icon-btn", "×"); del.type = "button"; del.title = "삭제";
    del.addEventListener("click", function () {
      if (!window.confirm(h.fig ? "이 그림을 모은 문장에서 뺄까요?" : "이 문장을 모은 문장에서 뺄까요?")) { return; }
      updateHighlights(p, function (items) { return items.filter(function (x) { return x.id !== h.id; }); })
        .then(function () { if (h.fig) { delete FIG[h.figId]; return figRef(p, h.figId).delete(); } });
    });
    if (h.fig) {
      var dl = el("button", "icon-btn", "⤓"); dl.type = "button"; dl.title = "PNG로 받기";
      dl.addEventListener("click", function () {
        loadFig(p, h.figId).then(function (f) {
          var bl = f && dataUrlBlob(f.img);
          if (bl) { saveBlob(bl, "그림_" + fileTag(paper) + "_p" + (h.page || "") + (/jpeg/.test(bl.type) ? ".jpg" : ".png")); }
        });
      });
      cp.figDl = dl;
    }
    meta.appendChild(ss); meta.appendChild(memo); meta.appendChild(ed); meta.appendChild(cp); if (cp.figDl) { meta.appendChild(cp.figDl); } meta.appendChild(del);
    d.appendChild(meta);
    return d;
  }

  /* ---------- 형광펜 모드: the site picks the text itself (no browser selection), so Edge's mini menu never opens.
     Drag, or click the first word and then the last word. Painted with the CSS Custom Highlight API. ---------- */
  var PEN_OK = !!(window.CSS && window.CSS.highlights && window.Highlight && (document.caretRangeFromPoint || document.caretPositionFromPoint));
  var PEN = PEN_OK && H.safeGet("hds_lit_pen") === "1";
  function setPen(on) {
    PEN = !!on && PEN_OK; H.safeSet("hds_lit_pen", PEN ? "1" : "0");
    Array.prototype.forEach.call(document.querySelectorAll(".lit-pen-btn"), penLook);
    Array.prototype.forEach.call(document.querySelectorAll(".lit-pdf-pane, .lit-tr-pane"), function (x) { x.classList.toggle("lit-pen", PEN); });
    var s = window.getSelection && window.getSelection(); if (s) { s.removeAllRanges(); }
    document.dispatchEvent(new CustomEvent("lit-pen"));
  }
  function penLook(b) { b.setAttribute("aria-pressed", PEN ? "true" : "false"); b.textContent = PEN ? "🖍 형광펜 켜짐" : "🖍 형광펜"; }
  function penButton() {
    var b = el("button", "tool-btn lit-pen-btn"); b.type = "button"; b.hidden = !PEN_OK;
    b.title = "켜면 브라우저 메뉴(Copilot · 복사) 없이 글을 골라요: 드래그하거나, 첫 단어와 끝 단어를 차례로 누르세요. 글을 복사(Ctrl+C)하려면 끄세요";
    penLook(b);
    b.addEventListener("click", function () { setPen(!PEN); });
    return b;
  }
  function penPaint(range) {
    if (!PEN_OK) { return; }
    if (range) { window.CSS.highlights.set("lit-pen", new window.Highlight(range)); } else { window.CSS.highlights.delete("lit-pen"); }
  }
  /* the pieces of text that can be picked: PDF text-layer spans, or the visible translation cells */
  function penUnits(root) {
    return Array.prototype.filter.call(root.querySelectorAll(".textLayer span, .lit-tr-ko, .lit-tr-en"), function (x) { return !x.querySelector("span") && x.textContent && x.getClientRects().length; });
  }
  function penCaret(x, y) {
    if (document.caretRangeFromPoint) { var r = document.caretRangeFromPoint(x, y); return r ? { node: r.startContainer, off: r.startOffset } : null; }
    var c = document.caretPositionFromPoint(x, y); return c ? { node: c.offsetNode, off: c.offset } : null;
  }
  function penEdge(unit, end) {
    var w = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT), n, last = null;
    while ((n = w.nextNode())) { if (!end) { return { node: n, off: 0 }; } last = n; }
    return last ? { node: last, off: last.nodeValue.length } : null;
  }
  /* screen point → place in the text; between lines or in a margin it goes to the nearest piece of text */
  function penAt(pane, x, y) {
    function inside(c) { var e = c && c.node.nodeType === 3 && c.node.parentElement; return !!e && pane.contains(e) && !!e.closest(".textLayer span, .lit-tr-ko, .lit-tr-en"); }
    var over = document.elementFromPoint(x, y), hit = over && over.closest && over.closest(".textLayer span, .lit-tr-ko, .lit-tr-en");
    var c = hit && pane.contains(hit) ? penCaret(x, y) : null;
    if (inside(c)) { return c; }
    var root = (over && pane.contains(over) && over.closest(".lit-page, .lit-tr-row")) || pane, best = null;
    penUnits(root).forEach(function (u) {
      var r = u.getBoundingClientRect();
      var dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = dx + dy * 4;
      if (!best || d < best.d) { best = { u: u, r: r, d: d }; }
    });
    if (!best) { return null; }
    var b = best.r;
    if (x >= b.right) { var lc = penCaret(b.right - 1, Math.max(b.top + 1, Math.min(b.bottom - 1, y))); return best.u.classList.contains("lit-tr-ko") || best.u.classList.contains("lit-tr-en") ? (inside(lc) ? lc : penEdge(best.u, true)) : penEdge(best.u, true); }
    if (x <= b.left && !best.u.closest(".lit-tr-row")) { return penEdge(best.u, false); }
    c = penCaret(Math.max(b.left + 1, Math.min(b.right - 1, x)), Math.max(b.top + 1, Math.min(b.bottom - 1, y)));
    return inside(c) && best.u.contains(c.node) ? c : penEdge(best.u, y > b.bottom);
  }
  function penRange(a, b) {
    var r = document.createRange(); r.setStart(a.node, a.off); r.collapse(true);
    if (r.comparePoint(b.node, b.off) < 0) { r.setStart(b.node, b.off); r.setEnd(a.node, a.off); } else { r.setEnd(b.node, b.off); }
    return r;
  }
  /* the whole word (up to the spaces around it) at a place in the text; an old 형광펜 <mark> may split it into several text nodes */
  function penWord(c) {
    var unit = c.node.parentElement.closest(".textLayer span, .lit-tr-ko, .lit-tr-en"), nodes = [], s = "", at = 0, n;
    var w = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT);
    while ((n = w.nextNode())) { if (n === c.node) { at = s.length + c.off; } nodes.push({ n: n, from: s.length }); s += n.nodeValue; }
    var i = at, j = at;
    while (i > 0 && !/\s/.test(s[i - 1])) { i--; }
    while (j < s.length && !/\s/.test(s[j])) { j++; }
    function place(k) { var x = nodes[0]; nodes.forEach(function (y) { if (y.from < k) { x = y; } }); return { node: x.n, off: k - x.from }; }
    return penRange(place(i), place(j));
  }
  function penJoin(a, b) {
    var r = a.cloneRange();
    if (b.compareBoundaryPoints(Range.START_TO_START, a) < 0) { r.setStart(b.startContainer, b.startOffset); }
    if (b.compareBoundaryPoints(Range.END_TO_END, a) > 0) { r.setEnd(b.endContainer, b.endOffset); }
    return r;
  }
  /* text of a range without hidden lines (번역만 hides the English), one line per cell */
  function penText(range) {
    var top = range.commonAncestorContainer, out = "", last = null, n;
    if (top.nodeType === 3) { return range.toString(); }
    var w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    while ((n = w.nextNode())) {
      var cell = n.parentElement.closest(".lit-tr-ko, .lit-tr-en");
      if (!cell || !range.intersectsNode(n) || !cell.getClientRects().length) { continue; }
      if (last && cell !== last) { out += "\n"; }
      out += n.nodeValue.slice(n === range.startContainer ? range.startOffset : 0, n === range.endContainer ? range.endOffset : undefined);
      last = cell;
    }
    return out;
  }

  /* ---------- selection → save popup (PDF text and translation text) ---------- */
  /* pairFn(pending) → { orig } or { ko } (+ pair) : the matching sentence in the other language, from the translation */
  function selectionSaver(pane, p, getContext, pairFn) {
    var pop = el("div", "lit-pop"); pop.hidden = true;
    var popLabel = el("span", "lit-pop-label", "이 문장 저장 →");
    pop.appendChild(popLabel);
    var pending = null;
    /* [＋ 이어서]: a sentence cut by a page or column break — keep this part, drag the rest, both are saved as one */
    var carry = null;
    var carryBar = el("div", "lit-carry"); carryBar.hidden = true;
    var carryText = el("span", "lit-carry-text", "");
    var carryX = el("button", "lit-pop-x", "×"); carryX.type = "button"; carryX.setAttribute("aria-label", "이어 붙이기 그만두기"); carryX.title = "이어 붙이기 그만두기";
    carryX.addEventListener("click", function () { if (penFirst) { penClear(); } else { setCarry(null); } });
    var carryIn = el("div", "lit-carry-in");
    carryIn.appendChild(carryText); carryIn.appendChild(carryX); carryBar.appendChild(carryIn);
    pane.insertBefore(carryBar, pane.firstChild);
    /* 형광펜 모드: the first word I clicked, waiting for the last word */
    var penFirst = null, penOn = false;
    function penClear() { penFirst = null; if (penOn) { penOn = false; penPaint(null); } drawBar(); }
    function penShow(range) { penOn = true; penPaint(range); }
    function setCarry(c) {
      carry = c;
      popLabel.textContent = c ? "이어 붙인 문장 저장 →" : "이 문장 저장 →";
      drawBar();
    }
    function drawBar() {
      var c = carry;
      carryBar.hidden = !c && !penFirst;
      if (penFirst) { carryText.textContent = "첫 단어 “" + penFirst.toString().slice(0, 30) + "” → 끝 단어를 누르세요 (Esc로 취소)"; }
      else if (c) { var tail = c.text.length > 40 ? "…" + c.text.slice(-40) : c.text; carryText.textContent = "이어 붙이는 중 (" + c.parts + "부분) · “" + tail + "” → 나머지를 드래그하세요"; }
    }
    function joinText(a, b) {
      a = String(a || ""); b = String(b || "");
      if (!a) { return b; }
      if (!b) { return a; }
      if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) { return a.slice(0, -1) + b; }
      return tidy(a + " " + b);
    }
    function clearSel() { penClear(); var s = window.getSelection && window.getSelection(); if (s) { s.removeAllRanges(); } }
    SECTIONS.forEach(function (sec) {
      var b = el("button", "chip", sec); b.type = "button"; b.setAttribute("data-sec", sec);
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", function () {
        if (!pending) { return; }
        var h = Object.assign({ section: sec }, pending);
        pending = null; pop.hidden = true; setCarry(null);
        /* clear the selection right away, so the popup doesn't pop back up while saving */
        clearSel();
        addHighlight(p, h);
      });
      pop.appendChild(b);
    });
    var more = el("button", "chip lit-pop-more", "＋ 이어서"); more.type = "button";
    more.title = "문장이 다음 쪽 · 다음 단으로 넘어갈 때: 이 부분을 기억해 두고, 나머지를 드래그하면 한 문장으로 저장해요";
    more.addEventListener("mousedown", function (e) { e.preventDefault(); });
    more.addEventListener("click", function () {
      if (!pending) { return; }
      var c = Object.assign({}, pending, { parts: (carry ? carry.parts : 0) + 1 });
      pending = null; pop.hidden = true; clearSel();
      setCarry(c);
    });
    pop.appendChild(more);
    var x = el("button", "lit-pop-x", "×"); x.type = "button"; x.setAttribute("aria-label", "닫기");
    x.addEventListener("click", function () { pending = null; pop.hidden = true; penClear(); });
    pop.appendChild(x);
    pane.appendChild(pop);
    /* picked = a range chosen in 형광펜 모드; without it, the browser's own selection is read */
    function check(picked) {
      var s = picked ? { anchorNode: picked.startContainer, rangeCount: 1, isCollapsed: picked.collapsed, getRangeAt: function () { return picked; }, toString: function () { return penText(picked); } } : window.getSelection && window.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) { return; }
      var text = selText(s, pane);
      var node = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      if (text.length < 3 || !node || !pane.contains(node)) { return; }
      var ctx = getContext(node);
      if (!ctx) { return; }
      pending = Object.assign({ text: text }, ctx);
      /* the earlier part(s) kept with [＋ 이어서] go in front; the page stays the first part's page */
      if (carry && carry.paperId === ctx.paperId) {
        pending.text = joinText(carry.text, text);
        if (carry.orig || ctx.orig) { pending.orig = joinText(carry.orig, ctx.orig); }
        pending.page = carry.page || ctx.page;
      }
      if (pairFn) { var pr = null; try { pr = pairFn(pending, !!(carry && carry.paperId === ctx.paperId)); } catch (e) { pr = null; } if (pr) { Object.assign(pending, pr); } }
      placePop(s.getRangeAt(0));
    }
    /* put the popup where I let go of the mouse, ABOVE the selected text when there's room,
       so the lines below (where I keep reading and dragging) stay visible */
    var lastX = null;
    function placePop(range) {
      var box = pane.getBoundingClientRect(), all = range.getClientRects ? Array.prototype.filter.call(range.getClientRects(), function (q) { return q.width > 0 && q.height > 0; }) : [];
      var r = range.getBoundingClientRect(), first = all[0] || r, last = all[all.length - 1] || r;
      pop.hidden = false;
      var w = pop.offsetWidth, hgt = pop.offsetHeight;
      var x = lastX !== null ? lastX : last.right;
      var left = Math.max(4, Math.min(x - box.left + pane.scrollLeft - w / 2, pane.scrollLeft + pane.clientWidth - w - 4));
      var above = first.top - box.top - hgt - 8;
      var top = above >= 4 ? above : last.bottom - box.top + 8;
      pop.style.left = left + "px";
      pop.style.top = (top + pane.scrollTop) + "px";
      pop.classList.toggle("below", above < 4);
    }
    /* starting a new drag hides the popup so it never sits on top of the text I'm selecting */
    pane.addEventListener("mousedown", function (e) {
      if (pop.contains(e.target) || e.button !== 0) { return; }
      if (!pop.hidden) { pop.hidden = true; pending = null; if (!penFirst) { penClear(); } }
    });
    pane.addEventListener("mouseup", function (e) { if (PEN || pop.contains(e.target)) { return; } lastX = e.clientX || null; setTimeout(function () { check(); }, 10); });
    pane.addEventListener("keyup", function (e) { if (e.shiftKey && !PEN) { lastX = null; setTimeout(function () { check(); }, 10); } });

    /* ----- 형광펜 모드 ----- */
    pane.classList.toggle("lit-pen", PEN);
    var pd = null, edgeTimer = null;
    function penStop() { pd = null; clearInterval(edgeTimer); edgeTimer = null; }
    function penAlive() { if (penFirst && (penFirst.collapsed || !pane.contains(penFirst.startContainer))) { penClear(); } return penFirst; }
    pane.addEventListener("mousedown", function (e) {
      if (!PEN || e.button !== 0 || pane.classList.contains("lit-capturing") || pop.contains(e.target) || carryBar.contains(e.target)) { return; }
      if (!e.target.closest || !e.target.closest(".lit-page, .lit-tr-row")) { return; }
      /* no browser selection at all → no browser menu. (preventDefault also keeps the focus, so leave the box I was typing in) */
      e.preventDefault();
      var a = document.activeElement; if (a && a !== document.body && a.blur) { a.blur(); }
      var at = penAt(pane, e.clientX, e.clientY); if (!at) { return; }
      pd = { x: e.clientX, y: e.clientY, at: at, mx: e.clientX, my: e.clientY, moved: false, range: null };
      /* dragging past the top or bottom edge keeps scrolling, like a normal drag */
      edgeTimer = setInterval(function () {
        if (!pd || !pd.moved) { return; }
        var b = pane.getBoundingClientRect(), d = pd.my < b.top + 16 ? -14 : pd.my > b.bottom - 16 ? 14 : 0;
        if (d) { pane.scrollTop += d; penDrag(); }
      }, 40);
    });
    function penDrag() {
      var b = pane.getBoundingClientRect();
      var to = penAt(pane, Math.max(b.left + 2, Math.min(b.right - 2, pd.mx)), Math.max(b.top + 2, Math.min(b.bottom - 2, pd.my)));
      if (to && pane.contains(pd.at.node)) { pd.range = penRange(pd.at, to); penShow(pd.range); }
    }
    function penMove(e) {
      if (!PEN) { return; }
      if (pd) {
        pd.mx = e.clientX; pd.my = e.clientY;
        if (!pd.moved && Math.abs(e.clientX - pd.x) + Math.abs(e.clientY - pd.y) < 5) { return; }
        if (!pd.moved) { pd.moved = true; if (penFirst) { penClear(); } }
        penDrag();
      } else if (penFirst && penAlive() && pane.contains(e.target) && !carryBar.contains(e.target)) {
        /* after the first word: show what would be picked up to the word under the mouse */
        var c = penAt(pane, e.clientX, e.clientY); if (c) { penShow(penJoin(penFirst, penWord(c))); }
      }
    }
    function penUp(e) {
      if (!pd) { return; }
      var d = pd; penStop();
      lastX = e.clientX || null;
      if (d.moved) {
        if (d.range && !d.range.collapsed) { check(d.range); }
        if (pop.hidden) { penClear(); }
        return;
      }
      if (!pane.contains(d.at.node)) { return; }
      var w = penWord(d.at); if (w.collapsed) { return; }
      if (!penAlive()) { penFirst = w; penShow(w); drawBar(); return; }
      var r = penJoin(penFirst, w); penFirst = null; drawBar(); penShow(r); check(r);
      if (pop.hidden) { penClear(); }
    }
    function penReset() { penStop(); pending = null; pop.hidden = true; penClear(); }
    document.addEventListener("mousemove", penMove);
    document.addEventListener("mouseup", penUp);
    document.addEventListener("lit-pen", penReset);
    App.unsubs.push(function () { penStop(); if (penOn) { penPaint(null); } document.removeEventListener("mousemove", penMove); document.removeEventListener("mouseup", penUp); document.removeEventListener("lit-pen", penReset); });
    document.addEventListener("keydown", function esc(e) {
      if (!document.body.contains(pane)) { document.removeEventListener("keydown", esc); return; }
      if (e.key !== "Escape") { return; }
      /* the first Esc only puts away what I picked; 크게 보기 stays open */
      if (penFirst || pd || !pop.hidden) { e.stopImmediatePropagation(); }
      if (penFirst && carry) { penClear(); return; }
      penStop(); pending = null; pop.hidden = true; penClear(); setCarry(null);
    });
    return { check: check, pop: pop, clear: penReset, carrying: function () { return !!carry; } };
  }

  /* ---------- PDF viewer ---------- */
  function pdfViewer(parent, p, opts) {
    opts = opts || {};
    var SL = slot(p, opts.side);
    var tools = el("div", "lit-pdf-tools");
    var info = el("span", "count lit-pdf-info", "");
    var zo = el("button", "tool-btn", "−"), zi = el("button", "tool-btn", "+");
    zo.type = zi.type = "button"; zo.setAttribute("aria-label", "작게"); zi.setAttribute("aria-label", "크게");
    var zl = el("span", "count", "100%");
    /* page jump: type a PDF page (1~N) or the journal page printed on the paper (e.g. 87) and press Enter */
    var nav = el("form", "lit-pg-nav"); nav.hidden = true;
    var prev = el("button", "tool-btn lit-pg-prev", "‹"), next = el("button", "tool-btn lit-pg-next", "›");
    prev.type = next.type = "button"; prev.setAttribute("aria-label", "이전 쪽"); next.setAttribute("aria-label", "다음 쪽");
    var pin = el("input", "lit-pg-in"); pin.type = "text"; pin.inputMode = "numeric"; pin.setAttribute("aria-label", "이동할 쪽 번호");
    pin.title = "PDF 쪽(1부터) 또는 논문에 찍힌 쪽 번호를 적고 Enter";
    var ptot = el("span", "count lit-pg-tot", "");
    nav.appendChild(prev); nav.appendChild(pin); nav.appendChild(ptot); nav.appendChild(next);
    var zoom = el("span", "lit-zoom");
    zoom.appendChild(zo); zoom.appendChild(zl); zoom.appendChild(zi);
    /* 크게 보기: PDF + 모은 문장 fill the window; drag-to-save works the same; Esc or the button returns */
    var fullBtn = el("button", "tool-btn lit-full-btn", "⛶ 크게 보기"); fullBtn.type = "button";
    fullBtn.title = "PDF를 화면 가득 크게 보기 (Esc로 돌아오기) · Ctrl + 마우스 휠로도 확대 · 축소";
    fullBtn.setAttribute("aria-pressed", "false");
    /* 그림 · 표 캡처: press, then drag a box over a figure or table → save it to 모은 문장 · copy · PNG */
    var capBtn = el("button", "tool-btn lit-cap-btn", "✂ 그림 · 표 캡처"); capBtn.type = "button";
    capBtn.title = "누른 뒤 PDF에서 그림 · 표를 네모로 드래그하세요 (Esc로 그만두기)";
    capBtn.setAttribute("aria-pressed", "false");
    tools.appendChild(info); tools.appendChild(nav); tools.appendChild(zoom); tools.appendChild(penButton()); tools.appendChild(capBtn); tools.appendChild(fullBtn);
    parent.appendChild(tools);
    var pane = el("div", "lit-pane lit-pdf-pane");
    var pages = el("div", "lit-pages");
    pane.appendChild(pages);
    parent.appendChild(pane);
    var saver = selectionSaver(pane, p, function (node) {
      var pg = node.closest && node.closest("[data-page]");
      var paperId = SL.pdf && SL.pdf.paperId;
      return pg && paperId ? { paperId: paperId, page: Number(pg.getAttribute("data-page")) } : null;
    }, function (h) {
      /* English dragged in the PDF → keep the matching Korean sentence from the translation too */
      var tr = opts.translation && opts.translation(h.paperId);
      var r = tr && pairFor(tr, h, "en");
      return r ? { ko: r.text, pair: r.aligned } : null;
    });
    var observer = null, renderSeq = 0, curPage = 1, lastDoc = null, rendered = [];

    function curPaper() { return SL.pdf ? paperById(p, SL.pdf.paperId) : null; }
    /* journal page = PDF page + offset (0 when the paper has no page range) */
    function offsetOf() { var paper = curPaper(); return paper ? journalPage(paper, 1) - 1 : 0; }
    function total() { return SL.pdf ? SL.pdf.doc.numPages : 0; }
    /* "87" → PDF page; a number inside 1~N is a PDF page, otherwise it is read as a journal page */
    function toPdfPage(v) {
      var n = parseInt(String(v).replace(/[^\d]/g, ""), 10), N = total(), off = offsetOf();
      if (!(n >= 1)) { return null; }
      if (n <= N) { return n; }
      if (off > 0 && n - off >= 1 && n - off <= N) { return n - off; }
      return null;
    }
    function showPos() {
      var N = total(), off = offsetOf();
      if (document.activeElement !== pin) { pin.value = String(curPage); }
      ptot.textContent = "/ " + N + "쪽" + (off > 0 ? " · 논문 p. " + (curPage + off) : "");
      prev.disabled = curPage <= 1; next.disabled = curPage >= N;
      if (opts.onPage) { opts.onPage(curPage); }
    }
    function goPage(n, frac) {
      var pg = pages.querySelector(".lit-page[data-page='" + n + "']");
      if (!pg) { return false; }
      pane.scrollTop = pg.offsetTop - 12 + (frac ? frac * pg.offsetHeight : 0);
      renderPage(pg);
      curPage = n; showPos(); keepPos();
      return true;
    }
    /* jump to where a paragraph starts on page n (found by its text in the text layer) and flash it briefly;
       when the text isn't found, the page top is fine */
    function goText(n, text) {
      if (!goPage(n)) { return false; }
      var nd = keyOf(text), tries = 0;
      (function look() {
        var pg = pages.querySelector(".lit-page[data-page='" + n + "']"), tl = pg && pg.querySelector(".textLayer");
        if (!tl || !tl.querySelector("span")) { if (tries++ < 50) { setTimeout(look, 100); } return; }
        var spans = Array.prototype.filter.call(tl.querySelectorAll("span"), function (sp) { return !sp.querySelector("span"); });
        var key = "", owner = [];
        spans.forEach(function (sp, i) { var k = keyOf(sp.textContent); key += k; for (var q = 0; q < k.length; q++) { owner.push(i); } });
        var rs = findKey(key, nd);
        if (!rs) { return; }
        var hit = spans.slice(owner[rs[0][0]], owner[rs[0][1] - 1] + 1);
        if (!hit.length) { return; }
        pane.scrollTop += hit[0].getBoundingClientRect().top - pane.getBoundingClientRect().top - 48;
        keepPos();
        hit.forEach(function (sp) { sp.classList.add("lit-flash"); });
        setTimeout(function () { hit.forEach(function (sp) { sp.classList.remove("lit-flash"); }); }, 1800);
      })();
      return true;
    }
    function keepPos() {
      var d = SL.pdf; if (!d) { return; }
      var pg = pages.querySelector(".lit-page[data-page='" + curPage + "']");
      var frac = pg && pg.offsetHeight ? Math.max(0, Math.min(1, (pane.scrollTop + 12 - pg.offsetTop) / pg.offsetHeight)) : 0;
      savePos(p, d.paperId, curPage, frac);
    }
    var scrollTick = false;
    pane.addEventListener("scroll", function () {
      if (scrollTick) { return; }
      scrollTick = true;
      requestAnimationFrame(function () {
        scrollTick = false;
        var y = pane.scrollTop + pane.clientHeight / 3, n = 1;
        Array.prototype.forEach.call(pages.querySelectorAll(".lit-page"), function (pg) { if (pg.offsetTop <= y) { n = Number(pg.getAttribute("data-page")); } });
        if (n !== curPage) { curPage = n; showPos(); }
        clearTimeout(posTimer); posTimer = setTimeout(keepPos, 300);
      });
    });
    var posTimer = null;
    nav.addEventListener("submit", function (e) {
      e.preventDefault();
      var n = toPdfPage(pin.value);
      if (!n) {
        var N = total(), off = offsetOf();
        pin.classList.add("bad");
        ptot.textContent = "1~" + N + (off > 0 ? " 또는 논문 p. " + (1 + off) + "~" + (N + off) : "") + " 중에서 적어 주세요";
        return;
      }
      pin.classList.remove("bad");
      goPage(n); pin.value = String(n); pin.blur();
    });
    pin.addEventListener("input", function () { pin.classList.remove("bad"); });
    pin.addEventListener("blur", function () { pin.classList.remove("bad"); showPos(); });
    pin.addEventListener("focus", function () { pin.select(); });
    prev.addEventListener("click", function () { goPage(Math.max(1, curPage - 1)); });
    next.addEventListener("click", function () { goPage(Math.min(total(), curPage + 1)); });

    function empty(msg) {
      clear(pages);
      nav.hidden = true; curPage = 1;
      var d = el("div", "pdfs-drop lit-drop");
      d.appendChild(el("strong", "", msg || "PDF를 여기에 끌어다 놓거나 [PDF 열기]를 누르세요"));
      d.appendChild(el("span", "hint", CAN_FOLDER ? "선행연구 폴더를 한 번 연결해 두면 논문을 고를 때 PDF가 저절로 열려요. PDF는 어디에도 올리지 않아요." : "PDF는 어디에도 올리지 않고 이 브라우저 안에만 기억해 둬요(최근 " + IDB_KEEP + "편). 다른 컴퓨터나 브라우저에서는 한 번 다시 열어 주세요."));
      dropAct = el("div", "lit-drop-act");
      d.appendChild(dropAct);
      pages.appendChild(d);
      info.textContent = "";
    }
    var dropAct = null;
    function dropButton(label, fn) {
      if (!dropAct || !document.body.contains(dropAct)) { return; }
      clear(dropAct);
      var b = el("button", "tool-btn lit-folder-open", label); b.type = "button";
      b.addEventListener("click", fn);
      dropAct.appendChild(b);
    }
    /* no remembered copy → look in the connected 선행연구 folder (ask=true only from a click) */
    function fromFolder(paper, ask) {
      if (!CAN_FOLDER || !paper || !paper.file || !opts.openFile) { return Promise.resolve(); }
      var want = paper.id;
      return fileFromDir(p, paper.file, ask, paper).then(function (r) {
        if (SL.cur !== want || (SL.pdf && SL.pdf.paperId === want)) { return; }
        if (r.state === "found") { info.textContent = "선행연구 폴더에서 여는 중…"; return opts.openFile(r.file); }
        if (r.state === "prompt") { dropButton("📁 선행연구 폴더에서 열기", function () { fromFolder(paper, true); }); }
        else if (r.state === "none" && opts.connect) { dropButton("📁 선행연구 폴더 연결", function () { opts.connect(); }); }
        else if (r.state === "missing") { dropButton("📁 폴더에 '" + paper.file + "'이(가) 없어요 · 다른 폴더 연결", function () { opts.connect(); }); }
      }).catch(function (e) { console.warn("pdf folder", e && e.message); });
    }
    function markPage(pg) {
      var tl = pg.querySelector(".textLayer"); if (!tl) { return; }
      var n = Number(pg.getAttribute("data-page")), paperId = SL.pdf && SL.pdf.paperId;
      /* a sentence continued with [＋ 이어서] keeps the first part's page, so look one page back too */
      var nds = [];
      st(p).hl.forEach(function (h) { if (!h.fig && h.paperId === paperId && h.page && (h.page === n || h.page === n - 1)) { nds = nds.concat(needlesOf(h)); } });
      markText(tl, nds);
    }
    function renderPage(pg) {
      var d = SL.pdf; if (!d || pg.getAttribute("data-done") === String(renderSeq)) { return; }
      pg.setAttribute("data-done", String(renderSeq));
      var n = Number(pg.getAttribute("data-page")), seq = renderSeq;
      d.doc.getPage(n).then(function (page) {
        if (seq !== renderSeq) { return; }
        var vp = page.getViewport({ scale: d.scale });
        /* draw at 2x or more of the screen pixels (capped) so small print stays crisp */
        var dpr = Math.min(Math.max((window.devicePixelRatio || 1) * 1.5, 2), 4, 4096 / vp.width, 5600 / vp.height);
        clear(pg);
        pg.style.width = vp.width + "px"; pg.style.height = vp.height + "px";
        var cv = el("canvas"); cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
        cv.style.width = vp.width + "px"; cv.style.height = vp.height + "px";
        pg.appendChild(cv);
        var tl = el("div", "textLayer"); tl.style.setProperty("--scale-factor", vp.scale);
        pg.appendChild(tl);
        pg.appendChild(el("span", "lit-page-no", pg.getAttribute("data-label") || n + "쪽"));
        page.render({ canvasContext: cv.getContext("2d"), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
        return page.getTextContent().then(function (tc) {
          if (seq !== renderSeq) { return; }
          return window.pdfjsLib.renderTextLayer({ textContentSource: tc, container: tl, viewport: vp, textDivs: [] }).promise;
        }).then(function () { markPage(pg); });
      }).catch(function (e) { console.warn("pdf page", n, e && e.message); });
      /* keep memory low: free the canvas of pages far from where I'm reading */
      rendered = rendered.filter(function (x) { return x !== pg; }).concat([pg]);
      if (rendered.length > 10) {
        rendered.sort(function (a, b) { return Math.abs(Number(b.getAttribute("data-page")) - curPage) - Math.abs(Number(a.getAttribute("data-page")) - curPage); });
        var far = rendered.shift(), cv0 = far.querySelector("canvas");
        if (cv0) { cv0.width = cv0.height = 0; cv0.remove(); }
        far.setAttribute("data-done", "");
      }
    }
    function placeNow() {
      var d = SL.pdf; if (!d || !opts.onPlaced) { return; }
      placeHl(p, d.paperId, d.doc).then(function (ok) { if (ok && document.body.contains(pane)) { opts.onPlaced(); } });
    }
    function layout() {
      if (capPop || capBox) { capClear(); }
      var d = SL.pdf; if (!d) { return; }
      placeNow();
      var seq = ++renderSeq;
      if (observer) { observer.disconnect(); observer = null; }
      /* re-layout of the same PDF (zoom · 크게 보기) keeps the spot I'm reading */
      var keepFrac = 0;
      if (lastDoc === d.doc) {
        var pg0 = pages.querySelector(".lit-page[data-page='" + curPage + "']");
        if (pg0 && pg0.offsetHeight) { keepFrac = Math.max(0, Math.min(1, (pane.scrollTop + 12 - pg0.offsetTop) / pg0.offsetHeight)); }
      }
      d.doc.getPage(1).then(function (first) {
        if (seq !== renderSeq) { return; }
        clear(pages);
        var base = first.getViewport({ scale: 1 });
        var fit = Math.max(0.5, Math.min(2, (pane.clientWidth - 24) / base.width || 1));
        d.scale = fit * st(p).zoom;
        zl.textContent = Math.round(st(p).zoom * 100) + "%";
        info.textContent = d.name + " · " + d.doc.numPages + "쪽";
        var off = offsetOf();
        for (var i = 1; i <= d.doc.numPages; i++) {
          var pg = el("div", "lit-page"); pg.setAttribute("data-page", i);
          pg.style.width = base.width * d.scale + "px"; pg.style.height = base.height * d.scale + "px";
          pg.setAttribute("data-label", i + "쪽" + (off > 0 ? " · p. " + (i + off) : ""));
          pg.appendChild(el("span", "lit-page-no", pg.getAttribute("data-label")));
          pages.appendChild(pg);
        }
        nav.hidden = false;
        rendered = [];
        var frac = keepFrac;
        if (lastDoc !== d.doc) { lastDoc = d.doc; var sp = posOf(p, d.paperId); curPage = sp ? sp.page : 1; frac = sp ? sp.frac || 0 : 0; }
        var keep = Math.min(curPage, d.doc.numPages);
        if (keep > 1 || frac) { goPage(keep, frac); } else { pane.scrollTop = 0; curPage = 1; showPos(); }
        if (window.IntersectionObserver) {
          observer = new IntersectionObserver(function (ents) { ents.forEach(function (en) { if (en.isIntersecting) { renderPage(en.target); } }); }, { root: pane, rootMargin: "400px 0px" });
          Array.prototype.forEach.call(pages.children, function (pg2) { observer.observe(pg2); });
        } else { Array.prototype.forEach.call(pages.children, renderPage); }
        if (pages.children[0]) { renderPage(pages.children[0]); }
      });
    }
    function setZoom(z) { st(p).zoom = z; H.safeSet("hds_lit_zoom_" + p, String(z)); layout(); }
    function stepZoom(dir) { setZoom(Math.max(0.5, Math.min(3, Math.round((st(p).zoom + dir * 0.15) * 100) / 100))); }
    zo.addEventListener("click", function () { stepZoom(-1); });
    zi.addEventListener("click", function () { stepZoom(1); });
    /* Ctrl + mouse wheel (or trackpad pinch) zooms the PDF instead of the whole page */
    var wheelAcc = 0, wheelTimer = null;
    pane.addEventListener("wheel", function (e) {
      if (!e.ctrlKey || !SL.pdf) { return; }
      e.preventDefault();
      wheelAcc += e.deltaY;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () { var dir = wheelAcc < 0 ? 1 : -1; wheelAcc = 0; stepZoom(dir); }, 120);
    }, { passive: false });
    var full = false;
    function setFull(on) {
      if (full === on) { return; }
      var box = pane.closest(".lit-split") || pane.parentNode;
      full = on;
      box.classList.toggle("lit-full", on); document.body.classList.toggle("lit-full-open", on);
      fullBtn.textContent = on ? "✕ 크게 보기 닫기" : "⛶ 크게 보기"; fullBtn.setAttribute("aria-pressed", on ? "true" : "false");
      layout();
    }
    fullBtn.addEventListener("click", function () { setFull(!full); });

    /* ----- 그림 · 표 캡처 ----- */
    var capturing = false, capDrag = null, capBox = null, capPop = null, capFig = null;
    function capClear() {
      if (capBox) { capBox.remove(); capBox = null; }
      if (capPop) { capPop.remove(); capPop = null; }
      capFig = null; capDrag = null;
    }
    function setCapture(on) {
      capturing = on; capClear();
      pane.classList.toggle("lit-capturing", on);
      capBtn.textContent = on ? "✕ 캡처 그만두기" : "✂ 그림 · 표 캡처"; capBtn.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) { saver.clear(); var s0 = window.getSelection && window.getSelection(); if (s0) { s0.removeAllRanges(); } }
    }
    capBtn.addEventListener("click", function () {
      if (!SL.pdf) { info.textContent = "먼저 PDF를 열어 주세요."; return; }
      setCapture(!capturing);
    });
    function pagePoint(pg, e) { var r = pg.getBoundingClientRect(); return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top)) }; }
    pane.addEventListener("mousedown", function (e) {
      if (!capturing || e.button !== 0) { return; }
      if (capPop && capPop.contains(e.target)) { return; }
      var pg = e.target.closest && e.target.closest(".lit-page");
      if (!pg || !pg.querySelector("canvas")) { return; }
      e.preventDefault();
      capClear();
      var a = pagePoint(pg, e);
      capDrag = { pg: pg, a: a, b: a };
      capBox = el("div", "lit-cap-box"); pg.appendChild(capBox);
      drawCapBox();
    });
    function drawCapBox() {
      if (!capDrag || !capBox) { return; }
      var x = Math.min(capDrag.a.x, capDrag.b.x), y = Math.min(capDrag.a.y, capDrag.b.y);
      capBox.style.left = x + "px"; capBox.style.top = y + "px";
      capBox.style.width = Math.abs(capDrag.b.x - capDrag.a.x) + "px"; capBox.style.height = Math.abs(capDrag.b.y - capDrag.a.y) + "px";
    }
    function capMove(e) { if (capDrag && !capPop) { capDrag.b = pagePoint(capDrag.pg, e); drawCapBox(); } }
    function capUp(e) {
      if (!capDrag || capPop) { return; }
      capDrag.b = pagePoint(capDrag.pg, e); drawCapBox();
      var pg = capDrag.pg, cv = pg.querySelector("canvas");
      var x = Math.min(capDrag.a.x, capDrag.b.x), y = Math.min(capDrag.a.y, capDrag.b.y);
      var w = Math.abs(capDrag.b.x - capDrag.a.x), h = Math.abs(capDrag.b.y - capDrag.a.y);
      if (w < 12 || h < 12 || !cv) { capClear(); return; }
      capFig = cropCanvas(cv, pg.offsetWidth, x, y, w, h);
      capFig.page = Number(pg.getAttribute("data-page"));
      capFig.box = [x / pg.offsetWidth, y / pg.offsetHeight, w / pg.offsetWidth, h / pg.offsetHeight].map(function (v) { return Math.round(v * 1000) / 1000; });
      capPop = capMenu();
      pane.appendChild(capPop);
      var pr = pane.getBoundingClientRect(), br = capBox.getBoundingClientRect();
      capPop.style.left = Math.max(4, Math.min(br.left - pr.left + pane.scrollLeft, pane.clientWidth - capPop.offsetWidth - 4)) + "px";
      capPop.style.top = (br.bottom - pr.top + pane.scrollTop + 6) + "px";
      var cin = capPop.querySelector("input"); if (cin) { cin.focus(); }
    }
    document.addEventListener("mousemove", capMove);
    document.addEventListener("mouseup", capUp);
    App.unsubs.push(function () { document.removeEventListener("mousemove", capMove); document.removeEventListener("mouseup", capUp); });
    function capMenu() {
      var m = el("div", "lit-pop lit-cap-pop");
      var cap = el("input", "lit-cap-name"); cap.type = "text"; cap.placeholder = "제목 (예: Table 2 요인 부하량)"; cap.setAttribute("aria-label", "그림 · 표 제목");
      m.appendChild(cap);
      var row = el("div", "lit-cap-row");
      row.appendChild(el("span", "lit-pop-label", "모은 문장에 저장 →"));
      SECTIONS.forEach(function (sec) {
        var b = el("button", "chip", sec); b.type = "button"; b.setAttribute("data-sec", sec);
        b.addEventListener("click", function () {
          var d = SL.pdf; if (!d || !capFig) { return; }
          var fig = capFig, name = cap.value.trim();
          setCapture(false);
          info.textContent = "그림을 저장하는 중…";
          saveFigure(p, fig, { paperId: d.paperId, page: fig.page, section: sec, caption: name || "그림 · 표 (PDF " + fig.page + "쪽)" })
            .then(function () { info.textContent = "그림을 모은 문장 '" + sec + "'에 저장했어요."; })
            .catch(function (err) { info.textContent = ""; window.alert("그림을 저장하지 못했어요: " + err.message); });
        });
        row.appendChild(b);
      });
      var cpy = el("button", "tool-btn", "복사"); cpy.type = "button"; cpy.title = "그림을 복사해 한글 · Word에 바로 붙여 넣기";
      cpy.addEventListener("click", function () { if (capFig) { copyImage(capFig.img).then(function (ok0) { cpy.textContent = ok0 ? "복사했어요" : "복사 안 됨"; }); } });
      var dl = el("button", "tool-btn", "PNG 받기"); dl.type = "button";
      dl.addEventListener("click", function () {
        var bl = capFig && dataUrlBlob(capFig.img);
        if (bl) { saveBlob(bl, "그림_" + fileTag(paperById(p, SL.pdf && SL.pdf.paperId)) + "_p" + capFig.page + (/jpeg/.test(bl.type) ? ".jpg" : ".png")); }
      });
      var x = el("button", "lit-pop-x", "×"); x.type = "button"; x.setAttribute("aria-label", "다시 고르기");
      x.addEventListener("click", function () { capClear(); });
      row.appendChild(cpy); row.appendChild(dl); row.appendChild(x);
      m.appendChild(row);
      cap.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); row.querySelector(".chip").focus(); } });
      return m;
    }

    function onKey(e) {
      if (!document.body.contains(pane)) { document.removeEventListener("keydown", onKey, true); return; }
      if (capturing && e.key === "Escape") { e.stopPropagation(); if (capPop) { capClear(); } else { setCapture(false); } return; }
      if (full && e.key === "Escape" && saver.pop.hidden) { setFull(false); }
    }
    document.addEventListener("keydown", onKey, true);
    App.unsubs.push(function () { document.removeEventListener("keydown", onKey, true); if (full) { document.body.classList.remove("lit-full-open"); } });
    pane.addEventListener("dragover", function (e) { e.preventDefault(); });

    return {
      pane: pane, saver: saver,
      show: function (paper) {
        var d = SL.pdf;
        if (d && paper && d.paperId === paper.id) { if (!pages.querySelector(".lit-page")) { layout(); } else { showPos(); } return; }
        empty(paper && paper.file ? "'" + paper.file + "'을(를) 열어 주세요" : null);
        if (!paper) { return; }
        /* the PDF I opened before is kept in this browser → open it again by itself */
        var want = paper.id;
        recallPdf(p, want).then(function (rec) {
          if (SL.cur !== want || (SL.pdf && SL.pdf.paperId === want)) { return; }
          if (!rec || !rec.bytes) { return fromFolder(paper, false); }
          info.textContent = "지난번 PDF를 다시 여는 중…";
          return openDoc(rec.bytes).then(function (doc) {
            if (SL.cur !== want) { return; }
            SL.pdf = { paperId: want, name: rec.name, doc: doc, scale: 1 };
            layout();
          });
        }).catch(function (e) { info.textContent = ""; console.warn("pdf recall", e && e.message); });
      },
      remark: function () { Array.prototype.forEach.call(pages.querySelectorAll(".lit-page"), markPage); placeNow(); },
      go: function (n) { return goPage(n); },
      goText: function (n, text) { return goText(n, text); },
      page: function () { return SL.pdf ? curPage : 0; },
      retry: function (paper) { if (paper && !(SL.pdf && SL.pdf.paperId === paper.id)) { return fromFolder(paper, true); } },
      layout: layout
    };
  }

  /* open a local PDF, attach it to a paper (by file name, else the selected paper without a PDF, else a new paper) */
  function openPdf(p, file, bar, viewer) {
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { window.alert("PDF 파일만 열 수 있어요."); return Promise.resolve(); }
    bar.status.textContent = "PDF를 여는 중…";
    var side = bar.side || "ko", SL = slot(p, side), moved = false;
    var bytes = null;
    return file.arrayBuffer().then(function (buf) { bytes = buf; return openDoc(buf); }).then(function (doc) {
      var papers = st(p).papers.slice();
      var hit = papers.filter(function (x) { return x.file === file.name; })[0];
      var cur = bar.current();
      var job = Promise.resolve();
      if (!hit) {
        var fits = papers.filter(function (x) { return fitsName(file.name, x); });
        if (fits.length === 1) { hit = fits[0]; hit.file = file.name; job = savePapers(p, papers); }
      }
      if (!hit && cur && !cur.file) { hit = cur; hit.file = file.name; job = savePapers(p, papers); }
      /* the same PDF opened in the other tab → it now belongs to this one */
      else if (hit && sideOf(hit) !== side) { hit.lang = side; moved = true; job = savePapers(p, papers); }
      if (!hit) {
        job = doc.getMetadata().catch(function () { return {}; }).then(function (m) {
          var inf = (m && m.info) || {};
          hit = { id: H.uid(), file: file.name, title: String(inf.Title || "").trim() || file.name.replace(/\.pdf$/i, ""), authors: [], year: "", lang: side, addedAt: new Date().toISOString() };
          return savePapers(p, papers.concat([hit]));
        });
      }
      return job.then(function () {
        SL.pdf = { paperId: hit.id, name: file.name, doc: doc, scale: 1 };
        rememberPdf(p, hit.id, file.name, bytes);
        bar.select(hit.id);
        viewer.layout();
        bar.status.textContent = moved ? "이 논문을 " + (side === "en" ? "해외" : "한국") + " 논문 분석으로 옮겼어요." : hit.authors && hit.authors.length ? "" : "저자 · 연도는 맨 아래 논문 목록의 [서지 정보]에 구글 스콜라 APA 인용을 붙여 넣으면 채워져요.";
      });
    }).catch(function (err) { bar.status.textContent = ""; window.alert("PDF를 열지 못했어요: " + err.message); });
  }

  /* ---------- summary (right) ---------- */
  function summaryPanel(parent, p) {
    var box = el("div", "lit-pane lit-sum-pane");
    parent.appendChild(box);
    var cur = null, data = null, editing = false;
    function draw() {
      clear(box);
      if (!cur) { box.appendChild(ui.empty("논문을 고르면 요약이 보여요.")); return; }
      var s = (data && data.summary) || {};
      var head = el("div", "lit-sum-head");
      head.appendChild(el("span", "hint", data && data.updatedAt ? "요약 · " + H.dateKey(new Date(data.updatedAt)) : ""));
      var eb = el("button", "tool-btn", editing ? "취소" : "수정"); eb.type = "button";
      eb.addEventListener("click", function () { editing = !editing; draw(); });
      head.appendChild(eb);
      box.appendChild(head);
      if (editing) { box.appendChild(editForm(s)); return; }
      var has = (s.fit && s.fit.length) || SUM_PARTS.some(function (x) { return s[x.key]; });
      if (!has) {
        box.appendChild(ui.empty("아직 요약이 없어요. PDF를 연구 폴더의 '선행연구'에 넣고 Claude에게 \"요약해 줘\"라고 하면, 받은 JSON을 [요약 불러오기]로 넣을 수 있어요."));
        return;
      }
      if (s.fit && s.fit.length) {
        box.appendChild(el("h3", "lit-h", "내 논문에 쓸 만한 점"));
        s.fit.forEach(function (f) { box.appendChild(el("div", "lit-fit", typeof f === "string" ? f : (f.text || ""))); });
      }
      SUM_PARTS.forEach(function (x) {
        if (!s[x.key]) { return; }
        box.appendChild(el("h3", "lit-h", x.label));
        String(s[x.key]).split(/\n{2,}|\n/).filter(Boolean).forEach(function (para) { box.appendChild(el("p", "lit-sum-p", para)); });
      });
    }
    function editForm(s) {
      var f = el("form", "lit-sum-form");
      var fields = [{ key: "fit", label: "내 논문에 쓸 만한 점 (한 줄에 하나)" }].concat(SUM_PARTS);
      var ta = {};
      fields.forEach(function (x) {
        var lab = el("label", "lit-f wide");
        lab.appendChild(el("span", "f-label", x.label));
        var t = el("textarea"); t.rows = x.key === "fit" ? 3 : 4;
        t.value = x.key === "fit" ? (s.fit || []).map(function (v) { return typeof v === "string" ? v : v.text; }).join("\n") : (s[x.key] || "");
        ta[x.key] = t; lab.appendChild(t); f.appendChild(lab);
      });
      var b = el("button", "tool-btn", "저장"); b.type = "submit"; f.appendChild(b);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var out = { fit: ta.fit.value.split("\n").map(function (v) { return v.trim(); }).filter(Boolean) };
        SUM_PARTS.forEach(function (x) { out[x.key] = ta[x.key].value.trim(); });
        App.setDoc(R(p).paper(cur.id), { summary: out }).then(function () { editing = false; });
      });
      return f;
    }
    var unwatch = null;
    return {
      show: function (paper) {
        if (cur && paper && cur.id === paper.id) { cur = paper; return; }
        cur = paper; data = null; editing = false;
        if (unwatch) { unwatch(); App.unsubs = App.unsubs.filter(function (u) { return u !== unwatch; }); unwatch = null; }
        draw();
        if (paper) { unwatch = App.watchDoc(R(p).paper(paper.id), function (d) { data = d; if (!editing) { draw(); } }); }
      },
      data: function () { return data; }
    };
  }

  /* tab bar tools shared by 분석 · 번역 전문: [가− 100% 가+] (text outside the PDF) · [📁 폴더] · [PDF 열기] */
  function pageControls(view, p, tabsNav, getBar, getViewer) {
    tabsNav.classList.add("lit-tabs");
    var fsBox = el("span", "lit-fs-ctl");
    var fsDown = el("button", "tool-btn lit-fs-down", "가−"), fsUp = el("button", "tool-btn lit-fs-up", "가+");
    fsDown.type = fsUp.type = "button"; fsDown.setAttribute("aria-label", "글씨 작게"); fsUp.setAttribute("aria-label", "글씨 크게");
    var fsVal = el("span", "count lit-fs-val", "");
    fsBox.appendChild(fsDown); fsBox.appendChild(fsVal); fsBox.appendChild(fsUp);
    function applyFs(z) {
      z = Math.max(0.8, Math.min(1.6, Math.round(z * 10) / 10));
      H.safeSet("hds_lit_fs", String(z));
      view.style.setProperty("--lit-fs", String(z));
      fsVal.textContent = Math.round(z * 100) + "%";
      fsDown.disabled = z <= 0.8; fsUp.disabled = z >= 1.6;
      return z;
    }
    var fs = applyFs(Number(H.safeGet("hds_lit_fs")) || 1);
    fsDown.addEventListener("click", function () { fs = applyFs(fs - 0.1); });
    fsUp.addEventListener("click", function () { fs = applyFs(fs + 0.1); });
    tabsNav.appendChild(fsBox);

    function openFile(f) { return openPdf(p, f, getBar(), getViewer()); }
    var pdfIn = el("input"); pdfIn.type = "file"; pdfIn.accept = "application/pdf,.pdf"; pdfIn.hidden = true; pdfIn.className = "lit-pdf-input";
    pdfIn.addEventListener("change", function () { var f = pdfIn.files && pdfIn.files[0]; if (f) { openFile(f); } pdfIn.value = ""; });
    var folderBtn = null;
    function drawFolder() {
      if (!folderBtn) { return; }
      getDir(p).then(function (h) {
        folderBtn.textContent = h ? "📁 " + h.name : "📁 폴더 연결";
        folderBtn.title = h ? "연결한 선행연구 폴더: " + h.name + " (누르면 다른 폴더로 바꿔요)" : "선행연구 폴더를 한 번 연결하면 논문을 고를 때 PDF가 저절로 열려요 (어디에도 올리지 않아요)";
      });
    }
    function connect() {
      return window.showDirectoryPicker({ id: "hds-lit-" + p, mode: "read" }).then(function (h) {
        return setDir(p, h).then(function () {
          drawFolder();
          var bar = getBar(), v = getViewer();
          if (bar && v && bar.current()) { return v.retry(bar.current()); }
        });
      }).catch(function (e) { if (e && e.name !== "AbortError") { window.alert("폴더를 연결하지 못했어요: " + e.message); } });
    }
    if (CAN_FOLDER) {
      folderBtn = el("button", "tool-btn lit-folder-btn", "📁 폴더 연결"); folderBtn.type = "button";
      folderBtn.addEventListener("click", connect);
      tabsNav.appendChild(folderBtn);
      drawFolder();
    }
    /* 📄 JSON 폴더: summaries / translations Claude makes are loaded by themselves */
    var jsonBtn = null;
    function jsonSay(r) {
      var bar = getBar();
      if (r && r.state === "ok" && r.n && bar && bar.status) { bar.status.textContent = "JSON 폴더에서 요약 · 번역 " + r.n + "편을 불러왔어요."; }
      if (r && r.state === "ok" && !r.n && r.manual && bar && bar.status) { bar.status.textContent = "JSON 폴더에 새로 바뀐 파일이 없어요 (" + r.files + "개 확인)."; }
    }
    function drawJson(r) {
      if (!jsonBtn) { return; }
      var st1 = r ? r.state : "none", name = r && r.dir ? r.dir.name : "";
      jsonBtn.textContent = st1 === "none" || st1 === "error" ? "📄 JSON 폴더 연결" : st1 === "prompt" ? "📄 JSON 다시 읽기" : "📄 " + name;
      jsonBtn.setAttribute("data-state", st1);
      jsonBtn.title = st1 === "none" || st1 === "error" ? "요약 JSON이 있는 폴더(선행연구/json)를 한 번 연결하면, 새로 생기거나 바뀐 JSON을 저절로 불러와요"
        : st1 === "prompt" ? "눌러서 JSON 폴더(" + name + ")를 읽도록 허락해 주세요"
        : "연결한 JSON 폴더: " + name + " · 누르면 다시 읽어요 (Shift + 누르면 다른 폴더로 바꿔요)";
    }
    function connectJson() {
      return window.showDirectoryPicker({ id: "hds-lit-json-" + p, mode: "read" }).then(function (h) {
        H.safeSet("hds_lit_jseen_" + p, "{}");
        return setJdir(p, h).then(function () { return syncJsonFrom(p, h); }).then(function (r) { r.manual = true; drawJson(r); jsonSay(r); });
      }).catch(function (e) { if (e && e.name !== "AbortError") { window.alert("JSON 폴더를 연결하지 못했어요: " + e.message); } });
    }
    if (CAN_FOLDER) {
      jsonBtn = el("button", "tool-btn lit-folder-btn lit-json-dir", "📄 JSON 폴더 연결"); jsonBtn.type = "button";
      jsonBtn.addEventListener("click", function (e) {
        var s1 = jsonBtn.getAttribute("data-state");
        if (s1 === "none" || s1 === "error" || !s1 || e.shiftKey) { connectJson(); return; }
        syncJsonDir(p, true).then(function (r) { r.manual = true; drawJson(r); jsonSay(r); });
      });
      tabsNav.appendChild(jsonBtn);
      syncJsonDir(p, false).then(function (r) { drawJson(r); jsonSay(r); });
    }
    /* the browser forgets "allowed" when it restarts: my first click anywhere here asks once (Chrome · Edge: choose
       "방문할 때마다 허용" and it stops asking); the JSON folder inside 선행연구 comes along with it */
    if (CAN_FOLDER) {
      var pend = null;
      getDir(p).then(function (h) {
        if (!h || !h.queryPermission) { return; }
        return h.queryPermission({ mode: "read" }).then(function (s0) { if (s0 !== "granted") { pend = h; } });
      }).catch(function () {});
      var askOnce = function (e) {
        if (!pend) { return; }
        if (e.target && e.target.closest && e.target.closest(".lit-folder-btn, .lit-folder-open, .lit-open-hand")) { return; }
        var h = pend; pend = null;
        view.removeEventListener("pointerdown", askOnce, true);
        h.requestPermission({ mode: "read" }).then(function (s1) {
          if (s1 !== "granted") { return; }
          syncJsonDir(p, false).then(function (r) { drawJson(r); jsonSay(r); });
          var bar = getBar(), v = getViewer();
          if (bar && v && bar.current()) { v.retry(bar.current()); }
        }).catch(function () {});
      };
      view.addEventListener("pointerdown", askOnce, true);
    }
    var pdfBtn = el("button", "lit-open-hand", "PDF 열기"); pdfBtn.type = "button"; pdfBtn.title = "내 컴퓨터의 PDF 열기 (이 브라우저 안에서만 열려요)";
    pdfBtn.addEventListener("click", function () {
      if (!window.showOpenFilePicker) { pdfIn.click(); return; }
      /* start in the connected 선행연구 folder */
      getDir(p).then(function (h) {
        return window.showOpenFilePicker({ id: "hds-lit-pdf-" + p, startIn: h || "documents", types: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }] });
      }).then(function (hs) { return hs[0].getFile(); }).then(openFile)
        .catch(function (e) { if (!e || e.name !== "AbortError") { pdfIn.click(); } });
    });
    tabsNav.appendChild(pdfBtn); tabsNav.appendChild(pdfIn);
    return { openFile: openFile, connect: CAN_FOLDER ? connect : null };
  }

  /* ========== 분석 탭 ==========
     [분석 | 번역 전문 | 모은 문장 ……… PDF 열기]
     PDF 전문 | 이 논문에서 모은 문장
     요약 (+ 요약 불러오기)
     논문 목록 (10줄 미리 보기 · 서지 정보 · Word로 저장) */
  function renderAnalysis(view, p) {
    tabsFor(view, p, "an");
    var viewer, sum, side, bar;
    var tabsNav = view.querySelector(".page-tabs:last-of-type") || view.lastElementChild;
    var ctl = pageControls(view, p, tabsNav, function () { return bar; }, function () { return viewer; });

    var head = el("div", "lit-head lit-fs");
    view.appendChild(head);
    function drawHead(paper) {
      clear(head);
      if (!paper) { head.hidden = true; return; }
      head.hidden = false;
      head.appendChild(el("h2", "lit-head-title", paper.title || paper.file || "제목 없음"));
      var au = (paper.authors || []).filter(Boolean);
      var who = el("div", "lit-head-who");
      who.appendChild(el("span", "lit-head-au", au.length ? (au.length > 1 ? au.slice(0, -1).join(", ") + (au.length > 2 ? "," : "") + " & " + au[au.length - 1] : au[0]) : "저자 미입력"));
      if (paper.year) { who.appendChild(el("span", "lit-head-year", " (" + paper.year + ")")); }
      head.appendChild(who);
      var src = el("div", "lit-head-src");
      if (paper.journal) {
        src.appendChild(el("i", "", paper.journal));
        var vol = (paper.volume ? ", " + paper.volume : "") + (paper.issue ? "(" + paper.issue + ")" : "") + (paper.pages ? ", " + String(paper.pages).replace(/-/g, "–") : "");
        if (vol) { src.appendChild(document.createTextNode(vol)); }
      }
      if (paper.doi) {
        var dl = el("a", "lit-head-doi", "doi:" + String(paper.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, ""));
        dl.href = "https://doi.org/" + String(paper.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, ""); dl.target = "_blank"; dl.rel = "noopener";
        src.appendChild(el("span", "", " · ")); src.appendChild(dl);
      }
      if (!paper.journal || !au.length) {
        var fix = el("button", "tool-btn lit-head-fix", "서지 정보 넣기"); fix.type = "button";
        fix.addEventListener("click", function () { if (bar) { bar.openInfo(); } });
        if (!paper.journal) { src.appendChild(el("span", "hint", "학술지 · 출판사 정보가 없어요 ")); }
        src.appendChild(fix);
      }
      head.appendChild(src);
    }

    var split = el("div", "lit-split");
    view.appendChild(split);
    var left = ui.card(split, { tab: "PDF", tone: "t-1", title: "전문" });
    var status = el("p", "hint lit-status");
    left.body.appendChild(status);
    var right = ui.card(split, { tab: "Highlights", tone: "t-2", title: "모은 문장" });
    viewer = pdfViewer(left.body, p, { side: "ko", openFile: ctl.openFile, connect: ctl.connect, onPlaced: function () { if (side) { side.draw(); } },
      translation: function (id) { var c0 = bar && bar.current(), d0 = sum && sum.data(); return c0 && c0.id === id && d0 ? d0.translation : null; } });
    side = hlSide(right.body, p, function (h) { var d0 = slot(p, "ko").pdf; if (d0 && d0.paperId === h.paperId) { viewer.goText(h.page, h.ko ? (h.raw || h.text) : (h.orig || h.raw || h.text)); } else { status.textContent = "이 논문의 PDF를 열면 인용을 눌러 그 쪽으로 갈 수 있어요."; } });

    var sc = ui.card(view, { tab: "Summary", tone: "t-2", title: "요약", wide: true });
    sc.el.classList.add("lit-sum-card");
    var sumTools = el("div", "lit-sum-tools");
    sumTools.appendChild(jsonButton(p, function () { return status; }));
    sc.body.appendChild(sumTools);
    var sumWrap = el("div", "lit-fs");
    sc.body.appendChild(sumWrap);
    sum = summaryPanel(sumWrap, p);

    var word = wordButton("Word로 저장", function () {
      var paper = bar.current();
      if (!paper) { throw new Error("먼저 논문을 고르세요."); }
      var s = (sum.data() && sum.data().summary) || {};
      var blocks = [{ kind: "title", runs: PROJ[p].name + ": 선행 논문 정리" }, { kind: "p", runs: (paper.title || paper.file || "") + "의 요약과 모은 문장을 정리한 자료입니다. 저장한 날: " + H.todayStr() }];
      blocks.push({ kind: "h2", runs: "서지 정보 (APA 7)" }, { kind: "ref", runs: apaRefRuns(paper) });
      if (s.fit && s.fit.length) {
        blocks.push({ kind: "h2", runs: "내 논문에 쓸 만한 점" });
        s.fit.forEach(function (f) { blocks.push({ kind: "bullet", runs: typeof f === "string" ? f : f.text }); });
      }
      var anySum = SUM_PARTS.some(function (x) { return s[x.key]; });
      if (anySum) {
        blocks.push({ kind: "h2", runs: "요약" });
        SUM_PARTS.forEach(function (x) {
          if (!s[x.key]) { return; }
          blocks.push({ kind: "h3", runs: x.label });
          String(s[x.key]).split(/\n+/).filter(Boolean).forEach(function (para) { blocks.push({ kind: "p", runs: para }); });
        });
      }
      var hs = st(p).hl.filter(function (h) { return h.paperId === paper.id; });
      if (hs.length) { blocks.push({ kind: "h2", runs: "모은 문장" }); blocks = blocks.concat(hlBlocks(p, hs, { pageOnly: true })); }
      return blocks;
    }, function () { return "선행논문_" + PROJ[p].short + "_" + fileTag(bar.current()) + ".docx"; });
    bar = paperBar(view, p, {
      side: "ko", list: true, json: false, status: status, word: word,
      onChange: function (paper) { drawHead(paper); if (viewer) { viewer.show(paper); sum.show(paper); side.show(paper); } },
      onHl: function () { if (viewer) { viewer.remark(); side.draw(); } }
    });
    viewer.pane.addEventListener("drop", function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) { openPdf(p, f, bar, viewer); }
    });
    var paper = bar.current();
    drawHead(paper); viewer.show(paper); sum.show(paper); side.show(paper);
  }

  /* right of the PDF: sentences collected from the current paper, by section */
  /* redraw a 모은 문장 list without losing my place: a saved memo redraws the list, so keep the scroll
     (the list box and the page) and put the cursor back in the box I was typing in */
  function keepPlace(root, fn) {
    var sc = root.closest ? root.closest(".lit-pane") : null, top = sc ? sc.scrollTop : 0, wy = window.scrollY, wx = window.scrollX;
    var ae = document.activeElement;
    var item = ae && root.contains(ae) && ae.closest ? ae.closest(".lit-hl-item") : null;
    var id = item && item.getAttribute("data-id"), cls = item && ae.className ? String(ae.className).split(" ")[0] : "";
    var val = item && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA") ? ae.value : null, pos = null;
    try { pos = val !== null ? ae.selectionStart : null; } catch (e) { pos = null; }
    var hold = root.offsetHeight;
    if (hold) { root.style.minHeight = hold + "px"; }
    fn();
    root.style.minHeight = "";
    if (sc) { sc.scrollTop = top; }
    if (window.scrollY !== wy) { window.scrollTo(wx, wy); }
    if (id && cls) {
      var it = root.querySelector('.lit-hl-item[data-id="' + id + '"]'), t = it && it.querySelector("." + cls);
      if (t) {
        /* what I had typed but not yet saved: put it back and save it when I leave the box */
        if (val !== null && t.value !== val) { t.value = val; t.addEventListener("blur", function () { t.dispatchEvent(new Event("change", { bubbles: true })); }, { once: true }); }
        try { t.focus({ preventScroll: true }); if (pos !== null && t.setSelectionRange) { t.setSelectionRange(pos, pos); } } catch (e) { /* focus is best effort */ }
      }
    }
  }
  function hlSide(parent, p, onGo) {
    var chips = el("div", "lit-chips lit-side-chips lit-fs");
    var box = el("div", "lit-pane lit-side-pane");
    var pane = el("div", "lit-fs lit-side-in");
    box.appendChild(pane);
    parent.appendChild(chips); parent.appendChild(box);
    var cur = null, sec = "";
    function draw() { keepPlace(pane, drawNow); }
    function drawNow() {
      clear(chips); clear(pane);
      if (!cur) { pane.appendChild(ui.empty("논문을 고르거나 PDF를 열면 여기에 모은 문장이 보여요.")); return; }
      var all = st(p).hl.filter(function (h) { return h.paperId === cur.id; });
      [""].concat(SECTIONS).forEach(function (s) {
        var n = s ? all.filter(function (h) { return h.section === s; }).length : all.length;
        var b = el("button", "chip" + (sec === s ? " active" : ""), s || "전체"); b.type = "button"; b.setAttribute("data-sec", s);
        b.appendChild(el("span", "chip-n", String(n)));
        b.addEventListener("click", function () { sec = s; draw(); });
        chips.appendChild(b);
      });
      var xs = inOrder(p, all.filter(function (h) { return !sec || h.section === sec; }));
      if (!xs.length) {
        pane.appendChild(ui.empty(all.length ? "이 묶음에는 아직 문장이 없어요." : "PDF에서 글을 드래그해 [서론 · 방법 · 논의 · 기타]를 누르면 여기에 모여요."));
        return;
      }
      SECTIONS.forEach(function (s) {
        var ys = xs.filter(function (h) { return h.section === s; });
        if (!ys.length) { return; }
        pane.appendChild(el("h3", "lit-h", s + " · " + ys.length));
        ys.forEach(function (h) { pane.appendChild(hlItem(p, h, { onGo: onGo, pageOnly: true })); });
      });
    }
    return { show: function (paper) { if (!cur || !paper || cur.id !== paper.id) { sec = ""; } cur = paper; draw(); }, draw: draw };
  }

  /* ========== 번역 전문 탭 ==========
     [분석 | 번역 전문 | 모은 문장 ……… 가− 가+ · 📁 · PDF 열기]
     논문 고르기
     PDF 원문 (크게 보기 · 확대) | 그 쪽 번역 (번역만 / 원문 + 번역, PDF 따라가기) — 어디서 드래그해도 모은 문장에 저장 */
  function renderTranslation(view, p) {
    tabsFor(view, p, "tr");
    var data = null, cur = null, unwatch = null, viewer = null, pdfPage = 0;
    var follow = H.safeGet("hds_lit_follow") !== "0";
    var tabsNav = view.querySelector(".page-tabs:last-of-type") || view.lastElementChild;
    var ctl = pageControls(view, p, tabsNav, function () { return bar; }, function () { return viewer; });
    /* [Word로 저장 ▾] → 한국어만 | 원문 + 번역 (above the 번역, next to 크게 보기) */
    function trDoc(koOnly) {
      var paper = bar.current();
      var tr = data && data.translation;
      if (!paper || !tr || !tr.length) { throw new Error("저장할 번역이 없어요."); }
      var blocks = [{ kind: "title", runs: (paper.title || "") + ": 번역 전문" }, { kind: "ref", runs: apaRefRuns(paper) }];
      var lastPage = null;
      tr.forEach(function (t) {
        if (t.page && t.page !== lastPage) { blocks.push({ kind: "h3", runs: "PDF " + t.page + "쪽" }); lastPage = t.page; }
        /* a paragraph with no translation yet keeps its English, so nothing goes missing */
        if (t.en && (!koOnly || !t.ko)) { blocks.push({ kind: "small", runs: (koOnly ? "[번역 없음] " : "") + t.en }); }
        if (t.ko) { blocks.push(trIsFig(t) ? { kind: "small", runs: "[그림 · 표] " + t.ko } : { kind: "p", runs: t.ko }); }
      });
      return blocks;
    }
    var word = el("span", "lit-drop-wrap lit-word-menu"), wmBtn = el("button", "tool-btn", "Word로 저장 ▾"), wmBox = el("div", "lit-drop-box");
    wmBtn.type = "button"; wmBtn.setAttribute("aria-expanded", "false"); wmBox.hidden = true;
    function wmOpen(on) { wmBox.hidden = !on; wmBtn.setAttribute("aria-expanded", on ? "true" : "false"); }
    [["한국어만", "ko", true], ["원문 + 번역", "both", false]].forEach(function (m) {
      var b0 = wordButton(m[0], function () { return trDoc(m[2]); }, function () { return "번역_" + PROJ[p].short + "_" + fileTag(bar.current()) + (m[2] ? "_한국어" : "") + ".docx"; }, function () { wmOpen(false); });
      b0.setAttribute("data-word", m[1]); wmBox.appendChild(b0);
    });
    wmBtn.addEventListener("click", function () { wmOpen(wmBox.hidden); });
    function wmOut(e) { if (!word.contains(e.target)) { wmOpen(false); } }
    function wmEsc(e) { if (e.key === "Escape" && !wmBox.hidden) { wmOpen(false); wmBtn.focus(); } }
    document.addEventListener("mousedown", wmOut); document.addEventListener("keydown", wmEsc);
    App.unsubs.push(function () { document.removeEventListener("mousedown", wmOut); document.removeEventListener("keydown", wmEsc); });
    word.appendChild(wmBtn); word.appendChild(wmBox);
    var bar = null, side = null;

    var split = el("div", "lit-split lit-tr-split");
    view.appendChild(split);
    var left = ui.card(split, { tab: "PDF", tone: "t-1", title: "원문" });
    var status = el("p", "hint lit-status");
    left.body.appendChild(status);
    var c = ui.card(split, { tab: "Translation", tone: "t-2", title: "번역" });
    c.el.classList.add("lit-tr-card");
    var trTools = el("div", "lit-tr-tools");
    var modes = el("div", "lit-modes");
    [["ko", "번역만"], ["side", "원문 + 번역"]].forEach(function (m) {
      var b0 = el("button", "chip" + (st(p).mode === m[0] ? " active" : ""), m[1]); b0.type = "button"; b0.setAttribute("data-mode", m[0]);
      b0.addEventListener("click", function () {
        st(p).mode = m[0]; H.safeSet("hds_lit_trmode", m[0]);
        Array.prototype.forEach.call(modes.children, function (x) { x.classList.toggle("active", x === b0); });
        draw();
      });
      modes.appendChild(b0);
    });
    var fol = el("button", "chip lit-follow" + (follow ? " active" : ""), "PDF 따라가기"); fol.type = "button";
    fol.title = "PDF를 넘기면 번역도 같은 쪽으로 따라가요";
    fol.addEventListener("click", function () { follow = !follow; H.safeSet("hds_lit_follow", follow ? "1" : "0"); fol.classList.toggle("active", follow); syncPage(true); });
    /* 크게 보기: 원문 PDF + 번역 fill the window, the translation gets the wider side; Esc or the button returns */
    var trFull = el("button", "tool-btn lit-full-btn lit-tr-full-btn", "⛶ 크게 보기"); trFull.type = "button";
    trFull.title = "번역을 화면 가득 크게 보기 (Esc로 돌아오기)"; trFull.setAttribute("aria-pressed", "false");
    var trAddedFull = false;
    function setTrFull(on) {
      if (on) { trAddedFull = !split.classList.contains("lit-full"); split.classList.add("lit-full", "lit-full-tr"); document.body.classList.add("lit-full-open"); }
      else {
        split.classList.remove("lit-full-tr");
        if (trAddedFull) { split.classList.remove("lit-full"); document.body.classList.remove("lit-full-open"); }
        trAddedFull = false;
      }
      trFull.textContent = on ? "✕ 크게 보기 닫기" : "⛶ 크게 보기"; trFull.setAttribute("aria-pressed", on ? "true" : "false");
      if (viewer && slot(p, "en").pdf) { viewer.layout(); }
      syncPage(true);
    }
    function trIsFull() { return split.classList.contains("lit-full") && split.classList.contains("lit-full-tr"); }
    trFull.addEventListener("click", function () { setTrFull(!trIsFull()); });
    function onTrKey(e) {
      if (!document.body.contains(split)) { document.removeEventListener("keydown", onTrKey); return; }
      if (e.key === "Escape" && trIsFull() && !(viewer && viewer.saver && !viewer.saver.pop.hidden)) { setTrFull(false); }
    }
    document.addEventListener("keydown", onTrKey);
    App.unsubs.push(function () { document.removeEventListener("keydown", onTrKey); if (trIsFull()) { document.body.classList.remove("lit-full-open"); } });
    var trRight = el("div", "lit-tr-tools-r"); trRight.appendChild(fol); trRight.appendChild(penButton()); trRight.appendChild(word); trRight.appendChild(trFull);
    trTools.appendChild(modes); trTools.appendChild(trRight);
    c.body.appendChild(trTools);
    var pane = el("div", "lit-pane lit-tr-pane");
    var list = el("div", "lit-tr lit-fs");
    pane.appendChild(list);
    c.body.appendChild(pane);
    c.body.appendChild(el("p", "hint lit-tr-hint", "문단을 누르면 PDF에서 그 문단으로 가요. 원문 · 번역 어디서 드래그해도 모은 문장에 저장돼요(짝이 되는 영어 · 한국어 문장도 같이). 형광펜을 켜면 첫 단어 · 끝 단어를 눌러서 고르고, 문단을 눌러 PDF로 가는 기능은 잠시 쉬어요."));
    selectionSaver(pane, p, function (node) {
      var row = node.closest && node.closest(".lit-tr-row");
      if (!row || !cur) { return null; }
      var i = Number(row.getAttribute("data-i")), t = (data && data.translation || [])[i] || {};
      var inKo = st(p).mode === "ko" || !!(node.closest && node.closest(".lit-tr-ko"));
      return { paperId: cur.id, page: t.page || null, src: inKo ? "ko" : "en", row: i };
    }, function (h, joined) {
      /* 번역문 → keep the matching English sentence; English line → keep the matching Korean sentence */
      var tr = data && data.translation;
      if (tr && !joined && tr[h.row]) { h.page = trPage(tr[h.row], h.text, h.src); }
      var r = tr && pairFor(tr, h, h.src, joined ? null : h.row);
      if (!r) { return h.src === "ko" ? { orig: (tr && tr[h.row] || {}).en || "" } : null; }
      return h.src === "ko" ? { orig: r.text, pair: r.aligned } : { ko: r.text, pair: r.aligned };
    });
    viewer = pdfViewer(left.body, p, {
      side: "en", openFile: ctl.openFile, connect: ctl.connect, onPlaced: function () { if (side) { side.draw(); } },
      translation: function (id) { return cur && cur.id === id && data ? data.translation : null; },
      onPage: function (n) { if (n !== pdfPage) { pdfPage = n; syncPage(false); } }
    });
    viewer.pane.addEventListener("drop", function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) { ctl.openFile(f); }
    });
    /* 해외 논문 목록 (its own, apart from 한국 논문 분석), then this paper's 모은 문장 at the very bottom */
    bar = paperBar(view, p, {
      side: "en", list: true, status: status,
      onChange: function (paper) { show(paper); },
      onHl: function () { if (viewer) { viewer.remark(); } markTr(); if (side) { side.draw(); } }
    });
    var hc = ui.card(view, { tab: "Highlights", tone: "t-2", title: "모은 문장", wide: true });
    hc.el.classList.add("lit-tr-hl");
    side = hlSide(hc.body, p, function (h) { goHl(h); });
    function goHl(h) {
      if (slot(p, "en").pdf && slot(p, "en").pdf.paperId === h.paperId) { viewer.goText(h.page, h.ko ? (h.raw || h.text) : (h.orig || h.raw || h.text)); }
      else { status.textContent = "이 논문의 PDF를 열면 인용을 눌러 그 쪽으로 갈 수 있어요."; }
    }

    function draw() {
      clear(list);
      list.className = "lit-tr lit-fs" + (st(p).mode === "ko" ? " ko-only" : "");
      var tr = data && data.translation;
      if (!cur) { list.appendChild(ui.empty("논문을 고르세요.")); return; }
      if (!tr || !tr.length) {
        list.appendChild(ui.empty(cur.lang && cur.lang !== "en" ? "이 논문은 영어 논문이 아니라 번역이 없어요." : "아직 번역이 없어요. Claude에게 \"번역해 줘\"라고 하면 요약 JSON에 번역을 넣어 드려요."));
        return;
      }
      var lastPage = null;
      tr.forEach(function (t, i) {
        if (t.page && t.page !== lastPage) {
          var ph = el("div", "lit-tr-page", "PDF " + t.page + "쪽"); ph.setAttribute("data-page", t.page);
          list.appendChild(ph); lastPage = t.page;
        }
        var row = el("div", "lit-tr-row"); row.setAttribute("data-i", i);
        if (t.page) { row.setAttribute("data-page", t.page); }
        /* text of a figure or table: set apart from the body so it isn't read as the next paragraph */
        if (trIsFig(t)) { row.classList.add("lit-tr-fig"); row.setAttribute("data-label", "그림 · 표"); }
        row.appendChild(el("div", "lit-tr-ko", t.ko || ""));
        row.appendChild(el("div", "lit-tr-en", t.en || ""));
        row.addEventListener("click", function () {
          var s0 = window.getSelection && window.getSelection();
          if (PEN || (s0 && !s0.isCollapsed)) { return; }
          if (t.page && slot(p, "en").pdf && cur && slot(p, "en").pdf.paperId === cur.id) {
            /* I picked this paragraph: move only the PDF; the translation stays where I clicked (no 따라가기 jump) */
            pdfPage = t.page; markCur();
            viewer.goText(t.page, t.en || "");
          }
        });
        list.appendChild(row);
      });
      markTr();
      syncPage(true);
    }
    /* 형광펜 on the translation: what I dragged here, and the matched sentence of what I dragged in the PDF */
    function markTr() {
      if (!cur) { return; }
      var tr = data && data.translation || [];
      var mine = st(p).hl.filter(function (h) { return !h.fig && h.paperId === cur.id; });
      Array.prototype.forEach.call(list.querySelectorAll(".lit-tr-row"), function (row) {
        var t = tr[Number(row.getAttribute("data-i"))] || {};
        var nds = [];
        mine.forEach(function (h) { if (!h.page || !t.page || trOnPage(t, h.page) || h.page === t.page - 1) { nds = nds.concat(needlesOf(h)); } });
        Array.prototype.forEach.call(row.children, function (cell) { markText(cell, nds); });
      });
    }
    /* mark the rows of the PDF page I'm on; when 따라가기 is on, scroll the translation to that page */
    function markCur() {
      var n = slot(p, "en").pdf && cur && slot(p, "en").pdf.paperId === cur.id ? pdfPage : 0;
      Array.prototype.forEach.call(list.querySelectorAll(".lit-tr-row"), function (r) { r.classList.toggle("cur", !!n && trOnPage(data.translation[Number(r.getAttribute("data-i"))] || {}, n)); });
      return n;
    }
    function syncPage(scroll) {
      var n = markCur();
      if (!follow || !n) { return; }
      var heads = list.querySelectorAll(".lit-tr-page"), target = null;
      Array.prototype.forEach.call(heads, function (h) { if (Number(h.getAttribute("data-page")) <= n) { target = h; } });
      if (target) { pane.scrollTop = target.offsetTop - list.offsetTop; }
      else if (scroll) { pane.scrollTop = 0; }
    }
    function show(paper) {
      if (viewer) { viewer.show(paper); }
      if (side) { side.show(paper); }
      if (cur && paper && cur.id === paper.id) { cur = paper; return; }
      cur = paper; data = null;
      if (unwatch) { unwatch(); App.unsubs = App.unsubs.filter(function (u) { return u !== unwatch; }); unwatch = null; }
      draw();
      if (paper) { unwatch = App.watchDoc(R(p).paper(paper.id), function (d) { data = d; draw(); }); }
    }
    show(bar.current());
  }

  /* ========== 모은 문장 탭 ========== */
  function renderHighlights(view, p) {
    tabsFor(view, p, "hl");
    /* papers · days: what is picked ({ id: 1 } / { "2026-12-23": 1 }); nothing picked = all */
    var f = { papers: {}, days: {}, sec: "", q: "" };
    /* 모은 문장 + [내보내기 ▾] on top, then one panel: 논문 목록 (tick papers) → [문장 N개 보기] → the sentences */
    var root = el("section", "lit-hlp lit-fs"), top = el("div", "lit-hlp-top"), topL = el("div", "lit-hlp-topl");
    topL.appendChild(el("h2", "lit-hlp-title", "모은 문장"));
    var savedMsg = el("p", "lit-saved-msg"); topL.appendChild(savedMsg);
    top.appendChild(topL); root.appendChild(top);
    var panel = el("div", "lit-hlp-panel"), paneP = el("div", "lit-ps lit-pick-papers"), paneL = el("div", "lit-hlp-lines");
    panel.appendChild(paneP); panel.appendChild(paneL); root.appendChild(panel); view.appendChild(root);
    paneL.hidden = true;
    var tools = el("div", "lit-hl-tools");
    /* a button that opens a small panel under it (outside click or Esc closes) */
    function dropper(cls, label, parent) {
      var w = el("div", "lit-drop-wrap " + cls), b = el("button", "tool-btn lit-drop-btn"), box = el("div", "lit-drop-box");
      b.type = "button"; b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-haspopup", "dialog");
      box.setAttribute("role", "dialog"); box.setAttribute("aria-label", label); box.hidden = true;
      w.appendChild(b); w.appendChild(box); parent.appendChild(w);
      var o = { btn: b, box: box, open: function (on) { if (on) { drops.forEach(function (x) { if (x !== o) { x.open(false); } }); if (o.onOpen) { o.onOpen(); } } box.hidden = !on; b.setAttribute("aria-expanded", on ? "true" : "false"); } };
      b.addEventListener("click", function () { o.open(box.hidden); });
      w._drop = o; drops.push(o);
      return o;
    }
    var drops = [];
    function dropOut(e) { drops.forEach(function (o) { if (!o.box.hidden && !o.box.parentNode.contains(e.target)) { o.open(false); } }); }
    function dropEsc(e) { if (e.key === "Escape") { drops.forEach(function (o) { if (!o.box.hidden) { o.open(false); o.btn.focus(); } }); } }
    document.addEventListener("mousedown", dropOut); document.addEventListener("keydown", dropEsc);
    App.unsubs.push(function () { document.removeEventListener("mousedown", dropOut); document.removeEventListener("keydown", dropEsc); });
    var ex = dropper("lit-ex", "내보내기", top), dd = dropper("lit-pick-days", "모은 날짜 고르기", tools);
    ex.btn.className = "lit-btn dark lit-ex-btn"; ex.btn.textContent = "내보내기"; ex.btn.appendChild(el("span", "lit-ex-caret", "▼"));
    var chips = el("div", "lit-chips");
    var q = el("input", "lit-q"); q.type = "search"; q.placeholder = "문장 · 메모 검색"; q.setAttribute("aria-label", "문장 검색");
    tools.appendChild(q);
    var back = el("div", "lit-hlp-back"), backBtn = el("button", "lit-btn lit-hlp-backbtn", "← 논문 목록"), backT = el("span", "lit-hlp-backt"); backBtn.type = "button";
    back.appendChild(backBtn); back.appendChild(backT);
    paneL.appendChild(back); paneL.appendChild(tools); paneL.appendChild(chips);
    /* ticked sentences ({ id: 1 }): kept while I change the filter, so I can gather from several papers */
    var ticked = {};
    var pickBar = el("div", "lit-hl-pickbar"), allLab = el("label", "lit-hl-pickall"), allBox = el("input"), pickN = el("span", "hint lit-hl-pickn"), pickClr = el("button", "tool-btn lit-hl-pickclr", "체크 모두 풀기");
    allBox.type = "checkbox"; pickClr.type = "button";
    allLab.appendChild(allBox); allLab.appendChild(el("span", "", "보이는 문장 모두 고르기"));
    pickBar.appendChild(allLab); pickBar.appendChild(pickN); pickBar.appendChild(pickClr);
    paneL.appendChild(pickBar);
    function tickedItems() { return st(p).hl.filter(function (h) { return ticked[h.id]; }); }
    var pick = {
      on: function (id) { return !!ticked[id]; },
      set: function (ids, v) { ids.forEach(function (id) { if (v) { ticked[id] = 1; } else { delete ticked[id]; } }); drawPick(); }
    };
    allBox.addEventListener("change", function () { pick.set(filtered().map(function (h) { return h.id; }), allBox.checked); });
    pickClr.addEventListener("click", function () { pick.set(Object.keys(ticked), false); });
    /* only the boxes and the counts change, the list itself is not redrawn */
    function drawPick() {
      var shown = filtered(), on = tickedItems(), vis = shown.filter(function (h) { return ticked[h.id]; }).length;
      function look(box, n, all) { box.checked = all > 0 && n === all; box.indeterminate = n > 0 && n < all; }
      Array.prototype.forEach.call(list.querySelectorAll(".lit-hl-paper"), function (card) {
        var bs = card.querySelectorAll(".lit-hl-pick"), n = 0;
        Array.prototype.forEach.call(bs, function (b) { b.checked = !!ticked[b.closest(".lit-hl-item").getAttribute("data-id")]; if (b.checked) { n += 1; } });
        look(card.querySelector(".lit-hl-pickpaper"), n, bs.length);
      });
      look(allBox, vis, shown.length); allBox.disabled = !shown.length;
      pickN.textContent = on.length ? on.length + "개 체크함" + (on.length > vis ? " (지금 안 보이는 " + (on.length - vis) + "개 포함)" : "") : "문장 앞 네모를 누르면 그 문장만 Word로 받을 수 있어요";
      pickClr.hidden = !on.length;
      drawExport();
    }
    var list = el("div", "lit-hl-list");
    paneL.appendChild(list);
    var refs = el("div", "lit-refs");
    paneL.appendChild(refs);
    /* one line of the 내보내기 panel: icon · name · what it does · how many */
    var ICON = { ko: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 11h3.5c0 3-1.3 4.800-3.500 6M15 10.500v7M15 13.500h1.500"/>', down: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M12 10v7M9 14l3 3 3-3"/>', plus: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M12 11v6M9 14h6"/>', check: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 14l2 2 4-4"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>', code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>', undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5 5 0 0 1 0 10H9"/>' };
    function exRow(b, cls, icon, title, sub) {
      b = b || el("button"); b.type = "button"; b.className = "lit-ex-row " + cls; b.textContent = "";
      var i = el("span", "lit-ex-ic"); i.setAttribute("aria-hidden", "true");
      i.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + ICON[icon] + "</svg>";
      var tx = el("span", "lit-ex-tx"), t1 = el("span", "lit-ex-t", title), t2 = el("span", "lit-ex-s", sub), n = el("span", "lit-ex-n");
      tx.appendChild(t1); tx.appendChild(t2); b.appendChild(i); b.appendChild(tx); b.appendChild(n);
      var busy = false;
      b._t = t1;
      b._set = function (title2, sub2, cnt) { if (busy) { return; } t1.textContent = title2; t2.textContent = sub2; n.textContent = String(cnt); b.disabled = !cnt; };
      b._busy = function (on) { busy = on; if (on) { t2.textContent = "만드는 중…"; } else { drawExport(); } };
      return b;
    }
    var copyBtn = exRow(null, "lit-ex-refs", "copy", "참고문헌 복사", "클립보드에 복사");
    var jsonBtn = exRow(null, "lit-ex-json", "code", "JSON 내보내기", "백업 · 다른 도구용");
    var unsaveAll = exRow(null, "lit-unsave-all", "undo", "저장 표시 되돌리기", "");
    /* [새 문장만]: only what isn't in a Word file yet. Either button marks its sentences as saved (savedAt), so the next file has only new ones */
    var going = null;
    function hlDoc(items, what, noFilter, koOnly) {
      going = items.map(function (h) { return h.id; });
      var kept = mergeDup(items).length, gs = byPaper(items), ps = papersOf(items);
      var blocks = [{ kind: "title", runs: PROJ[p].name + ": 모은 문장 정리" },
        { kind: "p", runs: "선행 논문 " + gs.length + "편에서 모은 문장(" + what + " " + items.length + "개" + (kept < items.length ? ", 겹치는 " + (items.length - kept) + "개는 합침" : "") + ")을 논문별로 나누고, 그 안에서 " + SECTIONS.join(" · ") + " 순으로 정리한 자료입니다. 문장은 논문에 나오는 순서이고, 괄호 안은 쪽번호, 굵은 글씨는 메모입니다. " + (koOnly ? "한국어만 담았고, 번역이 없는 문장은 [번역 없음]을 붙여 원문으로 두었습니다. " : "") + "저장한 날: " + H.todayStr() + (noFilter ? "" : filterText()) }];
      function known(x) { return !!(x && (x.authors || []).filter(Boolean).length); }
      function name(g) { return known(g.paper) ? apaInText(Object.assign({}, g.paper, { offset: 0 }), null).replace(/^\(|\)$/g, "") : g.paper ? fileName(g.paper).title : g.label; }
      function under(g) { return known(g.paper) ? g.paper.title || g.paper.file || "" : g.paper ? fileName(g.paper).from : ""; }
      var used = SECTIONS.filter(function (sec) { return items.some(function (h) { return h.section === sec; }); }), cw = 1100;
      if (gs.length > 1) {
        gs.forEach(function (g, i) {
          var left = mergeDup(g.items);
          blocks.push({ kind: "toc", mark: "lit" + i, runs: name(g), sub: used.length < 2 ? "" : SECTIONS.filter(function (sec) { return left.some(function (h) { return h.section === sec; }); }).join(" · ") });
        });
        if (ps.length) { blocks.push({ kind: "toc", mark: "litref", runs: "참고문헌" }); }
        blocks.push({ kind: "newpage" });
        /* which paper has how many sentences for which part of my paper */
        blocks.push({ kind: "h2", runs: "한눈에 보기" }, { kind: "table", widths: [9412 - cw * used.length].concat(used.map(function () { return cw; })), head: ["논문"].concat(used),
          rows: gs.map(function (g) {
            var left = mergeDup(g.items);
            return [name(g)].concat(used.map(function (sec) { var n = left.filter(function (h) { return h.section === sec; }).length; return n ? n + "개" : "—"; }));
          }) });
      }
      /* one heading per paper, its sentences under it with (p. …) only; the full references once at the end */
      gs.forEach(function (g, i) {
        blocks.push({ kind: "h2", mark: "lit" + i, runs: name(g) });
        if (under(g)) { blocks.push({ kind: "small", runs: under(g), keep: true }); }
        blocks = blocks.concat(hlBlocks(p, g.items, { pageOnly: true, koOnly: koOnly }));
      });
      if (ps.length) { blocks.push({ kind: "h2", mark: "litref", runs: "참고문헌" }); ps.forEach(function (x) {
        if (known(x)) { blocks.push({ kind: "ref", runs: apaRefRuns(x) }); return; }
        var fn = fileName(x);
        blocks.push({ kind: "ref", runs: [{ text: fn.title + (fn.from ? " (" + fn.from + ")" : "") + " " }, { text: "[서지 정보를 넣어 주세요]", color: "7F7F7F" }] });
      }); }
      return blocks;
    }
    /* savedAt = when it went into a Word file; savedPrev = the savedAt before that, so one save can be taken back even after a reload */
    function stamp(ids, change) {
      return updateHighlights(p, function (xs) {
        return xs.map(function (h) {
          if (ids.indexOf(h.id) === -1) { return h; }
          var o = Object.assign({}, h); change(o);
          if (!o.savedAt) { delete o.savedAt; } if (!o.savedPrev) { delete o.savedPrev; }
          return o;
        });
      });
    }
    function markSaved() {
      var now = new Date().toISOString();
      ex.open(false);
      return stamp(going, function (o) { o.savedPrev = o.savedAt; o.savedAt = now; });
    }
    /* under the title: the latest save and [되돌리기] (press again for the save before it) */
    function drawSaved() {
      var hl = st(p).hl, last = hl.reduce(function (a, h) { return h.savedAt && h.savedAt > a ? h.savedAt : a; }, "");
      clear(savedMsg);
      if (!last) { savedMsg.textContent = "논문 " + st(p).papers.length + "편에서 모은 문장 " + hl.length + "개"; return; }
      var ids = hl.filter(function (h) { return h.savedAt === last; }).map(function (h) { return h.id; });
      var d = new Date(last), old = !isNaN(d) && H.dateKey(d) !== H.todayStr();
      savedMsg.appendChild(document.createTextNode((old ? (d.getMonth() + 1) + "월 " + d.getDate() + "일에 " : "") + ids.length + "개를 저장한 문장으로 표시했어요 · "));
      var un = el("button", "lit-unsave", "되돌리기"); un.type = "button"; un.title = "이 문장들을 다시 새 문장으로 돌려요";
      un.addEventListener("click", function () {
        un.disabled = true;
        stamp(ids, function (o) { o.savedAt = o.savedPrev; delete o.savedPrev; }).catch(function (e) { un.disabled = false; window.alert("되돌리지 못했어요: " + e.message); });
      });
      savedMsg.appendChild(un);
    }
    /* [저장 표시 되돌리기]: the ticked sentences, or else the ones picked now */
    function unsaveItems() { var t = tickedItems(); return (t.length ? t : filtered()).filter(function (h) { return h.savedAt; }); }
    unsaveAll.addEventListener("click", function () {
      var ids = unsaveItems().map(function (h) { return h.id; });
      if (!ids.length || !window.confirm("저장한 문장 " + ids.length + "개를 다시 새 문장으로 돌릴까요? 문장은 지워지지 않아요.")) { return; }
      ex.open(false);
      stamp(ids, function (o) { delete o.savedAt; delete o.savedPrev; }).catch(function (e) { window.alert("되돌리지 못했어요: " + e.message); });
    });
    function drawExport() {
      var t = tickedItems().length, all = filtered().length, nw = fresh().length, un = unsaveItems().length;
      var only = Object.keys(f.papers).length && !Object.keys(f.days).length && !f.sec && !f.q;
      wordPick._set("체크한 문장 저장", t ? "네모로 체크한 문장" : "문장 앞 네모를 체크하세요", t);
      word._set(picked() ? "고른 문장 저장" : "전체 문장 저장", only ? "선택한 논문의 문장" : picked() ? "조건에 맞는 문장" : "모든 논문의 문장", all);
      wordNew._set("새 문장만 저장", nw ? "아직 저장하지 않은 문장" : "새로 모은 문장이 없어요", nw);
      var ks = koItems(), no = ks.filter(function (h) { return !h.fig && !koOf(h); }).length;
      wordKo._set("한국어만 저장", no ? "번역 없는 " + no + "개는 영어로 들어가요" : (t ? "체크한" : picked() ? "고른" : "모든") + " 문장을 영어 원문 없이", ks.length);
      unsaveAll._set("저장 표시 되돌리기", !un ? "저장한 문장이 없어요" : (t ? "체크한" : picked() ? "고른" : "저장한") + " 문장을 새 문장으로", un);
      copyBtn.disabled = jsonBtn.disabled = !all;
    }
    function fresh() { return filtered().filter(function (h) { return !h.savedAt; }); }
    var wordNew = wordButton("새 문장만 Word로 저장", function () {
      var items = fresh();
      if (!items.length) { throw new Error("새로 모은 문장이 없어요. 전에 저장한 문장까지 받으려면 [전체 문장 저장]을 누르세요."); }
      return hlDoc(items, "새 문장");
    }, function () { return "모은문장_" + PROJ[p].short + "_새문장_" + H.todayStr() + ".docx"; }, markSaved);
    exRow(wordNew, "lit-word-new", "plus", "새 문장만 저장", "");
    function picked() { return Object.keys(f.papers).length > 0 || Object.keys(f.days).length > 0 || !!f.sec || !!f.q || !!psSec; }
    function shownDoc() {
      var items = filtered();
      if (!items.length) { throw new Error("저장할 문장이 없어요."); }
      return hlDoc(items, picked() ? "고른 문장" : "전체");
    }
    /* picked days go into the file name: 모은문장_IAS_2026-12-21~2026-12-23_모은날.docx */
    function shownName() {
      var ds = Object.keys(f.days).sort();
      if (ds.length) { return "모은문장_" + PROJ[p].short + "_" + ds[0] + (ds.length > 1 ? "~" + ds[ds.length - 1] : "") + "_모은날.docx"; }
      return "모은문장_" + PROJ[p].short + (picked() ? "_고른문장_" : "_전체_") + H.todayStr() + ".docx";
    }
    var word = wordButton("전체 Word로 저장", shownDoc, shownName, markSaved);
    exRow(word, "lit-word-all", "down", "전체 문장 저장", "");
    var wordDay = wordButton("이 날짜 문장 Word로 저장", shownDoc, shownName, markSaved);
    wordDay.classList.add("lit-word-day");
    var wordPick = wordButton("체크한 문장 Word로 저장", function () {
      var items = tickedItems();
      if (!items.length) { throw new Error("먼저 문장 앞 네모를 눌러 체크하세요."); }
      return hlDoc(items, "체크한 문장", true);
    }, function () { return "모은문장_" + PROJ[p].short + "_체크한문장_" + H.todayStr() + ".docx"; }, markSaved);
    exRow(wordPick, "lit-word-pick", "check", "체크한 문장 저장", "");
    /* 한국어만: the ticked sentences, or else the ones picked now */
    function koItems() { var t = tickedItems(); return t.length ? t : filtered(); }
    var wordKo = wordButton("한국어만 저장", function () {
      var t = tickedItems().length;
      return hlDoc(koItems(), t ? "체크한 문장" : picked() ? "고른 문장" : "전체", !!t, true);
    }, function () { return "모은문장_" + PROJ[p].short + (tickedItems().length ? "_체크한문장" : picked() ? "_고른문장" : "_전체") + "_한국어_" + H.todayStr() + ".docx"; }, markSaved);
    exRow(wordKo, "lit-word-ko", "ko", "한국어만 저장", "");
    ex.box.appendChild(el("div", "lit-ex-label", "Word 파일"));
    [wordPick, word, wordNew, wordKo].forEach(function (b) { ex.box.appendChild(b); });
    ex.box.appendChild(el("div", "lit-ex-line"));
    [unsaveAll, copyBtn, jsonBtn].forEach(function (b) { ex.box.appendChild(b); });
    root.appendChild(el("p", "hint lit-hl-tip", "Whimsical 마인드맵은 [내보내기 › JSON 내보내기]로 받은 파일을 연구 폴더에 두고 Claude에게 \"모은 문장 Whimsical로 정리해 줘\"라고 하면 만들어 드려요."));

    function filterText() {
      var bits = [];
      var ps = Object.keys(f.papers).map(function (id) { return paperById(p, id); }).filter(Boolean), ds = Object.keys(f.days).sort();
      if (ps.length) { bits.push(ps.length > 3 ? "고른 논문 " + ps.length + "편" : ps.map(paperLabel).join(", ")); }
      if (ds.length) { bits.push("모은 날 " + ds.join(", ")); }
      if (psSec && !ps.length) { bits.push(psSec === "none" ? "분류 안 한 논문" : useLabel(psSec) + " 논문"); }
      if (f.sec) { bits.push(f.sec); }
      if (f.q) { bits.push("검색 \"" + f.q + "\""); }
      return bits.length ? " · " + bits.join(" · ") : "";
    }
    function dayOf(h) { var d = new Date(h.createdAt || ""); return isNaN(d) ? "" : H.dateKey(d); }
    function okPaper(h) { return Object.keys(f.papers).length ? !!f.papers[h.paperId] : (!psSec || okUse(paperById(p, h.paperId))); }
    function okDay(h) { return !Object.keys(f.days).length || !!f.days[dayOf(h)]; }
    function base() { return st(p).hl.filter(function (h) { return okPaper(h) && okDay(h) && (!f.q || (h.text + " " + (h.orig || "") + " " + (h.ko || "") + " " + (h.memo || "")).toLowerCase().indexOf(f.q.toLowerCase()) !== -1); }); }
    function filtered() { return base().filter(function (h) { return !f.sec || h.section === f.sec; }); }
    function papersOf(items) {
      var seen = {};
      return items.map(function (h) { return h.paperId; }).filter(function (id) { if (seen[id]) { return false; } seen[id] = 1; return true; })
        .map(function (id) { return paperById(p, id); }).filter(Boolean)
        .sort(function (a, b) { return lastName((a.authors || [""])[0] || a.title).localeCompare(lastName((b.authors || [""])[0] || b.title)); });
    }
    /* papers in author order, each with its sentences; sentences of a deleted paper go last */
    function byPaper(items) {
      var out = papersOf(items).map(function (x) { return { paper: x, label: paperLabel(x), items: items.filter(function (h) { return h.paperId === x.id; }) }; });
      var lost = items.filter(function (h) { return !paperById(p, h.paperId); });
      if (lost.length) { out.push({ paper: null, label: "지워진 논문", items: lost }); }
      return out;
    }
    function drawChips() {
      clear(chips);
      var b0 = base();
      [""].concat(SECTIONS).forEach(function (sec) {
        var n = sec ? b0.filter(function (h) { return h.section === sec; }).length : b0.length;
        var b = el("button", "chip" + (f.sec === sec ? " active" : ""), sec || "전체"); b.type = "button"; b.setAttribute("data-sec", sec);
        b.appendChild(el("span", "chip-n", String(n)));
        b.addEventListener("click", function () { f.sec = sec; draw(); });
        chips.appendChild(b);
      });
    }
    function draw() { keepPlace(list, drawNow); }
    function drawNow() { drawList(); drawPick(); drawSaved(); }
    function drawList() {
      drawChips();
      clear(list); clear(refs);
      var items = filtered();
      var ids0 = Object.keys(f.papers);
      backT.textContent = (ids0.length === 1 && paperById(p, ids0[0]) ? paperLabel(paperById(p, ids0[0])) : ids0.length ? "논문 " + ids0.length + "편" : "모든 논문") + " · 문장 " + items.length + "개";
      drawDays();
      var anySaved = st(p).hl.some(function (h) { return h.savedAt; });
      if (!items.length) {
        list.appendChild(ui.empty(st(p).hl.length ? "조건에 맞는 문장이 없어요." : "아직 모은 문장이 없어요. [한국 논문 분석] · [해외 논문 분석] 탭의 PDF에서 글을 드래그해 보세요."));
        return;
      }
      /* one card per paper: who · year · title once, then its sentences by 묶음, each with only its page */
      byPaper(items).forEach(function (g) {
        var card = el("div", "lit-hl-paper"); if (g.paper) { card.setAttribute("data-paper", g.paper.id); }
        var hd = el("div", "lit-hl-phead");
        var pb = el("input", "lit-hl-pickpaper"); pb.type = "checkbox"; pb.title = "이 논문 문장 모두 고르기"; pb.setAttribute("aria-label", "이 논문 문장 모두 고르기: " + g.label);
        pb.addEventListener("change", function () { pick.set(g.items.map(function (h) { return h.id; }), pb.checked); });
        hd.appendChild(pb);
        if (g.paper) {
          var cite = apaInText(Object.assign({}, g.paper, { offset: 0 }), null);
          hd.appendChild(el("span", "lit-hl-pcite", cite.replace(/^\(|\)$/g, "")));
          hd.appendChild(el("span", "lit-hl-pside " + sideOf(g.paper), sideOf(g.paper) === "en" ? "해외" : "한국"));
          hd.appendChild(el("span", "lit-hl-ptitle", g.paper.title || g.paper.file || "제목 없음"));
        } else { hd.appendChild(el("span", "lit-hl-pcite", "지워진 논문")); }
        hd.appendChild(el("span", "count lit-hl-pn", g.items.length + "개"));
        card.appendChild(hd);
        SECTIONS.forEach(function (sec) {
          var xs = inOrder(p, g.items.filter(function (h) { return h.section === sec; }));
          if (!xs.length) { return; }
          card.appendChild(el("h3", "lit-h", sec + " · " + xs.length));
          xs.forEach(function (h) { card.appendChild(hlItem(p, h, { pageOnly: true, isNew: anySaved && !h.savedAt, pick: pick })); });
        });
        list.appendChild(card);
      });
      var ps = papersOf(items);
      if (ps.length) {
        refs.appendChild(el("div", "f-label", "참고문헌 (APA 7)"));
        ps.forEach(function (x) { refs.appendChild(refEl(x)); });
      }
    }
    /* 논문 목록: search · 한국/해외 · tick papers. Ticking changes only the boxes and the counts */
    var psSide = "", psHead = el("div", "lit-ps-head"), psQ = el("input", "lit-ps-q"), psSides = el("div", "lit-ps-sides"), psList = el("div", "lit-ps-list"), psFoot = el("div", "lit-ps-foot");
    psQ.type = "search"; psQ.placeholder = "저자, 연도, 제목으로 논문 찾기"; psQ.setAttribute("aria-label", "논문 찾기");
    [["", "전체"], ["ko", "한국"], ["en", "해외"]].forEach(function (a) {
      var b = el("button", "lit-ps-side", a[1]); b.type = "button"; b.setAttribute("data-side", a[0]);
      b.addEventListener("click", function () { psSide = a[0]; drawPapers(); });
      psSides.appendChild(b);
    });
    /* 논문 분류: each paper can be marked 서론 · 방법론 · 논의 (papers[].use). The row filters the list by it,
       and with no paper ticked [문장 N개 보기] opens the sentences of the papers shown */
    var psSec = "", psSecs = el("div", "lit-ps-sides lit-ps-secs");
    psSecs.setAttribute("role", "group"); psSecs.setAttribute("aria-label", "논문 분류로 고르기");
    [["", "모든 분류"]].concat(USES.map(function (u) { return [u, useLabel(u)]; }), [["none", "분류 안 함"]]).forEach(function (a) {
      var b = el("button", "lit-ps-side lit-ps-sec", a[1]); b.type = "button"; b.setAttribute("data-sec", a[0]);
      b.addEventListener("click", function () { psSec = a[0]; drawPapers(); draw(); });
      psSecs.appendChild(b);
    });
    function usesOf(x) { return (x && x.use || []).filter(function (u) { return USES.indexOf(u) !== -1; }); }
    function okUse(x) { return !psSec || (psSec === "none" ? !usesOf(x).length : usesOf(x).indexOf(psSec) !== -1); }
    function toggleUse(x, u) {
      var has = usesOf(x).indexOf(u) !== -1;
      x.use = has ? usesOf(x).filter(function (v) { return v !== u; }) : USES.filter(function (v) { return v === u || usesOf(x).indexOf(v) !== -1; });
      drawPapers(); draw();
      savePapers(p, st(p).papers.map(function (y) { return y.id === x.id ? x : y; })).catch(function (e) { window.alert("분류를 저장하지 못했어요: " + e.message); });
    }
    var psN = el("span", "lit-ps-n"), psAll = el("button", "lit-btn lit-ps-all", "모두 선택"), psClr = el("button", "lit-btn lit-ps-clr", "선택 해제"), psSee = el("button", "lit-btn dark lit-ps-see");
    psAll.type = psClr.type = psSee.type = "button";
    psHead.appendChild(psQ); psHead.appendChild(psSides); psHead.appendChild(psSecs);
    [psN, psAll, psClr, psSee].forEach(function (x) { psFoot.appendChild(x); });
    [psHead, psList, psFoot].forEach(function (x) { paneP.appendChild(x); });
    function whoYear(x) {
      if ((x.authors || []).filter(Boolean).length) { var ct = apaInText(Object.assign({}, x, { offset: 0 }), null).slice(1, -1), k = ct.lastIndexOf(", "); return k > 0 ? ct.slice(0, k) + " · " + ct.slice(k + 2) : ct; }
      var from = fileName(x).from;
      return !from ? "저자·연도 미표기" : /^\d{4}$/.test(from) ? from + " · 저자 미표기" : from;
    }
    function titleOf(x) { return ((x.authors || []).filter(Boolean).length ? x.title : fileName(x).title) || x.file || "제목 없음"; }
    function psShown() {
      var k = psQ.value.trim().toLowerCase(), xs = st(p).papers;
      return xs.filter(function (x) { return sideOf(x) === "ko"; }).concat(xs.filter(function (x) { return sideOf(x) === "en"; })).filter(function (x) {
        return (!psSide || sideOf(x) === psSide) && okUse(x) && (!k || [x.title, x.file, x.year, (x.authors || []).join(" "), whoYear(x)].join(" ").toLowerCase().indexOf(k) !== -1);
      });
    }
    function drawPapers() {
      Object.keys(f.papers).forEach(function (id) { if (!paperById(p, id)) { delete f.papers[id]; } });
      Array.prototype.forEach.call(psSides.children, function (b) { var on = b.getAttribute("data-side") === psSide; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      Array.prototype.forEach.call(psSecs.children, function (b) {
        var sec = b.getAttribute("data-sec"), on = sec === psSec, n = st(p).papers.filter(function (x) { return !sec || (sec === "none" ? !usesOf(x).length : usesOf(x).indexOf(sec) !== -1); }).length;
        b.classList.toggle("active", on); b.setAttribute("aria-pressed", on ? "true" : "false");
        var c = b.querySelector(".chip-n") || b.appendChild(el("span", "chip-n")); c.textContent = String(n);
      });
      var foc = psList.contains(document.activeElement) ? document.activeElement.closest(".lit-pick-row").getAttribute("data-paper") : null;
      clear(psList);
      var xs = psShown();
      xs.forEach(function (x) {
        var l = el("label", "lit-pick-row"), i = el("input"), tx = el("span", "lit-pick-tx"); i.type = "checkbox"; l.setAttribute("data-paper", x.id);
        i.addEventListener("change", function () { if (i.checked) { f.papers[x.id] = 1; } else { delete f.papers[x.id]; } drawTicks(); draw(); });
        var tt = el("span", "lit-pick-t", titleOf(x)); tt.title = titleOf(x);
        tx.appendChild(tt); tx.appendChild(el("span", "lit-pick-s", whoYear(x)));
        l.appendChild(i); l.appendChild(tx);
        /* 서론 · 방법론 · 논의 marks: press to put the paper in (or take it out of) that 분류 */
        var tags = el("span", "lit-use-tags");
        USES.forEach(function (u) {
          var on = usesOf(x).indexOf(u) !== -1, t = el("button", "lit-use" + (on ? " on" : ""), useLabel(u)); t.type = "button"; t.setAttribute("data-use", u);
          t.setAttribute("aria-pressed", on ? "true" : "false"); t.title = on ? useLabel(u) + "에서 빼기" : useLabel(u) + " 논문으로 표시";
          t.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); toggleUse(x, u); });
          tags.appendChild(t);
        });
        l.appendChild(tags);
        l.appendChild(el("span", "lit-pick-n", String(st(p).hl.filter(function (h) { return h.paperId === x.id; }).length)));
        psList.appendChild(l);
        if (foc === x.id) { i.focus({ preventScroll: true }); }
      });
      if (!xs.length) { psList.appendChild(ui.empty(st(p).papers.length ? "찾는 논문이 없어요." : "아직 논문이 없어요. [한국 논문 분석] · [해외 논문 분석] 탭에서 PDF를 열어 보세요.")); }
      drawTicks();
    }
    function drawTicks() {
      Array.prototype.forEach.call(psList.querySelectorAll(".lit-pick-row"), function (l) { var on = !!f.papers[l.getAttribute("data-paper")]; l.classList.toggle("on", on); l.querySelector("input").checked = on; });
      var n = Object.keys(f.papers).length, xs = psShown(), m = filtered().length;
      psN.textContent = n ? n + "편 선택" : "선택하지 않으면 모든 논문의 문장을 보여요";
      psClr.hidden = !n; psAll.hidden = !xs.length || xs.every(function (x) { return f.papers[x.id]; });
      psSee.textContent = "문장 " + m + "개 보기"; psSee.disabled = !m;
    }
    psQ.addEventListener("input", drawPapers);
    psAll.addEventListener("click", function () { psShown().forEach(function (x) { f.papers[x.id] = 1; }); drawTicks(); draw(); });
    psClr.addEventListener("click", function () { f.papers = {}; drawTicks(); draw(); });
    function toLines(on) {
      paneP.hidden = on; paneL.hidden = !on;
      /* the sentence filters belong to the sentence screen, so the counts on the 논문 목록 are always whole papers */
      if (!on) { f.days = {}; f.sec = ""; f.q = q.value = ""; drawPapers(); }
      draw();
      if (root.getBoundingClientRect().top < 0) { root.scrollIntoView({ block: "start" }); }
      (on ? backBtn : psSee).focus({ preventScroll: true });
    }
    psSee.addEventListener("click", function () { toLines(true); });
    backBtn.addEventListener("click", function () { toLines(false); });
    /* small calendar: days with 모은 문장 show how many; press a day to pick it (several are fine), press again to let go */
    var calMonth = null;
    function drawDays() {
      var ds = Object.keys(f.days).sort();
      dd.btn.textContent = "모은 날짜" + (ds.length ? ": " + ds[0] + (ds.length > 1 ? " 외 " + (ds.length - 1) + "일" : "") : "") + " ▾";
      dd.btn.classList.toggle("picked", ds.length > 0);
      if (!calMonth) { calMonth = new Date(); calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1); }
      /* counts follow the picked papers, so the calendar shows only days that have something to save */
      var cnt = {};
      st(p).hl.forEach(function (h) { if (okPaper(h)) { var k = dayOf(h); if (k) { cnt[k] = (cnt[k] || 0) + 1; } } });
      /* redrawing must not drop the keyboard focus */
      var foc = dd.box.contains(document.activeElement) ? document.activeElement.getAttribute("data-k") : null;
      clear(dd.box);
      var y = calMonth.getFullYear(), m = calMonth.getMonth();
      var hd = el("div", "lit-cal-head");
      [[-1, "‹", "이전 달"], [1, "›", "다음 달"]].forEach(function (a) {
        var b = el("button", "tool-btn", a[1]); b.type = "button"; b.setAttribute("aria-label", a[2]); b.setAttribute("data-k", "m" + a[0]);
        b.addEventListener("click", function () { calMonth = new Date(y, m + a[0], 1); drawDays(); });
        hd.appendChild(b);
        if (a[0] < 0) { hd.appendChild(el("strong", "lit-cal-title", y + "년 " + (m + 1) + "월")); }
      });
      dd.box.appendChild(hd);
      var grid = el("div", "lit-cal-grid");
      ["일", "월", "화", "수", "목", "금", "토"].forEach(function (d) { grid.appendChild(el("span", "lit-cal-dow", d)); });
      for (var i = 0; i < new Date(y, m, 1).getDay(); i++) { grid.appendChild(el("span")); }
      for (var d0 = 1; d0 <= new Date(y, m + 1, 0).getDate(); d0++) {
        (function (d) {
          var k = H.dateKey(new Date(y, m, d)), n = cnt[k] || 0, on = !!f.days[k];
          var b = el("button", "lit-cal-day" + (on ? " sel" : "") + (n ? " has" : "") + (k === H.todayStr() ? " today" : "")); b.type = "button";
          b.setAttribute("data-day", k); b.setAttribute("data-k", k); b.setAttribute("aria-pressed", on ? "true" : "false");
          b.setAttribute("aria-label", (m + 1) + "월 " + d + "일, 모은 문장 " + n + "개"); b.disabled = !n && !on;
          b.appendChild(el("span", "", String(d))); b.appendChild(el("small", "", n ? String(n) : ""));
          b.addEventListener("click", function () { if (f.days[k]) { delete f.days[k]; } else { f.days[k] = 1; } draw(); });
          grid.appendChild(b);
        })(d0);
      }
      dd.box.appendChild(grid);
      var ft = el("div", "lit-cal-foot"), all = el("button", "tool-btn", "모든 날짜"); all.type = "button"; all.disabled = !ds.length; all.setAttribute("data-k", "all");
      all.addEventListener("click", function () { f.days = {}; draw(); });
      wordDay._label = ds.length ? "Word로 저장 (" + filtered().length + ")" : "날짜를 고르세요";
      if (!/만드는 중/.test(wordDay.textContent)) { wordDay.textContent = wordDay._label; wordDay.disabled = !ds.length || !filtered().length; }
      ft.appendChild(all); ft.appendChild(wordDay);
      dd.box.appendChild(ft);
      if (foc) { var fb = dd.box.querySelector("[data-k='" + foc + "']"); if (fb && !fb.disabled) { fb.focus(); } }
    }
    /* open on the month of the latest sentence (or of the picked day) */
    dd.onOpen = function () {
      var ks = Object.keys(f.days).concat(Object.keys(f.days).length ? [] : st(p).hl.filter(okPaper).map(dayOf)).filter(Boolean).sort();
      if (ks.length) { var d = H.parseKey(ks[ks.length - 1]); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
      drawDays();
    };
    q.addEventListener("input", function () { f.q = q.value.trim(); draw(); });
    copyBtn.addEventListener("click", function () { H.copyText(papersOf(filtered()).map(apaRef).join("\n"), copyBtn._t); });
    jsonBtn.addEventListener("click", function () {
      ex.open(false);
      var items = filtered();
      var obj = { type: "hds-lit-highlights", version: 1, project: p, exportedAt: new Date().toISOString(),
        papers: papersOf(items).map(function (x) { return Object.assign({}, x, { apa: apaRef(x) }); }),
        highlights: byPaper(items).reduce(function (a, g) { return a.concat(inOrder(p, g.items)); }, []).map(function (h) { return Object.assign({}, h, { cite: apaInText(paperById(p, h.paperId), h.page) }); }) };
      saveBlob(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }), "모은문장_" + PROJ[p].short + "_" + H.todayStr() + ".json");
    });
    App.watchDoc(R(p).list, function (d) { st(p).papers = d && d.papers ? d.papers : []; drawPapers(); draw(); });
    App.watchDoc(R(p).hl, function (d) { st(p).hl = d && d.items ? d.items : []; drawPapers(); draw(); orderSoon(); });
    /* find the places a moment later, once both lists have arrived */
    var orderT = null;
    function orderSoon() { clearTimeout(orderT); orderT = setTimeout(function () { placeAll(p, function () { if (document.body.contains(list)) { draw(); } }); }, 300); }
  }

  /* ---------- pages ---------- */
  Object.keys(PROJ).forEach(function (p) {
    var P = PROJ[p], b = P.base;
    App.page({ id: b, title: "선행 논문 분석 · " + P.name, navLabel: P.name, tabLabel: "한국 논문 분석", render: function (view) { renderAnalysis(view, p); } });
    App.page({ id: b + "-tr", title: "선행 논문 분석 · " + P.name + " · 해외 논문 분석", tabLabel: "해외 논문 분석", navHidden: true, navParent: b, render: function (view) { renderTranslation(view, p); } });
    App.page({ id: b + "-hl", title: "선행 논문 분석 · " + P.name + " · 모은 문장", tabLabel: "모은 문장", navHidden: true, navParent: b, render: function (view) { renderHighlights(view, p); } });
  });

  App.lit = { fitsName: fitsName, findRenamed: findRenamed, wordClean: wordClean, wordStats: wordStats, fileName: fileName, findInDir: findInDir, syncJsonFrom: syncJsonFrom, pairFor: pairFor, markText: markText, keyOf: keyOf, sentences: sentences, PROJ: PROJ, SECTIONS: SECTIONS, apaInText: apaInText, apaRef: apaRef, apaRefRuns: apaRefRuns, journalPage: journalPage, importJson: importJson, inOrder: inOrder, trPage: trPage,
    addHighlight: addHighlight, parseApa: parseApa, tidy: tidy, _dropOpen: function (p) { slot(p, "ko").pdf = null; slot(p, "en").pdf = null; }, slot: slot, sideOf: sideOf, viaPdfDir: viaPdfDir, buildDocx: buildDocx, mergeDup: mergeDup, docxXml: docxXml, loadPdfjs: loadPdfjs, refs: R };
})(window.App);
