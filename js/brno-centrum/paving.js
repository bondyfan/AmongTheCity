// Cut granite. Rows run diagonally to the map grid. Split the apron
// on the two outer panel edges, leaving the live rail geometry exposed.
// Each station gives z, western wall, centre of the paired tracks, east wall.
import { K } from '../landmarkskit.js';
import { X, Z, floor, frame, rod, block, round, iron, gold } from './detail.js';

const stations=[
  [12,5,46.6,55],[19,-3.6,48.5,91.9],[25,-11,50.2,101.2],
  [33,-22,52.4,101],[42,-17.5,54.8,100.8],[52,-8,57.4,99.5],
  [71,9.3,63.5,98.8],[88.3,27.1,69.1,99.7],[96,36.7,71.8,99.8],
  [106,48.2,75.2,99.8],[126,63.3,82.25,99.9],[142,74.1,89.4,102.4],
  [153.5,81.9,95,104.7],[174,97.3,107.2,114.7],
];
const mix=(a,b,t)=>a+(b-a)*t;
function slabs(k,ctx) {
  const corner=(x,z)=>{
    const y=k.rel(X+x,Z+z);
    return {p:[X+x,y+floor,Z+z],uv:[.5+(.947*(x-60)-.32*(z-88))/229,.5+(.32*(x-60)+.947*(z-88))/265]};
  };
  const railGap=i=>{
    const [z0,,x0]=stations[Math.max(0,i-1)], [z1,,x1]=stations[Math.min(stations.length-1,i+1)];
    return 3.48*Math.hypot(1,(x1-x0)/(z1-z0));
  };
  function face(a,b,c) { k.tri(a.p,b.p,c.p,0,1,0,a.uv,b.uv,c.uv); }
  for(let i=1;i<stations.length;i++) {
    const [z0,w0,c0,e0]=stations[i-1],[z1,w1,c1,e1]=stations[i];
    const dz=Math.ceil((z1-z0)/2.3);
    const g0=railGap(i-1), g1=railGap(i);
    for(const [a,b,c,d,side] of [[w0,c0-g0,w1,c1-g1,1],[c0+g0,e0,c1+g1,e1,-1]]) {
      const n=Math.ceil(Math.max(b-a,d-c)/2.3);
      for(let j=0;j<dz;j++) {
        const row=t=>{
          const left=mix(a,c,t),right=mix(b,d,t),z=mix(z0,z1,t);
          const edge=side>0?right:left;
          const xs=Array.from({length:n+1},(_,l)=>mix(side>0?left:right,edge-.33*side,l/n));
          return [...xs,edge-.19*side,edge].map(x=>corner(x,z));
        };
        const A=row(j/dz), B=row((j+1)/dz);
        for(let l=0;l<n+2;l++) {
          const [x,,z]=A[l].p;
          if(ctx.chunkOf(x,z)!==ctx.key) continue;
          k.set(l===n?0x666360:l===n+1?0x958e83:0xa19e99,K.flagstone);
          face(A[l],A[l+1],B[l]); face(B[l],B[l+1],A[l+1]);
        }
      }
    }
  }
}

function inset(k,a,b,width,color) {
  const d=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const dx=(b[1]-a[1])/d*width/2,dz=(a[0]-b[0])/d*width/2;
  const P=(i,s)=>{
    const x=X+mix(a[0],b[0],i)+dx*s, z=Z+mix(a[1],b[1],i)+dz*s;
    return [x,k.rel(x,z)+floor+.017,z];
  };
  k.set(color,K.metal);
  const n=Math.ceil(d);
  for(let i=0;i<n;i++) k.quad(P(i/n,-1),P(i/n,1),P((i+1)/n,1),P((i+1)/n,-1),0,1,0);
}

function brass(k) {
  // Remnant of St Nicholas, marking the eastern end of the vanished church.
  const path=[[72,69],[80,69],[84,71.4],[85.6,75.4],[84,79.7],[80,82],[76.1,82]];
  for(let i=1;i<path.length;i++) inset(k,path[i-1],path[i],.096,0xbb9657);
  const F=frame(k,77.6,75.5,0,1,k.rel(X+77.6,Z+75.5)+floor+.029);
  block(F,0,0,-.061,1.14,.86,.06,0x64503a,K.metal);
  for(let i=0;i<5;i++) block(F,0,i*.102-.21,0,.81,.039,.012,gold,K.metal);
}

// Cross-spans between the street walls, above both existing contact wires.
// Dropper elevations follow the local slope.
function span(k,x,z,x1,z1,x2,z2) {
  const post=(u,v,h)=>[X+u,k.rel(X+u,Z+v)+h,Z+v];
  const mid=post(x,z,6.51);
  k.set(iron,K.metal);
  for(const [a,b] of [[x1,z1],[x2,z2]]) {
    rod(k,mid,post(a,b,7.36),.022,.022,4);
    const t=2.16/Math.abs(a-x);
    const p=mid.map((v,i)=>mix(v,post(a,b,7.36)[i],t));
    rod(k,p,post(p[0]-X,p[2]-Z,5.75),.032,.032,4);
  }
}

// Hanging flower baskets on the actual mapped light standards.
function flowers(F) {
  for(const s of [-1,1]) {
    const u=s*.46;
    block(F,u/2,0,3.55,.56,.05,.05,iron,K.metal);
    round(F,u,0,[[.16,3.22],[.32,3.48],[.35,3.58],[0,3.58]],0x434037,8);
    round(F,u,0,[[.22,3.36],[.48,3.58],[.25,3.86],[0,3.88]],0x526035,9);
    for(let i=0;i<9;i++) {
      const a=i*Math.PI*2/9;
      round(F,u+.39*Math.cos(a),.39*Math.sin(a),[[.04,3.27+.14*(i%3)],[.16,3.58],[.14,3.7],[0,3.78]],
        [0x9a2250,0xca477e,0x7d345b][i%3],5);
    }
  }
}

export function paving(k,ctx) {
  if(!k.terrain) return;
  const owns=(x,z)=>ctx.chunkOf(X+x,Z+z)===ctx.key;
  slabs(k,ctx);
  if(owns(77.6,75.5)) brass(k);
  if(owns(101,144.8)) {
    // Five Stolpersteine set in the pavement at the mouth of Masarykova.
    const F=frame(k,101,144.8,-1,.19,k.rel(X+101,Z+144.8)+floor+.011);
    for(const [u,v] of [[-1,0],[0,0],[1,0],[0,-1],[1,-1]])
      block(F,u*.11,v*.11,-.06,.1,.1,.06,gold,K.metal);
  }
  for(const p of [[49,21,-4,18,79,14],[57,51,-13,49,102,49],[68,85,19,84,102,85],
    [78,114,52,115,103,114],[91,145,73,145,106,145],[103,167,90,167,112,167]]) {
    if(owns(...p)) span(k,...p);
  }
  for(const [x,z] of [[48.4,88.3],[66.3,110.3],[29.7,70.3],[12.2,53.9],
    [90.2,31.1],[88.3,53],[71,62.7],[52,68.7]]) {
    if(owns(x,z)) flowers(frame(k,x,z,.71,-.7,k.rel(X+x,Z+z)));
  }
}
