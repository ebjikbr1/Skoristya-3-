import '../consist.js';
import {createTripRecorder,tripTable,stationStopGroups,buildTripStations} from './trip-recorder.js';
import {gpsFormLegs,formValues} from './gps-running-form.js';
import {calculateFuelNorm} from './fuel.js';
import {calculateBrakes,gradients,axlePressures} from './brakes.js';
import {resolveSpeedSegments} from './speed-map.js';
import {effectiveData,dataHash,localReleaseAsset} from './effective-data.js';
import {sourcePage,sourceCoordinateSpeeds} from './source-map.js';
import {brakesForDirection} from './brake-map.js';
import {crossedSpeedBoundaries,tailFlashBlue} from './train-tail.js';
import {indexCrossings} from './crossings-map.js';
import {breakPlacesFor} from './break-places.js';
import {neutralInsertsFor} from './neutral-inserts.js';

import {storage as personal} from '../personal-storage.js';
let storageIssue='';try{await personal.ready}catch(e){storageIssue=e.message||String(e)}
function previewLoad(){if(storageIssue)return {version:1,active:null,trips:[]};let j;try{j=personal.readJournal()}catch(e){storageIssue=e.message||String(e);return {version:1,active:null,trips:[]}}if(!Array.isArray(j?.trips)||j.trips.some(t=>!t||!Array.isArray(t.events))||j.active&&!Array.isArray(j.active.events)){storageIssue='Не удалось прочитать журнал поездок прежнего формата';return {version:1,active:null,trips:[]}}return j}
function previewWrite(j,activeOnly=false){if(storageIssue)throw Error(storageIssue);personal.saveJournal(j,activeOnly)}
addEventListener('rail-personal-change',e=>{if(e.detail?.error){console.error(e.detail.error);const app=document.getElementById('app');let warning=document.getElementById('personalStorageError');if(!warning){warning=document.createElement('div');warning.id='personalStorageError';warning.setAttribute('role','alert');warning.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:99999;background:#ffd0b5;color:#421b00;padding:8px;text-align:center';document.body.append(warning)}warning.textContent='Ошибка сохранения: '+e.detail.error+'; не закрывайте приложение.'}});
function previewTable(j,escape,getNorm,report=false,reportRows=[]){
 if(!j)return '<p>Нет поездок</p>';
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 const clock=t=>finite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',hour12:false}).format(t):'—';
 const rows=[],events=(j.events||[]).map(e=>({...e}));
 const liveStop=!j.endedAt&&j.stop&&j.last&&(j.stop.lastStillAt??j.stop.at)-j.stop.at>=60000?j.stop:null;
 if(liveStop)events.push({kind:'stop',station:liveStop.station?.name||null,at:liveStop.at,end:liveStop.lastStillAt,m:liveStop.m,stationVisit:liveStop.stationVisit,incomplete:true,live:true});
 const groups=stationStopGroups(events),groupEnds=new Map(groups.map(g=>[g.last,g]));
 const recoveredByIndex=new Map(reportRows.filter(e=>e.recovered&&e.index>=0).map(e=>[e.index,e]));
 const legKinds=['leg','unknownLeg','unfinished'];
 const duration=e=>finite(e.at)&&finite(e.end)&&e.end>=e.at?e.end-e.at:null;
 const minutes=ms=>finite(ms)?Math.round(ms/60000):null;
 const diff=(v,n)=>v===null||n===null?'': ' ('+(v-n>0?'+':'')+(v-n)+' мин)';
 const norm=e=>e.normMinutes??getNorm(e.from,e.to,j.config?.route)??null;
 const coord=m=>finite(m)?(Math.floor(m/1000)+1)+' км '+(Math.floor((m%1000)/100)+1)+' пк':'—';
 const pencil='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 5 5M4 20l4-1 12-12-4-4L4 15z"/></svg>';
 const message='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H9l-5 4zM8 8h8m-8 4h5"/></svg>';
 const controls=(i,e)=>i<0?'':'<button type="button" class="trip-row-icon" data-action="trip-edit" data-id="'+i+'" aria-label="Редактировать">'+pencil+'</button><button type="button" class="trip-row-icon'+(e.comment?' has-comment':'')+'" data-action="trip-comment" data-id="'+i+'" title="'+escape(e.comment||'Комментарий')+'" aria-label="Комментарий">'+message+'</button>';
 const name=e=>[e.from,e.to].filter(Boolean).join(' — ');
 const segmentAt=(e,i)=>{const l=events.find(x=>x.kind==='leg'&&finite(x.at)&&finite(x.end)&&finite(e.at)&&e.at>=x.at&&e.at<=x.end);if(l)return name(l);const a=events.slice(0,i).reverse().find(x=>['departure','unknownDeparture','movement'].includes(x.kind));const b=events.slice(i+1).find(x=>x.kind==='arrival');return a&&b?a.station+' — '+b.station:''};
 const add=(e,i,type,place,label,at,end,ms,n=null)=>{const v=minutes(ms);rows.push('<tr class="journal-'+type+'"><td>'+escape(place||'—')+'</td><td>'+label+'</td><td>'+escape(clock(at))+'</td><td>'+escape(clock(end))+'</td><td>'+escape(v===null?'—':v+' мин'+diff(v,n))+'</td><td class="trip-row-actions">'+controls(i,e)+'</td></tr>')};
 if(report){
  for(const e of reportRows){const n=norm(e),v=e.kind==='leg'?minutes(duration(e)):null;rows.push('<tr class="journal-leg"><td>'+escape(name(e)||'—')+(n===null?' (—)':' ('+n+' мин)')+'</td><td>'+escape(v===null?'—':v+' мин'+diff(v,n))+(e.estimated?'<small>Расчётное · разрыв GPS</small>':e.recovered?'<small>По отметкам светофоров · разрыв GPS</small>':'')+'</td></tr>');}
  return '<div class="trip-table-scroll"><table class="trip-table report-table"><thead><tr><th>Перегон (норма)</th><th>Фактическое время</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
 }
 const firstMove=events.findIndex(e=>e.kind==='movement');
 const firstExit=events.findIndex((e,i)=>i>firstMove&&['departure','unknownDeparture'].includes(e.kind));
 let finishIndex=-1,finalEntry=-1;for(let i=events.length-1;i>=0;i--){if(events[i].kind==='finish'&&events[i].station&&finite(events[i].arrivalAt)){finishIndex=i;break;}}
 if(finishIndex>=0)for(let i=finishIndex-1;i>=0;i--){if(events[i].kind==='arrival'&&events[i].station===events[finishIndex].station){finalEntry=i;break;}}
 // Show station arrival/departure only for a visit with an actual stop.
 // Signal-crossing events remain untouched for the independent running-time calculations.
 const confirmedStop=e=>e.kind==='stop'&&!!e.station&&finite(e.at)&&((finite(e.end)&&e.end-e.at>=60000)||(e.incomplete&&!finite(e.end)&&finite(e.duration)&&e.duration>=60000));
 const arrivalIndices=events.map((e,i)=>e.kind==='arrival'?i:-1).filter(i=>i>=0);
 const visibleArrivals=new Set(),visibleDepartures=new Set();
 for(let v=0;v<arrivalIndices.length;v++){
  const i=arrivalIndices[v],end=arrivalIndices[v+1]??events.length,station=events[i].station;
  const stopped=events.slice(i,end).some(e=>confirmedStop(e)&&e.station===station)||(end===events.length&&liveStop?.station?.name===station);
  if(!stopped)continue;
  visibleArrivals.add(i);
  for(let k=i+1;k<end;k++)if(['departure','unknownDeparture'].includes(events[k].kind)&&events[k].station===station)visibleDepartures.add(k);
 }
 // A start at an identified origin remains a departure, not a passing-station row.
 if(firstMove<0&&j.origin?.name){
  const originExit=events.findIndex((e,i)=>i<(arrivalIndices[0]??events.length)&&['departure','unknownDeparture'].includes(e.kind)&&e.station===j.origin.name);
  if(originExit>=0)visibleDepartures.add(originExit);
 }
 events.forEach((original,i)=>{
  const e=recoveredByIndex.get(i)||original;
  const rowIndex=e.live||e.recovered&&original.kind!=='leg'?-1:i;
  switch(e.kind){
   case 'movement':add(e,i,'departure',e.station,'Отправление',null,e.at,null);break;
   case 'departure':case 'unknownDeparture':if(visibleDepartures.has(i)&&!(firstMove>=0&&i===firstExit&&events[firstMove].station===e.station))add(e,i,'departure',e.station,'Отправление',null,e.kind==='departure'||e.edited?e.at:null,null);break;
   case 'arrival':if(visibleArrivals.has(i)&&i!==finalEntry)add(e,i,'arrival',e.station,'Прибытие',e.at,null,null);break;
   case 'finish':if(e.station&&finite(e.arrivalAt)&&(e.arrivalKind==='stop'||visibleArrivals.has(finalEntry)))add(e,i,'arrival',e.station,'Прибытие',e.arrivalAt,null,null);break;
   case 'leg':case 'unknownLeg':case 'unfinished':add(e,rowIndex,'leg',name(e),'Время хода'+(e.estimated?'<small>Расчётное · разрыв GPS</small>':e.recovered?'<small>По отметкам светофоров · разрыв GPS</small>':''),e.kind==='leg'?e.at:null,e.kind==='leg'?e.end:null,e.kind==='leg'?duration(e):null,norm(e));break;
   case 'stop':if(!finite(e.at)||(!finite(e.end)&&!e.incomplete)||(finite(e.end)&&e.end<=e.at))break;add(e,rowIndex,'stop',e.station||[segmentAt(e,i),coord(e.m)].filter(Boolean).join(' · '),e.live?'Стоянка продолжается':e.incomplete?'Стоянка (до последней отметки)':'Стоянка',e.at,e.end,duration(e));break;
  }
  const g=groupEnds.get(i);if(g)add({},-1,'stop',g.station,'Итого по станции'+(g.incomplete?'<small>До последней отметки</small>':''),g.at,g.end,finite(g.end)?g.end-g.at:null);
 });
 return '<div class="trip-table-scroll"><table class="trip-table journal-table"><colgroup><col style="width:30%"><col style="width:19%"><col style="width:14%"><col style="width:14%"><col style="width:13%"><col style="width:10%"></colgroup><thead><tr><th>Станция / перегон</th><th>Событие</th><th>Приб.</th><th>Отпр.</th><th>Мин.</th><th></th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}
function previewBackup(){
 tripRecorder.checkpoint();tripRecorder.sync();const data={active:tripRecorder.current(),trips:tripRecorder.history()};const blob=new Blob([JSON.stringify({version:1,exportedAt:Date.now(),active:data.active,trips:data.trips,mapAudit:tripRecorder.audit(data.active?.config||data.trips[0]?.config)},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a .download='Скоростя-маршруты-'+new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
async function previewRestore(file){
 if(!file)return;
 if(tripRecorder.active())throw Error('Сначала сохраните незавершённую GPS-запись');
 const imported=JSON.parse(await file.text());
 if(imported?.version!==1||!Array.isArray(imported.trips)||!imported.trips.every(j=>typeof j.id==='string'&&Number.isFinite(j.startedAt)&&Number.isFinite(j.endedAt)&&Array.isArray(j.events)&&j.events.every(e=>e&&typeof e.kind==='string')))throw Error('Неверный файл журнала');
 const current=previewLoad(),map=new Map(current.trips.map(j=>[j.id,j]));
 for(const j of imported.trips)if(!map.has(j.id)&&current.active?.id!==j.id)map.set(j.id,j);
 const snapshot=imported.active;
 if(snapshot&&typeof snapshot.id==='string'&&Number.isFinite(snapshot.startedAt)&&Array.isArray(snapshot.events)&&snapshot.events.every(e=>e&&typeof e.kind==='string')&&!map.has(snapshot.id)&&current.active?.id!==snapshot.id){
  const at=Number.isFinite(imported.exportedAt)?imported.exportedAt:Math.max(snapshot.startedAt,snapshot.last?.time||snapshot.startedAt);
  const events=snapshot.events.slice();const stop=snapshot.stop;if(stop&&Number.isFinite(stop.lastStillAt)&&stop.lastStillAt-stop.at>=60000)events.push({kind:'stop',station:stop.station?.name||null,m:stop.m,at:stop.at,end:stop.lastStillAt,duration:stop.lastStillAt-stop.at,incomplete:true});
  map.set(snapshot.id,{...snapshot,events,endedAt:at,exportSnapshot:true,last:null,pending:null,stop:null});
 }
 current.trips=[...map.values()].sort((a,b)=>b.startedAt-a.startedAt);previewWrite(current);await personal.flush();tripRecorder.sync();
}

const STORAGE_KEY = 'trainnote-html-v1';
let storedState = null;
try { storedState = localStorage.getItem(STORAGE_KEY); } catch {}
const hadSaved = storedState !== null;
const initial = {
  days: [], limits: [], stations: [],
  tracker: { km: 0, sector: 0, way: 1, even: true, scale: 1, offset: 0, trainLength: 1000, trainLengthUnit: 'm', locoLength: 51, speed: null, speedPrecise: false, gps: false, satellites: null, lengthMode: 0, coordinateSimple: true, stopwatch: {running:false,startedAt:0,elapsed:0} },
  settings: { hourlyRate: 0, regionFactor: 0, northernFactor: 0, classBonus: 0, zoneBonus: 0, bamBonus: 0, tripExpenses: 0, restrictOveruse: false, fiveDayNorm: false, defaultSections: 3, counterDigits: 8, defaultGradient: 18, defaultPressure: 33, stationRecording: false, alertBefore: 800, alertSpeedChanges: true, showMapCoordinates: false, showCrossings: true, showSignals: true, showBrakes: true, showBreakPlaces: true, showNeutralInserts: true }
};
const clone = value => JSON.parse(JSON.stringify(value));
let state;
try { state = { ...clone(initial), ...JSON.parse(storedState || '{}') }; }
catch { state = clone(initial); }
state.tracker = { ...initial.tracker, ...state.tracker };
state.tracker.route ||= 'kor-vih';
state.tracker.trainCategory ||= 'freight';
const PROFILE_CHOICE_KEY='speeds2-profile-choice-v1';
function restoreProfileChoice(){
 try{const c=JSON.parse(localStorage.getItem(PROFILE_CHOICE_KEY)||'null');if(!c)return; if([1,2].includes(c.way))state.tracker.way=c.way;if(['freight','empty','passenger','18-100'].includes(c.trainCategory))state.tracker.trainCategory=c.trainCategory;if(typeof c.even==='boolean')state.tracker.even=c.even;if(typeof c.route==='string')state.tracker.route=c.route;}catch{}
}
function saveProfileChoice(){try{const {way,trainCategory,even,route}=state.tracker;localStorage.setItem(PROFILE_CHOICE_KEY,JSON.stringify({way,trainCategory,even,route}));}catch{}}
restoreProfileChoice();
let storedTracker=null;
try { storedTracker=JSON.parse(storedState||'{}').tracker; } catch {}
if(storedTracker?.trainLength!=null&&storedTracker.trainLengthUnit!=='m'){
  state.tracker.trainLength=Number(state.tracker.trainLength)===71?1000:Math.round(Number(state.tracker.trainLength||0)*14);
  state.tracker.trainLengthUnit='m';
}
const consist=globalThis.RailConsist;appSeriesInit();function appSeriesInit(){document.addEventListener('focusin',e=>{if(e.target.name==='consistSeries'&&e.target.closest('[data-form="tracker-settings"]'))consist.attachSeries(e.target);});}
function applyConsist(record=consist.read()){
  const c=consist.calc(record);
  if(c.metres===null)return false;
  const changed=state.tracker.trainLength!==c.metres||state.tracker.locoLength!==c.loco;
  state.tracker.trainLength=c.metres;
  state.tracker.trainLengthUnit='m';
  state.tracker.locoLength=c.loco;
  return changed;
}
applyConsist();
state.tracker.stopwatch={...initial.tracker.stopwatch,...state.tracker.stopwatch};
const tripRecorder=createTripRecorder({read:previewLoad,write:previewWrite});
let recordingEnabled=false;
const recording=()=>recordingEnabled&&tripRecorder.active();
let gpsSaveIssue='';let gpsFlushPending=false;
async function flushGPS(){if(gpsFlushPending)return;gpsFlushPending=true;try{await personal.flush();gpsSaveIssue='';document.getElementById('personalStorageError')?.remove()}catch(e){gpsSaveIssue=e.message||String(e)}finally{gpsFlushPending=false}}
const recordingError=()=>tripRecorder.error()||gpsSaveIssue;
fetch('../running-times.json').then(r=>r.ok?r.json():null).then(data=>{tripRecorder.setNorms(data?.records);if(modal?.type==='trip-route')refreshTripTable();if(screen==='tracker')requestProfilePaint()}).catch(()=>{});
const tripHtml=t=>previewTable(t,esc,tripRecorder.norm,!!modal?.report,tripRecorder.report(t));
function selectedTrip(){return [tripRecorder.current(),...tripRecorder.history()].find(t=>t?.id===modal?.tripId)||tripRecorder.latest()}
function refreshTripTable(){const table=document.getElementById('trip-table-host');if(table)table.innerHTML=tripHtml(selectedTrip())}

function tripHm(t){return Number.isFinite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',hour12:false}).format(t).replace(':','.'): '—';}
function tripDay(t){return Number.isFinite(t)?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric'}).format(t):'—';}
function tripSection(t){
 if(t.config?.rawGPS)return rawEndpoint(t.firstFix)+' — '+rawEndpoint(t.lastFix);
 const d=sourceMap?.routes?.[t.config?.route]?.tracks?.['2']?.freight?.direction;
 if(d)return t.config?.even?d.from+' — '+d.to:d.to+' — '+d.from;
 const start=t.origin?.name||t.events?.find(e=>e.station)?.station;
 const end=[...(t.events||[])].reverse().find(e=>e.station)?.station;
 return start&&end&&start!==end?start+' — '+end:(start||t.config?.route||'—');
}
// Resolve only endpoints on opening the journal, not during GPS recording.
let endpointMapSource=null,endpointStations=null,endpointCache=new WeakMap();
function rawEndpoint(f){
 if(!f)return 'Не определено';
 if(f.station)return f.station;
 if(Number.isFinite(f.m))return coordinateLabel(f.m/1000);
 if(!Number.isFinite(f.lat)||!Number.isFinite(f.lon)||!waypoints.length)return 'Не определено';
 if(!Number.isFinite(f.accuracy)||f.accuracy>100)return 'Нет точной координаты';
 if(endpointMapSource!==mapObjects){endpointMapSource=mapObjects;endpointStations=buildTripStations(mapObjects);endpointCache=new WeakMap();}
 if(endpointCache.has(f))return endpointCache.get(f);
 const match=projectGPS({coords:{latitude:f.lat,longitude:f.lon}});
 let name='Вне карты';
 if(match&&match.distance<=100){
   const m=Math.round(match.km*1000),names=new Map();
   for(const [key,stations] of endpointStations)if(key.startsWith(match.sector+'|'))for(const s of stations){
     if(m>=s.low&&m<=s.high)names.set(s.name.trim().toLocaleLowerCase('ru'),s.name);
   }
   name=names.size===1?[...names.values()][0]:coordinateLabel(m/1000);
 }
 endpointCache.set(f,name);return name;
}
function rawInterval(t){return tripDay(t.startedAt)+' '+tripHm(t.startedAt)+' — '+(t.endedAt?tripDay(t.endedAt)+' '+tripHm(t.endedAt)+(t.interrupted?' · прервана':''):recording()?'REC':'прервана');}
function tripHistoryCard(t){
 const start=t.config?.rawGPS?rawEndpoint(t.firstFix):t.origin?.name||t.events?.find(e=>e.kind==='movement')?.station||'Не определено';
 const end=t.config?.rawGPS?rawEndpoint(t.lastFix):t.destination?.name||t.events?.findLast(e=>e.kind==='finish')?.station||'Не определено';
 const label=tripDay(t.startedAt)+' '+tripHm(t.startedAt)+' · '+start+' — '+end+' · '+(t.endedAt?((tripDay(t.endedAt)!==tripDay(t.startedAt)?tripDay(t.endedAt)+' ':'')+tripHm(t.endedAt)):(recording()?'REC':'Прервана'))+(t.interrupted?' · Прервана':'');
 return '<div class="trip-history-row"><button class="trip-history-card" data-action="trip-history-open" data-id="'+esc(t.id)+'">'+esc(label)+'</button>'+(t.endedAt?'<button type="button" class="trip-history-delete" data-action="trip-history-delete" data-id="'+esc(t.id)+'" title="Удалить запись" aria-label="Удалить запись">🗑</button>':'')+'</div>';
}


function runningFormHtml(t,m){
 if(!t)return '<p>Запись не найдена.</p>';
 if(m.loading)return '<p role="status">Расчёт времени хода по GPS-карте…</p>';
 if(m.error)return '<p class="trip-note">'+esc(m.error)+'</p><button class="trip-menu-button" data-action="trip-running-form" data-id="'+esc(t.id)+'">Повторить расчёт</button>';
 const rows=formValues(t,m.analysis,m.way),filled=rows.filter(r=>Number.isFinite(r.fact)).length;
 const options=m.analysis?'<div class="run-form-options"><span>Путь для расчёта:</span>'+['auto','1','2'].map(w=>'<button class="'+(m.way===w?'action':'quiet')+'" data-action="trip-running-way" data-id="'+w+'">'+(w==='auto'?'Авто':w)+'</button>').join('')+'</div><p class="trip-note">GPS-точек на карте: '+m.analysis.mapped+' / '+m.analysis.total+'. ~ — расчёт по ближайшим GPS-точкам к границам станций только со стороны перегона (до 1 км). Жёлтый — удаление более 100 м. Если путь неоднозначен, выберите фактический путь.</p>':'';
 const cells=rows.map((r,i)=>{
  const fact=Number.isFinite(r.fact),late=fact&&r.fact>r.norm;
  return '<tr class="'+(fact?'run-filled':'')+'"><td>'+(i+1)+'</td><td>'+esc(r.from+' — '+r.to)+'</td><td>'+r.even+'</td><td>'+r.odd+'</td><td class="'+(late?'run-late':'')+'"'+(r.warning?' style="background:#ffe66b;color:#533900"':'')+'>'+ (fact?esc((r.estimated?'~':'')+r.fact):'')+'</td><td>'+esc(r.reason||'')+(r.issue?'<small class="run-issue">'+esc(r.issue)+'</small>':'')+'</td></tr>';
 }).join('');
 return '<div class="run-form-paper"><h3>Время хода по перегонам (Северный ход)</h3><p>'+esc(rawInterval(t))+' · Заполнено: '+filled+' из '+rows.length+'</p>'+options+'<table class="run-form-table"><thead><tr><th>№</th><th>Перегон</th><th>Чёт. напр., мин</th><th>Неч. напр., мин</th><th>Факт. время, мин</th><th>Причина невыполнения</th></tr></thead><tbody>'+cells+'</tbody></table><p class="trip-note">Время от конца границы предыдущей станции до начала границы следующей. Точки внутри станций исключаются. Пропуски GPS и стоянки на перегоне не сбрасывают расчёт. Пустая ячейка — недостаточно данных либо неоднозначный путь. Бланк только для просмотра, отдельно не сохраняется.</p></div>';
}
async function openRunningForm(t){
 if(!t)return;
 const raw=t.config?.rawOnly||t.config?.rawGPS&&!(t.events||[]).some(e=>e.kind==='leg'&&Number.isFinite(e.at)&&Number.isFinite(e.end)&&e.exitSignal&&e.inputSignal);
 openModal('trip-running-form',{tripId:t.id,way:'auto',loading:!!raw});
 if(!raw)return;
 const request=modal;
 try{
  if(!waypoints.length||!mapObjects.length)throw Error('GPS-карта ещё не загружена. Повторите расчёт после загрузки карты.');
  const analysis=await gpsFormLegs(t,waypoints,mapObjects);
  if(modal===request)openModal('trip-running-form',{tripId:t.id,way:'auto',analysis});
 }catch(e){if(modal===request)openModal('trip-running-form',{tripId:t.id,way:'auto',error:e.message||'Не удалось рассчитать время хода'});}
}

function tripDateInput(t){return typeof t==='number'&&Number.isFinite(t)?new Date(t+10800000).toISOString().slice(0,16):''}
function tripDateParse(v){return v?Date.parse(v+'+03:00'):null}
const embeddedBackground=window.parent!==window&&!!window.parent.__speedsProfileShell;
const resumeGps=(!embeddedBackground&&(document.body.dataset.start==='tracker'||state.tracker.gps===true||!hadSaved));
state.tracker.gps=false;
state.settings = { ...initial.settings, ...state.settings };
state.days ||= []; state.limits ||= []; state.stations ||= [];
state.calculator ||= {}; state.brakes ||= {};
let screen = embeddedBackground?'trip-only':document.body.dataset.start==='tracker'?'tracker':'home', drawer = false, modal = null, listMode = null, settingsPage='', settingsReturn='home';
const settingsQuery=new URLSearchParams(location.search);
const savedSettingsPage=(()=>{try{return sessionStorage.getItem('speeds2-settings-subpage')||'tracker'}catch{return 'tracker'}})();
if(settingsQuery.has('settings')){screen='settings';settingsPage=savedSettingsPage;settingsReturn='tracker';}
let viewKm=null,viewSector=null,followTrain=true;
let profile = [], waypoints = [], mapObjects = [], phoneMap = false, catalog = {}, watchId = null, lastPosition = null, gpsGeneration = 0;
let gpsRetryTimer = null, gpsWatchdogTimer = null, gpsRetryAttempts = 0, lastGpsFixAt = 0;
let sourceMap = null, updateDate = null, stationHitBoxes = [], signalHitBoxes=[], profileRevision=0, personalProfile=false, sourceRaw=null, profileEditorFrame=null, movingObject=null;
fetch('../version.json').then(r=>r.ok?r.json():null).then(v=>{updateDate=v?.date||null;if(screen==='settings')drawSettings()}).catch(()=>{});
let crossingIndex={bySector:new Map(),unmatched:[]};
const crossingIcon=new Image();crossingIcon.src='../icons/crossing-sign.png';
crossingIcon.onload=()=>{if(screen==='tracker')paintProfile();};
let breakPlaceData=null,breakPlaceHitBoxes=[];
let neutralInsertData=null,neutralInsertHitBoxes=[];
const neutralInsertIcon=new Image();neutralInsertIcon.src='../icons/neutral-insert.svg';
neutralInsertIcon.onload=()=>{if(screen==='tracker')paintProfile();};
const breakPlaceIcon=new Image();breakPlaceIcon.src='../icons/break-place.svg?v=2';
breakPlaceIcon.onload=()=>{if(screen==='tracker')paintProfile();};
let gpsStatus = 'off', gpsMessage = '';

let recordWatch=null,recordGpsStatus='off',recordGpsMessage='',recordFixAt=0,recordGeneration=0,recordRetry=null;
function stopRecordGPS(){recordGeneration++;if(recordWatch!=null)navigator.geolocation?.clearWatch(recordWatch);recordWatch=null;clearTimeout(recordRetry);recordRetry=null;recordGpsStatus='off';}
function startRecordGPS(){stopRecordGPS();if(!recording())return;if(!tripRecorder.useRawCapture()){recordGpsStatus='error';recordGpsMessage='Не удалось сохранить режим записи';return;}const generation=recordGeneration;if(!navigator.geolocation){recordGpsStatus='error';recordGpsMessage='GPS недоступен';return}recordGpsStatus='searching';recordGpsMessage='Поиск координат для записи';try{recordWatch=navigator.geolocation.watchPosition(p=>{if(generation!==recordGeneration||!recording())return;recordFixAt=Date.now();if(recordRetry!=null){clearTimeout(recordRetry);recordRetry=null;}recordGpsStatus=p.coords.accuracy<=50?'fixed':'outside';recordGpsMessage='Запись GPS';tripRecorder.recordFix(p,null);},e=>{if(generation!==recordGeneration)return;recordGpsStatus='error';recordGpsMessage=e.message||'GPS недоступен';tripRecorder.interrupt('Потеря GPS');if(e.code===1){if(recordWatch!=null)navigator.geolocation.clearWatch(recordWatch);recordWatch=null;}else if(recordRetry==null){recordRetry=setTimeout(()=>{recordRetry=null;if(generation===recordGeneration)startRecordGPS()},300000)}},{enableHighAccuracy:true,maximumAge:0,timeout:300000})}catch(e){recordGpsStatus='error';recordGpsMessage=e.message}}
function previewGPSState(){
 if(recording()){if(recordGpsStatus==='fixed'||recordGpsStatus==='outside')return Date.now()-recordFixAt<30000?recordGpsStatus:'error';return recordGpsStatus;}
 if(!state.tracker.gps&&gpsStatus==='off')return 'off';
 if(gpsStatus==='fixed'&&lastPosition&&Number.isFinite(lastPosition.accuracy)&&Date.now()-lastPosition.time<30000&&Date.now()-lastGpsFixAt<30000)return lastPosition.accuracy<=50?'fixed':'outside';
 if(gpsStatus==='outside')return Date.now()-lastGpsFixAt<30000?'outside':'error';
 if(gpsStatus==='searching'&&!lastGpsFixAt)return 'searching';
 return 'error';
}
function previewGPSIcon(){const status=previewGPSState();return '<button type="button" data-action="trip-gps-retry" class="reg-satellite gps-'+status+'" aria-label="GPS" title="'+esc(gpsMessage||status)+'">'+"<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M11.62 1 17.28 6.67 15.16 8.79 13.04 6.67 11.62 8.09 13.95 10.41 12.79 11.58 13.24 12.04C14.17 11.61 15.31 11.77 16.07 12.54L12.54 16.07C11.77 15.31 11.61 14.17 12.04 13.24L11.58 12.79 10.41 13.95 8.09 11.62 6.67 13.04 8.79 15.16 6.67 17.28 1 11.62 3.14 9.5 5.26 11.62 6.67 10.21 3.84 7.38C3.06 6.6 3.06 5.33 3.84 4.55L4.55 3.84C5.33 3.06 6.6 3.06 7.38 3.84L10.21 6.67 11.62 5.26 9.5 3.14 11.62 1M18 14A4 4 0 0 1 14 18V16A2 2 0 0 0 16 14H18M22 14A8 8 0 0 1 14 22V20A6 6 0 0 0 20 14H22Z\"/></svg>"+'</button>';}
function drawTripOnly(){
 document.documentElement.classList.add('trip-only');
 app.innerHTML=modal?drawModal():'';
 window.parent.postMessage({type:'PREVIEW_TRIP_VISIBLE',visible:!!modal},location.origin);
}
window.previewTripStatus=()=>({background:profileBackground()&&(state.tracker.gps||gpsStatus==='error'),profileGPS:voiceGPSFresh()?'fixed':gpsStatus==='fixed'?'error':gpsStatus,voicePaused:!state.settings.voiceEnabled||!voiceGPSFresh(),active:recording(),gps:previewGPSState(),message:recording()?recordGpsMessage:gpsMessage,modal:!!modal,screen});
setInterval(()=>{const status=previewGPSState();for(const e of document.querySelectorAll('.reg-satellite')){e.className='reg-satellite gps-'+status;e.title=(recording()?recordGpsMessage:gpsMessage)||status;}},500);
function openPreviewTrip(){screen='trip-only';if(watchId!=null&&!profileBackground())previewStopGPS();tripRecorder.sync();if(recording()&&recordWatch==null)startRecordGPS();openModal('trip-menu');}
function openPreviewProfile(settings=false){restoreProfileChoice();speedSegmentCache.clear();document.documentElement.classList.remove('trip-only');modal=null;screen=settings?'settings':'tracker';if(settings){settingsPage=savedSettingsPage;settingsReturn='tracker';}render();if(!settings&&waypoints.length&&(!state.tracker.gps||watchId==null))startGPS(true);}

let pwaInstallPrompt = null;
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); pwaInstallPrompt = event; });
window.addEventListener('appinstalled', () => { pwaInstallPrompt = null; });
const speedSegmentCache=new Map();
const approachedSpeedChanges = new Set(), enteredSpeedChanges = new Set();
let speedFlash = null, speedAlertAudio = null;
let tailFlash=null,tailAlertRoute='';
const passedTailBoundaries=new Map();
const app = document.getElementById('app');

const voiceLabels={voiceSpeed:'Приближение к ограничению',voiceComplete:'Выполнение ограничения скорости',voiceControl:'Контроль',voiceBreak:'Обрывное место',voiceCrossing:'Переезд',voiceNeutral:'Нейтральная вставка',voiceBrake:'Проба тормозов'};
const voiceAheadDefaults={voiceSpeed:800,voiceBreak:500,voiceCrossing:500,voiceNeutral:500,voiceBrake:500,voiceStation:500};
const voiceAhead=key=>Math.max(0,Math.min(10000,Number(state.settings[key+'Before']??(key==='voiceSpeed'?state.settings.alertBefore:voiceAheadDefaults[key]))||0));
const voiceEnabledFor=key=>state.settings.voiceEnabled&&state.settings[key]!==false;
function voiceDistanceHTML(key){return Object.hasOwn(voiceAheadDefaults,key)?'<label style="display:flex;align-items:center;gap:8px"><span>Озвучивать за, м</span><input type="number" name="'+key+'Before" min="0" max="10000" step="1" value="'+voiceAhead(key)+'" style="max-width:110px"></label>':'';}
function voiceStationHTML(){return '<div class="settings-row"><label style="display:flex;align-items:center;justify-content:space-between;gap:12px"><span>Впереди станция и скорость по станции</span><input type="checkbox" name="voiceStation" '+(state.settings.voiceStation!==false?'checked':'')+'></label>'+voiceDistanceHTML('voiceStation')+'<small>Расстояние до предвходного светофора. Название и основная скорость — из базы выбранного пути и категории поезда. Справочно.</small><label>Русский голос<select id="stationVoiceSelect" name="stationVoice" style="width:100%"></select></label><button type="button" data-action="voice-station-preview">▶ Прослушать пример</button></div>';}
function stationVoices(){return typeof speechSynthesis==='undefined'?[]:speechSynthesis.getVoices().filter(v=>/^ru(?:[-_]|$)/i.test(v.lang));}
function fillStationVoices(){const el=document.getElementById('stationVoiceSelect');if(!el)return;el.replaceChildren(new Option('Автоматически (русский голос устройства)',''));for(const v of stationVoices())el.add(new Option(v.name+(v.localService?' · локальный':''),v.voiceURI));el.value=state.settings.stationVoice||'';}
if(typeof speechSynthesis!=='undefined')speechSynthesis.addEventListener('voiceschanged',fillStationVoices);
const voiceBlobs=new Map(),voiceDrafts=new Map();
let voiceDB=null,voiceError='',voiceSession=null,voicePending=false,voicePlaying=null,voiceGeneration=0;
const voiceReady=new Promise((resolve,reject)=>{
  const request=indexedDB.open('speeds2-voice-recordings-v1',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('recordings');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
    voiceDB=request.result;
    const tx=voiceDB.transaction('recordings','readonly'),store=tx.objectStore('recordings');
    for(const key of Object.keys(voiceLabels)){const r=store.get(key);r.onsuccess=()=>{if(r.result instanceof Blob)voiceBlobs.set(key,r.result)}}
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  };
}).catch(e=>{voiceError='Хранилище записей недоступно: '+(e?.message||e);}).then(()=>refreshVoiceUI());
function voiceWrite(key,blob){
  return new Promise((resolve,reject)=>{
    if(!voiceDB){reject(Error('Хранилище недоступно'));return;}
    const tx=voiceDB.transaction('recordings','readwrite'),store=tx.objectStore('recordings');
    if(blob)store.put(blob,key);else store.delete(key);
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
}
function voiceSettingsHTML(){
  return '<label class="settings-row"><span>Голосовые подсказки</span><input type="checkbox" name="voiceEnabled" '+(state.settings.voiceEnabled?'checked':'')+'></label><label class="settings-row"><span>Работа профиля и подсказок на других страницах</span><input type="checkbox" name="backgroundProfile" '+(state.settings.backgroundProfile?'checked':'')+'></label><div class="settings-row"><small>Запишите свой голос, прослушайте и сохраните. Записи остаются на этом устройстве, работают без интернета. Подсказки справочные, не подтверждают право повышения скорости. Перед поездкой проверьте звук.</small><small id="voice-status" role="status" aria-live="polite">'+esc(voiceError)+'</small></div>'+Object.entries(voiceLabels).map(([key,label])=>'<div class="settings-row" data-voice-row="'+key+'"><label style="display:flex;align-items:center;justify-content:space-between;gap:12px"><span>'+label+'</span><input type="checkbox" name="'+key+'" '+(state.settings[key]!==false?'checked':'')+'></label>'+voiceDistanceHTML(key)+'<small data-voice-info></small><div style="display:flex;flex-wrap:wrap;gap:6px"><button type="button" data-action="voice-record" data-id="'+key+'">● Записать</button><button type="button" data-action="voice-stop" data-id="'+key+'">■ Стоп</button><button type="button" data-action="voice-preview" data-id="'+key+'">▶ Слушать</button><button type="button" data-action="voice-save" data-id="'+key+'">Сохранить</button><button type="button" data-action="voice-delete" data-id="'+key+'">Удалить</button></div></div>').join('')+voiceStationHTML();
}
function refreshVoiceUI(message){fillStationVoices();
  const status=document.getElementById('voice-status');
  if(status&&message!==undefined)status.textContent=message;else if(status&&voiceError)status.textContent=voiceError;
  for(const row of app.querySelectorAll('[data-voice-row]')){
    const key=row.dataset.voiceRow,recording=voiceSession?.key===key,has=voiceBlobs.has(key),draft=voiceDrafts.has(key);
    row.querySelector('[data-voice-info]').textContent=recording?'Идёт запись…':draft?'Новая запись не сохранена'+(has?' (старая сохранена)':''):has?'Запись сохранена':'Нет записи';
    for(const b of row.querySelectorAll('button')){
      const action=b.dataset.action;
      b.disabled=voicePending||(action==='voice-stop'?!recording:!!voiceSession||(action==='voice-preview'?!has&&!draft:action==='voice-save'?!draft:action==='voice-delete'?!has&&!draft:false));
      if(action==='voice-record')b.textContent=has||draft?'● Перезаписать':'● Записать';
    }
  }
}
function stopVoicePlayback(){voiceGeneration++;voiceQueue.length=0;if(typeof speechSynthesis!=='undefined')speechSynthesis.cancel();if(voicePlaying){try{voicePlaying.stop()}catch{}voicePlaying=null;}}
async function playVoiceBlob(blob,preview=false){
  if(!blob)return;
  if(!preview&&(!state.settings.voiceEnabled||!profileLive()||!voiceGPSFresh()||voicePlaying))return;
  if(preview)stopVoicePlayback();
  const generation=++voiceGeneration;
  try{
    if(!speedAlertAudio||speedAlertAudio.state!=='running')throw Error('Звук заблокирован. Нажмите «Слушать» перед поездкой.');
    const buffer=await speedAlertAudio.decodeAudioData(await blob.arrayBuffer());
    if(generation!==voiceGeneration||(!preview&&(!state.settings.voiceEnabled||!profileLive()||!voiceGPSFresh())))return;
    const source=speedAlertAudio.createBufferSource();
    source.buffer=buffer;source.connect(speedAlertAudio.destination);voicePlaying=source;
    source.onended=()=>{if(voicePlaying===source)voicePlaying=null;drainVoiceQueue();};
    source.start(speedAlertAudio.currentTime+(preview?0:.38));
  }catch(e){if(preview)refreshVoiceUI(e.message||String(e));else console.warn('Голосовая подсказка:',e);}
}
const voiceQueue=[];let voiceBusy=false,stationSpeechBusy=false;
function stationPhrase(name,speed){return 'Впереди станция '+name+'. Скорость по станции — '+speed+' километров в час.';}
function speakStation(text,preview=false){
 return new Promise(resolve=>{
  if(typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined'){if(preview)refreshVoiceUI('Синтез речи недоступен в этом браузере.');resolve();return;}
  const voices=stationVoices(),v=voices.find(x=>x.voiceURI===state.settings.stationVoice)||voices.find(x=>x.localService&&/female|женск|milena|irina|tatyana|svetlana|anna|daria|olga/i.test(x.name))||voices.find(x=>x.localService)||voices[0];
  if(!v){if(preview)refreshVoiceUI('Установите русский голос в настройках устройства.');resolve();return;}
  const u=new SpeechSynthesisUtterance(text);u.lang='ru-RU';u.voice=v;u.rate=.93;u.pitch=1.06;
  stationSpeechBusy=true;let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);stationSpeechBusy=false;resolve();};
  const timer=setTimeout(()=>{speechSynthesis.cancel();finish();},15000);
  u.onend=finish;u.onerror=e=>{if(preview)refreshVoiceUI('Не удалось воспроизвести голос: '+e.error);finish();};
  try{speechSynthesis.speak(u);}catch(e){finish();}
 });
}
const profileBackground=()=>window.parent!==window&&!!window.parent.__speedsProfileShell&&(state.settings.backgroundProfile===true||window.parent.__railMiniBackground===true);
const profileLive=()=>screen==='tracker'||(screen==='trip-only'&&profileBackground());
const voiceGPSFresh=()=>!document.hidden&&state.tracker.gps&&gpsStatus==='fixed'&&!!lastPosition&&lastPosition.accuracy<=25&&Date.now()-lastPosition.time<=15000;
setInterval(()=>{if(!profileLive()||!state.settings.voiceEnabled)return;if(!voiceGPSFresh()){if(voiceQueue.length||voicePlaying||stationSpeechBusy)stopVoicePlayback();if(screen==='tracker'){const button=app.querySelector('.tracker-head [data-action="gps"]');if(button){button.title='GPS: подсказки приостановлены — нет точных актуальных координат';button.setAttribute('aria-label',button.title);button.classList.remove('gps-fixed');button.classList.add('gps-searching');}}}else if(screen==='tracker'){const button=app.querySelector('.tracker-head [data-action="gps"]');if(button){button.classList.remove('gps-searching','gps-error','gps-outside');button.classList.add('gps-fixed');button.title='GPS: координаты получены';button.setAttribute('aria-label',button.title);}}},1000);
function voiceNotify(key,text=''){
 if(!profileLive()||!voiceGPSFresh()||!voiceEnabledFor(key)||(!text&&!voiceBlobs.has(key)))return;
 if(voiceQueue.length>=8)return;
 voiceQueue.push({key,text,scope:voiceScope,at:Date.now()});void drainVoiceQueue();
}
async function drainVoiceQueue(){
 if(voiceBusy||voicePlaying||stationSpeechBusy)return;
 voiceBusy=true;
 try{while(voiceQueue.length&&!voicePlaying&&!stationSpeechBusy){
   const item=voiceQueue.shift();
   if(Date.now()-item.at>12000||item.scope!==voiceScope||!profileLive()||!voiceGPSFresh()||!voiceEnabledFor(item.key)||!state.tracker.gps)continue;
   if(item.text)await speakStation(item.text);
   else await playVoiceBlob(voiceBlobs.get(item.key));
 }}finally{voiceBusy=false;}
}
function cancelVoiceRecording(){
  voiceGeneration++;
  if(voiceSession){voiceSession.cancel=true;try{if(voiceSession.recorder.state!=='inactive')voiceSession.recorder.stop()}catch{}voiceSession.stream.getTracks().forEach(t=>t.stop());}
}
async function voiceAction(action,key){
  if(action==='voice-station-preview'){stopVoicePlayback();await speakStation(stationPhrase('Вихоревка',60),true);return;}
  if(!Object.hasOwn(voiceLabels,key))return;
  if(action==='voice-stop'){if(voiceSession?.key===key&&voiceSession.recorder.state==='recording')voiceSession.recorder.stop();return;}
  if(voicePending||voiceSession)return;
  if(action==='voice-preview'){armSpeedAlertAudio();try{await speedAlertAudio?.resume();await playVoiceBlob(voiceDrafts.get(key)||voiceBlobs.get(key),true)}catch(e){refreshVoiceUI(e.message)}return;}
  if(action==='voice-record'){
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){refreshVoiceUI('Запись микрофона недоступна в этом браузере.');return;}
    const generation=++voiceGeneration;voicePending=true;refreshVoiceUI('Разрешите доступ к микрофону.');
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(generation!==voiceGeneration||screen!=='settings'||settingsPage!=='tracker'){stream.getTracks().forEach(t=>t.stop());return;}
      stopVoicePlayback();
      const recorder=new MediaRecorder(stream),chunks=[],session={key,recorder,stream,cancel:false,timer:null};
      voiceSession=session;
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=()=>{session.cancel=true;refreshVoiceUI('Ошибка записи. Попробуйте ещё раз.');try{if(recorder.state!=='inactive')recorder.stop()}catch{}stream.getTracks().forEach(t=>t.stop());};
      recorder.onstop=()=>{
        clearTimeout(session.timer);stream.getTracks().forEach(t=>t.stop());if(voiceSession===session)voiceSession=null;
        if(!session.cancel&&chunks.length){const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0].type});if(blob.size<=2000000)voiceDrafts.set(key,blob);else refreshVoiceUI('Запись слишком большая.');}
        refreshVoiceUI(session.cancel?'Запись отменена.':voiceDrafts.has(key)?'Прослушайте и сохраните новую запись.':'Запись не получена.');
      };
      recorder.start();session.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},10000);
    }catch(e){stream?.getTracks().forEach(t=>t.stop());voiceSession=null;refreshVoiceUI('Не удалось записать: '+(e.message||e));}
    finally{voicePending=false;refreshVoiceUI();}
    return;
  }
  voicePending=true;refreshVoiceUI();
  try{
    await voiceReady;
    if(action==='voice-save'&&voiceDrafts.has(key)){
      const blob=voiceDrafts.get(key);await voiceWrite(key,blob);voiceBlobs.set(key,blob);voiceDrafts.delete(key);refreshVoiceUI('Запись сохранена.');
    }
    if(action==='voice-delete'){
      if(!confirm('Удалить запись этой подсказки?'))return;
      await voiceWrite(key,null);voiceBlobs.delete(key);voiceDrafts.delete(key);refreshVoiceUI('Запись удалена.');
    }
  }catch(e){refreshVoiceUI('Не удалось сохранить изменения: '+(e.message||e));}
  finally{voicePending=false;refreshVoiceUI();}
}
addEventListener('pagehide',()=>{cancelVoiceRecording();stopVoicePlayback();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(voiceSession||voicePending))cancelVoiceRecording();});
let voiceScope='',voiceApproached=new Set(),voiceCompleted=new Set(),voiceObjectSeen=new Map(),voiceObjectCache=null;
function voiceObjects(sector,track,way,direction){
 const route=state.tracker.route,category=state.tracker.trainCategory,even=direction===1;
 const scope=[sector,track,way,direction,route,category].join('|');
 if(voiceObjectCache?.scope===scope&&voiceObjectCache.map===mapObjects&&voiceObjectCache.source===sourceMap&&voiceObjectCache.breaks===breakPlaceData&&voiceObjectCache.neutral===neutralInsertData&&voiceObjectCache.crossings===crossingIndex)return voiceObjectCache.items;
 const items=[];
 const add=(key,coordinate,text='')=>{if(Number.isFinite(coordinate)&&sourceRouteAt(coordinate,sector,way)===route)items.push({key,coordinate,text});};
 for(const x of crossingIndex.bySector.get(sector)||[])add('voiceCrossing',x.coordinate);
 for(const x of breakPlacesFor(breakPlaceData,sector,way,even,profile))add('voiceBreak',x.coordinate);
 for(const x of neutralInsertsFor(neutralInsertData,sector,way,even))add('voiceNeutral',x.coordinate);
 for(const x of brakesForDirection(sourceMap?.routes?.[route]?.brakes,even,category))add('voiceBrake',(x.km-1)*1000+(x.picket-1)*100);
 const objects=objectsOn(sector,track),stations=buildTripStations(objects).get(sector+'|'+track)||[];
 const page=sourcePage(sourceMap,route,sourceRuleWay(route,way,even),category);
 const signals=objects.filter(o=>o.type===1&&Number.isFinite(o.coordinate));
 const normalize=s=>String(s||'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'');
 for(const [i,st] of stations.entries()){
  if(!st.input)continue;
  const groups=(page?.groups||[]).filter(g=>g.kind==='station'&&normalize(g.name)===normalize(st.name)&&Number.isFinite(g.speed)&&g.speed>0&&Math.abs(st.entry-Math.min(g.start,g.end))<7000);
  if(groups.length!==1)continue;
  const preceding=signals.filter(o=>{const d=(st.input.m-o.coordinate)*direction;return d>3&&d<=5000&&(i===0||(o.coordinate-stations[i-1].end)*direction>0);}).sort((a,b)=>(b.coordinate-a.coordinate)*direction);
  if(!preceding.length)continue;
  const near=preceding.filter(o=>Math.abs(o.coordinate-preceding[0].coordinate)<3);
  // Use only an explicitly named pre-entry or the nearest uniquely numbered block signal of the correct direction.
  if(near.length!==1)continue;
  const name=String(near[0].name||'').trim().replace(/\s+/g,''),n=Number(name);
  if(!/предвх|предвход/i.test(name)&&!(/^[0-9]+$/.test(name)&&n>0&&n%2===(even?0:1)))continue;
  add('voiceStation',near[0].coordinate,stationPhrase(groups[0].name,groups[0].speed));
 }
 voiceObjectCache={scope,map:mapObjects,source:sourceMap,breaks:breakPlaceData,neutral:neutralInsertData,crossings:crossingIndex,items};
 return items;
}
function checkVoiceObjects(sector,track,way,direction,head){
 const upcoming=[];
 for(const item of voiceObjects(sector,track,way,direction)){
  const d=(item.coordinate-head)*direction,ahead=voiceAhead(item.key),id=item.key+':'+item.coordinate;
  if(d>ahead+1500||d< -1500)voiceObjectSeen.delete(id);
  if(voiceEnabledFor(item.key)&&(item.text||voiceBlobs.has(item.key))&&d>0&&d<=ahead&&!voiceObjectSeen.has(id))upcoming.push({...item,id,d});
 }
 upcoming.sort((a,b)=>a.d-b.d);
 for(const item of upcoming){voiceObjectSeen.set(item.id,item.coordinate);voiceNotify(item.key,item.text);}
}
function checkVoiceGPS(previous,match,timestamp,accuracy){
  if(!state.settings.voiceEnabled||!state.tracker.gps||!phoneMap||!previous||
    !Number.isFinite(accuracy)||accuracy>25||!Number.isFinite(previous.accuracy)||previous.accuracy>25||
    previous.sector!==match.sector||previous.track!==currentTrack()||timestamp<=previous.time||timestamp-previous.time>15000)return;
  const sector=num(match.sector),track=currentTrack(),way=num(state.tracker.way),direction=state.tracker.even?1:-1,offset=num(state.tracker.offset);
  const head=match.km*1000+offset,old=previous.km*1000+offset,travel=(head-old)*direction;
  if(travel<=0||travel>(timestamp-previous.time)*120/3600+accuracy+previous.accuracy)return;
  const length=consist.calc(consist.read()).metres;
  const scope=[sector,track,way,direction,state.tracker.route,state.tracker.trainCategory,length,offset].join(':');
  const scopeChanged=scope!==voiceScope;
  if(scopeChanged){voiceScope=scope;voiceApproached.clear();voiceCompleted.clear();voiceObjectSeen.clear();voiceQueue.length=0;}
  const ahead=voiceAhead('voiceSpeed');
  checkVoiceObjects(sector,track,way,direction,head);
  const changes=lowerSpeedTransitions(sector,track,way,direction);
  for(const change of changes){
    const distance=(change.meters-head)*direction;
    if(distance>ahead+1500||distance< -1500)voiceApproached.delete(change.key);
  }
  const next=changes.filter(c=>{const d=(c.meters-head)*direction;return d>0&&d<=ahead&&!voiceApproached.has(c.key)}).sort((a,b)=>(a.meters-b.meters)*direction)[0];
  if(next&&voiceEnabledFor('voiceSpeed')&&voiceBlobs.has('voiceSpeed')){voiceApproached.add(next.key);voiceNotify('voiceSpeed');}
  if(scopeChanged||!Number.isFinite(length)||length<=0)return;
  const safeHead=head-direction*accuracy,safeOld=old-direction*previous.accuracy;
  for(const boundary of voiceCompleted){const d=(safeHead-direction*length-boundary)*direction;if(d< -300||d>10000)voiceCompleted.delete(boundary);}
  const crossed=crossedSpeedBoundaries({previousHead:safeOld,head:safeHead,length,direction,intervalsAt:p=>routeSpeedIntervals(sector,track,way,p)});
  for(const boundary of crossed){if(voiceCompleted.has(boundary))continue;voiceCompleted.add(boundary);voiceNotify('voiceComplete');}
}

const save = () => { applyConsist();try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {} };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = value => Number(value || 0);
const coordinateLabel = value => {const meters=Math.round(num(value)*1000);return `${Math.floor(meters/1000)+1} км ${Math.floor((meters%1000)/100)+1} пк`};
const coordinateParts = value => {const pickets=Math.floor(num(value)*10+1e-6);return {km:Math.floor(pickets/10)+1,pk:pickets%10+1}};
// Keep drawing and hit-testing on the same compact lower profile geometry.
const profileAxisY = (h,railTheme) => Math.max(0,h-1-h*(railTheme?.985-.55:.92-.55)*.75);
const speedBandHeight = (speed,height) => Math.max(5,Math.min(height*.35,(100-num(speed))*height*.0054));
const speedFlashOn = key => speedFlash?.key===key && performance.now()-speedFlash.startedAt<speedFlash.count*500 && Math.floor((performance.now()-speedFlash.startedAt)/250)%2===0;
const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const today = () => new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const localDatetime = (at=Date.now()) => { const d=new Date(at); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };
const money = value => Number.isFinite(value) ? value.toFixed(2).replace('.',',') : '0,00';
const fmtTime = time => { const n=Math.max(0,Math.round(time)); return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`; };
const minutes = (a,b) => {if(!a||!b)return 0;const value=Math.round((new Date(b)-new Date(a))/60000);return Number.isFinite(value)?Math.max(0,value):0;};
const dateObj = value => new Date(`${value}T12:00:00`);
const dateTitle = value => new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(dateObj(value));
const dayLabel = value => new Intl.DateTimeFormat('ru-RU',{weekday:'short'}).format(dateObj(value));
const timeOnly = value => value ? new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'}).format(new Date(value)) : '—';
const optionField = (label,name,items,value='') => `<label class="field"><span>${label}</span><select name="${name}"><option value="">Выберите</option>${items.map(([id,title])=>`<option value="${esc(id)}" ${String(id)===String(value)?'selected':''}>${esc(title)}</option>`).join('')}</select></label>`;

function header(title, actions='') { return `<div class="topbar"><button data-action="${screen==='home'?'drawer':screen==='list'?'list-back':screen==='settings'?'settings-back':'home'}" aria-label="Назад или меню">${screen==='home'?'☰':'‹'}</button><div class="title">${esc(title)}</div>${actions}</div>`; }
function drawHome() {
  const sorted=[...state.days].sort((a,b)=>b.date.localeCompare(a.date));
  const groups=new Map(); sorted.forEach(d=>{const k=d.date.slice(0,7);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(d)});
  let content=''; let i=0;
  for(const [month,days] of groups){
    const total=days.reduce((s,d)=>s+minutes(d.signOn,d.signOff),0);
    const bg=['chara.webp','komsomolsk.webp','ruzhino.webp','urgal.webp'][i++%4];
    content+=`<div class="month-photo" style="background-image:linear-gradient(#0002,#0003),url('source-assets/assets/images/${bg}')">${esc(dateTitle(days[0].date))} – ${fmtTime(total)} / ${esc(days[0].norm||0)}</div>`;
    for(const d of days){ const work=minutes(d.signOn,d.signOff);const trains=d.trains||[];
      const energy=trains.reduce((s,t)=>s+num(t.energyFact),0);
      content+=`<div class="day-card" data-action="day" data-id="${esc(d.id)}"><div class="day-num">${Number(d.date.slice(-2))}<small>${esc(dayLabel(d.date))}</small></div><div class="day-body"><b>${trains.length ? `${trains.length} поезд(ов)`:'Нет поездов'}</b><div class="stat-row"><span>Рабочее время:</span><span>${timeOnly(d.signOn)} – ${timeOnly(d.signOff)}</span></div><div class="stat-row"><span>Отработано часов:</span><span>${fmtTime(work)}</span></div><div class="stat-row"><span>Электроэнергия расход:</span><span>${energy}</span></div><div class="stat-row"><span>Деньги:</span><span>${money(work/60*num(state.settings.hourlyRate))}</span></div></div></div>`;
    }
  }
  app.innerHTML=`${header('Блокнот машиниста', '<span class="small-title">Норма на сегодня: '+esc(new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long'}).format(new Date()))+'</span><button data-action="search" aria-label="Поиск">⌕</button>')}<div class="tabs"><button class="active" data-action="home">По дням</button><button data-action="months">По месяцам</button></div><main class="paper">${content||'<div class="empty">Нет записей. Нажмите +, чтобы добавить рабочий день.</div>'}</main><button class="fab" data-action="new-day" aria-label="Добавить">+</button>${drawer ? drawDrawer():''}${modal?drawModal():''}`;
}
function drawMonths(){
  const months=new Map();for(const d of state.days){const k=d.date.slice(0,7);months.set(k,(months.get(k)||0)+minutes(d.signOn,d.signOff))}
  app.innerHTML=`${header('Блокнот машиниста')}<div class="tabs"><button data-action="home">По дням</button><button class="active" data-action="months">По месяцам</button></div><main class="screen-page">${[...months].sort((a,b)=>b[0].localeCompare(a[0])).map(([m,v])=>`<div class="card"><h2>${esc(dateTitle(m+'-01'))}</h2>Отработано: ${fmtTime(v)}</div>`).join('')||'<div class="empty">Пока нет записей</div>'}</main>${drawer?drawDrawer():''}`;
}
function drawDrawer(){return `<div class="drawer-shade" data-action="close-drawer"><nav class="drawer"><button data-action="brakes">▤　Расчёт справки</button><button data-action="tracker">⇥　Поехали</button><button data-action="limits">⚠　Предупреждения</button><button data-action="settings">⚙　Настройки</button><button data-action="help">ⓘ　Справка</button></nav></div>`;}
function field(label,name,value='',type='text',extra=''){return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;}
function drawTrainModal(){
  const v=modal.value||{};
  const depotMap=new Map((catalog.depots||[]).map(d=>[String(d._id),d.depot_name||d.name||d.depot_code]));
  const depots=(catalog.depots||[]).map(d=>[d._id,d.depot_name||d.name||d.depot_code]);
  const hauls=(catalog.haul||[]).map(h=>[h._id,`${h.haul} · ${depotMap.get(String(h.depot_id))||'депо'} · ${h.length_of_haul} км`]);
  const locos=(catalog.loco||[]).map(l=>[l._id,`${l.line} · ${l.sections} сек.`]);
  const typeOptions=[['cargo','Грузовой'],['passenger','Пассажирский'],['reserve','Резерв'],['work','Хозяйственный']];
  const stations=(catalog.station||[]).map(s=>`<option value="${esc(s.station)}"></option>`).join('');
  return `<div class="modal-shade" data-action="close-modal"><form class="modal" data-form="train"><header>${modal.trainId?'Изменить поезд':'Добавить поезд'}</header><div class="body form-grid">
    ${field('Номер поезда','number',v.number||'')}${optionField('Тип', 'trafficType',typeOptions,v.trafficType||'cargo')}
    ${optionField('Депо','depotId',depots,v.depotId||'')}${optionField('Участок','haulId',hauls,v.haulId||'')}
    ${optionField('Локомотив','locoId',locos,v.locoId||'')}${field('Номер локомотива','loco',v.loco||'')}
    ${field('Откуда','from',v.from||'','text','list="station-names"')}${field('Куда','to',v.to||'','text','list="station-names"')}
    ${field('Отправление','depart',v.depart||'','datetime-local')}${field('Прибытие','arrive',v.arrive||'','datetime-local')}
    ${field('Расстояние, км','distance',v.distance||0,'number','min="0" step="0.1"')}${field('Масса поезда, т','weight',v.weight||0,'number','min="0" step="1"')}
    ${field('Оси','axles',v.axles||0,'number','min="0" step="1"')}${field('Троганий','stops',v.stops||0,'number','min="0" step="1"')}
    ${field('Стоянка, мин','idleMinutes',v.idleMinutes||0,'number','min="0" step="1"')}${field('Нагон','nagon',v.nagon||0,'number','min="0" step="1"')}
    ${field('Топливо: факт','fuelFact',v.fuelFact||0,'number','min="0" step="0.01"')}${field('Топливо: норма','fuelNorm',v.fuelNorm||0,'number','min="0" step="0.01"')}
    ${field('Энергия: факт','energyFact',v.energyFact||0,'number','min="0" step="0.01"')}${field('Энергия: норма','energyNorm',v.energyNorm||0,'number','min="0" step="0.01"')}
    <datalist id="station-names">${stations}</datalist>
    <div class="two-actions"><button type="button" data-action="calc-fuel">Рассчитать норму топлива</button></div><div id="fuel-info" class="muted"></div>
    </div><footer><button class="quiet" type="button" data-action="close-modal">Отмена</button><button class="action">Сохранить</button></footer></form></div>`;
}
function drawModal(){
  if(modal.type==='trip-menu'){
    const config='<p class="trip-note">'+(recording()?'Идёт автономная запись GPS.':tripRecorder.active()?'Предыдущая запись прервана. GPS не запущен. Сохраните её или начните новую.':'Записываются только исходные GPS-координаты. Обработка выполняется после поездки.')+'</p>';
    return `<div class="modal-shade" data-action="close-modal"><div class="modal trip-menu-modal"><header>Запись поездки</header><div class="body">${config}${storageIssue?'<p class="trip-note">Запись поездки недоступна: '+esc(storageIssue)+'</p>':personal.recovery()?'<p class="trip-note">Запись в отдельное резервное хранилище. Основной журнал пока не прочитан; старые записи не перезаписываются.</p>':''}${recordingError()?'<p class="trip-note">'+esc(recordingError())+'</p>':''}<button class="trip-menu-button ${recording()?'trip-end':'trip-begin'}" data-action="${recording()?'trip-finish':'trip-start'}" ${storageIssue?'disabled':''}>${recording()?'Завершить запись':'Начать запись'}</button>${!recording()&&tripRecorder.active()?'<button class="trip-menu-button" data-action="trip-finish">Сохранить прерванную запись</button>':''}${tripRecorder.active()||recordingError()?'<button class="trip-menu-button" data-action="trip-backup">Скачать резервный JSON</button>':''}<button class="trip-menu-button" data-action="trip-history-list">Мои записи</button></div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }

  if(modal.type==='trip-history-list'){
    const trips=[...(tripRecorder.current()?[tripRecorder.current()]:[]),...tripRecorder.history()].sort((a,b)=>b.startedAt-a.startedAt);
    return '<div class="modal-shade" data-action="close-modal"><div class="modal trip-menu-modal"><header>Мои записи</header><div class="body trip-history-list">'+(trips.map(tripHistoryCard).join('')||'<p>Нет записей</p>')+'<div id="trip-backup-status" role="status"></div></div><footer><button class="quiet" data-action="trip-backup">Сохранить файл</button><button class="quiet" data-action="trip-restore">Восстановить файл</button><button class="quiet" data-action="trip-menu">Назад</button><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>';
  }
  if(modal.type==='trip-duty-edit'){
    const t=selectedTrip();if(!t)return '';
    return '<div class="modal-shade"><form class="modal trip-edit-modal" data-form="trip-duty-edit"><header>Явка и сдача</header><div class="body"><label class="field">Явка<input type="datetime-local" name="signOnAt" step="60" value="'+esc(tripDateInput(t.signOnAt))+'"></label><label class="field">Сдача<input type="datetime-local" name="signOffAt" step="60" value="'+esc(tripDateInput(t.signOffAt))+'"></label><p id="trip-duty-error" role="alert"></p></div><footer><button type="button" class="quiet" data-action="trip-view-selected">Отмена</button><button class="action" type="submit">Сохранить</button></footer></form></div>';
  }
  if(modal.type==='trip-edit'||modal.type==='trip-comment'){
    const trip=selectedTrip(),e=trip?.events[modal.rowIndex];if(!e)return '';
    const comment=modal.type==='trip-comment';
    const input=(label,name,value)=>`<label class="field"><span>${label}</span><input type="datetime-local" name="${name}" step="60" value="${esc(tripDateInput(value))}"></label>`;
    const fields=comment?`<label class="field"><span>Комментарий</span><textarea name="comment" rows="4" maxlength="2000">${esc(e.comment||'')}</textarea></label>`:(e.kind==='finish'&&e.station?input('Прибытие','arrivalAt',e.arrivalAt):input(e.kind==='movement'||e.kind==='departure'?'Отправление':'Прибытие / начало','at',e.at))+(e.kind==='leg'||e.kind==='stop'?input('Отправление / окончание','end',e.end):'');
    return `<div class="modal-shade"><form class="modal trip-edit-modal" data-form="trip-edit"><header>${comment?'Комментарий':'Редактировать запись'}</header><div class="body">${comment?'':'<p class="trip-note">Московское время. Пустое поле — время неизвестно.</p>'}${fields}<p id="trip-edit-error" role="alert" class="trip-note"></p></div><footer><button type="button" class="quiet" data-action="trip-view-selected">Отмена</button><button class="action" type="submit">Сохранить</button></footer></form></div>`;
  }
  if(modal.type==='trip-running-form'){
    const t=[tripRecorder.current(),...tripRecorder.history()].find(x=>x?.id===modal.tripId);
    return '<div class="modal-shade" data-action="close-modal"><div class="modal trip-route-modal running-form-modal"><header>Бланк времени хода по перегонам</header><div class="body">'+runningFormHtml(t,modal)+'</div><footer><button class="quiet" data-action="trip-view-selected">Назад</button><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>';
  }
  if(modal.type==='trip-route'){
    const trips=[...(tripRecorder.current()?[tripRecorder.current()]:[]),...tripRecorder.history()];
    const trip=trips.find(t=>t.id===modal.tripId)||trips[0]||null; if(trip&&trip.config?.rawGPS)modal.tripId=trip.id;
    if(trip?.config?.rawOnly){return '<div class="modal-shade" data-action="close-modal"><div class="modal trip-menu-modal"><header>Исходная GPS-запись</header><div class="body"><p><b>'+esc(rawInterval(trip))+'</b></p><p>Точек: '+(trip.gpsSamples?.length||0)+'</p><p>Начало: '+esc(rawEndpoint(trip.firstFix))+'</p><p>Последняя точка: '+esc(rawEndpoint(trip.lastFix))+'</p><p>Исходные данные не изменяются.</p><button class="trip-menu-button" data-action="trip-running-form" data-id="'+esc(trip.id)+'">Сформировать бланк времени хода по перегонам</button><button class="trip-menu-button" data-action="trip-export-one" data-id="'+esc(trip.id)+'">Скачать запись JSON</button></div><footer><button class="quiet" data-action="trip-history-list">Мои поездки</button><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>';}
    if(trip?.config?.rawGPS){
     const labels={start:'Начало записи',origin:'Начальная точка',stationObserved:'Станция по GPS',movement:'Начало движения',signalObserved:'Проследование сигнала (кандидаты)',stationPass:'Проследование станции',arrival:'Входной',departure:'Выходной',leg:'Время хода',stop:'Стоянка',gap:'Разрыв GPS',gpsResume:'GPS восстановлен',finish:'Конец записи'};
     const places=(trip.events||[]).slice().sort((a,b)=>(a.at??Infinity)-(b.at??Infinity)).map(e=>'<p>'+esc(tripHm(e.at)+(e.end?'–'+tripHm(e.end):'')+' · '+(labels[e.kind]||e.kind)+' · '+[e.station,[e.from,e.to].filter(Boolean).join(' — '),e.signal,e.signals?.join(', '),e.passKind==='arrival'?'вход':e.passKind==='departure'?'выход':'',e.reason].filter(Boolean).join(' · '))+'</p>').join('');
     return '<div class="modal-shade" data-action="close-modal"><div class="modal trip-menu-modal"><header>GPS-запись</header><div class="body"><p><b>'+esc(rawInterval(trip))+'</b></p><p>Начало: '+esc(rawEndpoint(trip.firstFix))+'</p><p>Конец / последняя точка: '+esc(rawEndpoint(trip.lastFix))+'</p><p>Время последней надёжной координаты: '+esc(trip.lastFix?tripDay(trip.lastFix.at)+' '+tripHm(trip.lastFix.at):'—')+'</p><p>Путь: '+esc(trip.config.way||'—')+' · Направление: '+esc(trip.rawDirection===1?'чётное':trip.rawDirection===-1?'нечётное':'не определено')+'</p><p>GPS-точек: '+(trip.gpsSamples?.length||0)+'</p><p class="trip-note">Станции определяются по GPS-карте; время записи не является временем явки, отправления или прибытия.</p>'+places+'<button class="trip-menu-button" data-action="trip-running-form" data-id="'+esc(trip.id)+'">Сформировать бланк времени хода по перегонам</button><button class="trip-menu-button" data-action="trip-export-one" data-id="'+esc(trip.id)+'">Скачать эту запись JSON</button></div><footer><button class="quiet" data-action="trip-history-list">Мои поездки</button><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>';
    }
    return `<div class="modal-shade" data-action="close-modal"><div class="modal trip-route-modal"><header>${modal.report?'Время хода за поездку':'Маршрут поездки'}${trip?.test?' · ТЕСТ':''}</header><div class="body">${trips.length>1?`<label class="trip-select">Поездка <select id="trip-history">${trips.map(t=>`<option value="${esc(t.id)}" ${t===trip?'selected':''}>${esc(tripDay(t.startedAt)+' '+tripHm(t.startedAt))}${t.origin?' · '+esc(t.origin.name):''}${t.test?' · ТЕСТ':''}${t.endedAt?'':' · запись'}</option>`).join('')}</select></label>`:''}${trip&&!modal.report?'<div class="trip-duty-line"><span>Явка / сдача: '+esc(tripHm(trip.signOnAt)+'–'+tripHm(trip.signOffAt))+'</span><button class="quiet" data-action="trip-duty-edit" aria-label="Редактировать явку и сдачу">✎</button></div>':""}${trip?.exportSnapshot?'<p class="trip-note">Снимок незавершённой поездки, запись не возобновлена.</p>':''}${trip&&!modal.report?'<button class="trip-menu-button" data-action="trip-running-form" data-id="'+esc(trip.id)+'">Сформировать бланк времени хода по перегонам</button>':""}<div id="trip-table-host">${tripHtml(trip)}</div></div><footer><button class="action" data-action="trip-report">${modal.report?'Маршрут поездки':'Время хода за поездку'}</button><button class="quiet" data-action="trip-backup">Сохранить файл</button><button class="quiet" data-action="trip-history-list">Мои поездки</button><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='install-pwa-help')return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>Установка «Поехали»</header><div class="body"><p>Откройте страницу в браузере телефона и выберите в его меню «Установить приложение» или «Добавить на главный экран».</p><p>После первого открытия с сетью данные сохранятся для работы без интернета.</p></div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  if(modal.type==='source-route'||modal.type==='source-category'){
    const routes=Object.entries(sourceMap?.routes||{}).map(([id,route])=>{const d=route.tracks['2']?.freight?.direction;return `<option value="${esc(id)}" ${id===state.tracker.route?'selected':''}>${esc(d?`${d.from} — ${d.to}`:route.title||id)}</option>`}).join('');
    const categories=Object.entries(sourceMap?.categories||{}).map(([id,name])=>`<option value="${esc(id)}" ${id===state.tracker.trainCategory?'selected':''}>${esc(name)}</option>`).join('');
    return `<div class="modal-shade" data-action="close-modal"><form class="modal route-location-modal" data-form="route-selection"><header>Выбрать место на карте — без GPS</header><div class="body"><div class="route-select-grid"><label>Участок<select name="route" aria-label="Участок">${routes}</select></label><label>Путь<select name="way" aria-label="Путь"><option value="1" ${state.tracker.way===1?'selected':''}>1</option><option value="2" ${state.tracker.way===2?'selected':''} ${state.tracker.route==='bratsk'?'disabled':''}>2</option></select></label><label>Направление<select name="direction" aria-label="Направление движения"><option value="even" ${state.tracker.even?'selected':''}>Чётное (+ км)</option><option value="odd" ${!state.tracker.even?'selected':''}>Нечётное (− км)</option></select></label><label>Тип поезда<select name="category" aria-label="Тип поезда">${categories}</select></label></div><div class="route-location-coordinates"><label>Километр (необязательно)<input name="km" type="number" min="1" step="1" placeholder="Начало участка"></label><label>Пикет (1–10)<input name="picket" type="number" min="1" max="10" step="1" placeholder="1"></label></div><p class="route-location-hint" data-route-coord-hint>Если координата не задана, откроется начало участка в выбранном направлении.</p></div><footer><button class="quiet" type="button" data-action="source-brake-list">Пробы тормозов</button><button class="quiet" type="button" data-action="close-modal">Отмена</button><button class="action" type="submit">Показать профиль</button></footer></form></div>`;
  }
  if(modal.type==='source-detail'){
    const group=modal.group;
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>${esc(group.title)}</header><div class="body"><b>Основная скорость: ${esc(group.speed)} км/ч</b>${group.boundaryInferred?'<p class="muted">Границы не указаны в этой таблице; взяты из другой таблицы того же участка.</p>':''}${group.rows.map(row=>`<div class="source-detail-row"><span>${esc(row.name)}</span><b>${esc(row.speeds.join(' / '))} км/ч</b><small>${esc(row.note)}</small></div>`).join('')||'<p>Дополнительных ограничений нет</p>'}</div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='profile-object'){
    const object=modal.object;
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>${esc(object.name)}</header><div class="body"><p>${coordinateLabel(object.coordinate/1000)} · путь ${esc(object.track)} · участок ${esc(object.sector)}</p></div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='object-settings')return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>Настройки объекта</header><div class="body"><button data-action="edit-object" data-id="${esc(modal.id)}">Редактировать объект</button><button data-action="edit-object-coordinate" data-id="${esc(modal.id)}">Изменить координаты</button>${mapObjects.some(object=>object._editId===modal.id)?`<button data-action="move-object" data-id="${esc(modal.id)}">Переместить по профилю</button>`:''}<button data-action="delete-object" data-id="${esc(modal.id)}">Удалить объект</button></div><footer><button class="quiet" data-action="close-modal">Отмена</button></footer></div></div>`;
  if(modal.type==='source-brake'){
    const b=modal.brake;
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>Проба тормозов</header><div class="body"><p>${esc(b.segment)}</p><p>${esc(b.location)} · ${esc(b.speed_kmh)} км/ч · ${esc(b.distance_m)} м</p><p>${esc(sourceMap.categories[b.train_kind]||b.train_kind)} · ${b.direction==='even'?'чётное':'нечётное'} направление</p></div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='source-crossing'){
    const c=modal.crossing;
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>Переезд ${esc(c.kilometer)} км ${esc(c.picket)} пк</header><div class="body"><p>${esc(c.place)}</p><p>${esc(c.attendants||'')} · ${esc(c.regulation||'')}</p></div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='source-neutral-insert'){
    const item=modal.place;
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>Нейтральная вставка · ${esc(item.kilometer)} км ${esc(item.picket)} пк</header><div class="body"><p>${esc(item.from)} → ${esc(item.to)}</p><p>${item.direction==='even'?'Чётное':'Нечётное'} направление · ${esc(item.way)} путь</p><p>Знак расположен в начале указанного пикета; точное положение внутри пикета в исходной ведомости не приведено.</p></div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='source-break-place'){
    const item=modal.place;
    const location=item.located?`Знак совмещён с переломом профиля на ${coordinateLabel(item.coordinate/1000)} по карте.`:'В данных профиля нет точки перелома в пределах этого километра. Знак показан ориентировочно.';
    const routeLabel=item.from===item.to?esc(item.from):`${esc(item.from)} → ${esc(item.to)}`;
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>Обрывное место · ${esc(item.kilometer)} км</header><div class="body"><p>${routeLabel}</p><p>${item.direction==='even'?'Чётное':'Нечётное'} направление · ${esc(item.way)} путь</p><p>${location}</p><p>На исходной фотографии указан только километр, без пикета.</p></div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='neighbor-station'){
    const station=modal.station,group=stationSourceGroup(station,num(viewSector??state.tracker.sector));
    if(group)return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>${esc(group.title)}</header><div class="body"><b>Основная скорость: ${esc(group.speed)} км/ч</b>${group.rows.map(row=>`<div class="source-detail-row"><span>${esc(row.name)}</span><b>${esc(row.speeds.join(' / '))} км/ч</b><small>${esc(row.note)}</small></div>`).join('')}</div><div class="station-sheet-panel" hidden></div><footer><button class="station-sheet-button" data-action="station-sheet" data-station="${esc(group.name||station.name)}" aria-expanded="false">Ведомость</button><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>${esc(station.name)}</header><div class="body"><p>${coordinateLabel(station.coordinate/1000)}</p></div><div class="station-sheet-panel" hidden></div><footer><button class="station-sheet-button" data-action="station-sheet" data-station="${esc(station.name)}" aria-expanded="false">Ведомость</button><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='source-brake-list'){
    const routeId=sourceRouteAt(state.tracker.km*1000+num(state.tracker.offset))||state.tracker.route;
    const route=sourceMap.routes[routeId];
    const items=brakesForDirection(route.brakes,state.tracker.even,state.tracker.trainCategory);
    const extra=['yurty-taishet','taishet-nizh'].includes(routeId)?brakesForDirection(sourceMap.unmappedBrakes,state.tracker.even,state.tracker.trainCategory):[];
    const rows=items.map(b=>`<button class="source-choice" data-action="source-brake-detail" data-id="${esc(b.record_id)}">${esc(b.segment)} · ${esc(b.location)} · ${esc(b.speed_kmh)} км/ч · ${esc(b.distance_m)} м</button>`).join('');
    const unplaced=extra.map(b=>`<button class="source-choice" data-action="source-brake-detail" data-id="${esc(b.record_id)}">Без привязки: ${esc(b.segment)} · ${esc(b.location)} · ${esc(b.speed_kmh)} км/ч</button>`).join('');
    return `<div class="modal-shade" data-action="close-modal"><div class="modal"><header>Пробы тормозов</header><div class="body source-choice-list">${rows||'<p>Для этого направления и категории записей нет</p>'}${unplaced?`<p>Записи вне координат участка в источнике:</p>${unplaced}`:''}</div><footer><button class="quiet" data-action="close-modal">Закрыть</button></footer></div></div>`;
  }
  if(modal.type==='day')return `<div class="modal-shade" data-action="close-modal"><form class="modal" data-form="day"><header>${modal.id?'Изменить день':'Новый рабочий день'}</header><div class="body">${field('Дата','date',modal.value?.date||today(),'date','required')}${field('Явка','signOn',modal.value?.signOn||localDatetime(),'datetime-local','required')}${field('Сдача','signOff',modal.value?.signOff||localDatetime(),'datetime-local','required')}${field('Норма часов','norm',modal.value?.norm||0,'number','min="0" step="0.01"')}</div><footer><button class="quiet" type="button" data-action="close-modal">Отмена</button><button class="action">Сохранить</button></footer></form></div>`;
  if(modal.type==='train')return drawTrainModal();
  if(modal.type==='position')return `<div class="modal-shade" data-action="close-modal"><form class="modal" data-form="position"><header>Положение на профиле</header><div class="body">${field('Километр','km',Math.floor(state.tracker.km),'number','min="0" step="1"')}${field('Пикет (0–9)','picket',Math.floor((state.tracker.km%1)*10),'number','min="0" max="9" step="1"')}${field('Участок','sector',state.tracker.sector,'number','min="0" max="60" step="1"')}${field('Поправка, м','offset',state.tracker.offset,'number','step="1"')}</div><footer><button class="quiet" type="button" data-action="close-modal">Отмена</button><button class="action">Применить</button></footer></form></div>`;
  if(modal.type==='limit'){
    const current=state.tracker.km+state.tracker.offset/1000;
    const start=coordinateParts(modal.value?.from??current),end=coordinateParts(modal.value?.to??current+1);
    const way=Number(modal.value?.way??state.tracker.way);
    const wayOptions=Array.from({length:25},(_,i)=>`<option value="${i+1}" ${way===i+1?'selected':''}>${i+1}</option>`).join('');
    return `<div class="modal-shade" data-action="close-modal"><form class="modal limit-modal" data-form="limit"><header>${modal.id?'Изменить предупреждение':'Новое предупреждение'}</header><div class="body limit-fields"><div class="limit-row limit-row-start">${field('Начало · км','startKm',start.km,'number','min="1" step="1" inputmode="numeric" required')}${field('пк','startPk',start.pk,'number','min="1" max="10" step="1" inputmode="numeric" required')}</div><div class="limit-row limit-row-end">${field('Конец · км','endKm',end.km,'number','min="1" step="1" inputmode="numeric" required')}${field('пк','endPk',end.pk,'number','min="1" max="10" step="1" inputmode="numeric" required')}<label class="field"><span>Путь</span><select name="way" aria-label="Путь">${wayOptions}</select></label></div>${field('Скорость, км/ч','speed',modal.value?.speed??60,'number','min="0" step="1" inputmode="numeric" required')}</div><footer><button class="quiet" type="button" data-action="close-modal">Отмена</button><button class="action">Сохранить</button></footer></form></div>`;
  }
  if(modal.type==='station')return `<div class="modal-shade" data-action="close-modal"><form class="modal" data-form="station"><header>Стоянка на станции</header><div class="body">${field('Станция','name',modal.value?.name||'','text','required')}${field('Километр','km',modal.value?.km??state.tracker.km,'number','min="0" step="0.1"')}${field('Прибытие','arrival',modal.value?.arrival||'','datetime-local')}${field('Отправление','departure',modal.value?.departure||'','datetime-local')}</div><footer><button class="quiet" type="button" data-action="close-modal">Отмена</button><button class="action">Сохранить</button></footer></form></div>`;
  return '';
}
function drawDay(){
  const d=state.days.find(x=>x.id===activeDay);if(!d){screen='home';render();return;}
  const work=minutes(d.signOn,d.signOff);
  app.innerHTML=`${header('Рабочий день')}<main class="screen-page"><div class="card"><div class="row"><h2>${esc(new Intl.DateTimeFormat('ru-RU',{dateStyle:'long'}).format(dateObj(d.date)))}</h2><button data-action="edit-day">Изменить</button></div><div>Явка ${timeOnly(d.signOn)} · сдача ${timeOnly(d.signOff)}</div><div>Рабочее время ${fmtTime(work)} · норма ${esc(d.norm||0)} ч</div></div><div class="row"><h2>Поезда</h2><button class="action" data-action="new-train">+ Добавить</button></div>${(d.trains||[]).map(t=>{const duration=minutes(t.depart,t.arrive);const speed=duration?num(t.distance)/(duration/60):0;return `<div class="card"><div class="row"><div class="trip-title">Поезд ${esc(t.number||'без номера')}</div><button data-action="edit-train" data-id="${esc(t.id)}">Изменить</button></div><p>${esc(t.from||'—')} → ${esc(t.to||'—')}</p><div class="muted">${timeOnly(t.depart)} – ${timeOnly(t.arrive)} · ${esc(t.distance||0)} км · ${esc(t.weight||0)} т · ${esc(t.axles||0)} осей</div><div><span class="pill">Тех. скорость ${speed.toFixed(1)} км/ч</span><span class="pill">Топливо ${esc(t.fuelFact||0)} / ${esc(t.fuelNorm||0)}</span><span class="pill">Экономия ${money(num(t.fuelNorm)-num(t.fuelFact))}</span></div><button class="quiet" data-action="delete-train" data-id="${esc(t.id)}">Удалить поезд</button></div>`}).join('')||'<div class="empty">Поездов пока нет</div>'}<button class="quiet" data-action="delete-day">Удалить день</button></main>${modal?drawModal():''}`;
}
function settingsRow(title,subpage,summary=''){return `<button class="settings-row" data-action="settings-page" data-page="${subpage}"><span>${title}</span>${summary?`<small>${summary}</small>`:''}</button>`}
function settingsInput(label,name,unit=''){return `<label class="settings-row settings-input"><span>${label}</span><input name="${name}" type="number" min="0" step="0.01" value="${esc(state.settings[name]??0)}">${unit}</label>`}
function drawSettings(){
  try{sessionStorage.setItem('speeds2-settings-subpage',settingsPage||'tracker')}catch{}
  const s=state.settings;
  let body='';
  if(!settingsPage)body=`${settingsRow('Настройки профиля','tracker')}<label class="settings-row"><span>Не выключать экран (всё приложение)</span><input type="checkbox" data-screen-awake-toggle ${(()=>{try{return localStorage.getItem('speeds2-screen-awake-v1')!=='0'?'checked':''}catch{return 'checked'}})()}></label><div class="settings-row"><small data-screen-awake-status>Проверка удержания экрана…</small></div><button class="settings-row" data-action="timer-settings"><span>Настройки секундомера</span></button>`;
  else if(settingsPage==='display')body=`<label class="settings-row"><span>Показывать координаты объектов на карте</span><input type="checkbox" name="showMapCoordinates" ${s.showMapCoordinates?'checked':''}></label><label class="settings-row"><span>Показывать светофоры</span><input type="checkbox" name="showSignals" ${s.showSignals!==false?'checked':''}></label><label class="settings-row"><span>Показывать пробы тормозов</span><input type="checkbox" name="showBrakes" ${s.showBrakes!==false?'checked':''}></label><label class="settings-row"><span>Обрывные места</span><small>На выбранном пути и направлении</small><input type="checkbox" name="showBreakPlaces" ${s.showBreakPlaces!==false?'checked':''}></label><label class="settings-row"><span>Обходы</span><small>Нет данных о координатах</small><input type="checkbox" disabled></label><label class="settings-row"><span>Осмотры</span><small>Нет данных о координатах</small><input type="checkbox" disabled></label><label class="settings-row"><span>Нейтральные вставки</span><small>Тайшет — Коршуниха, по направлению и пути</small><input type="checkbox" name="showNeutralInserts" ${s.showNeutralInserts!==false?'checked':''}></label><label class="settings-row"><span>Показывать переезды на карте</span><input type="checkbox" name="showCrossings" ${s.showCrossings?'checked':''}></label>`;
  else if(settingsPage==='database')body=`${settingsRow('Обновить данные участков','catalog','Справочники включены в HTML-версию')}${settingsRow('Загрузить базу из файла','import-db','JSON-копия HTML-версии')}${settingsRow('Сохранить базу в файл','export-db','Сохранить участки и поездки в файл')}${settingsRow('Резервное копирование','backup','Экспорт в файл')}${settingsRow('Дата обновления','date','5.05.23 15:04, v43')}<input type="file" accept="application/json,.json" id="import-file" class="hidden">`;
  else if(settingsPage==='tariff')body=`<form data-form="settings">${settingsInput('Тарифная ставка','hourlyRate','руб.')}${settingsInput('Районный коэффициент','regionFactor','%')}${settingsInput('Северный коэффициент','northernFactor','%')}${settingsInput('Надбавка за класс','classBonus','%')}${settingsInput('Зональная надбавка','zoneBonus','%')}${settingsInput('Бамовская надбавка','bamBonus','%')}${settingsInput('Ком. расходы (за поездку)','tripExpenses','руб.')}<button class="action settings-save">Сохранить</button></form>`;
  else if(settingsPage==='fuel')body=`<label class="settings-row"><span>Ограничить пережог</span><small>Ограничить максимальный пережог/экономию до 10% от нормы</small><input type="checkbox" name="restrictOveruse" ${s.restrictOveruse?'checked':''}></label>`;
  else if(settingsPage==='interface')body=`<label class="settings-row"><span>Норма на сегодня по шестидневке</span><small>Норма на сегодня по пятидневке вместо шестидневки</small><input type="checkbox" name="fiveDayNorm" ${s.fiveDayNorm?'checked':''}></label><form data-form="settings">${settingsInput('Количество секций по умолчанию','defaultSections')}${settingsInput('Количество цифр в счётчике','counterDigits')}${settingsInput('Уклон по умолчанию','defaultGradient','‰')}${settingsInput('Нажатие на 100 т по умолчанию','defaultPressure')}<button class="action settings-save">Сохранить</button></form>`;
  else if(settingsPage==='tracker')body=`<div class="settings-row"><span>Электронная карта</span><small>${profile.length} отрезков профиля, ${waypoints.length} GPS-точек; скорости по категориям из нового источника</small><small>${personalProfile?'Мои изменения · неофициальные данные':'Исходные данные'} · ревизия ${profileRevision}</small></div><button class="settings-row" data-action="profile-editor"><span>Редактировать данные</span></button>${settingsRow('Отображение','display')}<label class="settings-row"><span>Не выключать экран (всё приложение)</span><input type="checkbox" data-screen-awake-toggle ${(()=>{try{return localStorage.getItem('speeds2-screen-awake-v1')!=='0'?'checked':''}catch{return 'checked'}})()}></label><div class="settings-row"><small data-screen-awake-status>Проверка удержания экрана…</small></div>${voiceSettingsHTML()}<label class="settings-row"><span>Предупреждать о снижении скорости</span><input type="checkbox" name="alertSpeedChanges" ${s.alertSpeedChanges?'checked':''}></label><form data-form="tracker-settings"><label class="settings-row"><span>Серия локомотива и секционность</span><input name="consistSeries" autocomplete="off" list="profile-consist-series" value="${esc(consist.read()?.locoText||consist.read()?.series||'')}" style="width:100%;min-width:0;padding:8px"><datalist id="profile-consist-series">${consist.options(consist.read()?.series||'')}</datalist></label><label class="settings-row settings-input"><span>Условная длина состава</span><input name="conditionalLength" type="text" inputmode="decimal" value="${esc(consist.read()?.conditional||'')}"></label><label class="settings-row settings-input" id="consistManualRow" ${consist.get(consist.read()?.series)?.metres===null?'':'hidden'}><span>Длина локомотива, м (уточните по паспорту)</span><input name="manualLocoLength" type="text" inputmode="decimal" value="${esc(consist.read()?.manualLoco||'')}"></label><div class="settings-row"><span>Расчётная длина поезда с локомотивом</span><strong id="consistLengthResult">${esc(consist.label(consist.read()))}</strong><small id="consistLengthStatus">${consist.calc(consist.read()).metres===null?'Длина не рассчитана. Текущая длина профиля: '+esc(state.tracker.trainLength)+' м. Проверьте данные перед движением.':'Общие данные со справкой ВУ-45. Условная длина × 14 м + локомотив.'}</small></div><label class="settings-row settings-input"><span>Расстояние до снижения скорости, м</span><input name="alertBefore" type="number" min="0" step="1" value="${esc(s.alertBefore)}"></label><button class="action settings-save">Сохранить</button></form>`;
  else if(settingsPage==='timer')body=`<iframe title="Настройки таймера" src="${(window.railPage?.('../stopwatch-settings.html')||'../stopwatch-settings.html')}?embedded=1" style="width:100%;height:75vh;border:0"></iframe>`;
  else if(settingsPage==='timezone')body=`<div class="settings-row">Часовой пояс устройства: ${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)}</div>`;
  else if(settingsPage==='version')body='<div class="settings-row">Блокнот машиниста 0.6.9 · HTML</div>';
  else body='<div class="settings-row">Настройка доступна в установленном приложении.</div>';
  body+=`<div class="settings-row"><small>Дата версии приложения: ${esc(updateDate||'неизвестна')}</small></div>`;
  app.innerHTML=`${header(settingsPage?({'database':'База данных','interface':'Настройки интерфейса','display':'Отображение','fuel':'Расчёт топлива','tariff':'Тарифная ставка и надбавки','tracker':'Настройки профиля'}[settingsPage]||'Настройки'):'Настройки')}<main class="settings-page">${body}</main>${modal?drawModal():''}`;
  refreshVoiceUI();
}
function drawCalculator(){
  const v=state.calculator;
  const hauls=(catalog.haul||[]).map(h=>[h._id,h.haul]);
  const locos=(catalog.loco||[]).map(l=>[l._id,l.line]);
  const types=[['cargo','Грузовой'],['passenger','Пассажирский'],['reserve','Резерв'],['work','Хозяйственный']];
  app.innerHTML=`${header('Расчёт электроэнергии')}<main class="calc-page"><form data-form="calculator">${optionField('Тип поезда','trafficType',types,v.trafficType||'cargo')}${optionField('Участок','haulId',hauls,v.haulId||'2')}<label class="check-row"><span>Рассчитать вручную</span><input name="manual" type="checkbox" ${v.manual?'checked':''}></label><h3>Данные поезда</h3>${field('Вес поезда','weight',v.weight||'','number','min="0"')}${field('Количество осей','axles',v.axles||'','number','min="0"')}<h3>Данные локомотива</h3>${optionField('Локомотив','locoId',locos,v.locoId||'6')}<label class="check-row"><span>С толкачом</span><input name="withPusher" type="checkbox" ${v.withPusher?'checked':''}></label><div class="optional-fields">${field('Участок подталкивания, км','pusherLength',v.pusherLength||0,'number','min="0" step="0.1"')}${field('Секций толкача','pusherSections',v.pusherSections||0,'number','min="0"')}</div><h3>Простой и трогание</h3>${field('Троганий','stops',v.stops||0,'number','min="0"')}${field('Время простоя, мин','idleMinutes',v.idleMinutes||0,'number','min="0"')}<div class="optional-fields">${field('Удельный расход вручную','manualUdr',v.manualUdr||0,'number','min="0" step="0.001"')}${field('Норма простоя','idleRate',v.idleRate||0,'number','min="0" step="0.001"')}${field('Норма трогания','getawayRate',v.getawayRate||0,'number','min="0" step="0.001"')}</div><h3>Результат</h3><div class="result-panel" id="calculator-result">${v.result?`Норма: ${esc(v.result.norm)} · Удельный расход: ${esc(v.result.udr)}`:''}</div><div class="muted" id="calculator-haul">Длина участка: ${esc((catalog.haul||[]).find(h=>String(h._id)===String(v.haulId||'2'))?.length_of_haul||0)} км</div><button class="text-action">РАССЧИТАТЬ</button></form></main>`;
}
function drawBrakes(){
  const v=state.brakes,result=calculateBrakes({...v,gradient:v.gradient??state.settings.defaultGradient,pressurePer100:v.pressurePer100??state.settings.defaultPressure});
  app.innerHTML=`${header('Справка о тормозах')}<main class="calc-page brake-page"><form data-form="brakes">${field('Вес поезда','weight',v.weight||'','number','min="0"')}<div class="form-grid">${optionField('Уклон, ‰','gradient',gradients.map(n=>[n,n]),v.gradient??state.settings.defaultGradient)}${field('Нажатие на 100 т','pressurePer100',v.pressurePer100??state.settings.defaultPressure,'number','min="0" step="0.1"')}</div><div class="brake-result"><div>Фактическое нажатие на 100 т <b data-brake-result="actualPer100">${result.actualPer100??''}</b></div><div>Требуемое нажатие <b data-brake-result="requiredPressing">${result.requiredPressing??''}</b></div><div>Требуется ручников <b data-brake-result="handbrakes">${result.handbrakes==null?'':`${result.handbrakes} (${result.handbrakesExact})`}</b></div><div>Требуется башмаков <b data-brake-result="shoes">${result.shoes??''}</b></div></div><div class="brake-columns"><span>Нажатие на ось</span><span>Количество осей</span><span>Нажатие колодок</span></div>${result.rows.map(r=>`<div class="brake-columns"><span>${r.pressure}</span><input type="number" name="axles_${String(r.pressure).replace('.','_')}" min="0" step="1" value="${esc(r.axles||'')}"><span data-brake-row="${r.pressure}">${r.axles?r.pressing:''}</span></div>`).join('')}<div class="brake-total">Всего осей: ${result.totalAxles} · Нажатие колодок: ${result.actualPressing}</div></form></main>`;
}
function drawHelp(){app.innerHTML=`${header('Справка')}<main class="screen-page"><div class="card"><h2>Справка приложения</h2><div class="two-actions"><button data-action="help-page" data-page="help_main">Основные расчёты</button><button data-action="help-page" data-page="help_manual">Инструкция</button><button data-action="help-page" data-page="help_trains">Поезда</button></div></div><iframe title="Справка" src="source-assets/assets/help_main.html" style="width:100%;height:70vh;border:0;background:white" id="help-frame"></iframe></main>`;}
let activeDay=null;
function drawList(){
  const limits=listMode==='limits'; const items=limits?state.limits:state.stations;
  app.innerHTML=`<div class="landscape-list">${header(limits?'Предупреждения':'Стоянки на станциях')}<main class="screen-page">${limits&&items.length?`<button class="warning-delete-all" data-action="delete-all-limits">Удалить все записи</button>`:''}${items.map(x=>limits?`<div class="item warning-row"><span class="warning-summary">${coordinateLabel(x.from)} — ${coordinateLabel(x.to)} · ${esc(x.speed)} км/ч · путь ${esc(x.way||1)}</span><span class="warning-actions"><button data-action="edit-limit" data-id="${esc(x.id)}" aria-label="Изменить предупреждение">✎</button><button data-action="delete-limit" data-id="${esc(x.id)}" aria-label="Удалить предупреждение">🗑</button></span></div>`:`<div class="item row"><div><b>${esc(x.name)}</b><div class="muted">${esc(x.km)} км · ${timeOnly(x.arrival)} – ${timeOnly(x.departure)}</div></div><div><button data-action="edit-station" data-id="${esc(x.id)}">✎</button><button data-action="delete-station" data-id="${esc(x.id)}">×</button></div></div>`).join('')||'<div class="empty">Записей нет</div>'}</main><button class="fab" data-action="${limits?'new-limit':'new-station'}">+</button></div>${modal?drawModal():''}`;
}
function currentTrack(){return state.tracker.way===1?(state.tracker.even?'1n':'1'):(state.tracker.even?'2':'2n')}
let stationEndCache=new WeakMap();
function stationDisplayEnd(station,objects,direction){
  let cached=stationEndCache.get(objects);if(!cached){cached=new Map();stationEndCache.set(objects,cached)}const key=station.coordinate+'|'+station.name+'|'+direction+'|'+station.length;if(cached.has(key))return cached.get(key);
  const nominalEnd=station.coordinate+direction*station.length;
  const exits=objects.filter(o=>o.type===1&&/^[ЧН]\d/iu.test(o.name)&&
    (o.coordinate-station.coordinate)*direction>station.length*.4&&
    (o.coordinate-nominalEnd)*direction<=0);
  const end=exits.length?exits.sort((a,b)=>(b.coordinate-a.coordinate)*direction)[0].coordinate:nominalEnd;cached.set(key,end);return end;
}
function nextLightDistance(){
  if(!phoneMap)return 0;
  const current=state.tracker.km*1000+num(state.tracker.offset);
  const distances=objectsOn(num(state.tracker.sector),currentTrack()).filter(o=>o.type===1)
    .map(o=>(o.coordinate-current)*(state.tracker.even?1:-1)).filter(distance=>distance>0);
  return distances.length?Math.round(Math.min(...distances)):0;
}
function occupiedSpeed(head,length,direction,intervals,margin=0){
  if(!Number.isFinite(head)||!Number.isFinite(length)||length<0||![-1,1].includes(direction)||!Number.isFinite(margin)||margin<0)return null;
  const tail=head-direction*length,low=Math.min(head,tail)-margin,high=Math.max(head,tail)+margin;
  const valid=intervals.filter(i=>Number.isFinite(i.from)&&Number.isFinite(i.to)&&i.to>i.from&&Number.isFinite(i.speed)&&i.speed>=0);
  const contains=(i,p)=>direction===1?i.from<=p&&p<i.to:i.from<p&&p<=i.to;
  if(!valid.some(i=>contains(i,low))||!valid.some(i=>contains(i,high)))return null;
  const occupied=valid.filter(i=>direction===1?i.to>low&&i.from<=high:i.to>=low&&i.from<high).sort((a,b)=>a.from-b.from);
  let end=low,lowest=Infinity;
  for(const i of occupied){if(i.from>end)return null;end=Math.max(end,i.to);lowest=Math.min(lowest,i.speed);}
  return end>=high&&Number.isFinite(lowest)?lowest:null;
}
let previousCircleSpeed=null,circleFlashStart=null,circleFlashTimer=null;
const actualSpeedSamples=[];let lastGpsSettingsSave=0;
let speedTraceBreak=true;
function liveActualSpeed(){
  if(!state.tracker.gps||gpsStatus!=='fixed'||!lastPosition||Date.now()-lastPosition.time>=30000||lastPosition.accuracy>50)return null;
  return Number.isFinite(lastPosition.speed)&&lastPosition.speed>=0?lastPosition.speed:null;
}
function actualSpeedState(actual,limit){if(!Number.isFinite(actual)||!Number.isFinite(limit))return 'unknown';const delta=limit-actual;return delta<=2?'near':delta<=5?'warning':'normal';}
function paintActualCircle(){
  const el=app.querySelector('.actual-speed');if(!el)return;
  const speed=liveActualSpeed(),limit=el.dataset.limit===''?null:Number(el.dataset.limit);
  el.dataset.level=actualSpeedState(speed,limit);
  const value=speed===null?'—':state.tracker.speedPrecise?speed.toFixed(1):String(Math.round(speed));
  if(el.textContent!==value)el.textContent=value;
  el.setAttribute('aria-label','Фактическая скорость по GPS: '+value+' км/ч. Справочное значение.');
}
function recordActualSpeed(match,timestamp,speed,accuracy){
  if(!Number.isFinite(speed)||speed<0||!Number.isFinite(accuracy)||accuracy>50){speedTraceBreak=true;return;}
  const last=actualSpeedSamples.at(-1),track=currentTrack(),sector=Number(match.sector),km=match.km+num(state.tracker.offset)/1000;
  const separate=speedTraceBreak||!last||last.sector!==sector||last.track!==track||timestamp-last.time>30000||timestamp<=last.time||Math.abs(km-last.km)>2;
  if(last&&!separate&&Math.abs(km-last.km)<.005&&Math.abs(speed-last.speed)<.5)return;
  actualSpeedSamples.push({km,speed,time:timestamp,sector,track,join:!separate});
  speedTraceBreak=false;if(actualSpeedSamples.length>6000)actualSpeedSamples.splice(0,actualSpeedSamples.length-6000);
}
function paintCircleFlash(){
  const circle=app.querySelector('.current-speed-limit');
  const elapsed=circleFlashStart===null?Infinity:performance.now()-circleFlashStart;
  if(circle)circle.style.opacity=elapsed<2500&&Math.floor(elapsed/250)%2===0?'0.25':'';
  if(elapsed>=2500){circleFlashStart=null;if(circleFlashTimer!==null){clearInterval(circleFlashTimer);circleFlashTimer=null;}}
}
function updateCircleFlash(speed){
  if(speed!==null&&previousCircleSpeed!==null&&speed!==previousCircleSpeed){
    circleFlashStart=performance.now();
    if(circleFlashTimer===null)circleFlashTimer=setInterval(paintCircleFlash,50);
  }else if(speed===null){
    circleFlashStart=null;
  }
  previousCircleSpeed=speed;
  paintCircleFlash();
}
function trackerAllowedSpeed(){
  const atMeters=state.tracker.km*1000+num(state.tracker.offset);
  const direction=state.tracker.even?1:-1;
  const gpsUsable=!state.tracker.gps||(gpsStatus==='fixed'&&lastPosition&&Number.isFinite(lastPosition.accuracy)&&Date.now()-lastPosition.time<60000);
  const margin=state.tracker.gps&&gpsUsable?lastPosition.accuracy:0;
  const allowedSpeed=gpsUsable?occupiedSpeed(atMeters,Number(state.tracker.trainLength),direction,routeSpeedIntervals(num(state.tracker.sector),currentTrack(),state.tracker.way,atMeters),margin):null;
  return allowedSpeed;
}
let liveProfileFrame=null;
function updateLiveTracker(){
  if(screen!=='tracker'||modal||dragX!=null||document.hidden)return;
  if(liveProfileFrame!=null)return;
  liveProfileFrame=requestAnimationFrame(()=>{
    liveProfileFrame=null;if(screen!=='tracker'||modal||dragX!=null||document.hidden)return;
    const coord=app.querySelector('.tracker-head .coord'),allowed=app.querySelector('.current-speed-limit'),actual=app.querySelector('.actual-speed'),distance=app.querySelector('.tracker-bottom [data-action="position"]');
    if(!coord||!allowed||!actual){drawTracker();return;}
    const km=state.tracker.km,position=state.tracker.coordinateSimple?`${Math.floor(km)+1} км ${Math.floor((km%1)*10)+1} пк`:km.toFixed(3);
    if(coord.textContent!==position)coord.textContent=position;
    const limit=trackerAllowedSpeed(),value=limit==null?'—':String(limit);if(allowed.textContent!==value){allowed.textContent=value;allowed.setAttribute('aria-label','Разрешённая скорость: '+value+' км/ч. Центрировать профиль.');}
    actual.dataset.limit=limit==null?'':String(limit);updateCircleFlash(limit);paintActualCircle();
    const gps=app.querySelector('.tracker-head .gps');if(gps){gps.className='gps gps-'+gpsStatus;gps.title=gpsMessage||'GPS';}
    if(distance){const label=nextLightDistance()+' м';if(distance.textContent!==label)distance.textContent=label;}
    paintPinRemaining();requestProfilePaint();
  });
}
function drawTracker(){
  const km=state.tracker.km;
  const position=state.tracker.coordinateSimple?`${Math.floor(km)+1} км ${Math.floor((km%1)*10)+1} пк`:km.toFixed(3);
  const sw=state.tracker.stopwatch;
  const overlay=sw.running?`<div class="stopwatch-overlay"><button data-action="stopwatch-pause" id="stopwatch-display">00:00:00</button><button data-action="stopwatch-reset">СБРОС</button></div>`:'';
  const lengthMode=state.tracker.lengthMode||0;
  const lengthOverlay=lengthMode?`<div class="length-overlay"><span>${lengthMode===1?'Поезд':'Локомотив'}</span><button data-action="length-down">−</button><strong>${lengthMode===1?state.tracker.trainLength:state.tracker.locoLength}</strong><button data-action="length-up">+</button></div>`:'';
  const gpsLabel=gpsMessage||({off:'GPS выключен. Нажмите для включения',searching:'Поиск координат',fixed:'Координаты получены',outside:'Координаты вне карты',error:'Ошибка GPS'}[gpsStatus]);
  const gpsNotice=gpsMessage?`<div class="gps-notice gps-notice-${gpsStatus}" role="status">${esc(gpsMessage)}</div>`:'';
  const allowedSpeed=trackerAllowedSpeed();
  app.innerHTML=`<div class="tracker-wrap"><div class="tracker"><div class="tracker-head"><div class="tracker-head-left"><button class="coord" data-action="coordinate-view" title="Переключить координаты">${position}</button><button class="map-location-button" data-action="source-route" title="Выбрать участок, путь, направление, тип поезда и координату без GPS" aria-label="Выбрать место на карте">⌖</button><button class="map-location-button" data-action="distance-pin" title="Отметить длину состава вперёд по GPS (справочно)" aria-label="Отметка длины состава" aria-pressed="${!!distancePin}" style="${distancePin?'color:#ff4747':''}">📌</button><button class="gps gps-${gpsStatus}" data-action="gps" title="${esc(gpsLabel)}" aria-label="${esc(gpsLabel)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.62 1 17.28 6.67 15.16 8.79 13.04 6.67 11.62 8.09 13.95 10.41 12.79 11.58 13.24 12.04C14.17 11.61 15.31 11.77 16.07 12.54L12.54 16.07C11.77 15.31 11.61 14.17 12.04 13.24L11.58 12.79 10.41 13.95 8.09 11.62 6.67 13.04 8.79 15.16 6.67 17.28 1 11.62 3.14 9.5 5.26 11.62 6.67 10.21 3.84 7.38C3.06 6.6 3.06 5.33 3.84 4.55L4.55 3.84C5.33 3.06 6.6 3.06 7.38 3.84L10.21 6.67 11.62 5.26 9.5 3.14 11.62 1M18 14A4 4 0 0 1 14 18V16A2 2 0 0 0 16 14H18M22 14A8 8 0 0 1 14 22V20A6 6 0 0 0 20 14H22Z"/></svg></button></div><div class="speed-signs"><button type="button" class="current-speed-limit" data-action="center-train" aria-label="Центрировать профиль на текущей координате. Разрешённая скорость: ${allowedSpeed==null?'не указана':`${allowedSpeed} километров в час`}" title="Вернуть профиль к текущей координате">${allowedSpeed==null?'—':allowedSpeed}</button></div><div class="tracker-head-right"><button data-action="toggle-way">П ${state.tracker.way}</button><button data-action="toggle-even">${state.tracker.even?'ЧЕТ':'НЕЧЕТ'}</button><button class="clock" data-action="stopwatch" id="tracker-clock"></button></div></div><canvas class="tracker-canvas" id="profile-canvas"></canvas>${gpsNotice}${recordingError()?`<div class="trip-save-error" role="alert">${esc(recordingError())}</div>`:''}<button class="train-target" data-action="length-cycle" aria-label="Длина поезда и локомотива"></button><div class="tracker-bottom"><button data-action="scale-down">−</button><span>${state.tracker.scale}</span><button data-action="scale-up">+</button><button data-action="position">${nextLightDistance()} м</button><span id="pin-remaining" ${distancePin?'':'hidden'} title="Остаток расстояния до второй метки по GPS" style="color:#ffde00;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums">${pinRemainingLabel()}</span><button type="button" class="actual-speed" data-action="speed" data-limit="${allowedSpeed==null?'':allowedSpeed}" data-level="unknown" title="Фактическая скорость по GPS, справочно. Нажмите для изменения точности">—</button><span class="spacer trip-actions"><button class="trip-rec ${recording()?'trip-recording':''}" data-action="trip-menu" title="Запись поездки" aria-label="Меню записи поездки"><span class="rec-dot"></span>REC</button>${recording()?previewGPSIcon():''}</span><button data-action="limits" title="Предупреждения ДУ-61" aria-label="Предупреждения ДУ-61" style="padding:0;line-height:0"><svg width="40" height="28" viewBox="0 0 40 28" aria-hidden="true"><rect x="1" y="1" width="38" height="26" rx="1" fill="#fff" stroke="#25313a"/><path d="M2 26 L25 2 L36 2 L13 26 Z" fill="#f4d23c"/><path d="M4 7h8 M4 11h5 M28 18h8 M26 22h10" stroke="#777" stroke-width="0.7"/><text x="20" y="16" text-anchor="middle" font-family="Arial,sans-serif" font-size="7" font-weight="bold" fill="#121212">ДУ-61</text></svg></button><button class="icon" data-action="tracker-settings" title="Настройки">⚙</button></div>${lengthOverlay}${overlay}</div></div>${modal?drawModal():''}`;
  if(movingObject){
    const hint=document.createElement('div');hint.style.cssText='position:absolute;z-index:5;left:8px;top:48px;background:#222;color:white;padding:7px;border-radius:5px;font:13px Arial';
    hint.innerHTML=`Перетащите маркер: ${esc(movingObject.object.name)} <button data-action="cancel-move-object" style="margin-left:8px">Отмена</button>`;
    document.querySelector('.tracker')?.append(hint);
  }
  if(sourceMap){
    const category=document.createElement('button');category.dataset.action='source-category';category.className='source-category-button';category.title='Категория поезда';category.textContent=`🚆 ${sourceMap.categories[state.tracker.trainCategory]||'Грузовой'}`;
    document.querySelector('.tracker-head-right [data-action="toggle-way"]').before(category);
  }
  updateCircleFlash(allowedSpeed);paintActualCircle();updateClock();paintProfile();
}
function updateClock(){paintPinRemaining();const e=document.getElementById('tracker-clock');if(e&&!window.parent?.__speedsProfileShell)e.textContent=new Date().toLocaleTimeString('ru-RU',{hour12:false,timeZone:'Europe/Moscow'});const t=document.getElementById('stopwatch-display');if(t){const sw=state.tracker.stopwatch,seconds=Math.floor((sw.elapsed+(sw.running?Date.now()-sw.startedAt:0))/1000);t.textContent=`${String(Math.floor(seconds/3600)).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;}}
let objectIndexSource=null,objectIndex=new Map(),elevationSource=null,elevationIndex=new Map();
function objectsOn(sector,track){if(objectIndexSource!==mapObjects){objectIndexSource=mapObjects;objectIndex=new Map();stationEndCache=new WeakMap();for(const o of mapObjects){const k=o.sector+'|'+o.track;let group=objectIndex.get(k);if(!group){group=[];objectIndex.set(k,group)}group.push(o)}}return objectIndex.get(sector+'|'+track)||[]}
function elevationSections(sector){if(elevationSource!==profile){elevationSource=profile;elevationIndex=new Map()}const key=phoneMap?sector:'all';if(!elevationIndex.has(key)){const sorted=(phoneMap?profile.filter(p=>p.sector===sector):profile.slice()).sort((a,b)=>a.start-b.start);let elevation=0;const sections=sorted.map(p=>{const section={...p,elevation};elevation+=p.length*p.gradient/1000;return section});elevationIndex.set(key,sections)}return elevationIndex.get(key)}
let winterRecords=[];
fetch('../winter-tests.json').then(r=>r.ok?r.json():null).then(data=>{winterRecords=Array.isArray(data?.records)?data.records:[];if(screen==='tracker')requestProfilePaint();}).catch(()=>{});
const winterName=s=>String(s||'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'');
let winterCache={key:'',map:null,records:null,items:[]};
function winterSections(sector,minKm,maxKm){
 if(!sourceMap||!winterRecords.length)return [];
 const way=state.tracker.way,kind=state.tracker.trainCategory,dir=state.tracker.even?'even':'odd',key=[sector,way,kind,dir,state.tracker.route].join('|');
 if(winterCache.key!==key||winterCache.map!==sourceMap||winterCache.records!==winterRecords){
  const out=[];
  for(const id of Object.keys(sourceMap.routes)){
   if((id==='bratsk')!==(sector===14))continue;
   const sectionId=['taishet-nizh','yurty-taishet'].includes(id)?'nizh-yurty':id;
   const keys=new Set(winterRecords.filter(r=>r.section_id===sectionId&&r.target_type==='segment'&&r.track===way&&r.direction===dir&&r.train_kind===kind).map(r=>r.target_key));
   if(!keys.size)continue;
   for(const g of sourcePage(sourceMap,id,sourceRuleWay(id,way),kind)?.groups||[]){
    if(g.kind!=='section'||!Number.isFinite(g.start)||!Number.isFinite(g.end))continue;
    const k=g.name.split(/\s+[-–—]\s+/).map(winterName).sort().join('|');
    if(keys.has(k)&&sourceRouteAt((g.start+g.end)/2,sector,way)===id)out.push({from:Math.min(g.start,g.end)/1000,to:Math.max(g.start,g.end)/1000});
   }
  }
  winterCache={key,map:sourceMap,records:winterRecords,items:out};
 }
 return winterCache.items.filter(g=>g.to>=minKm&&g.from<=maxKm);
}
let distancePin=null;
function pinScope(){return [state.tracker.sector,currentTrack(),state.tracker.even,state.tracker.route].join('|')}
function pinRemainingLabel(){
 const pin=distancePin;
 if(!pin||pin.scope!==pinScope()||!state.tracker.gps||gpsStatus!=='fixed'||!lastPosition||Date.now()-lastPosition.time>15000||lastPosition.accuracy>25)return '— м';
 return Math.max(0,Math.ceil((pin.to-state.tracker.km*1000-num(state.tracker.offset))*pin.dir))+' м';
}
function paintPinRemaining(){
 const el=app.querySelector('#pin-remaining');if(!el)return;
 el.hidden=!distancePin;const label=pinRemainingLabel();if(el.textContent!==label)el.textContent=label;
}
function toggleDistancePin(){
 if(distancePin){distancePin=null;if(screen==='tracker')drawTracker();return;}
 if(!state.tracker.gps||gpsStatus!=='fixed'||!lastPosition||Date.now()-lastPosition.time>15000||lastPosition.accuracy>25){alert('Для отметки нужна свежая точная GPS-координата (до 25 м).');return;}
 applyConsist();
 const length=consist.calc(consist.read()).metres;
 if(!Number.isFinite(length)||length<=0){alert('Укажите длину поезда с локомотивом в настройках состава.');return;}
 const dir=state.tracker.even?1:-1,from=state.tracker.km*1000+num(state.tracker.offset);
 distancePin={from,to:from+dir*length,dir,scope:pinScope(),sector:state.tracker.sector,track:currentTrack(),length,offset:num(state.tracker.offset),done:false};
 armSpeedAlertAudio();if(screen==='tracker')drawTracker();
}
function checkDistancePin(previous,match,timestamp,accuracy){
 const pin=distancePin;if(!pin||pin.done||pin.scope!==pinScope()||!previous||previous.sector!==match.sector||previous.track!==currentTrack()||accuracy>25||previous.accuracy>25||timestamp<=previous.time||timestamp-previous.time>15000)return;
 const head=match.km*1000+num(state.tracker.offset),old=previous.km*1000+num(state.tracker.offset);
 if((head-old)*pin.dir<=0||Math.abs(head-old)>(timestamp-previous.time)*120/3600+accuracy+previous.accuracy)return;
 if((head-pin.to)*pin.dir<accuracy||(old-pin.to)*pin.dir>=previous.accuracy)return;
 pin.done=true;pin.flashAt=performance.now();playShortSpeedAlert();
 if(Number.isFinite(accuracy)&&Number.isFinite(previous.accuracy)&&consist.calc(consist.read()).metres===pin.length&&num(state.tracker.offset)===pin.offset)voiceNotify('voiceControl');
 let tick=0;const timer=setInterval(()=>{if(distancePin!==pin||++tick>=10){clearInterval(timer);if(distancePin===pin){distancePin=null;if(screen==='tracker'&&!modal)drawTracker();}return;}if(screen==='tracker'&&!modal)requestProfilePaint();},250);
 requestProfilePaint();
}
function paintProfile(){
  const canvas=document.getElementById('profile-canvas');if(!canvas)return;
  const dpr=Math.min(devicePixelRatio||1,1.5),w=canvas.clientWidth,h=canvas.clientHeight;
  const pixelWidth=Math.max(1,Math.round(w*dpr)),pixelHeight=Math.max(1,Math.round(h*dpr));
  // Assigning canvas.width/height resets its bitmap and drawing state. Avoid
  // reallocating the full bitmap when only the map position has changed.
  if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
  if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const railTheme=document.documentElement.dataset.siteTheme==='rail-orange';
  const speedRailGradient=railTheme?ctx.createLinearGradient(0,0,0,h*.38):null;
  if(speedRailGradient){speedRailGradient.addColorStop(0,'#092743');speedRailGradient.addColorStop(.6,'#115ca6');speedRailGradient.addColorStop(1,'#087bd2');}
  const profileRailGradient=railTheme?ctx.createLinearGradient(0,profileAxisY(h,railTheme),0,h-1):null;
  if(profileRailGradient){profileRailGradient.addColorStop(0,'#164470');profileRailGradient.addColorStop(.6,'#0964ac');profileRailGradient.addColorStop(1,'#074880');}
  stationHitBoxes=[];signalHitBoxes=[];breakPlaceHitBoxes=[];neutralInsertHitBoxes=[];
  const axisY=profileAxisY(h,railTheme),bottomY=h-1,headX=w*.273,pxPerKm=w/9.2;
  const km=(viewKm??state.tracker.km)+state.tracker.offset/1000;
  const trainKm=state.tracker.km+state.tracker.offset/1000;
  const direction=state.tracker.even?1:-1;
  const toX=k=>headX+direction*(k-km)*pxPerKm;
  const sector=num(viewSector??state.tracker.sector);
  const activeTrack=currentTrack();
  const activeObjects=phoneMap?objectsOn(sector,activeTrack):[];
  const stationObjects=activeObjects.filter(o=>o.type===2);
  // Some single-line sections store station boundaries only against path 1.
  // Keep the selected path's signals/speeds, borrowing only missing station records.
  if(viewSector!==null&&state.tracker.way===2){
    const fallbackTrack=state.tracker.even?'1n':'1';
    const normalName=value=>String(value||'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'');
    for(const item of objectsOn(sector,fallbackTrack).filter(o=>o.type===2)){
      const name=normalName(item.name);if(name.length<4)continue;
      if(!stationObjects.some(existing=>{const n=normalName(existing.name);return n.length>=4&&(n.startsWith(name)||name.startsWith(n))&&Math.abs(existing.coordinate-item.coordinate)<10000}))stationObjects.push(item);
    }
  }
  stationObjects.sort((a,b)=>a.coordinate-b.coordinate);
  const edgeA=km-headX/(direction*pxPerKm),edgeB=km+(w-headX)/(direction*pxPerKm);
  const minKm=Math.min(edgeA,edgeB),maxKm=Math.max(edgeA,edgeB);
  ctx.strokeStyle='#aaa';ctx.lineWidth=1;ctx.font=`${Math.max(12,w*.014)}px Arial`;ctx.fillStyle='#eee';ctx.textAlign='center';
  const first=Math.floor(minKm),last=Math.ceil(maxKm);
  for(let k=first;k<=last;k++)for(let p=0;p<10;p++){
    const v=k+p/10,x=toX(v);if(x<0||x>w)continue;
    ctx.beginPath();ctx.moveTo(x,axisY);ctx.lineTo(x,bottomY);ctx.stroke();
    if(p===0){ctx.beginPath();ctx.moveTo(x,axisY-31);ctx.lineTo(x,axisY);ctx.stroke();ctx.fillText(String(k),x,axisY-35)}
    else if(p===5){ctx.beginPath();ctx.moveTo(x,axisY-18);ctx.lineTo(x,axisY);ctx.stroke()}
  }
  ctx.beginPath();ctx.moveTo(0,axisY);ctx.lineTo(w,axisY);ctx.moveTo(0,bottomY);ctx.lineTo(w,bottomY);ctx.stroke();
  const speedObjects=baseSpeedIntervals(sector,activeTrack,state.tracker.way,km*1000)
    .filter(speed=>speed.to/1000>=minKm&&speed.from/1000<=maxKm);
  const warningObjects=warningDisplayIntervals(sector,state.tracker.way)
    .filter(speed=>speed.to/1000>=minKm&&speed.from/1000<=maxKm);
  const covered=speedObjects.map(speed=>{
    const a=toX(speed.from/1000),b=toX(speed.to/1000);
    return [Math.max(0,Math.min(a,b)),Math.min(w,Math.max(a,b))];
  }).filter(([left,right])=>right>left).sort((a,b)=>a[0]-b[0]);
  let coveredUntil=0;
  ctx.fillStyle=railTheme?speedRailGradient:'#555d61';ctx.font=`${Math.max(11,w*.012)}px Arial`;ctx.textAlign='center';
  const paintMissingSpeed=(left,right)=>{
    if(right-left<3)return;
    ctx.fillRect(left,0,right-left,speedBandHeight(80,h));
    if(right-left>90){ctx.fillStyle='#e4e4e4';ctx.fillText('Н/Д', (left+right)/2,speedBandHeight(80,h)-5);ctx.fillStyle='#555d61';}
  };
  for(const [left,right] of covered){if(left>coveredUntil)paintMissingSpeed(coveredUntil,left);coveredUntil=Math.max(coveredUntil,right)}
  if(coveredUntil<w)paintMissingSpeed(coveredUntil,w);
  for(const speed of speedObjects){
    const x1=toX(speed.from/1000),x2=toX(speed.to/1000);
    const left=Math.max(0,Math.min(x1,x2)),right=Math.min(w,Math.max(x1,x2));
    if(right>left){ctx.fillStyle=speedFlashOn(speed.key)?'#f4df1d':railTheme?speedRailGradient:speed.inferred?'#647b84':'#587484';ctx.fillRect(left,0,right-left,speedBandHeight(speed.speed,h));if(railTheme){ctx.strokeStyle='#31b9ff';ctx.lineWidth=1.6;ctx.strokeRect(left,0,right-left,speedBandHeight(speed.speed,h));}}
  }
  const speedLabelFont=Math.max(15,Math.min(22,w*.021));
  ctx.font=`bold ${speedLabelFont}px Arial`;ctx.textAlign='center';
  const verticalSpeedLabels=[];
  const paintSpeedLabel=(from,to,speed,key)=>{
    const a=toX(from),b=toX(to),left=Math.max(0,Math.min(a,b)),right=Math.min(w,Math.max(a,b)),width=right-left;
    if(width<1)return;
    const label=`${speed} км/ч`,short=String(speed);
    const shown=ctx.measureText(label).width+8<=width?label:ctx.measureText(short).width+8<=width?short:'';
    if(!shown){verticalSpeedLabels.push({from,to,speed,key,left,right});return;}
    const x=(left+right)/2,y=Math.max(speedLabelFont,speedBandHeight(speed,h)-5),flashing=speedFlashOn(key);
    if(flashing){const textWidth=ctx.measureText(shown).width,fontSize=speedLabelFont;ctx.fillStyle='#f4df1d';ctx.fillRect(x-textWidth/2-5,y-fontSize,textWidth+10,fontSize+5);}
    ctx.fillStyle=flashing?'#202020':'#f1f1f1';ctx.fillText(shown,x,y);
  };
  for(const speed of speedObjects)paintSpeedLabel(speed.from/1000,speed.to/1000,speed.speed,speed.key);
  ctx.save();ctx.font='bold '+Math.max(17,Math.min(23,w*.025))+'px Arial';ctx.textAlign='left';ctx.fillStyle='#c5f4ff';ctx.strokeStyle='#183d59';ctx.lineWidth=3;
  for(const g of winterSections(sector,minKm,maxKm)){
   const left=Math.max(0,Math.min(toX(g.from),toX(g.to))),right=Math.min(w,Math.max(toX(g.from),toX(g.to)));
   if(right-left<24)continue;
   const size=Math.max(17,Math.min(23,w*.025));
   const x=Math.max(left+4,Math.min(right-size-4,w/2-size/2));
   // The sign in the header can protrude over the canvas. Keep the snowflake below it.
   const y=Math.min(axisY-8,Math.max(52,h*.16));ctx.strokeText('❄',x,y);ctx.fillText('❄',x,y);
  }ctx.restore();
  ctx.save();
  ctx.font=`${Math.max(9,Math.min(11,w*.008))}px Arial`;
  ctx.textAlign='left';ctx.fillStyle='#f1f1f1';
  ctx.shadowColor='#26363d';ctx.shadowBlur=3;
  for(let i=1;i<speedObjects.length;i++){
    const before=speedObjects[i-1],after=speedObjects[i];
    if(before.to!==after.from||before.speed===after.speed)continue;
    const x=toX(after.from/1000);
    if(x<0||x>w)continue;
    ctx.save();ctx.translate(x+4,7);ctx.rotate(Math.PI/2);
    ctx.fillText(coordinateLabel(after.from/1000),0,0);
    ctx.restore();
  }
  ctx.restore();
  // Separate temporary-warning layer; order labels and stepped boundaries stay fixed.
  ctx.save();
  // Paint each original warning, not merged calculation intervals. Restrictive bands
  // are painted last; draw labels afterwards so a neighbouring band cannot cover them.
  for(const warning of warningObjects){
    const x1=toX(warning.from/1000),x2=toX(warning.to/1000),left=Math.max(0,Math.min(x1,x2)),right=Math.min(w,Math.max(x1,x2));
    if(right<=left)continue;
    const height=speedBandHeight(warning.speed,h),width=right-left;
    ctx.fillStyle='rgba(245,145,34,.82)';ctx.fillRect(left,0,width,height);
    ctx.strokeStyle='#ffcf6a';ctx.lineWidth=1;ctx.strokeRect(left,0,width,height);
  }
  const shownWarningEdges=new Set();
  for(const warning of warningObjects){
    const x1=toX(warning.from/1000),x2=toX(warning.to/1000),left=Math.max(0,Math.min(x1,x2)),right=Math.min(w,Math.max(x1,x2));
    if(right<=left)continue;
    const height=speedBandHeight(warning.speed,h),width=right-left;
    const font=Math.max(15,Math.min(22,w*.021)),short=String(warning.speed);
    ctx.font=`bold ${font}px Arial`;ctx.textAlign='center';ctx.textBaseline='alphabetic';ctx.fillStyle='#171c20';
    if(ctx.measureText(short).width+4<=width&&height>=font+4)ctx.fillText(short,(left+right)/2,height-4);
    else {
      // A narrow picket has its real width, with a rotated number or a compact callout.
      const middle=(left+right)/2,tw=ctx.measureText(short).width;
      if(width>=font&&height>=tw+6){ctx.save();ctx.translate(middle,height-3);ctx.rotate(-Math.PI/2);ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(short,0,0);ctx.restore();}
      else {const x=Math.max(tw/2+3,Math.min(w-tw/2-3,middle)),y=Math.max(height+font+2,font+3);ctx.fillStyle='#f59122';ctx.fillRect(x-tw/2-2,y-font,tw+4,font+3);ctx.fillStyle='#171c20';ctx.fillText(short,x,y);}
    }
    const labelEdge=(x,m,isLeft)=>{
      if(x<0||x>w||shownWarningEdges.has(m))return;
      shownWarningEdges.add(m);
      ctx.save();ctx.font=`${Math.max(9,Math.min(11,w*.008))}px Arial`;ctx.fillStyle='#ffd38a';ctx.textAlign='left';ctx.textBaseline='middle';ctx.shadowColor='#222';ctx.shadowBlur=2;
      ctx.translate(Math.max(5,Math.min(w-5,x+(isLeft?-5:5))),3);ctx.rotate(Math.PI/2);ctx.fillText(coordinateLabel(m/1000),0,0);ctx.restore();
    };
    labelEdge(x1,warning.from,x1<=x2);labelEdge(x2,warning.to,x2<x1);
  }
  ctx.restore();
  for(const item of verticalSpeedLabels){
    const x=(item.left+item.right)/2,short=String(item.speed),fontSize=Math.max(12,Math.min(16,w*.017));
    ctx.save();ctx.font=`${fontSize}px Arial`;
    const length=ctx.measureText(short).width,bandHeight=speedBandHeight(item.speed,h);
    ctx.font=`${Math.max(9,Math.min(11,w*.008))}px Arial`;
    const coordinatesEnd=7+Math.max(ctx.measureText(coordinateLabel(item.from)).width,ctx.measureText(coordinateLabel(item.to)).width);
    const inside=bandHeight-coordinatesEnd>length+8;
    const bottom=inside?bandHeight-3:Math.max(bandHeight+3,coordinatesEnd+3)+length+3;
    const flash=speedFlashOn(item.key);
    ctx.fillStyle=flash?'#f4df1d':'#34414a';ctx.fillRect(x-fontSize/2-2,bottom-length-4,fontSize+4,length+6);
    ctx.translate(x,bottom);ctx.rotate(-Math.PI/2);ctx.font=`bold ${fontSize}px Arial`;ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.fillStyle=flash?'#202020':'#fff';ctx.fillText(short,0,0);ctx.restore();
  }
  ctx.textAlign='left';
  const sectorProfile=elevationSections(sector);
  const sectorHasVisibleProfile=sectorProfile.some(p=>(p.start+p.length)/1000>=minKm&&p.start/1000<=maxKm);
  const sections=sectorHasVisibleProfile?sectorProfile:(minKm>=4400&&maxKm<=4700?elevationSections(0):sectorProfile);
  const visible=sections.filter(p=>(p.start+p.length)/1000>=minKm&&p.start/1000<=maxKm);
  const elevationAt=at=>{const m=at*1000;let lo=0,hi=sections.length;while(lo<hi){const mid=(lo+hi)>>>1;if(sections[mid].start<m)lo=mid+1;else hi=mid}const p=sections[lo-1];if(p&&p.start<=m&&p.start+p.length>=m)return p.elevation+(m-p.start)*p.gradient/1000;const q=sections[lo];return q&&q.start===m?q.elevation:null};
  let profileY=()=>null;
  if(visible.length){
    const positions=[minKm,maxKm,...visible.flatMap(p=>[p.start/1000,(p.start+p.length)/1000])]
      .filter(at=>at>=minKm&&at<=maxKm).sort((a,b)=>a-b);
    const samples=[...new Set(positions)].map(at=>({at,elevation:elevationAt(at)})).filter(p=>p.elevation!=null);
    if(samples.length){
      const elevations=samples.map(p=>p.elevation),low=Math.min(...elevations),high=Math.max(...elevations);
      const topLimit=axisY+3,bottomLimit=bottomY-Math.min(Math.max(36,h*.08),(bottomY-axisY)*.55);
      const desiredVertical=Math.max(.5,h*.0016)*state.tracker.scale;
      const vertical=Math.min(desiredVertical,(bottomLimit-topLimit)/Math.max(1,high-low));
      const centerElevation=elevationAt(km)??(low+high)/2;
      let baseline=(topLimit+bottomLimit)/2+centerElevation*vertical;
      if(baseline-high*vertical<topLimit)baseline+=topLimit-(baseline-high*vertical);
      if(baseline-low*vertical>bottomLimit)baseline-=baseline-low*vertical-bottomLimit;
      profileY=at=>{const elevation=elevationAt(at);return elevation==null?null:baseline-elevation*vertical};
      ctx.beginPath();ctx.moveTo(toX(samples[0].at),bottomY);
      for(const sample of samples)ctx.lineTo(toX(sample.at),profileY(sample.at));
      ctx.lineTo(toX(samples.at(-1).at),bottomY);ctx.closePath();ctx.fillStyle=railTheme?profileRailGradient:'#979797';ctx.fill();
    }
    if(stationObjects.length){
      ctx.save();ctx.clip();ctx.fillStyle=railTheme?'#1b7ac080':'#617d8599';
      for(const station of stationObjects){
        const x1=toX(station.coordinate/1000),x2=toX(stationDisplayEnd(station,activeObjects,direction)/1000);
        const left=Math.max(0,Math.min(x1,x2)),right=Math.min(w,Math.max(x1,x2));
        if(right>left)ctx.fillRect(left,axisY,right-left,bottomY-axisY);
      }
      ctx.restore();
    }
    ctx.strokeStyle=railTheme?'#40b5ff':'#bbb';ctx.lineWidth=railTheme?2:1;ctx.stroke();
    ctx.save();ctx.strokeStyle='#252525';ctx.lineWidth=1;
    for(let i=1;i<sections.length;i++){
      const at=sections[i].start/1000;if(at<minKm)continue;if(at>maxKm)break;
      if(num(sections[i].gradient)===num(sections[i-1].gradient))continue;
      const x=toX(at),y=profileY(at);
      if(x<0||x>w||y==null)continue;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,bottomY);ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle='#e4edef';ctx.textAlign='center';
    for(const station of stationObjects){
      const end=stationDisplayEnd(station,activeObjects,direction);
      const x1=toX(station.coordinate/1000),x2=toX(end/1000);
      const x=(x1+x2)/2,at=(station.coordinate+end)/2000,surface=profileY(at);
      if(surface==null||x<0||x>w)continue;
      let fontSize=Math.min(Math.max(14,w*.017),Math.floor(bottomY-surface-12));
      if(fontSize<10)continue;
      ctx.font=`${fontSize}px Arial`;
      let textWidth=ctx.measureText(station.name).width;
      while(fontSize>11&&textWidth>Math.abs(x2-x1)-12){fontSize--;ctx.font=`${fontSize}px Arial`;textWidth=ctx.measureText(station.name).width;}
      if(textWidth>w-8)continue;
      const labelX=Math.max(textWidth/2+4,Math.min(w-textWidth/2-4,x));
      const nameY=(surface+bottomY)/2+fontSize*.35;
      ctx.fillText(station.name,labelX,nameY);
      ctx.fillRect(labelX-textWidth/2,nameY+3,textWidth,1);
      stationHitBoxes.push({x:labelX,y:nameY,width:textWidth,height:fontSize,station});
    }
    ctx.fillStyle='#f4ef00';ctx.font=`${Math.max(12,w*.015)}px Arial`;ctx.textAlign='center';
    for(const p of visible){
      const start=toX(p.start/1000),end=toX((p.start+p.length)/1000),x=(start+end)/2;
      const label=Number(p.gradient).toFixed(1),labelWidth=ctx.measureText(label).width;
      if(x-labelWidth/2>=0&&x+labelWidth/2<=w&&Math.abs(end-start)>=labelWidth+8)ctx.fillText(label,x,bottomY-6);
    }
  }else{ctx.fillStyle='#ddd';ctx.textAlign='center';ctx.font='14px Arial';ctx.fillText('Нет данных профиля',w/2,bottomY-20)}
  if(phoneMap){
    const before=stationObjects.filter(o=>o.coordinate/1000<=km).at(-1);
    const after=stationObjects.find(o=>o.coordinate/1000>km&&o.name!==before?.name);
    const behind=direction===1?before:after,ahead=direction===1?after:before;
    // Existing gray station labels, with incoming/outgoing norms in green.
    const ordered=(direction===1?stationObjects:stationObjects.slice().reverse()).filter((o,i,a)=>i===0||o.name!==a[i-1].name);
    function stationNormLabel(station,isRight){
      if(!station)return;
      const i=ordered.findIndex(o=>o===station||o.coordinate===station.coordinate&&o.name===station.name),prev=ordered[i-1],next=ordered[i+1];
      const route=state.tracker.route;
      const incoming=prev?tripRecorder.norm(prev.name,station.name,route):null;
      const outgoing=next?tripRecorder.norm(station.name,next.name,route):null;
      const parts=[{text:incoming==null?'':'('+incoming+') ',color:'#62eb70'},{text:isRight?station.name+' ›':'‹ '+station.name,color:'#838383'},{text:outgoing==null?'':' ('+outgoing+')',color:'#62eb70'}];
      ctx.save();ctx.textAlign='left';let size=Math.max(14,w*.021);
      const measure=()=>{ctx.font='bold '+size+'px Arial';return parts.reduce((n,p)=>n+ctx.measureText(p.text).width,0)};
      let total=measure();while(total>w*.48&&size>10){size--;total=measure();}
      let x=isRight?w-total-4:4;for(const part of parts){ctx.fillStyle=part.color;ctx.fillText(part.text,x,h*.27);x+=ctx.measureText(part.text).width;}ctx.restore();
    }
    stationNormLabel(behind,false);stationNormLabel(ahead,true);
    for(const signal of activeObjects){
      if(signal.type!==1||state.settings.showSignals===false)continue;
      const x=toX(signal.coordinate/1000);if(x<0||x>w)continue;
      ctx.strokeStyle='#777';ctx.beginPath();ctx.moveTo(x,axisY-10);ctx.lineTo(x,axisY-82);ctx.stroke();
      ctx.fillStyle='#eee';ctx.font=`${Math.max(11,w*.013)}px Arial`;ctx.textAlign='center';ctx.fillText(signal.name,x,axisY-84);ctx.textAlign='left';
      signalHitBoxes.push({x,top:axisY-100,bottom:axisY-18,object:signal});
      for(const [dy,color] of [[-54,'#a3a91d'],[-44,'#3f8a39'],[-34,'#913b3b']]){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,axisY+dy,Math.max(3,w*.003),0,Math.PI*2);ctx.fill()}
    }
    const sourceRoute=sourceRouteAt(km*1000,sector,state.tracker.way);
    const brakeMarkers=state.settings.showBrakes===false?[]:brakesForDirection(sourceMap?.routes?.[sourceRoute]?.brakes,state.tracker.even,state.tracker.trainCategory);
    for(const brake of brakeMarkers){
      const coordinate=(brake.km-1)+(brake.picket-1)/10,x=toX(coordinate);
      if(x<0||x>w)continue;
      const signSize=Math.max(18,Math.min(25,w*.019)),signTop=axisY-84;
      ctx.strokeStyle='#adb2b3';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,axisY-15);ctx.lineTo(x,signTop+signSize);ctx.stroke();
      ctx.fillStyle='#fff';ctx.fillRect(x-signSize/2,signTop,signSize,signSize);
      ctx.strokeStyle='#a72830';ctx.lineWidth=3;ctx.strokeRect(x-signSize/2,signTop,signSize,signSize);
      ctx.fillStyle='#8b1d24';ctx.font=`bold ${Math.max(10,signSize*.48)}px Arial`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('НТ',x,signTop+signSize/2+1);ctx.textBaseline='alphabetic';
    }
    const crossings=state.settings.showCrossings?(crossingIndex.bySector.get(sector)||[]):[];
    for(const crossing of crossings){
      const x=toX(crossing.coordinate/1000);if(x<0||x>w)continue;
      const size=Math.max(18,Math.min(25,w*.019)),top=axisY-84;
      ctx.strokeStyle='#adb2b3';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,axisY-15);ctx.lineTo(x,top+size);ctx.stroke();
      if(crossingIcon.complete&&crossingIcon.naturalWidth)ctx.drawImage(crossingIcon,x-size/2,top,size,size);
      else{ctx.fillStyle='#fff';ctx.strokeStyle='#d71920';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x-size/2,top+size);ctx.lineTo(x+size/2,top+size);ctx.closePath();ctx.fill();ctx.stroke();}
    }
    for(const place of state.settings.showNeutralInserts===false?[]:neutralInsertsFor(neutralInsertData,sector,state.tracker.way,state.tracker.even)){
      const x=toX(place.coordinate/1000);if(x<0||x>w)continue;
      const size=Math.max(24,Math.min(33,w*.026)),top=axisY-122;
      ctx.strokeStyle='#adb2b3';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,axisY-15);ctx.lineTo(x,top+size);ctx.stroke();
      if(neutralInsertIcon.complete&&neutralInsertIcon.naturalWidth)ctx.drawImage(neutralInsertIcon,x-size/2,top,size,size);
      neutralInsertHitBoxes.push({x,top,size,place});
    }
    for(const place of state.settings.showBreakPlaces===false?[]:breakPlacesFor(breakPlaceData,sector,state.tracker.way,state.tracker.even,profile)){
      const x=toX(place.coordinate/1000);if(x<0||x>w)continue;
      const surface=profileY(place.coordinate/1000),size=25,top=(surface??axisY+12)+11;
      ctx.save();ctx.globalAlpha=place.located?1:.55;
      if(breakPlaceIcon.complete&&breakPlaceIcon.naturalWidth)ctx.drawImage(breakPlaceIcon,x-size/2,top,size,size);
      else{ctx.strokeStyle='#ffe000';ctx.lineWidth=5;ctx.lineCap='square';ctx.beginPath();ctx.moveTo(x-size*.33,top+size*.19);ctx.lineTo(x,top+size*.51);ctx.lineTo(x+size*.33,top+size*.19);ctx.moveTo(x,top+size*.51);ctx.lineTo(x,top+size*.91);ctx.stroke();}
      ctx.restore();
      breakPlaceHitBoxes.push({x,top,size,place});
    }
     const drawCoordinate=(coordinate,y=axisY-116)=>{
       const x=toX(coordinate/1000);if(x<0||x>w)return;
       const label=coordinateLabel(coordinate/1000),fontSize=Math.max(11,Math.min(15,w*.011));
       ctx.save();ctx.font=`${fontSize}px Arial`;const labelWidth=ctx.measureText(label).width;
       ctx.translate(x,y-labelWidth/2);ctx.rotate(-Math.PI/2);ctx.textAlign='center';
       ctx.shadowColor='#111';ctx.shadowBlur=3;ctx.fillStyle='#fff';ctx.fillText(label,0,0);ctx.restore();
     };
     if(state.settings.showMapCoordinates){
       const shown=new Set();
       for(const signal of activeObjects.filter(o=>o.type===1&&state.settings.showSignals!==false)){
         if(shown.has(signal.coordinate))continue;shown.add(signal.coordinate);drawCoordinate(signal.coordinate);
       }
       for(const station of stationObjects){
         for(const coordinate of [station.coordinate,stationDisplayEnd(station,activeObjects,direction)]){
           if(shown.has(coordinate))continue;shown.add(coordinate);drawCoordinate(coordinate,axisY-65);
         }
       }
       for(const crossing of crossings){if(!shown.has(crossing.coordinate)){shown.add(crossing.coordinate);drawCoordinate(crossing.coordinate,axisY-116);}}
     }
  }
  for(const station of state.stations){const x=toX(num(station.km));if(x<0||x>w)continue;ctx.fillStyle='#a9caa1';ctx.fillRect(x-2,axisY-28,4,28);ctx.textAlign='center';ctx.fillText(station.name,x,axisY-34);ctx.textAlign='left'}
  const trainMeters=Math.max(0,num(state.tracker.trainLength));
  const trainHeadX=toX(trainKm),tailX=toX(trainKm-direction*trainMeters/1000);
  if(viewSector===null||viewSector===num(state.tracker.sector)){ctx.fillStyle=phoneMap?'#14ec06':'#999';ctx.fillRect(Math.min(trainHeadX,tailX),axisY-15,Math.max(3,Math.abs(trainHeadX-tailX)),15);
  if(phoneMap){
    ctx.strokeStyle=tailFlash&&tailFlashBlue(performance.now()-tailFlash.startedAt)?'#168dff':'#f3ee00';ctx.lineWidth=3;ctx.beginPath();
    const startKm=trainKm-direction*trainMeters/1000,step=.025*direction;
    let started=false;
    for(let travelled=0;travelled<=trainMeters;travelled+=25){
      const at=startKm+step*(travelled/25),y=profileY(at);
      if(y==null){started=false;continue;}
      if(!started){ctx.moveTo(toX(at),y);started=true}else ctx.lineTo(toX(at),y);
    }
    ctx.stroke();ctx.lineWidth=1;
  }
  ctx.strokeStyle='#e7e7e7';ctx.beginPath();ctx.moveTo(trainHeadX,axisY-40);ctx.lineTo(trainHeadX,bottomY);ctx.stroke();}
  if(movingObject){
    const originalX=toX(movingObject.object.coordinate/1000),previewX=toX(movingObject.preview/1000);
    ctx.strokeStyle='#f4b400';ctx.lineWidth=2;ctx.setLineDash([5,4]);
    ctx.beginPath();ctx.moveTo(originalX,axisY-110);ctx.lineTo(originalX,axisY+15);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle='#ff6d00';ctx.beginPath();ctx.arc(previewX,axisY-100,9,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='bold 13px Arial';ctx.fillText(coordinateLabel(movingObject.preview/1000),Math.min(w-140,Math.max(5,previewX+12)),axisY-108);
  }
  // GPS speed trace uses the same vertical scale as the established speed band.
  // Extend below the band for low speeds; never extrapolate across missing GPS fixes.
  const speedY=s=>Math.max(2,Math.min(axisY-3,(100-s)*h*.0054));
  ctx.save();ctx.beginPath();ctx.rect(0,0,w,axisY);ctx.clip();
  ctx.strokeStyle='#ffdf00';ctx.fillStyle='#ffdf00';ctx.lineWidth=2.5;ctx.lineJoin='round';
  let prev=null;ctx.beginPath();
  for(const sample of actualSpeedSamples){
    if(sample.sector!==sector||sample.track!==activeTrack){prev=null;continue;}
    const x=toX(sample.km),y=speedY(sample.speed);
    if(prev&&sample.join){const px=toX(prev.km);if(Math.max(x,px)>=0&&Math.min(x,px)<=w){ctx.moveTo(px,speedY(prev.speed));ctx.lineTo(x,y);}}
    else if(x>=0&&x<=w){ctx.moveTo(x-1,y);ctx.lineTo(x+1,y);}
    prev=sample;
  }
  ctx.stroke();ctx.restore();
  const pin=distancePin;
  if(pin&&pin.sector===sector&&pin.track===activeTrack&&(!pin.done||Math.floor((performance.now()-pin.flashAt)/250)%2===0)){
   ctx.save();ctx.strokeStyle='#ff3030';ctx.fillStyle='#ff3030';ctx.lineWidth=2.5;ctx.font='bold 13px Arial';
   const marks=[toX(pin.from/1000),toX(pin.to/1000)];
   for(const x of marks){if(x<0||x>w)continue;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,bottomY);ctx.stroke();}
   ctx.fillStyle='#62eb70';ctx.textAlign='left';ctx.strokeStyle='#171717';ctx.lineWidth=3;
   const labels=[];
   for(let i=0;i<2;i++){const x=marks[i];if(x<0||x>w)continue;const label=coordinateLabel((i?pin.to:pin.from)/1000),width=ctx.measureText(label).width;const tx=Math.max(3,Math.min(w-width-3,x+(i?5:-width-5)));let ty=Math.max(15,axisY-104);if(labels.some(p=>tx<p.x+p.width+5&&tx+width+5>p.x))ty=Math.max(15,ty-16);ctx.strokeText(label,tx,ty);ctx.fillText(label,tx,ty);labels.push({x:tx,width});}
   ctx.restore();
  }
  const target=document.querySelector('.train-target'),tracker=document.querySelector('.tracker');
  if(target&&tracker){
    const left=Math.max(0,Math.min(trainHeadX,tailX)),right=Math.min(w,Math.max(trainHeadX,tailX));
    target.hidden=right<=left||(viewSector!==null&&viewSector!==num(state.tracker.sector));
    target.style.left=`${canvas.offsetLeft+left}px`;
    target.style.top=`${canvas.offsetTop+axisY-18}px`;
    target.style.width=`${Math.max(0,right-left)}px`;
    target.style.height='22px';
  }
}
function render(){drawer=false;if(screen==='trip-only')drawTripOnly();else if(screen==='home')drawHome();else if(screen==='months')drawMonths();else if(screen==='day')drawDay();else if(screen==='settings')drawSettings();else if(screen==='help')drawHelp();else if(screen==='tracker')drawTracker();else if(screen==='list')drawList();else if(screen==='calculator')drawCalculator();else if(screen==='brakes')drawBrakes();}

function distanceMeters(a,b){const R=6371000,rad=Math.PI/180,dp=(b.lat-a.lat)*rad,dl=(b.lon-a.lon)*rad;const q=Math.sin(dp/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dl/2)**2;return 2*R*Math.asin(Math.sqrt(q));}
function projectGPS(position){
  if(!waypoints.length)return null;
  const p={lat:position.coords.latitude,lon:position.coords.longitude};
  let best=null;
  const corridor=null;
  for(let i=0;i<waypoints.length-1;i++){
    const a=waypoints[i],b=waypoints[i+1];if((a.sector!=null&&a.sector!==b.sector)||b.begin||Math.abs(b.km-a.km)>5)continue;
    const range=corridor?.get(a.sector);if(corridor&&(!range||Math.max(a.km,b.km)<range[0]||Math.min(a.km,b.km)>range[1]))continue;
    const latScale=111195,lonScale=latScale*Math.cos(p.lat*Math.PI/180);
    const vx=(b.lon-a.lon)*lonScale,vy=(b.lat-a.lat)*latScale,wx=(p.lon-a.lon)*lonScale,wy=(p.lat-a.lat)*latScale;
    const t=Math.max(0,Math.min(1,(wx*vx+wy*vy)/Math.max(1,vx*vx+vy*vy)));
    const dx=wx-t*vx,dy=wy-t*vy,d=Math.hypot(dx,dy);
    const km=a.km+t*(b.km-a.km);if(range&&(km<range[0]||km>range[1]))continue;
    if(!best||d<best.distance)best={km,sector:a.sector??0,distance:d};
  }
  return best && best.distance<=550?best:null;
}
function sourceRuleWay(route,way,even=state.tracker.even){return route==='bratsk'?(even?2:1):way;}
function sourceRouteAt(meters,sector=num(state.tracker.sector),track=state.tracker.way){
  if(!sourceMap)return null;
  const category=state.tracker.trainCategory;
  const candidates=Object.entries(sourceMap.routes).filter(([id])=>{
    if((id==='bratsk')!==(sector===14))return false;
    const page=sourcePage(sourceMap,id,sourceRuleWay(id,track),category);
    return page?.groups.some(g=>Math.min(g.start,g.end)<=meters&&meters<=Math.max(g.start,g.end));
  });
  if(candidates.some(([id])=>id===state.tracker.route))return state.tracker.route;
  if(candidates.length===1)return candidates[0][0];
  if(!candidates.length)return null;
  const oldStations=objectsOn(sector,currentTrack()).filter(o=>o.type===2)
    .sort((a,b)=>Math.abs(a.coordinate-meters)-Math.abs(b.coordinate-meters));
  const nearest=oldStations[0]?.name?.toLocaleLowerCase('ru').replace(/[^а-яё]/g,'').slice(0,4);
  const matching=candidates.find(([id])=>sourcePage(sourceMap,id,sourceRuleWay(id,track),category).groups.some(g=>g.kind==='station'&&g.name.toLocaleLowerCase('ru').replace(/[^а-яё]/g,'').startsWith(nearest)));
  return matching?.[0]||candidates[0][0];
}
function stationSourceGroup(station,sector){
  const normalize=s=>String(s||'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'');
  const name=normalize(station.name);if(name.length<4)return null;
  const route=sourceRouteAt(station.coordinate,sector,state.tracker.way);
  const page=sourcePage(sourceMap,route,sourceRuleWay(route,state.tracker.way),state.tracker.trainCategory);
  return page?.groups.find(g=>{const n=normalize(g.name);return g.kind==='station'&&n.length>=4&&(n.startsWith(name)||name.startsWith(n))&&station.coordinate>=Math.min(g.start,g.end)-7000&&station.coordinate<=Math.max(g.start,g.end)+7000})||null;
}
// Permanent order speeds, never modified by temporary warnings.
function baseSpeedIntervals(sector,track,way,atMeters=state.tracker.km*1000+num(state.tracker.offset)){
  const route=sourceRouteAt(atMeters,sector,way),key=`base:${sector}:${track}:${way}:${route||'legacy'}:${state.tracker.trainCategory}`;
  if(speedSegmentCache.has(key))return speedSegmentCache.get(key);
  let result;
  if(route){
    const page=sourcePage(sourceMap,route,sourceRuleWay(route,way),state.tracker.trainCategory);
    result=sourceCoordinateSpeeds(page,[],route,way,resolveSpeedSegments);
  }else{
    const raw=mapObjects.filter(o=>o.type===3&&o.sector===sector&&o.track===track&&num(o.length)>0).map(o=>({from:o.coordinate,to:o.coordinate+o.length,speed:num(o.speed),kind:'plan'}));
    result=resolveSpeedSegments(raw,false).map(i=>({...i,key:`base:${key}:${i.from}:${i.to}:${i.speed}`}));
  }
  speedSegmentCache.set(key,result);return result;
}
// Temporary restrictions are independent from the speed order.
function warningDisplayIntervals(sector,way){
  // A saved warning belongs to the route explicitly selected by the user.
  // sourceRouteAt() may pick a neighbouring route when the canvas is panned,
  // and must never hide warnings that were entered for the selected route.
  const route=state.tracker.route;
  const key=`warnings:display:${route||''}:${sector}:${way}`;
  if(speedSegmentCache.has(key))return speedSegmentCache.get(key);
  const raw=state.limits.filter(l=>Number(l.way)===Number(way)&&(l.sector==null||Number(l.sector)===Number(sector))&&(l.route==null||l.route===route)&&Number.isFinite(Number(l.from))&&Number.isFinite(Number(l.to))&&Number.isFinite(Number(l.speed))&&Number(l.speed)>=0)
    .map(l=>{const a=Math.round(Number(l.from)*1000),b=Math.round(Number(l.to)*1000);return {from:Math.min(a,b),to:a===b?a+100:Math.max(a,b),speed:Number(l.speed),kind:'warning'};});
  raw.sort((a,b)=>b.speed-a.speed||a.from-b.from||a.to-b.to);
  speedSegmentCache.set(key,raw);
  return raw;
}
function warningSpeedIntervals(sector,way,atMeters=state.tracker.km*1000+num(state.tracker.offset)){
  const route=state.tracker.route;
  return resolveSpeedSegments(warningDisplayIntervals(sector,way),false).map(i=>({...i,key:`warning:${route||sector}:${way}:${i.from}:${i.to}:${i.speed}`}));
}
// Only the effective speed in the circle and approach alarms combines both.
function routeSpeedIntervals(sector,track,way,atMeters=state.tracker.km*1000+num(state.tracker.offset)){
  const base=baseSpeedIntervals(sector,track,way,atMeters),warnings=warningSpeedIntervals(sector,way,atMeters);
  if(!warnings.length)return base;
  return resolveSpeedSegments([...base,...warnings],false).map(i=>({...i,key:`effective:${sector}:${track}:${way}:${i.from}:${i.to}:${i.speed}:${i.kind}`}));
}
function speedAt(meters,intervals){
  let lowest=null;
  for(const item of intervals)if(item.from<=meters&&meters<item.to&&(lowest==null||item.speed<lowest))lowest=item.speed;
  return lowest;
}
function lowerSpeedTransitions(sector,track,way,direction){
  const intervals=routeSpeedIntervals(sector,track,way),boundaries=new Set(intervals.flatMap(i=>[i.from,i.to]));
  const changes=[];
  for(const boundary of boundaries){
    const before=speedAt(boundary-direction,intervals),after=speedAt(boundary+direction,intervals);
    if(before==null||after==null||after>=before)continue;
    const target=intervals.find(i=>i.from<=boundary+direction&&boundary+direction<i.to&&i.speed===after);
    if(target)changes.push({meters:boundary,key:`${sector}:${track}:${way}:${direction}:${Math.round(boundary)}:${after}`,targetKey:target.key});
  }
  return changes;
}
function armSpeedAlertAudio(){
  try{const AudioContext=window.AudioContext||window.webkitAudioContext;if(AudioContext){speedAlertAudio ||= new AudioContext();speedAlertAudio.resume().catch(()=>{});}}catch{}
}
app.addEventListener('pointerdown',()=>{if(screen==='tracker'&&speedAlertAudio?.state!=='running')armSpeedAlertAudio();},{passive:true});
function playShortSpeedAlert(){
  if(!speedAlertAudio)return;
  const play=()=>{
    const at=speedAlertAudio.currentTime,osc=speedAlertAudio.createOscillator(),gain=speedAlertAudio.createGain();
    osc.type='square';osc.frequency.setValueAtTime(880,at);
    gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.65,at+.025);gain.gain.exponentialRampToValueAtTime(.0001,at+.32);
    osc.connect(gain);gain.connect(speedAlertAudio.destination);osc.start(at);osc.stop(at+.33);
  };
  if(speedAlertAudio.state==='suspended')speedAlertAudio.resume().then(play).catch(()=>{});else play();
}
function flashSpeedField(key,count){
  speedFlash={key,count,startedAt:performance.now()};
  const current=speedFlash;
  const animate=()=>{
    if(speedFlash!==current||screen!=='tracker')return;
    paintProfile();
    if(performance.now()-current.startedAt<current.count*500)requestAnimationFrame(animate);
    else{speedFlash=null;paintProfile();}
  };
  requestAnimationFrame(animate);
}
let speedAlertRoute='';
function flashTrainTail(){
  const flash=tailFlash={startedAt:performance.now()};
  const animate=()=>{
    if(tailFlash!==flash)return;
    if(screen==='tracker')paintProfile();
    if(performance.now()-flash.startedAt<1500)requestAnimationFrame(animate);
    else{tailFlash=null;if(screen==='tracker')paintProfile();}
  };
  requestAnimationFrame(animate);
}
function checkTailSpeedTransitions(previous,match){
  if(!previous||!state.tracker.gps||!phoneMap)return;
  const sector=num(match.sector),track=currentTrack(),way=num(state.tracker.way),direction=state.tracker.even?1:-1;
  if(previous.sector!==sector||previous.track!==track)return;
  const route=`${sector}:${track}:${way}:${direction}`;
  if(route!==tailAlertRoute){passedTailBoundaries.clear();tailAlertRoute=route;}
  const offset=num(state.tracker.offset),head=match.km*1000+offset,previousHead=previous.km*1000+offset;
  const length=Math.max(0,num(state.tracker.trainLength)),tail=head-direction*length;
  for(const [key,boundary] of passedTailBoundaries){
    const distance=(tail-boundary)*direction;
    if(distance< -300||distance>10000)passedTailBoundaries.delete(key);
  }
  const crossed=crossedSpeedBoundaries({previousHead,head,length,direction,intervalsAt:position=>routeSpeedIntervals(sector,track,way,position)});
  for(const boundary of crossed){
    const key=`${route}:${boundary}`;
    if(passedTailBoundaries.has(key))continue;
    passedTailBoundaries.set(key,boundary);
    flashTrainTail();playShortSpeedAlert();
  }
}
function checkSpeedTransitions(previous,match){
  if(!state.settings.alertSpeedChanges||!state.tracker.gps||!phoneMap)return;
  const sector=num(match.sector),track=currentTrack(),way=num(state.tracker.way),direction=state.tracker.even?1:-1;
  const route=`${sector}:${track}:${way}:${direction}`;
  if(route!==speedAlertRoute){approachedSpeedChanges.clear();enteredSpeedChanges.clear();speedAlertRoute=route;}
  const head=match.km*1000+num(state.tracker.offset),ahead=Math.max(0,num(state.settings.alertBefore));
  const changes=lowerSpeedTransitions(sector,track,way,direction);
  for(const change of changes){
    const distance=(change.meters-head)*direction;
    if(distance>ahead+1500||distance< -1500){approachedSpeedChanges.delete(change.key);enteredSpeedChanges.delete(change.key);}
  }
  const upcoming=changes.filter(change=>{const distance=(change.meters-head)*direction;return distance>0&&distance<=ahead&&!approachedSpeedChanges.has(change.key)})
    .sort((a,b)=>(a.meters-b.meters)*direction)[0];
  if(upcoming){approachedSpeedChanges.add(upcoming.key);playShortSpeedAlert();flashSpeedField(upcoming.targetKey,1);}
  if(!previous||previous.sector!==sector||previous.track!==track)return;
  const oldHead=previous.km*1000+num(state.tracker.offset),travelled=(head-oldHead)*direction;
  if(travelled<=0||travelled>3000)return;
  const entered=changes.filter(change=>(change.meters-oldHead)*direction>0&&(change.meters-head)*direction<=0&&!enteredSpeedChanges.has(change.key))
    .sort((a,b)=>(a.meters-b.meters)*direction);
  if(entered.length){const change=entered.at(-1);enteredSpeedChanges.add(change.key);approachedSpeedChanges.add(change.key);flashSpeedField(change.targetKey,2);}
}
function recordStationTimes(previous, match, timestamp){
  if(!state.settings.stationRecording || !phoneMap || !previous || previous.sector!==match.sector || previous.track!==currentTrack())return;
  const from=previous.km*1000, to=match.km*1000, direction=state.tracker.even?1:-1;
  const travel=(to-from)*direction;
  if(travel<=0 || travel>2000)return;
  const objects=mapObjects.filter(o=>o.sector===match.sector&&o.track===previous.track);
  for(const station of objects.filter(o=>o.type===2)){
    if((station.coordinate-from)*direction<=0 || (station.coordinate-to)*direction>0)continue;
    const exists=state.stations.some(s=>s.sector===match.sector&&s.track===previous.track&&s.coordinate===station.coordinate&&s.arrival);
    if(!exists)state.stations.push({id:uid(),name:station.name,km:station.coordinate/1000,coordinate:station.coordinate,sector:match.sector,track:previous.track,arrival:localDatetime(timestamp),departure:''});
  }
  const pending=state.stations.filter(s=>s.sector===match.sector&&s.track===previous.track&&s.arrival&&!s.departure).at(-1);
  if(pending){
    const nearSignal=objects.some(o=>o.type===1&&/^[ЧН](?![МД])/iu.test(o.name)&&((o.coordinate-to)*direction)>=0&&((o.coordinate-to)*direction)<=300);
    if(nearSignal)pending.departure=localDatetime(timestamp);
  }
  state.stations.sort((a,b)=>num(a.km)-num(b.km));
}
function gpsUpdate(position){
  if(position.coords.accuracy>550){stopVoicePlayback();speedTraceBreak=true;gpsStatus='outside';gpsMessage=`Местоположение приблизительное (точность ${Math.round(position.coords.accuracy)} м). Включите точную геолокацию для Opera`;if(screen==='tracker'&&!modal&&dragX==null)drawTracker();return false;}
  const match=projectGPS(position);
  if(!match){stopVoicePlayback();speedTraceBreak=true;gpsStatus='outside';gpsMessage='Местоположение получено, но рядом не найден путь на загруженной карте';if(screen==='tracker'&&!modal&&dragX==null)drawTracker();return false;}
  gpsStatus='fixed';gpsMessage='';
  const timestamp=position.timestamp||Date.now();
  let measuredSpeed=null;
  if(Number.isFinite(position.coords.speed)&&position.coords.speed>=0)measuredSpeed=position.coords.speed*3.6;
  else if(lastPosition&&lastPosition.accuracy<=50&&position.coords.accuracy<=50){const dt=(timestamp-lastPosition.time)/1000,dm=distanceMeters(lastPosition,position.coords);if(dt>0&&dt<30&&Number.isFinite(dm))measuredSpeed=dm/dt*3.6;}
  if(!Number.isFinite(measuredSpeed)||measuredSpeed>250)measuredSpeed=null;
  state.tracker.speed=measuredSpeed;
  recordActualSpeed(match,timestamp,measuredSpeed,position.coords.accuracy);
  state.tracker.km=match.km;state.tracker.sector=match.sector;if(profileLive())checkDistancePin(lastPosition,match,timestamp,position.coords.accuracy);if(screen==='tracker'){checkSpeedTransitions(lastPosition,match);checkTailSpeedTransitions(lastPosition,match);}if(profileLive()&&!document.hidden)checkVoiceGPS(lastPosition,match,timestamp,position.coords.accuracy);if(position.coords.accuracy>25&&(voiceQueue.length||voicePlaying||stationSpeechBusy))stopVoicePlayback();
  lastPosition={lat:position.coords.latitude,lon:position.coords.longitude,time:timestamp,accuracy:position.coords.accuracy,km:match.km,sector:match.sector,track:currentTrack(),speed:measuredSpeed};if(timestamp-lastGpsSettingsSave>=5000){lastGpsSettingsSave=timestamp;save();}updateLiveTracker();return true;
}
function clearGPSTimers(){
  if(gpsRetryTimer!=null)clearTimeout(gpsRetryTimer);
  if(gpsWatchdogTimer!=null)clearTimeout(gpsWatchdogTimer);
  gpsRetryTimer=null;gpsWatchdogTimer=null;
}
function scheduleGPSWatchdog(generation){
  if(gpsWatchdogTimer!=null)clearTimeout(gpsWatchdogTimer);
  gpsWatchdogTimer=setTimeout(()=>{
    gpsWatchdogTimer=null;
    if(state.tracker.gps&&generation===gpsGeneration)startGPS(true);
  },300000);
}
function startGPS(recenter=false){
  stopVoicePlayback();gpsGeneration++;const generation=gpsGeneration;
  clearGPSTimers();
  if(watchId!=null)navigator.geolocation.clearWatch(watchId);
  watchId=null;lastPosition=null;lastGpsFixAt=0;speedTraceBreak=true;state.tracker.gps=false;
  if(!window.isSecureContext||!navigator.geolocation){gpsStatus='error';gpsMessage='Геолокация недоступна: откройте сайт через HTTPS в браузере телефона';if(screen==='tracker'&&!modal&&dragX==null)drawTracker();return;}
  if(screen==='tracker')armSpeedAlertAudio();
  gpsStatus='searching';gpsMessage='Поиск координат…';state.tracker.gps=true;save();if(screen==='tracker'&&!modal&&dragX==null)drawTracker();
  try{
    watchId=navigator.geolocation.watchPosition(position=>{
      if(generation!==gpsGeneration)return;
      lastGpsFixAt=Date.now();gpsRetryAttempts=0;if(gpsRetryTimer!=null){clearTimeout(gpsRetryTimer);gpsRetryTimer=null;}scheduleGPSWatchdog(generation);
      const matched=gpsUpdate(position);
      if(matched&&recenter&&followTrain){
        viewKm=null;viewSector=null;followTrain=true;recenter=false;
        const message=`Координаты проверены: ${coordinateLabel(state.tracker.km)}`;
        gpsMessage=message;if(screen==='tracker'&&!modal&&dragX==null)drawTracker();
        setTimeout(()=>{if(generation===gpsGeneration&&gpsStatus==='fixed'&&gpsMessage===message){gpsMessage='';if(screen==='tracker'&&!modal&&dragX==null)drawTracker();}},5000);
      }
    },error=>{
      if(generation!==gpsGeneration)return;
      lastPosition=null;state.tracker.speed=null;stopVoicePlayback();
      if(gpsWatchdogTimer!=null)clearTimeout(gpsWatchdogTimer);
      gpsWatchdogTimer=null;
      if(error.code===1){
        if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchId=null;
        state.tracker.gps=false;gpsStatus='error';
        gpsMessage='Нет доступа к местоположению. Разрешите его для сайта в Opera и нажмите спутник снова';
      }else{
        gpsStatus='searching';
        gpsMessage='Поиск координат…';
        // Keep the active watch running on temporary errors; restart only after a prolonged interruption.
        if(gpsRetryTimer==null)gpsRetryTimer=setTimeout(()=>{gpsRetryTimer=null;if(state.tracker.gps&&generation===gpsGeneration)startGPS(true);},300000);
      }
      save();if(screen==='tracker'&&!modal&&dragX==null)drawTracker();
    },{enableHighAccuracy:true,maximumAge:0,timeout:300000});
  }catch{
    watchId=null;state.tracker.gps=false;gpsStatus='error';gpsMessage='Браузер не смог запустить геолокацию. Проверьте разрешения Opera';save();if(screen==='tracker'&&!modal&&dragX==null)drawTracker();
  }
}
function previewStopGPS(){stopVoicePlayback();gpsGeneration++;clearGPSTimers();if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchId=null;state.tracker.gps=false;gpsStatus='off';gpsMessage='';lastPosition=null;lastGpsFixAt=0;save();}
function toggleGPS(){
  if(!state.tracker.gps){startGPS(true);return;}
  stopVoicePlayback();gpsGeneration++;clearGPSTimers();if(watchId!=null)navigator.geolocation.clearWatch(watchId);
  watchId=null;state.tracker.gps=false;gpsStatus='off';gpsMessage='';lastPosition=null;lastGpsFixAt=0;save();drawTracker();
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){tripRecorder.checkpoint();stopVoicePlayback();return;}restoreProfileChoice();speedSegmentCache.clear();tripRecorder.sync();if(screen==='tracker'&&!modal)drawTracker();if(recording()&&recordWatch==null)startRecordGPS();if(state.tracker.gps&&watchId==null)startGPS(true);
});
function navigate(target){if(target!=='settings'){cancelVoiceRecording();stopVoicePlayback();}modal=null;drawer=false;screen=target;render();}
function openProfileEditor(id='',action='',proposed=null){
  if(profileEditorFrame)return;
  const cover=document.createElement('div');cover.style.cssText='position:fixed;inset:0;z-index:10000;background:#fff';
  const frame=document.createElement('iframe');frame.title='Редактировать данные';frame.style.cssText='width:100%;height:100%;border:0';
  const query=new URLSearchParams({embedded:'1'});if(id)query.set('id',id);if(action)query.set(action==='delete'?'action':'focus',action);if(proposed!=null)query.set('proposed',String(proposed));
  frame.src=`${(window.railPage?.('data-editor.html')||'data-editor.html')}?${query}`;cover.append(frame);
  const close=document.createElement('button');close.type='button';close.textContent='Закрыть редактор';close.style.cssText='position:absolute;right:10px;top:8px;z-index:2;font-size:12px;padding:5px';close.onclick=()=>frame.contentDocument?.getElementById('back')?.click();cover.append(close);
  document.body.append(cover);profileEditorFrame=frame;
}
async function refreshProfileData(){
  if(!sourceRaw)return;
  const {mapText,speedsText,crossingsText,neutralText,breakText}=sourceRaw;
  const map=JSON.parse(mapText),speeds=JSON.parse(speedsText),crossings=JSON.parse(crossingsText),neutral=JSON.parse(neutralText),breaks=JSON.parse(breakText);
  const active=await effectiveData(map,speeds,await dataHash(mapText,speedsText,crossingsText,neutralText,breakText),{crossings,neutral,breaks});
  profile=active.map.profiles;waypoints=active.map.geo;mapObjects=active.map.objects;sourceMap=active.speeds;
  tripRecorder.configure(mapObjects);
  crossingIndex=indexCrossings(active.extras.crossings.records,mapObjects);neutralInsertData=active.extras.neutral;breakPlaceData=active.extras.breaks;
  profileRevision=active.revision;personalProfile=active.local;speedSegmentCache.clear();modal=null;render();
}
window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==window.parent)return;if(event.data?.type==='OPEN_TRIP_MENU')openPreviewTrip();if(event.data?.type==='PREVIEW_SHOW_PROFILE')openPreviewProfile();if(event.data?.type==='PREVIEW_SHOW_SETTINGS')openPreviewProfile(true);if(event.data?.type==='PREVIEW_HIDE_PROFILE'){if(voiceSession||voicePending)cancelVoiceRecording();if(!profileBackground())stopVoicePlayback();screen='trip-only';modal=null;drawTripOnly();if(!profileBackground())previewStopGPS();}if(event.data?.type==='PREVIEW_RETRY_GPS'&&recording())startRecordGPS();});
window.addEventListener('message',event=>{if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==='OPEN_PROFILE_SETTINGS'){settingsReturn='tracker';settingsPage='tracker';navigate('settings');}});
window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==profileEditorFrame?.contentWindow)return;if(event.data?.type==='PROFILE_EDITS_SAVED'){refreshProfileData().catch(console.error);if(window.parent!==window)window.parent.postMessage({type:'PROFILE_EDITS_SAVED'},location.origin)}if(event.data?.type==='CLOSE_PROFILE_EDITOR'){profileEditorFrame.parentElement.remove();profileEditorFrame=null}});
// The worker sends this only after a user-requested synchronization.
navigator.serviceWorker?.addEventListener('message',event=>{
  if(event.data?.type==='PUBLISHED_PROFILE_READY'&&sourceRaw&&!profileEditorFrame)refreshProfileData().catch(console.error);
});
function openModal(type,extra={}){modal={type,...extra};if(screen==='trip-only'){drawTripOnly();return;}if(screen==='list')drawList();else if(screen==='tracker')drawTracker();else if(screen==='day')drawDay();else if(screen==='settings')drawSettings();else drawHome();const editId=extra.group?._editId||extra.station?._editId||extra.crossing?._editId||extra.place?._editId||extra.brake?._editId||extra.object?._editId;if(editId){const footer=document.querySelector('.modal footer');if(footer){const button=document.createElement('button');button.type='button';button.dataset.action='object-settings';button.dataset.id=editId;button.textContent='⚙ Настройки объекта';footer.prepend(button)}}}
function exportData(){const blob=new Blob([JSON.stringify({format:'trainnote-html-v1',exportedAt:new Date().toISOString(),data:state},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`trainnote-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
let listReturn='home';
app.addEventListener('click',async event=>{
  const el=event.target.closest('[data-action]');if(!el)return;
  const action=el.dataset.action,id=el.dataset.id;
  if(action.startsWith('voice-')){await voiceAction(action,id);return;}
  if(voiceSession||voicePending)cancelVoiceRecording();
  if((action==='close-modal'||action==='close-drawer') && el!==event.target && !event.target.closest('button[data-action]'))return;
  if(action==='station-sheet'){await window.stationSheets.toggle(el.closest('.modal').querySelector('.station-sheet-panel'),el.dataset.station,el);return;}
  if(action==='drawer'){drawer=true;drawHome();return;}
  if(action==='close-drawer'){drawer=false;drawHome();return;}
  if(action==='close-modal'){modal=null;render();return;}
  if(action==='profile-editor'){openProfileEditor();return;}
  if(action==='object-settings'){openModal('object-settings',{id});return;}
  if(action==='edit-object'){openProfileEditor(id);return;}
  if(action==='edit-object-coordinate'){openProfileEditor(id,'coordinate');return;}
  if(action==='move-object'){
    const object=mapObjects.find(item=>item._editId===id);if(!object)return;
    movingObject={id,object,preview:object.coordinate};modal=null;
    viewKm=object.coordinate/1000;viewSector=object.sector;followTrain=false;drawTracker();return;
  }
  if(action==='cancel-move-object'){movingObject=null;drawTracker();return;}
  if(action==='delete-object'){openProfileEditor(id,'delete');return;}
  if(action==='home'){navigate('home');return;}
  if(action==='settings-back'){if(settingsReturn==='tracker'){if(settingsPage==='display'||settingsPage==='timer'){settingsPage='tracker';drawSettings()}else if(settingsPage==='tracker'){settingsPage='';drawSettings()}else{settingsPage='';navigate('tracker')}}else{settingsPage='';drawSettings()}return;}
  if(action==='settings-page'){
    const p=el.dataset.page;
    if(p==='export-db'||p==='backup'){exportData();return;}
    if(p==='import-db'){document.getElementById('import-file').click();return;}
    if(p==='limits'||p==='stations'){listMode=p;listReturn='settings';navigate('list');return;}
    if(p==='profile'){navigate('tracker');return;}
    settingsPage=p;drawSettings();return;
  }
  if(action==='list-back'){navigate(listReturn);return;}
  if(action==='months'){navigate('months');return;}
  if(action==='tracker'){navigate('tracker');return;}
  if(action==='calculator'){navigate('calculator');return;}
  if(action==='brakes'){navigate('brakes');return;}
  if(action==='settings'){settingsReturn=screen;settingsPage='';navigate('settings');return;}
  if(action==='tracker-settings'){settingsReturn='tracker';settingsPage='';navigate('settings');return;}
  if(action==='timer-settings'){settingsPage='timer';drawSettings();return;}
  if(action==='install-pwa'){
    if(pwaInstallPrompt){const prompt=pwaInstallPrompt;pwaInstallPrompt=null;prompt.prompt();prompt.userChoice.catch(()=>{});}
    else openModal('install-pwa-help');
    return;
  }
  if(action==='help'){navigate('help');return;}
  if(action==='help-page'){document.getElementById('help-frame').src=`source-assets/assets/${el.dataset.page}.html`;return;}
  if(action==='limits'||action==='stations'){listMode=action;listReturn=screen;navigate('list');return;}
  if(action==='day'){activeDay=id;navigate('day');return;}
  if(action==='new-day'){openModal('day');return;}
  if(action==='edit-day'){const value=state.days.find(d=>d.id===activeDay);openModal('day',{id:activeDay,value});return;}
  if(action==='delete-day'){if(confirm('Удалить этот рабочий день?')){state.days=state.days.filter(d=>d.id!==activeDay);save();navigate('home')}return;}
  if(action==='new-train'){openModal('train');return;}
  if(action==='calc-fuel'){
    const form=el.closest('form');const result=calculateFuelNorm(Object.fromEntries(new FormData(form)),catalog);
    const info=form.querySelector('#fuel-info');
    if(result.error)info.textContent=result.error;
    else{form.elements.fuelNorm.value=result.norm;info.textContent=`Удельный расход ${result.udr}; тяга ${result.components.traction}; простой ${result.components.idle}; трогания ${result.components.getaway}`;}
    return;
  }
  if(action==='edit-train'){const value=state.days.find(d=>d.id===activeDay)?.trains.find(t=>t.id===id);openModal('train',{trainId:id,value});return;}
  if(action==='delete-train'){if(confirm('Удалить поезд?')){const d=state.days.find(d=>d.id===activeDay);d.trains=d.trains.filter(t=>t.id!==id);save();drawDay()}return;}
  if(action==='new-limit'){openModal('limit');return;}
  if(action==='edit-limit'){openModal('limit',{id,value:state.limits.find(x=>x.id===id)});return;}
  if(action==='delete-limit'){if(confirm('Удалить предупреждение?')){state.limits=state.limits.filter(x=>x.id!==id);state.limitsInitialized=true;speedSegmentCache.clear();save();drawList()}return;}
  if(action==='delete-all-limits'){if(confirm('Удалить все предупреждения?')){state.limits=[];state.limitsInitialized=true;speedSegmentCache.clear();save();drawList()}return;}
  if(action==='new-station'){openModal('station');return;}
  if(action==='edit-station'){openModal('station',{id,value:state.stations.find(x=>x.id===id)});return;}
  if(action==='delete-station'){if(confirm('Удалить стоянку?')){state.stations=state.stations.filter(x=>x.id!==id);save();drawList()}return;}
  if(action==='position'){openModal('position');return;}
  if(action==='source-route'){if(!sourceMap){alert('Данные участков ещё загружаются. Повторите после загрузки профиля.');return;}openModal('source-route');syncRouteSelector();return;}
  if(action==='source-category'){openModal('source-category');syncRouteSelector();return;}
  if(action==='source-brake-list'){openModal('source-brake-list');return;}
  if(action==='source-brake-detail'){
    const routeId=sourceRouteAt(state.tracker.km*1000+num(state.tracker.offset))||state.tracker.route;
    const brake=[...(sourceMap.routes[routeId]?.brakes||[]),...(sourceMap.unmappedBrakes||[])].find(item=>item.record_id===id);
    if(brake)openModal('source-brake',{brake});return;
  }
  if(action==='select-source-route'){state.tracker.route=id;saveProfileChoice();speedSegmentCache.clear();modal=null;save();drawTracker();return;}
  if(action==='select-source-category'){state.tracker.trainCategory=id;saveProfileChoice();speedSegmentCache.clear();modal=null;save();drawTracker();return;}
  if(action==='distance-pin'){toggleDistancePin();return;}
  if(action==='center-train'){viewKm=null;viewSector=null;followTrain=true;drawTracker();return;}
  if(action==='coordinate-view'){state.tracker.coordinateSimple=!state.tracker.coordinateSimple;save();drawTracker();return;}
  if(action==='stopwatch'){
    const sw=state.tracker.stopwatch;
    if(sw.running){sw.elapsed+=Date.now()-sw.startedAt;sw.running=false;}
    else{sw.startedAt=Date.now();sw.running=true;}
    save();drawTracker();return;
  }
  if(action==='stopwatch-pause'){state.tracker.stopwatch.running=false;state.tracker.stopwatch.elapsed+=Date.now()-state.tracker.stopwatch.startedAt;save();drawTracker();return;}
  if(action==='stopwatch-reset'){state.tracker.stopwatch={running:false,startedAt:0,elapsed:0};save();drawTracker();return;}
  if(action==='trip-gps-retry'){if(recording())startRecordGPS();else startGPS(true);return;}
  if(action==='trip-running-form'){const t=[tripRecorder.current(),...tripRecorder.history()].find(x=>x?.id===id);if(t)await openRunningForm(t);return;}
  if(action==='trip-running-way'&&modal?.type==='trip-running-form'&&modal.analysis&&['auto','1','2'].includes(id)){openModal('trip-running-form',{tripId:modal.tripId,analysis:modal.analysis,way:id});return;}
  if(action==='trip-report'){const t=selectedTrip();openModal('trip-route',{tripId:t?.id,report:!modal?.report});return;}
  if(action==='trip-backup'){previewBackup();return;}
  if(action==='trip-restore'){if(storageIssue){alert(storageIssue);return;}const f=document.createElement('input');f.type='file';f.accept='.json,application/json';f.onchange=async()=>{const status=document.getElementById('trip-backup-status');try{await previewRestore(f.files[0]);if(status)status.textContent='Поездки восстановлены';}catch(e){if(status)status.textContent=e.message||'Ошибка восстановления';}};f.click();return;}
  if(action==='trip-history-list'){tripRecorder.sync();openModal('trip-history-list');return;}
  if(action==='trip-history-open'){openModal('trip-route',{tripId:id});return;}
  if(action==='trip-history-delete'){
    if(storageIssue){alert(storageIssue);return;}
    if(!confirm('Удалить эту GPS-запись?'))return;
    if(!tripRecorder.remove(id)){alert(tripRecorder.error()||'Не удалось удалить запись');return;}
    try{await personal.flush()}catch(e){alert('Ошибка сохранения: '+e.message);return;}
    openModal('trip-history-list');return;
  }
  if(action==='trip-duty-edit'){const t=selectedTrip();if(t)openModal('trip-duty-edit',{tripId:t.id});return;}
  if(action==='trip-menu'){tripRecorder.sync();openModal('trip-menu');return;}
  if(action==='trip-start'){if(storageIssue){alert(storageIssue);return;}navigator.storage?.persist?.().catch(()=>{});tripRecorder.sync();if(!recording()){if(tripRecorder.active()&&!tripRecorder.park()){openModal('trip-menu');return;}try{await personal.flush()}catch(e){alert('Не удалось сохранить предыдущую запись: '+e.message);return;}if(!tripRecorder.begin({rawGPS:true,rawOnly:true,sampleFormat:2,sampleFields:['timeMs','latitude','longitude','accuracyM','unusedSector','unusedMeter','speedMps','headingDeg','unusedStation','altitudeM','altitudeAccuracyM']})){openModal('trip-menu');return;}try{await personal.flush()}catch(e){alert('Не удалось надёжно сохранить начало записи: '+e.message);return;}tripRecorder.sync();recordingEnabled=true;modal=null;startRecordGPS();render();}return;}
  if(action==='trip-edit'||action==='trip-comment'){const t=selectedTrip();if(t&&t.events[Number(id)])openModal(action,{tripId:t.id,rowIndex:Number(id)});return;}
  if(action==='trip-view-selected'){openModal('trip-route',{tripId:modal?.tripId});return;}
  if(action==='trip-finish'){if(storageIssue){alert(storageIssue);return;}const wasRecording=recording();recordingEnabled=false;stopRecordGPS();tripRecorder.sync();const t=tripRecorder.current();if(!(wasRecording?tripRecorder.finish():tripRecorder.park())){openModal('trip-menu');return;}try{await personal.flush();gpsSaveIssue=''}catch(e){gpsSaveIssue=e.message||String(e);alert('Ошибка сохранения GPS-записи: '+e.message+'; скачайте резервный JSON.');}if(screen==='trip-only'&&!profileBackground())previewStopGPS();if(!t?.config?.rawGPS&&!recordingError())previewBackup();openModal('trip-route',{tripId:t?.id});return;}
  if(action==='trip-export-one'){tripRecorder.checkpoint();tripRecorder.sync();const t=[tripRecorder.current(),...tripRecorder.history()].find(x=>x?.id===id);if(t){const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,exportedAt:Date.now(),active:t.endedAt?null:t,trips:t.endedAt?[t]:[]},null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='GPS-'+new Date(t.startedAt).toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);}return;}
  if(action==='trip-view'){tripRecorder.sync();openModal('trip-route');return;}
  if(action==='trip-demo'){const id=tripRecorder.demo();if(id)openModal('trip-route',{tripId:id});else openModal('trip-menu');return;}
  if(action==='gps'){toggleGPS();return;}
  if(action==='toggle-even'){distancePin=null;state.tracker.even=!state.tracker.even;saveProfileChoice();save();drawTracker();return;}
  if(action==='toggle-way'){distancePin=null;if(num(viewSector??state.tracker.sector)===14&&state.tracker.route==='bratsk'){alert('Моргудон — Галачинский: однопутный участок');return;}state.tracker.way=state.tracker.way===1?2:1;saveProfileChoice();save();drawTracker();return;}
  if(action==='scale-up'||action==='scale-down'){state.tracker.scale=Math.max(1,Math.min(5,state.tracker.scale+(action==='scale-up'?1:-1)));save();drawTracker();return;}
  if(action==='length-cycle'){state.tracker.lengthMode=((state.tracker.lengthMode||0)+1)%3;save();drawTracker();return;}
  if(action==='length-up'||action==='length-down'){settingsReturn='tracker';settingsPage='tracker';navigate('settings');return;}
  if(action==='length'){settingsReturn='tracker';settingsPage='tracker';navigate('settings');return;}
  if(action==='speed'){state.tracker.speedPrecise=!state.tracker.speedPrecise;save();drawTracker();return;}
  if(action==='toggle-k'){viewKm=null;viewSector=null;followTrain=true;startGPS(true);return;}
  if(action==='save-settings'){for(const k of ['hourlyRate','regionFactor','northernFactor'])state.settings[k]=num(document.querySelector(`[name="${k}"]`).value);save();drawSettings();return;}
  if(action==='export'){exportData();return;}
  if(action==='import'){document.getElementById('import-file').click();return;}
  if(action==='search'){const q=prompt('Поиск по номеру поезда или станции');if(q){const d=state.days.find(x=>x.trains?.some(t=>`${t.number} ${t.from} ${t.to}`.toLowerCase().includes(q.toLowerCase())));if(d){activeDay=d.id;navigate('day')}else alert('Не найдено')}return;}
});
function selectedRouteStart(page,even){
  const stations=page?.groups?.filter(g=>g.kind==='station')||[];
  if(!stations.length)return null;
  const extremes=stations.flatMap(g=>[g.start,g.end]);
  return even?Math.min(...extremes):Math.max(...extremes);
}
function resolveManualSector(page,way,even,atMeters,route){
  if(route==='bratsk')return 14;
  const track=way===1?(even?'1n':'1'):(even?'2':'2n');
  const fallback=even?'1n':'1';
  const normalize=value=>String(value||'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'');
  const stations=page.groups.filter(g=>g.kind==='station');
  const objects=mapObjects.filter(o=>o.type===2&&(o.track===track||(way===2&&o.track===fallback)));
  const matches=[];
  for(const station of stations){
    const n=normalize(station.name);if(n.length<4)continue;
    for(const object of objects){
      const name=normalize(object.name);
      if(name.length<4||!(name.startsWith(n)||n.startsWith(name)))continue;
      const delta=Math.min(Math.abs(object.coordinate-station.start),Math.abs(object.coordinate-station.end));
      if(delta<=12000)matches.push({sector:Number(object.sector),distance:Math.abs(object.coordinate-atMeters),trackPenalty:object.track===track?0:1});
    }
  }
  matches.sort((a,b)=>a.distance-b.distance||a.trackPenalty-b.trackPenalty);
  if(matches.length)return matches[0].sector;
  // Some sectors do not have matching names in the imported map. Use the
  // nearest object on the requested track only when it is geographically close.
  const nearby=mapObjects.filter(o=>(o.track===track||(way===2&&o.track===fallback))&&Math.abs(o.coordinate-atMeters)<12000)
    .sort((a,b)=>Math.abs(a.coordinate-atMeters)-Math.abs(b.coordinate-atMeters));
  return nearby.length?Number(nearby[0].sector):null;
}
function syncRouteSelector(){
  const form=app.querySelector('[data-form="route-selection"]');if(!form)return;
  const route=form.elements.route.value,single=route==='bratsk';
  form.elements.way.querySelector('option[value="2"]').disabled=single;
  if(single)form.elements.way.value='1';
  const even=form.elements.direction.value==='even';
  const page=sourcePage(sourceMap,route,sourceRuleWay(route,Number(form.elements.way.value),even),form.elements.category.value);
  const at=selectedRouteStart(page,even),hint=form.querySelector('[data-route-coord-hint]');
  if(hint)hint.textContent=at==null?'У выбранного участка нет данных начала пути.':'Координата необязательна. Без неё профиль откроется с '+coordinateLabel(at/1000)+'.';
}
app.addEventListener('change',async event=>{
  const voiceName=event.target.name;
  if(voiceName==='stationVoice'){state.settings.stationVoice=event.target.value;save();return;}
  if(Object.keys(voiceAheadDefaults).some(k=>voiceName===k+'Before')){const value=Number(event.target.value);if(event.target.value!==''&&Number.isFinite(value)){state.settings[voiceName]=Math.max(0,Math.min(10000,Math.floor(value)));event.target.value=state.settings[voiceName];save();}return;}
  if(['route','way','direction','category'].includes(event.target.name)&&event.target.closest('[data-form="route-selection"]')){syncRouteSelector();return;}
  if(['restrictOveruse','fiveDayNorm','stationRecording','alertSpeedChanges','showMapCoordinates','showCrossings','showSignals','showBrakes','showBreakPlaces','showNeutralInserts','voiceEnabled','voiceBrake','voiceSpeed','voiceWarning','voiceComplete','voiceControl','voiceBreak','voiceCrossing','voiceNeutral','voiceStation','backgroundProfile'].includes(event.target.name)){
    state.settings[event.target.name]=event.target.checked;
    if(event.target.name==='voiceEnabled'&&!event.target.checked)stopVoicePlayback();
    if(event.target.name==='alertSpeedChanges'&&!event.target.checked){approachedSpeedChanges.clear();enteredSpeedChanges.clear();speedFlash=null;}
    save();if(screen==='tracker')paintProfile();return;
  }
  if(event.target.closest('[data-form="brakes"]')){updateBrakes(event.target.form);return;}
  if(event.target.closest('[data-form="calculator"]')){
    const previous=state.calculator.result;
    state.calculator={...Object.fromEntries(new FormData(event.target.form)),result:previous};save();
    if(event.target.name==='haulId'||event.target.name==='trafficType'||event.target.name==='manual'||event.target.name==='withPusher')drawCalculator();
    return;
  }
  if(event.target.name==='haulId'){
    const haul=(catalog.haul||[]).find(x=>String(x._id)===event.target.value);
    const form=event.target.closest('form');if(haul&&form&&num(form.elements.distance.value)===0)form.elements.distance.value=haul.length_of_haul;
    if(haul&&form)form.elements.depotId.value=String(haul.depot_id);
    return;
  }
  if(event.target.id!=='import-file')return;
  const file=event.target.files?.[0];if(!file)return;
  try{const parsed=JSON.parse(await file.text());if(parsed.format!=='trainnote-html-v1'||!parsed.data||!Array.isArray(parsed.data.days))throw Error('Неподдерживаемый файл');state={...clone(initial),...parsed.data};speedSegmentCache.clear();save();drawSettings();alert('Данные восстановлены')}catch(e){alert(`Не удалось прочитать файл: ${e.message}`)}
});
function updateBrakes(form){
  state.brakes=Object.fromEntries(new FormData(form));save();
  const r=calculateBrakes(state.brakes);
  for(const [key,value] of Object.entries({actualPer100:r.actualPer100,requiredPressing:r.requiredPressing,handbrakes:r.handbrakes==null?'':`${r.handbrakes} (${r.handbrakesExact})`,shoes:r.shoes}))form.querySelector(`[data-brake-result="${key}"]`).textContent=value??'';
  for(const row of r.rows)form.querySelector(`[data-brake-row="${row.pressure}"]`).textContent=row.axles?row.pressing:'';
  form.querySelector('.brake-total').textContent=`Всего осей: ${r.totalAxles} · Нажатие колодок: ${r.actualPressing}`;
}
function updateConsistFields(form,fromStorage=false){
  if(!form?.elements.consistSeries)return;
  const series=form.elements.consistSeries,conditional=form.elements.conditionalLength,manual=form.elements.manualLocoLength;
  let record=consist.read();
  if(fromStorage){
    series.value=record?.locoText||record?.series||'';conditional.value=record?.conditional??'';manual.value=record?.manualLoco??'';
  }else{
    const selected=consist.resolve(series.value,record?.series)||'',changed=selected!==(record?.series||'');
    if(changed)manual.value='';
    record=consist.write({series:selected,conditional:conditional.value,manualLoco:manual.value,locoText:series.value});
  }
  form.querySelector('#consistManualRow').hidden=consist.get(record?.series)?.metres!==null;
  const c=consist.calc(record);
  form.querySelector('#consistLengthResult').textContent=consist.label(record);
  form.querySelector('#consistLengthStatus').textContent=c.metres===null?'Длина не рассчитана. Текущая длина профиля: '+state.tracker.trainLength+' м. Проверьте данные перед движением.':'Общие данные со справкой ВУ-45. Условная длина × 14 м + локомотив.';
  if(c.metres!==null){const changed=applyConsist(record);if(changed){passedTailBoundaries.clear();tailFlash=null;}save();}
}
function syncConsist(){
  const changed=applyConsist();
  if(changed){passedTailBoundaries.clear();tailFlash=null;save();}
  const f=app.querySelector('[data-form="tracker-settings"]');
  if(f)updateConsistFields(f,true);
  else if(changed&&screen==='tracker'&&!modal)drawTracker();
}
app.addEventListener('change',event=>{if(event.target.name==='consistSeries'&&event.target.closest('[data-form="tracker-settings"]')){event.target.value=consist.canonicalSeries(event.target.value);updateConsistFields(event.target.form);}});window.addEventListener('storage',event=>{if(event.key===consist.KEY)syncConsist()});
window.addEventListener('pageshow',syncConsist);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncConsist()});
app.addEventListener('input',event=>{
  const form=event.target.closest('[data-form]');
  if(form?.dataset.form==='brakes')updateBrakes(form);
  if(form?.dataset.form==='tracker-settings'&&['conditionalLength','manualLocoLength'].includes(event.target.name))updateConsistFields(form);
});
app.addEventListener('change',event=>{if(event.target.id==='trip-history'&&modal?.type==='trip-route'){openModal('trip-route',{tripId:event.target.value,report:!!modal.report})}});
app.addEventListener('submit',event=>{
  const form=event.target.closest('[data-form]');if(!form)return;event.preventDefault();
  if(form.dataset.form==='trip-duty-edit'){const t=selectedTrip(),data=new FormData(form);const on=tripDateParse(String(data.get('signOnAt')||'')),off=tripDateParse(String(data.get('signOffAt')||''));if(!t||!tripRecorder.setDuty(t.id,on,off)){document.getElementById('trip-duty-error').textContent='Проверьте дату и время явки и сдачи';return;}openModal('trip-route',{tripId:t.id});return;}
  if(form.dataset.form==='trip-edit'){
    const trip=selectedTrip(),data=new FormData(form),patch={};
    if(data.has('comment'))patch.comment=String(data.get('comment'));
    for(const k of ['at','end','arrivalAt'])if(data.has(k))patch[k]=tripDateParse(String(data.get(k)));
    if(!trip||!tripRecorder.edit(trip.id,modal.rowIndex,patch)){document.getElementById('trip-edit-error').textContent=tripRecorder.error()||'Проверьте даты: окончание не может быть раньше начала.';return;}
    openModal('trip-route',{tripId:trip.id});return;
  }
  if(form.dataset.form==='route-selection'){
    const data=new FormData(form);
    const route=String(data.get('route')),way=route==='bratsk'?1:Number(data.get('way'));
    const even=data.get('direction')==='even',category=String(data.get('category'));
    const page=sourcePage(sourceMap,route,sourceRuleWay(route,way,even),category);
    if(!page?.groups?.length){alert('Нет данных приказа для выбранного участка, пути и типа поезда.');return;}
    const kmText=String(data.get('km')||'').trim(),pkText=String(data.get('picket')||'').trim();
    let coordinate;
    if(kmText){
      const km=Number(kmText),pk=pkText?Number(pkText):1;
      if(!Number.isInteger(km)||km<1||!Number.isInteger(pk)||pk<1||pk>10){alert('Укажите километр целым числом и пикет от 1 до 10.');return;}
      coordinate=(km-1)*1000+(pk-1)*100;
      if(!page.groups.some(g=>Math.min(g.start,g.end)<=coordinate&&coordinate<=Math.max(g.start,g.end))){
        alert('Выбранная координата не входит в данный участок по приказу.');return;
      }
    }else{
      if(pkText){alert('Для выбора пикета сначала укажите километр.');return;}
      coordinate=selectedRouteStart(page,even);
      if(coordinate==null){alert('Для участка нет начальной станции в данных приказа.');return;}
    }
    const sector=resolveManualSector(page,way,even,coordinate,route);
    if(sector==null||!Number.isFinite(sector)){alert('Не удалось определить участок профиля для выбранной координаты.');return;}
    // Manual positioning takes precedence over GPS until explicitly re-enabled.
    gpsGeneration++;clearGPSTimers();
    if(watchId!=null)navigator.geolocation.clearWatch(watchId);
    watchId=null;lastPosition=null;state.tracker.gps=false;gpsStatus='off';gpsMessage='';
    distancePin=null;state.tracker.route=route;state.tracker.way=way;state.tracker.even=even;state.tracker.trainCategory=category;saveProfileChoice();
    state.tracker.km=coordinate/1000;state.tracker.sector=sector;state.tracker.offset=0;
    viewKm=null;viewSector=null;followTrain=true;speedSegmentCache.clear();
    modal=null;save();drawTracker();return;
  }

  const data=Object.fromEntries(new FormData(form));const type=form.dataset.form;
  if(type==='settings'){Object.assign(state.settings,data);save();drawSettings();return;}
  if(type==='tracker-settings'){
    applyConsist();
    state.settings.alertBefore=Math.max(0,Math.floor(num(data.alertBefore)));
    save();drawSettings();return;
  }
  if(type==='calculator'){
    const haul=(catalog.haul||[]).find(h=>String(h._id)===String(data.haulId));
    data.distance=haul?.length_of_haul||0;
    const result=calculateFuelNorm(data,catalog);
    state.calculator={...data,result};save();
    const info=form.querySelector('#calculator-result');info.textContent=result.error||`Норма: ${result.norm}; удельный расход: ${result.udr}; тяга: ${result.components.traction}; простой: ${result.components.idle}`;
    return;
  }
  if(type==='brakes'){state.brakes=data;save();drawBrakes();return;}
  if(type==='day'){
    if(new Date(data.signOff)<new Date(data.signOn)){alert('Проверьте время сдачи');return;}
    if(modal.id){const d=state.days.find(x=>x.id===modal.id);Object.assign(d,data)}else{const d={id:uid(),...data,trains:[]};state.days.push(d);activeDay=d.id;screen='day'}
  }else if(type==='train'){
    const d=state.days.find(x=>x.id===activeDay);if(modal.trainId)Object.assign(d.trains.find(x=>x.id===modal.trainId),data);else d.trains.push({id:uid(),...data});
  }else if(type==='position'){
    const proposed=Math.max(0,num(data.km)+Math.min(9,Math.max(0,num(data.picket)))/10);
    state.tracker.km=proposed;state.tracker.sector=Math.max(0,Math.floor(num(data.sector)));state.tracker.offset=num(data.offset);
    viewKm=null;viewSector=null;followTrain=true;
  }else if(type==='limit'){
    const parts=['startKm','startPk','endKm','endPk','speed','way'].map(key=>Number(data[key]));
    if(parts.some(value=>!Number.isInteger(value))||parts[0]<1||parts[2]<1||parts[1]<1||parts[1]>10||parts[3]<1||parts[3]>10||parts[4]<0||parts[5]<1||parts[5]>25){alert('Проверьте километры, пикеты, скорость и путь');return;}
    const from=parts[0]-1+(parts[1]-1)/10,to=parts[2]-1+(parts[3]-1)/10;
    // Equal endpoints specify one full picket; descending coordinates are valid as well.
    const warning={from,to,speed:parts[4],way:parts[5],sector:null,route:sourceMap?state.tracker.route:null};
    if(modal.id)Object.assign(state.limits.find(x=>x.id===modal.id),warning);else state.limits.push({id:uid(),...warning,star:false});
    state.limits.sort((a,b)=>num(a.from)-num(b.from));
    speedSegmentCache.clear();
  }else if(type==='station'){
    if(modal.id)Object.assign(state.stations.find(x=>x.id===modal.id),data);else state.stations.push({id:uid(),...data});
    state.stations.sort((a,b)=>num(a.km)-num(b.km));
  }
  modal=null;save();render();
});
let tiltFlipped=null,lastOrientation='';
function syncPhoneOrientation(){
  const portrait=matchMedia('(orientation:portrait)').matches;
  const flipped=tiltFlipped??(window.screen.orientation?.type==='portrait-secondary'||(!window.screen.orientation?.type&&window.orientation===180));
  const key=portrait+'|'+flipped+'|'+innerWidth+'|'+innerHeight;if(key===lastOrientation)return;lastOrientation=key;
  document.documentElement.classList.toggle('portrait-flipped',flipped);
  if(screen==='tracker')requestProfilePaint();
}
window.addEventListener('deviceorientation',e=>{if(screen!=='tracker'||!matchMedia('(orientation:portrait)').matches||!Number.isFinite(e.gamma)||Math.abs(e.gamma)<40)return;const next=e.gamma>0;if(next!==tiltFlipped){tiltFlipped=next;syncPhoneOrientation()}},{passive:true});
window.screen.orientation?.addEventListener?.('change',syncPhoneOrientation);
window.addEventListener('orientationchange',syncPhoneOrientation);
window.addEventListener('resize',syncPhoneOrientation);
function canvasPoint(event,canvas,fixedRect=null){
  const rect=fixedRect||canvas.getBoundingClientRect();
  if(matchMedia('(orientation:portrait)').matches){
    if(document.documentElement.classList.contains('portrait-flipped'))return {x:rect.bottom-event.clientY,y:event.clientX-rect.left};
    return {x:event.clientY-rect.top,y:rect.right-event.clientX};
  }
  return {x:event.clientX-rect.left,y:event.clientY-rect.top};
}
let dragX=null,dragStart=null,dragMoved=false,dragCanvasRect=null;
let profilePaintFrame=null,lastProfilePaint=0;
syncPhoneOrientation();
function requestProfilePaint(){
  if(profilePaintFrame!=null)return;
  const frame=now=>{if(dragX!=null&&now-lastProfilePaint<32){profilePaintFrame=requestAnimationFrame(frame);return}profilePaintFrame=null;paintProfile();lastProfilePaint=performance.now()};profilePaintFrame=requestAnimationFrame(frame);
}
function releaseDragVisual(){dragCanvasRect=null;}
let suppressCanvasClickUntil=0;
app.addEventListener('pointerdown',event=>{if(event.target.id==='profile-canvas'){
  const point=canvasPoint(event,event.target);
  if(movingObject){
    const center=(viewKm??state.tracker.km)+num(state.tracker.offset)/1000,direction=state.tracker.even?1:-1;
    const markerX=event.target.clientWidth*.273+direction*(movingObject.preview/1000-center)*(event.target.clientWidth/9.2);
    if(Math.abs(point.x-markerX)>25)return;
  }
  dragX=point.x;dragStart={x:event.clientX,y:event.clientY};dragMoved=false;
  dragCanvasRect=event.target.getBoundingClientRect();
  event.target.setPointerCapture(event.pointerId);
}});
app.addEventListener('pointermove',event=>{
  if(dragX==null||event.target.id!=='profile-canvas')return;
  if(!dragMoved&&Math.hypot(event.clientX-dragStart.x,event.clientY-dragStart.y)<5)return;
  dragMoved=true;
  const canvas=event.target,nextX=canvasPoint(event,canvas,dragCanvasRect).x,dx=nextX-dragX;dragX=nextX;
  if(movingObject){
    const center=(viewKm??state.tracker.km)+num(state.tracker.offset)/1000,direction=state.tracker.even?1:-1;
    movingObject.preview=Math.round((center+(nextX-canvas.clientWidth*.273)/(direction*(canvas.clientWidth/9.2)))*1000);
    requestProfilePaint();return;
  }
  const before=viewKm??state.tracker.km;
  viewKm=Math.max(0,before-(state.tracker.even?1:-1)*dx/(canvas.clientWidth/9.2));
  followTrain=false;requestProfilePaint();
});
app.addEventListener('click',event=>{
  if(event.target.id==='profile-canvas'&&performance.now()<suppressCanvasClickUntil){
    event.preventDefault();event.stopImmediatePropagation();
  }
},true);
app.addEventListener('pointerup',event=>{
  if(dragX==null)return;
  const moved=dragMoved;dragX=null;dragStart=null;dragMoved=false;
  releaseDragVisual();
  if(movingObject){
    if(!moved)return;
    const {id,object,preview}=movingObject;
    const sameTrack=mapObjects.filter(item=>item.sector===object.sector&&item.track===object.track).map(item=>item.coordinate);
    const min=Math.min(...sameTrack),max=Math.max(...sameTrack);
    if(preview<min||preview>max){alert('Новое положение вне участка и пути объекта');movingObject.preview=object.coordinate;paintProfile();return}
    if(confirm(`Переместить ${object.name}: ${coordinateLabel(object.coordinate/1000)} → ${coordinateLabel(preview/1000)}?`)){
      movingObject=null;drawTracker();openProfileEditor(id,'coordinate',preview);
    }else{movingObject.preview=object.coordinate;paintProfile()}
    return;
  }
  if(moved){suppressCanvasClickUntil=performance.now()+600;requestProfilePaint();}
  else if(phoneMap&&event.target.id==='profile-canvas'){
    // Do not allow the synthetic click following a touch to immediately close a modal.
    suppressCanvasClickUntil=performance.now()+600;
    const canvas=event.target,point=canvasPoint(event,canvas),w=canvas.clientWidth,h=canvas.clientHeight,axisY=profileAxisY(h,document.documentElement.dataset.siteTheme==='rail-orange');
    const neutralInsert=neutralInsertHitBoxes.find(item=>Math.abs(item.x-point.x)<=item.size/2+8&&point.y>=item.top-5&&point.y<=item.top+item.size+5);
    if(neutralInsert){openModal('source-neutral-insert',{place:neutralInsert.place});return;}
    const breakPlace=breakPlaceHitBoxes.find(item=>Math.abs(item.x-point.x)<=item.size/2+8&&point.y>=item.top-18&&point.y<=item.top+item.size+8);
    if(breakPlace){openModal('source-break-place',{place:breakPlace.place});return;}
    const station=stationHitBoxes.find(item=>Math.abs(item.x-point.x)<=item.width/2+8&&point.y>=item.y-item.height-4&&point.y<=item.y+8);
    if(station){openModal('neighbor-station',{station:station.station});return;}
    const signal=signalHitBoxes.find(item=>Math.abs(item.x-point.x)<=15&&point.y>=item.top&&point.y<=item.bottom);
    if(signal){openModal('profile-object',{object:signal.object});return;}
    const center=(viewKm??state.tracker.km)+num(state.tracker.offset)/1000,direction=state.tracker.even?1:-1;
    const signSize=Math.max(18,Math.min(25,w*.019)),top=axisY-84;
    if(state.settings.showCrossings&&point.y>=top-5&&point.y<=top+signSize+5){
      const markers=crossingIndex.bySector.get(num(viewSector??state.tracker.sector))||[];
      const crossing=markers.find(item=>Math.abs(w*.273+direction*(item.coordinate/1000-center)*(w/9.2)-point.x)<signSize/2+7);
      if(crossing){openModal('source-crossing',{crossing});return;}
    }
    if(!sourceMap||state.settings.showBrakes===false)return;
    if(point.y<axisY-90||point.y>axisY-35)return;
    const route=sourceRouteAt(center*1000,num(viewSector??state.tracker.sector),state.tracker.way);
    const brakes=brakesForDirection(sourceMap.routes[route]?.brakes,state.tracker.even,state.tracker.trainCategory);
    const marker=brakes.find(b=>Math.abs(canvas.clientWidth*.273+(state.tracker.even?1:-1)*((b.km-1)+(b.picket-1)/10-center)*(w/9.2)-point.x)<13);
    if(marker)openModal('source-brake',{brake:marker});
  }
});
app.addEventListener('pointercancel',()=>{if(dragX==null)return;dragX=null;dragStart=null;dragMoved=false;releaseDragVisual();requestProfilePaint();});
app.addEventListener('wheel',event=>{if(event.target.id!=='profile-canvas')return;event.preventDefault();state.tracker.scale=Math.max(1,Math.min(5,state.tracker.scale+(event.deltaY<0?1:-1)));save();drawTracker()},{passive:false});
setInterval(()=>{updateClock();paintActualCircle();},1000);
addEventListener('pagehide',e=>{if(recording()){tripRecorder.checkpoint();if(!e.persisted){recordingEnabled=false;stopRecordGPS();}}if(lastGpsSettingsSave)save()});
setInterval(()=>{if(recording())tripRecorder.checkpoint();if(recording()||gpsSaveIssue)flushGPS()},5000);
const catalogNames=['branches','depots','haul','loco','station','station_on_haul','traffic_type','udr_cargo','udr_pass','udr_reserve','udr_work'];
Promise.all([
  fetch('data/profile.json').then(r=>r.json()),
  fetch('data/waypoints.json').then(r=>r.json()),
  Promise.all(catalogNames.map(name=>fetch(`data/catalog/${name}.json`).then(r=>r.json()).then(value=>[name,value]))),
  !hadSaved?localReleaseAsset('/profile/user-backup/seed.json').then(r=>r?.ok?r.json():null).catch(()=>null):Promise.resolve(null),
  fetch('data/phone-map.json').then(r=>r.ok?r.text():null).catch(()=>null),
  fetch('data/skorostya-map.json').then(r=>r.ok?r.text():null).catch(()=>null),
  fetch('../crossings.json').then(r=>r.ok?r.text():null).catch(()=>null),
  fetch('data/obryvnye-mesta.json').then(r=>r.ok?r.text():null).catch(()=>null),
  fetch('data/neutral-inserts.json').then(r=>r.ok?r.text():null).catch(()=>null)
]).then(async ([p,w,entries,seed,mapText,speedsText,crossingsText,breakText,neutralText])=>{
  if(mapText&&speedsText&&crossingsText&&neutralText&&breakText)sourceRaw={mapText,speedsText,crossingsText,neutralText,breakText};
  let map=mapText?JSON.parse(mapText):null,speeds=speedsText?JSON.parse(speedsText):null;
  let crossings=crossingsText?JSON.parse(crossingsText):null,neutralInserts=neutralText?JSON.parse(neutralText):null,breakPlaces=breakText?JSON.parse(breakText):null;
  if(map&&speeds&&crossings&&neutralInserts&&breakPlaces){
    try{const active=await effectiveData(map,speeds,await dataHash(mapText,speedsText,crossingsText,neutralText,breakText),{crossings,neutral:neutralInserts,breaks:breakPlaces});map=active.map;speeds=active.speeds;crossings=active.extras.crossings;neutralInserts=active.extras.neutral;breakPlaces=active.extras.breaks;profileRevision=active.revision;personalProfile=active.local}
    catch(error){console.warn('Could not open the personal profile data layer',error)}
  }
  profile=map?.profiles||p;waypoints=map?.geo||w;mapObjects=map?.objects||[];tripRecorder.configure(mapObjects);phoneMap=!!map;sourceMap=speeds;if(sourceMap&&['nizh-yurty','yurty-nizh'].includes(state.tracker.route))state.tracker.route=num(state.tracker.km)>=4514?'taishet-nizh':'yurty-taishet';catalog=Object.fromEntries(entries);
  crossingIndex=indexCrossings(crossings?.records||[],mapObjects);
  breakPlaceData=breakPlaces;
  neutralInsertData=neutralInserts;
  speedSegmentCache.clear();
  if(seed?.data?.days){state.days=seed.data.days;save()}
  if(map&&!hadSaved){state.tracker.km=269.362;state.tracker.sector=12;state.tracker.speed=0;}
  if(map&&!state.limitsInitialized){
    if(!state.limits.length)state.limits=map.tempLimits.map((x,i)=>({id:`phone-${i}`,from:Math.min((x.start_km-1)+(x.start_pk-1)/10,(x.end_km-1)+(x.end_pk-1)/10),to:Math.max((x.start_km-1)+(x.start_pk-1)/10,(x.end_km-1)+(x.end_pk-1)/10),speed:x.speed,way:x.way_number,sector:x.sector,star:x.starred,name:x.name}));
    state.limitsInitialized=true;
  }
  if(map)save();
  render();
  if((resumeGps||screen==='tracker'||profileBackground())&&watchId==null)startGPS(true);
}).catch(e=>{console.error(e);render()});
render();
if(settingsQuery.has('trip'))openPreviewTrip();
navigator.storage?.persist?.().catch(()=>{});


/* MINI: read-only snapshot. The existing profile remains the sole source of GPS,
   speed intervals, train category, and marks. No setting or railway data is written. */
window.railMiniStartBackground=function(){if(profileBackground()&&waypoints.length&&watchId==null)startGPS(true);};
window.railMiniTogglePin=function(){if(!profileLive()||!state.tracker.gps)return false;if(distancePin)distancePin=null;toggleDistancePin();return !!distancePin;};
window.railMiniSnapshot=function(){
 const t=state.tracker,sector=num(t.sector),way=t.way,track=currentTrack(),dir=t.even?1:-1;
 const head=t.km*1000+num(t.offset),fresh=!!(t.gps&&gpsStatus==='fixed'&&lastPosition&&Date.now()-lastPosition.time<15000&&lastPosition.accuracy<=25&&phoneMap&&!document.hidden);
 const result={gps:fresh?'fixed':!t.gps?(gpsStatus==='error'?'error':'off'):gpsStatus==='fixed'?'outside':gpsStatus,category:t.trainCategory,way:t.way,even:t.even,coordinate:null,current:null,next:null,distance:null,from:null,to:null,objects:{},pin:null};
 if(distancePin&&distancePin.scope===pinScope())result.pin={from:coordinateLabel(distancePin.from/1000),to:coordinateLabel(distancePin.to/1000),remaining:fresh?Math.max(0,Math.ceil((distancePin.to-head)*distancePin.dir)):null};
 if(!fresh)return result;
 result.coordinate=coordinateLabel(t.km);result.current=trackerAllowedSpeed();
 const intervals=routeSpeedIntervals(sector,track,way,head),length=Number(t.trainLength),margin=lastPosition.accuracy;
 // Use the profile's occupied-speed function at the exact head/tail transition candidates.
 if(Number.isFinite(result.current)&&Number.isFinite(length)&&length>=0){
  const candidates=new Set();
  for(const i of intervals)for(const b of [i.from,i.to])if(Number.isFinite(b)){candidates.add(b-dir*margin);candidates.add(b+dir*(length+margin));}
  for(const at of [...candidates].filter(b=>(b-head)*dir>=0).sort((a,b)=>(a-b)*dir)){
   const next=occupiedSpeed(at+dir*.01,length,dir,intervals,margin);
   if(next==null)break;
   if(next!==result.current){result.next=next;result.distance=Math.max(0,Math.round((at-head)*dir));break;}
  }
 }
 const objects=objectsOn(sector,track),stations=objects.filter(o=>o.type===2&&Number.isFinite(o.coordinate)).sort((a,b)=>(a.coordinate-b.coordinate)*dir);
 const inside=stations.find(o=>{const end=stationDisplayEnd(o,objects,dir);return (head-o.coordinate)*dir>=0&&(end-head)*dir>=0;});
 const before=stations.filter(o=>(head-o.coordinate)*dir>=0).at(-1),after=stations.find(o=>(o.coordinate-head)*dir>0&&o.name!==before?.name);
 result.from=inside?.name||before?.name||null;result.to=inside?.name||after?.name||null;
 const add=(kind,coordinate,name)=>{
  const distance=(coordinate-head)*dir;if(!Number.isFinite(distance)||distance<=0)return;
  if(!result.objects[kind]||distance<result.objects[kind].distance)result.objects[kind]={kind,distance:Math.round(distance),name:String(name||coordinateLabel(coordinate/1000))};
 };
 for(const o of objects)if(o.type===1)add('signal',o.coordinate,o.name);
 for(const o of crossingIndex.bySector.get(sector)||[])add('crossing',o.coordinate,coordinateLabel(o.coordinate/1000));
 for(const o of neutralInsertsFor(neutralInsertData,sector,way,t.even))add('neutral',o.coordinate,coordinateLabel(o.coordinate/1000));
 for(const o of breakPlacesFor(breakPlaceData,sector,way,t.even,profile))add('break',o.coordinate,coordinateLabel(o.coordinate/1000));
 return result;
};

window.__railTripMenuReady=true;window.parent.postMessage({type:'PREVIEW_READY'},location.origin);

// Repaint current canvas when switching between original and approved railway themes.
document.addEventListener('speeds2-theme-change',()=>{if(screen==='tracker'&&!modal&&dragX==null)drawTracker();});
