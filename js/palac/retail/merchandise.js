import { white,oak,walnut,coal,steel,directions,bays,rack,counter,wallStock,plant,till,light } from './fixtures.js';

// Key sets describe stock across the room, the window object and a second
// feature on the opposite side. Distinct sizes and displays use the actual bay.
const ranges={
  tea:['tea','coffee','tea'],wine:['wine','wine','wine'],sportFood:['whey','cooler','whey'],
  drugstore:['soap','clean','baby','soap'],pharmacy:['meds','vitamins','meds'],
  books:['books','kids','novels'],paper:['paper','pens','paper'],games:['games','books','kids'],
  toys:['toys','games','kids','toys'],discount:['towels','bowls','fabric','home'],
  design:['paper','bowls','games','home'],decor:['home','wax','bowls'],candles:['wax','home'],
  linen:['linen','towels','fabric'],kitchen:['pots','bowls','pots'],cookware:['bowls','pots','home'],
  pet:['pets','pets','toys'],news:['press','press','water'],specialty:['wine','press','wine'],
  privacy:['boxes','boxes'],
};

function bookStack(g,x,z,y,n,c){
  for(let i=0;i<n;i++){
    g.box(x+(i%2)*.031,z,y+i*.062,.349,.248,.058,i%2?c:walnut);
    if(g.detail)g.box(x+(i%2)*.031,z-.009,y+i*.062+.01,.34,.244,.037,white);
  }
}

function truck(g,x,z,y){
  g.box(x,z,y+.1,.78,.36,.204,0xeabe31);
  g.box(x+.183,z,y+.282,.304,.36,.264,0xe44226);
  g.box(x+.18,z-.181,y+.346,.233,.024,.138,0x83cce1);
  for(const s of directions)g.box(x+.24*s,z,y,.196,.397,.186,coal);
}
function bear(g,x,z,y){
  const {round,box}=g;
  const honey=0xc28a52;
  round(x,z,y,.235,.42,honey,.18);
  round(x,z,y+.393,.196,.304,honey,.22);
  for(const s of directions){
    round(x+s*.162,z,y+.668,.083,.102,honey,.055);
    round(x+s*.216,z-.058,y+.165,.078,.208,honey);
    box(x+s*.086,z-.2,y+.553,.031,.03,.041,coal);
  }
  box(x,z-.216,y+.449,.109,.061,.074,0x704334);
}
function vase(g,x,z,y,c){
  g.round(x,z,y,.14,.305,c,.213);
  g.round(x,z,y+.305,.213,.211,c,.078);
  g.round(x,z,y+.516,.078,.11,c);
}
function pan(g,x,z,y,c){
  g.round(x,z,y,.211,.22,c,.253);
  g.round(x,z,y+.22,.261,.045,steel,.243);
  g.round(x,z,y+.264,.061,.061,coal);
  for(const s of directions)g.box(x+s*.274,z,y+.159,.122,.075,.06,coal);
}
function bottle(g,x,z,y,c){
  g.round(x,z,y,.095,.294,c);
  g.round(x,z,y+.294,.095,.078,c,.048);
  g.round(x,z,y+.371,.048,.114,c);
  g.round(x,z,y+.485,.05,.058,coal);
  g.box(x,z-.089,y+.084,.108,.028,.127,white);
}
function cloth(g,x,z,y,c){
  for(let j=0;j<4;j++)g.box(x,z,y+j*.086,.44,.46,.082,j%2?white:c);
}
function windowProduct(g,x,z,y,s){
  const {box,fit,trim,round}=g;
  switch(fit){
    case 'decor': case 'design': case 'discount':
      if(s<0)vase(g,x,z,y,trim);else cloth(g,x,z,y,0x8c9fae);break;
    case 'candles':
      for(let i=-1;i<=1;i++){
        round(x+i*.31,z,y,.131,.214+i*.056,i===0?0xc08269:0xffe0b2);
        box(x+i*.31,z,y+.214+i*.056,.025,.025,.074,0xffe57a,'light');
      }
      break;
    case 'kitchen': case 'cookware':pan(g,x,z,y,s<0?trim:steel);break;
    case 'games': case 'toys':
      if(s>0)bear(g,x,z,y);else truck(g,x,z,y);break;
    case 'pet':
      if(s<0){
        box(x,z,y,.54,.54,.14,walnut);
        round(x,z,y,.071,.81,oak);
        round(x,z,y+.79,.276,.163,0xc7b297);
      }else{
        box(x,z,y,.82,.421,.524,0x5d9ab6);
        g.panel('landscape',x,z-.217,y+.023,.77,.46);
        box(x,z,y+.524,.86,.45,.042,coal);
      }
      break;
    case 'paper': case 'books': case 'news':
      bookStack(g,x,z,y,6,trim);
      if(g.detail)bookStack(g,x+.39,z,y,3,0x317972);
      break;
    case 'tea': case 'sportFood':
      for(let i=-1;i<=1;i++){
        round(x+i*.26,z,y,.109,.323,i===0?trim:coal);
        round(x+i*.26,z,y+.322,.113,.036,steel);
      }
      break;
    case 'linen':cloth(g,x,z,y,0x9f737d);break;
    case 'pharmacy':case 'drugstore':
      for(let i=-1;i<=1;i++)bottle(g,x+i*.218,z,y,i%2?white:trim);
      break;
    default:bottle(g,x,z,y,0x3e543a);
  }
}
function windows(g){
  const {w,gap,fit,box,panel,trim}=g,span=(w-gap)*.5;
  if(span<1.07)return;
  for(const s of directions){
    const x=s*(w+gap)*.25,tw=Math.min(span-.32,2.59);
    const y=counter(g,x,1.12,tw,fit==='books'?walnut:white,fit==='candles'?oak:trim,.61,.87);
    if(fit==='privacy'){
      box(x,1.12,y,tw,.35,1.93,coal);
      g.label('18+',x,.922,y+.76,tw-.09,.421);
    }else if(fit==='news'){
      box(x,1.12,y,tw,.18,1.167,coal);
      panel('press',x,1.017,y+.03,tw-.05,1.08);
    }else{
      windowProduct(g,x,1.12,y,s);
      if(tw>2.3&&g.detail)for(const dir of directions)windowProduct(g,x+.778*dir,1.12,y,-s);
    }
  }
}
function department(g,x,z,key,w=2.5){
  g.box(x,z,2.67,w,.09,.39,g.bg);
  g.label(key,x,z-.06,2.714,w-.15,.305);
  if(g.detail)g.box(x,z,3.06,.047,.046,1.56,steel);
}

function bookstore(g){
  const {box,detail,label}=g;
  for(let i=0;i<4;i++){
    const x=5.62*(i-1.5),key=['BELETRIE','NOVINKY','PRO DĚTI','NAUČNÁ'][i];
    department(g,x,3.55,key,3.53);
    for(const s of directions){
      rack(g,x+s*1.37,7.64,5.33,['novels','books','kids','books'][i],i%2?1.61:2.22,.78,walnut);
    }
  }
  for(const s of directions){
    const x=s*2.91;
    box(x,3.22,0,2.285,1.35,.71,walnut,'in',true);
    box(x,3.22,.71,2.36,1.44,.086,oak);
    for(let i=-2;i<=2;i++)bookStack(g,x+i*.438,3.09,.798,2+(i+2)%3,i%2?0x943d40:0x2e6579);
    if(detail)light(g,x,3.27,2.5,.223,walnut);
  }
  const y=counter(g,0,11.59,4.12,g.bg,oak);
  label('NOVINKY',0,11.14,.34,2.41,.421);till(g,.62,11.59,y);
}

function toyshop(g){
  const {box,trim,detail}=g;
  for(let i=0;i<4;i++){
    const z=4.71+i*9.56;
    department(g,0,z,['AUTA','STAVEBNICE','PLYŠÁCI','HRY'][i],3.77);
    for(const s of directions){
      const x=s*3.41;
      const y=counter(g,x,z,2.58,i%2?trim:g.bg,white,.719,1.23);
      if(i===0)truck(g,x,z,y);
      if(i===2)bear(g,x,z,y);
      if(i===1||i===3)for(let j=0;j<3;j++){
        const a=x+j*.195-.35,h=y+j*.263;
        box(a,z,h,.757,.411,.263,[0xf9c620,trim,g.bg][j]);
        if(detail)for(let k=-1;k<=1;k++)g.round(a+k*.241,z,h+.25,.067,.062,[0xf9c620,trim,g.bg][j]);
      }
      for(let j=0;j<3;j++)rack(g,s*(2.18+2.28*j),z+4.31,4.89,
        ['toys','games','kids'][(i+j)%3],j===2?2.21:1.413,.89,i%2?trim:g.bg);
    }
  }
  for(const s of directions)till(g,s*3.8,42.14,counter(g,s*3.8,42.14,3.66,g.bg));
}
function health(g,keys){
  const {w,d,fit,trim,box}=g,rx=fit==='pharmacy';
  bays(g,keys,1.42,4.82,d-5.81);
  for(let i=0;i<4;i++){
    const x=(i-1.5)*2.644;
    department(g,x,4.02,rx?i<2?'RECEPTY':'VOLNÝ PRODEJ':['HYGIENA','DĚTI','VLASY','ÚKLID'][i]);
  }
  for(const s of directions){
    const x=s*w*.206,z=d-3.57;
    const y=counter(g,x,z,w*.351,white,trim);
    till(g,x,z,y);
    if(rx){
      box(x+.65*s,z,y,.055,.65,.66,0x9bbaca,'glass');
      box(x,z-.432,.39,.518,.046,.17,0x69a636);
      box(x,z-.434,.231,.17,.048,.518,0x69a636);
    }else{
      const a=counter(g,x,3.1,1.5,g.bg,white,.69,1.194);
      for(let j=-1;j<=1;j++)bottle(g,x+j*.38,3.11,a,j?trim:white);
    }
  }
}
function bedding(g){
  for(let j=0;j<3;j++){
    const x=(j%2?-1:1)*1.59,z=3.88+j*3.51,c=[0x95495a,0x57889d,0xcfac84][j];
    g.box(x,z,0,2.145,2.414,.391,walnut,'in',true);
    g.box(x,z,.381,2.124,2.396,.207,white,'in',true);
    g.box(x,z-.237,.573,2.17,1.887,.139,c);
    g.box(x,z+.42,.712,2.179,.257,.051,white);
    for(const s of directions)g.box(x+s*.506,z+.872,.599,.867,.43,.168,white);
    rack(g,-x*1.467,z,2.335,j%2?'towels':'linen',1.69);
  }
}
function florist(g){
  const {box,round,w,detail}=g;
  for(const s of directions)for(let i=0;i<4;i++){
    const x=s*(w*.5-.807),z=1.28+i*2.18;
    box(x,z,0,1.071,1.56,.395,oak,'in',true);
    plant(g,x,z+.345,.397,.305);
    round(x,z-.365,.397,.22,.49,steel,.303);
    for(let j=-1;j<=1;j++){
      const h=1.385+.143*Math.cos(j*2.5);
      box(x+j*.18,z-.365,.873,.034,.032,h-.87,0x4b7b41);
      round(x+j*.18,z-.365,h,.137,.168,[0xf97b85,0xffd65e,0xe9504c,white][i],.118);
      if(detail)round(x+j*.18,z-.365,h+.166,.059,.037,0xf0bb41);
    }
  }
  till(g,.2,10.191,counter(g,0,10.191,2.759,walnut,oak));
}

export function merchandise(g){
  const {w,d,fit,bg,trim,box,panel}=g;
  if(fit==='flowers')return florist(g);
  const keys=ranges[fit];
  windows(g);
  wallStock(g,keys);
  if(fit==='books')return bookstore(g);
  if(fit==='toys')return toyshop(g);
  if(fit==='pharmacy'||fit==='drugstore')return health(g,keys);
  if(fit==='linen')return bedding(g);
  const narrow=w<5.4,depth=d-(narrow?3.71:4.21);
  if(narrow){
    for(const s of directions)for(let i=0;i<Math.ceil((d-3)/3);i++){
      const len=(d-3)/Math.ceil((d-3)/3),x=s*(w/2-.341),z=1.27+len*(i+.5);
      box(x,z,0,.296,len-.01,2.315,fit==='wine'?walnut:bg,'in',true);
      panel(keys[(i+(s===1?1:0))%keys.length],x-s*.159,z,.31,len-.061,1.88,-s);
      box(x,z,2.24,.357,len-.01,.054,trim);
    }
  }else{
    bays(g,keys,fit==='paper'||fit==='games'?1.28:1.625,2.72,Math.max(4.31,depth));
    if(['kitchen','cookware','design','decor','candles','games','pet'].includes(fit)){
      const y=counter(g,0,4.01,Math.min(w*.36,2.69),bg,oak,.748,1.19);
      for(const s of directions)windowProduct(g,s*.558,4.02,y,s);
    }
  }
  const z=d-2.015,cw=Math.min(w*.53,5.21);
  const y=counter(g,0,z,cw,fit==='wine'?walnut:bg,white);
  till(g,-.19,z,y);
  if(['tea','wine','sportFood','specialty'].includes(fit))windowProduct(g,cw*.251,z,y,1);
  if(fit==='discount')for(const s of directions){
    box(s*2.11,2.73,0,1.347,.87,.659,oak,'in',true);
    cloth(g,s*2.11,2.73,.66,bg);
  }
}
