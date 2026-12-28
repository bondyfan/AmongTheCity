import { Frustum, Matrix4, Vector3 } from 'three';

export const rearMaxWidth=512;
const point=new Vector3(), local=new Matrix4(), pose=new Matrix4();

// Use the glass itself. Its bounding sphere still intersects the main
// frustum when the driver looks down at the gauges or out of a side window.
function coverage(lens,projection) {
  local.multiplyMatrices(projection,lens.matrixWorld);
  const a=lens.geometry.attributes.position;
  let left=1,right=-1,top=-1,bottom=1;
  for(let i=0;i<a.count;i++) {
    point.fromBufferAttribute(a,i).applyMatrix4(local);
    if(Math.abs(point.z)>1) continue;
    left=Math.min(left,point.x);
    right=Math.max(right,point.x);
    bottom=Math.min(bottom,point.y);
    top=Math.max(top,point.y);
  }
  return bottom<top ? Math.max(0,right-left)*.5 : 0;
}

// A third, independent region in the glass buffer. Only refresh frames
// join the visibility queries and car pools, including on the low preset.
export class RearView {
  rear=true;
  draws=[];
  frustum=new Frustum();
  matrix=new Matrix4();
  origin=new Vector3();
  forward=new Vector3();
  lens=null;

  prepare(lens,camera,projection,tier,pixels,now) {
    this.draws.length=0;
    const fraction=lens && coverage(lens,projection);
    if(!fraction) {
      this.lens=null;
      return false;
    }
    const cap=tier==='low' ? 256 : tier==='medium' ? 384 : rearMaxWidth;
    const width=Math.min(cap,Math.max(192,64*Math.ceil(fraction*pixels*1.25/64)));
    const center=point.fromBufferAttribute(lens.geometry.attributes.position,0);
    const near=lens.userData.tailZ-center.z, far=82;
    pose.copy(lens.matrixWorld).setPosition(center.applyMatrix4(lens.matrixWorld));
    if(this.lens===lens && width===this.width && now<this.next &&
        this.origin.distanceToSquared(center)<1 &&
        this.forward.dot(point.setFromMatrixColumn(pose,2))>.99955) return false;
    this.origin.setFromMatrixPosition(pose);
    this.forward.setFromMatrixColumn(pose,2);
    this.lens=lens;
    this.width=width;
    this.next=now+1000/(tier==='low' ? 15 : tier==='medium' ? 22 : 30);
    // Looking along local +Z, preserve +X on the right, exactly one
    // reflection. An off-axis vertical crop keeps the road in frame.
    // Clipping starts past the tail, even for wheels in a shared pool.
    const half=.66;
    this.matrix.set(1/half,0,0,0, 0,4/half,.057*4/half,0,
      0,0,(far+near)/(far-near),-2*near*far/(far-near), 0,0,1,0).multiply(pose.invert());
    this.frustum.setFromProjectionMatrix(this.matrix);
    // GPU instance positions are relative to the main eye. Keep the
    // large world coordinates in double precision until this translation.
    const eye=camera.position;
    this.matrix.multiply(local.makeTranslation(eye.x,eye.y,eye.z));
    return true;
  }
}
