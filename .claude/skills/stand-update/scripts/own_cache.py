"""Свои записи кэша сборки Docker: те, которых не было до сборки.

    python own_cache.py snapshot <файл>   записать список записей до сборки
    python own_cache.py list <файл>       показать записи, появившиеся после
    python own_cache.py prune <файл>      удалить только их

Запись удаляется только после своих потомков, поэтому prune идёт проходами, пока список не опустеет.
"""

import re
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

RECORD = re.compile(r"^([a-z0-9]{25})\*?\s")
MAX_ROUNDS = 40


def ids() -> set[str]:
    out = subprocess.run(["docker", "buildx", "du"], capture_output=True, text=True, check=True).stdout
    return {m.group(1) for line in out.splitlines() if (m := RECORD.match(line))}


def main() -> None:
    if len(sys.argv) != 3 or sys.argv[1] not in ("snapshot", "list", "prune"):
        sys.exit(__doc__)
    cmd, file = sys.argv[1], Path(sys.argv[2])

    if cmd == "snapshot":
        # Повторный снимок записал бы недочищенные записи прошлой сборки как чужие
        if file.exists():
            sys.exit(f"Файл уже есть: {file}. Прошлая сборка не дочистила кэш, сначала prune по нему.")
        before = ids()
        file.write_text("\n".join(sorted(before)) + "\n", encoding="utf-8")
        print(f"записей до сборки: {len(before)}")
        return

    before = set(file.read_text(encoding="utf-8").split())
    mine = ids() - before
    if cmd == "list":
        print(f"своих записей: {len(mine)}")
        print("\n".join(sorted(mine)))
        return

    previous = -1
    for round_no in range(1, MAX_ROUNDS + 1):
        if not mine:
            break
        if len(mine) == previous:
            print(f"проход {round_no}: без изменений, осталось {len(mine)}")
            break
        previous = len(mine)
        for record in sorted(mine):
            subprocess.run(
                ["docker", "buildx", "prune", "-a", "-f", "--filter", f"id={record}"],
                capture_output=True,
            )
        mine = ids() - before
        print(f"проход {round_no}: осталось {len(mine)}")
    now = ids()
    print(f"своих записей осталось: {len(now - before)}")
    print(f"записей из списка «до» на месте: {len(now & before)} из {len(before)}")


main()
