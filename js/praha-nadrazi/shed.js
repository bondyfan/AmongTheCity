import { K } from '../landmarkskit.js';
import { frame,solid,iron } from './architecture.js';
import { platforms,skew } from './plan.js';

// 20 bays at 11.4 m. The outer stanchions land inside platforms 1 and 4,
// the shared row just inside the edge of platform 3. No posts in the gauge.
const lines=[-45.5,-78.5,-111.5];
const start=-113.8,end=114.2;
export function shedSolids(){
  const out=[];
  for(const z of lines) for(let j=0;j<=20;j++){
    const u=start+11.4*j;
    out.push(solid(u-.21,u+.21,z-.23,z+.23,7.15));
  }
  for(const z of lines.slice(1))for(let i=0;i<8;i++){
    const top=7+11*Math.sin(Math.PI*(i+.5)/8);
    out.push(solid(start,end,z+i*4.125,z+(i+1)*4.125,top,top-.63));
  }
  return out;
}

function vault(f,axis){
  const k=f.k;
  const n=14;
  function p(x,i,d=0){
    const t=Math.PI*i/n;
    return f.P(x,axis+Math.cos(t)*(16.5-d),7.1+Math.sin(t)*(10.9-d));
  }
  for(let i=0;i<n;i++){
    const edge=[p(start,i),p(end,i),p(end,i+1),p(start,i+1)];
    const sky=i>=5&&i<9;
    if(!sky){
      k.set(0x779096,K.metal); k.quad(...edge,0,1,0);
      k.set(0x778387,K.clad);k.quad(...edge,0,-1,0);
    }
    const v=axis+Math.cos(i*Math.PI/n)*16.42,y=7.1+Math.sin(i*Math.PI/n)*10.83;
    k.set(iron,K.metal);
    f.box(start,end,v-.065,v+.065,y-.115,y+.04,null,true,true);
    for(const x of [start,end]){
      const [dx,dz]=f.dir(Math.sign(x),0);
      const foot=j=>f.P(x,axis+Math.cos(Math.PI*j/n)*16.5,6.6);
      k.set(0x47565a,K.metal);
      k.quad(foot(i),p(x,i),p(x,i+.03),foot(i+.03),dx,0,dz);
      k.quad(foot(i),p(x,i),p(x,i+.03),foot(i+.03),-dx,0,-dz);
    }
  }
  for(let j=0;j<=20;j++){
    const x=start+11.4*j;
    for(let i=0;i<n;i++){
      const [dx,dz]=f.dir(1,0);
      k.set(0x4c6066,K.metal);
      const edge=[p(x,i),p(x,i+1),p(x,i+1,.53),p(x,i,.53)];
      k.quad(...edge,dx,0,dz);k.quad(...edge,-dx,0,-dz);
      k.set(0x88979a,K.metal);
      k.quad(p(x-.13,i,.53),p(x+.13,i,.53),p(x+.13,i+1,.53),p(x-.13,i+1,.53),0,-1,0);
    }
  }
}

export function buildShed(k){
  const f=frame(k);
  const edge=(x,v)=>f.P(x,v+skew(x),.29);
  for(const [a,b] of platforms){
    const strip=(v,w,hex,mat)=>k.set(hex,mat).quad(edge(start,v),edge(end,v),edge(end,w),edge(start,w),0,1,0);
    strip(a,a+.38,0xcac7ba,K.stone);
    strip(a+.38,a+.55,0xf5c63a,K.metal);
    strip(a+.55,b-.55,0xaaa9a1,K.paving);
    strip(b-.55,b-.38,b===-35.7?0xcac7ba:0xf5c63a,K.metal);
    strip(b-.38,b,0xcac7ba,K.stone);
    for(const v of [a,b]){
      const [x,z]=f.dir(0,v===a?-1:1);
      k.set(0x696b66,K.stone);
      k.wall(f.xz(start,v+skew(start)),f.xz(end,v+skew(end)),.07,.29,x,z);
    }
  }
  for(const v of lines) {
    for(let i=0;i<=20;i++){
      const u=start+i*11.4;
      k.set(0x859195,K.metal);
      f.box(u-.2,u+.2,v-.22,v+.22,0,7.25);
      k.set(0x716f6a,K.stone);
      f.box(u-.31,u+.31,v-.31,v+.31,0,1.08);
    }
    k.set(iron,K.metal); f.box(start,end,v-.27,v+.27,6.76,7.17,null,true,true);
  }
  for(const v of [-62,-95])vault(f,v);
  // Lower side roofs continue to the station wall and the older skylight.
  k.set(0x828e8e,K.metal);
  f.box(start,end,-45.5,-35.6,6.57,6.84,null,true,true);
  f.box(start,end,-114.1,-111.5,6.57,6.84,null,true,true);
  for(const v of [-62,-95])for(const x of [start,end])
    f.box(x-.14,x+.14,v-16.5,v+16.5,6.48,6.74,null,true,true);
}
