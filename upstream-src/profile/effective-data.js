import {overlay,sourceItems,validateOperation} from './edit-model.js';
import {readEdits,readMeta,putMeta} from './edit-store.js';

export async function dataHash(...texts){
  const chunks=texts.map(text=>new TextEncoder().encode(text)),both=new Uint8Array(chunks.reduce((sum,x)=>sum+x.length,0));
  let offset=0;for(const chunk of chunks){both.set(chunk,offset);offset+=chunk.length}
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',both))].map(n=>n.toString(16).padStart(2,'0')).join('');
}

// Read the selected release's local cache, never a network URL.
export async function localReleaseAsset(path){
  try{
    if(typeof caches==='undefined')return null;
    const names=await caches.keys();
    if(!names.includes('speeds2-release-selection-v1'))return null;
    const stateResponse=await (await caches.open('speeds2-release-selection-v1')).match(new URL('/__speeds2_selected_release__',location.origin).href);
    const state=await stateResponse?.json();
    if(!state?.cache||!names.includes(state.cache))return null;
    return await (await caches.open(state.cache)).match(new URL(path,location.origin).href,{ignoreSearch:true})||null;
  }catch{return null;}
}
export async function readLocalPublished(baseVersion){
  const valid=p=>p?.baseVersion===baseVersion&&Number.isInteger(p.revision)&&Array.isArray(p.operations);
  const saved=await readMeta('published').catch(()=>null);
  const active=await readMeta('activePublished').catch(()=>null);
  let cached=null;try{cached=await (await localReleaseAsset('/profile/__published_overlay__.json'))?.json()}catch{}
  return [cached,saved,active].filter(valid).sort((a,b)=>b.revision-a.revision)[0]||{baseVersion,revision:0,operations:[]};
}
export async function effectiveData(map,speeds,baseVersion,extras={}){
  const previous=await readMeta('activePublished').catch(()=>null);
  let published=await readLocalPublished(baseVersion);
  const local=await readEdits();
  if(previous?.baseVersion===baseVersion&&published.revision>previous.revision){
    const viewed=await readMeta(`viewed:${published.baseVersion}:${published.revision}`);
    if(!viewed){
      const apply=await updatePrompt(published);
      if(apply){
        await putMeta('activePublished',published);
        await putMeta(`viewed:${published.baseVersion}:${published.revision}`,true);
      }else published=previous;
    }else await putMeta('activePublished',published);
  }else if(!previous||previous.baseVersion!==baseVersion){
    await putMeta('activePublished',published);
  }else published=previous;
  const key=`choice:${published.baseVersion}:${published.revision}`;
  let choice=await readMeta(key);
  if(local.length&&choice==null){
    choice=confirm('Данные приложения обновлены. Обнаружены ваши сохранённые изменения. Применить их к новой версии?');
    await putMeta(key,choice);
  }
  let operations=published.operations||[];
  const base=sourceItems(map,speeds,extras);
  map.objects.forEach((object,index)=>{object._editId=`object:${index}`});
  map.geo?.forEach((point,index)=>{point._editId=`gps:${index}`});
  extras.crossings?.records?.forEach((record,index)=>{record._editId=`crossing:${record.crossing_id||index}`});
  extras.neutral?.records?.forEach((record,index)=>{record._editId=`neutral:${index}`});
  extras.breaks?.routes?.forEach((route,scope)=>{route._editIds=route.kilometers.map((_,index)=>`break:${scope}:${index}`)});
  for(const [id,item] of base)if(item.kind==='speed-group'||item.kind==='brake')item.value._editId=id;
  if(choice!==false){
    const publicById=new Map(operations.map(op=>[op.id,op]));
    for(const op of operations)if(op.action==='add')base.set(op.id,{id:op.id,kind:op.kind,value:op.value,parentId:op.parentId,scope:op.scope});
    const identityValue=value=>JSON.stringify(value,(key,item)=>key==='_editId'||key==='_editIds'?undefined:item);
    for(const op of local){
      const upstream=publicById.get(op.id);
      const current=upstream?.value??base.get(op.id)?.value;
      const conflict=op.action!=='add'&&(!current||!op.original||identityValue(current)!==identityValue(op.original));
      if(conflict){
        const conflictKey=`conflict:${key}:${op.id}`;
        let apply=await readMeta(conflictKey);
        if(apply==null){
          apply=confirm(`Конфликт записи ${op.id}. Общая версия: ${JSON.stringify(current??'запись отсутствует')}. Ваша версия: ${JSON.stringify(op.value)}. Применить вашу версию?`);
          await putMeta(conflictKey,apply);
        }
        if(!apply)continue;
      }
      if(op.action!=='add'&&!base.has(op.id)&&!upstream)continue;
      try{validateOperation(op,base)}catch(error){console.warn('Personal profile edit could not be applied',op.id,error);continue}
      operations=[...operations,op];
    }
  }
  if(!operations.length)return {map,speeds,extras,revision:published.revision,local:false};
  try{return {...overlay(map,speeds,operations,extras),revision:published.revision,local:choice!==false&&local.length>0}}
  catch(error){console.warn('Profile overlay was not applied',error);return {map,speeds,extras,revision:0,local:false}}
}

function updatePrompt(published){
  return new Promise(resolve=>{
    const shade=document.createElement('div');
    shade.style.cssText='position:fixed;inset:0;z-index:9999;background:#0009;display:grid;place-items:center;padding:14px';
    const box=document.createElement('div');
    box.style.cssText='max-width:620px;max-height:85vh;overflow:auto;background:white;color:#18242d;border-radius:12px;padding:18px';
    const title=document.createElement('h2');title.textContent='Обновлены скорости и объекты профиля';box.append(title);
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='Посмотреть изменения';details.append(summary);
    for(const change of published.changes||[]){const item=document.createElement('pre');item.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';item.textContent=change.rollbackTo!=null?`Создана ревизия отката к ${change.rollbackTo}`:`${change.section||'Участок'} · ${change.name||change.id}\n${change.action} · ${change.kind} · путь ${change.track||'—'} · поезд ${change.category||'—'}\nБыло: ${JSON.stringify(change.before)}\nСтало: ${JSON.stringify(change.after)}`;details.append(item)}
    box.append(details);
    for(const [label,result] of [['Применить обновление',true],['Позже',false]]){
      const button=document.createElement('button');button.textContent=label;button.style.cssText='display:block;width:100%;min-height:44px;margin-top:10px';button.onclick=()=>{shade.remove();resolve(result)};box.append(button);
    }
    shade.append(box);document.body.append(shade);
  });
}
