"""Проверка текста Фичи.md: только названия и описания, колонка «Путь» и даты не смотрятся.

Общие признаки берутся из doc-text/scripts/signs.py, сверху свои для каталога фич.
Скрипт только показывает места. Решение и правка глазами, по SKILL.md.

  python feat_text.py                  весь файл
  python feat_text.py 240 260          строки файла с 240 по 260
  python feat_text.py --strong         без пометок «?»
  python feat_text.py --file <путь>    другой файл того же вида (например, редакция из versions)
"""

import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "doc-text" / "scripts"))
import signs  # noqa: E402

FEATURES = Path(r"D:\Project\Git ASU_PGR\asu-pgr-doc\service_catalog\features\Фичи.md")
COLS = ["модуль", "описание модуля", "подмодуль", "описание подмодуля", "функция", "описание функции", "путь", "добавлено"]
W = signs.W

# Признаки каталога фич (пользователь 15.10.2026).
OWN = [
    ("состояние разработки: писать только то, что есть", "!", signs.rx(
        rf"\bзаглушк{W}", rf"\bне реализован{W}", rf"\bне подключ{W}", r"\bпока не\b", r"\bсейчас\s+(нет|не)\b",
        rf"\bзаготовк{W}", r"\bрыба\b", rf"\bв разработке\b", r"\bTODO\b", rf"\bне доделан{W}", rf"\bне готов{W}")),
    ("«пока»: условие или состояние разработки?", "?", re.compile(r"\b[Пп]ока\b(?! не\b)")),
    ("прошлое время: писать, что есть сегодня", "!", signs.rx(
        rf"\bоставлен{W}\s+для\b", r"\bбольше\s+не\b", r"\bуже\s+не\b")),
    ("история правок: новизну несут жирный и дата «Добавлено»", "!", signs.rx(
        # «стало» и «разложена» не ловятся: колонки лога «было, стало», «техника разложена по маршрутам»
        r"\bпоявил(ся|ась|ось|ись)\b", r"\bдобавлен(а|о|ы)?\b", r"\bдобавил(и|ась|ось|ся)?\b", r"\bстал(а|и)?\b",
        r"\bтеперь\b", r"\bраньше\b", r"\bранее\b", rf"\bпрежн{W}", r"\bбольше не\b", rf"\bпереехал{W}",
        r"\bпереименован(а|о|ы)?\b", r"\bвынесен(а|о|ы)?\b", r"\bвместо одного\b")),
    ("заметка автору, а не читателю", "!", signs.rx(
        r"\bне путать\b", r"\bне описывать\b", r"\bуточнить\b", r"\(тут\b", r"\bпроверить\b", r"\bне забыть\b")),
    ("жаргон разработки", "!", signs.rx(
        rf"\bбэкенд{W}", rf"\bбекенд{W}", rf"\bфронтенд{W}", rf"\bэндпоинт{W}", rf"\bэндпойнт{W}", rf"\bроут{W}",
        r"\blegacy\b", rf"\bалиас{W}", rf"\bколлаборатор{W}", rf"\bхардкод{W}", rf"\bзахардкож{W}", rf"\bмок{W}\b",
        rf"\bфич{W}\b", rf"\bрефактор{W}", rf"\bдеплой{W}", r"\bRedis\b", r"\bSSE\b", r"\bmiddleware\b", rf"\bкеш{W}|\bкэш{W}",
        rf"\bпейлоад{W}", rf"\bджейсон{W}", r"\bJSON\b")),
    ("английский дубль в скобках: оставить русское название из интерфейса", "!", re.compile(
        r"\(\s*`?[A-Za-z][\w.\-]*`?(\s*,\s*`?[A-Za-z][\w.\-]*`?)*\s*\)")),
    ("код в описании: имена из кода только в колонке «Путь»", "!", re.compile(
        r"`[^`]+`|/app/[\w\-/]*|\b[\w\-/]+\.(py|tsx?|jsx?|json|ya?ml|sql|go)\b|\b(GET|POST|PUT|PATCH|DELETE)\s+/")),
    ("«например»: назвать всё или убрать", "?", re.compile(r"\b[Нн]апример\b")),
]

# Латиница, допустимая в названиях и описаниях: форматы, протоколы, продукты, подписи интерфейса («ID метки»),
# буквы формул. Остальное английское слово («Fleet Control», «refresh») заменить русским названием из интерфейса.
LATIN_OK = {"XLSX", "CSV", "SVG", "PDF", "DWG", "DXF", "Wi-Fi", "LoRa", "MQTT", "GPS", "MAC", "Grafana", "ID"}
LATIN = re.compile(r"(?<![\w-])[A-Za-z][A-Za-z0-9_.\-]*")
LATIN_LABEL = "английское слово: русское название из интерфейса"

# Подписи интерфейса, на которые общие признаки срабатывают зря: «Эф. время» на борту, «Множественный выбор».
FALSE_HITS = (("рекламная", "эффективн", "эффективное время"), ("обобщение", "множеств", "множественный выбор"))

# Из общих признаков: что в каталоге фич шум или проверяется своим правилом выше.
SKIP = (
    "разметка чата",                    # жирный здесь метка «новое», обратные кавычки ловит своё правило
    "обязательность и запреты",         # ограничения и запреты в описании функции и есть содержание
    "«например» в инструкции",          # своё правило выше, без ссылки на инструкции
    "название и пояснение через двоеточие",
    "«является», «представляет собой»",
    "нет сказуемого",                   # описания в каталоге по сложившемуся виду именные: «Получение данных…»
)


def rows(path: Path = FEATURES):
    """Строки первой таблицы: (номер строки, ячейки, модуль, подмодуль, функция)."""
    lines = path.read_text(encoding="utf-8").split("\n")
    is_sep = lambda s: re.fullmatch(r"\|[\s:|-]*-[\s:|-]*\|?", s) is not None
    seps = [i for i, ln in enumerate(lines) if ln.strip().startswith("|") and is_sep(ln.strip())]
    if not seps:
        return
    start = seps[0] + 1
    end = seps[1] - 1 if len(seps) > 1 else len(lines)
    mod = sub = fn = ""
    for i in range(start, end):
        s = lines[i].strip()
        if not s.startswith("|"):
            continue
        # «\|» внутри ячейки не разделитель
        cells = [c.strip() for c in re.split(r"(?<!\\)\|", s.strip("|"))]
        cells += [""] * (8 - len(cells))
        if cells[0]:
            mod, sub, fn = plain(cells[0]), "", ""
        if cells[2]:
            sub, fn = plain(cells[2]), ""
        if cells[4]:
            fn = plain(cells[4])
        yield i + 1, cells, mod, sub, fn


def plain(s: str) -> str:
    return s.replace("**", "").strip()


def check_cell(text: str, bort: bool) -> list[tuple[str, str, str]]:
    hits = []
    for part in re.split(r"<br\s*/?>", text, flags=re.I):
        raw = part.replace("**", "").strip()
        if not raw:
            continue
        own = re.sub(r"«[^«»]*(«[^«»]*»[^«»]*)*»", "«…»", raw)
        for label, level, pat in OWN:
            for m in pat.finditer(own):
                hits.append((level, label, m.group().strip()))
        # Код в обратных кавычках уже отмечен своим правилом, второй раз как «латиница» не нужен.
        seen = {f.lower() for _, _, f in hits}
        for m in LATIN.finditer(re.sub(r"`[^`]+`", "", own)):
            word = m.group().rstrip(".-")
            if word not in LATIN_OK and len(word) > 1 and word.lower() not in seen:
                hits.append(("!", LATIN_LABEL, word))
                seen.add(word.lower())
        low = own.lower()
        # «Экран» законен у борта: в модуле борта и в ячейке, которая о борте говорит.
        for level, label, frag in signs.check(re.sub(r"`[^`]+`", "", raw), False, bort or "борт" in low):
            if label.startswith(SKIP) or frag.lower() in seen:
                continue
            if any(label.startswith(lb) and frag.lower().startswith(st) and ok in low for lb, st, ok in FALSE_HITS):
                continue
            if label.startswith("код и латиница") and any(h[1] == LATIN_LABEL for h in hits):
                continue  # то же место уже отмечено как английское слово
            hits.append((level, label, frag))
    return hits


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    strong = "--strong" in args
    path = FEATURES
    if "--file" in args:
        path = Path(args[args.index("--file") + 1])
    nums = [int(a) for a in args if a.isdigit()]
    lo = nums[0] if nums else 0
    hi = nums[1] if len(nums) > 1 else lo or 10**9
    total: dict[tuple[str, str], int] = {}
    for n, cells, mod, sub, fn in rows(path):
        if not lo <= n <= hi:
            continue
        bort = "борт" in mod.lower()
        out = []
        for col in (0, 1, 2, 3, 4, 5):
            for level, label, frag in check_cell(cells[col], bort):
                if strong and level != "!":
                    continue
                out.append(f"   {level} [{COLS[col]}] {label}: «{frag[:70]}»")
                key = (level, label.split(",")[0] if label.startswith("длинное предл") else label)
                total[key] = total.get(key, 0) + 1
        if out:
            where = " › ".join(x for x in (mod, sub, fn) if x)
            print(f"\nстр. {n}  {where[:110]}")
            print("\n".join(out))
    print("\nИтого:")
    for (level, label), k in sorted(total.items(), key=lambda kv: (kv[0][0] != "!", -kv[1])):
        print(f"   {level} {k:4}  {label}")


if __name__ == "__main__":
    main()
