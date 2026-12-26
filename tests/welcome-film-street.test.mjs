import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stops } from '../js/pardubice-square.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Scene, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Vector3 } = await import('three');
const { createShot } = await import('../js/welcome/film/street/index.js');
const { grip } = await import('../js/welcome/film/street/hands.js');
const { NECK, LIP, CUP_RADIUS, CUP_RIM } = await import('../js/welcome/film/street/props.js');
const { solesFor } = await import('../js/characters/sole.js');
const { GLTFLoader } = await import('../libs/GLTFLoader.js');
const { prepareAvatar, avatar, setTextureFetcher } = await import('../js/characters/avatars.js');
for (const id of ['m03','m04']) {
  const file = readFileSync(new URL('../public/assets/people/avatars/'+id+'.glb',import.meta.url));
  const {scene} = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer,'');
  const parts = [];
  scene.traverse(mesh=>{
    if (mesh.isSkinnedMesh && !mesh.name.startsWith('far')) parts.push({name:mesh.name.split('_')[1],mesh});
  });
  prepareAvatar({scene,id,parts,sex:'m',family:'rocketbox',material:new MeshStandardMaterial()});
}
const { Kit, K, LandmarkSink } = await import('../js/landmarkskit.js');
const { pernerSquare } = await import('../js/pardubice-forecourt.js');
const { solidHas } = await import('../js/landmarks.js');

const ground = (x,z) => 221+.013*x-.01*(z+108);
function fixture(options={}) {
  const root = new Group(), scene = new Scene();
  scene.add(root);
  const shot = createShot({ctx:{scene},root,ground,mobile:false,reduced:false,...options});
  const get = name => root.getObjectByName('street-'+name);
  const actor = id => {
    const mesh = get(id).children.find(m=>m.isSkinnedMesh);
    const {rig,geometry,material} = avatar(id);
    assert.equal(mesh.geometry,geometry);
    assert.equal(mesh.material,material);
    const joints = Object.fromEntries(Object.entries(rig.map).map(([k,i])=>[k,mesh.skeleton.bones[i]]));
    const gripAt = (side,kind) => {
      const {rotation,offset} = grip(rig,side,kind);
      offset.applyQuaternion(rotation.invert());
      return ()=>joints['hand'+side].localToWorld(offset.clone());
    };
    return {...joints,gripAt,d:rig.dims,mesh,id};
  };
  return { ...shot, root, scene, get, left:actor('m03'), right:actor('m04') };
}
const at = (o,x=0,y=0,z=0) => o.localToWorld(new Vector3(x,y,z));

test('The actors stand on the Perner paving and clear the mapped obstacles', () => {
  const sink = new LandmarkSink();
  pernerSquare(new Kit(sink,221));
  const obstacles = stops.map(s=>s.at);
  for (const tx of [-1,0]) {
    const data = decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+tx+'_-1.atc',import.meta.url))));
    obstacles.push(...data.trees,...data.furniture.map(f=>f.p));
  }
  const {left,right,dispose} = fixture();
  for (const bones of [left,right]) for (const foot of [bones.footL,bones.footR]) {
    const {x,z} = at(foot);
    assert.ok(Math.hypot(x-25,z+122)>25);
    for (const [u,v] of obstacles) assert.ok(Math.hypot(x-u,z-v)>2);
    let paved = false;
    for (let i=0;i<sink.pos.length;i+=9) {
      if (sink.uv[i/3*2]!==K.paving/16) continue;
      const ring=[i,i+3,i+6].map(k=>[sink.pos[k],sink.pos[k+2]]);
      if (solidHas({ring},x,z)) { paved = true; break; }
    }
    assert.ok(paved);
  }
  dispose();
});

test('Actual wrist sockets, lips, sole and jacket stay in contact during the action', t => {
  const {sample,get,left,right,dispose} = fixture();
  const feet = [left.footL,left.footR,right.footR,right.footL];
  const start = feet.map(o=>at(o));
  const glass = get('bottle'), cup = get('cup');
  const bottle = left.gripAt('R','bottle'), push = left.gripAt('L','push');
  const neck = right.gripAt('L','neck'), paper = right.gripAt('R','cup');
  const worst = {};
  const measure = (key,d,s) => { if (!worst[key] || d>worst[key].d) worst[key]={d,s}; };
  const spread = [];
  for (let i=0;i<=270;i++) {
    const s = i/60;
    sample(s);
    feet.forEach((f,j)=>{if(j!==3 || s<=2.12) measure('foot'+j,at(f).distanceTo(start[j]),s);});
    measure('bottle',bottle().distanceTo(at(glass)),s);
    measure('cup',paper().distanceTo(at(cup)),s);
    if (s>=1.02 && s<=2.04) measure('neck',neck().distanceTo(at(glass,0,NECK)),s);
    if (s>=1.76 && s<=2.04)
      measure('shoulder',push().distanceTo(at(right.chest,-.06,right.d.shoulderY-right.d.spineY-.092,-.1614)),s);
    if (s>2.65) assert.ok(neck().distanceTo(at(glass,0,NECK))>.24);
    if (s<.38) measure('lip',at(glass,0,LIP).distanceTo(at(left.head,0,.05,-.10)),s);
    if (s>4 && s<4.32) measure('rim',at(cup,CUP_RADIUS,CUP_RIM).distanceTo(at(right.head,0,.05,-.10)),s);
    spread.push(at(left.head).distanceTo(at(right.head)));
  }
  t.diagnostic(JSON.stringify(worst));
  for (const [key,{d,s}] of Object.entries(worst)) assert.ok(d<.001,key+' off by '+d+' at '+s);
  assert.ok(spread[141]-spread[114]>.22);
  assert.ok(at(right.footL).distanceTo(start[3])>.31);
  sample(2.35);
  assert.ok(at(right.footL).y-start[3].y>.07);
  dispose();
});

test('Skinned palm against actual jacket and shoe vertices against stone', t => {
  const {sample,scene,left,right,dispose} = fixture();
  const gaps = [];
  for (const mark of [1.76,1.9,2.04]) {
    sample(mark);
    scene.updateMatrixWorld(true);
    const center = left.gripAt('L','push')();
    const normal = new Vector3(0,0,1).transformDirection(right.chest.matrixWorld);
    const trace = (dir,mesh) => {
      const ray = new Raycaster(center.clone().addScaledVector(dir,-.085),dir,0,.17);
      return ray.intersectObject(mesh,false)[0]?.point;
    };
    const cloth = trace(normal,right.mesh);
    const hand = trace(normal.negate(),left.mesh);
    assert.ok(cloth && hand,'palm and coat must overlap in projection');
    gaps.push(hand.sub(cloth).dot(normal));
  }
  t.diagnostic('Cloth to palm, metres '+JSON.stringify(gaps));
  assert.ok(gaps.every(d=>Math.abs(d)<.001));
  for (const mark of [0,1.82,2.69,4.5]) {
    sample(mark);
    scene.updateMatrixWorld(true);
    for (const {mesh,id} of [left,right]) for (const sole of solesFor(avatar(id))) {
      const height = Math.min(...sole.map(i=>{
        const p = mesh.localToWorld(mesh.getVertexPosition(i,new Vector3()));
        return p.y-ground(p.x,p.z);
      }));
      assert.ok(Math.abs(height)<.006,id+' shoe offset '+height+' at '+mark);
    }
  }
  dispose();
});

test('Absolute sampling keeps faces out in landscape, portrait and reduced motion', t => {
  for (const opts of [{},{mobile:true},{reduced:true},{mobile:true,reduced:true}]) {
    const {root,sample,left,right,dispose} = fixture(opts);
    const frame = s => {
      const pose = sample(s);
      root.updateMatrixWorld(true);
      const data = [];
      root.traverse(node=>data.push(...node.matrixWorld.elements));
      return {pose,data};
    };
    const first = frame(1.81);
    const min = [Infinity,Infinity];
    for (let i=0; i<=270; i++) {
      const {eye,target,fov} = sample(i/60);
      if (opts.reduced) assert.deepEqual({eye,target,fov},first.pose);
      const aspect = opts.mobile ? 390/844 : 16/9;
      const camera = new PerspectiveCamera(fov*(1+Math.max(0,1-aspect/1.6)*.82),aspect,.05,100);
      camera.position.fromArray(eye);
      camera.lookAt(...target);
      camera.updateMatrixWorld();
      for (const [j,bones] of [left,right].entries()) {
        const p = at(bones.head,0,.09,-.10).project(camera);
        if (Math.abs(p.z)<1) min[j] = Math.min(min[j],Math.max(Math.abs(p.x),p.y));
      }
    }
    t.diagnostic(JSON.stringify({opts,min}));
    assert.ok(min.every(v=>v>1));
    assert.deepEqual(frame(1.81),first);
    dispose();
  }
});

test('An immediate skip releases only owned resources, once', () => {
  const {root,scene,dispose} = fixture();
  const outside = new Mesh();
  scene.add(outside);
  const released = [], shared = [];
  let owned = 0;
  const count = e=>shared.push(e.target);
  root.traverse(o=>{
    if (!o.isMesh) return;
    if (o.skeleton) {
      for (const obj of [o.geometry,o.material]) obj.addEventListener('dispose',count);
      o.skeleton.computeBoneTexture();
      o.skeleton.boneTexture.addEventListener('dispose',e=>released.push(e.target));
    } else {
      owned++;
      for (const obj of [o.geometry,o.material]) obj.addEventListener('dispose',()=>released.push(obj));
    }
  });
  assert.equal(owned,3);
  const av = avatar('m03'), before = av.hiUsers;
  dispose();
  dispose();
  assert.equal(root.children.length,0);
  assert.deepEqual(scene.children,[root,outside]);
  assert.equal(av.hiUsers,before-1);
  assert.equal(released.length,8);
  assert.equal(new Set(released).size,8);
  assert.deepEqual(shared,[]);
  outside.geometry.dispose();
  outside.material.dispose();
});

test('A delayed close-up texture never replaces the city atlas after skip', async t => {
  const av = avatar('m03'), tile = av.material.map;
  let resolve, releases = 0;
  av.hiUrl = 'atlas/m03.webp';
  setTextureFetcher(()=>new Promise(done=>{resolve=done;}));
  t.after(()=>{
    setTextureFetcher(null);
    av.hiUrl = null;
  });
  const {dispose} = fixture();
  const pending = av.hiWait;
  assert.equal(av.hiUsers,1);
  dispose();
  assert.equal(av.hiUsers,0);
  resolve({dispose(){releases++;}});
  await pending;
  assert.equal(releases,1);
  assert.equal(av.material.map,tile);
  assert.equal(av.hi,null);
});

test('Touch close-ups release decoded and late images without changing the crowd', async t => {
  const {createImageBitmap,fetch} = globalThis;
  const av = avatar('m04'), tile = av.material.map;
  av.meta.atlas = 'atlas/m04.webp';
  t.after(()=>{
    globalThis.fetch = fetch;
    if (createImageBitmap) globalThis.createImageBitmap = createImageBitmap;
    else delete globalThis.createImageBitmap;
    delete av.meta.atlas;
  });
  let decode, closed = 0, freed = 0;
  globalThis.fetch = async ()=>({ok:true,blob:async()=>({})});
  globalThis.createImageBitmap = ()=>new Promise(done=>{decode=done;});
  const tick = ()=>new Promise(done=>setImmediate(done));
  for (const late of [false,true]) {
    const {right,dispose} = fixture({mobile:true});
    await tick();
    if (late) dispose();
    decode({close(){closed++;}});
    await tick();
    if (!late) {
      const {material} = right.mesh;
      assert.notEqual(material,av.material);
      for (const o of [material,material.map]) o.addEventListener('dispose',()=>{freed++;});
    }
    dispose();
    assert.equal(right.mesh.material,av.material);
    assert.equal(av.material.map,tile);
  }
  assert.equal(closed,2);
  assert.equal(freed,2);
});
