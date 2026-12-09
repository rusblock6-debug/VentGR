"""Сборка материалов вкладки «Расчёт и анализ». Текст находится в articles.json."""
import json,shutil,hashlib
from pathlib import Path
from PIL import Image,ImageChops
W=Path(__file__).parent
C=W.parent.parent
base=json.loads((W/'baseline.json').read_text(encoding='utf-8'))
source=json.loads((W/'articles.json').read_text(encoding='utf-8'))
caps=json.loads((W/'captions.json').read_text(encoding='utf-8'))
records={};uses=[]
def publish(src,dest):
    if dest.exists():
        if src.read_bytes()!=dest.read_bytes():raise RuntimeError('Запрещена перезапись '+str(dest))
    else:shutil.copyfile(src,dest)
def image(key,article,step):
    if key.startswith('@'):
        src=key[1:];caption={'media/model-20261209-aero-properties.png':'Аэродинамические параметры ветви','media/general-20261208-units.png':'Единицы величин в настройках','media/general-20261208-unit-options.png':'Выбор единицы расхода воздуха'}[src];preview=''
    else:
        f=W/'raw'/(key+'.png');im=Image.open(f).convert('RGB');fn='results-20261209-'+key.removeprefix('v-')+'.png';publish(f,C/'media'/fn);src='media/'+fn;caption=caps[key];preview=''
        d=ImageChops.difference(im,Image.new('RGB',im.size,(255,122,0)));r,g,b=d.split();mask=ImageChops.lighter(ImageChops.lighter(r,g),b).point(lambda v:255 if v==0 else 0);bb=mask.getbbox()
        if bb and bb[2]-bb[0]>=100 and bb[3]-bb[1]>=90 and (bb[2]-bb[0])*(bb[3]-bb[1])<im.width*im.height*.85:
            left=max(0,bb[0]-12);right=min(im.width,bb[2]+12)
            if right-left<720:
                left=max(0,min(im.width-720,(left+right-720)//2));right=left+720
            box=(left,max(0,bb[1]-12),right,min(im.height,bb[3]+12));crop=W/'raw'/(key+'-detail.png');im.crop(box).save(crop);pf=fn.replace('.png','-detail.png');publish(crop,C/'media'/pf);preview='media/'+pf
        records[src]={'sourceName':key+'.png','visibleText':(W/'raw'/(key+'.txt')).read_text(encoding='utf-8') if (W/'raw'/(key+'.txt')).exists() else caption,'preview':preview,'annotation':'Рамка по границам элемента интерфейса. Фрагмент вырезан из полного снимка без изменения содержимого.'}
    uses.append({'file':src,'preview':preview,'article':article['title'],'articleId':article['id'],'step':step[1],'stepId':step[0],'caption':caption})
    return {'src':src,'caption':caption,'preview_src':preview}
video_titles={'solve':'Запуск расчёта и проверка сходимости','branch':'Просмотр результата по ветви и станции','table':'Просмотр результатов и экспорт CSV','parameters':'Параметры отображения результатов','charts':'Графики рабочей точки и сходимости','sensors':'Показания станций и экспорт CSV','report':'Просмотр сводного отчёта','diagnostics':'Разделы диагностики модели','reliability':'Оценка надёжности проветривания','optimization':'Подбор регулирующих окон и проверка сходимости','route':'Построение депрессиограммы от поверхности','journal':'Создание съёмки и ручной ввод замера','survey-csv':'Импорт замеров из CSV и проверка записей','comparison':'Сверка расчёта с замерами','calibration':'Подбор и применение множителей сопротивления','survey-sensors':'Перенос замеров и проверка фактического расхода','reset':'Сброс калибровки и повторный расчёт'}
def video(key,a):
    if key.startswith('@'):src=key[1:];caption='Выбор единиц измерения'
    else:
        fn='results-20261209-'+key+'.mp4';publish(W/'raw'/(key+'.mp4'),C/'media'/fn);src='media/'+fn;caption=video_titles[key];records[src]={'sourceName':key+'.mp4','visibleText':caption,'actions':caption}
    uses.append({'file':src,'article':a['title'],'articleId':a['id'],'step':'Перед шагами','stepId':'','caption':caption})
    return {'src':src,'caption':caption}
sec=next(s for s in base['sections'] if s['id']=='results');sec['layout']='articles';sec['navigation_groups']=[{'id':i,'title':t} for i,t in [('results-network','Расчёт и результаты'),('results-checks','Диагностика модели'),('results-analysis','Анализ проветривания'),('results-surveys','Съёмки и калибровка'),('results-reference','Параметры и зависимости')]]
sec['articles']=[]
for a in source:
    blocks=[{'type':'paragraph','text':a['intro']}]
    for key in ([a['video']] if a.get('video') else [])+a.get('extraVideos',[]):blocks.append({'type':'video','video':video(key,a)})
    if a.get('warning'):blocks.append({'type':'warning','text':a['warning']})
    for s in a.get('steps',[]):
        st={'id':s[0],'title':s[1],'navigation_title':s[2],'text':s[3],'images':[image(s[4],a,s)] if len(s)>4 and s[4] else []};blocks.append({'type':'step','step':st})
    if a.get('table'):blocks.append({'type':'table','table':{'id':a['id']+'-values','navigation_title':'Посмотреть таблицу',**a['table']}})
    if a.get('note'):blocks.append({'type':'note','text':a['note']})
    sec['articles'].append({'id':a['id'],'title':a['title'],'navigation_title':a['nav'],'description':'','navigation_group':a['group'],'blocks':blocks,'links':a.get('links',[])})
(W/'candidate.json').write_text(json.dumps(base,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');(W/'results.draft.json').write_text(json.dumps(sec,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');(W/'media-uses.json').write_text(json.dumps(uses,ensure_ascii=False,indent=2),encoding='utf-8');(W/'asset-publication.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8');print('Статей',len(sec['articles']),'шагов',sum(len(a.get('steps',[])) for a in source),'медиа',len(records))
