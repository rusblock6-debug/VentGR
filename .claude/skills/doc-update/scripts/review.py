"""Разметка вычитки в app/data.json: запись без смены формата файла, отчёт, копия, приёмка.

Команды:
  python review.py report [карточка]         что помечено (текст и снимки) и все ли файлы снимков на месте
  python review.py backup <метка>            копия data.json и index.html в Старое\\вычитка\\<дата>_<метка>
  python review.py restore <папка копии>     вернуть data.json и index.html из копии
  python review.py accept <карточка> --yes   снять разметку с карточки; только по слову пользователя

Из сценария правки:
  import review
  d = review.load()
  line = review.replace(line, "прежний фрагмент", "новый фрагмент")   # фиолетовым, прежнее в скобках
  line = "   — " + review.added("новая строка")                       # маркер строки остаётся вне обёртки
  review.save(d)
"""

import json
import re
import shutil
import sys
from datetime import date
from pathlib import Path

ROOT = Path(r"D:\Project\Git ASU_PGR")
APP = ROOT / "asu-pgr-doc" / "app"
DATA = APP / "data.json"
INDEX = APP / "index.html"
BACKUPS = ROOT / "Старое" / "вычитка"

REV_OPEN = '<span class="rev">'
OLD_OPEN = '<span class="rev-old">'
CLOSE = "</span>"


def _dump(d: dict) -> bytes:
    # Файл хранится с CRLF и без перевода строки в конце: иначе git покажет изменённым весь файл
    return json.dumps(d, indent=2, ensure_ascii=False).replace("\n", "\r\n").encode("utf-8")


def load() -> dict:
    raw = DATA.read_bytes()
    d = json.loads(raw.decode("utf-8"))
    if _dump(d) != raw:
        raise RuntimeError("Формат data.json отличается от ожидаемого (CRLF, отступ 2, без перевода строки в конце). "
                           "Запись изменит весь файл: сначала разобраться, чем он записан.")
    return d


def save(d: dict) -> None:
    DATA.write_bytes(_dump(d))


def rev(new: str, old: str | None) -> str:
    """Новый текст фиолетовым, прежний в скобках."""
    note = f"(было: {old})" if old else "(добавлено)"
    return f"{REV_OPEN}{new} {OLD_OPEN}{note}{CLOSE}{CLOSE}"


def added(new: str) -> str:
    return rev(new, None)


def removed(old: str) -> str:
    """Текст убран: остаётся только пометка, при приёмке строка исчезает."""
    return f"{REV_OPEN}{OLD_OPEN}(удалено: {old}){CLOSE}{CLOSE}"


def replace(line: str, old: str, new: str) -> str:
    """Заменить фрагмент строки и пометить замену. Фрагмент должен встретиться ровно один раз."""
    if line.count(old) != 1:
        raise ValueError(f"Фрагмент встречается {line.count(old)} раз(а): «{old}» в «{line[:80]}»")
    return line.replace(old, rev(new, old))


def walk(obj, path=""):
    """Все строки и все объекты снимков с путями вида cards.quickstart.steps[3].substeps[0].details[5]."""
    if isinstance(obj, dict):
        if "src" in obj:
            yield path, obj
        for k, v in obj.items():
            yield from walk(v, f"{path}.{k}" if path else k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from walk(v, f"{path}[{i}]")
    elif isinstance(obj, str):
        yield path, obj


def plain(s: str) -> str:
    return re.sub(r"<[^>]+>", "", s)


def report(card: str | None = None) -> int:
    d = load()
    root = d["cards"][card] if card else d
    prefix = f"cards.{card}" if card else ""
    texts, shots, missing = [], [], []
    for path, v in walk(root, prefix):
        if isinstance(v, str):
            if REV_OPEN in v:
                texts.append((path, v))
            if v.startswith("screenshots/") and not (APP / v).exists():
                missing.append((path, v))
        elif v.get("review"):
            shots.append((path, v))
    print(f"Помечено строк: {len(texts)}")
    for path, v in texts:
        print(f"  {path}\n      {plain(v).strip()[:260]}")
    print(f"Помечено снимков: {len(shots)}")
    for path, v in shots:
        mark = "" if (APP / v["src"]).exists() else "   НЕТ ФАЙЛА"
        print(f"  {v['review']:8} {v['src']} | {v.get('caption', '')}{mark}")
    print(f"Путей без файла: {len(missing)}")
    for path, v in missing:
        print(f"  {path}: {v}")
    return 1 if missing else 0


def backup(label: str) -> Path:
    target = BACKUPS / f"{date.today().isoformat()}_{label}"
    if target.exists():
        raise SystemExit(f"Копия уже есть: {target}")
    target.mkdir(parents=True)
    shutil.copy2(DATA, target / "data.json")
    shutil.copy2(INDEX, target / "index.html")
    print(target)
    return target


def restore(folder: str) -> None:
    src = Path(folder)
    shutil.copy2(src / "data.json", DATA)
    shutil.copy2(src / "index.html", INDEX)
    print(f"Возвращены data.json и index.html из {src}")


def _strip(s: str) -> str:
    s = re.sub(r"\s*" + re.escape(OLD_OPEN) + r".*?" + re.escape(CLOSE), "", s)
    s = re.sub(re.escape(REV_OPEN) + r"(.*?)" + re.escape(CLOSE), r"\1", s)
    return s


def _accept(obj):
    if isinstance(obj, dict):
        obj.pop("review", None)
        for k, v in list(obj.items()):
            obj[k] = _accept(v)
        return obj
    if isinstance(obj, list):
        out = []
        for v in obj:
            was_marked = isinstance(v, str) and REV_OPEN in v
            v = _accept(v)
            # строка, от которой осталась одна пометка «удалено», исчезает вместе с маркером
            if was_marked and not re.sub(r"^[\s—▸⚠️💡\d.]*", "", v).strip():
                continue
            out.append(v)
        return out
    if isinstance(obj, str):
        return _strip(obj)
    return obj


def accept(card: str) -> None:
    d = load()
    d["cards"][card] = _accept(d["cards"][card])
    save(d)
    print(f"Разметка снята с карточки {card}. Стили в index.html и старые снимки убираются отдельно.")


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    cmd = args[0]
    if cmd == "report":
        sys.exit(report(args[1] if len(args) > 1 else None))
    elif cmd == "backup" and len(args) == 2:
        backup(args[1])
    elif cmd == "restore" and len(args) == 2:
        restore(args[1])
    elif cmd == "accept" and len(args) == 3 and args[2] == "--yes":
        accept(args[1])
    else:
        raise SystemExit(__doc__)
