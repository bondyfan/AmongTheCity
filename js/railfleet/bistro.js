import { sides, steel, rubber, charcoal } from './geometry.js';

const porcelain=0xf2eee4, alloy=0xb6b9b8, navy=0x284560;

function vessel(b,x,y,z,profile,color) {
  const ring=([h,r])=>Array.from({length:12},(_,i)=>[x+Math.sin(i*Math.PI/6)*r,y+h,z+Math.cos(i*Math.PI/6)*r]);
  for(let i=1;i<profile.length;i++) b.strip(color,ring(profile[i-1]),ring(profile[i]),true);
  const lip=ring(profile.at(-1));
  for (let i=1;i<lip.length-1;i++) b.face(color,lip[0],lip[i],lip[i+1]);
}

export function buffet(k,s,bay,i) {
  const {b,glow,labels}=k, {centre:x,step}=bay;
  const rail=s.family==='railjet', pend=s.family==='pendolino';
  const face=rail?0x6a3730:pend?0x21435a:0x9b8270;
  b.box(x,0.65,-0.947,step,0.96,0.809,face);
  b.box(x,1.15,-0.948,step,0.074,0.858,porcelain);
  b.box(x,0.267,-0.521,step,0.141,0.049,steel);
  b.box(x,1.048,-0.535,step,0.129,0.048,porcelain);
  glow.box(x,1.112,-0.508,step,0.038,0.019,0xffddb5);
  b.box(x,2.035,-0.968,step,0.423,0.69,porcelain);
  b.box(x,2.103,-0.612,step,0.085,0.025,0x555b5a);
  for(let j=0;j<14;j++) b.box(x+(j-6.5)*step/14,2.103,-0.59,0.03,0.088,0.02,alloy);
  glow.box(x,1.824,-0.882,step-0.14,0.034,0.166,0xffedcd);
  if(i===1) {
    b.box(x,1.492,-1.301,step,0.69,0.069,0x4f5656);
    b.box(x,1.465,-0.998,0.654,0.517,0.436,charcoal);
    b.box(x,1.597,-0.772,0.603,0.152,0.113,steel);
    b.box(x,1.203,-0.847,0.649,0.031,0.383,steel);
    for(const d of sides) {
      const px=x+d*0.134;
      b.box(px,1.486,-0.742,0.059,0.109,0.064,steel);
      b.disc(px,1.602,-0.709,0.062,0.062,0x86bba1);
      vessel(b,px,1.223,-0.738,[[0,0.036],[0.079,0.057],[0.101,0.057]],porcelain);
    }
    for(let j=0;j<5;j++) {
      const px=x+0.444+j*0.131;
      vessel(b,px,1.191,-1.059,[[0,0.051],[0.172,0.051],[0.208,0.024],[0.28,0.022]],j%2?0x3e6a56:0x7d4d33);
      vessel(b,px,1.235,-1.059,[[0,0.052],[0.08,0.052]],0xe6dbad);
    }
    labels.add(rail?'BISTRO':'RESTAURANT',x,0.733,-0.523,1.339,0.231,porcelain,1);
  } else {
    b.box(x,1.505,-0.984,step-0.018,0.65,0.68,porcelain);
    b.box(x,1.501,-0.633,0.912,0.567,0.052,steel);
    labels.add('menu',x,1.501,-0.598,0.866,0.523,0xffffff,1);
    labels.add(rail?'rail':'symbol',x,0.717,-0.532,rail?0.913:0.539,0.295,porcelain,1);
  }
  if (rail) {
    b.box(x,1.047,1.31,step,0.08,0.094,charcoal);
    vessel(b,x,0.176,0.938,[[0,0.171],[0.039,0.15],[0.081,0.049],[0.891,0.049]],alloy);
    vessel(b,x,1.064,0.938,[[0,0.358],[0.043,0.359]],0xd7dcd5);
  } else {
    b.box(x,0.981,1.104,step,0.072,0.503,pend?alloy:0xb49375);
    for(const d of sides) {
      b.box(x+0.52*d,0.465,0.79,0.062,0.61,0.062,steel);
      b.box(x+0.52*d,0.782,0.79,0.387,0.114,0.389,navy);
    }
  }
  if(i!==1){
    const y=rail?1.113:1.021;
    vessel(b,x,y,1.043,[[0,0.086],[0.015,0.101]],porcelain);
    vessel(b,x,y+0.012,1.043,[[0,0.036],[0.082,0.054]],porcelain);
    vessel(b,x,y+0.094,1.043,[[0,0.044],[0.001,0.044]],rubber);
  }
}
