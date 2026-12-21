import { coal,steel,white,oak,walnut,warm,cold,directions,rack,till } from './fixtures.js';

const blue=0x16488f,red=0xc72b33,green=0x2e6743;
const produce={
  apples:[0xc82d24,0xacca41,0xd84828],citrus:[0xffb614,0xf78b1c,0xffcb3e],
  veg:[0x42934d,0x89b633,0x609136],
};

function banner(g,x,z,w,key,col,y=2.86){
  const {box,label}=g;
  for(const s of directions)box(x+s*w*.38,z,y+.52,.024,.024,4.6-y-.52,steel);
  box(x,z,y,w,.09,.55,col);
  label(key,x,z-.06,y+.065,w-.085,.43);
  label(key,x,z+.06,y+.065,w-.085,.43,2);
}
// Sloped produce bins with a second tier, slatted aprons and individually
// raised highlights. The bulk of the loose fruit is in the printed bed.
function greengrocer(g,x,z,key,other){
  const {box,face,top,round,detail,hit,strip}=g;
  hit(x,z,0,3.22,2.12,1.24);
  strip(x,z,.046,3.51,2.43,0x89776a);
  box(x,z,0,3.18,2.04,.71,walnut);
  box(x,z+.52,.7,3.18,1.01,.36,oak);
  for(let i=0;i<(detail?4:2);i++)box(x,z-1.032,.12+i*(detail?.138:.25),3.2,.06,detail?.115:.222,oak);
  for(let j=0;j<2;j++){
    const y=.715+j*.35,b=z-.52+j*1.025;
    for(let i=-1;i<=1;i++){
      const a=x+i*1.056,fruit=i===0?other:key;
      box(a,b,y,1.025,.981,.156,0x334030);
      top(fruit,a,b,y+.163,.959,.908);
      box(a,b-.468,y+.125,.99,.058,.119,green);
      box(a,b-.518,y+.097,.31,.034,.145,0xffdb65);
      if(!detail)continue;
      box(a,b-.544,y+.16,.18,.018,.029,coal);
      for(let m=0;m<7;m++){
        const dx=a+Math.cos(m*2.8)*.29,dz=b+Math.sin(m*2.8)*.23;
        const c=produce[fruit][m%3],r=fruit==='veg'?.124:.094;
        round(dx,dz,y+.145,r,.102,c,r*.65,1,'in',6);
        face([dx-.018,dz,y+.25],[dx+.024,dz,y+.25],[dx+.086,dz+.025,y+.31],[dx+.024,dz+.022,y+.302],0x487338);
      }
    }
  }
}

export function breadCase(g,x,z,w){
  const {box,top,detail,hit,round}=g;
  hit(x,z,0,w,1.1,1.71);
  box(x,z,0,w,1.06,.46,walnut);
  box(x,z+.47,.45,w,.13,1.49,oak);
  for(let j=0;j<3;j++){
    const y=.46+.415*j,p=z-.23+.18*j;
    box(x,p,y,w,.62,.109,oak);
    top(j===1?'buns':'bread',x,p,y+.115,w-.1,.54);
    box(x,p-.3,y+.09,w,.05,.148,0xaacfe1,'glass');
    for(const s of directions)box(x+s*(w/2-.04),p,y+.1,.078,.62,.16,walnut);
    if(detail){
      for(let i=0;i<5;i++)round(x+w*(i-2)*.17,p,y+.11,j===1?.139:.208,.12,
        i%2?0xdd9147:0xeab45a,j===1?.096:.153,.58,'in',6);
      box(x,p-.321,y+.01,.44,.018,.082,white);
    }
  }
  box(x,z+.34,1.92,w+.06,.53,.106,walnut);
  box(x,z+.21,1.891,w-.13,.116,.044,warm,'light');
}

function checkout(g,s,i){
  const {box,detail,label,strip}=g,x=s*(4+i*2.7);
  const n=i+1+(s>0?3:0);
  strip(x,3,.042,1.56,3.28,0x8b8d8b);
  box(x,3,0,1.34,3,.84,0xd3dadd,'in',true);
  box(x,3,.14,1.37,3.03,.128,blue);
  box(x,3,.84,1.37,3.02,.088,steel);
  if(s<0){
    box(x,2.94,.925,1.08,2.54,.04,coal);
    box(x,3.3,.965,1.04,.47,.024,0x678089);
    till(g,x-.23,3.28,1,blue);
    box(x-.58,2.14,.921,.16,1.18,.46,blue);
    if(detail)for(let j=0;j<6;j++)box(x,1.82+j*.115,.964,.94,.043,.013,steel);
  }else{
    for(const dir of directions){
      const z=3+dir*.82;
      box(x,z,.93,.72,.52,.29,blue);
      box(x,z,1.22,.14,.14,.59,steel);
      box(x,z,1.43,.59,.149,.53,coal);
      g.panel('console',x,z+dir*.083,1.47,.51,.445,dir>0?2:0);
      box(x,z-dir*.28,1.05,.3,.11,.09,red,'light');
      if(detail)box(x+.5,z,.94,.045,.42,.31,steel);
    }
  }
  box(x+s*.55,3.6,.886,.058,.058,1.75,steel);
  box(x+s*.55,3.6,2.39,.52,.15,.47,blue);
  label(String(n),x+s*.55,3.51,2.435,.44,.38);
  label(String(n),x+s*.55,3.69,2.435,.44,.38,2);
  box(x+s*.55,3.6,2.86,.46,.15,.04,0x61ec9a,'light');
}

function chill(g,s,z,key){
  const {box,panel,detail}=g,x=s*12.63;
  box(x,z,0,.91,3.46,2.41,0x475663,'in',true);
  panel(key,x-s*.466,z,.24,3.41,1.92,-s);
  box(x-s*.476,z,2.24,.142,3.45,.08,cold,'light');
  box(x-s*.48,z,2.41,.093,3.46,.22,key==='meat'?red:blue);
  if(detail){
    box(x-s*.495,z,.24,.024,3.405,1.937,0x89cae1,'glass');
    for(let i=-1;i<=1;i++){
      box(x-s*.53,z+i*1.14-.55,.17,.055,.05,2.08,steel);
      box(x-s*.57,z+i*1.14-.48,.93,.058,.056,.53,coal);
    }
  }
}

// Open shelving with two printed faces per removable section. The original
// row and bay IDs keep a repair independent of the chosen graphics quality.
function groceryRack(g,s,i,j,x,z,key){
  const {box,part,panel,solid}=g;
  const paint=0x586979;
  part('rack'+s+'.'+i+'.'+(9+5*j),()=>{
    box(x,z,0,.87,4.34,.27,paint,'in',true);
    for(const dir of directions){
      solid(x,z+dir*2.14,.27,.87,.06,1.57);
      if(g.detail)box(x,z+dir*2.14,.27,.87,.06,1.57,paint);
      panel(key,x,z+dir*2.175,.28,.84,1.54,dir===1?2:0);
    }
    for(let row=0;row<3;row++){
      const y=.27+row*.55;
      solid(x,z,y,.92,4.25,.056);
      g.strip(x,z,y+.056,.92,4.25,white);
      for(const dir of directions){
        const a=x+dir*.46;
        g.face([a,z-2.125,y],[a,z+2.125,y],[a,z+2.125,y+.056],[a,z-2.125,y+.056],white);
      }
      for(let m=0;m<4;m++)part('item'+row+'.'+m,()=>{
        const centre=z+(m-1.5)*1.045;
        solid(x,centre,y+.06,.84,1.033,.41).rayOnly=true;
        for(const dir of directions)panel(key,x+dir*.42,centre,y+.06,1.033,.41,dir);
      });
    }
    solid(x,z,1.84,.91,4.35,.055);
    g.strip(x,z,1.895,.91,4.35,paint);
    if(g.detail){
      g.box(x,z-2.21,1.766,.81,.06,.09,blue);
      for(const dir of directions)for(let q=0;q<3;q++)
        g.box(x+.477*dir,z-1.25+q*1.24,.703,.025,.29,.098,q===1?0xffcc32:white);
    }
  },'shelf');
}

export function supermarket(g){
  const {box,strip,label,panel,detail}=g;
  const aisles=['01   Cereálie','02   Těstoviny','03   Konzervy','04   Sladkosti',
    '05   Voda','06   Limonády','07   Káva a čaj','08   Víno'];
  const keys=['grain','pasta','pantry','crisps','water','soda','coffee','wine'];
  for(const s of directions){
    for(let i=0;i<3;i++)g.part('checkout'+s+'.'+i,()=>checkout(g,s,i),'shelf');
    banner(g,s*6.6,4.91,5.85,s<0?'POKLADNY':'Samoobslužné pokladny',blue,3.28);
    // Basket nests either side of the uninterrupted central route.
    box(s*2.46,1.61,0,.74,.87,.74,blue,'in',true);
    for(let j=0;j<(detail?7:3);j++)box(s*2.46,1.61,.12+j*(detail?.1:.29),.79,.92,.043,0x6194bc);
    strip(s*2.46,1.61,.755,.55,.67,0x162c45);
    for(let i=0;i<9;i++)chill(g,s,20.5+3.5*i,s<0?(i<5?'dairy':'deli'):(i<5?'meat':'frozen'));
    for(let i=0;i<4;i++){
      const x=s*(2.68+i*2.48),index=i+(s>0?4:0);
      banner(g,x,18.8,2.25,aisles[index],blue,2.53);
      for(let j=0;j<5;j++){
        const z=21.45+6*j;
        groceryRack(g,s,i,j,x,z,keys[index]);
      }
    }
  }
  banner(g,-4.05,7.75,3.51,'OVOCE',green);
  banner(g,-8.48,7.75,3.67,'ZELENINA',green);
  banner(g,5.93,7.75,5.1,'PEČIVO',walnut);
  for(let j=0;j<2;j++){
    const z=9.42+j*4.6;
    greengrocer(g,-4.05,z,j?'citrus':'apples',j?'apples':'citrus');
    greengrocer(g,-8.48,z,'veg',j?'apples':'veg');
    for(const x of [3.91,8.07])breadCase(g,x,z,3.08);
  }
  for(let i=0;i<3;i++){
    const z=8.6+3.26*i;
    box(12.57,z,0,.94,3.21,2.54,walnut,'in',true);
    panel(i===2?'buns':'bread',12.085,z,.53,3.15,1.62,-1);
    label(['CHLÉB','BAGETY','SLADKÉ'][i],12.07,z,2.21,2.47,.29,-1);
    rack(g,-12.49,z,3.2,i===0?'water':i===1?'soda':'cooler',2.08);
  }
  for(let j=0;j<4;j++){
    const x=(j-1.5)*6.25;
    banner(g,x,49.9,5.5,['MLÉČNÉ VÝROBKY','LAHŮDKY','MASO A UZENINY','MRAŽENÉ'][j],j===2?red:blue);
    box(x,52.2,0,6.21,1.13,2.53,steel,'in',true);
    for(const s of directions)panel(['dairy','deli','meat','frozen'][j],x+s*1.54,51.615,.21,3.05,2.04);
    box(x,51.57,2.29,6.21,.12,.075,cold,'light');
  }
  for(const s of directions){
    const x=s*9.5;
    box(x,5.79,0,.53,.53,4.62,white,'in',true);
    box(x,5.79,1.88,.56,.56,.135,red);
  }
}
