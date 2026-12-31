// The open field between the D2 and the road north of the site, south of Brno.
// All drawings, timing gates, contact patches and walls use the same local metres.
export const SITE = { x:65080, z:104320 };
export const FINISH = { x:-150, z:-242 };
export const START = { x:SITE.x+FINISH.x-28, z:SITE.z+FINISH.z, heading:-Math.PI/2 };
export const WIDTH = 7.8;
export const GATE = -370;
export const LIMIT = { x:487, z:319 };
export const atSite = (x,z,r=0) => Math.abs(x-SITE.x)<LIMIT.x+r && Math.abs(z-SITE.z)<LIMIT.z+r;
export const inBounds = (x,z) => atSite(x,z,2);
// Surveyed junction with the seven-metre-wide through road north of the gate.
export const junction = x => -429.885 - (x-GATE)*10.6/26;
export const exitLane = (x,z) => z < -244 && Math.abs(x-GATE)<7 && z>=junction(x);
// Keep the road, run-off and buildings clear. Infield trees still belong
// to the same chunks as the trees on the other side of the through road.
let footprint;
const near={};
export function clearForCircuit(x,z,pad=4) {
  const a=x-SITE.x,b=z-SITE.z;
  if(Math.abs(a-GATE)<7+pad && b< -232 && b>junction(a)-pad)return true;
  if(!atSite(x,z,pad))return false;
  if(a>-292-pad && a<126+pad && b> -235-pad && b< -193+pad ||
    Math.abs(a+117)<71+pad && Math.abs(b+276)<11+pad ||
    Math.abs(a+39)<42.5+pad && Math.abs(b-288)<11+pad)return true;
  (footprint??=makeCourse()).project(a,b,near);
  const curb=Math.abs(near.turn)>.003;
  const edge=curb ? near.turn*near.side<0 ? 12 : 3 : 1;
  return near.distance<=WIDTH+edge+pad;
}
export function approachExit(x,z) {
  return Math.abs(x-SITE.x)>LIMIT.x-24 || Math.abs(z-SITE.z)>LIMIT.z-24 ||
    z-SITE.z< -255 && Math.abs(x-SITE.x-GATE)<12;
}
const sq = n => n*n;
const clamp = t => Math.max(0,Math.min(1,t));
function ease(t) { t=clamp(t); return t*t*(3-2*t); }

// Earthworks shared by the survey reader and the chunk workers. Blend
// back to the untouched field before the motorway and the northern road.
export function grade(x,z,ground=187) {
  const pit=ease((z+194)/180), rise=ease((x-10)/460);
  const y=187.2+rise*8.6+pit*(2.5*Math.sin(.014*x+.007*z)-1.6)+
    2.3*ease((-x-220)/155)-.8*ease((z-60)/170);
  const fade=Math.max(ease((Math.abs(x)-463)/54),ease((Math.abs(z)-296)/60),
    ease((-z-253)/145)*ease((38-Math.abs(x-GATE))/27));
  return y+fade*(ground-y);
}

// Cubic control points chosen for tangent continuity. A long first braking zone,
// climbing right, downhill double apex, switchback and fast west sweeper.
const curves = [
  [-150,-242, 0,-242, 100,-242, 232,-242],
  [232,-242, 375,-242, 461,-197, 428,-90],
  [428,-90, 406,-19, 318,-11, 347,63],
  [347,63, 371,124, 452,119, 433,195],
  [433,195, 407,299, 302,254, 253,189],
  [253,189, 213,136, 244,43, 213,3],
  [213,3, 174,-48, 109,-25, 117,44],
  [117,44, 131,165, 92,256, -21,256],
  [-21,256, -151,256, -123,158, -232,179],
  [-232,179, -310,194, -355,271, -415,211],
  [-415,211, -503,123, -364,35, -234,43],
  [-234,43, -153,48, -96,74, -58,18],
  [-58,18, -12,-50, -67,-122, -172,-117],
  [-172,-117, -249,-113, -298,-67, -371,-96],
  [-371,-96, -461,-132, -437,-242, -320,-242],
  [-320,-242, -252,-242, -202,-242, -150,-242],
];
const cubic = (a,b,c,d,t,u) => u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d;
const key = (x,z) => Math.floor(x/32)+Math.floor(z/32)*128;

export function makeCourse() {
  const nodes=[], bins=new Map();
  let length=0, prev;
  for (const [a,b,c,d,e,f,g,h] of curves) {
    const count=Math.ceil((Math.hypot(c-a,d-b)+Math.hypot(e-c,f-d)+Math.hypot(g-e,h-f))/4);
    for(let i=0;i<=count;i++) {
      if(i===0 && prev) continue;
      const t=i/count,u=1-t;
      const x=cubic(a,c,e,g,t,u), z=cubic(b,d,f,h,t,u);
      const dx=u*u*(c-a)+2*t*u*(e-c)+t*t*(g-e), dz=u*u*(d-b)+2*t*u*(f-d)+t*t*(h-f);
      if(prev) {
        prev.dx=x-prev.x; prev.dz=z-prev.z;
        prev.len=Math.hypot(prev.dx,prev.dz);
        length+=prev.len;
        for(let xx=Math.floor((prev.x-24)/32);xx<=Math.floor((prev.x+24)/32);xx++) {
          for(let zz=Math.floor((prev.z-24)/32);zz<=Math.floor((prev.z+24)/32);zz++) {
            const k=xx+zz*128;
            if(!bins.has(k)) bins.set(k,[]);
            bins.get(k).push(prev);
          }
        }
      }
      const m=Math.hypot(dx,dz);
      const nx=-dz/m,nz=dx/m;
      if(prev) prev.turn=(prev.nx*nz-prev.nz*nx)/prev.len;
      nodes.push(prev={x,z,nx,nz,s:length});
    }
  }
  function point(s,offset=0,out={}) {
    s=(s%length+length)%length;
    let a=0,b=nodes.length-1;
    while(b-a>1) {
      const m=(a+b)>>1;
      if(nodes[m].s<=s) a=m;
      else b=m;
    }
    const p=nodes[a],q=nodes[b],t=(s-p.s)/p.len;
    const nx=p.nx+t*(q.nx-p.nx),nz=p.nz+t*(q.nz-p.nz);
    out.x=p.x+t*p.dx+nx*offset;
    out.z=p.z+t*p.dz+nz*offset;
    out.nx=nx; out.nz=nz; out.s=s;
    return out;
  }
  function project(x,z,out={}) {
    let best=Infinity;
    const bin=bins.get(key(x,z));
    if(bin) for(const n of bin) {
      const a=x-n.x,b=z-n.z;
      const t=clamp((a*n.dx+b*n.dz)/sq(n.len));
      const d=sq(a-t*n.dx)+sq(b-t*n.dz);
      if(d>=best)continue;
      best=d;
      out.s=n.s+t*n.len;
      out.side=(a*n.nx+b*n.nz)<0?-1:1;
      out.turn=n.turn;
    }
    out.distance=Math.sqrt(best);
    return out;
  }
  // Distance along the lap at the apex, direction (+1 is right), advisory km/h.
  const bends=[
    [599,'Stoupání',1,100], [828,'Esíčka',-1,80], [1010,'Hřeben',1,75],
    [1293,'Sjezd',1,105], [1518,'Vlásenka',-1,70], [1817,'Tribuna',1,105],
    [2086,'Šikana',-1,90], [2320,'Dálniční',1,80], [2840,'Vnitřní',-1,85],
    [3380,'Cílová',1,85],
  ].map(([s,name,side,speed])=>({s,name,side,speed}));
  return {nodes,bends,length,point,project};
}

export const duration = t => t==null ? '–:––,––' :
  Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0')+','+String(Math.floor(t*100)%100).padStart(2,'0');

// Use signed distance along the racing line, not proximity to the finish.
// No credit for cuts, teleporting between adjacent legs, or crossing in reverse.
export class LapClock {
  constructor(course) {
    this.course=course;
    this.sample={};
    this.best=null;
    this.last=null;
    this.reset();
  }
  reset() {
    this.lap=0;
    this.valid=false;
    this.previous=null;
    this.elapsed=this.progress=this.back=0;
    this.splits=[];
    this.message='';
    this.hold=0;
  }
  step(dt,x,z) {
    const {length}=this.course;
    const p=this.course.project(x,z,this.sample);
    this.hold=Math.max(0,this.hold-dt);
    if(this.lap) this.elapsed+=dt;
    const s=p.s;
    if(p.distance>WIDTH+1.6) {
      this.valid=false;
      this.previous=null;
      return;
    }
    if(this.previous!=null) {
      let ds=s-this.previous;
      if(ds>length*.5)ds-=length;
      if(ds< -length*.5)ds+=length;
      if(Math.abs(ds)>12) this.valid=false;
      this.back=Math.max(0,this.back-ds);
      this.progress+=ds;
      if(this.valid && this.splits.length<2 && s>=(this.splits.length+1)*length/3 && ds>0 &&
          this.previous<(this.splits.length+1)*length/3) {
        this.splits.push(this.elapsed);
        this.message='S'+this.splits.length+' · '+duration(this.elapsed);
        this.hold=3;
      }
      if(ds>0 && ds<=12 && s<this.previous && this.back<4) {
        const over=dt*s/ds;
        if(this.valid && this.progress>=length-1 && this.splits.length===2) {
          this.last=this.elapsed-over;
          const record=this.best==null || this.last<this.best;
          if(record)this.best=this.last;
          this.message=(record?'Rekord · ':'Kolo · ')+duration(this.last);
          this.hold=5;
        }
        this.lap++;
        this.valid=true;
        this.splits=[];
        this.progress=s;
        this.elapsed=over;
      }
    } else this.back=0;
    this.previous=s;
  }
}
