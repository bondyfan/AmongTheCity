import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { clothingPlaces, visits, seller } from '../js/stores/clothing.js';
import { fittingWalk, aisleClear } from '../js/stores/fitting-walk.js';
import { frontage, passage, threshold } from '../js/stores/boutique-door.js';
import { GraphicsApi } from '../js/graphics-api.js';
import { layers } from '../js/characters/clothes.js';
import { SLOT } from '../js/characters/skeletonmap.js';
import { packVertices } from '../js/webgpu/geometry.js';
import { GARMENT } from '../js/webgpu/garments.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { PerspectiveCamera, Vector3, Vector4 } = await import('three');
const { boutiqueView } = await import('../js/stores/boutique-view.js');
const { clipShopWindow } = await import('../js/stores/clothing-signs.js');
const street = clothingPlaces().find(p => p.x === 1645.4 && p.z === 880);

function walker(x, z, y = 230) {
  return { pos:{x,z}, y, heading: -.87, mesh:{position:new Vector3(x,y,z),rotation:{}}, _cit:{walk(){}} };
}

function traverse(player, door, shop) {
  const path = passage(door, player), world = { walkY: () => player.y };
  const s = fittingWalk(0, shop, path);
  visits.set(player, {world, path, s});
  const f = player.mesh.position;
  let crossings = 0;
  function step() {
    const prev = f.clone(), lastZ = s.z;
    s.step(.05);
    path.place(s);
    assert.ok(prev.distanceTo(f) < .14, 'no snap to the centre of the doorway');
    if ((lastZ > threshold) !== (s.z > threshold)) {
      assert.equal(path.open, 1);
      assert.ok(Math.abs(s.x) < door.width - .29);
      crossings++;
    }
    assert.equal(seller(player, world), shop);
    assert.equal(seller(player, {}), null);
  }
  for (let i=0; i<160 && !s.atExit; i++) step();
  assert.ok(s.atExit, 'second E can exit without any walking keys');
  assert.equal(crossings, 1);
  assert.ok(aisleClear(s.x,s.z));
  const inside = f.clone();
  assert.ok((door.x - inside.x)*Math.sin(door.yaw) + (door.z-inside.z)*Math.cos(door.yaw) > 3);
  assert.ok(path.room.inside(inside.x,null,inside.z));
  assert.ok(path.room.inside(inside.x,inside.y+1.5,inside.z));
  assert.equal(path.room.inside(inside.x,inside.y+5.2,inside.z),false);
  assert.equal(path.room.inside(path.origin.x,null,path.origin.z),false);
  player.y += 5.2;
  assert.equal(seller(player, world), null);
  player.y -= 5.2;
  s.use();
  for (let i=0; i<160 && s.phase !== 'outside'; i++) step();
  assert.equal(s.phase, 'outside');
  assert.equal(path.open, 0);
  assert.equal(crossings, 2);
  assert.ok(Math.hypot(f.x-path.origin.x, f.z-path.origin.z) < 1e-8);
  visits.delete(player);
}

test('repeated walk through a rotated facade, narrow facade and both sides of a standalone arch', () => {
  for (const yaw of [-1.57, 0, .38, Math.PI]) {
    const door = {x: 103000, z:-80300, yaw, width:.55, height:2.5};
    const p = walker(door.x+1.3*Math.sin(yaw)+1.4*Math.cos(yaw),door.z+1.3*Math.cos(yaw)-1.4*Math.sin(yaw));
    for (let i=0; i<3; i++) traverse(p,door,street);
  }
  for (const d of [-1,1]) {
    const p = walker(street.x,street.z+d);
    traverse(p,frontage({},street,p.pos),street);
  }
});

test('each Palác branch uses its own floor and actual display frontage', () => {
  for (const shop of clothingPlaces().filter(p => p.floor != null)) {
    const door = frontage({},shop,shop);
    const p = walker(door.x + Math.sin(door.yaw), door.z + Math.cos(door.yaw), 221.56+shop.floor*5.2);
    assert.ok(Math.hypot(door.x-shop.x,door.z-shop.z) < 2.5);
    traverse(p,door,shop);
  }
});

test('street camera cannot swing behind the display when walking away after exit', () => {
  const front = {position:{x:7,y:230,z:11},rotation:{y:Math.PI/2},scale:{x:1},userData:{}};
  const eye = new Vector3(5,233,10);
  clipShopWindow(8.35,231.5,11,eye,[front]);
  assert.ok(Math.abs(eye.x-7.36)<1e-6);
  eye.set(5,233,10);
  assert.ok(clipShopWindow(7.5,231.5,11,eye,[front]));
  for (const [x,y,z] of [[6,231,11],[8,236,11],[8,231,17]]) {
    eye.set(5,233,z);
    clipShopWindow(x,y,z,eye,[front]);
    assert.equal(eye.x,5);
  }
});

test('only the open door can bypass a solid wall, never a blocked approach', () => {
  const door = {x: 0, z: 0, yaw: 0, width: 1, height: 2.5};
  const player = walker(1.7, 1.1);
  const path = passage(door, player);
  const wall = {collide(p,r,band) {
    assert.ok(band.yLo > player.y && band.yHi > player.y + 1.5);
    if (p.z < r) p.z = r;
  }};
  assert.ok(path.clearApproach(wall));
  assert.equal(passage(door, walker(0, -1)).clearApproach(wall), false);
  assert.equal(path.clearApproach({collide(p,r) {if (Math.abs(p.x-.8) < r) p.x=.8+r;}}), false);
  assert.deepEqual(player.pos, {x:1.7,z:1.1});
});

test('disabling the world invalidates the old canvas anchor, keeping it active preserves both surfaces', () => {
  const graphics = new GraphicsApi({setApi(){}},()=>{});
  const game = {};
  const canvas = {parentElement:null,get isConnected(){return !!this.parentElement;},remove(){this.parentElement=null;}};
  const gl = {parentElement:game,after(c){c.parentElement=this.parentElement;}};
  graphics.backend = {canvas,render(){}};
  const frame = {renderer:{domElement:gl}};
  graphics.world(true);
  assert.ok(graphics.render(frame));
  const next = canvas;
  assert.equal(next.parentElement, game);
  graphics.world(false);
  assert.equal(next.parentElement, null);
  assert.equal(graphics.active, 'webgl');
  for (let i=0; i<5; i++) {
    graphics.world(true);
    assert.ok(graphics.render(frame));
    assert.equal(graphics.active, 'webgpu');
    assert.equal(canvas.parentElement, game);
    assert.equal(gl.parentElement, game);
  }
});

test('street rendering keeps the fitting room cut and colours without overwriting the next skeleton', async () => {
  const T = await import('three');
  const { fabric } = await import('../js/characters/fabric.js');
  const { SceneDraws, STRIDE } = await import('../js/webgpu/scene.js');
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([0,1,0,0,1.74,0],3));
  g.setAttribute('feature',new T.Uint8BufferAttribute([0,1],1));
  g.setAttribute('skinIndex',new T.Uint8BufferAttribute(new Uint8Array(8),4));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0],4));
  const packed = packVertices(g.attributes);
  assert.equal(packed[3], 0);
  assert.equal(packed[15], 1);
  const rig = { slotBone: {[SLOT.hips]:0,[SLOT.neck]:1,[SLOT.upperArmR]:2,[SLOT.handR]:3},
    worldP: [0,.9,0,0,1.5,0,-.2,0,0,-.7,0,0] };
  const body = {geometry:g, material:new T.MeshStandardMaterial(), meta:{skin:0xc98670}, rig};
  const outfit = layers(2|16|256), m = fabric(body,outfit);
  const actor = new T.SkinnedMesh(g,m);
  actor.bind(new T.Skeleton([new T.Bone()]));
  actor.skeleton.update();
  const d = new SceneDraws();
  d.boneCount = d.count = 0;
  for (const mat of [m,body.material]) d.instance(actor,g,mat,0,new T.Vector3());
  assert.equal(d.instances[27], GARMENT);
  assert.equal(d.instances[23], -1);
  assert.equal(d.instances[STRIDE + 33], 4);
  assert.equal(d.instances[STRIDE + 27], 0);
  assert.deepEqual([...d.bones.slice(16,23)], [.9,1.5,.2,.7,2,16,256].map(Math.fround));
  for (const [i,piece] of [outfit.tee,outfit.coat,outfit.legs].entries())
    assert.deepEqual([...d.bones.slice(32+4*i,35+4*i)],new T.Color(piece.color).toArray().map(Math.fround));
});

test('backing right up to the gates still returns to the original first person view', () => {
  const old = globalThis.window;
  globalThis.window = { innerWidth:390, innerHeight:844 };
  try {
    const p = walker(.42,1.3);
    const path = passage({ x:0,z:0,yaw:0,width:.55,height:2.5 },p);
    const s = fittingWalk(0,street,path);
    const cam = new PerspectiveCamera(75,390/844,.075,1200);
    cam.position.set(p.pos.x,p.y+1.55,p.pos.z);
    cam.rotation.set(-.1,p.heading,0,'YXZ');
    const eye = cam.position.clone(), rotation = cam.quaternion.clone();
    const view = boutiqueView(cam,path,{domElement:{style:{}}});
    let backed = false;
    for (let i=0; i<500 && s.phase!=='outside'; i++) {
      const prev = cam.position.clone();
      s.step(.025,0,1);
      path.place(s);
      view.move(.025,s,0);
      assert.ok(cam.position.distanceTo(prev)<.25);
      if (s.z>5.89 && s.atExit && !backed) {
        assert.ok(view.full);
        s.use();
        assert.equal(s.phase,'line');
        backed = true;
      }
    }
    assert.ok(backed);
    assert.equal(s.phase,'outside');
    assert.ok(cam.position.distanceTo(eye)<1e-6);
    assert.ok(cam.quaternion.angleTo(rotation)<1e-6);
    assert.equal(cam.near,.075);
    view.dispose();
  } finally { globalThis.window=old; }
});

test('same eye crosses the opening smoothly, scissor and presentation are restored even after a draw exception', () => {
  const old = globalThis.window;
  globalThis.window = { innerWidth:1200, innerHeight:720 };
  try {
    const p = walker(0,1.3), path = passage({ x:0,z:0,yaw:0,width:1,height:2.5 },p);
    const s = fittingWalk(0,street,path);
    const camera = new PerspectiveCamera(66,1200/720,.5,1200);
    camera.position.set(0,p.y+3.55,6);
    const origin = camera.position.clone();
    const area = new Vector4(2,3,200,100), style = {clipPath:'',zIndex:''};
    let test = false;
    const renderer = {
      domElement:{width:900,height:540,style}, getPixelRatio:()=>.75,
      getScissorTest:()=>test,setScissorTest:on=>test=on,
      getScissor:v=>v.copy(area),setScissor:(...a)=>a[0]?.isVector4 ? area.copy(a[0]) : area.set(...a),
    };
    const view = boutiqueView(camera,path,renderer);
    let partial = 0, full = 0;
    for (let i=0; i<400 && s.phase!=='outside'; i++) {
      const was = camera.position.clone();
      s.step(.025);
      view.move(.025,s,0);
      assert.ok(camera.position.distanceTo(was)<.25, JSON.stringify({i, phase:s.phase, was, eye:camera.position, z:s.z, blend:path.blend}));
      assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
      if (s.atExit) s.use();
      if (path.open) assert.throws(()=>view.draw(false,()=>{throw Error('draw');}),/draw/);
      view.draw(true,()=>{
        if (view.full) full++;
        else { partial++; assert.ok(test && area.z>0 && area.w>0); }
      });
      assert.deepEqual(area.toArray(),[2,3,200,100]);
      assert.equal(test,false);
    }
    assert.ok(full>0 && partial>0);
    assert.equal(s.phase,'outside');
    view.dispose();
    assert.ok(camera.position.equals(origin));
    assert.deepEqual(style,{clipPath:'',zIndex:''});
    assert.equal(camera.near,.5);
    assert.equal(camera.fov,66);
  } finally { globalThis.window=old; }
});
