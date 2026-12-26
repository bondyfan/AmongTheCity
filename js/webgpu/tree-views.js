import { Box3, MathUtils, Sphere, Vector3 } from 'three';
import { treeInstance } from './trees.js';

const centre = new Vector3(), half = new Vector3(), bounds = new Box3(), sphere = new Sphere();

// All instance transforms are affine. Project the half axes onto each
// world axis instead of reconstructing a matrix and moving eight corners.
function placeBounds(src,k,eye) {
  const {x,y,z}=centre;
  const cx=src[k]*x+src[k+4]*y+src[k+8]*z+src[k+12]+eye.x;
  const cy=src[k+1]*x+src[k+5]*y+src[k+9]*z+src[k+13]+eye.y;
  const cz=src[k+2]*x+src[k+6]*y+src[k+10]*z+src[k+14]+eye.z;
  const dx=Math.abs(src[k])*half.x+Math.abs(src[k+4])*half.y+Math.abs(src[k+8])*half.z;
  const dy=Math.abs(src[k+1])*half.x+Math.abs(src[k+5])*half.y+Math.abs(src[k+9])*half.z;
  const dz=Math.abs(src[k+2])*half.x+Math.abs(src[k+6])*half.y+Math.abs(src[k+10])*half.z;
  bounds.min.set(cx-dx,cy-dy,cz-dz);
  bounds.max.set(cx+dx,cy+dy,cz+dz);
}

// A pool has no fixed location. Test each real crown against each view, then
// pack contiguous ranges into the existing frame buffer, one draw per model
// per view. A tree behind the driver can still cast a shadow or be in glass.
export function collectTreePool(scene, draw, o, geometry, eye, stride, shadow, indirect, mirror) {
  const {first,count,material} = draw;
  const kind = geometry.attributes.sprayUV ? 13 : 12;
  draw.kind = kind;
  draw.boughs = !!o.geometry.userData?.spruce;
  draw.leaves = kind===13 || draw.boughs;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (!scene.treeMasks || scene.treeMasks.length<count) scene.treeMasks = new Uint8Array(count);
  const masks=scene.treeMasks;
  const live=scene.instances;
  scene.instances=scene.staging;
  scene.count=0;
  scene.batchInstances(o,geometry,material,count,eye);
  scene.instances=live;
  scene.count=first;
  const src=scene.staging;
  const band=material.userData.coppice;
  let cameraCasts=true, views=0;
  geometry.boundingBox.getCenter(centre);
  geometry.boundingBox.getSize(half).multiplyScalar(.5);
  for (let i=0,k=0; i<count; i++,k+=stride) {
    masks[i]=0;
    if (band) {
      // No matching atlas instance. Fade the whole plant in sample space
      // instead of shrinking it or displacing an adult from the near pool.
      const d2=src[k+12]**2+src[k+14]**2;
      if (d2>=band.w*band.w) continue;
      src[k+23]=d2<=band.z*band.z ? -1 : MathUtils.smoothstep(Math.sqrt(d2),band.z,band.w)-1;
      src[k+27]=kind;
    } else if (!treeInstance(src,k,eye,kind,scene.bare)) continue;
    placeBounds(src,k,eye);
    let mask=+scene.cameraView.intersectsBox(bounds);
    if (shadow && scene.shadowView.intersectsBox(bounds)) mask|=2;
    if (mask===1) cameraCasts=false;
    if (indirect && kind===12 && scene.grid.bounds.intersectsBox(bounds)) {
      // Only the dominant silhouette contributes to the coarse GI voxels.
      if (-src[k+23]>=.5) mask|=4;
    }
    if (mirror) mask|=(scene.windows.sphereMask(bounds.getBoundingSphere(sphere)) & mirror)<<3;
    masks[i]=mask;
    views|=mask;
  }
  function submit(list,bit,shareCamera=false) {
    if (!(views&bit)) return;
    const start=shareCamera ? first : scene.count;
    for (let i=0; i<count; i++) {
      if (!(masks[i]&bit) || (shareCamera && (masks[i]&1))) continue;
      const at=scene.count++*stride;
      for(let j=0;j<stride;j++) live[at+j]=src[i*stride+j];
    }
    if (scene.count>start) list.push({...draw, first:start, count:scene.count-start});
  }
  submit(scene.opaque,1);
  // Depth-only casters can start with the camera range when all its trees
  // cast. Append just the off-camera casters, keeping colour order intact.
  if (shadow) submit(scene.casters,2,cameraCasts);
  if (indirect) submit(scene.reflectors,4);
  if (mirror) for (let i=0;i<scene.windows.active.length;i++) {
    if (mirror & (1<<i)) submit(scene.windows.active[i].draws,8<<i);
  }
}
