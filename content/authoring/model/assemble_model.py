import json,shutil,hashlib
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image
from content_model import ARTICLES
P=Path(__file__).parent
CONTENT=P.parent.parent
PREFIX='model-20261209-'
# Только проверенные кадры с выполненными действиями.
REPLACE={
 'district-created':'district-video','t12_surface':'surface-video','ventilation-properties':'ventilation-video','branch-result':'branch-video','chain-result':'chain-final','junction-result':'junction-video',
 'move-result':'move-video','inner-node':'nodes-video','split-result':'split-video','merge-result':'merge-video',
 'connect-result':'connect-video','detach-result':'detach-result','reverse-result':'reverse-video',
 'paste-result':'clipboard-video','measure-result':'measure-video','deadend':'deadend-video','consumers':'consumers-video',
 'fan-properties':'fan-video','obstruction':'obstruction-video','sensor':'sensor-video','object-result':'object-video',
 'annotation':'annotation-video','diagnostics':'diagnostics-open','diagnostics-details':'diagnostics-details',
 'save-result':'save-final','supplies':'supplies-video'
}
CLIPS={
 'model-levels':'levels','model-districts':'districts','model-profile':'profile',
 'model-branch':'branch','model-chain':'chain','model-coordinates':'coordinates','model-shafts':'shaft','model-surface':'surface','model-junction':'junction',
 'model-move':'move','model-nodes':'nodes','model-split':'split','model-merge':'merge','model-connect':'connect','model-reverse':'reverse','model-clipboard':'clipboard','model-measure':'measure',
 'model-properties':'properties','model-ventilation':'ventilation','model-consumers':'consumers','model-deadend':'deadend','model-fan':'fan','model-obstruction':'obstruction','model-sensor':'sensor','model-equipment-edit':'equipment',
 'model-symbols':'objects','model-annotation':'annotation','model-supplies':'supplies','model-check':'diagnostics','model-ready':'ready'
}
for a in ARTICLES:
 for s in a['steps']:
  for i in s['images']:
   name=Path(i['src']).stem.removeprefix(PREFIX)
   i['src']='media/'+PREFIX+REPLACE.get(name,name)+'.png'
 if a['id'] in CLIPS:
  clip=CLIPS[a['id']];a['videos']=[{'src':'media/'+PREFIX+clip+'.mp4','caption':a['title']}]
 if a['id']=='model-shafts':
  # 16.12.2026: исходный дубль не завершает создание ствола; не возвращать его в показ при сборке.
  a['videos']=[]
 if a['id']=='model-profile':a['steps'][2]['images']=[{'src':'media/'+PREFIX+'profile-picked.png','caption':'Сечение после выбора записи справочника'}]
 if a['id']=='model-properties':a['steps'][1]['images']=[{'src':'media/'+PREFIX+'profile-video.png','caption':'Форма, размеры и коэффициент сопротивления трения'}]
 if a['id']=='model-fan':a['steps'][2]['images']=[{'src':'media/'+PREFIX+'fan-position.png','caption':'Положение и направление вентилятора'}]
 if a['id']=='model-sensor':a['steps'][2]['images']=[{'src':'media/'+PREFIX+'sensor-quantities.png','caption':'Контролируемые величины замерной станции'}]
 if a['id']=='model-equipment-edit':a['steps'][1]['images']=[{'src':'media/'+PREFIX+'equipment-position.png','caption':'Положение оборудования вдоль ветви'}]
 if a['id']=='model-junction':
  a['steps'][0]['images']=[]
 if a['id']=='model-chain':a['steps'][1]['images'][0]['caption']='Результат последовательного построения ветвей'
 if a['id']=='model-prepare':
  a['videos']=[{'src':'media/general-20261208-views.mp4','caption':'Выбор проекции схемы'}]
 if a['id']=='model-ready':a['steps'][1]['images']=[{'src':'media/general-20261208-project-save.png','caption':'Сохранение проекта через меню «Проект»'}]
 if a['id']=='model-clipboard':
  # Подтверждение удаления и результат показываются отдельными кадрами.
  a['steps'][2]['images']=[{'src':'media/'+PREFIX+'delete-confirm.png','caption':'Подтверждение удаления выбранной копии'}]
  a['steps'][3]['images']=[{'src':'media/'+PREFIX+'delete-result.png','caption':'Результат удаления выбранной копии'}]
uses={}
for a in ARTICLES:
 for body in [a,*a['steps']]:
  for kind in ['images','videos']:
   for media in body[kind]:
    if media['src'].startswith('media/'+PREFIX):uses.setdefault(media['src'],[]).append({'article':a['title'],'articleId':a['id'],**({'step':body['title'],'stepId':body['id']} if body is not a else {}),'caption':media['caption']})
missing=[]
for src in uses:
 f=P/('videos' if src.endswith('.mp4') else 'shots')/Path(src).name.removeprefix(PREFIX)
 if not f.exists() and not (CONTENT/src).exists():missing.append(str(f.name))
print('Draft:',len(ARTICLES),'articles',sum(len(a['steps']) for a in ARTICLES),'steps')
print('Assets:',len(uses),'Missing:',missing)
P.joinpath('media-uses.json').write_text(json.dumps(uses,ensure_ascii=False,indent=2),encoding='utf-8')

# Порядок медиа согласован 09.12.2026: вводные сведения, видео, шаги.
for a in ARTICLES:
 blocks = [{'type':'paragraph','text':p} for p in a['paragraphs']]
 blocks += [{'type':'video','video':v} for v in a['videos']]
 if a['items']: blocks.append({'type':'list','items':a['items'],'ordered':a['ordered']})
 blocks += [{'type':'step','step':s} for s in a['steps']]
 blocks += [{'type':'warning','text':w} for w in a['warnings']]
 if a['note']: blocks.append({'type':'note','text':a['note']})
 if a['table']: blocks.append({'type':'table','table':a['table']})
 blocks += [{'type':'image','image':i} for i in a['images']]
 a.update(paragraphs=[],videos=[],items=[],steps=[],warnings=[],note=None,table=None,images=[],blocks=blocks)
P.joinpath('model.draft.json').write_text(json.dumps(ARTICLES,ensure_ascii=False,indent=2),encoding='utf-8')
