import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { clockFace, archTrim, GOLD } from '../landmarks-parts.js';

export const palaceAxis = [2741,-146201,0,1];
const stone = 0xbfb5a4, trim = 0xe7ddc9, base = 0x938b81, slate = 0x495567;
const rows = [
  {y:1.55,h:3.85,w:1.85,ny:4,glow:.45},
  {y:7.7,h:4.2,w:1.9,ny:4,glow:.66},
  {y:13.12,h:1.88,w:1.85,ny:2,glow:.3},
];

// Coordinates in the survey frame of the south gate. The western C-shaped
// provincial wing has its own footprint. Both halves share the same floor.
function wings(west, wall) {
  if (west) {
    wall(-68,-31,-18,0,9);
    wall(-67,-30,-83,-67,9);
    wall(-50,-30,-67,-18,13,true);
    wall(-54,-50,-52,-34,3,true);
  } else {
    wall(-31,-2.5,-22,0,7);
    wall(2.5,20,-22,0,4);
    wall(20,47,-22,-4,7);
    wall(47,106,-28,-8,14);
    wall(-30,47,-83,-67,18);
    wall(47,106,-80,-72,14);
    wall(30,46,-67,-22,12,true);
    wall(95,106,-72,-28,11,true);
  }
}

function arcade(F, emit) {
  // 17 + 13 bays on each pair of sides. Emit each corner once.
  for (const [u,v,turn,n,length] of [
    [-26,-26,0,17,52],[26,-26,Math.PI/2,13,37],
    [26,-63,Math.PI,17,52],[-26,-63,-Math.PI/2,13,37],
  ]) {
    const S = F.sub(u,v,0,turn);
    for(let i=0;i<n;i++) emit(S,i*length/n,length/n,i);
  }
}

export function palaceSolids(west) {
  const F = new Frame(null,...palaceAxis), out = [];
  const block = (a,b,c,d,top=16,bot=0) => out.push({ring:F.ring(a,b,c,d),top,bot});
  wings(west,(a,b,c,d)=>block(a,b,c,d));
  if (!west) {
    block(-2.5,2.5,-22,1,18,6);
    arcade(F,(S,u)=>out.push({ring:S.ring(u-.34,u+.34,-.34,.34),top:6,bot:0}));
  }
  return out;
}

function portal(k,F) {
  // Deep open passage, paired order, balcony, armorial cartouche and bell.
  k.set(base,K.stone);
  F.tunnel(0,5,-22,1,6);
  F.box(-2.5,2.5,-22,1,6,16);
  k.set(stone,K.stone);
  F.box(-8.4,8.4,.02,1.1,6.6,16.3,{f:{cols:3,rows:[{y:1.1,h:6.7,w:2.9,arch:1,glow:1,ny:5}]}});
  for (const side of [-1,1]) {
    const B = F.sub(0,side===1?1:-22,0,side===1?0:Math.PI);
    k.set(trim,K.stone);
    archTrim(B,0,3.5,2.5,0,.38,.35);
    for (const x of [-7.8,-6.8,-3.3,3.3,6.8,7.8]) {
      k.lathe(...B.xz(x,.16),[[.61,0],[.61,.8],[.44,1],[.36,5.9],[.58,6.35],[.58,6.65]],8);
    }
    B.box(-8.6,8.6,-1.2,.98,6.4,6.95,null,true,true);
    for (const x of [-8,-6.9,-3.25,3.25,6.9,8]) B.box(x-.34,x+.34,-.4,.52,6.95,16.1);
  }
  k.set(0x484a49,K.metal);
  F.box(-6,6,1.8,2,7.9,8.02);
  for (let x=-6;x<=6;x+=.3) F.box(x-.05,x+.05,1.8,1.9,6.9,8);
  // The three flags rise out of the balcony, clear of the arch.
  for (const [u,colors] of [[-4.3,[0xcb3028,0xe9bf44]], [0,[0x222222,0xf6d348,0xcd312d]], [4.3,[0x274ba5]]]) {
    k.set(trim,K.metal);
    F.box(u-.05,u+.05,1.98,2.08,7.8,11.8);
    colors.forEach((c,i)=>{
      k.set(c,K.plaster);
      F.box(u+1.8*i/colors.length,u+1.8*(i+1)/colors.length,2,2.09,10.22,11.65);
    });
  }
  const arc = Array.from({length:21},(_,i)=>[i-10,16.25+4.4*Math.sin(Math.PI*i/20)]);
  k.set(trim,K.stone);
  F.slab(arc,0,1.5);
  k.set(slate,K.slate);
  F.slab([...arc,...arc.map(([x,y])=>[x,y+.6]).reverse()],-7,1.8);
  k.set(0x8b3834,K.metal);
  F.slab([[-1.28,18.3],[1.28,18.3],[1,16.7],[0,16],[-1,16.7]],1.52,1.83);
  k.set(GOLD,K.metal);
  for (const s of [-1,1]) F.slab([[s,16],[3*s,17],[2*s,18.3],[s,18.9],[1.6*s,17.4]],1.5,1.96);
  F.slab([[-1.3,18.5],[-1.6,19.5],[0,19],[1.6,19.5],[1.3,18.5]],1.6,2);
  k.set(slate,K.slate);
  F.box(-1.6,1.6,-10,-6,20,25.5);
  F.pyramid(-2,2,-10.3,-5.7,25.5,28.2,.7);
  k.lathe(...F.xz(0,-8),[[.45,27],[.18,29],[0,31]],8);
  clockFace(k,F.sub(0,-6),23.8,1.25,0xffedc5);
}

export function buildPalace(k,west=false,far=false) {
  const F = new Frame(k,...palaceAxis);
  k.floodFn = (x,y) => y>17 ? .2 : .52;
  wings(west,(a,b,c,d,n,turn=false)=>{
    const spec = {cols:n,rows,seed:n};
    k.set(stone,K.stone);
    const face = turn ? {l:spec,r:spec} : {f:spec,b:spec};
    F.box(a,b,c,d,0,16,far?null:face);
    k.set(base,K.stone);
    F.box(a-.1,b+.1,c-.1,d+.1,-3,1.32);
    k.set(slate,K.slate);
    F.roof(a,b,c,d,16,turn?23:22.3,{hip0:4,hip1:4,alongV:turn,over:.42});
    if (far) return;
    k.set(trim,K.stone);
    for(const y of [6.4,12.4,15.75]) F.box(a-.22,b+.22,c-.22,d+.22,y,y+.33);
    if (!turn && d>=-8) {
      for (let i=0;i<8;i++) {
        const y = .8*i;
        for (const u of [a+.55,b-.55]) F.box(u-.58,u+.58,d,d+.27,y,y+.72);
      }
      for(let i=0;i<n;i++) {
        const u = a+(b-a)*(i+.5)/n;
        for(const y of [1.4,7.52,13]) F.box(u-1.18,u+1.18,d,d+.2,y,y+.16);
        if (i%2===1) {
          k.set(slate,K.slate);
          F.box(u-.76,u+.76,d-3.6,d-1.25,16.4,18.1,{f:{cols:1,rows:[{y:.23,h:1,w:.85,glow:.45}]}});
          F.roof(u-.88,u+.88,d-3.6,d-1,18.1,18.8,{alongV:true});
          k.set(trim,K.stone);
        }
      }
      for(let u=a+6;u<b-2;u+=14) F.box(u-.55,u+.55,d-10,d-8,20,23.5);
    }
  });
  if (west) {
    const G = F.sub(-50,-42,0,-Math.PI/2);
    k.set(trim,K.stone);
    for(let i=-5;i<=5;i++) {
      const u=i*4;
      G.slab([[u-1.9,15.9],[u,20.2],[u+1.9,15.9]],-3,.35);
      G.box(u-.17,u+.17,0,.4,1,16.2);
    }
    return;
  }
  k.set(slate,K.slate);
  F.roof(-9,9,-22,0,16,22.3);
  if (far) {
    F.box(-2,2,-10,-6,20,26);
    F.pyramid(-2,2,-10,-6,26,30);
    return;
  }
  portal(k,F);
  arcade(F,(S,u,w,i)=>{
    k.set(i%2 ? stone : trim,K.stone);
    k.lathe(...S.xz(u,0),[[.45,0],[.45,.58],[.28,.8],[.32,2.8],[.24,3.1],[.48,3.45]],7);
    const arch = Array.from({length:9},(_,j)=>[u+w*j/8,3.4+1.65*(1-Math.abs(j/4-1)**1.55)]);
    S.slab([...arch,[u+w,5.65],[u,5.65]],-.34,.34);
    S.box(u,u+w,-.35,4.2,5.5,6.05,null,true,true);
  });
}
