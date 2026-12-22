import * as THREE from 'three';
import { Kit, K, LandmarkSink } from './landmarkskit.js';
import { Frame } from './landmarksframe.js';
import { rect, circle } from './landmarks-parts.js';
import { landmarkMaterial } from './landmarksmat.js';

// Selected street walls in the shipped -20_-2 tile, in metres relative
// to the square. Each runs from left to right as seen from outside.
const faces=[
  [7.3,16.1,-2,22,16.7,0xd59f6b,1],
  [18.8,10.8,7.3,16.1,13.6,0xc79976,2],
  [32.4,6.9,18.8,10.8,16.7,0xd7bda1,0],
  [41.6,4.8,32.5,7.2,19.8,0x829188,1],
  [33.3,-27.7,39.3,-9.6,16.7,0xb7b198,2],
  [-2.3,22.5,-10,28.6,16.7,0xb99875,0],
  [-6,46.6,-17.3,34.4,13.6,0xcba977,1],
];

function gable(F,l,h,color,form) {
  const k=F.k, a=l*.44;
  const stone=0xefe1c0, dark=0x84634b;
  function band(y,w,depth,b,hex){
    k.set(hex,K.stone);
    F.slab(rect(-w,y,w,y+b),-.28,depth);
  }
  band(h-.32,l*.5,.34,.19,dark);
  band(h-.13,l*.51,.42,.23,stone);
  if(!form)return;
  const H=form===1?4.7:3.85;
  const half=[[1,0],[1,.12],[.85,.13],[.67,.24],[.6,.38],[.6,.59],[.5,.63],[.5,.72],[0,1]];
  const pts=half.map(([x,y])=>[x*a,y*H+h]);
  k.set(color,K.plaster);
  F.slab([...pts,...pts.slice(0,-1).reverse().map(([x,y])=>[-x,y])],-.67,.09);
  for(const s of [-1,1]){
    for(let i=1;i<pts.length;i++){
      const [x,y]=pts[i-1],[u,v]=pts[i];
      k.set(stone,K.stone);
      F.slab([[s*x,y],[s*u,v],[s*(u+.115),v+.12],[s*(x+.115),y+.12]],-.69,.2);
    }
    const [x,z]=F.xz(s*a*.94,0);
    k.set(stone,K.stone); k.lathe(x,z,[[.25,h+.46],[.13,h+.8],[.23,h+.99],[0,h+1.23]],8);
    const u=s*.86;
    k.set(stone,K.stone); F.slab(rect(u-.62,h+.47,u+.62,h+2.18),.06,.2);
    k.set(0x302722,K.wood); F.slab(rect(u-.44,h+.53,u+.44,h+2),.2,.23);
    k.set(dark,K.wood); F.slab(rect(u-.045,h+.53,u+.045,h+2),.23,.27);
  }
  band(h+.32,a*.69,.28,.18,stone);
  band(h+H*.61,a*.62,.3,.16,stone);
  k.set(dark,K.stone); F.slab(circle(0,h+H*.779,.37,12),.07,.23);
  k.set(0xe4c57e,K.metal); F.slab(circle(0,h+H*.779,.22,12),.2,.25);
  k.set(0xb79277,K.tile);
  F.roof(-a*.57,a*.57,-6,-.5,h+H*.67,h+H*.97,{alongV:true,hip0:2});
}

function arcade(F,l){
  const k=F.k, n=Math.max(2,Math.round(l/3.2)), w=l/n;
  for(let i=0;i<n;i++){
    const u=(i+.5)*w-l/2;
    const arch=[];
    for(const r of [w*.496,w*.427]){
      const arc=[];
      for(let j=0;j<=10;j++){
        const a=j*Math.PI/10;
        arc.push([u+Math.cos(a)*r,2.48+.85*r*Math.sin(a)]);
      }
      arch.push(...(arch.length?arc.reverse():arc));
    }
    k.set(0xe0c9a3,K.stone); F.slab(arch,-.1,.24);
    k.set(0x87674b,K.stone); F.slab(rect(u-.15,3.54,u+.15,3.94),-.1,.28);
    for(const s of [-1,1]){
      const x=u+s*(w*.5-.16);
      k.set(0xc9ae8a,K.stone); F.slab(rect(x-.105,0,x+.105,2.63),-.12,.19);
      k.set(0x5e493d,K.metal); F.slab(rect(x-.17,2.04,x+.17,2.64),.19,.46);
      k.set(0xffe6b2,K.metal); k.gl=1.2; F.slab(rect(x-.12,2.09,x+.12,2.55),.46,.51);
    }
  }
}

function terrace(k,x,z,y,i){
  const F=new Frame(k,x,z,.36,.932,y);
  k.set(0x473326,K.metal); k.lathe(x,z,[[.18,y-.15],[.046,y+.32],[.046,y+2.99]],7);
  k.set(0xf1dfbd,K.plaster); k.lathe(x,z,[[1.94,y+2.26],[1.94,y+2.44],[.12,y+2.96],[0,y+3.06]],8,.18);
  k.set(0x873822,K.wood); k.lathe(x,z,[[1.95,y+2.28],[1.95,y+2.35]],8,.18);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4+.18;
    k.set(0xffcd82,K.metal); k.gl=1.2;
    k.lathe(x+1.9*Math.sin(a),z+1.9*Math.cos(a),[[0,y+2.15],[.078,y+2.21],[0,y+2.27]],5);
  }
  for(const s of [-1,1]){
    const [a,b]=F.xz(.84*s,0);
    k.set(0x644533,K.wood); k.lathe(a,b,[[.22,y],[.07,y+.6],[.51,y+.68],[.51,y+.78],[0,y+.78]],8);
    k.set(0xffd286,K.metal); k.gl=1.15; k.lathe(a,b,[[.075,y+.78],[.075,y+1.04],[0,y+1.04]],6);
    k.set(i%2?0x773426:0x544137,K.wood);
    for(const t of [-1,1]){
      F.box(.84*s-.25,.84*s+.25,.81*t-.25,.81*t+.25,0,.49);
      F.box(.84*s-.25,.84*s+.25,1.04*t-.044,1.04*t+.044,.49,.95);
    }
  }
}

export function cafes(scene,world) {
  const sink=new LandmarkSink(), k=new Kit(sink,0);
  k.floodFn=(x,y)=>y<196?.61:.27;
  for(const [x,z,u,v,h,color,form] of faces){
    const l=Math.hypot(u-x,v-z), a=(x+u)*.5-95620,b=(z+v)*.5-6180;
    const F=new Frame(k,a,b,-(v-z)/l,(u-x)/l,world.terrain.heightAt(a,b));
    if (x===33.3) {
      // Rear of U Bílého jednorožce, bounded by the two courtyard returns.
      k.set(0x95442e,K.tile);
      F.roof(-l*.49,l*.486,-8.4,.01,h-.06,h+3.95,{hip0:2.5,hip1:2.5,over:.12});
      for (const t of [-5.7,5.7]) {
        k.set(0xdac6a0,K.plaster);
        F.box(t-.42,t+.42,-4.94,-4.08,h,h+5.33);
        k.set(0x654942,K.stone);
        F.box(t-.5,t+.5,-5.04,-3.98,h+5.31,h+5.49);
      }
    }
    gable(F,l,h,color,form);
    arcade(F,l);
  }
  for(const [i,[x,z]] of [[2,15],[6.3,12.9],[10.5,10.9],[14.5,9.1],
    [23.9,6.1],[28.1,4.8],[29,-28],[31,-23],[32.5,-18],[-13.8,32]].entries()){
    const X=x-95620,Z=z-6180;
    terrace(k,X,Z,world.heightAt(X,Z,193.5),i);
  }
  const mesh=new THREE.Mesh(sink.geo(),landmarkMaterial());
  mesh.name='Staroměstské náměstí / zahrádky';
  mesh.castShadow=mesh.receiveShadow=true;
  scene.add(mesh);
  return {update(night,blend){mesh.visible=blend>.04;},dispose(){mesh.removeFromParent();mesh.geometry.dispose();}};
}
