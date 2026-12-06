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

  var pars = $('[data-wow-par]'), gives = document.querySelector('.w-gives');
  var navs = $('.w-case__nav li'), pans = $('.w-case__panels .w-pan');
  var items = $('[data-wow-item]'), bills = $('[data-wow-bill]');
  var steps = $('.w-step');

  // липкая стопка шагов. Компьютер: карточка прилипает под шапкой, только если целиком помещается в окно.
  // Телефон и планшет: карточки выше окна, поэтому каждая доезжает до своего низа, замирает, и следующая наезжает на нее.
  // Высоту окна берем со спрятанными панелями браузера (100lvh), чтобы стопка не прыгала, когда панели уезжают.
  var probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100lvh;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  function fit() {
    var z = parseFloat(getComputedStyle(root).getPropertyValue('--z')) || 1;
    if (wide()) {
      var vh = innerHeight / z;
      steps.forEach(function (s, i) { s.classList.remove('is-stack'); s.style.removeProperty('--stk'); s.classList.toggle('is-sticky', s.offsetHeight + 96 + i * 10 + 16 <= vh); });
      return;
    }
    var low = (probe.offsetHeight || innerHeight) / z - (innerWidth <= 480 ? 84 : 16), last = steps.length - 1;
    // включаем только целиком: все карточки, кроме последней, должны быть выше свободной части окна
    var on = !still && steps.length > 1 && steps.every(function (s, i) { return i === last || s.offsetHeight + 88 > low; });
    steps.forEach(function (s, i) {
      s.classList.remove('is-sticky');
      s.classList.toggle('is-stack', on && i !== last);
      if (on && i !== last) s.style.setProperty('--stk', Math.round(low - s.offsetHeight) + 'px'); else s.style.removeProperty('--stk');
    });
  }

  var tick = false;
  function frame() {
    tick = false;
    var vh = innerHeight;
    if (words.length && !still) {
      var r = fill.getBoundingClientRect();
      var k = (vh * 0.78 - r.top) / (r.height + vh * 0.3);
      var n = Math.round(Math.max(0, Math.min(1, k)) * words.length);
      for (var i = 0; i < words.length; i++) words[i].classList.toggle('is-on', i < n);
    }
    if (gives && !still && wide()) {
      var g = gives.getBoundingClientRect();
      if (g.bottom > 0 && g.top < vh) {
        var d = (g.top + g.height / 2 - vh / 2);
        pars.forEach(function (p) { p.style.translate = '0 ' + (d * parseFloat(p.getAttribute('data-wow-par'))).toFixed(1) + 'px'; });
      }
    }
    if (pans.length && wide()) {
      var best = 0, bd = 1e9;
      pans.forEach(function (p, i) { var b = p.getBoundingClientRect(); var dd = Math.abs(b.top + b.height / 2 - vh / 2); if (dd < bd) { bd = dd; best = i; } });
      navs.forEach(function (n2, i) { n2.classList.toggle('is-on', i === best); });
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
