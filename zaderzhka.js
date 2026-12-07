// Главная на телефоне (до 600 px): заголовок блока замирает под шапкой, а карточки под ним по очереди уходят наверх,
// заворачиваясь назад и растворяясь; когда ушла последняя, заголовок еще держится полэкрана-треть и только потом уезжает
// (Саша 07.12.2026, видео с телефона). Стили – zaderzhka.css. Компьютер и prefers-reduced-motion не трогаем.
(function () {
  var mq = matchMedia('(max-width: 599px)'), rm = matchMedia('(prefers-reduced-motion: reduce)'), root = document.documentElement;
  var TOP = 88; // как у прилипающего заголовка «Как мы помогаем» (uslugi-stopka.css)
  var B = [
    // «Мы справимся»: уходят абзац и три плитки, заголовок отпускаем, когда снизу подходит «Оценим шансы»
    { h: '.who .sh h2', it: '.who .sh p, .who .tiles3 > .tile', stop: '.who .dark' },
    // «Мы сами прошли этот путь»: «187», «Команда», «Официально / Конфиденциально»
    { h: '.us .sh h2', it: '.us .bento > .b, .us .b--trust' },
    // «Главные новости и материалы»: главный гайд, три статьи и кнопка
    { h: '.news > .wrap > h2', it: '.news .lead-art, .news .art, .news > .wrap .more' }
  ].map(function (b) { var h = document.querySelector(b.h); return h && { h: h, it: [].slice.call(document.querySelectorAll(b.it)), stop: b.stop && document.querySelector(b.stop) }; })
   .filter(function (b) { return b && b.it.length; });
  if (!B.length) return;
  var on = false, tops = [], z = 1, raf = 0;

  function zoom() { return parseFloat(getComputedStyle(root).getPropertyValue('--z')) || 1; }
  function clearItems() { B.forEach(function (b) { b.it.forEach(function (e) { e.removeAttribute('data-zv'); e.style.transform = ''; e.style.opacity = ''; e.style.pointerEvents = ''; }); }); }
  function reset() {
    clearItems();
    B.forEach(function (b) { b.h.classList.remove('zv-h', 'is-stuck'); b.h.style.marginBottom = ''; var n = b.it[0]; if (b.stop) { b.stop.style.marginTop = ''; n.style.marginTop = ''; } b.it[b.it.length - 1].style.marginBottom = ''; });
    root.classList.remove('zv-on');
  }

  function layout() {
    reset(); on = mq.matches && !rm.matches; if (!on) return;
    root.classList.add('zv-on'); z = zoom();
    // .sh без своей коробки не попадает в наблюдатель проявления (motion.js) – показываем сразу, заголовок проявляется сам
    B.forEach(function (b) { var sh = b.h.parentNode; if (sh.classList.contains('sh')) sh.classList.add('is-shown'); });
    var H = innerHeight / z, pause = Math.round(H * 0.22); // пауза: только заголовок, карточек под ним уже нет
    B.forEach(function (b) {
      b.h.classList.add('zv-h');
      if (b.stop) {
        // пустое место перед «Оценим шансы» – и заголовок отпускаем ровно тогда, когда до него доходит эта плашка (как у стопки услуг)
        var cs = getComputedStyle(b.stop), mt = parseFloat(cs.marginTop) || 0; b.stop.style.marginTop = (mt + pause) + 'px';
        var w = b.h.closest('.wrap'), wr = w.getBoundingClientRect(), pb = parseFloat(getComputedStyle(w).paddingBottom) || 0;
        var M = Math.max(0, Math.round((wr.bottom - b.stop.getBoundingClientRect().top) / z - pb + 64));
        var first = b.it[0], fm = parseFloat(getComputedStyle(first).marginTop) || 0;
        b.h.style.marginBottom = M + 'px'; first.style.marginTop = (fm - M) + 'px';
      } else {
        // последний элемент тянет блок вниз на паузу: заголовок стоит один, пока не подъедет следующий блок
        var last = b.it[b.it.length - 1], lm = parseFloat(getComputedStyle(last).marginBottom) || 0; last.style.marginBottom = (lm + pause) + 'px';
      }
    });
    measure(); tick();
  }
  // где карточки стоят без поворота (в координатах документа) – пересчет при изменении размеров (раскрыли плитку, догрузился шрифт)
  function measure() {
    if (!on) return; clearItems(); var y = scrollY;
    tops = B.map(function (b) { return b.it.map(function (e) { var r = e.getBoundingClientRect(); return [r.top + y, r.height]; }); });
  }
  function tick() {
    raf = 0; if (!on) return; var y = scrollY, s = TOP * z;
    B.forEach(function (b, k) {
      var r = b.h.getBoundingClientRect(), stuck = Math.abs(r.top - s) < 1.5;
      b.h.classList.toggle('is-stuck', stuck);
      var line = r.bottom;
      b.it.forEach(function (e, i) {
        var t = tops[k][i]; if (!t) return;
        // начинает заворачиваться чуть раньше, чем доходит до заголовка, и уходит постепенно: не быстрее, чем за 150 px прокрутки
        var d = line + 36 * z - (t[0] - y), p = d <= 0 ? 0 : Math.min(1, d / Math.max(150 * z, t[1] * 0.9));
        if (p <= 0) { if (e.hasAttribute('data-zv')) { e.removeAttribute('data-zv'); e.style.transform = ''; e.style.opacity = ''; e.style.pointerEvents = ''; } return; }
        var q = p * p * (3 - 2 * p); // плавный старт и конец
        e.setAttribute('data-zv', '');
        e.style.transform = 'perspective(900px) rotateX(' + (q * 62).toFixed(2) + 'deg) scale(' + (1 - q * 0.08).toFixed(4) + ')';
        e.style.opacity = Math.max(0, 1 - q * 1.1).toFixed(3);
        e.style.pointerEvents = q > 0.5 ? 'none' : '';
      });
    });
  }
  function req() { if (on && !raf) raf = requestAnimationFrame(tick); }

  var lastW = 0, lastH = 0;
  function maybe() { if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 120) { measure(); req(); return; } lastW = innerWidth; lastH = innerHeight; layout(); }
  addEventListener('scroll', req, { passive: true });
  addEventListener('resize', maybe);
  addEventListener('load', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  if (window.ResizeObserver) { var ro = new ResizeObserver(function () { if (on) { measure(); req(); } }); B.forEach(function (b) { ro.observe(b.h.closest('section') || b.h); }); }
  mq.addEventListener && mq.addEventListener('change', layout);
  lastW = innerWidth; lastH = innerHeight; layout();
})();
