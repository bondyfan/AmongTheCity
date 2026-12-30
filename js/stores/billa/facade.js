// Static scenery in the chunk batch. No canvas or textures on the worker.
import { ShapeUtils, Vector2 } from 'three';
import { K } from '../../landmarkskit.js';
import { Frame } from '../../landmarksframe.js';
import { signBrand, signQuad } from '../signs.js';
import { letters, WIDTH } from './letters.js';
import { SPRAVEDLNOST, POPKOVICE } from './plan.js';

const charcoal=0x30353b, silver=0xb6b9b8, yellow=0xffce0a;
let caps;
function lightbox(F,u,v,bottom,height) {
  const kit=F.k, scale=height/100, depth=Math.min(.23,height*.14);
  caps ??= letters.map(glyph=>{
    const loops=glyph.map(loop=>loop.map(p=>new Vector2(...p)));
    return ShapeUtils.triangulateShape(loops[0],loops.slice(1));
  });
  const point=([x,y],z)=>F.P(u+(x-WIDTH/2)*scale,z,bottom+height-y*scale);
  for(const [i,glyph] of letters.entries()) {
    const ps=glyph.flat();
    kit.set(0xffdf14,K.plaster); kit.gl=.81;
    for(const face of caps[i])kit.tri(...face.map(j=>point(ps[j],v+depth)),F.nx,0,F.nz);
    kit.set(0xc11920,K.metal);
    for(const face of caps[i])kit.tri(...face.map(j=>point(ps[j],v)),-F.nx,0,-F.nz);
    for(const loop of glyph)for(let j=0;j<loop.length;j++) {
      const a=loop[j],b=loop[(j+1)%loop.length];
      const [x,z]=F.dir(b[1]-a[1],0);
      kit.quad(point(a,v),point(b,v),point(b,v+depth),point(a,v+depth),x,b[0]-a[0],z);
    }
  }
}

function graphic(F,site,ctx,id,u,v,y,w,h) {
  const [x,z]=F.xz(u,v);
  signQuad(ctx?.marks,signBrand(site.chain,id),x,z,F.k.ground+y,w,h,F.nx,F.nz);
}

function carts(F,site,ctx,covered) {
  const b=site.spots.bay;
  if(!b)return;
  const k=F.k, {u0,u1,v0,v1}=b, y=site.floor, s=site.side, span=u1-u0;
  if(!covered) {
    k.set(charcoal,K.metal);
    for(const u of [u0,u1])for(const v of [v0,v1])F.box(u-.036,u+.036,v-.036,v+.036,-.1,y+2.35);
    F.box(u0-.05,u1+.05,v0-.08,v1+.08,y+2.3,y+2.39,null,true,true);
    k.set(yellow,K.plaster);
    for(const u of [u0,u1])F.box(u-.047,u+.047,v1+.04,v1+.08,-.05,y+2.38);
    F.box(u0-.05,u1+.05,v1+.08,v1+.12,y+2.27,y+2.39);
  }
  const mid=(u0+u1)/2, h=covered?.68:2.24;
  k.set(0xd81824,K.plaster);
  F.box(mid-.55,mid+.55,v1,v1+.134,y+h-.145,y+h+.145);
  graphic(F,site,ctx,'band',mid,v1+.15,y+h,1.08,.27);
  // Parallel bays of nested wire baskets. Shared rails instead of per-cart wire.
  const n=Math.floor((span-.84)/.31);
  for(let row=0;row<2;row++) {
    const v=v0+.52+row*.93;
    k.set(0x667277,K.metal);
    for(const h of [.21,.51,.63,.74,.85])F.box(u0+.14,u1-.14,v-.3,v+.3,y+h,y+h+.037);
    for(let i=0;i<n;i++) {
      const u=(s>0?u0+.31:u1-.31)+s*i*.31;
      k.set(silver,K.metal);
      F.box(u-.022,u+.022,v-.32,v+.32,y+.48,y+.95);
      if(i%2===0) {
        F.box(u-.034,u+.034,v+.22,v+.27,y+.12,y+.53);
        k.set(charcoal,K.metal);
        F.box(u-.075,u+.075,v+.18,v+.29,y-.04,y+.135);
      }
      k.set(0xd61221,K.plaster);
      F.box(u-.035,u+.035,v-.34,v+.34,y+.94,y+1.01);
    }
  }
  k.set(silver,K.metal);
  for(const u of [u0+.06,u1-.06])F.box(u-.025,u+.025,v1-.07,v1,-.05,y+.81);
  for(const h of [.38,.78])F.box(u0+.04,u1-.04,v1-.07,v1,y+h,y+h+.048);
}

// Join the inward offsets at re-entrant corners and return the plaster on
// window jambs. Keep every reveal outside the door's clear span.
function reveals(k,site) {
  k.set(0xdbd9d3,K.plaster);k.gl=.38;
  const inner=(p,e)=>[p[0]-.36*e.mx,p[1]-.36*e.mz];
  for(const [i,e] of site.edges.entries()) {
    const next=site.edges[(i+1)%site.edges.length];
    const a=inner(e.b,e), b=inner(next.a,next);
    k.wall(a,b,site.floor,site.hF-.38,-e.mx-next.mx,-e.mz-next.mz);
  }
  for(const seg of site.segs)if(seg.kind==='wall' && seg.role!=='back') {
    const [x,z]=[seg.mx,seg.mz];
    k.wall(seg.a,inner(seg.a,seg),site.floor,site.glassTop,-site.sgn*z,site.sgn*x);
    k.wall(seg.b,inner(seg.b,seg),site.floor,site.glassTop,site.sgn*z,-site.sgn*x);
  }
  k.gl=0;
}

export function billaFacade(k,F,site,ctx) {
  const {uL,uR,hF,side:s,floor:y,door,front}=site;
  const corner=site.key===SPRAVEDLNOST, park=site.key===POPKOVICE;
  const wide=park || (!corner && front.len>=25);
  const a=wide?uL+.1:Math.max(-3.03,uL+.1), b=wide?uR-.1:Math.min(3.03,uR-.1);
  const h=Math.max(site.glassTop+.05,y+3.12), d=wide?2.74:1.55;
  reveals(k,site);
  if(wide) {
    k.set(charcoal,K.plaster);
    F.box(a,b,0,.088,hF-1.42,hF-.08);
    for(let u=a+4;u<b-.1;u+=4)F.box(u-.024,u+.024,.07,.124,hF-1.42,hF-.06);
  }
  // Shallow cantilever at the city corner, continuous canopy at a retail park.
  k.set(charcoal,K.metal);
  F.box(a,b,-.03,d,h,h+.145,null,true,true);
  const spans=Math.max(2,Math.ceil((b-a)/3.3));
  for(let i=0;i<spans;i++) {
    const u=a+(i+.5)*(b-a)/spans;
    F.box(u-.036,u+.036,.05,d-.05,h-.1,h);
    k.set(0xfff4dd,K.plaster);k.gl=.95;
    F.flat(u-.57,u+.57,d-.5,d-.37,h-.105,false);
    k.set(charcoal,K.metal);
  }
  if(!corner) {
    k.set(yellow,K.plaster);k.gl=.18;
    F.box(a,b,d,d+.05,h+.008,h+.15);
  }
  const capH=Math.min(corner?1.49:1.68,(b-a-.3)*100/WIDTH,hF-h-.12);
  const half=capH*WIDTH/200;
  const u=wide?Math.max(a+half+.1,Math.min(b-half-.1,s*2.7)): (a+b)/2;
  const bottom=wide?hF-capH+.14:h+.155, v=wide?.23:d-.22;
  k.set(charcoal,K.metal);
  for(const y0 of [.16,.72]) F.box(u-half+.21,u+half-.21,v-.14,v,bottom+capH*y0,bottom+capH*y0+.043);
  lightbox(F,u,v,bottom,capH);

  // The other face of the corner in Na Spravedlnosti runs along the pavement.
  if(corner && front.i!==10) {
    const e=site.edges.find(e=>e.i===10 && e.len>12);
    if(e)lightbox(new Frame(k,(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2,e.mx,e.mz),0,.085,4.02,1.52);
  }
  const hw=door.w/2;
  k.set(corner?0x788087:yellow,K.plaster);k.gl=corner?0:.18;
  for(const j of [-1,1]) {
    const x=j*(hw+.087);
    F.box(x-.078,x+.078,.02,.205,y-.06,y+2.74);
  }
  F.box(-hw-.165,hw+.165,.02,.205,y+2.57,y+2.76);
  k.set(charcoal,K.metal);
  F.box(-.17,.17,.205,.29,y+2.58,y+2.665);
  if(!corner)graphic(F,site,ctx,'welcome',0,.086,y+2.89,Math.min(2.4,door.w),.25);
  const hu=site.spots.hours.u;
  F.box(hu-.31,hu+.31,.18,.24,y+1.09,y+1.91);
  graphic(F,site,ctx,'hours',hu,.26,y+1.5,.57,.76);
  if(!site.spots.bay) {
    F.box(hu-.31,hu+.31,.18,.24,y+1.92,y+2.09);
    graphic(F,site,ctx,'band',hu,.26,y+2,.604,.151);
  }
  carts(F,site,ctx,wide);
  const wall=site.segs.find(e=>e.kind==='wall' && e.edge===front.i && e.len>5.6);
  if(wall) {
    const from=Math.min(...[wall.a,wall.b].map(p=>F.local(...p)[0]*s));
    const x=s*(from+Math.min(wall.len*.5,corner?5.25:3.58));
    const yc=corner?Math.min(hF-1.58,y+3.68):y+1.8;
    k.set(charcoal,K.metal);F.box(x-2.55,x+2.55,.02,.14,yc-1.21,yc+1.21);
    graphic(F,site,ctx,'offer',x,.173,yc,5.02,2.34);
    for(const du of [-1.23,1.23]) {
      F.box(x+du-.03,x+du+.03,0,.56,yc+1.27,yc+1.315);
      F.box(x+du-.19,x+du+.19,.46,.66,yc+1.19,yc+1.34);
      k.set(0xfff4d0,K.plaster);k.gl=.92;
      F.flat(x+du-.16,x+du+.16,.48,.64,yc+1.18,false);
      k.set(charcoal,K.metal);
    }
  }
  k.gl=0;
}
