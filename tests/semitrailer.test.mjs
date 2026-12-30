import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Group, Vector3, Raycaster, Color } = await import('three');
const { attachTrailer, updateTrailer, updateBlink } = await import('../js/semitrailer.js');
const { makeCarMesh, setCarLod } = await import('../js/vehicles.js');
const { resetClock, setEpoch } = await import('../js/worldclock.js');
const { WORLD_EPOCH_MS } = await import('../js/config.js');
const { carBodyData } = await import('../js/carbody-data.js');

function rig(look, color=0x5c7690) {
  const mesh = new Group();
  mesh.userData.body = new Group();
  mesh.userData.carState = {lit:true, brake:false};
  const car = {mesh, look, color, wheels:[], speed:15, heading:0};
  attachTrailer(car);
  updateTrailer(car,1/60);
  return car;
}

for(const [look,type] of [[0,'curtain'],[80,'tanker'],[112,'carrier']]) {
  test(type+' shares the articulated body, six wheels and working lights',()=>{
    const car = rig(look), {body,grp} = car._tr;
    assert.equal(car._tr.type,type);
    assert.deepEqual([car.len,car.wid],[16.5,2.55]);
    assert.equal(grp.children.length,2);
    assert.equal(rig(look+3)._tr.body.geometry,body.geometry);
    const g=body.geometry, {position, normal, cfx, cpbr} = g.attributes;
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    assert.ok(min.x> -1.281 && max.x<1.281 && min.y >= -.001 && max.y<=4.001);
    assert.ok(min.z >= -1.23 && max.z < 12.48);
    assert.ok(g.index.array instanceof Uint16Array);
    const far=g.userData.responseBaseCount;
    assert.ok(far>0 && far<g.index.count && far%3===0);
    assert.ok(g.index.count / 3 < 10000);
    assert.ok(far / 3 < 5000);
    const retained = new Set(g.index.array.subarray(0,far));
    const ranges=g.userData.shotParts;
    for(const part of ['tyre','rim']) {
      const wheels=ranges.filter(([,,k])=>k===part);
      assert.deepEqual(wheels.map(([,,,i])=>i).sort(),[4,5,6,7,8,9]);
      for(const [a,b] of wheels) assert.ok(retained.has(a) && b>a);
    }
    for(const [name,signal] of [['tail',1],['brake',2]]) {
      const [a,b]=ranges.find(([,,k])=>k===name);
      for(let i=a;i<b;i++){
        assert.ok(retained.has(i));
        assert.equal(cfx.getZ(i),signal);
        assert.ok(position.getZ(i)>12.38);
      }
    }
    const v=new Vector3();
    for(let i=0;i<position.count;i++){
      assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<1e-4);
      assert.ok(cpbr.getX(i)>0 && cpbr.getX(i)<=1 && cpbr.getY(i)>=0 && cpbr.getY(i)<=1);
    }
    car.mesh.userData.carState.brake=true;
    car.heading=.42;
    updateTrailer(car,1/60);
    assert.equal(carBodyData.get(body.material).brake,1);
    assert.ok(grp.rotation.y<0 && grp.rotation.y>-.42);
  });
}

test('front and rear indicators follow each turning rig at both detail levels',()=>{
  try {
    for (const look of [0,80,112]) {
      const {group:mesh,wheels} = makeCarMesh(0x909090,'semi');
      const car = {mesh,wheels,look,ai:{},heading:0,speed:14,kind:'semi'};
      attachTrailer(car);
      updateTrailer(car,1/60);
      car.heading = .48;
      updateTrailer(car,1/60);
      assert.ok(car._tr.grp.rotation.y < -.4);
      for (const far of [false,true]) for (const side of [-1,1]) {
        setCarLod(mesh,far);
        car.blink = side;
        resetClock();
        setEpoch(WORLD_EPOCH_MS+100);
        updateBlink(car);
        const [front,rear] = side<0 ? car._bl.L : car._bl.R;
        assert.ok(front.visible && rear.visible);
        assert.equal(front.parent,mesh.userData.body);
        assert.equal(front.geometry,far ? mesh.userData.indicator.far : mesh.userData.indicator.near);
        assert.equal(rear.parent,car._tr.grp);
        assert.equal(rear.scale.x,side);
        rear.geometry.computeBoundingSphere();
        assert.ok(Math.abs(rear.geometry.boundingSphere.center.z-12.47)<.02);
        resetClock();
        setEpoch(WORLD_EPOCH_MS+500);
        updateBlink(car);
        assert.ok(!front.visible && !rear.visible);
      }
    }
  } finally { resetClock(); }
});

test('the carrier is open between six different loads, with two levels on each bay',()=>{
  const {body}=rig(112)._tr;
  const ray = new Raycaster(new Vector3(3,0,0),new Vector3(-1,0,0));
  const paint=new Set(), {color,cfx,cpbr}=body.geometry.attributes;
  for(const z of [1.12,5.6,10.08]) {
    ray.ray.origin.z=z-.4;
    for(const y of [1.235,2.682]){
      ray.ray.origin.y=y+.542;
      const hit=ray.intersectObject(body)[0];
      assert.ok(hit && hit.point.x>.8 && hit.point.x<1);
      const i=hit.face.a;
      paint.add(new Color().fromBufferAttribute(color,i).getHex());
      assert.equal(cfx.getZ(i),0);
      ray.ray.origin.y=y+1.05;
      const window=ray.intersectObject(body)[0];
      assert.ok(window && cpbr.getZ(window.face.a)>2);
    }
  }
  assert.equal(paint.size,6);
  ray.ray.origin.set(3,3.55,3.36);
  assert.equal(ray.intersectObject(body).length,0);
});

test('the tanker narrows at its crown, the curtain is pleated and full-height',()=>{
  const ray = new Raycaster(new Vector3(3,2.49,5),new Vector3(-1,0,0));
  const t=rig(80)._tr.body, c=rig(0)._tr.body;
  assert.ok(ray.intersectObject(t)[0].point.x>1.16);
  ray.ray.origin.y=3.38;
  const shoulder=ray.intersectObject(t)[0];
  assert.ok(shoulder.point.x<.86 && shoulder.face.normal.y>.65);
  assert.ok(t.geometry.attributes.cpbr.getY(shoulder.face.a)>.7);
  const x=[];
  for(let i=0;i<18;i++) {
    ray.ray.origin.z=5+i*.065;
    x.push(ray.intersectObject(c)[0].point.x);
  }
  assert.ok(Math.min(...x)>1.18 && Math.max(...x)-Math.min(...x)>.008);
});

test('both chevrons cover the pleats and the landing feet travel retracted',()=>{
  const {body}=rig(0,0xe8e8e3)._tr;
  const ray = new Raycaster();
  for(const s of [-1,1]){
    ray.set(new Vector3(s*.95,0,1.9),new Vector3(0,1,0));
    const foot=ray.intersectObject(body)[0];
    assert.ok(foot.point.y>.4 && foot.point.y<.56);
    for(const [z,hex] of [[1.963,0xffbb27],[3.032,0xfaf8ed]]) {
      for(const h of [-.54,-.27,-.11,.11,.27,.54]){
        ray.set(new Vector3(3*s,2.69+h,z+Math.abs(h)*1.337),new Vector3(-s,0,0));
        const hit=ray.intersectObject(body)[0];
        const ink=new Color().fromBufferAttribute(body.geometry.attributes.color,hit.face.a);
        assert.equal(ink.getHex(),hex);
      }
    }
  }
});
