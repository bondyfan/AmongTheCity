// The play area ends before the two tram platforms. No replacement road,
// rail, tree canopy or parking meshes are needed on the perimeter.
import { K, hash2 } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { dialTools } from '../tower-dial.js';
import { block } from './masonry.js';
import { basilica, pavingHeight, pavingPlan, capek } from './plan.js';

const iron=0x323836;
const axis=basilica(null);
const here=(ctx,x,z)=>ctx.chunkOf(x,z)===ctx.key;
const edging=0x615e59;

function paving(k,ctx) {
  function vertex(u,v) {
    const [x,z]=axis.xz(u,v);
    return {p:[x,k.rel(x,z)+pavingHeight,z],uv:[.5+u/257,.5+v/257]};
  }
  const face=(a,b,c)=>k.tri(a.p,b.p,c.p,0,1,0,a.uv,b.uv,c.uv);
  // Bands inset into the granite, tessellated to the same slope as the
  // paving. Build adjacent cells with common edges instead of decals.
  function strip(u0,u1,v0,v1,colour) {
    const width=u1-u0, n=Math.ceil(width/2.1), m=Math.ceil((v1-v0)/2.1);
    const row=j=>Array.from({length:n+1},(_,i)=>vertex(u0+i*width/n,v0+j*(v1-v0)/m));
    let a=row(0);
    for(let j=1;j<=m;j++) {
      const b=row(j);
      for(let i=0;i<n;i++) {
        const [x,,z]=a[i].p;
        if(!here(ctx,x,z))continue;
        k.set(colour,K.flagstone);
        face(a[i],a[i+1],b[i]); face(b[i],b[i+1],a[i+1]);
      }
      a=b;
    }
  }
  const band=(l,r,a,b)=>{
    strip(l,l+.34,a,b,edging); strip(r-.34,r,a,b,edging);
    strip(l+.34,r-.34,a,b,0xaaa49a);
  };
  for(const [l,r,a,b,dark] of pavingPlan) {
    if(dark)strip(l,r,a,b,edging);
    else band(l,r,a,b);
  }
}

// Memorial to Karel and Josef Čapek, on its own surveyed furniture node.
// Recessed drill pattern in the two rows of the stone, facing the path.
function memorial(k) {
  const slab=new Frame(k,...capek,.98,-.21,k.rel(...capek));
  block(slab,0,0,-.31,1.58,.65,2.99,0x87847a);
  const holes=['01110','10001','10000','10001','01110'];
  const letters=[holes,['00100','01010','10001','11111','10001'],
    ['11110','10001','11110','10000','10000'],['11111','10000','11110','10000','11111'],
    ['10001','10010','11100','10010','10001']];
  for(const turn of [0,Math.PI]) {
    const d=dialTools(slab.sub(0,0,0,turn),1.41,1);
    for(const y of [.12,-.34]) {
      for(let i=0;i<5;i++)for(let row=0;row<5;row++)for(let j=0;j<5;j++) {
        if(letters[i][row][j]==='1')d.disk([-.7+i*.30+j*.05,y+.061*(2-row)],.024,.337,0x252326,6);
      }
      for(const s of [-1,1])d.disk([-.6+.043*s,y+.21],.026,.338,0x252326,6);
      d.disk([-.6,y+.173],.026,.338,0x252326,6);
    }
    for(let i=0;i<11;i++)d.stroke([-.69,-1.2+i*.223],[.69,-1.31+i*.223],.014,.338,0x57524b);
  }
}

// Flower beds follow the mapped pairs of borders along the three radial
// walks. Summer and spring blossoms are supplied by the seasonal batch.
export const beds=[
  [[-5.7,56],[-5.7,80]],[[5.7,56],[5.7,80]],
  [[-13.6,55.8],[-25.4,67]], [[-16.5,48.8],[-28.46,59.63]],
  [[11.7,56.2],[23.36,68.45]], [[16.1,49.36],[27.4,61.42]],
  [[-9.08,1.34],[-6.12,4.7]],[[9.08,1.34],[6.12,4.7]],
];

export function borderPlants(k,ctx,blossom,ultra=false) {
  for(const [a,b] of beds) {
    const n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/(ultra?.34:.78));
    for(let i=0;i<n;i++) {
      const t=(i+.5)/n;
      const [x,z]=axis.xz(a[0]+(b[0]-a[0])*t+(hash2(i,n)-.5)*.64,a[1]+(b[1]-a[1])*t);
      if(ctx && !here(ctx,x,z))continue;
      const y=k.rel(x,z), h=.42+.17*hash2(i,n,1);
      if(blossom) {
        k.set(blossom[i%blossom.length]);
        k.lathe(x,z,[[.09,y+h-.12],[ultra?.152:.227,y+h],[0,y+h+.09]],5);
      } else {
        k.set([0x4c6031,0x4d592c,0x596838,0x364927][i%4]);
        k.lathe(x,z,[[.54,y-.13],[.68,y+h*.54],[.38,y+h-.07],[0,y+h]],6);
      }
    }
  }
}

export const benches=[];
export const lamps=[];
for(const s of [-1,1]) {
  for(const v of [22.1,26.3,49.63,60,74.9])
    benches.push([s*(v>55?4.26:15.66),v,-s*Math.PI/2]);
  for(const v of [19.9,47.73,56.3,79.7]) lamps.push([s*(v>55?4.38:15.91),v]);
}
function bench(F) {
  for(const x of [-.78,.78]) {
    block(F,x,0,-.24,.088,.49,.79,iron,K.metal);
    block(F,x,-.24,.46,.085,.08,.56,iron,K.metal);
  }
  for(let i=0;i<4;i++)block(F,0,i*.135-.19,.52,2.08,.121,.056,0x865939,K.wood);
  for(let i=0;i<3;i++) block(F,0,-.23,.67+i*.13,2.08,.062,.105,0x745038,K.wood);
}

function lantern(k,x,z,y) {
  k.set(iron,K.metal);
  k.lathe(x,z,[[.18,y-.18],[.18,y+.56],[.092,y+.71],[.067,y+3.46],[.21,y+3.63]],8);
  k.set(0xffedc4,K.metal).gl=.94;
  k.lathe(x,z,[[.17,y+3.63],[.28,y+4.18]],6);
  k.set(iron,K.metal);
  k.lathe(x,z,[[.34,y+4.18],[.32,y+4.28],[.09,y+4.46],[0,y+4.63]],6);
}

export function park(k,ctx) {
  if(!ctx.terrain)return;
  paving(k,ctx);
  borderPlants(k,ctx);
  if(here(ctx,...capek))memorial(k);
  const F=basilica(k);
  for(const [u,v,a] of benches) {
    const p=F.xz(u,v);
    if(here(ctx,...p))bench(F.sub(u,v,k.rel(...p),a));
  }
  for(const [u,v] of lamps) {
    const p=F.xz(u,v);
    if(here(ctx,...p))lantern(k,...p,k.rel(...p));
  }
}
