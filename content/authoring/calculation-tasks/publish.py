import json,copy
from pathlib import Path
from ventgr_docs.storage import save,revision,ROOT
p=ROOT/'data.json';raw=p.read_bytes();data=json.loads(raw);before=copy.deepcopy(data)
section=json.loads((ROOT/'authoring/calculation-tasks/section.json').read_text(encoding='utf8'))
for i,s in enumerate(data['sections']):
 if s['id']=='calculation-tasks':data['sections'][i]=section;break
else:raise RuntimeError('Раздел не найден')
rev=save(data,revision(raw));after=json.loads(p.read_bytes())
untouched=[s['id'] for s in before['sections'] if s['id']!='calculation-tasks' and s==next(n for n in after['sections'] if n['id']==s['id'])]
assert len(untouched)==len(before['sections'])-1
report={'revision':rev,'articles':len(section['articles']),'steps':sum(sum(b['type']=='step' for b in a['blocks']) for a in section['articles']),'otherSectionsUnchanged':untouched}
(ROOT/'authoring/calculation-tasks/publication.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(report,ensure_ascii=False))
