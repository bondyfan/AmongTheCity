// The three adjoining features in 0_-1, including the connector tagged as a kiosk.
// Don't capture a second MINIT or a similarly named mall elsewhere.
export function palacPart(f) {
  const x = f.o?.[0]?.[0], z = f.o?.[0]?.[1];
  if (!(x > 750 && x < 970 && z < -480 && z > -725)) return false;
  if (f.n === 'Palác Pardubice' || f.n === 'Obchodní dům Prior') return true;
  // The kiosk label isn't required on the in-game connector. Match both
  // ends of the narrow infill even when the ring starts on another corner.
  return x > 820 && x < 850 && z > -550 && z < -490 &&
    f.o.some(([u,v])=>Math.hypot(u-832,v+543.8)<1) &&
    f.o.some(([u,v])=>Math.hypot(u-846.1,v+498)<1);
}

export const C = 5 / Math.sqrt(26), S = C / 5;
export const BASE = 221.56, H = 5.2;
export const worldAt = (u,v) => ({x:788.6+C*u-S*v, z:-484.3-S*u-C*v});
export const local = (x,z) => ({u:C*(x-788.6)-S*(z+484.3),v:-S*(x-788.6)-C*(z+484.3)});
export const ring = [[0,0],[45,0],[45,2],[59,2],[59,0],[171,0],[171,119],[177,119],
  [177,138],[178,138],[178,196],[126,196],[126,147],[118,147],[118,51],[59,51],
  [59,54],[27,54],[27,63],[-9,63],[-9,9],[0,9]];
export const inside = (u,v) =>
  (u>=0 && u<=171 && v>=0 && v<=51 && !(u>45 && u<59 && v<2)) ||
  (u>=-9 && u<=27 && v>=9 && v<=63) || (u>=27 && u<=59 && v>=50 && v<=54) ||
  (u>=118 && u<=171 && v>=51 && v<=147) || (u>=171 && u<=177 && v>=119 && v<=147) ||
  (u>=126 && u<=178 && v>=138 && v<=196);

// Mapped indoor walkways run through several current partitions. The mall
// has its own visitor paths at floor height. Retain the outdoor sidewalks.
export function indoorWalk(x,z) {
  if(x<758||x>966||z< -720||z> -475)return false;
  const {u,v}=local(x,z);
  return inside(u,v);
}

export const sides = {N:[0,1], E:[1,0], W:[-1,0], S:[0,-1]};
export const gates = [
  {u:171,v:10.4,side:'E',width:6,name:'Masarykovo náměstí'},
  {u:49,v:2,side:'S',width:5,name:'Palackého'},
  {u:56,v:54,side:'N',width:4.5,name:'K Polabinám'},
  {u:178,v:142.6,side:'E',width:5,name:'INTERSPORT'},
  {u:118,v:143.4,side:'W',width:5,name:'Park'},
  {u:4,v:0,side:'S',width:3,name:'Element Gyms'},
];
export const lifts = [
  {u:165,v:29,levels:[-1,0,1,2]},
  {u:121,v:136.1,levels:[-1,0,1]},
  {u:59.9,v:48.6,levels:[-1,0,1]},
  {u:139.9,v:167.8,levels:[1,2]},
  {u:4,v:6,levels:[0,2]},
];
// The circular cut has a flat chord at the upper comb of 154/246.
export const rotunda={u:150.2,v:23.3,r:8.15};
const chord=Math.sqrt(rotunda.r**2-1.7**2)/Math.sqrt(5);
// Lower end first. IDs on the two levels in the centre's public plan.
export const flights = [
  [144,244,0,49.9,33.7,49.9,48.6,1.7],
  [147,245,0,97.6,19,82.2,19,1.65],
  [154,246,0,rotunda.u+2*chord,rotunda.v-chord,rotunda.u-2*chord,rotunda.v+chord,1.7],
  [166,247,0,146.4,124.6,146.4,141.4,1.75],
  [259,278,1,151.1,146.9,151.1,157.2,1.8],
  [378,379,0,167.75,22,167.75,30.9,.85,true],
  [379,383,1,169.6,30.9,169.6,22,.85,true],
].map(([id,upper,level,u,v,x,z,r,stairs=false])=>{
  const len=Math.hypot(x-u,z-v),du=(x-u)/len,dv=(z-v)/len;
  const a=Math.abs(dv)*r,b=Math.abs(du)*r;
  const box=[Math.min(u,x)-a,Math.min(v,z)-b,Math.max(u,x)+a,Math.max(v,z)+b];
  return {id,upper,level,u,v,du,dv,r,len,stairs,box};
});
// q is positive on the right, looking uphill, including on the diagonal.
export function onFlight(f,t,q=0) {
  return [f.u+f.du*t+f.dv*q,f.v+f.dv*t-f.du*q];
}
export function along(f,u,v) {
  return [(u-f.u)*f.du+(v-f.v)*f.dv,(u-f.u)*f.dv-(v-f.v)*f.du];
}
export function rise(f,t) {
  const flat=f.stairs?0:Math.min(1.35,(f.len-9)/2);
  return H*Math.max(0,Math.min(1,(t-flat)/(f.len-2*flat)));
}
// First-floor bridges interrupt the long openings at the cross aisles.
// Second floor: the barrel lights run over the gallery, not over Prior.
export const voids = [
  [1,41.4,24,55.8,30.1], [1,61,18.1,78,24.3], [1,103,18.1,134.5,24.3],
  [1,144,35,151.1,53], [1,144,57,151.1,81], [1,144,85,151.1,101],
  [1,144,105,151.1,116], [1,139,121,142.8,139.5],
  [2,41,23,57,50], [2,59,15.2,134,25.9], [2,141,34.8,154,117],
  [2,137,120,168,143.5],
  // Starbucks projects further east than the floors above. Upper Prior
  // steps back at the service corner of Element, behind its end wall.
  [1,171,119,177,129],[2,171,119,177,129],[2,22,57,27,63],
];
// The rail continues past the moving stairs on both sides of the Prior
// bridge and on the north side of the bookshop opening.
const wells={
  144:[41.4,33,55.8,48.6],
  147:[82.2,17.35,98,24.3],
  166:[144.65,122,150.5,141.4],
};
export const openings=voids.map(([level,...box])=>({level,box})).concat(
  flights.filter(f=>f.id!==154).map(f=>({level:f.level+1,box:wells[f.id]??f.box,flight:f})));
export const diagonal=flights.find(f=>f.id===154);
export function openAt(level,u,v) {
  if(level>0 && (u-rotunda.u)**2+(v-rotunda.v)**2<rotunda.r**2 &&
    (level!==1 || along(diagonal,u,v)[0]<diagonal.len))return true;
  return openings.some(o=>o.level===level&&u>=o.box[0]&&u<=o.box[2]&&v>=o.box[1]&&v<=o.box[3]);
}
export const levelName = n=>['−1 · Garáže','Přízemí','1. patro','2. patro'][n+1];

export function front(t) {
  const [a,b]=sides[t.side];
  return {a,b,u:t.u+(1+a)*t.w/2,v:t.v+(1+b)*t.d/2,width:a?t.d:t.w,depth:a?t.w:t.d};
}
export function approach(t, distance=1.2) {
  const {a,b,u,v}=front(t);
  return [u+a*distance,v+b*distance];
}
export const island = t=>['locker','stand','kiosk','play'].includes(t.kind);
export const dining = t=>['market','cafe','food','kiosk','sushi','bakery'].includes(t.kind) || t.id===95;

// Floor, start, end. These paths are checked against the actual furniture.
export const walks=[
  [0,48,19,64,19],[0,62,23.7,96,23.7],[0,100,18.7,137,18.7],[0,120,24,137,24],
  [0,145,12,164,12],[0,148.1,34,148.1,79],[0,142.7,39,142.7,84],
  [0,148.1,96,148.1,120],[0,46.4,31,46.4,47],[0,128,146,169,146],
  [1,65,26,110,26],[1,142,41,142,99],[1,153,41,153,96],
  [1,153,107,153,134],[1,132,145.6,165,145.6],[2,143,163,162,163]
];
