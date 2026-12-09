"""Контактный лист: несколько снимков на одном листе шириной 1920, с именем файла в углу каждого.

  python contact_sheet.py <выход.png> <колонок> <файл> [файл ...]

Два столбца: подписи на снимках читаются, годится для проверки рамок. Три столбца: видна только компоновка.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
width = 1920 // cols
tiles = []
for f in files:
    im = Image.open(f).convert("RGB")
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    label = "/".join(Path(f).parts[-2:])
    draw = ImageDraw.Draw(im)
    draw.rectangle([0, 0, 9 * len(label) + 8, 16], fill=(255, 122, 0))
    draw.text((4, 2), label, fill=(0, 0, 0))
    tiles.append(im)
rows = [tiles[i:i + cols] for i in range(0, len(tiles), cols)]
sheet = Image.new("RGB", (1920, sum(max(t.height for t in r) for r in rows)), (40, 40, 40))
y = 0
for r in rows:
    for i, t in enumerate(r):
        sheet.paste(t, (i * width, y))
    y += max(t.height for t in r)
sheet.save(out)
print(out, sheet.size)
