import { K, hash2 } from '../landmarkskit.js';
import { INTERIOR } from '../config.js';
import { blade, box, leaves, plaque, pot, round } from './carre-kit.js';

// Tam-Tam Bambou, Bergerue 12. Bamboo lounge, low dark cushions, warm
// pendants and leafy terrace from tamtambambou.com and the visitor photos.
// The timber fascia, graphics and arrangement are an interpretation.
const cane=0xe6a751, amber=0xbf7438, dark=0x42241b, brass=0xe7b564;
const wash=(_x,y)=>.45+.35*Math.min(1,y/2);
function bamboo(F,x,z,lo,hi,r,seed) {
  round(F,x,z,[[r,lo],[r,hi],[0,hi]],seed%2?cane:amber);
  for(let y=lo+.14+.27*hash2(seed,1);y<hi-.05;y+=.57)
    round(F,x,z,[[r*1.1,y],[r*1.1,y+.032]],0x895025,6);
}
function drink(F,x,z,y,i) {
  const c=[0xff6642,0xf5c13c,0xacc453,0xff8840][i%4];
  round(F,x,z,[[.05,y],[.031,y+.075],[.081,y+.18],[0,y+.18]],c,7,.14);
  box(F,x+.032,y+.205,z,.011,.16,.012,0xf9eed2);
  round(F,x-.05,z,[[.045,y+.17],[.04,y+.195],[0,y+.20]],0xc3df58,6,.1);
  if(i%2) round(F,x+.032,z,[[.085,y+.257],[0,y+.305]],0xf34f56,8,.12);
}
function pendant(F,x,z,y,top) {
  round(F,x,z,[[.012,y+.13],[.012,top]],dark,5);
  round(F,x,z,[[0,y-.09],[.09,y-.05],[.095,y+.06],[0,y+.13]],0xffe6af,8,1);
  round(F,x,z,[[.21,y],[.16,y+.14],[.04,y+.2]],amber,10,.23);
  round(F,x,z,[[.215,y-.02],[.215,y+.01]],dark,10);
}

// Two ends of the same low bar, visible from the street on the front of the
// stair core and across the lounge at the back. Keep both side aisles open.
function display(F,marks,w,rows,hero) {
  box(F,0,1.44,0,w,2.88,.08,dark,K.slats);
  for(const s of [-1,1]) bamboo(F,s*(w/2-.06),.078,0,2.89,.058,3+s);
  for(let row=0;row<rows;row++) {
    const n=Math.floor(w/.206)-row%2,y=1.02+row*.43;
    box(F,0,y,.128,w-.17,.073,.22,amber);
    box(F,0,y+.059,.063,w-.21,.04,.025,brass,K.metal,.7);
    for(let i=0;i<n;i++) {
      const t=hash2(i,row,2),x=(w-.32)*((i+.5)/n-.5),h=.21+.135*t;
      const color=[0xfc8e28,0x478050,0x8b3724,0x45a396,0xf7ba4e][Math.floor(t*5)];
      const a=y+.04;
      round(F,x,.137,[[.048,a],[.047,a+h*.68],[.019,a+h*.8],[.018,a+h]],color,5,.04);
      // A printed label on the front, flat against the bottle.
      F.k.set(i%3?0xf9daa2:0xb34b39);
      F.face('f',x-.039,x+.039,.18,.188,a+h*.22,a+h*.59);
      F.k.set(brass,K.metal);
      F.face('f',x-.022,x+.022,.14,.157,a+h-.021,a+h+.008);
    }
  }
  plaque(F,marks,hero?'bar/COCKTAILS':'tam',0,.11,2.44,w*.68,hero ? .31 : .53);
  box(F,0,.49,.108,w,.98,.15,amber,K.slats);
  box(F,0,.89,.172,w,.038,.045,brass,K.metal,.4);
  box(F,0,.97,.188,w+.045,.083,.33,0x73432a);
}

function lounge(F,marks) {
  const R=F.sub(0,0,INTERIOR.groundLift);
  // The actual shaft front turns 1.6 degrees from the Bergerue frontage.
  display(R.sub(-.18,-1.32,0,-.028),marks,2.89,3,true);
  for (const s of [-1,1]) {
    const x=s*2.71;
    box(R,x,1.38,-9.41,.083,2.76,18.24,0x89522b,K.slats);
    box(R,s*2.62,2.33,-12.86,.058,.071,11.44,cane);
    for(const z of [-8.65,-11.99,-15.34]) {
      const wall=R.sub(s*2.634,z,0,-s*Math.PI/2);
      box(wall,0,1.7,0,1.31,.91,.052,0x522714);
      plaque(wall,marks,'panel/'+(z===-11.99?'MEKONG':'BORA BORA'),0,.062,1.7,1.23,.84);
    }
    for(const z of [-1,-4,-7.3,-10.65,-14,-17.35]) {
      bamboo(R,s*2.62,z,0,2.92,.062,z*100);
      pendant(R,s*2.24,z,2.32,2.91);
    }
    for (const z of [-9,-12.35,-15.7]) {
      const B=R.sub(s*2.31,z,0,-s*Math.PI/2);
      box(B,0,.25,0,2.42,.42,.55,amber,K.slats);
      box(B,0,.52,0,2.34,.14,.58,0x252127);
      box(B,0,.8,-.25,2.29,.49,.14,0x211e21);
      box(B,0,1.09,-.25,2.42,.072,.088,cane);
      for(const u of [-1.17,1.17]) bamboo(B,u,-.25,0,1.15,.064,1);
      box(B,0,.32,.94,.18,.64,.18,dark);
      box(B,0,.67,.94,.98,.085,.55,cane);
      drink(B,-.2,.96,.714,1);
      drink(B,.23,.96,.714,2);
    }
    for(const z of [-7.43,-10.64,-14,-17.36]) pot(R,s*2.32,z,0,1.23,z*10,8);
  }
  for(const z of [-.57,-7.31,-10.65,-14,-17.35]) {
    box(R,0,2.64,z,5.37,.092,.12,cane);
    for(const x of [-1.77,1.77]) leaves(R,x,2.6,z,.6,z*21,8,true);
  }
  box(R,0,2.729,-12.9,5.36,.06,11.36,0x865631,K.slats);
  for(let i=-5;i<=5;i++) box(R,i*.5,2.677,-12.9,.058,.063,11.36,dark);
  for(let i=0;i<34;i++) box(R,0,.026,-7.428-i*.332,5.32,.031,.316,
    [0x98603f,0x794731,0x8c563d,0x835139][i%4]);
  display(R.sub(.15,-18.54),marks,4.96,3,false);
  for(const s of [-1,1]) pendant(R,s*.85,-17.9,2.3,2.9);
}

function terrace(F,s) {
  const x=s*1.98;
  const T=F.sub(x,.92,F.k.rel(...F.xz(x,.92)));
  // A pair of low seats and a cocktail table under each end of the awning.
  box(T,0,.26,.02,1.23,.56,.52,amber,K.slats);
  box(T,0,.52,.02,1.24,.13,.56,0x211f25);
  box(T,0,.78,-.22,1.2,.43,.13,0x33262a);
  for(const u of [-.62,.62]) {
    bamboo(T,u,-.22,-.12,1.06,.049,12);
    bamboo(T,u,.27,-.12,.73,.041,42);
    box(T,u,.74,.02,.08,.063,.55,cane);
  }
  box(T,0,1.04,-.23,1.28,.071,.089,cane);
  round(T,0,.68,[[.21,-.08],[.2,.045],[.047,.09],[.05,.68]],dark);
  round(T,0,.68,[[.36,.66],[.36,.72],[0,.72]],cane,10);
  drink(T,-.11,.65,.722,1);
  drink(T,.13,.71,.722,s+1);
  pot(T,s*.89,.21,0,1.25,5+s,13);
}

export function tamTam(F,marks) {
  const k=F.k;
  k.floodFn=wash;
  lounge(F,marks);
  for(const s of [-1,1]) {
    terrace(F,s);
    // Full-height split bamboo shutters on either side of the glazed doors.
    box(F,s*2.09,1.28,.079,2.04,2.91,.158,0x7f4929,K.slats);
    for(let i=0;i<5;i++) bamboo(F,s*(1.145+i*.47),.21,-.16,2.81,.071,i);
    for(const y of [.23,.96,2.45]) box(F,s*2.08,y,.252,2.09,.083,.084,cane);
    bamboo(F,s*1.11,.325,-.1,2.78,.09,7);
    pendant(F,s*1.53,1.02,2.34,2.81);
    leaves(F,s*2.6,2.6,.59,.79,7+s);
    for(const x of [1.22,2.27,2.83]) leaves(F,s*x,2.74,1.65,.49,x*41,7,true);
    for(const y of [2.78,3.54]) box(F,s*1.53,y,.305,3.1,.092,.095,cane);
  }
  // Reed canopy, open underneath. The centre is clear from pavement to lintel.
  box(F,0,2.85,.99,6.21,.12,2.08,0x684026,K.slats);
  for(let i=-6;i<=6;i++) box(F,i*.49,2.76,1.08,.061,.084,1.9,cane);
  box(F,0,2.78,2.015,6.22,.13,.12,amber);
  for(let i=-44;i<=44;i++) {
    const h=.09+.135*hash2(i,4);
    box(F,i*.069,2.775-h*.5,2.082,.066,h,.049,[amber,cane,0x995025][Math.abs(i)%3]);
  }
  box(F,0,3.24,1.97,5.13,.91,.2,dark);
  plaque(F,marks,'tam',0,2.102,3.24,5.01,.883);
  for(const s of [-1,1]) {
    bamboo(F,s*2.59,2.03,2.73,3.79,.067,21);
    leaves(F,s*2.68,2.94,1.83,.8,4+s);
    leaves(F,s*2.91,2.95,1.45,.62,9+s);
    for(const z of [.33,1.01,1.75]) leaves(F,s*2.73,2.98,z,.89,60*z);
  }
  for(const x of [-1.9,-.85,.32,1.49]) leaves(F,x,3.63,1.92,.55,100*x,7);
  for(const s of [-1,1]) {
    leaves(F,s*2.76,2.83,2,.81,4+s,11,true);
    leaves(F,s*2.79,1.08,.88,.84,3+s);
  }
  for(let i=-7;i<=7;i++) round(F,i*.351,2.097,[[0,2.51],[.047,2.561],[.022,2.69]],0xffc167,5,1);
  box(F,-2.14,1.72,.34,.86,1.19,.084,dark);
  plaque(F,marks,'menu/TAM-TAM',-2.14,.407,1.72,.78,1.1);
  plaque(F,marks,'bar/12',1.45,.339,1.86,.34,.235);
  blade(F,marks,2.71,'TAM-TAM',0,4.69);
  k.floodFn=null;
}
