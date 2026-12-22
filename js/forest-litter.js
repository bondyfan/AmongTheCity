import * as T from 'three';
import { CHUNK } from './config.js';

// One tile of fallen leaves. Rasterise in deposition order, including the
// crease, shadow on the layer underneath and occasional fallen twigs.
// RG store brightness and pigment, BA store the local slope for lighting.
export function litterTile(n=512) {
  const data=new Uint8Array(4*n*n), h=new Float32Array(n*n);
  let seed=147319;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<h.length;i++) {
    data[i*4]=29+72*rand();
    data[i*4+1]=24+65*rand();
    h[i]=.6*rand();
  }
  for(let i=0;i<1480;i++) {
    const x=n*rand(), y=n*rand(), a=rand()*6.283, c=Math.cos(a), s=Math.sin(a);
    const twig=i%43===0, r=twig?18+30*rand():4+9*rand(), w=twig?1.1:r*(.29+.34*rand());
    const light=twig?36+54*rand():56+174*rand()**1.8;
    const hue=twig?36:rand()*220+33, bend=rand()-.5;
    const reach=Math.ceil(r+3);
    for(let b=-reach;b<=reach;b++) for(let j=-reach;j<=reach;j++) {
      const u=(j*c+b*s)/r;
      if(Math.abs(u)>1) continue;
      const v=(b*c-j*s)/w+bend*(1-u*u);
      const width=twig?1:(1-u*u)*(.91+.14*Math.sin(16*u+i));
      const d=Math.abs(v)-width;
      if(d>.32) continue;
      const ix=((Math.floor(y+b)+n)%n)*n+(Math.floor(x+j)+n)%n;
      const o=4*ix;
      if(d>0) {data[o]*=.57+d;continue;}
      const ridge=1-Math.abs(v);
      const fold=twig?.7+.5*ridge:1+.25*v+(Math.abs(v)<.075?.26:0);
      data[o]=Math.min(255,light*fold*(.8+.4*rand()));
      data[o+1]=hue;
      h[ix]=.83+.32*rand()+.57*ridge+.19*u;
    }
  }
  const slope=d=>Math.round(128+Math.max(-125,Math.min(125,d*89)));
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const i=y*n+x;
    data[4*i+2]=slope(h[y*n+(x+n-1)%n]-h[y*n+(x+1)%n]);
    data[4*i+3]=slope(h[(i+h.length-n)%h.length]-h[(i+n)%h.length]);
  }
  const t=new T.DataTexture(data,n,n);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=T.LinearFilter;
  t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;
  t.anisotropy=4;
  t.needsUpdate=true;
  return t;
}

export const woodlandUniforms={
  uLitter:{value:null},
  uWoodMask:{value:null},
  uWoodCentre:{value:new T.Vector3()},
};

// Each loaded cell owns one byte per square metre. Copy just the nine
// closest cells on a boundary crossing or after a streamed replacement.
// Both photographic and synthetic terrain use the same metre grid.
const span=3*CHUNK;
export class WoodlandMap {
  constructor() {
    this.tiles=[];
    this.cx=this.cz=Infinity;
  }
  update(cells,x,z) {
    const cx=Math.floor(x/CHUNK), cz=Math.floor(z/CHUNK);
    let dirty=cx!==this.cx||cz!==this.cz, live=false;
    for(let i=0;i<9;i++) {
      const tile=cells.get((cx+i%3-1)+','+(cz+Math.floor(i/3)-1))?.wood;
      if(tile)live=true;
      if(tile!==this.tiles[i]){this.tiles[i]=tile;dirty=true;}
    }
    if(!dirty)return;
    this.cx=cx; this.cz=cz;
    const {uWoodMask,uWoodCentre,uLitter}=woodlandUniforms;
    if(!live){uWoodCentre.value.z=0;return;}
    uLitter.value??=litterTile();
    if(!this.map) {
      this.map=new T.DataTexture(new Uint8Array(span*span),span,span,T.RedFormat);
      this.map.magFilter=this.map.minFilter=T.LinearFilter;
    }
    const data=this.map.image.data;
    data.fill(0);
    for(let i=0;i<9;i++) {
      const tile=this.tiles[i];
      if(!tile) continue;
      const offset=CHUNK*(i%3+Math.floor(i/3)*span);
      for(let j=0;j<CHUNK;j++)data.set(tile.subarray(j*CHUNK,(j+1)*CHUNK),offset+j*span);
    }
    this.map.needsUpdate=true;
    uWoodMask.value=this.map;
    uWoodCentre.value.set((cx+.5)*CHUNK,(cz+.5)*CHUNK,1/span);
  }
  dispose() {
    this.map?.dispose();
    if(woodlandUniforms.uWoodMask.value===this.map) {
      woodlandUniforms.uWoodCentre.value.z=0;
      woodlandUniforms.uWoodMask.value=null;
      woodlandUniforms.uLitter.value?.dispose();
      woodlandUniforms.uLitter.value=null;
    }
  }
}
