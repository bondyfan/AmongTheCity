import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {X,Y,Z,worldXZ,local,maintained,replacesHotel,hotelMark,hotelLot,drive} from '../js/brezuvky/site.js';
import {WALK,INTERIOR} from '../js/config.js';
import {Terrain} from '../js/terrain.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {lotStalls}=await import('../js/parkinglots.js');
const {Brezuvky}=await import('../js/brezuvky/world.js');

function player(x,z,y=0) {
  const [a,b]=worldXZ(x,z);
  return {pos:{x:a,z:b},y:Y+y};
}
function walk(site,points,start=0) {
  let [x,z]=points[0], y=start+Y;
  for(const [tx,tz] of points.slice(1)) {
    const n=Math.ceil(Math.hypot(tx-x,tz-z)/.08);
    for(let i=1;i<=n;i++) {
      const {pos}=player(x+(tx-x)*i/n,z+(tz-z)*i/n);
      const opts={interior:true,yLo:y+INTERIOR.stepUp-.06,yHi:y+INTERIOR.headroom};
      const h=site.floor(pos.x,pos.z,y+INTERIOR.stepUp) ?? site.terrain.heightAt(pos.x,pos.z);
      const p=local(pos.x,pos.z,y);
      assert.ok(Math.abs(h-y)<=INTERIOR.stepUp,'step at '+JSON.stringify(p));
      assert.ok(!site.collide(pos,WALK.radius,opts),'blocked at '+JSON.stringify(p));
      y=h;
    }
    x=tx; z=tz;
  }
  return y-Y;
}

test('Březůvky 81, a single replacement and level ground under both wings',()=>{
  const t=new Terrain();
  assert.ok(replacesHotel({u:'hotel',o:[[140117.9,97111.4]]}));
  assert.ok(!replacesHotel({u:'hotel',o:[[140115,97111]]}));
  for(const [x,z] of [[0,0],[35,9.3],[53,17],[-5.2,-10.9],[22,10.55]]) {
    const p=worldXZ(x,z);
    assert.ok(maintained(...p));
    assert.ok(Math.abs(t.heightAt(...p)-(Y-.08))<1e-6);
  }
  assert.ok(!maintained(0,0));
  assert.ok(maintained(...worldXZ(110,-3)), 'forest rocks are excluded by the stables');
  for(let i=0;i<120;i++) {
    const x=-20+i*.1, z=5.74+(x+20)*Math.tan(.21);
    assert.ok(maintained(...worldXZ(x,z)));
    const y=drive({x,z});
    assert.ok(Number.isFinite(y) && Math.abs(y)<.04, 'continuous driveway at '+x);
  }
  const spaces=lotStalls(hotelLot);
  assert.equal(spaces.length,11);
  for(const {x,z,h} of spaces)for(const d of [-2.4,2.4]) {
    const p=local(x+d*Math.sin(h),z+d*Math.cos(h));
    assert.ok(Number.isFinite(drive(p)));
  }
});

function loadedSite() {
  const scene=new T.Scene(), terrain=new Terrain(), site=new Brezuvky(scene,terrain);
  const tick=(x,z)=>site.update(.016,player(x,z),.94);
  tick(0,5);
  assert.equal(scene.children.length,0);
  terrain.grids.set('29,20',new Int16Array(241**2).fill(3670));
  tick(0,5);
  assert.equal(site.parts.size,4);
  return {scene,site,tick};
}

const hall=[[0,-.78],[3.56,-.78],[3.56,-4.12],[9.36,-4.12]];

test('courtyard, club, pool, corridor, pavilion and atrium stay connected after eviction',()=>{
  const {site,tick}=loadedSite();
  for(const z of [5.71,8.37,11.03]) {
    for(let i=0;i<60;i++) {
      const {pos}=player(-2.2+i*.1,z);
      assert.ok(!site.collide(pos,1,{y:Y+.3}),'lower bay at '+z);
    }
  }
  assert.ok(site.collide(player(6.21,8.4).pos,.5,{y:Y+.3}), 'balcony post stops cars');
  const path=[[0,5],...hall,[18.1,-4.12],[18.1,9.34],[47.25,9.34],[35,9.34],[35,3.8]];
  walk(site,path);
  walk(site,path.slice().reverse());
  tick(1700,0);
  tick(0,5);
  walk(site,path);
  tick(1700,0);
});

test('only the upper west entrance leads directly to reception, with stairs to the club',()=>{
  const {scene,site,tick}=loadedSite();
  const approach=[[-15.1,-7.3],[-5.45,-7.3],[-3.72,-7.3]];
  assert.ok(Math.abs(walk(site,approach)-3.15)<.001);
  const upper=[...approach,[2.46,-7.3],[2.46,-4.62],[7.31,-4.62],[7.31,-5.117],[9.14,-5.117],
    [9.14,3.54],[12.25,3.54],[12.25,-4.12],[18.1,-4.12],[22.45,-4.12],[22.45,-8.1]];
  assert.equal(walk(site,upper),0);
  assert.ok(Math.abs(walk(site,upper.slice().reverse())+.08)<.001);
  const rooms=[...upper.slice(0,8),[9.14,-3.02],[15.751,-3.02],[15.751,-5.12],[18.09,-5.12],[18.09,-3.275]];
  assert.ok(Math.abs(walk(site,rooms)-6.3)<.001);
  assert.ok(Math.abs(walk(site,rooms.reverse(),6.3)+.08)<.001);
  const [wallX,wallZ]=worldXZ(3,0);
  assert.ok(site.occupied(wallX,Y+1,wallZ,.15));
  assert.ok(!site.occupied(X,Y+1,Z,.15));
  assert.deepEqual([hotelMark.x,hotelMark.z],worldXZ(-5.45,-7.3));
  assert.ok(!site.occupied(hotelMark.x,Y+4.8,hotelMark.z,.15));
  for(const [x,z,u,v,h] of [[-7,-7.3,-2,-7.3,4.65],[0,2,0,-3,1.5],[35,6,35,11,1.5]]) {
    const [a,b]=worldXZ(x,z), [cx,cz]=worldXZ(u,v);
    const eye=new T.Vector3(cx,Y+h+2,cz);
    site.clipCamera(a,Y+h,b,eye);
    const view=local(eye.x,eye.z);
    assert.ok(x<0 ? view.x<=-5.74 : x===0 ? view.z>=.29 : view.z<=7.63);
  }
  assert.doesNotMatch(site.hint(player(0,-1.38)) ?? '', /mlýn|recepce/i);
  const p=player(-3.72,-7.3,3.15);
  assert.match(site.hint(p),/Zastavit mlýn/);
  assert.ok(site.use(p));
  assert.match(site.hint(p),/Roztočit mlýn/);
  tick(300,0);
  assert.equal(site.parts.size,2);
  tick(900,0);
  assert.equal(site.parts.size,1);
  tick(1700,0);
  assert.equal(site.parts.size,0);
  assert.equal(scene.children.length,0);
  tick(0,5);
  assert.equal(scene.children.length,1);
  walk(site,upper);
  assert.match(site.hint(p),/Zastavit mlýn/);
  tick(1700,0);
});

test('two roof lamps sweep at twilight, light low clouds and fade before eviction',()=>{
  const {scene,site,tick}=loadedSite();
  const beams=[];
  scene.traverse(m=>{if(m.name==='Moulin Rouge | Červený kužel')beams.push(m);});
  assert.equal(beams.length,2);
  assert.ok(beams[0].parent.position.z< -5.6 && beams[1].parent.position.z> -5.6);
  const at=(night,low=false,d=10)=>site.update(.1,player(-d,-7.3),night,low);
  const power=()=>beams[0].material.uniforms.power.value;
  at(0);
  assert.ok(beams.every(m=>!m.visible));
  assert.equal(site.cloudLight,null);
  at(.32);
  assert.ok(power()>0 && power()<1);
  at(1);
  const rotations=beams.map(b=>b.parent.quaternion.clone());
  assert.equal(power(),1);
  assert.ok(rotations[0].angleTo(rotations[1])>.1);
  for(let i=0;i<60;i++) {
    const prev=beams.map(b=>b.parent.quaternion.clone());
    at(.91);
    beams.forEach((b,j)=>{
      assert.ok(b.visible && b.material.depthTest && !b.material.depthWrite);
      assert.ok(b.geometry.parameters.openEnded);
      assert.ok(prev[j].angleTo(b.parent.quaternion)<.055);
    });
  }
  for(const [j,b] of beams.entries()) {
    assert.ok(rotations[j].angleTo(b.parent.quaternion)>.17);
    b.updateWorldMatrix(true,false);
    const dir=new T.Vector3(0,1,0).transformDirection(b.matrixWorld);
    assert.ok(dir.y>.68);
    const c=b.getWorldPosition(new T.Vector3());
    c.addScaledVector(dir,(1350-c.y)/dir.y);
    assert.ok(site.cloudLight(c.x,c.y,c.z,170)>.15);
    assert.equal(site.cloudLight(c.x,2700,c.z,170),0);
    assert.equal(site.cloudLight(c.x+2900,c.y,c.z,170),0);
  }
  const geo=beams[0].geometry;
  at(.92,true);
  assert.ok(beams[0].geometry.attributes.position.count<geo.attributes.position.count);
  assert.equal(site.cloudLight,null);
  at(.92,false,1090);
  assert.ok(power()>0 && power()<1);
  at(.92,false,1245);
  assert.equal(power(),0);
  let released=0;
  geo.addEventListener('dispose',()=>released++);
  tick(-1700,0);
  assert.equal(released,1);
  assert.equal(scene.children.length,0);
  assert.equal(site.cloudLight,null);
  at(.92,false,1245);
  assert.equal(scene.getObjectByName('Moulin Rouge | Červený kužel').visible,false);
  tick(-1700,0);
});
