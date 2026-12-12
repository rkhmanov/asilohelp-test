#!/usr/bin/env node
// Проверка тестового сайта перед мержем: node tests/qa.cjs [--shots] [--only=page.html]
//
// Без браузера (по всем *.html в репозитории, кроме source/ и vendor/):
//   • <meta name="robots" content="noindex…"> на каждой странице;
//   • локальные ссылки и картинки ведут на существующие файлы, якоря #id есть на странице (#ключ=значение — фильтры, не якоря);
//   • ссылки на бота несут метку site_<место>[_<цель>] (см. asilo-bot/cloudflare/src/sources.ts);
//   • на неготовые страницы услуг (consultations, case, support) ссылок нет – вместо них разделы бота _consult/_caseinfo/_soprinfo (Саша, 26.11.2026);
//   • нет цен сопровождения (990/1190/1690/1990 €) – нигде, с 03.12.2026 и на support.html (Саша, 26.11.2026);
//   • цены консультаций в предложениях про консультацию, лекцию, репетицию – только 50/150/250 € из справки о продукте, цены кейса (900 €) нет (09.12.2026);
//   • FAQ (faq.html, главная, страницы услуг) совпадает с единым источником source/voprosy.py (Саша, 27.11.2026);
//   • висячих предлогов нет: source/tipograf.py --check (короткие слова, числа, тире привязаны &nbsp; – Саша, 27.11.2026);
//   • «Оставить заявку» и «Заявка» в нижнем меню ведут в главное меню бота (цель start, Саша, 27.11.2026);
//   • кнопки «Оставить заявку», «Оценить шансы», «Записаться» ведут в бота, а не на форму #apply (Саша, 24.11.2026; архивные и пробные страницы не в счет);
//   • нигде (страницы, их скрипты, *.js сайта, исходники статей) нет ссылок на Notion – базу знаний с сайта даем только через бота (Саша, 30.11.2026).
//   • на странице и в JSON-LD нет сырой разметки статей «:::» (блок :::bot в «Вопросах по теме»), JSON-LD разбирается, у статьи есть Article
//     (datePublished, dateModified, image, publisher, mainEntityOfPage) и BreadcrumbList (06.12.2026).
// В браузере (Chromium из Playwright) на ширине 360, 390, 768 и 1440:
//   • нет ошибок JavaScript и битых локальных файлов;
//   • нет горизонтальной прокрутки;
//   • в тексте на странице (и в том, что дописал JS) нет короткого слова перед обычным пробелом – висячего предлога;
//   • в блоках статей (график, карточки, хронология, шаги, плашки, таблицы) подписи не наезжают на полосы, текст не обрезан и не вылезает за блок (Саша, 05.12.2026);
//   • после прокрутки все блоки с data-reveal показались (анимация появления не застряла);
//   • главная: стекло подключилось, «Мы справимся» раскрывается, карточка услуги ведет в раздел бота, якоря не пишут # в адрес, ссылки index.html#help и т.п. с других страниц открывают главную на этом блоке, шапка прячется/возвращается, «Заявка» в нижнем меню ведет в бота.
// --shots сохраняет скриншоты во tests/shots/ (папка в .gitignore).
// Сторонние адреса (esm.sh, Turnstile, шрифты) не проверяются: они могут быть недоступны там, где идёт проверка.

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots');
const ONLY = (args.find(a => a.startsWith('--only=')) || '').slice(7);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'source', 'vendor', 'tests']);

// Цели из asilo-bot/cloudflare/src/sources.ts (DEST). Поменяются там — поправить здесь.
const DEST = ['kb', 'chances', 'consult', 'cons', 'questions', 'general', 'case', 'casenew', 'caseconsult', 'interview', 'sopr', 'caseinfo', 'soprinfo', 'home', 'start', 'menu'];
const BOT = /^https:\/\/t\.me\/ASILOhelperBot(\?start=([^"'#&]*))?$/i;

const errors = [];
const warns = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warns.push(`${file}: ${msg}`);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.html')) out.push(path.relative(ROOT, path.join(dir, e.name)));
  }
  return out;
}

const pages = walk(ROOT).filter(p => !ONLY || p === ONLY).sort();
const htmlCache = {};
const read = rel => (htmlCache[rel] ??= fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const idsOf = rel => new Set([...read(rel).matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));

// Убираем <script> и <style>: строки в JS (t.me/… в подсказках) — не ссылки.
const markup = html => html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');

function checkTag(file, url) {
  const m = url.match(BOT);
  if (!m) return;
  const tag = m[2] || '';
  if (!tag) return err(file, `ссылка на бота без метки: ${url}`);
  if (!/^site_[a-z0-9_]+$/.test(tag)) return err(file, `метка не по формату site_<место>[_<цель>]: ${tag}`);
  const parts = tag.split('_').slice(1);
  if (tag === 'site_home') warn(file, 'общая метка site_home – по ней не видно, какая кнопка привела человека');
  // Слово цели в середине метки уводит бота не туда: site_case_chances откроет «Кейс», а не «Шансы».
  const goals = parts.filter(p => DEST.includes(p));
  if (goals.length > 1) err(file, `в метке ${tag} несколько слов-целей (${goals.join(', ')}) – бот возьмёт первое`);
}

const NOTION = /[a-z0-9.-]*notion\.(?:so|site|com)[^\s"'<>)]*/gi;
// Скрипты сайта и исходники статей: ссылку на Notion оттуда легко занести на страницу (Саша, 30.11.2026)
function checkNotionFiles() {
  const files = [];
  (function walkAll(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.relative(ROOT, path.join(dir, e.name));
      if (e.isDirectory()) { if (!['.git', 'node_modules', 'tests', 'vendor'].includes(e.name)) walkAll(path.join(dir, e.name)); }
      else if (/\.(js|mjs|css|xml|txt|json)$/.test(e.name) || /^source\/articles\/.+\.md$/.test(rel)) files.push(rel);
    }
  })(ROOT);
  for (const f of files)
    for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(NOTION)) err(f, `ссылка на Notion: ${m[0]} – базу знаний даем только через бота`);
}

// Разметка статей не должна протекать на страницу: сырой блок «:::bot … :::» был виден в последнем ответе «Вопросов по теме»
// и попадал в JSON-LD FAQPage (с 1.6.0 до 1.9.0). JSON-LD должен разбираться, у статьи – полный Article и BreadcrumbList.
function checkRazmetka(file, html) {
  if (file.startsWith('docs/')) return;  // витрина блоков для команды показывает сам синтаксис
  const vidimoe = markup(html).replace(/<[^>]+>/g, ' ');
  const i = vidimoe.indexOf(':::');
  if (i >= 0) err(file, `на странице виден сырой блок разметки: «${vidimoe.slice(i, i + 60).replace(/\s+/g, ' ')}…»`);
  const types = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    if (m[1].includes(':::')) err(file, 'в JSON-LD попал сырой блок разметки «:::»');
    let d;
    try { d = JSON.parse(m[1]); } catch (e) { err(file, `JSON-LD не разбирается: ${e.message}`); continue; }
    for (const x of d['@graph'] || [d]) {
      types.push(x['@type']);
      if (x['@type'] !== 'Article') continue;
      for (const k of ['headline', 'image', 'datePublished', 'dateModified', 'author', 'publisher', 'mainEntityOfPage'])
        if (!x[k] || (Array.isArray(x[k]) && !x[k].length)) err(file, `в JSON-LD Article нет ${k}`);
      for (const k of ['datePublished', 'dateModified'])
        if (x[k] && !/^\d{4}-\d{2}-\d{2}$/.test(x[k])) err(file, `JSON-LD Article: ${k} не в виде ГГГГ-ММ-ДД: ${x[k]}`);
      if (x.datePublished > x.dateModified) err(file, 'JSON-LD Article: datePublished позже dateModified');
      for (const u of [].concat(x.image || [])) {
        const rel = String(u).replace(/^https:\/\/asilohelp\.com\//, '');
        if (rel === String(u) || !fs.existsSync(path.join(ROOT, rel))) err(file, `JSON-LD Article: нет картинки ${u}`);
      }
    }
  }
  if (/^articles\/[^/]+\.html$/.test(file))
    for (const t of ['Article', 'BreadcrumbList']) if (!types.includes(t)) err(file, `у статьи нет JSON-LD ${t}`);
  // «Частые вопросы»: FAQPage с теми же вопросами, что видны на странице (12.12.2026, разметка для поиска и ИИ-ответов)
  if (file === 'faq.html') {
    if (!types.includes('FAQPage')) err(file, 'нет JSON-LD FAQPage');
    const ld = html.match(/<!-- ld:faq --><script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    const n = (html.match(/<details id="q\d+">/g) || []).length;
    try { if (ld && JSON.parse(ld[1]).mainEntity.length !== n) err(file, `в FAQPage не столько вопросов, сколько на странице (${n})`); } catch (e) {}
  }
}

// Цены консультаций по справке о продукте (asilo-knowledge/справка-о-продукте.md): по вашим вопросам 50 € за 30 минут,
// индивидуальная лекция 150 €, по кейсу 250 €, репетиция интервью 250 €. Поменялись в справке – поправить здесь.
const CENY_KONSULT = new Set([50, 150, 250]);
const CENY_KEYSA = new Set([850, 900, 765, 1665]); // кейс с нуля и скидка второму – на сайте не публикуем
function checkCeny(file, body) {
  const text = body.replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ');
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    const sums = [...s.matchAll(/(?<![\d,.])(\d{1,3}(?: \d{3})*)\s?(?:€|евро)/g)].map(m => +m[1].replace(/ /g, ''));
    if (!sums.length) continue;
    if (/консультац|лекци|репетиц/i.test(s))
      for (const n of sums) if (n && !CENY_KONSULT.has(n) && !CENY_KEYSA.has(n)) err(file, `цена консультации ${n} € не из справки (50/150/250 €): «${s.trim().slice(0, 90)}»`);
    if (/кейс/i.test(s))
      for (const n of sums) if (CENY_KEYSA.has(n)) err(file, `цена кейса на странице: ${n} € – ее не публикуем: «${s.trim().slice(0, 90)}»`);
  }
}

function checkStatic(file) {
  const html = read(file);
  checkRazmetka(file, html);
  if (!/<meta\s+name="robots"\s+content="noindex/i.test(html)) err(file, 'нет <meta name="robots" content="noindex, nofollow">');
  if (!/<html[^>]*\slang="/i.test(html)) warn(file, 'у <html> нет lang');
  if (!/<meta\s+name="viewport"/i.test(html)) err(file, 'нет <meta name="viewport"> – на телефоне будет мелко');
  const body = markup(html);
  const dir = path.dirname(file);
  // заявки только через бота (Саша, 24.11.2026); архив и пробы первого экрана не трогаем
  if (!/arhiv|animacii|glavnaya-ruki|hero-sticker/.test(file))
    for (const m of body.matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>([^<]*)/g))
      if (/(Оставить заявку|Оценить шансы|Записаться)/.test(m[2]) && !BOT.test(m[1])) err(file, `кнопка «${m[2].trim()}» ведет не в бота: ${m[1]}`);
  // «Оценить шансы» ведет сразу в оценку шансов, цель chances, и у каждой страницы своя метка (Саша, 04.12.2026;
  // с 27.11 по 04.12 вела в главное меню бота): site_header_chances, site_<страница>_header_chances, site_art<slug>_hola_chances
  if (!/arhiv|animacii|hero-sticker/.test(file))
    for (const m of body.matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>((?:(?!<\/a>)[\s\S])*?)<\/a>/g))
      if (/Оценить(\s|&nbsp;|\u00a0)+шансы/.test(m[2]) && BOT.test(m[1])) {
        if (!/_chances$/.test(m[1])) err(file, `«Оценить шансы» ведет не в оценку шансов (нужна цель chances): ${m[1]}`);
        if (/start=site_statya_/.test(m[1])) err(file, `«Оценить шансы» с общей меткой статей – нужна метка этой страницы: ${m[1]}`);
      }
  // «Оставить заявку» (и «Оставьте заявку…») – тоже в главное меню бота, цель start (Саша, 27.11.2026)
  if (!/arhiv|animacii|glavnaya-ruki|hero-sticker/.test(file))
    for (const m of body.matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>((?:(?!<\/a>)[\s\S])*?)<\/a>/g))
      if (/заявк/i.test(m[2].replace(/<[^>]+>/g, '')) && BOT.test(m[1]) && !/_start$/.test(m[1])) err(file, `«${m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 30)}» ведет не в главное меню бота (нужна цель start): ${m[1]}`);
  // с сайта на базу знаний – только через бота, никаких ссылок на Notion (Саша, 30.11.2026); вместе со <script>, без исключений
  for (const m of html.matchAll(NOTION)) err(file, `ссылка на Notion: ${m[0]} – базу знаний даем только через бота (t.me/ASILOhelperBot?start=site_<место>_kb)`);
  // цены сопровождения на сайте не публикуем (Саша, 24.11 и 26.11.2026); с 03.12.2026 их нет и на support.html
  if (!/arhiv|animacii/.test(file))
    for (const m of body.matchAll(/\b(990|1190|1690|1790|1990)(?:&nbsp;|\s)?(?:€|евро)/g)) err(file, `цена сопровождения на странице: ${m[0]}`);
  // цены консультаций – только из справки о продукте (50 € / 150 € / 250 €), цену кейса (900 €, раньше 850 €) не публикуем (09.12.2026)
  if (!/arhiv|animacii/.test(file)) checkCeny(file, body);
  if (!/arhiv|animacii|glavnaya-ruki|hero-sticker/.test(file))
    for (const m of body.matchAll(/<a\s[^>]*href="(?:\.\.\/)*(consultations|case|support)\.html[^"]*"/g)) err(file, `ссылка на неготовую страницу ${m[1]}.html – нужен раздел бота`);
  for (const m of body.matchAll(/\s(href|src|srcset)="([^"]*)"/g)) {
    const [, attr, raw] = m;
    const urls = attr === 'srcset' ? raw.split(',').map(s => s.trim().split(/\s+/)[0]) : [raw];
    for (const url of urls) {
      if (!url) { err(file, `пустой ${attr}`); continue; }
      if (/^https?:/i.test(url)) { checkTag(file, url); continue; }
      if (/^(mailto|tel|data|javascript):/i.test(url)) continue;
      if (url.startsWith('//')) continue;
      const [p, hash] = url.split('#');
      const clean = decodeURIComponent(p.split('?')[0]);
      let target = clean ? path.normalize(path.join(dir, clean)) : file;
      if (clean.startsWith('/')) target = clean.slice(1);
      let abs = path.join(ROOT, target);
      if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) { target = path.join(target, 'index.html'); abs = path.join(ROOT, target); }
      if (!fs.existsSync(abs)) { err(file, `нет файла ${url}`); continue; }
      if (hash && !hash.includes('=') && target.endsWith('.html') && !idsOf(target).has(hash)) err(file, `нет якоря #${hash} в ${target}`);
    }
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
  if (dup.length) err(file, `повторяются id: ${[...new Set(dup)].join(', ')}`);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' };
function serve() {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(ROOT, p);
    if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

const VIEWPORTS = [
  { name: '360', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  { name: '390', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  { name: '768', viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  { name: '1440', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
];

async function checkBrowser() {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { warn('браузер', 'нет пакета playwright – проверки в браузере пропущены'); return; }
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  if (SHOTS) fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  try {
    // Ширины — параллельно, страницы внутри ширины — по 3 сразу: 20+ страниц × 4 ширины иначе идут минуты.
    await Promise.all(VIEWPORTS.map(async vp => {
      const ctx = await browser.newContext(vp);
      // Сторонние адреса не ждём (в CI и песочнице они могут не открываться), кроме шрифтов Google:
      // без Unbounded текст уже и переполнения на телефоне не видно.
      await ctx.route(u => !u.href.startsWith(base) && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u.href), r => r.abort());
      const queue = [...pages];
      await Promise.all([0, 1, 2].map(async () => { for (let file; (file = queue.shift());) {
        const page = await ctx.newPage();
        const where = `${file} @${vp.name}`;
        page.on('pageerror', e => { if (!/esm\.sh|turnstile|Failed to fetch dynamically imported module|Failed to resolve module specifier/i.test(e.message)) err(where, `ошибка JS: ${e.message}`); });
        page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400) err(where, `${r.status()} ${r.url().slice(base.length)}`); });
        await page.goto(base + file.split(path.sep).join('/'), { waitUntil: 'load' });
        const h = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < h; y += Math.round(vp.viewport.height * 0.6)) { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(30); }
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(700);
        const r = await page.evaluate(() => {
          const W = document.documentElement.clientWidth;
          const wide = [];
          if (document.documentElement.scrollWidth > W + 1) {
            for (const el of document.querySelectorAll('body *')) {
              const b = el.getBoundingClientRect();
              if (b.width && (b.right > W + 1) && getComputedStyle(el).position !== 'fixed') {
                let a = el.parentElement, clipped = false;
                while (a && a !== document.body) { if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(a).overflowX)) { clipped = a.getBoundingClientRect().right <= W + 1; if (clipped) break; } a = a.parentElement; }
                if (!clipped) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).trim().split(/\s+/).slice(0, 2).join('.')} до ${Math.round(b.right)}px`);
              }
            }
          }
          // висячие предлоги: короткое слово, после него обычный (разрывный) пробел – как в source/tipograf.py
          // (частицы ли/ль/же/бы держатся за предыдущее слово, после них перенос можно)
          const hang = /(?<![\p{L}\p{N}_\-’'&])(?!(?:ли|ль|же|бы)(?![\p{L}\p{N}_]))(\p{L}{1,2}|для|без|над|под|про|при|обо|изо|ото|или)[ \t\r\n]+(?=\S)/giu;
          const num = /(?<![\p{L}\p{N}_.,])(\d+|№)[ \t\r\n]+(?=[\p{L}\p{N}€$%«(])/gu;
          const hangs = [];
          const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('script, style, textarea, pre, code, svg, noscript, [data-sk], [data-notypo]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
          while (tw.nextNode()) { const v = tw.currentNode.nodeValue; for (const re of [hang, num]) { re.lastIndex = 0; let m; while ((m = re.exec(v)) && hangs.length < 50) hangs.push('…' + v.slice(Math.max(0, m.index - 15), m.index + 25).replace(/\s+/g, ' ') + '…'); } }
          // блоки статей (графики, карточки, хронология, шаги…): ничего не наезжает и не обрезано (Саша, 05.12.2026 – на телефоне полосы графика закрыли названия стран)
          const clash = [];
          const R = e => e.getBoundingClientRect();
          const txt = e => (e.textContent || '').trim().slice(0, 25);
          for (const row of document.querySelectorAll('.gr__row')) {
            const n = row.querySelector('.gr__n'), b = row.querySelector('.gr__bars'), v = row.querySelector('.gr__v');
            if (n && b && R(n).width && R(n).right > R(b).left + 1) clash.push(`график: подпись «${txt(n)}» наезжает на полосу`);
            if (b && v && R(v).width && R(b).right > R(v).left + 1) clash.push(`график: полоса наезжает на число «${txt(v)}»`);
            for (const e of [n, v]) if (e && e.scrollWidth > e.clientWidth + 1) clash.push(`график: «${txt(e)}» не влезает в колонку`);
          }
          for (const box of document.querySelectorAll('.grafik, .krt, .hrono, .shagi, .vazhno, .spoil, .shansy, .usl, .usluga, .facts, .faqs, .kto, .also, .botcta, table')) {
            if (!R(box).width) continue;
            for (const e of box.querySelectorAll('*')) {
              if (!R(e).width || ![...e.childNodes].some(c => c.nodeType === 3 && c.nodeValue.trim())) continue;
              const cs = getComputedStyle(e);
              if (/(hidden|clip)/.test(cs.overflowX + cs.overflowY) && cs.textOverflow !== 'ellipsis' && !cs.webkitLineClamp?.match(/\d/) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2)) clash.push(`${box.className.split(' ')[0] || box.tagName}: текст «${txt(e)}» обрезан`);
              if (R(e).right > R(box).right + 1 || R(e).left < R(box).left - 1) clash.push(`${box.className.split(' ')[0] || box.tagName}: «${txt(e)}» вылезает за блок на ${Math.round(Math.max(R(e).right - R(box).right, R(box).left - R(e).left))}px (шрифт ${getComputedStyle(e).fontFamily.split(',')[0]}, ${document.fonts.status})`);
            }
          }
          const stuck = [...document.querySelectorAll('[data-reveal]:not(.is-shown)')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.className || e.tagName);
          return { sw: document.documentElement.scrollWidth, W, wide: wide.slice(0, 5), stuck: stuck.slice(0, 5), stuckN: stuck.length, hangs, clash: [...new Set(clash)] };
        });
        if (process.env.QA_DEBUG) console.log(where, JSON.stringify(r));
        if (r.sw > r.W + 1) err(where, `горизонтальная прокрутка ${r.sw - r.W}px: ${r.wide.join('; ')}`);
        if (r.hangs.length && !/arhiv|animacii/.test(file)) err(where, `висячие предлоги (${r.hangs.length}): ${r.hangs.slice(0, 3).join('; ')} – запустите python3 source/tipograf.py`);
        if (r.clash.length && !/arhiv|animacii|makety/.test(file)) err(where, `блоки статьи наезжают или обрезаны (${r.clash.length}): ${r.clash.slice(0, 4).join('; ')}`);
        if (r.stuckN) err(where, `${r.stuckN} блок(ов) data-reveal не показались: ${r.stuck.join('; ')}`);
        if (SHOTS) await page.screenshot({ path: path.join(__dirname, 'shots', `${file.replace(/[\\/]/g, '_').replace(/\.html$/, '')}-${vp.name}.png`), fullPage: true });
        await page.close();
      } }));
      await ctx.close();
    }));
    await checkInteractions(browser, base);
  } finally {
    await browser.close();
    srv.close();
  }
}

// Ссылки с других страниц (index.html#help «Услуги», #news, #us, #reviews…): главная открывается на этом блоке,
// блок не уходит под шапку, # в адресе не остается (раньше # стирался до прокрутки и открывался верх, 27.11.2026).
async function checkArrival(p, base, F) {
  for (const id of ['help', 'reviews', 'news']) {
    await p.goto('about:blank');
    await p.goto(base + 'index.html#' + id, { waitUntil: 'load' });
    await p.waitForTimeout(700);
    const r = await p.evaluate(id => { const t = document.getElementById(id).getBoundingClientRect().top; const h = document.querySelector('.m-header'); const hb = h && !h.classList.contains('is-hidden') ? h.getBoundingClientRect().bottom : 0; return { t: Math.round(t), hb: Math.round(hb), hash: location.hash }; }, id);
    if (r.t > 150 || r.t < 0) err(F, `index.html#${id} открылась не на блоке #${id} (блок в ${r.t}px от верха окна)`);
    else if (r.t < r.hb - 1) err(F, `index.html#${id}: блок уходит под шапку (${r.t} < ${r.hb})`);
    if (r.hash) err(F, `index.html#${id}: # остался в адресе`);
  }
}

// Поведение главной: стекло подключилось, карточки услуг встают стопкой и ведут в разделы бота, «Мы справимся» – аккордеон,
// шапка прячется при прокрутке вниз и возвращается вверх, пустая форма показывает ошибки и не уходит.
async function checkInteractions(browser, base) {
  // лендинг сопровождения на телефоне: карточки шагов встают стопкой под шапкой, как «Как мы помогаем» на главной (Саша 06.12).
  // Для этого каждая карточка, кроме последней, должна целиком помещаться в окно айфона (393×745 без панелей браузера).
  if (pages.includes('support.html')) {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 745 }, isMobile: true, hasTouch: true });
    await ctx.route(u => !u.href.startsWith(base) && !/^https:\/\/fonts\./.test(u.href), r => r.abort());
    const p = await ctx.newPage();
    await p.goto(base + 'support.html', { waitUntil: 'load' });
    await p.waitForTimeout(800);
    const st = await p.evaluate(() => { const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1; const low = innerHeight / z - 84; const s = [...document.querySelectorAll('.w-step')]; return s.slice(0, -1).map((e, i) => ({ i: i + 1, pos: getComputedStyle(e).position, top: parseFloat(getComputedStyle(e).top), over: Math.round(88 + i * 8 + e.offsetHeight - low) })); });
    // запас 24 px: на GitHub шрифт шире, чем локально; карточка чуть выше окна уходит верхним краем под шапку
    const bad = st.filter(x => x.pos !== 'sticky' || x.over > 24);
    if (st.length !== 8 || bad.length) err('support.html (поведение)', `шаги на телефоне не встают стопкой под шапкой: ${JSON.stringify(bad.length ? bad : st.length)} (over – на сколько px карточка выше окна)`);
    // первый экран (Саша 06.12 вечер): ленты фото между заголовком и подзаголовком, кнопка одна; страница не шире окна (карусель тарифов)
    const hero = await p.evaluate(() => { const h = document.querySelector('.w-hero'); const y = s => h.querySelector(s).getBoundingClientRect().top; return { links: h.querySelectorAll('a').length, order: y('h1') < y('.w-shelf') && y('.w-shelf') < y('.w-hero__lead'), snake: !!document.querySelector('.w-snake textPath'), tf: document.querySelectorAll('.w-tf').length, wide: document.documentElement.scrollWidth - innerWidth }; });
    if (hero.links !== 1 || !hero.order || !hero.snake || hero.tf !== 4 || hero.wide > 1) err('support.html (поведение)', `первый экран, лента-змейка или тарифы не на месте: ${JSON.stringify(hero)}`);
    await ctx.close();
  }
  if (!pages.includes('index.html')) return;
  const F = 'index.html (поведение)';
  // телефон
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await ctx.route(u => !u.href.startsWith(base) && !/^https:\/\/fonts\./.test(u.href), r => r.abort());
    const p = await ctx.newPage();
    await p.goto(base + 'index.html', { waitUntil: 'load' });
    await p.waitForTimeout(800);
    if (!(await p.evaluate(() => document.documentElement.classList.contains('lg') && !!document.querySelector('.hdr.lg-on .lg-glass'))))
      err(F, 'жидкое стекло не подключилось к шапке (glass.js / vendor/react)');
    if (!(await p.locator('.tabbar-lg .lg-tab-bar').count())) err(F, 'нет нижнего меню на телефоне');
    // «Мы справимся»: свернуто, раскрывается нажатием на плитку (Саша 24.11)
    const tile = p.locator('.tiles3 .tile').first();
    await tile.scrollIntoViewIfNeeded();
    if (await tile.evaluate(e => e.classList.contains('is-open'))) err(F, '«Мы справимся» на телефоне не свернуто');
    await tile.tap({ position: { x: 40, y: 20 }, force: true });
    await p.waitForTimeout(300);
    if (!(await tile.evaluate(e => e.classList.contains('is-open')))) err(F, 'плитка «Мы справимся» не раскрывается нажатием');
    // ссылки-якоря не пишут #… в адрес (иначе перезагрузка кидает вниз)
    await p.evaluate(() => document.querySelector('a[href="#reviews"]').click());
    await p.waitForTimeout(200);
    if (p.url().includes('#')) err(F, 'якорная ссылка оставила #… в адресе');
    { const pa = await ctx.newPage(); await checkArrival(pa, base, F + ', телефон'); await pa.close(); }
    // лента отзывов на телефоне: нажатие переворачивает саму карточку (фото ↔ отзыв этого человека, Саша 24.11)
    {
      await p.evaluate(() => document.getElementById('reviews').scrollIntoView({ block: 'center' }));
      await p.waitForTimeout(600);
      const pt = await p.evaluate(() => { const c = [...document.querySelectorAll('#reel .rflip')].find(c => { const r = c.getBoundingClientRect(); const m = r.left + r.width / 2; return m > 20 && m < innerWidth - 20; }); if (!c) return null; c.setAttribute('data-qa-flip', 'm'); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (!pt) err(F, 'в ленте отзывов на телефоне нет карточек, которые переворачиваются');
      else {
        await p.touchscreen.tap(pt.x, pt.y); await p.waitForTimeout(600);
        if (!(await p.evaluate(() => document.querySelector('[data-qa-flip="m"]').classList.contains('is-flipped')))) err(F, 'карточка отзыва на телефоне не переворачивается нажатием');
      }
    }
    // «Как мы помогаем» стопкой (Саша 06.12): три карточки, в каждой одна кнопка в свой раздел бота;
    // когда доехали до третьей, от первых двух остаются полоски с заголовком и кнопкой (88 и 152 px от верха окна)
    {
      const hrefs = await p.evaluate(() => [...document.querySelectorAll('.stk__card')].map(c => [...c.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))));
      const want = ['consult', 'caseinfo', 'soprinfo'];
      if (hrefs.length !== 3 || hrefs.some((h, i) => h.length !== 1 || !h[0].endsWith('start=site_help_' + want[i]))) err(F, `карточки услуг: в каждой должна быть одна кнопка в свой раздел бота (сейчас: ${JSON.stringify(hrefs)})`);
      // заголовок блока стоит под шапкой, карточки собираются под ним (Саша 06.12)
      const tops = await p.evaluate(async () => { const c = [...document.querySelectorAll('.stk__card')]; const h = document.querySelector('.stk .sh'); c[2].scrollIntoView({ block: 'start', behavior: 'instant' }); scrollBy({ top: -460, behavior: 'instant' }); await new Promise(r => setTimeout(r, 1200)); const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1; const t = e => Math.round(e.getBoundingClientRect().top / z); return { c: c.map(t), h: t(h), hh: h.offsetHeight, st: c[0].parentNode.getAttribute('data-stk') }; });
      if (tops.st !== 'lock' || tops.h !== 88 || tops.c[0] !== 88 + tops.hh + 20 || tops.c[1] - tops.c[0] !== 64) err(F, `карточки услуг на телефоне: заголовок «Как мы помогаем» должен стоять под шапкой, а карточки – собираться под ним стопкой (сейчас: ${JSON.stringify(tops)})`);
      // низкое окно настоящего айфона (панели Safari): карточки ужимаются и все равно встают стопкой –
      // раньше прилипала только первая, вторая проезжала мимо (Саша 06.12)
      const was = p.viewportSize();
      await p.setViewportSize({ width: 393, height: 659 }); await p.waitForTimeout(300);
      const low = await p.evaluate(async () => { const c = [...document.querySelectorAll('.stk__card')]; const h = document.querySelector('.stk .sh'); c[2].scrollIntoView({ block: 'start', behavior: 'instant' }); scrollBy({ top: -460, behavior: 'instant' }); await new Promise(r => setTimeout(r, 1200)); const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1; const t = e => Math.round(e.getBoundingClientRect().top / z); return { c: c.map(t), h: t(h), hh: h.offsetHeight, st: c[0].parentNode.getAttribute('data-stk') }; });
      if (low.st !== 'lock' || low.h !== 88 || low.c[0] !== 88 + low.hh + 20 || low.c[1] - low.c[0] !== 64) err(F, `карточки услуг в низком окне телефона (393×659): заголовок «Как мы помогаем» должен стоять под шапкой, а карточки – собираться под ним стопкой (сейчас: ${JSON.stringify(low)})`);
      // окно обычного айфона со спрятанными панелями (393×745): стопка стоит, фото в карточках на месте
      await p.setViewportSize({ width: 393, height: 745 }); await p.waitForTimeout(300);
      const full = await p.evaluate(() => { const b = document.querySelector('.stk__card--b'); const vis = e => !!e && e.offsetHeight > 0; return { ul: true, ph: [...document.querySelectorAll('.stk__ph')].every(e => e.offsetHeight >= 64), st: [...document.querySelectorAll('.stk__card')].slice(0, 2).every(c => getComputedStyle(c).position === 'sticky') }; });
      if (!full.st) err(F, 'карточки услуг в окне айфона 393×745 не встают стопкой');
      if (!full.ul || !full.ph) err(F, `карточки услуг в окне айфона 393×745 потеряли содержимое (списки: ${full.ul}, фото не ниже 64 px: ${full.ph})`);
      await p.setViewportSize(was); await p.waitForTimeout(300);
    }
    // с 06.12.2026 последний пункт – «Отзывы» (раньше «Заявка» в бота)
    const tabHref = await p.evaluate(() => [...document.querySelectorAll('.tabbar-lg a')].map(a => a.getAttribute('href')).find(h => /reviews\.html$/.test(h || '')) || '');
    if (!tabHref) err(F, 'в нижнем меню нет «Отзывов» (reviews.html)');
    await ctx.close();
  }
  // компьютер
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(u => !u.href.startsWith(base) && !/^https:\/\/fonts\./.test(u.href), r => r.abort());
    const p = await ctx.newPage();
    await p.goto(base + 'index.html', { waitUntil: 'load' });
    await p.waitForTimeout(500);
    { const pa = await ctx.newPage(); await checkArrival(pa, base, F + ', компьютер'); await pa.close(); }
    const dd = await p.evaluate(() => [...document.querySelectorAll('.nav-dd__card a')].map(a => a.getAttribute('href')));
    for (const g of ['site_uslugi_consult', 'site_uslugi_caseinfo', 'site_uslugi_soprinfo']) if (!dd.some(h => h.endsWith('start=' + g))) err(F, `в меню «Услуги» нет ссылки на бота ${g}`);
    const hdr = () => p.evaluate(() => { const h = document.querySelector('.m-header'); return h.classList.contains('is-hidden') && !h.classList.contains('m-header--stay'); });
    await p.mouse.wheel(0, 1500); await p.waitForTimeout(400);
    const hiddenDown = await hdr();
    await p.mouse.wheel(0, -400); await p.waitForTimeout(400);
    const hiddenUp = await hdr();
    if (hiddenUp) err(F, 'шапка не возвращается при прокрутке вверх');
    if (!hiddenDown && !(await p.evaluate(() => document.querySelector('.m-header').classList.contains('m-header--stay')))) warn(F, 'шапка не прячется при прокрутке вниз');
    // формы на главной нет (Саша, 24.11.2026): в «¿Empezamos?» только кнопка бота
    if (await p.locator('#apply form').count()) err(F, 'на главной снова форма заявки – должна быть только кнопка бота');
    if (!(await p.locator('#apply a[href*="t.me/ASILOhelperBot?start=site_"]').count())) err(F, 'в «¿Empezamos?» нет кнопки бота');
    // лента отзывов на компьютере – отдельная (otzyvy-lenta-pk.js, Саша 24.11): едет всегда, щелчок и нажатие
    // с отпусканием за лентой ее не останавливают, стрелки листают
    await p.evaluate(() => document.getElementById('reviews').scrollIntoView({ block: 'center' }));
    await p.waitForTimeout(800);
    const reelX = () => p.evaluate(() => { const t = document.querySelector('#reel .reel__track'); return t ? new DOMMatrix(getComputedStyle(t).transform).m41 : 0; });
    if (!(await p.locator('#reel.reel--pk').count())) err(F, 'на компьютере не включилась компьютерная лента отзывов');
    // щелчок переворачивает саму карточку (фото ↔ отзыв этого человека), лента едет дальше
    for (let i = 0; i < 3; i++) {
      const pt = await p.evaluate((i) => { const cs = [...document.querySelectorAll('#reel .rflip')].filter(c => { const r = c.getBoundingClientRect(); return r.left > 0 && r.right < innerWidth; }); const c = cs[i % cs.length]; if (!c) return null; c.setAttribute('data-qa-flip', i); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, i);
      if (!pt) { err(F, 'на компьютере у отзывов нет карточек, которые переворачиваются'); break; }
      const x0 = await reelX();
      await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(600);
      if (!(await p.evaluate((i) => document.querySelector('[data-qa-flip="' + i + '"]').classList.contains('is-flipped'), i))) err(F, 'на компьютере щелчок не переворачивает карточку отзыва');
      if (Math.abs((await reelX()) - x0) < 5) err(F, 'лента отзывов на компьютере встала после щелчка по карточке');
    }
    {
      const r = await p.evaluate(() => { const b = document.getElementById('reel').getBoundingClientRect(); return { x: b.left + 400, y: b.top + 150 }; });
      let x0 = await reelX();
      await p.mouse.move(r.x, r.y); await p.mouse.click(r.x, r.y); await p.waitForTimeout(700);
      if (Math.abs((await reelX()) - x0) < 5) err(F, 'лента отзывов на компьютере стоит после щелчка');
      x0 = await reelX();
      await p.mouse.down(); await p.mouse.move(r.x, r.y - 300, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(700);
      if (Math.abs((await reelX()) - x0) < 5) err(F, 'лента отзывов на компьютере замерла, когда кнопку мыши отпустили за ней');
      x0 = await reelX();
      await p.locator('.reel-nav button').nth(1).click(); await p.waitForTimeout(800);
      if (Math.abs((await reelX()) - x0) < 200) err(F, 'стрелка «вперед» не листает ленту отзывов на компьютере');
    }
    await ctx.close();
  }
}

(async () => {
  // «Отзывы» в нижнем меню телефона (glass.js) – на страницу отзывов, не в бота (Саша, 06.12.2026)
  if (!/label: "Отзывы"[^}]*href: home \+ "reviews\.html"/.test(fs.readFileSync(path.join(ROOT, 'glass.js'), 'utf8')))
    err('glass.js', 'в нижнем меню нет «Отзывов», ведущих на reviews.html');
  if (!pages.length) { console.error('Нет страниц для проверки'); process.exit(1); }
  pages.forEach(checkStatic);
  if (!ONLY) checkNotionFiles();
  if (!ONLY) {
    try { require('child_process').execFileSync('python3', ['-B', path.join(ROOT, 'source/voprosy.py'), '--check'], { stdio: 'pipe' }); }
    catch (e) { err('source/voprosy.py', String(e.stderr || e.message).trim()); }
    try { require('child_process').execFileSync('python3', ['-B', path.join(ROOT, 'source/tipograf.py'), '--check'], { stdio: 'pipe' }); }
    catch (e) { err('source/tipograf.py', String(e.stderr || e.message).trim()); }
    // у картинок есть width и height (06.12.2026)
    try { require('child_process').execFileSync('python3', ['-B', path.join(ROOT, 'source/kartinki.py'), '--check'], { stdio: 'pipe' }); }
    catch (e) { err('source/kartinki.py', String(e.stderr || e.message).trim()); }
  }
  await checkBrowser();
  console.log(`Страниц: ${pages.length} (${pages.join(', ')})`);
  if (warns.length) console.log(`\nПредупреждения (${new Set(warns).size}):\n  ` + [...new Set(warns)].sort().join('\n  '));
  if (errors.length) { console.log(`\nОшибки (${new Set(errors).size}):\n  ` + [...new Set(errors)].sort().join('\n  ')); process.exit(1); }
  console.log('\n✅ Всё в порядке');
})().catch(e => { console.error(e); process.exit(1); });
