import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { editCar, normalizeAppearance, readAppearance, plateText, isStock } from '../js/premium/tuning/model.js';
import { bindFleet, notifyFleet } from '../js/premium/fleet/model.js';
import { garageActions } from '../js/premium/garages/api.js';
import { CarVoices, HEAD, STRIDE } from '../js/carvoices.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { makeCarMesh, makeCabinShell, kindOf } = await import('../js/vehicles.js');
const { setCarState } = await import('../js/carmesh.js');
const { applyAppearance } = await import('../js/premium/tuning/appearance.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { restoreParts, repairParts } = await import('../js/shot-car.js');
const { description } = await import('../js/police-radio/phrases.js');
const { install } = await import('../js/premium/tuning/install.js');
const { PRICE } = await import('../js/prices.js');
const { guestRows, publicCars } = await import('../js/premium/garages/model.js');

const example = {paint:'#f34745',plate:'ATC12345',rims:'bronze6',seat:'wine',wrap:'rally',tint:'night',sound:'bass'};

function vehicle(id='one',kind='octavia') {
  const color=0x134ad1, look=37;
  const {group,wheels} = makeCarMesh(color,kind,look);
  return {fleetId:id,kind,color,look,owned:true,mesh:group,wheels,damage:0};
}

function setup() {
  const data = new Map();
  globalThis.localStorage={
    getItem:k=>data.get(k)??null,
    setItem:(k,v)=>data.set(k,v),
    removeItem:k=>data.delete(k),
  };
  const ctx={profileKey:()=> 'pardubice:p1',signal:new AbortController().signal,isBusy:()=>false,game:{},graphicsApi:'webgpu'};
  const cars=[{id:'one',kind:'octavia',active:true},{id:'two',kind:'octavia'}];
  const fleet={listCars:()=>cars};
  const access={hasPremium:()=>true,premiumStatus:()=>({ready:true,active:true})};
  return {ctx,cars,fleet,access,data,open:(id='one')=>editCar(ctx,fleet,access,id)};
}

test('Czech vanity text, fixed catalogue and no foreign keys',()=>{
  assert.equal(plateText('atc 12345'),'ATC12345');
  assert.equal(plateText('12345678'),'12345678');
  assert.equal(plateText(''),'');
  for (const invalid of ['ATC1234','ATC123456','ABCDEFG1','CH123456','ATCO1234','Q1234567','W1234567',
    'ABCDEFHI','ÁTC12345','<x>12345','ß123456','12345-67',null,7]) assert.equal(plateText(invalid),null);
  assert.deepEqual(normalizeAppearance({plate:'!!!',power:5,paint:'#fff',seat:'constructor',rims:'__proto__',sound:3000,tint:1}),
    normalizeAppearance());
  assert.deepEqual(normalizeAppearance({...example,kind:'tank',speed:120}),example);
});

test('scoped by vehicle, region and profile, including when a subscription expires',()=>{
  const {open,cars,ctx,access,data}=setup();
  assert.ok(open('stolen').error);
  const a=open(), stale=open();
  assert.deepEqual(a.save({...example,plate:'atc 12345'}),{id:'one',appearance:example});
  assert.equal(data.size,1);
  assert.ok(stale.save({...example,plate:'X1234567'}).error);
  assert.ok(open('two').save(example).error);
  assert.ok(open('two').save({...example,plate:'ABC 00001'}).appearance);
  access.hasPremium=()=>false;
  assert.equal(a.save(normalizeAppearance()).locked,true);
  assert.deepEqual(readAppearance(ctx.profileKey(),cars[0]),example);
  assert.equal(readAppearance(ctx.profileKey(),cars[1]).plate,'ABC00001');
  assert.ok(isStock(readAppearance('praha:p1',cars[0])));
  assert.ok(isStock(readAppearance('pardubice:p2',cars[0])));
  assert.ok(isStock(readAppearance(null,cars[0])));
  assert.ok(isStock(readAppearance(ctx.profileKey(),{...cars[0],kind:'fabia'})));
  access.hasPremium=()=>true;
  assert.ok(open().save(normalizeAppearance()).appearance);
  assert.equal(data.size,1);
});

test('failed entitlement, missing storage, chase, archive, sale and profile change fail closed at submit',()=>{
  for (const change of [
    ({ctx})=>{ctx.profileKey=()=>null;},
    ({ctx})=>{ctx.profileKey=()=> 'pardubice:p2';},
    ({access})=>{access.premiumStatus=()=>({ready:false});},
    ({ctx})=>{ctx.isBusy=()=>true;},
    ({ctx})=>{ctx.game.car={speed:-7};},
    ({cars})=>{cars[0].archived=true;},
    ({cars})=>cars.shift(),
    ()=>{localStorage.setItem=()=>{throw Error('quota');};},
  ]) {
    const s=setup();
    assert.ok(s.open().save(example).appearance);
    const editor=s.open(), record=[...s.data.values()];
    change(s);
    assert.ok(editor.save({...example,paint:'#111111'}).error);
    assert.deepEqual([...s.data.values()],record);
  }
  const s=setup();
  assert.ok(s.open().save({...example,plate:'<bad>'}).error);
  s.open().save(example);
  const key=[...s.data.keys()][0];
  s.data.set(key,'{"v":99}');
  assert.ok(s.open().error);
  assert.ok(isStock(readAppearance(s.ctx.profileKey(),s.cars[0])));
  assert.equal(s.data.get(key),'{"v":99}');
});

test('WebGPU vehicle packing affects only the intended model and the real seats, keeping police ID and lamps',()=>{
  const c=vehicle(), twin=vehicle('two'), st=c.mesh.userData.carState;
  const other=twin.mesh.userData.carState, draws=new SceneDraws();
  const original=description(c,'see',false), chassis=st.body.geometry, rim=c.wheels[0].geometry, shared=st.decal;
  const seat=makeCabinShell(c).children.find(m=>m.finishSource);
  const pack=m=>{
    draws.count=draws.boneCount=0;
    draws.instance(m,m.geometry,m.material,0,new T.Vector3(0,1,7));
    return draws.instances.slice(0,40);
  };
  const plain=pack(st.body);
  const release=applyAppearance(c.mesh,c,example);
  const finish=st.body.carFinish;
  assert.notEqual(finish.decal,shared);
  assert.equal(st.decal,shared);
  assert.equal(st.body.geometry,chassis);
  assert.equal(c.wheels[0].geometry,rim);
  assert.notEqual(c.wheels[0].rimGeometry,rim);
  assert.equal(twin.wheels[0].rimGeometry,undefined);
  assert.deepEqual(description(c,'see',false),original);
  assert.equal(c.mesh.userData.registration,shared.userData.registration);
  assert.equal(c.color,0x134ad1);
  assert.equal(c.look,37);
  const paint=new T.Color(example.paint).toArray(new Float32Array(3));
  assert.deepEqual(pack(st.body).slice(16,19),paint);
  assert.deepEqual(draws.bones.slice(12,15),finish.seat.toArray(new Float32Array(3)));
  assert.deepEqual(pack(seat).slice(16,19),finish.seat.toArray(new Float32Array(3)));
  assert.deepEqual(pack(st.far).slice(16,19),paint);
  assert.equal(pack(st.body)[38],14);
  assert.deepEqual(pack(other.body),plain);
  setCarState(c.mesh,true,true);
  assert.equal(pack(st.body)[21],1);
  assert.deepEqual(pack(st.body).slice(16,19),paint);
  setCarState(c.mesh,false,false);
  assert.equal(pack(st.body)[20],0);
  assert.equal(finish.pitch,.93);
  restoreParts(c,{flatTyres:1,damage:.12});
  assert.ok(c.wheels[0].userData.rubber);
  repairParts(c);
  assert.equal(c.wheels[0].geometry,rim);
  assert.ok(c.mesh.userData.members[1].solo);
  let disposed=0;
  finish.decal.addEventListener('dispose',()=>disposed++);
  release(); release();
  assert.equal(disposed,1);
  assert.equal(c.wheels[0].rimGeometry,undefined);
  assert.equal(c.mesh.userData.members[1].solo,false);
  assert.deepEqual(pack(st.body).slice(16,19),plain.slice(16,19));
});

test('all purchasable cars use their own plate UVs, tyre radius and cabin kit',()=>{
  for (const kind of new Set([...Object.keys(PRICE.showroom),...PRICE.cars.map(c=>c.kind)])) {
    const c=vehicle('one',kind), st=c.mesh.userData.carState;
    const old=applyAppearance(c.mesh,c,example);
    const current=applyAppearance(c.mesh,c,{...example,tint:'smoke'});
    old();
    assert.equal(st.body.carFinish.code,13,kind);
    const {duv,position}=st.body.geometry.attributes;
    const sides=new Set();
    for(let i=0;i<duv.count;i++) if(duv.getZ(i) && duv.getY(i)<.3) sides.add(Math.sign(position.getZ(i)));
    assert.equal(sides.size,2,kind);
    assert.ok(makeCabinShell(c).children.some(m=>m.finishSource===st.body),kind);
    for(const w of c.wheels) {
      const g=w.rimGeometry;
      g.computeBoundingBox();
      assert.ok(Math.abs(g.boundingBox.max.y-kindOf(kind).wheelR)<.02,kind);
    }
    current();
  }
});

test('garage visitors get cosmetics only, not ownership or performance',()=>{
  const snapshot=publicCars([{id:'private',kind:'octavia',look:12,color:1,appearance:{...example,boost:9}}],normalizeAppearance);
  const [row]=guestRows(snapshot,normalizeAppearance);
  const { sound, ...visual }=example;
  assert.deepEqual(row.appearance,visual);
  assert.equal(row.id,undefined);
  assert.equal(row.appearance.boost,undefined);
});

test('audio changes only the player mixer pitch, including thrusters, never the driving or traffic state',()=>{
  for(const kind of ['octavia','roadster']) {
    function run(pitch) {
      const v=new CarVoices(()=>{});
      v.playerStart(kind);
      v.frame(.016,{speed:18,throttle:.5,slip:0,pitch},0,[{id:1,kind:'fabia',speed:4,x:2,z:5}],{x:0,z:0,dx:1,dz:0});
      return v;
    }
    const a=run(1), b=run(.93);
    assert.deepEqual(a.player,b.player);
    assert.deepEqual(a.frameBuf.slice(HEAD+STRIDE),b.frameBuf.slice(HEAD+STRIDE));
    assert.ok(a.frameBuf[HEAD+1]>0);
    assert.ok(Math.abs(b.frameBuf[HEAD+1]/a.frameBuf[HEAD+1]-.93)<.00001);
  }
});

test('real fleet binding, restore after expiry, switching and world cleanup', async t=>{
  const {ctx,cars,open,access}=setup();
  open().save(example);
  access.hasPremium=()=>false;
  const first=vehicle(), second=vehicle('two');
  const garage={car:first,listCars:()=>cars};
  ctx.career={debug:{garage},ownedVehicle:()=>garage.car};
  let app;
  ctx.phoneHome={registerApp:a=>{ app=a; return ()=>{app=null;}; }};
  const before=globalThis.window;
  globalThis.window=new EventTarget();
  const unbind=bindFleet(ctx), tuning=install(ctx);
  try {
    assert.equal(app.id,'tuning');
    assert.ok(garageActions().some(a=>a.id==='tuning'));
    const body=first.mesh.userData.carState.body;
    await t.waitFor(()=>assert.ok(body.carFinish));
    garage.car=second;
    notifyFleet(garage);
    assert.equal(body.carFinish,undefined);
    assert.equal(second.mesh.userData.carState.body.carFinish,undefined);
    garage.car=first;
    notifyFleet(garage);
    await t.waitFor(()=>assert.ok(body.carFinish));
  } finally { tuning.dispose(); unbind(); globalThis.window=before; }
  assert.equal(app,null);
  assert.equal(first.mesh.userData.carState.body.carFinish,undefined);
  assert.ok(!garageActions().some(a=>a.id==='tuning'));
});
