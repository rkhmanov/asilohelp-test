// Страница входа (login.html, 17.12.2026) – «жидкая» смена форм, повторяет рилс «Liquid login form» (Code & Chill).
// Как устроено (замерено по кадрам рилса, 14 кадров совпали с расчетом на 97,8–99,6 % пикселей):
// • Карточка белая, по ней едет одна бордовая полоса с двумя волнистыми краями. Карточка поделена на 10 строк,
//   у каждой строки свой край; в покое край уже изогнут (EDGE). Клик – полоса едет на всю ширину (TRAVEL 1,12):
//   передний край съедает белое, следом задний открывает новое белое, в середине белое видно с двух сторон.
// • Строки стартуют не вместе: задержки – плавная волна из двух синусоид со случайными фазами (offsets),
//   соседние строки едут вместе, и край гнется, а не рвется. Ход строки 0,965 с, разброс старта 0,3 с,
//   cubic-bezier(.62,0,.39,1), без перелета.
// • Тексты и картинка с полосой не едут: старая форма уходит вверх по очереди, картинка гаснет и сжимается,
//   новая картинка растет с 70 %, новая форма поднимается снизу по очереди, пока полоса еще едет.
// На телефоне (до 760 px) то же самое по вертикали: белая сторона – полоса сверху или снизу.
(function () {
  var card = document.getElementById('vhod');
  if (!card) return;
  var band = card.querySelector('.vh-band');
  var mqPhone = window.matchMedia('(max-width: 760px)');
  var mqCalm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var root = document.documentElement;

  var N = 10;
  var EDGE = [0.405, 0.491, 0.565, 0.608, 0.615, 0.598, 0.571, 0.547, 0.535, 0.539]; // край в покое, доля ширины
  var TRAVEL = 1.12, DUR = 0.965, STAGGER = 0.30, WAVE_AT = 0.45;
  var EASE_OUT = 'cubic-bezier(.22,1,.36,1)', EASE_IN = 'cubic-bezier(.55,0,1,.45)';
  var mode = location.hash === '#crm' ? 'crm' : 'kab';
  var busy = false;

  function edgeRest(i) { return mqPhone.matches ? 0.2 + (EDGE[i] - 0.405) * 0.5 : EDGE[i]; }

  // Задержки строк 0..1: каждый раз новые, но плавные от строки к строке
  function offsets() {
    var a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI * 2, raw = [], i;
    for (i = 0; i < N; i++) raw.push(0.65 * Math.sin(a + i * 0.62) + 0.35 * Math.sin(b + i * 1.45));
    var lo = Math.min.apply(null, raw), hi = Math.max.apply(null, raw);
    return raw.map(function (v) { return hi === lo ? 0.5 : (v - lo) / (hi - lo); });
  }
  // cubic-bezier(.62,0,.39,1) – как у полосы в рилсе
  function ease(u) {
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    var x1 = 0.62, y1 = 0, x2 = 0.39, y2 = 1, lo = 0, hi = 1, m = u;
    for (var k = 0; k < 24; k++) {
      m = (lo + hi) / 2;
      var x = 3 * (1 - m) * (1 - m) * m * x1 + 3 * (1 - m) * m * m * x2 + m * m * m;
      if (x < u) lo = m; else hi = m;
    }
    return 3 * (1 - m) * (1 - m) * m * y1 + 3 * (1 - m) * m * m * y2 + m * m * m;
  }
  // s = 0 – полоса у формы кабинета (справа/снизу), s = 1 – у формы CRM (слева/сверху)
  function edges(sOf) {
    var e = [];
    for (var i = 0; i < N; i++) { var d = TRAVEL * sOf(i), r = edgeRest(i); e.push([r - d, 1 - r + TRAVEL - d]); }
    return e;
  }
  function curve(p, start) {
    var f = function (v) { return v.toFixed(1); };
    var d = (start ? 'M' : 'L') + f(p[0][0]) + ' ' + f(p[0][1]);
    for (var j = 0; j < p.length - 1; j++) {
      var a = p[j - 1] || p[j], b = p[j], q = p[j + 1], c = p[j + 2] || q;
      d += 'C' + f(b[0] + (q[0] - a[0]) / 6) + ' ' + f(b[1] + (q[1] - a[1]) / 6) + ' ' + f(q[0] - (c[0] - b[0]) / 6) + ' ' +
        f(q[1] - (c[1] - b[1]) / 6) + ' ' + f(q[0]) + ' ' + f(q[1]);
    }
    return d;
  }
  function draw(e) {
    var phone = mqPhone.matches, W = card.clientWidth, H = card.clientHeight;
    var L = phone ? H : W, C = phone ? W : H, A = [], B = [];
    for (var i = 0; i < N; i++) {
      var c = i === 0 ? -4 : i === N - 1 ? C + 4 : C * i / (N - 1);
      var lo = Math.max(-4, e[i][0] * L), hi = Math.min(L + 4, e[i][1] * L);
      A.push(phone ? [c, lo] : [lo, c]); B.push(phone ? [c, hi] : [hi, c]);
    }
    band.style.clipPath = 'path("' + curve(A, true) + curve(B.reverse(), false) + 'Z")';
  }
  function drawRest() { if (!busy) draw(edges(function () { return mode === 'crm' ? 1 : 0; })); }

  // ── элементы ──
  function parts(m) {
    var art = card.querySelector('[data-art="' + m + '"]');
    return {
      items: [].slice.call(card.querySelectorAll('[data-form="' + m + '"] [data-it]')),
      logo: art.querySelector('.vh-art__logo'), copy: art.querySelector('.vh-art__copy'), pic: art.querySelector('.vh-art__pic'),
      stickers: [].slice.call(art.querySelectorAll('.vh-st, .vh-ball'))
    };
  }
  var running = [];
  function anim(el, frames, delay, dur, easing) {
    var a = el.animate(frames, { delay: delay * 1000, duration: dur * 1000, easing: easing, fill: 'both' });
    running.push(a);
    return a;
  }
  function clearAnims() { running.forEach(function (a) { a.cancel(); }); running = []; }
  function setMode(m) {
    mode = m;
    card.setAttribute('data-mode', m);
    card.querySelector('[data-form="kab"]').inert = m !== 'kab';
    card.querySelector('[data-form="crm"]').inert = m !== 'crm';
    history.replaceState(null, '', m === 'crm' ? '#crm' : location.pathname + location.search);
  }
  function showIn(p, t0) {
    // новая форма: снизу вверх на 13 px, 0,33 с, шаг ~0,065 с
    p.items.forEach(function (el, i) {
      anim(el, [{ opacity: 0, transform: 'translateY(13px)' }, { opacity: 1, transform: 'none' }], t0 + 0.1 + i * 0.065, 0.33, EASE_OUT);
    });
  }

  function go(to) {
    if (busy || to === mode) return;
    if (mqCalm.matches) { setMode(to); drawRest(); return; }
    busy = true;
    var from = mode, o = parts(from), n = parts(to), off = offsets(), W = WAVE_AT;
    card.classList.add('is-moving');
    // 1. старая форма уходит вверх по очереди (через 0,13 с после клика, 0,15 с, шаг 0,035 с)
    o.items.forEach(function (el, i) {
      anim(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-9px)' }], 0.13 + i * 0.035, 0.15, EASE_IN);
    });
    // 2. на белой стороне гаснут логотип и подпись, потом картинка сжимается до 88 %
    [o.logo, o.copy].forEach(function (el) { anim(el, [{ opacity: 1 }, { opacity: 0 }], W + 0.07, 0.2, 'ease-in'); });
    anim(o.pic, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.88)' }], W + 0.28, 0.25, 'ease-in');
    // 3. новая картинка растет с 70 %, следом логотип и подпись
    anim(n.pic, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)' }], W + 0.7, 0.5, EASE_OUT);
    [n.logo, n.copy].forEach(function (el) { anim(el, [{ opacity: 0 }, { opacity: 1 }], W + 0.78, 0.35, 'ease-out'); });
    // 4. новая форма проявляется, пока полоса еще едет (заголовок через 0,8 с после старта волны)
    showIn(n, W + 0.7);
    // 5. волна
    var t0 = performance.now(), last = W + 0.8 + n.items.length * 0.065 + 0.33, total = Math.max(W + STAGGER + DUR, last);
    function frame(now) {
      var t = (now - t0) / 1000 - W;
      draw(edges(function (i) { var s = ease((t - STAGGER * off[i]) / DUR); return to === 'crm' ? s : 1 - s; }));
      if (t + W < total) requestAnimationFrame(frame);
      else {
        busy = false; setMode(to); card.classList.remove('is-moving'); clearAnims(); drawRest();
        // после перехода фокус встает в первое поле, как в рилсе
        var first = card.querySelector('[data-form="' + to + '"] input');
        if (first) first.focus({ preventScroll: true });
      }
    }
    requestAnimationFrame(frame);
  }

  function intro() {
    var p = parts(mode);
    // карточка проявляется и поднимается на 40 px, масштаб 97 → 100 %
    anim(card, [{ opacity: 0, transform: 'translateY(40px) scale(.97)' }, { opacity: 1, transform: 'none' }], 0, 0.7, EASE_OUT);
    anim(p.pic.querySelector('.vh-art__blob'), [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], 0.4, 0.5, EASE_OUT);
    anim(p.logo, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 0.55, 0.4, EASE_OUT);
    p.stickers.forEach(function (el, i) {
      anim(el, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 0.65 + i * 0.1, 0.45, 'cubic-bezier(.34,1.56,.64,1)');
    });
    anim(p.copy, [{ opacity: 0 }, { opacity: 1 }], 0.8, 0.4, 'ease-out');
    p.items.forEach(function (el, i) {
      anim(el, [{ opacity: 0, transform: 'translateY(13px)' }, { opacity: 1, transform: 'none' }], 0.72 + i * 0.07, 0.33, EASE_OUT);
    });
    root.classList.remove('vh-js');
    setTimeout(function () { if (!busy) clearAnims(); }, 2400);
  }

  card.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-to]');
    if (btn) go(btn.getAttribute('data-to'));
  });

  // Кабинета клиента пока нет: форма ничего не отправляет, показывает подсказку про бота
  var form = document.getElementById('kab-form'), note = document.getElementById('kab-note');
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!note.hidden) return;
    note.hidden = false;
    if (!mqCalm.matches) note.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: EASE_OUT });
  });

  setMode(mode);
  drawRest();
  if (mqCalm.matches || !card.animate) root.classList.remove('vh-js'); else intro();
  window.addEventListener('resize', drawRest);
  if (window.ResizeObserver) new ResizeObserver(drawRest).observe(card);
})();
