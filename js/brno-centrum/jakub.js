// The tower closing the view up Rašínova. 92 m, svatyjakub.cz.
// West end of the actual church polygon, not the centroid of its nave.
import { K, prism } from '../landmarkskit.js';
import { towerClock } from '../tower-dial.js';
import { frame, block, round, stone, gold, sheen } from './detail.js';

function tower(k) {
  return frame(k,38.85,-104,.326,.945);
}
export function churchSolids(f,l) {
  return [prism(f,l.top),prism({o:tower(null).ring(-5,5,-5,5)},46)];
}

export function church(k,f,l) {
  const F=tower(k), h=l.top, copper=0x508171;
  k.floodFn=(_x,y)=>.29+.46*Math.min(y/45,1);
  k.set(0xdcceb6);
  k.ringWalls(f.o,-3,h,e=>e.len<4?null:{cols:1,rows:[{y:7,h:14,w:2.55,arch:2,hex:0x454345,glow:.12}]});
  k.set(0x696a61,K.slate);
  k.cap(f.o,f.i,h);
  F.roof(1,63,-11.2,11.2,h,33.1,{hip0:2,hip1:9});
  const bell={cols:1,rows:[{y:28,h:10.4,w:2.56,arch:2,rev:.47,hex:0x292a29,kind:K.wood}]};
  k.set(0xf4eedc);
  F.box(-5,5,-5,5,-2,46,{f:bell,l:bell,r:bell,b:bell});
  for(let i=0;i<4;i++) {
    const S=F.sub(0,0,0,i*Math.PI/2).sub(0,5);
    towerClock(S,41.72,1.66,true);
    block(S,0,0,45.21,11.1,1.1,.79,stone);
    block(S,-4.75,.12,2,.56,.67,43,stone);
    for(let j=0;j<9;j++) block(S,0,-.12,26.5+j*.84,2.4,.15,.19,0x433f37,K.wood);
  }
  round(F,0,0,[[6.97,46],[6.62,46.84],[4.39,47.73],[4.63,48.42],[5.7,49.12],
    [5.95,50.43],[5.64,52.13],[4.8,53.42],[2.65,54.89],[2.18,55.64],
    [2.41,56],[2.06,56.36],[0,56.38]],copper,16,K.copper);
  for(let i=0;i<8;i++) {
    const T=F.sub(0,0,0,i*Math.PI/4);
    block(T,0,1.89,56,.42,.42,4.76,0x41493e,K.metal);
  }
  round(F,0,0,[[2.32,60.57],[2.36,61.1],[1.84,61.81],[2.22,62.76],[2.12,63.85],
    [1.71,64.68],[.79,65.72],[.64,67.24],[.14,87.6]],copper,12,K.copper);
  const mark=k.s.uv1.length;
  round(F,0,0,[[.25,87.4],[.59,88.02],[.13,88.53],[.05,92]],gold,10,K.metal);
  block(F,0,0,90.34,1.72,.1,.11,gold,K.metal);
  sheen(k,mark,true);
}
