// 피클 케어 공용 스크립트 (메인 index.html + design/ 시안): 암호 풀기, 날짜·분류, 상세 시트, 브리핑, 빠른 답변·복사.
(function () {
  "use strict";
  var KEY = "pickleCare.key", STORE = "pickleCareDashboard.v1";

  function fromB64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // 파일 위치: 메인(index.html)은 "", design/ 시안은 window.PK_BASE = "../"
  var BASE = typeof window.PK_BASE === "string" ? window.PK_BASE : "";
  var KEY_OBJ = null, BLOB = null;

  async function decryptWith(k, blob) {
    var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(blob.iv) }, k, fromB64(blob.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  // 저장된 키로 열기. 열리면 데이터, 못 열면 null (opts.redirect면 메인 잠금 화면으로 보냄)
  async function load(opts) {
    BLOB = await fetch(BASE + "data.json", { cache: "no-cache" }).then(function (r) { return r.json(); });
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
    if (saved && saved.salt === BLOB.salt) {
      try {
        var k = await crypto.subtle.importKey("raw", fromB64(saved.raw), "AES-GCM", false, ["decrypt"]);
        var data = await decryptWith(k, BLOB);
        KEY_OBJ = k;
        return data;
      } catch (e) { try { localStorage.removeItem(KEY); } catch (x) {} }
    }
    if (!opts || opts.redirect !== false) location.replace(BASE + "?next=" + encodeURIComponent(location.pathname));
    return null;
  }
  // 비밀번호로 열기 (메인 잠금 화면). 틀리면 예외
  async function unlock(pass) {
    var base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    var k = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: fromB64(BLOB.salt), iterations: BLOB.iter, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
    var data = await decryptWith(k, BLOB);
    var raw = new Uint8Array(await crypto.subtle.exportKey("raw", k)), s = "";
    for (var i = 0; i < raw.length; i++) s += String.fromCharCode(raw[i]);
    try { localStorage.setItem(KEY, JSON.stringify({ salt: BLOB.salt, raw: btoa(s) })); } catch (e) {}
    KEY_OBJ = k;
    return data;
  }
  function lock() { try { localStorage.removeItem(KEY); } catch (e) {} KEY_OBJ = null; }

  // 브리핑 편집(#write): 지금 풀린 키로 briefing.json 내용을 만든다
  async function encryptBriefing(obj) {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
    if (!saved || !saved.raw) throw new Error("먼저 잠금을 풀어 주세요.");
    var k = await crypto.subtle.importKey("raw", fromB64(saved.raw), "AES-GCM", false, ["encrypt"]);
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, new TextEncoder().encode(JSON.stringify(obj))));
    function b64(u) { var s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
    return JSON.stringify({ v: 1, iter: (BLOB && BLOB.iter) || 310000, salt: BLOB && BLOB.salt, iv: b64(iv), ct: b64(ct) });
  }

  /* ── 오늘의 브리핑: briefing.json (data.json과 같은 키로 잠김). 없거나 안 열리면 null ── */
  async function loadBriefing() {
    if (!KEY_OBJ) return null;
    try {
      var r = await fetch(BASE + "briefing.json", { cache: "no-cache" });
      if (!r.ok) return null;
      var b = await r.json();
      if (!b || !b.iv || !b.ct) return null;
      var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(b.iv) }, KEY_OBJ, fromB64(b.ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { return null; }
  }
  var WMO = [[0, "맑음"], [1, "대체로 맑음"], [2, "구름 조금"], [3, "흐림"], [45, "안개"], [48, "서리 안개"],
    [51, "약한 이슬비"], [53, "이슬비"], [55, "강한 이슬비"], [56, "어는 이슬비"], [57, "어는 이슬비"],
    [61, "약한 비"], [63, "비"], [65, "강한 비"], [66, "어는 비"], [67, "어는 비"],
    [71, "약한 눈"], [73, "눈"], [75, "폭설"], [77, "싸락눈"], [80, "소나기"], [81, "소나기"], [82, "강한 소나기"],
    [85, "눈 소나기"], [86, "눈 소나기"], [95, "뇌우"], [96, "뇌우·우박"], [99, "뇌우·우박"]];
  async function autoWeather() {
    try {
      var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 4000);
      var r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=48.1372&longitude=11.5756&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=Europe%2FBerlin&forecast_days=1", { signal: ctl.signal });
      clearTimeout(t);
      var d = r.ok ? (await r.json()).daily : null;
      if (!d || !d.temperature_2m_max || !d.temperature_2m_max.length) return null;
      var txt = ""; WMO.forEach(function (w) { if (w[0] === d.weather_code[0]) txt = w[1]; });
      return { min: Math.round(d.temperature_2m_min[0]), max: Math.round(d.temperature_2m_max[0]), text: "뮌헨 " + txt, attr: "Open-Meteo", attrUrl: "https://open-meteo.com/" };
    } catch (e) { return null; }
  }

  /* ── 빠른 답변 · 복사 (메인 대시보드와 같은 저장소·같은 글 형식) ── */
  var ANS_KEY = "pickleCareAnswers.v1", CHOICES = ["진행해줘", "보류", "필요없음"];
  function ansAll() {
    try { var s = JSON.parse(localStorage.getItem(ANS_KEY) || "null"); return (s && s.items && typeof s.items === "object") ? s.items : {}; }
    catch (e) { return {}; }
  }
  function ansSave(all) { try { localStorage.setItem(ANS_KEY, JSON.stringify({ items: all })); } catch (e) {} }
  function ansGet(key) { var a = ansAll()[key] || {}; return { choice: a.choice || "", memo: a.memo || "" }; }
  function ansSet(key, label, patch) {
    var all = ansAll(), a = all[key] || { choice: "", memo: "" };
    a.label = label;
    if ("choice" in patch) a.choice = a.choice === patch.choice ? "" : patch.choice;   // 다시 누르면 해제
    if ("memo" in patch) a.memo = patch.memo;
    if (!a.choice && !(a.memo || "").trim()) delete all[key]; else all[key] = a;
    ansSave(all);
  }
  function needsAnswer(it) { return it.owner === "user" || it.owner === "both"; }
  function briefPrefix(brief) { return "brief::" + ((brief && brief.day) || "auto") + "::"; }
  var CTX = { items: [], brief: null };   // 복사할 때 쓸 현재 항목·브리핑
  function setContext(items, brief) { CTX.items = items || []; CTX.brief = brief || null; }
  function ansEntries() {
    var out = [];
    CTX.items.forEach(function (it) {
      var a = ansGet("item::" + it.id);
      if (a.choice || a.memo.trim()) out.push({ label: it.title, choice: a.choice, memo: a.memo.trim() });
    });
    var you = (CTX.brief && Array.isArray(CTX.brief.you)) ? CTX.brief.you : [];
    you.forEach(function (x, i) {
      var a = ansGet(briefPrefix(CTX.brief) + i);
      if (!a.choice && !a.memo.trim()) return;
      var o = (x && typeof x === "object") ? x : { text: String(x) };
      out.push({ label: (o.time ? o.time + " " : "") + (o.text || o.title || ""), choice: a.choice, memo: a.memo.trim() });
    });
    return out;
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function nowStamp() {
    var d = new Date(), ds = "", ts = "";
    try {
      var p = {};
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      if (/^\d{4}$/.test(p.year)) ds = p.year + "-" + p.month + "-" + p.day;
      if (p.hour) ts = (p.hour === "24" ? "00" : p.hour) + ":" + p.minute;
    } catch (e) {}
    if (!ds) ds = d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
    if (!ts) ts = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    return ds + " " + ts;
  }
  function ansText() {
    var list = ansEntries(), lines = ["[피클 대시보드 답변] " + nowStamp(), ""];
    if (!list.length) lines.push("(정리된 답변이 없어요)");
    list.forEach(function (e, i) {
      lines.push(i + 1 + ". " + (e.label || "(제목 없음)"));
      if (e.choice) lines.push("   - 답변: " + e.choice);
      if (e.memo) lines.push("   - 메모: " + e.memo);
    });
    return lines.join("\n");
  }
  function ansClear() {
    var all = ansAll(), keep = {};
    // 지금 화면의 항목·브리핑 답변만 지움 (다른 날 브리핑 답변은 메인 화면이 정리)
    var live = {};
    CTX.items.forEach(function (it) { live["item::" + it.id] = 1; });
    for (var k in all) if (all.hasOwnProperty(k) && !live[k] && k.indexOf(briefPrefix(CTX.brief)) !== 0) keep[k] = all[k];
    ansSave(keep);
  }

  // 없어진 항목·지난 브리핑의 답변 정리 (메인 화면에서만 호출)
  function ansPrune() {
    var all = ansAll(), live = {}, pre = briefPrefix(CTX.brief), n = (CTX.brief && CTX.brief.you || []).length, changed = false;
    CTX.items.forEach(function (it) { live["item::" + it.id] = 1; });
    for (var k in all) {
      if (!all.hasOwnProperty(k)) continue;
      var drop = k.indexOf("item::") === 0 ? !live[k]
        : k.indexOf("brief::") === 0 ? !(k.indexOf(pre) === 0 && /^\d+$/.test(k.slice(pre.length)) && Number(k.slice(pre.length)) < n) : false;
      if (drop) { delete all[k]; changed = true; }
    }
    if (changed) ansSave(all);
  }

  function toast(msg) {
    var el = document.querySelector(".pk-toast");
    if (!el) { el = document.createElement("div"); el.className = "pk-toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) {}
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyFallback(text) {
    var el = document.createElement("div");
    el.className = "pk-copyfall";
    el.innerHTML = '<div class="pk-cf"><h3>직접 복사해 주세요</h3><p>자동으로 복사되지 않았어요. 아래 글을 길게 눌러 전체 선택한 뒤 복사해 피클 채팅창에 붙여넣으면 돼요.</p>' +
      '<textarea readonly spellcheck="false" aria-label="답변 글"></textarea><button type="button">닫기</button></div>';
    el.querySelector("textarea").value = text;
    el.querySelector("button").addEventListener("click", function () { el.remove(); });
    document.body.appendChild(el);
    setTimeout(function () { var t = el.querySelector("textarea"); t.focus(); t.select(); }, 40);
  }
  function copyAnswers() {
    var text = ansText();
    function ok() { toast("복사 완료! 피클 채팅창에 붙여넣어 주세요"); }
    function bad() { copyFallback(text); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { legacyCopy(text) ? ok() : bad(); });
      else legacyCopy(text) ? ok() : bad();
    } catch (e) { legacyCopy(text) ? ok() : bad(); }
  }

  /* 답변 상자: 칩 3개 + 메모 (메모는 '메모' 버튼이나 답을 고르면 열림) */
  function answerBox(key, label) {
    var a = ansGet(key), memoOn = !!(a.choice || a.memo);
    return '<div class="pk-ans" data-ans-key="' + esc(key) + '" data-ans-label="' + esc(label) + '">' +
      '<div class="pk-chips">' + CHOICES.map(function (c) {
        return '<button type="button" class="pk-chip' + (a.choice === c ? " on" : "") + '" data-choice="' + esc(c) + '" aria-pressed="' + (a.choice === c) + '">' + esc(c) + "</button>";
      }).join("") +
      '<button type="button" class="pk-chip pk-memo-btn' + (memoOn ? " hide" : "") + '" data-memo-open aria-label="메모 쓰기">메모</button></div>' +
      '<input class="pk-memo' + (memoOn ? "" : " hide") + '" type="text" value="' + esc(a.memo) + '" placeholder="피클에게 한마디 (선택)" aria-label="' + esc(label) + ' 메모" autocomplete="off" enterkeyhint="done">' +
      "</div>";
  }
  function fireChange() { document.dispatchEvent(new CustomEvent("pk-answers")); }
  document.addEventListener("click", function (ev) {
    var box = ev.target.closest && ev.target.closest(".pk-ans");
    if (!box) return;
    ev.stopPropagation();
    var key = box.getAttribute("data-ans-key"), label = box.getAttribute("data-ans-label");
    var memo = box.querySelector(".pk-memo"), mbtn = box.querySelector("[data-memo-open]");
    if (ev.target.closest("[data-memo-open]")) { memo.classList.remove("hide"); mbtn.classList.add("hide"); memo.focus(); return; }
    var chip = ev.target.closest("[data-choice]");
    if (!chip) return;
    ansSet(key, label, { choice: chip.getAttribute("data-choice") });
    var a = ansGet(key);
    box.querySelectorAll("[data-choice]").forEach(function (c) {
      var on = c.getAttribute("data-choice") === a.choice;
      c.classList.toggle("on", on); c.setAttribute("aria-pressed", on);
    });
    if (a.choice) { memo.classList.remove("hide"); mbtn.classList.add("hide"); }
    fireChange();
  }, true);
  document.addEventListener("input", function (ev) {
    if (!ev.target.classList || !ev.target.classList.contains("pk-memo")) return;
    var box = ev.target.closest(".pk-ans");
    ansSet(box.getAttribute("data-ans-key"), box.getAttribute("data-ans-label"), { memo: ev.target.value });
    fireChange();
  });

  /* 확인 표시 — 메인 대시보드와 같은 저장소를 씀 */
  function readStore() { try { return JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch (e) { return {}; } }
  function isChecked(id) { var s = readStore(); return !!(s.checked && s.checked[id]); }
  function toggle(id) {
    var s = readStore(); s.checked = s.checked || {};
    if (s.checked[id]) delete s.checked[id]; else s.checked[id] = true;
    try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {}
    return !!s.checked[id];
  }

  /* 날짜 */
  function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function parse(due) { var p = due.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function dayDiff(due) { return due ? Math.round((parse(due) - today()) / 86400000) : null; }
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  function shortDate(due) {
    var d = parse(due), y = today().getFullYear();
    return (d.getFullYear() !== y ? String(d.getFullYear()).slice(2) + "." : "") + (d.getMonth() + 1) + "/" + d.getDate();
  }
  function dday(due) {
    var n = dayDiff(due);
    if (n === null) return null;
    var lv = n < 0 ? "past" : n <= 3 ? "hot" : n <= 10 ? "soon" : "later";
    var txt = n < 0 ? (-n) + "일 지남" : n === 0 ? "오늘" : n === 1 ? "내일" : "D-" + n;
    return { n: n, level: lv, text: txt, date: shortDate(due), wd: WD[parse(due).getDay()] };
  }

  /* 제목 나누기: "가게 이름 — 설명" → ["가게 이름", "설명"] */
  function split(title) {
    var i = title.indexOf(" — ");
    return i < 0 ? [title, ""] : [title.slice(0, i), title.slice(i + 3)];
  }

  /* 네 묶음: 내 차례 / 피클이 지켜보는 것 / 예약 알림 / 끝난 것 */
  function groups(items) {
    var g = { you: [], watching: [], scheduled: [], done: [] };
    items.forEach(function (it) {
      if (it.status === "완료" || isChecked(it.id)) g.done.push(it);
      else if (it.owner === "user" || it.owner === "both") g.you.push(it);
      else if (it.kind === "routine") g.scheduled.push(it);
      else g.watching.push(it);
    });
    function byDue(a, b) {
      var da = dayDiff(a.due), db = dayDiff(b.due);
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    }
    g.you.sort(function (a, b) {
      var ua = a.cats.indexOf("urgent") < 0, ub = b.cats.indexOf("urgent") < 0;
      return ua !== ub ? ua - ub : byDue(a, b);
    });
    g.watching.sort(byDue);
    return g;
  }

  function matches(it, q) {
    if (!q) return true;
    var hay = [it.title, it.summary, it.next, (it.tags || []).join(" "), (it.details || []).join(" ")].join(" ").toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(function (t) { return hay.indexOf(t) >= 0; });
  }

  /* 그림 */
  var ICONS = {
    check: '<path d="m5.5 12.5 4.2 4.2 8.8-9.4"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    out: '<path d="M14 5h5v5M19 5l-8 8"/><path d="M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H10"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.4 4.4"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    down: '<path d="m7 10 5 5 5-5"/>',
    send: '<path d="M4 12 20 4l-4 16-4-7z"/><path d="m12 13 8-9"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.8h-15z"/><path d="M10 20.6a2.1 2.1 0 0 0 4 0"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    person: '<circle cx="12" cy="8.2" r="3.6"/><path d="M5 20c.9-3.8 3.8-5.8 7-5.8s6.1 2 7 5.8"/>'
  };
  function icon(n, cls) { return '<svg class="i ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || "") + "</svg>"; }

  function pickle(cls) {
    return '<svg class="' + (cls || "") + '" viewBox="14 0 72 120" aria-hidden="true">' +
      '<path d="M50 9c2-4 5-6 9-6" stroke="#3f7a2d" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M50 9C70 9 79 27 78.5 57 78 90 70 112 49.5 112 29 112 21.5 90 21.5 59 21.5 27 30 9 50 9Z" fill="#8dc366" stroke="#33582a" stroke-width="3.5"/>' +
      '<g fill="#6aa349"><circle cx="34" cy="31" r="2.3"/><circle cx="68" cy="40" r="2.4"/><circle cx="30" cy="84" r="2.3"/><circle cx="68" cy="88" r="2.4"/><circle cx="46" cy="100" r="2"/></g>' +
      '<ellipse cx="34" cy="65" rx="5.2" ry="3.2" fill="#f49a93" opacity=".8"/><ellipse cx="67" cy="65" rx="5.2" ry="3.2" fill="#f49a93" opacity=".8"/>' +
      '<ellipse cx="41" cy="55" rx="4" ry="4.8" fill="#2f3a29"/><ellipse cx="60" cy="55" rx="4" ry="4.8" fill="#2f3a29"/>' +
      '<path d="M45 65.5q5.5 5.5 11 0" stroke="#2f3a29" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
  }

  /* 상세 시트 (폰: 아래에서 올라옴 / 넓은 화면: 오른쪽 패널) */
  var OWNER = { pickle: "피클이 챙기는 중", user: "은진 님 차례", both: "피클 감시 · 은진 님 처리" };
  var sheetEl = null, onChange = null;
  function closeSheet() {
    if (!sheetEl) return;
    var el = sheetEl; sheetEl = null;
    el.classList.remove("on");
    setTimeout(function () { el.remove(); }, 260);
    document.documentElement.classList.remove("pk-lock");
  }
  function openSheet(it, cb) {
    closeSheet();
    onChange = cb;
    var name = (window.PK_NAME || "은진 님");
    var dd = dday(it.due);
    var t = split(it.title);
    var done = isChecked(it.id);
    var el = document.createElement("div");
    el.className = "pk-sheet";
    el.innerHTML =
      '<div class="pk-scrim" data-close></div>' +
      '<section class="pk-panel" role="dialog" aria-modal="true" aria-label="' + esc(it.title) + '">' +
        '<div class="pk-grab"></div>' +
        '<header class="pk-head">' +
          '<div class="pk-pills"><span class="pk-pill pk-st">' + esc(it.status) + '</span>' +
            (dd ? '<span class="pk-pill pk-dd pk-' + dd.level + '">' + esc(dd.text) + " · " + esc(dd.date) + " (" + dd.wd + ")</span>" : "") + "</div>" +
          '<button class="pk-x" type="button" data-close aria-label="닫기">' + icon("x") + "</button>" +
        "</header>" +
        '<h2 class="pk-title">' + esc(t[0]) + "</h2>" +
        (t[1] ? '<p class="pk-sub">' + esc(t[1]) + "</p>" : "") +
        '<p class="pk-sum">' + esc(it.summary) + "</p>" +
        (needsAnswer(it) ? '<div class="pk-reply"><b>피클에게 답하기</b>' + answerBox("item::" + it.id, it.title) + "</div>" : "") +
        '<div class="pk-owner">' + (it.owner === "pickle" ? pickle("pk-mini") : icon("person")) + esc((OWNER[it.owner] || "").replace("은진 님", name)) + "</div>" +
        '<ul class="pk-list">' + (it.details || []).map(function (d) { return "<li>" + esc(d) + "</li>"; }).join("") + "</ul>" +
        (it.next ? '<div class="pk-next">' + pickle("pk-mini") + "<div><b>피클의 다음 액션</b>" + esc(it.next) + "</div></div>" : "") +
        ((it.links && it.links.length) ? '<div class="pk-links">' + it.links.map(function (l) {
          return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + icon("out") + "</a>";
        }).join("") + "</div>" : "") +
        '<button class="pk-done' + (done ? " on" : "") + '" type="button" data-done>' + icon("check") + "<span>" + (done ? "확인했어요" : "확인했어요 표시") + "</span></button>" +
      "</section>";
    document.body.appendChild(el);
    sheetEl = el;
    document.documentElement.classList.add("pk-lock");
    requestAnimationFrame(function () { el.classList.add("on"); });
    el.addEventListener("click", function (ev) {
      if (ev.target.closest("[data-close]")) closeSheet();
      var d = ev.target.closest("[data-done]");
      if (d) {
        var on = toggle(it.id);
        d.classList.toggle("on", on);
        d.querySelector("span").textContent = on ? "확인했어요" : "확인했어요 표시";
        if (onChange) onChange(it, on);
      }
    });
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });

  window.PK = {
    load: load, esc: esc, isChecked: isChecked, toggle: toggle, dayDiff: dayDiff, dday: dday,
    split: split, groups: groups, matches: matches, icon: icon, pickle: pickle, open: openSheet, close: closeSheet,
    loadBriefing: loadBriefing, autoWeather: autoWeather, unlock: unlock, lock: lock, encryptBriefing: encryptBriefing,
    ans: { get: ansGet, box: answerBox, needs: needsAnswer, prefix: briefPrefix, context: setContext,
           count: function () { return ansEntries().length; }, text: ansText, copy: copyAnswers, clear: ansClear, prune: ansPrune },
    toast: toast
  };
})();
