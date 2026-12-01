const normalize=value=>String(value||'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^а-яa-z0-9]/gu,'');
const sameStation=(a,b)=>a===b||(Math.min(a.length,b.length)>=4&&(a.startsWith(b)||b.startsWith(a)));

// Match a static crossing to profile sectors using its named stations and kilometer.
// Direction, track and train category are intentionally absent from this index.
export function indexCrossings(records,objects){
  const stations=new Map(),bySector=new Map(),unmatched=[];
  for(const item of objects||[]){
    if(item.type!==2||!Number.isFinite(Number(item.coordinate)))continue;
    const sector=Number(item.sector),name=normalize(item.name),coordinate=Number(item.coordinate),length=Math.abs(Number(item.length)||0);
    if(!name||!Number.isFinite(sector))continue;
    if(!stations.has(sector))stations.set(sector,[]);
    stations.get(sector).push({name,coordinate,length});
  }
  for(const record of records||[]){
    const kilometer=Number(record.kilometer),picket=Number(record.picket);
    if(!Number.isFinite(kilometer)||!Number.isFinite(picket)||kilometer<1||picket<1){unmatched.push(record);continue;}
    const coordinate=(kilometer-1)*1000+(picket-1)*100;
    if(Number.isInteger(record.sector)&&record.sector>=0){
      if(!bySector.has(record.sector))bySector.set(record.sector,[]);
      bySector.get(record.sector).push({...record,coordinate});
      continue;
    }
    const target=String(record.target_key||'').replace(/^station:/,'').split('|').map(normalize).filter(Boolean);
    if(!target.length){unmatched.push(record);continue;}
    let matched=false;
    for(const [sector,items] of stations){
      const groups=target.map(name=>items.filter(item=>sameStation(item.name,name)&&Math.abs(item.coordinate-coordinate)<=100000));
      if(groups.some(group=>!group.length))continue;
      const near=groups.flat(),low=Math.min(...near.map(item=>item.coordinate-item.length)),high=Math.max(...near.map(item=>item.coordinate+item.length));
      if(coordinate<low-3000||coordinate>high+3000)continue;
      if(!bySector.has(sector))bySector.set(sector,[]);
      bySector.get(sector).push({...record,coordinate});matched=true;
    }
    if(!matched)unmatched.push(record);
  }
  for(const items of bySector.values())items.sort((a,b)=>a.coordinate-b.coordinate);
  return {bySector,unmatched};
}
