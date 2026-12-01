/* Screen Wake Lock + local Canvas video fallback. */
(()=>{
'use strict';
if(document.getElementById('film')&&document.getElementById('screen'))return;
if(window.top!==window||window.RailScreenAwake)return;
const KEY='speeds2-screen-awake-v1',CONSENT='speeds2-screen-awake-manual-v1';
let enabled=false;
try{
 enabled=localStorage.getItem(CONSENT)==='1'&&localStorage.getItem(KEY)==='1';
 localStorage.setItem(KEY,enabled?'1':'0');
}catch{}
const opera=/\b(?:OPR\/|Opera\b)/i.test(navigator.userAgent);
let lock=null,video=null,canvas=null,stream=null,drawTimer=null,pending=false,suspended=false,attemptAt=0,error='',generation=0;
let gearButton;const bound=new WeakSet();
const active=()=>enabled&&!document.hidden&&!suspended;
const nativeActive=()=>!!lock&&!lock.released;
const videoActive=()=>!!video&&!video.paused&&!!stream&&stream.getVideoTracks().some(t=>t.readyState==='live');
function status(){
 if(!enabled)return 'Удержание выключено. Нажмите лампочку для включения.';
 if(nativeActive())return 'Активно (Wake Lock API); ОС может отменить удержание';
 if(videoActive())return 'Активно (Video Stream, офлайн); зависит от браузера и ОС';
 if(document.hidden||suspended)return 'Удержание приостановлено';
 return 'Удержание не подтверждено'+(error?' ('+error+')':'')+'. Нажмите лампочку или проверьте энергосбережение.';
}
function stopNative(){const old=lock;lock=null;if(old&&!old.released)old.release().catch(()=>{});}
function stopVideo(){
 if(drawTimer!==null){clearInterval(drawTimer);drawTimer=null;}
 if(video){video.pause();video.srcObject=null;}
 if(stream){for(const t of stream.getTracks())t.stop();stream=null;}
}
function stop(){generation++;stopNative();stopVideo();}
async function startNative(token){
 if(!navigator.wakeLock||!window.isSecureContext)return false;
 try{
  const next=await navigator.wakeLock.request('screen');
  if(token!==generation||!active()){await next.release().catch(()=>{});return false;}
  lock=next;
  next.addEventListener('release',()=>{if(lock!==next)return;lock=null;updateStatus();if(active())setTimeout(()=>resume(true),1000);});
  return !next.released;
 }catch(e){error=e?.name||'Wake Lock';return false;}
}
async function startVideo(token){
 try{
  if(!canvas){
   canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;canvas.style.display='none';
   video=document.createElement('video');video.muted=true;video.defaultMuted=true;video.playsInline=true;
   video.setAttribute('muted','');video.setAttribute('playsinline','');video.setAttribute('aria-hidden','true');
   video.style.cssText='position:fixed;bottom:0;right:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:102';
   document.body.append(canvas,video);
  }
  if(typeof canvas.captureStream!=='function')throw Error('captureStream недоступен');
  stopVideo();
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas недоступен');
  let tick=0;const draw=()=>{ctx.fillStyle=tick++%2?'#111':'#000';ctx.fillRect(0,0,2,2);};
  draw();stream=canvas.captureStream(1);video.srcObject=stream;drawTimer=setInterval(draw,1000);
  await video.play();
  if(token!==generation||!active()){stopVideo();return false;}
  return videoActive();
 }catch(e){error=e?.name||'Video Stream';stopVideo();return false;}
}
async function resume(force=false){
 if(!active()){if(lock||stream)stop();updateStatus();return;}
 if(pending||nativeActive()||videoActive())return;
 if(!force&&Date.now()-attemptAt<5000)return;
 attemptAt=Date.now();pending=true;error='';const token=generation;
 try{
  const first=opera?startVideo:startNative,second=opera?startNative:startVideo;
  if(!await first(token)&&token===generation&&active())await second(token);
 }finally{pending=false;updateStatus();}
}
function set(value){
 enabled=!!value;
 try{localStorage.setItem(CONSENT,'1');localStorage.setItem(KEY,enabled?'1':'0');}catch{}
 if(!enabled)stop();
 position();updateStatus();
 if(enabled)resume(true);
}
window.RailScreenAwake={enabled:()=>enabled,set,status};
function activeDoc(){
 const shell=document.getElementById('shell');
 const frame=shell?.classList.contains('profile-view')?document.getElementById('profileFrame'):shell?.classList.contains('speeds-view')?document.getElementById('speedsFrame'):null;
 try{if(frame?.contentDocument?.body)return frame.contentDocument;}catch{}
 return document;
}
function bind(doc){
 if(bound.has(doc))return;bound.add(doc);
 doc.addEventListener('change',e=>{if(e.target.matches?.('[data-screen-awake-toggle]'))set(e.target.checked);});
 const gesture=e=>{if(e.isTrusted&&enabled&&!e.target.closest?.('[data-rail-awake-button],[data-screen-awake-toggle]'))resume(true);};
 doc.addEventListener('click',gesture,{passive:true,capture:true});
 const observer=new MutationObserver(()=>{
  if(doc!==activeDoc()&&doc!==document)return;
  const bar=doc.querySelector('.tracker-bottom');
  if(bar&&!bar.querySelector('[data-rail-awake-button]')){position();updateStatus();}
  else if(doc.querySelector('[data-screen-awake-status]'))updateStatus();
 });
 observer.observe(doc.body,{childList:true,subtree:true});
}
function bulb(doc){
 const bar=doc.querySelector('.tracker-bottom'),gear=bar?.querySelector('[data-action="tracker-settings"]');
 if(!gear)return null;
 let b=bar.querySelector('[data-rail-awake-button]');
 if(!b){
  b=doc.createElement('button');b.type='button';b.setAttribute('data-rail-awake-button','');
  b.style.cssText='flex:0 0 auto;min-width:24px;width:clamp(24px,4vw,36px);height:32px;padding:0;line-height:0;display:inline-flex;align-items:center;justify-content:center';
  b.innerHTML='<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6m-5 3h4M8 15c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7l-1 1H9z"/><path d="M12 0v1M2 3l2 2m18-2-2 2"/></svg>';
  b.addEventListener('click',e=>{e.stopPropagation();set(!(enabled&&(nativeActive()||videoActive()||pending)));});
  gear.before(b);
 }
 return b;
}
function updateStatus(){
 const doc=activeDoc(),state=!enabled?'off':nativeActive()?'lock':videoActive()?'video':'failed',label=status();
 for(const d of new Set([document,doc])){
  bind(d);
  for(const el of d.querySelectorAll('[data-screen-awake-toggle]'))el.checked=enabled;
  for(const el of d.querySelectorAll('[data-screen-awake-status]'))if(el.textContent!==label)el.textContent=label;
  const b=bulb(d);if(b){b.style.color=state==='off'?'#909090':state==='failed'?'#ef4444':'#facc15';b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(state==='lock'||state==='video'));}
 }
 if(gearButton){gearButton.title=label;gearButton.style.color=state==='off'?'#909090':state==='failed'?'#ef4444':'#facc15';gearButton.setAttribute('aria-pressed',String(state==='lock'||state==='video'));gearButton.setAttribute('aria-label',gearButton.title);gearButton.dataset.awakeState=state;}
}
function position(){
 if(!gearButton)return;
 const doc=activeDoc();bind(doc);
 const gear=doc.querySelector('.tracker-bottom [data-action="tracker-settings"]');
 gearButton.hidden=!!(gear&&gear.getBoundingClientRect().width>0);
}
function init(){
 if(gearButton)return;
 const css=document.createElement('style');css.textContent='#railAwakeGear{position:fixed;z-index:101;top:calc(8px + env(safe-area-inset-top));right:54px;width:34px;height:34px;padding:0;border:1px solid #ffffff77;border-radius:8px;background:#23465d;color:white;font-size:22px;cursor:pointer}#railAwakeGear[data-awake-state=lock]{outline:1px solid #facc15}#railAwakeGear[data-awake-state=video]{outline:1px solid #facc15}#railAwakeGear[data-awake-state=failed]{outline:1px solid #ef4444}#railAwakeGear[hidden]{display:none!important}@media print{#railAwakeGear{display:none!important}}';document.head.append(css);
 gearButton=document.createElement('button');gearButton.type='button';gearButton.id='railAwakeGear';gearButton.innerHTML='<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6m-5 3h4M8 15c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7l-1 1H9z"/><path d="M12 0v1M2 3l2 2m18-2-2 2"/></svg>';gearButton.hidden=true;
 gearButton.onclick=()=>set(!enabled||(!nativeActive()&&!videoActive()&&!pending));
 document.body.append(gearButton);bind(document);
 position();updateStatus();resume(true);
 setInterval(()=>{position();resume();updateStatus();},5000);
 for(const f of document.querySelectorAll('iframe'))f.addEventListener('load',()=>{position();updateStatus();resume(true);});
 addEventListener('focus',()=>{position();resume(true);});
 addEventListener('orientationchange',()=>{position();updateStatus();resume(true);});
 addEventListener('resize',position,{passive:true});
 addEventListener('storage',e=>{if(e.key===KEY){enabled=e.newValue==='1';if(!enabled)stop();position();updateStatus();resume(true);}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();position();updateStatus();resume(true);});
 document.addEventListener('freeze',()=>{suspended=true;stop();updateStatus();});
 document.addEventListener('resume',()=>{suspended=false;position();resume(true);});
 addEventListener('pagehide',()=>{suspended=true;stop();});
 addEventListener('pageshow',()=>{suspended=false;position();resume(true);});
}
if(document.body)init();else document.addEventListener('DOMContentLoaded',init,{once:true});
})();


/* MINI – same-origin display of the existing live profile, no second GPS watcher. */
(()=>{
'use strict';
if(document.getElementById('film')&&document.getElementById('screen'))return;
if(window.top!==window||window.__railMiniReady)return;window.__railMiniReady=true;
const kinds={signal:'Светофор',neutral:'Вставка',crossing:'Переезд',break:'Обрывное место'};
const key='speeds2-mini-objects-v1',openKey='speeds2-mini-open-v1';
let filters=Object.keys(kinds),opened=false,filterOpen=false;
try{const v=JSON.parse(localStorage.getItem(key));if(Array.isArray(v))filters=v.filter(k=>Object.hasOwn(kinds,k));opened=sessionStorage.getItem(openKey)==='1';}catch{}
const icons={
gps:'<svg viewBox="0 0 24 24"><path d="m3 3 5 2 3 3-3 3-3-3-2-5Zm18 18-5-2-3-3 3-3 3 3 2 5ZM9 15l6-6 2 2-6 6zM4 14a6 6 0 0 1 6 6M3 18a3 3 0 0 1 3 3"/></svg>',
train:'<svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M6 3h12l2 5v10H4V8z"/><path fill="#081725" stroke="none" d="M7 7h10v5H7z"/><path d="M6 18l-3 4m15-4 3 4M6 20h12"/><circle cx="7" cy="15" r="1" fill="white"/><circle cx="17" cy="15" r="1" fill="white"/></svg>',
signal:'<svg viewBox="0 0 24 24"><rect x="7" y="1" width="10" height="20" rx="4"/><circle cx="12" cy="5" r="2"/><circle cx="12" cy="11" r="2"/><circle cx="12" cy="17" r="2"/><path d="M12 21v2"/></svg>',
neutral:'<svg viewBox="0 0 24 24"><path d="M1 7h22M1 17h22M5 4v16m14-16v16"/><rect x="8" y="5" width="8" height="14" fill="#081725"/></svg>',
crossing:'<svg viewBox="0 0 24 24"><path d="M3 5l18 14M21 5 3 19" stroke="#f66" stroke-width="4"/><path d="M3 5l18 14M21 5 3 19" stroke="white"/></svg>',
break:'<svg viewBox="0 0 24 24"><path d="M1 6h9m4 0h9M1 18h9m4 0h9M14 1 8 13h5l-3 10 8-14h-5z"/></svg>',
timer:'<svg viewBox="0 0 24 24"><circle cx="12" cy="14" r="8"/><path d="M12 6V2m-3 0h6m5 5 2-2m-10 5v5l3 2"/></svg>'
};
const style=document.createElement('style');style.textContent=`
#rail-mini-toggle{position:fixed;z-index:1002;top:calc(8px + env(safe-area-inset-top));right:100px;width:44px;height:34px;padding:0;border:1px solid #81c8ee;border-radius:8px;background:#153b55;color:#fff;font:800 11px Arial;cursor:pointer}
#rail-mini-toggle[aria-expanded=true]{color:#84f3ff;border-color:#32cfff}
#rail-mini-panel{position:fixed;z-index:1001;top:calc(50px + env(safe-area-inset-top));right:8px;width:min(680px,calc(100vw - 16px));box-sizing:border-box;display:grid;gap:4px;padding:5px;border:1px solid #5ac5ff;border-radius:12px;background:linear-gradient(155deg,#152e42,#07131e 65%);color:#f1f7fc;box-shadow:0 5px 22px #0009,inset 0 0 8px #226e9b66;font-family:Arial,sans-serif;container-type:inline-size;text-align:center;line-height:1.15}
#rail-mini-toggle[hidden],#rail-mini-panel[hidden],#rail-mini-panel [hidden]{display:none!important}
#rail-mini-panel *{box-sizing:border-box}
#rail-mini-panel .mr{display:flex;gap:4px;align-items:center;min-width:0}
#rail-mini-panel .mc,#rail-mini-panel button{border:1px solid #47799b;border-radius:7px;background:linear-gradient(#18394f,#081725);color:inherit;min-width:0;padding:4px;display:flex;align-items:center;justify-content:center;gap:3px;font:700 clamp(10px,3.4cqw,21px)/1.1 Arial;white-space:nowrap}
#rail-mini-panel button{cursor:pointer}
#rail-mini-panel svg{width:1.3em;height:1.3em;flex:none;stroke:currentColor;stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round;fill:none}
#rail-mini-panel .dist{flex:1;align-self:stretch;font-size:clamp(12px,4.2cqw,27px)}
#rail-mini-panel .speed{display:grid;place-items:center;border:clamp(3px,1.1cqw,7px) solid #e52635;border-radius:50%;background:#fff;color:#111;width:clamp(38px,13cqw,82px);aspect-ratio:1;font:900 clamp(21px,7cqw,48px)/1 Arial;flex:none}
#rail-mini-panel .next{width:clamp(30px,10cqw,65px);font-size:clamp(17px,5.5cqw,38px);border-width:clamp(2px,.7cqw,5px)}
#rail-mini-panel .next[data-change=down]{background:#ffda30}#rail-mini-panel .next[data-change=up]{background:#74e886}
#rail-mini-panel .arrow{font-size:clamp(16px,5cqw,32px);color:#99a8b2}#rail-mini-panel .arrow[data-change=down]{color:#ffda30}#rail-mini-panel .arrow[data-change=up]{color:#74e886}
#rail-mini-panel .gps{padding:2px;flex:none}#rail-mini-panel .gps svg{width:14px;height:14px}
#rail-mini-panel .pin{align-self:stretch;font-size:clamp(18px,6cqw,32px)}#rail-mini-panel .pin[aria-pressed=true]{border-color:#ff4444}
#rail-mini-panel .coord{color:#75eb80;flex:none;font-size:clamp(10px,3.3cqw,20px)}
#rail-mini-panel .stations{flex:1;min-width:0;font-size:clamp(10px,3.2cqw,20px);white-space:normal;overflow-wrap:anywhere}
#rail-mini-panel .stations span{flex:1;min-width:0}
#rail-mini-panel .gps{color:#8997a2}#rail-mini-panel .gps[data-gps=fixed]{color:#70ef79}#rail-mini-panel .gps[data-gps=outside],#rail-mini-panel .gps[data-gps=searching]{color:#ffcf47}#rail-mini-panel .gps[data-gps=error]{color:#ff6670}
#rail-mini-panel .category svg{color:var(--train-color,#a7b8ca)}#rail-mini-panel .object-distance{color:#78ed84;flex:1}
#rail-mini-panel .object{flex:1.5;overflow:hidden}#rail-mini-panel .object span{overflow:hidden;text-overflow:ellipsis}
#rail-mini-panel .mark{color:#ffda30;font-size:clamp(10px,3cqw,17px);padding:5px;white-space:normal}
#rail-mini-panel .filter{display:grid;grid-template-columns:1fr 1fr;gap:5px;text-align:left;border-top:1px solid #47799b;padding:5px}
#rail-mini-panel .filter label{display:flex;align-items:center;gap:4px;font-size:clamp(11px,3cqw,16px);cursor:pointer}
#rail-mini-panel .filter input{accent-color:#2fb6e8;margin:0}
#rail-mini-panel .note{font-size:11px;color:#ffc660;padding:3px}
#rail-mini-panel[data-cream=true]{border-color:#c5a87b;box-shadow:0 4px 16px #72552c66}
#rail-mini-panel button:disabled{opacity:.5;cursor:default}
@media(max-width:390px){#rail-mini-toggle{right:8px;top:calc(48px + env(safe-area-inset-top))}#rail-mini-panel{top:calc(88px + env(safe-area-inset-top))}}
/* Stack the floating panels below the existing top controls. */
html.rail-mini-stack #rail-mini-panel{top:var(--rail-mini-top,calc(52px + env(safe-area-inset-top)))}
html.rail-mini-stack #stopwatchToggle[aria-expanded="true"]{top:calc(8px + env(safe-area-inset-top));right:8px}
html.rail-mini-stack #stopwatchPanel{top:var(--rail-stopwatch-top,calc(52px + env(safe-area-inset-top)));max-width:calc(100vw - 16px)}
@media print{#rail-mini-toggle,#rail-mini-panel{display:none!important}}
`;document.head.append(style);
function init(){
 const toggle=document.createElement('button');toggle.id='rail-mini-toggle';toggle.type='button';toggle.textContent='MINI';toggle.title='Мини-панель профиля';toggle.setAttribute('aria-controls','rail-mini-panel');
 const panel=document.createElement('section');panel.id='rail-mini-panel';panel.setAttribute('aria-label','Справочное дублирование данных профиля');
 panel.innerHTML='<div class="mr"><div class="mc dist" data-v="distance">—</div><div class="speed" data-v="current" title="Текущая установленная скорость">—</div><span class="arrow" data-v="arrow">→</span><div class="speed next" data-v="next" title="Следующая скорость, справочно">—</div><button type="button" class="pin" aria-label="Создать или снять отметку длины состава">📌</button></div><div class="mr"><div class="mc coord" data-v="coord">—</div><div class="mc stations"><span data-v="from">—</span><b>→</b><span data-v="to">—</span></div></div><div class="mr"><div class="mc gps" title="Состояние GPS">'+icons.gps+'</div><div class="mc category">'+icons.train+'<span data-v="category">—</span></div><div class="mc" data-v="way">—</div><div class="mc" data-v="direction">—</div><div class="mc object-distance" data-v="objectDistance">—</div><button type="button" class="object" aria-label="Выбрать отображаемые объекты" aria-expanded="false"><span data-v="objectIcon">'+icons.signal+'</span><span data-v="objectName">—</span></button></div><div class="mc mark" hidden><span data-v="mark">—</span></div><div class="filter" hidden></div><div class="note" hidden></div>';
 document.body.append(toggle,panel);
 const el=n=>panel.querySelector('[data-v="'+n+'"]'),set=(n,v)=>{const x=el(n);v=String(v??'—');if(x.textContent!==v)x.textContent=v;};
 const gps=panel.querySelector('.gps'),category=panel.querySelector('.category'),pin=panel.querySelector('.pin'),obj=panel.querySelector('.object'),mark=panel.querySelector('.mark'),note=panel.querySelector('.note'),filter=panel.querySelector('.filter');
 function provider(){try{if(typeof window.railMiniSnapshot==='function')return window;const f=document.getElementById('profileFrame');if(typeof f?.contentWindow?.railMiniSnapshot==='function')return f.contentWindow;}catch{}return null;}
 function fmt(d){return Number.isFinite(d)&&d>=0?(d<1000?Math.round(d)+' м':(d/1000).toFixed(1)+' км'):'—';}
 function onProfile(){return !!document.getElementById('shell')?.classList.contains('profile-view')||/^\/profile\/poehali-source-v7(?:-krem)?\.html$/.test(location.pathname);}
 function layoutPanels(){
  const root=document.documentElement,active=!onProfile();
  root.classList.toggle('rail-mini-stack',active);
  if(!active)return;
  const controls=[toggle,document.getElementById('railAwakeGear'),document.getElementById('stopwatchToggle')];
  const bottoms=controls.filter(el=>el&&!el.hidden&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden').map(el=>el.getBoundingClientRect().bottom);
  const top=Math.ceil(Math.max(0,...bottoms))+6;
  root.style.setProperty('--rail-mini-top',top+'px');
  root.style.setProperty('--rail-stopwatch-top',(panel.hidden?top:Math.ceil(panel.getBoundingClientRect().bottom)+6)+'px');
 }
 let layoutFrame=0;
 function queueLayout(){if(layoutFrame)return;layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;layoutPanels()});}
 function show(v){v=!!v&&!onProfile();opened=v;panel.hidden=!v;toggle.hidden=onProfile();toggle.setAttribute('aria-expanded',String(v));try{sessionStorage.setItem(openKey,v?'1':'0')}catch{}if(v){window.railMiniEnableBackground?.();refresh();}layoutPanels();queueLayout();}
 window.railMiniCollapse=()=>show(false);
 function openInShell(){const details=[...document.querySelectorAll('details')];const nested=[...document.querySelectorAll('[id]')].filter(el=>el.scrollTop>0&&el.scrollHeight>el.clientHeight).map(el=>({id:el.id,top:el.scrollTop,left:el.scrollLeft}));try{sessionStorage.setItem(openKey,'1');sessionStorage.setItem('speeds2-profile-return',JSON.stringify({mini:true,url:location.pathname+location.search+location.hash,x:scrollX,y:scrollY,open:details.flatMap((item,i)=>item.open?[i]:[]),count:details.length,query:document.getElementById('q')?.value??null,nested}));}catch{}const cream=true;location.href='/profile-shell-v12'+(cream?'-krem':'')+'.html#speeds';}
 for(const [k,label] of Object.entries(kinds)){const row=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=filters.includes(k);check.onchange=()=>{filters=Object.keys(kinds).filter(x=>x===k?check.checked:filters.includes(x));try{localStorage.setItem(key,JSON.stringify(filters))}catch{}refresh()};row.append(check);const symbol=document.createElement('span');symbol.innerHTML=icons[k];row.append(symbol,document.createTextNode(label));filter.append(row);}
 toggle.onclick=()=>{if(!window.__speedsProfileShell&&!onProfile()){openInShell();return;}show(!opened);};obj.onclick=()=>{filterOpen=!filterOpen;filter.hidden=!filterOpen;obj.setAttribute('aria-expanded',String(filterOpen));};
 pin.onclick=()=>{const p=provider();if(!p)return;try{p.railMiniTogglePin();refresh()}catch{refresh()}};

 const categoryMap={passenger:['П','#ff515b'],freight:['Г','#49e76e'],empty:['ПОР','#459aff'],'18-100':['18','#c77bff']};
 let lastKind='signal';
 function refresh(){
  if(onProfile()){if(opened)show(false);else toggle.hidden=true;return;}toggle.hidden=false;
  if(!opened)return;
  const p=provider();let s=null;try{s=p?.railMiniSnapshot()||null}catch{}
  const valid=s?.gps==='fixed';
  set('distance',fmt(valid?s.distance:null));set('current',valid?s.current:null);set('next',valid?s.next:null);
  const change=valid&&Number.isFinite(s.current)&&Number.isFinite(s.next)?s.next<s.current?'down':s.next>s.current?'up':'none':'none';
  set('arrow',change==='down'?'↘':change==='up'?'↗':'→');el('arrow').dataset.change=change;el('next').dataset.change=change;
  set('coord',valid?s.coordinate:null);set('from',valid?s.from:null);set('to',valid?s.to:null);
  gps.dataset.gps=s?.gps||'off';gps.title=valid?'GPS: актуальные координаты':'GPS: нет точных актуальных данных';
  const cat=categoryMap[s?.category]||['—','#a7b8ca'];set('category',cat[0]);category.style.setProperty('--train-color',cat[1]);set('way',s?.way?'П'+s.way:null);set('direction',s? s.even?'ЧЁТ':'НЕЧЁТ':null);
  const target=valid?filters.map(k=>s.objects?.[k]).filter(Boolean).sort((a,b)=>a.distance-b.distance)[0]:null;
  set('objectDistance',fmt(target?.distance));set('objectName',target?.name);const kind=target?.kind||'signal';if(kind!==lastKind){el('objectIcon').innerHTML=icons[kind];lastKind=kind;}obj.title=target?kinds[kind]+' · '+target.name:'Выбор объектов';

  pin.disabled=!valid;pin.setAttribute('aria-pressed',String(!!s?.pin));mark.hidden=!s?.pin;set('mark',s?.pin?'📌 '+fmt(s.pin.remaining)+'  ·  '+s.pin.from+' — '+s.pin.to:null);
  note.hidden=valid;note.textContent=!p?'Запуск фонового профиля…':'Нет актуального GPS. Значения приостановлены.';
  try{panel.dataset.cream='true'}catch{}
 }
 if(window.__speedsProfileShell||onProfile())show(opened);else show(false);
 if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(queueLayout);observer.observe(panel);observer.observe(toggle);}
 const controlsObserver=new MutationObserver(queueLayout);
 function observeControls(){for(const id of ['railAwakeGear','stopwatchToggle']){const el=document.getElementById(id);if(el)controlsObserver.observe(el,{attributes:true,attributeFilter:['hidden','aria-expanded']});}}
 observeControls();
 new MutationObserver(()=>{observeControls();queueLayout();}).observe(document.body,{childList:true});
 const shell=document.getElementById('shell');if(shell)new MutationObserver(queueLayout).observe(shell,{attributes:true,attributeFilter:['class']});
 addEventListener('resize',queueLayout,{passive:true});addEventListener('orientationchange',queueLayout);addEventListener('pageshow',queueLayout);queueLayout();
 setInterval(refresh,1000);addEventListener('pageshow',refresh);
}
if(document.body)init();else document.addEventListener('DOMContentLoaded',init,{once:true});
})();
