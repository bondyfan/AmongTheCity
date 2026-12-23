import * as T from 'three';
import { BAR, STAIR, rise } from './plan.js';
import { cage, lobby, wings } from './hall.js';
import { palette } from './palette.js';
import { finish } from './hall-light.js';
import { type } from './hall-print.js';
import { studio, sign } from './materials.js';
import { head, truss } from './detailRig.js';
import { rigLayout } from './beams.js';
import { hallShow } from './hall-show.js';

const dark=0x221f30,steel=0x9494a9,brass=0xf5ae58,oak=0xad6445,red=0x9a2644;
const pink=0xff4c94,gold=0xffba39,ice=0x47dafa,cream=0xffdca2;
const sides=[-1,1];
const {PI}=Math;

function speakers({box,cyl},b) {
  const {u,v,y}=b;
  box(u,y+1.18,v,.85,2.38,.9,0x151721);
  for(const h of [.48,1.3,1.98]) {
    const d=h>1.8?.32:.68;
    cyl(u,h+y,v-.46,d,.05,d,steel,0,PI/2);
    cyl(u,h+y,v-.5,d*.91,.06,d*.91,0x272339,0,PI/2);
    cyl(u,h+y,v-.55,d*.43,.05,d*.43,0x0f1019,0,PI/2);
  }
  box(u,y+2.28,v-.46,.18,.036,.03,ice,1);
}

function lounge({box,cyl},b) {
  const {u,v,sign:s}=b;
  box(u,.165,v,.95,.32,2.74,red);
  box(u+.36*s,.65,v,.22,.85,2.74,red);
  for(let i=-3;i<=3;i++) {
    box(u+.205*s,.72,v+i*.385,.12,.66,.36,0xc74153);
    box(u-.1*s,.349,v+i*.385,.72,.07,.375,0xba3552);
  }
  for(const j of sides) box(u,.51,v+j*1.35,.96,.4,.12,0x601d3a);
  const x=u-s*1.18;
  box(x,.59,v,.73,.07,1.66,oak,3);
  cyl(x,.3,v,.09,.6,.09,brass);
  cyl(x,.02,v,.45,.04,.45,dark);
  cyl(x,.73,v,.114,.21,.114,cream,1);
  cyl(x,.85,v,.145,.05,.145,brass);
  for(const j of sides) {
    cyl(x,.71,v+j*.43,.085,.17,.085,0xe7b57d);
    cyl(x,.8,v+j*.43,.089,.02,.089,cream,1);
  }
}

export function counter({box,cyl},b,H,bar) {
  const {u,v,d,sign:s}=b;
  const x=u+s*1.57;
  box(u,.48,v,.67,.96,d,oak,3);
  box(u,1.02,v,.91,.12,d+.06,0x482337,finish.metal);
  box(u-s*.394,.92,v,.035,.038,d,cream,1);
  box(u-s*.41,.18,v,.048,.045,d,brass);
  for(let i=-10;i<=10;i++) box(u-s*.35,.52,v+i*d/21,.03,.77,.025,bar?brass:0x552512);
  box(x+s*.18,1.36,v,.09,2.7,d,0x291e34);
  for(let k=0;k<4;k++) {
    const y=.96+k*.48;
    box(x,y,v,.33,.06,d,oak,3);
    box(x-s*.176,y,v,.025,.02,d,k%2?pink:cream,1);
    for(let i=-10;i<=10;i++) {
      const z=v+i*(d-.56)/21, h=.15+.057*((i+10+k)%3);
      const color=[0xf1ad50,0x227e68,0x9ab8e2,0xce4653,0xe9761c][(i+10+k)%5];
      cyl(x,y+.03+h/2,z,.113,h,.113,color);
      cyl(x,y+h+.064,z,.054,.084,.054,color);
      cyl(x,y+.113,z,.115,.063,.115,i%2?0xefe0bc:0x312542);
    }
  }
  for(let i=-2;i<=2;i++) {
    const z=v+i*.99;
    cyl(u,H/2+1.12,z,.016,H-2.23,.016,steel);
    if(bar) cyl(u,2.23,z,.36,.19,.36,brass,finish.metal);
    else {
      for(let j=0;j<5;j++) cyl(u,2.171+.033*j,z,.37-.056*j,.041,.37-.056*j,0x231e21,finish.metal);
      cyl(u,2.141,z,.373,.02,.373,brass,finish.metal);
      cyl(u,2.336,z,.089,.111,.089,dark);
    }
    cyl(u,2.126,z,.31,.043,.31,cream,1);
    if(bar) cyl(u,1.17,z,.097,.18,.097,0xcacada);
    else {
      cyl(u,1.087,z,.125,.01,.125,0x221f21);
      cyl(u,1.164,z,.076,.148,.076,0xa15913);
      cyl(u,1.242,z,.08,.019,.08,0xffdda7);
    }
  }
  // Brass rail with brackets, under-counter reflections and a tray of glasses.
  cyl(u-s*.52,.24,v,.047,d-.29,.047,brass,finish.metal,PI/2);
  for(const j of [-1,0,1]) {
    const z=v+j*(d*.5-.27);
    box(u-s*.39,.24,z,.28,.036,.054,brass,finish.metal);
    for(let k=0;k<3;k++) {
      const vz=z+(k-1)*.142;
      cyl(u+s*.2,1.15,vz,.086,.14,.086,steel,finish.metal);
      cyl(u+s*.2,1.214,vz,.089,.009,.089,cream,1);
    }
  }
  box(u,1.27,v+.28,.08,.36,.51,steel,finish.metal);
  for(let k=-1;k<=1;k++) {
    box(u-s*.11,1.4,v+.28+k*.18,.22,.037,.04,brass);
    cyl(u-s*.18,1.51,v+.28+k*.18,.048,.21,.048,dark);
  }
}

function stage(root,kit,p,H) {
  const {box,cyl}=kit, bar=p===BAR, col=bar?pink:gold;
  const y=bar?0:.72,z=p.end-1.11;
  if(!bar) {
    box(0,.35,p.end-1.68,7.15,.73,3.36,0x362339,3);
    box(0,.68,p.stage-.01,7.15,.04,.07,gold,1);
    for(let i=-9;i<=9;i++) {
      cyl(i*.37,2.6,p.end-.23,.48,4.05,.32,i%2?0x7d1d25:0x631c2f);
    }
    for(const s of sides) {
      // Monitor wedges, mic stands and side-fill cabinets.
      box(1.73*s,.93,p.stage+.32,1,.4,.55,dark,0,-.27);
      for(let j=0;j<7;j++) box(1.73*s,1.045+j*.027,p.stage+.054,.87,.012,.02,steel);
      cyl(s*2.35,.76,p.stage+.85,.4,.065,.4,dark);
      cyl(s*2.35,1.5,p.stage+.85,.034,1.48,.034,steel);
      cyl(s*2.35,2.26,p.stage+.85,.046,.68,.046,dark,0,.98);
      cyl(s*2.35,2.41,p.stage+1.1,.09,.2,.09,steel,0,.98);
    }
  } else {
    for(let i=-15;i<=15;i++) {
      const h=1+.64*Math.cos(i*.84);
      box(i*.197,1.44,p.end-.17,.073,h,.05,i%2?pink:ice,1);
    }
  }
  // Twin decks, platters, channels and a softly luminous equaliser.
  box(0,y+.54,z,bar?5.36:3,1.08,.76,0x34203a);
  box(0,y+1.06,z,bar?5.41:3.1,.065,.89,dark);
  for(const s of sides) {
    cyl(.74*s,y+1.12,z,.54,.07,.54,steel);
    cyl(.74*s,y+1.16,z,.47,.02,.47,dark);
    cyl(.74*s,y+1.18,z,.09,.025,.09,col,1);
    for(let j=0;j<6;j++) box(s*(.055+.055*j),y+1.12,z,.028,.05,.15,j%3?cream:ice,1);
  }
  for(let i=-15;i<=15;i++) {
    if(bar) box(i*.081,y+.53,z-.39,.052,.56,.03,i%3?col:ice,finish.meter);
    else box(i*.081,y+.53,z-.39,.055,.56,.03,i<0?0x5ca7ff:0xff6934,finish.meter);
  }
  if(bar) sign(root,'PROSTĚ','T A N Č Í R N A',0,2.48,p.end-.27,3.5,.95,'#ff8cc4');
  else type(root,p.label.toLocaleUpperCase('cs'),0,3.41,p.end-.49,5.47,1.26,.68);
  const rig=rigLayout(p,H);
  for(const lamp of rig) {
    if(!lamp.side)truss(kit,0,H-.105,lamp.z,Math.min(p.width*2-.48,8.6),16,.148,steel);
    head(kit,lamp.x,lamp.y,lamp.z,lamp.color);
  }
  // Diffusers alternate with dark acoustic baffles, kept off the lenses.
  const length=p.stage-Math.max(p.gate+1,p.stage-9.6);
  for(const s of sides) {
    const x=(p.width-.48)*s;
    cyl(x,H-.28,p.stage-length/2,.27,length,.27,0x443746,finish.metal,PI/2);
    for(let i=0;i<8;i++) {
      const z=p.stage-length*(i+.5)/8;
      cyl(x,H-.28,z,.31,.05,.31,steel,finish.metal,PI/2);
      const u=s*(p.width-1.25);
      box(u,H-.046,z,.325,.075,length/8-.12,0x372334,finish.metal);
      box(u,H-.092,z,.034,.023,length/8-.24,i%3?palette(p).beams[s+1]:cream,1);
    }
    for(let j=0;j<4;j++) {
      const z=p.stage-.24-(j+.5)*length/4;
      box(s*(p.width-.19),H-.67,z,.248,.42,.36,dark,finish.metal);
      box(s*(p.width-.19),H-.9,z,.19,.037,.27,cream,1);
    }
  }
}

function stair({box},root) {
  const {start,end,count}=STAIR;
  const tread=(end-start)/count, top=BAR.drop;
  box(0,top-.075,start/2-.15,2.59,.15,start+.32,dark);
  for(let i=0;i<count;i++) {
    const v=start+i*tread,y=rise(BAR,v+tread);
    box(0,y-.14,v+tread/2,2.59,.28,tread+.008,0x62465d);
    box(0,y-.009,v+tread-.016,2.56,.028,.045,i%3?brass:cream,i%3?0:1);
  }
  const pitch=Math.atan2(top,end-start);
  for(const s of sides) {
    for(const h of [.26,.94,2.16]) {
      box(s*(h===.94?1.17:1.26),top/2+h,(start+end)/2,.055,.052,
        Math.hypot(end-start,top),h===.94?brass:h>1?pink:cream,h===.94?0:1,pitch);
    }
    for(let i=0;i<=6;i++) {
      const v=start+(end-start)*i/6;
      box(s*1.22,rise(BAR,v)+.95,v,.16,.04,.04,brass);
    }
  }
  box(0,top/2+2.77,(start+end)/2,2.8,.14,Math.hypot(end-start,top),0x241a2e,0,pitch);
  box(0,top+2.74,.35,2.8,.19,.96,0x241a2e);
  box(0,2.96,end,2.65,.5,.25,0x26192a);
  for(let i=0;i<6;i++) {
    const v=start+(end-start)*(i+.5)/6;
    box(0,rise(BAR,v)+2.64,v,2.51,.045,.045,i%2?pink:cream,1,pitch);
  }
  sign(root,'VÝCHOD ↑','',0,2.85,end+.15,1.6,.38,'#91ffbf',0);
}

export function interior(root,p,plan,clock) {
  const kit=studio(root,p,clock,plan), {box,cyl}=kit;
  const bar=p===BAR,{start,H}=plan, w=p.width;
  const mid=(p.end+start)/2,d=p.end-start;
  box(0,-.071,mid,2*w,.14,d+.03,bar?0x664451:0x57494b,4);
  box(0,H+.05,mid,2*w,.12,d+.04,0x211c28);
  for(const b of plan.blocks) {
    if(b.kind==='leaf'||b.kind==='counter' && b.w<1 || b.kind==='seat'||b.kind==='table'||b.kind==='stage') continue;
    if(b.kind==='stack') {speakers(kit,b);continue;}
    const brick=b.kind!=='counter';
    box(b.u,b.y+b.h/2,b.v,b.w,b.h,b.d,brick?(bar?0x854555:0x924d37):oak,brick?2:3);
  }
  for(const s of sides) cage(kit,s*1.721,2.87,p.gate-.37);
  for(const b of plan.bars) counter(kit,b,H,bar);
  for(const b of plan.seats) lounge(kit,b);
  if(bar) {
    stair(kit,root);
    for(const s of sides) {
      box(s*1.52,1.25,p.gate,.135,2.52,.38,dark);
      box(s*1.46,1.25,p.gate-.2,.039,2.53,.042,pink,1);
      box(s*(w-.16),.15,mid,.052,.048,d,pink,1);
      box(s*(w-.16),H-.16,mid,.052,.048,d,pink,1);
      for(let i=0;i<9;i++) box(s*(1.84+i*.6),1.25,p.gate-.14,.065,2.5,.1,brass);
      for(let v=start+1.2;v<p.end;v+=2) {
        const x=s*(w-.36);
        box(x,H-.28,v,.19,.5,.21,dark);
        cyl(x,H-.53,v,.15,.06,.15,cream,1);
      }
    }
    box(0,2.48,p.gate-.195,3.04,.04,.04,pink,1);
    sign(root,'TANČÍRNA','',0,2.8,p.gate-.16,2.38,.49,'#ff99bb');
    sign(root,'SALONEK','',-5.68,2.47,start+.2,2.45,.49,'#ffd9a1',0);
    for(const {u,v} of plan.lamps) {
      cyl(u,2.86,v,.02,.62,.02,brass);
      cyl(u,2.54,v,.52,.24,.52,0xc36842);
      cyl(u,2.4,v,.42,.04,.42,cream,1);
    }
  } else {
    for(let i=1;i<(p.end-1)/3;i++) {
      box(0,H-.19,1+i*3,2*w,.24,.19,0x4b3743);
      box(0,H-.32,1+i*3,2*w,.027,.053,steel);
    }
    wings(kit,H,p);
    lobby(root,kit,plan.blocks.find(b=>b.kind==='table'),p);
  }
  sign(root,'VÝCHOD ↑','',0,2.78,p.gate+.16,1.65,.45,'#96ffd7',0);
  stage(root,kit,p,H);
  kit.finish();
  return hallShow(root,p,H);
}
