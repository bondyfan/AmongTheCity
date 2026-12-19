// T1, Bierset. Structural dimensions from the Greisch project sheets.
// The public hall uses the same local coordinates as the collision plan.
import { LGG } from './airport-halls.js';
import { concourse } from './airport-concourse.js';

const steel = 0xc3cdd0, edge = 0x344c57, navy = 0x143457;
function architecture(k, hall) {
  const {left, right, back, ceiling, doors} = LGG;
  const span = right - left;
  const glazing = (a,b,base) => {
    const n = Math.ceil((b-a)/3.6), height = ceiling-base;
    k.glass((a+b)/2,base+height/2,0,b-a,height,.045,0x598193);
    for(let i=0;i<=n;i++) k.box(a+i*(b-a)/n,base+height/2,0,.082,height,.18,edge);
  };
  let start=left;
  for (const x of doors) {
    glazing(start,x-2,0);
    glazing(x-2,x+2,3.2);
    start=x+2;
    // Windbreaks and the metal grille flush with the entrance mat.
    hall.box(x,3.24,-1.34,4.4,.15,2.7,steel);
    hall.box(x,.01,-1.4,4.16,.019,2.74,edge);
    for(let i=0;i<16;i++) hall.box(x,.024,-.1-i*.17,4.1,.008,.024,steel);
    for (const s of [-1,1]) {
      const u=x+s*2.12;
      hall.glass(u,1.58,-1.34,.04,3.16,2.68,0x598193);
      hall.post(u,1.6,-2.67,.11,3.2,steel);
      hall.box(u,1.13,-1.34,.062,.1,2.67,0xcee741);
      for(const dx of [3,5]) {
        k.post(x+s*dx,.34,5,.19,1.04,edge);
        k.post(x+s*dx,.73,5,.195,.09,0xe5edb3);
      }
      k.box(x+s*2.08,1.6,.1,.16,3.2,.33,steel);
      k.box(x+s*3.4,1.15,.12,2.4,.09,.04,0xcee741);
      k.light(x+s*2.3,1.6,.15,.052,3.2,.08,0xfff0cc);
    }
    k.box(x,3.59,.18,6.8,.78,.62,navy);
    k.sign(x,3.59,.51,6.68,.74,x===0?'↑   Départs   /   Departures':'Terminal 1     Entrée','#143457','white');
  }
  glazing(start,right,0);
  for (const x of [left,right]) {
    k.glass(x,6,back/2,.045,12,-back,0x598193);
    for(let i=0;i<=21;i++) k.box(x,6,back*i/21,.19,12,.09,edge);
  }
  for (let i=1;i<=5;i++) {
    for (const x of [left,right]) k.box(x,2.4*i,back/2,.19,.09,-back,edge);
    if(i>1) k.box(0,2.4*i,0,span,.09,.2,edge);
    else for(const x of [-54,-18,18,54]) k.box(x,2.4,0,Math.abs(x)>36?9:32,.09,.2,edge);
  }
  // Slim projecting metal roof, two 36 m bays and longitudinal roof lights.
  k.box(0,12.19,-36,span+2,.45,77,steel);
  for (const v of [-18,-54]) {
    for(let i=-15;i<=15;i++) k.box(i*3.6,12.56,v,3.49,.31,4.1,0x3e6479);
  }
  for(let x=-54;x<=54;x+=9) {
    hall.box(x,11.44,-36,.21,.9,74,steel);
    for(let v=-71;v<0;v+=9) hall.light(x,10.94,v+3.6,.14,.08,6.6,0xfff4de);
    if(x%18!==0) continue;
    for(const v of [-72,-36]) {
      hall.post(x,6,v,.44,12,steel);
      for(const s of [-1,1]) hall.beam([x,8.7,v],[x+s*3.8,11.56,v],.14,steel);
    }
  }
  // Cantilevered drop-off shelter and illuminated front fascia.
  k.box(0,4.8,3.1,span,.24,6.25,steel);
  k.box(0,4.77,6.3,span,.38,.16,edge);
  k.light(0,4.56,6.3,span,.06,.12,0xffebc8);
  for(let x=-54;x<=54;x+=6) {
    k.beam([x,4.9,6],[x,8.1,0],.07,edge);
    k.box(x,4.59,3.1,.12,.19,6.2,edge);
    k.light(x+2,4.61,3,.12,.065,4.3,0xffefd7);
  }
  for (const x of [-43,-11,11,43]) {
    const sign = x < 0 ? 'TAXIS    ←' : 'P1    /    Dépose minute    →';
    k.box(x,4.29,6.23,6,.64,.18,navy);
    k.sign(x,4.29,6.34,5.92,.62,sign,'#143457','white');
  }
  k.box(0,9,.25,35,3.35,.4,navy);
  k.sign(0,9,.47,34.9,3.28,'LIÈGE  AIRPORT','#143457','white',0,2048);
  k.box(-17.7,9,.25,.5,3.35,.4,0xbee333);
  k.box(0,1.45,back-.18,4,2.9,.26,edge);
  k.sign(0,3.45,back-.34,6,.83,'Arrivées    /    Arrivals','#143457','white',Math.PI);
}
export function lggDesk(scene) {
  return concourse(scene,LGG,architecture);
}
