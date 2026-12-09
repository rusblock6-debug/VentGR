from pathlib import Path
import sys,json
sys.path.insert(0,r'D:/Work/VENTPRO/Руководство_построение_вентиляции/_скрипты')
import tut_lib as tl
w=Path(__file__).parent
ids={int(x) for x in (w/'capture-project-ids.txt').read_text().split()}
ids.add(json.loads((w/'capture-project.json').read_text())['id'])
assert 14 not in ids
report=[]
for pid in sorted(ids):
 try:
  p=tl.api('GET',f'/projects/{pid}');tl.api('DELETE',f'/projects/{pid}');report.append({'id':pid,'name':p.get('name'),'movedToTrash':True})
 except Exception as e:report.append({'id':pid,'error':str(e)})
(w/'capture-cleanup.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('deleted',sum(r.get('movedToTrash',False) for r in report),'of',len(ids))
