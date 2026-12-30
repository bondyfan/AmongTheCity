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
function fixture(aspect=16/9,reduced=false,extended=false) {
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
  const input={ctx,root,reduced,extended,mobile:aspect<1,ground(){throw Error('Use actual floor');}};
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

for(const extended of [false,true]) test('Flight continues the dolly and pan, extended='+extended,()=>{
  const {shot,root,ctx,close}=fixture(16/9,false,extended);
  const flights=createFlights({ctx,root,ground:()=>220.22,mobile:false,reduced:false});
  try {
    const dt=.005;
    const end=extended?3:6.8;
    const before=shot.sample(end-dt), last=shot.sample(end);
    const sample=u=>flights.sample('window',u,last,null);
    assert.deepEqual(sample(0),last);
    const next=sample(dt/(extended?2.4:3.8));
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

for(const aspect of [21/9,16/9,.46]) test('Courtyard passes the fan, blind and corner at the same height '+aspect,()=>{
  const {shot,root,ctx,close}=fixture(aspect,false,true);
  try {
    const start=shot.sample(-3);
    const access=kitchenWindow(ctx),stage=access.stage,pane=access.open();
    const local=a=>stage.worldToLocal(new T.Vector3(...a));
    const centre=name=>local(root.getObjectByName(name).getWorldPosition(new T.Vector3()).toArray());
    const fan=centre('Hockey window'),blind=centre('Drawn blind');
    assert.ok(blind.z>fan.z && blind.z<pane.z && Math.abs(fan.x-blind.x)<.001);
    assert.ok(root.getObjectByName('Television'));
    let last;
    for(let i=0;i<=120;i++){
      const t=i*.05-3,view=shot.sample(t);
      const eye=local(view.eye),target=local(view.target);
      assert.ok(view.tracking && !view.interior && view.far===14);
      assert.ok(Math.abs(eye.y-pane.y+.034)<.0001 && eye.x>fan.x && eye.z<pane.z);
      if(last) {
        assert.ok(eye.distanceTo(last)<.33);
        assert.ok(eye.x>=last.x);
      }
      if(t<=-1.25 || Math.abs(t+.75)<.06) {
        const opening=t<=-1.25?fan:blind;
        const hit=eye.clone().lerp(target,(opening.x-eye.x)/(target.x-eye.x));
        assert.ok(Math.abs(hit.z-opening.z)<1.12 && Math.abs(hit.y-opening.y)<.89);
      }
      if(t>=0) {
        const hit=eye.clone().lerp(target,(pane.z-eye.z)/(target.z-eye.z));
        assert.ok(Math.abs(hit.x-pane.x)<pane.w/2 && Math.abs(hit.y-pane.y)<pane.h/2);
      }
      last=eye;
    }
    assert.deepEqual(shot.sample(-3),start);
    assert.deepEqual(ctx.camera.position.toArray(),[1,2,3]);
  } finally { close(); }
  assert.equal(root.getObjectByName('Hockey window'),undefined);
});

test('Leaving dinner continues forward and down to the cat without panning back to the fan',()=>{
  const {shot,root,ctx,close}=fixture(16/9,false,true);
  const flights=createFlights({ctx,root,ground:()=>219.9,mobile:false,reduced:false});
  try {
    const last=shot.sample(3);
    const {stage}=kitchenWindow(ctx);
    const local=a=>stage.worldToLocal(new T.Vector3(...a));
    let prev=local(last.eye), pan=-Infinity;
    for(let i=0;i<=144;i++){
      const view=flights.sample('window',i/144,last,null);
      const eye=local(view.eye), dir=local(view.target).sub(eye).normalize();
      const angle=Math.atan2(dir.x,dir.z);
      assert.ok(angle>=pan && angle>0 && angle<Math.PI);
      if(i) assert.ok(eye.x>prev.x && eye.z<prev.z && eye.y<prev.y);
      if(i===144){
        const cat=root.getObjectByName('Street tabby');
        const aim=local(cat.position.toArray()).add(new T.Vector3(0,.29,0)).sub(eye);
        assert.ok(aim.length()<1.4 && aim.normalize().dot(dir)>.995);
      }
      prev=eye;
      pan=angle;
    }
  } finally { flights.dispose(); close(); }
});

test('The lens closes in on the tabby eyes and clears on a cut or skip',()=>{
  const {shot,root,ctx,close}=fixture(16/9,false,true);
  const flights=createFlights({ctx,root,ground:()=>219.9,mobile:false,reduced:false});
  const data=ctx.camera.userData;
  try {
    const last=shot.sample(3);
    const sample=u=>flights.sample('window',u,last,null);
    sample(.5);
    assert.equal(data.pursuitFocus,undefined);
    let stop=Infinity;
    for (const step of [.56,.65,.8,.88,.95,1]) {
      const {eye,target}=sample(step);
      const origin=new T.Vector3(...eye);
      const axis=new T.Vector3(...target).sub(origin).normalize();
      const head=root.getObjectByName('Cat gaze');
      const focus=data.pursuitFocus;
      assert.ok(focus.stop<=stop && focus.stop>=2.8);
      stop=focus.stop;
      for (const x of [-.0305,.0305]) {
        const cornea=head.localToWorld(new T.Vector3(x,.006,.064));
        assert.ok(Math.abs(cornea.sub(origin).dot(axis)-focus.distance)<.031);
      }
    }
    assert.ok(data.pursuitFocus.distance>.95 && data.pursuitFocus.distance<1.15);
    assert.ok(data.pursuitFocus.mm>34 && data.pursuitFocus.mm<35);
    flights.endWindow();
    assert.equal(data.pursuitFocus,undefined);
    assert.equal(root.getObjectByName('Street tabby').visible,false);
    sample(.95);
    assert.ok(data.pursuitFocus);
  } finally { flights.dispose(); close(); }
  assert.equal(data.pursuitFocus,undefined);
});

test('mobile releases the courtyard and its camera focus after the window flight',()=>{
  const {shot,root,ctx,close}=fixture(.55,false,true);
  const flights=createFlights({ctx,root,ground:()=>219.9,mobile:true,reduced:false});
  try {
    const before = [...root.children];
    assert.ok(flights.sample('window',.95,shot.sample(3),null));
    assert.ok(root.getObjectByName('Street tabby'));
    assert.ok(ctx.camera.userData.pursuitFocus);
    flights.endWindow();
    flights.endWindow();
    assert.equal(ctx.camera.userData.pursuitFocus,undefined);
    assert.deepEqual(root.children,before);
    assert.ok(flights.prepare('station'));
  } finally { flights.dispose(); close(); }
});

test('Family sightlines clear the French balcony and its original panel returns on skip or exit',()=>{
  for(const skip of [true,false]){
    const {ctx,shot,close,m}=fixture(16/9,false,true);
    try {
      const first=shot.sample(-3);
      assert.ok(first.tracking);
      const {stage}=kitchenWindow(ctx);
      const ray=new T.Raycaster();
      function blocked(view,local){
        ctx.scene.updateMatrixWorld(true);
        const to=new T.Vector3(...local).applyMatrix4(stage.matrix);
        const eye=new T.Vector3(...view.eye);
        ray.set(eye,to.sub(eye).normalize());
        ray.far=3.45;
        return ray.intersectObject(m._shell,false).length>0;
      }
      const gran=[1.87,1.56,-.75],boy=[.69,1.18,-2.221],girl=[1.84,1.12,-1.7];
      const dinner=shot.sample(.45);
      assert.equal(blocked(dinner,gran),false);
      if(!skip){
        for(const t of [1.45,1.9,2.4,2.93]){
          const view=shot.sample(t);
          assert.equal(blocked(view,boy),false);
          assert.equal(blocked(view,girl),false);
        }
        shot.sample(3);
        kitchenWindow(ctx).restore();
        assert.equal(blocked(dinner,gran),true);
      }
      shot.dispose();
      assert.equal(blocked(dinner,gran),true);
    } finally { close(); }
  }
});

test('both soup plates clear the sofa from outside and the sofa returns with the sash',()=>{
  const {ctx,root,shot,close,house}=fixture(16/9,false,true);
  try {
    const view=shot.sample(2.4);
    ctx.scene.updateMatrixWorld(true);
    const bowls=[];
    root.traverse(o=>{if(o.name==='Soup plate') bowls.push(o);});
    assert.equal(bowls.length,2);
    const fabric=house.fixed.meshes.fabric;
    const eye=new T.Vector3(...view.eye);
    function clear(bowl) {
      const direction=bowl.localToWorld(new T.Vector3(0,.04,0)).sub(eye);
      const far=direction.length();
      const ray=new T.Raycaster(eye,direction.normalize(),0,far);
      return !ray.intersectObject(fabric,false).length;
    }
    assert.ok(bowls.every(clear));
    kitchenWindow(ctx).restore();
    assert.ok(bowls.every(b=>!clear(b)));
    shot.sample(2.4);
    assert.ok(bowls.every(clear));
  } finally { close(); }
});
