import { K, prism } from '../../landmarkskit.js';
import { along, box, door, pane, panel, sign } from '../detail.js';
import { frame, paving } from './plan.js';

// White training hall, the chamfered ends of the rink, and the low
// southern plant room are three separate outlines in the map.
const sides=[[55.3,16.4],[108.8,16.4],[108.9,20.45],[118,33],[118,47.1],
  [108.8,61.05],[55.75,61.76],[48.3,50.43],[48.3,30.36],[55.3,20.14]];
const base=0x9b9c9b,white=0xe0e2e0,tin=0xbfc6cc;
function build(k,f,l,ctx,far=false) {
  const F=frame(k);
  const x0=55.05,x1=109.07;
  const section=(t,x,extra=0)=>F.P(x,38.94+t*22.83,12.6-4.48*t*t+extra);
  const slices=far?6:14;
  for(let i=0;i<slices;i++) {
    const a=2*i/slices-1,b=2*(i+1)/slices-1;
    k.set(i%2?0xc0cbd2:0xbfc9d0,K.metal);
    k.quad(section(a,x0),section(a,x1),section(b,x1),section(b,x0),0,1,0);
    for(const [x,side] of [[x0,-1],[x1,1]]) {
      const [nx,nz]=F.dir(side,0);
      k.set(white,K.clad);
      k.quad(section(a,x),section(b,x),F.P(x,38.94+22.83*b,7.88),F.P(x,38.94+22.83*a,7.88),nx,0,nz);
    }
    if(!far)for(let j=0;j<=12;j++) {
      const u=x0+.15+(x1-x0-.3)*j/12;
      k.set(0x899aa3,K.metal);
      k.quad(section(a,u,.034),section(a,u+.09,.034),section(b,u+.09,.034),section(b,u,.034),0,1,0);
    }
  }
  for(const [x,z,r] of [[x0,38.94,-1],[x1,38.94,1]]) {
    const G=F.sub(x,z,0,r*Math.PI/2);
    panel(G,-17.5,17.5,.04,8,8.35,base,K.clad);
    if(!far)for(let i=-3;i<=3;i++)panel(G,i*4.3-.045,i*4.3+.045,.045,8.3,12.5-i*i*.166,0xb7bdbe,K.clad);
  }
  k.set(tin,K.metal);
  k.cap(sides.map(p=>F.xz(...p)),[],8.03);
  for(let i=0;i<sides.length;i++) {
    const [G,w]=along(F,sides[i],sides[(i+1)%sides.length]);
    panel(G,-w,w,0,-1,3.8,base,K.stone);
    panel(G,-w,w,0,3.8,8.14,white,K.panel);
    panel(G,-w,w,.043,7.88,8.14,0x899497,K.metal);
    if(i===0||i===5) {
      for(let j=0;j<4;j++) {
        const u=(j-1.5)*13.05;
        panel(G,u-5.8,u+5.8,.065,5.72,6.85,0x758993,K.clad);
        if(!far)pane(G,u-5.72,u+5.72,.092,5.8,6.76,8,1,0x618090,.12);
      }
    }
    if(i===3) {
      door(G,0,.1,.15,2.4,2.8,!far);
      sign(G,ctx?.marks,'MALÁ HALA',0,.19,3.47,5.5,.76,0x263e56);
      box(G,-2.62,2.62,0,1.43,3.93,4.12,tin,K.metal,true);
    } else if(!far && w>4.5) {
      for(let j=-w+2.4;j<w-1;j+=4.5)box(G,j-.08,j+.08,0,.134,.18,7.83,0xd1d4d1,K.metal);
    }
  }
}

function annex(k,f) {
  const F=frame(k);
  k.set(0xcbcbc5,K.stone);
  k.ringWalls(f.o,-1,4.24);
  k.set(0x969da0,K.metal);
  k.cap(f.o,[],4.24);
  const g=F.sub(82.31,64.04,0,-.0067);
  panel(g,-26.5,26.5,.115,3.84,4.32,tin,K.metal);
  for(let i=0;i<8;i++) {
    const x=(i-3.5)*6.21;
    panel(g,x-1.52,x+1.52,.149,2.34,3.42,0x37484e,K.slats);
    for(let n=0;n<6;n++)panel(g,x-1.52,x+1.52,.17,2.4+n*.17,2.454+n*.17,0x7d898a,K.metal);
  }
  door(g,0,.17,k.rel(...g.xz(0,.17))+.115,1.92,2.36);
}

function bistro(k,f,l,ctx) {
  k.set(0xd0cec6,K.plaster); k.ringWalls(f.o,-.35,4.28);
  k.set(0x777e81,K.metal); k.cap(f.o,[],4.28);
  const G=frame(k).sub(117.91,23.26,0,Math.PI/2);
  panel(G,-2.23,2.23,.04,.16,3.62,0x3f454a,K.metal);
  door(G,-.96,.07,.17,1.7,2.57);
  pane(G,.14,2.02,.087,.92,2.71,2,1);
  sign(G,ctx?.marks,'BISTRO ARÉNA',0,.16,3.13,4.31,.69,0x783332);
  box(G,-2.26,2.26,0,2.05,3.65,3.93,0x687075,K.metal,true);
}

export const rink=[
  {id:'pardubice-practice',at:[1035.39,-899.78],kind:'civic',area:2778,r:2,tol:.06,top:8,
    wordmarks:true,build,paving,shellModel:{build:(k,f,l)=>build(k,f,l,null,true)},
    solids:f=>[prism(f,8),{ring:frame(null).ring(55.31,108.8,21,56),bot:8,top:11.54}]},
  {id:'pardubice-practice-plant',at:[1033.12,-876.65],area:233.17,r:1,tol:.08,top:4.24,build:annex},
  {id:'pardubice-practice-link',at:[1063.44,-876.57],area:23.79,r:.8,tol:.09,top:4.24,
    build(k,f){k.set(0xc8cacb,K.clad);k.ringWalls(f.o,-.8,4.24);k.cap(f.o,[],4.24);}},
  {id:'pardubice-bistro',at:[1068.42,-914.21],area:107.39,r:1,tol:.08,top:4.28,wordmarks:true,build:bistro},
  {id:'pardubice-bistro-roof',at:[1072.36,-911.04],area:14.26,r:.8,tol:.08,kind:'roof',
    top:3.93,bot:3.65,build(){}},
];
