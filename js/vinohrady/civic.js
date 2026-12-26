// The southern portico of the theatre and the west elevation of Národní dům.
import { Frame } from '../landmarksframe.js';
import { K, prism } from '../landmarkskit.js';
import { theatre, house } from './plan.js';
import { block, panel, column, gable } from './masonry.js';
import { dialTools } from '../tower-dial.js';
import { figure } from '../landmarks-gothic.js';
import { inscription } from './lettering.js';

const stone=0xe0cba6, shadow=0x9b8161, ivory=0xefdcb8, roof=0x41454b, metal=0x39534f;
const dark=0x302a29, copper=0x557468, gold=0xb88a42;
const sides=[-1,1];

function nameplate(F,text,v,y,width) {
  const pitch=width/text.length, scale=Math.min(.072,pitch*.102);
  block(F,0,v,y-.55,width+.38,.21,1.1,shadow);
  panel(F,0,v+.125,y-.465,width,.93,0x443938);
  inscription(F,text,v+.15,y-scale*4.85,pitch,scale);
}

function glass(F,x,v,y,w,h,glow) {
  const k=F.k, p=(s,t)=>F.P(x+w*s,v,y+h*t);
  panel(F,x,v-.025,y-.18,w+.34,h+.36,shadow);
  k.set(0x38414a,K.glassDark).gl=glow;
  k.pane(p(-.5,0),p(.5,0),p(.5,1),p(-.5,1),F.nx,F.nz,3,4);
  block(F,x,v,y-.27,w+.68,.48,.21,ivory);
}

function wingedGroup(F,s) {
  const k=F.k;
  block(F,0,0,18.75,3.8,3.5,1,shadow);
  block(F,0,0,19.71,3.94,3.65,.3,ivory);
  block(F,0,0,20,3.1,2.88,1.22,stone);
  block(F,0,0,21.16,3.51,3.18,.24,ivory);
  // A chariot, its wheels and a pair of flaring bronze wings on the attic.
  figure(k,...F.xz(.42*s,.1),F.y+21.39,4.52,metal,K.copper);
  for(const a of sides) {
    const wing=F.sub(.4*s,.12,0,a*.48);
    k.set(metal,K.copper);
    wing.slab([[0,23.44],[a*1.52,23.8],[a*2.35,25.72],[a*2.89,27.25],
      [a*1.31,26.49],[a*.51,25.67]],-.23,.22);
    k.set(copper,K.copper);
    wing.slab([[a*.4,24],[a*1.92,25.07],[a*2.68,27.12],[a*1.42,25.72]],.22,.27);
    const wheel=dialTools(F.sub(a*1.1,.97),22.08,.72);
    wheel.turn([0,0],[[0,.03],[.72,.03,dark],[.85,.13,copper],[1,.05,metal]],12);
    wheel.marks(8,0,.8,.07,.155,gold);
  }
  k.set(metal,K.copper);
  F.slab([[0,24.51],[-.34*s,24.32],[-1.42*s,25.19],[-1.28*s,25.39]],.32,.62);
  k.set(gold,K.metal);
  k.lathe(...F.xz(-1.35*s,.48),[[0,F.y+24.98],[.4,F.y+25.3],[.27,F.y+25.62],[0,F.y+25.72]],8);
}

export function playhouse(k,f) {
  const T=theatre(k);
  k.floodFn=(_,y)=> y>20?.45:y>4?.67:.32;
  // Front street is uphill from the rear stage door. Found the portico
  // on the pavement, but take the rear stage walls below the lowest corner.
  const F=T.sub(0,0,k.rel(...T.xz(0,.35))+.13);
  k.set(0x978977,K.stone);
  k.ringWalls(f.o,-2,F.y+.4); k.cap(f.o,[],F.y+.4);
  const bays={pitch:4.15,rows:[{y:2,h:2.9,w:1.75},{y:7.8,h:4.5,w:2,arch:1},{y:14,h:1.4,w:1.7}]};
  k.set(stone);
  F.box(-16.35,16.35,-62,-6,0,16.23,{l:bays,r:bays,b:bays});
  block(F,0,-34,15.92,33.67,57,.48,ivory);
  k.set(roof,K.slate);
  F.roof(-16.6,16.6,-62,-6,16.37,21.7,{alongV:true,hip0:8,hip1:6});
  block(F,0,-47,16.3,25.8,21,7.66,0xcdba9f,K.plaster);
  k.set(roof,K.slate);
  F.pyramid(-13.4,13.4,-58,-36,23.85,27,.64);
  block(F,0,-47,27,17,14,.62,0x55585a,K.metal);
  for(const s of sides) {
    for(const z of [-58.55,-35.71]) {
      block(F,18*s,z,0,2.16,5.44,15.96,stone);
      const rib=F.sub(19.09*s,z,0,s*Math.PI/2);
      for(const y of [2,8,12.3])glass(rib,0,.06,y,1.67,2.98,.2);
    }
    const W=F.sub(s*15.65,-4.21);
    block(W,0,-4.9,0,8.85,9.8,17,stone,K.plaster);
    for(const face of [W,W.sub(4.44*s,-4.9,0,s*Math.PI/2)]) {
      panel(face,0,.065,.41,2.41,3.75,0x492f25,K.wood);
      for(const u of [-2.26,0,2.26]) glass(face,u,.117,7.1,1.5,4.56,.29);
      for(const a of sides)block(face,a*3.93,.11,0,.71,.39,15.8,ivory);
      for(let j=0;j<9;j++) panel(face,0,.069,1.08+j*.53,8.82,.047,shadow);
      for(let j=0;j<5;j++) panel(face,j*.8-1.6,.083,13.46,.32,1.54,shadow);
    }
    for(const h of [5.82,12.23,15.67,16.8])block(W,0,-4.9,h,9.42,10.48,.31,ivory);
    k.set(roof,K.slate); W.pyramid(-4.62,4.62,-10,.18,17.1,19.77,.59);
    block(W,0,-4.9,19.65,5.83,6.37,.38,metal,K.copper);
  }
  block(F,0,-4.04,.04,22.72,5.82,17.47,stone,K.plaster);
  for(const s of sides) {
    const R=F.sub(s*9.39,-3.95);
    k.set(stone,K.stone);
    k.lathe(...R.xz(0,0),[[2.91,F.y],[2.91,F.y+15.2],[3.16,F.y+15.54],[3.16,F.y+16.07],[0,F.y+16.07]],12);
    block(R,0,0,15.97,5.45,5.75,3.04,stone);
    block(R,0,0,18.72,5.91,6.22,.41,ivory);
    for(const turn of [-1,0,1]) {
      const bow=R.sub(0,0,0,turn*.52).sub(0,2.97);
      glass(bow,0,.07,7.46,1.05,3.61,.48);
      panel(bow,0,.091,1.29,1.27,2.38,0x70342e);
    }
    wingedGroup(R,s);
  }
  for(const x of [-4.02,0,4.02]) {
    panel(F,x,-1.02,.16,3.59,4.64,dark,K.wood);
    glass(F,x,-.96,.29,2.86,3.93,.42);
    glass(F,x,-.99,6.49,3.06,5.32,.73);
    const med=dialTools(F.sub(x,-.97),15.1,.79);
    med.turn([0,0],[[0,.03],[.76,.03,shadow],[.89,.23,ivory],[1,.07,gold]],16);
  }
  for(const x of [-6.03,-2.01,2.01,6.03]) {
    block(F,x,-.61,.36,.78,1.23,5.06,ivory);
    column(F,x,-.27,6.12,.49,6.64,ivory);
  }
  block(F,0,-.52,5.31,14.61,2.35,.86,ivory);
  block(F,0,.12,4.25,12.17,2.09,.34,metal,K.copper);
  block(F,0,1.25,4.18,12.38,.22,.52,copper,K.copper);
  for(const y of [12.69,16.25,17.38]) block(F,0,-.63,y,14.32,1.91,.37,ivory);
  block(F,0,-.73,16.59,13.43,1.53,.81,stone);
  gable(F,0,.29,17.59,6.84,3.13,ivory,1.41);
  gable(F,0,.38,17.83,5.66,2.23,shadow);
  for(let i=-3;i<=3;i++)figure(k,...F.xz(i*1.19,.47),F.y+17.85,1.86-.39*Math.abs(i),ivory);
  nameplate(F,'DIVADLO NA VINOHRADECH',.33,13.49,12.57);
}

export function theatreSolids(f) {
  const F=theatre(null);
  return [prism(f,19),{ring:F.ring(-13,13,-58,-36),bot:0,top:26},
    ...[-6.03,-2.01,2.01,6.03].map(x=>({ring:F.ring(x-.39,x+.39,-1.2,0),bot:0,top:10}))];
}

export function national(k,f) {
  const F=house(k);
  k.floodFn=(_,y)=>y<9?.52:.7;
  k.set(0xe4c89e);
  const bays={pitch:3.85,rows:[{y:3,h:3.54,w:1.74,arch:1},
    {y:7.6,h:1.42,w:1.81},{y:11.92,h:4.4,w:2,arch:1}]};
  k.ringWalls(f.o,-1.8,18.7,edge=>edge.len>3 && edge.nx>-.92 ? bays : null);
  k.set(roof,K.slate); k.cap(f.o,[],18.7);
  k.set(stone,K.stone);
  k.ringWalls(f.o,18.72,19.49);
  const rim=k.offsetRing(f.o,.55);
  k.ringWalls(rim,18.72,19.49,null,true); k.cap(f.o,[rim],19.49);
  block(F,0,-2.34,-1.4,42.01,5.76,19.81,0xd7b385,K.plaster);
  block(F,0,.49,-.6,26.1,.64,18.76,stone);
  for(const y of [5.21,7.86,8.38,16.94,17.54,18.27])block(F,0,.64,y,42.75,1.24,.32,ivory);
  for(let j=1;j<=13;j++)panel(F,0,.887,.19+.554*j,41.92,.052,shadow);
  for(let i=-3;i<=3;i++) {
    const x=i*5.87;
    const door=F.sub(x,.94);
    panel(door,0,.028,.4,2.81,3.01,dark,K.wood);
    const dial=dialTools(door,3.33,1.41);
    dial.disk([0,0],1,.048,0x433730);
    dial.marks(14,0,.97,.044,.069,gold);
    glass(door,0,.075,.49,2.62,2.66,.35);
    glass(door,0,.09,6,2.01,1.21,.47);
    block(door,0,.07,8.69,3.63,.88,.43,ivory);
    glass(door,0,.13,9.31,2.48,4.25,.78);
    gable(door,0,.52,13.86,1.93,1.05,ivory,.82);
    gable(door,0,.58,13.94,1.37,.6,shadow);
    const cameo=dialTools(door,15.86,.8);
    cameo.turn([0,0],[[0,.2],[.76,.2,shadow],[.9,.34,ivory],[1,.1,stone]],12);
    for(const s of sides)column(door,s*2.21,.013,8.7,.32,8.3,ivory);
  }
  nameplate(F,'NÁRODNÍ DŮM NA VINOHRADECH',1.31,17.95,19);
}

// Corner of Jugoslávská. The town hall has had a stepped, flat-roofed
// office frontage since its enlargement, with a projecting street clock.
export function townHall(k,f) {
  const F=new Frame(k,-94644,-4836.35,.976,-.214);
  const rows=Array.from({length:6},(_,i)=>({y:i*3.25+2.42,h:1.88,w:1.56,glow:.26,nx:2,ny:3}));
  const street={pitch:3.26,rows};
  const edge=e=>e.nx>.9 || e.len<2.6 ? null : street;
  k.set(0xa19888,K.stone);
  k.ringWalls(f.o,-1.3,20.23,edge);
  const upper=k.offsetRing(f.o,1.3);
  k.set(0x5a5751,K.metal); k.cap(f.o,[],20.24);
  k.set(0xd19b73);
  k.ringWalls(upper,20.2,23.48,()=>({pitch:3.63,rows:[{y:.52,h:1.78,w:1.56}]}));
  k.set(0x524f49,K.metal); k.cap(upper,[],23.48);
  const granite=0xa79c88;
  block(F,-.25,.04,-1.01,28.5,.37,4.52,0x948578);
  block(F,-1.47,.16,3.54,20.76,.64,13.55,granite);
  for(let i=0;i<8;i++) {
    const x=-12.26+3.46*i;
    for(let j=0;j<5;j++) {
      const v=x>9.2||x< -11.9||j===4?.09:.54;
      glass(F,x,v,4.5+j*3.21,1.52,1.92,.17);
    }
    if(i!==5)glass(F,x,.32,.94,1.83,1.94,.18);
  }
  for(const [x,v,w,y] of [[0,.21,29,3.47],[-1.47,.39,21,17], [0,.16,29,20.1]])
    block(F,x,v,y,w,.89,.24,ivory);
  const door=F.sub(5.04,.39);
  block(door,0,0,.03,3.29,.29,4.04,0x443f3c,K.metal);
  glass(door,0,.23,.19,2.4,2.83,.28);
  nameplate(door,'MĚSTSKÁ ČÁST PRAHA 2',.33,3.67,6.83);
  for(const s of [-1,1])block(door,s*1.58,.27,.11,.182,.66,3.33,0x413d36);
  const C=F.sub(13.45,1.02);
  block(C,0,-.52,12.44,.15,1.32,.19,metal,K.metal);
  block(C,0,.11,11.67,.51,1.64,1.68,metal,K.metal);
  for(const s of sides) {
    const d=dialTools(C.sub(s*.261,.11,0,s*Math.PI/2),12.5,.73);
    d.disk([0,0],1,.035,0xeeeadd);
    d.marks(12,.72,.92,.061,.061,dark);
    d.stroke([-.41,.31],[0,0],.082,.08,dark);
    d.stroke([0,0],[.45,.52],.063,.08,dark);
  }
}
