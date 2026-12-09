from pathlib import Path
from datetime import datetime,timezone
from PIL import Image
import json,hashlib
W=Path(__file__).parent;C=W.parent.parent
p=C/'authoring/media-index.json';index=json.loads(p.read_text(encoding='utf-8'));known={r['file']:r for r in index};uses=json.loads((W/'media-uses.json').read_text(encoding='utf-8'));appended=[]
for u in uses:
 for f in [u['file']]+([u['preview']] if u.get('preview') else []):
  assert f in known,f
  r=known[f];entry={k:v for k,v in u.items() if k not in ('file','preview')}
  if f!=u['file']:entry['role']='Фрагмент для страницы ответа'
  if entry not in r['uses']:r['uses'].append(entry);appended.append((f,entry))
added=[]
for im in sorted(W.glob('faq-*.png')):
 f='authoring/faq-results/'+im.name;raw=im.read_bytes()
 with Image.open(im) as picture:width,height=picture.size
 r={'sourceName':im.name,'file':f,'type':'screenshot','captured':datetime.fromtimestamp(im.stat().st_mtime,timezone.utc).isoformat(),'exists':True,'bytes':len(raw),'width':width,'height':height,'sha256':hashlib.sha256(raw).hexdigest(),'uses':[{'articleId':'faq','article':'Вопросы и ответы','caption':im.stem}],'visibleText':im.with_suffix('.txt').read_text(encoding='utf-8'),'textSource':'Текст страницы из DOM при проверке, включая области за границами кадра.','review':'Просмотрено. Проверены список вопросов, новая тема, вводный текст, видео перед пунктами, снимки и оформление на ширинах 1440 и 390 px.'}
 assert f not in known
 index.append(r);known[f]=r;added.append(r)
p.write_text(json.dumps(index,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
lines=['\n\nВОПРОСЫ ПО РАСЧЁТУ И АНАЛИЗУ, 09.12.2026','Добавлены 10 ответов и 30 пунктов.','Повторно использованы 17 полных снимков и девять роликов раздела «Расчёт и анализ». Фрагменты сохранены. Новые записи неисправностей не создавались.']
for f,u in appended:lines+=['','ПОВТОРНОЕ ИСПОЛЬЗОВАНИЕ: '+f,'Статья: '+u['article']+' ['+u['articleId']+']','Пункт: '+u['step'],'Подпись: '+u['caption']]
for r in added:lines+=['','ФАЙЛ: '+r['file'],'Полный путь: '+str(C/r['file']),'Дата UTC: '+r['captured'],'Размер: '+str(r['bytes'])+' байт, '+str(r['width'])+' × '+str(r['height']),'SHA-256: '+r['sha256'],'Назначение: снимок проверки FAQ','Текст страницы: '+r['visibleText'],'Проверка: '+r['review']]
with (C/'Реестр_медиа.txt').open('a',encoding='utf-8') as out:out.write('\n'.join(lines)+'\n')
(W/'media-registration.json').write_text(json.dumps({'proofScreenshots':len(added),'reusedFiles':len({u['file'] for u in uses}),'reusedScreenshots':17,'reusedVideos':9,'usageEntries':len(appended)},ensure_ascii=False,indent=2),encoding='utf-8')
print('proof',len(added),'uses',len(appended))
