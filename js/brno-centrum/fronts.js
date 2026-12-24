// Street fronts on the existing houses, as in Liège's Carré. Do not
// substitute solid landmarks for the shops. The player still uses the
// original doors, rooms and staircases when the near shell streams in.
import { K, hash2, ringCentroid, ringArea } from '../landmarkskit.js';
import { groundFor } from '../terrain.js';
import { entranceOf } from '../interiors.js';
import { frame, block, pane, label, round, stone, iron, X, Z } from './detail.js';
import { display } from './displays.js';
import { mamlas, omega, lipe, klein } from './palaces.js';

// Centroid, area, left/right ends seen from the street, cornice, bays,
// storeys above the shops, render, fascia, special composition.
const fronts=[
  [10.1,106.6,1161, 16.4,116.2,36.5,98.8, 20.67,8,4,0xe3d9c4,'','classic'],
  [37.7,129.7,1147, 44.1,107.4,21.4,127.2, 21.9,9,4,0xffefd7,'','classic'],
  [128.7,112.6,1508, 100.1,99.7,100.3,128.5, 21.3,7,4,0xe9e0c9,'U MAMLASŮ','atlas'],
  [128.6,87.6,1170, 99.9,78.6,100.3,99.6, 25.9,6,5,0x354748,'OMEGA','glass'],
  [118.5,68.9,629, 99.65,58.2,99.22,78.6, 16.91,7,3,0xe2afa7,'POINT CAFÉ','loggia'],
  [120.4,49.4,927, 101.6,36.3,99.7,58.2, 13.91,6,2,0xf6ebd7,'','classic'],
  [120.5,132.6,423, 100.3,128.5,103.1,142.7, 18.9,4,4,0xb64c40,'HUMANIC','red'],
  [120.3,143.9,265, 103.1,142.7,104.7,151, 18.45,3,4,0xe8e5db,'dm','classic'],
  [118.7,152.1,187, 104.7,151,106.3,159.1, 18.52,3,4,0xd1dace,'','classic'],
  [123.5,167,502, 106.3,159.1,119.3,180.4, 19.8,8,4,0xe4c6a9,'Raiffeisenbank','crown'],
  [81.2,172.5,411, 96.8,174.1,85.9,159.5, 16.68,6,3,0xdabc91,'KLEINŮV PALÁC','iron'],
  [54.4,166.1,982, 85.3,159.8,75.4,145.2, 20.86,5,4,0x547075,'Lidl','slats'],
  [47.9,150.8,902, 75.4,145.2,65.8,130.2, 21.05,6,4,0xd3be96,'','lipe'],
  [37.7,129.7,1147, 66,130.1,50,109.3, 21.9,8,4,0xffefd7,'PELLEGRINI','classic'],
  [10.1,106.6,1161, 36.3,96,19.7,82.1, 20.67,7,4,0xe3d9c4,"McDonald’s",'crown'],
  [-.6,89.4,506, 19.7,82.1,8.2,71.3, 20.49,5,4,0xf3e7d5,'NEW YORKER','classic'],
  [-26,76.2,1937, 8.2,71.3,-15.4,46.7, 23.8,10,5,0xe6e1d7,'Komerční banka','ribbon'],
  [-29,48.6,258, -15.4,46.7,-24,37.4, 18.4,4,4,0xe4cdb0,'U TOMANA','classic'],
  [-10.4,14.3,139, -9.5,24.2,-2.6,18.1, 22.87,3,5,0xd4b79c,'','classic'],
  [-.8,7.4,228, -2.6,18.1,10.3,7.3, 18.6,5,3,0xf2deb7,'ŠTATL','cream'],
  [13.2,-18,1593, 10.3,7.3,32.7,6.6, 21.3,7,3,0xe3aaa1,'FAnn','rose'],
  [13.2,-18,1593, 32.7,6.6,24,-29, 19.97,11,3,0xe6c7ae,'','classic'],
  [88.2,-3.2,567, 77.4,15.1,92.5,18.7, 21.66,5,4,0xf1c673,'','point'],
  [119.2,4.1,983, 104.4,23.5,135.7,26, 15.23,9,3,0xe8d8c6,'','spire'],
];
const wood=0x59402e;
const dark=0x363330;

function canopy(F,u,v,y,w,c) {
  const k=F.k;
  k.set(c);
  const corners=[F.P(u-w/2,v,y),F.P(u+w/2,v,y),F.P(u+w/2,v+1.93,y-.58),F.P(u-w/2,v+1.93,y-.58)];
  k.quad(...corners,0,1,0);
  k.quad(...corners,0,-1,0);
  block(F,u,v+1.93,y-.76,w,.055,.18,c,K.wood);
  for(const s of [-1,1]) {
    const x=u+s*(w/2-.06);
    k.set(iron,K.metal);
    F.slab([[v,y-1.11],[v+1.94,y-.61],[v,y-.98]],x-.025,x+.025,true);
  }
}

// The original door may be on a different street. Take it from the
// same plan as the lobby and leave the opening and both jambs clear.
function shops(F,W,n,name,style,marks,door) {
  const k=F.k;
  const opening=door && F.local(door.x,door.z);
  const cut=opening && Math.abs(opening[1])<2.1 ? opening[0] : Infinity;
  const dx=W/n, v=style==='atlas'?-.01:.29;
  const bg=style==='iron'?0x335659:style==='lipe'?wood:style==='loggia'?0x941e23:dark;
  for(let i=0;i<n;i++) {
    const u=(i+.5)*dx-W/2;
    const inset=style==='atlas' && i>0 && i<n-1 ? -1.39 : v;
    const y=k.rel(...F.xz(u,0))+.11-F.y;
    if(Math.abs(u-cut)<dx/2+1.13) continue;
    block(F,u,inset-.051,-2.6,dx-.03,.15,6.23,bg);
    const w=dx-.42, h=Math.max(1.7,3.35-y);
    display(F.sub(u,inset+.064,y+.15),w,h,i,style);
    block(F,u+dx/2-.09,inset+.14,-1.92,.21,.23,5.51,stone,K.stone);
  }
  block(F,0,v,3.56,W,.38,.54,bg);
  if(name==='STARBUCKS') {
    label(F,marks,name,-6.8,v+.23,3.84,5.9,.67,0x235345);
    label(F,marks,'ZLATÁ LOĎ',5.3,v+.23,3.84,5.1,.67,bg,0xf1cd83);
  } else if(style==='atlas') {
    label(F,marks,name,0,v+.23,3.8,2.77,.44,bg);
  } else if(name && name!=='dm' && name!=='Lidl') {
    label(F,marks,name,0,v+.23,3.84,Math.min(W*.71,name.length*.44+1.5),.67,bg);
  }
  if(style==='glass'||style==='loggia'||style==='red'||style==='classic' && W>24) {
    for(let i=0;i<3;i++) canopy(F,(i-1)*W/3,v+.2,3.42,W/3-.17,style==='loggia'?0xb52525:0xe6cca3);
  }
}

function turret(F,h,r) {
  round(F,0,0,[[r*.28,h-6.1],[r,h-4.81],[r,h+.53],[r*1.14,h+.68],
    [r*1.14,h+.97],[r*.89,h+1.14],[r*.89,h+2.81],[r,h+3.01]],0xe2d3bb,12);
  for(let i=0;i<6;i++) pane(F.sub(0,0,0,i*Math.PI/3),0,r*.91,h+1.37,r*.52,1.24,iron,.07,1,1);
  round(F,0,0,[[r*1.2,h+3],[r*.92,h+3.36],[r*1.06,h+3.97],[r,h+4.43],
    [r*.51,h+5.23],[.13,h+5.65],[.04,h+7.13]],0x474942,14,K.copper);
}

function upper(F,W,H,n,rows,color,style) {
  const k=F.k, dx=W/n, step=(H-4.31)/rows;
  const ornate=!['red','ribbon','slats'].includes(style);
  // A return at each end, with a lid, also covers the higher parapets
  // where OSM's residential floor count understates the palace storeys.
  k.set(color);
  F.box(-W/2,W/2,-.33,.24,4.05,H,null,true,true);
  if(style==='slats'||style==='ribbon'){
    for(let j=0;j<rows;j++){
      const y=4.25+j*step;
      pane(F,0,.29,y+.13,W-.26,step-.51,0x213238,.15,8,2);
      for(let i=1;i<n;i++) block(F,i*dx-W/2,.34,y,.105,.15,step,iron,K.metal);
      if(style==='slats') for(let i=1;i<13;i++) block(F,0,.46,y+i*step/13,W,.19,.076,0x639297,K.metal);
    }
    return;
  }
  const trim=style==='lipe'?0xa48d6d:style==='red'?0x672c29:0xf4e6cc;
  for(let j=0;j<rows;j++) {
    const y=4.23+step*j, h=step*(j===rows-1 ? .53:.63);
    if(ornate) block(F,0,.26,y+.24,W,.34,.113,trim);
    for(let i=0;i<n;i++){
      const u=(i+.5)*dx-W/2;
      const w=Math.min(dx*.57,2.1);
      const arch=(j===0 && style==='rose') || (style==='loggia' && i>=2 && i<=4 && j<2);
      const v=arch ? .49:.29;
      k.set(trim);
      F.face('f',u-w/2-.14,u+w/2+.14,v,v+.04,y+.56,y+h+.82);
      pane(F,u,v+.063,y+.68,w,h,[0x313034,0x49474b,0x443b32,0x27343b][(i+j*n)%4],hash2(i,j,n)>.68 ? .23+.21*hash2(i,j):.012,2,j===rows-1?2:3,!['point','rose','cream'].includes(style));
      if(!ornate) continue;
      block(F,u,v+.06,y+.46,w+.55,.39,.155,trim);
      if(arch) {
        k.set(0x463832,K.wood);
        F.slab(Array.from({length:11},(_,a)=>[u+w*.5*Math.cos(a*Math.PI/10),y+h+.66+.58*Math.sin(a*Math.PI/10)]),v,v+.09);
      } else if(j===0||j===1&&style==='rose'){
        k.set(trim);
        F.slab([[u-w*.66,y+h+.78],[u,y+h+1.24],[u+w*.66,y+h+.78]],.26,.55);
      } else block(F,u,v+.06,y+h+.78,w+.4,.28,.14,trim);
    }
  }
  for(const [h,d] of [[4.05,.51],[H-.59,.52],[H-.22,.79]]) block(F,0,.26,h,W+.075,d,.225,trim);
  if(style==='point'||style==='rose'||style==='cream'){
    for(let i=0;i<=n;i++) {
      const u=(i/n-.5)*(W-.46);
      block(F,u,.33,4.22,.27,.25,H-4.63,trim);
      block(F,u,.46,H-1.06,.51,.47,.45,trim);
    }
  }
}

// Two returns on the way into Zámečnická. The south corner is rounded,
// the north one has a single chamfer under the turret.
function corner(k,H,color,curved,door) {
  const faces=curved?5:1, W=curved?2.16:4.19;
  for(let i=0;i<faces;i++){
    const a=(i-2)*.409;
    const F=curved ? frame(k,46.6,110.8,Math.sin(a),-Math.cos(a)).sub(0,4.87)
                   : frame(k,37.66,97.33,1,-.071);
    upper(F,W,H,1,4,color,'classic');
    block(F,0,-.55,4.06,W,1.14,H-4.1,color);
    if(door && Math.abs(F.local(door.x,door.z)[0])<W/2+1.1 && Math.abs(F.local(door.x,door.z)[1])<2) continue;
    block(F,0,-.42,-1.7,W,1.12,5.83,dark);
    pane(F,0,.16,.12,W-.33,3.35,0x283237,.21,2,2);
    block(F,-W/2+.08,.16,-1.7,.19,.25,5.77,stone);
  }
  if(curved) round(frame(k,46.6,110.8),0,0,[[5.15,H-.03],[4.62,H+.51],[2.43,H+2.42],[0,H+3.36]],0x625e56,16,K.slate);
}

function decorate(k,row,marks,door,roof) {
  const [,,,x,z,a,b,H,n,rows,color,name,style]=row;
  const W=Math.hypot(a-x,b-z), F=frame(k,(x+a)/2,(z+b)/2,z-b,a-x);
  k.floodFn=(_x,y)=>.12+.32*Math.max(0,1-Math.abs(y-6)/17);
  shops(F,W,n,name,style,marks,door);
  if(style==='glass') return omega(F,W,H);
  // Cover the generic cornice on buildings with a large roof overhang.
  const reach=({rose:1.35,crown:1.41,atlas:.92,point:x>75?1.54:.88,lipe:.09})[style] ?? .49;
  const S=F.sub(0,reach);
  k.set(color);
  F.box(-W/2,W/2,-.09,reach,4.04,H,{b:false},true,true);
  upper(S,W,H,n,rows,color,style);
  if(name==='PELLEGRINI'||name==='McDonald’s') corner(k,H,color,name==='PELLEGRINI',door);
  if(style==='atlas') mamlas(S);
  if(style==='rose'){
    block(S,0,1.02,16.04,7.36,1.79,.24,stone);
    block(S,0,1.84,17.1,7.36,.1,.09,iron,K.metal);
    for(let i=-13;i<=13;i++) block(S,i*.279,1.84,16.28,.046,.054,.82,iron,K.metal);
  }
  if(style==='lipe') lipe(S,W,H,marks);
  if(style==='iron') klein(S,W,H);
  if(style==='red'||style==='ribbon'||style==='slats') return;
  if(style==='point' && x>75 || style==='spire' || style==='crown') turret(S.sub(style==='point'?W/2-1:1-W/2,-.94),H,1.26);
  if(style==='rose'||style==='cream'||style==='crown'){
    const s=style==='rose'?3.69:2.41;
    k.set(stone);
    S.slab([[-s,H],[-s*.83,H+.51],[-s*.64,H+.51],[0,H+2.23],[s*.64,H+.51],[s*.83,H+.51],[s,H]],-.45,.47);
    round(S,0,.25,[[.27,H+2.1],[.14,H+2.59],[0,H+2.77]],stone,7);
  }
  const copper=style==='point'||style==='rose'||style==='iron';
  k.set(copper?0x515951:0xb26242,copper?K.copper:K.tile);
  S.roof(-W/2,W/2,-8.4,.33,H,H+(copper?4.7:3.26),{hip0:2,hip1:2});
  // Bring the eaves back to the existing shell, closing the side cheeks.
  k.set(color);
  if(roof && roof<H) F.box(-W/2+.03,W/2-.03,-8.1,-.08,roof-.01,H-.014,{f:false});
}

// Match the surveyed wall to a building, independent of vertex numbering.
// Chunk workers receive the same ground, roads and rings as the main thread.
export function facades(k,ctx) {
  for(const f of ctx.buildings ?? []) {
    if(f._home!==ctx.key || !f.o?.length || f.y>.5) continue;
    const [x,z]=ringCentroid(f.o), area=Math.abs(ringArea(f.o));
    for(const row of fronts) {
      if(Math.abs(x-X-row[0])>1.3 || Math.abs(z-Z-row[1])>1.3 || Math.abs(area-row[2])>.06*area) continue;
      k.ground=groundFor(f,ctx.terrain);
      const door=entranceOf({...f},ctx.roads,ctx.buildings);
      decorate(k,row,ctx.marks,door,f.h);
    }
  }
}

// Corner of Rašínova and the square. A single model owns the continuous
// ochre facade, the roof and the freestanding monument collision pieces.
export function north(k,f,l,ctx) {
  const H=l.top;
  k.set(0xe4b76f);
  k.ringWalls(f.o,-3,H,e=>e.len<4?null:{pitch:3.5,rows:[5,9,13,17].map(y=>({y:y+3,h:2.1,w:1.55,glow:.26}))});
  for(const hole of f.i??[]) k.ringWalls(hole,-3,H,null,true);
  k.set(0x535953,K.copper);
  k.cap(f.o,f.i,H);
  decorate(k,[0,0,0,54.8,10.8,77.4,15.3,H,7,4,0xeabd77,'STARBUCKS','point'],ctx?.marks);
  decorate(k,[0,0,0,47,-20,54.8,10.8,H,9,4,0xeabd77,'KFC','classic'],ctx?.marks);
}
