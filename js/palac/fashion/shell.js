import {coal,milk,steel,timber,metal,plank,tile,glow,mirror} from './geometry.js';
import {backdrop} from './decor.js';
import {lettering} from './printing.js';

// Match the existing door opening, jambs, threshold, and glazing planes.
// The portal can recess the display but never moves the door into the aisle.
export function frontage(g,display){
  const {w,p,box,glass,sign,solid}=g;
  const gap=Math.min(w-.72,Math.max(2.3,Math.min(w*.5,5.7)));
  const bay=(w-gap)/2,portal=p.portal;
  const framed=portal==='frame'||portal==='monument';
  const height=portal==='tailor'?3.64:portal==='blade'?3.49:3.42;
  box(0,.201,height,w-.07,.39,4.73-height,p.panel);
  // Painted lightbox behind the locally typeset name.
  const nameWidth=Math.min(w-.48,portal==='monument'?9.85:8.28);
  box(0,.044,height+.038,w-.13,.14,4.63-height,p.panel,glow);
  sign(0,-.032,(height+4.67)/2,nameWidth,Math.min(1.11,4.61-height));
  box(0,.096,height-.043,w-.11,.16,.04,milk,glow);
  if(portal==='band'||portal==='script'){
    box(0,.035,height-.119,w-.09,.11,.066,p.accent,glow);
    if(p.id===90||p.id===205)box(0,.028,height-.172,w-.12,.085,.052,0xb42130);
  }
  for(const s of [-1,1]){
    const x=s*(gap/2+bay*.5),edge=s*(w/2-.16),post=s*gap/2;
    box(edge,.14,0,.3,.28,4.73,p.panel,portal==='slats'?timber:metal,true);
    box(post,.11,0,.095,.15,3.46,framed?p.accent:steel,metal,true);
    solid(x,.12,.17,bay,.055,3.28);
    glass([x-bay/2,.12,.17],[x+bay/2,.12,.17],[x+bay/2,.12,height],[x-bay/2,.12,height]);
    box(x,.12,0,bay,.19,.17,p.fixture,metal);
    for(let i=2;i<bay;i+=2)box(s*(gap/2+i),.12,.15,.029,.12,height-.15,steel,metal);
    if(portal==='stripes'){
      for(let i=0;i<13;i++)box(edge-s*.066,.042,.17+i*.25,.42,.101,.251,i%2?milk:coal);
      box(post,.032,.15,.116,.06,3.25,p.panel);
    }else if(portal==='slats'){
      for(let j=0;j<5;j++)box(edge-s*(j-.9)*.104,.09,.03,.071,.165,3.34,j%2?p.fixture:p.accent,timber);
    }else if(portal==='blade'&&s===1){
      box(edge-s*.1,.068,.18,.48,.117,4.41,p.accent);
      box(edge-s*.32,.037,.18,.036,.054,4.41,milk,glow);
    }else if(framed||portal==='tailor'){
      box(post+s*.078,.042,.05,.098,.072,height-.054,p.accent,metal);
      box(x,.125,height-.129,bay,.113,.058,p.accent,metal);
      if(portal==='monument')box(edge-s*.11,.04,.053,.51,.098,4.64,p.panel,metal);
    }else if(portal==='script'){
      box(edge,.041,.04,.243,.106,4.69,p.accent);
      box(x,.114,.16,bay,.11,.042,milk,glow);
    }
    backdrop(g,x,bay,s);
    display(g,x,bay,s);
  }
}

function wallStock(g,s){
  const {p,d,w,box,solid,point,k}=g;
  const x=s*(w/2-.26),length=d-3.02;
  const count=Math.max(1,Math.round(length/4.2)),span=length/count;
  const uv=lettering(k,p,'stock');
  const depth=w<5?.1:.27;
  for(let i=0;i<count;i++){
    const z=2.27+span*(i+.5);
    const at=(a,h)=>point([x-s*.043,z+a*(span-.07)/2,h]);
    k.quad(at(-1,.32),at(1,.32),at(1,2.34),at(-1,2.34),0xffffff,'fashionPrint',.92,uv);
    box(x-s*depth*.45,z-span/2,.18,.14+depth,.06,2.35,p.fixture,timber);
    box(x-s*depth*.45,z,.14,.15+depth,span,.18,p.fixture,timber);
    box(x-s*depth*.45,z,2.34,.15+depth,span,.074,p.fixture,timber);
    box(x-s*depth*.83,z,2.308,.071,span-.08,.035,milk,glow);
  }
  solid(x-s*depth*.45,2.27+length/2,.14,.15+depth,length,2.27);
}

export function interior(g){
  const {w,d,box,p,sign,face,detail}=g;
  const wood=['lounge','salon','studio'].includes(p.layout);
  face([-w/2+.1,.08,.028],[w/2-.1,.08,.028],[w/2-.1,d-.09,.028],[-w/2+.1,d-.09,.028],p.floor,wood?plank:tile);
  box(0,d-.1,0,w-.16,.16,4.72,p.wall,0,true);
  box(0,d-.224,.32,w-.52,.074,3.21,p.fixture,timber);
  if(p.portal==='slats'||p.layout==='salon'){
    for(let j=-6;j<=6;j++)box(j*.226,d-.275,.39,.12,.03,3.07,p.panel,timber);
  }
  const badge=Math.min(w-.78,6.4);
  box(0,d-.307,2.12,badge,.078,1.017,p.panel);
  sign(0,d-.349,2.65,badge-.06,.83);
  for(const s of [-1,1]){
    box(s*(w/2-.095),d/2,0,.15,d-.03,4.74,p.wall,0,true);
    wallStock(g,s);
  }
  const dark=p.layout==='street'||p.range==='perfume';
  box(0,d/2+.15,4.32,w-.34,d-.32,.06,dark?0x34353b:0xf1ebe0);
  const tracks=Math.max(2,Math.round(w/3.97));
  for(let j=0;j<tracks;j++){
    const x=w*((j+.5)/tracks-.5);
    box(x,d/2,4.206,.069,d-.57,.109,dark?coal:steel,metal);
    const n=Math.ceil(d/3.8);
    for(let i=0;i<n;i++){
      const z=(i+.5)*d/n;
      if(wood&&detail&&i%2===0){
        g.lathe(x,z,3.938,[[0,.104],[.27,.104]],p.panel,metal,8);
        g.lathe(x,z,3.937,[[0,.098],[0,0]],milk,glow,8);
      }else box(x,z,4.145,dark?.32:.152,wood?.63:2.05,.067,milk,glow);
    }
  }
  if(p.layout==='street'||p.layout==='warehouse'){
    const strip=Math.min(w*.17,1.6);
    for(const s of [-1,1])box(s*strip,d/2,.029,.046,d-.44,.004,p.accent);
  }
  for(const s of [-1,1]){
    const x=s*w*.31;
    box(x,1.22,3.67,w*.33,.18,.063,milk,glow);
    box(x,1.22,3.731,w*.33,.26,.117,p.fixture);
  }
}

export function checkout(g){
  const {w,d,box,p,sign}=g;
  const size=Math.min(3.33,w*.48);
  const x=w<6?0:w*.147,z=d-1.59;
  box(x,z,.03,size,.79,.911,p.fixture,timber,true);
  box(x,z,.936,size+.095,.872,.074,milk);
  box(x,z-.411,.19,size-.22,.045,.496,p.panel);
  sign(x,z-.443,.438,size-.25,.38);
  box(x,z-.408,.829,size-.14,.032,.023,milk,glow);
  box(x+.21,z,1.01,.067,.096,.193,steel,metal);
  box(x+.21,z,1.19,.437,.108,.246,coal);
  box(x+.21,z-.061,1.212,.39,.016,.2,0x7097a5,mirror);
}
