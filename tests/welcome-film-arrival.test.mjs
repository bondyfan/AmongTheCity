import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { definitions, prepare, local, worldAt, PARDUBICE } from '../js/station-layout.js';
import { freeTrack } from '../js/welcome/film/arrival/platform.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const {createShot} = await import('../js/welcome/film/arrival/index.js');
const station = prepare(definitions[1]);
const ground = (x,z) => 221 + .003*x + .002*z;
const place = (u,v) => worldAt(station,u,v);
function fixture(options={}) {
  const scene = new T.Scene(), root = new T.Group();
  scene.add(root);
  const trains = new Set();
  const ctx = {scene,trains:{trains},get camera(){throw Error('Touched live camera');}};
  const shot = createShot({ctx,root,ground,...options});
  const train = root.getObjectByName('arrival-pendolino');
  return {scene, root, trains, shot, train, cab:train.children[0]};
}

test('arrival: all seven options run on real CZ railways and film from the correct platform', () => {
  const ways = ['0_0','-1_-1','0_-1'].flatMap(id=>{
    const tile = new URL('../public/data/regions/cz/tiles/'+id+'.atc', import.meta.url);
    return decodeMap(gunzipSync(readFileSync(tile))).rails;
  });
  const segments = [];
  for (const w of ways) {
    const p = w.p.map(([x,z])=>local(station,x,z));
    for (let i=1;i<p.length;i++) segments.push([p[i-1],p[i]]);
  }
  const {shot,trains,train} = fixture();
  for (let i=0;i<7;i++) {
    const track = freeTrack(trains,null,6.6);
    const platform = PARDUBICE.platforms.find(p=>p.tracks.includes(track.number));
    for (let u=-127;u<=83;u++) {
      assert.ok(segments.some(([a,b])=>{
        const k=(u-a.u)/(b.u-a.u);
        return k>=0 && k<=1 && Math.abs(a.v+(b.v-a.v)*k-track.at(u))<.055;
      }), 'track '+track.number+' at '+u);
    }
    for (const t of [3.3,4,5,6.6]) {
      const {eye:[x,,z]} = shot.sample(t);
      const {u,v} = local(station,x,z);
      assert.ok(v>platform.v0 && v<platform.v1 && u>platform.u0 && u<platform.u1);
      assert.ok(Math.abs(v-(platform.v0+platform.v1)/2)>.65, 'clear of columns');
      assert.ok(train.visible);
      for (const car of train.children) {
        const at = local(station,car.position.x,car.position.z);
        assert.ok(Math.abs(at.v-track.at(at.u))<.09);
      }
    }
    trains.add(place(0,track.at(0)));
  }
  shot.sample(5);
  assert.equal(train.visible,false);
  trains.clear();
  shot.sample(5);
  assert.equal(train.visible,true);
  shot.dispose();
});

test('arrival: looks beyond a distant head and anticipates a train coming around a switch', () => {
  const first = freeTrack([],null,6.6);
  const tail = {mesh:{position:place(-90,first.at(-90))}};
  const existing = {...place(200,24),cars:[tail]};
  assert.notEqual(freeTrack([existing],first,6.6),first);
  const pts = [310,225,164,92].map(u=>{
    const {x,z} = place(u, u>220 ? 25 : first.at(u));
    return [x,z];
  });
  const incoming = {...place(310,25),route:{pts,cum:[0,85,146,218]},dir:1,s:0,seg:0,speed:32};
  assert.notEqual(freeTrack([incoming],first,6.6),first);
  assert.equal(freeTrack([incoming],first,1),first);
});

test('arrival: exact cut, smooth braking, fixed reduced lens and seekable private poses', () => {
  for (const reduced of [false,true]) for (const mobile of [false,true]) {
    const {root,shot,train,cab} = fixture({reduced,mobile});
    assert.equal(train.children.length,7);
    const start = shot.sample(0), last = shot.sample(3.2999);
    assert.ok(start.eye[1]>last.eye[1]);
    assert.ok(Math.hypot(start.eye[0]-25,start.eye[2]+122)<(mobile ? 200 : 240));
    const cut = shot.sample(3.3);
    assert.ok(cut.eye[1]<225 && last.eye[1]>228);
    const pose = t=>{
      const state = [shot.sample(t)];
      root.updateMatrixWorld(true);
      root.traverse(obj=>state.push(obj.matrixWorld.toArray(),obj.visible));
      return state;
    };
    const settled = pose(6.51);
    const positions = [];
    for (let i=0;i<=66;i++) {
      const t = 3.3 + i*.05;
      const view = shot.sample(t);
      for (const value of [...view.eye,...view.target,view.fov]) assert.ok(Number.isFinite(value));
      assert.ok(view.fov>=26 && view.fov<=52);
      if (reduced) assert.deepEqual(view,cut);
      positions.push(local(station,cab.position.x,cab.position.z).u);
    }
    let prev=Infinity;
    for (let i=1;i<positions.length;i++) {
      const velocity = (positions[i]-positions[i-1])/.05;
      assert.ok(velocity>=0 && velocity<=prev+.00001);
      prev=velocity;
    }
    assert.ok(positions.at(-1)-positions[0]>5 && prev===0);
    assert.deepEqual(shot.sample(0),start);
    assert.deepEqual(pose(6.51),settled);
    shot.dispose();
  }
});

test('arrival: the station name and both headlights fit a portrait screen', () => {
  const aspect = 390/844;
  for (const reduced of [false,true]) {
    const {root,shot,cab} = fixture({mobile:true,reduced});
    const camera = new T.PerspectiveCamera(50,aspect,.045,900);
    function frame(t) {
      const {eye,target,fov} = shot.sample(t);
      camera.position.fromArray(eye);
      camera.lookAt(...target);
      camera.fov = Math.min(92,fov*(1+(1-aspect/1.6)*.82));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      root.updateMatrixWorld(true);
    }
    function visible(p) {
      p.project(camera);
      assert.ok(Math.abs(p.x)<1 && Math.abs(p.y)<.9 && p.z<1, p.toArray().join(','));
    }
    frame(3.29);
    for (const x of [9,33]) visible(new T.Vector3(x,226.6,-93));
    const lamps = cab.getObjectByName('arrival-lights');
    for (let i=0;i<=33;i++) {
      frame(3.3+i/10);
      for (const z of [-.749,.749]) {
        visible(new T.Vector3(13.55,1.521,z).applyMatrix4(lamps.matrixWorld));
      }
    }
    shot.dispose();
  }
});

test('arrival: skip at construction, in flight or under the roof frees only private resources', () => {
  for (const t of [null,1,5.2]) {
    const {scene,root,shot,cab} = fixture();
    const owned = [], shared = [];
    root.traverse(o=>{
      if (o.isSkinnedMesh) {
        o.skeleton.computeBoneTexture();
        owned.push(o.geometry,o.skeleton.boneTexture,o.material);
      }
      if (o.name==='arrival-lights') owned.push(o.geometry,o.material);
      if (o.name==='Contact shadow') {
        owned.push(o.geometry);
        shared.push(o.material);
      }
    });
    assert.ok(cab.getObjectByName('strojvedoucí').getObjectByProperty('isSkinnedMesh',true));
    assert.equal(root.getObjectsByProperty('isSkinnedMesh',true).length,3);
    const shell = cab.getObjectByName('shell');
    shared.push(shell.geometry,shell.material);
    const counts = new Map();
    function count() { counts.set(this,(counts.get(this)??0)+1); }
    for (const r of [...owned,...shared]) r.addEventListener('dispose',count);
    if (t!==null) shot.sample(t);
    shot.dispose();
    shot.dispose();
    assert.equal(root.parent,scene);
    assert.equal(root.children.length,0);
    for (const r of owned) assert.equal(counts.get(r),1);
    for (const r of shared) {
      assert.ok(!counts.has(r));
      r.removeEventListener('dispose',count);
    }
  }
});

test('arrival: resident city avatars keep their surfaces and seek with private bone palettes', async t=>{
  const {GLTFLoader} = await import('../libs/GLTFLoader.js');
  const {prepareAvatar,clearPeople} = await import('../js/characters/avatars.js');
  t.after(clearPeople);
  const cast = [];
  for (const id of ['f03','m12','m08']) {
    const bytes = readFileSync(new URL('../public/assets/people/avatars/'+id+'.glb',import.meta.url));
    const {scene} = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'');
    let farMesh;
    const parts = [];
    scene.traverse(mesh=>{
      if (!mesh.isSkinnedMesh) return;
      if (mesh.name.startsWith('far')) farMesh = mesh;
      else parts.push({name:mesh.name.split('_')[1],mesh});
    });
    cast.push(prepareAvatar({scene,id,parts,farMesh,sex:id[0],family:'rocketbox',material:new T.MeshStandardMaterial()}));
  }
  const {shot,root,cab} = fixture();
  const events = [];
  const meshes = cast.map(av=>{
    const mesh = root.getObjectByName('avatar/'+av.id);
    const near = av.id==='m12' || !av.farGeometry;
    assert.equal(mesh.geometry,near ? av.geometry : av.farGeometry);
    assert.equal(mesh.material,near ? av.material : av.farMaterial);
    for (const res of [mesh.geometry,mesh.material]) res.addEventListener('dispose',()=>events.push(av.id));
    mesh.skeleton.computeBoneTexture();
    return mesh;
  });
  assert.equal(meshes[2].parent,cab.getObjectByName('strojvedoucí'));
  const palettes = time=>{
    shot.sample(time);
    return meshes.map(m=>m.skeleton.boneMatrices.slice());
  };
  const end = palettes(6.45), cut = palettes(3.3);
  for (const [i,p] of end.entries()) {
    assert.ok(p.every(Number.isFinite));
    assert.notDeepEqual(p,cut[i]);
  }
  assert.deepEqual(palettes(6.45),end);
  // The near passenger frames the train. Leave the middle of the image
  // clear of his silhouette all the way to the stop.
  const camera = new T.PerspectiveCamera(45,16/9,.045,900);
  for (let i=0;i<=33;i++) {
    const {eye,target,fov} = shot.sample(3.3+i/10);
    camera.position.fromArray(eye);
    camera.lookAt(...target);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    root.updateMatrixWorld(true);
    const shoulder = new T.Vector3(0,cast[1].rig.dims.shoulderY,0)
      .applyMatrix4(meshes[1].matrixWorld).project(camera);
    assert.ok(shoulder.x<-.62 && shoulder.x>-1.1 && Math.abs(shoulder.y)<.8, shoulder.toArray().join(','));
  }
  shot.dispose();
  assert.ok(meshes.every(m=>!m.skeleton.boneTexture));
  assert.deepEqual(events,[]);
});
