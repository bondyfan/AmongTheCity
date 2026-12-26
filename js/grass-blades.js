// Eight deterministic silhouettes, baked once for every grass ring. The
// hundreds of individual strokes have no per-frame geometry cost. Cell
// gutters protect the short blades as they filter into the lower mips.
import * as THREE from '../libs/three.module.js';

const W=256, H=128, COLS=4, ROWS=2;
const atlases=[];
export function grassAtlas(ultra=false) {
  if(atlases[+ultra])return atlases[+ultra];
  const stride=COLS*W;
  const pixels=new Uint8ClampedArray(stride*H*ROWS*4);
  let seed=7423;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let cell=0;cell<COLS*ROWS;cell++) {
    const x0=cell%COLS*W, y0=Math.floor(cell/COLS)*H;
    function put(x,y,r,g,b,a) {
      if(x<4 || x>=W-4 || y<1 || y>=H-1)return;
      const i=((x0+x)+(y0+y)*stride)*4;
      pixels[i]=r; pixels[i+1]=g; pixels[i+2]=b; pixels[i+3]=a;
    }
    // Bleed leaf colour under the cutout so narrow tips do not filter black.
    for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
      const i=((x0+x)+(y0+y)*stride)*4;
      pixels[i]=37; pixels[i+1]=57; pixels[i+2]=13;
    }
    // Low dense turf in the lower row. The second row carries longer,
    // finer leaves and occasional seed heads rising above the sward.
    const tall=cell>=COLS;
    const leaning=(ultra && tall ? 55 : tall?28:10)*(random()-.5);
    const count=ultra ? (tall ? 128 : 146) : 177;
    for(let i=0;i<count;i++) {
      const t=random(), foot=18+220*t;
      const high=(ultra ? 28+82*random() : tall ? 36+70*random() : 58+48*random())*(1-.20*Math.abs(t*2-1));
      const lean=leaning+(ultra?27:17)*(random()-.5)+9*(t-.5);
      const bend=(random()-.5)*(ultra ? (cell%2 ? 64 : 31) : tall ? 36 : 18);
      const width=ultra ? .78+(cell%2 ? 1.65 : 1.04)*random() : 1.12+1.58*random();
      const dry=random()**(ultra ? 4.7 : tall ? 3 : 5);
      const shade=(.53+.66*random())*(.73+.27*i/count);
      for(let y=1;y<high;y++) {
        const k=y/high, x=foot+lean*k+bend*k*k;
        const r=width*(1-k*.84);
        const light=shade*(.35+.86*k+.32*k*k);
        for(let u=Math.floor(x-r);u<=Math.ceil(x+r);u++) {
          const coverage=Math.min(1,r+.54-Math.abs(x-u));
          if(coverage<=.32)continue;
          const l=light*(u<x ? .82 : 1.04);
          if(ultra) put(u,y,l*(23+96*dry),l*(50+39*dry),l*(9+25*dry),255*coverage);
          else put(u,y,l*(27+71*dry),l*(59+22*dry),l*(12+21*dry),255*coverage);
        }
      }
    }
    if(tall) for(let i=0;i<(ultra ? cell%3 : 4);i++) {
      const x=28+random()*190, top=97+Math.floor(random()*23);
      for(let j=4;j<=top;j++) {
        const xx=Math.floor(x+(j/top)**2*leaning);
        put(xx,j,82,86,20,245);
        if(j>top-14 && j%2) {
          const sign=j%4===1 ? -1 : 1;
          put(xx+sign,j+1,158,132,49,233);
          put(xx+2*sign,j+2,166,135,51,195);
        }
      }
    }
    if(!ultra && (cell===5 || cell===6)) {
      const x=cell===5?97:151;
      for(let j=2;j<=105;j++)put(x,j,77,83,12,255);
      for(let j=-2;j<=2;j++) for(let i=-3;i<=3;i++) {
        if(i*i+j*j*2<11)put(x+i,105+j,232,cell===5?151:222,cell===5?9:181,255);
      }
    }
    // One opaque texel block for the free-standing foreground tips.
    for(let y=7;y<=15;y++)for(let x=122;x<=134;x++)put(x,y,54,78,15,255);
  }
  const atlas=new THREE.DataTexture(new Uint8Array(pixels.buffer),stride,H*ROWS,THREE.RGBAFormat);
  atlas.magFilter=THREE.LinearFilter;
  atlas.minFilter=THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps=true;
  atlas.needsUpdate=true;
  return atlases[+ultra]=atlas;
}

// The diagonal top edges fold away from each other. At a steep viewing
// angle they still cover ground instead of turning edge-on to the eye.
export function grassGeometry(near,ultra=false) {
  const pos=[],nrm=[],tex=[],up=[],tint=[],index=[];
  function vertex(x,y,z,u,v,level) {
    pos.push(x,y,z);
    nrm.push(.1*x,1,.1*z);
    tex.push(u,v);
    up.push(Math.max(0,y));
    tint.push(level,level,level);
  }
  const cards=near || ultra ? 3 : 2;
  for(let i=0;i<cards;i++) {
    const a=i*Math.PI/cards, c=Math.cos(a), s=Math.sin(a);
    const scale=near ? .70 : ultra ? .78 : .68, k=i%2 ? -.043 : .043;
    const j=up.length;
    for(let row=0;row<2;row++)for(const side of [-1,1]) {
      const w=side*scale*(row?1:.97);
      const off=k*(row?1.3:-.7)+(ultra && !near ? .19*(i-1) : 0);
      vertex(w*c-s*off,row?1.14-.09*i:-.075,w*s+c*off,
        (side>0 ? .99 : .01)+i,.026+.942*row,near?1:1.05);
    }
    index.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  if(near)for(let i=0;i<2;i++) {
    const a=2.4*i, c=Math.cos(a), s=Math.sin(a), j=up.length;
    const blade=ultra ? .006 : .013;
    for(const d of [-blade,blade])vertex(.23*c-d*s,0,.23*s+d*c,.5,.09,.39);
    vertex(.31*c,ultra ? .84+i*.12 : 1.03+i*.081,.31*s,.5,.09,1.31);
    index.push(j,j+1,j+2);
  }
  const geo=new THREE.BufferGeometry();
  for(const [name,values,n] of [['position',pos,3],['normal',nrm,3],['color',tint,3],['up01',up,1],['uv',tex,2]])
    geo.setAttribute(name,new THREE.Float32BufferAttribute(values,n));
  geo.setIndex(index);
  return geo;
}
