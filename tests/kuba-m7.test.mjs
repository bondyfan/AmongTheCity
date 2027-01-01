import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeMap} from '../js/mapcodec.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const {Vehicles} = await import('../js/vehicles.js');
const {Player} = await import('../js/player.js');
const {start,mount} = await import('../js/welcome/story/m7/index.js');
const {lines} = await import('../js/welcome/story/m7/lines.js');
const {bridgeLines} = await import('../js/welcome/story/m7/bridge-lines.js');
const {shop,garage,kuba,jarda,bays,escapeRoute} = await import('../js/welcome/story/m7/route.js');
const {doors} = await import('../js/welcome/story/m7/scenes.js');
const {pointInPolygon} = await import('../js/geo.js');
const {installDummies} = await import('../js/characters/dummy.js');
installDummies();

const dt = 1/30;
function rig(t) {
  const scene = new T.Scene(), fleet = new Vehicles(scene), camera = new T.PerspectiveCamera();
  const player = new Player(scene,start.x,start.z,0,'visitor');
  const userCar = fleet.add('fabia',start.x,start.z,start.h);
  const parked = [userCar], owned = new Set(), game = {car:null};
  const world = {heightAt:()=>0,walkY:()=>0,surfaceY:()=>({y:0}),supportY:()=>0,collide:()=>false};
  const input = {keys:new Set(),moveX:0,moveZ:0};
  const ctx = {active:true,scene,camera,player,parked,game,world,input,camReset(){},
    state:{next:{transfer:'done'}},
    storyCars:{
      addCar(...args) {
        const c = fleet.add(...args);
        owned.add(c);
        parked.push(c);
        return c;
      },
      removeCar(car) {
        assert.ok(owned.delete(car));
        const i = parked.indexOf(car);
        if(i>=0) parked.splice(i,1);
        fleet.remove(car);
      },
      exitCar() { assert.ok(owned.has(player.inCar)); player.setInCar(null);game.car=null; },
      offer(car) { if (!parked.includes(car)) parked.push(car); },
    }};
  const heard = [], result = {}, initial = new Set(scene.children);
  let current = null;
  const mission = {
    say(id,who,text,done) {
      assert.deepEqual(lines[id] ?? bridgeLines[id],[who,text]);
      assert.ok(!current);
      const line = current = {id,done};
      heard.push(id);
      return {stop(){ if (current===line) current=null; }};
    },
    hint(text) { result.hint=text; },
    target(p) { result.target=p; },
    fail(reason) { result.failure=reason; },
    complete(...args) { assert.deepEqual(args,[]); result.done=true; },
  };
  const instance = mount(ctx,mission);
  const [car,...suvs] = owned;
  const use = () => instance.use();
  const move = (p,dz=0) => { Object.assign(player.pos,{x:p.x,z:p.z+dz}); };
  function step() {
    if (player.inCar || player.boarding || player.exiting || player.doorAnim) player.update(dt,{world,input,camYaw:0});
    ctx.active = !player.boarding && !player.exiting;
    instance.update(dt);
    instance.afterCamera(dt);
  }
  function finish() {
    const line = current;
    current = null;
    line?.done();
    step();
  }
  function clean() {
    instance.dispose();
    instance.dispose();
    assert.equal(ctx.storyCars.rideAudio,undefined);
    assert.equal(owned.size,0);
    assert.ok(fleet.cars.size===1 && fleet.cars.has(userCar));
    assert.ok(parked.length===1 && parked[0]===userCar);
    if (player.inCar===userCar) initial.delete(player.mesh);
    assert.equal(scene.children.length,initial.size);
    assert.ok(scene.children.every(child=>initial.has(child)));
    assert.equal(current,null);
  }
  t.after(()=>{instance.dispose();player.dispose();fleet.remove(userCar);});
  function greet() {
    move(shop,-1);
    assert.equal(use(),true);
    for(let i=0;i<7;i++) finish();
    assert.equal(heard[6],'getin');
    assert.equal(car.unlocked,true);
    assert.equal(use(),false);
  }
  function board() {
    greet();
    assert.equal(ctx.storyCars.rideAudio,undefined);
    move({x:car.x,z:car.z+1.9});
    assert.ok(player.boardVehicle(car,1));
    for(let i=0;i<280 && !heard.includes('shortcut');i++)step();
    assert.ok(heard.includes('shortcut'));
    assert.equal(player.seat,1);
    assert.equal(player.inCar,car);
    assert.equal(ctx.storyCars.rideAudio.car,car);
    finish(); finish();
  }
  return {ctx,result,heard,car,suvs,player,userCar,move,board,greet,finish,step,use,clean,instance};
}

test('the service lane, cast, car and path clear mapped buildings and the matching garage frontage exists',()=>{
  const read = id => decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_'+id+'.atc',import.meta.url))));
  const tile = read(-1);
  assert.ok(tile.buildings.some(b=>b.u==='car_repair' && Math.abs(start.x-b.o[0][0])<15));
  const [[x,z],[u,v]] = tile.roads.find(r=>r.t==='service' && r.d && r.p[0][0]===1594.4 && r.p[0][1]===-4235.6).p;
  assert.ok(Math.abs(start.z-(z+(start.x-x)*(v-z)/(u-x)))<.02);
  const buildings = tile.buildings.filter(b=>b.o.some(([x,z])=>x>1450 && x<3200 && z<-3800 && z>-4650));
  const clear = p => assert.ok(!buildings.some(b=>pointInPolygon(p.x,p.z,b.o)),JSON.stringify(p));
  for (const p of [start,shop,kuba,jarda,...bays]) clear(p);
  for (const bay of bays) {
    const path = escapeRoute(bay);
    assert.ok(path.length>1400 && path.length<1800);
    for(let s=0;s<path.length;s+=.9) clear(path.point(s));
  }
  const row = read(0).buildings;
  assert.ok(row.some(b=>b.t==='garage' && pointInPolygon(garage.x,garage.z+1,b.o)));
  assert.equal(doors.filter(d=>d.blue && d.stripe).length,1);
});

test('passenger times both strips, shows Jarda the photo, finds Vašek and recognises the tag before Kolín',t=>{
  const r = rig(t);
  r.ctx.wanted={stars:()=>1};
  r.board();
  assert.ok(r.suvs.every(c=>c.kind==='compactSUV' && c.color===0x101215));
  let early=false, cuts=0, external=false;
  for(let i=0;i<3100 && !r.result.target && !r.result.failure;i++) {
    r.step();
    const ride=r.ctx.storyCars.rideAudio;
    if (ride && ride.external!==external) {
      external=ride.external;
      if (external) cuts++;
    }
    if (!early && r.result.hint.includes('Počkej')) { early=true; assert.equal(r.use(),true); }
    if (r.result.hint.startsWith('Teď!')) assert.equal(r.use(),true);
    if(i%20===0) r.finish();
  }
  assert.ok(early);
  assert.equal(r.result.failure,undefined);
  assert.deepEqual(r.result.target,jarda);
  assert.equal(cuts,2,'rear chase and final tracking shot');
  assert.equal(r.ctx.storyCars.rideAudio,undefined);
  assert.ok(r.suvs.every(c=>c.flatTyres===3 && !c.mesh.parent));
  assert.equal(r.use(),false);
  assert.ok(r.player.beginExit());
  for(let i=0;i<80;i++) r.step();
  r.move(jarda,1.3);
  assert.ok(r.use());
  r.move(jarda,12);
  r.finish();
  assert.equal(r.heard.at(-1),'farm');
  assert.match(r.result.hint,/Jarda čeká/);
  r.move(jarda,1.3);
  r.finish();
  assert.equal(r.heard.at(-1),'mirror');
  assert.ok(r.ctx.scene.getObjectByName('M7 · Fotka z haly'));
  r.finish(); r.finish(); r.finish();
  assert.ok(!r.ctx.scene.getObjectByName('M7 · Fotka z haly'));
  assert.equal(r.car.seats[0],null);
  assert.equal(r.use(),false);
  r.move(doors[0],-1.6);r.step();assert.ok(r.use());
  assert.match(r.result.hint,/Chybí/);
  r.move(garage,-1.7);r.step();assert.ok(r.use());
  for(let i=0;i<48;i++)r.step();
  assert.equal(r.heard.at(-1),'case');
  r.finish(); r.finish();
  assert.match(r.result.hint,/Prohlédni si fotku/);
  assert.ok(r.ctx.scene.getObjectByName('M7 · Mercedes 017'));
  assert.ok(r.use());
  for(let i=0;i<5;i++)r.finish();
  assert.equal(r.result.done,undefined);
  assert.deepEqual(r.heard,[
    'report','what','debt','confess','sorry','silence','getin',
    'shortcut','switch','early','next','clear','farm','mirror','doors','borrow','case','three',
    'herken','wherefrom','together','trouble','origin']);
  const shutter=r.ctx.scene.getObjectByName('M7 · Vnitřní roleta');
  const open=shutter.position.y;
  for(let i=0;i<98;i++)r.step();
  assert.ok(open-shutter.position.y>2.5);
  assert.equal(r.result.done,undefined);
  for(let i=0;i<126;i++)r.step();
  assert.equal(r.result.done,true);
  r.clean();
});

test('Kuba and Tereza wait for the player, and a missing driver cannot start the ride',t=>{
  const r=rig(t);
  r.move(shop,1);
  assert.ok(r.use());
  r.move(shop,15);
  r.finish();
  for(let i=0;i<800;i++) r.step();
  assert.deepEqual(r.heard,['report']);
  assert.match(r.result.hint,/čekají/);
  r.move(shop,1);
  r.step();
  assert.equal(r.heard.at(-1),'what');
  for(let i=0;i<6;i++) r.finish();
  assert.equal(r.car.unlocked,true);
  r.car.seats[0]=null;
  r.step();
  assert.match(r.result.failure,/Terezu/);
  assert.ok(!r.heard.includes('shortcut'));
  r.clean();
});

test('a missing speaker at the shop is reported before the car leaves',t=>{
  const r=rig(t);
  r.move(shop,1);
  assert.ok(r.use());
  r.ctx.scene.getObjectByName('Kuba').removeFromParent();
  r.finish();
  assert.match(r.result.failure,/Kuba/);
  assert.deepEqual(r.heard,['report']);
  r.clean();
});

test('inaction fails, pause is inert and cancellation releases only the two story seats',t=>{
  const r = rig(t);
  r.board();
  r.ctx.active=false;
  const x = r.car.x;
  r.instance.update(100);
  assert.equal(r.car.x,x);
  assert.equal(r.use(),false);
  for(let i=0;i<2200 && !r.result.failure;i++)r.step();
  assert.match(r.result.failure,/náraz/);
  assert.equal(r.result.done,undefined);
  r.clean();
  assert.equal(r.player.inCar,null);
});

test('the arriving vehicle is never commandeered and standard E remains available',t=>{
  const r = rig(t);
  r.player.setInCar(r.userCar);
  r.ctx.game.car=r.userCar;
  r.step();
  assert.equal(r.use(),false);
  r.clean();
  assert.equal(r.player.inCar,r.userCar);
});

test('aborting with the passenger door open drops the temporary claim',t=>{
  const r = rig(t);
  r.greet();
  r.move(r.car,1.7);
  assert.ok(r.player.boardVehicle(r.car,1));
  r.step();
  r.clean();
  assert.equal(r.player.boarding,null);
  assert.equal(r.car.seats[1],null);
});

test('touch action changes only for the ride and reverts on phone cancellation',t=>{
  const label={textContent:'Ven'}, icon={style:{display:'inline'}};
  const action={isConnected:true,aria:'Ven',querySelector:selector=>selector==='span'?label:icon,
    setAttribute(name,value) { assert.equal(name,'aria-label');this.aria=value; }};
  const before = document.querySelector;
  document.querySelector = selector => selector.includes('KeyE') ? action : null;
  t.after(()=>{if(before)document.querySelector=before;else delete document.querySelector;});
  const r = rig(t);
  r.board();
  assert.equal(action.aria,'Akce');
  assert.equal(label.textContent,'Akce');
  assert.equal(icon.style.display,'none');
  r.clean();
  assert.equal(label.textContent,'Ven');
  assert.equal(action.aria,'Ven');
  assert.equal(icon.style.display,'inline');
});

test('each local line has a nonempty MPEG recording and neither twist is attributed to the wrong speaker',()=>{
  for(const id of Object.keys({...lines,...bridgeLines})) {
    const data=readFileSync(new URL('../public/assets/sounds/dubina/m7/'+id+'.mp3',import.meta.url));
    assert.ok(data.length>8000 && (data.toString('ascii',0,3)==='ID3' || data[0]===255),id);
  }
  assert.deepEqual(lines.report,['Tereza','Příště, až mi budete vracet ukradený auto, mohli byste mi to třeba říct. Já ho včera nahlásila.']);
  assert.deepEqual(lines.three,['Vašek','Kufřík jeden. Chlapi tři. Jeden ho přines, já ho převzal a třetí si ho odnes.']);
  assert.match(lines.father[1],/^Táta .*dvě stě padesát tisíc/);
  assert.ok(!JSON.stringify(lines).toLowerCase().includes('pořadatel'));
});
