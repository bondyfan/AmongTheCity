import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

// Persist what the game itself commits. In particular there is no position
// snapshot on quit. The career module decides when a checkpoint is earned.
export function persistentStorage(w,dir) {
  const file=join(dir,'profile.json');
  const storage=w.localStorage;
  if(existsSync(file)){
    const pairs=JSON.parse(readFileSync(file,'utf8'));
    if(!Array.isArray(pairs)||pairs.some(p=>!Array.isArray(p)||p.length!==2||p.some(x=>typeof x!=='string')))
      throw Error('Neplatný profil hry. Původní soubor zůstává na disku.');
    for(const [key,value] of pairs) storage.setItem(key,value);
  }
  const proto=w.Storage.prototype;
  const entries=()=>Array.from({length:storage.length},(_,i)=>[storage.key(i),storage.getItem(storage.key(i))]);
  const {setItem,clear}=proto;
  for(const name of ['setItem','removeItem','clear']){
    const fn=proto[name];
    proto[name]=function(...args){
      if(this!==storage)return fn.apply(this,args);
      const old=entries();
      fn.apply(this,args);
      try{
        const data=JSON.stringify(entries());
        if(data===JSON.stringify(old))return;
        const tmp=file+'.'+process.pid+'.tmp';
        writeFileSync(tmp,data,{mode:0o600,flush:true});
        renameSync(tmp,file);
      }catch(error){
        clear.call(this);
        for(const [k,v] of old)setItem.call(this,k,v);
        console.error('Uložení se nezdařilo',error.message);
        throw error;
      }
    };
  }
  if(!storage.getItem('atc-settings')) storage.setItem('atc-settings',JSON.stringify({
    preset:'high',graphicsApi:'webgpu',resScale:1,showFps:true,volume:.45,mouseLook:false,v:2}));
}
