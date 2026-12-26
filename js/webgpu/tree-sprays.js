import * as T from 'three';
import { addSprays } from '../miru-trees.js';
import { rnd } from '../treeshapes.js';

// Extend the actual outer lobes of this species and variant. In particular
// never replace a birch's white stem or the drooping edge of a willow with
// a second tree grown from an independent set of forks.
export function crownSprays(model, seed) {
  const {position,uv,aGeoN,color}=model.attributes;
  const candidates=[], tips=[], light=[];
  const point=new T.Vector3(), normal=new T.Vector3(), side=new T.Vector3();
  let step=0;
  const random=()=>rnd(seed,++step);
  for (let i=0;i<position.count;i++) {
    if (uv.getY(i)<.5) continue;
    point.fromBufferAttribute(position,i);
    normal.fromBufferAttribute(aGeoN,i);
    if (normal.dot(point)>.28) candidates.push(i);
  }
  const pos=[],norm=[],col=[],uvs=[],index=[];
  // Sample without replacement, evenly over the ordered lobes. Each shoot
  // has a tapered twig embedded in its parent and four two-sided cutouts.
  const count=Math.min(116,candidates.length);
  for (let j=0;j<count;j++) {
    const i=candidates[Math.floor((j+random())*candidates.length/count)];
    point.fromBufferAttribute(position,i);
    normal.fromBufferAttribute(aGeoN,i);
    side.set(normal.z,0,-normal.x);
    if (side.lengthSq()<.001) side.set(1,0,0);
    side.normalize().multiplyScalar(.006);
    const k=pos.length/3;
    point.addScaledVector(normal,-.115);
    for(const sign of [-1,1]) {
      pos.push(point.x+sign*side.x,point.y,point.z+sign*side.z);
    }
    point.addScaledVector(normal,.116+random()*.048);
    pos.push(point.x,point.y,point.z);
    index.push(k,k+1,k+2);
    for(let n=0;n<3;n++) {
      norm.push(normal.x,normal.y,normal.z);
      col.push(.073,.048,.029);
      uvs.push(1,0);
    }
    tips.push(point.toArray());
    light.push(.48+.56*color.getY(i));
  }
  const twig=new T.BufferGeometry();
  for (const [name,data,size] of [['position',pos,3],['normal',norm,3],['aGeoN',norm,3],['color',col,3],['uv',uvs,2]])
    twig.setAttribute(name,new T.Float32BufferAttribute(data,size));
  twig.setIndex(index);
  const g=addSprays(twig,tips,random);
  const tint=g.attributes.color;
  const perTip=(tint.count-count*3)/count;
  for(let i=count*3;i<tint.count;i++) {
    const c=tint.getY(i)*light[Math.floor((i-count*3)/perTip)];
    tint.setXYZ(i,c,c,c);
  }
  return g;
}
