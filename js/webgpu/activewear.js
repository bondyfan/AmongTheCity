import { BufferAttribute, BufferGeometry } from '../../libs/three.module.js';
import { crowdKey } from './walker-lod.js';

// HGA2 carries only the new sports surface. Reuse head, hair and shoe
// vertices from the live HG geometry, including the near expression rig.
export function readActivewear(data) {
  const view = new DataView(data);
  if (view.getUint32(0)!==0x48474132) throw Error('Expected HGA2');
  let at=4;
  const word = () => { at+=4; return view.getUint32(at-4,true); };
  const take = (Type,n) => {
    const result = new Type(data,at,n);
    at += result.byteLength;
    return result;
  };
  const levels = [];
  for (let level=0;level<3;level++) {
    const key=word(), old=word(), extra=word(), size=word(), far=word(), prefix=word();
    const n=old+extra;
    if (!old || !extra || n>65535 || !size || size%3 || size>300000 ||
        !prefix || prefix>=size || prefix%3 || far%3 || far>=size || !!far!==(level===2))
      throw Error('Invalid HGA2 size');
    const keep=take(Uint16Array,old).slice();
    for (let i=1;i<old;i++) {
      keep[i]+=keep[i-1];
      if (keep[i]<=keep[i-1]) throw Error('Invalid HGA2 vertex order');
    }
    const position=take(Int16Array,3*extra), uv=take(Uint16Array,2*extra);
    const normal=take(Int8Array,3*extra), shade=take(Uint8Array,extra);
    const skinIndex=take(Uint8Array,4*extra), skinWeight=take(Uint8Array,4*extra);
    const index=take(Uint16Array,size-prefix), distant=take(Uint16Array,far);
    if (index.some(i=>i<old || i>=n) || distant.some(i=>i>=n) || skinIndex.some(i=>i>=53))
      throw Error('Invalid HGA2 index');
    for (let i=0;i<skinWeight.length;i+=4)
      if (skinWeight[i]+skinWeight[i+1]+skinWeight[i+2]+skinWeight[i+3]!==255)
        throw Error('Invalid HGA2 weight');
    levels.push({key,keep,n,position,uv,normal,shade,skinIndex,skinWeight,prefix,index,distant});
  }
  if (at!==data.byteLength) throw Error('Trailing HGA2 data');
  return levels;
}

// The original head has baked occlusion from a high collar. Fade it out
// at the join and keep the live weights for the neck, eyes and mouth.
function fitHead(a, count, kit) {
  const y0=kit.rows[1], p=a.position.array, c=a.color.array;
  for (let i=0,k=0;i<count;i++,k+=3) {
    const y=p[k+1]-y0;
    if (y<0) continue;
    if (a.feature.array[i]===1) {
      if (y<.091) {
        const fade=Math.min(1,(.091-y)/.05);
        const light=Math.max(0,218-c[k])*fade;
        for (let channel=k;channel<k+3;channel++) c[channel]=Math.min(255,c[channel]+light);
      }
    }
  }
}

export function fitSurface(base, part, kit) {
  const {keep,n,prefix,index,distant}=part;
  const count=base.attributes.position.count;
  const srcIndex=base.index.array;
  if (part.key!==crowdKey(srcIndex,count) || keep[keep.length-1]>=count) return base;
  // The head can contain over 50k triangles. Rebuild its index from the
  // original instead of transferring it again with every outfit.
  const remap=new Int32Array(count).fill(-1);
  for (let i=0;i<keep.length;i++) remap[keep[i]]=i;
  const merged=new Uint16Array(prefix+index.length);
  let end=0;
  for (let i=0;i<srcIndex.length;i+=3) {
    const a=remap[srcIndex[i]], b=remap[srcIndex[i+1]], c=remap[srcIndex[i+2]];
    if (a<0 || b<0 || c<0) continue;
    merged[end++]=a; merged[end++]=b; merged[end++]=c;
  }
  if (end!==prefix) return base;
  merged.set(index,prefix);
  const g=new BufferGeometry();
  for (const [name,attr] of Object.entries(base.attributes)) {
    const size=attr.itemSize, src=attr.array, out=new src.constructor(n*size);
    let k=0;
    for (const i of keep) for (let j=0;j<size;j++) out[k++]=src[i*size+j];
    if (name==='position') for (const p of part.position) out[k++]=p/16000;
    else if (name==='feature') out.fill(-5,k);
    else if (name==='color') {
      for (const value of part.shade) { out[k++]=value; out[k++]=value; out[k++]=value; }
    } else if (part[name]) out.set(part[name],k);
    g.setAttribute(name,new BufferAttribute(out,size,attr.normalized));
  }
  if (kit) fitHead(g.attributes,keep.length,kit);
  g.setIndex(new BufferAttribute(merged,1));
  g.userData.activewear=true;
  if (distant.length) g.userData.crowdIndex={index:distant,count:n};
  base.addEventListener('dispose',function release() {
    base.removeEventListener('dispose',release);
    fitted.delete(base);
    g.dispose();
  });
  return g;
}

const banks=new Map(), fitted=new WeakMap();
async function load(url) {
  const res=await fetch(url,{signal:AbortSignal.timeout?.(15000)});
  if (!res.ok) throw Error('HTTP '+res.status);
  const stream=res.body.pipeThrough(new DecompressionStream('gzip'));
  banks.set(url,readActivewear(await new Response(stream).arrayBuffer()));
}

export function fittedGeometry(base,level,kit) {
  const {url}=kit;
  if (!url) return base;
  if (fitted.has(base)) return fitted.get(base);
  if (!banks.has(url)) {
    banks.set(url,null);
    load(url).catch(err=>console.warn('[people] keeping original clothes:',err.message));
  }
  const part=banks.get(url)?.[level];
  if (!part) return base;
  const result=fitSurface(base,part,kit);
  fitted.set(base,result);
  return result;
}
