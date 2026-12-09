"""Поиск признаков сгенерированного текста и нарушений правил руководства.

Скрипт только показывает места. Решение и правка глазами, по SKILL.md.

  python signs.py quickstart 12        разделы карточки из app/data.json (номера как в section_text.py)
  python signs.py quickstart           вся карточка
  python signs.py файл.md              любой текстовый файл, адрес = номер строки
  python signs.py файл.json            все строки JSON, адрес = путь в файле
  python signs.py -                    текст из stdin (черновик из чата)
  ключ --strong                        без пометок «?», только явные признаки
"""

import json
import re
import sys
from pathlib import Path

DATA = Path(r"D:\Project\Git ASU_PGR\asu-pgr-doc\app\data.json")

# Ключи-заголовки: тире и Заглавные Слова в них недопустимы вовсе.
TITLE_KEYS = {"title", "text", "subtitle", "caption", "navTitle", "label", "keyIndicatorsTitle"}
SKIP_KEYS = {"src", "step", "horizontal", "id", "group", "review", "image", "demos", "directory", "cornerLink"}

W = r"[а-яёa-z]*"  # хвост слова
ITEM = r"[«\w][\w«»…-]*(?: [\w«»…-]+){0,2}"  # пункт перечня: до трёх слов


def rx(*parts: str) -> re.Pattern:
    return re.compile("|".join(parts), re.IGNORECASE)


# (метка, сила, шаблон). Сила «!» признак, «?» проверить глазами.
CHECKS = [
    ("длинное тире", "!", re.compile(r"[—–]")),
    ("важность вместо факта", "!", rx(
        rf"\bигра{W}\s+(\w+\s+)?рол", rf"\bключев{W}\s+(рол|момент|значени|элемент|звен)", rf"\bслуж{W}\s+(основ|напомин|инструмент|символ)",
        rf"\bвыступа{W}\s+(в качестве|символ|инструмент)", rf"\bнеотъемлем{W}", rf"\bважн{W}\s+(рол|мест|значени|элемент)",
        rf"\bзначим{W}", rf"\bсимволизир{W}", rf"\bнеизгладим{W}", rf"\bповоротн{W}")),
    ("поверхностный анализ, неодушевлённый деятель", "!", rx(
        rf"\bобеспечива{W}", rf"\bобеспеч(ит|ат|ено|ен)\w*", rf"\bподч[её]ркива{W}", rf"\bподчеркн\w+",
        rf"\bотража{W}", rf"\bотраз(ит|ят)\b", rf"\bдемонстрир{W}", rf"\bспособству{W}", rf"\bсодейству{W}",
        rf"\bпозволя{W}", rf"\bпозвол(ит|ят)\b", rf"\bвлия{W}\s+на\b")),
    ("рекламная лексика", "!", rx(
        rf"\bудобн{W}", rf"\bинтуитивн{W}", rf"\bмощн{W}", rf"\bэффективн{W}", rf"\bгибк{W}", rf"\bсовременн{W}",
        rf"\bуникальн{W}\s+(возможност|особенност|функци|инструмент)", rf"\bбогат{W}", rf"\bширок{W}\s+(возможност|спектр|набор|круг)", rf"\bкомплексн{W}",
        rf"\bвсесторонн{W}", rf"\bбесшовн{W}", rf"\bоптимальн{W}", r"\bлегко\b", r"\bбез труда\b", rf"\bнадёжн{W}|\bнадежн{W}")),
    ("дидактика", "!", rx(
        r"\bважно\s+(отметить|помнить|учесть|понимать|учитывать)", r"\bстоит\s+(отметить|учесть|помнить|обратить)",
        r"\bследует\s+(отметить|помнить|учесть|иметь в виду|учитывать)", r"\bнеобходимо\s+(отметить|помнить|учитывать)",
        r"\bобратите внимание\b", r"\bне забывайте\b", r"\bможет\s+(варьироваться|отличаться|различаться)",
        r"\bкрайне важно\b")),
    ("итоговая фраза", "!", rx(
        r"\bв целом\b", r"\bтаким образом\b", r"\bв заключение\b", r"\bподводя итог", r"\bвкратце\b", r"\bрезюмируя\b",
        r"\bв итоге\b", r"^итак\b")),
    ("перспективы и состояние разработки", "!", rx(
        r"\bнесмотря на\b", rf"\bперспектив{W}", r"\bв дальнейшем\b", r"\bв будущем\b", rf"\bпланиру{W}",
        rf"\bне реализован{W}", rf"\bв разработке\b")),
    ("состояние разработки или условие?", "?", rx(rf"\bнедоступн{W}", rf"\bне поддержива{W}", r"\bпока не\b")),
    ("оговорка о неполноте", "!", rx(
        r"\bпо состоянию на\b", r"\bна момент\b", r"\bна основе имеющ", r"\bимеющейся информаци",
        rf"\bне\s+(широко\s+)?задокументирован{W}", rf"\bсведения\s+ограничен{W}")),
    ("фраза чат-бота", "!", rx(
        r"\bконечно\b", r"\bбезусловно\b", r"\bнадеюсь\b", r"\bсообщите\b", r"\bесли хотите\b", r"\bдавайте\b",
        r"\bвот\s+(текст|вариант|черновик|описание)", r"\bв стиле\b", r"\bвы абсолютно правы\b")),
    ("параллелизм", "!", rx(r"\bне только\b", r"\bне просто\b", r"\bречь идёт не\b|\bречь идет не\b")),
    ("обобщение вместо детали", "!", rx(
        r"\bи\s+т\.\s?[пд]\.", r"\bи\s+др\.", r"\bи\s+(другие|другое|прочие|прочее|остальн\w+|многое другое)\b",
        r"\bтак далее\b", r"\bкак правило\b", r"\bв большинстве случаев\b", rf"\bразличн{W}", rf"\bразнообразн{W}",
        r"\bмногие\b", r"\bнекоторые\b", r"\bряд\s+\w+", rf"\bмножеств{W}")),
    ("указательное слово вместо элемента", "!", rx(
        r"\bздесь\b", r"\bтут\b", r"\bтам\b", r"\bрядом\b", r"\bсюда\b", r"\bотсюда\b", r"\bтуда\b",
        rf"\bданн(ый|ая|ое|ого|ому|ом|ой|ую)\b(?! момент)")),  # «данные» как существительное не трогать
    ("канцелярит", "!", rx(
        rf"\bосуществля{W}", r"\bпосредством\b", r"\bв рамках\b", r"\bв целях\b", r"\bс целью\b",
        r"\bпроизвод(ится|ятся)\b", r"\bпри наличии\b")),
    ("«является», «представляет собой»: можно глаголом?", "?", rx(r"\bпредставля\w+ собой\b", r"\bявля(ется|ются)\b")),
    ("слово не из словаря интерфейса («экран» только у борта)", "!", rx(rf"\bсекци{W}", rf"\bэкран{W}")),
    ("разметка чата (в data.json её нет)", "!", re.compile(r"\*\*|__|`|^#+\s|^\s*[*•]\s", re.MULTILINE)),
    ("метка чат-бота в ссылке", "!", re.compile(r"utm_source")),
    ("код и латиница", "!", re.compile(r"\b[a-z]+_[a-z_]+\b|\b[A-Z]+_[A-Z_]+\b|\b[a-z]+[A-Z]\w*\b")),
    ("обязательность и запреты", "?", rx(rf"\bобязательн{W}", rf"\bопциональн{W}", r"\bнельзя\b", r"\bне может\b")),
    ("название и пояснение через двоеточие («Поле»: текст); писать предложением: «В поле «…» введите…»", "!", re.compile(r"»\s*:")),
    ("«например» в инструкции: писать точно, без примеров (пользователь 14.10.2026)", "!", re.compile(r"\b[Нн]апример\b")),
    ("двоеточие внутри фразы", "?", re.compile(r":\s*\S")),
    # «от погрузки до отчётности»; «от предыдущей точки до новой» не ловится: после «от» нет отглагольного слова
    ("от … до (меризм?)", "?", re.compile(
        r"\bот\s+[а-яё]+(ки|ния|тия|сти|ства|ции|ций|ов)\b(?![^.;]*\d)[^.;]{0,40}?\bдо\s+[а-яё]+", re.IGNORECASE)),
    ("перечень ровно из трёх: это всё, что есть?", "?", re.compile(
        rf"(?<![\w«]){ITEM}, {ITEM} и {ITEM}(?=[.;]|$| в | на | с | для )")),
    ("деепричастие: чьё действие?", "?", rx(
        rf"\b\w{{3,}}(уя|юя|ясь|вшись)\b", r"\b(нажав|выбрав|открыв|указав|заполнив|получив|сохранив|изменив|учитывая|"
        r"используя|нажимая|выбирая|открывая|показывая|отображая|формируя|позволяя|обеспечивая|подчёркивая|"
        r"подчеркивая|отражая|демонстрируя)\b")),
]

VERB = re.compile(
    r"\b[а-яё]+(ет|ёт|ит|ут|ют|ат|ят|ется|ётся|ится|утся|ются|атся|ятся|ите|йте|ьте|ай|яй|ей|ал|ял|ил|ыл|ел|ла|ло|ли|ть|"
    r"ться|ен|ена|ено|ены|ан|ана|ано|аны|ся|сь)\b|\b(нет|есть|можно|надо|нужен|нужна|нужно|нужны|видно|виден|видна|"
    r"видны|должен|должна|должно|должны|доступен|доступна|доступно|доступны)\b",
    re.IGNORECASE)
MARKER = re.compile(r"^\s*(?:\d+\.\s+|(?:⚠️|💡)?\s*—\s+|⚠️\s*|💡\s*|▸\s*)")
EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF]")
GLYPHS = re.compile("[⚠️💡☰✓✔✕✖]")  # маркеры выносок и значки интерфейса в тексте допустимы


def clean(s: str) -> str:
    s = re.sub(r'<span class="rev-old">.*?</span>', "", s)  # прежний текст вычитки не проверять
    return re.sub(r"<[^>]+>", "", s)


def sentences(s: str) -> list[str]:
    return [p for p in re.split(r"(?<=[.!?])\s+(?=[А-ЯЁA-Z«\d])", s) if p.strip()]


def check(text: str, title: bool, bort: bool = False, md: bool = False) -> list[tuple[str, str, str]]:
    hits = []
    cell = md and re.match(r"^\s*[|>]", text)  # строка таблицы или формулы: фраз в ней нет
    if md:  # в .md разметка законна, признак только её избыток
        if re.match(r"^\s*(?:[-*]|\d+\.)\s*\*\*[^*]+\*\*\s*[:.—–-]", text):
            hits.append(("!", "пункт с жирным заголовком", text.strip()[:50]))
        elif text.count("**") >= 4:
            hits.append(("?", "жирный несколько раз в строке: по делу?", text.strip()[:50]))
        text = re.sub(r"\*\*|`", "", re.sub(r"^\s*(?:#+|[-*]|\|)\s*", "", text))
    marker = MARKER.match(text)
    body = clean(text[marker.end():] if marker else text).strip()
    if not body:
        return hits
    # Надписи интерфейса в «ёлочках» цитируются как есть, их слова не проверять.
    own = re.sub(r"«[^«»]*(«[^«»]*»[^«»]*)*»", "«…»", body)
    for label, level, pat in CHECKS:
        if bort and label.startswith("слово не из словаря") or md and label.startswith("разметка чата"):
            continue
        for m in pat.finditer(own):
            frag = m.group().strip()
            before = own[:m.start()].rstrip()
            if label.startswith("перечень") and before.endswith(","):
                continue  # хвост длинного перечня
            if label == "двоеточие внутри фразы":
                if before.endswith("»") or len(before.split()) <= 3:
                    continue  # «Сообщение»: пояснение; «Как открыть:» и другие ярлыки
                frag = own[max(0, m.start() - 25):m.end() + 15]
            hits.append((level, label, frag))
    if title:
        caps = [w for w in re.findall(r"(?<![«\w])[А-ЯЁ][а-яё]+", re.sub(r"«[^»]*»", "", body))[1:]]
        if caps:
            hits.append(("!", "заглавные буквы в заголовке", " ".join(caps)))
        if EMOJI.search(body):
            hits.append(("!", "эмодзи в заголовке или подписи", body[:40]))
    elif not cell:
        if EMOJI.search(GLYPHS.sub("", body)):
            hits.append(("?", "эмодзи в тексте", body[:40]))
        for sn in sentences(body):
            n = len(re.findall(r"[\wё-]+", sn))
            if n > 25:
                hits.append(("?", f"длинное предложение, {n} слов: одна мысль?", sn[:60] + "…"))
            # Фраза с тире уже отмечена выше, вторая пометка ничего не добавит.
            if n >= 2 and sn.rstrip().endswith(".") and "—" not in sn and not VERB.search(re.sub(r"«[^»]*»", "", sn)):
                hits.append(("?", "нет сказуемого?", sn[:60]))
    return hits


def walk(node, path: str, key: str = ""):
    if isinstance(node, dict):
        for k, v in node.items():
            if k not in SKIP_KEYS:
                yield from walk(v, f"{path}.{k}" if path else k, k)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from walk(v, f"{path}[{i}]", key)
    elif isinstance(node, str):
        yield path, node, key in TITLE_KEYS


def sources(args: list[str]):
    if args[0] == "-":
        sys.stdin.reconfigure(encoding="utf-8")
        for i, ln in enumerate(sys.stdin.read().splitlines(), 1):
            yield f"стр. {i}", ln, False
        return
    p = Path(args[0])
    if p.suffix.lower() == ".json" and p.exists():
        yield from walk(json.loads(p.read_text(encoding="utf-8")), "")
        return
    if p.exists():
        for i, ln in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
            yield f"стр. {i}", ln, ln.lstrip().startswith("#")
        return
    card = json.loads(DATA.read_text(encoding="utf-8"))["cards"][args[0]]
    items = card["steps"] if isinstance(card, dict) else card
    only = {int(a) for a in args[1:]}
    for i, it in enumerate(items):
        if not only or i in only:
            yield from walk(it, f"{args[0]}[{i}]")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = [a for a in sys.argv[1:] if a != "--strong"]
    strong = "--strong" in sys.argv
    if not args:
        print(__doc__)
        return
    bort = "bort" in args[0].lower() or "борт" in args[0].lower()
    md = args[0].lower().endswith(".md")
    total: dict[tuple[str, str], int] = {}
    for addr, text, title in sources(args):
        hits = [h for h in check(text, title, bort, md) if not strong or h[0] == "!"]
        if not hits:
            continue
        print(f"\n{addr}  {clean(text).strip()[:110]}")
        for level, label, frag in hits:
            key = (level, label.split(",")[0] if label.startswith("длинное предл") else label)
            total[key] = total.get(key, 0) + 1
            print(f"   {level} {label}: «{frag}»")
    print("\nИтого:")
    for (level, label), n in sorted(total.items(), key=lambda kv: (kv[0][0] != "!", -kv[1])):
        print(f"   {level} {n:4}  {label}")


if __name__ == "__main__":
    main()
