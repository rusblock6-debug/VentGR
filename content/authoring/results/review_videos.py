from pathlib import Path
from PIL import Image,ImageDraw
import json,subprocess,sys
sys.path.insert(0,r'D:/Work/VENTPRO/scripts')
import camera,imageio_ffmpeg
w=Path(__file__).parent
r=w/'review';r.mkdir(exist_ok=True)
report=[]
for p in (w/'raw').glob('*.mp4'):
 it=imageio_ffmpeg.read_frames(str(p));meta=next(it);it.close();dur=meta['duration'];c=Image.new('RGB',(1920,760),'white');d=ImageDraw.Draw(c)
 for i,t in enumerate([0,dur*.2,dur*.4,dur*.6,dur*.8,max(0,dur-.12)]):
  f=r/'frame.png';subprocess.run([camera.FFMPEG,'-y','-loglevel','error','-threads','2','-ss',str(t),'-i',str(p),'-frames:v','1','-vf','scale=640:-1','-threads','2',str(f)],check=True,creationflags=camera.QUIET)
  im=Image.open(f).convert('RGB');x=i%3*640;y=i//3*380;c.paste(im,(x,y+20));d.text((x+10,y+3),p.stem+' '+str(round(t,1))+' s',fill='black')
 c.save(r/(p.stem+'.png'));report.append({'name':p.stem,'duration':dur,'width':meta['size'][0],'height':meta['size'][1],'fps':meta['fps'],'bytes':p.stat().st_size})
(r/'frame.png').unlink(missing_ok=True)
(w/'video-metadata.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('videos',len(report))
