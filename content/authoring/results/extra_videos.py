from pathlib import Path
import sys
exec((Path(__file__).parent/'videos.py').read_text(encoding='utf-8').split('for name in sys.argv')[0])
def branch(st):
    p=st.page;plan=bc.Plan(p);st.pause(2)
    st.click(plan.scr(270,22.5),after=1);bc.open_block(p,'Аэродинамика и расчёты')
    pic(st,'branch-selected',p.get_by_text('Аэродинамика и расчёты',exact=True).last)
    result=p.get_by_test_id('working-result').locator('..');result.scroll_into_view_if_needed();st.pause(2)
    pic(st,'branch-result',result);st.move((1100,150));st.pause(4)
    st.click(plan.scr(-170,-1),after=1);bc.open_block(p,'Показания')
    pic(st,'station-result',p.get_by_test_id('sensor-readings'));st.move((1100,150));st.pause(3)
def reset_prepare(p):
    prepare(p,analysis=True);journal_setup(p)
    bc.ribbon(p,'^Калибровка').click();p.get_by_role('button',name='Мастер калибровки…',exact=True).click()
    d=bc.dlg(p,'Мастер калибровки');d.get_by_role('button',name='Далее',exact=True).click();d.get_by_role('button',name='Прогнать',exact=True).click();d.get_by_role('button',name='Применить',exact=True).click();p.wait_for_timeout(1000)
def reset(st):
    st.pause(2);st.click(st.page.get_by_test_id('calibration-group'),after=1)
    st.click(st.page.get_by_test_id('reset-calibration'),after=1);d=st.page.get_by_test_id('reset-calibration-dialog')
    pic(st,'reset-confirm',d);st.pause(2);st.click(st.page.get_by_test_id('reset-calibration-confirm'),after=1)
    pic(st,'reset-done');tab(st,'Расчёты');st.click(st.page.get_by_test_id('ribbon-run-solve'),after=3)
    st.click(st.page.get_by_test_id('ribbon-results'),after=1);pic(st,'reset-result',bc.dlg(st.page,'Результаты воздухораспределения'));st.move((1100,150));st.pause(3)
def csv_prepare(p):
    prepare(p,analysis=True);bc.ribbon(p,'^Калибровка').click();p.get_by_role('button',name='Журнал съёмок…',exact=True).click()
    d=bc.dlg(p,'Журнал съёмок');d.locator('input').nth(0).fill('Съёмка 09.12.2026');d.get_by_role('button',name='Создать',exact=True).click()
def csv_import(st):
    st.pause(2);d=bc.dlg(st.page,'Журнал съёмок');pic(st,'journal-import-before',d)
    with st.page.expect_file_chooser() as fc:st.click(d.get_by_role('button',name='Импорт CSV…',exact=True),after=.5)
    fc.value.set_files(W/'survey-example.csv');st.pause(1)
    pic(st,'journal-import',d);st.pause(2);st.click(d.get_by_role('button',name='Проверить',exact=True),after=1)
    pic(st,'journal-import-valid',d);st.move((1100,150));st.pause(4)
def comp(st):
    st.pause(2);st.click(st.page.get_by_test_id('calibration-group'),after=1);pic(st,'comparison-menu',bc.dlg(st.page,'Активная съёмка'))
    st.click(st.page.get_by_test_id('run-compare'),after=2);d=bc.dlg(st.page,'max |δ|');d.wait_for();pic(st,'comparison',d);st.move((1100,150));st.pause(4)
def diag(st):
    st.pause(2);st.click(st.page.get_by_role('button',name='Диагностика',exact=True),after=1)
    d=bc.dlg(st.page,'Висячие внешние узлы');pic(st,'diagnostics',d)
    for t in ['Висячие внешние узлы','Наложения','Ошибки при импорте']:
        loc=d.get_by_role('button',name=__import__('re').compile('^'+t));st.click(loc,after=.7)
    pic(st,'diagnostics-expanded',d);st.move((1100,150));st.pause(3)
(W/'survey-example.csv').write_text('target;value;quantity;p;T;instrument\nСтанция 1;90;Q;101325;293.15;АСО-3\n',encoding='utf-8-sig')
extra={'parameters':(parameters,lambda p:prepare(p)),'optimization':(optimization,lambda p:prepare(p,analysis=True)),'journal':(journal,lambda p:prepare(p,analysis=True)),'branch':(branch,lambda p:prepare(p)), 'reset':(reset,reset_prepare),'survey-csv':(csv_import,csv_prepare),'comparison':(comp,lambda p:(prepare(p,analysis=True),journal_setup(p))),'survey-sensors':(sensors_apply,lambda p:(prepare(p,analysis=True),journal_setup(p))),'diagnostics':(diag,lambda p:prepare(p))}
reports=[]
for name in sys.argv[1:]:
 try:
    fn,prep=extra[name];info=camera.shoot(W/'raw'/f'{name}.mp4',fn,prepare=prep,enter=bc.login,start=(1100,150));reports.append({'name':name,**info});print('DONE',name,info['длительность, с'],flush=True)
 except Exception:__import__('traceback').print_exc();reports.append({'name':name,'error':True})
 (W/'video-extra.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2),encoding='utf-8')
