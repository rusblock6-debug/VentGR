from PIL import Image,ImageOps,ImageDraw
from pathlib import Path
w=Path(__file__).parent
files=[p for p in (w/'raw').glob('*.png') if not p.stem.startswith('v-') and p.stem!='c03_tip']
for j in range(0,len(files),4):
 c=Image.new('RGB',(1920,1110),'white');d=ImageDraw.Draw(c)
 for i,p in enumerate(files[j:j+4]):
  im=Image.open(p).convert('RGB');im.thumbnail((960,532));x=(i%2)*960;y=(i//2)*555;c.paste(im,(x,y+22));d.text((x+10,y+4),p.name,fill='black')
 c.save(w/f'review-shots-{j//4+1}.png')
print(len(files),'frames', (len(files)+3)//4,'sheets')