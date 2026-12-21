import { H,flights,openings,openAt,lifts,levelName,sides } from './plan.js';
import { flight } from './vertical.js';
import { square,drum,railings,roofLights,skylight,returns,lounge } from './atria.js';
import { parking } from './garage-plan.js';
import { fitGarage } from './garage.js';
import { fittings } from './fittings.js';

const cream=0xf5efe4, metal=0x5c656b, light=0xfff7dc, ink=0x253345;
const slabs=[[0,0,45,9],[45,2,59,9],[59,0,171,9],[-9,9,171,51],[-9,51,59,54],
  [-9,54,27,63],[118,51,171,147],[171,119,177,138],[171,138,178,147],[126,147,178,196]];


function cut(rect,[a,b,c,d]) {
  const [u,v,x,z]=rect;
  if(a>=x||c<=u||b>=z||d<=v)return [rect];
  const l=Math.max(a,u),r=Math.min(x,c);
  return [[u,v,l,z],[r,v,x,z],[l,v,r,b],[l,d,r,z]].filter(([i,j,k,m])=>i<k&&j<m);
}

export function deck(k,level) {
  const y=H*level,roof=level===3;
  let pieces=level===-1?parking:slabs;
  const cuts=openings.filter(o=>o.level===level);
  const holes=roof?[...roofLights]:cuts.map(o=>o.box);
  if(level>0)holes.push(square);
  for(const h of holes)pieces=pieces.flatMap(r=>cut(r,h));
  for(const [u,v,x,z] of pieces) {
    const w=x-u,d=z-v,a=u+w/2,b=v+d/2;
    if(level>0)k.lighting?.fixtures.ceiling(level-1,u,v,x,z);
    k.box(a,b,y-.46,w,d,.46,roof?0xb7b9b5:level<0?0x888781:cream,roof?'stone':level<0?'in':'tile','slab');
    if(level>0)k.quad([u,v,y-.465],[x,v,y-.465],[x,z,y-.465],[u,z,y-.465],0xf3efe7);
    if(roof||level<0)continue;
    // Inlaid stone runners and the shadows along the shopfronts.
    const vertical=v>=51&&u>=118;
    for(let i=0;i<Math.floor((vertical?d:w)/2);i++) {
      const t=2*i+1;
      k.box(vertical?a:u+t,vertical?v+t:b,y,vertical?w:.025,vertical?.025:d,.008,0xcac1b6,'tile');
    }
    const bands=vertical?[141,143,148,150]:[16,18,23,25];
    for(const n of bands) {
      if(n<=(vertical?u:v)+.25||n>=(vertical?x:z)-.25)continue;
      k.box(vertical?n:a,vertical?b:n,y+.009,vertical?.48:w,vertical?d:.48,.007,n%2?0xa78a73:0xc9ac91,'tile');
    }
  }
  if(level>0)drum(k,level);
  if(roof)for(const opening of roofLights)skylight(k,opening);
  for(const opening of cuts)railings(k,opening);
}
const whiteMetal=0xf5f7f8;

function seating(k,u,v,y) {
  const part=fittings(k,'dining'+Math.round(y/H)+'.'+u+'.'+v);
  part('table',()=>{
    k.box(u,v,y,.16,.16,.72,metal,'in',true);
    k.box(u,v,y+.72,1.15,.84,.09,0xb78050,'in',true);
  });
  for(const side of [-1,1])part('chair'+side,()=>{
    k.box(u,v+side*.92,y,.44,.44,.47,0x8c644a,'in',true);
    k.box(u,v+side*1.1,y+.42,.48,.1,.56,0xa55535,'in',true);
  });
}
export function hall(k,n) {
  const y=n*H;
  const part=fittings(k,'hall'+n);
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
    fitGarage(k);
    for(const f of flights)if(f.level===n)flight(k,f);
    return;
  }
  for(const f of flights)if(f.level===n)flight(k,f);
  returns(k,n);
  if(!n) {
    for(const [u,v,name,col] of [[168,139.5,'Air Bank',0x69a332],[79.6,21,'Fio banka',0x126b56],[140,121,'Fio banka',0x126b56]]) {
      part('atm'+u,()=>{
        k.box(u,v,y,1.2,.72,2.1,col,'in',true);
        k.box(u,v+.4,y+.94,.75,.13,.61,ink);
        k.sign(u,v+.41,y+1.85,'N',1.18,.38,name,col);
      });
    }
    k.box(172,28,-1.7,.83,1.38,2.83,0x69a332,'stone',true);
    k.box(172.45,28,-.08,.14,.82,.59,ink);
    k.sign(172.45,28,.86,'E',1.36,.42,'Air Bank',0x69a332);
    wall(8,5,.22,10);wall(4,9.7,8,.22);
    board(165,13,'E','↑  TESCO    ↗  KINO',5,'↑  HLAVNÍ VÝCHOD');
    board(60,22,'E','TESCO    ↑    PRIOR',6,'↑  MASARYKOVO NÁM.');
    board(126,21,'W','↑  MASARYKOVO NÁM.',7,'↑  TESCO    /    PALACKÉHO');
    for(const v of [55,83])board(146,v,'S','↑   FOOD COURT    /    KINO',7,'↑  HLAVNÍ VÝCHOD');
  } else if(n===1) {
    for(const v of [83,118])board(147,v,'S','↑  CINEMA CITY  /  KFC',8,'↑   DATART    /    PRIOR');
    board(58,21,'E','↑  DATART    SPARKYS',6,'↑  KNIHY DOBROVSKÝ');
    board(151,145.5,'S','↑  CINEMA CITY     →  KFC',5.7,'↑  OBCHODY');
    wall(161,110.95,13,.24);
    wall(154.5,162, .24,9);
    k.sign(154.35,162,y+2.7,'W',4,.75,'WC    ♿');
    for(let x=156;x<=166;x+=3)for(let z=125;z<=129;z+=4)seating(k,x,z,y);
    for(let x=129;x<=141;x+=4)seating(k,x,149,y);
    for(let x=158;x<=167;x+=3)seating(k,x,142,y);
  } else {
    // Independent gym lobby and closed upper back-of-house above Prior.
    wall(22,27,.28,54);wall(24.5,54,5,.25);
    wall(58,27,.35,54);wall(86,38.5,.35,24);
    wall(134,78, .35,82);wall(126,78,16,82);
    wall(166,76,10,78);
    board(151,161,'N','↑  FOOD COURT',5,'↑  CINEMA CITY');
    board(157.5,114,'N','↑  PANORAMA CAFFE',6,'↑   VÝTAH   /   KINO');
    board(137,22,'E','↑  KONGRESOVÝ SÁL',6,'↑  PANORAMA CAFFE');
    lounge(k);
    for(let i=0;i<4;i++){
      seating(k,158+i*3,9,y);
      for(const x of [170,174])seating(k,x,132+i*4,y);
    }
    for(const x of [136,139,142,145,148,151,154,157,160,163]){
      k.box(x,169.7,y+4.6,2.95,.24,.1,0xf33b2c,'lamp');
    }
  }
  if(n<2) {
    wall(123.3,57,9,8,0xddd4c6);
    k.sign(127.9,57,y+2.55,'E',5,.7,'WC    ♿');
  }
  for(const [u,v] of [[41,32],[56.3,32],[140.8,20],[159.6,24],[141.7,30],[153.2,32.5],
    [158,122],[165,122],[158,144],[165,144]]) {
    if(openAt(n,u,v)||openAt(n+1,u,v)||(!n&&u>156&&v>100))continue;
    k.solids.add(u,v,y,.52,.52,H-.46);
    for(let i=0;i<12;i++){
      const p=(j,h)=>[u+.3*Math.cos(j*Math.PI/6),v+.3*Math.sin(j*Math.PI/6),y+h];
      k.quad(p(i,0),p(i+1,0),p(i+1,H-.46),p(i,H-.46),whiteMetal,'pillar',1,[i]);
    }
  }
  // Short fixtures along both edges leave the atria open all the way to the sky.
  for(let v=36;v<116;v+=4)for(const u of [142,154])
    if(!openAt(n+1,u,v)&&!openAt(n,u,v))k.box(u,v,y+4.67,.24,2.82,.065,light,'lamp');
  for(let u=10;u<134;u+=4)for(const v of [15.3,26.8])
    if(!openAt(n+1,u,v)&&!openAt(n,u,v))k.box(u,v,y+4.67,2.9,.26,.065,light,'lamp');
  const benches=[[[53,35],[138,125],[159,142]],[[79,20],[100,20],[143.1,46],[143.1,72],[143.1,106]],[[136,60],[156,82]]];
  for(const [u,v] of benches[n]) {
    part('bench'+u+'.'+v,()=>{
      k.box(u,v,y,.69,2.4,.44,0x965c38,'in',true);
      k.box(u,v,y+.43,.8,2.5,.09,0xcf945b);
    });
    part('planter'+u+'.'+v,()=>{
      k.box(u,v+1.65,y,.74,.74,.72,cream,'in',true);
      for(let j=0;j<3;j++)k.box(u+.15*(j-1),v+1.65,y+.7,.35,.47,1.05-.35*Math.abs(j-1),j===1?0x4e7535:0x719f46);
    });
  }
}
