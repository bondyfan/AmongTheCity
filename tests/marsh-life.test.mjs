import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { MarshLife }=await import('../js/water/marsh-life/index.js');
const { survey,activity,habitats }=await import('../js/water/marsh-life/habitat.js');
const { animalAt,clearance }=await import('../js/water/marsh-life/motion.js');
const { model }=await import('../js/water/marsh-life/models.js');
const { packVertices }=await import('../js/webgpu/geometry.js');
const { PondLife }=await import('../js/water/pond-life.js');
const { Waters }=await import('../js/boating/waters.js');

const eye=new T.Vector3(33,12,43);
const camera=new T.PerspectiveCamera(166,1.8,.04,100);
camera.position.copy(eye);
camera.lookAt(eye.x,0,eye.z);
const summer={rain:0,wind:.25,cloud:.2,snow:0,bare:false,autumn:0,flakes:0,spring:0};
const noon={nightK:0,sunDir:new T.Vector3(.13,.9,.42).normalize()};
const make=(depth=.123)=>{
  const world={mappedWetlands:{at:(x,z)=>({water:10+.003*x-.002*z,depth,sx:.003,sz:-.002})}};
  return {scene:new T.Scene(),p:{pos:{x:21,z:24}},pond:new PondLife(),world,waters:{},boats:[]};
};
const frame=(play,weather=summer,preset='ultra',view=camera)=>
  play.pond.marsh.update(play,null,view,{preset},weather,noon,.05);

test('all three original models enclose volume and have valid WebGPU attributes',()=>{
  for (const kind of Object.keys(habitats)) {
    const m=model(kind);
    assert.ok(m.xyz.every(Number.isFinite) && m.normals.every(Number.isFinite));
    assert.ok(m.indices.every(k=>k<m.xyz.length/3));
    assert.equal(m.colors.length*3,m.xyz.length*4);
    for (let k=0;k<3;k++) {
      const axis=m.xyz.filter((_,i)=>i%3===k);
      assert.ok(Math.max(...axis)-Math.min(...axis)>.13);
    }
  }
});

test('stationary local shoals and feeding pockets stay within their surveyed radius over time',()=>{
  const play=make(),marsh=play.world.mappedWetlands;
  const sites=survey(play,null,eye,1,[]);
  assert.equal(sites.length,7);
  assert.deepEqual(survey(play,null,eye,1,[]),sites);
  for (const a of sites) {
    for (const b of sites) if (a!==b && (a.kind==='mosquito')===(b.kind==='mosquito'))
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>a.r+b.r);
    let min=Infinity,max=0;
    for (let k=0;k<a.count;k++) {
      let prev=animalAt(a,k,0,marsh);
      for (let step=1;step<=360;step++) {
        const p=animalAt(a,k,step/12,marsh);
        assert.ok(Math.hypot(p.x-a.x,p.z-a.z)+p.length*.59<a.r);
        if (a.kind==='mosquito') {
          assert.ok(p.y>p.water+.065 && p.y<p.water+.8 && p.length<.01);
        } else {
          assert.ok(p.y+p.length*.21<p.water && p.y-p.length*.21>p.water-a.q.depth);
          assert.ok(a.kind==='fish'?p.length<.19:p.length<.058);
        }
        const speed=Math.hypot(prev.x-p.x,prev.z-p.z)*12;
        min=Math.min(min,speed);max=Math.max(max,speed);
        prev=p;
      }
    }
    assert.ok(max>.08 && max<2.1);
    if (a.kind==='tadpole') assert.ok(min<.01 && max>.11);
  }
});

test('emerging fish do not displace a swarm and floating mats favour nearby open water',()=>{
  const play=make();
  const sites=survey(play,null,eye,1,[]);
  const insects=list=>list.filter(s=>s.kind==='mosquito').map(s=>[s.x,s.z]);
  const onlyShallows=survey(make(.05),null,eye,1,[]);
  assert.deepEqual(insects(sites),insects(onlyShallows));
  const fry=survey(make(.076),null,eye,1,[]).find(s=>s.kind==='fish');
  assert.ok(fry && fry.scale<1);
  const {x,z}=sites[0];
  const layer={group:{visible:true},pools:new Map([['duckweed',{visible:true,count:1,
    instanceMatrix:{array:new T.Matrix4().makeTranslation(x,10,z).elements}}]])};
  const next=survey(play,layer,eye,1,[]);
  assert.ok(next.filter(a=>a.kind==='fish').every(a=>Math.hypot(a.x-x,a.z-z)>.9));
  assert.deepEqual(insects(sites),insects(next));
});

test('dry, deep and disconnected pools, reed clumps, feet, jumps and passing hulls',()=>{
  assert.deepEqual(survey(make(.015),null,eye,1,[]),[]);
  assert.ok(!survey(make(.052),null,eye,1,[]).some(a=>a.kind==='fish'));
  assert.ok(!survey(make(.174),null,eye,1,[]).some(a=>a.kind==='tadpole'));
  const play=make(),[site]=survey(play,null,eye,1,[]);
  const {x,z}=site;
  const layer={group:{visible:true},pools:new Map([['reed',{visible:true,count:1,
    instanceMatrix:{array:new T.Matrix4().makeTranslation(x,10,z).elements}}]])};
  assert.ok(survey(play,layer,eye,1,[]).every(a=>Math.hypot(a.x-x,a.z-z)>a.r));
  assert.equal(clearance(play,site),1);
  play.pond.jump={x,z};
  assert.equal(clearance(play,site),0);
  play.pond.jump=null;
  play.boats.push({x:x+2,z,type:{len:6}});
  assert.equal(clearance(play,site),0);
  play.boats.length=0;play.p.pos={x,z};
  assert.equal(clearance(play,site),0);
  const at=play.world.mappedWetlands.at;
  play.world.mappedWetlands.at=(u,v)=>Math.hypot(x-u,z-v)<.18?at(u,v):null;
  assert.deepEqual(survey(play,null,eye,1,[]),[]);
});

test('larger fish use a loaded still pond triangle, rejecting streams, piers, decks and exposed soil',()=>{
  const play=make(),world=play.world;
  const w={o:[[4,40],[96,40],[96,80],[50,84],[4,80]]};
  const cell={water:[w],roads:[],paved:[]};
  world.mappedWetlands=null;
  world.city={chunkIndex:new Map([['0,0',cell]]),waterways:[]};
  world.terrain={heightAt:()=>10,ready:()=>true,tile:4800};
  world.mats={water:new T.MeshStandardMaterial()};
  const group=new T.Group();
  const g=new T.PlaneGeometry(92,40).rotateX(-Math.PI/2);
  const water=new T.Mesh(g,world.mats.water);
  water.position.set(50,9.674,60);
  group.add(water);
  world.built=new Map([['0,0',group]]);
  play.waters=new Waters(world,null);
  play.pond.sites={w};
  const fish=()=>survey(play,null,eye,1,[]).filter(s=>s.kind==='fish');
  const sites=fish();
  assert.ok(sites.length);
  for (const a of sites) {
    assert.ok(a.z>42.45 && Math.abs(a.q.water-9.674)<.00001);
    assert.ok(animalAt(a,0,2).length>.25);
  }
  const flow=play.waters.flow;
  play.waters.flow=()=>({fx:1,fz:0});
  assert.equal(fish().length,0);
  play.waters.flow=flow;
  world.piers={blocked:()=>true};
  assert.equal(fish().length,0);
  world.piers=null;
  cell.paved.push(w);
  assert.equal(fish().length,0);
  cell.paved.length=0;
  world.naturalBanks={heightAt:()=>9.62};
  assert.equal(fish().length,0);
  world.naturalBanks=null;
  world.built.clear();
  assert.equal(fish().length,0);
});

test('rain, wind, night and seasons change activity without altering rise events',()=>{
  const day=activity(summer,0),dusk=activity(summer,.48),night=activity(summer,1);
  assert.ok(day.mosquito<dusk.mosquito && night.mosquito<dusk.mosquito);
  assert.ok(day.fish>night.fish && night.tadpole<.2);
  for (const conditions of [{wind:1.55},{rain:.8},{autumn:1}])
    assert.equal(activity({...summer,...conditions},.5).mosquito,0);
  const play=make(),rise=play.pond.rise={point:{x:30,z:39},strong:true};
  assert.ok(play.pond.marsh instanceof MarshLife);
  for (let i=0;i<15;i++) frame(play);
  assert.equal(play.scene.children.length,3);
  frame(play,{...summer,rain:.98});
  assert.ok(!play.pond.marsh.batches.get('mosquito').mesh.visible);
  assert.equal(play.pond.rise,rise);
  for (const c of [{bare:true},{snow:.5},{flakes:.8}]) {
    frame(play);
    frame(play,{...summer,...c});
    assert.equal(play.scene.children.length,0);
  }
});

test('per-vertex water exit, animation, quality ceilings, stable buffers and release on streaming',()=>{
  const play=make(),life=play.pond.marsh;
  for(let i=0;i<15;i++) frame(play);
  const counts=[];
  for(const [kind,b] of life.batches) {
    assert.ok(b.count>0 && b.count<=habitats[kind].max*habitats[kind].count);
    const {mesh}=b,{position,normal}=mesh.geometry.attributes;
    const vertices=packVertices(mesh.geometry.attributes);
    assert.ok(vertices.length>0 && mesh.material.depthTest && !mesh.material.depthWrite);
    assert.equal(mesh.geometry.drawRange.count,b.form.indices.length*b.count);
    if (kind!=='mosquito') {
      for(let i=0;i<b.form.xyz.length*b.count/3;i++) {
        const water=play.world.mappedWetlands.at(position.getX(i)+eye.x,position.getZ(i)+eye.z).water;
        assert.ok(Math.abs(position.getY(i)+eye.y-water-.002)<.000002);
      }
    }
    counts.push(b.count);
    const before=position.array.slice(),direction=normal.array.slice();
    frame(play);
    assert.equal(position,mesh.geometry.attributes.position);
    assert.notDeepEqual(position.array,before);
    if (kind!=='mosquito') assert.notDeepEqual(normal.array,direction);
  }
  const sky=camera.clone();
  sky.lookAt(eye.x,30,eye.z);
  frame(play,summer,'ultra',sky);
  assert.ok([...life.batches.values()].every(b=>!b.mesh.visible && !b.count));
  for (const preset of ['high','medium','low']) {
    for (let k=0;k<14;k++) frame(play,summer,preset);
    assert.ok(life.batches.size>0);
    for (const [i,b] of [...life.batches.values()].entries()) {
      assert.ok(b.count*b.form.xyz.length<=b.mesh.geometry.attributes.position.array.length);
      if (preset==='low') assert.ok(b.count<counts[i]);
    }
  }
  frame(play,summer,'ultra',null);
  assert.equal(play.scene.children.length,0);
  frame(play);
  play.world.mappedWetlands=null;
  frame(play);
  assert.equal(play.scene.children.length,0);
  assert.equal(life.sites.length,0);
});
