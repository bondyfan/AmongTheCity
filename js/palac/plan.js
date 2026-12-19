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
  {u:122,v:136,levels:[-1,0,1,2]},
  {u:56,v:47,levels:[-1,0,1]},
  {u:4,v:6,levels:[0,2]},
];
// Lower end first. A through atrium has clear walkways on both sides.
export const flights = [
  [0,49,34,49,48], [0,83,19.5,98,19.5], [0,143,23,157,23],
  [0,146,126,146,140], [0,145.8,91,145.8,102,true],
  [1,151.8,148,151.8,161], [1,162.6,13,162.6,25,true]
].map(([level,u,v,x,z,stairs=false])=>{
  const du=+(x>u),dv=1-du,r=stairs?1.18:1.9,len=x-u+z-v;
  return {level,u,v,du,dv,r,len,stairs,box:[u-dv*r,v-du*r,x+dv*r,z+du*r]};
});
export function along(f,u,v) {
  return f.du ? [u-f.u, v-f.v] : [v-f.v, u-f.u];
}
export const voids = [
  [1,61,19,75,22.6], [1,105,19,121,22.6],
  [1,144,38,151,53], [1,144,59,151,80], [1,144,107,151,120],
  [2,142,36,153,119], [2,137,16,155,26], [2,135,138,148,149],
];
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
  [0,48,19,64,19],[0,62,24.8,96,24.8],[0,100,18,138,18],[0,120,24.7,140,24.7],
  [0,144,12,164,12],[0,148.2,34,148.2,79],[0,143.6,39,143.6,84],
  [0,148.2,96,148.2,124],[0,45.8,31,45.8,47],[0,128,146.8,169,146.8],
  [1,65,25.6,110,25.6],[1,141.9,41,141.9,53],[1,153,41,153,96],
  [1,153,107,153,134],[1,132,146,165,146],[2,143,163,162,163]
];
