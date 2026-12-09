import sys,json
sys.path[:0]=[r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты']
import build_calc as bc
from playwright.sync_api import sync_playwright
from pathlib import Path
w=Path(__file__).parent
with sync_playwright() as p:
 b=p.chromium.launch();pg=b.new_page(viewport={'width':1920,'height':1064});bc.login(pg);pg.goto('http://127.0.0.1:15173/projects/'+str(json.loads((w/'capture-project.json').read_text())['id']));pg.wait_for_timeout(4000)
 print('url',pg.url);print(pg.evaluate("() => [...document.querySelectorAll('[data-testid]')].map(e=>[e.getAttribute('data-testid'),e.tagName,e.innerText.slice(0,70)])"));print('canvases',pg.locator('canvas').count());b.close()
