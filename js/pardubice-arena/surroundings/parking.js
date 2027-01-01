import { K } from '../../landmarkskit.js';
import { box, pane, panel, sign } from '../detail.js';
import { frame, garageLanes, islands } from './plan.js';

const concrete=0xaaa79f, glass=0x45535b, zinc=0xcdd4d6;
const north=13.38, deck=4.23, roof=13.36;
const wings=[
  [135.5,193.36,north,30.23],
  [138.7,190.2,30.23,46.36],[135.41,190.2,46.36,65.19],
];
// Entrance aisles end at a covered turn-around with parking either side.
// The upper screened storeys are an exterior, with no simulated ramp.
const rooms=[
  [135.5,155.55,north,19.5],[173.33,193.36,north,19.5],
  [135.5,136.02,19.5,30.23],[192.84,193.36,19.5,30.23],
  [138.7,139.23,30.23,46.36],[189.68,190.2,30.23,46.36],
  [135.41,190.2,44,65.19],
];
const piers=[145.5,153.3,...islands,176.7,184.5];
function solids() {
  const F=frame(null),out=[];
  for(const p of rooms)out.push({ring:F.ring(...p),bot:-1,top:deck});
  for(const p of wings)out.push({ring:F.ring(...p),bot:deck,top:roof});
  for(const x of piers)for(const z of [25,38.8])out.push({ring:F.ring(x-.23,x+.23,z-.23,z+.23),bot:0,top:deck});
  for(const u of islands)out.push({ring:F.ring(u-.22,u+.22,8.23,8.77),bot:0,top:4.25});
  return out;
}

function screen(G,x0,x1,y0,y1,far) {
  const w=x1-x0;
  panel(G,x0,x1,0,y0,y1,zinc,K.metal,.095);
  panel(G,x0,x1,.026,y0,y0+.11,0x697176,K.metal);
  panel(G,x0,x1,.026,y1-.12,y1,0xe1e1dc,K.metal);
  if (far) return;
  // Projecting ribs on the silver sheet, with the wider shadows of its
  // supporting uprights. Keep the red edge clear on the street elevation.
  for(let x=x0+.67;x<x1-1.42;x+=3.8) {
    panel(G,x,x+1.26,.016,y0+1.36,y0+1.52,0xc0c7ca,K.metal,.69);
    panel(G,x+.13,x+1.11,.016,y0+1.55,y0+1.91,0xcccfd4,K.metal,.29);
  }
  const n=Math.ceil(w/.255);
  for(let i=0;i<n;i++) {
    const x=x0+(i+.5)*w/n;
    panel(G,x-.04,x+.04,.035,y0+.11,y1-.12,i%16===0?0x656e73:0x949fa5,K.metal);
  }
}
function elevation(G,width,far) {
  const a=-width/2,b=width/2;
  panel(G,a,b,-.31,deck,roof,0x2d3539,K.metal);
  screen(G,a,b,deck,7.99,far);
  screen(G,a,b,9.34,roof,far);
  const bays=Math.ceil(width/5.45),w=width/bays;
  for(let i=0;i<bays;i++) {
    const x=a+i*w;
    panel(G,x,x+.32,-.085,7.98,9.36,concrete,K.stone);
    panel(G,x+.46,x+w-.15,-.26,9.13,9.24,0xfff9df,K.metal,.87);
  }
  G.k.set(0x91908a,K.metal);
  G.flat(a,b,-.32,.01,9.34,false);
}

function shop(G,x0,x1,far) {
  const n=Math.ceil((x1-x0)/5.2);
  for(let i=0;i<n;i++) {
    const x=x0+i*(x1-x0)/n,w=(x1-x0)/n;
    pane(G,x+.19,x+w-.12,.04,.46,4.14,3,2,glass,.36,false);
    if(!far)box(G,x-.12,x+.19,-.12,.21,.08,4.21,0xc3bfb5,K.stone);
  }
}

function inside(F,marks) {
  const k=F.k;
  // Local terrain is almost flat but the east side rises by 20 cm.
  for(let z=12.9;z<44;z+=3) {
    const a=z<30?135.9:139,b=z<30?193:190;
    const P=(u,v)=>F.P(u,v,k.rel(...F.xz(u,v))+.093);
    k.set(0x757675,K.plaster);
    for(let x=a;x<b;x+=3){
      const u=Math.min(x+3,b),v=Math.min(z+3,44);
      k.quad(P(x,z),P(u,z),P(u,v),P(x,v),0,1,0);
    }
  }
  k.set(0xe4e1d8,K.metal);
  const stripe=(u,l,r)=>{
    const y=k.rel(...F.xz(u,(l+r)/2))+.162;
    F.flat(u-.055,u+.055,l,r,y);
  };
  for(let i=0;i<=18;i++)stripe(140.3+i*2.6,38.8,43.89);
  for (const x of piers)for(const z of [25,38.8]) {
    box(F,x-.23,x+.23,z-.23,z+.23,-.52,deck,concrete,K.stone);
    box(F,x-.245,x+.245,z-.245,z+.245,1.52,1.68,0xac3032,K.clad);
  }
  for(const x of piers)for(const z of [22.1,31.8,41.55]){
    k.set(0xfdf6dc,K.metal).gl=.88;
    F.flat(x-1.42,x+1.42,z-.13,z+.13,deck-.09,false);
  }
  const back=F.sub(165,43.94,0,Math.PI);
  panel(back,-25,25,.03,1.21,1.63,0x973542,K.clad);
  sign(back,marks,'VÝJEZD',0,.08,2.52,5.4,1.18,0x34485d);
  for(const [i,x] of garageLanes.entries()) {
    const gate=F.sub(x,north,0,Math.PI);
    panel(gate,-1.66,1.66,.08,3.54,4.25,0x212629,K.metal);
    panel(gate,-.72,.72,.126,3.76,4.03,i<2?0xd33032:0x34ce7b,K.metal,.74);
  }
}

function build(k,f,l,ctx,far=false) {
  const F=frame(k), marks=ctx?.marks;
  for(const p of rooms)box(F,...p,-.75,deck,concrete,K.panel);
  for(const [a,b,c,d] of wings) {
    box(F,a,b,c,d,deck,roof,0x495158,K.metal,true);
    k.set(0x929498,K.plaster);
    F.flat(a,b,c,d,roof+.017);
  }
  // Opposite faces of the same three offset volumes. The middle section
  // steps back by 3.2 m to expose the side returns.
  for(const [l,r,b,f] of [[135.5,193.36,north,30.23],[138.7,190.2,30.23,46.36],[135.41,190.2,46.36,65.19]]) {
    elevation(F.sub(l-.355,(b+f)/2,0,-Math.PI/2),f-b,far);
    elevation(F.sub(r+.355,(b+f)/2,0,Math.PI/2),f-b,far);
  }
  const front=F.sub(162.8,65.55),rear=F.sub(164.43,north-.356,0,Math.PI);
  elevation(front,54.77,far);
  elevation(rear,57.86,far);
  shop(front,-27.1,27.1,far);
  for(const [x,a] of [[135.36,-1],[190.25,1]]) {
    const G=F.sub(x,55.8,0,a*Math.PI/2);
    shop(G,-9.17,9.17,far);
    sign(G,marks,'arena parking',-a*5.34,.51,5.04,7.56,1.12,0xd1d4d4,0x23282a);
  }
  k.floodFn=()=>1;
  panel(front,-27.36,27.36,.063,4.34,4.94,0xd90e20,K.metal,.085);
  k.floodFn=null;
  sign(rear,marks,'arena parking',0,.125,6.12,12,2.03,0x42494d);
  for(const side of [-1,1])sign(rear,marks,side>0?'VÝJEZD':'VJEZD',side*4.3,.118,4.69,5.76,.86,0x293950);
  box(F,135.52,193.36,13.4,29.8,roof+.02,roof+1.1,0xa2a3a0,K.panel);
  if (far)return;
  inside(F,marks);
  for(let i=0;i<20;i++) {
    const x=138.7+i*2.6;
    k.set(0xe8e5d7,K.plaster);
    F.flat(x,x+.107,34,39.1,roof+.055);
    F.flat(x,x+.107,53,58.1,roof+.055);
  }
}
export const parking={
  id:'pardubice-arena-parking',name:'arena parking',kind:'parking',
  at:[1116.31,-891.36],area:2839,r:3,tol:.08,top:roof,reach:6,wordmarks:true,
  solids,build,shellModel:{build:(k,f,l)=>build(k,f,l,null,true)},
};
