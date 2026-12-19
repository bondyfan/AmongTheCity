import { BASE, CRANES } from './plan.js';

const red=0xe0301c, sun=0xff4a2d, dark=0x9e2418, steel=0x515055, glass=0x234656;
const ivory=0xfff4dd, wire=0x373c44;
const sides=[-1,1];

function tower(k,c) {
  const h=c.top-2.6, t=.96;
  k.at(c.x,c.z);
  k.box(0,BASE+.38,0,5.6,.8,5.6,0x93928d);
  for (const i of sides) for (const j of sides) {
    k.box(i*t,(BASE+h)/2,j*t,.215,h-BASE,.215,red);
    k.box(i*t,BASE+1,j*t,.53,.58,.53,dark);
  }
  const cells=Math.round((h-BASE)/2.58), step=(h-BASE)/cells;
  for(let n=0;n<cells;n++) {
    const y=BASE+n*step, a=n%2 ? -t : t;
    for(const i of sides) {
      k.rod(-a,y,t*i,a,y+step,t*i,.145,sun);
      k.rod(t*i,y,a,t*i,y+step,-a,.145,red);
      if(n%2===0) {
        k.box(0,y,i*t,2,.13,.14,dark);
        k.box(t*i,y,0,.14,.13,2,dark);
      }
    }
    if(n%4===0) k.box(0,y+.04,0,1.8,.12,1.82,steel,true);
  }
  for(const i of sides) k.box(.31*i,(BASE+h)/2,.47,.064,h-BASE,.07,0xffac69,true);
  k.box(0,h,0,3.8,.4,3.8,dark);
  k.box(0,h+.47,0,2.77,.57,2.77,steel);
  k.box(0,h+1.53,0,2.48,1.68,2.48,red);
}

function jib(k,c) {
  k.at(c.x,c.z,c.angle,c.top);
  const L=c.reach, n=Math.round(L/2.5), w=L/n;
  // Triangular truss, bottom rails carry the trolley.
  k.box(L/2,1.92,0,L,.19,.19,sun);
  for(const i of sides) {
    k.box(L/2,0,i*.88,L,.22,.21,red);
    for(let j=0;j<n;j++) {
      k.rod(j*w,0,i*.88,(j+.5)*w,1.92,0,.115,red);
      k.rod((j+.5)*w,1.92,0,(j+1)*w,0,i*.88,.115,sun);
      if(i===1) k.box(j*w,0,0,.11,.13,1.8,dark,true);
    }
    // Counter-jib, access catwalk, winch and handrails
    k.box(-8.1,.38,i*1.03,16.3,.77,.26,dark);
    k.box(-8.1,1.86,i*1.08,16.3,.09,.09,red,true);
    for(let j=1;j<=16;j+=1.5) k.box(-j,1.23,i*1.08,.075,1.2,.08,sun,true);
    if(c.head) {
      k.rod(-.9,0,i,0,9,i*.34,.24,red);
      k.rod(1.3,0,i,0,9,i*.34,.21,sun);
      for(let j=0;j<5;j++) k.rod(-.94+.18*j,1.7*j,i*(1-.12*j),1.1-.22*j,1.7*(j+1),i*(.89-.12*j),.11,dark,true);
      k.rod(-15,1,i,0,9,i*.32,.085,wire);
      for(const f of [.39,.8]) k.rod(0,9,i*.32,L*f,1.91,0,.078,wire);
    }
  }
  k.box(-8,.83,0,16,.21,2.1,red);
  k.box(-8,1.56,0,3.4,1.28,1.65,ivory);
  k.box(-4,1.37,0,2.6,.89,1.5,steel);
  for(let j=0;j<5;j++) k.box(-15.47+j*.83,-.2,0,.77,2.72,2.45,j%2 ? 0xbab5a8 : 0xe2ddd1);
  k.box(L-.28,.92,0,.46,2,1.82,red);
  k.box(L-.29,2.11,0,.32,.28,.32,ivory);
  k.box(0,c.head ? 9.18 : 2.19,0,.38,.42,.38,0xff2605,false,'beacon');
  // Off-axis cab with glazed sloping face and white framing
  k.box(.2,-1.86,1.69,3.4,.22,1.7,steel);
  k.box(.62,-.69,1.69,2.52,2.27,1.5,ivory);
  k.box(1.03,-.48,1.69,1.86,1.57,1.56,glass);
  k.box(.82,.47,1.69,2.99,.23,1.86,ivory);
  for(const i of sides) k.rod(1.72,-1.53,1.69+i*.77,2.08,.42,1.69+i*.77,.12,ivory,true);
  k.box(1.37,-1.55,1.69,1.21,.19,1.54,red);
  k.box(-1.41,.2,-1.08,3.68,1.38,.09,ivory);
  for(let j=0;j<3;j++) k.box(-2.51+j*.64,.21,-1.15,.33,.79,.07,red,true);
}

function hoist(k,c,phase) {
  const a=phase+c.number*2.35;
  const u=c.trolley+6*Math.cos(a),h=c.load-c.top+5*(1+Math.sin(a));
  k.at(c.x,c.z,c.angle,c.top);
  k.box(u,-.28,0,2.05,.44,2.17,dark);
  for(const i of sides) k.rod(u+i*.81,-.43,0,u+i*.22,h,0,.066,wire);
  k.box(u,h,0,1.05,1.05,.69,0xffb523);
  k.box(u,h,0,.24,1.1,.71,wire);
  k.rod(u,h-.4,0,u,h-1.1,0,.17,wire);
  k.rod(u,h-1.1,0,u+.45,h-.83,0,.15,wire);
  if(c.number%2===0) return;
  for(const i of sides) k.rod(u,h-1,0,u+i*2,h-3,0,.065,wire);
  k.box(u,h-3.41,0,5.65,.8,1.7,c.number===3 ? 0x4788b7 : 0xffae22);
  for(const i of sides) k.box(u+i*2,h-3.43,0,.14,.95,1.78,wire);
}

export function cranes(k) {
  for(const c of CRANES) {
    tower(k,c);
    jib(k,c);
  }
}

// Only this small group changes. The trolley stays on its rails and the
// two falls of the rope end on the hook block throughout the lift.
export function hoists(k,phase) {
  k.index=0;
  for(const c of CRANES) hoist(k,c,phase);
}
