from pathlib import Path
import subprocess,json,math,io
from PIL import Image,ImageDraw
import imageio_ffmpeg
W=Path(__file__).parent;R=W/'raw';O=W/'review';O.mkdir(exist_ok=True)
FF=imageio_ffmpeg.get_ffmpeg_exe();metadata=[]
for src in sorted(R.glob('*.mp4')):
 if src.stem not in ['gvu','vmp','vmp-distributed']:continue
 reader=imageio_ffmpeg.read_frames(str(src));m=next(reader);reader.close();duration=m['duration']
 times=[round(i,2) for i in range(math.ceil(duration)) if i<duration]+[round(max(0,duration-.08),2)]
 sheet=Image.new('RGB',(1920,math.ceil(len(times)/4)*286),'white');d=ImageDraw.Draw(sheet)
 for i,t in enumerate(times):
  raw=subprocess.check_output([FF,'-v','error','-threads','2','-ss',str(t),'-i',str(src),'-frames:v','1','-vf','scale=480:266','-threads','2','-f','image2pipe','-c:v','png','-'])
  im=Image.open(io.BytesIO(raw));x=i%4*480;y=i//4*286;sheet.paste(im,(x,y+20));d.text((x+4,y+3),src.stem+' '+str(t)+' s',fill='black')
 sheet.save(O/(src.stem+'.jpg'),quality=92)
 metadata.append({'key':src.stem,'duration':duration,'bytes':src.stat().st_size,'width':m['size'][0],'height':m['size'][1],'reviewFrames':times})
 print(src.stem,duration,flush=True)
(W/'video-metadata.json').write_text(json.dumps(metadata,indent=2),encoding='utf8')
# Only images actually linked from written instructions.
articles=json.loads((W/'text.json').read_text(encoding='utf8'));names=sorted({a['key']+'-'+s[3] for a in articles for s in a['steps']})
for n in range(0,len(names),6):
 sheet=Image.new('RGB',(1920,750),'white');d=ImageDraw.Draw(sheet)
 for j,name in enumerate(names[n:n+6]):
  src=R/(name+'.png');im=Image.open(src);x=j%3*640;y=j//3*375;sheet.paste(im.resize((640,355)),(x,y+20));d.text((x+4,y+3),name,fill='black')
 sheet.save(O/('shots-'+str(n//6+1)+'.jpg'),quality=92)
print('shots',len(names),flush=True)
