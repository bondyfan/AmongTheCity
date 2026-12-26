import { K } from '../landmarkskit.js';
import { frame,iron,zinc,light,drum } from './architecture.js';
import { PARK,doors,drums } from './plan.js';
import { shafts } from './hall.js';
import { centre,clocks,wings } from './fanta.js';

// The outer stream ring can see the roofs and skyline from across the city.
// Keep the same centre lines and ridge heights with no interior or furniture.
export function distantHall(k){
  const f=frame(k).sub(0,0,k.terrain?PARK-k.ground:0);
  k.set(0x838484,K.paving);f.flat(-66.2,78.9,3.1,79.8,7.115);
  k.set(0xa6b1b8,K.metal);f.box(-61.8,74.55,79.8,93.86,4.36,6.8);
  k.set(iron,K.metal);f.box(-61.8,74.55,88,93.1,0,4.36);
  light(f,-61.8,74.55,93.13,.3,4.3,90,2,.29);
  for(const x of doors){
    for(const d of [-4.5,4.5])drum(f,x+d,93.2,1,0,4.36,0x9d9b91,8);
    k.set(0x144888);f.box(x-3.68,x+3.68,93.12,94.1,2.7,3.45);
  }
  for(const [x,v,park] of [...shafts,...drums.map(x=>[x,100.3,true])]){
    const r=park?3:2.5,h=park?9.18:13.45;
    k.set(0x7d9198,K.glassDark);
    k.lathe(...f.xz(x,v),[[r,f.y+(park?.18:7.2)],[r,f.y+h],[r*.67,f.y+h+.65*r],[0,f.y+h+.84*r]],10);
    if(park)f.box(x-1.3,x+1.3,81.34,97.66,6.89,8.29);
  }
}

export function distantFanta(k){
  const f=frame(k);
  k.floodFn=()=>.34;
  for(const [a,b,v,end] of wings){
    const h=end?17.1:11.2;
    k.set(0xefe1c9);f.box(a,b,-35.7,v,0,h);
    for(const y of end?[.7,7,12]:[.7,7])
      light(f,a+.9,b-.9,v+.02,y,y+3.2,end?9:13,2,.51);
    k.set(0xb55842,K.tile);f.roof(a,b,-35.7,v,h,h+(end?4.7:3.7),{hip0:5,hip1:5});
  }
  k.set(0xefe1c9);f.box(-6,18.3,-35.7,-8.6,0,21.9);
  k.set(0x855f4d,K.metal);
  k.lathe(...f.xz(centre,-22.35),[[12.35,21.89],[9,24.78],[.4,26.35],[0,26.36]],14);
  for(const x of clocks){
    k.set(0xefe1c9);f.box(x-3.15,x+3.15,-35.7,-8,0,24.2);
    drum(f,x,-11.18,3.26,24.2,30,0xd4c8b7,10);
    k.set(iron,K.metal);k.lathe(...f.xz(x,-11.18),[[2.44,30],[1.68,31.83],[0,32.32]],10);
  }
  k.set(0x435457,K.glassDark);
  const pts=Array.from({length:13},(_,i)=>[centre+10.14*Math.cos(i*Math.PI/12),9.14+10.14*Math.sin(i*Math.PI/12)]);
  f.slab([[centre+10.14,0],...pts,[centre-10.14,0]],-8.6,-8.36);
  k.set(0x517c70,K.metal);f.box(-5.6,17.9,-8.6,-4.7,5.52,5.88);
}

export function distantShed(k){
  const f=frame(k);
  k.set(zinc,K.metal);
  for(const z of [-62,-95]){
    const p=(x,i)=>f.P(x,z+16.5*Math.cos(Math.PI*i/10),7.1+10.9*Math.sin(Math.PI*i/10));
    for(let i=0;i<10;i++){
      k.set(i>=4&&i<6?0xa9bbc0:0x778387,K.metal);
      k.quad(p(-113.8,i),p(114.2,i),p(114.2,i+1),p(-113.8,i+1),0,1,0);
    }
  }
  for(const z of [-45.5,-78.5,-111.5]){
    k.set(iron,K.metal);f.box(-113.8,114.2,z-.27,z+.27,6.76,7.17);
    for(let j=0;j<=20;j+=2){
      const x=-113.8+11.4*j;
      f.box(x-.21,x+.21,z-.23,z+.23,0,7.15);
    }
  }
}
