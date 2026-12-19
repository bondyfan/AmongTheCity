import { H,flights,voids,lifts,levelName,sides } from './plan.js';

const cream=0xf5efe4, metal=0x5c656b, gold=0xc59461, light=0xfff7dc, ink=0x253345;
const slabs=[[0,0,45,9],[45,2,59,9],[59,0,171,9],[-9,9,171,51],[-9,51,59,54],
  [-9,54,27,63],[118,51,171,147],[171,119,177,138],[171,138,178,147],[126,147,178,196]];
const parking=[[42,5,168,50],[119,50,168,146]];

function cut(rect,[a,b,c,d]) {
  const [u,v,x,z]=rect;
  if(a>=x||c<=u||b>=z||d<=v)return [rect];
  const l=Math.max(a,u),r=Math.min(x,c);
  return [[u,v,l,z],[r,v,x,z],[l,v,r,b],[l,d,r,z]].filter(([i,j,k,m])=>i<k&&j<m);
}

export function deck(k,level) {
  const y=H*level,roof=level===3;
  let pieces=level===-1?parking:slabs;
  const holes=voids.filter(([n])=>n===level).map(([, ...rect])=>rect);
  for(const f of flights)if(f.level+1===level)holes.push(f.box);
  if(roof)holes.push([143,36,153,119],[136,13,157,27],[135,133,156,150]);
  for(const h of holes)pieces=pieces.flatMap(r=>cut(r,h));
  for(const [u,v,x,z] of pieces) {
    const w=x-u,d=z-v,a=u+w/2,b=v+d/2;
    k.box(a,b,y-.46,w,d,.46,roof?0xb7b9b5:level<0?0x888781:cream,roof?'stone':'in','slab');
    if(level>0)k.quad([u,v,y-.465],[x,v,y-.465],[x,z,y-.465],[u,z,y-.465],0xf3efe7);
    if(roof||level<0)continue;
    // Inlaid stone runners and the shadows along the shopfronts.
    const vertical=v>=51&&u>=118;
    for(let i=0;i<Math.floor((vertical?d:w)/2);i++) {
      const t=2*i+1;
      k.box(vertical?a:u+t,vertical?v+t:b,y,vertical?w:.025,vertical?.025:d,.008,0xcac1b6);
    }
    const bands=vertical?[141,143,148,150]:[16,18,23,25];
    for(const n of bands) {
      if(n<=(vertical?u:v)+.25||n>=(vertical?x:z)-.25)continue;
      k.box(vertical?n:a,vertical?b:n,y+.009,vertical?.48:w,vertical?d:.48,.007,n%2?0xa78a73:0xc9ac91);
    }
  }
  for(const [a,b,c,d] of holes) {
    if(roof){
      k.box((a+c)/2,(b+d)/2,y,c-a,d-b,.16,0xc4e4ee,'glass');
      for(let v=b;v<d;v+=3)k.box((a+c)/2,v,y-.43,c-a,.13,.8,whiteMetal);
      for(let u=a;u<c;u+=2.5)k.box(u,(b+d)/2,y-.26,.1,d-b,.46,0xaab8bc);
      continue;
    }
    const f=flights.find(f=>f.box[0]===a&&f.box[1]===b);
    function rail(u,v,w,h){
      const U=w||.08,V=h||.08;
      k.box(u,v,y,U,V,1.08,0x5698b4,'glass',true);
      k.box(u,v,y+1.06,U+.04,V+.04,.08,gold);
      k.box(u,v,y-.45,U+.1,V+.1,.44,0xfefdfa);
      k.box(u,v,y-.38,U+.13,V+.13,.066,light,'light');
      const count=Math.ceil((w+h)/2.5);
      for(let i=0;i<=count;i++)k.box(u+w*(i/count-.5),v+h*(i/count-.5),y,.055,.055,1.09,metal);
    }
    rail(a,(b+d)/2,0,d-b);rail((a+c)/2,b,c-a,0);
    if(!f?.du)rail(c,(b+d)/2,0,d-b);
    if(!f?.dv)rail((a+c)/2,d,c-a,0);
  }
}
const whiteMetal=0xf5f7f8;

function flight(k,f) {
  const {u,v,du,dv,r,len,level,stairs}=f,y=level*H;
  const pt=(t,q,h)=>[u+du*t+dv*q,v+dv*t+du*q,y+H*t/len+h];
  const part=(t,q,h,l,w,d,color,solid=false)=>{
    const [x,z,b]=pt(t,q,h);
    k.box(x,z,b,du?l:w,du?w:l,d,color,'in',solid);
  };
  const n=Math.ceil(len/.37),step=len/n;
  for(let i=0;i<n;i++){
    const t=(i+.5)*step;
    part(t,0,-.52,step+.009,r*2,.4,metal);
    if(stairs)part(t,0,-.33,step,r*2,.35,0xc5c1bb);
    for(const q of [-r,r])part(t,q,-.38,step,.12,1.52,metal,true);
    if(!stairs)part(t,0,-.2,step,.12,1.3,metal,true);
  }
  for(const q of stairs?[-r,r]:[-r,0,r]) {
    const panel=(a,b,c,m)=>k.quad(pt(0,q+.07,a),pt(len,q+.07,a),pt(len,q+.07,b),pt(0,q+.07,b),c,m);
    panel(0,1.04,0x709aa3,'glass');
    panel(1.02,1.15,0x212429,'in');
    k.quad(pt(0,q-.1,1.15),pt(len,q-.1,1.15),pt(len,q+.1,1.15),pt(0,q+.1,1.15),0x212429);
  }
  // Close the low triangular pocket from the rear as well.
  part(len*.51,0,-H*.51,.17,r*2,2.4,metal,true);
  for(const q of [-1,1]){
    const edge=q*(r+.09);
    k.quad(pt(0,edge,-.45),pt(len,edge,-.45),pt(len,edge,.1),pt(0,edge,.1),0x9ea5a8);
    k.quad(pt(0,edge,1),pt(len,edge,1),pt(len,edge,1.09),pt(0,edge,1.09),0x172327);
  }
  for(const t of [-.22,len+.22])part(t,0,t<0?.12:-.04,.47,r*2,.035,0x999891);
}

function seating(k,u,v,y) {
  k.box(u,v,y,.16,.16,.72,metal,'in',true);
  k.box(u,v,y+.72,1.15,.84,.09,0xb78050,'in',true);
  for(const side of [-1,1]){
    k.box(u,v+side*.92,y,.44,.44,.47,0x8c644a,'in',true);
    k.box(u,v+side*1.1,y+.42,.48,.1,.56,0xa55535,'in',true);
  }
}
export function hall(k,n) {
  const y=n*H;
  deck(k,n);
  const wall=(x,z,w,d,c=cream)=>k.box(x,z,y,w,d,H-.46,c,'in',true);
  function board(u,v,side,text,w=6,reverse) {
    const [a,b]=sides[side];
    k.box(u,v,y+2.94,a?.11:w,a?w:.11,.74,ink);
    for(const j of [-1,1])k.box(u-b*j*w*.4,v+a*j*w*.4,y+3.68,.04,.04,1.08,metal);
    k.sign(u+a*.07,v+b*.07,y+3.31,side,w-.13,.67,text,ink);
    if(reverse)k.sign(u-a*.07,v-b*.07,y+3.31,({N:'S',S:'N',W:'E',E:'W'})[side],w-.13,.67,reverse,ink);
  }
  for(const l of lifts)if(l.levels.includes(n)){
    wall(l.u,l.v,3.8,3,metal);
    for(const a of [-1,1])k.box(l.u+a*.57,l.v-1.54,y,1.1,.12,2.75,0xa8a7a3);
    k.box(l.u+1.52,l.v-1.55,y+1.26,.24,.13,.4,light,'light');
    k.sign(l.u,l.v-1.56,y+3.1,'S',3.65,.53,'↕  VÝTAH    '+levelName(n),ink);
  }
  if(n===-1) {
    for(const [x,z,w,d] of [[105,5,126,.3],[42,27.5,.3,45],[80.5,50,77,.3],[168,75.5,.3,141],[119,98,.3,96],[143.5,146,49,.3]])wall(x,z,w,d,metal);
    for(let i=0;i<13;i++) {
      const z=7+i*10;
      k.box(139,z,y+3.58,49,.15,.22,whiteMetal);
      k.box(145,z,y+3.51,6,.22,.07,light,'light');
      for(let j=0;j<4;j++)k.box(161,z+j*2.5,y+.008,8,.06,.02,cream);
      wall(155,z,.55,.55,0xd4b548);
    }
    for(let i=55;i<119;i+=7) {
      wall(i,32,.6,.6,0xe5a626);
      k.box(i,20,y+3.52,.23,7,.1,light,'light');
    }
    board(132,70,'S','↑  ALZABOX    DHL    MYČKA',10,'↑  Z-BOX    VÝTAHY');
    k.box(159,132,y,1,1,2.2,0x449870,'in',true);
    k.sign(159,131.45,y+1.5,'S',1,.5,'EV');
    return;
  }
  for(const f of flights)if(f.level===n)flight(k,f);
  if(!n) {
    for(const [u,v,name,col] of [[168,139.5,'Air Bank',0x69a332],[80,20,'Fio banka',0x126b56],[140,121,'Fio banka',0x126b56]]) {
      k.box(u,v,y,1.2,.72,2.1,col,'in',true);
      k.box(u,v+.4,y+.94,.75,.13,.61,ink);
      k.sign(u,v+.41,y+1.85,'N',1.18,.38,name,col);
    }
    k.box(172,28,-1.7,.83,1.38,2.83,0x69a332,'stone',true);
    k.box(172.45,28,-.08,.14,.82,.59,ink);
    k.sign(172.45,28,.86,'E',1.36,.42,'Air Bank',0x69a332);
    wall(8,5,.22,10);wall(4,9.7,8,.22);
    board(155,19,'S','←  TESCO    ↑  KINO',6,'↑  HLAVNÍ VÝCHOD');
    board(60,22,'E','TESCO    ↑    PRIOR',6,'↑  MASARYKOVO NÁM.');
    board(126,21,'W','↑  MASARYKOVO NÁM.',7,'↑  TESCO    /    PALACKÉHO');
    for(const v of [54,81])board(146,v,'S','↑   FOOD COURT    /    KINO',7,'↑  HLAVNÍ VÝCHOD');
  } else if(n===1) {
    for(const v of [82,123])board(145,v,'S','↑  CINEMA CITY  /  KFC',8,'↑   DATART    /    PRIOR');
    board(51,26,'E','↑  DATART    SPARKYS',6,'↑  KNIHY DOBROVSKÝ');
    for(let x=156;x<=166;x+=3)for(let z=125;z<=129;z+=4)seating(k,x,z,y);
    for(let x=129;x<=141;x+=4)seating(k,x,149,y);
    for(let x=158;x<=167;x+=3)seating(k,x,142,y);
  } else {
    wall(26,27,.28,54);wall(9,54,34,.25);
    wall(60,25,.35,50);wall(71,26,22,.35);
    board(156,156,'N','↓  FOOD COURT',5,'↑  CINEMA CITY');
    board(147,131,'N','↑  PANORAMA CAFFE',6,'↑   VÝTAH   /   KINO');
    board(131,22,'E','↑  KONGRESOVÝ SÁL',6,'↑  PANORAMA CAFFE');
    for(let i=0;i<4;i++){seating(k,146+i*3,13,y);seating(k,159+i*3,141,y);}
  }
  if(n<2) {
    wall(123.3,57,9,8,0xddd4c6);
    k.sign(127.9,57,y+2.55,'E',5,.7,'WC    ♿');
  }
  for(const [u,v] of [[46,24],[68,17],[78,23.8],[101,24],[116,17],[139,18],[158,21],[149,30],
    [142,54],[149,65],[142,84],[149,96],[142,108],[149,122],[149,145]]) {
    if(n===1&&u===149&&v>=38&&v<=120||n===2&&u===149&&v>34)continue;
    wall(u,v,.54,.54,whiteMetal);
    k.box(u,v,y,.6,.6,.18,metal);
    k.box(u,v,y+4.4,.84,.84,.2,light,'light');
  }
  // Short fixtures along both edges leave the atria open all the way to the sky.
  for(let v=32;v<142;v+=4)for(const u of [142,154])
    k.box(u,v,y+4.67,.24,2.82,.065,light,'light');
  for(let u=10;u<168;u+=4)for(const v of [15.3,26.8])
    k.box(u,v,y+4.67,2.9,.26,.065,light,'light');
  for(const [u,v] of [[65,18],[111,23.6],[142.7,46],[142.7,72],[142.7,106],[159,144]]) {
    if(n===1&&u===159||n===2&&v===18)continue;
    k.box(u,v,y,.69,2.4,.44,0x965c38,'in',true);
    k.box(u,v,y+.43,.8,2.5,.09,0xcf945b);
    k.box(u,v+1.65,y,.74,.74,.72,cream,'in',true);
    for(let j=0;j<3;j++)k.box(u+.15*(j-1),v+1.65,y+.7,.35,.47,1.05-.35*Math.abs(j-1),j===1?0x4e7535:0x719f46);
  }
}
