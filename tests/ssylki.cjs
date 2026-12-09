#!/usr/bin/env node
// Живы ли внешние ссылки-источники: node tests/ssylki.cjs [--report=файл.md]
//
// Берет ссылки из исходников статей (source/articles/*.md) и страниц сайта (*.html в корне), кроме t.me и самого asilohelp.com,
// и открывает каждую. Битая (404, 410, сайт не существует) – ошибка, выход с кодом 1. Сайты госорганов часто не пускают роботов
// (403, 429, обрыв, долго отвечают) – это только предупреждение: такие ссылки проверяют глазами в браузере.
// Запускается раз в неделю в GitHub Actions (.github/workflows/ssylki.yml), итог – в задаче «Битые ссылки в статьях». Добавлено 09.12.2026.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REPORT = (process.argv.find(a => a.startsWith('--report=')) || '').slice(9);
const SKIP = /^https?:\/\/(t\.me|telegram\.me|(www\.)?asilohelp\.com|fonts\.(googleapis|gstatic)\.com|esm\.sh)\b/i;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const where = new Map(); // ссылка → файлы
const add = (url, file) => {
  url = url.replace(/&amp;/g, '&').replace(/[).,;»]+$/, '');
  if (SKIP.test(url) || url.includes('...')) return;
  if (!where.has(url)) where.set(url, new Set());
  where.get(url).add(file);
};
const dir = path.join(ROOT, 'source/articles');
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.md') && f !== 'FORMAT.md'))
  for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) add(m[1], `source/articles/${f}`);
for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith('.html') && !/arhiv|hero-sticker|glavnaya-ruki/.test(f)))
  for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"/g)) add(m[1], f);

async function probe(url) {
  let last = '';
  for (let i = 0; i < 2; i++) {
    for (const method of ['HEAD', 'GET']) {
      try {
        const r = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(25000), headers: { 'user-agent': UA, 'accept-language': 'es,en;q=0.8,ru;q=0.6' } });
        if (method === 'GET') r.body?.cancel?.();
        if (r.ok) return { ok: true, code: r.status };
        last = String(r.status);
        if (r.status === 404 || r.status === 410) { if (method === 'GET') return { ok: false, broken: true, code: r.status }; continue; }
      } catch (e) {
        const c = e.cause?.code || e.name;
        last = c;
        if (c === 'ENOTFOUND') return { ok: false, broken: true, code: 'сайт не найден' };
      }
    }
    await new Promise(r => setTimeout(r, 3000));
  }
  return { ok: false, broken: false, code: last };
}

(async () => {
  const urls = [...where.keys()].sort();
  const res = [];
  for (let i = 0; i < urls.length; i += 8) res.push(...await Promise.all(urls.slice(i, i + 8).map(async u => ({ u, ...(await probe(u)) }))));
  const broken = res.filter(r => r.broken), warnings = res.filter(r => !r.ok && !r.broken);
  const row = r => `| ${r.code} | ${r.u} | ${[...where.get(r.u)].join(', ')} |`;
  let md = `Проверено ссылок: ${urls.length}. Битых: ${broken.length}. Не ответили роботу (проверить в браузере): ${warnings.length}.\n`;
  if (broken.length) md += `\n## Битые – заменить источник\n\n| Ответ | Ссылка | Где |\n|---|---|---|\n${broken.map(row).join('\n')}\n`;
  if (warnings.length) md += `\n## Не ответили роботу – открыть в браузере\n\n| Ответ | Ссылка | Где |\n|---|---|---|\n${warnings.map(row).join('\n')}\n`;
  console.log(md);
  if (REPORT) fs.writeFileSync(REPORT, md);
  process.exit(broken.length ? 1 : 0);
})();
