// The south front faces the park, with an apse to the east. Projected from
// the -20_-2 church footprint. Prague City Hall gives 46.5 and 47.5 m to
// the crowns. The drum, orders and belfry stages are proportion estimates.
import { K, prism } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { GOLD, archTrim, circle } from '../landmarks-parts.js';
import { figure } from '../landmarks-gothic.js';

const cream=0xf6ebd2, lime=0xe6d6b7, ash=0xbbab92, verdigris=0x508078;
const pane=0x283336;
const front=k=>new Frame(k,-95736.1,-6237.4,.198,.98);
function solids(f){
  const F=front(null);
  const pieces=[prism(f,18)];
  const ring=(x,z,r,bot,top)=>pieces.push({ring:circle(x,z,r,12),holes:null,bot,top});
  const centre=F.xz(0,-13.6);
  ring(...centre,9.37,18,31);
  ring(...centre,6.52,31,37.15);
  ring(...centre,1.58,37.15,43.6);
  for(const s of [-1,1]){
    const T=F.sub(s*9.38,-4.24);
    pieces.push({ring:T.ring(-3.17,3.17,-3.17,3.17),holes:null,bot:18,top:28.85});
    ring(T.ox,T.oz,2.52,28.85,36.64);
    ring(T.ox,T.oz,1.15,36.64,42.59);
    for(const u of [3.25,5.4])ring(...F.xz(s*u,.51),.77,0,14.65);
  }
  return pieces;
}
function ledge(F,x,y,w,h,d,paint=cream) {
  F.k.set(paint,K.stone);
  F.box(x-w/2,x+w/2,-.12,d,y,y+h,{b:false},true,true);
}

function finial(F,top) {
  const k=F.k;
  k.set(GOLD,K.metal);
  k.lathe(F.ox,F.oz,[[0,top-2.34],[.32,top-2],[.07,top-1.68],[.07,top-.12]],7);
  F.box(-.066,.066,-.066,.066,top-1.75,top);
  F.box(-.49,.49,-.07,.07,top-.62,top-.5);
}

function dome(F) {
  const k=F.k, x=F.ox, z=F.oz;
  k.set(ash,K.stone);
  k.lathe(x,z,[[9.8,18],[10,21],[9.2,21.6],[9.2,28],[9.65,28.5],[9.6,29]],16);
  const win={cols:1,rows:[{y:.52,h:5,w:1.75,arch:1,glow:.46,rev:.4,hex:pane,ny:4}]};
  for(let i=0;i<16;i++){
    const T=F.sub(0,0,0,i*Math.PI/8).sub(0,9.12);
    k.set(i%2?lime:cream);
    T.face('f',-1.83,1.83,0,.24,21.6,28,i%2?null:win);
    if(i%2)ledge(T,0,21.6,1.2,6.65,.53);
  }
  k.set(verdigris,K.copper);
  k.lathe(x,z,[[9.6,29],[9.4,29.8],[9.16,31.9],[8.46,34],[7.25,36],[5.3,37.9],
    [3.33,39],[1.68,39.6],[1.81,40]],24);
  k.set(pane,K.metal);
  k.lathe(x,z,[[1.39,40],[1.39,42]],8);
  k.set(verdigris,K.copper);
  k.lathe(x,z,[[1.87,42],[1.81,42.84],[1.2,43.53],[.08,44.6]],12);
  for(let i=0;i<8;i++){
    const [u,v]=F.sub(0,0,0,i*Math.PI/4).xz(0,1.41);
    k.lathe(u,v,[[.13,39.8],[.13,42.2]],5);
  }
  finial(F,46.5);
}

function tower(F) {
  const k=F.k, x=F.ox,z=F.oz;
  const opening={cols:1,rows:[{y:1.26,h:5.25,w:2.08,arch:1,kind:K.slats,hex:0x372f29,rev:.49}]};
  k.set(lime);
  F.box(-3.17,3.17,-3.17,3.17,18,28.85,{f:opening,l:opening,b:opening,r:opening});
  for(let i=0;i<4;i++){
    const A=F.sub(0,0,0,i*Math.PI/2).sub(0,3.17);
    for(const s of [-1,1]){
      ledge(A,s*2.35,18,.73,9.9,.26);
      ledge(A,s*2.35,25.9,1.03,.42,.48,ash);
    }
    ledge(A,0,18.86,3,.26,.23);
    ledge(A,0,27.92,6.75,.48,.41);
    k.set(ash,K.stone);
    A.slab(circle(0,26.43,1.17,12),0,.22);
    k.set(0x343936,K.metal);
    A.slab(circle(0,26.43,.88,12),.22,.25);
    for(let j=0;j<4;j++)ledge(A,0,20.35+j*.59,2,.12,-.01,0x665848);
  }
  k.set(verdigris,K.copper);
  k.lathe(x,z,[[4.57,28.52],[3.32,29.6],[2.7,30.82],[2.22,32.2],[1.62,33],[2.54,34.4],
    [2.67,35.42],[2.2,36.64],[1.16,37.45],[1.28,37.85]],8,Math.PI/8);
  k.set(0x31332e,K.wood);
  k.lathe(x,z,[[1.04,37.85],[1.04,40.46]],8);
  k.set(verdigris,K.copper);
  k.lathe(x,z,[[1.48,40.46],[1.55,41.3],[.75,42.59],[.21,43.72],[.064,45.55]],8);
  finial(F,47.5);
}

function church(k,f) {
  const F=front(k);
  k.floodFn=(_,y)=>y<19?.72:.46;
  k.set(lime);
  const rows=[{y:3,h:8,w:2.72,arch:1,rev:.48,hex:pane,glow:.18,ny:5},{y:13,h:3,w:1.7,arch:1,hex:pane}];
  k.ringWalls(f.o,k.terrain?-1:0,18,e=>{
    const [u,v]=F.local(...e.a);
    if(v>-.7 && F.local(...e.b)[1]>-.7 && Math.abs(u)<19)return false;
    return e.len<4?null:{pitch:5.6,rows};
  });
  k.set(verdigris,K.copper);
  k.cap(f.o,null,18);
  F.roof(-17,19,-24,-1,18,24.5,{hip0:7,hip1:7});
  // The curved return overlooks Pařížská. Follow the polygon with
  // pilasters and a copper half-dome instead of a bare, flat end wall.
  const A=F.sub(18,-13.1);
  k.lathe(A.ox,A.oz,[[6.55,17.92],[6.36,18.86],[5.49,20.45],[3.58,21.88],[0,22.58]],16);
  k.set(cream,K.stone);
  k.lathe(A.ox,A.oz,[[6.37,16.91],[6.76,17.43],[6.76,18],[6.44,18.26]],16);
  for(let i=0;i<5;i++){
    const bay=A.sub(0,0,0,.39+i*.59).sub(0,6.43);
    k.set(lime);
    bay.box(-1.96,1.96,-1.34,.04,1.35,17.17,{b:false,f:{cols:1,
      rows:[{y:2.22,h:7.64,w:1.88,arch:1,rev:.13,glow:.17,hex:pane,ny:5},
        {y:11.42,h:2.65,w:1.5,arch:1,rev:.15,hex:pane}]}});
    ledge(bay,0,1.21,3.98,.49,.33,ash);
    ledge(bay,0,11.65,4.12,.4,.34);
    ledge(bay,-1.79,1.6,.38,15.31,.27);
  }
  // The actual church is one volume. The middle bay projects between the
  // two narrower fronts and the lower returns follow the mapped corners.
  const gate={cols:1,rows:[{y:0,h:5.3,w:3.4,arch:1,door:true,rev:.6},
    {y:7.15,h:6.73,w:3.35,arch:1,ny:5,rev:.42,hex:pane,glow:.44}]};
  for(const s of [-1,1]){
    const T=F.sub(s*12.16,-.4);
    k.set(cream);
    T.face('f',-6.15,6.15,0,0,0,18,{cols:3,inset:.6,rows:rows.map(r=>({...r,w:1.72}))});
    for(const x of [-5.68,-1.92,1.92,5.68])ledge(T,x,.05,.65,16.75,.26);
    for(const [y,h,d] of [[.05,1,.41],[11.52,.38,.48],[16.36,.63,.54],[17.36,.66,.82]])
      ledge(T,0,y,12.32,h,d);
    tower(F.sub(s*9.38,-4.24));
  }
  k.set(cream);
  F.box(-6.14,6.14,-.85,.29,0,18,{f:gate,b:false});
  for(const s of [-1,1]){
    for(const u of [3.25,5.4]){
      const [x,z]=F.xz(s*u,.51);
      k.set(ash,K.stone);
      k.lathe(x,z,[[.83,0],[.83,1.5],[.61,1.82],[.51,13.43],[.78,14.01],[.85,14.65]],10);
      ledge(F,s*u,14.65,1.85,.64,1.43);
      figure(k,x,z,18,2.4,cream);
    }
  }
  k.set(ash,K.stone);
  archTrim(F,0,3.6,1.7,.3,.29,.26);
  archTrim(F,0,12.21,1.68,.3,.29,.26);
  ledge(F,0,5.98,5,.45,1.26);
  ledge(F,0,15.3,12.56,1.75,1.43);
  ledge(F,0,17,13.25,1,1.78);
  F.slab([[-5.7,18],[-3.14,19.65],[-2.52,21.66],[0,22.58],[2.52,21.66],[3.14,19.65],[5.7,18]],-1.35,.93);
  k.set(ash,K.stone);
  F.slab(circle(0,19.64,1.32,12),.93,1.03);
  k.set(GOLD,K.metal);
  F.slab(circle(0,19.64,.8,12),1.03,1.12);
  dome(F.sub(0,-13.6));
}

export const MIKULAS={id:'rynek-mikulas',region:'praha',at:[-95737,-6250.3],area:961,
  name:'svatý Mikuláš',r:4,top:18,build:church,solids};
