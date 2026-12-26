import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
register(new URL('./three-alias.mjs',import.meta.url));
const THREE=await import('three');
const {promenade,sampleCircuit}=await import('../js/staromak/promenade.js');
const {terraces,cafeSeats,tableOffset,chairOffset}=await import('../js/staromak/terraces.js');
const {terrace}=await import('../js/staromak/parasol.js');
const {Kit,LandmarkSink}=await import('../js/landmarkskit.js');
const {stalls,treeAt}=await import('../js/staromak/market.js');
const {pointInPolygon}=await import('../js/geo.js');
const {actors}=await import('../js/npc-impact.js');
const {squareVisitors}=await import('../js/old-town-visitors.js');
const {installDummies}=await import('../js/characters/dummy.js');

test('night routes stay on the square, outside café tables, walls and seasonal stalls',()=>{
  const plan=promenade();
  const {buildings,furniture}=JSON.parse(readFileSync(new URL('../public/data/tiles/-20_-2.json',import.meta.url)));
  const walls=buildings.filter(f=>f.o.some(([x,z])=>Math.abs(x+95620)<80 && Math.abs(z+6180)<85));
  const obstacles=furniture.filter(f=>f.k==='lamp' && Math.abs(f.p[0]+95620)<75 && Math.abs(f.p[1]+6180)<80);
  const hits=new Map();
  function check(x,z){
    const fail=k=>{if(!hits.has(k))hits.set(k,[x.toFixed(2),z.toFixed(2)]);};
    for(const f of walls)if(pointInPolygon(x-95620,z-6180,f.o))fail(f.n||'wall');
    for(const [a,b] of terraces)if(Math.hypot(x-a,z-b)<1.76)fail('café '+a);
    for(const f of obstacles)if(Math.hypot(x-95620-f.p[0],z-6180-f.p[1])<.43)fail('lamp '+f.p);
    for(const [a,b,nx,nz] of stalls){
      const u=x-a,v=z-b;
      if(Math.abs(u*nx+v*nz)<1.55 && Math.abs(u*nz-v*nx)<2.05)fail('market '+a);
    }
    if(Math.hypot(x-treeAt[0],z-treeAt[1])<2.1)fail('tree');
    if(Math.hypot(x+28.2,z+50.9)<10.9)fail('Hus');
    if(Math.hypot(x+13.85,z+11)<4.4)fail('column');
  }
  const done=new Set();
  let maxStep=0;
  for(const p of plan){
    if(p.seated)continue;
    if(!p.circuit){check(p.x,p.z);continue;}
    const c=p.circuit,key=c.route.length+'/'+c.side;
    if(done.has(key))continue;
    done.add(key);
    let last;
    for(let i=0;i<=600;i++){
      const q=sampleCircuit(c,c.route.length/c.route.speed*i/600,{});
      if(last)maxStep=Math.max(maxStep,Math.hypot(q.x-last.x,q.z-last.z));
      check(q.x,q.z);
      last=q;
    }
  }
  assert.deepEqual([...hits],[]);
  assert.ok(maxStep<.43,'step '+maxStep);
});

test('the cloth is folded, non-emissive and independent of façade lighting',()=>{
  const sink=new LandmarkSink(),k=new Kit(sink,0);
  const light=k.floodFn=()=>.61;
  terrace(k,0,0,192,6);
  assert.equal(k.floodFn,light);
  const normals=new Set();
  for(let i=0;i<sink.pos.length/3;i++){
    if(sink.pos[3*i+1]<194.25)continue;
    assert.equal(sink.uv[2*i+1],0);
    assert.equal(sink.uv1[2*i],0);
    if(sink.nrm[i*3+1]>.6)normals.add(sink.nrm[i*3].toFixed(3));
  }
  assert.ok(normals.size>=8);
  const seats=cafeSeats();
  assert.ok(seats.length>18 && seats.length<40);
  for(const {x,z,cx,cz,yaw} of seats){
    const dx=x-cx-chairOffset*Math.sin(yaw);
    const dz=z-cz-chairOffset*Math.cos(yaw);
    assert.ok(Math.abs(Math.hypot(dx,dz)-tableOffset)<.001);
  }
});

test('the animated crowd keeps actor identity across distance, impacts, density and disposal',()=>{
  installDummies({many:true});
  const scene=new THREE.Scene(),world={heightAt:()=>192.6};
  const v=squareVisitors(scene,world);
  const eye=new THREE.Vector3(-95639,236,-6163);
  const step=(peds=60)=>v.update(1,1,1/60,eye,{peds});
  for(let i=0;i<100;i++)step();
  const people=[...actors(scene)];
  assert.equal(people.length,121+promenade().length);
  const batched=()=>scene.children.filter(c=>c.name.startsWith('Chodci / ')).reduce((n,c)=>n+c.count,0);
  assert.ok(batched()>270);
  const p=people.find(p=>p.cit.state.kind==='move' && !p.mesh.parent);
  const phase=p.cit.state.phase;
  step();
  assert.notEqual(p.cit.state.phase,phase);
  eye.copy(p.mesh.position);
  step();
  assert.equal(p.mesh.parent,scene);
  eye.y+=52;
  step();
  assert.equal(p.mesh.parent,null);
  p.dead=true;
  const at=p.mesh.position.clone();
  step();
  assert.equal(p.mesh.parent,scene);
  assert.deepEqual(p.mesh.position,at);
  step(12);
  assert.ok(actors(scene).size<people.length);
  step(0);
  assert.equal(actors(scene).size,0);
  assert.equal(batched(),0);
  step();
  v.dispose();
  assert.equal(actors(scene).size,0);
  assert.equal(scene.children.length,0);
});
