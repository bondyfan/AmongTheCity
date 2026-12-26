import * as T from 'three';
import { rnd } from '../treeshapes.js';
import { growthBounds } from './tree-ultra.js';

const cache=new WeakMap();

// Replace the closed skirts of the near spruce with individual, overlapping
// boughs. Keep the original root, trunk, placement and species dimensions.
export function spruceBoughs(source) {
  if (cache.has(source)) return cache.get(source);
  const {variant,stem,firstIndex,lift=0}=source.userData.spruce;
  const g=new T.BufferGeometry();
  const copy=name=>{
    const a=source.attributes[name];
    return Array.from(a.array.subarray(stem*a.itemSize));
  };
  const pos=copy('position'),norm=copy('normal'),uv=copy('uv'),col=copy('color');
  const twig=source.attributes.uv1 ? copy('uv1') : Array(uv.length).fill(-1);
  const idx=Array.from(source.index.array.subarray(firstIndex),x=>x-stem);
  // The closed crown hid the end of the original stem. Extend the leader
  // so the highest forks stay attached when viewed from below.
  for(let j=0;j<=1;j++) for(let i=0;i<6;i++) {
    const c=Math.cos(i*Math.PI/3), s=Math.sin(i*Math.PI/3), r=j ? .005 : .033;
    const k=pos.length/3, next=i===5?k-5:k+1;
    pos.push(c*r,j?1.04:.16,s*r);
    norm.push(c,0,s);
    col.push(.13,.092,.057);
    uv.push(.8,0);
    twig.push(-1,-1);
    if(j)idx.push(k-6,k,next-6,next-6,k,next);
  }
  let seed=0;
  const roll=()=>rnd(++seed,variant+477);
  for (let tier=0;tier<12;tier++) {
    const t=tier/12, count=12-Math.floor(t*5);
    const y=-.54+1.53*t, phase=roll()*Math.PI*2;
    for(let i=0;i<count;i++) {
      const yaw=phase+(i+.49*roll())*Math.PI*2/count;
      const gap=lift ? rnd(tier*17+i,variant+542) : 1;
      const radius=(1.34*Math.pow(1-t,.84)+.06)*(.78+.36*roll())*(gap<.16 ? .58 : 1);
      const drop=(.19+.23*roll())*(1.-t)-.115*t;
      const width=radius*(.29+roll()*.24);
      const bend=roll()*.53-.265, base=y+.14*(roll()-.5);
      const light=.64+.27*t+.32*roll();
      for (let j=0;j<=4;j++) {
        const f=j/4,theta=yaw+f*bend,c=Math.cos(theta),s=Math.sin(theta);
        const half=width*[.045,.76,1.,.72,.035][j];
        const py=base-drop*f-.065*Math.sin(Math.PI*f);
        for(let side=-1;side<=1;side++) {
          const k=pos.length/3, edge=side*half*(.73+.46*roll());
          const height=py-Math.abs(edge)*(.16+.27*roll());
          pos.push(c*f*radius-s*edge,height+lift*(1.04-height),s*f*radius+c*edge);
          const n=new T.Vector3(c*.62-s*side,.61+.35*f-Math.abs(side)*.53,s*.62+c*side).normalize();
          norm.push(n.x,n.y,n.z);
          const a=light*(.34+.63*f)*(.81+.22*roll());
          col.push(a*.95,a,a*.93);
          uv.push(f,1);
          // Negative range is distinct from both scanned leaves and wood.
          twig.push(-2-f,side);
          if (j && side!==-1) idx.push(k-4,k-3,k-1,k-1,k-3,k);
        }
      }
    }
  }
  for(const [name,data,size] of [['position',pos,3],['normal',norm,3],['uv',uv,2],['uv1',twig,2],['color',col,3]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  g.setIndex(idx);
  if (source.userData.ultraTree) growthBounds(g);
  cache.set(source,g);
  return g;
}
