"""Строки Фичи.md с номерами и ячейками: смотреть перед правкой, номера брать отсюда.

  python show_rows.py 9 68                 строки 9-68, колонки: подмодуль, его описание, функция, описание, путь
  python show_rows.py 9 68 0,1,2,3,4,5,6   свои колонки: 0 модуль, 1 описание, 2 подмодуль, 3 описание,
                                           4 функция, 5 описание, 6 путь, 7 добавлено
  python show_rows.py --find "Удаление места"   номера строк, где встречается текст
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from feat_text import FEATURES, rows  # noqa: E402


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return
    if args[0] == "--find":
        for n, line in enumerate(FEATURES.read_text(encoding="utf-8").split("\n"), 1):
            if args[1] in line:
                print(n, line[:160])
        return
    lo, hi = int(args[0]), int(args[1] if len(args) > 1 else args[0])
    cols = [int(c) for c in args[2].split(",")] if len(args) > 2 else [2, 3, 4, 5, 6]
    for n, cells, *_ in rows():
        if lo <= n <= hi:
            parts = [f"c{c}: {cells[c]}" for c in cols if cells[c]]
            if parts:
                print(f"{n}  " + "\n    ".join(parts))


if __name__ == "__main__":
    main()
