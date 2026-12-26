import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { HUS } from '../landmarks-sloup.js';

// OSM 475495865 (memorial) and 340086966 (meridian). Positions of the
// individual stones and the shape of the lawn are approximations.
const charcoal=0x625e59, warm=0xd6cbb7, grey=0x918a7f;
function mason(F,world){
  const k=F.k, t=world.terrain;
  const heights=new Map();
  function point(u,v,lift){
    const [x,z]=F.xz(u,v),g=t.heightAt(x,z);
    const key=Math.round(1000*u)*100000+Math.round(1000*v);
    if(!heights.has(key))heights.set(key,Math.max(g+.108,world.heightAt(x,z,g+.48)));
    return [x,heights.get(key)+lift,z];
  }
  function slab(a,b,c,d,paint,kind=K.flagstone,lift=.022){
    const p=[a,b,c,d].map(([u,v])=>point(u,v,lift));
    k.set(paint,kind);
    if(kind!==K.flagstone){k.quad(...p,0,1,0);return;}
    const uv=[a,b,c,d].map(([u,v])=>[.5+u/512,.5+v/512]);
    for(const j of [1,2])k.tri(p[0],p[j],p[j+1],0,1,0,uv[0],uv[j],uv[j+1]);
  }
  function mat(u,v,w,h,paint,kind,lift){
    const m=Math.ceil(w/1.35),n=Math.ceil(h/1.35);
    for(let i=0;i<m;i++)for(let j=0;j<n;j++){
      const a=u-w/2+w*i/m,b=a+w/m,c=v-h/2+h*j/n,d=c+h/n;
      slab([a,c],[b,c],[b,d],[a,d],paint,kind,lift);
    }
  }
  return {slab,mat};
}

function memorial(k,w){
  const F=new Frame(k,-95673.46,-6176.82,.448,.894);
  const {mat}=mason(F,w);
  mat(0,0,11.38,16.56,0x78746e);
  for(const s of [-1,1]){
    mat(0,8.43*s,11.96,.29,charcoal);
    mat(5.835*s,0,.29,16.56,charcoal);
    mat(0,8.08*s,11.02,.105,warm,K.plaster,.039);
    mat(5.48*s,0,.105,16.1,warm,K.plaster,.039);
  }
  // Twenty-seven executed in 1621, plus the later, separate cross.
  function cross(u,v){
    for(const s of [-1,1]){
      const arm=F.sub(u,v,0,s*Math.PI/4);
      mason(arm,w).mat(0,0,.196,1.56,0xfff9e6,K.plaster,.052);
    }
  }
  for(let i=0;i<27;i++)cross((i%5-2)*1.99,(Math.floor(i/5)-2.5)*2.65);
  cross(4,6.65);
}

function meridian(k,w){
  const F=new Frame(k,-95633.555,-6203.12,-.033,1);
  const {mat,slab}=mason(F,w);
  mat(0,0,.37,10.94,charcoal);
  mat(0,0,.112,10.94,0xdaa54e,K.metal,.045);
  mat(0,5.91,1.49,.89,0x67543a,K.metal);
  mat(0,5.91,1.35,.76,0xb9975a,K.metal,.042);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,r=i%2?.185:.327;
    const P=(u,v)=>[u*Math.cos(a)+v*Math.sin(a),5.91+v*Math.cos(a)-u*Math.sin(a)];
    slab(P(0,0),P(-.055,.084),P(0,r),P(.055,.084),0x433d32,K.metal,.054);
  }
}

function surround(k,w){
  const {slab}=mason(new Frame(k,...HUS,0,1),w);
  const layers=[[4,7.6],[5.3,9.21,charcoal],[5.6,9.43,warm],[6.62,9.76,grey],
    [6.82,9.94,charcoal],[8,10.3,0x687439],[9.3,10.74,0x657737],
    [10.6,11.14,0x677a3d],[11,11.46,warm],[11.27,11.74,charcoal],
    [12.26,12.71,0xbcb19d],[12.52,12.96,grey],
    [13.71,14.18,0xb6aea1],[15.11,15.46,0xb6aea1],[17.31,16.3,0xb6aea1]];
  for(let i=0;i<56;i++){
    const P=(j,s)=>[layers[j][0]*Math.cos(s*Math.PI/28),layers[j][1]*Math.sin(s*Math.PI/28)];
    for(let j=1;j<layers.length;j++){
      const lawn=j>=5&&j<=7;
      slab(P(j-1,i),P(j,i),P(j,i+1),P(j-1,i+1),layers[j][2],lawn?K.stone:K.flagstone,lawn?.049:.038);
    }
  }
}

export function paving(k,world){
  memorial(k,world);
  meridian(k,world);
  surround(k,world);
}
