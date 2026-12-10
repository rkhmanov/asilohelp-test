#!/usr/bin/env node
// SEO-проверка исходников статей (source/articles/*.md), без браузера: node tests/seo-statej.cjs
//
//   • title в выдаче (seo_title или title + « – asilohelp») не длиннее 65 знаков – дальше Google и Яндекс режут его многоточием;
//   • description (seo_desc или lead) от 70 до 160 знаков;
//   • у статьи есть поле zapros – главный запрос из docs/karta-zaprosov.md (Вордстат, Россия); «zapros: нет» – у статей без запроса (интервью и т.п.);
//   • все значимые слова главного запроса стоят в title (с любым окончанием: «испания» = «Испании»);
//   • на каждую статью ведут ссылки из текста или «Читайте также» хотя бы 3 других статей, анкор ссылки – не «здесь», «тут», «по ссылке» (10.12.2026);
//   • у статей, опубликованных с 10.12.2026, слова запроса есть еще в лиде и хотя бы в одном заголовке раздела (##) – правило скилла asilohelp-article-writer.
// Добавлено 09.12.2026 после сверки с чужим конвейером статей: у них «ключ в заголовке» проверяет программа, у нас проверял только человек.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'source/articles');
const SUFFIX = ' – asilohelp';
const TITLE_MAX = 65;
const DESC_MIN = 70, DESC_MAX = 160;
const MIN_INCOMING = 3; // перелинковка: на статью ведут хотя бы 3 других статьи (10.12.2026)
const STRICT_FROM = '2026-12-10'; // с этой даты публикации – запрос еще и в лиде и в одном ##

// предлоги и союзы не считаем: «лгбт в испании» = «ЛГБТ … Испании»
const STOP = new Set(['в', 'во', 'на', 'для', 'из', 'о', 'об', 'и', 'по', 'с', 'со', 'к', 'у', 'за', 'от', 'до', 'а', 'или']);
const tokens = s => s.toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/).filter(Boolean);
// грубая основа: отрезаем окончание, но оставляем хотя бы 4 буквы («испания» → «испа», «россии» → «росс»)
const stem = w => (w.length <= 4 ? w : w.slice(0, Math.max(4, w.length - 3)));
const missing = (zapros, text) => {
  const have = tokens(text);
  return tokens(zapros).filter(w => !STOP.has(w)).filter(w => !have.some(t => t.startsWith(stem(w))));
};
const isoDate = d => d.split('.').reverse().join('-'); // ДД.ММ.ГГГГ → ГГГГ-ММ-ДД

function parse(file) {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0 && !line.startsWith(' ')) meta[line.slice(0, i).trim()] = line.slice(i + 1).replace(/\s+#.*$/, '').trim();
  }
  meta.h2 = [...m[2].matchAll(/^## (.+)$/gm)].map(x => x[1]);
  meta.body = m[2];
  return meta;
}

const errors = [];
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.md') && f !== 'FORMAT.md').sort();

// Входящие ссылки между статьями: [текст](slug.html) в тексте и :::chitaite slug
const slugs = new Set(files.map(f => f.slice(0, -3)));
const incoming = new Map([...slugs].map(s => [s, new Set()]));
for (const f of files) {
  const from = f.slice(0, -3);
  const body = (parse(f) || {}).body || '';
  for (const m of body.matchAll(/\[([^\]]*)\]\(([a-z0-9-]+)\.html(?:#[^)]*)?\)/g)) {
    if (/^(здесь|тут|по ссылке|ссылка|подробнее)$/i.test(m[1].trim())) errors.push(`${f}: ссылка на ${m[2]} с анкором «${m[1]}» – анкор должен говорить, о чем статья`);
    if (slugs.has(m[2]) && m[2] !== from) incoming.get(m[2]).add(from);
  }
  for (const m of body.matchAll(/^:::chitaite\s+([a-z0-9-]+)/gm)) if (slugs.has(m[1]) && m[1] !== from) incoming.get(m[1]).add(from);
}
for (const [s, from] of incoming)
  if (from.size < MIN_INCOMING) errors.push(`${s}.md: на статью ведут ${from.size} статьи (${[...from].join(', ') || 'ни одной'}), нужно хотя бы ${MIN_INCOMING} – поставьте ссылки из статей на близкие темы`);
for (const f of files) {
  const a = parse(f);
  if (!a) continue; // нет frontmatter – упадет build_stati.py с понятной ошибкой
  const err = msg => errors.push(`${f}: ${msg}`);
  const title = (a.seo_title || a.title || '') + SUFFIX;
  const desc = a.seo_desc || a.lead || '';
  if (title.length > TITLE_MAX) err(`title в выдаче ${title.length} знаков, нужно до ${TITLE_MAX} (seo_title): «${title}»`);
  if (desc.length > DESC_MAX || desc.length < DESC_MIN) err(`description ${desc.length} знаков, нужно ${DESC_MIN}–${DESC_MAX} (seo_desc): «${desc}»`);
  if (!a.zapros) { err('нет поля zapros – главный запрос из docs/karta-zaprosov.md (или «zapros: нет»)'); continue; }
  if (a.zapros === 'нет') continue;
  const t = missing(a.zapros, a.seo_title || a.title);
  if (t.length) err(`в title нет слов главного запроса «${a.zapros}»: ${t.join(', ')}`);
  if (a.opublikovano && isoDate(a.opublikovano) >= STRICT_FROM) {
    const l = missing(a.zapros, a.lead || '');
    if (l.length) err(`в лиде нет слов главного запроса «${a.zapros}»: ${l.join(', ')}`);
    if (!a.h2.some(h => !missing(a.zapros, h).length)) err(`ни в одном заголовке раздела (##) нет главного запроса «${a.zapros}»`);
  }
}

if (errors.length) {
  console.log(`SEO статей: ${errors.length} ошибок\n` + errors.map(e => '  ✗ ' + e).join('\n'));
  process.exit(1);
}
console.log(`SEO статей: ${files.length} статей, title, description и главный запрос в порядке`);
