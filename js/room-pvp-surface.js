// The downloaded citizens write their palette directly, leaving Three's
// Skeleton.bones as placeholders. A SkinnedMesh.raycast would test those
// placeholders instead of the pose submitted in webgpu/scene.js.
import { DoubleSide, MathUtils, Matrix4, Ray, Vector3 } from '../libs/three.module.js';
import { BONE } from './bodyshape.js';

export function poseSurfaces(cit) {
  const body=cit?.parts?.cluster;
  if (!body?.isSkinnedMesh) return [];
  // An unseen local player may not have had a first rendering pass yet.
  if (cit.state?.frame<0) cit.joints();
  cit.group.updateWorldMatrix(true,false);
  if (!cit.human) cit.group.updateMatrixWorld(true);
  const surfaces=[];
  for (const mesh of cit.group.children) {
    // A replacement face has its own palette and draw range. Don't hit
    // guns, props, scarves, accessories or the inactive LOD.
    if (!mesh.visible || !mesh.isSkinnedMesh || !mesh.material?.visible ||
        (mesh!==body && !mesh.geometry.attributes.feature)) continue;
    mesh.updateWorldMatrix(false,false);
    const geometry=mesh.geometry, {start,count}=geometry.drawRange;
    const avatar=mesh===body ? cit.avatar : cit.headAvatar;
    const dress=mesh.material.userData.garment;
    mesh.skeleton.update();
    surfaces.push({geometry,start,end:Math.min(start+count,geometry.index?.count ?? geometry.attributes.position.count),
      matrix:mesh.matrixWorld.clone().multiply(mesh.bindMatrixInverse), bind:mesh.bindMatrix.clone(),
      bones:mesh.skeleton.boneMatrices.slice(), head:avatar?.rig.map.head ?? BONE.head,
      cull:mesh.material.side!==DoubleSide, motion:dress?.[7] && dress.slice(32,36).some(Boolean) ? dress.slice() : null});
  }
  return surfaces;
}

// Ultra adds a glance and a torso lean after skinning (webgpu/people.js).
function turn(v,rows,k,yaw,pitch,roll) {
  const x=v.x-rows[k], y=v.y-rows[k+1], z=v.z-rows[k+2];
  const a=x*Math.cos(roll)-y*Math.sin(roll), b=x*Math.sin(roll)+y*Math.cos(roll);
  const c=b*Math.sin(pitch)+z*Math.cos(pitch);
  v.set(rows[k]+a*Math.cos(yaw)+c*Math.sin(yaw),
    rows[k+1]+b*Math.cos(pitch)-z*Math.sin(pitch),
    rows[k+2]+c*Math.cos(yaw)-a*Math.sin(yaw));
}

const v=new Vector3(), q=new Vector3();
function skin(surface) {
  const {geometry,bones,bind,motion:m}=surface;
  const {position,skinWeight,skinIndex,feature}=geometry.attributes;
  const points=new Float32Array(position.count*3);
  for (let i=0;i<position.count;i++) {
    v.fromBufferAttribute(position,i).applyMatrix4(bind);
    q.set(0,0,0);
    let sum=0;
    for (let j=0;j<4;j++) {
      // The WebGPU vertex buffer stores bytes, normalized in the shader.
      const w=Math.round(skinWeight.getComponent(i,j)*255);
      if (!w) continue;
      const k=16*skinIndex.getComponent(i,j);
      sum+=w;
      q.x+=w*(bones[k]*v.x+bones[k+4]*v.y+bones[k+8]*v.z+bones[k+12]);
      q.y+=w*(bones[k+1]*v.x+bones[k+5]*v.y+bones[k+9]*v.z+bones[k+13]);
      q.z+=w*(bones[k+2]*v.x+bones[k+6]*v.y+bones[k+10]*v.z+bones[k+14]);
    }
    q.divideScalar(sum);
    if (m) {
      const head=m[40] && feature.getX(i) && v.z>.12 ? 1 :
        MathUtils.smoothstep(v.y,m[37]-.025,m[37]+.059)*(1-MathUtils.smoothstep(Math.abs(v.x),.085,.15));
      const torso=MathUtils.smoothstep(v.y,m[36],m[36]+.28);
      turn(q,m,8,m[32]*head,m[33]*head,0);
      turn(q,m,12,0,m[34]*torso,m[35]*torso);
    }
    q.toArray(points,i*3);
  }
  return points;
}

function zone(surface,a,b,c) {
  const {feature,skinWeight,skinIndex}=surface.geometry.attributes;
  if (feature) return feature.getX(a)===1 ? 'head' : 'body';
  let weight=0;
  for (const i of [a,b,c]) for (let j=0;j<4;j++) {
    if (skinIndex.getComponent(i,j)===surface.head) weight+=skinWeight.getComponent(i,j);
  }
  return weight>1.5 ? 'head' : 'body';
}

const ray=new Ray(), inverse=new Matrix4(), a=new Vector3(), b=new Vector3(), c=new Vector3();
export function surfaceRay(surfaces,origin,direction,limit) {
  let hit;
  for (const surface of surfaces) {
    const {matrix,geometry,start,end,cull}=surface;
    const {index,attributes:{feature}}=geometry;
    inverse.copy(matrix).invert();
    ray.origin.copy(origin).applyMatrix4(inverse);
    ray.direction.copy(direction).transformDirection(inverse);
    const points=surface.points ??= skin(surface);
    for (let i=start;i+2<end;i+=3) {
      const ia=index ? index.getX(i) : i;
      // Alpha-cut hair cards contain empty pixels outside the skull.
      if (feature?.getX(ia)===2) continue;
      const ib=index ? index.getX(i+1) : i+1, ic=index ? index.getX(i+2) : i+2;
      a.fromArray(points,ia*3);
      b.fromArray(points,ib*3);
      c.fromArray(points,ic*3);
      if (!ray.intersectTriangle(a,b,c,cull,q)) continue;
      const distance=q.applyMatrix4(matrix).distanceTo(origin);
      if (distance<=limit && (!hit || distance<hit.distance))
        hit={distance,kind:zone(surface,ia,ib,ic)};
    }
  }
  return hit;
}
