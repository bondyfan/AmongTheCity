import { draw, mix32 } from '../carlook.js';

// One count per administrative municipality, including small towns with no census.
export function dealerCount(population) {
  return Number.isFinite(population) && population >= 20000 ? 2 : 1;
}

const cell = x => Math.floor(x/1024);
const key = (i,j) => i*4096+j;
const margin = 200; // survey stops after 175 m plus one step

// Endpoints belong to turns, not legs. Adjacent legs share the exact same
// turning point even after a late join, a tile eviction or a missed frame.
function turn(seed, n, length) {
  const inset = draw(seed,n)*.22;
  return length * (n & 1 ? 1-inset : inset);
}
function prepare(route) {
  const points=route.points, along=[0];
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i], [a,b]=points[i-1];
    along.push(along[i-1]+Math.hypot(x-a,z-b));
  }
  route.along=along;
  route.length=along.at(-1);
  route.period=route.length/(1.32+.28*draw(route.seed,11))+4;
}
export function pose(route, time, out={}) {
  if(!route.along) prepare(route);
  const {seed,points,along,length,period}=route;
  time=(route.pausedAt??time)-(route.pauseTotal??0);
  const phase=time/period+draw(seed,73)*64;
  const leg=Math.floor(phase), t=(phase-leg)*period;
  const start=turn(seed,leg,length), end=turn(seed,leg+1,length);
  const duration=period-1-3*draw(seed^0x7d8f,leg), ramp=.8;
  const speed=(end-start)/(duration-ramp);
  const u=Math.min(duration,t), left=duration-u;
  const elapsed=u<ramp ? u*u/(2*ramp)
    : left<ramp ? duration-ramp-left*left/(2*ramp) : u-ramp*.5;
  const s=start+elapsed*speed;
  let i=1;
  while(i<points.length-1 && along[i]<s) i++;
  const [x,z]=points[i-1], dx=points[i][0]-x, dz=points[i][1]-z;
  const f=(s-along[i-1])/(along[i]-along[i-1] || 1);
  out.x=x+dx*f; out.z=z+dz*f;
  out.heading=Math.atan2(-dx*Math.sign(speed),-dz*Math.sign(speed));
  out.speed=route.pausedAt!=null ? 0 : Math.abs(speed)*Math.min(1,u/ramp,left/ramp);
  out.stride=s*1.6*Math.sign(speed);
  out.kind='prism';
  return out;
}

export class RouteIndex {
  constructor(rows) {
    this.cells=new Map();
    for(const [code,name,population,paths] of rows) {
      // Older packs contain spare surveyed walks. Keep the highest ranked
      // ones with their original IDs for bodies, live map pins and peers.
      const count = Math.min(paths.length,dealerCount(population));
      for (let i=0; i<count; i++) {
        const points=paths[i], [x,z]=points[0], k=key(cell(x),cell(z));
        if(!this.cells.has(k)) this.cells.set(k,[]);
        this.cells.get(k).push({id:code+'-'+i, name, x,z, points, seed:mix32(code*256+i)});
      }
    }
  }
  visit(x,z,w,h,fn) {
    const l=x-w-margin,r=x+w+margin,t=z-h-margin,b=z+h+margin;
    for(let i=cell(l);i<=cell(r);i++) for(let j=cell(t);j<=cell(b);j++) {
      const group=this.cells.get(key(i,j));
      if(group) for(const route of group)
        if(route.x>=l && route.x<=r && route.z>=t && route.z<=b) fn(route);
    }
  }
}
