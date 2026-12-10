// Главная на телефоне (до 600 px): заголовок блока замирает под шапкой, а карточки под ним уезжают под него обычной прокруткой;
// у кромки заголовка верхний край карточки сильно скругляется и уходит под текст (Саша 10.12.2026; раньше карточка целиком
// поворачивалась и таяла – шло рывками). Скрипт только расставляет, где заголовок отпустить, и ставит класс zv-stuck, пока он прилип.
// Когда ушла последняя карточка, заголовок держится один еще пятую часть экрана и только потом уезжает; у «Мы справимся» – когда подходит «Оценим шансы».
// Стили – zaderzhka.css. Компьютер и prefers-reduced-motion не трогаем.
(function () {
  var mq = matchMedia('(max-width: 599px)'), rm = matchMedia('(prefers-reduced-motion: reduce)'), root = document.documentElement;
  var TOP = 88; // как у прилипающего заголовка «Как мы помогаем» (uslugi-stopka.css)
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
  var on = false, z = 1, raf = 0, touched = [];

  function zoom() { return parseFloat(getComputedStyle(root).getPropertyValue('--z')) || 1; }
  function px(e, p) { return parseFloat(getComputedStyle(e)[p]) || 0; }
  // первый видимый элемент после заголовка (через обертки без своей коробки) – ему возвращаем запас, взятый нижним полем заголовка
  function nextBox(e) { for (var n = e; n; n = n.parentElement) { for (var s = n.nextElementSibling; s; s = s.nextElementSibling) { var d = getComputedStyle(s).display; if (d !== 'none' && d !== 'contents') return s; } if (!n.parentElement || getComputedStyle(n.parentElement).display !== 'contents') return null; } return null; }
  function reset() {
    touched.forEach(function (t) { t.s[t.p] = ''; }); touched = [];
    B.forEach(function (b) { b.h.classList.remove('zv-h', 'zv-stuck'); b.h.style.removeProperty('--zv-bg'); b.st = null; b.it.forEach(function (e) { e.classList.remove('zv-gone'); e._zvg = null; }); });
    root.classList.remove('zv-on');
  }
  function setM(e, p, v) { touched.push({ s: e.style, p: p }); e.style[p] = v + 'px'; }

  function layout() {
    reset(); on = mq.matches && !rm.matches; if (!on) return;
    root.classList.add('zv-on'); z = zoom();
    // .sh без своей коробки не попадает в наблюдатель проявления (motion.js) – показываем сразу
    B.forEach(function (b) { var sh = b.h.parentNode; if (sh.classList.contains('sh')) sh.classList.add('is-shown'); });
    var H = innerHeight / z, pause = Math.round(H * 0.2);
    B.forEach(function (b) {
      b.h.classList.add('zv-h'); b.h.style.setProperty('--zv-bg', bg(b.h));
      b.sh = b.it.some(function (e) { return getComputedStyle(e).boxShadow !== 'none'; });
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
    tick();
  }
  // цвет фона под заголовком – первый непрозрачный фон вверх по дереву (сейчас везде белый)
  function bg(e) { for (var n = e; n; n = n.parentElement) { var c = getComputedStyle(n).backgroundColor; if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c; } return '#fff'; }
  // заголовок прилип – включаем фон над кромкой и скругленные углы под ней; меняем класс только когда состояние сменилось
  function tick() {
    raf = 0; if (!on) return; var s = TOP * z + 0.5;
    B.forEach(function (b) {
      var r = b.h.getBoundingClientRect(), st = r.top <= s; if (st !== b.st) { b.st = st; b.h.classList.toggle('zv-stuck', st); }
      // карточка целиком ушла под заголовок – убираем ее тень, иначе хвост тени остается серой дугой под кромкой
      if (b.sh) b.it.forEach(function (e) { var g = st && e.getBoundingClientRect().bottom <= r.bottom + 1; if (g !== e._zvg) { e._zvg = g; e.classList.toggle('zv-gone', g); } });
    });
  }
  function req() { if (on && !raf) raf = requestAnimationFrame(tick); }

  var lastW = 0, lastH = 0;
  function maybe() { if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 120) { req(); return; } lastW = innerWidth; lastH = innerHeight; layout(); }
  addEventListener('scroll', req, { passive: true });
  addEventListener('resize', maybe);
  addEventListener('load', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  mq.addEventListener && mq.addEventListener('change', layout);
  lastW = innerWidth; lastH = innerHeight; layout();
})();
