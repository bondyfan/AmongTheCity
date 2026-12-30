// Detail is streamed with the playable store. Reuse the game's indoor
// light field, contact shadows, wood and steel, and batch all print together.
import { kitchenKit } from '../mcdonalds/kit.js';
import { oak,steel,lamp,grout } from '../mcdonalds/materials.js';
import { graphics,releaseGraphics } from './art.js';
import { stock } from './stock.js';
import { SPRAVEDLNOST } from './plan.js';
import { mullions } from '../build.js';

const ash=0xeaca9d, trim=0x262b2c, alloy=0xb6bab7, butter=0xffd21a;
const paper=0xfff9ec, warm=0xffe6bc;
const turn=Math.PI/2;

function entry(K,site,L,colliders) {
  const {box,panel}=K,{room:R,lane}=L;
  const [a,b]=R.from(site.door.x,site.door.z), w=site.door.w;
  // Only extend the vestibule as far as the clear space before the baskets.
  const length=Math.min(2.5,-a+.44);
  if(length>.63 && Math.abs(b-lane.c)<.35) {
    const hw=Math.min(1.65,w/2-.06), end=a+length;
    box(b,.014,a+length/2,hw*2,.028,length,0x444646);
    box(b,2.7,a+length/2,w,.155,length,trim);
    for(const j of [-1,1]) {
      box(b+j*.68,2.62,a+length/2,.095,.03,length*.84,warm,lamp);
      box(b+j*(hw-.048),1.31,end,.088,2.62,.09,alloy,steel);
      if(length>1.3) {
        const x=b+j*(hw-.048), mid=a+.5*length;
        box(x,1.32,mid,.056,2.64,length-.19,0x3c474a,7);
        box(x-j*.038,1.22,mid,.026,.057,length-.2,butter);
        panel('club',x-j*.056,1.72,mid,1.01,.38,-j*turn);
        const u=R.r.u0+x, v=R.r.v1-end;
        colliders.push([u-.055,u+.055,v-.045,v+length-.06]);
      }
    }
    panel('brand',b,2.49,end+.053,.84,.285,Math.PI);
  }
  // Security pedestals, with no solid bar across the walking lane.
  const gate=L.aTill1-.2;
  for(const j of [-1,1]) {
    const x=lane.c+j*1.35;
    box(x,.765,gate,.12,1.53,.52,alloy,steel);
    box(x,1.51,gate,.13,.04,.48,0x75d77c,lamp);
    box(x,.84,gate,.14,1.2,.53,butter);
    panel('brand',x,.98,gate-.275,.131,.053);
    panel('brand',x-.076*j,.88,gate,.475,.19,-j*turn);
    const u=R.r.u0+x,v=R.r.v1-gate;
    colliders.push([u-.07,u+.07,v-.265,v+.265]);
  }
  // Decals sit inside the mullions. Leave the first sliding leaf width clear.
  for(const seg of site.segs) {
    if(seg.kind!=='glass' || seg.len<4)continue;
    const [a0,b0]=R.from(...seg.a),[a1,b1]=R.from(...seg.b);
    const {n}=mullions(seg.len),step=seg.len/n;
    const yaw=Math.atan2(seg.mx*site.ux+seg.mz*site.uz,seg.mx*site.nx+seg.mz*site.nz);
    const side=seg.edge!==site.door.edge;
    for(let j=0;j<n;j++) {
      const t=(j+.5)/n,x=b0+t*(b1-b0),z=a0+t*(a1-a0);
      if((!side && Math.abs(x-b)<w+step*.5) || j%5===4)continue;
      const h=side?1.84:1.18;
      for(const face of [0,Math.PI])panel('glass'+j%3,x-.039*Math.sin(yaw),.22+h/2,
        z+.039*Math.cos(yaw),step-.12,h,yaw+face);
    }
  }
}

function hanging(K,id,x,a,y,w,h,H) {
  const {box,panel}=K;
  box(x,y,a,w+.04,h+.04,.063,trim);
  panel(id,x,y,a-.037,w,h);
  panel(id,x,y,a+.037,w,h,Math.PI);
  const lo=y+h/2;
  for(const j of [-1,1])box(x+j*w*.37,(H+lo)/2,a,.016,H-lo,.016,trim);
}

function produce(K,f,L) {
  const {box,panel}=K,{a,b,len}=f, s=b>L.lane.c?1:-1;
  box(b,.31,a,1.02,.58,len,trim);
  for(let i=0;i<3;i++) box(b,.16+i*.17,a,1.04,.153,len-.01,ash,oak);
  panel('wood',b,.351,a-len/2-.009,.944,.415);
  box(b+s*.5,.809,a,.053,.426,len,trim);
  box(b-s*.497,.618,a,.066,.123,len,trim);
  box(b-s*.529,.59,a,.02,.065,len,alloy,steel);
  for(let i=0;i<5;i++) {
    const z=a-len/2+i*.6;
    for(let j=0;j<4;j++)box(b+s*(j-1.5)*.243,.66+j*.093,z,.245,.137,.025,trim);
    if(i<4)panel((i+f.v)%2?'rajcata':'jablka',b-s*.549,.61,z+.3,.23,.157,-s*turn);
  }
}

function bakery(K,f,L,H) {
  const {box,panel}=K,{a,b,len}=f,s=b<L.room.W/2?1:-1;
  box(b,1.61,a,.48,3.22,len+.02,0xae5c3c,grout);
  for(const y of [.42,.9,1.38,1.86]) {
    box(b+s*.27,y,a,.34,.066,len,0xc58a4c,oak);
    box(b+s*.422,y-.032,a,.031,.08,len,ash,oak);
    box(b+s*.39,y-.082,a,.04,.024,len-.05,warm,lamp);
    for(let u=.65;u<len;u+=1.3)panel(y===.42?'chleb':'rohlik',b+s*.445,y,a-len/2+u,.23,.146,s*turn);
  }
  box(b+s*.31,2.136,a,.36,.078,len,ash,oak);
  box(b+s*.47,2.089,a,.057,.024,len,warm,lamp);
  const span=Math.min(len-.15,2.95);
  if(span>1)panel('bread',b+s*.27,2.66,a,span,Math.min(.921,span*.34),s*turn);
  if(len>3)hanging(K,'bakery',b+s*1.23,a-len/2+.48,2.77,2.35,.405,H);
  for(const z of [-1,1])box(b,1.61,a+z*(len/2+.012),.56,3.22,.04,ash,oak);
}

function register(K,t,H) {
  const {box,panel}=K,{a,b,i}=t;
  // Side advertising, scanner plate, terminal and a shallow rack of sweets.
  box(b-.05,.475,a, .61,.46,3.16,0x57595b,steel);
  box(b-.05,.72,a+.627,.62,.089,1.925,butter);
  box(b-.04,.88,a-.44,.493,.045,.434,alloy,steel);
  box(b-.04,.907,a-.44,.328,.017,.24,0x172221,7);
  box(b-.04,.918,a-.44,.21,.008,.01,0xef2417,lamp);
  box(b+.12,1.038,a-.915,.095,.013,.081,0x76ad9b,lamp);
  panel('club',b+.264,.472,a+.56,.923,.347,turn);
  box(b-.285,1.216,a+.732,.109,.683,1.36,trim);
  for(let j=0;j<3;j++) {
    const h=.98+j*.186;
    box(b-.202,h,a+.732,.214,.035,1.37,paper);
    for(let m=0;m<8;m++) {
      const c=[0xe85224,0x388d63,0x286790,0xf2bb27,0xd03127][(j+Math.floor(m/2)+i)%5];
      box(b-.17,h+.085,a+.171+.16*m,.105,.127,.148,c);
    }
  }
  box(b,2.23,a+1.528,.598,.246,.13,trim);
  panel('promo',b,2.23,a+1.602,.564,.213,Math.PI);
  const x=b-.3,z=a+1.528;
  box(x,3.27,z,1.06,.12,.124,ash,oak);
  hanging(K,'lane'+i,x,z,2.802,.568,.815,H);
}

function shelves(K,L,H) {
  const {box,panel}=K;
  for(const row of L.rows) {
    hanging(K,row.cat,row.b,row.a0+.47,2.69,2.53,.435,H);
  }
  const {W,D}=L.room;
  for(const f of L.fixtures) {
    const {a,b,len}=f;
    if(f.t==='gondola') {
      const z=a-len/2;
      box(b,.955,z,.92,1.8,.073,trim);
      // Visible aisle ends have shallow shelf lips and cartons in colour blocks.
      for(let i=0;i<5;i++) {
        const h=.179+i*.321;
        box(b,h,z-.04,.92,.047,.102,paper);
        for(let j=0;j<4;j++) {
          const hue=[0x4e9577,0xb62828,0xffbf22,0x1961aa,0xe3752c,0xeeeece][(f.k+i+Math.floor(j/2))%6];
          box(b-.332+j*.222,h+.152,z-.043,.205,.251,.058,hue);
        }
      }
      panel(f.k%2?'promo':'club',b,1.712,z-.055,.892,.283);
      box(b,1.848,a,.939,.064,len,0x464747);
    }
    if(f.t==='chiller') {
      box(b,2.188,a,.01+len,.204,.8,ash,oak);
      box(b,2.068,a-.481,len,.048,.045,0xfffefa,lamp);
      for(let n=0;n<=Math.round(len/1.3);n++) {
        const x=b-len/2+n*1.3;
        box(x,1.153,a-.39,.045,1.82,.066,alloy,steel);
        box(x,.978,a-.449,.035,.67,.064,trim);
      }
      for(let n=0;n<Math.floor(len/5.5);n++)panel('dairy',b-len/2+2.72+n*5.5,2.19,a-.412,1.375,.199);
    }
    if(f.t==='self') {
      const x=b+f.face*.254;
      box(b,1.25,a,.163,.532,.599,trim);
      panel('screen',b+f.face*.184,1.32,a,.521,.238,f.face*turn);
      box(x,.87,a,.041,.087,.598,butter);
      panel('brand',x+f.face*.033,.638,a,.53,.213,f.face*turn);
      box(x,.992,a,.043,.013,.324,0xfa4937,lamp);
    }
    if(f.t==='produce')produce(K,f,L);
    if(f.t==='bakery')bakery(K,f,L,H);
    if(f.t==='baskets') {
      for(let i=0;i<7;i++)box(b,.14+.085*i,a,.367,.032,.51,0xef2925);
      panel('brand',b,.606,a-.26,.282,.112);
    }
  }
  if(W>12 && D>12) {
    const x=Math.max(3,Math.min(W-3,L.lane.c));
    box(x,2.922,D-.63,5.75,1.28,.116,0x20453a);
    panel('brand',x,2.904,D-.702,2.573,1.018);
  }
}

export function billaRoom(site,L,group,lighting,colliders,H) {
  const art=graphics(), K=kitchenKit(site,L,group,lighting,art);
  const {box,cyl}=K,c=L.lane.c;
  entry(K,site,L,colliders);
  shelves(K,L,H);
  for(const t of L.tills)register(K,t,H);
  if(L.selfs.length) {
    const x=(L.selfs[0].b+L.selfs[1].b)/2;
    hanging(K,'self',x,L.aTill1-.19,2.79,1.82,.717,H);
  }
  const z=L.aAisle0, last=L.fixtures.filter(f=>f.t==='produce').at(-1);
  if(last) {
    const len=last.a+1.14-z;
    hanging(K,'fresh',c,z+.68,2.934,3.45,1.002,H);
    for(const s of [-1,1]) {
      const x=c+s*1.73;
      box(x,3.54,z+len/2,.104,.119,len,ash,oak);
      box(x-s*.22,3.463,z+len/2,.075,.056,len-.24,warm,lamp);
      for(const a of [z+.285,z+len-.22]) {
        box(x,2.224,a,.085,2.68,.085,ash,oak);
        cyl(x-s*.205,3.355,a,.134,.173,trim);
        cyl(x-s*.205,3.258,a,.114,.028,warm,lamp);
      }
    }
    box(c,3.541,z+.68,3.55,.13,.133,ash,oak);
  }
  const corner=site.key===SPRAVEDLNOST;
  // Lighting profiles are shared by all surfaces of this room only.
  lighting.uniforms.stoneTint.value.set(corner?.87:.81,.797,.735);
  lighting.uniforms.lampTint.value.set(1.07,1.01,.927);
  const detail=K.finish(),removeStock=stock(site,L,group,lighting);
  return {dispose(){detail.dispose();removeStock();releaseGraphics();}};
}
