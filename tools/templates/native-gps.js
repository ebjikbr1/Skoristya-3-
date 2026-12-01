(()=>{
 let last=null,seq=0;const watches=new Map();
 const valid=p=>p&&Number.isFinite(p.coords?.latitude)&&Number.isFinite(p.coords?.longitude)&&Number.isFinite(p.coords?.accuracy)&&Date.now()-p.timestamp<15000&&p.timestamp<=Date.now()+1000;
 const dispatch=(w,p)=>{try{w.success(p)}catch(e){console.error(e)}};
 window.__miniFix=p=>{if(!valid(p))return;last=p;for(const [id,w] of [...watches]){dispatch(w,p);if(w.once)watches.delete(id)}};
 window.__miniError=code=>{if(!last&&code===2)return;last=null;for(const w of watches.values())try{w.error?.({code,message:'Нет актуальных координат GPS'})}catch(e){console.error(e)}};
 const add=(success,error,once)=>{const id=++seq;const w={success,error,once};watches.set(id,w);if(valid(last))setTimeout(()=>{if(watches.has(id)&&valid(last)){dispatch(w,last);if(once)watches.delete(id)}},0);return id};
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{watchPosition:(s,e)=>add(s,e,false),getCurrentPosition:(s,e)=>add(s,e,true),clearWatch:id=>watches.delete(id)}});
})();