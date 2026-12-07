// Главная на телефоне (до 600 px): заголовок блока замирает под шапкой, а карточки под ним, дойдя до его нижнего края, заворачиваются
// назад, как ложащаяся страница, и тают – под надпись не заезжают (Саша 07.12.2026, видео с телефона и правки вечером).
// Когда свернулась последняя, заголовок держится один еще пятую часть экрана и только потом уезжает; у «Мы справимся» – когда подходит «Оценим шансы».
// Само таяние ведет браузер (анимация от прокрутки в zaderzhka.css, класс zv-css); где он этого не умеет – тот же расчет здесь, по кадрам.
// Стили – zaderzhka.css. Компьютер и prefers-reduced-motion не трогаем.
(function () {
  var mq = matchMedia('(max-width: 599px)'), rm = matchMedia('(prefers-reduced-motion: reduce)'), root = document.documentElement;
  var TOP = 88; // как у прилипающего заголовка «Как мы помогаем» (uslugi-stopka.css)
  var css = !!(window.CSS && CSS.supports && CSS.supports('animation-range: exit-crossing 0% exit-crossing 100%'));
  var B = [
    // «Мы справимся»: тают абзац и три плитки, заголовок отпускаем, когда снизу подходит «Оценим шансы»
    { h: '.who .sh h2', it: '.who .sh p, .who .tiles3 > .tile', stop: '.who .dark' },
    // «Мы сами прошли этот путь»: «187», «Команда», «Официально / Конфиденциально»
    { h: '.us .sh h2', it: '.us .bento > .b, .us .b--trust' },
    // «Главные новости и материалы»: главный гайд, три статьи и кнопка
    { h: '.news > .wrap > h2', it: '.news .lead-art, .news .art, .news > .wrap .more' }
  ].map(function (b) { var h = document.querySelector(b.h); return h && { h: h, it: [].slice.call(document.querySelectorAll(b.it)), stop: b.stop && document.querySelector(b.stop) }; })
   .filter(function (b) { return b && b.it.length; });
  if (!B.length) return;
  var on = false, tops = [], z = 1, raf = 0, touched = [];

  function zoom() { return parseFloat(getComputedStyle(root).getPropertyValue('--z')) || 1; }
  function px(e, p) { return parseFloat(getComputedStyle(e)[p]) || 0; }
  // первый видимый элемент после заголовка (через обертки без своей коробки) – ему возвращаем запас, взятый нижним полем заголовка
  function nextBox(e) { for (var n = e; n; n = n.parentElement) { for (var s = n.nextElementSibling; s; s = s.nextElementSibling) { var d = getComputedStyle(s).display; if (d !== 'none' && d !== 'contents') return s; } if (!n.parentElement || getComputedStyle(n.parentElement).display !== 'contents') return null; } return null; }
  function clearItems() { B.forEach(function (b) { b.it.forEach(function (e) { e.removeAttribute('data-zv'); e.style.transform = ''; e.style.opacity = ''; e.style.pointerEvents = ''; }); }); }
  function reset() {
    clearItems(); touched.forEach(function (t) { t.s[t.p] = ''; }); touched = [];
    B.forEach(function (b) { b.h.classList.remove('zv-h'); b.it.forEach(function (e) { e.removeAttribute('data-zv-it'); e.style.removeProperty('--zv-in'); }); });
    root.classList.remove('zv-on', 'zv-css');
  }
  function setM(e, p, v) { touched.push({ s: e.style, p: p }); e.style[p] = v + 'px'; }

  function layout() {
    reset(); on = mq.matches && !rm.matches; if (!on) return;
    root.classList.add('zv-on'); if (css) root.classList.add('zv-css'); z = zoom();
    // .sh без своей коробки не попадает в наблюдатель проявления (motion.js) – показываем сразу
    B.forEach(function (b) { var sh = b.h.parentNode; if (sh.classList.contains('sh')) sh.classList.add('is-shown'); });
    var H = innerHeight / z, pause = Math.round(H * 0.2);
    B.forEach(function (b) {
      b.h.classList.add('zv-h');
      var line = TOP + b.h.offsetHeight; // низ прилипшего заголовка, px макета
      b.it.forEach(function (e) { e.setAttribute('data-zv-it', ''); e.style.setProperty('--zv-in', line + 'px'); });
      var w = b.h.closest('.wrap'), wb = function () { return w.getBoundingClientRect().bottom / z - px(w, 'paddingBottom'); }, M;
      if (b.stop) {
        // пустое место перед «Оценим шансы» и отпускаем заголовок, когда до него доходит эта плашка (запас 64 – фото плашки выступает вверх)
        setM(b.stop, 'marginTop', px(b.stop, 'marginTop') + pause);
        M = Math.round(wb() - b.stop.getBoundingClientRect().top / z + 64);
      } else {
        // отпускаем, когда последняя карточка целиком свернулась и прошла еще паузу
        var last = b.it[b.it.length - 1], K = wb() - last.getBoundingClientRect().bottom / z;
        M = Math.round(K - pause); if (M < 0) { setM(last, 'marginBottom', px(last, 'marginBottom') - M); M = 0; }
      }
      if (M > 0) { var n = nextBox(b.h); if (n) { var nm = px(n, 'marginTop'); setM(b.h, 'marginBottom', M); setM(n, 'marginTop', nm - M); } }
    });
    if (!css) { measure(); tick(); }
  }
  // запасной путь без анимаций от прокрутки: где карточки стоят без поворота (в координатах документа)
  function measure() {
    if (!on || css) return; clearItems(); var y = scrollY;
    tops = B.map(function (b) { return b.it.map(function (e) { var r = e.getBoundingClientRect(); return [r.top + y, r.height]; }); });
  }
  function tick() {
    raf = 0; if (!on || css) return; var y = scrollY, s = TOP * z;
    B.forEach(function (b, k) {
      var line = Math.max(s, b.h.getBoundingClientRect().top) + b.h.offsetHeight * z;
      b.it.forEach(function (e, i) {
        var t = tops[k][i]; if (!t) return;
        var p = Math.min(1, Math.max(0, (line - (t[0] - y)) / t[1]));
        if (p <= 0) { if (e.hasAttribute('data-zv')) { e.removeAttribute('data-zv'); e.style.transform = ''; e.style.opacity = ''; e.style.pointerEvents = ''; } return; }
        e.setAttribute('data-zv', ''); // как @keyframes zv-out: видимая высота = часть карточки ниже заголовка
        e.style.transform = 'perspective(1100px) rotateX(' + (Math.acos(1 - p) * 180 / Math.PI).toFixed(2) + 'deg)';
        e.style.opacity = Math.max(0, 1 - p / 0.85).toFixed(3);
        e.style.pointerEvents = p > 0.5 ? 'none' : '';
      });
    });
  }
  function req() { if (on && !css && !raf) raf = requestAnimationFrame(tick); }

  var lastW = 0, lastH = 0;
  function maybe() { if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 120) { measure(); req(); return; } lastW = innerWidth; lastH = innerHeight; layout(); }
  addEventListener('scroll', req, { passive: true });
  addEventListener('resize', maybe);
  addEventListener('load', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  if (window.ResizeObserver && !css) { var ro = new ResizeObserver(function () { if (on) { measure(); req(); } }); B.forEach(function (b) { ro.observe(b.h.closest('section') || b.h); }); }
  mq.addEventListener && mq.addEventListener('change', layout);
  lastW = innerWidth; lastH = innerHeight; layout();
})();
