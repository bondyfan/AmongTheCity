// St Ludmila. The first six metres of the footprint are the open stairs.
import { K } from '../landmarkskit.js';
import { dialTools, towerClock, polar, TAU } from '../tower-dial.js';
import { figure } from '../landmarks-gothic.js';
import { basilica, STEPS, pavingHeight, foot, FRONT } from './plan.js';
import { block, panel, gable, lancet, column } from './masonry.js';

const brick=0x917d6a, dark=0x514339, ashlar=0x9c8975, carved=0xbca88e;
const slate=0x38383c, iron=0x272429, bronze=0x56766c, gold=0xc5984c;
const signs=[-1,1];

function rose(F) {
  const d=dialTools(F.sub(0,.15),18.1,3.54);
  for(const s of signs) {
    block(F,s*3.93,.19,14.18,.24,.31,7.84,carved);
    block(F,0,.19,18.1+s*3.92-.12,8.13,.37,.24,carved);
    for(const t of signs) {
      const p=[s*.883,t*.883];
      d.turn(p,[[0,.054],[.11,.054,dark],[.147,.14,carved]],12,K.stone);
      d.marks(4,0,.094,.035,.101,ashlar,0,p);
    }
  }
  d.turn([0,0],[[0,.03],[.82,.03,0x211f28],[.86,.19,carved],[.9,.12,dark],
    [.95,.28,carved],[1,.01,ashlar]],48,K.stone);
  for (let i=0;i<12;i++) {
    const a=TAU*i/12;
    const c=polar(a,.603);
    d.turn(c,[[0,.063],[.121,.063,i%2?0x363945:0x412d32],[.146,.146,carved],[.161,.081,ashlar]],10,K.stone);
    d.stroke(polar(a,.16),polar(a,.46),.044,.18,carved);
    for(const s of signs) d.stroke(polar(a,.34),polar(a+s*.23,.57),.028,.168,carved);
    d.disk(polar(a+TAU/24,.77),.047,.17,ashlar,6);
  }
  d.turn([0,0],[[0,.05],[.144,.05,brick],[.174,.21,carved],[.19,.1,dark]],16,K.stone);
  d.marks(8,0,.135,.026,.148,carved);
}

function portal(F) {
  const k=F.k, base=F.k.rel(...foot)+pavingHeight, floor=base+STEPS.rise*STEPS.count;
  for(let i=0;i<STEPS.count;i++) {
    const edge=STEPS.nose-i*STEPS.run;
    const last=i===STEPS.count-1;
    k.set(i%2?0x837d77:0x8c867f,K.stone);
    F.box(-STEPS.half,STEPS.half,last?-.16:edge-STEPS.run,edge,
      base+STEPS.rise*i,base+STEPS.rise*(i+1),{b:false});
    k.set(0xb6aba0,K.stone);
    F.face('f',-4.47,4.47,edge,edge+.012,base+STEPS.rise*(i+1)-.042,base+STEPS.rise*(i+1));
  }
  for(const s of signs) {
    const side=F.sub(s*4.44,0);
    k.set(ashlar,K.stone);
    side.slab([[0,base-.5],[6.36,base-.5],[6.36,base+.6],[1.06,floor+.51],[0,floor+.51]],-.22,.22,true);
    block(F,s*3.59,.48,floor-.2,1.05,1.17,5.5,carved);
    gable(F,s*3.59,1.14,floor+5.25,.78,1.96,carved,1.2);
    for(let i=0;i<3;i++) column(F,s*(2.03+i*.32),.39+i*.24,floor,.148,4.25,i%2?ashlar:carved);
    figure(k,...F.xz(s*3.55,1.19),floor+.36,2.52,0xc0ad91);
  }
  gable(F,0,1.04,floor+4.25,3.97,6.1,carved,1.15);
  gable(F,0,1.08,floor+4.25,3.57,5.33,ashlar);
  for(let j=0;j<5;j++) {
    const width=6.28-j*.7;
    // Successive stone orders step into the shadow of the tympanum.
    lancet(F,0,1.11+j*.036,floor,width,4.1+width*.48,[dark,carved,ashlar,carved,dark][j],width*.48,K.stone);
  }
  panel(F,0,1.31,floor,3.35,3.61,0x251810,K.wood);
  for(const s of signs) for(let j=0;j<3;j++)
    panel(F,s*.8,1.33,floor+.21+1.11*j,1.36,.98,0x462e21,K.wood);
  block(F,0,1.32,floor+3.68,3.98,.25,.23,carved);
  for(const u of [-.75,0,.75]) figure(k,...F.xz(u,1.32),floor+3.91,u?1.01:1.55,carved);
  const seal=dialTools(F.sub(0,1.1),floor+7.82,.46);
  seal.turn([0,0],[[0,.02],[.82,.02,0x9a4933],[1,.12,gold]],12);
  block(F,0,.81,floor+10.08,.12,.15,1.53,gold,K.metal);
  block(F,0,.81,floor+11,.88,.15,.13,gold,K.metal);
}

function glazing(F,x,y,w,h) {
  lancet(F,x,.04,y,w+.44,h+.35,dark);
  lancet(F,x,.09,y+.04,w+.18,h+.08,carved);
  lancet(F,x,.138,y+.1,w,h-.15,0x282630);
  panel(F,x,.16,y,.11,h-w*.58,ashlar);
  for(const s of signs) lancet(F,x+s*w*.245,.174,y+h-w*1.12,w*.39,w*.56,ashlar);
  block(F,x,.06,y-.18,w+.5,.42,.18,ashlar);
}

function belfry(T,front) {
  const k=T.k;
  block(T,0,0,-1.7,6.05,6.05,44.1,brick,K.brick);
  for(const y of [8.4,16.9,22.9,31.8,39,42.2])
    block(T,0,0,y-.26,6.48,6.48,.29,dark);
  for(const s of signs) for (const t of signs) {
    const u=s*2.88,v=t*2.88;
    block(T,u,v,22.9,.58,.58,20.05,ashlar);
    k.set(dark,K.stone);
    T.pyramid(u-.39,u+.39,v-.39,v+.39,42.95,45.46);
  }
  for (const i of [0,1,2,3]) {
    const face=T.sub(0,0,0,i*Math.PI/2).sub(0,3.03);
    for(const s of signs) {
      lancet(face,s*1.12,.022,32.4,2.16,6.1,ashlar);
      lancet(face,s*1.12,.058,32.4,1.86,5.79,0x201e20);
      for(let j=0;j<12;j++)panel(face,s*1.12,.08,32.64+j*.36,1.78,.082,0x655957);
    }
    for(const u of [-1.46,0,1.46]) {
      lancet(face,u,.021,24,1.18,6.91,dark);
      lancet(face,u,.05,24.2,.89,6.46,0x705e53);
    }
    gable(face,0,.22,38.85,2.82,5.34,ashlar,.53);
    gable(face,0,.24,39.12,2.37,4.44,brick);
    gable(face,0,-.52,44.1,.56,3.54,ashlar,.7);
    gable(face,0,-.5,44.15,.37,2.37,slate);
    if(i===0) towerClock(face.sub(0,.28),40.52,1.26);
    else {
      const d=dialTools(face.sub(0,.27),40.52,1.22);
      d.turn([0,0],[[0,.02],[.93,.02,iron],[1,.09,gold]],16);
      d.marks(12,.66,.86,.072,.077,gold);
      d.stroke([-.41,.31],[0,0],.07,.08,gold);
      d.stroke([0,0],[.45,.52],.052,.08,gold);
    }
    if(i===0 || i===front) {
      glazing(face,0,9.3,1.69,6.36);
      glazing(face,0,17.92,1.22,3.96);
    }
  }
  k.set(slate,K.slate);
  k.lathe(...T.xz(0,0),[[3.41,42.35],[2.64,45],[.24,58.4],[0,59]],8,Math.PI/8);
  for(const s of signs)for(const t of signs) {
    const u=s*2.21,v=t*2.21;
    k.set(iron,K.metal);
    k.lathe(...T.xz(u,v),[[.34,42.4],[.27,45.6],[0,48.1]],6);
  }
  block(T,0,0,58.31,.16,.17,1.69,iron,K.metal);
  block(T,0,0,59.22,1.24,.17,.15,iron,K.metal);
}

export function ludmila(k,f) {
  const F=basilica(k);
  k.floodFn=(_,y)=> y>42?.29:y>31?.62:y<2?.16:.8;
  // A continuous stone plinth follows every buttress and the apsidal chapels.
  const contour=f.o.filter(([x,z])=>F.local(x,z)[1]<1);
  k.set(0x756453,K.stone); k.ringWalls(contour,-2,3.3); k.cap(contour,[],3.3);
  block(F,0,-26.8,2.99,10.96,53.8,19.92,brick,K.brick);
  block(F,0,-34.65,3,33.05,12.18,19.9,brick,K.brick);
  block(F,0,-19.58,3,22.9,23.84,10.7,brick,K.brick);
  block(F,0,-46.5,2.9,26.8,8.48,9.95,brick,K.brick);
  block(F,0,-26.8,22.64,11.44,53.79,.4,ashlar);
  block(F,0,-34.65,22.63,33.2,12.59,.41,ashlar);
  k.set(slate,K.slate);
  F.roof(-5.65,5.65,-53.8,.12,22.9,31.4,{alongV:true,gableHex:brick,gableKind:K.brick});
  F.roof(-16.55,16.55,-40.94,-28.38,22.9,31.4,{gableHex:brick,gableKind:K.brick});
  F.roof(-13.65,13.65,-51,-41.89,12.83,17.2,{hip0:2,hip1:2});
  k.set(brick,K.brick);
  k.lathe(...F.xz(0,-51.61),[[5.87,3.1],[5.87,22.85]],10);
  k.set(slate,K.slate);
  k.lathe(...F.xz(0,-51.61),[[6.1,22.85],[0,31.31]],10);
  k.set(bronze,K.copper);
  k.lathe(...F.xz(0,-34.65),[[1.27,29.3],[1.27,32],[.91,33.2],[.91,35],[1.24,35.2],[.12,43.5],[0,44.5]],8);
  for(const s of signs)for(const t of signs)
    k.lathe(...F.xz(s*.78,-34.65+t*.78),[[.21,31.47],[.21,34.8],[0,37.54]],5);
  for(const s of signs) {
    belfry(F.sub(s*8.6,-4.75),s===1?1:3);
    const side=F.sub(0,-34.65,0,s*Math.PI/2);
    const transept=side.sub(0,16.54);
    for(const u of [-2.57,0,2.57])glazing(transept,u,7.76,2.2,u?11.2:13.6);
    for(const u of [-2.18,0,2.18])glazing(transept,u,23.28,1.34,u?2.36:4.89);
    for(const t of signs)block(transept,t*4.8,.71,2.8,1.44,1.78,19.9,ashlar);
    const aisle=F.sub(s*11.46,-18.22,0,s*Math.PI/2);
    k.set(slate,K.slate);
    aisle.slab([[-6.12,17.95],[.34,13.62],[.34,13.38],[-6.12,17.71]],-10.44,10.44,true);
    for(const u of [-7.72,-2.58,2.58,7.72]) {
      glazing(aisle,u,5.09,2.45,7.31);
      glazing(aisle.sub(0,-5.95),u,17.92,1.54,4.13);
    }
    for(const u of [-10.32,-5.16,0,5.16,10.32]) {
      block(aisle,u,.74,2.97,1.29,1.79,10.71,brick,K.brick);
      block(aisle,u,.74,13.52,1.45,1.92,.31,ashlar);
    }
    for (const t of [5.1,10.68]) {
      block(F,s*t,-.85,0,1.08,2.13,22.93,brick,K.brick);
      for(const y of [4,8.39,16.87,22.7]) block(F,s*t,-.75,y,1.27,2.28,.25,ashlar);
    }
    block(F,s*8.48,-.58,0,5.5,1.16,3.46,brick,K.brick);
    block(F,s*8.6,-.87,3.36,5.6,1.81,4.83,brick,K.brick);
    block(F,s*8.6,.02,3.37,5.78,.44,.28,dark);
    panel(F,s*8.6,.05,1.68,.74,.51,iron);
    block(F,s*8.6,-1.62,8.16,5.89,.71,.24,ashlar);
    for(const u of [5.1,10.68]) {
      block(F,s*u,.23,3.98,.65,.14,18.66,ashlar);
      for(const y of [5.41,12.06,20.53])block(F,s*u,.29,y,.8,.25,.19,carved);
    }
  }
  gable(F,0,.38,22.81,5.45,8.89,dark);
  gable(F,0,.41,22.94,4.95,7.85,brick);
  block(F,0,.13,22.67,10.64,.63,.36,carved);
  for(const u of [-3.02,-1.51,0,1.51,3.02])lancet(F,u,.46,23.37,1.08,5.65-Math.abs(u)*1.23,dark);
  figure(k,...F.xz(0,.45),23.48,3.2,carved);
  rose(F);
  portal(F);
}

export const skyline = {
  id:'vinohrady-ludmila',frame:FRONT,ground:245.21,
  home:[-94474.7,-4861.5],box:[-94534,-4891,-94468,-4848],
  build(k,F) {
    block(F,0,-25,0,11,50,22.9,brick,K.brick);
    block(F,0,-34.65,0,33,12,22.9,brick,K.brick);
    block(F,0,-16,0,23,29,14,brick,K.brick);
    k.set(slate,K.slate);
    F.roof(-5.6,5.6,-52,0,22.9,31.4,{alongV:true,gableHex:brick});
    F.roof(-16.5,16.5,-41,-28,22.9,31.4,{gableHex:brick});
    k.lathe(...F.xz(0,-34.65),[[1.23,29],[.86,35],[0,42]],8);
    for(const s of signs) {
      block(F,s*8.6,-4.75,0,6.05,6.05,42.4,brick,K.brick);
      k.set(slate,K.slate);
      k.lathe(...F.xz(s*8.6,-4.75),[[3.41,42.35],[2.64,45],[0,60]],8,Math.PI/8);
    }
  }
};
