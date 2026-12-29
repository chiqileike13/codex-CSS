"""Select existing keyframes by measured spine angle, without editing the projects."""
import csv
import hashlib
import json
import ast
import bisect
import subprocess
import tempfile
import zipfile
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]/'AI_Video_Workflow'/'out'/'case-studio-1213'/'release-v14'
DEST = Path.home()/'Documents'/'TK-P1'/'previews'


def select(rows):
    # Select in sequence, just before opening, without mixing in the subsequent reverse fold.
    opened = min((r for r in rows if abs(r[1]-180) <= 4), key=lambda x:(abs(x[1]-180), x[0]))
    closed = max((r for r in rows if r[0] < opened[0] and abs(r[1]) <= 1), key=lambda x:x[0])
    mid = min((r for r in rows if closed[0] < r[0] < opened[0] and abs(r[1]-90) <= 20),
              key=lambda x:abs(x[1]-90))
    return [closed, mid, opened]


def clock_angle(xs, ys, n):
    # Shape-preserving cubic, restricted to the interior knots of the original timeline.
    i=bisect.bisect_right(xs,n)-1
    def slope(j):
        a,b=xs[j]-xs[j-1],xs[j+1]-xs[j]
        l,r=(ys[j]-ys[j-1])/a,(ys[j+1]-ys[j])/b
        return 3*(a+b)/((a+2*b)/l+(2*a+b)/r)
    h=xs[i+1]-xs[i]
    u=(n-xs[i])/h
    time=(1-u)**2*((1+2*u)*ys[i]+h*u*slope(i))+u**2*((3-2*u)*ys[i+1]+h*(u-1)*slope(i+1))
    f=min(1,max(0,(time-92)/64))
    return 180*f*f*(3-2*f)


def midframe(idx,film,rows,copy):
    # Read only the numeric timing arrays. Never import or run code from an archive.
    with zipfile.ZipFile(ROOT/'Folio-Grasp14.zip') as project:
        s=project.read('folio-grasp/scripts/grasp14/motion.py').decode('utf-8')
    def data(k):
        for stmt in ast.parse(s).body:
            if isinstance(stmt,ast.Assign) and getattr(stmt.targets[0],'id',None)==k:
                return ast.literal_eval(stmt.value)
        raise ValueError('timing data unavailable')
    xs,ys=data('timings')[idx],data('keyclock')
    known=[(n,a) for n,a,_ in rows if 5<a<175 and xs[1]<=n<xs[-2]]
    if len(known)<3 or any(abs(clock_angle(xs,ys,n)-a)>.02 for n,a in known):
        raise ValueError('keyframes disagree')
    frame=min(range(xs[2],xs[4]+1),key=lambda n:abs(clock_angle(xs,ys,n)-90))
    angle=round(clock_angle(xs,ys,frame),2)
    if abs(angle-90)>3:
        raise ValueError('no middle frame')
    with zipfile.ZipFile(ROOT/'BESDER-78-82-Review.zip') as movies:
        info=movies.getinfo('Films/'+film)
        key=hashlib.sha256(f'{film}-{info.CRC}-{info.file_size}-{frame}-1'.encode()).hexdigest()
        dest=DEST/(key+'.jpg')
        if not dest.exists() and copy:
            with tempfile.TemporaryDirectory(dir=DEST) as temp:
                source=Path(temp)/'clip.mp4'
                source.write_bytes(movies.read(info))
                image=subprocess.run(['ffmpeg','-v','error','-nostdin','-protocol_whitelist','file,pipe','-i',str(source),
                  '-vf',f'select=eq(n\\,{frame})','-frames:v','1','-an','-sn','-map_metadata','-1',
                  '-f','image2pipe','-c:v','mjpeg','-q:v','2','pipe:1'],timeout=25,check=True,capture_output=True).stdout
                if not image.startswith(b'\xff\xd8') or not image.endswith(b'\xff\xd9'):
                    raise ValueError('decode')
                with dest.open('xb') as f:
                    f.write(image)
        if not dest.is_file() or dest.is_symlink():
            raise ValueError('not ready')
    return {'n':frame,'angle':angle,'token':dest.name}


def scan(copy=False):
    groups = defaultdict(list)
    with (ROOT/'Storyboard-14-220.csv').open(encoding='utf-8-sig',newline='') as f:
        for r in csv.DictReader(f):
            scene = int(r['片号'])
            groups[scene].append((int(r['帧号']), float(r['书脊转角']), r['图片']))
    timing=json.loads((ROOT/'Timing.json').read_text(encoding='utf-8-sig'))
    contacts=json.loads((ROOT/'Contact-14.json').read_text(encoding='utf-8-sig'))['current']
    by_scene = {int(x['id']):i for i,x in enumerate(timing['items'])}
    by_index = {x['i']:x for x in contacts}
    result=[]
    if copy:
        DEST.mkdir(parents=True,exist_ok=True)
    for scene,rows in sorted(groups.items()):
        item={'scene':str(scene),'frames':[]}
        result.append(item)
        try:
            project=ROOT/'Blender'/('BR-'+str(scene)+'.blend')
            item['hasProject']=project.is_file()
            contact=by_index.get(by_scene.get(scene))
            if contact and len(contact['checks'])>max(r[0] for r in rows):
                item.update(contacts=contact['framesWithPenetration'],samples=len(contact['checks']))
            for j,(n, angle, name) in enumerate(select(rows)):
                if j==1:
                    idx=by_scene.get(scene)
                    try:
                        item['frames'].append(midframe(idx,timing['items'][idx]['file'],rows,copy))
                        continue
                    except (ValueError,KeyError,TypeError,OSError,zipfile.BadZipFile,subprocess.SubprocessError):
                        item['fallback']=True
                src=(ROOT/name).resolve()
                if src != (ROOT/'Frames'/str(scene)/f'{n:03}.jpg').resolve() or not src.is_relative_to((ROOT/'Frames').resolve()):
                    raise ValueError('path')
                raw=src.read_bytes()
                if not raw.startswith(b'\xff\xd8') or not raw.endswith(b'\xff\xd9'):
                    raise ValueError('JPEG')
                target=DEST/(hashlib.sha256(raw).hexdigest()+'.jpg')
                if copy and not target.exists():
                    with target.open('xb') as f:
                        f.write(raw)
                ok=target.is_file() and not target.is_symlink() and target.read_bytes()==raw
                item['frames'].append({'n':n,'angle':angle,'token':target.name if ok else None})
        except (OSError, KeyError, ValueError):
            item['error']=True
    return result


if __name__=='__main__':
    print(json.dumps(scan('--prepare' in sys.argv),ensure_ascii=True))
