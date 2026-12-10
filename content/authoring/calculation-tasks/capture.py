import sys,json,re,traceback
from pathlib import Path
sys.path.insert(0,r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты')
import tut_lib as tl
import build_calc as bc
from playwright.sync_api import sync_playwright
W=Path(__file__).parent
state=json.loads(Path(r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты/состояния_проекта/tut_s7.json').read_text(encoding='utf-8'))
meta=W/'capture-project.json'
if meta.exists(): pid=json.loads(meta.read_text())['id']
else:
    obj=tl.api('POST','/projects',{'name':'Отдельные расчётные задачи. Съёмка 09.12.2026','scene':state['scene']})
    pid=obj['id']; meta.write_text(json.dumps({'id':pid}),encoding='utf-8')
tl.PID=pid
bc.OUT=str(W/'raw')+'/'
Path(bc.OUT).mkdir(exist_ok=True)
def fresh(page,state_name='tut_s7.json'):
    obj=tl.api('POST','/projects',{'name':'Отдельные расчётные задачи. Съёмка '+str(__import__('time').time_ns())[-9:],'scene':state['scene']})
    tl.PID=obj['id']
    tl.api('PUT',f'/projects/{tl.PID}',{'name':'Отдельные расчётные задачи. Съёмка '+str(tl.PID),'scene':state['scene']})
    with (W/'capture-project-ids.txt').open('a') as f:f.write(str(tl.PID)+'\n')
    tl.open_tut(page); bc.edit_on(page); bc.set_view(page,'Техплан'); bc.tree_click(page,'Горизонт -740 м'); bc.show_all(page)
bc.fresh=fresh
bc.save_state=lambda *args:None
old=bc.shot
records=[]
def shot(page,name,frames=(),lines=(),hover=False):
    old(page,name,frames[:1],(),hover)
    records.append({'name':name,'text':page.locator('body').inner_text(),'frames':list(frames[:1])})
    (W/'capture-states.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
bc.shot=shot
with sync_playwright() as p:
    b=p.chromium.launch(headless=True)
    ctx=b.new_context(viewport={'width':1920,'height':1065},locale='ru-RU',accept_downloads=True)
    page=ctx.new_page(); page.on('dialog',lambda d:d.accept())
    bc.login(page)
    try:
        for name in sys.argv[1:]: getattr(bc,name)(page)
    except Exception:
        page.screenshot(path=str(W/'capture-failure.png')); (W/'capture-failure.txt').write_text(page.locator('body').inner_text(),encoding='utf-8'); raise
    finally:ctx.close();b.close()
(W/'capture-values.json').write_text(json.dumps(bc.DATA,ensure_ascii=False,indent=2),encoding='utf-8')
