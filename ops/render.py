"""Compile C++ and pipe RGB frames directly to FFmpeg, without intermediate frame files."""
from pathlib import Path
import subprocess as sp
import shutil, time, sys
base=Path(__file__).resolve().parent
out=base.parent/'build'/'orbit'
out.mkdir(exist_ok=True, parents=True)
zig=shutil.which('zig') or Path.home()/'.codex/tools/zig-cc/ziglang/zig.exe'
name='dusk' if '--dusk' in sys.argv else 'orbit'
exe=out/(name+'.exe')
sp.run([zig,'c++','-std=c++17','-O3','-ffast-math',base/(name+'.cpp'),'-o',exe],check=True,cwd=out)
for count in ([180] if name=='dusk' else [30,240]):
    started=time.perf_counter()
    with sp.Popen([exe,str(count)],stdout=sp.PIPE) as child:
        args=['-f','null','-'] if count==30 else ['-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',out/(name.title()+'.mp4')]
        sp.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-video_size','1280x720','-r','30','-i','pipe:0',*args],stdin=child.stdout,check=True)
        if child.wait():sys.exit('render failed')
    print(count,round(time.perf_counter()-started,2),'seconds',flush=True)

