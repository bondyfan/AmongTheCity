// Subtract a convex volume from the original triangles. Preserve the outside
// pieces at every plane, carrying barycentric weights for all vertex attributes.
// The same planes answer ray and collision queries. Coordinates are in metres.
import { BufferAttribute } from 'three';

export const insideCut=(planes,p,pad=0)=>planes.every(([a,b,c,h])=>a*p.x+b*p.y+c*p.z<=h-pad);
export function breach({x,y,z,r}) {
  const planes=[];
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
    const len=Math.hypot(i,j,k);
    if(!len)continue;
    const a=i/len,b=j/len,c=k/len;
    planes.push([a,b,c,a*x+b*y+c*z+r*.9]);
  }
  return planes;
}

export function aperture({x,y,z,yaw,hx,hy}) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return [[c,0,-s,c*x-s*z+hx],[-c,0,s,-c*x+s*z+hx],[0,1,0,y+hy],[0,-1,0,-y+hy]];
}

const distance=([a,b,c,h],p)=>a*p[0]+b*p[1]+c*p[2]-h;

function subtract(polygon,planes,result) {
  let poly=polygon;
  for(const plane of planes) {
    const next=[],out=[];
    let a=poly.at(-1),da=distance(plane,a);
    for(const b of poly){
      const db=distance(plane,b);
      if((da>0)!==(db>0)){
        const t=da/(da-db);
        const mid=a.map((v,i)=>v+(b[i]-v)*t);
        out.push(mid);
        next.push(mid);
      }
      (db>0?out:next).push(b);
      a=b;da=db;
    }
    if(out.length>=3)result.push(out);
    if(next.length<3)return;
    poly=next;
  }
}

// Only changed triangles need extra vertices. Leave the offsets of the other
// buildings in this non-indexed draw intact, including after overlapping hits.
export function clipTriangle(a,b,c,cuts) {
  if(cuts.some(p=>insideCut(p,a)&&insideCut(p,b)&&insideCut(p,c)))return [];
  let polys=[[[a.x,a.y,a.z,1,0,0],[b.x,b.y,b.z,0,1,0],[c.x,c.y,c.z,0,0,1]]];
  for(const planes of cuts) {
    const next=[];
    for(const poly of polys) {
      if(planes.some(plane=>poly.every(p=>distance(plane,p)>0)))next.push(poly);
      else subtract(poly,planes,next);
    }
    polys=next;
    if(!polys.length)break;
  }
  const weights=[];
  for(const poly of polys)for(let i=2;i<poly.length;i++)weights.push(poly[0],poly[i-1],poly[i]);
  return weights;
}

export function replaceTriangles(geometry,source,changes) {
  let extra=0;
  for(const weights of changes.values())extra+=Math.max(0,weights.length-3);
  for(const [name,attr] of Object.entries(source)){
    if(!changes.size) {geometry.setAttribute(name,attr);continue;}
    const {array,itemSize:n,normalized}=attr;
    const out=new array.constructor(array.length+extra*n);
    out.set(array);
    let at=array.length;
    for(const [i,weights] of changes){
      const p=i*n;
      if(!weights.length) {
        if(name==='position')for(const q of [p+n,p+n*2])out.copyWithin(q,p,p+n);
        continue;
      }
      for(let j=0;j<weights.length;j++){
        const w=weights[j];
        const dst=j<3?p+j*n:at;
        for(let k=0;k<n;k++)out[dst+k]=w[3]*array[p+k]+w[4]*array[p+n+k]+w[5]*array[p+2*n+k];
        if(j>=3)at+=n;
      }
    }
    geometry.setAttribute(name,new BufferAttribute(out,n,normalized));
  }
}
