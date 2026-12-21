/* Hello dear Sunny — 박사 › Obsidian: 여기에 적은 글을 옵시디언 볼트(써니)에 .md 노트로 바로 넣어요.
   볼트 폴더를 한 번 연결하면(Chrome · Edge) 폴더 핸들을 IndexedDB "hds-lit"의 "dir:obsidian"에 기억해요.
   글은 볼트(구글 드라이브 안)에만 쓰고, Firestore에는 저장하지 않아요. 최근에 보낸 노트 목록만 이 브라우저(hds_obs_recent)에 기억해요.
   종류: 오늘 일지에 덧붙이기(일지/YYYY-MM-DD.md, 일지 템플릿 모양) · 논문 메모(논문/<이름>.md, 논문 메모 템플릿 모양) · 새 노트(<이름>.md). */
(function (App) {
  "use strict";
  var ui = App.ui, H = App.h, el = H.el, clear = H.clear;
  var CAN = !!window.showDirectoryPicker;
  var DAYS = ["일", "월", "화", "수", "목", "금", "토"];
  var MODES = [
    { k: "daily", l: "오늘 일지에 덧붙이기" },
    { k: "paper", l: "논문 메모" },
    { k: "note", l: "새 노트" }
  ];

  /* ---------- 볼트 폴더 핸들 (선행 논문 분석과 같은 IndexedDB를 씀) ---------- */
  function idbReq(mode, fn) {
    if (!window.indexedDB) { return Promise.reject(new Error("no indexedDB")); }
    return new Promise(function (res, rej) {
      var rq = window.indexedDB.open("hds-lit", 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore("pdfs"); };
      rq.onerror = function () { rej(rq.error); };
      rq.onsuccess = function () {
        var db = rq.result, tx, r, out;
        try { tx = db.transaction("pdfs", mode); r = fn(tx.objectStore("pdfs")); } catch (e) { db.close(); rej(e); return; }
        if (r) { r.onsuccess = function () { out = r.result; }; }
        tx.oncomplete = function () { db.close(); res(out); };
        tx.onerror = tx.onabort = function () { db.close(); rej(tx.error); };
      };
    });
  }
  var memo = { dir: undefined };
  function getVault() {
    if (memo.dir !== undefined) { return Promise.resolve(memo.dir); }
    return idbReq("readonly", function (s) { return s.get("dir:obsidian"); }).catch(function () { return null; })
      .then(function (h) { memo.dir = h || null; return memo.dir; });
  }
  function setVault(h) {
    memo.dir = h;
    return idbReq("readwrite", function (s) { s.put(h, "dir:obsidian"); }).catch(function () { /* 테스트용 가짜 핸들은 저장이 안 될 수 있어요 */ });
  }
  /* → { state: "none" | "prompt" | "ok", dir } (ask: 이번 클릭으로 허락을 물어도 될 때) */
  function vaultState(ask) {
    return getVault().then(function (h) {
      if (!h) { return { state: "none" }; }
      if (!h.queryPermission) { return { state: "ok", dir: h }; }
      return h.queryPermission({ mode: "readwrite" }).then(function (s0) {
        if (s0 === "granted") { return { state: "ok", dir: h }; }
        if (!ask) { return { state: "prompt", dir: h }; }
        return h.requestPermission({ mode: "readwrite" }).then(function (s1) { return { state: s1 === "granted" ? "ok" : "prompt", dir: h }; });
      });
    }).catch(function () { return { state: "none" }; });
  }

  /* ---------- 파일 읽기 · 쓰기 ---------- */
  function safeName(s) {
    return String(s || "").replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).replace(/[. ]+$/, "");
  }
  function fileIn(dir, path, create) {
    var parts = path.split("/"), name = parts.pop();
    return parts.reduce(function (pr, d) { return pr.then(function (h) { return h.getDirectoryHandle(d, { create: create }); }); }, Promise.resolve(dir))
      .then(function (d) { return d.getFileHandle(name, { create: create }); });
  }
  function readText(dir, path) {
    return fileIn(dir, path, false).then(function (fh) { return fh.getFile(); }).then(function (f) { return f.text(); })
      .catch(function (e) { if (e && (e.name === "NotFoundError" || e.name === "TypeMismatchError")) { return null; } throw e; });
  }
  function writeText(dir, path, text) {
    return fileIn(dir, path, true).then(function (fh) { return fh.createWritable(); })
      .then(function (w) { return Promise.resolve(w.write(text)).then(function () { return w.close(); }); });
  }

  /* ---------- 노트 모양 (볼트의 템플릿과 같게) ---------- */
  function dayTitle(d) { return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일 (" + DAYS[d.getDay()] + ")"; }
  function dailyTemplate(d) {
    return "---\n날짜: " + H.dateKey(d) + "\n---\n# " + dayTitle(d) + "\n\n## 오늘 할 일\n- [ ] \n\n## 한 일 · 기록\n\n\n## 메모 · 아이디어\n\n";
  }
  /* "## 제목" 칸 끝(다음 ## 앞)에 줄들을 넣어요. 칸이 없으면 맨 끝에 칸을 만들어요. 빈 "- [ ] " 자리는 할 일로 채워요 */
  function addToSection(md, head, lines) {
    if (!lines.length) { return md; }
    var rows = md.replace(/\r\n/g, "\n").split("\n");
    var at = -1;
    for (var i = 0; i < rows.length; i++) { if (/^##\s+/.test(rows[i]) && rows[i].replace(/^##\s+/, "").trim() === head) { at = i; break; } }
    if (at === -1) {
      while (rows.length && rows[rows.length - 1].trim() === "") { rows.pop(); }
      return rows.concat(["", "## " + head].concat(lines, [""])).join("\n");
    }
    var end = rows.length;
    for (var j = at + 1; j < rows.length; j++) { if (/^#{1,2}\s+/.test(rows[j])) { end = j; break; } }
    var body = rows.slice(at + 1, end).filter(function (r) { return !/^\s*-\s\[\s\]\s*$/.test(r); });
    while (body.length && body[body.length - 1].trim() === "") { body.pop(); }
    while (body.length && body[0].trim() === "") { body.shift(); }
    var isTask = /^\s*-\s\[[ xX]\]/.test(lines[0]);
    var merged = body.length ? body.concat(isTask ? [] : [""], lines) : lines.slice();
    return rows.slice(0, at + 1).concat(merged, [""], rows.slice(end)).join("\n");
  }
  /* 할 일 줄(- [ ] …, [ ] …)은 "오늘 할 일"로, 나머지는 "한 일 · 기록"으로 (앞에 보낸 시각) */
  function splitDaily(text, d) {
    var tasks = [], rest = [];
    String(text).replace(/\r\n/g, "\n").split("\n").forEach(function (ln) {
      var m = /^\s*(?:-\s*)?\[\s?\]\s*(.+)$/.exec(ln);
      if (m) { tasks.push("- [ ] " + m[1].trim()); } else { rest.push(ln); }
    });
    while (rest.length && !rest[rest.length - 1].trim()) { rest.pop(); }
    while (rest.length && !rest[0].trim()) { rest.shift(); }
    if (rest.length) { rest[0] = "- " + H.pad2(d.getHours()) + ":" + H.pad2(d.getMinutes()) + " " + rest[0].replace(/^\s*-\s+/, ""); rest = rest.map(function (r, i) { return i ? "  " + r : r; }); }
    return { tasks: tasks, rest: rest };
  }
  function mergeDaily(md, text, d) {
    var s = splitDaily(text, d);
    md = md === null || md === undefined ? dailyTemplate(d) : md;
    md = addToSection(md, "오늘 할 일", s.tasks);
    return addToSection(md, "한 일 · 기록", s.rest);
  }
  function yaml(v) { v = String(v || ""); return /[:#\[\]{}",']|^\s|\s$/.test(v) ? JSON.stringify(v) : v; }
  function paperTemplate(meta, d) {
    return "---\n저자: " + yaml(meta.authors) + "\n연도: " + yaml(meta.year) + "\n제목: " + yaml(meta.title) + "\n학술지: " + yaml(meta.journal) +
      "\n상태: 읽는 중\n태그: [논문]\n작성일: " + H.dateKey(d) + "\n---\n# " + meta.name + "\n\n## 한 줄 요약\n\n\n## 연구 목적 · 질문\n\n\n## 방법 (대상 · 척도 · 분석)\n\n\n## 주요 결과\n\n\n## 내 논문에 쓸 점 · 인용할 문장\n\n";
  }
  function stamp(d) { return "*" + H.dateKey(d) + " " + H.pad2(d.getHours()) + ":" + H.pad2(d.getMinutes()) + "*"; }
  function mergePaper(md, text, meta, d) {
    md = md === null || md === undefined ? paperTemplate(meta, d) : md;
    return addToSection(md, "내 논문에 쓸 점 · 인용할 문장", [stamp(d)].concat(String(text).replace(/\r\n/g, "\n").trim().split("\n")));
  }
  function noteTemplate(name, d) { return "---\n작성일: " + H.dateKey(d) + "\n태그: []\n---\n# " + name + "\n\n"; }
  function mergeNote(md, text, name, d) {
    var body = String(text).replace(/\r\n/g, "\n").trim();
    if (md === null || md === undefined) { return noteTemplate(name, d) + body + "\n"; }
    return md.replace(/\s+$/, "") + "\n\n" + stamp(d) + "\n" + body + "\n";
  }
  /* 선행 논문 → 노트 이름 · 머리말 */
  function paperMeta(x) {
    var first = String((x.authors || [""])[0] || "").split(",")[0].trim();
    var short = String(x.title || x.file || "").split(/[:?.]/)[0].trim().split(/\s+/).slice(0, 6).join(" ");
    return {
      name: safeName((first + (x.year || "")) + (short ? " " + short : "")) || "논문 메모",
      authors: (x.authors || []).join("; "), year: x.year || "", title: x.title || "", journal: x.journal || ""
    };
  }

  /* 보내기: { mode, text, name, meta, now } → 쓴 파일 경로 */
  function send(dir, o) {
    var d = o.now || new Date(), path;
    if (o.mode === "daily") {
      path = "일지/" + H.dateKey(d) + ".md";
      return readText(dir, path).then(function (md) { return writeText(dir, path, mergeDaily(md, o.text, d)); }).then(function () { return path; });
    }
    var name = safeName(o.name);
    if (!name) { return Promise.reject(new Error("노트 이름을 적어 주세요.")); }
    if (o.mode === "paper") {
      path = "논문/" + name + ".md";
      var meta = Object.assign({ authors: "", year: "", title: "", journal: "" }, o.meta || {}, { name: name });
      return readText(dir, path).then(function (md) { return writeText(dir, path, mergePaper(md, o.text, meta, d)); }).then(function () { return path; });
    }
    path = name + ".md";
    return readText(dir, path).then(function (md) { return writeText(dir, path, mergeNote(md, o.text, name, d)); }).then(function () { return path; });
  }

  function lsGet(k, dflt) { try { var v = localStorage.getItem(k); return v === null ? dflt : JSON.parse(v); } catch (e) { return dflt; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function obsLink(vault, path) { return "obsidian://open?vault=" + encodeURIComponent(vault || "") + "&file=" + encodeURIComponent(path.replace(/\.md$/, "")); }
  function ago(t) {
    var d = new Date(t), now = new Date();
    if (H.dateKey(d) === H.dateKey(now)) { return (d.getHours() < 12 ? "오전 " : "오후 ") + ((d.getHours() % 12) || 12) + ":" + H.pad2(d.getMinutes()); }
    var diff = Math.round((new Date(H.dateKey(now)) - new Date(H.dateKey(d))) / 86400000);
    return diff === 1 ? "어제" : H.dateKey(d);
  }

  App.page({
    id: "obsidian", title: "Obsidian", navLabel: "Obsidian",
    render: function (view) {
      var st = { mode: lsGet("hds_obs_mode", "daily"), vault: null, papers: [] };
      if (!MODES.some(function (m) { return m.k === st.mode; })) { st.mode = "daily"; }

      var c = ui.card(view, { tab: "Obsidian", tone: "t-1", title: "옵시디언에 보내기", wide: true });
      c.el.classList.add("obs-card");
      var head = el("div", "obs-head");
      var badge = el("button", "obs-vault", "📁 볼트 연결"); badge.type = "button";
      head.appendChild(badge);
      c.body.appendChild(head);

      var modes = el("div", "obs-modes lit-chips");
      MODES.forEach(function (m) {
        var b = el("button", "chip", m.l); b.type = "button"; b.setAttribute("data-mode", m.k);
        b.addEventListener("click", function () { st.mode = m.k; lsSet("hds_obs_mode", m.k); drawMode(); });
        modes.appendChild(b);
      });
      c.body.appendChild(modes);

      var extra = el("div", "obs-extra");
      var psel = el("select", "lit-select obs-paper"); psel.setAttribute("aria-label", "선행 논문에서 고르기");
      var nameIn = el("input", "obs-name"); nameIn.type = "text"; nameIn.setAttribute("aria-label", "노트 이름");
      extra.appendChild(psel); extra.appendChild(nameIn);
      c.body.appendChild(extra);

      var ta = el("textarea", "obs-text"); ta.rows = 6;
      ta.placeholder = "적고 [보내기]를 누르세요. Ctrl + Enter로도 보내져요.\n예) IAS 3요인 구조 다시 보기\n- [ ] 지도교수님께 분석 계획 메일";
      ta.value = lsGet("hds_obs_draft", "");
      ta.addEventListener("input", function () { lsSet("hds_obs_draft", ta.value); });
      c.body.appendChild(ta);

      var foot = el("div", "obs-foot");
      var where = el("span", "hint obs-where", "");
      var sendBtn = el("button", "tool-btn obs-send", "보내기 →"); sendBtn.type = "button";
      foot.appendChild(where); foot.appendChild(sendBtn);
      c.body.appendChild(foot);
      var msg = el("p", "hint obs-msg", ""); c.body.appendChild(msg);
      if (!CAN) { c.body.appendChild(el("p", "hint bad", "이 브라우저는 폴더에 쓰기를 지원하지 않아요. 컴퓨터의 Chrome이나 Edge에서 열어 주세요.")); }

      var rc = ui.card(view, { tab: "Recent", tone: "t-2", title: "최근에 보낸 노트", wide: true });
      var recentBox = el("div", "obs-recent"); rc.body.appendChild(recentBox);

      function path() {
        if (st.mode === "daily") { return "일지/" + H.todayStr() + ".md"; }
        var n = safeName(nameIn.value) || "(노트 이름)";
        return (st.mode === "paper" ? "논문/" : "") + n + ".md";
      }
      function drawWhere() {
        where.textContent = "→ " + path() + (st.mode === "daily" ? " · 할 일(- [ ])은 '오늘 할 일', 나머지는 '한 일 · 기록'에 들어가요"
          : st.mode === "paper" ? " · '내 논문에 쓸 점 · 인용할 문장'에 들어가요(없으면 논문 메모 템플릿으로 새로 만듦)" : " · 같은 이름이 있으면 그 노트 끝에 이어 붙여요");
      }
      function drawMode() {
        Array.prototype.forEach.call(modes.children, function (b) { b.classList.toggle("active", b.getAttribute("data-mode") === st.mode); });
        extra.hidden = st.mode === "daily";
        psel.hidden = st.mode !== "paper";
        nameIn.placeholder = st.mode === "paper" ? "노트 이름 (예: Chatton2023 HoNOS-13)" : "노트 이름 (비우면 첫 줄로)";
        drawWhere();
      }
      function drawPapers() {
        clear(psel);
        var o0 = el("option", "", "선행 논문에서 고르기 (서지 정보가 같이 들어가요)"); o0.value = ""; psel.appendChild(o0);
        st.papers.forEach(function (x, i) {
          var o = el("option", "", "[" + x.proj + "] " + paperMeta(x).name); o.value = String(i); psel.appendChild(o);
        });
      }
      psel.addEventListener("change", function () {
        var x = st.papers[Number(psel.value)];
        if (x && psel.value !== "") { nameIn.value = paperMeta(x).name; }
        drawWhere();
      });
      nameIn.addEventListener("input", drawWhere);
      ta.addEventListener("input", function () { if (st.mode === "note" && !nameIn.value.trim()) { drawWhere(); } });
      ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSend(); } });

      function drawVault(s) {
        st.vault = s.state === "ok" ? s.dir : null;
        badge.classList.toggle("ok", s.state === "ok");
        badge.textContent = s.state === "ok" ? "📁 " + (s.dir.name || "볼트") + " 볼트 연결됨" : s.state === "prompt" ? "📁 볼트 쓰기 허락하기" : "📁 볼트 연결";
        badge.title = s.state === "ok" ? "Shift + 누르면 다른 볼트를 골라요" : "옵시디언 볼트 폴더(예: 0. AI › 옵시디언 › 써니)를 골라 주세요";
      }
      function pick() {
        if (!CAN) { msg.textContent = "Chrome이나 Edge에서 연결할 수 있어요."; return Promise.resolve(); }
        return window.showDirectoryPicker({ id: "hds-obsidian", mode: "readwrite" }).then(function (h) {
          return (h.getDirectoryHandle ? h.getDirectoryHandle(".obsidian").then(function () { return true; }, function () { return false; }) : Promise.resolve(true))
            .then(function (isVault) {
              return setVault(h).then(function () { drawVault({ state: "ok", dir: h }); msg.classList.toggle("bad", !isVault);
                msg.textContent = isVault ? "'" + h.name + "' 볼트를 연결했어요." : "'" + h.name + "' 폴더를 연결했어요. 옵시디언 볼트(.obsidian 폴더가 있는 곳)가 맞는지 확인해 주세요."; });
            });
        }).catch(function (e) { if (e && e.name !== "AbortError") { msg.textContent = "연결하지 못했어요: " + (e.message || e); } });
      }
      badge.addEventListener("click", function (e) {
        if (e.shiftKey || !memo.dir) { pick(); return; }
        vaultState(true).then(function (s) { if (s.state === "none") { pick(); } else { drawVault(s); } });
      });

      function drawRecent() {
        clear(recentBox);
        var xs = lsGet("hds_obs_recent", []);
        if (!xs.length) { recentBox.appendChild(ui.empty("아직 보낸 노트가 없어요.")); return; }
        xs.forEach(function (r) {
          var row = el("div", "obs-row");
          var a = el("a", "obs-open", "📄 " + r.path); a.href = obsLink(r.vault, r.path); a.title = "옵시디언에서 열기";
          row.appendChild(a); row.appendChild(el("span", "count", ago(r.at)));
          recentBox.appendChild(row);
        });
      }
      function remember(p) {
        var xs = lsGet("hds_obs_recent", []).filter(function (r) { return r.path !== p; });
        xs.unshift({ path: p, vault: st.vault && st.vault.name || "", at: Date.now() });
        lsSet("hds_obs_recent", xs.slice(0, 8));
      }

      var busy = false;
      function doSend() {
        var text = ta.value.trim();
        msg.classList.remove("bad");
        if (!text) { msg.classList.add("bad"); msg.textContent = "보낼 내용을 적어 주세요."; ta.focus(); return Promise.resolve(); }
        if (busy) { return Promise.resolve(); }
        busy = true;
        return vaultState(true).then(function (s) {
          drawVault(s);
          if (s.state !== "ok") { throw new Error(s.state === "prompt" ? "볼트에 쓰도록 허락해 주세요(위 [📁 볼트 쓰기 허락하기])." : "먼저 위 [📁 볼트 연결]로 옵시디언 볼트 폴더를 골라 주세요."); }
          var x = st.mode === "paper" && psel.value !== "" ? st.papers[Number(psel.value)] : null;
          var name = nameIn.value.trim() || (st.mode === "note" ? text.split("\n")[0].replace(/^[#\-\s]+/, "").slice(0, 40) : "");
          return send(s.dir, { mode: st.mode, text: text, name: name, meta: x ? paperMeta(x) : null });
        }).then(function (p) {
          remember(p); drawRecent();
          ta.value = ""; lsSet("hds_obs_draft", "");
          clear(msg); msg.appendChild(document.createTextNode("보냈어요 → " + p + " "));
          var a = el("a", "", "옵시디언에서 열기"); a.href = obsLink(st.vault && st.vault.name, p); msg.appendChild(a);
        }).catch(function (e) { msg.classList.add("bad"); msg.textContent = e && e.message ? e.message : String(e); })
          .then(function () { busy = false; });
      }
      sendBtn.addEventListener("click", doSend);

      drawMode(); drawRecent(); drawPapers();
      vaultState(false).then(drawVault);
      Promise.all(["ias", "diss"].map(function (p) {
        return App.doc("research/lit_" + p).get().then(function (snap) {
          var d = snap.exists ? snap.data() : null;
          return ((d && d.papers) || []).map(function (x) { return Object.assign({}, x, { proj: p === "ias" ? "IAS" : "비선형" }); });
        }).catch(function () { return []; });
      })).then(function (lists) { st.papers = [].concat.apply([], lists); drawPapers(); });
      App.obsidianView = { send: doSend };
    }
  });

  App.obsidian = { send: send, mergeDaily: mergeDaily, mergePaper: mergePaper, mergeNote: mergeNote, addToSection: addToSection, paperMeta: paperMeta, safeName: safeName,
    setVault: setVault, _reset: function () { memo.dir = undefined; } };
})(window.App);
