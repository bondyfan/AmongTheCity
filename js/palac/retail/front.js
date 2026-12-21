import { coal,steel,white,oak,walnut,warm,cold,directions,light } from './fixtures.js';

const wood=new Set(['wine','tea','roast','lounge','coffee','espresso','bar','candles','specialty','books','decor','bakery','flowers','sushi','indian','pho']);
const dark=new Set(['cinema','gym','gaming','privacy','grill','wok','sportFood','sushi','bar','wine','studio']);
const open=new Set(['market','electro','books','toys','discount','drugstore','pharmacy','cinema','gym','hall']);
const dining=new Set(['burger','mexican','grill','indian','pho','chicken','czech','wok','sushi']);

// Keep the existing door clearances and all four jambs. A run of mullions
// stays on each side of a wide window, even in the reduced model.
export function frontRoom(g){
  const {box,strip,label,w,d,gap,fit,trim,bg,brand,detail}=g;
  const timber=wood.has(fit),dim=dark.has(fit),wide=open.has(fit),food=dining.has(fit);
  const wall=dim?0x373439:timber?0xeee1ca:0xf2f1ef,frame=dim||timber?coal:steel;
  const floor=dim?0x776d68:timber?0xc69d77:food?0xc4b29c:0xe4e1d9;
  const lamp=timber||food?warm:cold,door=(w-gap)/2;
  strip(0,d/2,.035,w-.1,d-.12,floor,timber?'walnut':g.t.level<0?'in':'tile');
  strip(0,d/2,4.69,w-.2,d-.21,dim||food?coal:timber?0xc3a987:0xe3e6e6);
  if(timber&&detail){
    for(let i=.55;i<w-.2;i+=.55)strip(i-w/2,d/2,.038,.017,d-.38,0x916641);
  }
  box(0,d-.1,0,w-.16,.16,4.72,wall,'in',true);
  box(0,d-.205,2.73,w-.32,.045,.92,bg);
  label(g.lineKey,0,d-.247,2.93,w-.64,.5);
  for(const s of directions){
    box(s*(w/2-.095),d/2,0,.15,d-.03,4.74,wall,'in',true);
    const jamb=Math.min(.3,door*.4);
    box(s*(w/2-jamb/2),.14,0,jamb,.28,4.73,timber?walnut:trim,'in',true);
    box(s*gap/2,.11,0,.095,.15,3.46,frame,'in',true);
    g.panes(s,gap,door,3.45,x=>box(x,.12,.15,.041,.1,3.33,frame,'in',true));
    box(s*(w+gap)/4,.12,0,door,.19,.17,frame,'in',true);
    if(door>.84){
      box(s*(gap/2+.14),.08,.17,.145,.21,3.26,timber?oak:trim);
      box(s*(gap/2+.14),-.035,.21,.029,.023,3.2,lamp,'light');
    }
    if(detail&&timber&&door>1.5)for(let j=0;j<4;j++)
      box(s*(w/2-.37-j*.122),.046,.17,.079,.16,3.25,oak);
    box(s*(w/2-.2),d/2,3.56,.054,d-.6,.1,trim);
  }
  const span=wide?Math.min(11,w-.48):Math.max(1.5,w-.6);
  box(0,.15,3.42,w-.09,.4,1.32,timber?walnut:dim?coal:white,'in',true);
  if(timber&&detail)for(let i=.32;i<w-.16;i+=.35)box(i-w/2,-.092,3.44,.12,.087,1.23,oak);
  const h=wide?1.06:food?.95:.84;
  box(0,.008,3.48,span,.38,h+.06,bg,'light');
  label(brand,0,-.199,3.51,fit==='design'?w-5.25:span-.14,h);
  g.lamp(0,.055,3.38,w-.31,.3,lamp);
  if(fit==='market'){
    for(let i=-2;i<=2;i++)box(i*.84,-.206,3.515,.6,.035,.057,trim,'light');
    for(const s of directions){
      box(s*8.98,-.05,3.63,6.7,.12,.65,trim);
      label(s===-1?'POKLADNY':'VSTUP',s*8.98,-.13,3.72,5,.45);
    }
  }else if(fit==='pharmacy'){
    for(const s of directions){
      box(s*4,-.224,3.8,.72,.08,.25,0x43b840,'light');
      box(s*4,-.227,3.57,.25,.08,.72,0x43b840,'light');
    }
  }else if(fit==='drugstore'){
    box(0,-.205,3.46,6,.05,.074,0xec352a,'light');
    box(-.3,-.205,3.53,5.5,.05,.07,trim,'light');
  }else if(fit==='chicken'||fit==='design'){
    for(const s of directions)for(let i=0;i<5;i++)box(s*(w/2-.63-i*.45),-.205,3.5,.2,.043,h,fit==='chicken'?white:coal);
  }else if(fit==='toys'||fit==='playroom'||fit==='games'){
    for(const s of directions)for(let i=0;i<3;i++)
      box(s*(w/2-.7-i*.45),-.205,3.56,.36,.07,.42+i*.18,[trim,0xfcc738,0x8bc948][i]);
  }else if(fit==='electro'||fit==='cinema'){
    for(const s of directions)for(let i=0;i<(fit==='cinema'?12:4);i++)
      box(s*(w/2-.6-i*.7),-.167,3.6,.36,.15,.78,fit==='cinema'?0xffab49:trim,'light');
  }else box(0,-.19,3.467,span-.1,.038,.046,trim,'light');
  if(!wide&&(timber||food)){
    const n=Math.min(6,Math.max(2,Math.floor(w/2.3)));
    for(let i=0;i<n;i++)light(g,((i+.5)/n-.5)*w,1.65,3.12,.22,food?trim:walnut,lamp);
  }
  if(wide||d>17){
    const n=Math.max(2,Math.ceil(w/3.9));
    for(let i=0;i<n;i++){
      const x=w*((i+.5)/n-.5);
      box(x,d/2,4.46,.21,d-1.3,.118,frame);
      for(let j=0;j<d-2;j+=5.3)g.lamp(x,1.1+j+Math.min(4.8,d-j-2)/2,4.45,.17,Math.min(4.8,d-j-2),lamp);
    }
  }else for(let z=1.1;z<d-.6;z+=3.45)g.lamp(0,z,4.51,w*.79,.14,lamp);
}
