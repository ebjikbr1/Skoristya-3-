/* Shared local consist settings. Lengths along coupler axes, in metres.
   References: ВЛ80Р/Т https://poezdvl.com/vl80r/vl80r_4.html https://poezdvl.com/vl80t/vl80t_03.html
   ВЛ80С: Николаев, Сесявин, 2006 https://djvu.online/file/pqNFfrSxFsGWi
   ВЛ85: РЭ 1992 https://djvu.online/file/asS41Fd1D9MkT
   ВЛ65, ЭП1 https://ru.wikipedia.org/wiki/ЭП1
   ЭС5К: РЭ https://rcit.su/techinfoV51.html and https://ru.wikipedia.org/wiki/Э5К
   2/3ТЭ10М https://dieselloc.ru/2te10m_3te10m/2_3te10m_2.html
   2ТЭ10У https://scbist.com/wiki-lokomotivy/22004-2te10u.html
   2ТЭ116, М62 https://djvu.online/file/xLXzYl8hZXgcQ
   2ТЭ25КМ https://rcit.su/techinfoS7.html ; 3ТЭ28 https://tmholding.ru/products/gruzovye/magistralnyy-teplovoz-3te28/ (max)
   ТЭМ18Д https://tmholding.ru/media/events/4557.html ; ТЭМ18ДМ https://rcit.su/techinfoX62.html (16970 mm for special coupling arrangement)
   ТЭМ2 https://www.btdmt.ru/katalog/tam2.php ; ТЭМ2У РК ЦАРВ.128.00.00.000 ; ТЭМ7 https://lococom.ru/tem7/
   ТЭМ14 https://sinaratm.ru/products/manyevrennye/tem14/ ; ТЭМ18, ТЭМ7А ПТР РЖД 2016.
   Unverified variants are null, never inferred. */
(()=>{
 const KEY='speeds2-consist-v1';
 const rows=[];
 const add=(name,m,sections=0)=>rows.push({id:name+(sections?' — '+sections+' секц.':''),name,sections,metres:m});
 for(const name of ['ВЛ80Р','ВЛ80С','ВЛ80Т']) for(const n of [2,3])add(name,16.42*n,n);
 for(const name of ['ВЛ80СК','ВЛ80СМ','ВЛ80ТК'])for(const n of [2,3])add(name,null,n);
 for(const [name,m] of Object.entries({'ВЛ60':20.8,'ВЛ85':45,'ВЛ65':22.5,'ЭП1':22.532,'ЭП1П':22.532,'ЭП1М':22.532,'Э5К':19.302,'2ЭС5К':35.004,'3ЭС5К':52.506,'4ЭС5К':70.008,'2ТЭ10М':33.938,'2ТЭ10У':33.938,'3ТЭ10М':50.907,'3ТЭ10У':50.907,'4ТЭ10С':67.876,'2ТЭ10Л':33.938,'2ТЭ116':36.3,'2ТЭ116У':36.34,'2ТЭ25КМ':40,'3ТЭ28':60,'М62':17.4,'2М62':34.8,'М62У':17.4,'3М62У':52.2,'ТЭМ2':16.97,'ТЭМ2А':16.97,'ТЭМ2У':16.91,'ТЭМ2УМ':16.9,'ТЭМ7':21.5,'ТЭМ7А':21.5,'ТЭМ14':21.5,'ТЭМ18':16.9,'ТЭМ18Д':16.9,'ТЭМ18ДМ':16.97,'ТЭП70':21.7,'ТЭП60':19.25,'ЧМЭ3':17.22}))add(name,m);
 const normal=v=>String(v??'').toUpperCase().replace(/[ABCEHKMOPTX]/g,c=>({'A':'А','B':'В','C':'С','E':'Е','H':'Н','K':'К','M':'М','O':'О','P':'Р','T':'Т','X':'Х'}[c])).replace(/[–—]/g,'-').trim();
 const get=id=>rows.find(r=>r.id===id)||null;
 function resolve(text,previous=''){
   const raw=normal(text);
   const base=[...new Set(rows.map(r=>r.name))].sort((a,b)=>b.length-a.length).find(n=>raw===n||raw.startsWith(n+' ')||raw.startsWith(n+'-')||raw.startsWith(n+'№')||raw.startsWith(n)&&/^\d+$/.test(raw.slice(n.length)));
   if(!base)return '';
   let found=rows.filter(r=>r.name===base);
   const section=raw.match(/([23])\s*СЕКЦ/);
   if(section)found=found.filter(r=>r.sections===Number(section[1]));
   if(found.length===1)return found[0].id;
   return found.some(r=>r.id===previous)?previous:'';
 }
 function read(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null}}
 const parse=v=>{const s=String(v??'').trim().replace(',','.');return /^\d+(?:\.\d+)?$/.test(s)?Number(s):null};
 function calc(record){
   const row=get(record?.series),n=parse(record?.conditional),manual=parse(record?.manualLoco);
   const loco=row?.metres??(row&&manual>0?manual:null);
   if(n===null||!Number.isFinite(n)||n<0||n>1000||loco===null||loco===undefined)return {loco,exact:null,metres:null};
   const exact=Math.round((n*14+loco)*1000)/1000;
   return {loco,exact,metres:Math.ceil(exact)};
 }
 function write(patch){
   const old=read()||{series:'',conditional:'',locoText:'',manualLoco:''};
   const next={...old,...patch};
   if(next.series!==old.series&&!Object.hasOwn(patch,'manualLoco'))next.manualLoco='';
   try{localStorage.setItem(KEY,JSON.stringify(next));globalThis.RailTripData?.capture('consist',{...next,lengths:calc(next)})}catch{}
   return next;
 }
 const label=record=>{const c=calc(record);return c.metres===null?'— (укажите серию, секционность и условную длину)':c.exact.toLocaleString('ru-RU',{maximumFractionDigits:3})+' м · в профиль '+c.metres+' м'};
 const options=selected=>'<option value="">Выберите серию / секционность</option>'+rows.map(r=>'<option value="'+r.id+'"'+(r.id===selected?' selected':'')+'>'+r.id+(r.metres===null?' (длина не проверена)':'')+'</option>').join('');
 function tests(){
   const c=calc({series:'ВЛ80Р — 3 секц.',conditional:'70'});
   if(c.exact!==1029.26||c.metres!==1030||resolve('ВЛ80Р 320 — 3 секц.')!=='ВЛ80Р — 3 секц.'||resolve('ВЛ80Р 320')!==''||resolve('2эс5к-123')!=='2ЭС5К'||calc({series:'ВЛ80СК — 3 секц.',conditional:'70'}).metres!==null||calc({series:'3ЭС5К',conditional:''}).metres!==null||calc({series:'3ЭС5К',conditional:'0'}).metres!==53)throw Error('consist test failed');
   return true;
 }
 
 // Common autocomplete on editable series fields, including slash-separated locomotives.
 const seriesList=[...new Set(rows.map(r=>r.id))];
 function canonicalSeries(v){const x=String(v??'').trim();if(!x||x==='—')return x;const n=normal(x);const exact=rows.find(r=>normal(r.id)===n);if(exact)return exact.id;const id=resolve(x);if(id&&rows.some(r=>normal(r.name)===n))return id;const base=rows.find(r=>normal(r.name)===n);return base?.name||x;}
 function attachSeries(el,{namesOnly=false}={}){
  if(!el||el.dataset.railSeries)return;el.dataset.railSeries='1';const doc=el.ownerDocument,win=doc.defaultView;
  const popup=doc.createElement('div');popup.hidden=true;popup.setAttribute('role','listbox');popup.style.cssText='position:fixed;z-index:30000;max-height:220px;overflow:auto;background:#fff;color:#25394a;border:1px solid #9aabb8;border-radius:6px;box-shadow:0 3px 12px #0003;padding:3px;min-width:140px;';
  const list=namesOnly?[...new Set(rows.map(r=>r.name))]:seriesList;
  const close=()=>{popup.hidden=true;popup.remove();};const show=()=>{if(!el.isConnected){popup.remove();return}if(!popup.isConnected)doc.body.append(popup);const q=normal(el.value.split('/').at(-1));const found=list.filter(x=>normal(x).includes(q));popup.replaceChildren();for(const value of found){const b=doc.createElement('button');b.type='button';b.textContent=value;b.style.cssText='display:block;width:100%;padding:5px 8px;font:12px system-ui;text-align:left;border:0;background:#fff;color:#25394a;cursor:pointer;';b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{const p=el.value.split('/');p[p.length-1]=value;el.value=p.map(x=>x.trim()).join(' / ');close();el.dispatchEvent(new win.Event('input',{bubbles:true}));el.dispatchEvent(new win.Event('change',{bubbles:true}));};popup.append(b)}const r=el.getBoundingClientRect();popup.style.left=Math.max(4,Math.min(r.left,win.innerWidth-160))+'px';popup.style.top=Math.min(r.bottom,win.innerHeight-100)+'px';popup.style.width=Math.max(140,Math.min(win.innerWidth-8,r.width))+'px';popup.hidden=!found.length;};
  el.addEventListener('focus',show);el.addEventListener('input',show);el.addEventListener('blur',()=>{close();el.value=el.value.split('/').map(canonicalSeries).join(' / ');});el.addEventListener('keydown',e=>{if(e.key==='Escape')close()});el.addEventListener('change',()=>{el.value=el.value.split('/').map(canonicalSeries).join(' / ');});
 }
 const reserve=v=>String(v??'').trim()!==''&&/^0+(?:[.,]0+)?$/.test(String(v).trim());
 const reserveFields=['weight','axles','certificateTrain','brakeReq','k','brakeFact','density','releaseTime','issueTime','receivedFrom','receivedDepot','receivedDriver'];
 function applyReserve(form){const length=form.elements.namedItem('length');if(!length)return;const parts=String(length.value).split('/').map(x=>x.trim());if(!parts.some(reserve))return;for(const name of reserveFields){const el=form.elements.namedItem(name);if(!el)continue;const old=el.value.split('/').map(x=>x.trim());el.value=parts.map((p,i)=>reserve(p)?'—':old[i]||'—').join(' / ');}}
 function noteControls(form){
  if(form.dataset.railNote)return;form.dataset.railNote='1';const doc=form.ownerDocument,win=doc.defaultView;
  attachSeries(form.elements.namedItem('series'));const device=form.elements.namedItem('device'),ek=form.elements.namedItem('ek'),cass=form.elements.namedItem('cassette');if(!device||!ek||!cass)return;
  const label=device.parentElement.querySelector('span'),types=['КЛУБ','КПД-3П','КИО'];const hidden=doc.createElement('input');hidden.type='hidden';hidden.name='deviceType';const hiddenWrap=doc.createElement('span');hiddenWrap.hidden=true;hiddenWrap.append(hidden);form.append(hiddenWrap);
  const update=()=>{const p=hidden.value.split('/').map(x=>x.trim());for(const b of label.querySelectorAll('button[data-device]')){const on=p.includes(b.dataset.device);b.style.textDecoration=on?'underline':'none';b.style.fontWeight=on?'bold':'normal';b.setAttribute('aria-pressed',String(on));}if(hidden.value){const old=ek.value.split('/').map(x=>x.trim());ek.value=p.map((x,i)=>x==='КЛУБ'?(old[i]==='—'?'':old[i]||''):x?'—':old[i]||'').join(' / ');}};
  label.replaceChildren();for(const type of types){const b=doc.createElement('button');b.type='button';b.dataset.device=type;b.textContent=type;b.style.cssText='font:inherit;color:inherit;border:0;padding:0 2px;background:transparent;cursor:pointer;';b.onclick=()=>{const p=hidden.value?hidden.value.split('/').map(x=>x.trim()):[''];p[p.length-1]=type;hidden.value=p.join(' / ');update();hidden.dispatchEvent(new win.Event('input',{bubbles:true}));};label.append(b);}const add=doc.createElement('button');add.type='button';add.textContent='+';add.title='Добавить следующий прибор';add.style.cssText='font:inherit;padding:0 3px;border:0;background:transparent;color:inherit;';add.onclick=()=>{if(hidden.value&&!hidden.value.endsWith('/ '))hidden.value+=' / ';update();hidden.dispatchEvent(new win.Event('input',{bubbles:true}));};label.append(add,doc.createTextNode(' №'));
  const key='speeds2-cassette-numbers-v1';const readCass=()=>{try{return JSON.parse(win.localStorage.getItem(key)||'[]')}catch{return []}};const remember=v=>{const a=[...new Set([...String(v).split('/').map(x=>x.trim()).filter(x=>x&&x!=='—'),...readCass()])];try{win.localStorage.setItem(key,JSON.stringify(a))}catch{}};
  const menu=doc.createElement('div');menu.hidden=true;menu.style.cssText='position:fixed;z-index:30000;max-height:220px;overflow:auto;background:#fff;color:#25394a;border:1px solid #9aabb8;border-radius:6px;box-shadow:0 3px 12px #0003;padding:3px;min-width:150px;';doc.body.append(menu);
  function fillCass(){menu.replaceChildren();const make=(v,fn)=>{const b=doc.createElement('button');b.type='button';b.textContent=v;b.style.cssText='display:block;width:100%;padding:6px 8px;border:0;background:#fff;color:#25394a;font:12px system-ui;text-align:left';b.onpointerdown=e=>e.preventDefault();b.onclick=fn;menu.append(b);};make('+ Добавить',()=>{const v=win.prompt('Номер кассеты');if(v&&v.trim())choose(v.trim());else menu.hidden=true;});for(const v of readCass())make(v,()=>choose(v));const r=cass.getBoundingClientRect();menu.style.left=Math.max(4,Math.min(r.left,win.innerWidth-155))+'px';menu.style.top=Math.min(r.bottom,win.innerHeight-100)+'px';menu.hidden=false;}
  function choose(v){const p=cass.value.split('/').map(x=>x.trim());if(p.length===1&&p[0]&&p[0]!==v)p.push(v);else p[p.length-1]=v;cass.value=p.filter(Boolean).join(' / ');remember(v);menu.hidden=true;cass.dispatchEvent(new win.Event('input',{bubbles:true}));cass.dispatchEvent(new win.Event('change',{bubbles:true}));}
  cass.addEventListener('focus',fillCass);cass.addEventListener('click',fillCass);cass.addEventListener('blur',()=>{menu.hidden=true;remember(cass.value)});cass.addEventListener('change',()=>remember(cass.value));
  form.railRememberCassette=v=>remember(v||'');form.railNoteRefresh=()=>{update();applyReserve(form);remember(cass.value);};
 }
globalThis.RailConsist={KEY,rows,get,read,write,calc,resolve,options,label,tests,attachSeries,noteControls,applyReserve,reserve,reserveFields,canonicalSeries};
})();
/* Per-trip snapshots; completed trips change only through explicit attachment. */
(()=>{
 const JOURNAL='speeds2-trip-journal-v1',DRAFT='speeds2-trip-source-drafts-v1',VU='skorostya2-vu45-winter-draft-v3';
 const read=(key,fallback=null)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}};
 const copy=x=>JSON.parse(JSON.stringify(x));
 const valid=s=>['consist','vu45','pzv','pzo'].includes(s);
 let personal=null;const personalReady=import('./personal-storage.js').then(async m=>{await m.storage.ready;personal=m.storage;return personal}).catch(e=>{console.error('Хранилище поездок:',e);return null});
 const journal=()=>personal?.readJournal()??null;
 const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
 function put(j,s,entry,reason){
  j.data ||= {version:1,initial:{},sources:{}};j.data.initial ||= {};j.data.sources ||= {};
  const saved={...copy(entry),attachedAt:Date.now(),reason};
  if(!j.data.initial[s])j.data.initial[s]=copy(saved);j.data.sources[s]=saved;
 }
 function capture(s,value){
  if(!valid(s)||!value||typeof value!=='object')return false;
  try{const drafts=read(DRAFT,{}),entry={savedAt:Date.now(),value:copy(value)};drafts[s]=entry;localStorage.setItem(DRAFT,JSON.stringify(drafts));
   const apply=()=>{const db=journal();if(db?.active&&!db.active.config?.rawGPS&&entry.savedAt>=db.active.startedAt){put(db.active,s,entry,'during-trip');personal.saveJournal(db,true)}};if(personal)apply();else personalReady.then(apply).catch(console.error);return true;
  }catch{return false}
 }
 function start(id){
  try{const db=journal();if(!db?.active||db.active.id!==id||db.active.config?.rawGPS)return false;const d=read(DRAFT,{}),j=db.active;
   const co=globalThis.RailConsist?.read(),vu=read(VU);
   if(co)put(j,'consist',{savedAt:d.consist?.savedAt??null,value:{...co,lengths:globalThis.RailConsist.calc(co)}},'draft-at-start');
   if(vu)put(j,'vu45',{savedAt:vu.savedAt??null,value:vu},'draft-at-start');
   if(d.pzv&&day(d.pzv.savedAt)===day(j.startedAt))put(j,'pzv',d.pzv,'draft-at-start');
   personal.saveJournal(db,true);return true;
  }catch{return false}
 }
 function attach(s,value,id){
  if(!valid(s)||!value||typeof value!=='object')return false;
  try{const db=journal(),j=[db?.active,...(db?.trips||[])].find(t=>t?.id===id);if(!j||j.config?.rawGPS)return false;
   put(j,s,{savedAt:Date.now(),value:copy(value)},'manual-attachment');personal.saveJournal(db,j===db.active);return true;
  }catch{return false}
 }
 const draft=s=>read(DRAFT,{})[s]?.value??null;
 function trips(){const db=journal();return [db?.active,...(db?.trips||[])].filter(t=>t&&!t.test&&!t.config?.rawGPS)}
 function picker(host,getData,getSource){
  const box=document.createElement('div');box.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0';
  const select=document.createElement('select');select.setAttribute('aria-label','Выбрать поездку');select.style.cssText='max-width:100%;flex:1';
  const btn=document.createElement('button');btn.type='button';btn.textContent='Сохранить в поездку';
  const msg=document.createElement('small');msg.setAttribute('role','status');
  function fill(){const old=select.value;select.replaceChildren();const o=document.createElement('option');o.value='';o.textContent='Выберите поездку';select.append(o);
   for(const t of trips()){const o=document.createElement('option');o.value=t.id;o.textContent=(t.endedAt?'':'● ')+new Date(t.startedAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' · '+(t.origin?.name||t.config?.route||'Маршрут');select.append(o)}
   if(Array.from(select.options).some(o=>o.value===old))select.value=old;
  }
  fill();personalReady.then(fill);select.addEventListener('focus',fill);
  btn.onclick=async()=>{const v=getData();if(!select.value){msg.textContent='Выберите поездку';return}if(!v){msg.textContent='Сначала заполните данные';return}try{if(!await personalReady||!attach(getSource(),v,select.value))throw Error('Не удалось сохранить');await personal.flush();msg.textContent='Сохранено в выбранную поездку'}catch(e){msg.textContent=e.message}};
  box.append(select,btn,msg);host.append(box);
 }
 globalThis.RailTripData={capture,start,attach,draft,picker,trips,ready:personalReady};
})();
