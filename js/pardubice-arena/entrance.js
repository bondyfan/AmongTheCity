import { K } from '../landmarkskit.js';
import { FRONT_V, MAIN_U, CANOPY_POSTS } from './placement.js';
import { POST_V, TICKETS } from './plan.js';
import { rack } from './lettering.js';
import { WHITE, RIM, RED, FRAME, STEEL, DARK, SHADE, box, panel, pane, sign, door, strip, along } from './detail.js';

function marquee(F,far) {
  // The roof projects past the steps on its red longitudinal beam.
  // Continuous top and soffit with glazing bars crossing the thin edge.
  box(F,-12,31.5,56.5,65.6,6.83,6.96,0x899da5,K.metal,true);
  box(F,-12,31.5,63.72,64.03,6.4,6.83,RED,K.plaster,true);
  box(F,-12,31.5,65.5,65.65,6.8,7.05,RIM,K.metal);
  for(const x of CANOPY_POSTS) {
    box(F,x-.18,x+.18,POST_V-.18,POST_V+.18,1.35,6.43,0x686967,K.metal);
    if(far) continue;
    box(F,x-.25,x+.25,POST_V-.25,POST_V+.25,1.3,3.54,0x514f4b);
    box(F,x-.11,x+.11,59.9,65.48,6.53,6.82,DARK,K.metal,true);
    for(const s of [-1,1]) strip(F,x,5.85,x+s*.84,6.58,64.11,.095,STEEL);
  }
  if(far) return;
  for(let i=0;i<43;i++) {
    const x=-11.7+i*1.02;
    F.k.set(0x45535a,K.metal);
    F.face('l',x,x+.068,56.7,65.54,6.65,7.01);
    F.face('r',x,x+.068,56.7,65.54,6.65,7.01);
    F.flat(x,x+.068,56.7,65.54,7.01);
  }
  for(const v of [60.75,62.2,64.93]) box(F,-11.99,31.49,v,v+.07,6.74,6.81,STEEL,K.metal,true);
}

function screen(F,marks,far) {
  // LED Multimedia lists 640 by 384 cm. The dark skirts and the
  // surrounding lattice are separate from that illuminated rectangle.
  box(F,-3.29,3.29,60.89,61.53,7.84,12.61,0x242329,K.plaster,true);
  panel(F,-3.25,3.25,61.55,7.9,12.54,0x231e2b,K.plaster,.015);
  // A static club card. No photographs, video texture or extra renderer.
  panel(F,-3.2,3.2,61.58,8.29,12.13,0xa61025,K.plaster,.045);
  for(let i=0;i<3;i++) {
    const x=-2.91+i*.44;
    strip(F,x,8.44,x+1.23,11.92,61.61,.26,0xee3840);
  }
  sign(F,marks,'HC DYNAMO',.64,61.67,10.48,4.84,1.41,0xa61025);
  sign(F,marks,'PARDUBICE',.64,61.67,9.23,3.22,.75,0x202231);
  panel(F,-3.17,3.17,61.59,12.18,12.28,0xeddfd5,K.plaster,.3);
  for(const x of [-3.72,3.72]) box(F,x-.055,x+.055,60.04,61.54,7.41,13.09,STEEL,K.metal);
  for (const y of [7.41,13.01]) box(F,-3.77,3.77,61.36,61.53,y,y+.08,RIM,K.metal,true);
  if(far) return;
  for(const s of [-1,1]) {
    for(let i=0;i<12;i++){
      const y=s===1?12.61:7.84;
      const x=-3.72+i*.62;
      strip(F,x,y,x+.31,y+s*.4,61.56,.055,RIM);
      strip(F,x+.31,y+s*.4,x+.62,y,61.56,.055,RIM);
    }
    for (let i=0;i<9;i++){
      const y=7.84+.53*i;
      strip(F,s*3.29,y,s*3.72,y+.265,61.56,.058,RIM);
      strip(F,s*3.72,y+.265,s*3.29,y+.53,61.56,.058,RIM);
    }
  }
}

function concourse(F,marks,far) {
  panel(F,-17,15.8,60.13,2.1,6.32,SHADE);
  panel(F,-12.1,9.45,60.16,3,6.19,0xc51e26);
  for(const side of [-1,1]) for(let i=-1;i<=1;i++) {
    door(F,MAIN_U+side*3.35+i*2.08,60.21,3.05,1.96,2.59,!far);
  }
  door(F,-10,60.2,3.05,1.94,2.41,!far);
  sign(F,marks,'FANSHOP',-10,60.29,5.8,2.9,.55);
  sign(F,marks,'DYNAMO',-6.49,60.26,4.49,3.35,1.2);
  panel(F,9.52,15.73,60.18,3.45,5.92,WHITE);
  pane(F,10.05,15.48,60.21,4.05,5.79,3,1);
  panel(F,-16.3,-12.5,60.17,3.55,5.74,DARK);
  if (!far) {
    for (let i=0;i<3;i++) {
      const x=-15.65+i*1.22;
      panel(F,x-.51,x+.51,60.2,3.73,5.58,i===1?0x8e2033:0xf0e3c9);
      for (let j=0;j<4;j++) panel(F,x-.37,x+.37,60.24,4.32+j*.18,4.37+j*.18,i===1?WHITE:DARK);
    }
  }
  for(let i=0;i<5;i++){
    const [S,w]=along(F,TICKETS[i],TICKETS[i+1]);
    if(i===4) door(S,0,.06,3.05,1.95,2.45,!far);
    else {
      pane(S,-w+.14,w-.14,.065,4,5.01,2,1);
      panel(S,-w+.06,w-.06,.09,3.85,4,FRAME);
      if(!far) box(S,-w+.1,w-.1,.02,.26,3.86,3.94,STEEL,K.metal,true);
    }
    if(i===1||i===3) sign(S,marks,'POKLADNY',0,.1,5.55,2.39,.48);
    if(!far) {
      // The leading edge follows a larger radius than the ticket wall.
      box(S,-w*1.05,w*1.05,1.18,1.32,10.71,10.83,STEEL,K.metal,true);
      for (const x of [-w*.5,w*.5]) {
        box(S,x-.04,x+.04,-.15,1.36,10.67,10.77,RIM,K.metal,true);
        for(const d of [-1,1]) {
          const rib=S.sub(x,0,0,d*Math.PI/2);
          strip(rib,0,9.76,-d*1.18,10.7,.04,.067,STEEL);
        }
      }
    }
  }
}

export function entrance(F,marks,far) {
  const v=FRONT_V;
  // Five three-light bays behind the suspended board. Deeper piers
  // separate groups of three orange-framed windows.
  for(let i=0;i<15;i++) {
    const x=-.6+(i-7)*2.12;
    panel(F,x-.92,x+.92,v+.035,7.46,10.78,FRAME,K.plaster);
    pane(F,x-.85,x+.85,v+.069,7.55,10.69,2,1,i%3===1?0x283c51:0x394857,i%3?.18:.08);
    if(!far) {
      panel(F,x-.86,x+.86,v+.1,10.04,10.13,FRAME);
      panel(F,x-.045,x+.045,v+.1,7.55,10.12,FRAME);
    }
  }
  for(let i=0;i<=5;i++){
    const x=-16.5+6.36*i;
    box(F,x-.17,x+.17,v-.1,v+.34,6.28,11.33,RIM);
    if(!far) {
      box(F,x-.09,x+.09,60.06,60.97,11.45,11.57,STEEL,K.metal,true);
      const brace=F.sub(x,60.2,0,-Math.PI/2);
      strip(brace,0,10.72,.72,11.49,.08,.08,STEEL);
      strip(F.sub(x,60.2,0,Math.PI/2),0,10.72,-.72,11.49,.08,.08,STEEL);
    }
  }
  box(F,-17.16,16,59.93,60.52,10.85,11.08,WHITE,K.plaster,true);
  box(F,-17.14,15.94,45.76,60.19,12.25,12.49,RIM,K.plaster);
  box(F,-16.74,15.55,60.77,60.98,11.51,11.64,STEEL,K.metal,true);
  if(!far) for(let x=-15.6;x<15.2;x+=1.78) {
    panel(F,x-.42,x+.42,60.16,11.29,11.44,STEEL,K.metal);
    panel(F,x-.35,x+.35,60.19,11.31,11.39,WHITE,K.plaster,.3);
  }
  concourse(F,marks,far);
  marquee(F,far);
  screen(F.sub(MAIN_U,0),marks,far);
  rack(F,far);
}
