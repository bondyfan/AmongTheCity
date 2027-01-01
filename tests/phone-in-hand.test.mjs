import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { Handheld } = await import('../js/phone-in-hand.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { makeHuman } = await import('../js/characters/human.js');
const { makeArms } = await import('../js/first-person/arms.js');
const { drawPhone } = await import('../js/dashboard-phone.js');
const people = installDummies();

for (const av of people) test('walking grip, camera transfer and interruptions on '+av.id, t => {
  const local = makeHuman(av, {}, {near:true}), peer = makeHuman(av, {}, {near:true});
  t.after(()=>{ local.dispose(); peer.dispose(); });
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(), root = new T.Group();
  scene.add(local.group, peer.group, root);
  const player = {_cit:local, mesh:local.group, walkT:0, speed:2};
  const phone = {isOpen:true, display:document.createElement('canvas'), revision:1};
  const device = new Handheld(), interiors = {traceImpact:()=>null};
  const views = {root, rig:makeArms(root)};
  views.rig.dress(local);
  const xyz = new T.Vector3(), z = new T.Vector3(), before = new T.Vector3();
  for (let frame=0; frame<92; frame++) {
    player.walkT += .05;
    local.walk(player.walkT, 1, 0, player.speed);
    device.advance(1/60,true,true);
    device.pose(phone,player,null,camera,interiors);
    local.pose(frame);
    scene.updateMatrixWorld(true);
    const {mesh,glass} = device.device;
    assert.equal(mesh.parent, local.parts.handR);
    assert.ok(!peer.state.phoneGrip && !peer.parts.handR.children.length);
    assert.equal(glass.material.map.image,phone.display);
    mesh.getWorldPosition(xyz);
    assert.ok(Number.isFinite(xyz.length()));
    if (frame>30) {
      assert.ok(xyz.z < -.20 && xyz.y > 1, xyz.toArray().join(','));
      assert.ok(mesh.getWorldDirection(z).z>.75);
      assert.ok(xyz.distanceTo(before)<.10);
    }
    before.copy(xyz);
  }
  device.pose(phone,player,views,camera,interiors);
  assert.equal(local.state.phoneGrip,null);
  assert.equal(scene.getObjectsByProperty('name','Mobil v ruce').length,1);
  assert.equal(device.device.mesh.parent,root);
  assert.equal(views.rig.arms[1].hand.morphTargetInfluences[6],1);
  const version = device.device.map.version;
  phone.revision++;
  device.pose(phone,player,views,camera,interiors);
  assert.ok(device.device.map.version > version);
  phone.isOpen = false;
  device.advance(.05,false,true);
  device.pose(phone,player,views,camera,interiors);
  assert.ok(!device.device.glass.visible && device.device.mesh.visible);
  device.advance(.35,false,true);
  assert.equal(device.device.mesh.parent,null);
  phone.isOpen = true;
  device.advance(.5,true,true);
  device.pose(phone,player,null,camera,interiors);
  device.advance(.001,true,false);
  assert.equal(device.device.mesh.parent,null);
  assert.equal(local.state.phoneGrip,null);
});

test('applications temporarily cover the same navigation rectangle without mutating guidance', () => {
  const chart = {}, app = {}, draws = [];
  const g = new Proxy({drawImage(...args){draws.push(args);}}, {get:(o,k)=>o[k] ?? (()=>{})});
  const radar = Object.freeze({waypoint:Object.freeze({x:47,z:15}),
    nav:Object.freeze({nextTurn:Object.freeze({dir:'right',dist:76})})});
  for (const display of [null, app, null]) drawPhone(g,chart,radar,'Palackého','15:02',display);
  assert.deepEqual(draws, [chart, app, chart].map(image=>[image,0,0,110,220]));
});

test('the shoulder view leaves front views and blocked sight lines intact', () => {
  const handheld = new Handheld(), camera = new T.PerspectiveCamera();
  const player = {mesh:new T.Group(),pos:{x:0,z:0},_cit:{headTop:1.75}};
  const open = {traceImpact:()=>null};
  handheld.advance(.5,true,true);
  camera.position.set(0,2,-3);
  assert.equal(handheld.shoulder(camera,player,open),0);
  camera.position.z = 3;
  assert.equal(handheld.shoulder(camera,player,{traceImpact:()=>({distance:.1})}),0);
  assert.deepEqual(camera.position.toArray(),[0,2,3]);
  assert.equal(handheld.shoulder(camera,player,open),1);
  assert.ok(camera.position.z>0 && camera.position.z<.3);
});

test('the fallback body releases its joint attachment when interrupted', () => {
  const parts={armR:new T.Group(),elbowR:new T.Group(),handR:new T.Group()};
  const player={_cit:{parts},speed:0,walkT:0};
  const phone={isOpen:true,display:document.createElement('canvas'),revision:1};
  const handheld=new Handheld();
  handheld.advance(.5,true,true);
  handheld.pose(phone,player,null);
  assert.equal(parts.handR.children.length,1);
  assert.ok(parts.elbowR.rotation.x>1);
  handheld.reset();
  assert.equal(parts.handR.children.length,0);
});
