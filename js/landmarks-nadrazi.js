// North is out through the main doors. In this frame u increases towards
// the west (the right edge of the facade seen from náměstí Jana Pernera).
import { K } from './landmarkskit.js';
import { fitFrame } from './landmarksframe.js';
import { storeys } from './landmarks-parts.js';
import { stationName, stationClock } from './pardubice-lettering.js';
import { terraceSolids } from './pardubice-forecourt.js';

const CLAD = 0xa26254, CLAD_DK = 0x28272a, CONCRETE = 0xd3cfc5, GLASS = 0x45586a;
const HALL = [-50.5, 22, -25, 12.9, 10.6], ANNEX = [-70.2,-50.5,-25,8.5,10.6];
const BASE = [22,55,-25,12.5,7.6], HOTEL = [34,47.4,-25,19.5,23.4];
const GATE = [-18,-10], CLOCK_END = -62, AWNING = 18.15;
const FRONT = HALL[3], SOFFIT = 3.9;

// Photo from the Pernerka crane, 9 July 2026. A continuous row of tall
// steel lights crosses both wings above the black ground floor. Keep the
// existing hall and the eight-metre passage on the axis of the underpasses.
function frontage(kit,F) {
  const x = FRONT, left = CLOCK_END, right = HOTEL[0];
  const upper = { cols:30, seed:4, rows:[{
    y:.08, h:5.44, w:2.68, hex:0x597282, glow:.94, rev:0, nx:5, ny:8
  }] };
  kit.set(CLAD,K.clad);
  F.box(left,right,x-.1,x+.1,4.27,11.38,{f:false,b:upper});
  F.face('f',left,right,x,x+.1,9.79,11.38);
  F.face('f',left,right,x,x+.1,4.27,4.35);
  // Pale steel frames against the sky reflected in the glass. The main
  // concourse has continuous lighting, dimmer than the letters in front.
  for(let i=0;i<upper.cols;i++) {
    const a=left+3.2*i, l=a+.26, r=l+2.68;
    kit.set(CLAD,K.clad);
    F.box(i ? a-.26 : a,l,x+.02,x+.1,4.35,9.79,{b:false},false);
    const pane=(u,y)=>F.P(u,x+.02,y);
    kit.set(0x243945,K.glassDark);
    kit.gl=.18+.035*Math.cos(i*.8);
    kit.pane(pane(l,4.35),pane(r,4.35),pane(r,9.79),pane(l,9.79),F.nx,F.nz,5,8);
    kit.set(0xfcfaf4,K.metal);
    for(let j=0;j<=5;j++) {
      const u=l+2.68*j/5;
      F.face('f',u-.036,u+.036,x,x+.062,4.35,9.79);
    }
    for(let j=0;j<=8;j++) {
      const y=4.35+.68*j;
      F.face('f',l,r,x,x+.078,y-.034,y+.034);
    }
  }
  kit.set(CLAD,K.clad);
  F.box(right-.26,right,x+.02,x+.1,4.35,9.79,{b:false},false);
  F.box(ANNEX[0],left,ANNEX[3],x+.1,0,11.38);
  F.box(ANNEX[0],left,HALL[2],ANNEX[3],10.6,11.38);
  stationClock(kit, F.sub(-66.1,x+.1,6.6));
  kit.set(0x756964,K.metal);
  F.box(ANNEX[0]-.05,right,x-.17,x+.16,11.38,11.47);
  kit.set(CLAD_DK,K.clad);
  for (const [a,b,n] of [[left,GATE[0],13],[GATE[1],22,10]]) {
    const windows = {cols:n,seed:n,rows:[{y:.41,h:2.64,w:2.89,hex:0x263e48,dark:true,rev:.08,glow:.74,nx:3,ny:2}]};
    F.box(a,b,x-.1,x+.1,0,SOFFIT,{f:windows,b:windows});
  }
  F.box(...GATE,x-.1,x+.1,3.4,SOFFIT);
  kit.set(0x808689,K.metal);
  // Two retracted door leaves and the transom, entirely outside the opening.
  for(const u of [GATE[0]-1.46,GATE[1]]) {
    for(const edge of [u,u+1.4]) F.box(edge,edge+.06,x+.11,x+.23,0,3.4);
    for(const y of [.08,1.14,3.32]) F.box(u,u+1.4,x+.11,x+.23,y,y+.08);
    kit.set(0xeee9da,K.metal);
    F.face('f',u+.1,u+1.35,x+.22,x+.24,1.45,1.52);
    kit.set(0x808689,K.metal);
  }
  kit.set(0x171b21,K.metal);
  F.box(...GATE,x+.1,x+.4,3.4,3.87,null,true,true);
  kit.set(0xb8b6aa,K.metal);
  F.box(left,right,x-.12,AWNING,SOFFIT,4.27,null,true,true);
  kit.set(0x2d3034,K.metal);
  F.box(left,right,AWNING-.08,AWNING+.04,SOFFIT-.12,4.32,null,true,true);
  // Condenser bank behind the name, visible from the opposite side of the square.
  for(const u of [-42,-40.4,-38.8,-35.6,-32.4]) {
    kit.set(0xc9cbc8,K.metal);
    F.box(u-.56,u+.56,x+.32,x+.88,4.27,5.04,null,false);
    F.flat(u-.56,u+.56,x+.32,x+.88,5.04);
    kit.set(0x55595a,K.metal);
    F.face('f',u-.45,u+.26,x+.88,x+.91,4.36,4.96);
  }
  for(let u=left+1.6; u<right; u+=3.2) {
    kit.set(0x6a6964,K.metal);
    F.flat(u-.022,u+.022,x+.11,AWNING,SOFFIT-.012,false);
    kit.set(0xffefd7,K.metal);
    kit.gl=.87;
    F.flat(u-.8,u+.8,x+2.55,x+2.75,SOFFIT-.025,false);
    F.face('f',u-.8,u+.8,AWNING,AWNING+.055,SOFFIT-.085,SOFFIT-.035);
  }
  stationName(kit,F.sub(-14,AWNING-.24,4.32));
}

function hotel(kit,F) {
  const [a,b,c,d,top]=HOTEL;
  const [u0,u1,v0,v1,base]=BASE;
  const rows=storeys(6,.63,2.95,1.51,2.06,{hex:0x60717a,dark:true,glow:.32,nx:3,ny:1});
  kit.set(CLAD,K.clad);
  F.box(u0,u1,v0,v1,0,base,{f:false,b:{cols:10,rows:rows.slice(0,2)},r:{cols:11,rows:rows.slice(0,2)}});
  F.box(u0,a,v1,FRONT,4.27,10.6,{f:false});
  // The tower has its narrow, ribbed, almost blind end towards the city.
  // Its long elevations with six rows of rooms face the tracks lengthwise.
  F.box(a,b,c,d,5.25,top,{l:{cols:13,rows,seed:13,inset:1.35},r:{cols:13,rows,seed:14,inset:1.35},
    b:{cols:2,rows:rows.map(r=>({...r,w:5.35,nx:6})),seed:12}});
  kit.set(0x864939,K.clad);
  for(let i=1;i<10;i++) {
    const u=a+(b-a)*i/10;
    F.box(u-.046,u+.046,d,d+.115,5.25,top,{b:false});
  }
  kit.set(0x4a2d2b,K.metal);
  F.box(a+5,a+7,d+.13,d+.22,6.72,8.68);
  kit.set(0xc0c1bf,K.metal);
  F.box(a+2,b-2,c+10,c+20,top,top+1.45);
  for(let j=0;j<4;j++) {
    const u=a+1.9+j*2.7;
    F.box(u,u+1.8,c+22,c+24,top,top+1.08);
  }
  for(const v of [c+2,c+20,d-1.6]) {
    F.box(a+1,a+1.14,v,v+.14,top,top+2.88);
    F.box(a+.78,a+1.29,v+.14,v+.36,top+1.2,top+3);
  }

  kit.set(CLAD_DK,K.clad);
  const cafe = {cols:8,rows:[{y:.24,h:3.26,w:2.96,hex:0x324652,dark:true,glow:.8,rev:.13,nx:3,ny:2}],seed:6};
  F.box(u0,b,v1,23.5,0,4.7,{f:cafe,l:{...cafe,cols:3},r:{...cafe,cols:3},b:false});
  F.box(b,u1,v1-.11,v1,0,base,{f:{cols:3,rows:rows.slice(0,2)}});
  kit.set(0x858280,K.metal);
  F.box(u0-.24,b+.32,v1,23.86,4.66,4.9,null,true,true);
  F.box(a+.5,b-.5,v1,d-.45,4.9,5.25);
}

export function buildNadrazi(kit, f) {
  const { F } = fitFrame(kit, f.o, 0, -1, true);
  kit.floodFn = (x, y) => (y < 5 ? .22 : .06);
  kit.lid = 0x898989;
  const win = (n, o) => storeys(n, 1.1, 3.2, 1.8, 2.2, { hex: GLASS, dark: true, glow: 0.35, rev:0, ...o });
  const [hu0, hu1, hv0, hv1, HH] = HALL;
  const curtain = { cols:8, rows: [{ y: .15, h: 3.25, w: 3.7, hex: GLASS, dark: true, glow: .92, rev: .08 },
    { y: 4.25, h: 5.5, w: 3.7, hex: GLASS, dark: true, glow: .92, rev: .08 }], seed: 1 };
  kit.set(CONCRETE, K.plaster);
  for (const [a,b] of [[hu0,GATE[0]],[GATE[1],hu1]])
    F.box(a,b,hv0-.1,hv0+.1,0,HH,{f:curtain,b:curtain});
  F.box(...GATE,hv0-.1,hv0+.1,3.4,HH);
  F.box(hu0, hu1, hv0, hv1, HH-.26, HH, null, true, true);
  for (const u of [hu0, hu1]) F.box(u-.1,u+.1,hv0,hv1,0,HH);
  for (const u of [-41,-30,0,12]) {
    F.box(u,u+.15,hv0+2,hv1-2,HH-.45,HH-.26);
    for (const v of [hv0+4,hv1-5]) F.box(u-1.8,u+1.8,v,v+.62,.35,.52);
  }

  // The roof light sits just above the parapet and runs the length of the glass.
  kit.set(0xa6a7a5,K.metal);
  F.box(CLOCK_END,HOTEL[0],hv0+.35,hv1-.12,HH,11.32);
  const skylight = {cols:30,rows:[{y:.02,h:.72,w:3,hex:0x9caab1,nx:1,ny:1,glow:.55,rev:0}],seed:4};
  F.box(CLOCK_END+1,HOTEL[0]-.6,hv0+1,hv1-.9,11.32,12.12,{f:skylight,b:skylight});
  kit.set(0x69717a,K.metal);
  for(let u=CLOCK_END+2;u<HOTEL[0]-1;u+=3.2)
    F.flat(u-.018,u+.018,hv0+1,hv1-.9,12.137);
  for(const u of [-67.8,-66.6,-65.4]) {
    F.box(u,u+.16,9,9.16,11.38,13.2);
    F.box(u-.25,u+.38,9,9.16,12.85,13);
  }
  frontage(kit,F);
  hotel(kit,F);

  // ---- the service wings along the tracks ---------------------------------
  const tu1 = BASE[1];
  kit.set(CLAD, K.clad);
  F.box(ANNEX[0], ANNEX[1], ANNEX[2], ANNEX[3], 0, ANNEX[4], { f: { cols: 5, inset: 1, rows: win(3), seed: 21 }, b: { cols: 5, inset: 1, rows: win(3), seed: 22 },
    l: { cols: 8, inset: 1, rows: win(3), seed: 23 } });
  F.box(-152.8, -70.2, -24.8, -11.8, 0, 7.3, { f: { pitch: 3.7, inset: 1, rows: win(2), seed: 24 }, b: { pitch: 3.7, inset: 1, rows: win(2), seed: 25 },
    l: { cols: 3, rows: win(2), seed: 26 } });
  F.box(tu1, 100.3, -0.6, 12.4, 0, 7.6, { f: { pitch: 3.7, inset: 1, rows: win(2), seed: 27 }, b: { pitch: 3.7, inset: 1, rows: win(2), seed: 28 } });
  F.box(100.3, 110.3, -0.6, 26.8, 0, 7.6, { f: { cols: 2, rows: win(2), seed: 29 }, l: { cols: 4, inset: 0.5, rows: win(2), seed: 30 }, r: { cols: 7, rows: win(2), seed: 31 } });
  F.box(110.3, 152.8, -0.7, 12.4, 0, 6.4, { f: { pitch: 3.7, inset: 1, rows: win(2, { h: 1.6 }), seed: 32 }, b: { pitch: 3.7, inset: 1, rows: win(2, { h: 1.6 }), seed: 33 },
    r: { cols: 3, rows: win(2, { h: 1.6 }), seed: 34 } });
  // black ceramic along every foot, the way the red is carried on the real one
  kit.set(CLAD_DK, K.clad);
  for (const [a, b, c, d] of [[-70.26, hu0, hv0 - 0.06, 8.56], [-152.86, -70.2, -24.86, -11.74], [tu1, 100.3, -0.66, 12.46], [100.3, 110.36, -0.66, 26.86], [110.3, 152.86, -0.76, 12.46]])
    F.box(a, b, c, d, 0, 0.55, null, false);
}

// Keep the two open ends of the hall aligned for the campaign. The tower
// sits on a low podium. A player above it can pass either side of the slab.
export function nadraziSolids(f) {
  const { F } = fitFrame(null, f.o, 0, -1, true);
  const over = ([u0,u1,v0,v1,top],bot=0) => ({ ring: F.ring(u0,u1,v0,v1), holes:null, top, bot });
  const [a,b,c,d,top] = HALL;
  const walls = [over(BASE),over(HOTEL,4.7),over(ANNEX),over(HALL,top-.26),
    over([CLOCK_END,HOTEL[0],FRONT,AWNING,4.27],SOFFIT),
    over([ANNEX[0],a,ANNEX[3],FRONT,top]),over([22,HOTEL[0],c,d,top],BASE[4])];
  for (const v of [c,d]) {
    walls.push(over([a,GATE[0],v-.1,v+.1,top]),over([GATE[1],b,v-.1,v+.1,top]),
      over([...GATE,v-.1,v+.1,top],3.4));
  }
  for (const u of [a,b]) walls.push(over([u-.1,u+.1,c,d,top]));
  for (const r of [[-152.8,-70.2,-24.8,-11.8,7.3],[55,100.3,-.6,12.4,7.6],
    [100.3,110.3,-.6,26.8,7.6],[110.3,152.8,-.7,12.4,6.4],[22,47.4,12.5,23.5,4.7]])
    walls.push(over(r));
  return walls.concat(terraceSolids());
}
