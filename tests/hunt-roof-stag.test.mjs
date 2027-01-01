import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const {Box3,Group,Ray,Triangle,Vector3}=await import('three');
const {makeAnimal,poseAnimal,disposeAnimal}=await import('../js/wildlife/models.js');
const {placement,roofSpace,rig,pose}=await import('../js/hunting/cargo-space.js');
const {restoreCargo}=await import('../js/hunting/trunk-cargo.js');
const {settleStag}=await import('../js/hunting/cargo-joints.js');
const {secure,releaseKit}=await import('../js/hunting/cargo-belts.js');
const {RANGER_RAIL,RANGER_AERIAL_Z}=await import('../js/ranger.js');
const {rockOnStart}=await import('../js/engine-start.js');
const {slideCargo}=await import('../js/hunting/cargo-physics.js');

test('a Ranger starting on a slope cannot shake a loose stag off the roof through visual tilt',t=>{
  const root=makeAnimal('stag'),animal={root,species:'stag',scale:1};
  t.after(()=>disposeAnimal(root));
  const body=new Group(),car={kind:'ranger',mesh:{userData:{body}},speed:0,heading:0,
    ignition:'running',fireAt:2000};
  poseAnimal(root,{fall:1});
  const e=placement(animal,roofSpace(car),[]);
  restoreCargo(car,e);
  const home=root.position.clone();
  // Just inside the static friction limit. The visual kick crosses the
  // limit, but the vehicle's actual resting angle has not changed.
  const limit=Math.atan(.45);
  car._gr=limit-.001;
  rockOnStart(car,body,car.fireAt+60);
  assert.ok(body.rotation.z+car._gr>limit);
  slideCargo(car,e,1/60,[e],false);
  assert.ok(root.position.equals(home));
  car._gr=limit+.02;
  slideCargo(car,e,1/60,[e],false);
  assert.ok(e.slide.moving && root.position.x<home.x,'Actual slope still affects loose cargo');
});

// Intersect the actual indexed triangles, including the edges of the belts.
// A vertex-only clearance check misses the aerial passing through a haunch.
function triangles(mesh) {
  const {geometry:g}=mesh;
  const points=Array.from({length:g.attributes.position.count},(_,i)=>
    mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld));
  const result=[];
  for(let i=0;i<g.index.count;i+=3) {
    const v=[0,1,2].map(j=>points[g.index.getX(i+j)]);
    result.push({v,box:new Box3().setFromPoints(v)});
  }
  return {points,result};
}

const ray=new Ray(),hit=new Vector3();
function crosses(a,b) {
  for(let i=0;i<3;i++) {
    ray.origin.copy(a[i]);
    ray.direction.subVectors(a[(i+1)%3],a[i]);
    if(ray.intersectTriangle(...b,false,hit) && hit.distanceToSquared(ray.origin)<=ray.direction.lengthSq()) return true;
  }
  return false;
}

function checkHardware(skin,webbing,ranger) {
  const rail=RANGER_RAIL;
  const rails=[-1,1].map(side=>new Box3().setFromCenterAndSize(
    new Vector3(side*rail.x,rail.y,.197),new Vector3(rail.width,rail.height,1.321)));
  const base=new Box3().setFromCenterAndSize(new Vector3(0,1.852,RANGER_AERIAL_Z),new Vector3(.092,.039,.092));
  const mast=new Box3().setFromCenterAndSize(new Vector3(),new Vector3(.016,.176,.016));
  const centre=new Vector3(0,1.943,.652),x=new Vector3(1,0,0),triangle=new Triangle();
  for(const {box,v} of skin.result) {
    if(ranger) {
      triangle.set(...v);
      assert.ok(!base.intersectsTriangle(triangle),'aerial base');
      for(const rail of rails) assert.ok(!rail.intersectsTriangle(triangle),'rail');
      for(const p of [triangle.a,triangle.b,triangle.c]) p.sub(centre).applyAxisAngle(x,-.497);
      assert.ok(!mast.intersectsTriangle(triangle),'aerial mast');
    }
    if(!webbing) continue;
    for(const strip of webbing.result) {
      if(!strip.box.intersectsBox(box)) continue;
      assert.ok(!crosses(v,strip.v) && !crosses(strip.v,v),'strap or buckle pierces the coat');
    }
  }
}

for(const [kind,scale] of [['ranger',.88],['ranger',1],['ranger',1.06],['compactSUV',1.06],['short4x4',1.06]]) {
  test(kind+' '+scale+': stag lies on its flank with the nose forward and the rib cage fixed in a turn',t=>{
    const root=makeAnimal('stag'),animal={root,species:'stag',scale};
    t.after(()=>disposeAnimal(root));
    const body=new Group(),car={kind,mesh:{userData:{body}},speed:0,heading:0};
    root.scale.setScalar(scale);
    poseAnimal(root,{fall:1});
    const mesh=rig(animal),bones=mesh.skeleton.bones,before=pose(animal);
    const e=placement(animal,roofSpace(car),[]);
    assert.ok(e);
    assert.deepEqual(pose(animal),before,'offering a roof placement changed the carried pose');
    restoreCargo(car,e);
    const home=root.position.clone();
    const point=i=>bones[i].getWorldPosition(new Vector3());
    const rib=point(0),neckLength=point(2).distanceTo(point(1));
    let webbing;
    function inspect(n,deceleration=0) {
      for(let i=0;i<n;i++) {
        car.speed-=deceleration/60;
        car.heading+=(car.yaw||0)/60;
        settleStag(car,e,1/60);
      }
      root.updateMatrixWorld(true);
      assert.ok(point(0).distanceTo(rib)<1e-8 && root.position.equals(home));
      assert.ok(Math.abs(point(2).distanceTo(point(1))-neckLength)<1e-8);
      assert.ok(point(2).y<rib.y-.08*scale && point(2).z<point(1).z-.45*scale);
      for(const i of [8,11,14,17]) {
        const hoof=point(i);
        assert.ok(hoof.x<rib.x-.23*scale && Math.abs(hoof.y-rib.y)<.29*scale,'folded feet');
      }
      const skin=triangles(mesh),{position,skinIndex}=mesh.geometry.attributes;
      let gap=Infinity,front=Infinity,rear=Infinity,nose=Infinity;
      for(const [i,p] of skin.points.entries()) {
        const d=p.y-e.space.topAt(p.z,p.x);
        gap=Math.min(gap,d);
        const id=skinIndex.getX(i);
        if(id===9) front=Math.min(front,d);
        if(id===15) rear=Math.min(rear,d);
        if(position.getZ(i)<-1.305) nose=Math.min(nose,p.z);
      }
      assert.ok(nose<point(2).z-.09*scale,'muzzle turned back towards the chest');
      assert.ok(gap>=-.001 && Math.min(front,rear)<.018,'roof clearance '+gap);
      if(kind==='ranger') assert.ok(Math.max(front,rear)<.021,'both legs bear weight');
      checkHardware(skin,webbing,kind==='ranger');
    }
    inspect(165);
    assert.equal(body.getObjectByName('cargo-tie-downs'),undefined);
    let count=1;
    const bag={changeEquipment(_,delta){count+=delta;return true;}};
    assert.ok(secure(e,car,bag));
    assert.equal(e.belts.parent,body);
    assert.equal(count,0);
    webbing=triangles(e.belts);
    for(const end of [-1,1]) {
      assert.ok(webbing.points.some(p=>Math.abs(p.x)<.12 && p.y>rib.y && (p.z-rib.z)*end>.13),
        'webbing must span both ends of the rib cage');
    }
    inspect(1);
    car.speed=11;
    inspect(90);
    for(const sign of [-1,1]) {
      car.yaw=.79*sign;
      inspect(19);
      inspect(29);
    }
    car.yaw=0;
    inspect(90);
    inspect(48,10.8);
    assert.ok(releaseKit(e));
    assert.equal(count,1);
    assert.equal(body.getObjectByName('cargo-tie-downs'),undefined);
  });
}
