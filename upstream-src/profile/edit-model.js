// Shared data model for the personal and administrator editors.
// IDs include the source position; a changed source fingerprint must be resolved
// before an old operation is applied to a new release.
export const objectTypes = {
  1: {title:'Светофоры', fields:['name','coordinate','track','sector','speed']},
  2: {title:'Станции и остановочные пункты', fields:['name','coordinate','length','track','sector','speed']},
  3: {title:'Ограничения профиля', fields:['name','coordinate','length','track','sector','speed']},
  4: {title:'Знаки и отметки', fields:['name','coordinate','length','track','sector']},
  5: {title:'Объекты инфраструктуры', fields:['name','coordinate','length','track','sector']},
  8: {title:'Объекты профиля', fields:['name','coordinate','length','track','sector']}
};
export const extraTypes={crossing:{title:'Переезды',fields:['place','kilometer','picket','regulation','attendants']},neutral:{title:'Нейтральные вставки',fields:['from','to','km','picket','sector','way','direction']},brake:{title:'Пробы тормозов',fields:['segment','location','km','picket','speed_kmh','distance_m']},break:{title:'Обрывные места',fields:['kilometer','coordinate','sector','way','direction']},gps:{title:'GPS-точки профиля',fields:['km','lat','lon','sector']}};
export function typeRegistry(objects=[],extras={}){
  const mapTypes=[...new Set(objects.map(x=>String(x.type)))].sort((a,b)=>Number(a)-Number(b)).map(id=>({
    id, ...(objectTypes[id]||{title:`Не определено (тип ${id})`, fields:[], unavailable:'Нет подтверждённого описания типа объекта; исходные данные сохранены'})
  }));
  return [...mapTypes,...Object.entries(extraTypes).filter(([id])=>extras[id]).map(([id,info])=>({id,...info}))];
}
export const speedId=(route,track,category,group,row=null)=>
  `speed:${route}:${track}:${category}:${group}${row==null?'':`:row:${row}`}`;
export const objectId=index=>`object:${index}`;
export function sourceItems(map,speeds,extras={}){
  const items=new Map();
  for(const [route,entry] of Object.entries(speeds?.routes||{}))
    for(const [track,categories] of Object.entries(entry.tracks||{}))
      for(const [category,page] of Object.entries(categories))
        page.groups.forEach((group,g)=>{
          const id=speedId(route,track,category,g);
          items.set(id,{id,kind:'speed-group',route,track,category,group:g,value:group});
          group.rows.forEach((row,r)=>items.set(speedId(route,track,category,g,r),{
            id:speedId(route,track,category,g,r),kind:'speed-row',route,track,category,group:g,row:r,value:row
          }));
        });
  (map?.objects||[]).forEach((value,index)=>items.set(objectId(index),{
    id:objectId(index),kind:'object',type:String(value.type),value
  }));
  (map?.geo||[]).forEach((value,index)=>items.set(`gps:${index}`,{id:`gps:${index}`,kind:'gps',type:'gps',value}));
  (extras.crossings?.records||[]).forEach((value,index)=>items.set(`crossing:${value.crossing_id||index}`,{id:`crossing:${value.crossing_id||index}`,kind:'crossing',type:'crossing',value}));
  (extras.neutral?.records||[]).forEach((value,index)=>items.set(`neutral:${index}`,{id:`neutral:${index}`,kind:'neutral',type:'neutral',value}));
  for(const [route,entry] of Object.entries(speeds?.routes||{}))for(const value of entry.brakes||[]){
    const id=`brake:${route}:${value.record_id}`;items.set(id,{id,kind:'brake',type:'brake',scope:route,value});
  }
  for(const value of speeds?.unmappedBrakes||[]){const id=`brake:unmapped:${value.record_id}`;items.set(id,{id,kind:'brake',type:'brake',scope:'unmapped',value})}
  (extras.breaks?.routes||[]).forEach((route,scope)=>route.kilometers.forEach((kilometer,index)=>{
    const id=`break:${scope}:${index}`,value={kilometer,coordinate:route.profileBreakMeters?.[kilometer]??null,from:route.from,to:route.to,sector:route.sector,way:route.way,direction:route.direction};
    items.set(id,{id,kind:'break',type:'break',scope,value});
  }));
  return items;
}
const validNumber=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));
const validInteger=value=>validNumber(value)&&Number.isInteger(Number(value));
export function validateOperation(op,base){
  if(!op||!['add','update','delete'].includes(op.action)||typeof op.id!=='string'||op.id.length>200)throw Error('Некорректная операция');
  if(!['object','speed-group','speed-row','crossing','neutral','brake','break','gps'].includes(op.kind))throw Error('Неизвестный тип записи');
  if(op.action==='add' ? (base.has(op.id)||!op.id.startsWith('new:')) : !base.has(op.id))throw Error('Запись не найдена или уже существует');
  if(op.action==='add'&&op.kind==='speed-row'&&!base.has(op.parentId))throw Error('Перегон не найден');
  if(op.action==='delete')return;
  const v=op.value;
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Некорректные значения');
  if(op.kind==='gps'){
    if(!validNumber(v.km)||v.km<0||v.km>10000||!validNumber(v.lat)||Math.abs(v.lat)>90||!validNumber(v.lon)||Math.abs(v.lon)>180||!validInteger(v.sector))throw Error('Недопустимая GPS-точка');
  } else if(op.kind==='break'){
    const km=Number(v.kilometer),coord=v.coordinate==null?null:Number(v.coordinate);
    if(!validInteger(v.kilometer)||km<1||km>10000||coord!=null&&(!validNumber(v.coordinate)||coord<(km-1)*1000||coord>=km*1000))throw Error('Положение обрывного места вне километра');
  } else if(op.kind==='brake'){
    if(!String(v.segment||'').trim()||!validInteger(v.km)||Number(v.km)<1||Number(v.km)>10000||!validInteger(v.picket)||v.picket<1||v.picket>10||!validNumber(v.distance_m)||v.distance_m<0)throw Error('Некорректная проба тормозов');
  } else if(op.kind==='crossing'||op.kind==='neutral'){
    const km=Number(v[op.kind==='crossing'?'kilometer':'km']),pk=Number(v.picket);
    if(!validInteger(v[op.kind==='crossing'?'kilometer':'km'])||km<1||km>10000||!validInteger(v.picket)||pk<1||pk>10)throw Error('Некорректные километр и пикет');
    if(op.kind==='crossing'&&!String(v.place||'').trim())throw Error('Укажите место переезда');
    if(op.kind==='neutral'&&(!String(v.from||'').trim()||!String(v.to||'').trim()))throw Error('Укажите границы участка');
  } else if(op.kind==='object'){
    if(!validNumber(v.coordinate)||Number(v.coordinate)<0||Number(v.coordinate)>10000000)throw Error('Координата вне диапазона');
    if(!validInteger(v.sector)||!String(v.track??'').trim())throw Error('Укажите участок и путь');
    if(typeof v.name!=='string'||!v.name.trim()||v.name.length>200)throw Error('Укажите название');
    const positions=[...base.values()].filter(x=>x.kind==='object'&&Number(x.value.sector)===Number(v.sector)&&String(x.value.track)===String(v.track)).map(x=>Number(x.value.coordinate));
    if(!positions.length||v.coordinate<Math.min(...positions)||v.coordinate>Math.max(...positions))throw Error('Положение вне допустимого участка и пути');
  } else if(op.kind==='speed-group'){
    if(!validNumber(v.speed)||v.speed<0||v.speed>250)throw Error('Недопустимая скорость');
    if(!validNumber(v.start)||!validNumber(v.end))throw Error('Некорректные границы');
  } else {
    if(!Array.isArray(v.speeds)||!v.speeds.length||v.speeds.some(n=>!validNumber(n)||n<0||n>250))throw Error('Недопустимая скорость');
    if(v.from!=null&&v.to!=null&&(!validNumber(v.from)||!validNumber(v.to)))throw Error('Некорректные координаты');
    const parent=op.parentId||op.id.split(':row:')[0],group=base.get(parent)?.value;
    if(!group)throw Error('Перегон не найден');
    const low=Math.min(group.start,group.end),high=Math.max(group.start,group.end);
    if(['from','to'].some(key=>v[key]!=null&&(v[key]<low||v[key]>high)))throw Error('Ограничение вне границ перегона или станции');
  }
}
export function overlay(map,speeds,operations,extras={}){
  const nextMap=structuredClone(map),nextSpeeds=structuredClone(speeds),nextExtras=structuredClone(extras);
  const base=sourceItems(nextMap,nextSpeeds,nextExtras);
  nextMap.geo?.forEach((point,index)=>{point._editId||=`gps:${index}`});
  for(const op of operations){
    validateOperation(op,base);
    if(op.kind==='gps'){
      const index=nextMap.geo.findIndex(x=>x?._editId===op.id);
      if(op.action==='add'){
        const closest=nextMap.geo.reduce((best,point,i)=>point?.sector===op.value.sector&&(!best||Math.abs(point.km-op.value.km)<best.distance)?{index:i,distance:Math.abs(point.km-op.value.km)}:best,null);
        nextMap.geo.splice(closest?closest.index+1:nextMap.geo.length,0,{...op.value,_editId:op.id});
      }
      else if(index<0||index>=nextMap.geo.length)throw Error('GPS-точка не найдена');
      else nextMap.geo[index]=op.action==='delete'?null:{...op.value,_editId:op.id};
    } else if(op.kind==='break'){
      const scope=Number(op.scope??op.id.split(':')[1]),route=nextExtras.breaks?.routes?.[scope];
      if(!route)throw Error('Маршрут обрывного места не найден');
      route._editIds||=route.kilometers.map((_,index)=>`break:${scope}:${index}`);
      const index=op.id.startsWith('new:')?route._editIds?.indexOf(op.id):Number(op.id.split(':')[2]);
      if(op.action==='add'){
        route.kilometers.push(op.value.kilometer);route._editIds.push(op.id);
      }else if(index<0||index>=route.kilometers.length)throw Error('Обрывное место не найдено');
      else{
        const oldKm=route.kilometers[index];
        if(route.profileBreakMeters)delete route.profileBreakMeters[oldKm];
        route.kilometers[index]=op.action==='delete'?null:op.value.kilometer;
      }
      if(op.action!=='delete'&&op.value.coordinate!=null){route.profileBreakMeters||={};route.profileBreakMeters[op.value.kilometer]=op.value.coordinate}
    } else if(op.kind==='brake'){
      const scope=op.scope||op.id.split(':')[1],records=scope==='unmapped'?nextSpeeds.unmappedBrakes:nextSpeeds.routes[scope]?.brakes;
      if(!records)throw Error('Участок проб тормозов не найден');
      const index=op.id.startsWith('new:')?records.findIndex(x=>x?._editId===op.id):records.findIndex(x=>x?.record_id===op.id.slice(`brake:${scope}:`.length));
      if(op.action==='add')records.push({...op.value,_editId:op.id});
      else if(index<0)throw Error('Проба тормозов не найдена');
      else records[index]=op.action==='delete'?null:{...op.value,_editId:op.id};
    } else if(op.kind==='crossing'||op.kind==='neutral'){
      const records=(op.kind==='crossing'?nextExtras.crossings:nextExtras.neutral)?.records;
      if(!records)throw Error('Набор объектов не найден');
      const index=op.id.startsWith('new:')?records.findIndex(x=>x?._editId===op.id):op.kind==='crossing'?records.findIndex(x=>x?.crossing_id===op.id.slice(9)):Number(op.id.slice(8));
      if(op.action==='add')records.push({...op.value,_editId:op.id});
      else if(index<0)throw Error('Объект не найден');
      else records[index]=op.action==='delete'?null:{...op.value,_editId:op.id};
    } else if(op.kind==='object'){
      const index=op.id.startsWith('new:')?nextMap.objects.findIndex(item=>item?._editId===op.id):Number(op.id.split(':')[1]);
      if(op.action==='add')nextMap.objects.push({...op.value,_editId:op.id});
      else if(op.action==='delete')nextMap.objects[index]=null;
      else nextMap.objects[index]={...op.value,_editId:op.id};
    } else {
      const parts=(op.id.startsWith('new:')?(op.parentId||''):op.id).split(':'),route=parts[1],track=parts[2],category=parts[3],g=Number(parts[4]);
      const groups=nextSpeeds.routes[route]?.tracks[track]?.[category]?.groups;
      if(!groups)throw Error('Участок не найден');
      if(op.kind==='speed-group'){
        if(op.action==='delete')groups[g]=null;
        else if(op.action==='update')groups[g]={...groups[g],...op.value};
        else groups.push({...op.value,rows:op.value.rows||[]});
      } else {
        const rows=groups[g]?.rows;if(!rows)throw Error('Перегон не найден');
        const r=Number(parts[6]);
        if(op.action==='add')rows.push({...op.value,_editId:op.id});
        else if(op.id.startsWith('new:')){
          const index=rows.findIndex(row=>row?._editId===op.id);
          if(index<0)throw Error('Ограничение не найдено');
          rows[index]=op.action==='delete'?null:{...op.value,_editId:op.id};
        }
        else if(op.action==='delete')rows[r]=null;
        else rows[r]={...op.value};
      }
    }
    if(op.action==='add')base.set(op.id,{id:op.id,kind:op.kind,value:op.value,parentId:op.parentId});
  }
  nextMap.objects=nextMap.objects.filter(Boolean);
  if(nextMap.geo)nextMap.geo=nextMap.geo.filter(Boolean);
  for(const route of Object.values(nextSpeeds.routes||{}))if(route.brakes)route.brakes=route.brakes.filter(Boolean);
  if(nextSpeeds.unmappedBrakes)nextSpeeds.unmappedBrakes=nextSpeeds.unmappedBrakes.filter(Boolean);
  for(const data of Object.values(nextExtras))if(data?.records)data.records=data.records.filter(Boolean);
  for(const [scope,route] of (nextExtras.breaks?.routes||[]).entries()){
    route._editIds||=route.kilometers.map((_,index)=>`break:${scope}:${index}`);
    route._editIds=route._editIds.filter((_,index)=>route.kilometers[index]!=null);
    route.kilometers=route.kilometers.filter(km=>km!=null);
  }
  for(const route of Object.values(nextSpeeds.routes||{}))for(const cats of Object.values(route.tracks||{}))for(const page of Object.values(cats)){
    page.groups=page.groups.filter(Boolean);for(const group of page.groups)group.rows=group.rows.filter(Boolean);
  }
  return {map:nextMap,speeds:nextSpeeds,extras:nextExtras};
}
