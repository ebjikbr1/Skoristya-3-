#!/usr/bin/env python3
import argparse,json,re,shutil,subprocess
from pathlib import Path
PIN='1549138ef9255a4628d3178d7e81722d16cbcaac'
ROOT=Path(__file__).resolve().parents[1]
def need(s,old,new):
    if s.count(old)!=1: raise RuntimeError('Unexpected upstream source: '+old[:120])
    return s.replace(old,new,1)
def prepare(source,dest):
    commit=subprocess.check_output(['git','-C',str(source),'rev-parse','HEAD'],text=True).strip()
    if commit!=PIN: raise RuntimeError('Unexpected upstream revision '+commit)
    if subprocess.check_output(['git','-C',str(source),'status','--porcelain','--untracked-files=no'],text=True).strip(): raise RuntimeError('Modified source')
    required=['screen-awake.js','profile/app-v12.js','profile/poehali-source-v7-krem.html','profile/styles.css','profile/theme.css','profile/data/profile.json','profile/data/waypoints.json','profile/data/phone-map.json','profile/data/skorostya-map.json','profile/data/neutral-inserts.json','profile/data/obryvnye-mesta.json','crossings.json','running-times.json','winter-tests.json','brake-tests.json','version.json','consist.js','personal-storage.js','site-themes.js','view-route.js','station-sheets/sheets.js','station-sheets/sheets.css']
    for name in required:
        if not (source/name).is_file(): raise FileNotFoundError(name)
    for name in [n for n in required if n.endswith('.json')]: json.loads((source/name).read_text(encoding='utf-8-sig'))
    if dest.exists(): shutil.rmtree(dest)
    dest.mkdir(parents=True)
    def copy(rel):
        target=dest/rel;target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source/rel,target)
    for name in required: copy(name)
    for p in (source/'profile').iterdir():
        if p.is_file() and p.suffix in ('.js','.css') and not re.match(r'app(?:-v\d+)?\.js$',p.name): copy(p.relative_to(source))
    for p in (source/'profile/data').rglob('*.json'): copy(p.relative_to(source))
    for p in (source/'station-sheets').rglob('*'):
        if p.is_file() and p.suffix.lower() in ('.json','.js','.css','.svg','.png','.webp'): copy(p.relative_to(source))
    for p in (source/'profile/source-assets').rglob('*'):
        if p.is_file() and p.suffix.lower() in ('.wav','.svg','.png','.webp','.css','.html','.js'): copy(p.relative_to(source))
    imports=re.compile(r'''(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\.{1,2}/[^'"]+\.js)['"]''')
    scanned=set()
    while True:
        pending=[p for p in dest.rglob('*.js') if p not in scanned]
        if not pending: break
        for p in pending:
            scanned.add(p)
            for spec in imports.findall(p.read_text(encoding='utf-8-sig')):
                original=((source/p.relative_to(dest)).parent/spec).resolve()
                rel=original.relative_to(source.resolve())
                if original.is_file() and not (dest/rel).exists(): copy(rel)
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
