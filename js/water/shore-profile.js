import * as T from 'three';
import { distPointToSegment } from '../geo.js';
import { ease, jitter } from './brook.js';

// Anchor the eroded margin in world space, including across ring seams.
function relief(x,z,seed) {
  const i=Math.floor(x),j=Math.floor(z),u=ease(x-i),v=ease(z-j);
  const a=jitter(i,j,seed)*(1-u)+jitter(i+1,j,seed)*u;
  const b=jitter(i,j+1,seed)*(1-u)+jitter(i+1,j+1,seed)*u;
  return a+(b-a)*v;
}

function corner(ring,i,sign) {
  const n=ring.length,[x,z]=ring[i];
  let dx=0,dz=0;
  // Some source rings repeat the first point.
  for (const step of [-1,1]) {
    for (let k=1;k<n;k++) {
      const [a,b]=ring[(i+k*step+n)%n];
      const len=Math.hypot(a-x,b-z);
      if (len<.001) continue;
      dx+=(a-x)*step/len; dz+=(b-z)*step/len;
      break;
    }
  }
  const scale=sign/Math.max(.01,Math.hypot(dx,dz));
  return [-dz*scale,dx*scale];
}

// A narrow strip straddling the old wall. Both edges terminate below the
// existing surfaces. Keep the polygon used by boats and navigation intact.
const bin=(i,j)=>i*1048576+j;
const rowIndices=7*6;
export class ShoreProfile {
  constructor(winter,blocked,ground) {
    this.winter=winter;
    this.blocked=blocked;
    this.ground=ground;
    this.positions=[];
    this.colors=[];
    this.uv=[];
    this.indices=[];
    this.cells=new Map();
    this.margin=[];
  }

  *segment(ring,i,sign,cx,cz,terrain,water,obstructed) {
    const j=(i+1)%ring.length,[ax,az]=ring[i],[bx,bz]=ring[j];
    if (distPointToSegment(cx,cz,ax,az,bx,bz)>54) return;
    const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz),steps=Math.ceil(len/.225);
    if (!steps) return;
    const [ux,uz]=corner(ring,i,sign),[vx,vz]=corner(ring,j,sign);
    const nx=-dz*sign/len,nz=dx*sign/len,blend=Math.min(1.65,len*.5);
    let previous;
    const middle=((cx-ax)*dx+(cz-az)*dz)/len;
    const first=Math.max(0,Math.floor((middle-54)*steps/len));
    const last=Math.min(steps,Math.ceil((middle+54)*steps/len));
    for (let k=first;k<=last;k++) {
      if (k%8===0) yield;
      if (this.positions.length>=3*20000) return;
      const t=k/steps,x=ax+dx*t,z=az+dz*t,dist=Math.hypot(x-cx,z-cz);
      if (dist>54 || !terrain.ready(x,z)) { previous=null; continue; }
      // Smooth the offsets around a bend without changing the surveyed lip.
      const a=1-ease(t*len/blend),b=1-ease((1-t)*len/blend);
      const ox=nx*(1-a-b)+ux*a+vx*b,oz=nz*(1-a-b)+uz*a+vz*b;
      const level=water(x+.32*ox,z+.32*oz);
      if (level==null || water(x-.24*ox,z-.24*oz)!=null || obstructed(x,z)) {previous=null;continue;}
      const lip=terrain.heightAt(x,z)-level;
      if (lip<-.14 || lip>1.45) { previous=null;continue; }
      const dune=relief(x*.31,z*.31,2),grit=relief(x*3.6,z*3.6,1);
      const turf=ease((relief(x*1.12,z*1.12,12)-.19)*1.69);
      const fade=1-ease((dist-44)/10);
      // Scour between root mats cuts shallow bays into the lower slope.
      // Keep the walkable tread continuous even at the narrowest notch.
      let toe=(.36+1.02*dune+.41*turf+.31*grit+.54*Math.max(0,lip-.38))*fade;
      if (water(x+ox*toe,z+oz*toe)==null) toe*=.32;
      const dry=(.94+.56*relief(x*.54,z*.54,7))*fade;
      // The clear area for walking to a mooring can still carry soil.
      // Shorten that cross section before the keel, keeping the lip intact.
      const inBerth=d=>this.blocked({x:x+ox*d,z:z+oz*d},-.52);
      if (inBerth(0) || inBerth(-dry*.75)) { previous=null; continue; }
      if (inBerth(toe)) {
        let safe=0,limit=toe;
        for (let n=0;n<6;n++) {
          const d=(safe+limit)*.5;
          if (inBerth(d)) limit=d;
          else safe=d;
        }
        toe=safe;
        if (toe<.08) { previous=null;continue; }
      }
      if (this.ground) {
        // The worker has already drawn the bank. Sample its actual profile
        // for the roots and sedges without submitting overlapping soil.
        if (dist>=43 || this.blocked({x,z},.42)) continue;
        const row=this.positions.length/3;
        this.positions.push(x,0,z,x,0,z,x,0,z);
        for(let r=0;r<=4;r++) {
          const d=Math.max(.012,toe*r/4),px=x+ox*d,pz=z+oz*d;
          const y=this.ground.heightAt(px,pz);
          if(!Number.isFinite(y)) break;
          this.positions.push(px,y,pz);
        }
        if(this.positions.length!==3*(row+8)) {this.positions.length=3*row;continue;}
        const rank=dist+Math.max(0,dist-11)*2.7*jitter(Math.round(x*64),Math.round(z*64),91)**2;
        this.margin.push({row,x,z,ox,oz,toe,level,turf,dist,rank,water});
        continue;
      }
      const top=Math.max(.083,lip+.063+.041*grit+.05*turf);
      const curve=1.02+.72*turf+.21*grit;
      const row=this.positions.length/3;
      let xmin=Infinity,xmax=-Infinity,zmin=Infinity,zmax=-Infinity;
      for (let r=0;r<8;r++) {
        const f=(r-3)/4,d=f<0?dry*f:toe*f;
        const px=x+d*ox,pz=z+d*oz;
        xmin=Math.min(xmin,px);xmax=Math.max(xmax,px);
        zmin=Math.min(zmin,pz);zmax=Math.max(zmax,pz);
        const grain=relief(px*5,pz*5,31),moss=relief(px*1.1,pz*1.1,52);
        let y;
        if (r<3) {
          const ground=terrain.heightAt(px,pz);
          y=ground+[-.092,.036,.076][r]+.045*(grain-.5);
        } else {
          y=level+top*(1-Math.pow(f,curve))-.097*f+.064*f*(grain-.5);
          if (r>3) y=Math.min(y,this.positions[this.positions.length-2]-.008);
        }
        const wet=1-ease((y-level)/.22);
        const green=ease((moss+.56*grain+.39*turf-.74)*3.2)*ease((1.03-f)*1.78);
        const brightness=(.51+grain*.81+grit*.29)*(1-.72*wet);
        const frost=this.winter?ease((y-level-.05)/.25)*(.55+.35*grain):0;
        this.positions.push(px,y,pz);
        this.uv.push(px*.63,pz*.63);
        this.colors.push((.177-.039*green)*brightness+.48*frost,(.103+.089*green)*brightness+.53*frost,
          (.051-.025*green)*brightness+.59*frost);
        if (previous && r) {
          const l=previous.row+r-1,m=row+r-1;
          if (sign>0) this.indices.push(l,l+1,m,m,l+1,m+1);
          else this.indices.push(l,m,l+1,m,m+1,l+1);
        }
      }
      if (previous) {
        // Keep only connected cross sections. Roots use these actual vertices,
        // including the smoothed bend, instead of a second outline of the lake.
        if (dist<43 && toe>.32 && !this.blocked({x,z},.42)) {
          const rank=dist+Math.max(0,dist-11)*2.7*jitter(Math.round(x*64),Math.round(z*64),91)**2;
          this.margin.push({row,x,z,ox,oz,toe,level,turf,dist,rank,water});
        }
        for (let u=Math.floor(Math.min(previous.xmin,xmin));u<=Math.max(previous.xmax,xmax);u++)
          for (let v=Math.floor(Math.min(previous.zmin,zmin));v<=Math.max(previous.zmax,zmax);v++) {
            const key=bin(u,v);
            if (!this.cells.has(key)) this.cells.set(key,[]);
            this.cells.get(key).push(this.indices.length-rowIndices);
          }
      }
      previous={row,xmin,xmax,zmin,zmax};
    }
  }

  // Barycentric contact on the same triangles that are rendered. Skip
  // the buried landward edge so it cannot pull feet under the terrain.
  heightAt(x,z) {
    if(this.ground) return this.ground.heightAt(x,z);
    const cell=this.cells.get(bin(Math.floor(x),Math.floor(z)));
    if (!cell) return -Infinity;
    let best=-Infinity;
    const p=this.positions,ix=this.indices;
    for (const row of cell) for (let i=row+6;i<row+rowIndices;i+=3) {
      const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2];
      const ax=x-p[a],az=z-p[a+2],dx=p[b]-p[a],dz=p[b+2]-p[a+2];
      const ex=p[c]-p[a],ez=p[c+2]-p[a+2],det=dx*ez-dz*ex;
      if (Math.abs(det)<1e-8) continue;
      const s=(ax*ez-az*ex)/det,t=(az*dx-ax*dz)/det;
      if (s>=-1e-6 && t>=-1e-6 && s+t<=1.000001) {
        const y=p[a+1]+s*(p[b+1]-p[a+1])+t*(p[c+1]-p[a+1]);
        best=Math.max(best,y);
      }
    }
    return best;
  }

  dryAt(x,z,level) {
    return this.heightAt(x,z)>=level-.065;
  }

  geometry() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    this.positions=g.attributes.position.array;
    this.indices=g.index.array;
    this.colors=this.uv=null;
    this.blocked=null;
    this.margin=null;
    return g;
  }
}

// A tile of fine grit, broken up by the much larger vertex colour patches.
export function* bankMaterial() {
  const size=256,data=new Uint8Array(size*size*4);
  for (let z=0;z<size;z++) {
    if (z%16===0) yield;
    for (let x=0;x<size;x++) {
      const i=(z*size+x)*4;
      const dust=jitter(x,z,35), clod=relief(x*.23,z*.23,5);
      const chip=dust>.96 && clod>.56;
      const v=72+92*dust+83*clod;
      data[i]=chip?242:v; data[i+1]=chip?217:v; data[i+2]=chip?179:v;
      data[i+3]=255;
    }
  }
  const map=new T.DataTexture(data,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return new T.MeshLambertMaterial({vertexColors:true,map,side:T.DoubleSide});
}
