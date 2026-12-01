// Personal data, shared by both themes. One IndexedDB row per saved trip/shift.
export const GPS='speeds2-trip-journal-v1', DUTY='speeds2-duty-card-test-v1', DRAFT='speeds2-worktime-manual-draft-v1';
const DB='speeds2-personal-v1', STORE='records', MARK='@migration', FLAG='speeds2-personal-migrated-v1', ACTIVE='speeds2-trip-active-v2';
const groups={[GPS]:{prefix:'gps:',list:'trips'},[DUTY]:{prefix:'duty:',list:'archive'}};
const managed=k=>k===GPS||k===DUTY||k===DRAFT||k.startsWith(DUTY+':')||k.startsWith('speeds2-cassette-sheet-v1:');
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clone=v=>v===undefined?undefined:typeof structuredClone==='function'?structuredClone(v):JSON.parse(JSON.stringify(v));
const legacyKeys=()=>{try{return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k&&managed(k))}catch{return []}};
const raw=k=>{try{return localStorage.getItem(k)}catch{return null}};
const localRead=(k,d)=>{try{return JSON.parse(raw(k)||'null')??d}catch{return d}};
const getFlag=()=>raw(FLAG)==='1';
const RECOVERY='speeds2-recovery-v1:', DRAFT_SHADOW=RECOVERY+'@manual-draft';
function mirrorDraft(v){try{localStorage.setItem(DRAFT_SHADOW,JSON.stringify(v))}catch{}}
function draftCandidates(){return [['Резервная копия',localRead(RECOVERY+DRAFT,null)],['Последнее автосохранение',localRead(DRAFT_SHADOW,null)],['Прежнее хранилище',localRead(DRAFT,null)]].filter(([,v])=>v&&typeof v==='object'&&v.id!=null)}
const recoveryKeys=()=>{try{return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k?.startsWith(RECOVERY)&&managed(k.slice(RECOVERY.length)))}catch{return []}};
function fallbackRead(k,d){if(mode==='recovery'&&managed(k)){const key=RECOVERY+k;if(raw(key)!==null)return localRead(key,d);if(k===DRAFT&&raw(DRAFT_SHADOW)!==null)return localRead(DRAFT_SHADOW,d);return d;}return localRead(k,d)}
function fallbackSet(k,v){localStorage.setItem(mode==='recovery'&&managed(k)?RECOVERY+k:k,JSON.stringify(v));if(k===GPS)try{localStorage.setItem(ACTIVE,v.active?'1':'0')}catch{}}
function fallbackRemove(k){localStorage.removeItem(mode==='recovery'&&managed(k)?RECOVERY+k:k)}
const pauseError=()=>Error('IndexedDB не ответила');
const notify=(keys,error)=>dispatchEvent(new CustomEvent('rail-personal-change',{detail:{keys,error:error?.message||''}}));
function openDB(name=DB,version=1,upgrade){return new Promise((resolve,reject)=>{let r,done=false,timer;const fail=e=>{if(done)return;done=true;clearTimeout(timer);reject(e)};try{r=indexedDB.open(name,version)}catch(e){fail(e);return}timer=setTimeout(()=>fail(pauseError()),1800);r.onupgradeneeded=()=>{if(done){try{r.transaction.abort()}catch{};return}upgrade?.(r.result)};r.onsuccess=()=>{if(done){r.result.close();return}done=true;clearTimeout(timer);r.result.onversionchange=()=>r.result.close();resolve(r.result)};r.onerror=()=>fail(r.error||Error('IndexedDB недоступна'));r.onblocked=()=>fail(Error('База занята другой вкладкой'))})}
function run(db,store,mode,fn,timeout=0){return new Promise((resolve,reject)=>{let tx,result,timer;try{tx=db.transaction(store,mode);result=fn(tx.objectStore(store),tx)}catch(e){try{tx?.abort()}catch{}reject(e);return}if(timeout)timer=setTimeout(()=>{try{tx.abort()}catch{}reject(pauseError())},timeout);tx.oncomplete=()=>{clearTimeout(timer);resolve(typeof result==='function'?result():result?.result)};tx.onabort=tx.onerror=()=>{clearTimeout(timer);reject(tx.error||Error('Не удалось прочитать или записать данные на устройство'))}})}
const row=(key,value)=>({key,value});
function encode(k,v){const g=groups[k];if(!g)return [row('kv:'+k,v)];if(!v||!Array.isArray(v[g.list]))throw Error('Неверный формат архива '+k);const records=v[g.list].map(t=>{if(!t||t.id==null)throw Error('В архиве нет идентификатора записи');return row(g.prefix+'item:'+String(t.id),t)});return [row(g.prefix+'active',k===DUTY?null:v.active??null),...records]}
function logical(k){if(k.startsWith('gps:'))return GPS;if(k.startsWith('duty:'))return DUTY;if(k.startsWith('kv:'))return k.slice(3);return k}
function validRow(r){if(!r||typeof r.key!=='string'||!own(r,'value'))return false;const k=r.key,v=r.value;if(k==='gps:active')return v===null||!!(v&&typeof v.id==='string'&&Number.isFinite(v.startedAt)&&Array.isArray(v.events));if(k==='duty:active')return v===null;if(k.startsWith('gps:item:'))return !!(v&&String(v.id)===k.slice(9)&&Array.isArray(v.events)&&Number.isFinite(v.startedAt));if(k.startsWith('duty:item:'))return !!(v&&String(v.id)===k.slice(10)&&(v.signOn==null||Number.isFinite(v.signOn)));return k.startsWith('kv:')&&managed(k.slice(3))&&!groups[k.slice(3)]}
let database=null, mode='localStorage', fault='', channel=null, serial=0, recoveryConflicts=[];
const rows=new Map(),sig=new Map(),pending=new Set(),epochs=new Map();
const journalLists=new Map();
function apply(key,value,deleted=false,owned=false){if(key.startsWith('gps:item:'))journalLists.delete(GPS);if(key.startsWith('duty:item:'))journalLists.delete(DUTY);if(deleted){rows.delete(key);sig.delete(key);return}rows.set(key,owned?value:clone(value));if(key.includes(':item:'))sig.set(key,JSON.stringify(value))}
function report(e,keys=[]){fault=e?.message||String(e);notify(keys,Error(fault));console.error('Personal storage:',e)}
function updateActive(){try{const v=rows.get('gps:active')?'1':'0';if(raw(ACTIVE)!==v)localStorage.setItem(ACTIVE,v)}catch{}}
async function initialize(){
 const snapshot=new Map(legacyKeys().map(k=>[k,raw(k)]));
 try{
  database=await openDB(DB,1,d=>d.createObjectStore(STORE,{keyPath:'key'}));
  // Normal startup only reads; do not queue an exclusive migration transaction on every page.
  let all=await run(database,STORE,'readonly',s=>s.getAll(),2200);
  if(!all.some(r=>r.key===MARK)){
    if(getFlag())throw Error('Ранее перенесённая база не найдена');
    await run(database,STORE,'readwrite',(s,tx)=>{const q=s.get(MARK);q.onsuccess=()=>{if(q.result)return;try{for(const [k,txt] of snapshot){if(txt===null)continue;const v=JSON.parse(txt);if(v===null)continue;for(const r of encode(k,v))s.put(r)}s.put(row(MARK,{at:Date.now()}))}catch(e){tx.abort()}}},3500);
    all=await run(database,STORE,'readonly',s=>s.getAll(),2200);
  }
  for(const r of all)if(r.key!==MARK)apply(r.key,r.value,false,true);
  // Recovery records live separately. Import new records only, never overwrite a record from IndexedDB.
  const keys=recoveryKeys();
  if(keys.length){
    const candidates=new Map(),importedKeys=[];
    for(const key of keys){
      const logicalKey=key.slice(RECOVERY.length),value=localRead(key,null);
      if(value===null)continue;
      const records=encode(logicalKey,value).filter(r=>r.value!==null);
      let safe=true;
      for(const r of records){
        if(rows.has(r.key)&&rows.get(r.key)!==null&&JSON.stringify(rows.get(r.key))!==JSON.stringify(r.value)){safe=false;break;}
      }
      if(!safe){recoveryConflicts.push(key);continue;}
      for(const r of records)if(!rows.has(r.key)||rows.get(r.key)===null)candidates.set(r.key,r);
      importedKeys.push(key);
    }
    // Conflicting recovery data must remain accessible and must not hide behind an automatic switch.
    // Conflicts remain in their original recovery keys. Independent records may still be imported;
    // a conflict in one archive must not make the entire readable database disappear.
    if(candidates.size)await run(database,STORE,'readwrite',(s,tx)=>{for(const r of candidates.values()){const q=s.get(r.key);q.onsuccess=()=>{if(q.result&&q.result.value!==null&&JSON.stringify(q.result.value)!==JSON.stringify(r.value)){tx.abort();return;}if(!q.result||q.result.value===null)s.put(r)}}},3500);
    for(const [key,r] of candidates)apply(key,r.value);
    // Keep a copy of the recovery value until a confirmed successful import.
    for(const key of importedKeys)try{localStorage.removeItem(key)}catch{}
  }
  mode='IndexedDB';fault='';
  try{localStorage.setItem(FLAG,'1')}catch{}
  updateActive();
  if(typeof BroadcastChannel==='function'){channel=new BroadcastChannel('speeds2-personal-v1');channel.onmessage=e=>{if(Array.isArray(e.data?.keys))refresh(e.data.keys).catch(err=>report(err))}}
 }catch(e){
  database?.close();database=null;rows.clear();sig.clear();journalLists.clear();
  mode=getFlag()||recoveryKeys().length?'recovery':'localStorage';
  fault=e?.message||String(e);
  // Test persistent fallback before enabling editors. Never write to the old migration snapshot.
  try{const k=RECOVERY+'@probe';localStorage.setItem(k,'1');localStorage.removeItem(k)}catch(err){throw Error('Ни IndexedDB, ни локальное хранилище не доступны. '+err.message)}
  console.warn('Personal storage: '+mode,fault);
 }
}
// Legacy IndexedDB implementation is retained as a fallback if the browser cannot fit the local archive.
function entries(prefix){return Array.from(rows).filter(([k])=>k.startsWith(prefix))}
function journal(k,copy=true){const g=groups[k];if(!g)throw Error('Неизвестный журнал');if(mode!=='IndexedDB')return fallbackRead(k,{version:1,active:null,[g.list]:[]});let list=journalLists.get(k);if(!list){list=entries(g.prefix+'item:').map(([,v])=>v).sort((a,b)=>(b.startedAt??b.signOn??0)-(a.startedAt??a.signOn??0));journalLists.set(k,list)}return {version:1,active:clone(rows.get(g.prefix+'active')??null),[g.list]:copy?list.map(clone):list.slice()}}
function get(k,d=null){if(!managed(k)||mode!=='IndexedDB')return fallbackRead(k,d);if(groups[k])return journal(k);return rows.has('kv:'+k)?clone(rows.get('kv:'+k)):d}
function transact(puts=[],deletes=[]){if(!database)throw Error('База данных недоступна');const keys=[...new Set([...puts.map(r=>r.key),...deletes])];if(!keys.length)return;const n=++serial;for(const k of keys)epochs.set(k,n);
 // IDB clones values synchronously when put() is called. Cache is updated before the next GPS tick.
 const p=run(database,STORE,'readwrite',s=>{for(const r of puts)s.put(r);for(const k of deletes)s.delete(k)});
 for(const r of puts)apply(r.key,r.value);for(const k of deletes)apply(k,null,true);pending.add(p);
 p.then(()=>{pending.delete(p);if(keys.includes('gps:active'))updateActive();channel?.postMessage({keys});try{localStorage.setItem('speeds2-personal-revision',Date.now()+'-'+Math.random())}catch{}notify(keys.map(logical));},e=>{pending.delete(p);report(e,keys.map(logical))});
}
async function flush(){while(pending.size)await Promise.allSettled([...pending]);if(mode==='IndexedDB'&&fault)throw Error(fault)}
async function refresh(keys){if(mode!=='IndexedDB'||!database)return;const names=[...new Set(keys)];const before=new Map(names.map(k=>[k,epochs.get(k)]));const values=await run(database,STORE,'readonly',s=>{const reqs=names.map(k=>s.get(k));return ()=>reqs.map(q=>q.result)});for(let i=0;i<names.length;i++)if(epochs.get(names[i])===before.get(names[i])){const r=values[i];apply(names[i],r?.value,!r,true)}notify(names.map(logical))}
async function refreshAll(){if(mode!=='IndexedDB')return;const old=new Map(epochs);const all=await run(database,STORE,'readonly',s=>s.getAll());const found=new Set();for(const r of all){if(r.key===MARK)continue;found.add(r.key);if(epochs.get(r.key)===old.get(r.key))apply(r.key,r.value,false,true)}for(const k of rows.keys())if(!found.has(k)&&epochs.get(k)===old.get(k))apply(k,null,true)}
function writeJournal(k,v,activeOnly=false){const g=groups[k];if(!g)throw Error('Неизвестный журнал');if(mode!=='IndexedDB'){fallbackSet(k,v);return}
 const active=row(g.prefix+'active',k===DUTY?null:v.active??null);if(activeOnly){transact([active]);return}
 const desired=encode(k,v),wanted=new Set(desired.map(r=>r.key)),deletes=entries(g.prefix+'item:').map(([key])=>key).filter(key=>!wanted.has(key));const puts=desired.filter(r=>r.key===active.key||sig.get(r.key)!==JSON.stringify(r.value));transact(puts,deletes)
}
function set(k,v){if(!managed(k)||mode!=='IndexedDB'){fallbackSet(k,v);if(k===DRAFT)mirrorDraft(v);return}if(groups[k])writeJournal(k,v);else transact([row('kv:'+k,v)]);if(k===DRAFT)mirrorDraft(v)}
function remove(k){if(!managed(k)||mode!=='IndexedDB'){fallbackRemove(k);if(k===DRAFT)mirrorDraft(null);return}if(groups[k])throw Error('Удаление архива целиком запрещено');transact([],['kv:'+k]);if(k===DRAFT)mirrorDraft(null)}
function readJournal(){return journal(GPS,false)}
function saveJournal(v,activeOnly=false){writeJournal(GPS,v,activeOnly)}
// Safari/older browsers without BroadcastChannel use a small revision signal.
addEventListener('storage',e=>{if(e.key==='speeds2-personal-revision'&&!channel)refreshAll().then(()=>notify([GPS,DUTY,DRAFT])).catch(report)});
addEventListener('pageshow',e=>{if(e.persisted&&mode==='IndexedDB')refreshAll().then(()=>notify([GPS,DUTY,DRAFT])).catch(report)});
const settingsKey=k=>/^(speeds2-|skorostya2-|rail-|trainnote-)/.test(k)&&!k.startsWith(RECOVERY)&&!k.startsWith('speeds2-local-v2:')&&!managed(k)&&![FLAG,ACTIVE,'speeds2-personal-revision'].includes(k)&&!/(?:cache|release|update|install|download|offline)/i.test(k);
async function photoDB(){return openDB('speeds2-worktime-docs-v1',1,d=>{const s=d.createObjectStore('photos',{keyPath:'id'});s.createIndex('tripId','tripId',{unique:false})})}
function blobData(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})}
async function backup(){await ready;await flush();await refreshAll();const personal=mode==='IndexedDB'?[...rows].map(([key,value])=>row(key,value)):(mode==='recovery'?recoveryKeys().map(k=>k.slice(RECOVERY.length)):legacyKeys()).flatMap(k=>{const v=fallbackRead(k,null);return v===null?[]:encode(k,v)});const settings={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(settingsKey(k))settings[k]=raw(k)}
 const db=await photoDB();let photos;try{photos=await run(db,'photos','readonly',s=>s.getAll())}finally{db.close()}const files=[];for(const p of photos){if(!(p.blob instanceof Blob))throw Error('Не удалось прочитать фото '+p.id);const {blob,...metadata}=p;files.push({...metadata,data:await blobData(blob)})}return {format:'speeds2-personal-backup',version:1,exportedAt:Date.now(),records:personal,settings,photos:files}}
function decodePhoto(p){if(!p||typeof p.id!=='string'||typeof p.tripId!=='string'||typeof p.data!=='string'||!p.data.startsWith('data:'))throw Error('Неверный формат фотографии');const i=p.data.indexOf(',');const h=p.data.slice(5,i);if(i<0||!h.endsWith(';base64'))throw Error('Неверный формат фотографии');const mime=h.slice(0,-7);if(!/^image\/[a-z0-9.+-]+$/i.test(mime)&&!(mime==='application/octet-stream'&&/\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(p.name||'')))throw Error('Файл не является фотографией');const bytes=Uint8Array.from(atob(p.data.slice(i+1)),c=>c.charCodeAt(0));const {data,...meta}=p;return {...meta,blob:new Blob([bytes],{type:mime})}}
async function restore(b){await ready;await flush();if(mode!=='IndexedDB')throw Error('Для восстановления нужна IndexedDB');if(b?.format!=='speeds2-personal-backup'||b.version!==1||!Array.isArray(b.records)||!b.records.every(validRow)||!Array.isArray(b.photos)||!b.settings||typeof b.settings!=='object')throw Error('Неверный файл резервной копии');
 await refreshAll();if(rows.get('gps:active'))throw Error('Сначала завершите текущую GPS-запись');const photoRecords=b.photos.map(decodePhoto),puts=[],taken=new Set(rows.keys());let skipped=0;
 for(let r of b.records){if(r.key==='gps:active'){if(!r.value)continue;const t=r.value;r=row('gps:item:'+t.id,{...t,endedAt:Math.max(t.startedAt,b.exportedAt||t.startedAt,t.last?.time||0),exportSnapshot:true,last:null,pending:null,stop:null});}if(r.key==='duty:active')continue;if(taken.has(r.key)){skipped++;continue}taken.add(r.key);puts.push(r)}
 // Add only missing records; recheck inside the write transaction to avoid overwriting another tab.
 const imported=await run(database,STORE,'readwrite',s=>{let count=0;for(const r of puts){const q=s.get(r.key);q.onsuccess=()=>{if(!q.result){s.put(r);count++}}}return ()=>count});await refreshAll();channel?.postMessage({keys:puts.map(r=>r.key)});notify([GPS,DUTY,DRAFT]);
 const db=await photoDB();let photoCount=0;try{photoCount=await run(db,'photos','readwrite',s=>{let count=0;for(const p of photoRecords){const q=s.get(p.id);q.onsuccess=()=>{if(!q.result){s.put(p);count++}}}return ()=>count})}finally{db.close()}
 let settingCount=0;for(const [k,v] of Object.entries(b.settings))if(settingsKey(k)&&typeof v==='string'&&raw(k)===null){localStorage.setItem(k,v);settingCount++}
 return {records:imported,photos:photoCount,settings:settingCount,skipped:skipped+puts.length-imported}
}


// LocalStorage is the normal path. The old keys and the old database are NEVER deleted by migration.
const LOCAL='speeds2-local-v2:', LOCAL_DONE=LOCAL+'@ready', LOCAL_ACTIVE=LOCAL+'@gps-active', LOCAL_CONFLICTS=LOCAL+'@conflicts';
let localActive=false, migrationFailure='', localFault='';
const localCache=new Map();
function disk(k){const txt=localStorage.getItem(k);const cached=localCache.get(k);if(cached&&cached.txt===txt)return cached.value;if(txt===null){localCache.delete(k);return null}const value=JSON.parse(txt);localCache.set(k,{txt,value});return value}
function saveDisk(k,v){const txt=JSON.stringify(v);localStorage.setItem(k,txt);localCache.delete(k)}
function eraseDisk(k){localStorage.removeItem(k);localCache.delete(k)}
function localKeys(){return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k?.startsWith(LOCAL)&&managed(k.slice(LOCAL.length))).map(k=>k.slice(LOCAL.length))}
function localJournal(copy=true){const g=disk(LOCAL+GPS)||{version:1,active:null,trips:[]};const a=disk(LOCAL_ACTIVE);return {...g,active:clone(a),trips:copy?clone(g.trips):g.trips.slice()}}
function localGet(k,d=null){if(!managed(k))return localRead(k,d);if(k===GPS)return gpsRead();return clone(disk(LOCAL+k))??d}
function localWriteJournal(v,activeOnly=false){if(!v||!Array.isArray(v.trips))throw Error('Неверный формат GPS-журнала');if(!activeOnly)saveDisk(LOCAL+GPS,{version:1,active:null,trips:v.trips});saveDisk(LOCAL_ACTIVE,v.active??null);try{const next=v.active?'1':'0';if(raw(ACTIVE)!==next)localStorage.setItem(ACTIVE,next)}catch{}}
function localSet(k,v){try{if(!managed(k))saveDisk(k,v);else if(k===GPS)gpsWrite(v);else saveDisk(LOCAL+k,v);localFault=''}catch(e){localFault='Не удалось сохранить: '+(e.message||e);throw Error(localFault)}}
function localRemove(k){try{eraseDisk(managed(k)?LOCAL+k:k);localFault=''}catch(e){localFault=e.message||String(e);throw e}}
function localCandidates(){const options=disk(LOCAL_CONFLICTS)||[];return options.filter(x=>x.key==='kv:'+DRAFT&&x.value?.id!=null).map(x=>[x.source,x.value])}
function localConflictCount(){return (disk(LOCAL_CONFLICTS)||[]).length}
function legacyRowsFrom(k,v){return v==null?[]:encode(k,v)}
async function migrateLocal(){
 if(raw(LOCAL_DONE)==='1'){localActive=true;return}
 const migrate=async()=>{
  if(raw(LOCAL_DONE)==='1'){localActive=true;return}
  const combined=new Map(), conflicts=[];
  const put=(r,source)=>{if(!validRow(r))throw Error('Неизвестный формат записи '+r.key);if(r.value===null)return;const prior=combined.get(r.key);if(!prior){combined.set(r.key,r.value);return}if(JSON.stringify(prior)!==JSON.stringify(r.value))conflicts.push({key:r.key,value:r.value,source})};
  // Read the newer database once, without migrating into it or changing any record.
  let all=[];if(getFlag()||recoveryKeys().length){const db=await openDB(DB,1,d=>d.createObjectStore(STORE,{keyPath:'key'}));try{all=await run(db,STORE,'readonly',store=>store.getAll(),4000)}finally{db.close()}if(getFlag()&&!all.some(r=>r.key===MARK))throw Error('Старая база не прочитана; перенос не завершён')}
  const migrated=all.some(r=>r.key===MARK);
  // Prefer the actual primary DB. Never silently overwrite conflicting copies from recovery.
  for(const r of all)if(r.key!==MARK)put(r,'IndexedDB');
  for(const k of recoveryKeys()){const logicalKey=k.slice(RECOVERY.length);for(const r of legacyRowsFrom(logicalKey,localRead(k,null)))put(r,'Резервное хранилище')}
  const shadow=localRead(DRAFT_SHADOW,null);if(shadow)put(row('kv:'+DRAFT,shadow),'Последнее автосохранение');
  for(const k of legacyKeys()){
    const value=localRead(k,null);if(value==null)continue;
    // The pre-IDB snapshot may contain routes intentionally deleted after migration.
    // In that case only offer the old draft explicitly, never resurrect deleted archive rows.
    if(migrated){if(k===DRAFT&&!combined.has('kv:'+DRAFT)&&raw(DRAFT_SHADOW)!=='null')conflicts.push({key:'kv:'+DRAFT,value,source:'Прежнее хранилище'});else if(k===DRAFT&&combined.has('kv:'+DRAFT)&&JSON.stringify(combined.get('kv:'+DRAFT))!==JSON.stringify(value))conflicts.push({key:'kv:'+DRAFT,value,source:'Прежнее хранилище'});continue}
    for(const r of legacyRowsFrom(k,value))put(r,'Прежнее хранилище');
  }
  const gps={version:1,active:null,trips:[]},duty={version:1,active:null,archive:[]};const records=new Map();
  for(const [key,value] of combined){if(key==='gps:active')gps.active=value;else if(key.startsWith('gps:item:'))gps.trips.push(value);else if(key.startsWith('duty:item:'))duty.archive.push(value);else if(key.startsWith('kv:'))records.set(key.slice(3),value)}
  if(gps.active&&gps.trips.some(t=>t.id===gps.active.id)){conflicts.push({key:'gps:active',value:gps.active,source:'Незавершённая копия сохранённой GPS-поездки'});gps.active=null}
  if(records.has(DRAFT)&&duty.archive.some(t=>t.id===records.get(DRAFT).id)){conflicts.push({key:'kv:'+DRAFT,value:records.get(DRAFT),source:'Черновик сохранённого маршрута'});records.delete(DRAFT)}
  gps.trips.sort((a,b)=>b.startedAt-a.startedAt);duty.archive.sort((a,b)=>(b.signOn??b.createdAt??0)-(a.signOn??a.createdAt??0));
  // Another new tab may have finished while we awaited IndexedDB. No overwrite after marker.
  if(raw(LOCAL_DONE)==='1'){localActive=true;return}
  const previous=new Map(),write=(k,v)=>{if(!previous.has(k))previous.set(k,localStorage.getItem(k));saveDisk(k,v)};
  try{
   write(LOCAL+GPS,{...gps,active:null});write(LOCAL_ACTIVE,gps.active);write(LOCAL+DUTY,duty);
   for(const [key,value] of records)write(LOCAL+key,value);
   write(LOCAL_CONFLICTS,conflicts);
   // Marker is written last: an incomplete migration will never become authoritative.
   localStorage.setItem(LOCAL_DONE,'1');localActive=true;
   try{localStorage.setItem(ACTIVE,gps.active?'1':'0')}catch{}
  }catch(e){for(const [k,txt] of previous)try{if(txt===null)eraseDisk(k);else{localStorage.setItem(k,txt);localCache.delete(k)}}catch{}throw e}
 };
 if(typeof navigator!=='undefined'&&navigator.locks?.request)await navigator.locks.request(LOCAL+'migration',migrate);else await migrate();
}
async function startStorage(){try{await migrateLocal()}catch(e){migrationFailure='Перенос в localStorage не выполнен: '+(e.message||e)+'. Исходные записи сохранены.';await initialize();if(mode==='recovery')fault=migrationFailure+' '+fault}}
// GPS gets its own IndexedDB. Leave old localStorage snapshots untouched.
const GPS_DB='speeds2-gps-journal-v1', GPS_STORE='records', GPS_MARK='@ready', GPS_MODE=LOCAL+'@gps-idb';
let gpsDb=null,gpsState=null,gpsFault='',gpsPending=new Set(),gpsRetry=new Map(),gpsChannel=null,gpsRevision=0,gpsBlocked=false;
function gpsFlag(active){try{localStorage.setItem(ACTIVE,active?'1':'0')}catch{}}
function gpsDecode(all){const active=all.find(r=>r.key==='gps:active')?.value??null;const trips=all.filter(r=>r.key.startsWith('gps:item:')).map(r=>r.value).sort((a,b)=>b.startedAt-a.startedAt);return {version:1,active,trips};}
async function initGPS(){
 if(!localActive)return;
 try{
  gpsDb=await openDB(GPS_DB,1,d=>d.createObjectStore(GPS_STORE,{keyPath:'key'}));
  const legacy=localJournal(false);
  await run(gpsDb,GPS_STORE,'readwrite',s=>{const q=s.get(GPS_MARK);q.onsuccess=()=>{if(q.result)return;for(const r of encode(GPS,legacy))s.put(r);s.put(row(GPS_MARK,true));}});
  gpsState=gpsDecode(await run(gpsDb,GPS_STORE,'readonly',s=>s.getAll()));
  try{localStorage.setItem(GPS_MODE,'1')}catch{}
  if(typeof BroadcastChannel==='function'){gpsChannel=new BroadcastChannel(GPS_DB);gpsChannel.onmessage=()=>gpsRefresh().catch(e=>{gpsFault=e.message||String(e)});}
 }catch(e){gpsDb?.close();gpsDb=null;gpsState=null;gpsFault='IndexedDB GPS: '+(e.message||e);gpsBlocked=raw(GPS_MODE)==='1';}
}
async function gpsRefresh(){
 if(!gpsDb||!gpsState||gpsPending.size||gpsRetry.size)return;
 const rev=gpsRevision,all=await run(gpsDb,GPS_STORE,'readonly',s=>s.getAll());
 if(rev===gpsRevision&&!gpsPending.size&&!gpsRetry.size){gpsState=gpsDecode(all);notify([GPS]);}
}
function gpsRead(copy=true){
 if(gpsBlocked)throw Error(gpsFault||'База GPS недоступна');
 if(!gpsState)return localJournal(copy);
 return {version:1,active:clone(gpsState.active),trips:copy?clone(gpsState.trips):gpsState.trips.slice()};
}
function gpsCommit(changes){
 if(!changes.size)return;
 const snapshot=new Map(changes),rev=++gpsRevision;
 const p=run(gpsDb,GPS_STORE,'readwrite',s=>{for(const [k,v] of snapshot)if(v===undefined)s.delete(k);else s.put(row(k,v))});
 gpsPending.add(p);
 p.then(()=>{gpsPending.delete(p);for(const [k,v] of snapshot)if(gpsRetry.get(k)===v)gpsRetry.delete(k);if(!gpsRetry.size&&!gpsPending.size)gpsFault='';gpsChannel?.postMessage({rev});notify([GPS]);},e=>{gpsPending.delete(p);gpsFault='GPS IndexedDB: '+(e.name||'')+' '+(e.message||e);notify([GPS],Error(gpsFault));});
}
function gpsWrite(v,activeOnly=false){
 if(gpsBlocked)throw Error(gpsFault);
 if(!gpsState){localWriteJournal(v,activeOnly);return;}
 if(!v||!Array.isArray(v.trips))throw Error('Неверный формат GPS-журнала');
 const previous=gpsState,active=clone(v.active??null),trips=activeOnly?previous.trips:v.trips.slice(),changes=new Map();
 changes.set('gps:active',active);
 if(!activeOnly){
  const old=new Map(previous.trips.map(t=>[t.id,t])),ids=new Set(trips.map(t=>t.id));
  for(const t of trips)if(!old.has(t.id)||JSON.stringify(old.get(t.id))!==JSON.stringify(t))changes.set('gps:item:'+t.id,clone(t));
  for(const id of old.keys())if(!ids.has(id))changes.set('gps:item:'+id,undefined);
 }
 gpsState={version:1,active,trips:activeOnly?trips:clone(trips)};
 for(const [k,v] of changes)gpsRetry.set(k,v);
 gpsCommit(gpsRetry);gpsFlag(active);
}
async function gpsFlush(){
 while(gpsPending.size)await Promise.allSettled([...gpsPending]);
 if(gpsRetry.size){gpsCommit(gpsRetry);while(gpsPending.size)await Promise.allSettled([...gpsPending]);}
 if(gpsRetry.size||gpsBlocked)throw Error(gpsFault||'GPS не сохранён');
}
export const ready=startStorage().then(initGPS);
function localRecords(){return [...new Set([...localKeys(),GPS])].flatMap(k=>{const v=localGet(k,null);return v==null?[]:encode(k,v)})}
async function localBackup(){await ready;await gpsFlush();const records=localRecords();const settings={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k.startsWith(LOCAL)&&settingsKey(k))settings[k]=raw(k)}
 const db=await photoDB();let photos;try{photos=await run(db,'photos','readonly',s=>s.getAll())}finally{db.close()}const files=[];for(const p of photos){if(!(p.blob instanceof Blob))throw Error('Не удалось прочитать фото '+p.id);const {blob,...metadata}=p;files.push({...metadata,data:await blobData(blob)})}return {format:'speeds2-personal-backup',version:1,exportedAt:Date.now(),records,settings,photos:files,recoveryConflicts:disk(LOCAL_CONFLICTS)||[]}}
async function localRestore(b){await ready;if(b?.format!=='speeds2-personal-backup'||b.version!==1||!Array.isArray(b.records)||!b.records.every(validRow)||!Array.isArray(b.photos)||!b.settings||typeof b.settings!=='object')throw Error('Неверный файл резервной копии');
 const gps=gpsRead(),duty=localGet(DUTY,{version:1,active:null,archive:[]});if(gps.active)throw Error('Сначала завершите текущую GPS-запись');const photos=b.photos.map(decodePhoto);let imported=0,skipped=0,gpsChanged=false,dutyChanged=false;const seen=new Set(localRecords().filter(r=>r.value!==null).map(r=>r.key));
 for(let r of b.records){if(r.key==='gps:active'){if(!r.value)continue;const t=r.value;r=row('gps:item:'+t.id,{...t,endedAt:Math.max(t.startedAt,b.exportedAt||t.startedAt,t.last?.time||0),exportSnapshot:true,last:null,pending:null,stop:null})}if(r.key==='duty:active'||r.value===null)continue;if(seen.has(r.key)){skipped++;continue}seen.add(r.key);if(r.key.startsWith('gps:item:')){gps.trips.push(r.value);gpsChanged=true}else if(r.key.startsWith('duty:item:')){duty.archive.push(r.value);dutyChanged=true}else localSet(r.key.slice(3),r.value);imported++}
 if(gpsChanged){gpsWrite(gps);await gpsFlush();}if(dutyChanged)localSet(DUTY,duty);
 if(Array.isArray(b.recoveryConflicts)){const existing=disk(LOCAL_CONFLICTS)||[],seenConflicts=new Set(existing.map(x=>JSON.stringify(x)));for(const c of b.recoveryConflicts){if(c&&validRow(c)&&!seenConflicts.has(JSON.stringify(c)))existing.push(c)}saveDisk(LOCAL_CONFLICTS,existing)}
 const db=await photoDB();let photoCount=0;try{photoCount=await run(db,'photos','readwrite',s=>{let count=0;for(const p of photos){const q=s.get(p.id);q.onsuccess=()=>{if(!q.result){s.put(p);count++}}}return ()=>count})}finally{db.close()}
 let settingCount=0;for(const [k,v] of Object.entries(b.settings))if(!k.startsWith(LOCAL)&&settingsKey(k)&&typeof v==='string'&&raw(k)===null){localStorage.setItem(k,v);settingCount++}notify([GPS,DUTY,DRAFT]);return {records:imported,photos:photoCount,settings:settingCount,skipped}}
addEventListener('storage',e=>{if(!localActive)return;if(e.key===null){localCache.clear();notify([GPS,DUTY,DRAFT]);return}if(e.key?.startsWith(LOCAL)){localCache.delete(e.key);const k=e.key===LOCAL_ACTIVE?GPS:e.key.slice(LOCAL.length);if(managed(k))notify([k])}});
addEventListener('pageshow',e=>{if(localActive&&e.persisted){localCache.clear();gpsRefresh().catch(()=>{});notify([GPS,DUTY,DRAFT])}});
export const storage={ready,get:(...a)=>localActive?localGet(...a):get(...a),set:(...a)=>localActive?localSet(...a):set(...a),remove:(...a)=>localActive?localRemove(...a):remove(...a),readJournal:()=>localActive?gpsRead(false):readJournal(),saveJournal:(v,activeOnly=false)=>{if(!localActive)return saveJournal(v,activeOnly);try{gpsWrite(v,activeOnly);localFault=''}catch(e){localFault=e.message||String(e);throw e}},flush:async()=>{if(!localActive)return flush();await gpsFlush();if(localFault)throw Error(localFault)},backup:()=>localActive?localBackup():backup(),restore:b=>localActive?localRestore(b):restore(b),refreshAll:async()=>{if(localActive){localCache.clear();await gpsRefresh();return}return refreshAll()},managed,mode:()=>localActive?'localStorage':mode,error:()=>localActive?(gpsFault||localFault):(migrationFailure||fault),migrationWarning:()=>migrationFailure,recovery:()=>!localActive&&mode==='recovery',draftCandidates:()=>localActive?localCandidates():draftCandidates(),conflicts:()=>localActive?localConflictCount():recoveryConflicts.length};
globalThis.RailStorage=storage;
