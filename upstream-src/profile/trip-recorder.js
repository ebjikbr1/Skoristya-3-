// Independent GPS trip journal. No dependence on canvas rendering or manual map cursor.
const KEY='speeds2-trip-journal-v1';
const MAX_GAP=30000, MAX_ACCURACY=50, STOP_SPEED=0.5, MOVE_SPEED=4, STOP_MIN=60000;
const MAX_SIGNAL_GAP=10*60000, MAX_SIGNAL_DISTANCE=15000, MAX_BRIDGE_SPEED=120;
// Verified route corridor: 9 is the west approach, 12 the BAM line. Do not use branches 11 or 18.
export function tripGpsCorridor(config){return config?.route==='vih-taishet'?new Map([[9,[4510,4516.214]],[12,[3.2,274]]]):null;}
export function canBridgeSignals(a,b){if(!a||!b||a.sector!==b.sector||a.track!==b.track)return false;const dt=b.time-a.time,d=(b.m-a.m)*trackDirection(b.track);return dt>0&&dt<=MAX_SIGNAL_GAP&&d>Math.max(20,a.accuracy+b.accuracy)&&d<=MAX_SIGNAL_DISTANCE&&d<=dt*MAX_BRIDGE_SPEED/3600+a.accuracy+b.accuracy&&a.accuracy<=MAX_ACCURACY&&b.accuracy<=MAX_ACCURACY;}
const n=v=>Number(v);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const trackDirection=track=>track==='2'||track==='1n'?1:-1;
const signalName=s=>String(s||'').toUpperCase().replace(/\s+/g,'').replace(/Ё/g,'Е');
const nameKey=s=>String(s||'').toUpperCase().replace(/Ё/g,'Е').replace(/[^А-ЯA-Z0-9]/g,'');
const stationNameKey=s=>{const k=nameKey(String(s||'').replace(/^Ст\.\s*/iu,''));return /^(?:N|НОМЕР|РАЗЪЕЗД|РЗД|РЗ|NO)?0*9$/u.test(k)?'РАЗЪЕЗД9':k;};
export function routeLegs(records,config){
 const list=(records||[]).filter(r=>r.section===config?.route).sort((a,b)=>a.ordinal-b.ordinal);
 return (config?.even===false?list.slice().reverse():list).map(r=>config?.even===false?{from:r.to,to:r.from,normMinutes:r.oddMinutes}:{from:r.from,to:r.to,normMinutes:r.evenMinutes});
}
const pairKey=(a,b)=>stationNameKey(a)+'>'+stationNameKey(b);
export function tripReportRows(j,records){
 const events=j?.events||[],expected=routeLegs(records,j?.config),found=new Map();
 for(let i=0;i<events.length;i++){const e=events[i];if(e.kind==='leg')found.set(pairKey(e.from,e.to),{...e,index:i});}
 let departure=null;
 for(let i=0;i<events.length;i++){
  const e=events[i];
  if(e.kind==='departure'){departure=e.signal&&finite(e.at)?e:null;continue;}
  if(e.kind==='unknownDeparture'||e.kind==='movement'||e.kind==='gap'&&/Изменение.*(?:пути|направления)|не соответствует/.test(e.reason)){departure=null;continue;}
  if(e.kind!=='arrival')continue;
  const d=departure;departure=null;
  if(!d||!e.signal||!finite(e.at)||e.at<d.at)continue;
  const k=pairKey(d.station,e.station);
  if(!found.has(k)&&expected.some(x=>pairKey(x.from,x.to)===k)){
   const ix=events.findIndex(x=>x.kind==='unknownLeg'&&pairKey(x.from,x.to)===k);
   found.set(k,{kind:'leg',from:d.station,to:e.station,at:d.at,end:e.at,duration:e.at-d.at,exitSignal:d.signal,inputSignal:e.signal,recovered:true,estimated:!!(d.estimated||e.estimated),exitBounds:d.timeBounds??null,inputBounds:e.timeBounds??null,index:ix});
  }
 }
 if(!expected.length)return events.flatMap((e,i)=>['leg','unknownLeg','unfinished'].includes(e.kind)?[{...e,index:i}]:[]);
 return expected.map(x=>{const k=pairKey(x.from,x.to),e=found.get(k),unknown=events.findIndex(y=>y.kind==='unknownLeg'&&pairKey(y.from,y.to)===k);return e?{...e,...x,normMinutes:e.normMinutes??x.normMinutes}:{...x,kind:'unknownLeg',index:unknown};});
}
export function stationStopGroups(events){
 const groups=[];let g=null;
 for(let i=0;i<events.length;i++){
  const e=events[i];
  if(['departure','unknownDeparture','arrival','movement'].includes(e.kind)){g=null;continue;}
  if(e.kind!=='stop'||!e.station||!finite(e.at))continue;
  const key=stationNameKey(e.station);
  if(!g||g.key!==key){g={key,station:e.station,first:i,last:i,at:e.at,end:null,count:0,incomplete:false};groups.push(g);}
  g.last=i;g.at=Math.min(g.at,e.at);g.count++;if(finite(e.end))g.end=Math.max(g.end??e.end,e.end);
  g.incomplete=!!e.incomplete||!finite(e.end);
 }
 return groups;
}
const sameStation=(a,b)=>a&&b&&a.key===b.key;
const locationLabel=m=>finite(m)?`${Math.floor(m/1000)+1} км ${Math.floor((m%1000)/100)+1} пк`:'—';
export function normFor(records,from,to,route){
 const key=stationNameKey;
 const a=key(from),b=key(to),matches=[];
 for(const r of records||[]){const f=key(r.from),t=key(r.to);const value=f===a&&t===b?r.evenMinutes:f===b&&t===a?r.oddMinutes:null;if(Number.isInteger(value)&&value>0)matches.push({value,section:r.section})}
 const preferred=matches.filter(r=>r.section===route);const choices=[...new Set((preferred.length?preferred:matches).map(r=>r.value))];return choices.length===1?choices[0]:null;
}
export function buildTripStations(objects){
 const by=new Map();
 for(const o of objects||[]){
  if(![1,2].includes(o.type)||!finite(o.coordinate)||!o.track)continue;
  const key=o.sector+'|'+o.track;
  if(!by.has(key))by.set(key,{stations:[],signals:[]});
  by.get(key)[o.type===2?'stations':'signals'].push(o);
 }
 const out=new Map();
 for(const [key,g] of by){
  const track=key.split('|')[1],direction=trackDirection(track),prefix=direction===1?'Ч':'Н',main=track[0];
  const stations=[];
  for(const s of g.stations){
   if(!finite(s.length)||s.length<100)continue;
   const end=s.coordinate+direction*s.length;
   const input=g.signals.filter(o=>Math.abs(o.coordinate-s.coordinate)<=3&&new RegExp('^(?:[IІVХX1-4]*'+prefix+'(?:[ДЛБИПВ])?)$','u').test(signalName(o.name)));
   const inside=g.signals.filter(o=>(o.coordinate-s.coordinate)*direction>10&&(end-o.coordinate)*direction>=0);
   // Eastbound BAM departure from Taishet has a separate signal naming scheme.
   // Only actual mapped signals on the selected track are eligible.
   const taishetBam=s.sector===12&&direction===1&&stationNameKey(s.name)==='ТАЙШЕТ';
   const numbered=inside.filter(o=>taishetBam?/^ЧЛ[34ОO0]$/u.test(signalName(o.name)):new RegExp('^'+prefix+main+'[А-ЯA-Z]?$','u').test(signalName(o.name)));
   // A single unambiguous main-track exit. Do not substitute a station boundary or route signal.
   const exit=numbered.length===1?numbered[0]:null;
   stations.push({key:key+'|'+s.coordinate+'|'+nameKey(s.name),name:s.name,sector:s.sector,track,direction,entry:s.coordinate,end,low:Math.min(s.coordinate,end),high:Math.max(s.coordinate,end),input:input.length===1?{name:input[0].name,m:input[0].coordinate}:null,exit:exit?{name:exit.name,m:exit.coordinate}:null});
  }
  stations.sort((a,b)=>(a.entry-b.entry)*direction);
  out.set(key,stations);
 }
 return out;
}
function stationAt(stations,m){const found=stations.filter(s=>m>=s.low&&m<=s.high);return found.length===1?found[0]:null}
const empty=()=>({version:1,active:null,trips:[]});
function load(){
 try{const j=JSON.parse(localStorage.getItem(KEY)||'null');if(j?.version===1&&Array.isArray(j.trips))return j}catch{}
 return empty();
}
export function createTripRecorder(storage={read:load,write:value=>localStorage.setItem(KEY,JSON.stringify(value))}){
 let db=storage.read()||empty(),index=new Map(),rawObjects=[],norms=[],error='',rawDirty=false,lastRawSave=0;
 const active=()=>db.active;
 function sync(){if(error||rawDirty)return;try{const latest=storage.read();if(latest?.version===1&&Array.isArray(latest.trips))db=latest}catch{}}
 function persist(activeOnly=false){try{storage.write(db,activeOnly);rawDirty=false;lastRawSave=Date.now();error='';return true}catch(e){error='Не удалось сохранить журнал: '+(e?.name||'')+' '+(e?.message||e);return false}}
 function event(j,kind,fields){j.events.push({kind,...fields})}
 function stopFields(s){return {station:s.station?.name||null,m:finite(s.m)?s.m:null,sector:s.sector,track:s.track}}
 function saveStop(j,s,incomplete=false,movedAt=null){
  const lastStill=s?.lastStillAt??s?.at;const end=!incomplete&&finite(movedAt)&&finite(lastStill)&&movedAt>=lastStill&&movedAt-lastStill<=MAX_GAP?movedAt:lastStill;
  if(!s||!finite(lastStill)||lastStill-s.at<STOP_MIN||!(j.departedAt||j.events.some(e=>e.kind==='movement'||e.kind==='departure')))return;
  event(j,'stop',{...stopFields(s),stationVisit:s.stationVisit??null,at:s.at,end,duration:end-s.at,...(incomplete?{incomplete:true}:{})});
 }
 function gap(j,at,reason){
  const changed=/Изменение.*(?:пути|направления)|не соответствует/.test(reason);
  if(j.last&&!j.inGap){saveStop(j,j.stop,true);event(j,'gap',{at,reason,fromFix:{...j.last}});j.bridgeFrom=changed?null:{...j.last};}
  if(changed)j.bridgeFrom=null;
  j.inGap=true;j.last=null;if(j.pending){if(changed)j.pending=null;else j.pending.hadGap=true;}j.stop=null;j.station=null;j.initialStation=null;j.originFix=null;
 }
 function begin(config,at=Date.now()){
  sync();if(db.active)return false;
  const j={id:globalThis.crypto?.randomUUID?.()||String(at),startedAt:at,endedAt:null,config:{...config},events:[],last:null,pending:null,stop:null,station:null,initialStation:null,origin:null,originFix:null,departedAt:null,lastArrival:null,inGap:false};
  db.active=j;event(j,'start',{at});if(!persist()){db.active=null;return false;}return true;
 }
 function closeStop(j,at,moved=true){
  saveStop(j,j.stop,!moved,moved?at:null);
  j.stop=null;
 }
 function visitFor(j,st,p){
  if(!st){j.stopVisit=null;return null;}
  if(j.stopVisit?.key!==st.key)j.stopVisit={key:st.key,id:st.key+'|'+p.time};
  return j.stopVisit.id;
 }
 // Raw recording: infer direction from actual movement, never force the profile's selected path.
 function closeRawStop(j,incomplete=false){
  const st=j.rawStop;if(st&&st.lastAt-st.at>=STOP_MIN)event(j,'stop',{at:st.at,end:st.lastAt,duration:st.lastAt-st.at,station:st.station,m:st.m,sector:st.sector,incomplete});
  j.rawStop=null;
 }
 function observeRaw(j,fix,c){
  const prev=j.lastFix;
  const continuous=prev&&!j.rawGap&&fix.at>prev.at&&fix.at-prev.at<=MAX_GAP;
  if(prev&&!continuous){closeRawStop(j,true);j.rawExit=null;if(!j.rawGap)event(j,'gap',{at:fix.at,reason:'Разрыв GPS между надёжными точками'});}
  const speed=finite(c.speed)?c.speed*3.6:continuous?Math.hypot((fix.lat-prev.lat)*111195,(fix.lon-prev.lon)*111195*Math.cos(fix.lat*Math.PI/180))/(fix.at-prev.at)*3600:null;
  if(speed!==null&&speed<=STOP_SPEED){
   if(!j.rawStop)j.rawStop={at:fix.at,lastAt:fix.at,station:fix.station,m:fix.m,sector:fix.sector,lat:fix.lat,lon:fix.lon};
   else {const st=j.rawStop,d=Math.hypot((fix.lat-st.lat)*111195,(fix.lon-st.lon)*111195*Math.cos(fix.lat*Math.PI/180));if(d>Math.max(35,fix.accuracy+10)){closeRawStop(j);j.rawStop={at:fix.at,lastAt:fix.at,station:fix.station,m:fix.m,sector:fix.sector,lat:fix.lat,lon:fix.lon};}else st.lastAt=fix.at;}
  }else if(speed!==null&&speed>=MOVE_SPEED){
   closeRawStop(j);
   if(!j.departedAt){j.departedAt=fix.at;event(j,'movement',{at:fix.at,station:fix.station,reason:'Движение по GPS; не время отправления по документам'});}
  }
  if(!continuous||!finite(prev.m)||!finite(fix.m)||prev.sector!==fix.sector){if(prev&&prev.sector!==fix.sector)j.rawExit=null;return;}
  const delta=fix.m-prev.m,dt=fix.at-prev.at;
  if(Math.abs(delta)>dt*MAX_BRIDGE_SPEED/3600+prev.accuracy+fix.accuracy){j.rawExit=null;event(j,'gap',{at:fix.at,reason:'Скачок координаты на карте'});return;}
  if(Math.abs(delta)<Math.max(4,Math.min(prev.accuracy,fix.accuracy)/2))return;
  const dir=Math.sign(delta);
  if(j.rawDirection&&j.rawDirection!==dir)j.rawExit=null;
  j.rawDirection=dir;
  const crosses=m=>(m-prev.m)*dir>0&&(fix.m-m)*dir>=0;
  const at=m=>Math.round(prev.at+dt*(m-prev.m)/delta);
  const selectedTrack=track=>!j.config?.way||String(track)[0]===String(j.config.way);
  const signals=rawObjects.filter(o=>o.type===1&&o.sector===fix.sector&&o.track&&selectedTrack(o.track)&&trackDirection(o.track)===dir&&finite(o.coordinate)&&crosses(o.coordinate));
  const grouped=new Map();
  for(const o of signals){const k=Math.round(o.coordinate);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(o);}
  const candidates=[];
  for(const [key,stations] of index)if(key.startsWith(fix.sector+'|')&&selectedTrack(key.split('|')[1])&&trackDirection(key.split('|')[1])===dir)for(const st of stations){
   for(const [kind,signal,m] of [['arrival',st.input,st.entry],['departure',st.exit,st.end]]){
    const point=signal?.m??m;if(crosses(point))candidates.push({kind,station:st.name,signal:signal?.name||null,m:point,track:st.track,at:at(point)});
   }
  }
  const passGroups=new Map();
  for(const x of candidates){const k=x.kind+'|'+stationNameKey(x.station);if(!passGroups.has(k))passGroups.set(k,[]);passGroups.get(k).push(x);}
  const observations=[];
  for(const [m,list] of grouped)observations.push({kind:'signalObserved',at:at(m),m,sector:fix.sector,signals:[...new Set(list.map(x=>x.name+' (путь '+x.track[0]+')'))],reason:'Проследование по GPS-карте выбранного пути; расчётное время'});
  for(const list of passGroups.values()){
   const x=list[0],sig=[...new Set(list.map(x=>x.signal).filter(Boolean))];
   const tracks=[...new Set(list.map(x=>x.track))];
   const eligible=[...index.keys()].filter(k=>k.startsWith(fix.sector+'|')&&selectedTrack(k.split('|')[1])&&trackDirection(k.split('|')[1])===dir);
   const unique=eligible.length===1&&tracks.length===1&&sig.length===1;
   observations.push({kind:unique?x.kind:'stationPass',at:x.at,station:x.station,m:x.m,sector:fix.sector,signal:unique?sig[0]:null,signals:sig,passKind:x.kind,estimated:true,timeBounds:[prev.at,fix.at],reason:unique?'Расчёт по GPS выбранного пути':'Проследование по GPS; точный сигнал не подтверждён'});
  }
  observations.sort((a,b)=>a.at-b.at);
  for(const x of observations){
   if(j.events.some(e=>e.kind===x.kind&&e.sector===x.sector&&e.m===x.m&&Math.abs(e.at-x.at)<30000&&e.passKind===x.passKind))continue;
   if(x.kind==='departure')j.rawExit=x;
   if(x.kind==='arrival'){
    const d=j.rawExit,n=d&&normFor(norms,d.station,x.station);
    if(d&&d.station!==x.station&&finite(n)&&x.at>d.at)event(j,'leg',{from:d.station,to:x.station,at:d.at,end:x.at,duration:x.at-d.at,normMinutes:n,exitSignal:d.signal,inputSignal:x.signal,estimated:true});
    j.rawExit=null;
   }
   event(j,x.kind,Object.fromEntries(Object.entries(x).filter(([k])=>k!=='kind')));
  }
 }
 function park(){
  sync();const j=active();if(!j)return true;
  const at=Math.max(j.startedAt,j.lastReceivedAt||0,j.lastFix?.at||0,j.last?.time||0,j.events.at(-1)?.at||0);
  const parked={...j,endedAt:at,interrupted:true,events:[...j.events,{kind:'interrupted',at}]};
  const prev=db.trips;db.trips=[parked,...prev.filter(t=>t.id!==j.id)];db.active=null;
  if(persist())return true;db.trips=prev;db.active=j;return false;
 }
 function finish(at=Date.now()){
  sync();const j=active();if(!j)return false;
  if(j.config?.rawOnly){j.endedAt=at;event(j,'finish',{at});db.trips.unshift(j);db.active=null;if(persist())return true;db.trips.shift();db.active=j;j.endedAt=null;j.events.pop();return false;}
  if(j.config?.rawGPS){
   const last=j.lastFix||null;
   closeRawStop(j,true);
   if(j.lastSample&&j.gpsSamples?.at(-1)?.[0]!==j.lastSample[0])j.gpsSamples.push(j.lastSample);
   j.destination={name:last?.station||null,at:last?.at??null};
   event(j,'finish',{at,station:last?.station||null,observedAt:last?.at??null});
   j.endedAt=at;db.trips.unshift(j);db.active=null;
   if(persist())return true;
   db.trips.shift();db.active=j;j.endedAt=null;j.events.pop();delete j.destination;return false;
  }
  if(j.last&&at-j.last.time>MAX_GAP)gap(j,at,'Нет свежих GPS-данных к окончанию записи');
  const terminalStop=j.stop&&j.last&&(j.stop.lastStillAt??j.stop.at)-j.stop.at>=STOP_MIN&&sameStation(j.stop.station,j.station)?j.stop.at:null;
  if(j.stop&&j.last){saveStop(j,j.stop,true);j.stop=null;}
  if(j.pending)event(j,'unfinished',{from:j.pending.station.name,at:j.pending.at,reason:'Входной светофор следующей станции не зафиксирован'});
  const final=j.station;
  // Distinguish pressing End from an observed arrival or stop.
  event(j,'finish',{at,station:final?.name||null,arrivalAt:terminalStop??(j.station&&sameStation(j.station,j.lastArrival)?j.lastArrival.at:null),arrivalKind:terminalStop!==null?'stop':'input'});
  j.endedAt=at;j.last=null;j.pending=null;j.stop=null;
  db.trips.unshift(j);db.active=null;persist();return true;
 }
 function seed(j,p,stations){
  j.last=p;j.inGap=false;j.bridgeFrom=null;
  const st=stationAt(stations,p.m);
  j.station=st;
  const stationVisit=visitFor(j,st,p);
  if(st&&!j.origin){
   j.origin={name:st.name,at:p.time};j.initialStation=st;j.originFix=p;
   event(j,'origin',{station:st.name,at:p.time,reason:'Станция определена по GPS'});
  }
  if(st&&!j.departedAt&&j.origin?.name===st.name&&!j.events.some(e=>e.kind==='movement')){j.initialStation=st;j.originFix=p;}
  if((j.departedAt||j.events.some(e=>e.kind==='movement'))&&p.speed!==null&&p.speed<=STOP_SPEED)j.stop={station:st,stationVisit,at:p.time,lastStillAt:p.time,m:p.m,sector:p.sector,track:p.track};
 }
 function update(sample){
  sync();const j=active();if(!j||j.config?.rawGPS)return;
  const p={m:n(sample.m),sector:n(sample.sector),track:String(sample.track),time:n(sample.time),accuracy:n(sample.accuracy),speed:finite(sample.speed)?sample.speed:null};
  if(![p.m,p.sector,p.time,p.accuracy].every(Number.isFinite)||p.accuracy>MAX_ACCURACY||p.accuracy<0||p.time<j.startedAt){if(j.last)gap(j,Date.now(),'Нет надёжной GPS-координаты');persist(true);return}
  const stations=index.get(p.sector+'|'+p.track)||[];
  if(!stations.length){if(j.last)gap(j,p.time,'Нет границ станций для этого пути');persist(true);return}
  let prev=j.last,estimated=false;
  if(prev&&p.time<=prev.time)return;
  if(prev&&(prev.sector!==p.sector||prev.track!==p.track||p.time-prev.time>MAX_GAP||Math.abs(p.m-prev.m)>Math.max(100,(p.time-prev.time)*.09+prev.accuracy+p.accuracy))){
   gap(j,p.time,prev.sector!==p.sector?'Смена участка GPS-карты':prev.track!==p.track?'Изменение пути или направления':'Разрыв GPS-данных');prev=null;
  }
  if(!prev){
   const before=j.bridgeFrom;
   if(before&&p.time<=before.time)return;
   if(before)event(j,'gpsResume',{at:p.time,fromFix:before,toFix:p,canEstimate:canBridgeSignals(before,p)});
   if(!canBridgeSignals(before,p)){
    const st=stationAt(stations,p.m);
    if(before&&st&&(!j.lastArrival||!sameStation(j.lastArrival,st))&&!sameStation(st,stationAt(index.get(before.sector+'|'+before.track)||[],before.m))){
     const token=st.key+'|entry';
     if(!j.events.some(e=>e.token===token)){
      if(j.pending&&!sameStation(j.pending.station,st))event(j,'unknownLeg',{from:j.pending.station.name,to:st.name,at:p.time,reason:'Входной проследован при разрыве GPS; точное время неизвестно'});
      j.pending=null;j.lastArrival={...st,at:null};event(j,'arrival',{station:st.name,at:null,observedAt:p.time,signal:st.input?.name||null,token,reason:'GPS восстановлен внутри станции; время входного неизвестно'});
     }
    }
    seed(j,p,stations);persist(true);return;
   }
   prev=before;estimated=true;j.bridgeFrom=null;
  }
  const dt=p.time-prev.time,delta=p.m-prev.m,direction=trackDirection(p.track);
  if(delta*direction<-Math.max(80,p.accuracy+prev.accuracy)){
   gap(j,p.time,'Движение не соответствует выбранному направлению');seed(j,p,stations);persist(true);return;
  }
  const speed=p.speed??Math.abs(delta)/dt*3600;
  // Start time is the first confirmed movement after the start button, not the button time.
  if(!estimated&&j.initialStation&&j.originFix&&!j.departedAt&&!j.events.some(e=>e.kind==='movement')){
   const f=j.originFix,progress=(p.m-f.m)*direction;
   if(progress>=Math.max(12,f.accuracy+p.accuracy)&&speed>=MOVE_SPEED){
    const at=Math.max(j.startedAt,prev.time);j.departedAt=at;
    event(j,'movement',{station:j.initialStation.name,at,reason:'Начало движения подтверждено изменением GPS-координаты'});j.initialStation=null;j.originFix=null;j.stop=null;
   }else if(speed<=STOP_SPEED&&Math.abs(delta)<=Math.max(p.accuracy,prev.accuracy,5)){j.originFix=p;}
  }
  const crossings=[];
  if(delta*direction>0){
   const crosses=m=>(m-prev.m)*direction>0&&(p.m-m)*direction>=0;
   const timeAt=m=>Math.round(prev.time+dt*(m-prev.m)/delta);
   for(const st of stations){
    const inputM=st.input?.m??st.entry;if(crosses(inputM))crossings.push({kind:'entry',st,m:inputM,at:timeAt(inputM)});
    if(st.exit&&crosses(st.exit.m))crossings.push({kind:'exit',st,m:st.exit.m,at:timeAt(st.exit.m)});
    // A missing exit is recorded as unknown, never as a signal crossing.
    if(!st.exit&&crosses(st.end))crossings.push({kind:'unknownExit',st,m:st.end,at:timeAt(st.end)});
   }
   crossings.sort((a,b)=>(a.m-b.m)*direction);
  }
  for(const c of crossings){
   const st=c.st;
   const estimation=estimated?{estimated:true,timeBounds:[prev.time,p.time],reason:'Расчёт по координатам до и после разрыва GPS'}:{};
   // Hysteresis: each crossing is accepted once for a given station/track within a continuous run.
   const token=st.key+'|'+c.kind;
   if(j.events.some(e=>e.token===token))continue;
   if(c.kind==='entry'){
    closeStop(j,c.at);
    if(j.pending&&!sameStation(j.pending.station,st)){
     const sameSector=j.pending.station.sector===st.sector&&j.pending.station.track===st.track;
     const localNext=sameSector&&stations[stations.findIndex(s=>s.key===j.pending.station.key)+1]?.key===st.key;
     const configuredNext=j.pending.station.track===st.track&&routeLegs(norms,j.config).some(x=>pairKey(x.from,x.to)===pairKey(j.pending.station.name,st.name));
     if(st.input&&c.at>=j.pending.at&&(localNext||configuredNext))event(j,'leg',{from:j.pending.station.name,to:st.name,at:j.pending.at,end:c.at,duration:c.at-j.pending.at,normMinutes:normFor(norms,j.pending.station.name,st.name,j.config.route),exitSignal:j.pending.signal,inputSignal:st.input.name,...(j.pending.hadGap?{recovered:true}:{}),...((j.pending.estimated||estimated)?{estimated:true,exitBounds:j.pending.timeBounds??null,inputBounds:estimated?[prev.time,p.time]:null}:{})});
     else event(j,'unknownLeg',{from:j.pending.station.name,to:st.name,at:c.at,reason:st.input?'Не подтверждена последовательность станций':'Входной светофор не определён'});
    }else if(j.lastArrival&&!sameStation(j.lastArrival,st))event(j,'unknownLeg',{from:j.lastArrival.name,to:st.name,at:c.at,reason:'Выходной светофор или непрерывность GPS не подтверждены'});
    j.pending=null;j.station=st;j.lastArrival={...st,at:st.input?c.at:null};
    event(j,'arrival',{station:st.name,at:st.input?c.at:null,observedAt:c.at,signal:st.input?.name||null,token,...(st.input?estimation:{})});
   }else{
    closeStop(j,c.at);
    if(c.kind==='exit'){
     if(j.pending&&!sameStation(j.pending.station,st))event(j,'unfinished',{from:j.pending.station.name,at:j.pending.at,reason:'Следующий входной сигнал не зафиксирован'});
     event(j,'departure',{station:st.name,at:c.at,signal:st.exit.name,token,...estimation});
     j.pending={station:st,at:c.at,signal:st.exit.name,...estimation};
    }else{event(j,'unknownDeparture',{station:st.name,at:c.at,reason:'Выходной светофор не определён',token});j.pending=null}
    j.station=null;j.initialStation=null;
   }
  }
  if(estimated){seed(j,p,stations);persist(true);return;}
  const st=stationAt(stations,p.m);
  const stationVisit=visitFor(j,st,p);
  const samePlace=j.stop&&(st?sameStation(j.stop.station,st):!j.stop.station&&j.stop.sector===p.sector&&j.stop.track===p.track)&&Math.abs(p.m-(j.stop.m??p.m))<=Math.max(35,p.accuracy+prev.accuracy);
  // A minute of continuous stationary fixes confirms each stop. Station stops merge within one visit.
  const stationary=p.speed!==null?p.speed>=0&&p.speed<=STOP_SPEED:Math.abs(delta)<=Math.min(2,dt*STOP_SPEED/3600);
  const stable=j.stop&&Math.abs(p.m-j.stop.m)<=Math.min(10,Math.max(3,p.accuracy));
  if(j.stop&&(!samePlace||!stable||!stationary))closeStop(j,p.time,!stationary&&(speed>=MOVE_SPEED||Math.abs(delta)>Math.max(12,p.accuracy+prev.accuracy)));
  if((j.departedAt||j.events.some(e=>e.kind==='movement'||e.kind==='departure'))&&stationary){if(!j.stop)j.stop={station:st,stationVisit,at:p.time,lastStillAt:p.time,m:p.m,sector:p.sector,track:p.track};else j.stop.lastStillAt=p.time;}
  j.station=st;j.last=p;persist(true);
 }
 return {
  demo:()=>{sync();const id='demo-vih-taishet-odd-empty-v1';if(db.trips.some(t=>t.id===id))return id;const demo={"id":"demo-vih-taishet-odd-empty-v1","test":true,"startedAt":1795392000000,"endedAt":1795414140000,"config":{"route":"vih-taishet","way":1,"even":false,"trainCategory":"empty"},"origin":{"name":"Вихоревка","at":1795392000000},"departedAt":1795392120000,"events":[{"kind":"start","at":1795392000000},{"kind":"origin","station":"Вихоревка","at":1795392000000},{"kind":"movement","station":"Вихоревка","at":1795392120000,"reason":"Тест: начало движения через 2 минуты после запуска записи"},{"kind":"departure","station":"Вихоревка","at":1795392300000,"signal":"Условный выходной"},{"kind":"leg","from":"Вихоревка","to":"Турма","at":1795392300000,"end":1795393860000,"duration":1560000,"normMinutes":27,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Турма","at":1795393860000,"signal":"Условный входной","observedAt":1795393860000},{"kind":"stop","station":"Турма","at":1795393920000,"end":1795394340000,"duration":420000,"comment":""},{"kind":"departure","station":"Турма","at":1795394460000,"signal":"Условный выходной"},{"kind":"leg","from":"Турма","to":"Огневка","at":1795394460000,"end":1795396020000,"duration":1560000,"normMinutes":24,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Огневка","at":1795396020000,"signal":"Условный входной","observedAt":1795396020000},{"kind":"departure","station":"Огневка","at":1795396200000,"signal":"Условный выходной"},{"kind":"leg","from":"Огневка","to":"Торея","at":1795396200000,"end":1795397340000,"duration":1140000,"normMinutes":21,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Торея","at":1795397340000,"signal":"Условный входной","observedAt":1795397340000},{"kind":"departure","station":"Торея","at":1795397520000,"signal":"Условный выходной"},{"kind":"leg","from":"Торея","to":"Кешево","at":1795397520000,"end":1795398840000,"duration":1320000,"normMinutes":20,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Кешево","at":1795398840000,"signal":"Условный входной","observedAt":1795398840000},{"kind":"departure","station":"Кешево","at":1795399020000,"signal":"Условный выходной"},{"kind":"stop","station":null,"m":177400,"track":"1","at":1795399680000,"end":1795400220000,"duration":540000,"comment":"Тестовая остановка на перегоне Кешево — Таргиз"},{"kind":"leg","from":"Кешево","to":"Таргиз","at":1795399020000,"end":1795400940000,"duration":1920000,"normMinutes":22,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Таргиз","at":1795400940000,"signal":"Условный входной","observedAt":1795400940000},{"kind":"departure","station":"Таргиз","at":1795401120000,"signal":"Условный выходной"},{"kind":"leg","from":"Таргиз","to":"Изыкан","at":1795401120000,"end":1795401720000,"duration":600000,"normMinutes":10,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Изыкан","at":1795401720000,"signal":"Условный входной","observedAt":1795401720000},{"kind":"departure","station":"Изыкан","at":1795401900000,"signal":"Условный выходной"},{"kind":"leg","from":"Изыкан","to":"Чуна","at":1795401900000,"end":1795402620000,"duration":720000,"normMinutes":11,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Чуна","at":1795402620000,"signal":"Условный входной","observedAt":1795402620000},{"kind":"stop","station":"Чуна","at":1795402680000,"end":1795403400000,"duration":720000,"comment":"Тестовая стоянка 12 минут"},{"kind":"departure","station":"Чуна","at":1795403520000,"signal":"Условный выходной"},{"kind":"leg","from":"Чуна","to":"Сосновые Родники","at":1795403520000,"end":1795404180000,"duration":660000,"normMinutes":11,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Сосновые Родники","at":1795404180000,"signal":"Условный входной","observedAt":1795404180000},{"kind":"departure","station":"Сосновые Родники","at":1795404360000,"signal":"Условный выходной"},{"kind":"leg","from":"Сосновые Родники","to":"Новочунка","at":1795404360000,"end":1795404960000,"duration":600000,"normMinutes":11,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Новочунка","at":1795404960000,"signal":"Условный входной","observedAt":1795404960000},{"kind":"departure","station":"Новочунка","at":1795405140000,"signal":"Условный выходной"},{"kind":"leg","from":"Новочунка","to":"Разъезд № 9","at":1795405140000,"end":1795405680000,"duration":540000,"normMinutes":9,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Разъезд № 9","at":1795405680000,"signal":"Условный входной","observedAt":1795405680000},{"kind":"departure","station":"Разъезд № 9","at":1795405860000,"signal":"Условный выходной"},{"kind":"leg","from":"Разъезд № 9","to":"Парчум","at":1795405860000,"end":1795406460000,"duration":600000,"normMinutes":9,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Парчум","at":1795406460000,"signal":"Условный входной","observedAt":1795406460000},{"kind":"departure","station":"Парчум","at":1795406640000,"signal":"Условный выходной"},{"kind":"leg","from":"Парчум","to":"Невельская","at":1795406640000,"end":1795409100000,"duration":2460000,"normMinutes":40,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Невельская","at":1795409100000,"signal":"Условный входной","observedAt":1795409100000},{"kind":"departure","station":"Невельская","at":1795409280000,"signal":"Условный выходной"},{"kind":"leg","from":"Невельская","to":"Топорок","at":1795409280000,"end":1795409760000,"duration":480000,"normMinutes":8,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Топорок","at":1795409760000,"signal":"Условный входной","observedAt":1795409760000},{"kind":"stop","station":"Топорок","at":1795409820000,"end":1795410180000,"duration":360000,"comment":""},{"kind":"departure","station":"Топорок","at":1795410300000,"signal":"Условный выходной"},{"kind":"leg","from":"Топорок","to":"Акульшет","at":1795410300000,"end":1795412400000,"duration":2100000,"normMinutes":37,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Акульшет","at":1795412400000,"signal":"Условный входной","observedAt":1795412400000},{"kind":"departure","station":"Акульшет","at":1795412580000,"signal":"Условный выходной"},{"kind":"leg","from":"Акульшет","to":"Тайшет","at":1795412580000,"end":1795413960000,"duration":1380000,"normMinutes":22,"exitSignal":"Условный выходной","inputSignal":"Условный входной"},{"kind":"arrival","station":"Тайшет","at":1795413960000,"signal":"Условный входной","observedAt":1795413960000},{"kind":"finish","station":"Тайшет","at":1795414140000,"arrivalAt":1795414080000,"arrivalKind":"stop"}],"last":null,"pending":null,"stop":null,"station":null,"initialStation":null,"originFix":null,"lastArrival":null,"inGap":false};db.trips.unshift(demo);if(!persist()){db.trips=db.trips.filter(t=>t.id!==id);return null}return id},
  begin,finish,park,update,sync,report:j=>tripReportRows(j,norms),active:()=>!!active(),current:()=>active(),latest:()=>active()||db.trips[0]||null,
  history:()=>db.trips.slice(),remove:id=>{sync();const previous=db.trips;if(!previous.some(t=>t.id===id))return false;db.trips=previous.filter(t=>t.id!==id);if(persist())return true;db.trips=previous;return false;},error:()=>error,configure:objects=>{rawObjects=objects||[];index=buildTripStations(rawObjects)},
  audit:config=>{if(!config)return [];const track=config.way===1?(config.even?'1n':'1'):(config.even?'2':'2n');const corridor=tripGpsCorridor(config);const names=new Set(routeLegs(norms,config).flatMap(x=>[stationNameKey(x.from),stationNameKey(x.to)]));if(!names.size&&!corridor)return [];return rawObjects.filter(o=>o.type===2&&o.track===track&&(!names.size||names.has(stationNameKey(o.name)))&&(!corridor||corridor.has(o.sector)&&o.coordinate/1000>=corridor.get(o.sector)[0]&&o.coordinate/1000<=corridor.get(o.sector)[1])).map(o=>{const s=(index.get(o.sector+'|'+track)||[]).find(s=>s.entry===o.coordinate&&stationNameKey(s.name)===stationNameKey(o.name));return {station:o.name,sector:o.sector,track,coordinate:o.coordinate,length:o.length,input:s?.input??null,exit:s?.exit??null,issue:!s?'Нет полной границы станции':!s.input||!s.exit?'Не определён входной или выходной':null}})},
  setNorms:records=>{norms=Array.isArray(records)?records:[]},
  norm:(from,to,route)=>normFor(norms,from,to,route),
  setDuty:(tripId,on,off)=>{sync();const j=[db.active,...db.trips].find(t=>t?.id===tripId);if(!j||(on!==null&&!finite(on))||(off!==null&&!finite(off))||(finite(on)&&finite(off)&&off<on))return false;const old=[j.signOnAt,j.signOffAt];j.signOnAt=on;j.signOffAt=off;if(persist())return true;[j.signOnAt,j.signOffAt]=old;return false;},
  edit:(tripId,rowIndex,patch)=>{
   sync();const j=[db.active,...db.trips].find(t=>t?.id===tripId),e=j?.events[rowIndex];if(!e)return false;
   const next={...e};
   if(Object.hasOwn(patch,'comment'))next.comment=String(patch.comment).slice(0,2000);
   for(const k of ['at','end','arrivalAt'])if(Object.hasOwn(patch,k)){if(patch[k]!==null&&!finite(patch[k]))return false;next[k]=patch[k];}
   if(finite(next.at)&&finite(next.end)&&next.end<next.at)return false;
   if(next.kind==='leg'||next.kind==='stop')next.duration=finite(next.at)&&finite(next.end)?next.end-next.at:null;
   if(Object.hasOwn(patch,'at')||Object.hasOwn(patch,'end')||Object.hasOwn(patch,'arrivalAt'))next.edited=true;
   j.events[rowIndex]=next;return persist();
  },
  recordFix:(position,match)=>{const j=active();if(!j)return;const c=position?.coords,t=position?.timestamp||Date.now();if(!c||!finite(c.latitude)||!finite(c.longitude)||!finite(t))return;
   if(j.config?.rawOnly){
    if(t<j.startedAt||j.lastReceivedAt>=t)return;
    const fix={at:t,lat:c.latitude,lon:c.longitude,accuracy:finite(c.accuracy)?c.accuracy:null,speed:finite(c.speed)?c.speed:null,heading:finite(c.heading)?c.heading:null,altitude:finite(c.altitude)?c.altitude:null,altitudeAccuracy:finite(c.altitudeAccuracy)?c.altitudeAccuracy:null};
    const sample=[t,Math.round(c.latitude*1e6)/1e6,Math.round(c.longitude*1e6)/1e6,fix.accuracy,null,null,fix.speed,fix.heading,null,fix.altitude,fix.altitudeAccuracy];
    (j.gpsSamples||(j.gpsSamples=[])).push(sample);j.lastReceivedAt=t;j.firstFix??=fix;j.lastFix=fix;rawDirty=true;if(Date.now()-lastRawSave>=5000)persist(true);return;
   }
   if(j.config?.rawGPS){
    if(t<j.startedAt||j.lastReceivedAt>=t)return;
    j.lastReceivedAt=t;
    const reliable=finite(c.accuracy)&&c.accuracy>=0&&c.accuracy<=MAX_ACCURACY;
    const mapped=reliable&&finite(match?.km)&&finite(match?.sector)&&finite(match?.distance)&&match.distance<=100;
    let station=null;
    if(mapped){
     const names=new Map();
     for(const [key,stations] of index)if(key.startsWith(match.sector+'|')&&(!j.config?.way||key.split('|')[1][0]===String(j.config.way)))for(const st of stations)if(match.km*1000>=st.low&&match.km*1000<=st.high)names.set(stationNameKey(st.name),st.name);
     if(names.size===1)station=names.values().next().value;
    }
    const fix={at:t,lat:c.latitude,lon:c.longitude,accuracy:finite(c.accuracy)?c.accuracy:null,sector:mapped?match.sector:null,m:mapped?Math.round(match.km*1000):null,station};
    const a=j.gpsSamples||(j.gpsSamples=[]);
    const sample=[t,Math.round(c.latitude*1e6)/1e6,Math.round(c.longitude*1e6)/1e6,fix.accuracy,fix.sector,fix.m,finite(c.speed)?c.speed:null,finite(c.heading)?c.heading:null,station];
    const previous=j.lastFix,changed=reliable&&(!previous||previous.station!==station);
    if(!a.length||t-a[a.length-1][0]>=10000||changed||j.rawGap)a.push(sample);
    j.lastSample=sample;
    if(j.rawGap&&reliable)event(j,'gpsResume',{at:t});
    if(reliable){
     if(!j.firstFix){j.firstFix=fix;j.origin={name:station,at:t};event(j,'origin',{at:t,station});}
     if(changed&&station)event(j,'stationObserved',{at:t,station});
     observeRaw(j,fix,c);
     j.rawGap=false;j.lastFix=fix;
    }
    persist(true);return;
   }
   const a=j.gpsSamples||(j.gpsSamples=[]),step=j.gpsSampleInterval||10000;if(a.length&&t-a[a.length-1][0]<step)return;
   if(a.length>=2500){j.gpsSamples=a.filter((_,i)=>i%2===0);j.gpsSampleInterval=step*2;}
   j.gpsSamples.push([t,Math.round(c.latitude*1e6)/1e6,Math.round(c.longitude*1e6)/1e6,finite(c.accuracy)?Math.round(c.accuracy):null,match?.sector??null,finite(match?.km)?Math.round(match.km*1000):null]);persist(true);
  },
  useRawCapture:()=>{const j=active();if(!j)return false;if(j.config?.rawOnly)return true;j.config={...j.config,rawGPS:true,rawOnly:true,sampleFormat:j.gpsSamples?.length?1:2};return persist(true)},
  checkpoint:()=>!(rawDirty||error)||persist(true),
  interrupt:(reason,at=Date.now())=>{sync();const j=active();if(j?.config?.rawOnly){if(j.events.at(-1)?.kind!=='gap'||j.lastReceivedAt>j.events.at(-1).at){event(j,'gap',{at,reason});rawDirty=true;persist(true);}return;}if(j?.config?.rawGPS){if(!j.rawGap){j.rawGap=true;closeRawStop(j,true);j.rawExit=null;event(j,'gap',{at,reason});persist(true);}return;}if(j&&j.last){gap(j,at,reason);persist(true)}},
  persist
 };
}
export function tripTable(j,escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),getNorm=()=>null){
 if(!j)return '<p>Нет записанных поездок.</p>';
 const time=t=>finite(t)?new Date(t).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}):'—';
 const duration=ms=>finite(ms)?String(Math.round(ms/60000))+' мин':'—';
 const rows=[];
 const pencil='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 5 5M4 20l4-1 12-12-4-4L4 15z"/></svg>';
 const message='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H9l-5 4zM8 8h8m-8 4h5"/></svg>';
 let i=-1;
 const add=(place,kind,at,end=null,ms=null,detail='',e={},norm=null)=>{const diff=finite(ms)&&finite(norm)?Math.round(ms/60000)-norm:null;const minutes=duration(ms)+(diff===null?'':(' ('+(diff>0?'+':'')+diff+' мин)'));const controls=i<0?'':'<button type="button" class="trip-row-icon" data-action="trip-edit" data-id="'+i+'" aria-label="Редактировать запись" title="Редактировать">'+pencil+'</button><button type="button" class="trip-row-icon'+(e.comment?' has-comment':'')+'" data-action="trip-comment" data-id="'+i+'" aria-label="Комментарий" title="Комментарий">'+message+'</button>';rows.push('<tr><td>'+escape(place||'—')+'</td><td>'+escape(kind)+(detail?'<small>'+escape(detail)+'</small>':'')+(e.edited?'<small>Время исправлено вручную</small>':'')+(e.comment?'<small class="trip-comment-text">'+escape(e.comment)+'</small>':'')+'</td><td>'+escape(time(at))+'</td><td>'+escape(time(end))+'</td><td>'+escape(minutes)+(finite(norm)?'<small>Норма '+norm+' мин</small>':'')+'</td><td class="trip-row-actions">'+controls+'</td></tr>')};
 for(const e of j.events){i++;
  switch(e.kind){
   case 'start':case 'origin':break;
   case 'movement':add(e.station,'Отправление с начальной станции',e.at,null,null,e.reason,e);break;
   case 'departure':add(e.station,'Выходной',e.at,null,null,e.signal,e);break;
   case 'arrival':add(e.station,'Входной',e.at,null,null,e.signal||'Не определён',e);break;
   case 'leg':add(e.from+' → '+e.to,'Время хода',e.at,e.end,e.duration,e.exitSignal+' → '+e.inputSignal,e,e.normMinutes??getNorm(e.from,e.to,j.config?.route));break;
   case 'stop':add(e.station||locationLabel(e.m),e.station?'Стоянка на станции':'Стоянка на перегоне',e.at,e.end,e.duration,e.incomplete?(e.reason||'После последней точки GPS данных нет'):'',e);break;
   case 'gap':add('—','Разрыв записи',e.at,null,null,e.reason,e);break;
   case 'unknownLeg':add(e.from+' → '+e.to,'Время хода не определено',e.at,null,null,e.reason,e);break;
   case 'unknownDeparture':add(e.station,'Выходной не определён',e.at,null,null,e.reason,e);break;
   case 'unfinished':add(e.from,'Незавершённый перегон',e.at,null,null,e.reason,e);break;
   case 'finish':add(e.station,e.station?'Прибытие на конечную станцию':'Окончание записи',e.arrivalAt??(e.station?null:e.at),null,null,e.station?(e.arrivalKind==='stop'?'По остановке':'По входному светофору'):'Конечная станция не определена',e);break;
  }
 }
 i=-1;
 if(!j.endedAt&&j.stop&&j.last&&(j.stop.lastStillAt??j.stop.at)-j.stop.at>=STOP_MIN)add(j.stop.station?.name||locationLabel(j.stop.m),'Стоянка продолжается',j.stop.at,null,j.last.time-j.stop.at);
 return '<p class="trip-summary">'+(j.test?'ТЕСТОВАЯ ПОЕЗДКА — Вихоревка → Тайшет · порожний грузовой · нечётное направление':(j.endedAt?'Поездка завершена':'● Идёт запись'))+' · '+escape(time(j.startedAt))+'</p>'+(j.test?'<p class="trip-note">Искусственный пример, не запись GPS. Нормы из таблицы проекта; остальные времена и светофорные события условные.</p>':'')+'<p class="trip-note">Московское время. Время хода — от выходного до входного, включая стоянки на перегоне. GPS-пропуски отмечены отдельно.</p><div class="trip-table-scroll"><table class="trip-table"><thead><tr><th>Станция / перегон</th><th>Событие</th><th>Прибытие / начало</th><th>Отправление / конец</th><th>Минуты (± норма)</th><th></th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}
