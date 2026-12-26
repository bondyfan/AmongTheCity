import { K, hash2 } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { rod } from '../brno-centrum/detail.js';
import { cafeYaw, tableOffset, chairOffset, seatHeight } from './terraces.js';

// One canvas colour per café, some variation in the tension and rotation
// of individual shades. The lanterns illuminate the street, not the fabric.
const awnings = [0x917156,0x917156,0x917156,0x917156,0x495849,0x495849,
  0x80504a,0x80504a,0x80504a,0x796450];

function canvas(k,x,z,y,i) {
  const phase=.18+hash2(i,15)*.29, radius=1.79+.1*hash2(i,23);
  const rise=.57+.13*hash2(i,4), rim=y+2.42;
  const tip=[x,rim+rise,z];
  const apex=[x,rim+rise-.035,z];
  const spoke=j=>[x+radius*Math.cos(phase+j*Math.PI/4),rim,z+radius*Math.sin(phase+j*Math.PI/4)];
  const lower=(p,d)=>[p[0],p[1]-d,p[2]];
  const tint=(a)=>{
    k.set(awnings[i]);
    k.r*=a; k.g*=a; k.b*=a;
  };
  // Each gore's centre sags between its two ribs. Draw both faces so
  // people sitting underneath see the lining and the folding struts.
  for(let j=0;j<8;j++){
    const a=spoke(j), b=spoke(j+1), angle=phase+(j+.5)*Math.PI/4;
    const nx=Math.cos(angle), nz=Math.sin(angle);
    const mid=[(a[0]+b[0])/2,rim-.067,(a[2]+b[2])/2];
    const shade=.91+.13*hash2(i,j);
    for(const [p,q,t] of [[a,mid,.91],[mid,b,1.04]]){
      tint(shade*t);
      k.tri(tip,p,q,0,1,0);
      tint(.48);
      k.tri(apex,lower(p,.018),lower(q,.018),0,-1,0);
      const u=lower(p,.122),v=lower(q,.122);
      tint(.67);
      k.quad(p,q,v,u,nx,0,nz);
      k.quad(p,q,v,u,-nx,0,-nz);
      k.set(0xb4976b);
      k.quad(u,v,lower(v,.017),lower(u,.017),nx,0,nz);
    }
    k.set(0x513b2c,K.wood);
    rod(k,apex,lower(a,.034),.018,.012,4);
    rod(k,[x,y+2.19,z],[(a[0]+x)/2,rim+rise*.5-.035,(a[2]+z)/2],.013,.013,4);
  }
  k.set(0x594332,K.wood);
  k.lathe(x,z,[[.07,tip[1]-.02],[.052,tip[1]+.08],[0,tip[1]+.096]],8);
}

export function terrace(k,x,z,y,i){
  const F=new Frame(k,x,z,Math.sin(cafeYaw),Math.cos(cafeYaw),y);
  const previous=k.floodFn;
  k.floodFn=null;
  canvas(k,x,z,y,i);
  k.set(0x473326,K.metal);
  k.lathe(x,z,[[.18,y-.1],[.039,y+.19],[.039,y+2.96]],7);
  k.floodFn=()=>.085;
  for(const s of [-1,1]){
    const u=tableOffset*s, [a,b]=F.xz(u,0);
    k.set(0x4b3b32,K.metal);
    k.lathe(a,b,[[.215,y+.01],[.05,y+.1],[.04,y+.70]],8);
    k.set(0x805438,K.wood);
    k.lathe(a,b,[[.43,y+.70],[.43,y+.75],[0,y+.75]],12);
    // Small candle with a brass foot and a lip, shielded under the canopy.
    k.set(0x684d2e,K.metal);
    k.lathe(a,b,[[.067,y+.75],[.057,y+.79],[.057,y+.90],[.045,y+.92]],8);
    k.set(0xffaf54).gl=.27;
    k.lathe(a,b,[[.059,y+.797],[.059,y+.886]],8);
    for(const t of [-1,1]){
      const v=chairOffset*t;
      k.set(0x322923,K.metal);
      for(const side of [-.186,.186]){
        for(const depth of [-.166,.166]){
          const h=depth>0?.89:seatHeight;
          const d=v+depth*t;
          F.box(u+side-.017,u+side+.017,d-.017,d+.017,-.015,h);
        }
      }
      k.set(i%2?0x805038:0x684832,K.wood);
      F.box(u-.22,u+.22,v-.21,v+.21,seatHeight-.045,seatHeight);
      for(const h of [.66,.77,.88]){
        F.box(u-.214,u+.214,v+.17*t-.019,v+.17*t+.019,h-.071,h);
      }
    }
  }
  k.floodFn=previous;
}
