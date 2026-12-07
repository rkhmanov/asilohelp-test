#!/usr/bin/env python3
"""Собирает раздел «Статьи и база знаний» тестового сайта.

Из source/articles/<slug>.md (формат — source/articles/FORMAT.md) делает:
  - articles/<slug>.html — страницы статей (адрес на бою: asilohelp.com/articles/<slug>);
  - articles.html — список статей с рубриками;
  - about.html — «О нас» (тело страницы в source/o-nas.body.html), чтобы шапка и подвал были одинаковые.

Запуск из корня репозитория:  python3 source/build_stati.py
Нужен пакет markdown:  pip install markdown
"""
import html, json, pathlib, re, sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tipograf import typo  # noqa: E402  висячие предлоги
from podval import podval  # noqa: E402  общий подвал
import bloki  # noqa: E402  общий блок заявки «¿Empezamos?»
from kartinki import dopolni  # noqa: E402  width/height у картинок

try:
    import markdown
except ImportError:
    sys.exit("Нужен пакет markdown: pip install markdown")

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "source" / "articles"
OUT = ROOT / "articles"
CHIT = '\n<link rel="stylesheet" href="{pre}chitaemost.css?v=20">'  # «Статьи» и статьи, не «О нас»
V = "1"  # версия pages.css в ссылке — поднимать после правки стилей
BOT = "https://t.me/ASILOhelperBot?start="
CATS = ["Основы", "Подача", "Кейс", "Интервью", "До отъезда", "Документы", "Жизнь в Испании", "Законы и политика"]
TODAY = "23.11.2026"
MUST = ["airport-application", "lgbt-evidence", "interview"]  # «Стоит прочитать» на articles.html

# ── общие куски ──────────────────────────────────────────────────────────────

TEST_URL = "https://rkhmanov.github.io/asilohelp-test/"
SITE_URL = "https://asilohelp.com"  # боевой адрес: разметка JSON-LD статей (Article, BreadcrumbList)


# Плашка под датой во всех статьях (Саша 07.12.2026: «статья проверена юристом проекта Asilohelp, с синей галочкой везде»;
# юрист проверил все статьи, имя не указываем). Правило – docs/oformlenie-statej.md.
PROVERENO = ('<p class="proveril"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">'
             '<path fill="#1D9BF0" d="M22.5 12.5c0-1.58-.88-2.95-2.15-3.6.15-.44.23-.92.23-1.4 0-2.21-1.71-4-3.82-4-.47 0-.92.08-1.34.25'
             'C14.82 2.42 13.5 1.5 12 1.5s-2.82.92-3.42 2.25c-.42-.17-.87-.25-1.34-.25-2.11 0-3.82 1.79-3.82 4 0 .48.08.96.23 1.4'
             '-1.27.65-2.15 2.02-2.15 3.6 0 1.5.8 2.8 1.96 3.48-.02.17-.03.34-.03.52 0 2.21 1.71 4 3.82 4 .47 0 .92-.09 1.34-.25'
             '.6 1.33 1.92 2.25 3.42 2.25s2.82-.92 3.42-2.25c.42.16.87.25 1.34.25 2.11 0 3.82-1.79 3.82-4 0-.18-.01-.35-.03-.52'
             '1.16-.68 1.96-1.98 1.96-3.48z"/><path fill="#fff" d="m10.5 16.6-3.7-3.7 1.4-1.4 2.3 2.3 5.1-5.1 1.4 1.4z"/></svg>'
             'Статья проверена юристом проекта Asilohelp</p>')

def iso(d, a):
    """23.11.2026 → 2026-11-23 (даты статьи в разметке для поиска)."""
    m = re.fullmatch(r"(\d{2})\.(\d{2})\.(\d{4})", d.strip())
    if not m:
        sys.exit(f"{a['slug']}.md: дата «{d}» не в виде ДД.ММ.ГГГГ")
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"


def ld_json(d):
    """JSON-LD в <script>: «</» не должен закрыть тег раньше времени."""
    return json.dumps(d, ensure_ascii=False).replace("</", "<\\/")


def og_tags(og):
    """Превью ссылки (Telegram, WhatsApp, соцсети): заголовок без хвоста « – asilohelp», горизонтальная обложка 1200x630.
    На бою perenos.py заменяет адреса на https://asilohelp.com."""
    if not og:
        return ""
    t = html.escape(og["title"]); d = html.escape(og["desc"]); img = TEST_URL + og["img"]
    return (f'\n<meta property="og:type" content="article">\n<meta property="og:site_name" content="asilohelp">'
            f'\n<meta property="og:locale" content="ru_RU">\n<meta property="og:url" content="{TEST_URL}{og["url"]}">'
            f'\n<meta property="og:title" content="{t}">\n<meta property="og:description" content="{d}">'
            f'\n<meta property="og:image" content="{img}">\n<meta property="og:image:width" content="1200">'
            f'\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="{html.escape(og.get("alt", ""))}">'
            f'\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="{t}">'
            f'\n<meta name="twitter:description" content="{d}">\n<meta name="twitter:image" content="{img}">'
            + (f'\n<meta property="article:published_time" content="{og["pub"]}">\n<meta property="article:modified_time" content="{og["upd"]}">' if og.get("pub") else ""))


def og_image(a):
    """img/og/<slug>.jpg – обложка статьи 1200x630 (JPEG: Telegram и WhatsApp читают его надежнее webp).
    Кадр по вертикали – из pos (как на сайте). Пересобирается, только если обложка новее."""
    rel = f"img/og/{a['slug']}.jpg"
    src, dst = ROOT / "img" / a["img"], ROOT / rel
    if not src.exists():
        return None
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime and dst.stat().st_mtime >= (ROOT / "source/articles" / f"{a['slug']}.md").stat().st_mtime:
        return rel
    try:
        from PIL import Image
    except ImportError:
        return rel if dst.exists() else None
    im = Image.open(src).convert("RGB")
    W, H = 1200, 630
    k = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    m = re.match(r"\s*([\d.]+)%\s+([\d.]+)%", a.get("pos") or "")
    fx, fy = (float(m.group(1)) / 100, float(m.group(2)) / 100) if m else (0.5, 0.5)
    x, y = round((im.width - W) * fx), round((im.height - H) * fy)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.crop((x, y, x + W, y + H)).save(dst, "JPEG", quality=85, optimize=True, progressive=True)
    return rel


def head(title, desc, pre, page, og=None):
    return f"""<!doctype html>
<html lang="ru" data-theme="light" data-home="{pre}" data-page="{page}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>{html.escape(title)} – asilohelp (тестовая версия)</title>
<meta name="description" content="{html.escape(desc)}">{og_tags(og)}
<link rel="icon" href="{pre}img/favicon.svg" type="image/svg+xml">
<link rel="icon" href="{pre}img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="{pre}img/favicon-120.png" sizes="120x120" type="image/png">
<link rel="apple-touch-icon" href="{pre}img/apple-touch-icon.png">
<link rel="preload" href="{pre}fonts/unbounded-cyrillic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{pre}fonts/montserrat-cyrillic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{pre}fonts/fonts.css?v=2">
<link rel="stylesheet" href="{pre}motion.css?v=18">
<link rel="stylesheet" href="{pre}site.css?v=52">
<link rel="stylesheet" href="{pre}pages.css?v={V}">{CHIT.format(pre=pre) if page in ("news", "faq") else ""}
<link rel="stylesheet" href="{pre}bloki.css?v=10">
<script type="importmap">{{"imports":{{"react":"./{pre}vendor/react/react.mjs","react/jsx-runtime":"./{pre}vendor/react/react.mjs","react-dom/client":"./{pre}vendor/react/react.mjs","glisse":"./{pre}vendor/glisse/index.js"}}}}</script>
<script type="module" src="{pre}glass.js?v=16"></script>
<script>(function(){{var r=document.documentElement;function z(){{var w=window.innerWidth;r.style.setProperty('--z',w<=480?w/390:(w>=1100&&w!==1440)?Math.min(w/1440,1.2):1);}}z();addEventListener('resize',z);}})();document.documentElement.classList.add('m-js');</script>
</head>
<body>

<header class="m-header m-header--stay">
  <div class="hdr">
    <a class="hdr__logo" href="{pre}index.html" aria-label="asilohelp — на главную"><img src="{pre}img/logo.svg" alt="asilohelp" width="197" height="32"></a>
    <nav aria-label="Меню">
      <a href="{pre}index.html#help">Услуги</a>
      <a href="{pre}articles.html"{' aria-current="page"' if page == 'news' else ''}>Статьи</a>
      <!-- «О нас» временно скрыто (Саша, 27.11.2026): вернуть ссылку на {pre}about.html -->
      <a href="{pre}faq.html">Вопросы</a>
    </nav>
    <div class="hdr__cta">
      <a class="hdr__bot m-btn" href="{BOT}site_header" target="_blank" rel="noopener">Telegram-бот</a>
      <a class="hdr__main m-btn m-btn--accent" href="https://t.me/ASILOhelperBot?start=site_statya_header_chances" target="_blank" rel="noopener">Оценить шансы</a>
    </div>
  </div>
</header>
"""


def foot(pre, extra_js=""):
    return "\n" + podval(pre, "site_statya_footer_start") + f"""


<script src="{pre}motion.js?v=5"></script>
{extra_js}
</body>
</html>
"""


def cta(pre, place):
    return f"""<section class="cta" data-reveal>
      <div>
        <h2>Хотите пройти этот путь<br class="br-d"> с командой?</h2>
        <p>Оценка шансов – бесплатно. Расскажите о ситуации, и мы честно скажем, подходит ли вам защита и с чего начать.</p>
        <div class="btns">
          <a class="btn btn--dark m-btn" href="https://t.me/ASILOhelperBot?start=site_statya_cta_start" target="_blank" rel="noopener">Оставить заявку <span class="dot-arr" aria-hidden="true">↗</span></a>
          <a class="btn btn--glass m-btn" href="{BOT}site_{place}_cta_chances" target="_blank" rel="noopener">Оценить шансы в боте</a>
        </div>
      </div>
      <div class="cta__hola" aria-hidden="true">¿Hablamos?<span>¡Sí, vamos!</span></div>
    </section>"""


# ── статьи ───────────────────────────────────────────────────────────────────

def parse(path):
    raw = path.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", raw, re.S)
    if not m:
        sys.exit(f"{path.name}: нет frontmatter")
    meta = {}
    for line in m.group(1).splitlines():
        if ":" in line and not line.startswith(" "):
            k, v = line.split(":", 1)
            meta[k.strip()] = re.sub(r"\s+#.*$", "", v.strip())
    meta["slug"] = path.stem
    # metka – часть меток бота (site_art<metka>_…); у статей до 28.11.2026 – старый русский адрес, чтобы CRM считала их как раньше
    meta["metka"] = meta.get("metka") or path.stem
    meta["body"] = m.group(2)
    meta["order"] = int(meta.get("order") or 99)
    for k in ("title", "cat", "img", "lead", "opublikovano"):
        if not meta.get(k):
            sys.exit(f"{path.name}: нет поля {k}")
    if meta["cat"] not in CATS:
        sys.exit(f"{path.name}: рубрика «{meta['cat']}» не из списка {CATS}")
    meta.setdefault("short", meta["title"])
    # pos: точка кадрирования обложки (CSS object-position), по умолчанию центр
    meta["pos_attr"] = f' style="object-position:{html.escape(meta["pos"])}"' if meta.get("pos") else ""
    words = len(re.findall(r"\w+", meta["body"]))
    meta["min"] = max(2, round(words / 180))
    # даты: opublikovano обязательна (статьи со старта сайта – дата из базы знаний Notion, Саша 06.12.2026),
    # obnovleno без поля – 23.11.2026 (запуск раздела) или дата публикации, если она позже
    meta["pub_iso"] = iso(meta["opublikovano"], meta)
    meta["obnovleno"] = meta.get("obnovleno") or (TODAY if iso(TODAY, meta) > meta["pub_iso"] else meta["opublikovano"])
    meta["upd_iso"] = iso(meta["obnovleno"], meta)
    return meta


MESYACY = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"]


def data_ru(d):
    """2024-09-11 → 11 сентября 2024"""
    y, m, dd = d.split("-")
    return f"{int(dd)} {MESYACY[int(m) - 1]} {y}"


def data_html(a, cls=""):
    """«11 сентября 2024» в <time> – видимая дата публикации (карточки, список, статья)."""
    c = f' class="{cls}"' if cls else ""
    return f'<time{c} datetime="{a["pub_iso"]}">{data_ru(a["pub_iso"])}</time>'


def slugify_h(text, used):
    tr = dict(zip("абвгдежзийклмнопрстуфхцчшщъыьэюя", ["a","b","v","g","d","e","zh","z","i","y","k","l","m","n","o","p","r","s","t","u","f","h","ts","ch","sh","sch","","y","","e","yu","ya"]))
    s = "".join(tr.get(c, c) for c in text.lower())
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:48] or "razdel"
    base, i = s, 2
    while s in used:
        s, i = f"{base}-{i}", i + 1
    used.add(s)
    return s


# ── блоки статей по макету Figma 5225:5245 / 5229:5337 (Саша, 30.11.2026), процесс – docs/oformlenie-statej.md ──

SLOVAR_MD = ROOT / "source" / "slovar.md"


def slovar():
    """source/slovar.md → {ключ в нижнем регистре: (слово, пояснение)}"""
    out = {}
    if not SLOVAR_MD.exists():
        return out
    for m in re.finditer(r"^## (.+?)\n(.*?)(?=^## |\Z)", SLOVAR_MD.read_text(encoding="utf-8"), re.S | re.M):
        word, text = m.group(1).strip(), " ".join(m.group(2).split())
        if text:
            out[word.lower()] = (word, text)
    return out


SLOVAR = slovar()


def md_inline(t):
    h = markdown.markdown(t.strip())
    return re.sub(r"^<p>(.*)</p>$", r"\1", h, flags=re.S)


def cells(line, n):
    parts = [x.strip() for x in line.split("|")]
    return parts + [""] * (n - len(parts))


def lines_of(body):
    return [l for l in body.strip().splitlines() if l.strip()]


def terms(body, a, used):
    """[[слово]] или [[текст|ключ]] → слово с пунктиром и всплывающим пояснением из source/slovar.md"""
    def rep(m):
        txt, _, key = m.group(1).partition("|")
        key = (key or txt).strip().lower()
        if key not in SLOVAR:
            sys.exit(f"{a['slug']}.md: термина «{key}» нет в source/slovar.md – допишите его туда")
        used.add(key)
        b = f'<button type="button" class="term" data-term="{html.escape(key)}">{txt.strip()}</button>'
        # кнопка – отдельный блок в строке: точку или скобку после термина держим с ним, иначе она уезжает на новую строку
        return f'<span class="nw">{b}{m.group(2)}</span>' if m.group(2) else b
    return re.sub(r"\[\[([^\]]+)\]\]([.,;:!?)»]*)", rep, body)


def blk_kto(arg, body, ctx):
    rows, note = [], ""
    for l in lines_of(body):
        if l.startswith(">"):
            note = md_inline(l[1:])
            continue
        name, sub, text = cells(l, 3)
        rows.append(f'<div class="kto__i"><b>{html.escape(name)}</b><small>{html.escape(sub)}</small><p>{md_inline(text)}</p></div>')
    return (f'<section class="kto"><h3 class="blk-label">{html.escape(arg or "Кто есть кто")}</h3><div class="kto__grid">{"".join(rows)}</div>'
            + (f'<p class="kto__note">{note}</p>' if note else "") + "</section>")


def blk_vazhno(arg, body, ctx):
    return (f'<aside class="vazhno"><h3 class="blk-label"><i aria-hidden="true">!</i>{html.escape(arg or "Важно знать")}</h3>'
            f'{markdown.markdown(body.strip())}</aside>')


def blk_spoiler(arg, body, ctx):
    return (f'<details class="spoil"><summary><b>{html.escape(arg)}</b><span class="spoil__btn"><em>Узнать</em><em>Свернуть</em> <i aria-hidden="true">↓</i></span></summary>'
            f'<div class="spoil__body">{markdown.markdown(body.strip())}</div></details>')


def blk_hronologiya(arg, body, ctx):
    items = []
    for l in lines_of(body):
        when, what, flag = cells(l, 3)
        cls = " is-now" if flag == "сейчас" else ""
        items.append(f'<li class="hr__i{cls}"><b>{html.escape(when)}</b><p>'
                     + ('<span class="hr__now">Вы здесь:</span> ' if cls else "") + f'{md_inline(what)}</p></li>')
    return f'<ol class="hrono">{"".join(items)}</ol>'


def blk_grafik(arg, body, ctx):
    title, l1, l2, src = cells(arg, 4)
    rows = [cells(l, 3) for l in lines_of(body)]
    mx = max(max(float(r[1] or 0), float(r[2] or 0)) for r in rows) or 1
    out = []
    for name, v1, v2 in rows:
        d = int(float(v1)) - int(float(v2)) if v2 else None
        diff = "" if d is None else f'<span class="gr__d{" is-up" if d > 0 else ""}">{"+" if d > 0 else "−" if d < 0 else "±"}{abs(d)}</span>'
        out.append(f'<div class="gr__row"><span class="gr__n">{html.escape(name)}</span><span class="gr__bars">'
                   f'<i class="gr__b1" style="width:{float(v1) / mx * 100:.1f}%"></i>'
                   + (f'<i class="gr__b2" style="width:{float(v2) / mx * 100:.1f}%"></i>' if v2 else "")
                   + f'</span><span class="gr__v">{html.escape(v1)}{diff}</span></div>')
    leg = f'<span class="gr__leg"><i class="gr__b1"></i>{html.escape(l1)}' + (f'<i class="gr__b2"></i>{html.escape(l2)}' if l2 else "") + "</span>"
    return (f'<figure class="grafik"><figcaption><b>{html.escape(title)}</b>{leg}</figcaption>{"".join(out)}'
            + (f'<p class="gr__src">{md_inline(src)}</p>' if src else "") + "</figure>")


def blk_kartochki(arg, body, ctx):
    cards = "".join(f'<div class="krt__i"><b><i aria-hidden="true">✓</i>{html.escape(h)}</b><p>{md_inline(t)}</p></div>'
                    for h, t in (cells(l, 2) for l in lines_of(body)))
    return f'<div class="krt">{cards}</div>'


def blk_shagi(arg, body, ctx):
    st = "".join(f'<li><b>{md_inline(h)}</b><p>{md_inline(t)}</p></li>' for h, t in (cells(l, 2) for l in lines_of(body)))
    return f'<ol class="shagi">{st}</ol>'


def blk_chitaite(arg, body, ctx):
    x = ctx["by"].get(arg.strip())
    if not x:
        sys.exit(f"{ctx['a']['slug']}.md: «Читайте также» ведет на несуществующую статью «{arg}»")
    return (f'<a class="also" href="{ctx["pre"]}articles/{x["slug"]}.html"><span class="also__img"><img src="{ctx["pre"]}img/{x["img"]}" alt="" loading="lazy"{x["pos_attr"]}></span>'
            f'<span class="also__t"><small>Читайте также</small><b>{html.escape(x["title"])}</b><span>{html.escape(x["cat"])} · {data_html(x)} · {x["min"]} мин чтения</span></span><i aria-hidden="true">→</i></a>')


def blk_bot(arg, body, ctx):
    title, btn = cells(arg, 2)
    ctx["bot"] = (f'<aside class="botcta"><b>{html.escape(title or "Остались вопросы?")}</b>{markdown.markdown(body.strip())}'
            f'<a class="m-btn" href="{BOT}site_{ctx["place"]}_start" target="_blank" rel="noopener">{html.escape(btn or "Задать вопрос")} <span aria-hidden="true">↗</span></a></aside>')
    return ""  # плашка встает в самый конец статьи, после «Вопросов по теме» (как в Figma)


# ── блоки статьи-интервью (по образцу meduza.io, Саша 03.12.2026): вопрос-ответ, вынесенная цитата, комментарий команды ──

def blk_qa(arg, body, ctx):
    """Строка «? Вопрос» – вопрос редакции, все до следующего «?» – ответ героя (абзацы markdown)."""
    out, q, ans = [], None, []
    def flush():
        if q is not None:
            out.append(f'<p class="qa__q">{md_inline(q)}</p><div class="qa__a">{markdown.markdown(chr(10).join(ans).strip())}</div>')
    for l in body.strip().splitlines():
        if l.startswith("? "):
            flush()
            q, ans = l[2:].strip(), []
        else:
            ans.append(l)
    flush()
    return f'<div class="qa">{"".join(out)}</div>'


def blk_citata(arg, body, ctx):
    return (f'<figure class="citata"><blockquote><p>{md_inline(body)}</p></blockquote>'
            + (f'<figcaption>{html.escape(arg)}</figcaption>' if arg else "") + "</figure>")


def blk_kommentarij(arg, body, ctx):
    return (f'<aside class="komm"><small class="komm__lbl">Комментарий команды asilohelp</small>'
            + (f'<h3>{html.escape(arg)}</h3>' if arg else "") + f'{markdown.markdown(body.strip())}</aside>')


# ── плашка услуги посреди статьи (Саша 03.12.2026): где текст касается того, с чем мы помогаем, – говорим об этом и ведем в бота ──
# :::usluga Заголовок
# Текст абзацами, без цен кейса и сопровождения.
# -> Текст кнопки | цель из DEST бота (interview, chances, kb, consult…)
# :::
DEST = {"kb", "chances", "consult", "cons", "questions", "general", "case", "casenew", "caseconsult", "interview", "sopr", "caseinfo", "soprinfo", "home", "start", "menu"}


def blk_usluga(arg, body, ctx):
    text, btns = [], []
    for l in body.strip().splitlines():
        if l.startswith("->"):
            label, goal = cells(l[2:], 2)
            if goal not in DEST:
                sys.exit(f"{ctx['a']['slug']}.md: у кнопки «{label}» цель «{goal}», в боте такой нет (см. DEST в build_stati.py)")
            cls = "usl__btn" + ("" if btns else " usl__btn--main")
            btns.append(f'<a class="{cls}" href="{BOT}site_{ctx["place"]}_{goal}" target="_blank" rel="noopener">{html.escape(label)} <span aria-hidden="true">↗</span></a>')
        else:
            text.append(l)
    return (f'<aside class="usl"><small class="usl__lbl">Мы поможем</small>' + (f'<h3>{html.escape(arg)}</h3>' if arg else "")
            + f'{markdown.markdown(chr(10).join(text).strip())}<div class="usl__btns">{"".join(btns)}</div></aside>')


# ── «Оцените шансы на успех» – тот же блок, что на главной (Саша 03.12.2026): все упоминания оценки шансов в статьях – только им ──
def blk_shansy(arg, body, ctx):
    pre = ctx["pre"]
    chip = f'<img src="{pre}img/chip-icon.svg" alt="" width="34" height="34">'
    return (f'<div class="dark dark--art">'
            f'<div class="dark__art" aria-hidden="true"><img class="dark__photo" src="{pre}img/shans/3.jpg" alt="" loading="lazy">'
            f'<span class="chip chip--1 m-float" style="--rot:-4deg;--dur:7s;--lift:-8px">{chip}Кейс</span>'
            f'<span class="chip chip--2 m-float" style="--rot:5deg;--dur:8s;--delay:-3s;--lift:-10px">{chip}Интервью</span>'
            f'<span class="chip chip--3 m-float" style="--rot:-3deg;--dur:9s;--delay:-5s;--lift:-7px">{chip}Документы</span></div>'
            f'<div class="dark__text"><span class="pill-dark">первый шаг</span>'
            f'<h3>{html.escape(arg or "Оцените шансы на успех")}</h3>'
            f'<p>{md_inline(body) if body.strip() else "Расскажете о ситуации, а мы скажем, подходит ли вам защита и с чего начать. Быть активистом или журналистом не нужно."}</p>'
            f'<div class="facts"><div><small>Формат</small><span>онлайн-созвон</span></div><div><small>Язык</small><span>русский</span></div><div><small>Когда</small><span>пн–пт</span></div></div>'
            f'<div class="dark__bottom"><div class="price"><small>Стоимость</small><span class="price__row"><s>39€</s><em>бесплатно</em></span></div>'
            f'<a class="btn btn--white m-btn" href="{BOT}site_{ctx["place"]}_chances" target="_blank" rel="noopener">Записаться <img class="m-arrow" src="{pre}img/arrow-diag40.svg" alt="" width="40" height="40"></a>'
            f'</div></div></div>')


BLOCKS = {"kto": blk_kto, "vazhno": blk_vazhno, "spoiler": blk_spoiler, "hronologiya": blk_hronologiya, "grafik": blk_grafik,
          "kartochki": blk_kartochki, "shagi": blk_shagi, "chitaite": blk_chitaite, "bot": blk_bot,
          "qa": blk_qa, "citata": blk_citata, "kommentarij": blk_kommentarij, "usluga": blk_usluga, "shansy": blk_shansy}
# :::имя аргументы ⏎ тело ⏎ ::: – один блок нового макета
BLOK_RE = re.compile(r"^:::(" + "|".join(BLOCKS) + r")[ \t]*([^\n]*)\n(?:(.*?)\n)??:::[ \t]*$", re.S | re.M)


def render_body(a, pre, arts=()):
    body = a["body"]
    kb = (f'<a class="kbstrip" href="{BOT}site_articles_kb" target="_blank" rel="noopener">'
          f'<div><b>Полная версия – в базе знаний</b><span>Бесплатно: гайды, чек-листы и ссылки по всем этапам</span></div><em>Открыть в боте ↗</em></a>')
    # FAQ
    faq_html = ""
    fm = re.search(r"^## Вопросы по теме\s*\n(.*)$", body, re.S | re.M)
    if fm:
        # Блоки после вопросов (плашка :::bot в конце статьи) – не часть последнего ответа: возвращаем их в текст статьи.
        # Иначе сырой «:::bot … :::» попадал в ответ и в JSON-LD FAQPage, а кнопка в бота не рисовалась (было с 1.6.0).
        hvost = []
        def iz_voprosov(m):
            hvost.append(m.group(0))
            return ""
        voprosy = re.sub(BLOK_RE, iz_voprosov, fm.group(1))
        if ":::" in voprosy:
            sys.exit(f"{a['slug']}.md: в «Вопросах по теме» остался незакрытый или неизвестный блок «:::»")
        body = body[: fm.start()] + "".join("\n\n" + x + "\n" for x in hvost)
        items = re.split(r"^\?\?\s*", voprosy, flags=re.M)
        qs = []
        for it in items:
            it = it.strip()
            if not it:
                continue
            q, _, ans = it.partition("\n")
            qs.append((q.strip(), markdown.markdown(ans.strip())))
        a["faq"] = qs
        faq_html = '<h2 id="voprosy">Вопросы по теме</h2>\n<div class="faqs">' + "".join(
            f"<details><summary>{html.escape(q)}</summary><div>{ans}</div></details>" for q, ans in qs) + "</div>"
    # термины и блоки нового макета
    used = set()
    body = terms(body, a, used)
    faq_html = terms(faq_html, a, used)
    ctx = {"a": a, "pre": pre, "by": {x["slug"]: x for x in arts}, "place": "art" + a["metka"].replace("-", "")[:40]}
    made = []
    def blk(m):
        made.append(BLOCKS[m.group(1)](m.group(2).strip(), m.group(3) or "", ctx))
        return f"\n\nNEWBLOCK{len(made) - 1}\n\n"
    body = re.sub(BLOK_RE, blk, body)
    a["terms"] = sorted(used)
    # блоки
    shorts = []
    def short(m):
        shorts.append('<div class="short"><b>Коротко</b>' + markdown.markdown(m.group(1).strip()) + "</div>")
        return f"\n\nSHORTBLOCK{len(shorts) - 1}\n\n"
    body = re.sub(r"^:::short\s*\n(.*?)\n:::\s*$", short, body, flags=re.S | re.M)
    body = re.sub(r"^:::kb\s*\n(?:.*?\n)??:::\s*$", "\n\nKBBLOCK\n\n", body, flags=re.S | re.M)
    out = markdown.markdown(body, extensions=["tables", "sane_lists"])
    for i, s in enumerate(shorts):
        out = out.replace(f"<p>SHORTBLOCK{i}</p>", s)
    out = out.replace("<p>KBBLOCK</p>", kb)
    for i, b in enumerate(made):
        out = out.replace(f"<p>NEWBLOCK{i}</p>", b)
    out = out.replace("<p></p>", "")
    # якоря у h2 и оглавление
    used, toc = set(), []
    def h2(m):
        t = re.sub("<[^>]+>", "", m.group(1))
        sid = slugify_h(t, used)
        toc.append((sid, t))
        return f'<h2 id="{sid}">{m.group(1)}</h2>'
    out = re.sub(r"<h2>(.*?)</h2>", h2, out)
    if faq_html:
        toc.append(("voprosy", "Вопросы по теме"))
    # внешние ссылки — в новой вкладке
    out = re.sub(r'<a href="(https?://[^"]+)"', r'<a href="\1" target="_blank" rel="noopener"', out)
    return out + faq_html + ctx.get("bot", ""), toc


def card(a, pre, wide=False, extra=""):
    cls = "card m-card" + (" card--wide" if wide else "") + extra
    return (f'<a class="{cls}" href="{pre}articles/{a["slug"]}.html" data-cat="{html.escape(a["cat"])}" data-reveal>'
            f'<div class="card__img"><img src="{pre}img/{a["img"]}" alt="" loading="lazy"{a["pos_attr"]}><span class="chip">{html.escape(a["cat"])}</span></div>'
            f'<div class="card__body"><h3>{html.escape(a["short"] if not wide else a["title"])}</h3>'
            f'<p>{html.escape(a["lead"])}</p><small>{data_html(a)} · {a["min"]} мин чтения</small></div></a>')


# Оговорку «Текст – общая информация, а не юридическая консультация…» в конце статьи убрали (Саша, 30.11.2026):
# она есть в подвале каждой страницы. Поле source: в статье – только для себя, ссылок на Notion на сайте нет.


ART_JS = """<script>
  // полоска прочтения и подсветка оглавления
  (() => {
    const bar = document.querySelector('.progress'), paper = document.querySelector('.paper');
    const links = [...document.querySelectorAll('.toc a[href^="#"]:not(.up)')];
    const heads = links.map(l => document.getElementById(l.getAttribute('href').slice(1))).filter(Boolean);
    const on = () => {
      const r = paper.getBoundingClientRect(), p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
      bar.style.transform = `scaleX(${p})`;
      let cur = heads[0];
      heads.forEach(h => { if (h.getBoundingClientRect().top < 140) cur = h; });
      links.forEach(l => l.classList.toggle('on', cur && l.getAttribute('href') === '#' + cur.id));
    };
    addEventListener('scroll', on, { passive: true }); on();
    // поделиться / скопировать ссылку
    // кнопки-иконки: после копирования над кнопкой на 1,8 с всплывает «Ссылка скопирована»
    const cp = document.querySelector('[data-copy]');
    cp?.addEventListener('click', () => navigator.clipboard?.writeText(location.href).then(() => { cp.classList.add('is-ok'); setTimeout(() => cp.classList.remove('is-ok'), 1800); }));
    const sh = document.querySelector('[data-share]');
    // термины с пунктиром: по нажатию – пояснение из source/slovar.md (на телефоне – снизу экрана)
    const defs = JSON.parse(document.getElementById('terms')?.textContent || '{}');
    let pop = null, cur = null;
    const close = () => { pop?.remove(); pop = null; cur?.setAttribute('aria-expanded', 'false'); cur = null; };
    document.querySelectorAll('.term').forEach(t => {
      t.setAttribute('aria-expanded', 'false');
      t.addEventListener('click', e => {
        e.stopPropagation();
        if (cur === t) return close();
        close();
        const d = defs[t.dataset.term]; if (!d) return;
        pop = document.createElement('div'); pop.className = 'termpop'; pop.setAttribute('role', 'dialog');
        pop.innerHTML = '<b></b><button type="button" aria-label="Закрыть">×</button><p></p>';
        pop.querySelector('b').textContent = d[0]; pop.querySelector('p').innerHTML = d[1];
        pop.querySelector('button').addEventListener('click', close);
        pop.addEventListener('click', e => e.stopPropagation());
        document.body.appendChild(pop); cur = t; t.setAttribute('aria-expanded', 'true');
        if (innerWidth > 600) {
          const r = t.getBoundingClientRect(), w = pop.offsetWidth;
          pop.style.left = Math.max(12, Math.min(r.left + scrollX, scrollX + innerWidth - w - 12)) + 'px';
          pop.style.top = (r.bottom + scrollY + 10) + 'px';
        } else pop.classList.add('termpop--sheet');
      });
    });
    addEventListener('click', close); addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    if (sh) { if (navigator.share) sh.addEventListener('click', () => navigator.share({ title: document.title, url: location.href }).catch(() => {})); else sh.remove(); }
  })();
</script>"""


def paper_img(a, pre):
    """Обложка статьи на самом верху (Саша, 30.11.2026). Поверх фото снизу – рубрика и «Следим за новостями, обновляем»
    (точка пульсирует), сверху и снизу легкое затемнение. Источник фото – очень мелко внизу справа и только когда этого
    требует лицензия (не CC0 и не общественное достояние). «Что на фото» уходит в alt.
    img_tel: – отдельная обложка для телефона целиком, без обрезки (типографские обложки с цифрами)."""
    c = foto_parts(a)
    alt = html.escape(c[0]) if c else ""
    over = (f'<div class="paper__over"><span class="tag">{html.escape(a['cat'])}</span>'
            + ('<span class="live"><i aria-hidden="true"></i>Следим за новостями, обновляем</span>' if a.get('novost') == 'da' else '')
            + '</div>' + foto_credit(a))
    if a.get("img_tel"):
        return (f'<div class="paper__img paper__img--tel paper__img--over"><picture><source media="(max-width: 600px)" srcset="{pre}img/{a["img_tel"]}">'
                f'<img src="{pre}img/{a["img"]}" alt="{alt}"{a["pos_attr"]}></picture>{over}</div>')
    return f'<div class="paper__img paper__img--over"><img src="{pre}img/{a["img"]}" alt="{alt}"{a["pos_attr"]}>{over}</div>'


def foto_parts(a):
    """foto: Подпись | Автор / Источник | Лицензия | ссылка на страницу фото"""
    if not a.get("foto"):
        return None
    c = [x.strip() for x in a["foto"].split("|")]
    return c + [""] * (4 - len(c))


def foto_credit(a):
    """Источник фото мелко поверх низа обложки – только если лицензия требует указать автора."""
    c = foto_parts(a)
    if not c or c[2].upper().replace(" ", "") in ("", "CC0", "CC01.0", "PD", "PUBLICDOMAIN"):
        return ""
    lic = f'<a href="{html.escape(c[3])}" target="_blank" rel="noopener nofollow">{html.escape(c[2])}</a>' if c[3] else html.escape(c[2])
    return f'<small class="paper__src">Фото: {html.escape(c[1])}, {lic}</small>'


def article_page(a, arts):
    pre = "../"
    body, toc = render_body(a, pre, arts)
    place = "art" + a["metka"].replace("-", "")[:40]
    same = [x for x in arts if x is not a and x["cat"] == a["cat"]]
    rest = [x for x in arts if x is not a and x not in same]
    nxt = (same + sorted(rest, key=lambda x: abs(x["order"] - a["order"])))[:3]
    toc_html = "".join(f'<a href="#{i}">{html.escape(t)}</a>' for i, t in toc)
    # Разметка для поиска. Адреса сразу боевые (тест закрыт от поисковиков): перенос их не трогает.
    url = f"{SITE_URL}/articles/{a['slug']}"
    izmeneno, opublikovano = a["upd_iso"], a["pub_iso"]
    if opublikovano > izmeneno:
        sys.exit(f"{a['slug']}.md: opublikovano ({opublikovano}) позже obnovleno ({izmeneno}) – допишите или поправьте obnovleno")
    ld = {"@context": "https://schema.org", "@type": "Article", "headline": a["title"], "description": a.get("seo_desc") or a["lead"],
          "inLanguage": "ru", "image": [f"{SITE_URL}/{og_image(a) or 'img/' + a['img']}"],
          "datePublished": opublikovano, "dateModified": izmeneno,
          "author": {"@type": "Organization", "name": "asilohelp", "url": SITE_URL + "/"},
          "publisher": {"@type": "Organization", "@id": SITE_URL + "/#org", "name": "ЛГБТ-беженство | Испания", "alternateName": "asilohelp",
                        "url": SITE_URL + "/", "logo": {"@type": "ImageObject", "url": SITE_URL + "/img/logo.svg"}},
          "mainEntityOfPage": {"@type": "WebPage", "@id": url,
                               # проверка юристом (Саша 07.12.2026: «статья проверена юристом проекта Asilohelp», имя не указываем)
                               "reviewedBy": {"@type": "Organization", "@id": SITE_URL + "/#org", "name": "asilohelp"},
                               "lastReviewed": izmeneno}}
    ld_crumbs = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Главная", "item": SITE_URL + "/"},
        {"@type": "ListItem", "position": 2, "name": "Статьи", "item": SITE_URL + "/articles"},
        {"@type": "ListItem", "position": 3, "name": a["short"], "item": url}]}
    if a.get("faq"):
        ld_faq = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": re.sub("<[^>]+>", "", ans)}} for q, ans in a["faq"]]}
    else:
        ld_faq = None
    defs = {k: [SLOVAR[k][0], typo(html.escape(SLOVAR[k][1]))] for k in a.get("terms", [])}
    terms_js = (f'<script type="application/json" id="terms">{json.dumps(defs, ensure_ascii=False)}</script>' if defs else "")
    jsonld = terms_js + f'<script type="application/ld+json">{ld_json(ld)}</script>\n<script type="application/ld+json">{ld_json(ld_crumbs)}</script>' + (
        f'\n<script type="application/ld+json">{ld_json(ld_faq)}</script>' if ld_faq else "")
    # seo_title / seo_desc – короче для выдачи Google (title ≤ 60, description ≤ 160); H1 и разметка остаются полными
    # дата публикации видна под заголовком; «обновлено» – только если статью правили позже (Саша, 06.12.2026)
    upd = (f'<span>Обновлено <time datetime="{izmeneno}">{data_ru(izmeneno)}</time></span>' if izmeneno != opublikovano else "")
    og_img = og_image(a)
    og = {"title": a.get("seo_title") or a["title"], "desc": a.get("seo_desc") or a["lead"], "img": og_img,
          "url": f"articles/{a['slug']}.html", "alt": (foto_parts(a) or [""])[0], "pub": opublikovano, "upd": izmeneno} if og_img else None
    # «Оценить шансы» в шапке статьи – своя метка у каждой статьи, сразу в оценку шансов (Саша, 04.12.2026)
    return head(a.get("seo_title") or a["title"], a.get("seo_desc") or a["lead"], pre, "news", og).replace("start=site_statya_header_", f"start=site_{place}_header_") + f"""
<div class="progress" aria-hidden="true"></div>
<main id="top" class="art-pg">
  <div class="wrap">
    <nav class="crumb" aria-label="Навигация"><a href="{pre}index.html">Главная</a> / <a href="{pre}articles.html">Статьи</a> / <a href="{pre}articles.html#cat={html.escape(a['cat'])}">{html.escape(a['cat'])}</a></nav>
    <div class="art-layout">
      <article class="paper paper--cover-top">
        {paper_img(a, pre)}
        <header class="paper__head">
          <h1>{html.escape(a['title'])}</h1>
          <div class="meta"><span>{data_html(a)}</span>{upd}<span>{a['min']} мин чтения</span></div>
          {PROVERENO}
          <p class="paper__lead">{html.escape(a['lead'])}</p>
          <div class="share share--ico"><button type="button" data-share aria-label="Поделиться" title="Поделиться"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></button><button type="button" data-copy aria-label="Скопировать ссылку" title="Скопировать ссылку"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button><a href="https://t.me/share/url?url=https%3A%2F%2Fasilohelp.com%2Farticles%2F{a['slug']}" target="_blank" rel="noopener" aria-label="Отправить в Telegram" title="Отправить в Telegram"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M21.9 4.4 18.8 19c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-1 .5l.3-4.7 8.6-7.8c.4-.3-.1-.5-.6-.2L6.9 13 2.3 11.6c-1-.3-1-1 .2-1.5L20.5 3.2c.8-.3 1.6.2 1.4 1.2z"/></svg></a></div>
        </header>
        <div class="prose">
{body}
        </div>
      </article>
      <aside class="aside">
        <nav class="toc" aria-label="На этой странице"><small>На этой странице</small>{toc_html}<a class="up" href="#top">↑ К началу</a></nav>
        <div class="hola"><b>¡Hola!</b><p>Хотите пройти путь с командой?</p><span>Оценка шансов – бесплатно, ответим в течение суток.</span><a href="{BOT}site_{place}_hola_chances" target="_blank" rel="noopener">Оценить шансы</a></div>
      </aside>
    </div>

    <section class="next">
      <h2 class="sec-title">Продолжим читать?</h2>
      <div class="grid" data-reveal-group="0.08">{''.join(card(x, pre) for x in nxt)}</div>
    </section>

  </div>
{bloki.blok('zayavka', bloki.zayavka('articles/' + a['slug'] + '.html'))}

</main>
{jsonld}
""" + foot(pre, ART_JS)


# ── список статей ───────────────────────────────────────────────────────────

LIST_JS = """<script>
  // рубрики: фильтр карточек, рубрика в адресе (#cat=Кейс)
  (() => {
    const btns = [...document.querySelectorAll('.filters button')], cards = [...document.querySelectorAll('#all .card')];
    const set = cat => {
      btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
      cards.forEach(c => c.hidden = cat !== 'all' && c.dataset.cat !== cat);
      document.getElementById('all').classList.toggle('is-filtered', cat !== 'all');
    };
    btns.forEach(b => b.addEventListener('click', () => { set(b.dataset.cat); history.replaceState(null, '', b.dataset.cat === 'all' ? location.pathname : '#cat=' + b.dataset.cat); }));
    const m = decodeURIComponent(location.hash).match(/^#cat=(.+)$/);
    if (m && btns.some(b => b.dataset.cat === m[1])) { set(m[1]); document.getElementById('fresh').scrollIntoView(); }
  })();
</script>"""


WIDE = {"who-can-apply": "left", "writing-your-case": "right", "before-leaving": "left"}


def list_page(arts):
    pre = ""
    lead, rest = arts[0], arts
    by = {a["slug"]: a for a in arts}
    must = [by[s] for s in MUST if s in by] or arts[1:4]
    cats = [c for c in CATS if any(a["cat"] == c for a in arts)]
    must_html = "".join(
        f'<a href="articles/{a["slug"]}.html"><span class="n"><b>{i:02d}</b>{html.escape(a["cat"])}</span><strong>{html.escape(a["short"])}</strong><span>{data_html(a)} · {a["min"]} мин</span></a>'
        for i, a in enumerate(must, 1))
    # Figma 5120:2863 (Саша, 27.11.2026): большие карточки чередуются – слева, справа, слева;
    # между ними ряды из трех, последние две статьи – по половине ряда (сетка в chitaemost.css)
    items = rest[1:]
    grid = "".join(card(a, pre, wide=a["slug"] in WIDE,
                        extra=(" card--right" if WIDE.get(a["slug"]) == "right" else "")
                        + (" card--half" if i >= len(items) - 2 and a["slug"] not in WIDE else ""))
                   for i, a in enumerate(items))
    filters = '<button type="button" data-cat="all" aria-pressed="true">Все</button>' + "".join(
        f'<button type="button" data-cat="{html.escape(c)}" aria-pressed="false">{html.escape(c)}</button>' for c in cats)
    return head("Статьи об убежище в Испании для ЛГБТ", "Гайды об убежище и международной защите в Испании для ЛГБТ-людей: кейс, доказательства, подача, интервью, документы и жизнь после.", pre, "news") + f"""
<main id="top" class="pg">
  <div class="wrap">
    <div class="pg-head" data-reveal>
      <h1>Статьи и гайды<span>о защите в Испании</span></h1>
      <p>Чтобы понимать процедуру и чувствовать себя увереннее.<span class="pg-head__gap"></span> Пишем по своему опыту и опыту людей, которые прошли этот путь.</p>
    </div>

    <!-- база знаний как на главной (Figma 5120:2863, Саша 28.11.2026) -->
    <section class="kbs" id="kb">
      <div class="kb__box kb__box--v2" data-reveal>
        <div class="kb__title">База знаний</div>
        <p class="kb__ver">версия 1.6</p>
        <p class="kb__lead">Все, что мы узнали на своем опыте: загранпаспорт и виза, интервью, красная карта и гражданство</p>
        <div class="kb__nums">
          <div><b>12</b><span>авторов<br>и редакторов</span></div>
          <div><b>1800+</b><span>регулярных<br>пользователей</span></div>
          <div><b>37</b><span>гайдов<br>и чек-листов</span></div>
        </div>
        <a class="btn btn--accent btn--pill m-btn m-btn--accent" href="{BOT}site_articles_kb" target="_blank" rel="noopener"><span class="up">Забрать бесплатно</span> <img class="m-arrow" src="{pre}img/arrow-white46.svg" alt="" width="46" height="46"></a>
        <div class="fl fl--screens m-float" style="--dur:10s;--lift:-8px" aria-hidden="true"><img src="{pre}img/kb-screens.jpg" alt=""></div>
        <div class="fl fl--timeline m-float" style="--dur:12s;--delay:-4s;--lift:-7px" aria-hidden="true"><img src="{pre}img/kb-timeline.jpg" alt=""><p>Весь путь на одной схеме · автор: Мила Юма</p></div>
        <div class="fl fl--inside m-float" style="--dur:9s;--delay:-2s;--lift:-10px" aria-hidden="true"><b>Внутри</b><span>До отъезда</span><span>Кейс</span><span>Доказательства</span><span>Интервью</span><span>Подача в Испании</span></div>
      </div>
    </section>

    <div class="top">
      <a class="feat m-card" href="articles/{lead['slug']}.html" data-reveal>
        <div class="feat__text">
          <span class="tag">Главный гайд · {html.escape(lead['cat'])}</span>
          <h2>{html.escape(lead['title'])}</h2>
          <p>{html.escape(lead['lead'])}</p>
          <span class="feat__go">Читать гайд <i aria-hidden="true">↗</i></span>
          <span class="feat__meta">{data_html(lead)} · {lead['min']} мин · автор: команда asilohelp</span>
        </div>
        <div class="feat__img"><img src="img/{lead['img']}" alt=""{lead['pos_attr']}></div>
      </a>
      <div class="must" data-reveal><small>Стоит прочитать</small>{must_html}</div>
    </div>

    <section class="fresh" id="fresh">
      <div class="fresh__bar">
        <h2 class="sec-title">Все статьи</h2>
        <div class="filters" role="group" aria-label="Рубрики">{filters}</div>
      </div>
      <div class="grid" id="all" data-reveal-group="0.06">{grid}</div>
    </section>

  </div>
{bloki.blok('zayavka', bloki.zayavka('articles.html'))}

</main>
""" + foot(pre, LIST_JS)


# ── О нас ───────────────────────────────────────────────────────────────────

def about_page():
    body = (ROOT / "source" / "o-nas.body.html").read_text(encoding="utf-8")
    body = body.replace("{{CTA}}", cta("", "about"))
    return head("О нас", "Команда ЛГБТ-людей и союзников: многие из нас сами получили международную защиту в Испании.", "", "us") + body + foot("")


# ── 404 (Figma 5128:2937 компьютер / 5129:2937 телефон, 27.11.2026) ─────────────

E404_CSS = """<style>
.e404 { padding: 150px 0 45px; text-align: center; }
.e404__num { font-weight: 500; font-size: 300px; line-height: 270px; letter-spacing: -.06em; color: #F7E9EB; }
.e404 h1 { margin-top: 7px; font-weight: 500; font-size: 56px; line-height: 1.05; letter-spacing: -.05em; color: var(--ink); }
.e404 h1 span { display: block; font-weight: 300; color: #555968; }
.e404__lead { max-width: 600px; margin: 22px auto 0; font-size: 16px; line-height: 1.55; color: #777880; }
.e404__btns { display: flex; justify-content: center; gap: 12px; margin-top: 27px; }
.e404__btns .btn { height: 56px; font-size: 15px; }
.e404__btns .btn--pill { gap: 16px; }
.e404__light { background: #F5F5F7; color: var(--ink); padding: 0 26px; transition: background .2s; }
.e404__light:hover { background: var(--beige, #EFEAE4); }
@media (max-width: 600px) {
  .e404 { padding: 147px 0 47px; }
  .e404__num { font-size: 132px; line-height: 118.8px; }
  .e404 h1 { margin-top: 52px; font-size: 27px; letter-spacing: -.04em; }
  .e404__lead { margin-top: 22px; font-size: 15px; }
  .e404__btns { flex-direction: column; gap: 12px; margin-top: 28px; }
  .e404__btns .btn--pill { position: relative; padding: 0 56px; }
  .e404__btns .btn--pill img { position: absolute; right: 5px; top: 5px; }
}
</style>
"""

# 404 отдается по любому адресу (/a/b/c), поэтому все относительные ссылки считаем от корня сайта:
# на тесте (GitHub Pages) это /asilohelp-test/, на бою tools/perenos.py ставит <base href="/">
BASE_404 = """<script>document.write('<base href="' + (location.hostname.endsWith('github.io') ? '/asilohelp-test/' : '/') + '">')</script>"""


def page_404():
    body = f"""{E404_CSS}
<main id="top" class="e404"><div class="wrap">
  <div class="e404__num" aria-hidden="true">404</div>
  <h1>Такой страницы нет,<span>но путь продолжается</span></h1>
  <p class="e404__lead">Возможно, ссылка устарела или в адресе опечатка. Начните с главной или загляните в статьи: там все этапы защиты по шагам.</p>
  <div class="e404__btns">
    <a class="btn btn--accent btn--pill m-btn m-btn--accent" href="index.html">На главную <img class="m-arrow" src="img/arrow-white46.svg" alt="" width="46" height="46"></a>
    <a class="btn e404__light m-btn" href="articles.html">Статьи и база знаний</a>
  </div>
</div></main>
"""
    h = head("Страница не найдена", "Такой страницы нет, но путь продолжается.", "", "404") + body + foot("")
    h = h.replace("<head>\n", "<head>\n" + BASE_404 + "\n", 1)
    return h.replace("start=site_statya_", "start=site_404_")


def main():
    arts = sorted((parse(p) for p in SRC.glob("*.md") if p.name != "FORMAT.md"), key=lambda a: (a["order"], a["slug"]))
    if not arts:
        sys.exit("нет статей в source/articles")
    OUT.mkdir(exist_ok=True)
    for old in OUT.glob("*.html"):
        old.unlink()
    for a in arts:
        (OUT / f"{a['slug']}.html").write_text(dopolni(typo(article_page(a, arts)), f"articles/{a['slug']}.html"), encoding="utf-8")
    (ROOT / "articles.html").write_text(dopolni(typo(list_page(arts).replace("start=site_statya_", "start=site_stati_")), "articles.html"), encoding="utf-8")  # метка кнопок: site_stati_…
    if (ROOT / "source" / "o-nas.body.html").exists():
        (ROOT / "about.html").write_text(dopolni(typo(about_page().replace("start=site_statya_", "start=site_onas_")), "about.html"), encoding="utf-8")  # метка кнопок: site_onas_…
    # витрина блоков для команды (Саша 03.12.2026): docs/makety-blokov.html, на сайт не переносится (perenos.py пропускает docs/)
    mk = ROOT / "source" / "makety-blokov.md"
    if mk.exists():
        (ROOT / "docs" / "makety-blokov.html").write_text(typo(article_page(dict(parse(mk), slug=arts[0]["slug"]), arts)), encoding="utf-8")  # slug чужой – только чтобы собрать блок заявки; метки кнопок – site_artmakety_…
    (ROOT / "404.html").write_text(dopolni(typo(page_404()), "404.html"), encoding="utf-8")  # страница 404 (метки site_404_…)
    print(f"статей: {len(arts)} → articles/, articles.html" + (", about.html" if (ROOT / 'about.html').exists() else ""))


if __name__ == "__main__":
    main()
