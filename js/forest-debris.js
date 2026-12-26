import * as T from 'three';
import { rnd } from './treeshapes.js';
const TAU=Math.PI*2;

// Broken wood and humps have irregular, continuous cross sections. Keep
// longitudinal UVs on the bark for the narrow grain and damp crevices.
class Rings {
  pos=[]; col=[]; uv=[]; index=[];
  strip(n,rows,point) {
    for(let j=0;j<rows;j++)for(let i=0;i<=n;i++) {
      const k=this.pos.length/3;
      const [x,y,z,hex,light]=point(i%n,TAU*i/n,j);
      const c=new T.Color(hex).multiplyScalar(light);
      this.pos.push(x,y,z);
      this.col.push(c.r,c.g,c.b);
      this.uv.push(i/n,j/(rows-1));
      if(i && j)this.index.push(k-n-2,k-1,k,k-n-2,k,k-n-1);
    }
  }
  finish() {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.col,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

function dome(g,x,y,z,r,h,seed,stone=false) {
  g.strip(7,4,(i,a,j)=>{
    const q=rnd(i+seed*31,2),m=r*[.84,1,.65,.045][j]*(.8+.25*q);
    const hex=stone?(i%2?0x878174:0x786f63):(q>.6?0x818634:0x57722c);
    return [x+Math.cos(a)*m,y+h*([-.44,.17,.72,.92][j]+.17*q),z+.86*Math.sin(a)*m,
      hex,(.62+.51*rnd(i+seed,9))*(.18+.32*j)];
  });
}

function moss() {
  const g=new Rings();
  dome(g,-.04,0,0,.61,.77,4);
  for(let i=0;i<8;i++) {
    const a=2.4*i,r=.34+.32*rnd(i,7);
    dome(g,Math.cos(a)*r,0,Math.sin(a)*r,.19+.15*rnd(i,6),.21+.53*rnd(i,5),i,i===1||i===6);
  }
  return g.finish();
}

function caps() {
  const g=new Rings();
  for(let k=0;k<4;k++) {
    const x=.53*Math.cos(k*2.4),z=.59*Math.sin(k*2.4),scale=1-k*.13;
    // Stem, pale gills, rolled lip and ochre cap.
    const rings=[[-.16,.11,0x927157],[.37,.063,0xd4bb87],[.53,.1,0xcab583],
      [.49,.31,0xc5ac78],[.55,.36,0xd29349],[.74,.31,0x94532a],[.87,.17,0x874325],[.9,.004,0x69381b]];
    g.strip(10,rings.length,(i,a,j)=>{
      const [h,r,hex]=rings[j],m=r*scale*(.95+.09*rnd(i,k));
      return [x+Math.cos(a)*m-.15*h,scale*h+.035*Math.sin(a*3),z+Math.sin(a)*m,hex,.53+.084*j];
    });
  }
  return g.finish();
}

function stump() {
  const g=new Rings();
  // Fluted roots flare away from a dark, broken hollow core.
  const rings=[[-.22,.75,0x3e322a],[.06,.61,0x54442d],[.31,.43,0x58402b],
    [.76,.36,0x69462e],[.94,.37,0x735033],[.91,.31,0xb28450],
    [.84,.22,0x89572d],[.42,.19,0x302119],[.37,.005,0x241d15]];
  g.strip(29,rings.length,(i,a,j)=>{
    const [h,r,hex]=rings[j],v=rnd(i,8),q=rnd(i,7);
    const m=r*(.86+.25*v+.2*Math.cos(a*6)*Math.max(0,1-h*2.3));
    const split=j>2 && j<7 ? (q-.63)*(j===4?.42:.23) : 0;
    const colour=j<4 && v<.4?0x55642e:hex;
    return [m*Math.cos(a)-h*.05,h+split,m*Math.sin(a),colour,(.71+.55*q)*Math.min(1,.31+j*.33)];
  });
  for(let i=0;i<6;i++)dome(g,.49*Math.cos(i),0,.49*Math.sin(i),.25,.25,i);
  return g.finish();
}

function log() {
  const g=new Rings();
  const rings=[[-.93,.004,0x50321c],[-.99,.29,0xa47241],[-1,.38,0xc8985d],
    [-.95,.49,0x654e3b],[-.61,.48,0x503823],[-.15,.42,0x6a4833],
    [.38,.39,0x64462f],[.87,.31,0x58412b],[.99,.29,0x936a40],
    [.94,.22,0xb08850],[.9,.12,0x755034],[.92,.005,0x916337]];
  g.strip(23,rings.length,(i,a,j)=>{
    const [x,r,hex]=rings[j],v=rnd(i,33),q=rnd(i,17);
    const m=r*(.84+.28*v+.035*Math.cos(8*a+x*5)),y=.23-.061*x+m*Math.cos(a);
    const live=j>=3 && j<=7 && y>.41 && Math.sin(a*4+x*6)+v>.32;
    const chip=(v-.5)*(j<4||j>6?.114:.036);
    return [x+chip,y,m*Math.sin(a)+.11*Math.sin(5*x),live?0x62752d:hex,
      (.5+.72*q)*Math.min(1.13,.37+1.6*y)];
  });
  for(const [x,sign] of [[-.58,1],[.12,-1],[.5,1]]) {
    g.strip(8,4,(i,a,j)=>{
      const t=j/3,r=.097*(1-.82*t);
      return [x+t*.083+r*Math.cos(a)*.32,.42+t*(.36+.07*rnd(i,6)),sign*(.19+.45*t+r*Math.sin(a)),
        j>2?0xb19261:0x614831,.68+.53*rnd(i,61)];
    });
  }
  for(let i=0;i<6;i++) {
    const x=-.77+i*.134;
    dome(g,x,.69-.16*(x+1),.05+.07*Math.sin(i*3),.105,.18,i);
  }
  return g.finish();
}

export const debrisModels={log,stump,moss,caps};
