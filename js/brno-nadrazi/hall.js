import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { origin } from './plan.js';

const limestone=0xf2eee3, trim=0xfffaed, shadow=0xb3a99a, iron=0x343936;
const bronze=0x50443c, copper=0x425653;
const frame=k=>new Frame(k,origin.x,origin.z,-.53,-.848);
export const portalAngle=.097;
// The generic foundation uses the low end of the plot (205.30 m). The
// frontage starts at 206.6 m and the main ridge is at 232.1 m in city LoD2.
export const plinth=1.30;
const windowRow=(y,h,w,glow=.45)=>({y,h,w,glow,dark:true,nx:2,ny:2,hex:0x56636b});

// The footprint changes bearing three times. The part under the lower
// southern roof is the glazed concourse, with a second exit to platform 1.
const wings=[
  [12.1, [[-101,2.5],[-85,13],[-66,3],[-58,-21.5],[-76,-11.5]]],
  [15.55,[[-66,3],[-60,12],[-51,7.6],[-53,3.2],[-39,.3],[-24,-3],[-16,-4],[-16,-29.9],[-35,-26.4],[-58,-21.5]]],
  [6.4,[[-40,.4],[-39.5,5.4],[-38,6.6],[-25,3.8],[-23.5,2],[-24,-3]]],
  [6.1,[[-16,-29.9],[-9.3,-30],[-9.3,1],[-16.4,1.6]]],
  [6.1,[[9.3,-8],[16.4,-7.5],[16.4,-1.7],[9.3,-.9]]],
  [15.4,[[9.3,-31.6],[52.7,-33],[52.7,-15],[9.3,-15]]],
  [11.45,[[52.7,-33],[75.4,-31.6],[75.4,-15],[52.7,-15]]],
  [11.45,[[80.6,-31.2],[95,-30.1],[93,-4.8],[80.6,-5.6]]],
  [5.6,[[52.7,-7.2],[75.4,-5.9],[75.4,-10],[52.7,-10]]],
];
const posts=[[-9.3,-5.25],[-2.65,-1.55],[1.55,2.65],[5.25,9.3]];
const shopGlass=[[16.4,29.8],[34.4,52.7]];
export function stationSolids() {
  const F=frame(null), H=F.sub(0,0,0,portalAngle);
  const out=wings.map(([top,pts])=>({top,bot:0,ring:pts.map(p=>F.xz(...p))}));
  function add(f,x,b,z,d,top,bot=0){out.push({ring:f.ring(x,b,z,d),top,bot});}
  for(const [x,b] of posts) add(H,x,b,-.72,.38,6.15);
  for(const [x,b] of shopGlass) add(F,x,b,-7.6,-7.3,5.5);
  add(F,-9.3,9.3,-30.5,-1,22.2,15);
  add(F,-16.3,-10.3,-10,-3.6,22.4,6);
  add(F,9.3,80.6,-15,-7.6,5.6,4.9);
  add(F,75.4,80.6,-31,-15,11.4,4.9);
  for(const [x,b] of [[-9.3,-4.6],[3.3,9.3]])add(F,x,b,-30.6,-26.8,15.2);
  for(const solid of out){
    solid.top+=plinth;
    if(solid.bot)solid.bot+=plinth;
  }
  return out;
}

function wing(k,F,h,points,index) {
  const ring=points.map(p=>F.xz(...p));
  const rows=[windowRow(.65,3.45,1.75,.8),{...windowRow(6.7,2.8,1.42),arch:1},windowRow(11.25,2.6,1.35)];
  k.set(limestone);
  const ledges=[];
  k.ringWalls(ring,k.terrain?-2:0,h,({len,i,a,b,nx,nz})=>{
    if(len<5||index===8) return null;
    if(h>10&&nx*F.nx+nz*F.nz>.6)ledges.push({len,a,b,nx,nz});
    return {pitch:3.58,inset:.5,seed:i+index,rows:rows.map(r=>({...r,y:r.y+(k.terrain?2:0)}))};
  });
  k.set(0x70675e,K.metal).cap(ring,[],h);
  for(const y of [.5,5.3,10.15,h-.44]){
    if(y>=h-.65&&y!==h-.44)continue;
    const edge=k.offsetRing(ring,y===h-.44?-.32:-.14);
    k.set(y===.5?shadow:trim,K.stone).ringWalls(edge,y-.18,y+.1);
    k.cap(edge,[],y+.1);
    k.cap(edge,[],y-.18,false);
  }
  // Sills and caps, in the same bays as the window grid. Only street-facing
  // walls get the relief, and each projecting shelf uses three faces.
  for(const {len,a,b,nx,nz} of ledges){
    const W=new Frame(k,(a[0]+b[0])/2,(a[1]+b[1])/2,nx,nz);
    const n=Math.max(1,Math.round((len-1)/3.58)),bay=(len-1)/n;
    for(let i=0;i<n;i++){
      const B=W.sub((i-(n-1)/2)*bay,0);
      for(const y of [6.5,9.58,11.06,13.97]){
        if(y>h-.5)continue;
        k.set(trim);
        B.face('f',-1,1,0,.24,y,y+.15);
        k.set(shadow,K.stone);
        B.flat(-1,1,0,.24,y,false);
        B.flat(-1,1,0,.24,y+.15);
      }
      if(i%3===1&&len>13) {
        k.set(0x955c44,K.brick); B.box(-.38,.38,-3.3,-2.61,h+.1,h+3.26);
        k.set(0x74554a); B.box(-.48,.48,-3.39,-2.52,h+3.26,h+3.45);
      }
    }
    for(const side of [-1,1]){
      const P=W.sub(side*(len/2-.48),0);
      k.set(trim); P.box(-.31,.31,-.02,.16,5.37,h-.5);
      P.box(-.42,.42,0,.29,h-1.09,h-.64);
    }
  }
  if(h>10){
    const inner=k.offsetRing(ring,Math.min(3.4,h*.22));
    k.set(0x786057,K.slate);
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length, P=(r,n,y)=>[r[n][0],y,r[n][1]];
      k.quad(P(ring,i,h),P(ring,j,h),P(inner,j,h+2.55),P(inner,i,h+2.55),0,1,0);
    }
    k.cap(inner,[],h+2.55);
  }
}

// The surviving tower is tucked behind the left pair of columns. Its
// clock faces and the station name are drawn in signs.js at game time.
function tower(k,F) {
  const T=F.sub(-13.7,-6.8,0,portalAngle);
  k.set(limestone);
  const windows={cols:2,inset:.6,rows:[windowRow(2,2.6,1.4),windowRow(6.55,2.5,1.38)]};
  T.box(-3.15,3.15,-3.15,3.15,6,22.3,{f:windows,l:windows,b:windows});
  for(const h of [6.4,11.65,15.15,15.65,21.6,22.2]){
    k.set(h===21.6?shadow:trim);
    T.box(-3.42,3.42,-3.42,3.42,h,h+.24,null,true,true);
  }
  for(const side of [-1,1]) for(const dir of [-1,1]){
    const A=T.sub(2.98*side,2.98*dir);
    k.set(trim);
    A.box(-.38,.38,-.38,.38,15.3,23);
    A.pyramid(-.46,.46,-.46,.46,23,23.7,.32);
    k.set(iron).lathe(...A.xz(0,0),[[.08,23.65],[.08,24],[.14,24.14],[0,24.58]]);
  }
  k.set(copper,K.metal);
  T.pyramid(-2.87,2.87,-2.87,2.87,22.35,23.9,.75);
  T.pyramid(-2.2,2.2,-2.2,2.2,23.9,25.4);
  k.lathe(...T.xz(0,0),[[.26,25],[.13,25.6],[.26,25.9],[.1,26.2],[0,28]]);
}

// A small winged figure over each projecting column pair.
function crest(k,A,side){
  k.set(0x414844,K.copper);
  k.lathe(...A.xz(0,0),[[.74,19.1],[.64,19.4],[.25,20],[.45,20.65],[.18,20.78],[.26,21.04],[0,21.36]]);
  for(const s of [-1,1]) {
    const poly=[[.14,20],[.9,20.45],[1.56,21.65],[1.08,21.29],[1.25,21.74],[.45,21.14],[.2,20.68]];
    A.slab(poly.map(([x,y])=>[x*s,y]),-.16,.16);
  }
  A.slab([[0,20.45],[side*1.72,21.07],[side*1.67,21.19],[0,20.68]],.15,.28);
}

function portal(k,H) {
  k.set(limestone);
  for(const [a,b] of posts)H.box(a,b,-.72,.38,k.terrain?-.6:0,6.15);
  H.box(-9.3,9.3,-.72,0,5.1,17.4,
    {f:{cols:3,inset:3.28,rows:[{...windowRow(1.03,7.77,3.34,.9),nx:3,ny:4,rev:.27}]}},true,true);
  for(const x of [-4.02,0,4.02]){
    const P=H.sub(x,0);
    k.set(0x51332a,K.wood);
    for(const a of [-1.22,1.22]) P.box(a-.1,a+.1,-.8,.33,0,4.7);
    P.box(-1.32,1.32,-.8,.38,3.36,5.17,{f:{cols:2,inset:.12,rows:[windowRow(.36,.88,.95,1)]}},true,true);
    k.set(shadow,K.stone);
    P.box(-1.44,1.44,.05,.46,4.92,5.14);
    for(const a of [-1.38,1.38])P.box(a-.07,a+.07,.05,.45,.04,5.08);
    k.set(trim);
    P.box(-1.86,1.86,0,.24,13.88,14.18);
  }
  // Projecting cornices, a carved frieze, rosettes, paired giant columns.
  for(const [h,depth,t] of [[5.6,.62,.27],[15.9,.4,.21],[16.35,.8,.32],[17.22,.37,.22]]){
    k.set(trim); H.box(-9.55,9.55,-.25,depth,h,h+t,null,true,true);
  }
  for(let i=-16;i<=16;i++){
    k.set(limestone); H.box(i*.52-.13,i*.52+.13,.12,.58,16.01,16.34,null,false,true);
  }
  for(const x of [-6,-2,2,6]){
    const A=H.sub(x,0);
    k.set(trim); A.box(-.37,.37,0,.19,6,15.8);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,b=a+Math.PI/4;
      const p=(t,r)=>H.P(x+Math.sin(t)*r,.25,15.09+Math.cos(t)*r);
      k.quad(p(a,.28),p(b,.28),p(b,.52),p(a,.52),H.nx,0,H.nz);
    }
  }
  for(const x of [-4,0,4]){
    const B=H.sub(x,0);
    for(const a of [-1.22,0,1.22]){
      k.set(shadow);
      for(let j=0;j<8;j++){
        const p=(n,r)=>B.P(a+r*Math.cos(n*Math.PI/4),.2,14.57+r*Math.sin(n*Math.PI/4));
        k.quad(p(j,.29),p(j+1,.29),p(j+1,.2),p(j,.2),H.nx,0,H.nz);
      }
    }
  }
  for(const side of [-1,1]){
    const A=H.sub(side*7.75,0);
    k.set(trim); A.box(-1.58,1.58,-.5,1.42,5.64,6.18,null,true,true);
    A.box(-1.54,1.54,-.58,1.3,15.45,18.3,null,true,true);
    A.box(-1.84,1.84,-.86,1.69,17.9,18.26,null,true,true);
    A.box(-1.02,1.02,-.35,1.12,18.26,19.22);
    k.set(shadow,K.stone); A.box(-.82,.82,.39,.5,2.16,4.31);
    k.set(bronze,K.metal); A.box(-.64,.64,.5,.56,2.33,4.17);
    k.set(0xbc9252,K.metal);
    for(let j=0;j<9;j++)A.face('f',-.44,.44,.55,.57,2.64+.14*j,2.67+.14*j);
    k.set(trim); A.box(-1.32,1.32,.16,.66,4.68,4.92);
    for(const r of [-1,1]){
      A.box(r-.13,r+.13,.34,.54,1.01,4.74);
      A.box(r-.22,r+.22,.31,.64,4.28,4.68);
    }
    for(const x of [-.88,.88]){
      k.set(trim).lathe(...A.xz(x,.76),[[.57,6.17],[.57,6.45],[.43,6.6],[.36,14.8],[.53,15.12],[.59,15.52]],10);
      A.box(x-.61,x+.61,.13,1.4,15.36,15.62,null,true,true);
    }
    crest(k,A.sub(0,.42),side);
  }
  k.set(iron,K.metal);
  H.box(-7.3,7.3,3.16,3.3,5.52,5.78,null,true,true);
  for(const a of [1.32,2.26])H.box(-7.3,7.3,a-.03,a+.03,5.5,5.65,null,true,true);
  for(let i=-8;i<=8;i++)H.box(.87*i-.04,.87*i+.04,.3,3.27,5.45,5.62,null,false,true);
  k.set(0xa4b9c3,K.metal); H.flat(-7.3,7.3,.22,3.18,5.66,false);
  H.flat(-7.3,7.3,.22,3.18,5.67);
  k.set(iron,K.metal);
  for(const a of [-6.4,-2,2,6.4]) H.slab([[.33,4.17],[.33,4.46],[2.67,5.56],[2.14,5.56]],a-.05,a+.05,true);
}

export function buildBrno(k) {
  if(k.terrain)k.ground+=plinth;
  const F=frame(k), H=F.sub(0,0,0,portalAngle);
  k.floodFn=(x,y,z)=>.32+.51*Math.max(0,1-Math.abs(F.local(x,z)[0])/26);
  wings.forEach(([h,pts],i)=>wing(k,F,h,pts,i));
  k.set(limestone);
  F.box(-9.3,9.3,-30.6,-29.95,4.5,17.2,{b:{cols:3,inset:3,rows:[{...windowRow(2,7.9,3.3,.9),ny:4}]}});
  F.box(-9.3,-4.6,-30.6,-26.8,0,4.5);
  F.box(3.3,9.3,-30.6,-26.8,0,4.5);
  for(const s of [-1,1]) {
    const A=F.sub(s*9.3,0);
    A.box(-.24,.24,-30.6,s<0?1:-.81,5.4,17.4);
    A.box(-.4,.4,-30.6,s<0?1:-.81,16.1,16.54);
  }
  k.set(0x4f4a48,K.metal);
  H.pyramid(-9.4,9.4,-30.78,0,17.35,19.48,.86);
  H.box(-8,8,-28.8,-1.63,19.3,22.05,{f:{cols:3,rows:[{...windowRow(.4,1.85,1.8),arch:1}]}});
  H.box(-8.48,8.48,-29.18,-1.18,21.75,22.18,null,true,true);
  k.set(0x68605b,K.slate);
  H.roof(-8.1,8.1,-28.9,-1.5,22.17,25.5,{hip0:8,hip1:8,alongV:true});
  // Low roof of the pedestrian gallery.
  k.set(0x92877a,K.metal);
  F.box(9.3,80.6,-15.1,-7.39,5.1,5.62,null,true,true);
  k.set(limestone);
  F.box(75.4,80.6,-31.2,-10,5.1,11.5,null,true,true);
  tower(k,F);
  portal(k,H);
}
