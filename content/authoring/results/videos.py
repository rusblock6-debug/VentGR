import sys,json,re,time,shutil
from pathlib import Path
sys.path[:0]=[r'D:/Work/VENTPRO/scripts',r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты']
import camera, tut_lib as tl, build_calc as bc
from camera import Stage
W=Path(__file__).parent
state=json.loads(Path(r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты/состояния_проекта/tut_s7.json').read_text(encoding='utf-8'))
reports=[]
def prepare(page,solved=True,analysis=False):
    obj=tl.api('POST','/projects',{})
    pid=obj['id']
    with (W/'capture-project-ids.txt').open('a') as f:f.write(str(pid)+'\n')
    tl.api('PUT',f'/projects/{pid}',{'name':f'Расчёт вентиляционной схемы {pid}','scene':state['scene']})
    page.goto(f'{tl.BASE}/projects/{pid}')
    page.get_by_test_id('editor-canvas').locator('canvas').first.wait_for(timeout=20000)
    page.wait_for_timeout(1500);bc.edit_on(page);bc.set_view(page,'Техплан');bc.tree_click(page,'Горизонт -740 м');bc.show_all(page)
    bc.tab(page,'Расчёты')
    if solved:bc.solve(page)
    if analysis:bc.tab(page,'Анализ');bc.collapse_panel(page,'Легенда')
def tab(st,name):st.click(st.page.get_by_text(name,exact=True).first,after=1)
def other(st,name):
    st.click(st.page.get_by_test_id('results-other'),after=.7)
    st.click(st.page.get_by_role('menuitem',name=name,exact=True),after=1.5)
def menu(st,name):
    st.click(st.page.get_by_test_id('calibration-group'),after=.7)
    st.click(st.page.get_by_role('button',name=name,exact=True),after=1.3)
def pic(st,name,loc=None,hover=False):
    p=st.page
    if not hover:p.mouse.move(1100,14)
    p.wait_for_timeout(350)
    frames=[loc.bounding_box()] if loc else []
    bc.mark(p,frames,[]);camera.screenshot(p,W/'raw'/f'v-{name}.png');bc.unmark(p)
    (W/'raw'/f'v-{name}.txt').write_text(p.locator('body').inner_text(),encoding='utf-8')
def end(st,began):
    st.move((1100,150));st.pause(3)
    # Минимальная длина задаётся паузами на чтение в сценах, без ускорения.
def solve(st):
    st.pause(1.5);pic(st,'solve-before',st.page.get_by_test_id('ribbon-run-solve'))
    st.click(st.page.get_by_test_id('ribbon-run-solve'),after=3)
    pic(st,'solve-after');st.move((1100,150));st.pause(3)
    st.click(st.page.get_by_test_id('ribbon-results'),after=2)
    pic(st,'solve-result',bc.dlg(st.page,'Результаты воздухораспределения'));st.pause(4)
def results(st):
    st.pause(2);st.click(st.page.get_by_test_id('ribbon-results'),after=2)
    d=bc.dlg(st.page,'Результаты воздухораспределения');pic(st,'table',d);st.pause(3)
    st.click(d.locator('tbody tr').first,after=1.5);pic(st,'table-branch',d)
    with st.page.expect_download() as dl:st.click(d.get_by_role('button',name='Экспорт CSV',exact=True),after=1)
    (W/'result-export.csv').write_bytes(dl.value.path().read_bytes() if isinstance(dl.value.path(),Path) else Path(dl.value.path()).read_bytes())
    st.move((1100,150));st.pause(3)
def charts(st):
    st.pause(2);other(st,'Графики');d=bc.dlg(st.page,'Графики');pic(st,'charts',d)
    st.move(d,at=(.4,.4));st.pause(3);st.move(d,at=(.4,.8));st.pause(3);st.move((1100,150));st.pause(3)
def sensors(st):
    st.pause(2);other(st,'Датчики');d=bc.dlg(st.page,'Датчики');pic(st,'sensors',d);st.pause(3)
    with st.page.expect_download():st.click(d.get_by_role('button',name='Экспорт CSV',exact=True),after=1)
    st.move((1100,150));st.pause(3)
def report(st):
    st.pause(2);other(st,'Отчёт');st.page.get_by_role('button',name=re.compile('Печать')).first.wait_for()
    pic(st,'report',st.page.get_by_role('button',name=re.compile('Печать')).first)
    st.move((1200,600));st.pause(3);st.page.mouse.wheel(0,600);st.pause(3)
    pic(st,'report-tables');st.move(st.page.get_by_role('button',name=re.compile('Печать')).first);st.pause(2)
def diagnostics(st):
    st.pause(2);st.click(st.page.get_by_role('button',name='Диагностика',exact=True),after=1.5)
    d=bc.dlg(st.page,'Висячие внешние узлы');pic(st,'diagnostics',d);st.pause(4);st.move((1100,150));st.pause(3)
def parameters(st):
    st.pause(2);st.click(st.page.get_by_test_id('results-other'),after=.7)
    st.hover(st.page.get_by_role('menuitem',name=re.compile('^Параметры')),hold=1.2)
    m=st.page.get_by_role('menu').last;pic(st,'parameters',m,hover=True);st.pause(4)
    st.click((1150,400),after=1);st.move((1100,150));st.pause(3)
def reliability(st):
    st.pause(2);st.click(st.page.get_by_test_id('reliability-group'),after=1)
    d=bc.dlg(st.page,'Число состояний');pic(st,'reliability-input',d);st.pause(3)
    st.click(st.page.get_by_test_id('run-reliability'),after=4)
    d=bc.dlg(st.page,'U ср.');d.wait_for();pic(st,'reliability-result',d);st.move((1100,150));st.pause(4)
def optimization(st):
    st.pause(2);st.click(bc.ribbon(st.page,'^Оптимизация'),after=1)
    d=bc.dlg(st.page,'Оптимизация регулирования')
    row=d.locator('tr',has_text='Заезд к рудоспуску гор. -740').first
    row.scroll_into_view_if_needed();st.click(row.locator('label[data-scope=checkbox]').first,after=.5);st.click(row.locator('input:not([type=checkbox])').last)
    st.page.keyboard.press('Control+A');st.type('2');st.page.keyboard.press('Tab');pic(st,'optimization-q',d)
    st.click(d.get_by_role('button',name='Далее',exact=True),after=1)
    for name in ['Магистральный штрек гор. -740, ПК10–ПК22','Магистральный штрек гор. -740, ПК22–ПК34']:
        row=d.locator('tr',has_text=name).first;row.scroll_into_view_if_needed();st.click(row.locator('label[data-scope=checkbox]').first,after=.5)
    pic(st,'optimization-candidates',d)
    st.click(d.get_by_role('button',name='Рассчитать окна',exact=True),after=3)
    pic(st,'optimization-result',d);st.move((1100,150));st.pause(4)
def route(st):
    plan=bc.Plan(st.page);st.pause(2);st.click(bc.ribbon(st.page,'^Маршрут'),after=.6)
    st.page.keyboard.down('Shift');st.click(plan.scr(100,200),after=.7);st.page.keyboard.up('Shift')
    pic(st,'route-start');st.click(plan.scr(279.5,44.5),after=2)
    d=bc.dlg(st.page,'Депрессиограмма');d.wait_for();pic(st,'route-chart',d);st.move((1100,150));st.pause(4)
def journal_setup(page):
    bc.ribbon(page,'^Калибровка').click();page.get_by_role('button',name='Журнал съёмок…',exact=True).click()
    d=bc.dlg(page,'Журнал съёмок');d.locator('input').nth(0).fill('Съёмка 09.12.2026');d.get_by_role('button',name='Создать',exact=True).click()
    d.get_by_role('button',name='Добавить запись',exact=True).click();row=d.locator('tr',has_text='станция:').first
    row.locator('input').first.fill('90');row.locator('input').first.press('Tab')
    d.get_by_role('button',name='Проверить',exact=True).click();page.wait_for_timeout(500);bc.close_dlg(page,'Журнал съёмок')
def journal(st):
    st.pause(2);menu(st,'Журнал съёмок…');d=bc.dlg(st.page,'Журнал съёмок');pic(st,'journal-empty',d)
    st.click(d.locator('input').nth(0));st.page.keyboard.press('Control+A');st.type('Съёмка 09.12.2026',gap=.08)
    st.click(d.get_by_placeholder('Выберите дату'));st.type('09.12.2026',gap=.1);st.page.keyboard.press('Tab');pic(st,'journal-new',d);st.click(d.get_by_role('button',name='Создать',exact=True),after=.8);pic(st,'journal-created',d)
    st.click(d.get_by_role('button',name='Добавить запись',exact=True),after=.7)
    row=d.locator('tr',has_text='станция:').first;st.click(row.locator('input').first);st.page.keyboard.press('Control+A');st.type('90');st.page.keyboard.press('Tab')
    st.click(row.locator('input').nth(1));st.type('101325',gap=.08);st.page.keyboard.press('Tab');st.click(row.locator('input').nth(2));st.type('293.15',gap=.08);st.page.keyboard.press('Tab');pic(st,'journal-record',d);st.click(d.get_by_role('button',name='Проверить',exact=True),after=1)
    pic(st,'journal-validated',d);st.move((1100,150));st.pause(3)
def compare(st):
    st.pause(2);menu(st,'Сверка');d=bc.dlg(st.page,'max |δ|');d.wait_for();pic(st,'comparison',d);st.pause(4);st.move((1100,150));st.pause(3)
def calibration(st):
    st.pause(2);menu(st,'Мастер калибровки…');d=bc.dlg(st.page,'Мастер калибровки');pic(st,'calibration-branches',d);st.pause(2)
    st.click(d.get_by_role('button',name='Далее',exact=True),after=1);pic(st,'calibration-bounds',d);st.pause(2)
    st.click(d.get_by_role('button',name='Прогнать',exact=True),after=3);pic(st,'calibration-preview',d);st.pause(3)
    st.click(d.get_by_role('button',name='Применить',exact=True),after=1.2);pic(st,'calibration-applied');st.move((1100,150));st.pause(3)
def sensors_apply(st):
    st.pause(2);menu(st,'Применить к датчикам');pic(st,'survey-applied');st.pause(2)
    tab(st,'Расчёты');other(st,'Датчики');d=bc.dlg(st.page,'Датчики');pic(st,'survey-station',d);st.move((1100,150));st.pause(3)
scenes={'solve':solve,'table':results,'parameters':parameters,'charts':charts,'sensors':sensors,'report':report,'diagnostics':diagnostics,'reliability':reliability,'optimization':optimization,'route':route,'journal':journal,'comparison':compare,'calibration':calibration,'survey-sensors':sensors_apply}
for name in sys.argv[1:] or scenes:
    def prep(page):
        prepare(page,solved=name!='solve',analysis=name in ['reliability','optimization','route','journal','comparison','calibration','survey-sensors'])
        if name in ['comparison','calibration','survey-sensors']:journal_setup(page)
    try:
        info=camera.shoot(W/'raw'/f'{name}.mp4',scenes[name],prepare=prep,enter=bc.login,start=(1100,150))
        reports.append({'name':name,**info});print('DONE',name,info['длительность, с'],flush=True)
    except Exception:
        __import__('traceback').print_exc();reports.append({'name':name,'error':True})
    (W/'video-capture.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2),encoding='utf-8')
