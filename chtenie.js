/* Сколько читают страницу, куда жмут и откуда пришли: без cookie у посетителей, хранилищ и номера человека, только в CRM asilohelp.
 * Исходник счетчика (с 06.12.2026 здесь, раньше – строка READ_JS в asilohelp-site/tools/perenos.py). На бой ставит перенос:
 * <script defer src="/chtenie.js?v=4"> перед </body> каждой страницы. На тестовом адресе (github.io) ничего не считает.
 * Прием – asilo-bot src/siteread.ts, отчеты – CRM «Сайт → Обзор / Статьи / Поведение».
 *
 * /site/read (при уходе, сворачивании и сразу после нажатия кнопки в бота):
 *   i – случайный номер этого просмотра (живет только в открытой странице), p – адрес, s – секунды активного чтения,
 *   d – до скольки % дочитал, v – экран m/t/d, b – сколько раз нажал кнопку в бота,
 *   r – откуда пришли на страницу: только хост из document.referrer, без пути и параметров ('' – браузер источник не сообщил),
 *   u – utm_source из адреса страницы, t – 1 в браузере команды (cookie asilo_team ставит вход в CRM).
 * /site/click (пачкой, не больше 25): где нажали и что – для сводной карты кликов, без номера просмотра; те же r, u, t.
 * Кнопки в бота (t.me/ASILOhelperBot) – на всех страницах и во всех местах (шапка, подвал, нижнее меню, блоки статей,
 * выпадающее «Услуги»): нажатие уходит сразу, не дожидаясь ухода со страницы, через sendBeacon, а если браузер его
 * не принял – через fetch keepalive. Так нажатие не теряется, когда Telegram сразу забирает экран.
 */
(function () {
  if (window.__asiloRead) return; // подключили дважды – считаем один раз
  window.__asiloRead = 1;
  var CRM = "https://crm.asilohelp.com";
  var framed = true;
  try { framed = window.top !== window.self; } catch (e) {}
  if (framed) return heat();
  if (!/^(www\.)?asilohelp\.com$/.test(location.hostname)) return; // тестовый адрес и локальная сборка не считаются
  // не считаем: автоматические браузеры (проверки, роботы) и браузер, где открыли служебную ссылку ?nocount=1
  var q = location.search, off = false;
  try {
    if (/[?&]nocount=1\b/.test(q)) localStorage.setItem("asilo_nocount", "1");
    if (/[?&]nocount=0\b/.test(q)) localStorage.removeItem("asilo_nocount");
    off = localStorage.getItem("asilo_nocount") === "1";
  } catch (e) {}
  if (/[?&]nocount=[01]\b/.test(q)) note(off ? "Этот браузер не считается в статистике сайта" : "Этот браузер снова считается в статистике сайта");
  if (off || navigator.webdriver || /HeadlessChrome|Lighthouse|PageSpeed|Playwright|bot\b|crawl|spider/i.test(navigator.userAgent)) return;
  if (!navigator.sendBeacon && !window.fetch) return;

  // откуда пришли: только хост, без пути и параметров; метка utm_source из ссылки; браузер команды
  var ref = "", utm = "", team = /(?:^|;\s*)asilo_team=1(?:;|$)/.test(document.cookie) ? 1 : 0;
  try { ref = document.referrer ? new URL(document.referrer).hostname.toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 64) : ""; } catch (e) {}
  try { utm = (new URLSearchParams(q).get("utm_source") || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 32); } catch (e) {}
  function from(o) { o.r = ref; if (utm) o.u = utm; if (team) o.t = 1; return o; }

  var id = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  var act = 0, last = Date.now(), tick = Date.now(), max = 0, sent = "", bot = 0, buf = [], total = 0, lastBot = ["", 0];
  function dev() { var w = innerWidth; return w <= 480 ? "m" : w <= 1100 ? "t" : "d"; }
  function seen() { last = Date.now(); }
  function depth() {
    var el = document.querySelector(".prose"), d; // текст статьи; на остальных страницах – вся страница
    if (el) {
      var r = el.getBoundingClientRect();
      d = r.height > 0 ? Math.round((innerHeight - r.top) / r.height * 100) : 100;
    } else {
      var h = document.documentElement;
      d = h.scrollHeight > 0 ? Math.round(((scrollY || h.scrollTop) + innerHeight) / h.scrollHeight * 100) : 100;
    }
    d = Math.max(0, Math.min(100, d));
    if (d > max) max = d;
  }
  ["scroll", "pointerdown", "pointermove", "keydown", "touchstart", "wheel"].forEach(function (e) { addEventListener(e, seen, { passive: true }); });
  addEventListener("scroll", depth, { passive: true });
  setInterval(function () {
    var n = Date.now();
    if (document.visibilityState === "visible" && n - last < 30000) act += Math.min(n - tick, 2000); // фоновая вкладка тикает реже – не досчитываем ее время
    tick = n;
  }, 1000);
  // отправка: sendBeacon, а если не принял (очередь полна, нет его) – fetch keepalive; cookie на crm.asilohelp.com браузер приложит сам
  function beacon(path, o) {
    var body = JSON.stringify(o), ok = false;
    try { ok = !!navigator.sendBeacon && navigator.sendBeacon(CRM + path, new Blob([body], { type: "text/plain" })); } catch (e) {}
    if (!ok && window.fetch) try {
      fetch(CRM + path, { method: "POST", body: body, keepalive: true, mode: "no-cors", credentials: "include", headers: { "Content-Type": "text/plain" } })["catch"](function () {});
    } catch (e) {}
  }
  function flush() {
    if (!buf.length) return;
    beacon("/site/click", from({ p: location.pathname, v: dev(), c: buf.splice(0, 25) }));
    if (buf.length) flush();
  }
  function send() {
    flush();
    var s = Math.round(act / 1000);
    if (bot && s < 1) s = 1; // нажали «в бота» в первую секунду – просмотр все равно считаем
    var k = s + "/" + bot;
    if (s < 1 || k === sent) return;
    sent = k; depth();
    beacon("/site/read", from({ i: id, p: location.pathname, s: s, d: max, v: dev(), b: bot }));
  }
  // куда нажали: селектор элемента (от ближайшего id), точка внутри него и подпись – без текста полей ввода
  function clean(t, n) { return String(t || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n); }
  function sel(el) {
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      if (el.id && /^[A-Za-z][\w-]{0,40}$/.test(el.id)) { parts.unshift("#" + el.id); return parts.join(">"); }
      var i = 1, s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName) i++;
      parts.unshift(el.tagName.toLowerCase() + ":nth-of-type(" + i + ")");
      el = el.parentElement;
    }
    parts.unshift("body");
    var r = parts.join(">");
    return r.length > 400 || !/^(#[A-Za-z][\w-]{0,40}|body)(>[a-z][a-z0-9-]{0,30}:nth-of-type\(\d{1,4}\)){0,30}$/.test(r) ? "" : r;
  }
  function what(t) {
    var a = t.closest("a[href]");
    if (a) {
      var u; try { u = new URL(a.href, location.href); } catch (e) { return ["x:", a]; }
      if (/(^|\.)t\.me$/.test(u.hostname) && /^\/asilohelperbot\/?$/i.test(u.pathname)) return ["bot:" + (u.searchParams.get("start") || "").replace(/[^\w-]/g, "").slice(0, 64), a, 1];
      if (u.hostname === location.hostname) return ["a:" + (u.pathname + u.hash).replace(/[^\w\/#.%-]/g, "").slice(0, 160), a];
      return ["x:" + (u.hostname + u.pathname).replace(/[^\w.\/%-]/g, "").slice(0, 160), a];
    }
    var b = t.closest("button,summary,label,[role=button],[onclick]");
    if (b) return ["b:" + clean(b.getAttribute("aria-label") || b.innerText || b.textContent, 80), b];
    if (t.closest("input,textarea,select,[contenteditable]")) return ["b:поле ввода", t];
    var el = t.closest("svg") || t, txt = el.tagName === "IMG" ? "картинка " + (el.alt || "") : (el.innerText || el.textContent);
    return ["n:" + clean(txt, 80), el];
  }
  function onClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var w = what(t), isBot = !!w[2], now = Date.now();
    if (isBot) {
      // одно нажатие в нижнем меню телефона приходит дважды (меню само «нажимает» ссылку) – второе в течение секунды не считаем
      if (lastBot[0] === w[0] && now - lastBot[1] < 1000) return;
      lastBot = [w[0], now]; bot++;
    }
    // клики для карты: настоящие нажатия; кнопки в бота – всегда (и с клавиатуры, и из нижнего меню), точка – центр кнопки, если ее нет
    if ((e.detail > 0 || isBot) && total < 120) {
      total++;
      var r = w[1].getBoundingClientRect(), de = document.documentElement, W = de.scrollWidth || 1, H = de.scrollHeight || 1;
      var real = e.detail > 0 || e.clientX || e.clientY, cx = real ? e.clientX : r.left + r.width / 2, cy = real ? e.clientY : r.top + r.height / 2;
      var fx = function (v) { return Math.max(0, Math.min(1000, Math.round(v))); };
      buf.push([sel(w[1]), r.width ? fx((cx - r.left) / r.width * 1000) : 500, r.height ? fx((cy - r.top) / r.height * 1000) : 500,
        fx((cx + scrollX) / W * 1000), Math.max(0, Math.min(10000, Math.round((cy + scrollY) / H * 10000))), w[0]]);
    }
    if (isBot || buf.length >= 25) send();
  }
  document.addEventListener("click", onClick, true);
  // средняя кнопка мыши открывает ссылку в новой вкладке – это тоже переход в бота
  document.addEventListener("auxclick", function (e) { if (e.button === 1) onClick(e); }, true);
  addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") send(); });
  addEventListener("pagehide", send);
  depth();

  function note(t) {
    function show() {
      var n = document.createElement("div");
      n.textContent = t; n.setAttribute("role", "status");
      n.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:#1e1e22;color:#fff;" +
        "font:500 14px/1.4 system-ui,sans-serif;padding:12px 18px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:90vw;text-align:center";
      document.body.appendChild(n); setTimeout(function () { n.remove(); }, 6000);
    }
    document.body ? show() : addEventListener("DOMContentLoaded", show);
  }

  // карта кликов в CRM: страница открыта в рамке crm.asilohelp.com, CRM присылает точки [селектор, x, y, x страницы, y страницы, сколько]
  function heat() {
    var dots = [], box = null;
    function place() {
      if (!document.body) return;
      if (!box) {
        box = document.createElement("div");
        box.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:visible;z-index:2147483647;pointer-events:none";
        document.body.appendChild(box);
      }
      var de = document.documentElement, W = de.scrollWidth, H = de.scrollHeight, top = 1, html = "";
      var bs = getComputedStyle(document.body).position !== "static" ? document.body.getBoundingClientRect() : { left: -scrollX, top: -scrollY };
      dots.forEach(function (d) { if (d[5] > top) top = d[5]; });
      dots.forEach(function (d) {
        var x = d[3] / 1000 * W, y = d[4] / 10000 * H, el = null;
        try { el = d[0] ? document.querySelector(d[0]) : null; } catch (e) {}
        if (el) {
          var r = el.getBoundingClientRect();
          if (r.width || r.height) { x = r.left + scrollX + d[1] / 1000 * r.width; y = r.top + scrollY + d[2] / 1000 * r.height; }
        }
        x -= bs.left + scrollX; y -= bs.top + scrollY;
        var k = Math.sqrt(d[5] / top), s = Math.round(22 + 34 * k);
        html += '<i style="position:absolute;left:' + (x - s / 2).toFixed(1) + "px;top:" + (y - s / 2).toFixed(1) + "px;width:" + s + "px;height:" + s +
          "px;border-radius:50%;background:radial-gradient(circle,rgba(" + (k > 0.5 ? "230,40,30" : "245,140,20") + "," + (0.45 + 0.45 * k).toFixed(2) +
          ") 0,rgba(245,140,20,0) 70%)\" title=\"" + Number(d[5]) + '"></i>';
      });
      box.innerHTML = html;
    }
    addEventListener("message", function (e) {
      if (e.origin !== CRM || !e.data || e.data.t !== "heat" || !Array.isArray(e.data.c)) return;
      dots = e.data.c.filter(function (d) { return Array.isArray(d) && d.length === 6; });
      place(); setTimeout(place, 800); setTimeout(place, 2500);
    });
    addEventListener("resize", function () { if (dots.length) place(); });
    try { parent.postMessage({ t: "heat-ready" }, CRM); } catch (e) {}
  }
})();
