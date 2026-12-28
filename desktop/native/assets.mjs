import {readFileSync,existsSync} from 'node:fs';
import {open,readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const root=new URL('../../',import.meta.url);
const index=new URL('city.json',root);
const entries=existsSync(index)?JSON.parse(readFileSync(index,'utf8')):null;
const fetchAsset=globalThis.fetch;
const digest=b=>createHash('sha256').update(b).digest('hex');
let pack;
const pending=new Map();
async function load(path,signal){
  if(!entries)return readFile(new URL('public'+path,root));
  const entry=entries[path];
  if(!entry)throw Object.assign(Error('Missing data'),{code:'ENOENT'});
  const [offset,length,hash]=entry;
  if(offset>=0){
    const file=await (pack??=open(new URL('city.pack',root),'r'));
    const bytes=Buffer.alloc(length);
    let at=0;
    while(at<length){
      const read=await file.read(bytes,at,length-at,offset+at);
      if(!read.bytesRead)throw Error('Poškozená instalace. Spusť znovu instalační program.');
      at+=read.bytesRead;
    }
    return bytes;
  }
  // Outlying tiles use the same public host as the web game. Bind cached
  // content to the release, never to a user-provided path.
  const dir=join(process.env.ATC_OUTPUT,'map'),file=join(dir,hash);
  try{
    const cached=await readFile(file);
    if(cached.length===length&&digest(cached)===hash)return cached;
  }catch{}
  const res=await fetchAsset('https://amongthecity.pages.dev'+path,{redirect:'error',
    signal:AbortSignal.any([AbortSignal.timeout(25000),...(signal?[signal]:[])])});
  if(!res.ok)throw Error('Mapa '+res.status);
  const bytes=Buffer.from(await res.arrayBuffer());
  if(bytes.length!==length||digest(bytes)!==hash)throw Error('Verze mapy se změnila. Aktualizuj hru.');
  try{
    await mkdir(dir,{recursive:true});
    const tmp=file+'.'+process.pid+'.tmp';
    await writeFile(tmp,bytes);
    await rename(tmp,file);
  }catch(e){console.warn('Uložení mapy',e.code);}
  return bytes;
}
export function assetBytes(path,signal){
  if(!entries||entries[path]?.[0]!==-1||signal)return load(path,signal);
  if(!pending.has(path))pending.set(path,load(path).finally(()=>pending.delete(path)));
  return pending.get(path);
}
