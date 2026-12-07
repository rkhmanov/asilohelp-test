/* Лендинг «Сопровождение» (support.html): анимации при прокрутке.
   Все необязательное: без скрипта страница читается целиком (см. sopr-wow.css). */
(function () {
  var root = document.documentElement;
  var still = root.classList.contains('shot') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  var wide = function () { return innerWidth >= 1100; };
  var $ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  // появление заголовков
  var ins = $('[data-wow-in]');
  if (still || !('IntersectionObserver' in window)) ins.forEach(function (e) { e.classList.add('is-in'); });
  else {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }); }, { threshold: 0.15 });
    ins.forEach(function (e) { io.observe(e); });
    // то, что уже в окне при загрузке, показываем сразу
    requestAnimationFrame(function () { ins.forEach(function (e) { var r = e.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) e.classList.add('is-in'); }); });
  }

  // строка поиска «печатает» запросы
  var ty = document.querySelector('[data-wow-type]');
  if (ty && !still) {
    var list = ty.getAttribute('data-wow-type').split('|').map(function (t) { return t.replace(/(^| )([а-яё]{1,2}) /gi, '$1$2\u00A0'); }), li = 0, ci = list[0].length, dir = -1, wait = 40;
    setInterval(function () {
      if (document.hidden) return;
      if (wait > 0) { wait--; return; }
      ci += dir;
      if (ci <= 0) { ci = 0; dir = 1; li = (li + 1) % list.length; }
      if (ci >= list[li].length) { ci = list[li].length; dir = -1; wait = 36; }
      ty.textContent = list[li].slice(0, ci);
    }, 55);
  }

  // текст, который проявляется по словам
  var fill = document.querySelector('[data-wow-fill]'), words = [];
  if (fill) {
    $('p', fill).forEach(function (p) {
      var parts = p.innerHTML.split(/ +/);
      p.innerHTML = parts.map(function (w) { return '<span class="w-word">' + w + '</span>'; }).join(' ');
    });
    words = $('.w-word', fill);
    if (still) words.forEach(function (w) { w.classList.add('is-on'); });
  }

  var navs = $('.w-case__nav li'), pans = $('.w-case__panels .w-pan');
  var items = $('[data-wow-item]'), bills = $('[data-wow-bill]');
  var steps = $('.w-step');

  // липкая стопка шагов. Компьютер: карточка прилипает под шапкой, только если целиком помещается в окно.
  // Телефон и планшет: карточка тоже встает под шапкой, следующая наезжает на нее; та, что выше окна, сначала доезжает до своего низа.
  // Высоту окна берем со спрятанными панелями браузера (100lvh), чтобы стопка не прыгала, когда панели уезжают.
  var probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100lvh;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  function fit() {
    var z = parseFloat(getComputedStyle(root).getPropertyValue('--z')) || 1;
    if (wide()) {
      var vh = innerHeight / z;
      // лесенка с ровным шагом: k-я прилипающая карточка встает на 96 + 64k. Когда карточка под своими полосками
      // не помещается в окно, вся лесенка плавно уезжает вверх (ladder), шаг между полосками остается 64.
      lad = [];
      steps.forEach(function (s) { s.classList.remove('is-stack', 'is-sticky'); s.style.removeProperty('--stk'); });
      if (run) run.style.cssText = (!still && s4.offsetHeight + 96 + 16 <= vh) ? 'height:' + RUN + 'px' : 'display:none';
      if (hold) hold.style.cssText = still ? 'display:none' : 'height:' + HOLD + 'px';
      var lt = lst ? lst.offsetTop : 0;
      steps.forEach(function (s) {
        var h = s.offsetHeight; if (still || h + 96 + 16 > vh) return;
        var base = 96 + lad.length * 64;
        lad.push({ s: s, h: h, base: base, need: Math.max(0, base + h + 16 - vh), nat: s.offsetTop - lt });
      });
      lad.forEach(function (c) { c.s.classList.add('is-sticky'); });
      ladder();
      return;
    }
    lad = []; if (run) run.style.cssText = 'display:none'; if (hold) hold.style.cssText = 'display:none';
    var low = (probe.offsetHeight || innerHeight) / z - (innerWidth <= 480 ? 84 : 16), last = steps.length - 1;
    steps.forEach(function (s, i) {
      var on = !still && i !== last;
      s.classList.remove('is-sticky'); s.classList.toggle('is-stack', on);
      // карточка встает под шапкой со сдвигом на край; если она выше окна – замирает, показав свой низ
      if (on) s.style.setProperty('--stk', Math.round(Math.min(88 + i * 8, low - s.offsetHeight)) + 'px'); else s.style.removeProperty('--stk');
    });
  }

  // HOLD – сколько страница еще крутится, пока собранная стопка стоит на месте; RUN – запас прокрутки под слайды кейса (пустые блоки после шага 4 и в конце списка: отступ у липкой карточки или у списка браузер в расчет не берет)
  var lad = [], lst = steps.length ? steps[0].parentNode : null, s4 = document.getElementById('step-4'), HOLD = 320, RUN = 800, pick = -1;
  var run = null, hold = null;
  if (lst && s4) { run = document.createElement('div'); hold = document.createElement('div'); run.setAttribute('aria-hidden', 'true'); hold.setAttribute('aria-hidden', 'true'); run.style.display = hold.style.display = 'none'; lst.insertBefore(run, s4.nextSibling); lst.appendChild(hold); }
  function slide(n) { navs.forEach(function (e, i) { e.classList.toggle('is-on', i === n); }); pans.forEach(function (e, i) { e.classList.toggle('is-on', i === n); }); }
  function ladder() {
    if (!lst) return;
    var z = parseFloat(getComputedStyle(root).getPropertyValue('--z')) || 1, vh = innerHeight / z;
    var r = lst.getBoundingClientRect(), zr = lst.offsetHeight ? r.height / lst.offsetHeight : 1, top = r.top / (zr || 1), bot = r.bottom / (zr || 1), S = 0, c4 = null;
    lad.forEach(function (c) { if (c.s === s4) c4 = c; if (!c.need) return; var k = (vh - (top + c.nat)) / (vh - (c.base - c.need)); S = Math.max(S, c.need * Math.max(0, Math.min(1, k))); });
    // блок шагов кончился: вся стопка уезжает вверх одним куском, а не карточка за карточкой
    var last = lad[lad.length - 1], E = last ? Math.max(0, last.base - S + last.h - bot) : 0;
    lad.forEach(function (c) { c.s.style.setProperty('--stk', (c.base - S - E).toFixed(1) + 'px'); });
    // слайды кейса: карточка прилипла – считаем, сколько прокручено под ней; не прилипла – по ее пути через окно
    if (pans.length && s4 && pick < 0) {
      var k4;
      if (c4) k4 = ((c4.base - S) - (top + c4.nat)) / (RUN - 80);
      else { var b = s4.getBoundingClientRect(); k4 = (vh * 0.75 - b.top / (zr || 1)) / (s4.offsetHeight + vh * 0.25); }
      slide(Math.max(0, Math.min(pans.length - 1, Math.floor(k4 * pans.length))));
    }
  }
  // по нажатию на пункт слайд открывается сам и остается, пока карточка не уйдет с экрана
  navs.forEach(function (e, i) { e.addEventListener('click', function () { if (!wide()) return; pick = i; slide(i); }); });
  if (s4 && 'IntersectionObserver' in window) new IntersectionObserver(function (es) { if (!es[0].isIntersecting) pick = -1; }).observe(s4);

  var tick = false;
  function frame() {
    tick = false;
    var vh = innerHeight;
    if (wide()) ladder();
    if (words.length && !still) {
      var r = fill.getBoundingClientRect();
      var k = (vh * 0.78 - r.top) / (r.height + vh * 0.3);
      var n = Math.round(Math.max(0, Math.min(1, k)) * words.length);
      for (var i = 0; i < words.length; i++) words[i].classList.toggle('is-on', i < n);
    }
    if (items.length) {
      items.forEach(function (it, i) { var b = it.getBoundingClientRect(); if (bills[i]) bills[i].classList.toggle('is-on', still || b.top < vh * 0.72); });
    }
  }
  function onScroll() { if (!tick) { tick = true; requestAnimationFrame(frame); } }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', function () { fit(); onScroll(); });
  addEventListener('load', function () { fit(); frame(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  fit(); frame();
})();
