import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {createShot}=await import('../js/welcome/film/kitchen/index.js');
const {kitchenWindow}=await import('../js/welcome/film/kitchen/casement.js');
const {createFlights}=await import('../js/welcome/film/flights.js');

const {readFileSync}=await import('node:fs');
const {buildingPlan,planToWorld}=await import('../js/interiors.js');
const {BuildingModel}=await import('../js/destructible.js');
const {Interiors}=await import('../js/interiorsim.js');
const {PanelHouse}=await import('../js/panel-house.js');
const {PanelVisit}=await import('../js/panel-visit.js');
const {speechAt}=await import('../js/welcome/film/kitchen/faces.js');
const {findBlock}=await import('../js/welcome/film/kitchen/flat.js');

const {gunzipSync}=await import('node:zlib');
const {decodeMap}=await import('../js/mapcodec.js');
const {stampPartyWalls}=await import('../js/partywalls.js');
const tile=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_-1.atc',import.meta.url))));
const manifest=JSON.parse(readFileSync(new URL('../public/data/regions/cz/manifest.json',import.meta.url)));
const slot=1+manifest.tiles.findIndex(t=>t.tx===tile.tx && t.tz===tile.tz);
const cell={buildings:tile.buildings.filter(f=>Math.hypot(f.o[0][0]-356,f.o[0][1]+277)<100),
  roads:tile.roads.filter(r=>r.p?.some(([x,z])=>Math.hypot(x-356,z+277)<100))};
stampPartyWalls(cell.buildings);
function fixture(aspect=16/9,reduced=false) {
  const scene=new T.Scene(), root=new T.Group();
  scene.add(root);
  const camera=new T.PerspectiveCamera(51,aspect,.5,1400);
  camera.position.set(1,2,3);
  const visit=new PanelVisit(scene);
  const sim=Object.assign(Object.create(Interiors.prototype),{
    scene,visit,models:new Map(),enabled:true,occupants:[],world:{},
    city:{chunkIndex:new Map([['2,-3',cell]])},
  });
  const f=findBlock(sim);
  assert.ok(f,'Mapped block present in the shipped ATC1 tile');
  f._id=slot*(1<<20)+tile.buildings.indexOf(f)+1;
  const p=buildingPlan(f,cell.roads,cell.buildings,219.90227615301303);
  p.cells={atlas:null,pin:[0,0]};
  const m=new BuildingModel(scene,f,p,{},{shellOnly:true});
  m.bb={minX:340,maxX:370,minZ:-300,maxZ:-251};
  m.addShell();
  const house=m.house=new PanelHouse(m,visit.ledger);
  sim.models.set(f._id,m);
  const ctx={scene,camera,world:{interiors:sim}};
  const input={ctx,root,reduced,mobile:aspect<1,ground(){throw Error('Use actual floor');}};
  const shot=createShot(input);
  const close=()=>{shot.dispose();visit.dispose();m.dispose();};
  return {ctx,root,shot,close,sim,house,m,p,visit,input};
}

function layout(batch) {
  return Object.entries(batch.meshes).filter(([,m])=>m.visible)
    .map(([k,m])=>[k,m.count,m.instanceMatrix.array.slice(0,16*m.count)]);
}

test('Mapped kitchen matches a normal PanelVisit on the very same model',()=>{
  const {shot,root,close,sim,house,m,p,visit}=fixture();
  try {
    assert.equal(house.detail,false);
    shot.sample(2.4);
    assert.ok(sim.models.get(m.f._id)===m && m.interiorBuilt && !visit.house);
    assert.equal(house.fi,1);
    const unit=house.flat, stage=root.getObjectByName('Panel flat');
    assert.equal(unit.door.num,1);
    assert.equal(unit.windows.length,2);
    const {door}=unit;
    const pos=planToWorld(p.fr,door.u+1,door.v+1.6,{});
    const cameraRoom=layout(house.home),fixtures=layout(house.fixed);
    const lamps=visit.lights.map(l=>[l.position.toArray(),l.intensity]);
    assert.ok(!root.children.some(c=>c.isLight));
    assert.ok(cameraRoom.length>5 && fixtures.length>2 && lamps[0][1]>0);
    const hob=stage.getObjectByName('Hob').getWorldPosition(new T.Vector3());
    const plate=planToWorld(p.fr,door.u+unit.span/2-1.165,door.v+.57,{});
    assert.ok(hob.distanceTo(new T.Vector3(plate.x,house.floor.y+.977,plate.z))<1e-6);
    const round=house.home.meshes.round;
    const transform=new T.Matrix4(), point=new T.Vector3();
    assert.ok(Array.from({length:round.count},(_,i)=>{
      round.getMatrixAt(i,transform);
      point.set(0,.5,0).applyMatrix4(transform);
      return point.distanceTo(hob)<.0001;
    }).some(Boolean),'Pot bottom rests on the actual burner');
    shot.dispose();
    assert.equal(house.fi,0);
    assert.ok(visit.lights.every(l=>l.intensity===0 && l.position.lengthSq()===0));
    assert.equal(house.detail,false);
    assert.equal(visit.ledger.size,0);
    assert.equal(root.children.length,0);
    m.quiet=true;
    visit.step(0,{pos,y:p.floors[1].y},sim,0);
    assert.ok(visit.house===house && visit.house.flat===unit);
    assert.deepEqual(layout(house.home),cameraRoom);
    assert.deepEqual(layout(house.fixed),fixtures);
    assert.deepEqual(visit.lights.map(l=>[l.position.toArray(),l.intensity]),lamps);
  } finally { close(); }
});

test('Early skip, occupied house and missing tile leave the player and model alone',()=>{
  const {shot,root,sim,house,m,close,input}=fixture();
  try {
    shot.dispose();
    shot.dispose();
    assert.equal(root.children.length,0);
    assert.equal(m.interiorBuilt,false);
    sim.visit.house=house;
    const occupied=createShot(input);
    assert.equal(occupied.sample(2),undefined);
    occupied.dispose();
    assert.ok(sim.visit.house===house && house.fi===0);
    sim.visit.house=null;
    sim.city.chunkIndex.clear();
    assert.equal(createShot(input),undefined);
    assert.equal(root.children.length,0);
  } finally { close(); }
});

test('Camera-only promotion releases its own shell after a mid-shot skip',()=>{
  const {sim,m,visit,shot,root,close}=fixture();
  const actions=[];
  sim.models.clear();
  sim._model=(f,force)=>{
    assert.ok(f===m.f && force);
    sim.models.set(m.f._id,m);
    sim._demote=[m];
    return m;
  };
  sim.world.hideBuilding=()=>actions.push('hide');
  sim.world.unhideBuilding=()=>actions.push('restore');
  sim._drop=id=>{assert.equal(id,m.f._id);sim.models.delete(id);};
  try {
    shot.sample(2);
    assert.ok(sim.models.get(m.f._id)===m && m.house.flat);
    assert.equal(sim._demote.length,0);
    let freed=0;
    root.getObjectByName('Goulash').geometry.addEventListener('dispose',()=>freed++);
    shot.dispose();
    shot.dispose();
    assert.equal(freed,1);
    assert.equal(sim.models.size,0);
    assert.equal(visit.ledger.size,0);
    assert.deepEqual(actions,['hide','restore']);
  } finally { close(); }
});

test('Only distance eviction of the camera house is deferred during the scan',()=>{
  const {sim,m,shot,close}=fixture();
  const removed=[];
  sim.prefetch=true;
  sim._scanT=0;
  sim._stale=()=>false;
  const drop=sim._drop=id=>removed.push(id);
  const scan=sim.update=function(dt,focus) {
    this._drop(m.f._id);
    this._drop(9);
    if(!focus) throw Error('interrupted');
    return dt;
  };
  try {
    shot.sample(2);
    assert.equal(sim.update(.05,{}),.05);
    assert.deepEqual(removed,[9]);
    assert.throws(()=>sim.update(.05),/interrupted/);
    assert.equal(sim._drop,drop);
    assert.deepEqual(removed,[9,9]);
    sim._stale=()=>true;
    sim.update(.05,{});
    assert.deepEqual(removed,[9,9,m.f._id,9]);
    shot.dispose();
    assert.equal(sim.update,scan);
    assert.equal(sim._drop,drop);
  } finally { close(); }
});

test('Actual f02 knuckles surround the wooden handle throughout the lift',async t=>{
  const {GLTFLoader}=await import('../libs/GLTFLoader.js');
  const {prepareAvatar,clearPeople,setPeopleReady}=await import('../js/characters/avatars.js');
  const {setCatalog}=await import('../js/characters/cast.js');
  const cast=JSON.parse(readFileSync(new URL('../public/assets/people/manifest.json',import.meta.url))).avatars;
  const f=cast.find(e=>e.id==='f02');
  const bytes=readFileSync(new URL('../public/assets/people/'+f.file,import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
  const parts=[];
  scene.traverse(mesh=>{
    if(mesh.isSkinnedMesh && !mesh.name.startsWith('far')) parts.push({name:mesh.name.split('_')[1],mesh});
  });
  const av=prepareAvatar({scene,parts,id:f.id,sex:f.sex,material:new T.MeshStandardMaterial()});
  setCatalog([f]);
  setPeopleReady(true);
  t.after(()=>{clearPeople();setCatalog([]);});
  const {shot,root,close}=fixture();
  try {
    shot.sample(0);
    const body=root.getObjectByName('gran');
    let mesh;
    body.traverse(o=>{if(o.geometry===av.geometry) mesh=o;});
    assert.ok(mesh?.isSkinnedMesh);
    const spoon=root.getObjectByName('Wooden spoon');
    const point=id=>{
      const i=av.rig.names.indexOf('Bip01_R_Finger'+id);
      const skin=new T.Matrix4().fromArray(mesh.skeleton.boneMatrices,16*i);
      const p=new T.Vector3().fromArray(av.rig.worldP,3*i).applyMatrix4(skin);
      return spoon.worldToLocal(mesh.localToWorld(p));
    };
    for(let i=0;i<34;i++) {
      shot.sample(i/10);
      const grip=point(2).lerp(point(22),.5);
      assert.ok(Math.hypot(grip.x,grip.z)<.018 && grip.y>.165 && grip.y<.282,
        'middle finger around shaft at '+i/10+' s, '+grip.toArray());
    }
  } finally { close(); }
});

test('Speech, stops and response times use the central soundtrack clock',()=>{
  for(const [who,a,b,vowel] of [['gran',1.65,3.25,2.53],['boy',3.65,4.55,3.77],['girl',4.95,5.95,5.72]]) {
    assert.equal(speechAt(who,a-.01),0);
    assert.ok(speechAt(who,vowel)>.8);
    assert.equal(speechAt(who,b),0);
  }
  assert.equal(speechAt('boy',4.02),0);
  assert.equal(speechAt('boy',4.3),0);
});

for(const [aspect,reduced] of [[16/9,false],[.46,false],[.46,true]]) {
  test('Repeatable stove and a view through the actual open window '+aspect+' '+reduced,()=>{
    const {shot,root,ctx,close}=fixture(aspect,reduced);
    try {
      const first=shot.sample(1.02), stage=root.getObjectByName('Panel flat');
      const spoon=stage.getObjectByName('Wooden spoon');
      const spoonPose=spoon.quaternion.clone();
      const pane=kitchenWindow(ctx).open();
      assert.ok(pane && stage.getObjectByName('Open sash').visible);
      const lastZ={};
      for(let frame=0;frame<=68;frame++) {
        const t=frame*.1, view=shot.sample(t);
        const eye=stage.worldToLocal(new T.Vector3().fromArray(view.eye));
        assert.ok([...view.eye,...view.target,view.fov].every(Number.isFinite));
        assert.ok(eye.y>1 && eye.y<2 && eye.z<pane.z && eye.z>-7.8);
        const target=stage.worldToLocal(new T.Vector3().fromArray(view.target));
        assert.ok(target.z>pane.z);
        // The last camera move intentionally looks past the jamb.
        if(t<=6.05 || reduced) {
          const hit=eye.clone().lerp(target,(pane.z-eye.z)/(target.z-eye.z));
          assert.ok(Math.abs(hit.x-pane.x)<pane.w/2-.03 && Math.abs(hit.y-pane.y)<pane.h/2-.03,
            'Sight line meets the opening at '+t);
        }
        if(t<3.41) assert.ok(eye.z<stage.getObjectByName('gran').position.z || t<2.08);
        else for(const who of ['boy','girl']) {
          const kid=stage.getObjectByName(who);
          assert.ok(kid.position.z>pane.z,who+' inside the apartment at '+t);
          if(lastZ[who]) assert.ok(Math.abs(lastZ[who]-kid.position.z)<.33);
          lastZ[who]=kid.position.z;
        }
      }
      assert.ok(Math.abs(lastZ.boy+2.221)<.04 && Math.abs(lastZ.girl+1.702)<.04);
      assert.deepEqual(shot.sample(1.02),first);
      assert.ok(spoonPose.angleTo(spoon.quaternion)<1e-6);
      assert.deepEqual(ctx.camera.position.toArray(),[1,2,3]);
      assert.equal(ctx.camera.fov,51);
    } finally { close(); }
  });
}

test('The flight leaves the real flat on the same mark and continues its dolly and pan',()=>{
  const {shot,root,ctx,close}=fixture();
  const flights=createFlights({ctx,root,ground:()=>220.22,mobile:false,reduced:false});
  try {
    const dt=.005;
    const before=shot.sample(6.8-dt), last=shot.sample(6.8);
    const sample=u=>flights.sample('window',u,last,null);
    assert.deepEqual(sample(0),last);
    const next=sample(dt/3.8);
    const vec=a=>new T.Vector3(...a);
    const aim=v=>vec(v.target).sub(vec(v.eye)).normalize();
    const velocity=(a,b)=>vec(b.eye).sub(vec(a.eye)).divideScalar(dt);
    assert.ok(velocity(before,last).distanceTo(velocity(last,next))<.08);
    const turn=(a,b)=>aim(b).sub(aim(a)).divideScalar(dt);
    assert.ok(turn(before,last).distanceTo(turn(last,next))<.08);
    assert.equal(next.interior,false);
    assert.ok(Math.abs(next.fov-last.fov)<.05);
  } finally { flights.dispose(); close(); }
  assert.equal(kitchenWindow(ctx),undefined);
});
