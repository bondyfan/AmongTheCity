import { coal,steel,white,oak,walnut,warm,directions,till,counter,light,plant,rack } from './fixtures.js';
import { breadCase } from './market.js';

const brass=0xcda359,china=0xeee6de;

function seat(g,x,z,c){
  g.box(x,z,0,.51,.5,.5,c,'in',true);
  g.box(x,z-.21,.49,.51,.09,.46,c,'in',true);
  if(g.detail)g.box(x,z,.43,.52,.49,.092,0xbc9270);
}
function tables(g,start,end){
  const {w,box,round,fit,bg}=g;
  for(const s of directions)for(let z=start;z<end;z+=3.25){
    if(w<6.4&&s>0)continue;
    const x=s*(w/2-1.22);
    if(fit==='sushi'||fit==='lounge'){
      box(x+s*.77,z,0,.49,2.3,.87,bg,'in',true);
      box(x,z,.72,1.01,1.32,.092,oak,'in',true);
    }else{
      round(x,z,.74,.54,.083,fit==='espresso'?walnut:oak);
      g.hit(x,z,.74,1.05,1.05,.083);
    }
    box(x,z,0,.31,.31,.77,coal,'in',true);
    seat(g,x,z-1.02,bg);
    if(g.detail)round(x,z,.821,.074,.11,white,.09);
  }
}

function machine(g,x,z,y){
  const {box,round,detail}=g;
  box(x,z,y,.91,.54,.1,steel);
  box(x,z+.15,y+.08,.87,.23,.43,coal);
  box(x,z,y+.4,.94,.58,.25,steel);
  for(const j of directions){
    box(x+.23*j,z-.16,y+.29,.072,.1,.137,coal);
    round(x+j*.23,z-.17,y+.1,.079,.129,white,.101);
    if(detail){
      box(x+j*.23,z-.304,y+.47,.23,.022,.053,coal);
      round(x+.21*j,z,y+.65,.15,.14,white,.125);
    }
  }
}
function cakeCase(g,x,z,y,w){
  const {box,round,detail}=g;
  box(x,z,y,w,.68,.67,0xbfdbe1,'glass');
  for(const s of directions)box(x+s*w*.5,z,y,.038,.65,.67,brass);
  for(let i=0;i<2;i++){
    box(x,z,y+i*.3,w,.69,.027,white);
    for(let j=-1;j<=1;j++){
      const a=x+j*w*.32,h=y+i*.3+.033;
      round(a,z,h,.165,.136,[0xe9b68a,0x62362b,0xc37f55][(i+j+1)%3]);
      if(detail)round(a,z,h+.136,.165,.032,j===0?0xeea2a6:white);
    }
  }
  box(x,z,y+.665,w+.05,.69,.051,walnut);
  box(x,z-.3,y+.64,w,.026,.023,warm,'light');
}

export function cafe(g){
  const {box,round,panel,w,d,fit,bg,trim,label,detail}=g;
  const narrow=w<6,bar=fit==='bar',side=fit==='coffee'||fit==='roast';
  const z=side?d*.64:Math.min(5.15,d-.2-1.45),cw=Math.min(w*.71,7.1);
  const y=counter(g,0,z,cw,bar?coal:fit==='espresso'?bg:walnut,oak);
  if(detail)for(let i=-cw/2+.1;i<cw/2;i+=.21)box(i,z-.427,.18,.083,.068,.75,fit==='espresso'?0xad4961:oak);
  label(g.brand,0,z-.48,.4,cw*.8,.4);
  till(g,cw*.28,z,y,trim);
  if(cw>3)cakeCase(g,-cw*.29,z,y,cw*.349);
  machine(g,0,z,y);
  const back=Math.min(z+1.88,d-.42);
  box(0,back,.14,w-.53,.32,2.57,bg,'in',true);
  for(const s of directions)panel(bar?'wine':fit==='roast'?'roast':'coffee',s*w*.286,back-.18,.9,w*.325,1.43);
  panel('cafe',0,back-.185,1.41,w*.225,.89);
  for(const s of directions)light(g,s*cw*.29,z,2.48,.225,brass);
  if(side){
    if(fit==='roast'){
      rack(g,w/2-1.15,4.6,4.5,'roast',1.55);
      rack(g,w/2-1.15,8.45,2.1,'home',1.43);
      for(let i=0;i<3;i++)round(.8+i*.45,z+.42,y+.05,.154,.71,brass);
      for(let j=0;j<2;j++){
        box(-w/2+1.5,2+j*3.3,.72,1.21,1.17,.09,oak,'in',true);
        box(-w/2+1.5,2+j*3.3,0,.4,.4,.73,coal,'in',true);
        seat(g,-w/2+1.5,3+j*3.3,bg);
      }
    }else{
      tables(g,2.45,z-1.5);
      box(w/2-.53,4.7,0,.59,7.6,1.11,walnut,'in',true);
      box(w/2-.53,4.7,1.1,.7,7.75,.071,oak);
      for(let i=0;i<3;i++)plant(g,w/2-.54,2+i*2.5,1.18);
    }
  }else{
    tables(g,2.25,z-1.14);
    if(d-z>5)tables(g,z+4.5,d-1.02);
    if(bar){
      for(let j=-2;j<=2;j++){
        box(j*1.21,z-1.02,0,.29,.29,.72,brass,'in',true);
        round(j*1.21,z-1.02,.7,.29,.127,bg);
      }
    }
    if(fit==='espresso')for(const s of directions){
      box(s*(w/2-.82),1.67,0,.48,2.4,1.05,walnut,'in',true);
      plant(g,s*(w/2-.82),1.36,1.05,.225,brass);
    }
  }
  if(narrow||d>9)box(0,d-1.2,0,Math.min(3,w-.83),.45,1.01,walnut,'in',true);
}

function dish(g,x,z,y,fit,i){
  const {round,box,detail}=g;
  round(x,z,y,.21,.049,china);
  if(fit==='burger'){
    for(let j=0;j<5;j++)round(x,z,y+.05+j*.051,.155,.052,
      [0xeeb655,0x693828,0x86ab42,0xd44923,0xedab49][j],j===4?.09:.158);
  }else if(fit==='chicken'){
    round(x,z,y+.05,.117,.27,white,.19);
    round(x,z,y+.135,.147,.084,0xbf2026,.169);
    for(let j=-1;j<=1;j++)round(x+j*.084,z,y+.32,.079,.071,0xdb8d32,.05);
  }else if(fit==='sushi'){
    box(x,z,y+.05,.22,.144,.076,white);
    box(x,z,y+.126,.245,.16,.044,i%2?0xe59163:0x8da04e);
    box(x,z,y+.16,.061,.174,.019,coal);
  }else{
    round(x,z,y+.05,.12,.145,fit==='pho'?white:fit==='indian'?brass:coal,.208);
    round(x,z,y+.19,.179,.023,fit==='pho'?0xcd9553:fit==='wok'?0x725039:0xc6571c);
    if(detail)for(let j=-1;j<=1;j++)box(x+j*.075,z,y+.211,.064,.049,.034,j===0?0x76ad4c:0xffda84);
  }
}

function cookline(g,x,z){
  const {box,fit,round,panel,detail}=g;
  const h=counter(g,x,z,2.23,steel,steel);
  if(fit==='grill'||fit==='wok'){
    box(x,z,h,2.1,.68,.127,coal);
    if(fit==='grill'){
      for(let j=-3;j<=3;j++){
        box(x+j*.268,z,h+.131,.028,.64,.015,steel);
        if(detail)for(let i=-1;i<=1;i++)box(x+j*.268,z+i*.149,h+.14,.131,.124,.112,i?0x964521:0xc1683b);
      }
    }else for(const s of directions){
      round(x+s*.5,z,h+.13,.164,.218,coal,.34);
      box(x+s*.911,z,h+.31,.41,.038,.036,coal);
    }
    box(x,z,2.03,2.31,1.04,.31,steel);
  }else if(fit==='indian'){
    round(x,z,h,.51,.57,0xc07442,.357);
    round(x,z,h+.568,.266,.013,coal);
    for(const s of directions)round(x+s*.805,z,h,.234,.09,0xe5b565);
  }else if(fit==='pho'){
    for(const s of directions){
      round(x+s*.48,z,h,.32,.49,steel);round(x+s*.48,z,h+.49,.341,.049,coal);
    }
  }else if(fit==='mexican'||fit==='czech'){
    for(let j=-2;j<=2;j++){
      box(x+j*.422,z,h,.41,.55,.104,steel);
      box(x+j*.422,z,h+.104,.345,.46,.015,[0xe18a42,0xd9bf60,0x77a04c,0xa55331,0xe6c081][j+2]);
    }
  }else{
    box(x,z,h,2.13,.7,.98,coal);
    for(let j=0;j<3;j++)box(x,z-.363,h+.154+j*.27,2.03,.047,.117,0xeab25d,'light');
    panel(fit,x,z-.397,h+.138,.76,.64);
  }
}

export function restaurant(g){
  const {box,w,d,fit,trim,bg,label,panel,detail}=g;
  const sushi=fit==='sushi';
  const z=sushi?5.3:Math.min(d*.49,4.55),cw=Math.min(w*.72,sushi?12:8);
  const y=counter(g,0,z,cw,fit==='burger'?oak:bg,fit==='wok'?coal:white);
  const fast=fit==='burger'||fit==='chicken';
  if(fit==='chicken'||fit==='mexican'||fit==='pho'){
    const step=fit==='chicken'?.49:.19;
    for(let x=-cw/2+.22;x<cw/2;x+=step)box(x,z-.417,.18,step*.43,.043,.795,fit==='pho'?oak:trim);
  }
  if(fit==='burger')for(let j=0;j<3;j++)box(0,z-.423,.18+j*.233,cw,.055,.22,[0x753520,0xba311b,0xff9d2f][j]);
  till(g,cw*.313,z,y);
  label(fast?'OBJEDNÁVKY':g.lineKey,0,z-.468,.37,cw*.73,.39);
  if(sushi){
    box(0,z,y,cw,.65,.096,coal);
    for(let j=-7;j<7;j++)dish(g,j*.676,z,y+.105,fit,j);
    box(0,z,y+.33,cw,.66,.19,0x98c5c9,'glass');
    tables(g,2.38,4.1);
    for(let j=-2;j<=2;j++)light(g,j*2.4,z,2.21,.3,trim);
  }else{
    for(let j=-1;j<=1;j++)dish(g,-cw*.146+j*.56,z,y,fit,j);
    if(!fast){
      box(-cw*.122,z,y,cw*.62,.71,.563,0x9bc9d0,'glass');
      box(-cw*.122,z,y+.56,cw*.62,.74,.051,brass);
    }
    if(w>7.6&&fast)for(const s of directions){
      const x=s*(w/2-1.04);
      box(x,1.76,0,.64,.47,1.06,steel,'in',true);
      box(x,1.76,1.04,.81,.29,1.09,coal,'in',true);
      panel(fit,x,1.602,1.12,.715,.92);
    }
  }
  const n=cw>6?4:3;
  for(let i=0;i<n;i++){
    const span=cw/n,x=span*(i-(n-1)/2);
    box(x,z+.63,2.43,span-.036,.139,.99,coal);
    if(i===1){
      box(x,z+.541,2.51,span-.12,.03,.83,bg,'light');
      label(g.lineKey,x,z+.51,2.784,span-.204,.362);
    }else panel(fit,x,z+.55,2.52,span-.143,.81);
    if(detail)box(x,z+.63,3.39,.049,.05,1.29,steel);
  }
  cookline(g,0,d-1.37);
  if(w>7){
    for(const s of directions){
      const x=s*(w*.5-.94);
      box(x,d-1.42,0,1.14,.92,2.27,coal,'in',true);
      panel(s===1?'soda':sushi?'deli':'water',x,d-1.896,.23,.99,1.87);
      box(x,d-1.905,2.12,.98,.03,.048,white,'light');
    }
  }
}

export function bakery(g){
  breadCase(g,-1.23,1.98,2.21);
  const y=counter(g,1.23,1.98,2.08,walnut,oak);
  till(g,1.12,1.98,y);
  g.box(0,2.71,.35,4.89,.21,1.91,coal,'in',true);
  for(const s of directions)g.panel(s>0?'buns':'bread',s*1.18,2.59,.52,2.29,1.59);
}
