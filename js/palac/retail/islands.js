import { coal,steel,white,oak,walnut,warm,directions,till } from './fixtures.js';

// All islands retain the original footprint, including the unusually long
// fresh bars upstairs. Their wide side faces the public route.
export function islandShop(g){
  const {box,w,d,fit,bg,trim,fg,panel,round,top,label,detail}=g;
  if(fit==='swings'){
    for(const s of directions){
      box(s*1.5,4,-1,.21,.21,4,0xe17036,'stone',true);
      for(const i of directions)box(s*.72+i*.231,4,.4,.027,.027,2.45,steel,'stone');
      box(s*.72,4,.35,.55,.42,.097,0x1580a3,'stone');
    }
    box(0,4,2.77,3.3,.24,.2,0xdfb146,'stone');
    label(g.brand,0,3.84,2.47,3,.44);
    return;
  }
  if(g.t.kind==='locker')return machine(g);
  const sweet=['cheese','donuts','nuts','frozen','juice','boba','fresh','foam'].includes(fit);
  const cap=fit==='cheese'||fit==='nuts'?walnut:sweet?oak:white;
  box(0,d/2,0,w,d,1.02,bg,'in',true);
  box(0,d/2,1.02,w+.054,d+.055,.087,cap);
  box(0,d/2,.051,w+.016,d+.016,.11,coal);
  label(g.brand,0,-.021,.369,w-.21,.454);
  label(g.brand,0,d+.028,.369,w-.21,.454,2);
  for(const s of directions){
    label(g.lineKey,s*(w/2+.019),d/2,.39,d-.15,.28,s);
    box(s*(w/2-.152),d*.76,1.09,.074,.077,1.43,trim);
    if(detail&&sweet)for(let j=0;j<3;j++)box(s*(w/2-.098-j*.092),-.022,.18,.038,.039,.82,cap);
  }
  box(0,d*.76,2.36,w,.175,.52,bg,'light');
  label(g.brand,0,d*.76-.104,2.414,w-.16,.411);
  label(g.brand,0,d*.76+.104,2.414,w-.16,.411,2);
  g.lamp(0,d*.76,2.316,w-.08,.153,warm,.047);
  const z=d*.326;
  if(fit==='cheese'||fit==='donuts'||fit==='nuts'){
    g.part('case',()=>box(0,z,1.111,w-.213,.92,.493,0x9bc6cf,'glass',true),'glass');
    for(let i=-2;i<=2;i++){
      const x=i*(w-.38)/5;
      if(fit==='nuts'){
        box(x,z,1.112,.471,.81,.185,oak);
        top(i%2?'buns':'bread',x,z,1.31,.429,.771);
        if(detail)round(x,z+.62,1.11,.161,.611,i%2?0x945832:0xd3ac6c);
      }else if(fit==='cheese'){
        const h=.134+(i+2)*.039;
        g.part('item'+i,()=>{
          g.hit(x,z,1.118,.43,.43,h);
          round(x,z,1.118,.229,h,i%2?0xe7a236:0xb83a2b);
          round(x,z,1.115+h,.211,.018,0xffdc8d);
        });
      }else for(const j of directions){
        round(x,z+j*.2,1.124,.163,.081,0xd4904a);
        round(x,z+j*.2,1.205,.157,.047,[0x66312b,0xf39da8,0xffde89][Math.abs(i)]);
        round(x,z+j*.2,1.252,.047,.007,walnut);
      }
      box(x,z-.45,1.11,.165,.037,.055,white);
    }
    till(g,w*.27,d*.72,1.11);
  }else if(sweet){
    g.part('case',()=>box(0,z-.19,1.11,w-.18,.032,.46,0x9bc6cf,'glass',true),'glass');
    const bubble=fit==='boba'||fit==='foam';
    const n=Math.floor(w/.46);
    for(let j=0;j<n-1;j++){
      const x=(j-n/2+.72)*.429;
      round(x,z,1.11,.119,.289,j%2?0xf8b06a:0xec7881,.147);
      round(x,z,1.397,.153,fit==='foam'?.084:.029,white);
      if(bubble)box(x,z,1.42,.024,.027,.191,coal);
    }
    if(fit==='juice'||fit==='fresh'){
      box(-w*.21,d*.623,1.114,w*.42,.77,.23,walnut);
      top(fit==='juice'?'citrus':'veg',-w*.21,d*.623,1.35,w*.41,.725);
      for(let j=0;j<2;j++){
        const x=w*.056+j*.427;
        box(x,d*.604,1.11,.35,.37,.241,coal);
        round(x,d*.604,1.352,.114,.522,j?0xe58822:0x89b343,.183);
        round(x,d*.604,1.875,.184,.055,coal);
      }
    }else{
      box(0,d*.635,1.11,w*.66,.54,.94,fit==='frozen'?white:steel);
      for(let i=-1;i<=1;i++){
        box(i*w*.201,d*.635-.293,1.62,.144,.12,.312,bg);
        box(i*w*.201,d*.635-.342,1.51,.069,.078,.124,coal);
      }
    }
    till(g,w*.35,z,1.11);
  }else if(fit==='info'||fit==='mbank'||fit==='sportDesk'){
    g.part('case',()=>box(-w*.177,z-.012,1.31,1.267,.154,.69,0x9bc6cf,'glass',true),'glass');
    if(fit==='mbank')for(let i=0;i<5;i++)box(w*(i-2)/5,-.027,.18,w*.198,.047,.109,
      [0xf6a809,0xcb171c,0x151619,0x379d48,0x248bc1][i]);
    const key=fit==='info'?'directory':fit==='sportDesk'?'board':'console';
    box(-w*.177,z,1.11,.115,.189,.37,steel);
    box(-w*.177,z,1.31,1.241,.11,.676,coal);
    panel(key,-w*.177,z-.062,1.354,1.15,.59);
    if(fit==='info'){
      round(w*.31,z,1.109,.362,.08,0x3086b1);
      box(w*.31,z,1.18,.15,.12,.59,white);
      round(w*.31,z,1.861,.105,.143,white);
    }else till(g,w*.235,z,1.11);
  }else{
    const tech=fit==='cases'||fit==='mobileCare';
    if(tech){
      box(0,d*.69,1.11,w*.812,.138,1.194,coal);
      panel(fit==='cases'?'cases':'phones',0,d*.69-.079,1.143,w*.77,1.118);
    }
    for(let i=-2;i<=2;i++){
      const x=i*w*.16;
      if(tech){
        box(x,z,1.108,.21,.19,.26,coal);
        box(x,z-.102,1.139,.164,.018,.201,[0xf5bb3c,0x237db4,0xd05c3d][Math.abs(i)]);
      }else{
        round(x,z,1.106,.136,fit==='ploom'?.225:.081,fit==='ploom'?trim:oak);
        box(x,z,fit==='ploom'?1.33:1.19,.062,.05,.211,i%2?fg:coal);
      }
    }
    if(!tech)label('18+',0,d*.76-.1,1.64,.52,.32);
    g.part('case',()=>box(0,z,1.11,w-.267,.621,.539,0x90cbe2,'glass',true),'glass');
  }
}

function machine(g){
  const {w,d,box,fit,label,panel,detail,bg}=g;
  box(0,d/2,0,w,d,2.23,bg,'in',true);
  label(g.brand,0,-.029,1.861,w-.062,.32);
  const lockers=['zbox','dhl','parcels','lockers'].includes(fit),vendor=fit==='cards'||fit==='lavender';
  const x=lockers?w*.34:vendor?w*.32:0;
  if(lockers){
    const cols=Math.floor(w/.51),width=w/cols;
    for(let j=0;j<cols;j++){
      const xc=(j-(cols-1)/2)*width,n=(fit==='lockers'?3:4+j%3),pitch=1.692/n;
      box(xc-width*.5+.02,-.014,.061,.014,.023,1.71,coal);
      for(let i=0;i<n;i++){
        const y=.08+i*pitch;
        box(xc,-.013,y,width,.023,.013,coal);
        if(detail&&Math.abs(xc-x)>.31)box(xc+width*.314,-.025,y+pitch*.5,.061,.03,.029,steel);
      }
    }
  }else if(vendor){
    panel(fit==='cards'?'cards':'lavender',-w*.131,-.035,.56,w*.606,1.16);
    box(-w*.131,-.044,.227,w*.582,.11,.236,coal);
  }else if(fit==='charge'){
    for(let i=0;i<4;i++)for(const s of directions){
      box(s*.309,-.021,.13+i*.208,.48,.081,.166,coal);
      box(s*.309,-.071,.16+i*.208,.29,.047,.054,0x7dce90,'light');
    }
  }
  const width=vendor||lockers?.34:w*.704;
  box(x,-.057,1.033,width,.127,.524,coal);
  panel(fit==='bitcoin'?'night':'console',x,-.129,1.071,width*.841,.421);
  if(fit!=='charge')box(x,-.085,.795,width*.87,.14,.101,steel);
  if(!lockers&&!vendor&&fit!=='charge'){
    box(0,-.161,.822,width*.59,.043,.029,coal);
    label(fit==='atm'?'BANKOMAT':g.lineKey,0,-.034,.398,w-.121,.221);
  }
}
