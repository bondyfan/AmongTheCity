// Static HG accessory data. Recreate only when the fitted bodies change.
// Run with atc-heavy and supply an empty output directory.
import fs from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { join } from 'node:path';
import { tailor } from './shorts-pattern.mjs';
import { readActivewear, fitSurface } from '../../js/webgpu/activewear.js';

const root=new URL('../../public/assets/people/',import.meta.url);
const read=file=>fs.readFile(new URL(file,root));
register(new URL('../../tests/three-alias.mjs',import.meta.url));
const {Texture}=await import('three');
const {loadHG}=await import('../../js/characters/hg.js');
const {clearPeople}=await import('../../js/characters/avatars.js');
const {streetClothes}=await import('../../js/characters/street-clothes.js');
const {avatars}=JSON.parse(await read('hg/manifest.json'));
const dest=process.argv[2];
if(!process.env.ATC_HEAVY_SLOT || !dest)throw Error('Expected atc-heavy and destination');
globalThis.fetch=async f=>new Response(await read(f));

function pack(key,shell) {
  const {out,tri}=shell;
  const n=out.length, positions=new Int16Array(3*n), info=new Int8Array(4*n);
  const skin=new Uint8Array(8*n), rise=new Uint16Array(n);
  if(n>20000||tri.length>90000||tri.some(i=>i<0||i>=n))throw Error('Oversize shell');
  for(const [i,row] of out.entries()){
    for(let k=0;k<3;k++){
      positions[3*i+k]=Math.round(row[k]*16000);
      info[4*i+k]=Math.round(row[3+k]*127);
    }
    info[4*i+3]=row[6];
    rise[i]=Math.round(row[7]*65535);
    skin.set(row.slice(8),8*i);
  }
  const header=Uint32Array.of(key,n,tri.length);
  return Buffer.concat([header,positions,info,rise,skin,new Uint16Array(tri)].map(a=>Buffer.from(a.buffer)));
}

for(const meta of avatars.filter(m=>['hg_kamila','hg_adela','hg_julie','hg_natalie'].includes(m.id))){
  if(meta.sex!=='f'||meta.kind!=='adult'||!(meta.ageYears>=18))throw Error('Wrong avatar');
  const av=await loadHG('',meta,new Texture(),false);
  av.hiUsers=1;
  av.selectDetail(1,av.geometry);
  await av.detailWait;await av.streetWait;
  const body=gunzipSync(await read(av.activewearUrl));
  const parts=readActivewear(body.buffer.slice(body.byteOffset,body.byteOffset+body.byteLength));
  const kit=Array.from({length:96},(_,seed)=>streetClothes(av,{street:true,seed})?.activewear).find(k=>k?.rows[9]===8);
  const chunks=[Buffer.from('HGS2')];
  for(const [level,base] of [av.nearGeometry,av.streetGeometry].entries()){
    const part=parts[level],g=fitSurface(base,part,kit);
    const shell=tailor(g,g.index.array,Array.from(kit.rows),level===0);
    console.log(meta.id,level,part.n,JSON.stringify(shell.report));
    chunks.push(pack(part.key,shell));
    g.dispose();
  }
  await fs.writeFile(join(dest,meta.id+'.shorts.bin'),gzipSync(Buffer.concat(chunks),{level:9}),{flag:'wx'});
  av.disposeStreet?.();av.disposeDetail?.();clearPeople();
}
