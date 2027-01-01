/* Local self-test only (file:// + ?mock&selftest): walks every page and exercises add/edit/delete */
(function () {
  "use strict";
  var results = { ok: [], fail: [], errors: [] };
  var out = document.createElement("pre");
  out.id = "selftest";
  document.body.appendChild(out);
  window.addEventListener("error", function (e) { results.errors.push("onerror: " + e.message + " @" + String(e.filename || "").split("/").pop() + ":" + e.lineno); });
  window.addEventListener("unhandledrejection", function (e) { results.errors.push("rejection: " + (e.reason && e.reason.message || e.reason)); });
  console.error = function () { results.errors.push("console.error: " + Array.prototype.join.call(arguments, " ")); };
  window.confirm = function () { return true; };
  window.alert = function (m) { results.errors.push("alert: " + m); };
  window.__noAutofocus = true;

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function ok(name, cond, info) { (cond ? results.ok : results.fail).push(cond ? name : name + " :: " + (info || "")); }
  function $(s, root) { return (root || document).querySelector(s); }
  function $$(s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); }
  function submit(form) { form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); }
  function change(input) { input.dispatchEvent(new Event("change", { bubbles: true })); }
  function setVal(input, v) { input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })); }
  async function go(id) { location.hash = "#/" + id; await sleep(120); }
  function itemCount(p) { return $$(".item-card, .items-table tbody tr", p).length; }
  function fillForm(form) {
    $$("input, textarea, select", form).forEach(function (i) {
      if (i.tagName === "SELECT" || i.type === "checkbox") { return; }
      if (i.type === "number") { i.value = "7"; }
      else if (i.type === "date") { i.value = "2026-09-25"; }
      else if (i.type === "url") { i.value = "https://example.com/x"; }
      else { i.value = "테스트 " + Math.floor(Math.random() * 1000); }
    });
  }

  async function testPanels(id) {
    var n = $$("#view .items-panel").length;
    for (var pi = 0; pi < n; pi++) {
      var p = $$("#view .items-panel")[pi];
      var label = id + " panel#" + pi;
      var before = itemCount(p);
      var quick = $(".quick-add", p);
      if (quick) {
        var first = $("input", quick);
        first.value = "빠른 추가 항목";
        submit(quick);
      } else {
        var addBtn = $$(".items-tools .tool-btn", p).filter(function (b) { return b.textContent.charAt(0) === "+"; })[0];
        if (!addBtn) { ok(label + " add-button", false, "no + button"); continue; }
        addBtn.click(); await sleep(40);
        var form = $(".item-form", p);
        if (!form) { ok(label + " form", false, "form did not open"); continue; }
        fillForm(form); submit(form);
      }
      await sleep(80);
      p = $$("#view .items-panel")[pi];
      var after = itemCount(p);
      ok(label + " add", after === before + 1, before + "→" + after);
      var ed = $(".icon-btn[title='수정']", p);
      if (ed) {
        ed.click(); await sleep(40);
        var f2 = $(".item-form", p);
        ok(label + " edit-form", !!f2, "no edit form");
        if (f2) { var t = $("input:not([type=checkbox]):not([type=date]):not([type=number]), textarea", f2); if (t) { t.value = t.value + " (수정)"; } submit(f2); await sleep(60); }
        p = $$("#view .items-panel")[pi];
        ok(label + " edit-keeps-count", itemCount(p) === after, itemCount(p) + " vs " + after);
      }
      var del = $$(".icon-btn[title='삭제']", p).pop();
      if (del) {
        del.click(); await sleep(60);
        p = $$("#view .items-panel")[pi];
        ok(label + " delete", itemCount(p) === before, itemCount(p) + " vs " + before);
      }
    }
  }

  async function run() {
    for (var i = 0; i < 40 && !(window.App && App.owner && $("#view").children.length); i++) { await sleep(50); }
    ok("boot", !!(window.App && App.owner), "App.owner false");

    var ids = ["home"];
    App.MENU.forEach(function (g) { g.pages.forEach(function (p) { ids.push(p); }); });
    ok("page count", ids.length === 50, ids.length);
    for (var k = 0; k < ids.length; k++) {
      var id = ids[k];
      ok("registered " + id, !!App.pages[id], "missing page def");
      await go(id);
      var view = $("#view");
      ok("render " + id, view.children.length > 0 && !$(".error-card", view), $(".error-card", view) ? $(".error-card", view).textContent : "empty view");
      if (id === "home") { ok("home has no subnav", $("#subnav").hidden); }
      else {
        var act = $("#subnav a.active");
        ok("subnav-active " + id, !!act && act.getAttribute("data-page") === (App.pages[id].navParent || id), act ? act.getAttribute("data-page") : "none");
        ok("section-active " + id, !!$("#sections .active"), "no active section button");
      }
      if (id !== "home") { ok("head " + id, $("#pageHead .page-title") && $("#pageHead .page-title").textContent === App.pages[id].title, "title mismatch"); }
      if ($$("#view .items-panel").length) { await testPanels(id); }
    }

    /* custom flows */
    await go("home");
    ok("home tiles", $$("#view .tile").length === 4 && $$("#view .tile-label").map(function (n) { return n.textContent; }).join("|") === "진행 중 논문|오늘 집필|오늘 지출|이번 달 지출", $$("#view .tile-label").map(function (n) { return n.textContent; }).join("|"));
    ok("home first row", $$("#view > .desk-grid")[0].children.length === 2 && /Today/.test($$("#view > .desk-grid")[0].children[0].textContent) && $$("#view > .desk-grid")[0].children[1].classList.contains("mood-card") && $$("#view .mood-btn").length === 8 && !$("#view .mood-week") && $$("#view .mood-more").map(function (a) { return a.getAttribute("href"); }).join(",") === "#/personal-diary,#/personal-weekly" && !$("#view .mood-diary"));
    $$("#view .mood-btn")[1].click(); await sleep(60);
    var md0 = $("#view .mood-memo"); md0.value = "테스트 일기"; md0.dispatchEvent(new Event("input")); md0.dispatchEvent(new Event("blur")); await sleep(80);
    var moodDay = ((window.__MOCK_STORE["personal/mood"] || {}).days || {})[App.h.todayStr()] || {};
    ok("mood saves", moodDay.mood === "😊" && moodDay.note === "테스트 일기" && $("#view .mood-btn.on").textContent === "😊", JSON.stringify(moodDay));
    await App.doc("personal/mood").set({ days: { "2026-01-05": { mood: "😢", note: "옛날 일기" } } }, { merge: true });
    await go("personal-weekly"); await sleep(150);
    ok("weekly: no mood card, calendar left, diary right", !cardBy("이번 주 기분") && $$("#view .mood-review > .card h2").map(function (h) { return h.textContent; })[0] === "달력" && /일기$/.test($$("#view .mood-review > .card h2")[1].textContent) && /😊/.test($("#view .mcal-day.today").textContent) && /쓴 일기가 없어요/.test($("#view .review-diary").textContent));
    for (var mi = 0; mi < 40 && $("#view .mcal-nav .mcal-label").textContent !== "2026년 1월"; mi++) { $("#view .mcal-nav .tool-btn").click(); await sleep(10); }
    $("#view .mcal-day[data-date='2026-01-05']").click(); await sleep(30);
    ok("weekly calendar day -> mood + memo on the right", /😢/.test($("#view .mcal-day[data-date='2026-01-05']").textContent) && /옛날 일기/.test($("#view .review-diary").textContent) && /1월 5일/.test(cardBy("1월 5일 (월) 일기") ? "1월 5일" : $$("#view .mood-review > .card h2")[1].textContent), $("#view .review-diary").textContent);
    /* 일정 · 캘린더 기분 → 같은 기록 · 달력 칸 이모티콘 */
    await go("personal-calendar"); await sleep(150);
    var tK = App.h.todayStr();
    $$(".mood-btn", cardBy("오늘의 기분"))[3].click(); await sleep(100);
    ok("calendar mood -> shared record + day cell", ((window.__MOCK_STORE["personal/mood"].days || {})[tK] || {}).mood === "😐" && /😐/.test(($("#view .cal-cell.today .cal-mood") || {}).textContent) && /😐/.test($("#view .cal-under .mood-strip-day.on").textContent) && /오늘 일기 쓰기/.test($("#view .cal-under .mood-more").textContent));
    /* 일기 */
    App.h.safeSet("hds_diary_backup", "");
    await go("personal-diary"); await sleep(200);
    ok("diary page", $("#subnav a.active").getAttribute("data-page") === "personal-diary" && $$("#subnav a[data-page]").map(function (a) { return a.textContent; }).join("|") === "일정 · 캘린더|가계부|알바비|일기|주간 리뷰|베이킹|수학" && !!$("#view .diary-card .cmp-paper") && /3분마다 자동 저장/.test($("#view .cmp-stat").textContent) && $("#view .diary-card .mood-btn.on").textContent === "😐" && /오늘/.test($("#view .diary-date").textContent), $$("#subnav a[data-page]").map(function (a) { return a.textContent; }).join("|"));
    $("#view .cmp-full-btn").click(); await sleep(80);
    var fullEd = $("#view .cmp-editor.cmp-full"), fr = fullEd && fullEd.getBoundingClientRect();
    ok("editor full screen fills the window", !!fullEd && Math.round(fr.width) === window.innerWidth && Math.round(fr.height) === window.innerHeight && /글자 수/.test($("#view .cmp-full-info").textContent) && document.body.classList.contains("cmp-full-open") && /닫기/.test($("#view .cmp-full-btn").textContent), fr && (fr.width + "x" + fr.height));
    if (document.fullscreenElement) { $("#view .cmp-full-btn").click(); } else { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }
    await sleep(80);
    ok("editor full screen closes (Esc / button)", !$("#view .cmp-editor.cmp-full") && !document.body.classList.contains("cmp-full-open"));
    var dp = $("#view .diary-card .cmp-paper"); dp.innerHTML = "<p>오늘의 테스트 일기</p>"; dp.dispatchEvent(new Event("input"));
    $("#view .diary-card .cmp-acts .btn").click(); await sleep(250);
    ok("diary saves", /오늘의 테스트 일기/.test((window.__MOCK_STORE["personal/diary_" + tK] || {}).html) && window.__MOCK_STORE["personal/diary"].days[tK].chars > 0 && $$("#view .cmp-row").length === 1 && /마지막 저장/.test($("#view .cmp-stat").textContent), $("#view .cmp-stat").textContent);
    dp = $("#view .diary-card .cmp-paper"); dp.innerHTML = "<p>나갈 때 저장 확인</p>"; dp.dispatchEvent(new Event("input")); await sleep(1100);
    await go("personal-weekly"); await sleep(250);
    ok("diary saves when leaving the page", /나갈 때 저장 확인/.test(window.__MOCK_STORE["personal/diary_" + tK].html));
    await go("personal-diary"); await sleep(200);
    $("#view .diary-head .tool-btn").click(); await sleep(200);
    ok("diary previous day is empty", $("#view .diary-card .cmp-paper").textContent === "" && !/오늘/.test($("#view .diary-date").textContent) && !$("#view .diary-card .mood-btn.on"));
    $("#view .cmp-open").click(); await sleep(200);
    ok("diary list opens that day", /나갈 때 저장 확인/.test($("#view .diary-card .cmp-paper").textContent) && /오늘/.test($("#view .diary-date").textContent));
    var longDiary = "오늘은 아침부터 비가 왔다. 면접 준비를 하느라 카페에 갔다. 카페에서 면접 질문을 정리했다. 점심은 김밥을 먹었다. 오후에 면접을 봤는데 면접관이 친절했다. 저녁에는 산책을 했다. 면접 결과가 기다려진다.";
    var sumL = App.summarizeDiary(longDiary, 60);
    ok("diary summary is short and keeps key sentences", sumL.length <= 60 && sumL.length < longDiary.length && /면접/.test(sumL) && App.summarizeDiary("짧은 하루.") === "짧은 하루.", sumL);
    await go("personal-weekly"); await sleep(200);
    ok("weekly shows today's diary summary", $("#view .mcal-day.today").classList.contains("diary") && /나갈 때 저장 확인/.test($("#view .review-sum").textContent) && /일기 전체 보기/.test($("#view .review-diary").textContent), $("#view .review-diary").textContent);
    await go("home");
    ok("top sections", $$("#sections .sec-btn").map(function (b) { return b.textContent; }).join(",") === "박사,작가,개인,Necessary", $$("#sections .sec-btn").map(function (b) { return b.textContent; }).join(","));
    ok("logo quote", !!$("#brandQuote .quote-text") && $("#brandQuote .quote-text").textContent.length > 4 && /— .+ · .+/.test($("#brandQuote .quote-author").textContent) && !$("#homeStrip .quote-box"), $("#brandQuote").textContent);
    ok("quote data", App.QUOTES.length >= 30 && App.QUOTES.every(function (q) { return q.t && q.a && q.y; }), App.QUOTES.length);
    ok("home affiliation", !/한국가이던스/.test($(".badges").textContent) && /범죄심리학과 석·박사 수료/.test($(".badges").textContent) && $$(".badge").length === 1);
    ok("home old profile removed", !$("#view [contenteditable]") && !$("#view .bio"));
    $("#sections .sec-btn[data-section='writer']").click(); await sleep(150);
    ok("section click -> writer", /#\/writer-/.test(location.hash) && !!$("#subnav .active"), location.hash);
    ok("subnav count writer", $$("#subnav a[data-page]").length === 6 && $$("#subnav > a[data-page]").map(function (a) { return a.textContent; }).join("|") === "집필 책상|글쓰기 기록|집필|Capture|아이디어 캔버스|문장 · 독서 노트" && $$("#subnav .sub-group").length === 0 && $$("#subnav > *").length === 6, $$("#subnav a[data-page]").length + "/" + $$("#subnav .sub-group").length + "/" + $$("#subnav > *").length);
    $("#sections .sec-btn[data-section='thesis']").click(); await sleep(150);
    ok("subnav count thesis", $$("#subnav a[data-page]").length === 6 && !$("#subnav a[data-page=thesis-home]") && !$("#subnav a[data-link]"), $$("#subnav a[data-page]").length);
    ok("thesis grouped menu", $$("#subnav .sub-group").length === 1 && $$("#subnav > *").map(function (n) { return (n.querySelector(".sub-drop") || n).textContent; }).join("|") === "논문|Obsidian|자격증|AI" && !$("#subnav .sub-row"), $$("#subnav > *").map(function (n) { return (n.querySelector(".sub-drop") || n).textContent; }).join("|"));
    var drop = $("#subnav .sub-caret"); drop.click(); ok("dropdown opens on click", drop.parentNode.classList.contains("open") && drop.getAttribute("aria-expanded") === "true");
    document.body.click(); ok("dropdown closes on outside click", !drop.parentNode.classList.contains("open"));
    var goLinks = $$("#subnav .sub-go");
    ok("group labels go to first page", goLinks.length === 1 && goLinks[0].getAttribute("href") === "#/cert-list" && $("#subnav a.sub-parent").getAttribute("href") === "#/ias-home", goLinks.map(function (a) { return a.getAttribute("href"); }).join(","));
    goLinks[0].click(); await sleep(150);
    ok("자격증 label opens 전체 현황", location.hash === "#/cert-list" && $$("#subnav .sub-group")[0].classList.contains("active"), location.hash);
    await go("ias-home");
    ok("논문 menu rows", $$("#subnav .sub-row").length === 1 && $$("#subnav .sub-row > *").map(function (n) { return (n.querySelector(".sub-go") || n).textContent; }).join("|") === "① IAS 척도 타당화|② 비선형 공격성 임계점|논문 추천|선행 논문 분석" && $("#subnav a.active").getAttribute("data-page") === "ias-home" && $$("#view .page-tab").map(function (a) { return a.textContent; }).join("|") === "개요 · 진행 단계|연구 흐름|문항표|오늘 논문 작성 기록" && !cardBy("핵심 수치") && !cardBy("파일 위치"), $$("#view .page-tab").map(function (a) { return a.textContent; }).join("|"));
    await go("home");

    await go("ias-home");
    ok("ias no import card", !$("#view .ias-notice") && !$("#view .ias-import"));
    await App.ias.importData({ docs: { meta: { stage: "분석", info: { title: "테스트 IAS" } }, items: { items: [{ id: "i1", no: 1, final: "문항", factor: "죄책감 유발", flag: "삭제 검토" }] }, bogus: { x: 1 } } });
    await sleep(150);
    ok("ias import fills", $("#view .flow-chip.active") && $("#view .flow-chip.active").textContent === "분석");
    await go("ias-items");
    ok("ias items table", $$("#view .items-table tbody tr").length === 1 && /삭제 검토 1/.test($("#view .items-summary").textContent), $("#view .items-summary").textContent);
    var iasExp = await App.ias.exportData();
    ok("ias export", iasExp.docs.meta && iasExp.docs.meta.info.title === "테스트 IAS" && !iasExp.docs.bogus);
    ok("thesis-home and 기타 자료 removed", !App.pages["thesis-home"] && !App.pages["proj-overview"] && !App.pages["thesis-writing"] && !App.proj && !!App.pages["thesis-recommend"] && App.MENU[0].pages[0] === "ias-home");
    await go("ai-tools");
    ok("nav labels", $$("#subnav .sub-group")[0].querySelectorAll(".sub-item").length === 4 && /전체 현황/.test($$("#subnav .sub-group")[0].textContent) && /범죄심리사/.test($$("#subnav .sub-group")[0].textContent) && /피해상담사/.test($$("#subnav .sub-group")[0].textContent) && /임상심리사/.test($$("#subnav .sub-group")[0].textContent) && !$("#subnav a[data-page='cert-crime-guide']") && !$("#subnav a[data-page='cert-study']") && !$("#subnav a[data-page='ai-log']"));
    await go("diss-overview");
    var dg = $("#subnav .sub-row .sub-group"); dg.classList.add("open");
    var dm = $(".sub-menu", dg).getBoundingClientRect(), gapEl = document.elementFromPoint(dm.left + 20, dm.top - 3);
    ok("dropdown gap keeps hover (bridge)", !!gapEl && dg.contains(gapEl), gapEl && gapEl.className);
    dg.classList.remove("open");
    ok("diss menu rows", $$("#subnav .sub-row .sub-group.active .sub-item").map(function (a) { return a.textContent; }).join("|") === "연구재단 선정|현재 진행중" && $("#subnav .sub-row .sub-go").getAttribute("href") === "#/diss-overview" && !$("#subnav a[data-page='diss-design']") && !$("#subnav a[data-page='ias-items']"), $$("#subnav .sub-row .sub-item").map(function (a) { return a.textContent; }).join("|"));
    await go("diss-design"); ok("diss tabs under 연구재단 선정", $("#subnav a.active").getAttribute("data-page") === "diss-overview" && $$("#view .page-tab").length === 5);
    /* 연구 흐름도 (research-flow.js): template, accordion, editing, sub-steps */
    await go("diss-current");
    ok("diss-current flow", $$("#view .rf-track > .rf-step").length === 6 && $$("#view .rf-sub").length === 3 && !!$("#view .rf-feedback") && $("#subnav a.active").getAttribute("data-page") === "diss-current" && !!cardBy("연구 시작 체크리스트"));
    ok("flow template placeholders", /\[분석 1\]/.test($("#view .rf-track").textContent) && $$("#view .rf-step")[4].classList.contains("has-sub"));
    $$("#view .rf-node")[1].click(); await sleep(40);
    ok("flow accordion opens", !$("#view .rf-panel").hidden && /선행연구 검토/.test($("#view .rf-panel").textContent) && $$("#view .rf-node")[1].getAttribute("aria-expanded") === "true");
    $$("#view .rf-node")[1].click(); await sleep(40);
    ok("flow accordion closes", $("#view .rf-panel").hidden);
    $$("#view .rf-sub")[1].click(); await sleep(40);
    ok("flow sub opens", /5-2/.test($("#view .rf-panel").textContent));
    $("#view .rf-feedback").click(); await sleep(40);
    ok("flow feedback opens", /지속적 피드백/.test($("#view .rf-panel").textContent));
    $$("#view .rf-tools .tool-btn")[0].click(); await sleep(40);
    ok("flow edit mode", $("#view .rf").classList.contains("editing") && !!$("#view .rf-sub-add"));
    $("#view .rf-sub-add").click(); await sleep(120);
    var fdoc = window.__MOCK_STORE["research/diss_process"];
    ok("flow add sub saves", !!fdoc && fdoc.steps[4].sub.length === 4 && $$("#view .rf-track .rf-sub:not(.rf-sub-add)").length === 4, fdoc && fdoc.steps[4].sub.length);
    var tIn = $("#view .rf-panel input[type=text]"); tIn.value = "문턱값 분석"; change(tIn); await sleep(120);
    ok("flow edit title saves", window.__MOCK_STORE["research/diss_process"].steps[4].sub[3].title === "문턱값 분석");
    var stSel = $("#view .rf-panel select"); stSel.value = "done"; change(stSel); await sleep(120);
    ok("flow status saves", window.__MOCK_STORE["research/diss_process"].steps[4].sub[3].status === "done" && $$("#view .rf-track .rf-sub")[3].getAttribute("data-status") === "done");
    var delSub = $$("#view .rf-panel .tool-btn").filter(function (b) { return /삭제/.test(b.textContent); })[0]; delSub.click(); await sleep(120);
    ok("flow delete sub", window.__MOCK_STORE["research/diss_process"].steps[4].sub.length === 3);
    await App.diss.importData({ docs: { process: { steps: [{ key: "a", title: "하나", hint: "h", detail: "d", status: "done" }, { key: "b", title: "둘", hint: "", detail: "", status: "now", sub: [] }], feedback: { title: "검증", detail: "x" } } } });
    await sleep(150);
    ok("flow import", $$("#view .rf-track > .rf-step").length === 2 && $$("#view .rf-step")[0].getAttribute("data-status") === "done" && /검증/.test($("#view .rf-feedback").textContent));
    await go("ias-flow");
    ok("ias flow tab", $("#view .page-tab.active").textContent === "연구 흐름" && $$("#view .rf-step").length === 6 && !cardBy("IRT 재분석 체크리스트") && $("#subnav a.active").getAttribute("data-page") === "ias-home");
    ok("ias removed pages", !App.pages["ias-results"] && !App.pages["ias-manuscript"] && !App.pages["ias-current"]);


    await go("cert-list");
    await App.doc("research/certs").set({ items: [{ id: "c1", name: "먼 시험", exam: App.h.dateKey(App.h.addDays(new Date(), 60)) }, { id: "c2", name: "가까운 시험", exam: App.h.dateKey(App.h.addDays(new Date(), 5)), status: "접수 완료" }] }); await sleep(150);
    var certF = cardBy("자격증 목록 · 일정");
    ok("cert tabs + table", $$("#view .page-tab").length === 3 && !!$(".items-table", certF) && $$(".items-table th", certF).map(function (h) { return h.textContent; }).slice(0, 4).join("|") === "자격증|발급 기관|상태|접수 마감");
    ok("cert nearest exam first", $$(".items-table tbody tr", cardBy("자격증 목록 · 일정"))[0].children[0].textContent === "가까운 시험" && /D-5/.test($(".items-table tbody tr", cardBy("자격증 목록 · 일정")).textContent) && /다음 시험 가까운 시험/.test(cardBy("자격증 목록 · 일정").textContent));
    await go("cert-study");
    var lf = $(".quick-add", cardBy("공부 기록")); $("input[aria-label='범위 · 내용']", lf).value = "기출 1회"; $("input[aria-label='자격증']", lf).value = "임상심리사"; $("input[type=number]", lf).value = "2.5"; submit(lf); await sleep(120);
    ok("cert study log + hours", /임상심리사 2\.5h/.test(cardBy("공부 기록").textContent), cardBy("공부 기록").textContent.slice(0, 120));
    await go("cert-files"); ok("cert files page", $("#subnav a.active").getAttribute("data-page") === "cert-list" && !!cardBy("취득 증빙 파일 링크"));
    await go("cert-victim"); ok("cert-victim page", $$("#pageHead .cert-head-tabs .bud-tab").length === 3 && $("#pageHead .bud-tab.on").textContent === "피해상담사" && !$("#view .page-tab") && !!cardBy("피해상담사 자격 정보 · 목표"));
    await go("cert-clinical"); ok("cert-clinical page", $$("#pageHead .cert-head-tabs .bud-tab").length === 3 && !!cardBy("임상심리사 자격 정보 · D-day") && $$("#view .card").length === 2 && $$("#view > .desk-grid > .card").map(function (c) { return $("h2", c).textContent; }).join("|") === "임상심리사 자격 정보 · D-day|기출문제 바로가기");
    ok("clinical exam links", $$(".item-card", cardBy("기출문제 바로가기")).length === 5 && /q-net\.or\.kr.*jmCd=9540/.test($$(".item-card a", cardBy("기출문제 바로가기")).map(function (a) { return a.href; }).join(" ")));
    ok("clinical exam rounds", $$(".exam-rounds:not(.exam-files) .exam-round-row", cardBy("기출문제 바로가기")).length === 11 && $$(".exam-rounds:not(.exam-files) a.exam-round", cardBy("기출문제 바로가기")).length === 25 && /moducbt\.com\/exam\/solution\/17312$/.test($(".exam-rounds:not(.exam-files) a.exam-round", cardBy("기출문제 바로가기")).href));
    ok("clinical my exam files", $$(".exam-files a.exam-file", cardBy("기출문제 바로가기")).length === 4 && /drive\.google\.com\/drive\/folders\//.test($(".exam-files a.exam-file", cardBy("기출문제 바로가기")).href) && /2024~2026/.test(decodeURIComponent($$(".exam-files a.exam-file", cardBy("기출문제 바로가기"))[3].href)));
    var ddf = $(".quick-add", cardBy("임상심리사 자격 정보 · D-day")); $("input", ddf).value = "필기"; $("input[type=date]", ddf).value = App.h.dateKey(App.h.addDays(new Date(), 10)); submit(ddf); await sleep(150);
    ok("clinical D-day", /D-10/.test($(".dday-big-num", cardBy("임상심리사 자격 정보 · D-day")).textContent) && /필기/.test($(".dday-big-name", cardBy("임상심리사 자격 정보 · D-day")).textContent), $(".dday-big", cardBy("임상심리사 자격 정보 · D-day")).textContent);
    /* 범죄심리사: 5 in-page tabs, title switcher, stats, filters, copy, schedule → Google Calendar */
    await go("cert-crime");
    ok("crime head tabs", $("#pageHead .page-title").textContent === "범죄심리사" && $$("#pageHead .cert-head-tabs .bud-tab").map(function (a) { return a.textContent; }).join("|") === "범죄심리사|피해상담사|임상심리사" && $("#pageHead .bud-tab.on").textContent === "범죄심리사");
    ok("crime inner tabs", $$("#view .page-tab").map(function (a) { return a.textContent; }).join("|") === "면담 기록|선도 대책|자주 쓰는 문구|보고서 프롬프트|자격 정보" && $("#subnav a.active").getAttribute("data-page") === "cert-crime");
    var cm = App.h.dateKey(new Date()).slice(0, 7);
    await App.doc("research/crime_sessions").set({ items: [
      { id: "a1", date: "2024-03-09", people: 2, crimes: "절도 2", place: "수성경찰서", status: "최종 제출" },
      { id: "a2", date: "2025-12-06", people: 3, crimes: "도박 3", status: "최종 제출" },
      { id: "a3", date: cm + "-01", people: 1, crimes: "절도", status: "1차 작성" },
      { id: "a4", date: "2099-01-01", time: "10:00", people: 4, status: "예정" }] });
    await sleep(150);
    ok("crime total = done people", /전체 면담\s*6건/.test($("#view .crime-tiles").textContent) && $$("#view .crime-tile").length === 4, $("#view .crime-tiles").textContent);
    ok("crime month bars", $$("#view .crime-bar-col").length === 12 && !!$$("#view .crime-bar-col")[11].querySelector(".crime-bar-v") && $$("#view .crime-bar-col")[11].querySelector(".crime-bar-v").textContent === "1");
    ok("crime upcoming", $$("#view .upcoming-item").length === 1 && /4명/.test($("#view .upcoming-item").textContent));
    ok("crime list summary", /면담 3일 · 6명 · 예정 1건/.test(cardBy("면담 목록").textContent), cardBy("면담 목록").textContent.slice(0, 80));
    var realFetchC = window.fetch, evs = [];
    window.fetch = function (url, opts) {
      if (String(url).indexOf("https://www.googleapis.com/calendar/v3/calendars/primary/events") === 0) { evs.push(JSON.parse(opts.body)); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ id: "e1" }); } }); }
      return realFetchC.apply(window, arguments);
    };
    var sf = $("#view form.crime-sched");
    $("input[type=date]", sf).value = "2099-02-03"; $$("input[type=time]", sf)[0].value = "14:00"; $$("input[type=time]", sf)[1].value = "16:30";
    $("input[type=number]", sf).value = "3"; $("input[aria-label='장소']", sf).value = "테스트서";
    submit(sf); await sleep(400);
    window.fetch = realFetchC;
    var cs = window.__MOCK_STORE["research/crime_sessions"].items, added = cs.filter(function (x) { return x.date === "2099-02-03"; })[0];
    ok("crime schedule -> calendar", evs.length === 1 && evs[0].summary === "범죄심리사 면담 3명" && /T14:00:00$/.test(evs[0].start.dateTime) && /T16:30:00$/.test(evs[0].end.dateTime) && evs[0].location === "테스트서", JSON.stringify(evs));
    ok("crime schedule -> record", !!added && added.status === "예정" && added.people === 3 && added.gcal === true && $$("#view .upcoming-item").length === 2, JSON.stringify(added));
    await go("cert-crime-guide");
    ok("crime guide tab", $("#view .page-tab.active").textContent === "선도 대책" && $("#pageHead .page-title").textContent === "범죄심리사" && $("#subnav a.active").getAttribute("data-page") === "cert-crime");
    await App.doc("research/crime_guide").set({ items: [{ id: "g1", crime: "도박", title: "도박 예방", text: "도박 예방 교육 프로그램에 참여할 것을 권고한다." }, { id: "g2", crime: "절도·재산", title: "준법", text: "준법교육" }, { id: "g3", crime: "도박", title: "점검", text: "거래 내역 점검" }] });
    await sleep(150);
    var gchips = $$("#view .archive-filters .chip").map(function (b) { return b.textContent; });
    ok("guide filter counts", gchips.join("|") === "전체3|절도·재산1|도박2", gchips.join("|"));
    $$("#view .archive-filters .chip")[2].click(); await sleep(60);
    ok("guide filter works", $$("#view .item-card").length === 2);
    ok("guide text buttons", $$("#view .item-card")[0].querySelector(".copy-btn").textContent === "복사" && $("#view .item-card .icon-btn[title='수정']").textContent === "수정" && $("#view .item-card .icon-btn[title='삭제']").textContent === "삭제" && /도박 예방 교육/.test($("#view .item-card .phrase-text").textContent));
    await go("cert-crime-phrase");
    await App.doc("research/crime_phrases").set({ items: [{ id: "p1", area: "면담 태도", tag: "긍정", title: "협조", text: "협조적" }, { id: "p2", area: "PAI 검사", tag: "타당도", title: "ICN", text: "ICN 적절" }, { id: "p3", area: "PAI 검사", tag: "임상", title: "ANX", text: "ANX" }] });
    await sleep(150);
    var areaBtns = $$("#view .crime-areas .chip");
    ok("phrase areas", areaBtns.map(function (b) { return b.textContent; }).join("|") === "면담 태도 1|PAI 검사 2|가정환경 0|비행환경 0", areaBtns.map(function (b) { return b.textContent; }).join("|"));
    areaBtns[1].click(); await sleep(60);
    var visArea = $$("#view .crime-area").filter(function (b) { return !b.hidden; });
    ok("phrase area switch", visArea.length === 1 && $$(".item-card", visArea[0]).length === 2);
    var addB = $$(".items-tools .tool-btn", visArea[0]).filter(function (b) { return b.textContent === "+ 문구 추가"; })[0]; addB.click(); await sleep(40);
    var pf = $(".item-form", visArea[0]); $("input[name=title]", pf).value = "새 PAI"; $("textarea[name=text]", pf).value = "새 문구"; submit(pf); await sleep(120);
    ok("phrase add keeps area", window.__MOCK_STORE["research/crime_phrases"].items.some(function (x) { return x.title === "새 PAI" && x.area === "PAI 검사"; }));
    App.h.safeSet("hds_crime_area", "면담 태도");
    await go("cert-crime-prompt");
    await App.doc("research/crime_prompt").set({ text: "# 지침\n피면담자는 ~" }); await sleep(120);
    ok("prompt shows", /피면담자는/.test($("#view .crime-prompt").textContent));
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "수정"; })[0].click(); await sleep(30);
    $("#view .crime-prompt-edit").value = "고친 지침"; $$("#view .btn").filter(function (b) { return b.textContent === "저장"; })[0].click(); await sleep(120);
    ok("prompt edit saves", window.__MOCK_STORE["research/crime_prompt"].text === "고친 지침" && $("#view .crime-prompt").textContent === "고친 지침" && !$("#view .crime-prompt").hidden);
    await go("cert-crime-info");
    ok("crime info page", !!cardBy("자격 정보") && !!cardBy("자격증 파일") && !!cardBy("자료 불러오기 · 백업") && !$("#view .card .hint"));
    var fvIn = $("input[type=file]", cardBy("자격증 파일")), dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], "자격증.png", { type: "image/png" }));
    fvIn.files = dt.files; change(fvIn);
    /* reading the file is async: wait for the saved list instead of a fixed delay */
    for (var fvWait = 0; fvWait < 40 && !(window.__MOCK_STORE["research/crime_certfiles"] && window.__MOCK_STORE["research/crime_certfiles"].items.length); fvWait++) { await sleep(100); }
    await sleep(150);
    var fvDoc = window.__MOCK_STORE["research/crime_certfiles"];
    ok("file upload", !!fvDoc && fvDoc.items.length === 1 && fvDoc.items[0].name === "자격증.png" && !!window.__MOCK_STORE["research/file_" + fvDoc.items[0].id + "_0"] && $$(".fv-item", cardBy("자격증 파일")).length === 1, JSON.stringify(fvDoc));
    var fvId = fvDoc.items[0].id;
    $$(".fv-item .copy-btn", cardBy("자격증 파일")).filter(function (b) { return b.textContent === "삭제"; })[0].click(); await sleep(300);
    ok("file delete", window.__MOCK_STORE["research/crime_certfiles"].items.length === 0 && !window.__MOCK_STORE["research/file_" + fvId + "_0"] && !!$(".empty-state", cardBy("자격증 파일")));

    /* 오늘 논문 작성 기록: structure, references, hwpx memos */
    var dst = App.draft.structure(["Ⅰ. 서론", "첫 문단이다.", "1. 연구의 필요성", "필요하다 필요하다.", "Ⅱ. 이론적 배경", "배경 문단이다.", "참고문헌", "홍길동 (2020). 가 연구.", "Adams, B. (2019). Title."]);
    ok("draft structure", dst.secs.map(function (x) { return x.lv + x.t; }).join("|") === "1Ⅰ. 서론|21. 연구의 필요성|1Ⅱ. 이론적 배경" && dst.secs[1].n === "1. 연구의 필요성".length + "필요하다 필요하다.".length && dst.secs[1].ns === "1.연구의필요성필요하다필요하다.".length && dst.refs.length === 2, JSON.stringify(dst.secs));
    var drefs = App.draft.sortRefs(["Baron, R. (1994). A.", "[3] 김철수 (2019). 나.", "가나다 (2018). 다.", "baron, r (1994) a", "Adams, B. (2019)."]);
    ok("draft refs sort + dedupe", drefs.join("|") === "가나다 (2018). 다.|김철수 (2019). 나.|Adams, B. (2019).|Baron, R. (1994). A." && App.draft.sortRefs(drefs, false)[0] === "Adams, B. (2019).", drefs.join("|"));
    function zipStored(files) {
      var enc = new TextEncoder(), parts = [], cd = [], off = 0;
      Object.keys(files).forEach(function (n) {
        var nb = enc.encode(n), d = enc.encode(files[n]);
        var h = new Uint8Array(30 + nb.length), v = new DataView(h.buffer); v.setUint32(0, 0x04034b50, true); v.setUint32(18, d.length, true); v.setUint32(22, d.length, true); v.setUint16(26, nb.length, true); h.set(nb, 30);
        var c = new Uint8Array(46 + nb.length), w = new DataView(c.buffer); w.setUint32(0, 0x02014b50, true); w.setUint32(20, d.length, true); w.setUint32(24, d.length, true); w.setUint16(28, nb.length, true); w.setUint32(42, off, true); c.set(nb, 46);
        parts.push(h, d); cd.push(c); off += h.length + d.length;
      });
      var cdLen = cd.reduce(function (a, c) { return a + c.length; }, 0), e = new Uint8Array(22), ev = new DataView(e.buffer);
      ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, cd.length, true); ev.setUint16(10, cd.length, true); ev.setUint32(12, cdLen, true); ev.setUint32(16, off, true);
      return new Blob(parts.concat(cd, [e])).arrayBuffer();
    }
    var HP = ' xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph"';
    var hx = await zipStored({
      "Contents/header.xml": '<hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head"><hh:styles><hh:style id="0" name="바탕글"/><hh:style id="1" name="개요 1" engName="Outline 1"/></hh:styles></hh:head>',
      "Contents/section0.xml": '<hs:sec' + HP + '><hp:p styleIDRef="1"><hp:run><hp:t>연구 배경</hp:t></hp:run></hp:p><hp:p styleIDRef="0"><hp:run><hp:t>본문 첫 문장이다.</hp:t><hp:ctrl><hp:fieldBegin type="MEMO"><hp:parameters><hp:stringParam name="Author">x</hp:stringParam></hp:parameters><hp:subList><hp:p><hp:run><hp:t>Baron, R. A. (1994). Human aggression.</hp:t></hp:run></hp:p></hp:subList></hp:fieldBegin></hp:ctrl><hp:t>이어지는 글.</hp:t></hp:run></hp:p></hs:sec>'
    });
    var hp = await App.draft.parseHwpx(hx);
    ok("hwpx parse: body, outline style, memo", hp.lines.join("|") === "연구 배경|본문 첫 문장이다.이어지는 글." && hp.lv.join(",") === "1,0" && hp.memos.join("|") === "Baron, R. A. (1994). Human aggression.", JSON.stringify(hp));
    hp.file = "t.hwpx"; hp.fileModified = 1;
    await App.draft.record(hp);
    await go("ias-writing"); await sleep(150);
    var dlog = window.__MOCK_STORE["research/ias_draftlog"], dtx = window.__MOCK_STORE["research/ias_drafttext"];
    ok("draft record", dlog && dlog.days[App.h.todayStr()].secs[0].t === "연구 배경" && dtx.refs.length === 1 && dtx.file === "t.hwpx", JSON.stringify(dlog));
    ok("draft page", $$("#view .draft-table")[0].querySelectorAll("tr").length === 2 && $$("#view .draft-refs li").length === 1 && $$("#view .draft-view .draft-h").length === 1 && $("#subnav a.active").getAttribute("data-page") === "ias-home" && $$("#view .page-tab").length === 4);
    /* 연구계획서 내용 전체 */
    await go("diss-overview");
    ok("plan empty (inside 개요)", !!$("#view .plan-doc .empty-state") && !!cardBy("연구계획서 내용 전체") && $("#subnav a.active").getAttribute("data-page") === "diss-overview" && !App.pages["diss-plan"]);
    await App.diss.importData({ docs: { plan: { blocks: [{ type: "h2", text: "Ⅰ. 연구 요약" }, { type: "table", rows: [{ cells: [{ t: "연구\n과제명", h: true, rs: 2 }, { t: "국 문", h: true }, { t: "제목" }] }, { cells: [{ t: "영 문", h: true }, { t: "Title" }] }] }, { type: "p", lead: "연구대상", text: "일반인" }, { type: "footnote", text: "1) 각주" }, { type: "refs", items: ["A", "B"] }] } } });
    await sleep(150);
    ok("plan renders", $$("#view .plan-doc .plan-table th[rowspan='2']").length === 1 && /연구대상 : 일반인/.test($("#view .plan-doc").textContent) && $$("#view .plan-refs li").length === 2 && !!$("#view .plan-footnote"));
    /* light / dark switch */
    var themeBefore = document.documentElement.getAttribute("data-theme");
    $("#themeBtn").click();
    var themeAfter = document.documentElement.getAttribute("data-theme");
    ok("theme toggle", (themeAfter === "light" || themeAfter === "dark") && App.h.safeGet("hds_theme") === themeAfter && /라이트|다크/.test($("#themeBtn").textContent));
    if (themeBefore) { document.documentElement.setAttribute("data-theme", themeBefore); } else { document.documentElement.removeAttribute("data-theme"); }
    try { localStorage.removeItem("hds_theme"); } catch (e) { /* ignore */ }
    await go("ai-tools"); ok("ai tabs", $$("#view .page-tab").length === 3 && !!cardBy("연구용 AI 도구") && !!cardBy("자주 쓰는 프롬프트") && $("#subnav a.active").textContent === "AI");
    await go("ai-notes"); ok("ai notes page", !!cardBy("AI · 머신러닝 공부 노트") && $("#subnav a.active").getAttribute("data-page") === "ai-tools");
    await go("ai-log"); ok("ai log page", !!cardBy("AI 활용 기록 (연구윤리 · 공개 대비)") && /공개 필요/.test($("#view").textContent));
    await go("ias-items");
    ok("ias tabs", $$("#view .page-tab").length === 4 && $("#view .page-tab.active").textContent === "문항표" && $("#subnav a.active").getAttribute("data-page") === "ias-home" && !cardBy("번안 과정 기록"));
    await go("diss-overview");
    ok("diss empty notice", !!$("#view .ias-notice") && $$("#view .page-tab").length === 5);
    await App.diss.importData({ docs: { meta: { stage: "선행연구 · 변수 선정", info: { title: "테스트 박사" } }, schedule: { items: [{ id: "s1", task: "선행연구", year: "1차년도", start: "2026-09-01", end: "2027-01-31" }, { id: "s2", task: "델파이", year: "2차년도 상반기", start: "2027-08-01", end: "2028-02-01" }] }, flow: { items: [{ id: "f1", label: "연구 1" }, { id: "f2", label: "연구 2" }] } } });
    await sleep(150);
    ok("diss import fills", !$("#view .ias-notice") && !$("#view .flow-chip.active") && $$("#view .diss-phase").map(function (p) { return p.textContent; }).join("|") === "1차년도|2차년도 상반기" && $$("#view .diss-phase-line").length === 4 && !$(".items-panel", cardBy("추진 일정")) && !cardBy("지금 할 일") && !cardBy("결정 기록 · 지도 의견") && !cardBy("집필 기록 (박사학위논문)") && !cardBy("연구 흐름") && !!cardBy("연구 설계 · 흐름 한눈에") && /테스트 박사/.test($$("input", cardBy("과제 정보")).map(function (i) { return i.value; }).join(" ")) && $$("#view .diss-gantt-row:not(.diss-gantt-head)").length === 2 && $$("#view .diss-gantt-head").length === 1 && $$("#view .diss-flow").length === 2);
    var dExp = await App.diss.exportData();
    ok("diss export", dExp.docs.meta.info.title === "테스트 박사" && !dExp.docs.items);
    await go("home");

    /* 할 일 → Google Tasks (fake API) inside 일정 · 캘린더 */
    var realFetchT = window.fetch, gt = [], gtSeq = 0;
    window.fetch = function (url, opts) {
      url = String(url); opts = opts || {};
      if (url.indexOf("https://tasks.googleapis.com/tasks/v1/lists/@default/tasks") === 0) {
        var m = url.match(/tasks\/([^/?]+)$/), method = opts.method || "GET", body = opts.body ? JSON.parse(opts.body) : null;
        function res(o, st) { return Promise.resolve({ ok: true, status: st || 200, json: function () { return Promise.resolve(o); } }); }
        if (method === "POST") { var nt = Object.assign({ id: "t" + (++gtSeq), status: "needsAction", position: String(gtSeq).padStart(5, "0") }, body); gt.push(nt); return res(nt); }
        if (method === "PATCH") { var x = gt.filter(function (q) { return q.id === decodeURIComponent(m[1]); })[0]; Object.assign(x, body); if (body.status === "completed") { x.completed = new Date().toISOString(); } return res(x); }
        if (method === "DELETE") { gt = gt.filter(function (q) { return q.id !== decodeURIComponent(m[1]); }); return res({}, 204); }
        return res({ items: gt.slice() });
      }
      return realFetchT.apply(window, arguments);
    };
    App.gtasks.clearToken();  /* start disconnected even when the tab kept a token from an earlier run */
    await go("personal-calendar"); await sleep(120);
    ok("menu: no 할 일/메모/습관", !$("#subnav a[data-page='personal-todos']") && !$("#subnav a[data-page='personal-memos']") && !$("#subnav a[data-page='personal-habits']") && !!$("#subnav a[data-page='personal-budget']"));
    ok("calendar: no desc", !$("#pageHead .page-desc"));
    /* 위쪽 빠른 할 일 (홈과 같은 입력) → Google Tasks */
    var cqf = $("#view form.capture.cal-capture");
    ok("calendar: quick add on top, no day form / to-do section", !!cqf && $("#view").firstElementChild === cqf && !$("#view .cal-day") && !$("#view .todo-sec") && !$("#view .todo-form") && !$("#view .capture-hint") && !!cardBy("캘린더"));
    var todayK = App.h.todayStr(), pastK = App.h.dateKey(App.h.addDays(new Date(), -3));
    setVal($("input[aria-label='빠른 할 일']", cqf), "달력에서 만든 할 일"); $("input[type=date]", cqf).value = todayK; submit(cqf); await sleep(300);
    setVal($("input[aria-label='빠른 할 일']", cqf), "밀린 할 일"); $("input[type=date]", cqf).value = pastK; submit(cqf); await sleep(300);
    ok("calendar quick add -> Google Tasks", gt.filter(function (q) { return q.title === "달력에서 만든 할 일" && q.due === todayK + "T00:00:00.000Z"; }).length === 1 && gt.some(function (q) { return q.title === "밀린 할 일"; }), JSON.stringify(gt));
    /* 오른쪽: 기분 밑에 지나간 할 일 (오늘 할 일은 빠짐) */
    var odC = cardBy("지나간 할 일");
    ok("overdue card next to mood, below the calendar", !!odC && $("#view .cal-under").contains(odC) && odC.previousElementSibling === cardBy("오늘의 기분") && $$(".todo-item", odC).length === 1 && /밀린 할 일/.test(odC.textContent) && /D\+3/.test(odC.textContent), odC && odC.textContent);
    var ocb = $(".todo-item input[type=checkbox]", odC); ocb.checked = true; change(ocb); await sleep(300);
    ok("overdue checked -> done in Google, leaves the list", gt.filter(function (q) { return q.title === "밀린 할 일"; })[0].status === "completed" && !$(".todo-item", cardBy("지나간 할 일")) && /밀린 할 일이 없어요/.test(cardBy("지나간 할 일").textContent));
    /* 날짜를 누르면 그날 일정 · 할 일이 작은 창으로 */
    await App.col("schedule").add({ date: todayK, title: "점 테스트 1", cat: "개인" });
    await App.col("schedule").add({ date: todayK, title: "점 테스트 2", cat: "논문" });
    await sleep(150);
    ok("no day list until a day is clicked", $("#view .cal-pop").hidden);
    $("#view .cal-cell.today").click(); await sleep(60);
    var pop = $("#view .cal-pop");
    ok("day click opens that day's list", !pop.hidden && $$(".upcoming-item", pop).length === 3 && /점 테스트 1/.test(pop.textContent) && /달력에서 만든 할 일/.test(pop.textContent) && $("#view .cal-cell.today").getAttribute("aria-expanded") === "true", pop.textContent);
    var pr = pop.getBoundingClientRect(), cr = $("#view .cal-cell.today").getBoundingClientRect();
    ok("day list sits under the clicked day", pr.top >= cr.bottom - 1 && pr.top - cr.bottom < 12, pr.top + " / " + cr.bottom);
    var ptcb = $$(".upcoming-item", pop).filter(function (r) { return /달력에서 만든 할 일/.test(r.textContent); })[0].querySelector("input[type=checkbox]");
    ptcb.checked = true; change(ptcb); await sleep(300);
    ok("task checked from the day list", gt.filter(function (q) { return q.title === "달력에서 만든 할 일"; })[0].status === "completed" && !$("#view .cal-pop").hidden);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(30);
    ok("day list closes with Esc", $("#view .cal-pop").hidden);
    $("#view .cal-cell.today").click(); await sleep(40); $("#view .cal-cell.today").click(); await sleep(40);
    ok("clicking the same day again closes it", $("#view .cal-pop").hidden);
    var tc = $("#view .cal-cell.today");
    ok("items shown in the day like Google Calendar", $$(".cal-item", tc).length === 3 && $$(".cal-item.bar", tc).length === 2 && $$(".cal-item.task", tc).length === 1 && /점 테스트 1/.test(tc.textContent) && /일정 2 · 할 일 1/.test(tc.title) && !$(".cal-dot", tc), tc.textContent);
    var tc2 = $("#view .cal-cell.today");
    ok("today number circled, whole weeks shown", getComputedStyle($(".cal-num", tc2)).backgroundColor !== "rgba(0, 0, 0, 0)" && ($$("#view .cal-grid > .cal-cell").length % 7) === 0 && !$("#view .cal-cell.blank"));
    ok("one Google connection covers tasks", App.gcal.scopes.indexOf("https://www.googleapis.com/auth/tasks") !== -1);
    ok("calendar full width, mood + overdue below", $("#view .cal-under").contains(cardBy("오늘의 기분")) && $("#view .cal-wide").compareDocumentPosition($("#view .cal-under")) === 4 && $$("#view .cal-under .mood-btn").length === 8 && $$("#view .cal-under .mood-strip-day").length === 7 && !cardBy("메모") && !cardBy("다가오는 일정") && !$("#view .cal-left form.quick-add"));
    ok("daily sync bar when not synced today", !$("#view .gsync-bar").hidden && /지금 동기화/.test($("#view .gsync-bar").textContent));


    var gC = cardBy("Google 캘린더 연동");
    ok("google card in bottom row", gC.parentNode.classList.contains("cal-bottom") && gC.classList.contains("cal-mini"));
    ok("google folded", gC.classList.contains("folded") && $(".card-body", gC).hidden);
    $(".fold-btn", gC).click(); await sleep(30);
    ok("fold opens + remembered", !$(".card-body", gC).hidden && App.h.safeGet("hds_fold_gcal") === "1");
    $(".fold-btn", gC).click(); await sleep(30);
    await go("home"); await sleep(120);
    ok("home quick add without hint", !!$("#view form.capture") && !$("#view .capture-hint") && !/남은 할 일|졸업 요건/.test($("#view .tiles").textContent) && !$("#view .capture input[placeholder^='빠른 메모']"));
    window.fetch = realFetchT;
    await go("personal-calendar");
    var cell = $$("#view .cal-cell:not(.blank)")[14], cellK = cell.getAttribute("data-date");
    await App.col("schedule").add({ date: cellK, title: "테스트 일정", cat: "개인" }); await sleep(120);
    $("#view .cal-cell[data-date='" + cellK + "']").click(); await sleep(60);
    ok("calendar event", /테스트 일정/.test($("#view .cal-cell[data-date='" + cellK + "']").textContent) && /테스트 일정/.test($("#view .cal-pop").textContent));
    $$("#view .cal-head .tool-btn")[2].click(); await sleep(60);
    ok("month change closes the day list", $("#view .cal-pop").hidden);
    $$("#view .cal-head .tool-btn")[1].click(); await sleep(40);
    for (var mi = 0; mi < 4; mi++) { await App.col("schedule").add({ date: cellK, title: "많은 일정 " + mi, cat: "논문", time: "1" + mi + ":30" }); }
    await sleep(150);
    var many = $("#view .cal-cell[data-date='" + cellK + "']");
    ok("timed items + N개 더보기", $$(".cal-item", many).length === 4 && /\d개 더보기/.test(many.textContent) && /오전 10시 30분/.test(many.textContent), many.textContent);
    ok("calendar next-month", /\d+년 \d+월/.test($("#view .cal-title").textContent));

    await go("writer-desk");
    var lf = $$("#view form.quick-add").filter(function (x) { return !!$("input.w-date", x); })[0];
    setVal($("input[type=number]", lf), "800"); submit(lf); await sleep(80);
    ok("writing log add", $$("#view .log-item").length === 1 && $$("#view .bar").length === 7, $$("#view .log-item").length + "/" + $$("#view .bar").length);

    /* thesis projects */
    function cardBy(title) { return $$("#view .card").filter(function (c) { return ($("h2", c) || {}).textContent === title; })[0]; }
    async function addVia(panelRoot, vals) {
      var addBtn = $$(".items-tools .tool-btn", panelRoot).filter(function (b) { return b.textContent.charAt(0) === "+"; })[0];
      addBtn.click(); await sleep(40);
      var form = $(".item-form", panelRoot);
      Object.keys(vals).forEach(function (k) { var i = $("[name='" + k + "']", form); if (i) { i.value = vals[k]; } });
      submit(form); await sleep(100);
    }

    /* 1차년도 보고서 */
    await go("diss-report1"); await sleep(150);
    ok("report1 page", $$("#view .page-tab").length === 2 && $("#view .page-tab.active").textContent === "1차년도 보고서" && $$("#view .r1-due").length === 2 && !!cardBy("1. 연구진행상황") && !!cardBy("2. 연구지도내용") && !!cardBy("3. 기타") && !!cardBy("지도 기록") && !!cardBy("연구 성과") && !!cardBy("사사표기 문구") && $$(".items-table tbody tr", cardBy("제출 일정")).length === 6 && $("#subnav a.active").getAttribute("data-page") === "diss-current");
    var r1d = $("textarea", cardBy("1. 연구진행상황").querySelector(".f.wide:last-of-type") || cardBy("1. 연구진행상황"));
    var r1ta = $$("textarea", cardBy("1. 연구진행상황")); r1ta[r1ta.length - 1].value = "자료 수집 60% 완료"; change(r1ta[r1ta.length - 1]); await sleep(200);
    var r1doc = window.__MOCK_STORE["research/diss_report1"];
    ok("report1 draft saves", !!r1doc && r1doc.s1 && r1doc.s1.draft === "자료 수집 60% 완료" && /자/.test(cardBy("1. 연구진행상황").querySelector(".count").textContent), JSON.stringify(r1doc));
    await go("diss-current"); ok("diss-current tabs", $$("#view .page-tab").length === 2 && $("#view .page-tab.active").textContent === "현재 진행중");
    /* 집필 책상 = 공모 · 투고 현황 + 책상 카드 */
    await go("writer-desk"); await sleep(150);
    var cBar = $("#view .contest-bar"), presetFresh = App.writer.PRESETS.filter(function (p) { return p.deadline >= App.h.todayStr(); }).length;
    ok("desk order: 오늘의 집필 | 글감 → 공모 → 작품", $$("#view .card h2").map(function (h) { return h.textContent; }).join("|") === "오늘의 집필|글감 빨리 적기|마감 다가오는 공모|지금 쓰고 있는 작품" && !cardBy("공모 · 투고 현황") && !cardBy("글쓰기 일정") && !!$(".bars", cardBy("오늘의 집필")) && !cardBy("공모 · 투고 마감") && !!cardBy("글감 빨리 적기") && $("#view .capture-text").rows >= 6);
    ok("contest presets offered", presetFresh === 0 ? cBar.hidden : (!cBar.hidden && /새 공모/.test(cBar.textContent)));
    if (presetFresh) {
      $(".btn", cBar).click(); await sleep(300);
      ok("contest presets added", window.__MOCK_STORE["writer/submissions"].items.filter(function (x) { return x.preset; }).length === presetFresh && cBar.hidden);
      ok("contest cards", $$("#view .contest").length === presetFresh && /D-/.test($("#view .contest-dday").textContent) && $$("#view .contest .contest-chip").length > 0);
      var cc = $("#view .contest-check input"); cc.checked = true; change(cc); await sleep(250);
      ok("contest checklist saves", window.__MOCK_STORE["writer/submissions"].items.some(function (x) { return x.checks && Object.keys(x.checks).some(function (k) { return x.checks[k]; }); }));
      delete window.__MOCK_STORE["writer/submissions"];
    }
    /* 카드 분석 */
    var cmk = new Date().getFullYear() + "-" + String(new Date().getMonth() + 1).padStart(2, "0"), cspend = {}; cspend[cmk] = { t1: 350000 };
    await App.cardsImport({ cards: [{ id: "t1", name: "테스트 체크", type: "체크", perf: 300000, benefits: [{ area: "카페", rate: "10% 할인" }] }, { id: "t2", name: "테스트 신용", type: "신용", perf: 400000, benefits: [{ area: "카페", rate: "5% 적립" }] }], spend: cspend });
    await go("personal-budget-cards"); await sleep(150);
    ok("cards page", $$("#view .cardx").length === 2 && $$("#view .cardx-perf.met").length === 1 && /이번 달 합계 350,000원/.test($("#view .stat-row").textContent) && $("#subnav a.active").getAttribute("data-page") === "personal-budget" && $$(".bud-tab").length === 3, $("#view .stat-row") && $("#view .stat-row").textContent);
    var cRow = $$("#view .cardx-table tr").filter(function (r) { return /^카페/.test(r.textContent) && r.children.length === 3 && /테스트 체크 10%/.test(r.textContent); })[0];
    ok("cards best per area", !!cRow && cRow.children[1].textContent === "테스트 체크");
    window.__MOCK_STORE["personal/ledger-" + cmk] = { items: [{ id: "L1", date: cmk + "-02", type: "지출", cat: "식비", amount: 120000, method: "테스트 신용", memo: "x" }, { id: "L2", date: cmk + "-03", type: "지출", cat: "식비", amount: 5000, method: "카드", memo: "y" }] };
    await go("home"); await go("personal-budget-cards"); await sleep(200);
    var t2card = $$("#view .cardx").filter(function (c) { return /테스트 신용/.test(c.querySelector("h2").textContent); })[0];
    ok("card spend from ledger", !!t2card && /실적까지 280,000원/.test(t2card.textContent) && !!t2card.querySelector(".cardx-src"), t2card && t2card.textContent.slice(0, 200));
    await go("personal-budget"); await sleep(200);
    ok("ledger method lists my cards", $$("#view select[aria-label='결제수단'] option").map(function (o) { return o.value; }).indexOf("테스트 신용") !== -1);
    delete window.__MOCK_STORE["personal/ledger-" + cmk]; delete window.__MOCK_STORE["personal/cards"];
    var recoFetch = window.fetch;
    window.fetch = function (url) {
      url = String(url);
      function j(o) { return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(o); } }); }
      if (url.indexOf("https://api.openalex.org/works") === 0) {
        return j({ results: [
          { id: "https://openalex.org/W1", display_name: "High impact open paper", abstract_inverted_index: { "Aggression": [0], "predicts": [1], "recidivism.": [2] }, publication_year: 2024, open_access: { is_oa: true, oa_url: "https://example.org/w1" }, best_oa_location: { pdf_url: "https://example.org/w1.pdf" }, primary_location: { source: { id: "https://openalex.org/S1", display_name: "Journal A" } } },
          { id: "https://openalex.org/W2", display_name: "Low impact paper", publication_year: 2024, open_access: { is_oa: true, oa_url: "https://example.org/w2" }, primary_location: { source: { id: "https://openalex.org/S2", display_name: "Journal B" } } },
          { id: "https://openalex.org/W3", display_name: "Closed high impact paper", publication_year: 2023, open_access: { is_oa: false }, doi: "https://doi.org/10.1/x", primary_location: { landing_page_url: "https://doi.org/10.1/x", source: { id: "https://openalex.org/S1", display_name: "Journal A" } } }
        ] });
      }
      if (url.indexOf("https://translate.googleapis.com/") === 0) { return Promise.resolve({ ok: false, status: 429, json: function () { return Promise.reject(new Error("429")); } }); }
      if (url.indexOf("https://api.mymemory.translated.net/get") === 0) { return j({ responseStatus: 200, responseData: { translatedText: "공격성은 재범을 예측한다." } }); }
      if (url.indexOf("https://api.openalex.org/sources") === 0) {
        return j({ results: [{ id: "https://openalex.org/S1", summary_stats: { "2yr_mean_citedness": 4.23 } }, { id: "https://openalex.org/S2", summary_stats: { "2yr_mean_citedness": 1.1 } }] });
      }
      return recoFetch.apply(window, arguments);
    };
    await go("thesis-recommend");
    ok("recommend in 논문 menu", $("#subnav .sub-row a.active") && $("#subnav .sub-row a.active").getAttribute("data-page") === "thesis-recommend");
    var rf = $("#view form.quick-add");
    setVal($("input", rf), "psychopathy"); submit(rf); await sleep(400);
    ok("interest add", $$("#view .interest-chip").length === 1, $$("#view .interest-chip").length);
    var recoTitles = $$("#view .reco-title").map(function (a) { return a.textContent; });
    ok("reco impact >= 3 only, open first", recoTitles.join("|") === "High impact open paper|Closed high impact paper" && /IF 4\.2/.test($("#view .reco-item").textContent), recoTitles.join("|"));
    await sleep(200);
    var koItem = $$("#view .reco-item").filter(function (x) { return /High impact open paper/.test(x.textContent); })[0];
    ok("reco abstract in Korean, title in English", !!koItem && $(".reco-abs", koItem).textContent === "공격성은 재범을 예측한다." && /Aggression predicts recidivism/.test($(".reco-orig", koItem).textContent) && $(".reco-title", koItem).textContent === "High impact open paper" && getComputedStyle($("#view .reco-list")).gridTemplateColumns.split(" ").length === 2 && /공격성은/.test(JSON.stringify(window.__MOCK_STORE["research/reco"].daily)), koItem && koItem.textContent);
    var yuLink = $$("#view .reco-links a").filter(function (a) { return a.textContent === "영남대 로그인으로 열기"; })[0];
    ok("reco YU proxy link", !!yuLink && yuLink.href === "https://libproxy.yu.ac.kr/_Lib_Proxy_Url/https://doi.org/10.1/x", yuLink && yuLink.href);
    var svBtn = $$("#view .reco-links button").filter(function (b) { return b.textContent === "내 문헌함에 저장"; })[0]; svBtn.click(); await sleep(200);
    var savedCard = cardBy("저장한 논문");
    ok("reco saved list", !!savedCard && $$(".item-card", savedCard).length === 1 && /High impact open paper/.test(savedCard.textContent) && /총 1편 · 읽음 0/.test(savedCard.textContent) && /저장됨/.test($("#view .reco-item").textContent), savedCard && savedCard.textContent.slice(0, 200));
    window.fetch = recoFetch;
    ok("interest scholar link", /scholar\.google\.com/.test($("#view .interest-chip a").href));

    /* google calendar (fake Google API responses) */
    var realFetch = window.fetch;
    var now = new Date();
    function at(h) { return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0).toISOString(); }
    function dk(n) { var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
    function ok200(obj) { return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(obj); } }); }
    var calls = [];
    window.fetch = function (url, opts) {
      url = String(url);
      if (url.indexOf("https://www.googleapis.com/calendar/v3") === 0) {
        calls.push(url);
        if (opts && opts.headers && opts.headers.Authorization !== "Bearer test-token") { return Promise.resolve({ ok: false, status: 401, json: function () { return Promise.resolve({ error: { message: "bad token" } }); } }); }
        if (url.indexOf("/users/me/calendarList") !== -1) { return ok200({ items: [{ id: "me@gmail.com", summary: "내 캘린더", primary: true }, { id: "hol", summary: "대한민국 휴일" }] }); }
        if (url.indexOf("/calendars/me%40gmail.com/events") !== -1) {
          return ok200({ items: [
            { id: "e1", summary: "구글 회의", start: { dateTime: at(14) }, end: { dateTime: at(15) }, htmlLink: "https://calendar.google.com/e1" },
            { id: "e2", summary: "종일 행사", start: { date: dk(0) }, end: { date: dk(2) } },
            { id: "e3", summary: "취소된 일정", status: "cancelled", start: { date: dk(1) }, end: { date: dk(2) } }
          ] });
        }
        return ok200({ items: [{ id: "h1", summary: "휴일 이벤트", start: { date: dk(3) }, end: { date: dk(4) } }] });
      }
      return realFetch.apply(window, arguments);
    };
    await go("personal-calendar");
    var gbtn = $$("#view .btn").filter(function (b) { return b.textContent.indexOf("Google 캘린더 연결") !== -1; })[0];
    ok("gcal connect button", !!gbtn);
    gbtn.click(); await sleep(400);
    var gd = window.__MOCK_STORE["personal/gcal"];
    ok("gcal synced", !!gd && gd.events.length === 2 && gd.calendars.length === 2, gd ? gd.events.length + "/" + gd.calendars.length : "no doc");
    ok("gcal primary on / other off", gd && gd.calendars[0].on === true && gd.calendars[1].on === false);
    ok("gcal cancelled skipped", gd && !gd.events.some(function (e) { return e.title === "취소된 일정"; }));
    ok("gcal all-day end inclusive", gd && gd.events.filter(function (e) { return e.title === "종일 행사"; })[0].end === dk(1), gd && JSON.stringify(gd.events.map(function (e) { return e.end; })));
    var gEv = gd && gd.events.filter(function (e) { return e.title === "구글 회의"; })[0];
    if (gEv) { $$("#view .cal-head .tool-btn")[1].click(); await sleep(40); var gCell = $("#view .cal-cell[data-date='" + gEv.date + "']"); if (gCell) { gCell.click(); await sleep(60); } }
    ok("gcal day list", $$("#view .cal-pop .upcoming-item").some(function (r) { return /구글 회의/.test(r.textContent); }), gEv && gEv.date);
    ok("gcal event link", $$("#view .upcoming-item a").some(function (a) { return /calendar\.google\.com/.test(a.href); }));
    ok("gcal status shown", /일정 2개/.test($$("#view .hint")[0].textContent + $$("#view .hint").map(function (h) { return h.textContent; }).join(" ")));
    var cbs = $$("#view input[type=checkbox]").filter(function (c) { return /가져오기/.test(c.getAttribute("aria-label") || ""); });
    ok("gcal calendar list", cbs.length === 2, cbs.length);
    cbs[1].checked = true; change(cbs[1]); await sleep(400);
    ok("gcal second calendar synced", window.__MOCK_STORE["personal/gcal"].events.length === 3, window.__MOCK_STORE["personal/gcal"].events.length);
    var selCat = $$("#view select").filter(function (s) { return /내 캘린더 분류/.test(s.getAttribute("aria-label") || ""); })[0];
    selCat.value = "회사"; change(selCat); await sleep(200);
    ok("gcal category saved", window.__MOCK_STORE["personal/gcal"].calendars[0].cat === "회사");

    await go("home"); await sleep(150);
    ok("gcal shows on home", $$("#view .mini-item").some(function (r) { return /구글 회의/.test(r.textContent); }));
    ok("gcal explain 403", /Calendar API/.test(App.gcal.explain({ status: 403, reason: "accessNotConfigured", message: "x" })));
    ok("gcal explain popup", /팝업/.test(App.gcal.explain({ code: "auth/popup-blocked" })));
    window.fetch = realFetch;

    /* ---------- 작가 섹션 ---------- */
    function pe(t, type, x, y) { t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0 })); }
    function key(t, k, extra) { t.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: k, bubbles: true, cancelable: true }, extra || {}))); }
    function tbtn(title) { return $$("#view .cv button").filter(function (b) { return b.title === title || b.title.indexOf(title) === 0; })[0]; }
    function nodesN() { return $$("#view .cv-node").length; }
    function linksN() { return $$("#view .cv-link").length; }
    function boardStore() { return window.__MOCK_STORE["writer/board_main"] || { nodes: [], links: [] }; }
    function tap(n) { var r = n.getBoundingClientRect(); pe(n, "pointerdown", r.left + 8, r.top + 8); pe(n, "pointerup", r.left + 8, r.top + 8); }

    await go("writer-desk");
    ok("desk cards", !$("#view .desk-prompt") && $$("#view > .desk-grid")[0].children.length === 2 && $$("#view > .desk-grid")[0].children[0].textContent.indexOf("오늘의 집필") !== -1 && $$("#view > .desk-grid")[0].children[1].textContent.indexOf("글감 빨리 적기") !== -1, $$("#view .card").map(function (c) { return ($("h2", c) || {}).textContent; }).join("|"));
    var dq = $("#view form.capture-form");
    setVal($("textarea.capture-text", dq), "책상에서 적은 글감"); submit(dq); await sleep(120);
    var ideasStore = window.__MOCK_STORE["writer/ideas"];
    ok("desk quick capture saves idea", !!ideasStore && ideasStore.items.some(function (x) { return x.text === "책상에서 적은 글감" && x.createdAt; }), JSON.stringify(ideasStore));
    ok("desk recent ideas shown", $$("#view .upcoming-item").some(function (r) { return /책상에서 적은 글감/.test(r.textContent); }));
    await go("writer-capture"); await sleep(120);
    ok("capture page lists all", $("#subnav a.active").getAttribute("data-page") === "writer-capture" && /책상에서 적은 글감/.test($("#view").textContent) && $$("#view .card").length === 1, $$("#view .card").length);

    await go("writer-canvas"); await sleep(150);
    ok("canvas mounts", !!$("#view .cv-view") && !!$("#view .cv-board select"), "no canvas");
    ok("canvas empty hint", !$("#view .cv-hint").hidden && $$("#view .cv-hint-btns .btn").length === 2);
    $$("#view .cv-hint-btns .btn")[0].click(); await sleep(120);
    ok("canvas starter template", nodesN() === 9 && linksN() === 8, nodesN() + "/" + linksN());
    ok("canvas hint hidden after nodes", $("#view .cv-hint").hidden);
    ok("canvas outline", /^- 이야기의 핵심\n {2}- /.test($("#view .cv").__outline()) && /- 인물/.test($("#view .cv").__outline()), $("#view .cv").__outline().slice(0, 80));

    var vw = $("#view .cv-view"), vr = vw.getBoundingClientRect();
    var nA = $$("#view .cv-node")[1], nB = $$("#view .cv-node")[2];
    tap(nA);
    ok("canvas select node", nA.classList.contains("sel") && !tbtn("선택한 아이디어에서 뻗어 나가기").disabled);
    var x0 = parseFloat(nA.style.left), rA = nA.getBoundingClientRect();
    pe(nA, "pointerdown", rA.left + 8, rA.top + 8);
    pe(vw, "pointermove", rA.left + 58, rA.top + 8);
    pe(vw, "pointerup", rA.left + 58, rA.top + 8);
    ok("canvas drag moves node", parseFloat(nA.style.left) > x0, x0 + "→" + nA.style.left);
    await sleep(700);
    ok("canvas autosave", boardStore().nodes.length === 9 && boardStore().links.length === 8 && !!boardStore().view, JSON.stringify(boardStore()).slice(0, 80));
    var l0 = linksN();
    tap(nA);
    tbtn("선택한 아이디어와 다른 아이디어를 선으로").click();
    ok("canvas link mode", nA.classList.contains("link-src"));
    tap(nB);
    ok("canvas link added", linksN() === l0 + 1, l0 + "→" + linksN());
    tap(nA);
    tbtn("선택한 아이디어와 다른 아이디어를 선으로").click(); tap(nB);
    ok("canvas link toggled off", linksN() === l0, l0 + "→" + linksN());
    tap(nA);
    var nBefore = nodesN(), lBefore = linksN();
    tbtn("선택한 아이디어에서 뻗어 나가기").click();
    var ta = $("#view .cv-edit");
    ok("canvas child opens editor", !!ta && nodesN() === nBefore + 1 && linksN() === lBefore + 1, nodesN() + "/" + linksN());
    ta.value = "새로 뻗은 가지"; key(ta, "Enter"); await sleep(60);
    ok("canvas child text saved", $$("#view .cv-node .cv-text").some(function (t) { return t.textContent === "새로 뻗은 가지"; }) && !$("#view .cv-edit"));
    var cnt = nodesN();
    tbtn("빈 아이디어 추가").click();
    var ta2 = $("#view .cv-edit"); ta2.value = "   "; key(ta2, "Enter"); await sleep(60);
    ok("canvas empty node discarded", nodesN() === cnt, cnt + "→" + nodesN());
    vw.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: vr.left + 30, clientY: vr.top + 30 }));
    var ta3 = $("#view .cv-edit"); ok("canvas dblclick adds", !!ta3 && nodesN() === cnt + 1);
    ta3.value = "더블클릭 아이디어"; key(ta3, "Enter"); await sleep(60);
    var newNode = $$("#view .cv-node").filter(function (n) { return /더블클릭/.test(n.textContent); })[0];
    tap(newNode);
    var c2 = nodesN(); key(vw, "Tab"); ok("canvas Tab adds child", nodesN() === c2 + 1 && !!$("#view .cv-edit"));
    var ta4 = $("#view .cv-edit"); ta4.value = "탭으로 만든 가지"; key(ta4, "Escape"); await sleep(40);
    ok("canvas Esc on new node discards", nodesN() === c2, c2 + "→" + nodesN());
    var pre = nodesN();
    newNode = $$("#view .cv-node").filter(function (n) { return /더블클릭/.test(n.textContent); })[0]; tap(newNode);
    key(vw, "Delete"); await sleep(40);
    ok("canvas Delete removes node", nodesN() === pre - 1, pre + "→" + nodesN());
    tbtn("되돌리기").click(); await sleep(40);
    ok("canvas undo restores", nodesN() === pre, nodesN());
    tap($$("#view .cv-node")[0]);
    $$("#view .cv-sw")[2].click();
    ok("canvas colour", $$("#view .cv-node")[0].classList.contains("cv-c2"));
    var ideasBefore = window.__MOCK_STORE["writer/ideas"].items.length;
    tbtn("선택한 아이디어를 글감 수집함으로").click(); await sleep(120);
    ok("canvas send to ideas", window.__MOCK_STORE["writer/ideas"].items.length === ideasBefore + 1 && window.__MOCK_STORE["writer/ideas"].items.some(function (x) { return (x.tags || []).indexOf("캔버스") !== -1; }));
    var z0 = $(".cv-zoom").textContent; tbtn("확대").click(); ok("canvas zoom", $(".cv-zoom").textContent !== z0, z0 + "→" + $(".cv-zoom").textContent);
    tbtn("모든 아이디어가 보이게").click(); ok("canvas fit", /%$/.test($(".cv-zoom").textContent));
    await sleep(700);
    window.prompt = function () { return "두 번째 캔버스"; };
    tbtn("새 캔버스 만들기").click(); await sleep(150);
    ok("canvas new board", $$("#view .cv-board option").length === 2 && nodesN() === 0 && !$("#view .cv-hint").hidden, $$("#view .cv-board option").length + "/" + nodesN());
    window.prompt = function () { return "이름 바꿈"; };
    tbtn("캔버스 이름 바꾸기").click(); await sleep(60);
    ok("canvas rename board", $$("#view .cv-board option").some(function (o) { return o.textContent === "이름 바꿈"; }));
    tbtn("이 캔버스 삭제").click(); await sleep(150);
    ok("canvas delete board", $$("#view .cv-board option").length === 1 && nodesN() > 0, $$("#view .cv-board option").length + "/" + nodesN());
    await go("writer-desk"); await go("writer-canvas"); await sleep(150);
    ok("canvas persists after reload", nodesN() >= 9 && linksN() >= 8, nodesN() + "/" + linksN());

    /* 작가 › 집필 */
    App.h.safeSet("hds_compose_draft", "");
    await go("writer-compose"); await sleep(120);
    var cpaper = $("#view .cmp-paper"), cm = $$("#view .cmp-meta input");
    ok("compose layout", !!cpaper && cpaper.isContentEditable && cm.length === 4 && cm[1].value === App.h.todayStr() && $$("#view .cmp-bar .cmp-btn").length >= 15 && $$("#view .cmp-bar select").length === 3 && /아직 저장한 글이 없어요/.test($("#view .cmp-list").textContent) && $("#subnav a.active").getAttribute("data-page") === "writer-compose");
    $("#view .cmp-full-btn").click(); await sleep(80);
    var fullEd = $("#view .cmp-editor.cmp-full"), fr = fullEd && fullEd.getBoundingClientRect();
    ok("editor full screen fills the window", !!fullEd && Math.round(fr.width) === window.innerWidth && Math.round(fr.height) === window.innerHeight && /글자 수/.test($("#view .cmp-full-info").textContent) && document.body.classList.contains("cmp-full-open") && /닫기/.test($("#view .cmp-full-btn").textContent), fr && (fr.width + "x" + fr.height));
    if (document.fullscreenElement) { $("#view .cmp-full-btn").click(); } else { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }
    await sleep(80);
    ok("editor full screen closes (Esc / button)", !$("#view .cmp-editor.cmp-full") && !document.body.classList.contains("cmp-full-open"));
    cm[0].value = "시험 글"; cm[0].dispatchEvent(new Event("input"));
    cm[2].value = "에세이"; cm[2].dispatchEvent(new Event("input"));
    cm[3].checked = true; change(cm[3]);
    cpaper.innerHTML = "<p>첫 문단 입니다</p>"; cpaper.dispatchEvent(new Event("input"));
    ok("compose counts", /글자 수 8자 \(공백 제외 6자\) · 원고지 약 1매/.test($("#view .cmp-stat").textContent), $("#view .cmp-stat").textContent);
    $$("#view .cmp-acts .btn")[1].click(); await sleep(200);
    var cIdx = (window.__MOCK_STORE["writer/compose"] || {}).items || [];
    ok("compose saved", cIdx.length === 1 && cIdx[0].title === "시험 글" && cIdx[0].cat === "에세이" && cIdx[0].done === true && /첫 문단/.test(window.__MOCK_STORE["writer/compose_" + cIdx[0].id].html) && $$("#view .cmp-row").length === 1 && /완료/.test($("#view .cmp-row").textContent) && $("#view .cmp-row").classList.contains("cur"), JSON.stringify(cIdx));
    /* 한글로 저장: .hwpx (zip, mimetype 먼저 · 압축 없음) — 문단 · 굵게 · 정렬 · 목록 */
    var hp = App.hwpx.parse('가 <b>나</b><div><br></div><div style="text-align: center;">다<br>라</div><ul><li>마</li></ul><ol><li>바</li></ol>');
    ok("hwpx parse", hp.length === 6 && hp[0].runs[1].b && !hp[1].runs.length && hp[2].align === "center" && hp[3].runs[0].text === "라" && hp[4].runs[0].text === "• " && hp[5].runs[0].text === "1. " && App.hwpx.fileName("a/b:c") === "a b c.hwpx", JSON.stringify(hp.map(function (q) { return q.runs.map(function (r) { return r.text; }).join(""); })));
    var hBlob = await App.hwpx.build({ title: "시험 글", html: cpaper.innerHTML, lh: "180", size: 11 });
    var hBytes = new Uint8Array(await hBlob.arrayBuffer()), hText = new TextDecoder().decode(hBytes);
    ok("hwpx file", hBytes[0] === 0x50 && hBytes[1] === 0x4B && hText.indexOf("mimetypeapplication/hwp+zip") === 30 && hText.indexOf("<hp:t>시험 글</hp:t>") !== -1 && hText.indexOf("<hp:t>첫 문단 입니다</hp:t>") !== -1 && hText.indexOf('lineSpacing type="PERCENT" value="180"') !== -1 && hText.indexOf("Contents/section0.xml") !== -1, hText.slice(0, 80));
    var hwpBtn = $$("#view .cmp-acts .btn")[2];
    ok("hwpx button", !!hwpBtn && hwpBtn.textContent === "한글로 저장");
    $$("#view .cmp-acts .btn")[0].click(); await sleep(60);
    ok("compose new clears", $$("#view .cmp-meta input")[0].value === "" && $("#view .cmp-paper").textContent === "" && !$("#view .cmp-row.cur"));
    cpaper = $("#view .cmp-paper"); cpaper.innerHTML = "임시 글"; cpaper.dispatchEvent(new Event("input")); await sleep(700);
    await go("writer-submit"); await go("writer-compose"); await sleep(100);
    cIdx = window.__MOCK_STORE["writer/compose"].items;
    var untitled = cIdx.filter(function (w) { return w.title === "제목 없음"; })[0];
    ok("compose autosaves when leaving the page", cIdx.length === 2 && !!untitled && /임시 글/.test(window.__MOCK_STORE["writer/compose_" + untitled.id].html), JSON.stringify(cIdx));
    ok("compose comes back to the same piece", $("#view .cmp-paper").textContent === "임시 글" && $$("#view .cmp-meta input")[0].value === "" && /제목 없음/.test($("#view .cmp-row.cur").textContent) && /3분마다 자동 저장/.test($("#view .cmp-stat").textContent));
    function cmpRow(t) { return $$("#view .cmp-row").filter(function (r) { return r.querySelector(".cmp-row-title").textContent === t; })[0]; }
    $(".cmp-open", cmpRow("시험 글")).click(); await sleep(150);
    ok("compose open saved", $$("#view .cmp-meta input")[0].value === "시험 글" && /첫 문단/.test($("#view .cmp-paper").textContent) && $$("#view .cmp-meta input")[3].checked && cmpRow("시험 글").classList.contains("cur"));
    cpaper = $("#view .cmp-paper"); cpaper.innerHTML = "<p>고친 문단</p>"; cpaper.dispatchEvent(new Event("input"));
    $$("#view .cmp-acts .btn")[1].click(); await sleep(200);
    cIdx = window.__MOCK_STORE["writer/compose"].items;
    var tested = cIdx.filter(function (w) { return w.title === "시험 글"; });
    ok("compose edit keeps one per piece", cIdx.length === 2 && tested.length === 1 && /고친 문단/.test(window.__MOCK_STORE["writer/compose_" + tested[0].id].html));
    var cid = tested[0].id, cid2 = untitled.id;
    $(".icon-btn", cmpRow("시험 글")).click(); await sleep(200);
    $(".icon-btn", cmpRow("제목 없음")).click(); await sleep(200);
    ok("compose delete", window.__MOCK_STORE["writer/compose"].items.length === 0 && !window.__MOCK_STORE["writer/compose_" + cid] && !window.__MOCK_STORE["writer/compose_" + cid2] && $$("#view .cmp-row").length === 0, JSON.stringify(window.__MOCK_STORE["writer/compose"]));
    await go("writer-submit"); await sleep(100);
    $$("#view .items-tools .tool-btn").filter(function (b) { return b.textContent.charAt(0) === "+"; })[0].click(); await sleep(40);
    var sform = $("#view .item-form"); fillForm(sform); $("input[type=date]", sform).value = App.h.dateKey(App.h.addDays(new Date(), 5)); submit(sform); await sleep(100);
    ok("submission shows dday", !!$("#view .item-card .dday"), $("#view .item-card") && $("#view .item-card").textContent);
    await App.doc("writer/works").set({ items: [{ id: "w1", title: "테스트 장편", form: "소설", status: "집필중", genre: "스릴러" }, { id: "w2", title: "테스트 산문", form: "에세이", status: "구상" }] });
    await go("writer-desk"); await sleep(120);
    ok("desk shows work, submission on contest board", $$("#view .desk-work").length >= 1 && !!$("#view .contest-dday"));
    await App.doc("writer/works").set({ items: [] });

    await go("personal-budget"); await sleep(120);
    var mk = App.budget.monthKey(new Date()), lk = "personal/ledger-" + mk;
    var bform = $("#view form.bud-form");
    setVal($("input.bud-money", bform), "12,500"); $$("input", bform).filter(function (i) { return /^내용/.test(i.placeholder); })[0].value = "점심"; submit(bform); await sleep(120);
    var led = window.__MOCK_STORE[lk];
    ok("budget entry saved", !!led && led.items.length === 1 && led.items[0].amount === 12500 && led.items[0].type === "지출", led && JSON.stringify(led.items));
    ok("budget entry listed", $$("#view .bud-entry").some(function (r) { return /점심/.test(r.textContent) && /12,500원/.test(r.textContent); }));
    ok("budget calendar amount", $$("#view .bud-cell.has").length === 1 && /1\.3만|1\.2만/.test($("#view .bud-cell.has").textContent), $("#view .bud-cell.has") && $("#view .bud-cell.has").textContent);
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "+ 고정지출 추가"; })[0].click(); await sleep(40);
    var fx = $$("#view form.item-form").filter(function (f) { return !f.classList.contains("bud-form"); })[0];
    var fxIn = $$("input", fx);
    fxIn[0].value = "월세"; setVal(fxIn[1], "500000"); fxIn[2].value = "31"; submit(fx); await sleep(120);
    ok("fixed saved", (window.__MOCK_STORE["personal/budget"].fixed || []).length === 1, JSON.stringify(window.__MOCK_STORE["personal/budget"]));
    var fcb = $("#view .bud-fixed input[type=checkbox]"); fcb.checked = true; change(fcb); await sleep(120);
    led = window.__MOCK_STORE[lk];
    ok("fixed reflected in ledger", led.items.length === 2 && led.items.some(function (i) { return i.fixedId && i.amount === 500000 && i.date === App.budget.fixedDate(mk, 31); }), JSON.stringify(led.items));
    ok("budget tiles", $$("#view .bud-tiles .tile").length === 6 && /512,500원/.test($("#view .bud-tiles").textContent), $("#view .bud-tiles").textContent);
    fcb = $("#view .bud-fixed input[type=checkbox]"); fcb.checked = false; change(fcb); await sleep(120);
    ok("fixed unreflected", window.__MOCK_STORE[lk].items.length === 1);
    var pasted = "항목\t월 금액\n월세\t400,000원\n정수기 렌탈\t40,000원\n클로드\t약 31,000원\n통신비\t30,000원 15일\n유독\t12,900원\n쿠팡 와우\t7,890원\n옵시디언\t약 7,000원\nT우주 (구글 AI 플러스)\t6,900원\n쓱7클럽\t2,900원\n합계\t약 538,600원";
    var pr = App.budget.parseFixed(pasted);
    ok("bulk parse", pr.length === 9 && pr.reduce(function (s, r) { return s + r.amount; }, 0) === 538590, JSON.stringify(pr));
    ok("bulk parse names", pr[2].name === "클로드" && pr[7].name === "T우주 (구글 AI 플러스)" && pr[8].name === "쓱7클럽" && pr[3].day === 15 && pr[0].cat === "주거 · 관리비" && pr[3].cat === "통신" && pr[4].cat === "구독", JSON.stringify(pr));
    var pr2 = App.budget.parseFixed("기름값 120,000원 1일\n차량관리비 30,000원 1일\n쿠팡 와우 7,890원 16일");
    ok("bulk parse car + day", pr2.length === 3 && pr2[0].cat === "교통" && pr2[1].cat === "교통" && pr2[1].day === 1 && pr2[2].day === 16 && pr2[2].name === "쿠팡 와우", JSON.stringify(pr2));
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "여러 개 붙여넣기"; })[0].click(); await sleep(40);
    var realAlert = window.alert; window.alert = function () {};
    var bulk = $("#view form.obs-import"); $("textarea", bulk).value = pasted; submit(bulk); await sleep(120);
    window.alert = realAlert;
    var fxs = window.__MOCK_STORE["personal/budget"].fixed;
    ok("bulk add (월세 dedup keeps 1)", fxs.length === 9 && fxs.filter(function (f) { return f.name === "월세"; })[0].amount === 400000, fxs.length);
    /* fixed income: day optional (미정) */
    ok("fixed view starts on 지출", $("#view .bud-sw h2").textContent === "고정지출" && $$("#view .bud-fixed").length === 9 && $$("#view .tool-btn").filter(function (b) { return b.textContent === "+ 고정수입 추가"; })[0].hidden);
    $$("#view .bud-arr")[1].click(); await sleep(60);
    ok("arrow -> 고정수입 view", $("#view .bud-sw h2").textContent === "고정수입" && /Income/i.test($("#view .bud-sw").closest(".card").querySelector(".tab-label").textContent) && $$("#view .bud-fixed").length === 0 && $$("#view .bud-dot")[1].classList.contains("on"), $("#view .bud-sw h2").textContent);
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "+ 고정수입 추가"; })[0].click(); await sleep(40);
    fx = $$("#view form.item-form").filter(function (f) { return !f.classList.contains("bud-form"); })[0]; fxIn = $$("input", fx);
    fxIn[0].value = "박사연구지원금"; setVal(fxIn[1], "1580000"); fxIn[2].value = ""; submit(fx); await sleep(120);
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "+ 고정수입 추가"; })[0].click(); await sleep(40);
    fx = $$("#view form.item-form").filter(function (f) { return !f.classList.contains("bud-form"); })[0]; fxIn = $$("input", fx);
    fxIn[0].value = "마테마타 수학학원"; setVal(fxIn[1], "400000"); fxIn[2].value = "13"; submit(fx); await sleep(120);
    fxs = window.__MOCK_STORE["personal/budget"].fixed;
    var incs = fxs.filter(function (f) { return f.kind === "수입"; });
    ok("fixed income saved", incs.length === 2 && incs.some(function (f) { return f.name === "박사연구지원금" && f.day === null && f.cat === "부수입"; }) && incs.some(function (f) { return f.day === 13; }), JSON.stringify(incs));
    ok("income view lists only income", $$("#view .bud-fixed").length === 2 && /입금일 미정/.test($("#view .bud-fixed-list").textContent) && /고정지출 빼고 남는 돈/.test($("#view .bud-sw").closest(".card").textContent), $("#view .bud-fixed-list").textContent);
    var icb = $$("#view .bud-fixed.inc input[type=checkbox]")[0]; icb.checked = true; change(icb); await sleep(120);
    led = window.__MOCK_STORE[lk];
    ok("fixed income reflected as 수입", led.items.some(function (i) { return i.fixedId && i.type === "수입"; }), JSON.stringify(led.items));
    $$("#view .bud-arr")[0].click(); await sleep(60);
    ok("arrow back -> 고정지출 view", $("#view .bud-sw h2").textContent === "고정지출" && $$("#view .bud-fixed").length === 9 && !$("#view .bud-fixed.inc"), $$("#view .bud-fixed").length);    /* reflect all expenses, then clear them all — income stays */
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "미반영 모두 이번 달에 반영"; })[0].click(); await sleep(120);
    var realConfirm = window.confirm; window.confirm = function () { return true; };
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "고정지출 전체 삭제"; })[0].click(); await sleep(150);
    window.confirm = realConfirm;
    fxs = window.__MOCK_STORE["personal/budget"].fixed; led = window.__MOCK_STORE[lk];
    ok("clear fixed expenses keeps income", fxs.length === 2 && fxs.every(function (f) { return f.kind === "수입"; }), JSON.stringify(fxs));
    ok("clear removes recorded fixed expenses only", led.items.filter(function (i) { return i.fixedId && i.type !== "수입"; }).length === 0 && led.items.some(function (i) { return i.fixedId && i.type === "수입"; }) && led.items.some(function (i) { return !i.fixedId; }), JSON.stringify(led.items));
    /* layout: ledger sits under the fixed card in the left column */
    var bcols = $$("#view .bud-col");
    ok("ledger left, calendar then fixed right", bcols[0].contains($("#view form.bud-form")) && !bcols[0].contains($("#view .bud-sw")) && bcols[1].contains($("#view .bud-cal")) && bcols[1].contains($("#view .bud-sw")) && (bcols[1].querySelector(".bud-cal").compareDocumentPosition(bcols[1].querySelector(".bud-sw")) & 4));
    ok("budget head: tabs, no desc", !$("#pageHead .page-desc") && $$("#pageHead .bud-tab").length === 3 && /on/.test($("#pageHead .bud-tab").className));
    /* 지출 filter hides fixed expenses; 고정지출 shows only them */
    var fixItem = { id: "fxT", date: App.budget.fixedDate(mk, 2), type: "지출", cat: "통신", amount: 30000, method: "카드", memo: "통신비", fixedId: "zzz" };
    await App.budget.ledgerRef(mk).set({ items: window.__MOCK_STORE[lk].items.concat([fixItem]) }, { merge: true }); await sleep(120);
    $$("#view .bud-ftypes .chip").filter(function (b) { return b.textContent === "지출"; })[0].click(); await sleep(40);
    ok("지출 filter excludes fixed", !$$("#view .bud-list .bud-entry").some(function (r) { return /통신비/.test(r.textContent); }) && $$("#view .bud-list .bud-entry").length > 0);
    $$("#view .bud-ftypes .chip").filter(function (b) { return b.textContent === "고정지출"; })[0].click(); await sleep(40);
    ok("고정지출 filter only fixed", $$("#view .bud-list .bud-entry").length >= 1 && $$("#view .bud-list .bud-entry").every(function (r) { return /고정지출/.test(r.textContent); }));
    $$("#view .bud-ftypes .chip").filter(function (b) { return b.textContent === "전체"; })[0].click(); await sleep(40);
    /* ledger: select all / select delete */
    var n0 = window.__MOCK_STORE[lk].items.length;
    var sa = $("#view .bud-selall input"); sa.checked = true; change(sa); await sleep(40);
    ok("ledger select all", $$("#view .bud-list .bud-pick").length === n0 && $$("#view .bud-list .bud-pick").every(function (c) { return c.checked; }) && /선택 삭제 \(/.test($("#view .bud-selbar .danger").textContent), $$("#view .bud-list .bud-pick").length + "/" + n0);
    sa = $("#view .bud-selall input"); sa.checked = false; change(sa); await sleep(40);
    ok("ledger select none", $$("#view .bud-list .bud-pick:checked").length === 0 && $("#view .bud-selbar .danger").disabled);
    var p1 = $$("#view .bud-list .bud-pick")[0]; p1.checked = true; change(p1); await sleep(40);
    realConfirm = window.confirm; window.confirm = function () { return true; };
    $("#view .bud-selbar .danger").click(); await sleep(120);
    ok("ledger select delete", window.__MOCK_STORE[lk].items.length === n0 - 1, window.__MOCK_STORE[lk].items.length + "/" + n0);
    /* fixed: 선택 mode on the 고정수입 view */
    $$("#view .bud-arr")[1].click(); await sleep(60);
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "선택"; })[0].click(); await sleep(40);
    ok("fixed pick mode", $$("#view .bud-fixed .bud-pick").length === 2 && $$("#view .tool-btn").filter(function (b) { return b.textContent === "+ 고정수입 추가"; })[0].hidden);
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "전체 선택"; })[0].click(); await sleep(40);
    ok("fixed pick all", $$("#view .bud-fixed .bud-pick:checked").length === 2 && $$("#view .tool-btn").some(function (b) { return b.textContent === "전체 해제"; }));
    $$("#view .tool-btn").filter(function (b) { return b.textContent === "전체 해제"; })[0].click(); await sleep(40);
    var fp = $("#view .bud-fixed .bud-pick"); fp.checked = true; change(fp); await sleep(40);
    Array.prototype.filter.call($("#view .bud-sw").closest(".card").querySelectorAll(".tool-btn"), function (b) { return /^선택 삭제/.test(b.textContent); })[0].click(); await sleep(120);
    window.confirm = realConfirm;
    ok("fixed pick delete", window.__MOCK_STORE["personal/budget"].fixed.length === 1 && !$("#view .bud-fixed .bud-pick"), JSON.stringify(window.__MOCK_STORE["personal/budget"].fixed));
    $$("#view .bud-arr")[0].click(); await sleep(40);    /* phone payment notifications */
    /* 결제 캘린더 → 고정지출 */
    var GF = App.budget.gcalFixed, tk0 = App.h.todayStr(), nx = App.h.dateKey(App.h.addDays(new Date(), 10));
    var gd = { syncedAt: "x", calendars: [{ id: "pay", name: "결제" }, { id: "me", name: "내 캘린더" }], events: [
      { id: "a1", cal: "pay", rid: "R1", title: "넷플릭스 17,000원", date: nx, desc: "" },
      { id: "b1", cal: "pay", rid: "R2", title: "보험료", date: nx, desc: "월 52,300원 자동이체" },
      { id: "c1", cal: "pay", rid: "R3", title: "금액 없는 일정", date: nx, desc: "" },
      { id: "d1", cal: "pay", rid: "", title: "한 번뿐인 결제 9,900원", date: nx },
      { id: "e1", cal: "me", rid: "R9", title: "다른 캘린더 5,000원", date: nx }] };
    var g1 = GF([{ id: "keep", name: "월세", amount: 400000, day: 25 }], gd);
    ok("pay calendar adds repeating payments", !!g1 && g1.fixed.length === 3 && g1.skipped === 1 && g1.fixed.some(function (f) { return f.gcal === "R1" && f.name === "넷플릭스" && f.amount === 17000 && f.day === Number(nx.slice(8)); }) && g1.fixed.some(function (f) { return f.gcal === "R2" && f.amount === 52300; }), JSON.stringify(g1));
    ok("pay calendar: no change → null", GF(g1.fixed, gd) === null);
    var gd2 = JSON.parse(JSON.stringify(gd)); gd2.events = gd2.events.filter(function (e) { return e.rid !== "R1"; }); gd2.events[0].title = "보험료 60,000원";
    var g2 = GF(g1.fixed, gd2);
    ok("pay calendar removes / updates", !!g2 && !g2.fixed.some(function (f) { return f.gcal === "R1"; }) && g2.fixed.some(function (f) { return f.gcal === "R2" && f.amount === 60000; }) && g2.fixed.some(function (f) { return f.id === "keep"; }), JSON.stringify(g2 && g2.fixed));
    var g3 = GF([{ id: "mine", kind: "지출", name: "넷플릭스", amount: 13500, day: 1, cat: "구독", method: "간편결제", memo: "" }], gd);
    ok("pay calendar links my own entry (no duplicate)", !!g3 && g3.fixed.filter(function (f) { return /넷플릭스/.test(f.name); }).length === 1 && g3.fixed.some(function (f) { return f.id === "mine" && f.gcal === "R1" && f.amount === 17000 && f.method === "간편결제"; }), JSON.stringify(g3 && g3.fixed));
    ok("no pay calendar → untouched", GF([], { syncedAt: "x", calendars: [{ id: "me", name: "내 캘린더" }], events: [] }) === null);
    /* 분류 규칙 (결제 캘린더 고정지출) + 휴대폰 결제 알림은 지움 */
    var BG = App.budget;
    ok("no phone notice inbox", !$("#view .bud-inbox") && !$("#view .bud-noti-help") && !BG.parseNotice);
    ok("AI category", BG.ruleCat("ChatGPT Plus") === "AI" && BG.ruleCat("클로드") === "AI" && BG.ruleCat("넷플릭스") === "구독" && App.budget.parseFixed("클로드 31,000원")[0].cat === "AI", BG.ruleCat("클로드") + "/" + App.budget.parseFixed("클로드 31,000원")[0].cat);
    ok("word rules: 관리비 before 통신", BG.ruleCat("케이티텔레캅") === "주거 · 관리비" && BG.ruleCat("KT 통신요금") === "통신" && BG.ruleCat("김밥천국") === "식비" && BG.ruleCat("넷플릭스") === "구독" && BG.ruleCat("삼성화재") === "보험" && BG.ruleCat("정형외과의원") === "의료 · 건강",
      [BG.ruleCat("케이티텔레캅"), BG.ruleCat("KT 통신요금"), BG.ruleCat("넷플릭스")].join(" / "));
    /* 월별 리포트 */
    await App.budget.ledgerRef(App.budget.monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1))).set({ items: [{ id: "pm1", date: "2000-01-01", type: "지출", cat: "식비", amount: 200000, method: "카드", memo: "지난달" }] });
    $$("#pageHead .bud-tab")[1].click(); await sleep(250);
    ok("report page", location.hash === "#/personal-budget-report" && $("#pageHead .bud-tab.on").textContent === "월별 리포트" && !$("#pageHead .page-desc"));
    ok("report chart lines", $$("#view .bud-chart path.bud-line").length === 2 && $$("#view .bud-chart circle.bud-dot-pt.exp").length === 12 && $$("#view .bud-rep-table tbody tr").length === 12, $$("#view .bud-chart path.bud-line").length + "/" + $$("#view .bud-chart circle.bud-dot-pt.exp").length);
    ok("report tiles", $$("#view .bud-tiles .tile").length === 6 && /200,000원/.test($("#view .bud-tiles").textContent), $("#view .bud-tiles").textContent);
    $$("#view .bud-rep-filters .chip").filter(function (b) { return b.textContent === "최근 6개월"; })[0].click(); await sleep(150);
    ok("report range 6", $$("#view .bud-chart circle.bud-dot-pt.exp").length === 6 && $$("#view .bud-rep-table tbody tr").length === 6);
    $$("#view .bud-legend-item")[1].click(); await sleep(60);
    ok("report legend toggle", $$("#view .bud-chart path.bud-line").length === 1);
    var hit = $$("#view .bud-hit").pop(); hit.dispatchEvent(new Event("mouseenter")); await sleep(30);
    ok("report tooltip", !$("#view .bud-tip").hidden && /지출/.test($("#view .bud-tip").textContent));
    $$("#view .bud-rep-table tbody a")[1].click(); await sleep(250);
    ok("report row opens that month", location.hash === "#/personal-budget" && /지난달/.test($("#view .bud-list").textContent), $("#view .bud-month").textContent);
    App.h.safeSet("hds_bud_range", "12");
    /* 베이킹: 레시피 카드 3개, 준비물 먼저 · 체크 토글, 만드는 법은 접혀 있음 */
    await go("personal-baking"); await sleep(80);
    var bakes = $$("#view .bake-card");
    ok("baking cards", bakes.length === 12 && bakes.map(function (c) { return c.getAttribute("data-recipe"); }).join("|") === "financier|pound|cookie|scone|muffin|levain|redvelvet|eggtart|brownie|butterbar|cocoascone|cocoacookie" && bakes.every(function (c) { return /쿠쿠 26L/.test($(".bake-oven", c).textContent); }) && !!$("#view .bake-oven-card") && bakes.every(function (c) { return $(".bake-ing", c) && $$(".bake-ing-item", c).length >= 7 && $(".bake-cols > .bake-ing + .bake-how", c) && !$("details", c) && $$(".bake-steps li", c).length >= 5; }), bakes.length);
    App.h.safeSet("hds_bake_order", ""); await App.doc("personal/baking").set({ order: [] }); await go("home"); await go("personal-baking"); await sleep(80);
    bakes = $$("#view .bake-card");
    var ing0 = $(".bake-ing-item", bakes[0]); ing0.click(); await sleep(20);
    ok("baking ingredient check", ing0.classList.contains("got") && ing0.getAttribute("aria-pressed") === "true" && /챙김 1 \/ 7/.test($(".bake-ing-count", bakes[0]).textContent), $(".bake-ing-count", bakes[0]).textContent);
    $(".bake-ing-item", $("#view .bake-card[data-recipe='muffin']")).click(); await sleep(30);
    ok("baking touched card goes first", $("#view .bake-grid").firstChild.getAttribute("data-recipe") === "muffin" && App.h.safeGet("hds_bake_order").indexOf("muffin") === 0, App.h.safeGet("hds_bake_order"));
    await go("home"); await go("personal-baking"); await sleep(80);
    ok("baking order remembered", $("#view .bake-grid").firstChild.getAttribute("data-recipe") === "muffin");
    ok("baking order saved to Firestore", ((window.__MOCK_STORE["personal/baking"] || {}).order || [])[0] === "muffin", JSON.stringify(window.__MOCK_STORE["personal/baking"]));
    App.h.safeSet("hds_bake_order", ""); await App.doc("personal/baking").set({ order: ["redvelvet", "cookie"] }, { merge: true });
    await go("home"); await go("personal-baking"); await sleep(120);
    ok("baking order follows Firestore (other device)", $$("#view .bake-card").map(function (c) { return c.getAttribute("data-recipe"); }).slice(0, 3).join("|") === "redvelvet|cookie|financier");
    $$("#view .bake-chip").filter(function (b) { return b.getAttribute("data-recipe") === "scone"; })[0].click(); await sleep(30);
    ok("baking chip -> first", $("#view .bake-grid").firstChild.getAttribute("data-recipe") === "scone");
    var etc = $("#view .bake-card[data-recipe='eggtart']");
    ok("baking eggtart homemade pastry groups", $$(".bake-ing-group", etc).map(function (n) { return n.textContent; }).join("|") === "파이시트|필링" && $$(".bake-ing-item", etc).length === 10 && /10가지/.test($(".bake-ing-count", etc).textContent) && !/냉동 파이시트/.test($(".bake-ing", etc).textContent));
    var bbc = $("#view .bake-card[data-recipe='butterbar']");
    ok("baking butter bar crisp base + filling", $$(".bake-ing-group", bbc).map(function (n) { return n.textContent; }).join("|") === "쿠키 바닥|버터 필링" && $$(".bake-ing-item", bbc).length === 10 && /바삭/.test(bbc.textContent));
    ok("baking cocoa recipes without dark chocolate", ["cocoascone", "cocoacookie"].every(function (k) { var c = $("#view .bake-card[data-recipe='" + k + "']"); var t = $(".bake-ing", c).textContent; return /코코아파우더/.test(t) && !/다크초콜릿|커버춰/.test(t); }));
    var bq = $("#view .bake-search"); setVal(bq, "블루베리"); await sleep(20);
    ok("baking search by ingredient", $$("#view .bake-card").filter(function (c) { return !c.hidden; }).map(function (c) { return c.getAttribute("data-recipe"); }).join("|") === "muffin" && $$("#view .bake-ing-item.hit").length === 1 && /1개/.test($("#view .bake-found").textContent));
    setVal(bq, "황치즈"); await sleep(20);
    ok("baking search levain", $$("#view .bake-card").filter(function (c) { return !c.hidden; }).map(function (c) { return c.getAttribute("data-recipe"); }).join("|") === "levain");
    setVal(bq, "없는재료"); await sleep(20);
    ok("baking search empty", $$("#view .bake-card").every(function (c) { return c.hidden; }) && !$("#view .bake-empty").hidden);
    setVal(bq, ""); await sleep(20);
    ok("baking search cleared, amounts in g (no ml)", $$("#view .bake-card").every(function (c) { return !c.hidden; }) && $$("#view .bake-ing-amt").every(function (n) { return !/ml/.test(n.textContent); }));
    App.h.safeSet("hds_bake_order", "");
    /* 알바비: 근무지 등록(이름은 Firestore에만) → 시작 · 끝 시간으로 근무 시간 자동 계산 → 월 합계 · 3.3% · 가계부 수입 */
    var PT = App.parttime;
    ok("parttime hours calc", PT.spanHours("15:00", "19:30", 0) === 4.5 && PT.spanHours("13:00", "18:00", 30) === 4.5 && PT.spanHours("22:00", "01:00", 0) === 3 && PT.spanHours("", "10:00", 0) === 0 && PT.fmtHours(4.5) === "4시간 30분" && PT.fmtHours(2) === "2시간");
    await go("personal-parttime"); await sleep(100);
    ok("parttime empty setup", /근무지를 먼저 등록/.test($("#view .pt-places").textContent) && $$("#view .pt-place").length === 0);
    var ptAdd = $("#view .pt-add");
    setVal($$("input", ptAdd)[0], "영어학원"); setVal($$("input", ptAdd)[1], "15000"); submit(ptAdd); await sleep(80);
    ptAdd = $("#view .pt-add");
    setVal($$("input", ptAdd)[0], "수학학원"); setVal($$("input", ptAdd)[1], "20,000"); submit(ptAdd); await sleep(80);
    var ptPlaces = (window.__MOCK_STORE["personal/parttime"] || {}).places || [];
    ok("parttime places saved", ptPlaces.length === 2 && ptPlaces[0].name === "영어학원" && ptPlaces[0].rate === 15000 && ptPlaces[1].rate === 20000 && $$("#view .pt-form .pt-places .chip").length === 2, JSON.stringify(ptPlaces));
    var ptForm = $("#view .pt-form"), ptTime = $$("input[type='time']", ptForm);
    setVal(ptTime[0], "15:00"); setVal(ptTime[1], "19:30"); await sleep(20);
    ok("parttime auto hours", $$("input[type='number']", ptForm)[1].value === "4.5" && /67,500원/.test($("#view .pt-calc").textContent), $("#view .pt-calc").textContent);
    submit(ptForm); await sleep(80);
    $$("#view .pt-form .pt-places .chip")[1].click();
    ptForm = $("#view .pt-form");
    setVal($$("input[type='number']", ptForm)[1], "3"); submit(ptForm); await sleep(80);
    var ptMk = App.budget.monthKey(new Date()), ptDoc = window.__MOCK_STORE["personal/parttime-" + ptMk] || {};
    ok("parttime entries saved", (ptDoc.items || []).length === 2 && ptDoc.rates && ptDoc.rates[ptPlaces[0].id] === 15000 && $$("#view .pt-list .pt-entry").length === 2, JSON.stringify(ptDoc));
    ok("parttime totals", /127,500원/.test($("#view .pt-tiles").textContent) && /7시간 30분/.test($("#view .pt-tiles").textContent) && /67,500원/.test($("#view .pt-pay").textContent) && /60,000원/.test($("#view .pt-pay").textContent), $("#view .pt-tiles").textContent);
    var ptTax = $(".pt-tax input", $$("#view .pt-place")[1]); ptTax.checked = true; change(ptTax); await sleep(80);
    ok("parttime 3.3% withholding", /58,020원/.test($("#view .pt-pay").textContent) && /−1,980원/.test($("#view .pt-pay").textContent), $("#view .pt-pay").textContent);
    $$("#view .pt-pay .tool-btn")[1].click(); await sleep(120);
    var ptLed = (window.__MOCK_STORE["personal/ledger-" + ptMk] || {}).items || [];
    ok("parttime → ledger income", ptLed.filter(function (i) { return /^pt-/.test(i.id); }).length === 1 && ptLed.some(function (i) { return i.type === "수입" && i.amount === 58020 && i.cat === "부수입" && /수학학원 알바비/.test(i.memo); }) && /가계부에 들어감/.test($$("#view .pt-pay .tool-btn")[1].textContent), JSON.stringify(ptLed.slice(-1)));
    ok("parttime monthly table", $$("#view .pt-hist tbody tr").length === 6 && /125,520원/.test($("#view .pt-hist tr.on").textContent), $("#view .pt-hist").textContent);
    $(".icon-btn[title='삭제']", $$("#view .pt-list .pt-entry")[0]).click(); await sleep(80);
    ok("parttime delete", ((window.__MOCK_STORE["personal/parttime-" + ptMk] || {}).items || []).length === 1);
    /* 반복 근무: 요일 · 시간을 한 번 적으면 오늘까지 자동 입력, 안 한 날은 그날만 빼기(skips), 다시 넣기 */
    var RF = PT.repeatFill, rule = { id: "r1", place: "a", days: [1, 3], start: "15:00", end: "19:00", brk: 0, from: "2026-10-01", until: "" };
    var rf = RF([], [], [rule], [{ id: "a" }], "2026-10", "2026-10-15");
    ok("repeat fill dates", rf.map(function (i) { return i.date; }).join(",") === "2026-10-05,2026-10-07,2026-10-12,2026-10-14" && rf.every(function (i) { return i.hours === 4 && i.rk === i.date + "|r1"; }), rf.map(function (i) { return i.date; }).join(","));
    ok("repeat fill skips + existing", RF(rf.slice(1), ["2026-10-05|r1"], [rule], [{ id: "a" }], "2026-10", "2026-10-15").length === 0 && RF([], [], [Object.assign({}, rule, { until: "2026-10-06" })], [{ id: "a" }], "2026-10", "2026-10-31").length === 1);
    var ptDay = Number(App.h.todayStr().slice(8));
    var rf2 = $("#view .pt-repform");
    $$(".pt-days .chip", rf2).forEach(function (b) { if (!b.classList.contains("active")) { b.click(); } });
    rf2 = $("#view .pt-repform");
    ok("repeat all days picked", $$(".pt-days .chip.active", rf2).length === 7);
    var rTimes = $$("input[type='time']", rf2); setVal(rTimes[0], "10:00"); setVal(rTimes[1], "12:00");
    submit(rf2); await sleep(250);
    var rDoc = window.__MOCK_STORE["personal/parttime-" + ptMk] || {}, rAuto = (rDoc.items || []).filter(function (i) { return i.auto; });
    ok("repeat auto-added up to today", ((window.__MOCK_STORE["personal/parttime"] || {}).repeats || []).length === 1 && rAuto.length === ptDay && $$("#view .pt-rep").length === 1, rAuto.length + " vs " + ptDay);
    ok("calendar shows month", $$("#view .pt-cal .pt-cell").length === new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() && $$("#view .pt-cal .pt-cell.has").length === ptDay && !!$("#view .pt-cal .pt-cell.sel"));
    $("#view .pt-cal .pt-cell.sel").click(); await sleep(30);
    var dayRows = $$("#view .pt-daylist .pt-entry"), autoRow = dayRows.filter(function (r) { return /반복/.test(r.textContent); })[0];
    ok("selected day lists entries", dayRows.length >= 1 && !!autoRow);
    $(".icon-btn[title^='이 날만 빼기']", autoRow).click(); await sleep(250);
    rDoc = window.__MOCK_STORE["personal/parttime-" + ptMk];
    ok("take one day out (not re-added)", (rDoc.skips || []).length === 1 && rDoc.items.filter(function (i) { return i.auto; }).length === ptDay - 1 && $$("#view .pt-skip").length === 1, JSON.stringify(rDoc.skips));
    await go("home"); await go("personal-parttime"); await sleep(200);
    ok("skip survives reload", window.__MOCK_STORE["personal/parttime-" + ptMk].items.filter(function (i) { return i.auto; }).length === ptDay - 1);
    $("#view .pt-skip .tool-btn").click(); await sleep(250);
    ok("put day back", window.__MOCK_STORE["personal/parttime-" + ptMk].items.filter(function (i) { return i.auto; }).length === ptDay && !(window.__MOCK_STORE["personal/parttime-" + ptMk].skips || []).length);
    $(".icon-btn", $("#view .pt-rep")).click(); await sleep(150);
    ok("stop repeat keeps records", !((window.__MOCK_STORE["personal/parttime"] || {}).repeats || []).length && window.__MOCK_STORE["personal/parttime-" + ptMk].items.filter(function (i) { return i.auto; }).length === ptDay);
    /* 수학: 잠금 없이 모두 열림, 시작일부터 하루 하나씩 계획 → 계획일 지나면 "밀림" 경고, 고2 예제 3문제(해설 접힘), 완료 표시는 personal/math */
    await App.doc("personal/math").set({ start: App.h.todayStr(), done: {} });
    await go("personal-math"); await sleep(100);
    ok("math all open, no warning on day 1", $$("#view .math-chip").length === App.MATH_LESSONS.length && $$("#view .math-chip[disabled]").length === 0 && /오늘 계획 Day 1 \//.test($("#view .math-today-line").textContent) && !$("#view .math-warn") && $$("#view .math-archive-item").length === App.MATH_LESSONS.length && /오늘의 개념/.test($("#view .math-lesson-card h2").textContent), $("#view .math-today-line").textContent);
    ok("math lesson parts", /무리수 e와 자연로그/.test($("#view .math-title").textContent) && /교재 p\.62/.test($("#view .math-book").textContent) && !!$("#pageHead .math-tabs") && $$("#view .math-q").length === 3 && $$("#view .math-q-src").length === 3 && !!$("#view .math-course") && $$("#view details.math-sol").every(function (d) { return !d.open; }) && $$("#view .math-formula .math-why li").length >= 3 && !!$("#view .math-disp") && !!$("#view .math-lesson-card .mfrac") && !!$("#view .math-wrap"));
    ok("math lessons complete", App.MATH_LESSONS.every(function (L) { return L.course && L.examples.length === 3 && L.formulas.length && L.goal.length && L.wrap && L.examples.every(function (e) { return e.src && e.q && e.steps.length && e.ans; }); }) && App.MATH_LESSONS.every(function (L) { return [L.title, L.wrap].concat(L.goal, L.examples.map(function (e) { return e.q + e.ans + e.steps.join(""); })).every(function (t) { return t.split("$").length % 2 === 1; }); }));
    $$("#view .math-chip").filter(function (a) { return a.getAttribute("data-day") === "9"; })[0].click(); await sleep(40);
    ok("math future day opens (예습)", /Day 9 · /.test($("#view .math-day-pill").textContent) && /예습/.test($("#view .math-lesson-card h2").textContent));
    $$("#view .math-chip").filter(function (a) { return a.getAttribute("data-day") === "1"; })[0].click(); await sleep(40);
    $("#view .math-done-btn").click(); await sleep(80);
    ok("math done saved", !!((window.__MOCK_STORE["personal/math"] || {}).done || {}).m11 && $("#view .math-done-btn").classList.contains("on") && /완료 1 \//.test($("#view .math-progress-card").textContent) && !!$("#view .math-ok"), JSON.stringify(window.__MOCK_STORE["personal/math"]));
    await App.doc("personal/math").set({ start: App.h.dateKey(App.h.addDays(new Date(), -4)), done: { m11: App.h.todayStr(), m13: App.h.todayStr() } });
    await go("home"); await go("personal-math"); await sleep(120);
    ok("math late warning", !!$("#view .math-warn") && /2개 밀렸어요/.test($("#view .math-warn").textContent) && /Day 2 \(.*3일 지남\) · Day 4/.test($("#view .math-warn-list").textContent) && $$("#view .math-chip.late").length === 2 && /Day 2 · /.test($("#view .math-day-pill").textContent) && /3일 밀림/.test($("#view .math-stat").textContent) && /밀린 개념/.test($("#view .math-lesson-card h2").textContent), $("#view .math-warn") ? $("#view .math-warn").textContent : "no warn");
    $$("#view .math-archive-item").filter(function (a) { return a.getAttribute("data-day") === "5"; })[0].click(); await sleep(40);
    ok("math today from list", /Day 5 · /.test($("#view .math-day-pill").textContent) && /오늘의 개념/.test($("#view .math-lesson-card h2").textContent));
    $("#view .math-warn-btn").click(); await sleep(40);
    ok("math warn button -> oldest late", /Day 2 · /.test($("#view .math-day-pill").textContent) && /지수함수와 로그함수의 도함수/.test($("#view .math-title").textContent));
    $("#view .math-done-btn").click(); await sleep(80);
    ok("math late count drops", /1개 밀렸어요/.test($("#view .math-warn").textContent) && $$("#view .math-chip.late").length === 1);
    await go("personal-math-shelf"); await sleep(100);
    ok("math shelf", App.MATH_SHELF.length === 10 && App.MATH_LESSONS.length + App.MATH_SHELF.length === 29 && App.MATH_SHELF.every(function (L) { return App.MATH_LESSONS.indexOf(L) === -1; }) && $$("#view .math-archive-item").length === 10 && /보관함/.test($("#view .math-day-pill").textContent) && /수열의 수렴과 발산/.test($("#view .math-title").textContent) && !$("#view .math-warn") && $("#subnav a.active").getAttribute("data-page") === "personal-math" && /보관함/.test($("#pageHead .bud-tab.on").textContent));
    $$("#view .math-archive-item").filter(function (a) { return a.getAttribute("data-key") === "m08"; })[0].click(); await sleep(40);
    ok("math shelf open item", /등비급수의 합/.test($("#view .math-title").textContent) && !$("#view .math-next"));
    /* Necessary › PDF 나누기: 쪽 범위 계산 + (도구가 불러와지면) 5쪽 PDF를 2쪽씩 나누기 */
    var T = App.pdfTools;
    ok("pdf plan by pages", JSON.stringify(T.planRanges("pages", "20", 45, 1)) === "[[1,20],[21,40],[41,45]]");
    ok("pdf plan by size", T.planRanges("size", "10", 100, 100 * 1048576).length === 10);
    ok("pdf plan ranges", JSON.stringify(T.parseRanges("1-6, 7-40,41", 50)) === "[[1,6],[7,40],[41,41]]" && typeof T.parseRanges("3-60", 50) === "string" && typeof T.parseRanges("abc", 50) === "string");
    await go("necessary-pdf"); await sleep(80);
    ok("pdf page", $("#sections a.active") && $("#sections a.active").getAttribute("data-section") === "necessary" && !!$("#view .pdfs-drop") && $("#view .pdfs-opts").hidden && $("#view .pdfs-result").hidden);
    var libsOk = false; try { await Promise.race([T.load(), sleep(8000).then(function () { throw new Error("timeout"); })]); libsOk = true; } catch (e) { libsOk = false; }
    ok("pdf libs load (cdnjs)", libsOk);
    if (libsOk) {
      var src = await PDFLib.PDFDocument.create();
      for (var pg = 0; pg < 5; pg++) { src.addPage([200, 200]); }
      var srcBytes = await src.save();
      var pdt = new DataTransfer(); pdt.items.add(new File([srcBytes], "교재.pdf", { type: "application/pdf" }));
      var pin = $("#view .pdfs-input"); pin.files = pdt.files; change(pin);
      for (var pw = 0; pw < 40 && $("#view .pdfs-opts").hidden; pw++) { await sleep(50); }
      ok("pdf loaded", !$("#view .pdfs-opts").hidden && /전체 5쪽/.test($("#view .pdfs-info").textContent), $("#view .pdfs-info").textContent);
      setVal($("#view .pdfs-val"), "2"); await sleep(20);
      ok("pdf plan text", /3개 파일/.test($("#view .pdfs-plan").textContent));
      $("#view .pdfs-go").click();
      for (pw = 0; pw < 60 && $("#view .pdfs-result").hidden; pw++) { await sleep(50); }
      var items = $$("#view .pdfs-item");
      ok("pdf split result", items.length === 3 && /교재_01_p1-2\.pdf/.test(items[0].textContent) && /교재_03_p5-5\.pdf/.test(items[2].textContent) && /1쪽/.test(items[2].textContent), items.map(function (x) { return x.textContent; }).join(" | "));
      $$("#view .pdfs-mode").filter(function (b) { return b.getAttribute("data-mode") === "ranges"; })[0].click(); await sleep(20);
      setVal($("#view .pdfs-val"), "1-9"); await sleep(20);
      ok("pdf bad range warns", /벗어나요/.test($("#view .pdfs-plan").textContent) && $("#view .pdfs-go").disabled);
      var bad = new DataTransfer(); bad.items.add(new File([new Uint8Array([1, 2, 3])], "책.ebsi", { type: "" }));
      pin.files = bad.files; change(pin); await sleep(40);
      ok("pdf rejects non-pdf", /PDF 파일만/.test($("#view .pdfs-status").textContent));
    }
    /* 박사 › 선행 논문 분석 */
    var L = App.lit;
    var pr = { authors: ["Forrest, S.", "Eatough, V.", "Shevlin, M."], year: "2005", title: "Measuring adult indirect aggression", journal: "Aggressive Behavior", volume: "31", issue: "1", pages: "84-97" };
    ok("lit apa in-text", L.apaInText(pr, 4) === "(Forrest et al., 2005, p. 87)", L.apaInText(pr, 4));
    ok("lit apa two + no page", L.apaInText({ authors: ["Kim, J.", "Lee, S."], year: 2023 }, null) === "(Kim & Lee, 2023)");
    ok("lit apa korean", L.apaInText({ authors: ["김선영", "이철수", "박민"], year: 2020 }, 3) === "(김선영 외, 2020, p. 3)");
    ok("lit apa offset", L.apaInText(Object.assign({}, pr, { offset: "0" }), 4) === "(Forrest et al., 2005, p. 4)");
    ok("lit apa ref", L.apaRef(pr) === "Forrest, S., Eatough, V., & Shevlin, M. (2005). Measuring adult indirect aggression. Aggressive Behavior, 31(1), 84–97.", L.apaRef(pr));
    var gs = L.parseApa("Forrest, S., Eatough, V., & Shevlin, M. (2005). Measuring adult indirect aggression: The development and psychometric assessment of the indirect aggression scales. Aggressive Behavior: Official Journal of the International Society for Research on Aggression, 31(1), 84-97.");
    ok("lit parse apa scholar", gs && gs.authors.join("|") === "Forrest, S.|Eatough, V.|Shevlin, M." && gs.year === "2005" && /^Measuring adult indirect aggression: The development/.test(gs.title) && !/\.$/.test(gs.title) && /^Aggressive Behavior: Official Journal/.test(gs.journal) && gs.volume === "31" && gs.issue === "1" && gs.pages === "84-97", JSON.stringify(gs));
    var gk = L.parseApa("김선영, & 이철수. (2020). 청소년의 관계적 공격성: 척도 타당화. 한국심리학회지: 법, 11(2), 101–125.");
    ok("lit parse apa korean", gk && gk.authors.join("|") === "김선영|이철수" && gk.year === "2020" && gk.title === "청소년의 관계적 공격성: 척도 타당화" && gk.journal === "한국심리학회지: 법" && gk.pages === "101-125", JSON.stringify(gk));
    var gq = L.parseApa("Archer, J., & Coyne, S. M. (2005). An integrated review of indirect, relational, and social aggression? Personality and Social Psychology Review, 9(3), 212-230. https://doi.org/10.1207/s15327957pspr0903_2");
    ok("lit parse apa question + doi", gq && gq.authors.join("|") === "Archer, J.|Coyne, S. M." && /aggression\?$/.test(gq.title) && gq.journal === "Personality and Social Psychology Review" && gq.doi === "10.1207/s15327957pspr0903_2", JSON.stringify(gq));
    ok("lit parse apa bad", L.parseApa("그냥 메모") === null);
    ok("lit tidy english", L.tidy("Indirect aggres-\nsion is a \uFB01ne con-\n cept .") === "Indirect aggression is a fine concept." && L.tidy("I n d i r e c t aggression ( IAS )") === "Indirect aggression (IAS)", L.tidy("Indirect aggres-\nsion is a \uFB01ne con-\n cept ."));
    var ptr = [{ page: 1, en: "Wing et al. [1] made the scale. Second sentence about indirect aggres- sion here.", ko: "Wing 등[1]이 척도를 만들었다. 둘째 문장은 간접 공격에 관한 것이다." }, { page: 2, en: "One. Two. Three.", ko: "하나와 둘." }];
    var pp1 = L.pairFor(ptr, { text: "Second sentence about indirect\naggression", page: 1 }, "en");
    var pp2 = L.pairFor(ptr, { text: "둘째 문장은 간접 공격에", page: 1 }, "ko", 0);
    var pp3 = L.pairFor(ptr, { text: "Three.", page: 2 }, "en");
    ok("lit pair sentence", pp1 && pp1.aligned && pp1.text === "둘째 문장은 간접 공격에 관한 것이다." && pp2 && pp2.aligned && /^Second sentence/.test(pp2.text) && pp3 && !pp3.aligned && pp3.text === "하나와 둘." && L.sentences(ptr[0].en).length === 2, JSON.stringify([pp1, pp2, pp3]));
    var mdiv = document.createElement("div"); mdiv.innerHTML = "<span>Hello world. Indirect ag</span><span>gression is common.</span>";
    var mn = L.markText(mdiv, [L.keyOf("indirect aggression")]);
    ok("lit mark text", mn === 2 && Array.prototype.map.call(mdiv.querySelectorAll("mark.lit-mark"), function (m) { return m.textContent; }).join("|") === "Indirect ag|gression" && mdiv.textContent === "Hello world. Indirect aggression is common." && L.markText(mdiv, []) === 0 && !mdiv.querySelector("mark"), mdiv.innerHTML);
    ok("lit tidy korean", L.tidy("측정 도구\n를 사용했다 .") === "측정 도구를 사용했다." && L.tidy("간 접 공 격 척도의 타당화\n연구") === "간접공격 척도의 타당화 연구" && L.tidy("그 후 이 연구는\n성인을 대상으로 하였다") === "그 후 이 연구는 성인을 대상으로 하였다", L.tidy("측정 도구\n를 사용했다 ."));
    await go("lit-ias"); await sleep(120);
    ok("lit page empty", !!$("#view .lit-drop") && !$("#view .lit-select") && !!$("#view .lit-plist .empty-state") && $("#view .page-tabs .lit-open-hand").textContent === "PDF 열기" && !!$("#view .lit-sum-card .lit-json-input") && $$("#view .card").map(function (x) { return (x.querySelector(".tab-label") || {}).textContent; }).join("|") === "PDF|Highlights|Summary|Papers" && $$("#view .page-tab").map(function (a) { return a.textContent; }).join("|") === "한국 논문 분석|해외 논문 분석|모은 문장" && /요약이 보여요|요약이 없어요/.test($("#view .lit-sum-pane").textContent));
    ok("lit menu label", $$("#subnav .sub-item").filter(function (a) { return /^lit-(ias|diss)$/.test(a.getAttribute("data-page")); }).map(function (a) { return a.textContent; }).join("|") === "IAS 척도 타당화|비선형 공격성 임계점" && /선행 논문 분석/.test($("#subnav .sub-row").textContent));
    var litIn = { project: "ias", paper: Object.assign({}, pr, { file: "Forrest2005.pdf", lang: "en" }), summary: { fit: ["3요인 구조 근거"], intro: "서론 요약", method: "방법 요약", meaning: "의의 요약", limits: "한계 요약" }, translation: [{ page: 1, en: "Items were grouped.", ko: "문항은 묶였다." }, { page: 2, en: "Second.", ko: "둘째." }] };
    await L.importJson("ias", litIn); await sleep(150);
    await L.importJson("ias", litIn); await sleep(150);
    var litPapers = (window.__MOCK_STORE["research/lit_ias"] || {}).papers || [];
    ok("lit import once", litPapers.length === 1 && litPapers[0].title === pr.title, JSON.stringify(litPapers));
    /* 한국 / 해외 논문 분석 each list only their own papers; the tests move this paper between them */
    var setLitLang = async function (l) { var ps0 = ((window.__MOCK_STORE["research/lit_ias"] || {}).papers || []).map(function (x) { return Object.assign({}, x, { lang: l }); }); await App.setDoc(L.refs("ias").list, { papers: ps0 }); await sleep(150); };
    ok("lit 한국 tab hides foreign paper", $$("#view .lit-prow").length === 0 && /아직 한국 논문이 없어요/.test($("#view .lit-plist").textContent) && L.sideOf({ lang: "en" }) === "en" && L.sideOf({ title: "간접공격 척도" }) === "ko" && L.sideOf({ title: "Indirect aggression" }) === "en", $("#view .lit-plist").textContent);
    await setLitLang("ko");
    ok("lit summary shown", $$("#view .lit-prow").length === 1 && $("#view .lit-prow-cite").textContent === "Forrest et al., 2005" && /Measuring/.test($("#view .lit-prow-title").textContent) && $("#view .lit-prow").classList.contains("active") && $("#view .lit-fit") && $("#view .lit-fit").textContent === "3요인 구조 근거" && /서론 요약/.test($("#view .lit-sum-pane").textContent) && /한계 요약/.test($("#view .lit-sum-pane").textContent), $("#view .lit-plist").textContent + " / " + $("#view .lit-sum-pane").textContent);
    /* 파일 이름을 "연도_첫저자성_제목.pdf"로 바꿔도 같은 논문 */
    var fx = { year: "2014", authors: ["Toland, M. D."], title: "Practical guide to conducting an item response theory analysis" };
    var fk = { year: "2019", authors: ["김연구", "이공동"], title: "가면 현상 척도의 타당화 연구" };
    ok("lit renamed file fits its paper", L.fitsName("2014_Toland_Practical guide to conducting an item response theory analysis.pdf", fx) && L.fitsName("2014_Toland_Practical guide to conduc.pdf", fx) && L.fitsName("2014 Toland - Practical guide.pdf", fx) && !L.fitsName("2015_Toland_Practical guide.pdf", fx) && !L.fitsName("2014_Smith_Practical guide.pdf", fx) && !L.fitsName("2014_Toland_Other paper.pdf", fx) && !L.fitsName("Toland2014.pdf", fx) && L.fitsName("2019_김_가면 현상 척도의 타당화 연구.pdf", fk) && L.fitsName("2019_김연구_가면 현상 척도.pdf", fk) && !L.fitsName("2019_박_가면 현상 척도.pdf", fk));
    /* a fake 선행연구 folder: the renamed PDF sits in a sub-folder (서론 참고문헌) */
    function fakeDir(entries) { return { kind: "directory", values: function () { var i = 0; return { next: function () { return Promise.resolve(i < entries.length ? { done: false, value: entries[i++] } : { done: true }); } }; }, getFileHandle: function () { return Promise.reject(new Error("none")); } }; }
    var fHit = await L.findRenamed(fakeDir([{ kind: "file", name: "notes.txt" }, fakeDir([{ kind: "file", name: "2013_Other_Something.pdf" }, { kind: "file", name: "2014_Toland_Practical guide to conducting an item response theory analysis.pdf" }])]), fx, 2);
    var fMiss = await L.findRenamed(fakeDir([{ kind: "file", name: "2014_Smith_Practical guide.pdf" }]), fx, 2);
    ok("lit finds the renamed PDF in a sub-folder", !!fHit && /^2014_Toland/.test(fHit.name) && fMiss === null, fHit && fHit.name);
    var rnList = window.__MOCK_STORE["research/lit_ias"].papers, rnOld = rnList[0].file;
    await App.setDoc(L.refs("ias").list, { papers: rnList.map(function (x, k) { return k ? x : Object.assign({}, x, { file: x.year + "_" + (x.authors[0] || "").split(",")[0] + "_" + x.title + ".pdf" }); }) }); await sleep(60);
    var rnNew = window.__MOCK_STORE["research/lit_ias"].papers[0].file;
    await L.importJson("ias", Object.assign({}, litIn, { paper: Object.assign({}, litIn.paper, { file: rnOld, lang: "ko" }) }), { keepCur: true }); await sleep(120);
    ok("lit JSON keeps the renamed file", window.__MOCK_STORE["research/lit_ias"].papers.length === rnList.length && window.__MOCK_STORE["research/lit_ias"].papers[0].file === rnNew && rnNew !== rnOld, rnOld + " → " + window.__MOCK_STORE["research/lit_ias"].papers[0].file);
    await App.setDoc(L.refs("ias").list, { papers: window.__MOCK_STORE["research/lit_ias"].papers.map(function (x, k) { return k ? x : Object.assign({}, x, { file: rnOld }); }) }); await sleep(60);
    var jPaper = window.__MOCK_STORE["research/lit_ias"].papers[0], jD = new Date(jPaper.jsonAt || "");
    ok("lit JSON day kept + shown", !!jPaper.jsonAt && !isNaN(jD) && $("#view .lit-prow-day").textContent === (jD.getMonth() + 1) + "." + jD.getDate() && /JSON을 처음 불러온 날/.test($("#view .lit-prow-day").title), $("#view .lit-prow").textContent);
    var litId = litPapers[0] && litPapers[0].id;
    await L.addHighlight("ias", { paperId: litId, text: "Items were\n grouped into three sub-\nscales", page: 4, section: "방법" });
    await sleep(120);
    ok("lit side panel", $$("#view .lit-side-pane .lit-hl-item").length === 1 && $("#view .lit-side-pane .lit-hl-cite").textContent === "p. 87" && $$("#view .lit-side-chips .chip").map(function (b) { return b.textContent; }).join("|") === "전체1|서론0|방법1|논의0|기타0" && /문장 1/.test($("#view .lit-prow-n").textContent), $("#view .lit-side-pane").textContent);
    ok("lit head info", !$("#view .lit-head").hidden && $("#view .lit-head-title").textContent === "Measuring adult indirect aggression" && $("#view .lit-head-au").textContent === "Forrest, S., Eatough, V., & Shevlin, M." && $("#view .lit-head-year").textContent === " (2005)" && /Aggressive Behavior, 31\(1\), 84–97/.test($("#view .lit-head-src").textContent), $("#view .lit-head").textContent);
    var fsBefore = $("#view .lit-fs-val").textContent;
    $("#view .lit-fs-up").click(); $("#view .lit-fs-up").click(); await sleep(30);
    ok("lit font size", fsBefore === "100%" && $("#view .lit-fs-val").textContent === "120%" && Math.abs(Number(getComputedStyle($("#view .lit-side-in")).zoom) - 1.08) < 0.001 && localStorage.getItem("hds_lit_fs") === "1.2", $("#view .lit-fs-val").textContent + " " + getComputedStyle($("#view .lit-side-in")).zoom);
    $("#view .lit-fs-down").click(); $("#view .lit-fs-down").click(); await sleep(30);
    $("#view .lit-info-btn").click(); await sleep(40);
    ok("lit info side choice", !!$("#view .lit-lang-sel") && $("#view .lit-lang-sel").value === "ko" && $$("#view .lit-lang-sel option").map(function (o) { return o.textContent; }).join("|") === "한국 논문|해외 논문");
    ok("lit info title on top", !!$("#view .lit-info-top input") && /Measuring/.test($("#view .lit-info-top input").value) && !$("#view .lit-info-more input[value*=Measuring]") && !$("#view .lit-info-top").closest("details"), ($("#view .lit-info-top input") || {}).value);
    var apaIn = $("#view .lit-apa-in");
    apaIn.value = "Forrest, S., Eatough, V., & Shevlin, M. (2005). Measuring adult indirect aggression: The development and psychometric assessment of the indirect aggression scales. Aggressive Behavior, 31(1), 84-97.";
    apaIn.dispatchEvent(new Event("input", { bubbles: true })); await sleep(30);
    ok("lit apa paste fills", /읽었어요 · 저자 3명 · 쪽 84-97/.test($("#view .lit-apa-msg").textContent) && /psychometric assessment/.test($("#view .lit-info-prev").textContent), $("#view .lit-apa-msg").textContent);
    $("#view .lit-info-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(120);
    ok("lit apa paste saved", /psychometric assessment of the indirect aggression scales$/.test(((window.__MOCK_STORE["research/lit_ias"] || {}).papers || [])[0].title) && $("#view .lit-info").hidden, JSON.stringify((window.__MOCK_STORE["research/lit_ias"] || {}).papers));
    await setLitLang("en");
    await go("lit-ias-tr"); await sleep(150);
    ok("lit translation", $$("#view .lit-tr-row").length === 2 && $$("#view .lit-tr-page").length === 2 && /문항은 묶였다/.test($("#view .lit-tr").textContent) && !!$("#view .lit-tr-split .lit-pdf-pane") && !!$("#view .page-tabs .lit-open-hand"));
    var trFullB = $("#view .lit-tr-full-btn"); trFullB.click(); await sleep(60);
    ok("lit translation full", $("#view .lit-tr-split").classList.contains("lit-full-tr") && $("#view .lit-tr-split").classList.contains("lit-full") && document.body.classList.contains("lit-full-open") && trFullB.getAttribute("aria-pressed") === "true");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); await sleep(60);
    ok("lit translation full closes", !$("#view .lit-tr-split").classList.contains("lit-full") && !document.body.classList.contains("lit-full-open") && trFullB.textContent === "⛶ 크게 보기");
    $$("#view .lit-modes .chip")[0].click(); await sleep(30);
    ok("lit translation ko-only", $("#view .lit-tr").classList.contains("ko-only") && $$("#view .lit-modes .chip")[0].textContent === "번역만");
    $$("#view .lit-modes .chip")[1].click(); await sleep(30);
    ok("lit translation word menu above the translation", !!$("#view .lit-tr-card .lit-tr-tools .lit-word-menu") && !$("#view .lit-bar .lit-word-menu"));
    if (libsOk) {
      var trSave = async function (which) {
        var got = null, name = "", mkUrl = URL.createObjectURL, aClick = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = function (b) { got = b; return mkUrl.call(URL, b); }; HTMLAnchorElement.prototype.click = function () { name = this.download; };
        $("#view .lit-word-menu > .tool-btn").click(); $("#view .lit-word-menu [data-word='" + which + "']").click();
        for (var tw1 = 0; tw1 < 60 && !name; tw1++) { await sleep(50); }
        await sleep(60); URL.createObjectURL = mkUrl; HTMLAnchorElement.prototype.click = aClick;
        return { name: name, xml: got ? await (await JSZip.loadAsync(got)).file("word/document.xml").async("string") : "" };
      };
      var trKo = await trSave("ko"), trBoth = await trSave("both");
      ok("lit translation word ko only", /문항은 묶였다/.test(trKo.xml) && !/Items were grou/.test(trKo.xml) && /_한국어\.docx$/.test(trKo.name) && $("#view .lit-word-menu .lit-drop-box").hidden, trKo.name);
      ok("lit translation word both", /문항은 묶였다/.test(trBoth.xml) && /Items were grou/.test(trBoth.xml) && !/한국어/.test(trBoth.name), trBoth.name);
    }
    ok("lit translation with original", !$("#view .lit-tr").classList.contains("ko-only") && /Items were grouped/.test($("#view .lit-tr").textContent));
    var trCards = $$("#view > .card, #view .card").filter(function (c0) { return !c0.closest(".lit-split"); });
    ok("lit translation papers + highlights at bottom", !!$("#view .lit-bar .lit-plist") && $$("#view .lit-bar .lit-prow").length === 1 && !$("#view .lit-select") && trCards.length >= 2 && trCards[trCards.length - 1].classList.contains("lit-tr-hl") && trCards[trCards.length - 2].classList.contains("lit-bar") && $$("#view .lit-tr-hl .lit-side-pane .lit-hl-item").length >= 1, trCards.map(function (c0) { return c0.className; }).join(" / "));
    var fakeDir = function (name, kids) { return { kind: "directory", name: name, getFileHandle: function (n) { var k = kids.filter(function (x) { return x.kind === "file" && x.name === n; })[0]; return k ? Promise.resolve(k) : Promise.reject(new Error("NotFound")); }, values: function () { var i = 0; return { next: function () { return Promise.resolve(i < kids.length ? { done: false, value: kids[i++] } : { done: true }); } }; } }; };
    var fdir = fakeDir("선행연구", [{ kind: "file", name: "a.pdf" }, fakeDir("2024", [fakeDir("IAS", [{ kind: "file", name: "Forrest2005.pdf" }])])]);
    var fhit = await L.findInDir(fdir, "Forrest2005.pdf", 2), fmiss = await L.findInDir(fdir, "none.pdf", 2);
    ok("lit folder finds pdf in sub-folders", !!fhit && fhit.name === "Forrest2005.pdf" && fmiss === null);
    await go("lit-ias-hl"); await sleep(150);
    ok("lit highlights", $$("#view .lit-hl-item").length === 1 && $("#view .lit-hl-text").textContent === "“Items were grouped into three subscales” p. 87" && $("#view .lit-hl-cite").textContent === "p. 87" && /Aggressive Behavior/.test($("#view .lit-refs").textContent), $("#view .lit-hl-list").textContent);
    var hlActs = $("#view .lit-ex"), exN = function (k) { return $("#view .lit-word-" + k + " .lit-ex-n").textContent; };
    ok("lit highlights one card per paper, buttons on top", $$("#view .lit-hl-paper").length === 1 && $("#view .lit-hl-pcite").textContent === "Forrest et al., 2005" && /Measuring/.test($("#view .lit-hl-ptitle").textContent) && !!hlActs && /새 문장만 저장/.test(hlActs.textContent) && /JSON 내보내기/.test(hlActs.textContent) && !!(hlActs.compareDocumentPosition($("#view .lit-hl-list")) & Node.DOCUMENT_POSITION_FOLLOWING), $("#view .lit-hl-list").textContent);
    ok("lit chips", $$("#view .lit-chips .chip").map(function (b) { return b.textContent; }).join("|") === "전체1|서론0|방법1|논의0|기타0", $$("#view .lit-chips .chip").map(function (b) { return b.textContent; }).join("|"));
    $$("#view .lit-chips .chip")[1].click(); await sleep(30);
    ok("lit filter", $$("#view .lit-hl-item").length === 0 && !!$("#view .lit-hl-list .empty-state"));
    $$("#view .lit-chips .chip")[0].click(); await sleep(30);
    var pTick = async function (sel) { $("#view .lit-pick-papers " + sel).click(); await sleep(40); };
    ok("lit hl starts on paper list", !$("#view .lit-ps").hidden && $("#view .lit-hlp-lines").hidden && $$("#view .lit-pick-row").length === 1 && $("#view .lit-hl-pside").textContent === "해외" && /모은 문장 1개/.test($("#view .lit-saved-msg").textContent), $("#view .lit-saved-msg").textContent);
    var hId = window.__MOCK_STORE["research/lit_ias_hl"].items[0].paperId, hlOne = JSON.parse(JSON.stringify(window.__MOCK_STORE["research/lit_ias_hl"].items)), ppOne = JSON.parse(JSON.stringify(window.__MOCK_STORE["research/lit_ias"].papers));
    await App.setDoc(L.refs("ias").list, { papers: ppOne.concat([{ id: "pk1", title: "Pick one", authors: ["Aa, B."], year: "2001", lang: "en" }, { id: "pk2", title: "고르기 둘", authors: ["김고름"], year: "2002", lang: "ko" }]) });
    await App.setDoc(L.refs("ias").hl, { items: hlOne.concat([{ id: "pa", paperId: "pk1", text: "Line A", page: 1, section: "서론", createdAt: "2026-11-05T03:00:00Z" }, { id: "pb", paperId: "pk2", text: "문장 B", page: 1, section: "서론", createdAt: "2026-11-06T03:00:00Z" }]) }); await sleep(80);
    await pTick("[data-paper='pk1'] input"); var nP1 = $$("#view .lit-hl-item").length;
    await pTick("[data-paper='pk2'] input"); var nP2 = $$("#view .lit-hl-item").length;
    ok("lit hl pick several papers", nP1 === 1 && nP2 === 2 && $("#view .lit-ps-n").textContent === "2편 선택" && $("#view .lit-ps-see").textContent === "문장 2개 보기" && /고른 문장 저장/.test($("#view .lit-word-all").textContent) && exN("all") === "2", nP1 + " / " + nP2 + " " + $("#view .lit-ps-foot").textContent);
    await pTick("[data-side='ko']"); var nKo = $$("#view .lit-pick-row").length, tKo = $("#view .lit-pick-row").textContent;
    await pTick("[data-side='en']"); await pTick(".lit-ps-all");
    ok("lit hl side and pick all", nKo === 1 && /고르기 둘김고름 · 2002서론방법론논의1/.test(tKo) && $$("#view .lit-hl-item").length === 3 && $("#view .lit-pick-papers [data-paper='" + hId + "'] input").checked, tKo);
    await pTick("[data-side='']"); setVal($("#view .lit-ps-q"), "2002"); await sleep(30);
    ok("lit hl find paper", $$("#view .lit-pick-row").length === 1 && $("#view .lit-pick-row").getAttribute("data-paper") === "pk2");
    setVal($("#view .lit-ps-q"), ""); await pTick(".lit-ps-clr");
    /* 논문 분류: mark a paper 서론 · 방법론 · 논의 on its row, then the row of 분류 filters the papers */
    $("#view .lit-pick-row[data-paper='pk1'] .lit-use[data-use='서론']").click(); await sleep(60);
    $("#view .lit-pick-row[data-paper='pk2'] .lit-use[data-use='방법']").click(); await sleep(60);
    var usePk = (window.__MOCK_STORE["research/lit_ias"].papers || []).filter(function (x) { return x.use && x.use.length; });
    ok("lit paper 분류 saved", usePk.length === 2 && usePk.some(function (x) { return x.id === "pk1" && x.use.join() === "서론"; }) && usePk.some(function (x) { return x.id === "pk2" && x.use.join() === "방법"; }) && !$("#view .lit-pick-row[data-paper='pk1'] input").checked && $("#view .lit-pick-row[data-paper='pk1'] .lit-use.on").textContent === "서론" && $("#view .lit-pick-row[data-paper='pk2'] .lit-use.on").textContent === "방법론", JSON.stringify(usePk));
    await pTick("[data-sec='서론']");
    ok("lit papers by 분류", $$("#view .lit-pick-row").length === 1 && $("#view .lit-pick-row").getAttribute("data-paper") === "pk1" && $("#view .lit-ps-see").textContent === "문장 1개 보기" && /1$/.test($("#view .lit-ps-sec[data-sec='서론']").textContent) && $("#view .lit-hlp").classList.contains("lit-fs"), $("#view .lit-ps-see").textContent + " / " + $$("#view .lit-pick-row").length);
    await pTick("[data-sec='none']");
    ok("lit papers not yet 분류", $$("#view .lit-pick-row").length === 1 && $("#view .lit-pick-row").getAttribute("data-paper") === hId);
    $("#view .lit-pick-row[data-paper='" + hId + "'] .lit-use[data-use='논의']").click(); await sleep(60);
    ok("lit 분류 moves paper out of 분류 안 함", $$("#view .lit-pick-row").length === 0 && $("#view .lit-ps-see").disabled);
    await pTick("[data-sec='']");
    ok("lit 분류 back to all", $$("#view .lit-pick-row").length === 3 && $("#view .lit-ps-see").textContent === "문장 3개 보기");
    $("#view .lit-ps-see").click(); await sleep(40);
    ok("lit hl opens sentences", $("#view .lit-ps").hidden && !$("#view .lit-hlp-lines").hidden && /문장 3개/.test($("#view .lit-hlp-backt").textContent));
    $("#view .lit-ex-btn").click(); await sleep(20);
    /* calendar */
    $("#view .lit-pick-days .lit-drop-btn").click(); await sleep(30);
    ok("lit cal opens, other panel closes", !$("#view .lit-pick-days .lit-drop-box").hidden && $("#view .lit-ex .lit-drop-box").hidden && $("#view .lit-word-day").disabled);
    for (var cm = 0; cm < 400 && !$("#view .lit-cal-day[data-day='2026-11-05']"); cm++) { $("#view .lit-cal-head [data-k='" + ($("#view .lit-cal-day").getAttribute("data-day") > "2026-11" ? "m-1" : "m1") + "']").click(); }
    ok("lit cal counts", $("#view .lit-cal-day[data-day='2026-11-05'] small").textContent === "1" && $("#view .lit-cal-day[data-day='2026-11-07']").disabled);
    $("#view .lit-cal-day[data-day='2026-11-05']").click(); await sleep(30);
    var nD1 = $$("#view .lit-hl-item").length, tD1 = $("#view .lit-hl-list").textContent;
    $("#view .lit-cal-day[data-day='2026-11-06']").click(); await sleep(30);
    ok("lit cal picks days", nD1 === 1 && /Line A/.test(tD1) && $$("#view .lit-hl-item").length === 2 && /2026-11-05 외 1일/.test($("#view .lit-pick-days .lit-drop-btn").textContent) && /저장 \(2\)/.test($("#view .lit-word-day").textContent) && !$("#view .lit-word-day").disabled, nD1 + tD1);
    if (libsOk) {
      var dayName = "", dayClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { dayName = this.download; };
      $("#view .lit-word-day").click(); for (var dw = 0; dw < 60 && !dayName; dw++) { await sleep(50); } await sleep(150);
      HTMLAnchorElement.prototype.click = dayClick;
      ok("lit cal saves picked days", dayName === "모은문장_IAS_2026-11-05~2026-11-06_모은날.docx" && window.__MOCK_STORE["research/lit_ias_hl"].items.filter(function (h) { return h.savedAt; }).map(function (h) { return h.id; }).join() === "pa,pb", dayName);
    }
    $("#view .lit-cal-foot [data-k='all']").click(); await sleep(30);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    ok("lit cal clears and closes", $$("#view .lit-hl-item").length === 3 && $("#view .lit-pick-days .lit-drop-box").hidden);
    await App.setDoc(L.refs("ias").list, { papers: ppOne }); await App.setDoc(L.refs("ias").hl, { items: hlOne }); await sleep(80);
    var hsel = $("#view .lit-hl-sec"); hsel.value = "논의"; change(hsel); await sleep(80);
    ok("lit change section", ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || [])[0].section === "논의");
    /* ✎ fix a collected sentence by hand */
    $("#view .lit-hl-editbtn").click(); await sleep(40);
    var edT = $("#view .lit-hl-edit-text");
    ok("lit edit opens", !!edT && edT.value === "Items were grouped into three subscales" && document.activeElement === edT, edT && edT.value);
    edT.value = "Items were grouped into three sub-scales (edited)"; edT.dispatchEvent(new Event("input", { bubbles: true }));
    $("#view .lit-hl-edit-save").click(); await sleep(150);
    var edH = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || [])[0] || {};
    ok("lit edit saved", edH.text === "Items were grouped into three sub-scales (edited)" && edH.raw === "Items were grouped into three subscales" && !$("#view .lit-hl-edit-text") && /\(edited\)/.test($("#view .lit-hl-text").textContent), JSON.stringify(edH));
    $("#view .lit-hl-text").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); await sleep(40);
    ok("lit edit by double-click", !!$("#view .lit-hl-edit-text"));
    $("#view .lit-hl-edit-text").value = "버릴 글"; $("#view .lit-hl-edit-text").dispatchEvent(new Event("input", { bubbles: true }));
    $("#view .lit-hl-edit-text").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(40);
    ok("lit edit cancel", !$("#view .lit-hl-edit-text") && /\(edited\)/.test($("#view .lit-hl-text").textContent) && ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || [])[0].text === edH.text);
    /* Word: 새 문장만 / 전체, duplicates merged without losing words */
    var md = L.mergeDup([
      { id: "a", paperId: "x", section: "서론", page: 2, text: "scores were low, r = -.45, in both groups.", memo: "메모1" },
      { id: "b", paperId: "x", section: "논의", page: 5, text: "scores were low, r = -.45", memo: "메모2" },
      { id: "c", paperId: "x", section: "서론", page: 2, text: "scores were low, r = .45, in both groups." },
      { id: "d", paperId: "y", section: "서론", page: 2, text: "scores were low, r = -.45, in both groups." },
      { id: "e", paperId: "x", section: "서론", page: 2, text: "scores were low", ko: "점수가 낮았다" }]);
    var ws = { n: { "변별도는": 1, "문항변별도": 1 }, next: { "변별": { "도는": 1 }, "문항": { "변별도": 1, "난이도": 1 } }, prev: { "도는": { "변별": 1 }, "변별도": { "문항": 1, "높은": 1 } } };
    ok("lit word spacing", L.wordClean("). 문항 변별 도는 .5이고 확률이.35이다", ws) === "문항 변별도는 .5이고 확률이 .35이다" && L.wordClean("문항 변별도 기준", ws) === "문항 변별도 기준" && L.wordClean("응답 범주를", { n: { "응답범주를": 1 }, next: {}, prev: {} }) === "응답 범주를" && L.wordClean("된다면 이 문항", { n: { "된다면": 1 }, next: {}, prev: {} }) === "된다면 이 문항" && L.wordClean("(성태제, 2019)", ws) === "(성태제, 2019)" && L.tidy("확률이 .5 이다") === "확률이 .5 이다", L.wordClean("). 문항 변별 도는 .5이고 확률이.35이다", ws));
    var fn1 = L.fileName({ title: "김승주_2024_한글 단어 읽기" }), fn2 = L.fileName({ title: "Grit-S 비교문화연구" });
    ok("lit file name title", fn1.title === "한글 단어 읽기" && fn1.from === "김승주 · 2024" && fn2.title === "Grit-S 비교문화연구" && fn2.from === "", JSON.stringify([fn1, fn2]));
    ok("lit merge duplicates safely", md.map(function (h) { return h.id; }).join("") === "acde" && md[0].pages.join() === "2,5" && md[0].alsoIn.join() === "논의" && md[0].memo === "메모1 / 메모2", JSON.stringify(md));
    if (libsOk) {
      var hlKeep = JSON.parse(JSON.stringify(window.__MOCK_STORE["research/lit_ias_hl"].items)), realUrl = URL.createObjectURL, gotBlob = null;
      URL.createObjectURL = function (b) { gotBlob = b; return realUrl.call(URL, b); };
      var wordClick = async function (sel) { gotBlob = null; $(sel).click(); for (var ww = 0; ww < 60 && !gotBlob; ww++) { await sleep(50); } await sleep(150); if (!gotBlob) { return ""; } var zz = await JSZip.loadAsync(gotBlob); wordClick.zip = zz; return zz.file("word/document.xml").async("string"); };
      ok("lit word new count", exN("new") === "1" && !$("#view .lit-hl-new"), $("#view .lit-word-new").textContent);
      var x1 = await wordClick("#view .lit-word-new");
      ok("lit word saves and marks", /sub-scales/.test(x1) && !!window.__MOCK_STORE["research/lit_ias_hl"].items[0].savedAt && exN("new") === "0" && /^1개를 저장한 문장으로 표시했어요 · 되돌리기$/.test($("#view .lit-saved-msg").textContent) && !/PAGEREF/.test(x1), $("#view .lit-word-new").textContent);
      await App.setDoc(L.refs("ias").hl, { items: window.__MOCK_STORE["research/lit_ias_hl"].items.concat([{ id: "zz1", paperId: hlKeep[0].paperId, text: "Brand new line", orig: "", page: 2, section: "논의", memo: "", createdAt: "2026-12-23" }, { id: "zz2", paperId: "gone", text: "Lost paper line", orig: "", page: 1, section: "기타", memo: "", createdAt: "2026-12-23" }]) }); await sleep(120);
      ok("lit new tag", $$("#view .lit-hl-new").length === 2 && exN("new") === "2");
      var x2 = await wordClick("#view .lit-word-new");
      ok("lit word new only", /Brand new line/.test(x2) && !/sub-scales/.test(x2), x2.slice(0, 300));
      ok("lit word contents page", (x2.match(/PAGEREF lit\w+ \\# "00"/g) || []).length === 3 && /w:name="lit0"/.test(x2) && !!wordClick.zip.file("word/settings.xml") && !/leader/.test(x2));
      ok("lit word numbered like my notes", /<w:pStyle w:val="Title"\/>/.test(x2) && />1\. <\/w:t>.*?한눈에 보기/.test(x2) && /<w:tblStyle w:val="LitGrid"\/>/.test(x2) && />2\. <\/w:t>/.test(x2) && />2\.1 <\/w:t>/.test(x2) && /<w:pStyle w:val="ListBullet"\/>/.test(x2) && !!wordClick.zip.file("word/numbering.xml"));
      $("#view .lit-unsave").click(); await sleep(150);
      ok("lit word undo mark", exN("new") === "2" && !!window.__MOCK_STORE["research/lit_ias_hl"].items[0].savedAt, $("#view .lit-word-new").textContent);
      /* tick sentences by hand */
      var tick = async function (sel) { $(sel).click(); await sleep(30); }, lastName0 = "", pickClick = HTMLAnchorElement.prototype.click;
      ok("lit pick starts empty", $$("#view .lit-hl-pick").length === 3 && !$$("#view .lit-hl-pick:checked").length && exN("pick") === "0" && $("#view .lit-hl-pickclr").hidden);
      await tick("#view .lit-hl-item[data-id='zz1'] .lit-hl-pick");
      ok("lit pick one", exN("pick") === "1" && $("#view .lit-hl-pickpaper").indeterminate && $("#view .lit-hl-pickall input").indeterminate, $("#view .lit-word-pick").textContent);
      $("#view .lit-chips [data-sec='기타']").click(); await sleep(40);
      ok("lit pick kept behind filter", $$("#view .lit-hl-pick").length === 1 && /1개 체크함 \(지금 안 보이는 1개 포함\)/.test($("#view .lit-hl-pickn").textContent), $("#view .lit-hl-pickn").textContent);
      HTMLAnchorElement.prototype.click = function () { lastName0 = this.download; };
      var xp = await wordClick("#view .lit-word-pick"); HTMLAnchorElement.prototype.click = pickClick;
      ok("lit pick word", /Brand new line/.test(xp) && !/sub-scales|Lost paper/.test(xp) && /_체크한문장_/.test(lastName0) && window.__MOCK_STORE["research/lit_ias_hl"].items.filter(function (h) { return h.savedAt; }).length === 2, lastName0);
      $("#view .lit-unsave").click(); await sleep(150);
      $("#view .lit-chips [data-sec='']").click(); await sleep(40);
      await tick("#view .lit-hl-pickpaper"); var nPick = $$("#view .lit-hl-pick:checked").length;
      await tick("#view .lit-hl-pickall input");
      ok("lit pick paper and all", nPick === 2 && $$("#view .lit-hl-pick:checked").length === 3 && $("#view .lit-hl-pickpaper").checked, nPick);
      await tick("#view .lit-hl-pickclr");
      ok("lit pick clear", !$$("#view .lit-hl-pick:checked").length && exN("pick") === "0");
      var x3 = await wordClick("#view .lit-word-all");
      ok("lit word all", /Brand new line/.test(x3) && /sub-scales/.test(x3) && exN("new") === "0");
      /* 저장 표시 되돌리기: all saved ones become new again, no sentence is lost */
      $("#view .lit-unsave-all").click(); await sleep(150);
      ok("lit unsave from menu", exN("new") === "3" && $("#view .lit-unsave-all").disabled && window.__MOCK_STORE["research/lit_ias_hl"].items.length === 3 && !window.__MOCK_STORE["research/lit_ias_hl"].items.some(function (h) { return h.savedAt || h.savedPrev; }) && !$("#view .lit-unsave"));
      setVal($("#view .lit-hlp-lines .lit-q"), "Brand"); await sleep(40); $("#view .lit-hlp-backbtn").click(); await sleep(40);
      ok("lit back to papers clears sentence filters", !$("#view .lit-ps").hidden && $("#view .lit-ps-see").textContent === "문장 3개 보기", $("#view .lit-ps-see").textContent);
      /* 한국어만: translation instead of the English; a Korean sentence as it is; no translation yet → kept in English */
      var koAll = window.__MOCK_STORE["research/lit_ias_hl"].items, koBase = { paperId: hlKeep[0].paperId, section: "방법", memo: "", createdAt: "2026-12-23" };
      await App.setDoc(L.refs("ias").hl, { items: [Object.assign({ id: "k1", page: 1, text: "English one", ko: "한국어 하나" }, koBase), Object.assign({ id: "k2", page: 2, text: "한국어 둘", orig: "English two" }, koBase), Object.assign({ id: "k3", page: 3, text: "English three" }, koBase)] }); await sleep(120);
      var koSub = $("#view .lit-word-ko .lit-ex-s").textContent, koName = "", koClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { koName = this.download; };
      var xk = await wordClick("#view .lit-word-ko");
      ok("lit word ko only", /한국어 하나/.test(xk) && /한국어 둘/.test(xk) && !/English one|English two|원문: |번역: /.test(xk) && /\[번역 없음\] English three/.test(xk) && /번역 없는 1개/.test(koSub) && /_전체_한국어_/.test(koName), koName + koSub);
      $("#view .lit-hl-item[data-id='k1'] .lit-hl-pick").click(); await sleep(30);
      xk = await wordClick("#view .lit-word-ko"); HTMLAnchorElement.prototype.click = koClick;
      ok("lit word ko only ticked", /한국어 하나/.test(xk) && !/한국어 둘|English/.test(xk) && /_체크한문장_한국어_/.test(koName), koName);
      $("#view .lit-hl-pickclr").click(); await App.setDoc(L.refs("ias").hl, { items: koAll }); await sleep(100);
      /* memos: the same one in a row once, a short one in front, a long one under; spacing slips; file names as titles */
      var mk = function (id, page, text, memo) { return { id: id, paperId: hlKeep[0].paperId, text: text, orig: "", page: page, section: "방법", memo: memo || "", createdAt: "2026-12-23" }; };
      await App.setDoc(L.refs("ias").hl, { items: [mk("m1", 1, "First under memo", "IRT 소개"), mk("m2", 2, "Second under memo", "IRT 소개"), mk("m3", 3, "Led by memo", "변별도 기준"), mk("m4", 4, "Long memo line", "이 문장은 방법 부분에서 표본 크기를 설명할 때 근거로 쓰면 좋겠다"), mk("m5", 5, "Plain line")] }); await sleep(120);
      var x4 = await wordClick("#view .lit-word-all");
      ok("lit word memos tidy", (x4.match(/IRT 소개/g) || []).length === 1 && (x4.match(/w:val="LitBullet2"/g) || []).length === 2 && />변별도 기준\. <.*?Led by memo/.test(x4) && />메모\. </.test(x4), x4.slice(1500, 3500));
      URL.createObjectURL = realUrl;
      await App.setDoc(L.refs("ias").hl, { items: hlKeep }); await sleep(100);
    }
    await go("lit-diss-hl"); await sleep(120);
    ok("lit diss separate", $$("#view .lit-hl-item").length === 0 && /아직 모은 문장이 없어요/.test($("#view .lit-hl-list").textContent));
    if (libsOk) {
      var dblob = await L.buildDocx([{ kind: "title", runs: "제목 & <test>" }, { kind: "ref", runs: L.apaRefRuns(pr) }, { kind: "quote", runs: "한 줄\n두 줄" }]);
      var dz = await JSZip.loadAsync(dblob);
      var dxml = await dz.file("word/document.xml").async("string");
      ok("lit docx", dblob.size > 500 && /Forrest, S\./.test(dxml) && /<w:i\/>/.test(dxml) && /제목 &amp; &lt;test&gt;/.test(dxml) && /<w:br\/>/.test(dxml) && !!dz.file("word/styles.xml") && /<w:pStyle w:val="LitRef"\/>/.test(dxml), dxml.slice(0, 200));
      var pjsOk = false; try { await Promise.race([L.loadPdfjs(), sleep(10000).then(function () { throw new Error("timeout"); })]); pjsOk = true; } catch (e) { pjsOk = false; }
      ok("lit pdf.js load (cdnjs)", pjsOk);
      if (pjsOk) {
        await setLitLang("ko");
        await go("lit-ias"); await sleep(150);
        var tdoc = await PDFLib.PDFDocument.create();
        var tfont = await tdoc.embedFont(PDFLib.StandardFonts.Helvetica);
        for (var tp = 0; tp < 3; tp++) { tdoc.addPage([400, 500]).drawText("Indirect aggression page " + (tp + 1), { x: 40, y: 440, size: 16, font: tfont }); }
        var tbytes = await tdoc.save();
        var tdt = new DataTransfer(); tdt.items.add(new File([tbytes], "Forrest2005.pdf", { type: "application/pdf" }));
        var lin = $("#view .lit-pdf-input"); lin.files = tdt.files; change(lin);
        for (var lw = 0; lw < 300 && !/Indirect aggression page 1/.test(($("#view .lit-page[data-page='1'] .textLayer") || {}).textContent || ""); lw++) { await sleep(100); }
        ok("lit pdf opened", $$("#view .lit-page").length === 3 && /Forrest2005\.pdf · 3쪽/.test($("#view .lit-pdf-info").textContent) && /Indirect aggression page 1/.test(($("#view .lit-page[data-page='1'] .textLayer") || {}).textContent) && ((window.__MOCK_STORE["research/lit_ias"] || {}).papers || []).length === 1, $("#view .lit-pdf-info").textContent + " / pages " + $$("#view .lit-page").length + " / t1 " + (($("#view .lit-page[data-page='1'] .textLayer") || {}).textContent) + " / papers " + JSON.stringify((window.__MOCK_STORE["research/lit_ias"] || {}).papers));
        var pgIn = $("#view .lit-pg-in"), pane0 = $("#view .lit-pdf-pane");
        ok("lit page nav shown", !$("#view .lit-pg-nav").hidden && pgIn.value === "1" && /\/ 3쪽 · 논문 p\. 84/.test($("#view .lit-pg-tot").textContent) && /1쪽 · p\. 84/.test($("#view .lit-page-no").textContent), $("#view .lit-pg-tot").textContent);
        pgIn.value = "3"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(120);
        ok("lit page jump pdf", pane0.scrollTop > 0 && pgIn.value === "3" && /논문 p\. 86/.test($("#view .lit-pg-tot").textContent), pane0.scrollTop + " " + pgIn.value);
        $("#view .lit-pg-prev").click(); await sleep(80);
        ok("lit page prev", pgIn.value === "2", pgIn.value);
        pgIn.value = "86"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(120);
        ok("lit page jump journal", pgIn.value === "3", pgIn.value);
        var fullB = $("#view .lit-full-btn"), w0 = $("#view .lit-page[data-page='1']").offsetWidth;
        fullB.click(); await sleep(400);
        var w1 = $("#view .lit-page[data-page='1']").offsetWidth;
        ok("lit full view opens", $("#view .lit-split").classList.contains("lit-full") && document.body.classList.contains("lit-full-open") && fullB.getAttribute("aria-pressed") === "true" && w1 > w0 && $("#view .lit-pg-in").value === "3", w0 + " → " + w1 + " page " + $("#view .lit-pg-in").value);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(400);
        ok("lit full view closes on Esc", !$("#view .lit-split").classList.contains("lit-full") && !document.body.classList.contains("lit-full-open") && $("#view .lit-pg-in").value === "3", $("#view .lit-pg-in").value);
        pgIn.value = "500"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(40);
        ok("lit page jump bad", pgIn.classList.contains("bad") && /중에서 적어 주세요/.test($("#view .lit-pg-tot").textContent));
        pgIn.value = "1"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(120);
        var tspan = $("#view .lit-page .textLayer span");
        if (tspan) {
          var rg = document.createRange(); rg.selectNodeContents(tspan);
          var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(rg);
          $("#view .lit-pdf-pane").dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); await sleep(60);
          ok("lit pop shows", !$("#view .lit-pop").hidden);
          var popR = $("#view .lit-pop").getBoundingClientRect(), selR = rg.getBoundingClientRect();
          ok("lit pop doesn't cover the selection", popR.bottom <= selR.top + 1 || popR.top >= selR.bottom - 1, "pop " + Math.round(popR.top) + "-" + Math.round(popR.bottom) + " / sel " + Math.round(selR.top) + "-" + Math.round(selR.bottom));
          var saveChip = $$("#view .lit-pop .chip").filter(function (b) { return b.getAttribute("data-sec") === "서론"; })[0];
          saveChip.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
          saveChip.click(); await sleep(150);
          ok("lit pop closes after save", $("#view .lit-pop").hidden && window.getSelection().isCollapsed);
          var hls = (window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || [];
          ok("lit drag saves", hls.length === 2 && hls[1].section === "서론" && hls[1].page === 1 && /Indirect aggression page 1/.test(hls[1].text) && hls[1].paperId === litId, JSON.stringify(hls[1]));
          await sleep(100);
          ok("lit hl marked", !!$("#view .lit-page[data-page='1'] .textLayer mark.lit-mark"));
          ok("lit side after drag", $$("#view .lit-side-pane .lit-hl-item").length === 2 && /서론 · 1/.test($("#view .lit-side-pane").textContent));
          pgIn.value = "3"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(120);
          $$("#view .lit-side-pane button.lit-hl-cite").filter(function (b) { return b.textContent === "p. 84"; })[0].click(); await sleep(120);
          ok("lit cite jumps to page", pgIn.value === "1", pgIn.value);
          pgIn.value = "3"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(400);
          await go("lit-ias-hl"); await sleep(150);
          await go("lit-ias"); await sleep(150);
          for (var bw = 0; bw < 100 && !$("#view .lit-page"); bw++) { await sleep(100); }
          await sleep(200);
          ok("lit keeps place after menu change", $$("#view .lit-page").length === 3 && $("#view .lit-pg-in").value === "3" && $("#view .lit-pdf-pane").scrollTop > 0, $("#view .lit-pg-in").value);
          var idbOk = await new Promise(function (res) { try { var rq = indexedDB.open("hds-lit-probe"); rq.onsuccess = function () { rq.result.close(); res(true); }; rq.onerror = function () { res(false); }; } catch (e) { res(false); } });
          if (idbOk) {
            L._dropOpen("ias");
            await go("lit-ias-hl"); await sleep(100);
            await go("lit-ias");
            for (var rw = 0; rw < 150 && !$("#view .lit-page[data-page='3'] canvas"); rw++) { await sleep(100); }
            ok("lit reopens remembered pdf", $$("#view .lit-page").length === 3 && $("#view .lit-pg-in").value === "3" && /Forrest2005\.pdf · 3쪽/.test($("#view .lit-pdf-info").textContent), $("#view .lit-pdf-info").textContent + " / " + $("#view .lit-pg-in").value);
          }
          var cv3 = $("#view .lit-page canvas");
          ok("lit sharp canvas", cv3 && cv3.width >= 2 * parseFloat(cv3.style.width) - 1, cv3 && (cv3.width + " / " + cv3.style.width));
          ok("lit no drag hint", !/글을 드래그하면/.test($("#view .lit-status").textContent), $("#view .lit-status").textContent);
          var koPdf = L.slot("ias", "ko").pdf;
          await setLitLang("en");
          await go("lit-ias-tr");
          ok("lit 해외 tab has its own pdf slot", !!koPdf && L.slot("ias", "ko").pdf === koPdf && L.slot("ias", "en") !== L.slot("ias", "ko"));
          for (var tw = 0; tw < 100 && !$("#view .lit-tr-split .lit-page canvas"); tw++) { await sleep(100); }
          ok("lit translation shows pdf", $$("#view .lit-tr-split .lit-page").length === 3 && $$("#view .lit-tr-row").length === 2, $$("#view .lit-tr-split .lit-page").length + " pages");
          $$("#view .lit-tr-row")[0].click(); await sleep(150);
          ok("lit translation row → pdf page", $("#view .lit-pg-in").value === "1" && $$("#view .lit-tr-row")[0].classList.contains("cur") && !$$("#view .lit-tr-row")[1].classList.contains("cur"), $("#view .lit-pg-in").value);
          /* drag a Korean line in 번역 → saved with its English sentence, and both glow */
          var koCell = $$("#view .lit-tr-row .lit-tr-ko")[0];
          var rg3 = document.createRange(); rg3.selectNodeContents(koCell);
          var sl3 = window.getSelection(); sl3.removeAllRanges(); sl3.addRange(rg3);
          $("#view .lit-tr-pane").dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); await sleep(60);
          ok("lit translation drag pop", !$("#view .lit-tr-pane .lit-pop").hidden);
          var nTr = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).length;
          $$("#view .lit-tr-pane .lit-pop .chip").filter(function (b) { return b.getAttribute("data-sec") === "방법"; })[0].click(); await sleep(200);
          var hTr = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).slice(-1)[0] || {};
          ok("lit translation drag saves both", ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).length === nTr + 1 && hTr.text === "문항은 묶였다." && hTr.orig === "Items were grouped." && hTr.pair === true && hTr.page === 1, JSON.stringify(hTr));
          ok("lit translation marked", ($$("#view .lit-tr-row")[0].querySelector(".lit-tr-ko mark.lit-mark") || {}).textContent === "문항은 묶였다" && !!$$("#view .lit-tr-row")[0].querySelector(".lit-tr-en mark.lit-mark"), $$("#view .lit-tr-row")[0].innerHTML);
          /* 형광펜 모드: no browser selection; click first + last word, or drag */
          var penB = $("#view .lit-pdf-tools .lit-pen-btn"), penTr = $("#view .lit-tr-pane");
          var mouse = function (el0, type, x, y) { el0.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })); };
          var wordBox = function (root, word) { var tw0 = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nn; while ((nn = tw0.nextNode())) { var at0 = nn.nodeValue.indexOf(word); if (at0 !== -1) { var r0 = document.createRange(); r0.setStart(nn, at0); r0.setEnd(nn, at0 + word.length); return r0.getBoundingClientRect(); } } return null; };
          var clickWord = async function (root, word) { var b0 = wordBox(root, word), x0 = b0.left + b0.width / 2, y0 = b0.top + b0.height / 2, e0 = document.elementFromPoint(x0, y0) || root; mouse(e0, "mousedown", x0, y0); mouse(e0, "mouseup", x0, y0); mouse(e0, "click", x0, y0); await sleep(30); };
          penB.click(); await sleep(30);
          ok("lit pen on", $$("#view .lit-pen-btn").length === 2 && $$("#view .lit-pen-btn").every(function (b) { return b.getAttribute("aria-pressed") === "true"; }) && $("#view .lit-pdf-pane").classList.contains("lit-pen") && penTr.classList.contains("lit-pen") && localStorage.getItem("hds_lit_pen") === "1");
          $("#view .lit-pdf-pane").scrollIntoView({ block: "center" });
          $("#view .lit-pg-in").value = "1"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); await sleep(200);
          var tl1 = $("#view .lit-page[data-page='1'] .textLayer");
          await clickWord(tl1, "aggression");
          ok("lit pen first word", CSS.highlights.has("lit-pen") && /첫 단어 “aggression”/.test($("#view .lit-pdf-pane .lit-carry").textContent) && $("#view .lit-pdf-pane .lit-pop").hidden, $("#view .lit-pdf-pane .lit-carry").textContent);
          await clickWord(tl1, "page");
          ok("lit pen two clicks pick words", !$("#view .lit-pdf-pane .lit-pop").hidden && window.getSelection().isCollapsed && $("#view .lit-pdf-pane .lit-carry").hidden);
          var nPen = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).length;
          $("#view .lit-pdf-pane .lit-pop .chip[data-sec='논의']").click(); await sleep(200);
          var hPen = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).slice(-1)[0] || {};
          ok("lit pen saves words", ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).length === nPen + 1 && hPen.text === "aggression page" && hPen.page === 1 && hPen.section === "논의" && !CSS.highlights.has("lit-pen"), JSON.stringify(hPen));
          var bA = wordBox(tl1, "Indirect"), bB = wordBox(tl1, "aggression"), pdn = document.elementFromPoint(bA.left + 1, bA.top + bA.height / 2);
          mouse(pdn, "mousedown", bA.left + 1, bA.top + bA.height / 2);
          mouse(document, "mousemove", bB.right - 1, bB.top + bB.height / 2);
          var penHl = CSS.highlights.get("lit-pen"), penStr = penHl ? Array.from(penHl).map(String).join("|") : "";
          mouse(document, "mouseup", bB.right - 1, bB.top + bB.height / 2); await sleep(30);
          ok("lit pen drag", penStr === "Indirect aggression" && !$("#view .lit-pdf-pane .lit-pop").hidden && window.getSelection().isCollapsed, penStr);
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(30);
          ok("lit pen esc", $("#view .lit-pdf-pane .lit-pop").hidden && !CSS.highlights.has("lit-pen"));
          penTr.scrollIntoView({ block: "center" }); await sleep(30);
          var koC = $$("#view .lit-tr-row .lit-tr-ko")[0], pgB = $("#view .lit-pg-in").value;
          await clickWord(koC, "묶였다"); await clickWord(koC, "문항은");
          ok("lit pen backwards in 번역", !$("#view .lit-tr-pane .lit-pop").hidden && $("#view .lit-pg-in").value === pgB);
          $("#view .lit-tr-pane .lit-pop .chip[data-sec='기타']").click(); await sleep(200);
          var hPen2 = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).slice(-1)[0] || {};
          ok("lit pen 번역 saves both", hPen2.text === "문항은 묶였다." && hPen2.orig === "Items were grouped.", JSON.stringify(hPen2));
          penB.click(); await sleep(30);
          ok("lit pen off", !$("#view .lit-pen") && localStorage.getItem("hds_lit_pen") === "0" && penB.getAttribute("aria-pressed") === "false");
          /* click a paragraph → the PDF goes to where that paragraph is and flashes it; the translation doesn't jump */
          await App.setDoc(L.refs("ias").paper(litId), { translation: [{ page: 1, en: "Items were grouped.", ko: "문항은 묶였다." }, { page: 2, en: "Indirect aggression page 2", ko: "간접 공격 2쪽" }] }); await sleep(200);
          var trp = $("#view .lit-tr-pane"); trp.style.height = "60px"; trp.scrollTop = 30; await sleep(60); var trTop = trp.scrollTop;
          $$("#view .lit-tr-row")[1].click();
          for (var fw = 0; fw < 40 && !$("#view .lit-page[data-page='2'] .textLayer span.lit-flash"); fw++) { await sleep(100); }
          await sleep(150);
          ok("lit translation row → paragraph", $("#view .lit-pg-in").value === "2" && !!$("#view .lit-page[data-page='2'] .textLayer span.lit-flash") && trp.scrollTop === trTop && $$("#view .lit-tr-row")[1].classList.contains("cur"), $("#view .lit-pg-in").value + " / tr " + trTop + "→" + trp.scrollTop);
          trp.style.height = "";
          /* a paragraph running over two pages, then a table's text set apart from the body */
          await App.setDoc(L.refs("ias").paper(litId), { translation: [{ page: 1, pageTo: 2, en: "Indirect aggression page 1 Indirect aggression page 2", ko: "두 쪽에 걸친 문단" }, { page: 1, kind: "fig", en: "Table 1. Items.", ko: "표 1. 문항." }, { page: 2, en: "Table 1 shows the items.", ko: "표 1은 문항을 보여 준다." }, { page: 3, en: "Note. Old file.", ko: "주. 예전 파일." }] }); await sleep(200);
          ok("lit translation figure text apart", $$("#view .lit-tr-row").map(function (r) { return r.classList.contains("lit-tr-fig") ? 1 : 0; }).join("") === "0101");
          ok("lit translation paragraph over two pages", $("#view .lit-pg-in").value === "2" && $$("#view .lit-tr-row").map(function (r) { return r.classList.contains("cur") ? 1 : 0; }).join("") === "1010" && !!L.pairFor([{ page: 1, pageTo: 2, en: "First part. Second part here.", ko: "앞. 뒤 부분." }], { page: 2, text: "Second part here." }, "en"), $("#view .lit-pg-in").value);
          await App.setDoc(L.refs("ias").paper(litId), { translation: [{ page: 1, en: "Items were grouped.", ko: "문항은 묶였다." }, { page: 2, en: "Indirect aggression page 2", ko: "간접 공격 2쪽" }] }); await sleep(100);
          /* 그림 · 표 캡처: drag a box on page 1 → save to 방법 */
          $("#view .lit-cap-btn").click(); await sleep(30);
          ok("lit capture mode", $("#view .lit-pdf-pane").classList.contains("lit-capturing") && $("#view .lit-cap-btn").getAttribute("aria-pressed") === "true");
          var cpg = $("#view .lit-page[data-page='1']"), crc = cpg.getBoundingClientRect();
          cpg.querySelector("canvas").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, clientX: crc.left + 20, clientY: crc.top + 20 }));
          document.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: crc.left + 160, clientY: crc.top + 90 }));
          document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, clientX: crc.left + 160, clientY: crc.top + 90 }));
          await sleep(50);
          var cpop = $("#view .lit-cap-pop");
          ok("lit capture popup", !!cpop && !!$("#view .lit-cap-box") && Math.round($("#view .lit-cap-box").offsetWidth) >= 138, cpop ? "box " + $("#view .lit-cap-box").offsetWidth : "no popup");
          if (cpop) {
            cpop.querySelector(".lit-cap-name").value = "Table 1 문항";
            cpop.querySelector(".chip[data-sec='방법']").click();
            for (var cw = 0; cw < 30 && !((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).some(function (x) { return x.fig; }); cw++) { await sleep(50); }
            var fitem = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).filter(function (x) { return x.fig; })[0];
            var fdoc = fitem && window.__MOCK_STORE["research/lit_ias_fig_" + fitem.figId];
            ok("lit capture saved", !!fitem && fitem.text === "Table 1 문항" && fitem.section === "방법" && fitem.page === 1 && !!fdoc && /^data:image\/(png|jpeg);base64,/.test(fdoc.img) && fdoc.img.length < 700000 && !$("#view .lit-cap-pop") && !$("#view .lit-pdf-pane").classList.contains("lit-capturing"), JSON.stringify(fitem));
            var fz = await JSZip.loadAsync(await L.buildDocx([{ kind: "p", runs: "x" }, { kind: "image", img: fdoc.img, w: 140, h: 70 }]));
            var fxml = await fz.file("word/document.xml").async("string"), frels = await fz.file("word/_rels/document.xml.rels").async("string"), fct = await fz.file("[Content_Types].xml").async("string");
            ok("lit docx image", !!(fz.file("word/media/image1.png") || fz.file("word/media/image1.jpeg")) && /r:embed="rIdImg1"/.test(fxml) && /Id="rIdImg1"/.test(frels) && /Extension="png"/.test(fct), fxml.slice(0, 120));
            await go("lit-ias-hl");
            for (var cw2 = 0; cw2 < 30 && !(($("#view .lit-hl-fig img") || {}).src || "").length; cw2++) { await sleep(50); }
            ok("lit capture in 모은 문장", !!$("#view .lit-hl-fig") && /^data:image/.test(($("#view .lit-hl-fig img") || {}).src || "") && /Table 1 문항/.test($("#view .lit-hl-fig").textContent), $("#view .lit-hl-list").textContent.slice(0, 120));
            var nAll = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).length;
            ok("lit hl chips count figure", $$("#view .lit-chips .chip")[0].textContent === "전체" + nAll, $$("#view .lit-chips .chip").map(function (b) { return b.textContent; }).join("|") + " / " + nAll);
            /* a save that redraws the list keeps the cursor (and what I typed) in the memo box I'm in */
            $("#view .lit-ps-see").click(); await sleep(40);
            var mItems = $$("#view .lit-hl-item"), lastId = mItems[mItems.length - 1].getAttribute("data-id");
            var mBox = mItems[mItems.length - 1].querySelector(".lit-hl-memo");
            mBox.focus(); mBox.value = "아직 저장 안 한 메모";
            var sel0 = mItems[0].querySelector(".lit-hl-sec"); sel0.value = sel0.value === "기타" ? "논의" : "기타"; sel0.dispatchEvent(new Event("change", { bubbles: true }));
            await sleep(250);
            var aEl = document.activeElement;
            ok("lit memo keeps focus after redraw", aEl && aEl.classList.contains("lit-hl-memo") && aEl.closest(".lit-hl-item").getAttribute("data-id") === lastId && aEl.value === "아직 저장 안 한 메모" && aEl !== mBox, aEl ? aEl.className + " / " + aEl.value : "none");
            aEl.blur(); await sleep(250);
            ok("lit memo saved after redraw", ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).some(function (x) { return x.id === lastId && x.memo === "아직 저장 안 한 메모"; }));
            /* [＋ 이어서]: a sentence cut by a page break — drag page 1, keep it, drag page 2 → one saved sentence on page 1 */
            await setLitLang("ko");
            await go("lit-ias");
            for (var cw3 = 0; cw3 < 60 && !$("#view .lit-page[data-page='1'] .textLayer span"); cw3++) { await sleep(100); }
            var dragSpan = async function (n) {
              var sp = $("#view .lit-page[data-page='" + n + "'] .textLayer span");
              var rg2 = document.createRange(); rg2.selectNodeContents(sp);
              var sl2 = window.getSelection(); sl2.removeAllRanges(); sl2.addRange(rg2);
              $("#view .lit-pdf-pane").dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); await sleep(60);
            };
            await dragSpan(1);
            $("#view .lit-page[data-page='1']").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })); await sleep(20);
            ok("lit pop hides when a new drag starts", $("#view .lit-pop").hidden);
            await dragSpan(1);
            $("#view .lit-pop .lit-pop-more").click(); await sleep(40);
            ok("lit carry keeps first part", $("#view .lit-pop").hidden && !$("#view .lit-pdf-pane .lit-carry").hidden && /이어 붙이는 중 \(1부분\)/.test($("#view .lit-pdf-pane .lit-carry").textContent) && window.getSelection().isCollapsed, $("#view .lit-pdf-pane .lit-carry").textContent);
            var pg2In = $("#view .lit-pg-in"); pg2In.value = "2"; $("#view .lit-pg-nav").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
            for (var cw4 = 0; cw4 < 60 && !$("#view .lit-page[data-page='2'] .textLayer span"); cw4++) { await sleep(100); }
            await dragSpan(2);
            ok("lit carry joins next drag", !$("#view .lit-pop").hidden && /이어 붙인 문장 저장/.test($("#view .lit-pop .lit-pop-label").textContent));
            var nBefore = ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).length;
            $$("#view .lit-pop .chip").filter(function (b) { return b.getAttribute("data-sec") === "논의"; })[0].click(); await sleep(200);
            var hAll = (window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || [], hJoined = hAll[hAll.length - 1];
            ok("lit carry saves one sentence", hAll.length === nBefore + 1 && /page 1.*page 2/.test(hJoined.text) && hJoined.page === 1 && hJoined.section === "논의" && $("#view .lit-pdf-pane .lit-carry").hidden, JSON.stringify(hJoined));
            await sleep(100);
            /* marked lower part first, upper part later → still listed top to bottom, here and in 모은 문장 · Word */
            await L.addHighlight("ias", { paperId: litId, text: "aggression page 1", page: 1, section: "기타" });
            await L.addHighlight("ias", { paperId: litId, text: "Indirect aggression", page: 1, section: "기타" });
            for (var ow = 0; ow < 30; ow++) { await sleep(50); if (/^Indirect/.test((L.inOrder("ias", hOrd())[0] || {}).text || "")) { break; } }
            function hOrd() { return ((window.__MOCK_STORE["research/lit_ias_hl"] || {}).items || []).filter(function (x) { return x.section === "기타" && x.page === 1 && x.paperId === litId && /^(aggression page 1|Indirect aggression)$/.test(x.text); }); }
            var ordSide = $("#view .lit-side-pane").textContent;
            ok("lit sentences in paper order", L.inOrder("ias", hOrd()).map(function (x) { return x.text; }).join("|") === "Indirect aggression|aggression page 1" && hOrd()[0].text === "aggression page 1" && ordSide.lastIndexOf("Indirect aggression") < ordSide.lastIndexOf("aggression page 1"), JSON.stringify(L.inOrder("ias", hOrd())));
            var trOnlyRef = L.refs("ias").paper(litId), trBefore = (await trOnlyRef.get()).data();
            await L.importJson("ias", { type: "hds-lit", paper: { id: litId }, translation: [{ page: 1, en: "Only translation.", ko: "번역만." }] }, { keepCur: true, since: 1 });
            var trAfter = (await trOnlyRef.get()).data();
            ok("lit translation-only file keeps summary", trAfter.translation.length === 1 && trAfter.translation[0].ko === "번역만." && JSON.stringify(trAfter.summary) === JSON.stringify(trBefore.summary) && trAfter.updatedAt === trBefore.updatedAt);
            await trOnlyRef.set({ translation: trBefore.translation || [] }, { merge: true });
            var cutT = { page: 1, pageTo: 3, cut: { ko: 7 }, ko: "앞쪽 문장. 뒤쪽 문장이다." };
            ok("lit joined paragraph page", L.trPage(cutT, "뒤쪽 문장이다.", "ko") === 3 && L.trPage(cutT, "앞쪽 문장.", "ko") === 1 && L.trPage({ page: 2, ko: "가나다라" }, "가나다라", "ko") === 2);
            ok("lit carry marks next page", !!$("#view .lit-page[data-page='2'] .textLayer mark.lit-mark"));
          }
        }
      }
    }
    /* JSON 폴더: new files are read once, other / non-summary files skipped, the current paper stays */
    var curBefore = localStorage.getItem("hds_lit_cur_ias");
    var jfile = function (name, obj, t) { return { kind: "file", name: name, getFile: function () { return Promise.resolve(new File([JSON.stringify(obj)], name, { lastModified: t })); } }; };
    var jdir = { name: "json", values: function () {
      var arr = [jfile("Kim2020_요약.json", { type: "hds-lit", project: "ias", paper: { authors: ["Kim, A."], year: "2020", title: "JSON folder paper", file: "Kim2020.pdf", lang: "ko" }, summary: { intro: "폴더 요약" } }, 1000), jfile("notes.json", { a: 1 }, 1000), jfile("other.json", { type: "hds-lit", project: "diss", paper: { title: "Diss only" } }, 1000), { kind: "directory", name: "sub" }], k = 0;
      return { next: function () { return Promise.resolve(k < arr.length ? { done: false, value: arr[k++] } : { done: true }); } };
    } };
    localStorage.removeItem("hds_lit_jseen_ias");
    var jr1 = await L.syncJsonFrom("ias", jdir), jr2 = await L.syncJsonFrom("ias", jdir);
    var jps = ((window.__MOCK_STORE["research/lit_ias"] || {}).papers || []);
    ok("lit json folder", jr1.n === 1 && jr2.n === 0 && jr1.files === 3 && jps.filter(function (x) { return x.title === "JSON folder paper"; }).length === 1 && !jps.some(function (x) { return x.title === "Diss only"; }) && localStorage.getItem("hds_lit_cur_ias") === curBefore, JSON.stringify([jr1.n, jr2.n, jr1.files, jps.length]));
    /* Obsidian: notes go into a (fake, in-memory) vault folder */
    var vfs = {};
    var vdir = function (pre, name) { return { kind: "directory", name: name,
      getDirectoryHandle: function (n, o) { var k = pre + n + "/"; if (!(o && o.create) && !Object.keys(vfs).some(function (x) { return x.indexOf(k) === 0 || x === k; })) { var e = new Error("nf"); e.name = "NotFoundError"; return Promise.reject(e); } if (o && o.create) { vfs[k] = vfs[k] || null; } return Promise.resolve(vdir(k, n)); },
      getFileHandle: function (n, o) { var k = pre + n; if (!(k in vfs) && !(o && o.create)) { var e = new Error("nf"); e.name = "NotFoundError"; return Promise.reject(e); }
        return Promise.resolve({ kind: "file", name: n, getFile: function () { return Promise.resolve(new File([vfs[k] || ""], n)); },
          createWritable: function () { var buf = ""; return Promise.resolve({ write: function (t) { buf = t; }, close: function () { vfs[k] = buf; } }); } }); } }; };
    vfs["일지/"] = null;
    vfs["일지/2026-12-21.md"] = "---\n날짜: 2026-12-21\n---\n# 2026년 12월 21일 (월)\n\n## 오늘 할 일\n- [ ] \n\n## 한 일 · 기록\n논문 읽음\n\n## 메모 · 아이디어\n아이디어 하나\n";
    var vnow = new Date(2026, 11, 21, 14, 31);
    await App.obsidian.send(vdir("", "써니"), { mode: "daily", text: "IAS 구조 다시 보기\n- [ ] 교수님께 메일", now: vnow });
    var dmd = vfs["일지/2026-12-21.md"];
    ok("obsidian daily append", /## 오늘 할 일\n- \[ \] 교수님께 메일\n\n## 한 일 · 기록\n논문 읽음\n\n- 14:31 IAS 구조 다시 보기\n\n## 메모 · 아이디어\n아이디어 하나/.test(dmd), dmd);
    await App.obsidian.send(vdir("", "써니"), { mode: "daily", text: "새 날 기록", now: new Date(2026, 11, 22, 9, 5) });
    var dmd2 = vfs["일지/2026-12-22.md"] || "";
    ok("obsidian daily new from template", /^---\n날짜: 2026-12-22\n---\n# 2026년 12월 22일 \(화\)/.test(dmd2) && /## 한 일 · 기록\n- 09:05 새 날 기록\n/.test(dmd2) && /## 메모 · 아이디어/.test(dmd2), dmd2);
    var pm = App.obsidian.paperMeta({ authors: ["Chatton, A.", "Khazaal, Y."], year: "2023", title: "A 13-item Health of the Nation Outcome Scale (HoNOS-13): Validation", journal: "Addiction Science & Clinical Practice" });
    await App.obsidian.send(vdir("", "써니"), { mode: "paper", name: pm.name, meta: pm, text: "GRM 변별도 근거", now: vnow });
    var ppath = "논문/" + pm.name + ".md", pmd = vfs[ppath] || "";
    ok("obsidian paper note", pm.name === "Chatton2023 A 13-item Health of the Nation" && /저자: "Chatton, A.; Khazaal, Y."\n연도: 2023/.test(pmd) && /학술지: Addiction Science & Clinical Practice\n/.test(pmd) && /## 내 논문에 쓸 점 · 인용할 문장\n\*2026-12-21 14:31\*\nGRM 변별도 근거\n/.test(pmd), ppath + " / " + pmd);
    await App.obsidian.send(vdir("", "써니"), { mode: "paper", name: pm.name, meta: pm, text: "두 번째 메모", now: vnow });
    ok("obsidian paper append", (vfs[ppath].match(/## 내 논문에 쓸 점/g) || []).length === 1 && /GRM 변별도 근거\n\n\*2026-12-21 14:31\*\n두 번째 메모/.test(vfs[ppath]), vfs[ppath]);
    await App.obsidian.send(vdir("", "써니"), { mode: "note", name: "회의: 12/21", text: "메모 본문", now: vnow });
    ok("obsidian new note", vfs["회의 12 21.md"] === "---\n작성일: 2026-12-21\n태그: []\n---\n# 회의 12 21\n\n메모 본문\n", Object.keys(vfs).join("|"));
    await go("obsidian"); await sleep(150);
    ok("obsidian page", !!$("#view .obs-text") && $$("#view .obs-modes .chip").length === 3 && /볼트 연결/.test($("#view .obs-vault").textContent) && !!$('#subnav a[data-page="obsidian"]'), $("#view").textContent.slice(0, 200));
    var subOrder = $$("#subnav > a, #subnav > .sub-group").map(function (x) { return x.textContent.replace("▾", "").trim(); }).join("|");
    ok("obsidian menu between 논문 and 자격증", /논문\|Obsidian\|자격증/.test(subOrder), subOrder);
    await App.obsidian.setVault(vdir("", "써니")); $("#view .obs-text").value = "화면에서 보낸 글"; await App.obsidianView.send(); await sleep(50);
    ok("obsidian page send", /화면에서 보낸 글/.test(vfs["일지/" + App.h.todayStr() + ".md"] || "") && /보냈어요/.test($("#view .obs-msg").textContent) && $$("#view .obs-row").length >= 1 && /obsidian:\/\/open\?vault=/.test($("#view .obs-open").href), $("#view .obs-msg").textContent);
    App.obsidian._reset(); localStorage.removeItem("hds_obs_recent");
    await go("home");
    await sleep(80);
    ok("home reflects data", /이번 달 지출/.test($("#view .tiles").textContent) && $$("#view .tile-value").length === 4);

    document.title = "SELFTEST DONE";
    out.textContent = JSON.stringify({ passed: results.ok.length, failed: results.fail, errors: results.errors }, null, 1);
  }
  run().catch(function (e) {
    results.errors.push("run crashed: " + (e && e.stack || e));
    document.title = "SELFTEST DONE";
    out.textContent = JSON.stringify({ passed: results.ok.length, failed: results.fail, errors: results.errors }, null, 1);
  });
})();
