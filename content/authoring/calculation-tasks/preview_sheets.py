from pathlib import Path
from PIL import Image,ImageDraw
import math
W=Path(__file__).parent;M=W.parents[1]/'media';files=sorted(M.glob('tasks-20261210-*-preview.png'))
for n in range(0,len(files),6):
 s=Image.new('RGB',(1800,1020),'#e9e9e9');d=ImageDraw.Draw(s)
 for i,f in enumerate(files[n:n+6]):
  im=Image.open(f);im.thumbnail((580,460));x=i%3*600;y=i//3*510;s.paste(im,(x+(600-im.width)//2,y+35));d.text((x+4,y+4),f.stem.replace('tasks-20261210-',''),fill='black')
 s.save(W/'review'/('previews-'+str(n//6+1)+'.jpg'),quality=92)
print(len(files))
