"""Сверка переменных сервисов: образец из кода против файла локальной копии.

    python cmp_env.py <образец.yaml> <наш.yaml> [наш_сервис=сервис_образца ...]

Для каждого нашего сервиса печатает переменные, которые есть только в образце (кандидаты на добавление),
и те, что есть только у нас. Пары нужны, когда имена сервисов расходятся: bort-trip=trip-service.
"""

import sys

import yaml

sys.stdout.reconfigure(encoding="utf-8")

if len(sys.argv) < 3:
    sys.exit(__doc__)
ref_path, mine_path = sys.argv[1], sys.argv[2]
names = dict(pair.split("=", 1) for pair in sys.argv[3:])
ref = yaml.safe_load(open(ref_path, encoding="utf-8"))["services"]
mine = yaml.safe_load(open(mine_path, encoding="utf-8"))["services"]


def env(svc: dict) -> dict:
    values = svc.get("environment") or {}
    if isinstance(values, list):
        return {e.split("=", 1)[0]: (e.split("=", 1)[1] if "=" in e else None) for e in values}
    return dict(values)


print("сервисы образца:", ", ".join(sorted(ref)))
for name, svc in mine.items():
    ref_name = names.get(name, name)
    if ref_name not in ref:
        print(f"\n[{name}] нет в образце")
        continue
    r, m = env(ref[ref_name]), env(svc)
    print(f"\n[{name}] образец: {ref_name}, command: {ref[ref_name].get('command')}")
    print(f"  только в образце: {[(k, r[k]) for k in sorted(set(r) - set(m))]}")
    print(f"  только у нас:     {sorted(set(m) - set(r))}")
