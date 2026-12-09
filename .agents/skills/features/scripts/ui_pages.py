"""Тексты страниц локальной копии для сверки Фичи.md с интерфейсом. Только чтение: вход и переходы.

На каждую страницу снимок и JSON: видимый текст, заголовки колонок, подписи и подсказки кнопок, подсказки полей.
Формы, меню и окна этот обход не открывает: их подписи брать из кода страницы или открывать отдельным сценарием.

  python ui_pages.py <папка> [страница ...]      диспетчер, 127.0.0.1:18080; без страниц все из PAGES
  python ui_pages.py <папка> --bort              борт, 127.0.0.1:18090: вход, главный экран, меню, задания,
                                                 цикл, статистика
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

DISP = "http://127.0.0.1:18080"
BORT = "http://127.0.0.1:18090"
PAGES = ["workspace", "work-order", "map", "fleet-control", "trip-editor", "work-time-map", "drill-control",
         "dispatchers-report", "user-actions-log", "grafana-shift-report", "horizons", "sections", "cargo", "places",
         "equipment", "statuses", "roles", "staff", "tags", "enterprise-parameters"]
BORT_PAGES = ["/main", "/menu", "/work-orders", "/vehicle-status", "/stats"]

JS = """() => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const uniq = a => [...new Set(a.map(s => (s || '').trim()).filter(Boolean))];
  return {
    text: document.body.innerText,
    headers: uniq([...document.querySelectorAll('th, [role=columnheader]')].filter(vis).map(e => e.innerText)),
    buttons: uniq([...document.querySelectorAll('button, [role=button], a')].filter(vis)
                  .map(e => [e.innerText, e.getAttribute('title'), e.getAttribute('aria-label')].filter(Boolean).join(' | '))),
    placeholders: uniq([...document.querySelectorAll('input, textarea')].filter(vis).map(e => e.placeholder)),
  };
}"""


def save(page, out: Path, name: str) -> None:
    page.screenshot(path=out / f"{name}.png")
    data = page.evaluate(JS)
    (out / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{name}: колонок {len(data['headers'])}, кнопок {len(data['buttons'])}")


def disp(page, out: Path, names: list[str]) -> None:
    page.goto(DISP, wait_until="networkidle")
    page.get_by_text("РудНИР", exact=True).click()
    page.wait_for_load_state("networkidle")
    inputs = page.locator("input")
    inputs.nth(0).fill("admin")
    inputs.nth(1).fill("admin")
    page.keyboard.press("Enter")
    page.wait_for_url("**/app**")
    page.wait_for_timeout(1000)  # гонка во входе: сессия пишется позже ответа
    for name in names:
        # Карта, КРВ и наряд держат поток событий: networkidle не наступает
        page.goto(f"{DISP}/app/{name}", wait_until="domcontentloaded")
        page.wait_for_timeout(8000)
        save(page, out, name)


def bort(page, out: Path) -> None:
    page.goto(BORT, wait_until="domcontentloaded")
    page.locator("input").first.wait_for(state="visible", timeout=15000)
    page.wait_for_timeout(1500)
    save(page, out, "bort_login")
    inputs = page.locator("input")
    for i in range(2):  # поля заполняются экранной клавиатурой
        inputs.nth(i).click()
        page.wait_for_timeout(400)
        for ch in "admin":
            page.locator(f'[data-skbtn="{ch}"]').first.click()
        page.locator('[data-skbtn="{done}"]').first.click()
        page.wait_for_timeout(300)
    page.get_by_role("button", name="Войти").first.click()
    page.wait_for_url("**/main", timeout=15000)
    for route in BORT_PAGES:
        page.goto(BORT + route, wait_until="domcontentloaded")
        page.wait_for_timeout(3000)
        save(page, out, "bort" + route.replace("/", "_"))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return
    out = Path(args[0])
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        if "--bort" in args:
            bort(browser.new_page(viewport={"width": 1280, "height": 800}, timezone_id="Europe/Moscow"), out)
        else:
            disp(browser.new_page(viewport={"width": 1920, "height": 1065}, timezone_id="Europe/Moscow"),
                 out, args[1:] or PAGES)
        browser.close()


if __name__ == "__main__":
    main()
