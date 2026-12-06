#!/usr/bin/env node
// Проверка счетчика chtenie.js в браузере: node tests/chtenie.cjs [--shots=папка]
// Страницы теста открываются под адресом https://asilohelp.com (Playwright подставляет локальные файлы, как боевой перенос –
// со строкой <script defer src="/chtenie.js?v=4"> перед </body>), запросы в CRM перехватываются и не уходят в сеть. Проверяет:
//   • каждая кнопка в бота – шапка, подвал, нижнее меню телефона, «Услуги» в шапке, блоки статей – сразу шлет /site/click
//     с меткой bot:<метка> и /site/read с b ≥ 1, даже если нажали в первую секунду;
//   • источник: r – только хост referrer (без пути и параметров), u – utm_source, без referrer r = '';
//   • cookie команды asilo_team=1 → t: 1; посетителю счетчик cookie не ставит;
//   • одно нажатие «Заявка» в нижнем меню – одно нажатие в бота (меню само повторяет click);
//   • тестовый адрес (не asilohelp.com) и автоматический браузер без маскировки не считаются;
//   • тело /site/read не длиннее 400 знаков (старая CRM больше не примет).
// --shots=папка – скриншоты страниц на 375 и 1440.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const TAG = '<script defer src="/chtenie.js?v=4"></script>\n';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const errors = [];
const err = m => { errors.push(m); console.error('✗ ' + m); };
const ok = (c, m) => { if (!c) err(m); };

async function context(browser, o = {}) {
  const ctx = await browser.newContext({ userAgent: UA, ...(o.mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }) });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const sent = [];
  await ctx.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.hostname === 'crm.asilohelp.com') {
      if (req.method() === 'POST') sent.push({ path: u.pathname, body: req.postData() || '', cookie: (await req.allHeaders()).cookie || '' });
      return route.fulfill({ status: 204 });
    }
    if (u.hostname === (o.host || 'asilohelp.com')) {
      let f = path.join(ROOT, decodeURIComponent(u.pathname));
      if (!f.startsWith(ROOT)) return route.fulfill({ status: 403 });
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
      let body = fs.readFileSync(f);
      if (f.endsWith('.html')) body = Buffer.from(body.toString('utf8').replace('</body>', TAG + '</body>'));
      return route.fulfill({ status: 200, body, headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
    }
    if (u.hostname === 'www.google.com') return route.fulfill({ status: 200, body: `<a id="go" href="${o.to}">x</a>`, headers: { 'content-type': 'text/html' } });
    return route.fulfill({ status: 204 }); // t.me, шрифты, Cloudflare – не нужны
  });
  return { ctx, sent };
}
const reads = sent => sent.filter(x => x.path === '/site/read').map(x => JSON.parse(x.body));
const clicks = sent => sent.filter(x => x.path === '/site/click').flatMap(x => { const j = JSON.parse(x.body); return j.c.map(c => ({ ...j, lab: c[5] })); });
const wait = ms => new Promise(r => setTimeout(r, ms));

async function botClick(browser, o) {
  const { page: url, sel, mobile, name, how = 'click' } = o;
  const n0 = errors.length;
  const { ctx, sent } = await context(browser, { mobile });
  const page = await ctx.newPage();
  await page.goto('https://asilohelp.com/' + url, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  if (o.pre) await page.locator(o.pre).first().click();
  const el = page.locator(sel).first();
  if (!(await el.count())) { err(`${name}: нет кнопки ${sel}`); await ctx.close(); return; }
  if (how === 'tap') { await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); }
  else await el.click();
  await wait(400);
  const href = await el.getAttribute('href');
  const tag = (new URL(href).searchParams.get('start') || '');
  const c = clicks(sent).filter(x => x.lab === 'bot:' + tag), r = reads(sent);
  ok(c.length === 1, `${name}: нажатие bot:${tag} пришло ${c.length} раз (ждали 1)`);
  ok(r.length && r.at(-1).b === 1, `${name}: просмотр с b=1 не пришел сразу после нажатия (${JSON.stringify(r)})`);
  ok(r.every(x => x.s >= 1), `${name}: просмотр с s<1 не примет CRM`);
  ok(r.every(x => x.r === '' && !('t' in x)), `${name}: без referrer r='' и без t`);
  ok(r.every(x => JSON.stringify(x).length <= 400), `${name}: тело просмотра длиннее 400`);
  if (errors.length === n0) console.log(`✓ ${name}: bot:${tag}`);
  await ctx.close();
}

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const art = fs.readdirSync(path.join(ROOT, 'articles')).find(f => f.endsWith('.html'));
  // кнопки в бота во всех местах
  const B = 'a[href*="ASILOhelperBot"]:visible';
  const cases = [
    { name: 'главная, шапка (компьютер)', page: 'index.html', sel: '.hdr__main:visible' },
    { name: 'главная, первый экран (компьютер)', page: 'index.html', sel: 'a[href*="site_hero"]:visible' },
    { name: 'главная, подвал (компьютер)', page: 'index.html', sel: 'footer ' + B },
    { name: 'главная, «Услуги» в шапке', page: 'index.html', pre: '.nav-dd__btn', sel: '.nav-dd__card ' + B },
    { name: 'статья, шапка (компьютер)', page: 'articles/' + art, sel: '.hdr__main:visible' },
    { name: 'статья, база знаний в тексте (компьютер)', page: 'articles/' + art, sel: '.kbstrip:visible' },
    { name: 'статья, «Оставить заявку» (компьютер)', page: 'articles/' + art, sel: 'a.tg[href*="ASILOhelperBot"]:visible' },
    { name: 'статья, подвал (телефон)', page: 'articles/' + art, sel: 'footer ' + B, mobile: true, how: 'tap' },
    { name: 'статья, шапка (телефон)', page: 'articles/' + art, sel: '.hdr ' + B, mobile: true, how: 'tap' },
    { name: 'FAQ, шапка (телефон)', page: 'faq.html', sel: '.hdr ' + B, mobile: true, how: 'tap' },
    { name: 'нижнее меню «Заявка» (телефон)', page: 'articles.html', sel: '.tabbar-lg ' + B, mobile: true, how: 'tap' },
  ];
  for (const c of cases) await botClick(browser, c);

  // источник: из Google на статью с utm, cookie команды
  {
    const n0 = errors.length;
    const { ctx, sent } = await context(browser, { to: `https://asilohelp.com/articles/${art}?utm_source=Telegram&x=1` });
    await ctx.addCookies([{ name: 'asilo_team', value: '1', domain: '.asilohelp.com', path: '/', secure: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage();
    await page.goto('https://www.google.com/search?q=asilo', { waitUntil: 'load' });
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('#go')]);
    await page.waitForTimeout(1500);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); dispatchEvent(new Event('pagehide')); });
    await wait(300);
    const r = reads(sent).at(-1);
    ok(r && r.r === 'www.google.com', `источник: r – только хост referrer (${JSON.stringify(r)})`);
    ok(r && r.u === 'telegram', 'источник: utm_source');
    ok(r && r.t === 1, 'cookie команды → t: 1');
    ok(sent.every(x => /asilo_team=1/.test(x.cookie)), 'cookie команды браузер прикладывает к запросу в CRM сам');
    ok(!(await ctx.cookies('https://asilohelp.com')).some(c => c.name !== 'asilo_team'), 'счетчик не ставит посетителю cookie');
    if (errors.length === n0) console.log('✓ источник, utm и свои визиты');
    await ctx.close();
  }
  // тестовый адрес не считается; нажатие кнопки там ничего не шлет
  {
    const n0 = errors.length;
    const { ctx, sent } = await context(browser, { host: 'rkhmanov.github.io' });
    const page = await ctx.newPage();
    await page.goto('https://rkhmanov.github.io/index.html', { waitUntil: 'load' });
    await page.locator('.hdr__main:visible').first().click();
    await wait(400);
    ok(!sent.length, 'тестовый адрес: счетчик ничего не шлет');
    if (errors.length === n0) console.log('✓ тестовый адрес не считается');
    await ctx.close();
  }
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const mobile of [true, false]) for (const p of ['index.html', 'articles/' + art, 'faq.html']) {
      const { ctx } = await context(browser, { mobile });
      const page = await ctx.newPage();
      await page.goto('https://asilohelp.com/' + p, { waitUntil: 'load' });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(SHOTS, `${p.replace(/[/.]/g, '_')}-${mobile ? 375 : 1440}.png`) });
      await ctx.close();
    }
  }
  await browser.close();
  if (errors.length) { console.error(`\n❌ chtenie.js: ${errors.length} ошибок`); process.exit(1); }
  console.log('\n✅ chtenie.js: все проверки прошли');
})().catch(e => { console.error(e); process.exit(1); });
