import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { forestRange,bedRanges,bedTypes } from '../js/forest-detail.js';
import { ground } from '../js/webgpu/ground.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { ForestFloor }=await import('../js/forest-floor.js');
const { Woodland }=await import('../js/webgpu/woodland.js');
const { climate }=await import('../js/climate.js');
const { moisture }=await import('../js/forest-habitat.js');
const { shader }=await import('../js/webgpu/shaders.js');
const { distPointToSegment }=await import('../js/geo.js');
const { trackCorners }=await import('../js/forest-track.js');

const ultra={preset:'ultra',treeDetailR:96};
const focus={x:60,z:60};
const box=(x,z,w,h=w)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const wood={o:box(-10,-10,150),t:'forest'};
function setup(t,extra={},heightAt=(x,z)=>200+.18*x-.21*z) {
  const cell={green:[wood],...extra};
  const world={terrain:{ready:()=>true,heightAt},city:{chunkIndex:new Map([['0,0',cell]])},
    built:new Map([['0,0',new T.Group()]])};
  const scene=new T.Scene(),floor=world.forest=new ForestFloor(scene,world);
  const old=climate.bare;
  climate.bare=false;
  t.after(()=>{floor.dispose();climate.bare=old;});
  return {world,scene,floor};
}
function load(floor,settings=ultra,pos=focus) {
  for(let i=0;i<180;i++) {
    floor.update(pos,settings);
    if(!floor.underwood?.queue.length)return;
  }
  assert.fail('forest patch queue failed to settle');
}
const sites=floor=>[...floor.underwood.patches.values()].flatMap(p=>p.sites);
const snapshot=floor=>Object.fromEntries([...floor.underwood.meshes].map(([key,m])=>
  [key,m.instanceMatrix.array.slice(0,16*m.count)]));

test('the existing Ultra tier and custom base honour individual limits',()=>{
  for(const s of [undefined,{}, {preset:'high'}, {preset:'low'}, {preset:'custom',customBase:'high'},
    {...ultra,trees:false},{...ultra,grass:false},{...ultra,groundDetail:false}])assert.equal(forestRange(s),0);
  assert.equal(forestRange({preset:'custom',customBase:'ultra',treeDetailR:28}),28);
  assert.equal(forestRange(ultra),42);
  assert.match(ground,/frame.wood.z<0\./);
  assert.match(shader,/min\(-frame.wood.z,limit\)/);
  assert.match(shader,/kind==35\./);
});

test('patches stream nearest first, remain stable and sit on the sloping ground',t=>{
  const {world,floor}=setup(t);
  floor.update(focus,ultra);
  const done=[...floor.underwood.patches.values()].filter(p=>p.sites);
  assert.ok(done.length>0 && done.length<=6);
  assert.ok(floor.underwood.queue.every(p=>p.d>=done[0].d));
  load(floor);
  const rows=sites(floor),meshes=floor.underwood.meshes;
  assert.ok(rows.some(s=>s.kind==='fern' && moisture(s.x,s.z)>.65));
  assert.ok(rows.some(s=>s.kind==='berry' && moisture(s.x,s.z)<.35));
  assert.ok(rows.some(s=>s.kind==='caps'));
  assert.ok(rows.some(s=>s.kind==='log'));
  assert.ok(rows.some(s=>s.kind==='stump'));
  const versions=[...meshes.values()].map(m=>m.instanceMatrix.version);
  for(let j=0;j<20;j++)floor.update({x:60+.1*j,z:60},ultra);
  assert.deepEqual([...meshes.values()].map(m=>m.instanceMatrix.version),versions);
  let triangles=0;
  for(const [key,m] of meshes) {
    assert.ok(m.count<=m.instanceMatrix.count);
    assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite));
    const a=m.instanceMatrix.array;
    triangles+=m.count*m.geometry.index.count/3;
    for(let i=0;i<m.count*16;i+=16) {
      const x=a[i+12],z=a[i+14];
      assert.ok(Math.abs(a[i+13]-world.terrain.heightAt(x,z)-.05)<.00003);
      for(const k of [i,i+8])assert.ok(Math.abs(a[k+1]-(.18*a[k]-.21*a[k+2]))<.00001);
      assert.ok(Math.hypot(x-60,z-60)<=bedRanges[bedTypes[key]]+8.001);
    }
    const sh={...T.ShaderLib.lambert,uniforms:{}};
    m.material.onBeforeCompile(sh);
    assert.equal(sh.uniforms.uReach.value,bedRanges[bedTypes[key]]);
    assert.ok(sh.vertexShader.includes('smoothstep(.68*uReach'));
  }
  assert.ok(triangles<900000);
  assert.ok(meshes.size<=8);
});

test('rendered ground triangles take precedence over a coarse height field',t=>{
  const {world,floor}=setup(t,{},()=>220);
  const g=new T.PlaneGeometry(120,120).rotateX(-Math.PI/2).translate(60,220.38,60);
  g.setAttribute('surf',new T.Float32BufferAttribute([0,0,0,0],1));
  world.built.get('0,0').add(new T.Mesh(g,new T.MeshBasicMaterial()));
  load(floor);
  const rows=sites(floor);
  assert.ok(rows.length>500 && rows.every(s=>Math.abs(s.y-220.38)<.001));
});

test('wet banks, bends, holes, rail and a new road stay clear to the outermost points',t=>{
  const r={t:'track',w:3,p:[[38,0],[39,70],[56,20],[62,119]]};
  const {world,floor}=setup(t,{roads:[r],rails:[{p:[[80,0],[80,120]]}],
    green:[{...wood,i:[box(15,35,12)]}],waterways:[{p:[[0,86],[120,86]],w:3}]});
  load(floor);
  const rows=sites(floor);
  assert.ok(rows.length>500 && rows.some(s=>s.kind==='fern' && Math.abs(s.z-86)<7));
  const tips=trackCorners(r,1.5);
  assert.ok(tips?.length);
  for(const s of rows) {
    const {x,z}=s;
    assert.ok(Math.abs(x-80)>3 && Math.abs(z-86)>1.5);
    assert.ok(x<15||x>27||z<35||z>47);
    for(let i=1;i<r.p.length;i++)
      assert.ok(distPointToSegment(x,z,...r.p[i-1],...r.p[i])>1.5+s.r);
    for(const tip of tips)assert.ok(Math.hypot(x-tip.x,z-tip.z)>tip.radius+s.r);
  }
  const cell=world.city.chunkIndex.get('0,0');
  world.city.chunkIndex.set('0,0',{...cell,roads:[{t:'primary',d:1,w:12,p:[[61,0],[61,120]]}]});
  load(floor);
  assert.ok(sites(floor).every(s=>Math.abs(s.x-61)>6+s.r));
  world.built.clear();
  floor.update(focus,ultra);
  assert.equal(floor.underwood,null);
});

test('summer, snow, high and custom swap without duplicating models or changing rock physics',t=>{
  const {scene,world,floor}=setup(t);
  load(floor,{preset:'high'});
  const rocks=floor.rocks.slice(),brush=floor.brush;
  assert.ok(brush.visible);
  const legacy=new Woodland();
  world.trunks={visitTrees(x,z,r,visit){for(let i=-6;i<7;i++)visit(x+i,z,.23,200,7,x+i,z);}};
  const update=()=>legacy.update(world,{...focus,y:201},{count:13,disc:{version:1}},ultra,climate,{nightK:0});
  update();
  assert.ok(legacy.meshes[1].count>0);
  load(floor);update();
  const summer=snapshot(floor), count=scene.children.length;
  assert.equal(legacy.meshes[1].count+legacy.meshes[2].count,0);
  assert.equal(brush.visible,false);
  assert.deepEqual(floor.rocks,rocks);
  climate.bare=true;
  load(floor);
  for(const [key,m] of floor.underwood.meshes)assert.equal(m.visible,['log','stump','moss'].includes(key) && summer[key].length>0);
  climate.bare=false;
  load(floor);
  assert.deepEqual(snapshot(floor),summer);
  load(floor,{preset:'high'});update();
  assert.ok(legacy.meshes[1].count>0 && brush.visible);
  assert.equal(floor.underwood,null);
  assert.equal(floor.batches[0].material.userData.woodland,0);
  load(floor,{preset:'custom',customBase:'ultra',treeDetailR:28});
  for(const m of floor.underwood.meshes.values())assert.ok(m.material.userData.reach.value<=28);
  load(floor);
  assert.equal(scene.children.length,count);
  assert.deepEqual(snapshot(floor),summer);
  for(const flag of ['grass','trees']) {
    load(floor,{...ultra,[flag]:false});
    assert.equal(floor.underwood,null);
    assert.equal(brush.visible,false);
  }
  floor.dispose();
  assert.equal(scene.children.length,0);
});

test('trail windrows sit outside both shoulders even on a diagonal across the origin',t=>{
  const {world,floor}=setup(t);
  const trail={t:'track',w:3,p:[[-120,25],[120,95]]};
  const cell={green:[{o:box(-128,-8,256),t:'forest'}],roads:[trail]};
  world.city.chunkIndex.set('0,0',cell);
  world.city.chunkIndex.set('-1,0',cell);
  world.built.set('-1,0',new T.Group());
  const pos={x:-.1,z:60};
  load(floor,ultra,pos);
  const first=snapshot(floor);
  const m=new T.Matrix4(),v=new T.Vector3(),count=[0,0];
  for(const [name,mesh] of floor.underwood.meshes) {
    const p=mesh.geometry.attributes.position;
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,m);
      const x=m.elements[12],z=m.elements[14];
      if(distPointToSegment(x,z,...trail.p[0],...trail.p[1])>5)continue;
      if(name==='fall')count[Number(z>60+x*70/240)]++;
      for(let j=0;j<p.count;j++) {
        v.fromBufferAttribute(p,j).applyMatrix4(m);
        assert.ok(distPointToSegment(v.x,v.z,...trail.p[0],...trail.p[1])>1.5,name);
      }
    }
  }
  assert.ok(count.every(n=>n>6));
  load(floor,ultra,{x:41,z:61});
  load(floor,ultra,pos);
  assert.deepEqual(snapshot(floor),first);
  world.built.delete('-1,0');
  load(floor,ultra,pos);
  assert.ok(sites(floor).every(s=>s.x>0));
});

test('WebGPU partitions the retained bed by location and rejects distant groups',async()=>{
  const {instanceBlocks,visibleRanges}=await import('../js/webgpu/visible-ranges.js');
  const g=new T.BoxGeometry(1,1,1),data=new Float32Array(40*60),ranges=[];
  for(let i=0;i<60;i++) {
    new T.Matrix4().makeTranslation(i<30?-100:0,0,-4).toArray(data,i*40);
    data[i*40+27]=30;
  }
  const screen=new T.Frustum().setFromProjectionMatrix(new T.PerspectiveCamera(54,16/9,.05,1600).projectionMatrix);
  const blocks=instanceBlocks(g,{size:1200,count:60},data,new T.Vector3(),40);
  assert.equal(visibleRanges(blocks,screen,null,ranges),2);
  assert.deepEqual(ranges,[30,60]);
  g.dispose();
});
