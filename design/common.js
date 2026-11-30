// 디자인 시안 공용: 암호 풀기(저장된 키 사용), 날짜·분류 도우미, 상세 시트.
(function () {
  "use strict";
  var KEY = "pickleCare.key", STORE = "pickleCareDashboard.v1";

  function fromB64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  async function load() {
    var blob = await fetch("../data.json", { cache: "no-cache" }).then(function (r) { return r.json(); });
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
    if (saved && saved.salt === blob.salt) {
      try {
        var k = await crypto.subtle.importKey("raw", fromB64(saved.raw), "AES-GCM", false, ["decrypt"]);
        var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(blob.iv) }, k, fromB64(blob.ct));
        return JSON.parse(new TextDecoder().decode(pt));
      } catch (e) {}
    }
    location.replace("../?next=" + encodeURIComponent(location.pathname));
    return null;
  }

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
    split: split, groups: groups, matches: matches, icon: icon, pickle: pickle, open: openSheet, close: closeSheet
  };
})();
