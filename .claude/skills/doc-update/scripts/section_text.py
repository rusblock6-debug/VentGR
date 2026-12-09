"""Текст раздела руководства из app/data.json с адресами строк: по ним потом вносятся правки.

  python section_text.py                       список карточек и разделов
  python section_text.py quickstart            вся карточка
  python section_text.py quickstart 10 11      только разделы с этими номерами
  python section_text.py descriptive
"""

import json
import sys
from pathlib import Path

DATA = Path(r"D:\Project\Git ASU_PGR\asu-pgr-doc\app\data.json")


def shots(node: dict, pad: str) -> None:
    for i, im in enumerate(node.get("images") or []):
        src, cap = (im["src"], im.get("caption", "")) if isinstance(im, dict) else (im, "")
        mark = f" [{im['review']}]" if isinstance(im, dict) and im.get("review") else ""
        print(f"{pad}images[{i}] {src} | {cap}{mark}")
    for i, dm in enumerate(node.get("demos") or []):
        print(f"{pad}demos[{i}] {dm['src'] if isinstance(dm, dict) else dm}")


def lines(value, pad: str, name: str) -> None:
    if isinstance(value, list):
        for i, ln in enumerate(value):
            print(f"{pad}{name}[{i}] {ln}")
    elif value:
        print(f"{pad}{name}: {value}")


def main() -> None:
    cards = json.loads(DATA.read_text(encoding="utf-8"))["cards"]
    args = sys.argv[1:]
    if not args:
        for name, card in cards.items():
            items = card["steps"] if isinstance(card, dict) else card
            print(f"{name}: {len(items)}")
            for i, it in enumerate(items):
                print(f"   [{i}] {it.get('title')} ({it.get('group', it.get('id', ''))})")
        return
    card = cards[args[0]]
    only = {int(a) for a in args[1:]}
    items = card["steps"] if isinstance(card, dict) else card
    for i, it in enumerate(items):
        if only and i not in only:
            continue
        print(f"\n=== {args[0]}[{i}] {it.get('title')} ({it.get('group', it.get('id', ''))})")
        for key in ("subtitle", "description"):
            lines(it.get(key), "  ", key)
        lines(it.get("items"), "  ", "items")
        lines(it.get("keyIndicators"), "  ", "keyIndicators")
        shots(it, "  ")
        for j, ss in enumerate(it.get("substeps") or it.get("steps") or []):
            print(f"  --- [{j}] {ss.get('text')}" + (f" | {ss['subtitle']}" if ss.get("subtitle") else ""))
            lines(ss.get("details"), "    ", "details")
            shots(ss, "    ")


if __name__ == "__main__":
    main()
