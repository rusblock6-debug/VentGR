from PIL import Image,ImageChops,ImageDraw
from pathlib import Path
import json
w=Path(__file__).parent
keys=sorted(set(s[4] for a in json.loads((w/'articles.json').read_text(encoding='utf-8')) for s in a.get('steps',[]) if len(s)>4 and s[4] and not s[4].startswith('@')))
images=[]
for k in keys:
 p=w/'raw'/(k+'.png')
 if not p.exists():continue
 im=Image.open(p).convert('RGB');di=ImageChops.difference(im,Image.new('RGB',im.size,(255,122,0)));r,g,b=di.split();m=ImageChops.lighter(ImageChops.lighter(r,g),b).point(lambda v:255 if v==0 else 0);bb=m.getbbox()
 if bb and bb[2]-bb[0]>100 and bb[3]-bb[1]>90:im=im.crop((max(0,bb[0]-12),max(0,bb[1]-12),min(im.width,bb[2]+12),min(im.height,bb[3]+12)))
 im.thumbnail((940,500));images.append((k,im))
for j in range(0,len(images),4):
 c=Image.new('RGB',(1920,1060),'white');d=ImageDraw.Draw(c)
 for i,(k,im) in enumerate(images[j:j+4]):x=i%2*960;y=i//2*530;c.paste(im,(x,y+25));d.text((x+10,y+4),k,fill='black')
 c.save(w/f'review-new-{j//4+1}.png')
print('shots',len(images),'sheets',(len(images)+3)//4)
