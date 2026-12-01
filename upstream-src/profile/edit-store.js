const DB='skorostya-profile-edits';
export function openEdits(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      db.createObjectStore('operations',{keyPath:'id'});
      db.createObjectStore('meta');
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function transact(store,mode,run){
  return openEdits().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(store,mode),request=run(tx.objectStore(store));
    let result;
    request.onsuccess=()=>{result=request.result};
    tx.oncomplete=()=>{db.close();resolve(result)};
    tx.onerror=()=>{db.close();reject(tx.error)};
    tx.onabort=()=>{db.close();reject(tx.error)};
  }));
}
export const readEdits=()=>transact('operations','readonly',store=>store.getAll());
export const putEdit=operation=>transact('operations','readwrite',store=>store.put(operation));
export const removeEdit=id=>transact('operations','readwrite',store=>store.delete(id));
export const clearEdits=()=>transact('operations','readwrite',store=>store.clear());
export function replaceEdits(operations){
  return openEdits().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction('operations','readwrite'),store=tx.objectStore('operations');
    store.clear();for(const operation of operations)store.put(operation);
    tx.oncomplete=()=>{db.close();resolve()};
    tx.onerror=()=>{db.close();reject(tx.error)};
    tx.onabort=()=>{db.close();reject(tx.error)};
  }));
}
export const readMeta=key=>transact('meta','readonly',store=>store.get(key));
export const putMeta=(key,value)=>transact('meta','readwrite',store=>store.put(value,key));
