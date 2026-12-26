import { K } from '../landmarkskit.js';
import { circle } from '../landmarks-parts.js';
import { frame,solid,iron,light,panel,arch,strip,drum } from './architecture.js';

const cream=0xefe1c9, ashlar=0xd4c8b7, trim=0xfff0d7, terra=0xb55842;
const bronze=0x574034, copper=0x517c70, gilt=0xc89950;
export const centre=6.15, clocks=[centre-15.35,centre+15.35];
export const wings=[[-102,-67,-12.5,true],[-67,-12.35,-14,false],[24.65,79,-12,false],[79,114,-11.9,true]];
const window=(y,h,w,arch=0)=>({y,h,w,arch,hex:0x43515b,dark:true,nx:3,ny:4,glow:.55});
const portals=[-9.2,-4.6,0,4.6,9.2];
export function fantaSolids(){
  const out=wings.map(([a,b,v,end])=>solid(a,b,-35.7,v,end?17.1:11.2));
  for(const u of clocks)out.push(solid(u-3.15,u+3.15,-35.7,-8,24.25));
  out.push(solid(-6,18.3,-35.7,-8.6,23,5.75));
  // The centre leaf is open at both ends, with full height reveals.
  for(const d of [-1,1]){
    const a=centre+d*1.72,b=centre+d*12.23;
    out.push(solid(Math.min(a,b),Math.max(a,b),-35.7,-8.6,5.75));
  }
  return out;
}

function wing(f,a,b,v,end) {
  const k=f.k,H=end?17.1:11.2,n=end?9:13;
  const rows=[window(.52,5,2.55,1),window(7,2.96,2.25,1)];
  if(end)rows.push(window(11.9,3.55,1.98));
  k.set(cream);
  f.box(a,b,-35.7,v,0,H,{f:{rows,cols:n,inset:.75},b:{rows:rows.slice(0,2),cols:n},l:end?{rows,cols:5}:false,r:end?{rows,cols:5}:false});
  for(const y of [.42,6.1,H-.32,...(end?[10.85]:[])]) {
    k.set(y<1?ashlar:trim,K.stone);
    f.box(a-.09,b+.09,-35.96,v+.34,y-.21,y+.06,null,true,true);
    panel(f,a,b,v+.01,y-.38,y-.22,0x928878);
  }
  for(let i=1;i<n;i++) {
    const x=a+.75+i*(b-a-1.5)/n;
    k.set(ashlar,K.stone);
    f.box(x-.21,x+.21,v,v+.18, .5,5.8);
    k.set(trim); f.box(x-.35,x+.35,v,v+.28,5.45,5.83);
    panel(f,x-.22,x+.22,v+.02,6.2,6.66,copper);
  }
  k.set(terra,K.tile);f.roof(a,b,-35.7,v,H,H+(end?4.7:3.7),{hip0:5,hip1:5,over:.26});
  if(!end)return;
  // Raised pavilions over the former arrivals and departures halls.
  const x=(a+b)/2;
  k.set(cream); f.box(x-6,x+6,v-13,v+.42,10.95,19.65,{f:{cols:3,rows:[window(1.05,5.2,2.6,1)]}});
  k.set(trim); f.box(x-6.28,x+6.28,v-13,v+.7,19.3,19.76);
  k.set(terra,K.tile);f.pyramid(x-6.3,x+6.3,v-13,v+.65,19.76,23.2,.46);
  k.set(iron,K.metal);f.box(x-2.95,x+2.95,v-9.4,v-3,23.1,23.6);
}

function tower(f,outer) {
  const k=f.k;
  k.set(cream);f.box(-3.15,3.15,-27.7,0,0,24.2,
    {f:{cols:1,rows:[window(7.5,2.5,3.2,1),window(12,4.2,3.4),window(21.3,1.8,3.4)]},
      [outer]:{cols:7,inset:.75,rows:[window(12,4.08,1.86,1),window(18.14,3.44,2.12)]}});
  for(let i=-1;i<=1;i++)light(f,i*1.25-.44,i*1.25+.44,.025,1.8,3.55,1,2,.15);
  for(const y of [1,6.6,10.5,16.9,20.9,23.8]){
    k.set(y===10.5?ashlar:trim,K.stone);
    f.box(-3.32,3.32,-27.71,.31,y-.24,y+.13,null,true,true);
  }
  for(let i=1;i<=8;i++){
    const y=.8+i*.64;
    k.set(0xb3a99b,K.stone);f.face('f',-3.15,3.15,0,.014,y,y+.036);
  }
  for(const d of [-1,1]){
    const x=d*2.56;
    k.set(trim);f.box(x-.28,x+.28,-.05,.31,7,23.65);
    k.set(ashlar);f.box(x-.49,x+.49,0,.78,9.8,10.48);
    // Flanking stone figures and projecting corbels.
    k.lathe(...f.xz(x,.51),[[.15,7.15],[.59,8.52],[.42,9.42],[.25,9.5],[.29,9.88],[.06,10.12]],8);
    k.set(cream);strip(f,[x,7.4],[x-.85*d,9.2],.42,.25,.24);
    k.set(gilt,K.metal);f.box(x-.08,x+.08,.31,.37,11.1,16.28);
  }
  k.set(gilt,K.metal);f.box(-2.2,2.2,0,.1,17.1,20.8);
  k.set(0x736144,K.metal); f.slab(circle(0,18.95,1.68,32),.1,.19);
  k.set(0xe4ddca); f.slab(circle(0,18.95,1.5,32),.19,.21);
  const xz=f.xz(0,-3.18);
  k.set(ashlar,K.stone);
  k.lathe(...xz,[[3.28,23.9],[3.57,24.35],[3.47,24.87],[2.5,25.25],[2.5,28.95],[3.02,29.45],[3.02,29.88],[2.4,30.23]],16);
  drum(f,0,-3.18,2.56,25.12,28.97,iron,16);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,x=2.79*Math.cos(a),v=-3.18+2.79*Math.sin(a);
    k.set(cream);k.lathe(...f.xz(x,v),[[.44,24.7],[.32,25.46],[.28,28.1],[.46,28.79],[.5,29.37]],6);
    if(i%2===0)drum(f,x,v,.17,29.6,30.58,gilt,6);
  }
  k.set(0x4a5855,K.metal);
  k.lathe(...xz,[[2.44,30.2],[2.25,31.12],[1.68,31.83],[.88,32.2],[.12,32.32]],16);
  drum(f,0,-3.18,.088,32.25,34.4,gilt,6);
}

// Wilsonova. Five arched doors below a single round-headed steel window.
function gable(f){
  const k=f.k;
  k.set(cream);
  f.box(-12.2,12.2,-27.1,0,5.7,21.9,{b:{cols:5,rows:[window(2,7.5,3,1)]}},true,true);
  for(const d of [-1,1]){
    const x=d*6.96;
    k.set(ashlar);f.box(x-5.24,x+5.24,-27.1,-.38,0,5.72,
      {[d<0?'r':'l']:{cols:6,rows:[window(.87,3.9,2.9,1)]}});
  }
  k.set(0x423e3a); f.flat(-1.73,1.73,-27.18,3,.25);
  k.set(terra,K.panel);
  f.slab([[-12.22,17.9],[-12.22,21.8],[-8,22.4],[-5,24.1],[0,25.5],[5,24.1],[8,22.4],[12.22,21.8],[12.22,17.9]],-.08,.09);
  k.set(cream);f.box(-1.96,1.96,-.3,.32,23.62,26.24);
  // Shallow relief on the central shield, and stone pendants on the attic.
  k.set(0xc5ac86,K.stone);
  f.slab([[-.84,25.89],[.84,25.89],[.78,24.65],[0,24.02],[-.78,24.65]],.32,.41);
  for(const d of [-1,1]){
    k.set(trim);strip(f,[0,24.45],[d*.63,25.42],.42,.16);
    for(let i=0;i<4;i++){
      const x=d*(.87+.22*i);
      f.slab([[x,24.21+i*.28],[x+d*.37,24.56+i*.28],[x,24.95+i*.28]],.32,.43);
    }
    for(const a of [5.04,8.35]){
      const x=d*a,y=24.63-a*.32;
      f.slab([[x-.55,y],[x+.55,y],[x+.43,y-1.6],[x,y-2.02],[x-.43,y-1.6]],.1,.22);
      k.set(ashlar);f.slab(circle(x,y-.8,.36,10),.22,.29);k.set(trim);
    }
  }
  for(const d of [-1,1]){
    k.set(trim); strip(f,[d*1.9,25.5],[d*11.85,21.84],.09,.24,.14);
    f.box(d*1.95-.17,d*1.95+.17,-.06,.5,23.92,26.96);
  }
  for(let i=-3;i<=3;i++){
    const x=i*3.35,h=23.45-Math.pow(Math.abs(i),1.6)*.57;
    panel(f,x-1.27,x+1.27,.14,h-2.77,h,cream);
    for(const d of [-1,1])light(f,x+d*.49-.38,x+d*.49+.38,.18,h-2.19,h-.47,1,2,.6,0x443832);
  }
  const r=10.14,y=9.14;
  k.set(trim,K.stone);arch(f,0,y,r,.21,1.24,.23,28);
  k.set(copper,K.metal);arch(f,0,y,r-.24,.23,.26,.28,28);
  // Individual lights follow the arc, with vertical brass separators.
  for(let i=0;i<32;i++){
    const x=(i/16-1)*(r-.21),b=x+(r-.21)/16;
    const h=t=>y+Math.sqrt(Math.max(0,(r-.21)**2-t*t));
    k.set(i%4===0?0x435457:0x526266,K.glassDark); k.gl=.32;
    k.pane(f.P(x,.24,5.75),f.P(b,.24,5.75),f.P(b,.24,h(b)),f.P(x,.24,h(x)),f.nx,f.nz,1,1);
    k.set(copper,K.metal);
    f.box(x-.045,x+.045,.25,.41,5.78,h(x));
  }
  for(let i=1;i<=9;i++){
    const h=5.75+i*1.36,w=Math.sqrt((r-.21)**2-Math.max(0,h-y)**2);
    f.face('f',-w,w,.29,.29,h,h+.047);
  }
  for(const x of portals){
    const L=f.sub(x,0);
    k.set(cream);L.face('f',-2.3,2.3,0,0,0,5.76,
      {cols:1,rows:[{...window(.06,5.4,3.95,1),open:x===0,rev:.25}]});
    k.set(bronze,K.wood);arch(L,0,3.49,1.97,-.03,.17,.13,10);
    for(const d of [-1,1])L.box(1.97*d-.1,1.97*d+.1,-.18,.14,0,3.5);
    if(x===0)light(L,-1.7,1.7,-.06,3.35,4.6,4,1,.6);
    else for(const t of [-1,0,1])L.box(t-.044,t+.044,-.23,-.14,.18,3.5);
  }
  k.set(copper,K.metal);
  for(let i=0;i<=20;i++) f.box(i*1.16-11.65,i*1.16-11.55,0,3.94,5.68,5.85,null,true,true);
  for(const v of [.33,1.94,3.9])f.box(-11.75,11.75,v-.09,v+.09,5.52,5.88,null,true,true);
  for(const x of [-11.55,-6.9,-2.3,2.3,6.9,11.55]){
    const B=f.sub(x,0,0,Math.PI/2);
    B.slab([[0,.18],[-.21,.2],[-.26,3.3],[-.85,4.65],[-2.65,5.56],[-3.72,5.69],[-1.85,5.34],[0,5.04]],-.08,.08);
  }
  k.set(0x855f4d,K.metal);
  k.lathe(...f.xz(0,-13.75),[[12.35,21.89],[11.52,23.36],[8.95,24.78],[5.3,25.8],[.4,26.35],[0,26.36]],24);
}
export function buildFanta(k){
  const f=frame(k);
  k.floodFn=(_x,y)=>.18+.36*Math.min(y/18,1);
  for(const row of wings)wing(f,...row);
  for(const x of clocks)tower(f.sub(x,-8),x<centre?'l':'r');
  gable(f.sub(centre,-8.6));
  k.set(0xb9b4a9,K.paving); f.flat(-66,78,-14,-4.72,.218);
}
