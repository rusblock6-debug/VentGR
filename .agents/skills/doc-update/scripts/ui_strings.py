"""Русские строки интерфейса из папок кода, с файлом и номером строки. Комментарии пропускаются.

  python ui_strings.py <папка> [папка ...]

Пример: python ui_strings.py "D:\\Project\\Git ASU_PGR\\PGR_PROJ\\client-apps\\client-disp-dev\\src\\pages\\work-order"

Строка показана одна: подпись, продолженная после <br />, обрезается. Элемент читать в файле целиком.
"""

import os
import re
import sys

EXTS = (".ts", ".tsx", ".py")
CYR = re.compile("[А-Яа-яЁё]")

for root in sys.argv[1:]:
    for folder, _, files in os.walk(root):
        for name in sorted(files):
            if not name.endswith(EXTS) or ".test." in name or ".stories." in name:
                continue
            path = os.path.join(folder, name)
            found = []
            in_comment = False
            for number, line in enumerate(open(path, encoding="utf-8", errors="replace"), 1):
                s = line.strip()
                if s.startswith("/*"):
                    in_comment = True
                if in_comment:
                    if "*/" in s:
                        in_comment = False
                    continue
                if s.startswith(("//", "*", "#")):
                    continue
                s = re.sub(r"\s//.*$", "", s)
                if CYR.search(s):
                    found.append(f"  {number}: {s[:230]}")
            if found:
                print("##", path.replace(os.sep, "/"))
                print("\n".join(found))
