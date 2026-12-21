import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import { rng } from './seeded.js';

const axis = new Vector3(), offset = new Vector3(), vertical = new Vector3(0,1,0);
const MAX_FRAGMENTS = 36;

// Copy only detached vertices. A flying piece can outlive its original
// street batch when the camera moves or the player switches quality.
function extract(spans) {
  const pos=[], colors=[], indices=[], p=new Vector3();
  for (const {mesh,start,end} of spans) {
    if (end<=start) continue;
    mesh.updateWorldMatrix(true,false);
    const {index,attributes:{position,color}}=mesh.geometry;
    const remap=new Map();
    for (let i=start;i<end;i++) {
      const k=index.getX(i);
      if (!remap.has(k)) {
        remap.set(k,pos.length/3);
        p.fromBufferAttribute(position,k).applyMatrix4(mesh.matrixWorld);
        pos.push(p.x,p.y,p.z);
        colors.push(color.getX(k),color.getY(k),color.getZ(k));
      }
      indices.push(remap.get(k));
    }
  }
  if (!indices.length) return;
  const g=new BufferGeometry();
  const box=new Box3().setFromArray(pos);
  const center=box.getCenter(new Vector3());
  for (let i=0;i<pos.length;i+=3) {
    pos[i]-=center.x; pos[i+1]-=center.y; pos[i+2]-=center.z;
  }
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  // Sample the directional extremes of the actual shape so diagonal
  // rails do not settle on an empty corner of their bounding box.
  const feet=[];
  for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) {
    let best=-Infinity, n=0;
    for (let i=0;i<pos.length;i+=3) {
      const d=x*pos[i]+y*pos[i+1]+z*pos[i+2];
      if (d>best) { best=d; n=i; }
    }
    feet.push(new Vector3().fromArray(pos,n));
  }
  return {g,center,feet};
}

export class FenceFragments {
  live=[];
  constructor(world) { this.world=world; }

  launch(piece,vx,vz,closing) {
    const {a,b,spans,kind}=piece;
    const random=rng(Math.round(a.x*1049+b.z*2371));
    const groups=[];
    // Separate the masonry from the infill. Wooden runs also come apart
    // along the rails, never by slicing arbitrary triangles in half.
    if (piece.joints?.length) {
      const span=spans[0];
      let start=span.start;
      for (const end of [...piece.joints,span.end]) {
        if (end>start) groups.push([{mesh:span.mesh,start,end}]);
        start=end;
      }
    } else {
      const stone=spans.filter(x=>x.name==='stone');
      if (stone.length) groups.push(stone);
      groups.push(spans.filter(x=>x.name!=='stone'));
    }
    for (let i=0;i<groups.length;i++) {
      const pieceGeometry=extract(groups[i]);
      if (!pieceGeometry) continue;
      const {g,center,feet}=pieceGeometry;
      this.skin ??= new MeshLambertMaterial({vertexColors:true,side:DoubleSide});
      const mesh=new Mesh(g,this.skin);
      mesh.name='fence:fragment';
      mesh.position.copy(center);
      mesh.castShadow=mesh.receiveShadow=true;
      const heavy=kind==='pier'||(i===0 && groups.length>1);
      const speed=Math.max(1,Math.hypot(vx,vz));
      const f=(heavy ? .24 : .54)*(.8+random()*.42)*Math.min(1,24/speed);
      const lateral=(random()-.5)*Math.min(8,closing*.42);
      const lift=Math.min(1,closing/16)*(heavy ? 1.3+random() : 3.4+random()*2);
      const v=new Vector3(vx*f+vz*lateral/speed,lift,vz*f-vx*lateral/speed);
      const spin=new Vector3(v.z,.6-random()*1.2,-v.x).normalize().multiplyScalar((heavy?2.6:4.7)+random()*2);
      const inertia=Math.max(.035,feet.reduce((sum,p)=>sum+p.lengthSq(),0)/24);
      if (this.live.length>=MAX_FRAGMENTS) this.drop(0);
      this.live.push({mesh,v,spin,feet,inertia,age:0});
      this.world.scene.add(mesh);
    }
  }

  drop(i) {
    const [{mesh}]=this.live.splice(i,1);
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }

  step(dt,focus) {
    for (let i=this.live.length-1;i>=0;i--) {
      const f=this.live[i], {mesh,v,spin,feet,inertia}=f, p=mesh.position;
      f.age+=dt||0;
      if (f.age>13 || (focus && Math.hypot(p.x-focus.x,p.z-focus.z)>90)) {
        this.drop(i);
        continue;
      }
      if (!dt || f.asleep) continue;
      let remaining=Math.min(.1,dt);
      while (remaining>1e-6) {
        const h=Math.min(remaining,1/100);
        remaining-=h;
        v.y-=9.81*h;
        p.addScaledVector(v,h);
        // A loose slat can strike another wall before falling to the
        // ground. Use a small centre probe while it is still travelling.
        if (f.age>.06 && v.x*v.x+v.z*v.z>1 && this.world.collide) {
          const x=p.x,z=p.z;
          if (this.world.collide(p,.105,{y:p.y,yLo:p.y-.09,yHi:p.y+.09})) {
            const dx=p.x-x,dz=p.z-z;
            const dot=dx*v.x+dz*v.z;
            if (dot<0) {
              const reaction=1.27*dot/(dx*dx+dz*dz);
              v.x-=reaction*dx; v.z-=reaction*dz;
              spin.multiplyScalar(.72);
            }
          }
        }
        const speed=spin.length();
        if (speed>.001) mesh.rotateOnWorldAxis(axis.copy(spin).normalize(),speed*h);
        const ground=this.world.terrain.heightAt(p.x,p.z);
        let bottom=Infinity;
        for (const foot of feet) {
          axis.copy(foot).applyQuaternion(mesh.quaternion);
          if (axis.y<bottom) { bottom=axis.y; offset.copy(axis); }
        }
        if (p.y+bottom>ground+.04) continue;
        p.y=ground+.04-bottom;
        const normalSpeed=v.y+spin.z*offset.x-spin.x*offset.z;
        if (normalSpeed<0) {
          const impulse=-1.24*normalSpeed/(1+(offset.x**2+offset.z**2)/inertia);
          v.y+=impulse;
          spin.addScaledVector(axis.crossVectors(offset,vertical),impulse/inertia);
          const drag=Math.max(0,1-impulse*.53/Math.max(.01,Math.hypot(v.x,v.z)));
          v.x*=drag; v.z*=drag;
          spin.multiplyScalar(.84);
        }
        if (f.age>1 && (v.lengthSq()+inertia*spin.lengthSq()<.045 || f.age>5)) { f.asleep=true; break; }
      }
    }
  }

  dispose() {
    while (this.live.length) this.drop(this.live.length-1);
    this.skin?.dispose();
  }
}
