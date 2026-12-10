from pathlib import Path
import json,subprocess,io
from PIL import Image,ImageChops
import imageio_ffmpeg
W=Path(__file__).parent;R=W/'raw';M=W.parents[1]/'media';M.mkdir(exist_ok=True)
FF=imageio_ffmpeg.get_ffmpeg_exe()
articles=json.loads((W/'text.json').read_text(encoding='utf8'))
# Удалены только лишние конечные паузы, действия и темп записи сохранены.
ends={'door':6.8,'mine-reverse':4.9,'stop':5.0,'scenario-create':12.8,'scenario-manage':6.97,'scenario-results':12.93,'reversal':8.77,'vmp-distributed':20.9}
metadata=[]
for a in articles:
 key=a['key'];src=R/(key+'.mp4');dst=M/('tasks-20261210-'+key+'.mp4')
 args=[FF,'-v','error','-y','-threads','2','-i',str(src)]
 if key in ends:args+=['-t',str(ends[key])]
 args+=['-an','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-threads','2','-movflags','+faststart',str(dst)]
 subprocess.run(args,check=True)
 subprocess.run([FF,'-v','error','-threads','2','-i',str(dst),'-f','null','-'],check=True)
 rd=imageio_ffmpeg.read_frames(str(dst));meta=next(rd);rd.close()
 metadata.append({'key':key,'file':'media/'+dst.name,'duration':meta['duration'],'width':meta['size'][0],'height':meta['size'][1],'bytes':dst.stat().st_size,'trimmedEnd':key in ends})
 for suffix in sorted(set(s[3] for s in a['steps'])):
  name=key+'-'+suffix;im=Image.open(R/(name+'.png')).convert('RGB');im.save(M/('tasks-20261210-'+name+'.png'))
  modal=(key in ['gvu','vmp','vmp-distributed','reversal','degassing'] and suffix in ['input','result','pipe']) or (key=='scenario-create' and suffix=='name')
  crop=None
  if modal:
   # На затемнённом фоне выделяется белое окно, полный оригинал доступен по нажатию.
   mask=im.crop((540,180,1380,900)).point(lambda v:255 if v>230 else 0).convert('RGB')
   pix=im.load();xs=[];ys=[]
   for y in range(180,900,2):
    for x in range(540,1380,2):
     r,g,b=pix[x,y]
     if min(r,g,b)>230 and max(r,g,b)-min(r,g,b)<15:xs.append(x);ys.append(y)
   assert xs,name
   crop=(max(0,min(xs)-20),max(0,min(ys)-20),min(im.width,max(xs)+22),min(im.height,max(ys)+22))
  elif suffix=='effect' and key in ['door','fire','diesel','blast','gas','degassing','scenario-results']:crop=(1624,122,1920,575)
  elif suffix=='applied':crop=(1624,305,1920,585)
  elif suffix=='assigned':crop=(1624,455,1920,670)
  elif key=='scenario-results' and suffix=='table':crop=(1130,690,1920,1040)
  elif key.startswith('scenario-') and suffix in ['created','renamed','copy','deleted']:crop=(0,0,660,440)
  if crop:
   im.crop(crop).save(M/('tasks-20261210-'+name+'-preview.png'))
# Контрольные последние кадры каждого опубликованного файла.
from PIL import ImageDraw
sheet=Image.new('RGB',(1800,5*365),'white');d=ImageDraw.Draw(sheet)
for i,m in enumerate(metadata):
 raw=subprocess.check_output([FF,'-v','error','-threads','2','-ss',str(max(0,m['duration']-.1)),'-i',str(M/m['file'].split('/')[-1]),'-frames:v','1','-vf','scale=600:333','-threads','2','-f','image2pipe','-c:v','png','-'])
 x=i%3*600;y=i//3*365;sheet.paste(Image.open(io.BytesIO(raw)),(x,y+25));d.text((x+4,y+3),m['key']+' '+str(m['duration'])+' s',fill='black')
sheet.save(W/'review'/'final-frames.jpg',quality=92)
(W/'media-prepared.json').write_text(json.dumps(metadata,indent=2),encoding='utf8')
print(json.dumps(metadata,indent=2))
