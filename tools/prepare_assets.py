#!/usr/bin/env python3
import argparse,hashlib,json,shutil
from pathlib import Path
PIN='1549138ef9255a4628d3178d7e81722d16cbcaac'
ROOT=Path(__file__).resolve().parents[1]
def need(s,old,new):
    if s.count(old)!=1: raise RuntimeError('Unexpected upstream source: '+old[:120])
    return s.replace(old,new,1)
def prepare(source,dest):
    commit=PIN
    manifest=json.loads((ROOT/'tools/upstream-hashes.json').read_text(encoding='utf-8'))
    if manifest['commit']!=PIN: raise RuntimeError('Unexpected manifest revision')
    if dest.exists(): shutil.rmtree(dest)
    dest.mkdir(parents=True)
    for rel,expected in manifest['files'].items():
        if rel=='profile/data/phone-map.json':
            parts=sorted((ROOT/'upstream-parts/phone-map').glob('*.part'))
            if [p.name for p in parts]!=[f'{i:03d}.part' for i in range(10)]: raise RuntimeError('Incomplete profile map')
            data=b''.join(p.read_bytes() for p in parts)
        else:
            data=(source/rel).read_bytes()
        actual=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
        if actual!=expected: raise RuntimeError('Upstream content mismatch: '+rel+' '+actual)
        if rel.endswith('.json'): json.loads(data)
        target=dest/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(data)
    print('Verified',len(manifest['files']),'original resources')
    original=(source/'screen-awake.js').read_text(encoding='utf-8')
    marker='/* MINI – same-origin display of the existing live profile, no second GPS watcher. */'
    if original.count(marker)!=1: raise RuntimeError('Mini source marker changed')
    (dest/'mini-original.js').write_text(original[original.index(marker):],encoding='utf-8')
    js=(source/'profile/app-v12.js').read_text(encoding='utf-8')
    js=need(js,'const embeddedBackground=window.parent!==window&&!!window.parent.__speedsProfileShell;','const embeddedBackground=window.parent!==window&&!!window.parent.__speedsProfileShell&&!window.parent.__railMiniNative;')
    js=need(js,'function applyConsist(record=consist.read()){\n  const c=consist.calc(record);','function applyConsist(record=consist.read()){\n  const c=consist.calc(record);\n  if(window.parent.__railMiniNative){const length=Number(window.parent.miniLength);if(Number.isFinite(length)&&length>0){const changed=state.tracker.trainLength!==length;state.tracker.trainLength=length;state.tracker.trainLengthUnit="m";return changed;}}')
    old='modal=null;save();drawTracker();return;\n  }\n\n  const data=Object.fromEntries(new FormData(form));'
    js=need(js,old,'modal=null;save();drawTracker();if(window.parent.__railMiniNative)startGPS(true);return;\n  }\n\n  const data=Object.fromEntries(new FormData(form));')
    js+='\nwindow.railMiniNativeLength=function(length){if(Number.isFinite(length)&&length>0){state.tracker.trainLength=length;state.tracker.trainLengthUnit="m";save();if(screen==="tracker")drawTracker();}};\n'
    js+='\nsetInterval(()=>{const wrap=document.querySelector(".tracker-wrap");if(!wrap)return;let badge=document.getElementById("mini-fix-state");if(!badge){badge=document.createElement("div");badge.id="mini-fix-state";badge.style.cssText="position:absolute;left:50%;bottom:20%;transform:translateX(-50%);background:#39251a;color:white;padding:3px 7px;font:700 11px Arial;pointer-events:none;z-index:8;border-radius:3px";wrap.append(badge)}const s=window.railMiniSnapshot();badge.hidden=s.gps==="fixed";wrap.classList.toggle("mini-stale",s.gps!=="fixed");badge.textContent="Нет достоверного GPS — карта справочная";},500);\n'
    (dest/'profile/app-v12.js').write_text(js,encoding='utf-8')
    html=(source/'profile/poehali-source-v7-krem.html').read_text(encoding='utf-8')
    html=need(html,'<script type="module" src="app-v12.js?v=12"></script>','<script src="native-gps.js"></script><script type="module" src="app-v12.js?v=12"></script>')
    html=need(html,'<script src="bridge-v5.js"></script><script id="railAwakeScript" src="../screen-awake.js"></script>','')
    html=need(html,'</head>','<link rel="stylesheet" href="mini-profile.css"></head>')
    (dest/'profile/mini-profile.html').write_text(html,encoding='utf-8')
    for p in (ROOT/'tools/templates').iterdir(): shutil.copy2(p,dest/'profile'/p.name)
    (dest/'mini-source.json').write_text(json.dumps({'commit':commit,'version':json.loads((source/'version.json').read_text())['version']},ensure_ascii=False),encoding='utf-8')
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('source',type=Path);args=parser.parse_args();prepare(args.source.resolve(),ROOT/'app/src/main/assets/upstream')
