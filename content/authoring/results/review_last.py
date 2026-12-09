from pathlib import Path
from PIL import Image,ImageDraw
w=Path(__file__).parent
names=['v-branch-selected','v-station-result','v-parameters-menu','v-journal-new','v-journal-record','v-journal-validated']
ims=[]
for n in names:
 p=w/'raw'/(n+'.png')
 if not p.exists():continue
 im=Image.open(p).convert('RGB');im.thumbnail((960,533));ims.append((n,im))
c=Image.new('RGB',(1920,1680),'white');d=ImageDraw.Draw(c)
for i,(n,im) in enumerate(ims):
 x=i%2*960;y=i//2*560;c.paste(im,(x,y+25));d.text((x+10,y+3),n,fill='black')
c.save(w/'review-last.png')
