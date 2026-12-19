import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';

// Architectural detail for the existing OSM church. The nave, doors and all
// collision remain on the original footprint. One owner even at a cell edge.
const x=3296,z=-145881;
export const PHOLIEN = {
  id:'saint-pholien',region:'liege',box:[3288,-145890,3306,-145872],
  build(k,ctx) {
    if(ctx.chunkOf(x,z)!==ctx.key) return;
    k.ground=ctx.terrain?.heightAt(x,z)??64;
    const F=new Frame(k,x,z,.89,.45);
    const stone=0xb9afa0,slate=0x343b45;
    // The front bay is the nine-metre edge facing Boulevard de la Constitution.
    // The usable entrance is on the long north wall. This portal is shut.
    const bay=new Frame(k,3303.25,-145878.9,8,4.1);
    k.set(stone,K.stone);
    for(const side of [-1,1]) {
      const u=side*3.92;
      bay.box(u-.32,u+.32,-.1,.4,-1,19.65);
      for(const h of [1,6,9,16,19]) bay.box(u-.43,u+.43,-.1,.52,h,h+.33);
    }
    for(const h of [8.8,16.3,18.9]) bay.box(-4.4,4.4,-.08,.28,h,h+.28);
    k.set(0x75382b,K.brick);
    bay.box(-3.6,3.6,-.08,.08,4.2,8.8);
    k.set(0x302822,K.wood);
    bay.slab([[-2.65,-1],[2.65,-1],[2.65,4.5],[0,7.3],[-2.65,4.5]],-.07,.14);
    for(const side of [-1,1]) {
      const u=side*1.14;
      k.set(0x674430,K.wood);
      bay.box(u-1.09,u+1.09,.12,.19,-1,4.3);
      k.set(0x452a20,K.wood);
      for(const h of [.3,2.4]) bay.box(u-.86,u+.86,.18,.21,h,h+1.57);
      k.set(0xc3a369,K.metal);
      bay.box(side*.2-.055,side*.2+.055,.2,.26,1.3,1.9);
    }
    for(const [w,d,col] of [[3.5,.18,stone],[3.1,.21,slate],[2.8,.24,stone]]) {
      k.set(col,K.stone);
      for(const u of [-w+.14,w-.14]) bay.box(u-.14,u+.14,-.06,d,-1,4.3);
      bay.slab([[-w,4.3],[0,8.2-(3.5-w)],[w,4.3],[w-.28,4.3],[0,7.75-(3.5-w)],[-w+.28,4.3]],-.06,d);
    }
    for(const [r,d,col] of [[3.15,.22,stone],[2.86,.26,slate],[2.62,.29,0x596573]]) {
      k.set(col,K.stone);
      bay.slab(Array.from({length:24},(_,j)=>[r*Math.cos(j*Math.PI/12),12.65+r*Math.sin(j*Math.PI/12)]),-.06,d);
    }
    k.set(stone,K.stone);
    for(let j=0;j<12;j++) {
      const a=j*Math.PI/6;
      bay.slab([[0,-.077],[2.73,-.077],[2.73,.077],[0,.077]].map(([u,v])=>
        [u*Math.cos(a)-v*Math.sin(a),12.65+u*Math.sin(a)+v*Math.cos(a)]),.28,.34);
    }
    k.set(0x854633,K.brick);
    F.box(-4.3,4.3,-4.3,4.3,16,34);
    for(const y of [23,25,32,33.6]) {
      k.set(stone,K.stone);
      F.box(-4.55,4.55,-4.55,4.55,y,y+.34);
    }
    for(let i=0;i<4;i++) {
      const wall=F.sub(0,0,0,i*Math.PI/2);
      k.set(stone,K.stone);
      wall.box(3.55,4.58,3.55,4.58,18,35);
      k.set(slate,K.slate);
      wall.pyramid(3.37,4.76,3.37,4.76,35,39.5);
      for(const u of [-1.25,1.25]) {
        k.set(stone,K.stone);
        wall.slab([[u-1,26],[u+1,26],[u+1,30],[u,31.6],[u-1,30]],4.29,4.43);
        k.set(0x23252a,K.slats);
        wall.slab([[u-.75,26.2],[u+.75,26.2],[u+.75,30],[u,31.15],[u-.75,30]],4.43,4.47);
      }
    }
    k.set(slate,K.slate);
    F.pyramid(-4.65,4.65,-4.65,4.65,34,37,.72);
    k.lathe(x,z,[[3.45,36.8],[2.7,40],[.18,54],[0,55]],8);
    k.set(0xa58c54,K.metal);
    F.box(-.09,.09,-.09,.09,54,57);
    F.box(-.81,.81,-.09,.09,55.8,56);
  },
};
