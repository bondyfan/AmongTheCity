import { counter,till,coal,steel,white,directions } from './fixtures.js';
import { departments,dermo,products } from './pharmacy-print.js';

const leaf=0x79ab24, moss=0x557c1c, graphite=0x35383b, ice=0xeaf8ff;
const desks=[-3.78,-1.34,1.1,3.54];

// Unit 131, viewed from the north arcade. The glazed skincare corner
// takes the right bay, leaving a clear approach to the dispensing desks.
// Reference: https://www.palacpardubice.cz/images/stores/2137-4-drmax-lekarna.jpg
function entrance(g){
  const {w,box,panel,part,detail}=g;
  const left=-2.72,right=.83,top=3.12;
  box(0,.14,top,w-.08,.33,4.73-top,graphite,'in',true);
  box(0,-.045,4.23,w-.12,.06,.36,0x64666a);
  if(detail)for(let i=0;i<8;i++)box(0,-.082,4.22+.048*i,w-.15,.025,.023,coal);
  box(-1.32,-.085,3.18,6.58,.13,1.01,graphite);
  panel(g.brand,-1.32,-.161,3.19,5.58,.98);
  box(-0.95,-.075,3.065,3.62,.13,.087,steel);
  box(-0.95,-.152,3.09,.24,.048,.042,coal);
  for(const s of directions){
    const edge=s<0?left:right,end=s*(w/2-.23),n=s<0?2:3,pitch=(end-edge)/n;
    const span=Math.abs(pitch);
    box(s*(w/2-.115),.13,0,.225,.28,4.72,0x6d7074,'in',true);
    box(edge,.125,0,.088,.14,top,0x616469,'in',true);
    for(let i=0;i<n;i++){
      const x=edge+(i+.5)*pitch;
      if(i)box(edge+i*pitch,.125,0,.049,.081,top,steel,'in',true);
      box(x,.125,0,span,.129,.077,steel,'in',true);
      part('frontRx'+s+'.'+i,()=>{
        g.solid(x,.12,.077,span-.046,.05,top-.077);
        box(x,.12,.077,span-.046,.04,top-.077,0xb9d7de,'glass');
        if(detail)for(let j=-2;j<=2;j++){
          box(x+j*span/5,.09,1.015,.082,.01,.026,white);
          box(x+j*span/5,.088,.987,.026,.01,.082,white);
        }
      },'glass');
    }
  }
  box(3.2,.39,2.48,3.91,.083,.46,0x45535e);
  panel('skin',3.4,.336,2.5,3.38,.415);
  box(1.47,.32,2.671,.326,.032,.077,ice,'light');
  box(1.47,.32,2.547,.077,.032,.326,ice,'light');
  for(const x of [1.73,4.65])box(x,.39,2.94,.013,.024,1.12,steel);
}

// Each bay shares a single collision volume across LODs. Split the real
// shelf lips from the package fronts so close oblique views retain depth.
function bay(g,x,z,width,index,turn=0){
  const {box,panel,part,detail}=g;
  const cosmetic=index>=8, title=cosmetic?dermo[index%4]:departments[index];
  const front=(d)=>[x+turn*d,z-(turn?0:d)];
  const slab=(d,y,w,h,t,c,m,hit)=>box(...front(d),y,turn?t:w,turn?w:t,h,c,m,hit);
  part('rxBay'+index+'.'+Math.round(z*10),()=>{
    slab(0,0,width,2.39,.49,0xf5f6f7,'in',true);
    slab(.253,.046,width,.102,.018,graphite);
    for(let i=0;i<3;i++){
      const key=products[cosmetic?4+(index+i)%2:(index+3*i)%4];
      panel(key,...front(.256),.25+i*.64,width-.041,.64,turn);
      if(detail)for(let j=0;j<3;j++)
        slab(.277,.249+i*.64+j*.213,width-.02,.018,.084,white);
    }
    slab(.251,2.19,width-.018,.191,.043,cosmetic?ice:0xbd1232,'light');
    panel(title,...front(.283),2.192,1.04,.186,turn);
    if(detail)for(let k=-1;k<=1;k++){
      const off=.16*k, [a,b]=front(.304);
      const c=cosmetic?[0x77bcd9,0x225991,0xe59083][k+1]:[0xebad36,leaf,0xcc3b3f][k+1];
      const px=a+(turn?0:off),pz=b+(turn?off:0),y=.898;
      box(px,pz,y,.112,.112,.157,white);
      box(px,pz,y+.06,.115,.115,.048,c);
    }
    if(detail)slab(.28,2.385,width,.018,.109,ice,'light');
  },'shelf');
}

function dispenser(g,x,i){
  const {box,panel,part,detail}=g, z=6.72;
  const name=i<2?'Volný prodej':'Výdej na recept';
  part('rxDesk'+i,()=>{
    const y=counter(g,x,z,2.05,leaf,white,1.01,.78);
    box(x,z-.408,.61,2.04,.026,.042,white);
    box(x,z-.418,.664,2.03,.026,.32,moss);
    panel('rxMark',x-.28,z-.441,.749,.55,.154);
    part('till',()=>{
      box(x+.427,z,y,.172,.158,.092,coal);
      box(x+.427,z,y+.092,.296,.075,.187,coal);
      panel('rxLine',x+.427,z-.045,y+.142,.269,.082);
      box(x+.238,z-.22,y,.127,.195,.065,graphite);
      box(x+.238,z-.215,y+.066,.102,.136,.013,0x6ab5cd,'light');
      box(x-.49,z+.102,y,.36,.25,.038,graphite);
      box(x-.49,z+.112,y+.03,.062,.07,.29,graphite);
      box(x-.49,z+.112,y+.176,.468,.077,.274,coal);
      if(detail)box(x-.49,z+.063,y+.27,.214,.018,.13,0x46525b);
    });
    part('display',()=>{
      box(x+.728,z-.48,.47,.525,.173,.875,steel);
      panel(products[i],x+.728,z-.577,.489,.506,.83);
      if(detail)for(let j=0;j<4;j++)box(x+.728,z-.583,.489+j*.273,.54,.1,.019,ice);
    });
    if(detail)for(let j=0;j<3;j++)part('box'+j,()=>{
      box(x-.79+j*.114,z-.22,y,.106,.08,.173,white);
      box(x-.79+j*.114,z-.269,y+.046,.103,.015,.05,j===0?0x35909b:leaf);
    });
  },'shelf');
  for(const sign of directions)box(x+sign*.57,z,2.956,.018,.022,1.146,steel);
  box(x,z,2.55,1.48,.085,.41,white);
  if(detail)for(const s of directions){
    const edge=(a)=>[x+s*(.74+.205*Math.cos(a)),z-.042,2.755+.205*Math.sin(a)];
    for(let j=0;j<4;j++)g.face(edge((j-2)*.7854),edge((j-1)*.7854),
      [x+s*.74,z-.042,2.755+.205*Math.sin((j-1)*.7854)],
      [x+s*.74,z-.042,2.755+.205*Math.sin((j-2)*.7854)],white);
  }
  panel(name,x,z-.055,2.61,1.43,.29);
  g.strip(x,z-1.57,.049,1.5,.053,leaf);
}

function dermocentre(g){
  const {box,part,panel,round,detail}=g;
  part('dermo',()=>{
    const x=3.48,z=1.09;
    const h=counter(g,x,z,3.42,white,ice,1.04,.81);
    box(x+.95,z-.428,.12,1.5,.018,.92,graphite);
    panel('rxMark',x+.92,z-.446,.55,1.09,.308);
    panel('dermo',x-.65,z-.439,.696,1.66,.294);
    box(x-1.69,z-.447,.123,.032,.028,.91,ice,'light');
    part('till',()=>till(g,x+.86,z,h,0x28528c));
    if(detail)for(let i=0;i<8;i++)part('bottle'+i,()=>{
      const u=x-1.5+i*.216,t=h+.18+(i*3%5)*.032;
      box(u,z,h,.129,.112,t-h,white);
      round(u,z,t,.044,.052,i%3===0?steel:0x355e84);
      box(u,z-.065,h+.06,.117,.016,.063,[0x40b5bf,0x175686,0xe47549][i%3]);
    });
  },'shelf');
}

export function pharmacy(g){
  const {box,w,d,strip,detail,panel}=g;
  strip(0,d/2,.035,w-.08,d-.08,0xe4e1d9,'tile');
  strip(0,d/2,4.12,w-.1,d-.1,0xe7e9eb);
  box(0,d-.1,0,w-.16,.16,4.72,white,'in',true);
  for(const s of directions)box(s*(w/2-.095),d/2,0,.15,d-.03,4.74,white,'in',true);
  entrance(g);
  for(let i=-2;i<=2;i++)for(let j=0;j<5;j++){
    const x=i*2.15,z=1.14+j*1.83;
    box(x,z,4.037,.986,.96,.08,steel);
    g.lamp(x,z,4.024,.9,.88,0xf9fcff);
  }
  if(detail){
    for(let i=-5;i<=5;i++)strip(i*1.075,4.75,4.113,.016,9.42,steel);
    for(let i=0;i<10;i++)strip(0,.226+i*.915,4.111,w-.33,.015,steel);
  }
  // Partition leaves a staff door to the stockroom on the left.
  box(.6,9.56,0,9.91,.18,4.11,white,'in',true);
  box(0,9.402,2.4,11.02,.16,1.707,moss);
  panel('rxMark',0,9.299,3.568,1.35,.352);
  for(let i=0;i<6;i++)bay(g,-3.488+i*1.573,9.193,1.568,i);
  for(let i=0;i<5;i++){
    bay(g,-5.245,1.609+i*1.64,1.637,(i+5)%8,1);
    bay(g,5.245,2.599+i*1.43,1.425,8+(i%4),-1);
  }
  dermocentre(g);
  desks.forEach((x,i)=>dispenser(g,x,i));
  // A low freestanding display leaves the route to all four desks open.
  g.part('vitamins',()=>{
    box(-3.31,2.884,0,1.39,1.08,1.15,white,'in',true);
    for(const s of directions){
      panel('rxGold',-3.31,2.884+s*.553,.11,1.376,.95,s>0?2:0);
      panel('rxGreen',-3.31+s*.703,2.884,.11,1.066,.95,s);
    }
    box(-3.31,2.884,1.15,1.422,1.105,.056,leaf);
  },'shelf');
}
