import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from 'three';
import { CHUNK } from './config.js';
import { metalRattle } from './metal-rattle.js';

// The street triangle stream is unindexed. Allocate an identity index
// only on the first hit. From then on the garden cut/repair code can
// change just the affected triangles without re-uploading the street.
export function ensureIndex(geometry) {
  if (geometry.index) return;
  const size=geometry.attributes.position.count;
  const array=size>=65535 ? new Uint32Array(size) : new Uint16Array(size);
  for (let i=0;i<size;i++) array[i]=i;
  geometry.setIndex(new BufferAttribute(array,1));
}

// Only moving metal gets a separate draw. Decode the actual worker mesh
// (including its transform), retaining the street shader's holes and rails.
function hinge(piece,nx,nz) {
  const {mesh,start,end}=piece.spans[0], {a,b}=piece;
  mesh.updateWorldMatrix(true,false);
  const attrs=mesh.geometry.attributes, geo=new BufferGeometry();
  const pivot=new Vector3((a.x+b.x)*.5,(a.y+b.y)*.5+.15,(a.z+b.z)*.5);
  const axis=new Vector3(b.x-a.x,b.y-a.y,b.z-a.z).normalize();
  if (axis.z*nx-axis.x*nz<0) axis.negate();
  const p=new Vector3(), pos=[];
  for (let i=start;i<end;i++) {
    p.fromBufferAttribute(attrs.position,i).applyMatrix4(mesh.matrixWorld).sub(pivot);
    pos.push(p.x,p.y,p.z);
  }
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  for (const name of ['normal','color','uv','surf']) {
    const attr=attrs[name], n=attr.itemSize;
    geo.setAttribute(name,new BufferAttribute(attr.array.slice(start*n,end*n),n,attr.normalized));
  }
  const flap=new Mesh(geo,mesh.material);
  flap.name='fence:metal';
  flap.position.copy(pivot);
  flap.castShadow=flap.receiveShadow=true;
  return {mesh:flap,axis};
}

// Each mapped lot has a negative ID, separate from positive building IDs.
// The marker itself is still the measured centre of the struck panel.
const lotId=(i,j)=>-1-(i+100000)*200001-(j+100000);
export class MetalFences {
  groups=new Map();
  cache=new WeakMap();
  joints=new Map();
  moving=new Map();
  cooldown=new WeakMap();
  time=0;
  sound=metalRattle;

  constructor(owner) { this.owner=owner; }

  attach(id,group) {
    const mesh=group.children.find(o=>o.userData?.metal);
    if (!mesh) return;
    let parts=this.cache.get(mesh);
    if (!parts) {
      parts=[];
      const data=mesh.userData.metal;
      for (let i=0;i<data.length;i+=10) {
        const a={x:data[i+2],y:data[i+3],z:data[i+4]}, b={x:data[i+5],y:data[i+6],z:data[i+7]};
        const piece={a,b,metalHeight:data[i+8],kind:data[i+9] ? 'iron' : 'wire',
          spans:[{mesh,start:data[i],end:data[i+1]}]};
        piece.restore=()=>{
          piece.clear=this.owner.world.gardens.contacts.segment(a.x,a.z,b.x,b.z,.078,
            Math.min(a.y,b.y),Math.max(a.y,b.y)+piece.metalHeight,this.joints);
        };
        parts.push(piece);
      }
    }
    this.owner.mount(id,parts);
    for (const p of parts) if (!p.broken && !p.clear) p.restore();
  }

  detach(id) {
    const lot=this.owner.active.get(id);
    if (lot) {
      for (const p of lot.parts) {
        p.clear?.();
        p.clear=null;
        this.finish(p);
      }
      // Intact chunks can forget the contact objects immediately. Only
      // damaged geometry needs its saved indices on a return visit.
      const mesh=lot.parts[0].spans[0].mesh;
      if (this.owner.damaged.has(id)) this.cache.set(mesh,lot.parts);
      else this.cache.delete(mesh);
      this.owner.unmount(id,lot.parts);
    }
    this.groups.delete(id);
  }

  // Nine nearby cells, independently of garden density and house LOD.
  // Never register a worker result that has not joined the actual scene.
  stream(focus) {
    const {built}=this.owner.world;
    if (!built || !focus) return;
    const cx=Math.floor(focus.x/CHUNK), cz=Math.floor(focus.z/CHUNK);
    for (const [id,g] of this.groups) {
      if (Math.abs(g.i-cx)>1 || Math.abs(g.j-cz)>1 || built.get(g.key)!==g.group) this.detach(id);
    }
    for (let i=cx-1;i<=cx+1;i++) for (let j=cz-1;j<=cz+1;j++) {
      const id=lotId(i,j);
      if (this.groups.has(id)) continue;
      const key=i+','+j, group=built.get(key);
      if (!group?.children) continue;
      this.groups.set(id,{key,i,j,group});
      this.attach(id,group);
    }
  }

  impact(car,hit,p,broken) {
    const recent=this.cooldown.get(car);
    if (recent && this.time<recent.until && (!broken || recent.broken)) return false;
    this.cooldown.set(car,{until:this.time+.32,broken});
    this.sound(car.x+hit.ax,hit.y+.8,car.z+hit.az,hit.closing,p.kind==='wire',broken);
    return true;
  }

  bend(p,hit,broken) {
    this.finish(p);
    if (this.moving.size>=24) this.finish(this.moving.keys().next().value);
    const span=p.spans[0], geo=span.mesh.geometry;
    ensureIndex(geo);
    const f=hinge(p,hit.nx,hit.nz);
    f.broken=broken;
    f.age=f.angle=0;
    f.velocity=broken ? Math.min(12,2+hit.closing*.55) : Math.min(3,hit.closing*.6);
    // A bump remains a solid panel throughout its short elastic rebound.
    // On fracture the regular fence cut owns the index until repair.
    if (!broken) {
      geo.index.array.fill(0,span.start,span.end);
      geo.index.needsUpdate=true;
    }
    this.moving.set(p,f);
    this.owner.world.scene.add(f.mesh);
  }

  finish(piece) {
    const f=this.moving.get(piece);
    if (!f) return;
    this.moving.delete(piece);
    f.mesh.removeFromParent();
    f.mesh.geometry.dispose();
    if (!f.broken) {
      const {mesh,start,end}=piece.spans[0], index=mesh.geometry.index;
      for (let i=start;i<end;i++) index.array[i]=i;
      index.needsUpdate=true;
    }
  }

  step(dt,focus) {
    this.stream(focus);
    this.time+=dt||0;
    for (const [p,f] of this.moving) {
      f.age+=dt||0;
      if (f.age>(f.broken ? 13 : .55) || (f.broken && !p.broken)) { this.finish(p); continue; }
      if (f.asleep || !dt) continue;
      if (!f.broken) f.angle=f.velocity*Math.sin(24*f.age)*Math.exp(-8*f.age)/24;
      else {
        // Gravity about the bottom rail. A small restitution lets the panel
        // slap the ground and settle instead of spinning through the road.
        f.velocity+=14.715*Math.sin(f.angle)*dt/p.metalHeight;
        f.angle+=f.velocity*dt;
        if (f.angle>1.49) {
          f.angle=1.49;
          f.velocity=-Math.min(1.15,f.velocity*.13);
          f.asleep=Math.abs(f.velocity)<.55;
        }
      }
      f.mesh.quaternion.setFromAxisAngle(f.axis,f.angle);
    }
  }

  dispose() {
    for (const id of this.groups.keys()) this.detach(id);
    for (const p of this.moving.keys()) this.finish(p);
  }
}
