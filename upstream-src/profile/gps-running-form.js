export const FORM_ROWS=[{"from":"Тайшет","to":"Акульшет","even":23,"odd":22},{"from":"Акульшет","to":"Топорок","even":33,"odd":37},{"from":"Топорок","to":"Невельская","even":8,"odd":8},{"from":"Невельская","to":"Парчум","even":40,"odd":40},{"from":"Парчум","to":"Разъезд № 9","even":9,"odd":9},{"from":"Разъезд № 9","to":"Новочунка","even":8,"odd":9},{"from":"Новочунка","to":"Сосновые Родники","even":9,"odd":11},{"from":"Сосновые Родники","to":"Чуна","even":13,"odd":11},{"from":"Чуна","to":"Изыкан","even":12,"odd":11},{"from":"Изыкан","to":"Таргиз","even":11,"odd":10},{"from":"Таргиз","to":"Кешево","even":24,"odd":22},{"from":"Кешево","to":"Торея","even":20,"odd":20},{"from":"Торея","to":"Огневка","even":19,"odd":21},{"from":"Огневка","to":"Турма","even":25,"odd":24},{"from":"Турма","to":"Вихоревка","even":29,"odd":27},{"from":"Вихоревка","to":"Моргудон","even":18,"odd":16},{"from":"Моргудон","to":"Анзеби","even":9,"odd":10},{"from":"Анзеби","to":"Галачинский","even":10,"odd":11},{"from":"Галачинский","to":"Падунские Пороги","even":26,"odd":23},{"from":"Падунские Пороги","to":"Гидростроитель","even":15,"odd":17},{"from":"Гидростроитель","to":"Зяба","even":28,"odd":23},{"from":"Зяба","to":"Пашенный","even":17,"odd":12},{"from":"Пашенный","to":"Кежемская","even":26,"odd":23},{"from":"Кежемская","to":"Речушка","even":35,"odd":38},{"from":"Речушка","to":"Видим","even":28,"odd":30},{"from":"Видим","to":"Сохатый","even":21,"odd":17},{"from":"Сохатый","to":"Черная","even":20,"odd":23},{"from":"Черная","to":"Среднеилимская","even":31,"odd":40},{"from":"Среднеилимская","to":"Коршуниха-Ангарская","even":23,"odd":22},{"from":"Коршуниха-Ангарская","to":"Хребтовая","even":28,"odd":29},{"from":"Хребтовая","to":"Карстовая","even":18,"odd":21},{"from":"Карстовая","to":"Семигорск","even":22,"odd":26},{"from":"Семигорск","to":"Мерзлотная","even":10,"odd":10},{"from":"Мерзлотная","to":"Ручей","even":40,"odd":41},{"from":"Ручей","to":"Янталь","even":10,"odd":10},{"from":"Янталь","to":"Лена","even":60,"odd":58},{"from":"Лена","to":"Якурим","even":22,"odd":22},{"from":"Якурим","to":"Лена Восточная","even":5,"odd":5}];

const finite=Number.isFinite;
const direction=track=>track==='2'||track==='1n'?1:-1;
const key=x=>{let s=String(x||'').toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'');if(/^(?:разъезд|рзд|рз|n|no)?0*9$/.test(s))return 'разъезд9';return ({коршуниха:'коршунихаангарская',галачин:'галачинский',падпороги:'падунскиепороги',гидростр:'гидростроитель',среднеилим:'среднеилимская',сродники:'сосновыеродники',соснродники:'сосновыеродники'})[s]||s};
const pair=(a,b)=>key(a)+'>'+key(b);
const wanted=new Set(FORM_ROWS.flatMap(r=>[pair(r.from,r.to),pair(r.to,r.from)]));
const cell=.02;
function makeProjector(geo){
 const bins=new Map();
 for(let i=1;i<geo.length;i++){
  const a=geo[i-1],b=geo[i];if(![a.lat,a.lon,b.lat,b.lon,a.km,b.km].every(finite)||a.sector!==b.sector||b.begin||Math.abs(a.km-b.km)>5||Math.abs(a.lat-b.lat)>.1||Math.abs(a.lon-b.lon)>.2)continue;
  for(let x=Math.floor(Math.min(a.lon,b.lon)/cell);x<=Math.floor(Math.max(a.lon,b.lon)/cell);x++)for(let y=Math.floor(Math.min(a.lat,b.lat)/cell);y<=Math.floor(Math.max(a.lat,b.lat)/cell);y++){const k=x+'|'+y;if(!bins.has(k))bins.set(k,[]);bins.get(k).push([a,b]);}
 }
 return (lat,lon)=>{
  const scale=111195*Math.cos(lat*Math.PI/180),x=Math.floor(lon/cell),y=Math.floor(lat/cell);let best=null;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const [a,b] of bins.get((x+dx)+'|'+(y+dy))||[]){
   const vx=(b.lon-a.lon)*scale,vy=(b.lat-a.lat)*111195,wx=(lon-a.lon)*scale,wy=(lat-a.lat)*111195;
   const t=Math.max(0,Math.min(1,(wx*vx+wy*vy)/Math.max(1,vx*vx+vy*vy))),d=Math.hypot(wx-t*vx,wy-t*vy);
   if(d<=100&&(!best||d<best.distance))best={sector:a.sector??0,m:(a.km+t*(b.km-a.km))*1000,distance:d};
  }
  return best;
 };
}
function boundaryIndex(objects){
 const result=new Map();
 for(const o of objects||[]){
  if(o.type!==2||!finite(o.coordinate)||!finite(o.length)||o.length<100||!['1','1n','2','2n'].includes(o.track))continue;
  // Only named stations belonging to the form; speed/profile objects are not stations.
  if(!FORM_ROWS.some(r=>key(r.from)===key(o.name)||key(r.to)===key(o.name)))continue;
  const k=o.sector+'|'+o.track,dir=direction(o.track);
  if(!result.has(k))result.set(k,[]);
  result.get(k).push({kind:'arrival',station:o.name,m:o.coordinate,boundary:'entry'},{kind:'departure',station:o.name,m:o.coordinate+dir*o.length,boundary:'exit'});
 }
 return result;
}
// Use recorded points near each actual station boundary, not continuous GPS between stations.
// A station visit is separated by leaving the 1 km search window, not by elapsed time.
const SIGNAL_RADIUS=1000, WARN_DISTANCE=100;
function nearestVisits(list,points,dir){
 const out=[];let best=null;
 for(const p of points){
  const distance=Math.hypot(p.m-list.m,p.distance);
  if(distance>SIGNAL_RADIUS){if(best){out.push(best);best=null;}continue;}
  // Only the open-line side is eligible; keep full radius for grouping visits.
  const progress=(p.m-list.m)*dir;
  if(list.kind==='departure'?progress<0:progress>0)continue;
  const candidate={...list,at:p.at,distance};
  if(!best||distance<best.distance||(distance===best.distance&&list.kind==='departure'))best=candidate;
 }
 if(best)out.push(best);
 return out;
}
export async function gpsFormLegs(trip,geo,objects){
 const project=makeProjector(geo),index=boundaryIndex(objects),streams=[{way:1,legs:[],issues:[]},{way:2,legs:[],issues:[]}];
 const samples=trip.gpsSamples||[],bySector=new Map();let mapped=0,processed=0;
 for(const s of samples){
  if(++processed%500===0)await new Promise(r=>setTimeout(r,0));
  const [at,lat,lon,accuracy]=s;if(![at,lat,lon,accuracy].every(finite)||accuracy<0||accuracy>50)continue;
  const p=project(lat,lon);if(!p)continue;
  if(!bySector.has(p.sector))bySector.set(p.sector,[]);
  bySector.get(p.sector).push({...p,at});mapped++;
 }
 for(const points of bySector.values())points.sort((a,b)=>a.at-b.at);
 for(const [k,signals] of index){
  const [sector,track]=k.split('|'),points=bySector.get(Number(sector));if(!points?.length)continue;
  const stream=streams[Number(track[0])-1];if(!stream)continue;
  const dir=direction(track),ordered=signals.slice().sort((a,b)=>(a.m-b.m)*dir);
  const visits=new Map();
  for(const e of ordered)if(points.some(p=>Math.abs(p.m-e.m)<=SIGNAL_RADIUS))visits.set(e,nearestVisits(e,points,dir));
  const groups=[];
  for(const e of ordered){
   let g=groups.at(-1);
   if(!g||key(g.station)!==key(e.station)){g={station:e.station,arrivals:[],departures:[]};groups.push(g);}
   g[e.kind==='arrival'?'arrivals':'departures'].push(e);
  }
  for(let i=1;i<groups.length;i++){
   const a=groups[i-1],b=groups[i];if(!wanted.has(pair(a.station,b.station)))continue;
   const exits=a.departures.flatMap(e=>visits.get(e)||[]),entries=b.arrivals.flatMap(e=>visits.get(e)||[]);
   const boundaryMissing=!a.departures.length||!b.arrivals.length;
   if(!exits.length||!entries.length){
    if(exits.length||entries.length)stream.issues.push({from:a.station,to:b.station,reason:boundaryMissing?'В базе отсутствует граница станции':'Нет надёжной GPS-точки со стороны перегона в пределах 1 км от одной из границ станции'});
    continue;
   }
   const timeline=[...exits,...entries].sort((x,y)=>x.at-y.at);let pending=[];
   for(const e of timeline){
    if(e.kind==='departure'){pending.push(e);continue;}
    const candidates=pending.filter(d=>d.at<e.at);pending=[];
    if(!candidates.length)continue;
    // Keep separate boundary candidates when the map has multiple station sections.
    const latestBySignal=new Map();
    for(const d of candidates)latestBySignal.set(d.m,d);
    const options=[...latestBySignal.values()].map(d=>({d,minutes:Math.round((e.at-d.at)/60000)}));
    const values=[...new Set(options.map(x=>x.minutes))];
    const d=options.sort((x,y)=>x.d.distance-y.d.distance)[0].d;
    stream.legs.push({from:a.station,to:b.station,at:d.at,end:e.at,minutes:values.length===1?values[0]:null,options:values,way:stream.way,estimated:true,exitBoundary:d.m,inputBoundary:e.m,exitDistance:d.distance,inputDistance:e.distance,warning:Math.max(d.distance,e.distance)>WARN_DISTANCE});
   }
  }
 }
 return {mapped,total:samples.length,streams};
}
export function formValues(trip,analysis,way='auto'){
 const events=(trip.events||[]).filter(e=>e.kind==='leg'&&finite(e.at)&&finite(e.end)&&e.end>e.at&&e.exitSignal&&e.inputSignal);
 return FORM_ROWS.map(r=>{
  const matches=e=>pair(e.from,e.to)===pair(r.from,r.to)||pair(e.from,e.to)===pair(r.to,r.from);
  const saved=events.filter(matches);
  if(!analysis&&saved.length===1){const e=saved[0],fact=Math.round((e.end-e.at)/60000),norm=key(e.from)===key(r.from)?r.even:r.odd;return {...r,fact,norm,reason:fact>norm?e.comment||'':'',estimated:!!e.estimated};}
  if(!analysis)return {...r,issue:saved.length>1?'Повторный проезд':''};
  const lists=analysis.streams.filter(s=>way==='auto'||String(s.way)===String(way)).map(s=>s.legs.filter(matches));
  const found=lists.flat();if(!found.length){const issues=analysis.streams.filter(s=>way==='auto'||String(s.way)===String(way)).flatMap(s=>(s.issues||[]).filter(matches));return issues.length?{...r,issue:[...new Set(issues.map(x=>x.reason))].join('; ')}:r;}
  if(lists.some(x=>x.length>1))return {...r,issue:'Повторный проезд'};
  const values=new Set(found.map(x=>x.minutes)),directions=new Set(found.map(x=>key(x.from)===key(r.from)));
  if(values.has(null)||directions.size!==1)return {...r,issue:'Граница станции или направление неоднозначны'};
  if(values.size>1)return {...r,issue:'Время по путям отличается: '+found.map(x=>'путь '+x.way+' — '+x.minutes+' мин').join('; ')+'. Выберите фактический путь'};
  const best=found.slice().sort((a,b)=>Math.max(a.exitDistance??0,a.inputDistance??0)-Math.max(b.exitDistance??0,b.inputDistance??0))[0];
  const fact=best.minutes,norm=directions.has(true)?r.even:r.odd;
  const warning=found.some(x=>x.warning),notes=[];
  if(warning)notes.push('Удаление GPS от границы станции более 100 м: '+found.filter(x=>x.warning).map(x=>'путь '+x.way+' — '+Math.round(x.exitDistance)+' / '+Math.round(x.inputDistance)+' м').join('; '));
  if(way==='auto'&&found.length===1)notes.push('Только путь '+best.way+' — проверить');
  return {...r,fact,norm,estimated:true,warning,issue:notes.join('; ')};
 });
}
