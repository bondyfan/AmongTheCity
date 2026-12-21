import { H,front,island } from './plan.js';
import { coco } from './coco/index.js';
import { fashionShop } from './fashion/index.js';

const steel=0x46525c,wood=0xb48561,white=0xfaf7ef,dark=0x262730;
const colors=[0xc84230,0x6a97ae,0xeab455,0x40655b,0xede1cf,0x673a46,0x282e3a];

export function shop(k,t,detail=true) {
  const {kind,id,name,side,color}=t;
  if(id===181)return coco(k,front(t),H*t.level,detail);
  if(fashionShop(k,t,detail))return;
  const {u,v,a,b,width:w,depth:d}=front(t);
  const y=H*t.level;
  // x runs right as seen from the aisle, z runs into the shop.
  function B(x,z,h,w,l,r,c,m='in',solid=false) {
    k.box(u-b*x-a*z,v+a*x-b*z,y+h,a?l:w,a?w:l,r,c,m,solid);
  }
  const sign=(z,h,width,height,label,bg=color,fg=white)=>k.sign(u-a*z,v-b*z,y+h,side,width,height,label,bg,fg);
  const palette=i=>colors[Math.abs(i+name.length)%colors.length];
  const lit=(x,z,w,h)=>B(x,z,h,w,.19,.055,0xfff5dc,'light');
  if(kind==='play'){
    for(let i of [-1,1])B(i*1.5,4,-1,.21,.21,4,0xe17036,'stone',true);
    B(0,4,2.77,3.3,.24,.2,0xdfb146,'stone');
    for(let i of [-.7,.7]){
      B(i,4,.34,.06,.05,2.5,steel);B(i,4,.35,.55,.42,.09,0x1580a3);
    }
    sign(3.84,2.64,3,.44,name);
    return;
  }
  if(island(t)) {
    if(id==='bankomaty-v-palaci'){
      B(0,d/2,0,w,d,2.23,color,'in',true);
      B(0,-.045,.9,.95,.1,.76,steel);
      B(0,-.11,1.06,.7,.04,.5,0xc0e1fc,'light');
      B(0,-.11,.8,.42,.09,.08,dark);
      sign(-.06,2,w,.39,'Česká spořitelna');
    }else if(kind==='locker'){
      B(0,d/2,0,w,d,2.23,color,'in',true);
      for(let j=1;j<5;j++)B(0,-.013,j*.37,w,.045,.02,steel);
      for(let i=1;i<w/.55;i++)B(-w/2+i*.55,-.012,.03,.019,.04,1.8,steel);
      B(.11,-.04,1.15,.32,.08,.28,dark);
      sign(-.06,2,w,.39,name);
    }else{
      B(0,d/2,0,w,d,1.02,color,'in',true);
      B(0,d/2,1.02,w+.07,d+.07,.11,wood);
      B(0,d*.64,1.15,w*.85,.6,.47,0x8dd3de,'glass');
      for(let i=-2;i<=2;i++)B(i*w*.16,d*.55,1.14,w*.09,.36,.25,palette(i));
      B(w*.36,d*.81,1.1,.07,.07,1.23,steel);
      B(0,d*.81,2.26,w,.15,.57,color);
      sign(d*.81-.09,2.54,w,.55,id==='infostanek-palac-pardubice'?'ⓘ   INFORMACE':name);
      sign(-.018,.63,w,.48,name);
    }
    return;
  }
  const fashion=['wear','sport','shoes'].includes(kind), cinema=kind==='cinema';
  const base=cinema?0x231e27:kind==='cafe'?0x735142:fashion?0xc6aa8e:0xd9d3c8;
  const gap=Math.min(w-.72,Math.max(2.3,Math.min(w*.5,cinema||kind==='market'?8:5.7)));
  const door=(w-gap)/2;
  B(0,d/2,.017,w-.1,d-.1,.02,base);
  B(0,d-.1,0,w-.16,.16,4.72,cinema?dark:0xe9e4dc,'in',true);
  B(0,d-.22,.38,w-.4,.09,2.95,cinema?0x632023:color);
  for(const s of [-1,1]){
    B(s*(w/2-.095),d/2,0,.15,d-.03,4.74,cinema?dark:0xe8e5de,'in',true);
    B(s*(w/2-.16),.14,0,.3,.28,4.73,0xddd8d2,'in',true);
    B(s*gap/2,.11,0,.095,.15,3.46,steel,'in',true);
    B(s*(w+gap)/4,.12,.17,door,.055,3.28,0x75b1c7,'glass',true);
    B(s*(w+gap)/4,.12,0,door,.19,.17,steel);
    for(let i=2;i<door;i+=2)B(s*(gap/2+i),.12,.15,.04,.12,3.33,steel);
  }
  B(0,.15,3.42,w-.09,.4,1.32,cinema?dark:0xe2dfd8);
  B(0,.012,3.5,w-.5,.38,1.02,cinema?dark:color);
  sign(-.196,4.01,w-.54,.93,cinema?'CINEMA CITY':name,cinema?dark:color,cinema?0xff9635:white);
  lit(0,-.04,w-.4,3.41);
  for(let i=1;i<d;i+=4)lit(0,i,w*.76,4.63);
  const food=['cafe','food','sushi','bakery'].includes(kind);
  if(food||cinema||kind==='bank'||kind==='jewel'||kind==='glass'||kind==='salon'){
    const z=Math.min(5,d*.64),cw=Math.min(9,w*.72);
    B(0,z,0,cw,.79,1,food?wood:color,'in',true);
    B(0,z,1,cw+.08,.9,.09,white);
    B(.3,z,1.09,.38,.16,.35,dark);
    if(food||cinema){
      for(let i=-1;i<=1;i++){
        B(cw*.29*i,z+.5,2.15,cw*.27,.15,.89,dark);
        B(cw*.29*i,z+.39,2.33,cw*.18,.12,.54,palette(i),'light');
        lit(cw*.29*i,z+.35,cw*.25,2.12);
      }
      for(let i=0;i<5;i++)B(-cw*.41+i*.24,z-.18,1.09,.18,.19,.28,i%2?white:color);
    } else {
      B(0,z,1.08,cw*.98,.75,.49,0x88afbe,'glass');
      for(let i=-3;i<=3;i++)B(i*cw*.13,z-.16,1.09,.16,.17,.1,gold);
    }
  }
  if(cinema) {
    sign(4.5,.57,6,.46,'VSTUPENKY     /     POPCORN',dark);
    for(let i=-1;i<=1;i++) {
      B(i*2.6,5.5,2.77,.04,.05,1.98,steel);
      B(i*2.6,5.5,2.72,1.27,.64,.14,dark);
      lit(i*2.6,5.5,1.14,2.68);
    }
    B(0,d-.38,1.28,17,.15,3.15,0xf1eddd,'light');
    for(let j=-2;j<=2;j++){
      B(4*j,8,0,3.72,.22,3.9,dark,'in',true);
      B(4*j,7.86,.52,3.41,.13,3.18,palette(j));
      B(4*j,7.76,.81,2.6,.06,.09,white);
      B(4*j,7.76,1.3,1.4,.06,1.72,palette(j+3));
    }
  }
  if(cinema||kind==='hall') {
    for(let j=0;j<6;j++)for(let i=-8;i<=8;i++)if(i!==0&&Math.abs(i)!==5) {
      const z=cinema?12+j*2:5+j*2;
      B(i*1.02,z,0,.8,.68,.51,dark,'in',true);
      B(i*1.02,z-.3,.4,.79,.19,.88,cinema?0x8b2332:0x5c737c,'in',true);
    }
    return;
  }
  if(kind==='wash'){
    for(const s of [-1,1])B(s*2,4,0,.82,1,3.38,color,'in',true);
    B(0,4,3.32,5,1,.42,color);return;
  }
  if(kind==='gym'){
    for(let i=-4;i<=4;i++)for(let j=0;j<4;j++) {
      B(i*2.7,7+j*7,0,1.3,2.4,.36,dark,'in',true);
      B(i*2.7,8+j*7,.32,1,.23,1.25,steel,'in',true);
      B(i*2.7,8+j*7,1.56,1.24,.4,.12,0xb6cb43);
    }
    return;
  }
  if(fashion&&door>1){
    for(const s of [-1,1]){
      const x=s*(gap/2+door*.5);
      B(x,1,0,Math.min(door-.16,2),1.27,.28,white,'in',true);
      if(kind==='shoes'){
        for(let i=0;i<4;i++){B(x,1,.48+i*.46,1,.52,.064,white);B(x,1,.56+i*.46,.42,.28,.19,palette(i));}
      } else {
        for(const j of [-1,1]) {
          B(x+.12*j,1,.27,.15,.18,.86,dark);
          B(x+.31*j,1,1.07,.13,.2,.6,palette(s));
        }
        B(x,1,1.1,.49,.3,.63,palette(s));
        B(x,1,1.76,.24,.24,.32,white);
      }
    }
  }
  if(kind==='market') {
    sign(6,3.1,7,.54,'OVOCE     /     ZELENINA',0x397448);
    for(let i of [-1,1])for(let j=0;j<3;j++){
      B(i*(4+j*2.7),3,0,1.34,3,.92,0xb9c0c2,'in',true);
      B(i*(4+j*2.7),3.7,.9,1.27,.8,.69,color);
      B(i*(4+j*2.7),3.7,1.6,.56,.16,.39,dark);
    }
  }
  if(food||kind==='bank'||kind==='salon'||kind==='jewel'||kind==='glass'){
    for(let i=3;i<d-1;i+=3)for(const s of [-1,1])if(w>=7){
      const x=s*(w/2-1.54);
      B(x,i,0,.52,.52,.76,wood,'in',true);
      B(x,i,.76,1.26,.87,.09,white,'in',true);
      B(x,i-1,0,.59,.56,.58,color,'in',true);
    }
    return;
  }
  const rows=Math.max(1,Math.floor(w/6));
  for(let j=0;j<rows;j++)for(const s of [-1,1]){
    const x=s*(w/2-.7-j*3);
    if(Math.abs(x)<1.07)continue;
    for(let z=kind==='market'?9:3;z<d-1;z+=5) {
      const l=Math.min(d-z-.4,3.6),h=kind==='tech'?1:1.55;
      if(fashion && kind!=='shoes'){
        B(x,z,0,.75,l,.19,dark,'in',true);
        for(const j of [-1,1])B(x,z+j*l*.45,.18,.07,.07,1.59,steel,'in',true);
        B(x,z,1.76,.08,l,.07,steel);
        for(let j=0;j<7;j++){
          const off=z+l*((j+.5)/7-.5);
          B(x,off,1.46,.7,.13,.22,palette(j));
          B(x,off,.53,.47,.16,1.18,palette(j),'in',true);
        }
        continue;
      }
      B(x,z,0,.72,l,h,kind==='tech'?white:wood,'in',true);
      if(kind==='flowers'){
        for(let i=0;i<5;i++)B(x,z-1+i*.5,h,.45,.37,.45,i%2?0x538346:palette(i));
      }else if(kind==='tech'){
        for(let i=-1;i<=1;i++) {
          B(x,z+i*.79,h,.35,.59,.48,dark);
          B(x,z+i*.79,h+.05,.37,.53,.36,palette(i),'light');
        }
      }else if(detail||j===0) {
        for(let i=0;i<3;i++){
          B(x,z,.29+i*.54,.92,l,.06,white);
          for(let m=0;m<4;m++)B(x,z+l*((m+.5)/4-.5),.36+i*.54,.85,l*.2,.36,palette(i+j+m+z));
        }
      }
    }
  }
}
const gold=0xcab16a;
