#!/usr/bin/env python3
"""Размеры картинок в разметке: <img> без width/height получает настоящие размеры файла (Саша, 06.12.2026).

Зачем: браузер заранее знает пропорции картинки и оставляет под нее место – страница не прыгает, пока картинка грузится.
Вид страницы не меняется: размер на экране по-прежнему задают стили (везде, где картинка стоит, у нее есть width и height в CSS).

    python3 source/kartinki.py          – допишет размеры на страницах, которые правятся руками (STRANICY);
    python3 source/kartinki.py --check  – только проверит их.

Собранные страницы (статьи, «Статьи», «О нас», 404) получают размеры при сборке: build_stati.py зовет dopolni().
Общие блоки (отзывы, «¿Empezamos?») – в bloki.py. loading="lazy" этот скрипт не ставит: что грузить позже, решает автор блока
(первый экран лениво грузить нельзя).
Без сторонних пакетов: размеры JPEG, PNG, WebP и GIF читаются из заголовка файла.
"""
import pathlib, re, struct, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
# Страницы, которые не собирает build_stati.py. Архив, пробы и скрытые страницы услуг не трогаем.
STRANICY = ["index.html", "faq.html", "reviews.html", "privacy.html"]
_cache = {}


def razmer(path):
    """(ширина, высота) растровой картинки или None (SVG, нет файла, незнакомый формат)."""
    path = pathlib.Path(path)
    if path not in _cache:
        try:
            _cache[path] = _razmer(path.read_bytes())
        except (OSError, struct.error, IndexError):
            _cache[path] = None
    return _cache[path]


def _razmer(d):
    if d[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", d[16:24])
    if d[:6] in (b"GIF87a", b"GIF89a"):
        return struct.unpack("<HH", d[6:10])
    if d[:4] == b"RIFF" and d[8:12] == b"WEBP":
        kind = d[12:16]
        if kind == b"VP8 ":
            w, h = struct.unpack("<HH", d[26:30])
            return w & 0x3FFF, h & 0x3FFF
        if kind == b"VP8L":
            b = struct.unpack("<I", d[21:25])[0]
            return (b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1
        if kind == b"VP8X":
            return int.from_bytes(d[24:27], "little") + 1, int.from_bytes(d[27:30], "little") + 1
        return None
    if d[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(d):
            if d[i] != 0xFF:
                i += 1
                continue
            m = d[i + 1]
            if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7 or m == 0xFF:
                i += 2 if m != 0xFF else 1
                continue
            n = struct.unpack(">H", d[i + 2:i + 4])[0]
            if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):  # SOF: высота, ширина
                h, w = struct.unpack(">HH", d[i + 5:i + 9])
                return w, h
            i += 2 + n
    return None


def dopolni(html, page):
    """Дописывает width и height каждому <img> страницы page (путь от корня сайта), у которого нет ни того, ни другого."""
    base = (ROOT / page).parent

    def zamena(m):
        tag = m.group(0)
        if re.search(r'\s(?:width|height)=', tag) or "dark__photo" in tag:  # блок «Оцените шансы» не трогаем
            return tag
        src = re.search(r'\ssrc="([^"]+)"', tag)
        if not src or re.match(r"[a-z]+:|//", src.group(1)):
            return tag
        r = razmer(base / src.group(1).split("?")[0].split("#")[0])
        if not r:
            return tag
        return re.sub(r'(\ssrc="[^"]+")', rf'\1 width="{r[0]}" height="{r[1]}"', tag, count=1)

    # Не трогаем: <picture> (у телефона и компьютера разные файлы и пропорции) и общие блоки с метками blok: – их пишет bloki.py.
    kuski = re.split(r"(<picture\b.*?</picture>|<!-- blok:(\w+) -->.*?<!-- /blok:\2 -->)", html, flags=re.S)
    return "".join(k if i % 3 else re.sub(r"<img\b[^>]*>", zamena, k) for i, k in enumerate(kuski) if i % 3 != 2)


def main():
    check = "--check" in sys.argv
    bad = []
    for page in STRANICY:
        p = ROOT / page
        s = p.read_text(encoding="utf-8")
        new = dopolni(s, page)
        if new != s:
            if check:
                bad.append(page)
            else:
                p.write_text(new, encoding="utf-8")
                print("обновлено:", page)
    if check and bad:
        raise SystemExit("У картинок нет width/height: " + ", ".join(bad) + ". Запустите python3 source/kartinki.py")
    if check:
        print("Размеры картинок на месте")


if __name__ == "__main__":
    main()
