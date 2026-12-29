"""Select existing keyframes by measured spine angle, without editing the projects."""
import csv
import hashlib
import json
import os
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]/'AI_Video_Workflow'/'out'/'case-studio-1213'/'release-v14'
DEST = Path.home()/'Documents'/'TK-P1'/'previews'


def select(rows):
    # Select in sequence, just before opening, without mixing in the subsequent reverse fold.
    opened = min((r for r in rows if abs(r[1]-180) <= 4), key=lambda x:(abs(x[1]-180), x[0]))
    closed = max((r for r in rows if r[0] < opened[0] and abs(r[1]) <= 1), key=lambda x:x[0])
    mid = min((r for r in rows if closed[0] < r[0] < opened[0] and abs(r[1]-90) <= 15),
              key=lambda x:abs(x[1]-90))
    return [closed, mid, opened]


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
            for n, angle, name in select(rows):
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
