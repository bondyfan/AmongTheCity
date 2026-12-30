import { at } from './propkit.js';
import { onMiru } from './miru.js';
import { frame } from './street-details/kit.js';

const charcoal=0x303739, steel=0x828b8c, liner=0x171b20;

// All dimensions in metres. Only the hanging basket sits forward of the
// survey point. The same envelope locates the contents and clears the foot.
const bins = {
  iron:    { draw:iron,    offset:0,    half:.263, front:.254, rim:.91, mouth:.191 },
  park:    { draw:park,    offset:0,    half:.275, front:.266, rim:.83, mouth:.201 },
  transit: { draw:transit, offset:0,    half:.274, front:.214, rim:.96, mouth:.155 },
  post:    { draw:post,    offset:.205, half:.223, front:.202, rim:.86, mouth:.147 },
};

// Some survey points fall inside the footprint of a recycling bank.
// Leave the surveyed positions intact and omit just the overlapping bin.
export function binBlocked(cell,f,x,z,h,facing,rndAt) {
  const model=bins[f._bin] ?? bins.post;
  for (const other of cell.furniture) {
    if (other.k!=='recycling') continue;
    const [a,b]=other.p[0];
    if ((a-x)**2+(b-z)**2>3.2**2) continue;
    const [px,pz]=at(x,z,h,0,model.offset);
    const yaw=facing(cell,other), c=Math.cos(yaw), s=Math.sin(yaw);
    const u=(px-a)*c-(pz-b)*s, v=(px-a)*s+(pz-b)*c;
    const radius=model===bins.transit ? Math.hypot(model.half,model.front) : model.half;
    if (onMiru(a,b)) {
      if (Math.hypot(Math.max(0,Math.abs(u)-.78),Math.max(0,Math.abs(v)-.27))<radius) return true;
      continue;
    }
    // Same deterministic count and spacing as furniture.recycling.
    const n=2+Math.floor(rndAt(a,b,0)*3);
    for (let i=0;i<n;i++)
      if ((u-(i-(n-1)/2)*1.3)**2+v*v < (.58+radius)**2) return true;
  }
  return false;
}

const directions = {};
for (const n of [10,12]) {
  directions[n]=Array.from({length:n},(_,i)=>{
    const a=(i-.5)*2*Math.PI/n;
    return [Math.sin(a),Math.cos(a)];
  });
}

// Walk the cross-section from the foot over the lip and down into the
// liner. A descending edge automatically faces the inside of the basket.
function turn({P,sink,col},n,profile) {
  const dirs=directions[n];
  let prev;
  for (const [y,r,paint] of profile) {
    const row=r ? dirs.map(([u,v])=>P(u*r,y,v*r)) : [P(0,y,0)];
    if (!prev) {prev=row;continue;}
    const rgb=col(paint);
    for (let i=0;i<n;i++) {
      const j=(i+1)%n;
      if (prev.length===1) sink.tri(...prev[0],...row[j],...row[i],...rgb);
      else if (!r) sink.tri(...prev[i],...prev[j],...row[0],...rgb);
      else sink.quad(...prev[i],...prev[j],...row[j],...row[i],...rgb);
    }
    prev=row;
  }
}

// A raised central face and two narrow returns, open against the metal core.
// Cast flutes splay out from the foot. The timber staves stay parallel.
function stave({face},angle,bottom,top,r,R,w,paint,edge) {
  const c=Math.cos(angle), s=Math.sin(angle);
  const at=(u,y,v)=>[u*c+v*s,y,v*c-u*s];
  const a=at(-w,bottom,r), b=at(w,bottom,r), d=at(-w,top,R), e=at(w,top,R);
  face(a,b,e,d,paint);
  face(at(-w,bottom,r-.03),a,d,at(-w,top,R-.03),edge);
  face(b,at(w,bottom,r-.03),at(w,top,R-.03),e,edge);
}

function iron(k,{rim,mouth,half}) {
  const cast=0x354141, bead=0xad905c;
  turn(k,12,[[-.055,.245],[.06,.245,cast],[.115,.177,0x414d49],[.164,.188,bead],
    [.735,.23,0x243030],[.79,.253,cast],[.811,.254,bead],[.877,half,cast],
    [rim,.251,0x59645f],[rim,mouth,cast],[.715,.178,liner],[.70,0,0x0d1114]]);
  for (let i=0;i<12;i++)
    stave(k,i*Math.PI/6,.14,.77,.186,.235,.026,0x52615d,0x2d3d3c);
}

function park(k,{rim,mouth,half},rnd) {
  const boards=[0xb47944,0xa26535,0x945a33,0xbd8750,0x995d37];
  for (const side of [-1,1]) k.block(side*.149,-.06,0,.065,.201,.234,charcoal);
  turn(k,12,[[.114,0],[.114,half,charcoal],[.175,half,charcoal],[.175,.242,steel],[.752,.242,0x262625],
    [.752,half,0x1f292c],[.806,half,charcoal],[rim,.258,steel],
    [rim,mouth,0x424e50],[.647,.189,liner],[.64,0,0x101214]]);
  for (let i=0;i<12;i++) {
    const oak=boards[Math.floor(rnd(210+i)*boards.length)];
    stave(k,i*Math.PI/6,.16,.755,.255,.255,.059,oak,0x663f29);
  }
}

// Small enamel pictogram on the front, made from the same untextured faces.
function badge({face},y,v,ink) {
  const panel=(a,b,c,d,paint=ink)=>{
    const p=([u,h])=>[u,y+h,v];
    face(p(a),p(b),p(c),p(d),paint);
  };
  panel([-.043,.039],[-.029,.026],[-.016,.041],[-.031,.055]);
  panel([-.044,-.009],[-.021,-.009],[-.012,.024],[-.036,.022]);
  panel([-.027,.011],[.025,.004],[.021,.014],[-.021,.022]);
  panel([-.056,-.056],[-.043,-.056],[-.025,-.006],[-.04,-.006]);
  panel([-.023,-.056],[-.011,-.056],[-.021,-.006],[-.034,-.006]);
  panel([.013,-.055],[.045,-.055],[.055,-.02],[.004,-.02]);
  panel([.023,-.009],[.03,-.014],[.037,-.006],[.03,-.001]);
}

function transit(k,{rim,half,front}) {
  const {block,face}=k;
  block(0,-.055,0,.48,.16,.385,charcoal);
  block(0,.1,0,.504,.804,.348,liner);
  for (const side of [-1,1]) {
    block(side*.251,.086,0,.039,.821,.402,0x39464d);
    // Punch the slots through the silver sheet. The dark insert behind
    // them remains visible from both sides and at oblique angles.
    const v=side*.19;
    const sheet=(l,r,b,t)=>face([l*side,b,v],[r*side,b,v],[r*side,t,v],[l*side,t,v],0x909a9d);
    let bottom=.102;
    for (const y of [.205,.256,.307,.612,.663,.714]) {
      sheet(-.234,.234,bottom,y);
      let left=-.234;
      for (let i=-2;i<=2;i++) {
        sheet(left,i*.079-.026,y,y+.023);
        left=i*.079+.026;
      }
      sheet(left,.234,y,y+.023);
      bottom=y+.023;
    }
    sheet(-.234,.234,bottom,.89);
    block(0,.888,side*(front-.024),half*2,rim-.888,.048,0xc0c6c5);
    block(side*.233,.888,0,.082,rim-.888,.332,0xc0c6c5);
  }
  block(0,.807,0,.528,.043,.402,0x236071);
  block(0,.382,.195,.152,.162,.015,0x214751);
  badge(k,.466,.207,0xf5f2de);
}

function post(k,{rim,offset,half,mouth}) {
  const enamel=0x346353, trim=0x203c37;
  k.ring(0,-.082,-offset,1.215,.033,.033,7,steel,1);
  k.ring(0,-.04,-offset,.109,.082,.068,8,charcoal,1);
  k.block(0,.33,-.177,.095,.479,.074,trim);
  turn(k,10,[[.284,0],[.284,.155,trim],[.34,.174,trim],[.792,.201,enamel],
    [.823,.212,0x548571],[rim,.212,trim],[rim,mouth,0x46685b],
    [.715,.139,liner],[.70,0,0x101514]]);
  k.block(0,.5,.18,.137,.144,.024,trim);
  badge(k,.573,.197,0xe3e5cf);
  // Shallow bell hood with a rolled edge, open at the front for the cup.
  k.ring(0,1.068,0,.034,half,half,10,trim,2);
  k.ring(0,1.102,0,.063,half,.121,10,enamel,1);
  k.ring(0,1.165,0,.015,.096,.096,10,steel,1);
}

export function bin(sink,x,y,z,h,col,deco,rnd,plaza,f) {
  const model=bins[f?._bin] ?? bins.post;
  const [a,b]=at(x,z,h,0,model.offset);
  const kit=frame(sink,col,a,y,b,h);
  model.draw({...kit,sink,col},model,rnd);
  return model;
}
