import sys,json,re,time
from pathlib import Path
sys.path[:0]=[r'D:/Work/VENTPRO/scripts',r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты']
import camera,tut_lib as tl,build_calc as bc
W=Path(__file__).parent
state=json.loads(Path(r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты/состояния_проекта/tut_s7.json').read_text(encoding='utf8'))
(W/'raw').mkdir(exist_ok=True)
camera.ENCODE_THREADS=2
camera.X264=[x for x in camera.X264]
camera.X264[camera.X264.index('-threads')+1]='2'
reports=[]
def prep(p,sc=True,create=False,select=None):
 obj=tl.api('POST','/projects',{});pid=obj['id']
 with (W/'capture-project-ids.txt').open('a') as f:f.write(str(pid)+'\n')
 tl.api('PUT',f'/projects/{pid}',{'name':f'Отдельные расчётные задачи. Съёмка {pid}','scene':state['scene']})
 tl.api('POST',f'/projects/{pid}/refbooks/fans/from-catalog',{'ids':[x['id'] for x in tl.api('GET','/catalogs/fans')['items']]})
 p.goto(f'{tl.BASE}/projects/{pid}');p.get_by_test_id('editor-canvas').locator('canvas').first.wait_for(timeout=20000)
 p.wait_for_timeout(1200);bc.edit_on(p);bc.set_view(p,'Техплан');bc.tree_click(p,'Горизонт -740 м');bc.show_all(p);bc.tab(p,'Расчёты');bc.solve(p)
 if sc:bc.tab(p,'Сценарии');bc.collapse_panel(p,'Легенда')
 if create:bc.scen_menu(p);bc.menu_pick(p,'Создать')
 if select:bc.find_tree(p,select)
def pic(st,n):
 p=st.page;camera.screenshot(p,W/'raw'/f'{KEY}-{n}.png');(W/'raw'/f'{KEY}-{n}.txt').write_text(p.locator('body').inner_text(),encoding='utf8')
def click(st,l):st.click(l,after=.35)
def btn(p,t):return p.get_by_role('button',name=t,exact=True)
def menu(st,t):
 p=st.page;bc.scen_menu(p);loc=p.get_by_role('menuitem',name=t,exact=True);click(st,loc)
def field(st,l,v):
 click(st,l);st.page.keyboard.press('Control+A');st.type(v,gap=.09);st.page.keyboard.press('Tab');st.pause(.2)
def finish(st):st.move((1150,150));st.pause(1.5)
def gvu(st):
 p=st.page;click(st,p.get_by_test_id('results-other'));click(st,p.get_by_role('menuitem',name='Подбор ГВУ',exact=True));d=bc.dlg(p,'Подбор ГВУ');pic(st,'input')
 click(st,btn(d,'Подобрать'));p.get_by_test_id('gvu-assign').wait_for();pic(st,'result');click(st,p.get_by_test_id('gvu-assign'));p.get_by_test_id('gvu-wizard').wait_for(state='hidden');bc.find_tree(p,'Ствол Южный, гор. -680 – поверхность');p.get_by_text('Общие',exact=True).last.click();bc.open_block(p,'Компоненты');pic(st,'assigned');finish(st)
def vmp(st,distributed=False):
 p=st.page;click(st,p.get_by_test_id('results-other'));click(st,p.get_by_role('menuitem',name='Каскад/рассредоточение ВМП',exact=True));d=bc.dlg(p,'Каскад/рассредоточение ВМП');field(st,d.locator('input').first,'23.32');pic(st,'input');click(st,btn(d,'Далее'));field(st,d.locator('input').first,'1')
 if distributed:click(st,p.get_by_text('Рассредоточение вдоль трубопровода',exact=True))
 click(st,d.get_by_text('авто — наименьший подходящий',exact=True));click(st,p.get_by_role('option',name='ВМЭ-2-10А · 20° · 1480 об/мин',exact=True));pic(st,'pipe');click(st,btn(d,'Рассчитать'));p.get_by_test_id('vmp-apply').wait_for();pic(st,'result');click(st,p.get_by_test_id('vmp-apply'));p.get_by_test_id('vmp-wizard').wait_for(state='hidden');bc.find_tree(p,'Орт №2 гор. -740 (Забой 740-2)');p.get_by_text('Общие',exact=True).last.click();bc.open_block(p,'Тупик и ВМП');pic(st,'applied');finish(st)
def create(st):
 menu(st,'Создать');pic(st,'created');menu(st,'Переименовать');d=bc.dlg(st.page,'Переименовать сценарий');field(st,d.locator('input').first,'Проверка проветривания');pic(st,'name');click(st,btn(d,'Применить'));pic(st,'renamed');finish(st)
def manage(st):
 menu(st,'Дублировать');pic(st,'copy');menu(st,'Удалить');pic(st,'deleted');finish(st)
def effect(st,kind,point,label=None,value=None):
 p=st.page;click(st,btn(p,kind));plan=bc.Plan(p);click(st,plan.scr(*point));p.keyboard.press('Escape')
 if label:field(st,bc.field_under(p,label),value)
 pic(st,'effect');p.keyboard.press('F9');st.pause(.8);pic(st,'result');finish(st)
def preset(st,name):
 menu(st,name)
 if name in ['Загазирование','ВВ в забое']:
  click(st,st.page.get_by_test_id('scenario-effect-0'))
  field(st,bc.field_under(st.page,'ВВ, кг' if name=='ВВ в забое' else 'I газовыделения, м³/мин'),'12' if name=='ВВ в забое' else '1.2')
 pic(st,'effect');st.page.keyboard.press('F9');st.pause(.8);pic(st,'result');finish(st)
def reverse(st):
 p=st.page;click(st,btn(p,'Проверка реверса'));d=bc.dlg(p,'Проверка реверса');field(st,p.get_by_test_id('rev-fraction').locator('input') if p.get_by_test_id('rev-fraction').locator('input').count() else p.get_by_test_id('rev-fraction'),'0.8');pic(st,'input');click(st,p.get_by_test_id('rev-run'));p.get_by_test_id('rev-make-scenario').wait_for(state='visible');p.wait_for_function("!document.querySelector('[data-testid=rev-make-scenario]').disabled");pic(st,'result');click(st,p.get_by_test_id('rev-make-scenario'));pic(st,'scenario');finish(st)
def degas(st):
 p=st.page;click(st,btn(p,'Разгазирование'));d=bc.dlg(p,'Разгазирование');field(st,d.locator('input').nth(1),'23.32');pic(st,'input');click(st,btn(d,'Посчитать время'));p.wait_for_function("!document.querySelector('[data-testid=deg-make-effect]').disabled");pic(st,'result');click(st,p.get_by_test_id('deg-make-effect'));pic(st,'effect');finish(st)
def scenario_results(st):
 p=st.page
 click(st,btn(p,'Очаг'));plan=bc.Plan(p);click(st,plan.scr(60,-1));p.keyboard.press('Escape');field(st,bc.field_under(p,'h_т, даПа (знаковое)'),'20');pic(st,'effect')
 click(st,p.get_by_test_id('scenario-run-solve'));st.pause(.8);pic(st,'result')
 click(st,p.get_by_test_id('scenario-view-group'));p.get_by_role('menuitem',name='К отчёту',exact=True).click();p.get_by_test_id('window-table').wait_for(timeout=5000);st.pause(.5);pic(st,'table');finish(st)
scenes={
 'scenario-results':(scenario_results,dict(create=True)),
 'gvu':(gvu,dict(sc=False)),
 'vmp':(vmp,dict(sc=False)),
 'vmp-distributed':(lambda s:vmp(s,True),dict(sc=False)),
 'scenario-create':(create,{}),
 'scenario-manage':(manage,dict(create=True)),
 'door':(lambda s:effect(s,'Дверь',(-121,-45)),dict(create=True)),
 'fire':(lambda s:effect(s,'Очаг',(60,-1),'h_т, даПа (знаковое)','20'),dict(create=True)),
 'diesel':(lambda s:effect(s,'Машины ДВС',(0,60),'Мощности машин, л.с. (через запятую)','55, 80'),dict(create=True)),
 'stop':(lambda s:preset(s,'Остановка ГВУ'),{}),
 'mine-reverse':(lambda s:preset(s,'Общерудничный реверс'),{}),
 'blast':(lambda s:preset(s,'ВВ в забое'),dict(select='Орт №2 гор. -740 (Забой 740-2)')),
 'gas':(lambda s:preset(s,'Загазирование'),dict(select='Орт №2 гор. -740 (Забой 740-2)')),
 'reversal':(reverse,{}),
 'degassing':(degas,dict(select='Орт №2 гор. -740 (Забой 740-2)')),
}
for KEY in sys.argv[1:] or scenes:
 f,kw=scenes[KEY]
 try:
  info=camera.shoot(W/'raw'/f'{KEY}.mp4',f,enter=bc.login,prepare=lambda p:prep(p,**kw))
  reports.append({'key':KEY,**info});(W/'capture-videos.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2),encoding='utf8');print(KEY,info,flush=True)
 except Exception:
  import traceback;traceback.print_exc();raise
