"""Сверка Фичи.md с кодом PGR_PROJ по колонке «Путь».

Показывает четыре списка, ничего не правит:
  1. ручки API в коде, которых нет в таблице;
  2. страницы диспетчера и борта в коде, которых нет в таблице;
  3. файлы и папки из таблицы, которых нет в коде;
  4. ручки из таблицы, которых нет в их файле.
Ручки ищутся тем же разбором, что у сканера каталога сервисов (build/scan_code.py).
Префикс роутера, заданный не в файле ручки, сканер не видит: такая ручка попадёт
в оба списка, 1 и 4. Каждую строку списков проверять глазами в коде.

  python feat_code.py                 код в D:\\Project\\Git ASU_PGR\\PGR_PROJ
  python feat_code.py <папка кода>    другой срез
"""

import re
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, r"D:\Project\Git ASU_PGR\asu-pgr-doc\service_catalog\build")
import scan_code as sc  # noqa: E402
from feat_text import rows  # noqa: E402

CODE = Path(r"D:\Project\Git ASU_PGR\PGR_PROJ")
SKIP_DOMAINS = {"docs"}
SKIP_ROUTES = {"/", "*", "/health", "/health/live", "/health/ready", "/healthz", "/readyz", "/live", "/ready",
               "/metrics", "/docs", "/redoc", "/api/v1/docs", "/api/v1/redoc"}
PAGES = {  # приложение: (папка страниц, как оно пишется в колонке «Путь»)
    "диспетчер": ("client-apps/client-disp-dev/src/pages", "client-disp-dev/src/pages/"),
    "борт": ("bort/bort-client-dev/src/pages", "bort-client-dev/src/pages/"),
}


def norm(route: str) -> str:
    r = re.sub(r"\{[^}]*\}", "{}", route.strip())
    return r.rstrip("/") or "/"


def scan(code: Path):
    """{(домен/репо/файл): {маршрут: {методы}}} по всем .py кроме тестов."""
    found: dict[str, dict[str, set]] = defaultdict(lambda: defaultdict(set))
    for domain in sorted(p for p in code.iterdir() if p.is_dir() and p.name not in SKIP_DOMAINS):
        for repo in sorted(p for p in domain.iterdir() if p.is_dir()):
            for f in sc.iter_files(repo):
                if f.suffix != ".py" or sc.is_test_path(f):
                    continue
                txt = sc.read_text(f)
                prefix = ""
                for m in sc.RE_ROUTER_PREFIX.finditer(txt):
                    pm = sc.RE_PREFIX_KW.search(m.group(1))
                    if pm:
                        prefix = pm.group(1)
                        break
                rel = f.relative_to(code).as_posix()
                for m in sc.RE_FASTAPI.finditer(txt):
                    found[rel][norm(prefix + m.group(2))].add(m.group(1).upper())
                for m in sc.RE_AIOHTTP.finditer(txt):
                    found[rel][norm(m.group(2))].add(m.group(1).upper())
    return found


def same(table: str, code: str) -> bool:
    """Маршрут таблицы совпадает с маршрутом кода. Код может быть без внешнего префикса
    роутера («/drill-facts» против «/sbm/drill-facts»), «{}» в коде совпадает с любым звеном."""
    if not re.search(r"[\w-]", code.replace("{}", "")):
        return table == code  # «/{}» без своего звена совпал бы с чем угодно
    rx = re.escape(code).replace(r"\{\}", "[^/]+")
    return re.search(rx + "$", table) is not None


def cell_routes(part: str) -> list[str]:
    """Маршруты после стрелки: «GET/POST /a, GET /a/{id}, /b» -> ['/a', '/a/{}', '/b']."""
    if "→" not in part:
        return []
    tail = part.split("→", 1)[1]
    out = []
    for m in re.finditer(r"(?<![\w.}])(/[\w\-{}/.]*)", tail):
        r = m.group(1)
        if not re.search(r"\.(py|tsx?|ts)$", r) and not r.startswith("/app/"):
            out.append(norm(r))
    return out


STUB = re.compile(r"Скоро тут будет|Lorem ipsum|Settings Page|[Зз]аглушка до реализации", re.I)
SHELL = {"app", "not-found", "main", "forbidden"}  # оболочка приложения и служебные страницы, не функции


def page_kind(folder: Path) -> str:
    """Пометка для страницы, которой нет в таблице: заглушку в таблицу не вносят."""
    if folder.name in SHELL:
        return "  : оболочка, не функция"
    for f in folder.rglob("*.tsx"):
        if STUB.search(f.read_text(encoding="utf-8", errors="ignore")):
            return "  : заглушка, в таблицу не вносить"
    return ""


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    code = Path(sys.argv[1]) if len(sys.argv) > 1 else CODE
    if not code.exists():
        sys.exit(f"нет папки кода: {code}")

    paths = []  # (номер строки, текст ячейки «Путь»)
    for n, cells, *_ in rows():
        if cells[6]:
            paths.append((n, cells[6].replace("**", "").replace("`", "")))
    found = scan(code)

    # 1. Ручки кода, которых нет в таблице: имя файла и маршрут должны стоять в одной записи «файл → маршруты».
    by_name = defaultdict(list)
    for n, p in paths:
        for part in p.split(";"):
            for name in re.findall(r"[\w\-]+\.py\b", part.split("→", 1)[0]):
                by_name[name] += cell_routes(part)
    missing = defaultdict(list)
    for rel, routes in found.items():
        name = rel.rsplit("/", 1)[-1]
        for route, methods in routes.items():
            if route in SKIP_ROUTES:
                continue
            if not any(same(t, route) for t in by_name.get(name, [])):
                missing[rel].append(f"{'/'.join(sorted(methods))} {route}")
    print(f"1. Ручки в коде, которых нет в таблице: {sum(len(v) for v in missing.values())}")
    for rel in sorted(missing):
        print(f"   {rel}")
        for r in sorted(missing[rel]):
            print(f"      {r}")

    # 2. Страницы.
    alltext = "\n".join(p for _, p in paths)
    print("\n2. Страницы в коде, которых нет в таблице:")
    for app, (folder, mark) in PAGES.items():
        d = code / folder
        if not d.exists():
            print(f"   {app}: нет папки {folder}")
            continue
        for page in sorted(x.name for x in d.iterdir() if x.is_dir()):
            hit = mark + page in alltext or (app == "диспетчер" and re.search(rf"/app/{re.escape(page)}\b", alltext))
            if not hit:
                print(f"   {app}: {page}  ({folder}/{page}){page_kind(d / page)}")

    # 3 и 4. Пути и ручки из таблицы, которых нет в коде.
    domains = {p.name for p in code.iterdir() if p.is_dir()}
    gone, lost = [], []
    for n, p in paths:
        for part in p.split(";"):
            files = [t.rstrip(",") for t in re.findall(r"[\w\-./]+", part.split("→", 1)[0])
                     if "/" in t and t.split("/", 1)[0] in domains and "..." not in t]
            for f in files:
                if not (code / f).exists():
                    gone.append((n, f))
            if len(files) == 1 and files[0] in found:
                have = [c for c in found[files[0]] if c != "/"]
                for r in cell_routes(part):
                    if r not in SKIP_ROUTES and not any(same(r, c) for c in have):
                        lost.append((n, files[0].rsplit("/", 1)[-1], r))
    print(f"\n3. Пути из таблицы, которых нет в коде: {len(gone)}")
    for n, f in gone:
        print(f"   стр. {n}  {f}")
    print(f"\n4. Ручки из таблицы, которых нет в их файле: {len(lost)}")
    for n, f, r in lost:
        print(f"   стр. {n}  {f}  {r}")


if __name__ == "__main__":
    main()
