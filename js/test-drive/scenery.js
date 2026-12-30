import { Batch, signs, random, WHITE, RED, BLUE, NAVY, MINT } from './mesh.js';
import { FINISH, GATE, LIMIT } from './course.js';
import { roof, stand, tower } from './site.js';

const steel=0x9caab5, concrete=0xa3a5a7;
const accents=[RED,BLUE,WHITE,BLUE];

// Broken lines of Lombardy poplars shelter the two straights. Keep gaps
// between groups for views of the fields and the approach from the north.
function shelterbelt(batch,y) {
  const rand=random(134);
  const leaves=[0x4c782f,0x598238,0x3f672d,0x537033,0x628642];
  const tree=(x,z)=>{
    const b=y(x,z)-.7,h=8+rand()*11,r=1.6+rand()*2.2;
    batch.box(x,b+h*.23,z,.51,h*.5,.51,0x624b3c);
    const lean=rand()*1.8-1;
    const profile=[[.21,.34],[.39,1],[.71,.73],[1,.06]];
    const col=leaves[Math.floor(rand()*leaves.length)];
    function ring(i) {
      const angle=Math.PI*i/3;
      return profile.map(([a,rad])=>[x+Math.cos(angle)*r*rad+lean*a,b+h*a,z+Math.sin(angle)*r*rad]);
    }
    let prev=ring(0);
    for(let i=1;i<=6;i++) {
      const next=ring(i);
      for(let j=0;j<3;j++)batch.quad(prev[j],prev[j+1],next[j+1],next[j],col);
      prev=next;
    }
  };
  for(const sign of [-1,1]) {
    for(let z=-313;z<313;z+=7+rand()*3)if(rand()>.15)tree(sign*(498+rand()*12),z);
    for(let x=-482;x<482;x+=7+rand()*3) {
      if(sign<0 && Math.abs(x-GATE)<34 || rand()<.19)continue;
      tree(x,sign*(328+rand()*14));
    }
  }
}

export function scenery(group,plan) {
  const {height:y,course}=plan;
  const props=new Batch(),lit=new Batch(null,false),boards=signs(),sign=boards.put;
  const box=props.box.bind(props),lamp=lit.box.bind(lit);
  const rand=random();
  function pits({x,z,w,d}) {
    const b=y(x,z);
    box(x,b+2,z,w,5.5,d,NAVY);
    box(x,b+7,z+1,w,4,d-1,0x354c5f);
    box(x,b+9.2,z-2,w+2,.5,d,WHITE);
    box(x,b+4.9,z-2,w+2,.5,d+2,WHITE);
    for(let i=0;i<16;i++) {
      const px=x-w/2+(i+.5)*w/16;
      box(px,b+1.9,z-9.52,8.35,3.8,.12,0x697884);
      for(let j=0;j<6;j++)box(px,b+.3+j*.58,z-9.61,8.3,.055,.05,steel);
      box(px,b+4.23,z-9.6,9.3,.8,.2,accents[i%4]);
      box(px,b+6.85,z-7.7,.32,3.55,.8,WHITE);
      box(px,b+7,z-7.68,9.35,.15,.65,steel);
      lamp(px,b+4.61,z-11,6,.12,.32,0xffe6b6);
      if(i%3===0) {
        box(px,b+11.1,z-8,.1,4,.1,WHITE);
        box(px+1.5,b+12.2,z-8,3,1.45,.09,accents[i%4]);
      }
    }
    for(let i=0;i<4;i++)sign(i%3,x-59+i*39,b+5.25,z-8.3,25,2.4,0,-1);
    sign(4,x+32,b+9.4,z-8.5,26,2.8,0,-1);
    const t=tower,ty=y(t.x,t.z);
    box(t.x,ty+7.5,t.z,t.w,16,t.d,0x20394b);
    for(let i=0;i<5;i++) {
      box(t.x,ty+3*i+2.7,t.z,16,.6,19,WHITE);
      box(t.x-5.3,ty+3*i+1.2,t.z-8.7,1.4,3.1,.8,RED);
    }
    sign(7,t.x,ty+15.2,t.z-9.1,15,2.9,0,-1);
    box(t.x,ty+17.8,t.z,.16,7,.16,steel);
    lamp(t.x,ty+21.4,t.z,.5,.5,.5,RED);
  }
  function tribune(x,z,w,side) {
    const base=y(x,z);
    for(let i=0;i<11;i++) {
      const z0=z+side*(10-i*1.8);
      box(x,base+i*.34,z0,w,2+i*.68,1.9,concrete);
      for(let n=0;n<w/3-1;n++) {
        const px=x-w/2+2+n*3;
        if(n%7===0)continue;
        const col=accents[(Math.floor(n/7)+Math.floor(i/4))%4];
        box(px,base+1.4+i*.68,z0,2.85,.85,1.1,col);
        if(rand()<.6) {
          box(px+.55,base+2+i*.68,z0+.35*side,.55,.69,.45,[0x192139,0xe68c34,0x58668f,0x523331][n%4]);
          box(px+.55,base+2.5+i*.68,z0+.35*side,.35,.36,.33,0xbf9375);
        }
      }
    }
    for(let xx=-w/2+1;xx<w/2;xx+=11) {
      box(x+xx,base+6.5,z-side*9,.52,14,.62,NAVY);
      box(x+xx,base+12.5,z,.5,.55,26,steel);
      lamp(x+xx,base+12.2,z+side*9,4,.18,.65,0xfff0cf);
    }
    box(x,base+13,z,w+2,.5,26,0xd1d8dd);
    box(x,base+12.8,z+side*13,w+2,.9,.16,BLUE);
    for(let i=0;i<Math.floor(w/25);i++)sign(i%3,x-w*.5+14+i*25,base+9.45,z-side*8,23,2.3,0,side);
  }
  function bridge(s,type) {
    const {x,z,nx,nz}=course.point(s);
    const h=y(x,z);
    for(const k of [-1,1]) {
      box(x+nx*k*11,h+3,z+nz*k*11,1.2,8.6,1.2,NAVY);
      box(x+nx*k*11,h+1,z+nz*k*11,1.45,3,1.45,RED);
      if(s!==0)plan.walls.push({x:x+nx*k*11,z:z+nz*k*11,rx:.7,rz:.7,h:8});
    }
    box(x,h+7,z,23.2,2.75,1,NAVY,nx,nz);
    lamp(x,h+5.65,z,22,.12,1,MINT,nx,nz);
    sign(type,x-nz*.52,h+5.8,z+nx*.52,22.95,2.5,-nz,nx);
    sign(2,x+nz*.52,h+5.8,z-nx*.52,22.95,2.5,nz,-nx);
    if(!s) {
      box(x,h+5,z,1,1.2,5.6,0x10141b);
      for(let i=-2;i<=2;i++)lamp(x-.54,h+5,z+i,.12,.59,.56,0x00ff74);
    }
  }
  function frame(x,z,w,dx,dz,bars) {
    const n=Math.ceil(w/8),step=w/n;
    for(let i=0;i<n;i++) {
      const a=x+dx*(i+.5)*step,b=z+dz*(i+.5)*step,base=y(a,b);
      box(a,base+.34,b,step+.1,1.5,.9,accents[Math.floor(i/3)%4],dx,dz);
      if(bars) {
        box(a,base+1.75,b,.13,2.9,.13,steel);
        for(let j=0;j<3;j++)box(a,base+1.45+j*.8,b,step,.09,.09,steel,dx,dz);
      }
    }
  }
  pits(roof);
  tribune(stand.x,stand.z,stand.w,1);
  tribune(-39,288,85,-1);
  plan.walls.push({x:-39,z:288,rx:42.5,rz:11,h:13});
  bridge(0,0);
  bridge(course.length/3,5);
  bridge(course.length*2/3,6);
  frame(-222,-229.5,220,1,0,true);
  frame(-212.5,-255,205,1,0,true);
  for(const z of [-230.01,-254.49])for(let i=0;i<14;i++)sign(i%3,-205+i*14,193.55,z,13.8,.9,0,z<-245?1:-1);
  frame(-LIMIT.x,LIMIT.z,LIMIT.x*2,1,0,true);
  frame(-LIMIT.x,-LIMIT.z,LIMIT.x+GATE-8,1,0,true);
  frame(GATE+8,-LIMIT.z,LIMIT.x-GATE-8,1,0,true);
  for(const side of [-1,1]) {
    frame(LIMIT.x*side,-LIMIT.z,LIMIT.z*2,0,1,true);
    frame(GATE+8*side,-LIMIT.z,70,0,1,false);
    box(GATE+side*8,y(GATE,-319)+2.5,-319,1,7,1,RED);
  }
  box(GATE,y(GATE,-319)+6,-319,17,2,1,RED);
  sign(3,GATE,y(GATE,-319)+5.05,-318.45,16,1.9,0,1);
  // Stacked safety blocks follow the outer edge behind each gravel trap.
  for(const [i,{x,z,len,dx,dz}] of plan.rails.entries()) {
    const h=y(x,z);
    box(x,h+.37,z,len+.22,1.47,1.07,i%4<2?WHITE:RED,dx,dz);
    box(x,h+1.12,z,len+.25,.13,1.14,NAVY,dx,dz);
    box(x,h+.47,z,len+.23,.07,1.1,steel,dx,dz);
    if(i%14===1 || i%14===11) {
      const left=i%14===1;
      for(let j=0;j<3;j++) {
        const px=x+(j-1)*dx*3.3,pz=z+(j-1)*dz*3.3;
        const b=y(px,pz);
        box(px,b+3.6,pz,.085,7.2,.085,steel);
        box(px+dx,b+6.6,pz+dz,2.1,1.05,.08,j===1?WHITE:left?BLUE:RED,dx,dz);
      }
    }
  }
  for(const {s,side} of course.bends) {
    for(let k=0;k<4;k++) {
      const {x,z,nx,nz}=course.point(s-200+k*50,-side*10.8);
      const h=y(x,z);
      box(x,h+.5,z,.12,1.5,.12,steel);
      sign(8+k,x-.12*nz,h+.68,z+.12*nx,2.35,1.4,-nz,nx);
    }
    for(let j=0;j<6;j++) {
      const {x,z,nx,nz}=course.point(s-36+j*14,-side*22);
      const h=y(x,z);
      box(x,h+1,z,.14,2.3,.14,steel);
      const ax=side*nx*.86-nz*.51,az=side*nz*.86+nx*.51;
      sign(side===1?12:13,x+.15*ax,h+1.34,z+.15*az,5.25,1.64,ax,az);
    }
  }
  // Beacons along the shoulders and freestanding floodlight gantries.
  for(let s=20;s<course.length;s+=24)for(const side of [-1,1]) {
    const {x,z,nx,nz}=course.point(s,side*9.7);
    if(z< -215 && x<170)continue;
    const h=y(x,z);
    box(x,h+.25,z,.15,.95,.15,WHITE);
    lamp(x,h+.64,z,.17,.18,.17,side<0?RED:0xffc333);
    if(side<0 && s%120===20) {
      const p=course.point(s,-25),b=y(p.x,p.z);
      box(p.x,b+6,p.z,.24,13,.24,steel);
      box(p.x,b+12.5,p.z,4.7,1.8,.5,NAVY,nz,-nx);
      for(let i=-2;i<=2;i++)lamp(p.x+i*nz+.28*nx,b+12.5,p.z-i*nx+.28*nz,.74,1.47,.14,0xfff5df,nz,-nx);
    }
  }
  shelterbelt(props,y);
  props.mount(group,'Brno • boxy a tribuny',true);
  boards.batch.mount(group,'Brno • značení');
  lit.mount(group,'Brno • osvětlení');
}
