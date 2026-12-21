import {merchandise} from './stock.js';
import {milk,coal,steel,timber,metal,mirror,hide,glow,fabric} from './geometry.js';

// Sections run from heel (-x) to toe (+x). Heights in cm above the sole,
// with a narrower heel, open throat and a curved toe box. A boot gets a
// shaft, a pump a raised shank and separate heel, a sandal two straps.
const ranges={
  84:['pump','boot','runner','oxford','sandal','loafer'],
  41:['high','runner','trainer','runner'],
  98:['trainer','boot','sandal','runner','pump'],
  99:['pump','loafer','high','sandal','boot'],
  101:['oxford','trainer','loafer','runner'],
  120:['loafer','boot','sandal','oxford'],
};
export function shoe(g,x,z,h,style,c,dir=1,scale=1,close=true){
  const {face,join,detail,p}=g;
  const pump=style==='pump',boot=style==='boot',sandal=style==='sandal';
  const sport=['high','runner','trainer'].includes(style);
  const r=scale*.01;
  const at=(l,b,y)=>[x+l*r*dir,z+b*r,h+y*r];
  const arch=pump?6.7:style==='oxford'||boot?1.5:0;
  const sole=sport?3.1:boot?2.1:1.4;
  const curve=[[-15,2.6,arch],[-12,4.4,arch],[-5,4.2,arch*.88],[3,5.2,.35],[10,5.25,0],[14,3.9,.36],[15.4,1.8,1.05]];
  const row=(i,y,b=1)=>{const [l,w,dy]=curve[i];return at(l,b*w,dy+y);};
  const rubber=sport?0xeee8da:pump?0xb46442:0x352a29;
  const upper=boot?[21,25,24,9,6,5,4]:pump?[7,6,2,1,4.8,3,1.5]:
    style==='high'?[15,17,16,11,6,5,4]:sport?[10,10,13,10,6,5,3.8]:[8,8.5,10,8,5.5,4.2,2.7];
  for(let i=0;i<6;i++){
    const j=i+1;
    for(const b of [-1,1]){
      face(row(i,0,b),row(j,0,b),row(j,sole,b),row(i,sole,b),rubber,hide);
      if(!sandal)face(row(i,sole,b),row(j,sole,b),row(j,sole+upper[j],b*.74),row(i,sole+upper[i],b*.74),c,hide);
    }
    const y=sole+(sandal?0:upper[i]),t=sole+(sandal?0:upper[j]);
    face(row(i,y,-.74),row(i,y,.74),row(j,t,.74),row(j,t,-.74),i<2?0x382e2b:c,hide);
    if(i===0||j===6){
      const n=i===0?i:j;
      face(row(n,0,-1),row(n,0),row(n,i===0?y:t,.74),row(n,i===0?y:t,-.74),c,hide);
    }
  }
  if(arch){
    const loop=y=>[at(-14,-2,y),at(pump?-12:-6,-2,y),at(pump?-12:-6,2,y),at(-14,2,y)];
    join(loop(0),loop(arch+.5),coal,hide);
  }
  if(sandal){
    for(const l of [-3,8]){
      let prev;
      for(let i=0;i<=5;i++){
        const a=i*Math.PI/5,b=5.2*Math.cos(a),y=sole+(l<0?7:5)*Math.sin(a);
        const next=[at(l-2,b,y),at(l+2,b,y)];
        if(prev)face(...prev,next[1],next[0],c,hide);
        prev=next;
      }
    }
  }else if(sport){
    for(const b of [-1,1]){
      face(at(-12,4.53*b,5),at(-7,4.62*b,5),at(4,5*b,10),at(-4,4.37*b,9),c===milk?p.accent:milk,fabric);
    }
  }
  if(!close)return;
  if(boot){
    g.lathe(x-dir*.099*scale,z,h,[[.21*scale,.057*scale,.043*scale],[.34*scale,.07*scale,.052*scale],
      [.35*scale,.065*scale,.05*scale]],c,hide,8);
    g.lathe(x-dir*.099*scale,z,h,[[.35*scale,.065*scale,.05*scale],[.348*scale,0]],coal,hide,8);
  }
  if(sport||style==='oxford'){
    for(let i=0;i<(detail?5:3);i++){
      const t=(i+.35)/(detail?5:3),l=-5+t*8;
      const y=sole+upper[2]+(upper[3]-upper[2])*t+arch*.88*(1-t)+t*.35+.4;
      face(at(l,-2.8,y),at(l,2.8,y),at(l+.62,2.8,y-.35),at(l+.62,-2.8,y-.35),sport?milk:0x524032,fabric);
    }
  }
  if(style==='loafer')face(at(-1,-4,11),at(-1,4,11),at(2,4,10),at(2,-4,10),0xdbb16b,metal);
}

export function handbag(g,x,z,h,c,s=1){
  const {lathe,box,face}=g;
  lathe(x,z,h,[[0,0],[.006*s,.187*s,.07*s],[.22*s,.15*s,.046*s],[.222*s,0]],c,hide,8);
  for(const side of [-1,1]){
    const at=(i,r)=>[x+s*r*Math.cos(Math.PI*i/8),z+side*.029*s,h+s*(.21+r*1.4*Math.sin(Math.PI*i/8))];
    for(let i=0;i<8;i++)face(at(i,.082),at(i+1,.082),at(i+1,.098),at(i,.098),c,hide);
  }
  box(x,z-.061*s,h+.12*s,.044*s,.013*s,.032*s,0xe7be7e,metal);
}

export function shoeWindow(g,x,width,side){
  const {p,box,color,sign,detail}=g,types=ranges[p.id];
  const style=(n)=>types[(n+(side<0?0:2))%types.length];
  const length=Math.min(3.9,width-.18);
  const steps=Math.min(4,Math.max(1,Math.floor(length/.65)));
  const tall=p.layout==='street'||p.layout==='warehouse';
  box(x,.98,.03,length,1.22,.24,p.fixture,timber,true);
  g.solid(x,.98,.27,length,1.08,1.04);
  for(let i=0;i<steps;i++){
    const dx=x+((i+.5)/steps-.5)*length;
    const top=.57+(tall?i%2*.52:Math.abs(i-(steps-1)/2)*.36);
    if(p.id===101||p.id===120)g.rod(dx,1,.27,.26,top-.27,p.fixture,timber,10);
    else box(dx,1,.27,length/steps-.05,.79,top-.27,i%2?p.fixture:p.panel,timber);
    box(dx,1,top,length/steps-.02,.83,.054,milk,glow);
    merchandise(g,dx,.81,true,shoe,top+.055,style(i),color(i+(side<0?0:2)),side,1.25);
    if(detail&&(i>0||side<0))merchandise(g,dx,1.1,true,shoe,top+.055,style(i),color(i+(side<0?0:2)),side,1.25);
    if((i===0&&side===1&&[84,99,120].includes(p.id)))handbag(g,dx,1.28,top+.055,color(0),1.46);
  }
  if(p.id===84||p.id===41){
    box(x,1.53,1.7,length*.92,.11,.35,p.panel);
    sign(x,1.466,1.875,length*.88,.28,'department');
    for(const s of [-1,1])box(x+s*length*.38,1.53,2.05,.014,.014,1.74,steel,metal);
  }
}

// Padded fitting seat with a low mirror, footrest and a pair left out
// for trying on. The seat and mirror stay solid at either quality.
export function fitting(g,x,z){
  const {box,p}=g;
  box(x,z,.03,.66,1.52,.33,p.fixture,timber,true);
  box(x,z,.36,.76,1.62,.16,p.accent,hide,true);
  for(const side of [-1,1])box(x+side*.35,z,.43,.018,1.61,.02,milk);
  box(x,z+.85,.04,.84,.09,1.02,steel,metal,true);
  box(x,z+.795,.095,.75,.022,.91,0xced8dc,mirror);
  box(x,z-1.08,.03,.58,.46,.18,coal,hide,true);
  for(const a of [-1,1])shoe(g,x,z-1.08+a*.085,.21,'runner',0x3f6994,1);
}

export function shoeRack(g,x,z,l,i){
  const {box,p,color}=g;
  const wall=p.layout==='warehouse'||i%3===1,rows=wall?4:3;
  const height=.24+rows*.42;
  box(x,z,.03,.78,l,.2,p.fixture,timber);
  box(x,z,.22,.12,l,height-.25,p.fixture,timber);
  g.solid(x,z,.03,.82,l,height-.02);
  for(let j=0;j<rows;j++){
    box(x,z,.24+j*.42,.85,l,.045,milk);
    if(wall)box(x,z,.285+j*.42,.69,l-.08,.145,color(i+j));
  }
  if(wall){
    for(let j=1;j<l/.38;j++)box(x,z-l/2+j*.38,.24,.74,.014,height-.24,p.fixture);
  }
  box(x,z,height,.9,l,.07,p.fixture,timber);
  box(x,z-l/2-.006,height-.11,.76,.026,.085,p.accent,glow);
  if(i%2===0)merchandise(g,x,z-l*.38,true,shoe,height+.07,ranges[p.id][i%ranges[p.id].length],color(i),1,1.1,false);
}

export function stockShoes(g,x,z,l,i){
  const {p,color,detail}=g,types=ranges[p.id];
  const wall=p.layout==='warehouse'||i%3===1,rows=wall?4:3,h=.31+rows*.42;
  const n=Math.floor(l/(detail?.56:.81));
  for(let j=0;j<n;j++){
    const t=z+l*((j+.5)/n-.5);
    if(j===0&&i%2===0)continue;
    if(i%4===2&&j===1&&[84,99].includes(p.id))handbag(g,x,t,h,color(i+j));
    else shoe(g,x,t,h,types[(j+i)%types.length],color(i+j),x>0?-1:1);
  }
  for(let j=0;j<rows;j++){
    const y=.285+j*.42+(wall?.15:0);
    for(let a=0;a<n;a++){
      const q=z+l*((a+.5)/n-.5);
      for(const s of [-1,1]){
        if(!detail&&s*x>0)continue;
        if(wall){
          g.box(x+s*.202,q,y-.14,.36,.31,.11,color(j+a));
          g.box(x+s*.202,q,y-.035,.376,.33,.035,milk);
          g.box(x+s*.392,q,y-.11,.012,.117,.047,milk);
        }else{
          // Open shelves show the shoes themselves. On high, fill both
          // sides and keep the laces, boot shafts and loafer buckles.
          shoe(g,x+s*.22,q,y,types[(j+a)%types.length],color(j+a),s,1,detail);
        }
      }
    }
  }
}

// A separate leather-goods run in Baťa, visible from the fitting bench.
export function bags(g,x,z,l,i){
  const {box,p}=g;
  g.solid(x,z,.03,.84,l,2.17);
  box(x,z,.03,.78,l,.22,p.fixture,timber);
  for(let j=0;j<4;j++){
    const h=.25+j*.476;
    box(x,z,h,.86,l,.049,milk);
    for(const a of [-1,1]){
      if(!j)box(x+a*.382,z,.2,.038,l,.054,p.accent);
      box(x+a*.367,z-l/2+.03,h,.041,.049,.468,steel,metal);
      box(x+a*.367,z+l/2-.03,h,.041,.049,.468,steel,metal);
    }
    for(let k=0;k<3;k++){
      const t=z+(k-1)*l*.322;
      merchandise(g,x,t,false,handbag,h+.049,g.color(i+k+j),1.18);
    }
  }
  box(x,z,2.145,.86,l,.063,p.accent);
  box(x,z,2.13,.77,l-.13,.017,milk,glow);
}
