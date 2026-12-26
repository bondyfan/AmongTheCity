import { K } from '../landmarkskit.js';
import { frame,solid,iron,zinc,light,panel,drum } from './architecture.js';
import { point,doors,drums,stairs,steps,stairTop,stairFoot,stairY,PARK,planters } from './plan.js';

const concrete=0x9d9b91, silver=0xa9b8bf;
const front=93.2;
const gap=1.36;
const left=-61.8,right=74.55;
const bays=Array.from({length:16},(_,i)=>-61.8+i*9);
export const sills=[left,...doors.flatMap(x=>[x-1.72-gap,x-1.72+gap,x+1.72-gap,x+1.72+gap]),right];
export const shafts=[[-2.65,34.65],[15.48,34.38],[-3.23,68.42],[15.66,68.28]];
function footprint(x,v,r){
  return Array.from({length:16},(_,j)=>point(x+r*Math.sin(j*Math.PI/8),v+r*Math.cos(j*Math.PI/8)));
}
export function hallSolids(){
  const out=[solid(left,right,87.55,88.18,5.7),solid(left,right,88,front,6.6,3.98),
    solid(left,left+.24,88,front,6),solid(right-.24,right,88,front,6)];
  for(let i=0;i<sills.length;i+=2)out.push(solid(sills[i],sills[i+1],93.03,93.34,3.95));
  // The park doors and the railings stay below the level of the upper car park.
  for(const x of doors) for(const d of [-1,1]) out.push({ring:footprint(x+d*4.5,front,.99),bot:0,top:4.7});
  for(const x of drums)out.push({ring:footprint(x,100.3,3.03),bot:0,top:11.55});
  for(const x of stairs) for(const d of [-1,1])out.push(solid(x+d*1.59-.06,x+d*1.59+.06,80.1,97.9,6.88));
  for(const [x,v] of shafts)out.push({ring:footprint(x,v,2.52),bot:0,top:14});
  for(const [x,v,w] of planters)out.push(solid(x-w/2,x+w/2,v-1.42,v+1.42,.84));
  for(const x of [-19.94,54.4])out.push(solid(x-.79,x+.79,106.9,107.3,1.9));
  out.push(solid(-60.6,-53.6,94.36,97.75,1.05));
  for(const [a,b] of [[left,-30.45],[-27.55,41.55],[44.45,right]])out.push(solid(a,b,81.28,81.54,7.06));
  return out;
}

// Rolled steel fascia, canted glazing and the red soffit behind it.
function curtain(f) {
  const k=f.k;
  k.set(iron,K.metal);
  f.box(left,right,88.12,93.72,4.36,6.8,null,true,true);
  f.box(left,right,80,88.3,6.53,7.18,null,true,true);
  k.set(0xa6b1b8,K.metal);
  f.box(left,right,93.71,93.85,4.48,6.66);
  for(const x of bays){
    k.set(iron,K.metal);f.box(x-.078,x+.078,93.75,94.02,4.42,6.84);
    if(x+9>right)continue;
    for(let i=0;i<6;i++) {
      const t=x+1.5*i;
      k.set(zinc,K.metal);
      f.slab([[93.08,2.68],[93.2,2.62],[94,4.4],[93.88,4.46]],t,t+.066,true);
      k.set(0x475a61,K.glassDark); k.gl=.21;
      k.pane(f.P(t,93.13,2.67),f.P(t+1.49,93.13,2.67),f.P(t+1.49,93.89,4.38),f.P(t,93.89,4.38),f.nx,f.nz,1,1);
    }
    k.set(0xa6b8bf,K.metal);
    k.quad(f.P(x,93.8,6.78),f.P(x+9,93.8,6.78),f.P(x+9,92.88,7.62),f.P(x,92.88,7.62),f.nx,1,f.nz);
  }
  k.set(concrete,K.stone);
  f.box(left,right,87.5,88.18,0,6.55);
  for(const x of [left,right-.24])f.box(x,x+.24,80.02,93.28,0,6.57);
  k.set(0x953e31,K.panel);f.flat(left,right,88.22,93.12,4.32,false);
  for(let i=0;i<sills.length;i+=2){
    const a=sills[i],b=sills[i+1],n=Math.ceil((b-a)/1.52);
    for(let j=0;j<=n;j++){
      const x=a+(b-a)*j/n;
      k.set(silver,K.metal);f.box(x-.037,x+.037,93.05,93.29,.19,2.76);
    }
    k.set(iron,K.metal);f.box(a,b,93.02,93.27,.12,.34);
    for(const y of [1.01,2.56])f.box(a,b,93.1,93.27,y,y+.056);
  }
  k.set(silver,K.metal);
  f.box(left,right,93.02,93.36,2.63,2.76,null,true,true);
  for(const x of doors){
    for(const t of [x-4.5,x+4.5]){
      k.set(concrete,K.stone);k.lathe(...f.xz(t,front),[[1.04,f.y+.08],[1.04,f.y+.5],[.94,f.y+4.34]],18);
      drum(f,t,front,1.05,.17,.35,iron,18);
    }
    k.set(iron,K.metal); f.box(x-3.68,x+3.68,92.96,94.12,2.72,3.46,null,true,true);
    k.set(0x7d3430,K.panel); f.box(x-3.81,x+3.81,88.2,88.37,.19,3.93);
    light(f,x-3.5,x+3.5,88.41,.4,3.24,6,2,.75);
  }
  for(const [a,b] of [[-61.6,-53.1],[-41.7,-17.1],[-5.7,18.9],[30.3,54.9],[66.3,74.3]]){
    const n=Math.ceil((b-a)/7);
    for(let i=0;i<n;i++)light(f,a+(b-a)*i/n,b-(b-a)*(n-1-i)/n,88.31,.27,3.5,6,2,.65);
    panel(f,a,b,88.33,3.5,4.2,iron);
  }
  for(let i=0;i<13;i++){
    k.set(i%2?0xa9a294:0xe5dac2,K.metal);
    f.flat(left,right,88.17+i*.38,88.55+i*.38,.237);
  }
}

// The cylindrical stair enclosures have a visible helical flight around
// their core. Their outer glazing is in the shared transparent pass.
function staircase(f,x,v,r,y,park){
  const k=f.k,h=y+(park?9:6.25);
  drum(f,x,v,r+.08,y,y+.38,zinc,16);
  drum(f,x,v,r*.38,y,h-.35,0x939692,16);
  if(park){
    for(let i=0;i<46;i++){
      const a=i*.302,b=a+.304,H=.41+i*.15;
      const p=(angle,R)=>f.P(x+R*Math.cos(angle),v+R*Math.sin(angle),H);
      k.set(0xb69b87,K.metal);
      k.quad(p(a,1),p(a,2.8),p(b,2.8),p(b,1),0,1,0);
      const A=p(a,2.8),B=p(b,2.8),down=p=>[p[0],p[1]-.12,p[2]];
      k.quad(A,B,down(B),down(A),A[0]-f.xz(x,v)[0],0,A[2]-f.xz(x,v)[1]);
    }
    k.set(iron,K.metal);
    f.box(x-1.33,x+1.33,81.34,97.66,6.89,7.21,null,true,true);
    for(const d of [-1,1])f.box(x+d*1.26-.06,x+d*1.26+.06,81.3,97.72,7.21,8.29);
  }
  for(const yy of [y+2.56,y+4.78,h,...(park?[y+6.98]:[])]) {
    k.set(iron,K.metal);
    k.lathe(...f.xz(x,v),[[r+.02,yy+f.y],[r+.02,yy+.075+f.y]],16);
  }
  for(let i=0;i<16;i++){
    const L=f.sub(x,v,0,i*Math.PI/8);
    k.set(iron,K.metal);L.box(-.04,.04,r-.056,r+.041,y+.38,h);
    if(i%2===0)L.slab([[r,h-.02],[.91*r,h+.38*r],[.65*r,h+.66*r],[.31*r,h+.81*r],[0,h+.84*r],
      [0,h+.79*r],[.3*r,h+.76*r],[.62*r,h+.62*r],[.875*r,h+.35*r],[r-.1,h-.02]],-.035,.035,true);
  }
}

function escape(f,x){
  const k=f.k,d=(stairFoot-stairTop)/steps;
  k.set(0x8c8981,K.stone);
  k.quad(f.P(x-1.52,76,7.12),f.P(x+1.52,76,7.12),f.P(x+1.52,80,7.23),f.P(x-1.52,80,7.23),0,1,0);
  for(let i=0;i<steps;i++){
    const v=stairTop+d*i,h=stairY(i)-PARK;
    k.set(0x8c8981,K.stone);
    f.flat(x-1.52,x+1.52,v,v+d,h);
    f.face('f',x-1.52,x+1.52,v,v+d,h-1/6,h);
  }
  for(const d of [-1,1]){
    const a=x+d*1.58;
    k.set(zinc,K.metal);
    f.slab([[80,0],[98,0],[98,1.11],[80,8.11]],a-.07,a+.07,true);
    k.set(iron,K.metal);
    f.slab([[80,8.11],[98,1.11],[98,1.19],[80,8.19]],a-.1,a+.1,true);
  }
}
export function buildHall(k){
  // groundFor adds 1.2 m to the lowest sample on the split-level plot.
  const f=frame(k).sub(0,0,k.terrain?PARK-k.ground:0);
  // The northern passenger stop, central reservation and parking apron.
  // The road mesh lays the driving lanes and their markings on top.
  k.set(0x838484,K.paving);
  f.flat(-66.2,78.9,3.1,79.8,7.115);
  k.set(0x9d9e97,K.stone);
  f.flat(-66,78.8,12.7,14.4,7.27);
  f.flat(-66,78.8,24.8,33.1,7.18);
  k.floodFn=(_x,y)=>y<3?.26:.07;
  curtain(f);
  for(const x of stairs)escape(f,x);
  for(const x of drums)staircase(f,x,100.3,3,.18,true);
  for(const [u,v] of shafts)staircase(f,u,v,2.5,7.2,false);
  k.set(0x797e80,K.metal);
  for(const [a,b] of [[left,-30.45],[-27.55,41.55],[44.45,right]])f.box(a,b,81.28,81.54,7.16,8.23);
  k.set(0xaaa79f,K.paving); f.flat(-65,78,93.17,112,.23);
  for(const [x,v,w] of planters){
    k.set(0x908b80,K.stone); f.box(x-w/2,x+w/2,v-1.42,v+1.42,.16,.56);
    k.set(0x5b7143);f.box(x-w/2+.24,x+w/2-.24,v-1.18,v+1.18,.56,.63);
    for(let i=0;i<25;i++){
      const t=x+(i-12)*(w-1.65)/24,h=.78+.15*Math.sin(i*2.7),r=.62+.13*Math.cos(i*7.7);
      k.set([0x698039,0x5e793f,0x879a54,0x8b994c,0x799458][i%5]);
      k.lathe(...f.xz(t,v+.44*Math.cos(3*i)),[[r,f.y+.6],[r*.73,f.y+h],[0,f.y+h+.13]],5);
    }
  }
  for(const x of stairs) {
    k.set(0x41494b,K.metal);
    f.box(x-1.56,x+1.56,81,86.25,9.3,9.53,null,true,true);
  }
}
