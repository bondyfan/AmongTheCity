import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Vector3, Triangle } = await import('three');
const { makeCarMesh, setCarLod, VEHICLE_KINDS, kindOf } = await import('../js/vehicles.js');
const { buildCar } = await import('../js/cardetail.js');
const { attachTrailer, updateBlink } = await import('../js/semitrailer.js');
const { resetClock, setEpoch } = await import('../js/worldclock.js');
const { WORLD_EPOCH_MS } = await import('../js/config.js');
const { turnSignal } = await import('../js/traffic-turn.js');

function phase(ms) {
  resetClock();
  setEpoch(WORLD_EPOCH_MS + ms);
}

test('indicators stay on the moving body at rest, in both LODs, on every model',()=>{
  try {
    for(const kind of VEHICLE_KINDS) {
      const {group:mesh,wheels}=makeCarMesh(0x909090,kind);
      const car={mesh,wheels,kind,ai:{},speed:0,heading:1.9};
      if(kind==='semi') attachTrailer(car);
      const {body,indicator}=mesh.userData;
      body.rotation.set(.08,0,-.055);
      body.position.y=-.09;
      for(const far of [false,true,false]) for(const side of [-1,1]) {
        setCarLod(mesh,far);
        car.blink=side;
        phase(100);
        updateBlink(car);
        mesh.updateMatrixWorld(true);
        const on=side<0 ? car._bl.L : car._bl.R;
        const off=side<0 ? car._bl.R : car._bl.L;
        assert.ok(on.every(o=>o.visible) && off.every(o=>!o.visible));
        assert.equal(on[0].parent,body);
        assert.equal(on[0].geometry,far ? indicator.far : indicator.near);
        assert.equal(on[0].scale.x,side);
        const vertices=on[0].geometry.attributes.position;
        let front=0,rear=0;
        for(let i=0;i<vertices.count;i++){
          assert.ok(vertices.getX(i)>.2,kind);
          if(vertices.getZ(i)<0) front++;
          else rear++;
        }
        assert.ok(front && (kind==='semi' ? !rear : rear),kind);
        if(kind==='semi') {
          assert.equal(on[1].parent,car._tr.grp);
          assert.equal(on[1].scale.x,side);
          on[1].geometry.computeBoundingSphere();
          assert.ok(Math.abs(on[1].geometry.boundingSphere.center.z-12.47)<.02);
        }
        phase(500);
        updateBlink(car);
        assert.ok(on.every(o=>!o.visible));
      }
      phase(100);
      car.ai=null;
      updateBlink(car);
      assert.ok(!car._bl.L[0].visible && !car._bl.R[0].visible);
    }
  } finally { resetClock(); }
});

// Measure against the actual lens triangles, independently of the size of
// the collision box. On the Combi the lamp wraps well onto the side panel.
test('Octavia Combi strips are within 12 mm of the front and rear lens surfaces',()=>{
  const shape=buildCar('octaviaCombi',kindOf('octaviaCombi'));
  const v=new Vector3(), q=new Vector3(), tri=new Triangle();
  for(const g of [shape.near,shape.far]) {
    const lamp=g.indicator.attributes.position;

    for(let i=0;i<lamp.count;i++){
      v.fromBufferAttribute(lamp,i);
      const kind=v.z<0?'head':'tail';
      let best=Infinity;
      const {index,attributes,userData}=g===shape.near ? g.detail : g[kind];
      const parts=userData.shotParts ?? [[0,attributes.position.count,kind]];
      for(const [a,b,k] of parts) {
        if(k!==kind) continue;
        for(let j=0;j<index.count;j+=3) {
          const u=index.getX(j);
          if(u<a || u>=b) continue;
          tri.setFromAttributeAndIndices(attributes.position,u,index.getX(j+1),index.getX(j+2));
          best=Math.min(best,tri.closestPointToPoint(v,q).distanceTo(v));
        }
      }
      assert.ok(best<.012,kind+' '+best);
    }
  }
});

test('a short straight link before a fork does not delay a shallow turn signal',()=>{
  function leg(x,z,X,Z,base,n) {
    const len=Math.hypot(X-x,Z-z),dx=(X-x)/len,dz=(Z-z)/len;
    return {base,e:{pts:[[x,z],[X,Z]],cum:[0,len],len,b:{deg:3},fdx:dx,fdz:dz,ldx:dx,ldz:dz,road:{n,w:8}}};
  }
  for(const side of [-1,0,1]){
    const route=[leg(0,40,0,0,0,'main'),leg(0,0,0,-3,40,'main'),leg(0,-3,side*10,-43,43,'side')];
    const p={route,ri:0,fixed:true,sR:5,laneOff:2,body:{len:4.7,r0:5,speed:11}};
    assert.equal(turnSignal({},p),0);
    p.sR=19;
    assert.equal(turnSignal({},p),side);
    p.body.speed=0;
    assert.equal(turnSignal({},p),side);
    p.ri=2; p.sR=55; p.sh=0;
    assert.equal(turnSignal({},p),0);
  }
});
