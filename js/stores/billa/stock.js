import * as T from 'three';
import { furniture } from '../mcdonalds/materials.js';
import { Geo } from '../fixgeo.js';

// Separate the five price rails from their stock, with the same UV slices
// as goodstex. One module is instanced along every dry aisle in the room.
export function billaShelf() {
  const g=new Geo(),ink=0x343b3c;
  g.box(-.65,.65,0,.14,-.452,.452,ink);
  g.box(-.65,.65,.14,1.85,-.246,.246,ink,null,'fb');
  for(let i=0;i<5;i++) {
    const y=.14+i*.342,depth=[.422,.395,.417,.391,.377][i];
    const rail=[.006,i*.2+.003,.994,i*.2+.028],item=[.006,i*.2+.03,.994,i*.2+.199];
    g.box(-.65,.65,y,y+.047,-.47,.47,0x93989b,{f:rail,b:rail},'lr');
    g.box(-.65,.65,y+.047,y+.342,-depth,depth,ink,{f:item,b:item},'tlr');
  }
  g.box(-.65,-.629,.13,1.853,-.474,.474,ink);
  return g.build();
}

// One indexed surface for the visible upper layers of crates and bread trays.
// The buried undersides are open. Tint varies down the fruit into the crate.
export function stock(site,layout,group,lighting) {
  const pos=[],rgb=[],idx=[],col=new T.Color(),{r,W}=layout.room;
  const seed=layout.seed, fl=site.floor+.03;
  function mound(x,y,a,w,h,d,hex) {
    const start=pos.length/3, n=7;
    col.setHex(hex);
    const vertex=(u,v,z,k)=>{
      pos.push(r.u0+x+u,fl+y+v,r.v1-a+z);
      rgb.push(col.r*k,col.g*k,col.b*k);
    };
    for(let i=0;i<2;i++)for(let j=0;j<n;j++) {
      const t=j*Math.PI*2/n, rad=i?.79:1;
      vertex(Math.cos(t)*rad*w,(i?.64:-.37)*h,Math.sin(t)*rad*d,i?1.08:.53);
    }
    vertex(0,h,0,1.28);
    for(let j=0;j<n;j++) {
      const l=start+j,m=start+(j+1)%n;
      idx.push(l,l+n,m,m,l+n,m+n,l+n,start+2*n,m+n);
    }
  }
  const colors=[0xd72e18,0xb7d336,0xff9222,0xec3815,0x68ad39,0xffbe1e];
  for(const f of layout.fixtures) {
    if(f.t==='produce') {
      const side=f.b>layout.lane.c?1:-1;
      for(let j=0;j<4;j++)for(let i=0;i<15;i++) {
        const salt=101+(f.v*64+j*15+i)*3;
        const t=(j-1.5)*.229+(seed(salt)-.5)*.042;
        const rad=.073+seed(salt+1)*.025;
        const a=f.a+(i-7)*.151+(seed(salt+2)-.5)*.037;
        mound(f.b+t*side,.816+t*.38,a,rad,rad,rad,colors[(f.v+Math.floor(i/4))%6]);
      }
    } else if(f.t==='bakery') {
      const s=f.b<W/2?1:-1;
      for(let j=0;j<3;j++)for(let i=0;i<Math.floor(f.len/.224);i++) {
        const a=f.a-f.len/2+.116+i*.224;
        mound(f.b+s*.305,.51+j*.48,a,.153,.102,.107,seed(21+i+j)>.5?0xd38330:0xf9b34d);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setAttribute('finish',new T.BufferAttribute(new Float32Array(pos.length/3),1));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,furniture(lighting.uniforms));
  mesh.name='BILLA • ovoce a pečivo';mesh.matrixAutoUpdate=false;
  group.add(mesh);
  return ()=>{mesh.removeFromParent();geo.dispose();mesh.material.dispose();};
}
