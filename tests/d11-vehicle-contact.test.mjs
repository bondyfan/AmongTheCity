// Verify the vehicle solver against the triangles emitted by motorwayDressInto.
// Run with atc-heavy, node --test --test-concurrency=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootCity, loadAround } from './flow-harness.mjs';

const city = await bootCity();
const T = await import('three');
const { Terrain } = await import('../js/terrain.js');
const { barrierPlan, STRIDE, K_MEDIAN, K_RAIL } = await import('../js/mwplan.js');
const { motorwayDressInto } = await import('../js/mwdress.js');
const { barrierCollide, barrierContact } = await import('../js/mwsolid.js');
const { driveStep, kindOf, makeCarMesh } = await import('../js/vehicles.js');
const terrain = new Terrain(4800,20);
const x = -49856.2, z = -9963, key = '-416,-83';
await loadAround(city,x,z);
terrain.ensure(x,z,1500);
for (let i=0; i<1000 && terrain._pending.size; i++) await new Promise(r=>setTimeout(r,20));
const cell = city.chunkIndex.get(key);
const plan = barrierPlan(cell,key,terrain,0,city);

// The road centre that owns the mesh is one cell south of the report.
function wall(k) {
  const {v} = plan.find(r=>r.k===k && (k === K_RAIL ? r.v[4]<0 : r.v[4]>0));
  let a = 0;
  while (a+2*STRIDE<v.length && v[a+STRIDE]<x) a+=STRIDE;
  assert.ok(v[a]<=x && v[a+STRIDE]>=x);
  const b=a+STRIDE, dx=v[b]-v[a], dz=v[b+1]-v[a+1], length=Math.hypot(dx,dz);
  const tx=dx/length,tz=dz/length;
  return {x:v[a]+dx/2,z:v[a+1]+dz/2,y:(v[a+2]+v[b+2])/2,tx,tz,
    nx:k===K_RAIL ? tz : -tz,nz:k===K_RAIL ? -tx : tx};
}

function vehicle(kind, w, distance, degrees, speed=0, height=0) {
  const {len,wid}=kindOf(kind);
  const {group,wheels}=makeCarMesh(0xd23a24,kind);
  const a=degrees*Math.PI/180;
  const heading=Math.atan2(w.nx*Math.sin(a)-w.tx*Math.cos(a),w.nz*Math.sin(a)-w.tz*Math.cos(a));
  return {mesh:group,wheels,x:w.x+distance*w.nx,z:w.z+distance*w.nz,y:w.y+height,heading,
    kind,len,wid,speed,steer:0,offroad:0,_lat:0,yaw:0};
}

const world={city,terrain,
  collide:(pos,r,opts)=>barrierCollide(world,pos,r,opts),
  heightAt:()=>191.49,
};
const signed=(w,c)=>(c.x-w.x)*w.nx+(c.z-w.z)*w.nz;
const coast={gas:0,steer:0,brake:false};

// Independent measurement from the car mesh, including tyres. Cast toward
// the drawn faces starting 25 cm behind each vertex to detect penetration.
function clearance(w,c) {
  const triangles=[];
  const sink={pos:[],at(){},mark(){},fixFrom(){},quad(...p){
    const [a,b,d,e]=[0,3,6,9].map(i=>new T.Vector3().fromArray(p,i));
    if (Math.abs(signed(w,a))>.35 || Math.abs(signed(w,b))>.35 || Math.abs(a.x-w.x)>12) return;
    triangles.push([a,b,d],[a,d,e]);
  }};
  motorwayDressInto(sink,cell,key,terrain,city);
  c.mesh.position.set(c.x,c.y,c.z);
  c.mesh.rotation.y=c.heading;
  c.mesh.updateMatrixWorld(true);
  const n = new T.Vector3(w.nx,0,w.nz);
  const ray = new T.Ray(new T.Vector3(),n.clone().negate()), hit = new T.Vector3();
  let min = Infinity;
  for (const mesh of [...c.mesh.userData.hulls,...c.wheels]) {
    const p=mesh.geometry.attributes.position;
    for (let i=0;i<p.count;i++) {
      const o=ray.origin.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
      if (signed(w,o)>.6 || o.y>w.y+.91) continue;
      o.addScaledVector(n,.25);
      for (const [a,b,d] of triangles) {
        if (ray.intersectTriangle(a,b,d,false,hit)) min=Math.min(min,o.distanceTo(hit)-.25);
      }
    }
  }
  return min;
}

function clearanceAtContact(kind,w,degrees) {
  const {len,wid}=kindOf(kind);
  const h=degrees*Math.PI/180;
  const dist=len/2*Math.sin(h)+wid/2*Math.abs(Math.cos(h))+.55;
  const c=vehicle(kind,w,dist,degrees);
  // Move slowly into the face, then let the actual wall pass settle it.
  for (let i=0;i<60;i++) {
    const prev=signed(w,c);
    c.x-=.025*w.nx; c.z-=.025*w.nz;
    driveStep(c,coast,1/120,world,null);
    if (signed(w,c)>prev-.02499) return clearance(w,c);
  }
  throw new Error('No contact for '+kind+' at '+degrees);
}

test('a median owned by a neighbouring cell still stops a car on the seam',()=>{
  const w=wall(K_MEDIAN);
  const c=vehicle('octavia',w,.95,0);
  const ownerOnly={city:{chunkIndex:new Map([[key,cell]])},terrain};
  assert.equal(Math.floor(c.z/120),-84);
  const hit={};
  assert.ok(barrierContact(ownerOnly,c,hit));
  assert.ok(hit.nx*w.nx+hit.nz*w.nz>.999);
  assert.ok(hit.depth>.05 && hit.depth<.32);
});

for (const k of [K_RAIL,K_MEDIAN]) {
  const w = wall(k);
  const label = k===K_RAIL ? 'right W-beam' : 'left median';
  test(label+' holds a shallow scrape across beam joints without wrecking the car',()=>{
    for (const hz of [20,30,60,120]) {
      const car=vehicle('octavia',w,1.12,2,100/3.6);
      let touches=0;
      const ctl={gas:.5,steer:k===K_RAIL ? .4 : -.4};
      for (let i=0;i<1.5*hz;i++) {
        driveStep(car,ctl,1/hz,world);
        if (car.impactV>0) touches++;
        assert.ok(signed(w,car)>.5);
      }
      assert.ok(touches>=2,'no sustained contact at '+hz+' Hz');
      assert.ok((car.damage??0)<.01 && !car.crush?.power && !car.flatTyres);
      assert.ok(car.vGround>18);
    }
  });
  test(label+' holds the body on the visible surface at Vrbová Lhota',()=>{
    for (const kind of ['fabia','octavia','van','bus']) for (const degrees of [0,22,90,158]) {
      const initial=clearanceAtContact(kind,w,degrees);
      assert.ok(Math.abs(initial)<.025,kind+' at '+degrees+' degrees, gap '+initial);
    }
  });
  test(label+' stops oblique and square approaches at 20 Hz without tunnelling',()=>{
    for (const [kind,speed] of [['fabia',36.12],['octavia',55.56],['van',38]]) for (const angle of [22,90]) {
      const c=vehicle(kind,w,5,angle,speed);
      let impact=0;
      for (let i=0;i<12;i++) {
        driveStep(c,coast,.05,world,null);
        assert.ok(signed(w,c)>.5,kind+' crossed '+label+' at '+angle);
        impact=Math.max(impact,c.impactV);
      }
      assert.ok(impact>1);
    }
  });
  test(label+' allows bridges above and below, and a parallel car clear of the face',()=>{
    for (const level of [-6,6]) {
      const c=vehicle('octavia',w,1,90,16,level);
      assert.equal(barrierContact(world,c,{}),false);
      const crossing={...world,heightAt:()=>w.y+level};
      for (let i=0;i<7;i++) {
        driveStep(c,coast,.05,crossing,null);
        assert.equal(c.impactV,0);
      }
      assert.ok(signed(w,c)<-3);
    }
    const c=vehicle('fabia',w,1.35,0);
    driveStep(c,coast,1/60,world,null);
    assert.ok(Math.abs(signed(w,c)-1.35)<1e-5);
  });
}
