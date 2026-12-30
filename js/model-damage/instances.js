import { Matrix4, Vector3 } from 'three';
import { boxHit } from '../interior-ray.js';
import { boxDistance } from './world.js';

const hidden=new Matrix4().makeScale(0,0,0);

// Static instanced architecture. A slot never moves when another pane breaks,
// so other batches, moving door leaves and independent interactions stay live.
export class InstanceWalls {
  boxes=[];
  panes=new Map();
  constructor(group,damage,prefix) {
    this.damage=damage;
    this.prefix=prefix;
    group.updateWorldMatrix(true,false);
    this.matrix=group.matrixWorld.clone();
    this.yaw=Math.atan2(this.matrix.elements[8],this.matrix.elements[0]);
  }
  add(mesh,index,{key,solid,yaw=0}) {
    const matrix=new Matrix4();
    mesh.getMatrixAt(index,matrix);
    const p=new Vector3().setFromMatrixPosition(matrix).applyMatrix4(this.matrix);
    const size=new Vector3().setFromMatrixScale(matrix);
    const b={x:p.x,y:p.y,z:p.z,hx:size.x/2,hy:size.y/2,hz:size.z/2,yaw:this.yaw+yaw,
      kind:key?'glass':'wall',mesh,index,matrix,solid};
    if(key){
      b.paneId=this.prefix+'.'+key;
      this.panes.set(b.paneId,b);
    }
    this.boxes.push(b);
  }
  connect() {
    this.off=this.damage?.add(this);
    return this;
  }
  dispose() {this.off?.();}
  restore() {
    for(const b of this.boxes)this.refresh(b);
  }
  refresh(b) {
    let broken=!!(b.paneId && this.damage.broken(b.paneId,b));
    if(!broken)for(const h of this.damage.blasts.values()){
      if(boxDistance(b,h)<=h.r){broken=true;break;}
    }
    if(broken===!!b.dead)return;
    b.dead=broken;
    if(b.solid)b.solid.broken=broken;
    b.mesh.setMatrixAt(b.index,broken?hidden:b.matrix);
    b.mesh.instanceMatrix.needsUpdate=true;
    return broken;
  }
  shot(id) {
    const b=this.panes.get(id);
    if(b)this.refresh(b);
  }
  blast(h) {
    let damaged=false;
    for(const b of this.boxes)if(boxDistance(b,h)<=h.r && this.refresh(b))damaged=true;
    return damaged;
  }
  trace(o,d,max) {
    let best;
    for(const b of this.boxes) {
      if(b.dead || Math.abs(b.x-o.x)>max+b.hx+b.hz || Math.abs(b.z-o.z)>max+b.hx+b.hz)continue;
      const hit=boxHit(b,o,d,max);
      if(hit && (!best||hit.distance<max)) {
        best=hit;best.owner=this;
        max=hit.distance;
      }
    }
    return best;
  }
}
