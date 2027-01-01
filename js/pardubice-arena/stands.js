import { K } from '../landmarkskit.js';
import { EAST_BAYS, WEST_BAYS, WEST_POSTS, SW, NW, OFFICE } from './plan.js';
import { WHITE, RIM, FRAME, STEEL, DARK, SHADE, box, bottom, sill, panel, pane, sign, door, along } from './detail.js';
import { name } from './lettering.js';

function balcony(F,a,b,y,far) {
  box(F,a,b,39.88,42.15,y-.24,y,RIM,K.plaster,true);
  const x=(a+b)/2;
  panel(F,x-1.09,x+1.09,39.94,y,y+2.94,FRAME);
  door(F,x,39.98,y,1.94,2.4,false);
  panel(F,a,b,42.19,y+.99,y+1.07,DARK,K.metal);
  if(far) return;
  for(let j=0;j<3;j++) panel(F,a,b,42.19,y+.28+j*.21,y+.316+j*.21,DARK,K.metal);
  for(let t=a+.15;t<b;t+=1.36) panel(F,t-.031,t+.031,42.2,y-.21,y+1.04,DARK,K.metal);
}

// From the eastern car park, on the low side of the site. u decreases
// towards the practice hall in this view.
export function east(frame,marks,far) {
  const F=frame.sub(0,0,0,Math.PI/2);
  box(F,-36.5,31.8,31,39.9,bottom(F),15.54,0xc0bbb3);
  box(F,-36.65,31.94,31,42.35,15.04,15.71,WHITE,K.plaster,true);
  let prev;
  for(const [a,b] of EAST_BAYS) {
    const mid=(a+b)/2, v=a===-6.4?43.2:42.15;
    box(F,a,b,39.84,v,bottom(F),15.11,WHITE);
    panel(F,a,b,v+.025,bottom(F),1.42,0x82736a);
    if(prev!=null) {
      for(const y of [2.91,6.99,11.56]) balcony(F,prev,a,y,far);
      const x=(prev+a)*.5;
      if(a>15 || a===-6.4) door(F,x,39.96,sill(F,x,39.96),2.6,2.61,false);
    }
    prev=b;
    if(a===-6.4){
      const ground=sill(F,mid,v+.06);
      door(F,mid,v+.06,ground,3.3,2.73,!far);
      sign(F,marks,'VSTUP VÝCHOD',mid,v+.18,ground+2.31,2.76,.55);
      for(const y of [2.91,6.99,11.56]) {
        panel(F,mid-1.51,mid+1.51,v+.04,y,y+2.9,FRAME);
        door(F,mid,v+.08,y+.02,2.88,2.51,false);
        panel(F,a,b,v+.11,y+.95,y+1.03,DARK);
      }
    } else if(a===-21 || a===8.6) {
      for(const y of [2.1,4.52,8.48,14.4]) {
        panel(F,mid-1.91,mid+1.91,v+.03,y-.08,y+.53,FRAME);
        pane(F,mid-1.83,mid+1.83,v+.06,y,y+.46,4,1);
      }
      name(F,'E enteria',mid,v+.1,10.72,1.42);
      name(F,'arena',mid+1.72,v+.1,9.52,1.07);
      sign(F,marks,'DYNAMO PARDUBICE',mid,v+.13,6.85,5.49,2.28,0xf5efe4,0xa41f2e);
    } else {
      panel(F,b-2.45,b-.83,v+.03,1.6,12.84,FRAME);
      pane(F,b-2.37,b-.91,v+.08,1.71,12.74,1,7);
      panel(F,mid-3.1,mid+1.44,v+.04,3.42,12.35,0xb31323,K.plaster);
      sign(F,marks,'HOCKEYTOWN',mid-.84,v+.09,6.8,4.48,1.2,0xb31323);
      sign(F,marks,'PARDUBICE',mid-.84,v+.09,8.1,4.48,1.08,0x202231);
      if(!far) panel(F,mid-2.65,mid+.92,v+.09,5.65,5.78,RIM);
    }
  }
}

function curtain(F,points,far) {
  for(let i=0;i<points.length-1;i++) {
    const [S,w]=along(F,points[i],points[i+1]);
    pane(S,-w,w,.043,3.79,10.72,2,4,0x4f7285,i%4===0?.12:.03);
    if(!far) {
      panel(S,-w,-w+.07,.08,3.68,10.8,DARK,K.metal);
      panel(S,-w,w,.07,6.45,6.59,STEEL,K.metal);
    }
  }
}

export function west(frame,marks,far) {
  const F=frame.sub(0,0,0,-Math.PI/2);
  curtain(frame,SW,far);
  curtain(frame,NW,far);
  for(const [a,b,v,h] of WEST_BAYS) {
    box(F,a,b,37.34,v,6.1,h,WHITE,K.plaster,true);
    panel(F,a,b,v+.04,6.11,6.28,0x7d7774,K.metal);
    box(F,a-.04,b+.04,37.3,v+.12,h-.14,h+.04,0xc4c2b9,K.metal);
  }
  box(F,24.7,37.3,34.49,37.7,6.1,11.55,WHITE,K.plaster,true);
  for(const [x,d] of WEST_POSTS) {
    box(F,x-.28,x+.28,d-.28,d+.28,2.16,6.11,0xb8b3a9);
  }
  panel(F,-34.2,24.7,37.73,2.3,6.06,0x918b84);
  panel(F,24.7,37.1,34.58,2.3,6.06,0x918b84);
  for(const x of [-26,-4.5,4.5,15,28]) {
    if(x===-26 || x===28) {
      pane(F,x-3.45,x+3.45,x===28?34.64:37.79,4.42,5.18,5,1);
    } else {
      door(F,x,37.8,sill(F,x,37.8),3.6,2.75,!far);
      sign(F,marks,'VSTUP',x,37.88,5.88,2.15,.42);
    }
  }
  for(const [a,b,v,h] of [[-34.4,-31.6,41.1,11.63],[-16,-13,41.3,14.93],
    [-9,-7.2,41.3,12.1],[-1.3,1.3,41.3,12.1],[7.2,9,41.3,12.1],
    [16.4,19.95,41.3,15.08],[20.1,24.68,41.2,11.66],[34,37,37.7,11.46]]) {
    panel(F,a,b,v+.04,6.24,h,FRAME,K.plaster);
    pane(F,a+.13,b-.13,v+.08,6.38,h-.14,Math.round((b-a)/1.2),3,0x466176,.08);
    if(!far) panel(F,a,b,v+.11,8.78,8.9,FRAME);
  }
  // Southwest return with a glass corner and solid projecting advertising bay.
  panel(F,25,33.94,37.78,6.4,11.1,WHITE);
  if (!far) {
    for(const x of [25.1,33.72]) box(F,x-.07,x+.07,37.74,37.89,6.18,11.52,RIM,K.metal);
    for(const x of [26,28,30]) {
      box(F,x-.12,x+.12,37.76,38.16,6.55,6.7,STEEL,K.metal,true);
      panel(F,x-.1,x+.1,38.18,6.55,6.69,RIM,K.plaster,.46);
    }
  }
  for(const [x,v,turn] of [[-34.5,41.1,-1],[24.7,41.2,1]]) {
    const S=F.sub(x,(37.7+v)*.5,0,turn*Math.PI/2),w=(v-37.7)*.5;
    panel(S,-w,w,.06,6.24,11.65,FRAME);
    pane(S,-w+.1,w-.1,.1,6.38,11.48,3,3,0x466176,.08);
    if(!far) panel(S,-w,w,.13,8.78,8.9,FRAME);
  }
  if(!far) {
    for(let i=0;i<11;i++) {
      const x=-12.3+i*2.7;
      panel(F,x-.21,x+.21,41.36,14.47,14.58,STEEL,K.metal);
    }
  }
}

export function north(frame,marks,far) {
  const F=frame.sub(0,0,0,Math.PI);
  const E=frame.sub(0,0,0,Math.PI/2);
  box(F,-30.2,-15.7,62.4,75.8,bottom(F),4.4,SHADE);
  box(F,-29.5,-15.7,45,62.4,bottom(F),11.7,WHITE);
  box(F,-16,15.8,40,53,4.1,12.8,RIM);
  for(const x of [-26.6,-19.35]){
    panel(F,x-3.1,x+3.1,75.84,bottom(F),3.7,DARK);
    panel(F,x-2.94,x+2.94,75.88,sill(F,x,75.88),3.52,0x969da0,K.slats);
    pane(F,x-2.6,x+2.6,75.93,1.85,2.38,6,1);
  }
  const service=sill(F,-11.9,81.06);
  door(F,-11.9,81.06,service,2.65,2.75,!far);
  sign(F,marks,'DYNAMO',-11.9,81.09,service+3.38,3.75,.78);
  for(const y of [1.01,4.52,8.02]){
    for(const x of [-6.6,-3.15]) pane(F,x-1.21,x+1.21,75.86,y,y+1.62,2,1,0x546a76,.16,false);
    if (y>1.1) pane(F,-14.5,-9.6,81.07,y,y+1.62,4,1,0x456473,.17,false);
    if(y<8) pane(F,-28.61,-16.3,62.45,y+3.75,y+5.25,8,1,0x405668,.08,false);
  }
  for(let i=6;i<OFFICE.length-1;i++) {
    const [S,w]=along(frame,OFFICE[i],OFFICE[i+1]);
    if(w<1.1)continue;
    for(const y of [1.15,4.47,7.84]) pane(S,-w+.18,w-.18,.055,y,y+1.91,Math.round(w),1);
  }
  for (const y of [1.05,4.75,8.39,11.67]) {
    for(let i=0;i<9;i++){
      const x=34.34+i*3.23;
      pane(E,x-1.12,x+1.12,37.96,y,y+1.65,2,1,0x4b6376,i%4?.04:.24,false);
    }
    for(const x of [-35.8,-32.2]) pane(F,x-1.1,x+1.1,62.46,y,y+1.65,2,1);
  }
  sign(E,marks,'PARDUBICE   MĚSTO SPORTU',47,38.04,10.87,22,1.61);
  sign(E,marks,'#HOCKEYTOWN',47,38.04,7.97,22,1.63);
  if(!far) {
    for (const [a,b,v,h] of [[-15.7,-8.8,81,10.7],[-8.8,-1,75.8,10.7],
      [-30.2,-15.7,75.8,4.4],[-37.9,-29.5,62.4,13.7]]) {
      box(F,a-.1,b+.1,v-.16,v+.18,h-.14,h+.02,RIM,K.metal);
      box(F,a+.24,a+.37,v-.01,v+.16,bottom(F),h-.13,STEEL,K.metal);
      if(h>5) for(const y of [4.52,8.02]) panel(F,a,b,v+.1,y-.09,y,STEEL,K.metal);
    }
    for(const x of [-14.45,-9.41]) {
      panel(F,x-.47,x+.47,81.07,.62,1.85,DARK,K.slats);
    }
    for (const x of [38.4,51.25]) box(E,x-.16,x+.16,37.83,38.12,.1,13.7,RIM,K.metal);
    box(E,31.7,62.55,37.89,38.08,13.58,13.84,RIM,K.metal);
    box(F,-15.8,15.83,52.99,53.15,12.59,12.93,RIM,K.metal);
  }
}
