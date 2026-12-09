"""Внести в Фичи.md правки, написанные вручную: python set_cells.py <файл правок.py>

Сценарий ничего не сочиняет: он ставит готовый текст в нужную ячейку и проверяет, что не промахнулся строкой.
Файл правок кладется в рабочую папку чата и содержит до трех списков:

  SET = [(строка, колонка, проверка, текст)]
      Ячейка целиком заменяется текстом. «Проверка»: подстрока, которая должна быть в названии модуля,
      подмодуля или функции этой строки (колонки 0, 2, 4) до правки; пустая строка для строк-продолжений.
      Если ячейка была целиком жирной, новый текст тоже станет жирным. Смешанный жирный писать в тексте самому.
  INSERT = [(текст строки-якоря, "after" | "before", готовая строка таблицы)]
      Якорь должен встретиться в файле ровно один раз.
  DELETE = [текст строки]
      Удаляется строка, где текст встречается ровно один раз.

Колонки: 0 модуль, 1 описание, 2 подмодуль, 3 описание, 4 функция, 5 описание, 6 путь, 7 добавлено.
Сначала проверяются все правки, потом пишется файл: при любой ошибке не пишется ничего. Порядок применения:
SET по номерам до правки, затем DELETE, затем INSERT, поэтому номера в SET берутся из show_rows.py до запуска.
"""
import importlib.util
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from feat_text import FEATURES  # noqa: E402


def split(line: str) -> list[str]:
    return [c.strip() for c in re.split(r"(?<!\\)\|", line.strip()[1:-1])]


def is_bold(s: str) -> bool:
    return len(s) > 4 and s.startswith("**") and s.endswith("**") and "**" not in s[2:-2]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 2:
        print(__doc__)
        return
    spec = importlib.util.spec_from_file_location("fix", sys.argv[1])
    fix = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fix)
    SET, INSERT, DELETE = (getattr(fix, k, []) for k in ("SET", "INSERT", "DELETE"))

    raw = open(FEATURES, encoding="utf-8", newline="").read()
    nl = "\r\n" if "\r\n" in raw else "\n"
    lines = raw.split(nl)

    errors = []
    for n, col, check, text in SET:
        cells = split(lines[n - 1])
        if len(cells) != 8:
            errors.append(f"стр. {n}: не строка таблицы на 8 колонок")
        elif check and not any(check in cells[c] for c in (0, 2, 4)):
            errors.append(f"стр. {n}: в названиях нет «{check}»: {cells[4] or cells[2] or cells[0]}")
        if "|" in text.replace("\\|", "") or "\n" in text:
            errors.append(f"стр. {n}: в тексте «|» или перевод строки, нужны «\\|» и <br>")
    for key in DELETE:
        if sum(key in ln for ln in lines) != 1:
            errors.append(f"удаление: «{key}» встречается не один раз")
    for anchor, where, row in INSERT:
        if sum(anchor in ln for ln in lines) != 1:
            errors.append(f"вставка: якорь «{anchor}» встречается не один раз")
        if len(split(row)) != 8:
            errors.append(f"вставка: строка не на 8 колонок: {row[:60]}")
    if errors:
        print("\n".join(errors) + "\nничего не записано")
        sys.exit(1)

    for n, col, check, text in SET:
        cells = split(lines[n - 1])
        cells[col] = f"**{text}**" if is_bold(cells[col]) and not text.startswith("**") else text
        lines[n - 1] = "| " + " | ".join(cells) + " |"
    for key in DELETE:
        i = next(i for i, ln in enumerate(lines) if key in ln)
        print(f"удалена стр. {i + 1}: {lines[i][:90]}")
        del lines[i]
    for anchor, where, row in INSERT:
        i = next(i for i, ln in enumerate(lines) if anchor in ln)
        lines.insert(i + 1 if where == "after" else i, row)
        print(f"вставлена стр. {i + 2 if where == 'after' else i + 1}: {row[:90]}")

    open(FEATURES, "w", encoding="utf-8", newline="").write(nl.join(lines))
    print(f"ячеек: {len(SET)}, удалено строк: {len(DELETE)}, вставлено: {len(INSERT)}")


if __name__ == "__main__":
    main()
