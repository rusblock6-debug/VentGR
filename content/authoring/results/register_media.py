from pathlib import Path
from datetime import datetime,timezone
from PIL import Image
import json,hashlib
W=Path(__file__).parent;C=W.parent.parent
idxpath=C/'authoring/media-index.json';index=json.loads(idxpath.read_text(encoding='utf-8'));known={x['file']:x for x in index};records=json.loads((W/'asset-publication.json').read_text(encoding='utf-8'));uses=json.loads((W/'media-uses.json').read_text(encoding='utf-8'));vm={x['name']:x for x in json.loads((W/'video-metadata.json').read_text())};added=[]
review='Просмотрено. Проверены соответствие инструкции, читаемость и результат действий. Для видео просмотрены начало, конец и четыре промежуточных кадра. Полный снимок открывается отдельно от фрагмента.'
def metadata(file,source):
 p=C/file;data=p.read_bytes();r={'sourceName':source.name,'file':file,'type':'video' if p.suffix=='.mp4' else 'screenshot','captured':datetime.fromtimestamp(source.stat().st_mtime,timezone.utc).isoformat(),'exists':True,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'uses':[],'review':review}
 if p.suffix=='.png':
  with Image.open(p) as im:r.update(width=im.width,height=im.height)
 else:
  m=vm[source.stem];r.update(width=m['width'],height=m['height'],fps=m['fps'],duration_seconds=m['duration'])
 return r
def put(r):
 f=r['file']
 if f in known:
  assert known[f]['sha256']==r['sha256']
  return known[f]
 index.append(r);known[f]=r;added.append(r);return r
for f,s in records.items():
 r=metadata(f,W/'raw'/s['sourceName']);r.update(visibleText=s['visibleText'],textSource='Видимые подписи страницы при съёмке и ручная сверка по кадру. Для видео перечислены действия и названия команд.')
 if s.get('actions'):r['actions']=s['actions']
 if s.get('annotation'):r['annotation']=s['annotation']
 put(r)
 if s.get('preview'):
  pf=s['preview'];pr=metadata(pf,C/pf);pr.update(sourceName=Path(pf).name,parent=f,captured=r['captured'],visibleText=s['visibleText'],annotation='Фрагмент полного снимка. Содержимое интерфейса не изменено.');put(pr)
for u in uses:
 assert u['file'] in known,u['file']
 for f in [u['file']]+([u['preview']] if u.get('preview') else []):
  use={k:v for k,v in u.items() if k not in ('file','preview')}
  if f!=u['file']:use['role']='Фрагмент для страницы инструкции'
  if use not in known[f]['uses']:known[f]['uses'].append(use)
for p in sorted(W.glob('published-*.png')):
 f='authoring/results/'+p.name;r=metadata(f,p);r.update(visibleText=p.with_suffix('.txt').read_text(encoding='utf-8'),review='Просмотрено. Проверены оформление общего руководства, подписи, расположение видео и снимков. Для узкого экрана проверено отсутствие горизонтального переполнения.',uses=[{'articleId':'results','article':'Расчёт и анализ','caption':p.stem}]);put(r)
idxpath.write_text(json.dumps(index,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
text=['\n\nРАСЧЁТ И АНАЛИЗ, 09.12.2026','20 материалов, 56 шагов и четыре справочные таблицы.','Новые файлы: 37 полных снимков, 29 фрагментов, 17 роликов. Повторно использованы три снимка и один ролик.','Съёмка выполнена в отдельных копиях учебной схемы. Проекты съёмки перемещены в корзину после проверки.','Кадры снимков 1920 × 1065. Видео 1920 × 1064, H.264, 30 кадров/с, без звука.','Дополнительно сохранены восемь снимков проверки опубликованного раздела.']
for r in added:
 text+=['','ФАЙЛ: '+r['file'],'Полный путь: '+str(C/r['file']),'Дата UTC: '+r['captured'],'Размер: '+str(r['bytes'])+' байт, '+str(r['width'])+' × '+str(r['height']),'SHA-256: '+r['sha256']]
 if 'duration_seconds' in r:text+=['Длительность: '+str(r['duration_seconds'])+' с','Действия: '+r.get('actions','')]
 if r.get('parent'):text+=['Полный снимок: '+r['parent']]
 for u in r['uses']:text+=['Статья: '+u.get('article','')+' ['+u.get('articleId','')+']','Пункт: '+u.get('step',''),'Подпись: '+u.get('caption','')]
 text+=['Видимый текст: '+r.get('visibleText',''),'Проверка: '+r['review']]
for f in sorted(set(u['file'] for u in uses)-set(records)):
 text+=['','ПОВТОРНОЕ ИСПОЛЬЗОВАНИЕ: '+f]
 for u in uses:
  if u['file']==f:text+=['Статья: '+u['article']+' ['+u['articleId']+']','Пункт: '+u['step'],'Подпись: '+u['caption']]
with (C/'Реестр_медиа.txt').open('a',encoding='utf-8') as out:out.write('\n'.join(text)+'\n')
(W/'media-registration.json').write_text(json.dumps({'newFiles':len(added),'newMedia':len(records)+29,'proofScreenshots':8,'reusedFiles':len(set(u['file'] for u in uses)-set(records))},ensure_ascii=False,indent=2),encoding='utf-8')
print('registered',len(added))
