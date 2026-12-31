import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import * as wallet from '../js/wallet.js';
import {PRICE} from '../js/prices.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Vector3}=await import('three');
const {Player}=await import('../js/player.js');
const {installDummies}=await import('../js/characters/dummy.js');
const {Wildlife}=await import('../js/wildlife/herd.js');
const {ANIMALS}=await import('../js/wildlife/models.js');
const {Vehicles,carShape}=await import('../js/vehicles.js');
const {createHunting}=await import('../js/hunting/carry.js');
const {createHuntTrunk}=await import('../js/hunting/trunk.js');
const {createHuntSale}=await import('../js/hunting/sale.js');
installDummies();

function setup(t,species='roe',scale=1) {
  wallet.reset();
  const scene=new Scene(), player=new Player(scene,0,0,0,'hunter:1');
  const input={keys:new Set(),moveX:0,moveZ:0}, cars=[], game={mode:'play'};
  const world={surfaceY:()=>({y:0}),supportY:()=>0,collide:()=>false,city:{chunkIndex:{get:()=>({})}}};
  const herd=world.wildlife=new Wildlife(scene,world);
  const a=herd.add({species,x:0,y:0,z:-1.12,heading:Math.PI*.5,scale,id:'w2,0/1'});
  const trunk=createHuntTrunk(),sale=createHuntSale();
  const s={a,player,world,herd,scene,cars,game,input,stowed:0,visit:null,notes:[]};
  const hunt=s.hunt=createHunting({world,scene,player,game,wallet,notify:m=>s.notes.push(m),visit:()=>s.visit,
    stow:()=>s.stowed++,trunk,sale:{...sale,update(ctx){s.ctx=ctx;sale.update(ctx);}}});
  s.step=(n=1,interrupt=false)=>{
    for(let i=0;i<n;i++) {
      hunt.resetPose();
      player.update(1/60,{input,world,camYaw:0});
      herd.update(1/60,player.pos,null,[]);
      const walking=player.speed>1 && player.huntLoad && !player.huntLoad.plant;
      const stride=player._cit.parts.legL.rotation.x;
      hunt.update(1/60,cars,interrupt);
      if(walking) assert.equal(player._cit.parts.legL.rotation.x,stride,'carry must preserve the stride');
    }
  };
  s.kill=()=>{
    assert.equal(hunt.offer(),null);
    const packet=herd.hit(a,{x:0,y:0,z:-1},200,'torso');
    assert.equal(hunt.offer(),null);
    s.step(110);
    return packet;
  };
  s.collect=()=>{
    s.kill();
    const proposal=hunt.offer();
    assert.match(proposal.label,/Vzít/);
    assert.ok(proposal.run());
    assert.equal(proposal.run(),false);
    assert.equal(hunt.offer(),null);
    s.step(260);
    assert.equal(hunt.held,a);
    assert.equal(hunt.blocked,false);
  };
  t.after(()=>{hunt.dispose();player.dispose();});
  return s;
}

for(const species of Object.keys(ANIMALS)) test(species+' keeps one rig through lift, stride, set down and recovery',t=>{
  const s=setup(t,species),{a,hunt,herd,player,input,step}=s;
  s.kill();
  const root=a.root,body=root.children[0],j=player._cit.parts;
  const small=['hare','rabbit'].includes(species);
  assert.match(hunt.offer().label,small?/rukou/:/ramena/);
  assert.ok(hunt.offer().run());
  assert.equal(herd.live.has(a.id),false);
  assert.equal(herd.claim(a),false);
  assert.equal(s.stowed,1);
  let min=0,peak=0,prev=body.getWorldPosition(new Vector3());
  for(let i=0;i<240;i++) {
    step();
    min=Math.min(min,j.body.position.y);
    const pos=body.getWorldPosition(new Vector3());
    peak=Math.max(peak,pos.y);
    assert.ok(pos.distanceTo(prev)<.16,'continuous lift');
    prev=pos;
  }
  assert.ok(min<-.33);
  assert.ok(small ? prev.y>.83 && prev.y<1.32 : prev.y>1.45 && peak>prev.y);
  assert.equal(hunt.held,a);
  assert.ok(player._cit.pose().every(Number.isFinite));
  // Measure on the retargeted avatar, independent of the control joints.
  const bones=root.children.find(c=>c.isSkinnedMesh).skeleton.bones;
  for(const [side,index] of [['L',10],['R',16]]) {
    const palm=j['hand'+side].localToWorld(new Vector3(0,-.061,0));
    const grip=small ? prev : bones[index].localToWorld(bones[index+1].position.clone().multiplyScalar(.84));
    const gap=palm.distanceTo(grip);
    assert.ok(gap<(small ? .15 : .075),species+' '+side+' grip error '+gap);
  }
  input.moveZ=-1;
  input.keys.add('Space');input.keys.add('ShiftLeft');
  step(40);
  assert.ok(player.speed>1 && player.speed<2.6 && player.grounded);
  assert.ok(body.getWorldPosition(new Vector3()).distanceTo(prev)>.5);
  input.moveZ=0;input.keys.clear();step(20);
  herd.time+=600;herd.scanForest(player.pos);
  assert.equal(herd.add(a),undefined);
  herd.remove(a);
  assert.equal(root.parent,s.scene);
  assert.match(hunt.offer().label,/Odložit/);
  assert.ok(hunt.offer().run());
  step(180);
  assert.equal(hunt.held,null);
  assert.equal(player.huntLoad,null);
  const rest=body.getWorldPosition(new Vector3());
  assert.ok(Math.abs(Math.hypot(rest.x-player.pos.x,rest.z-player.pos.z)-.56)<.01);
  assert.ok(hunt.offer().run());
  step(200);
  assert.equal(hunt.held.root,root);
});

test('rifle kill stays long enough to approach and expires if abandoned',t=>{
  const {a,herd,kill,step,hunt}=setup(t);
  kill();
  a.age=90;step();
  assert.ok(hunt.offer());
  a.age=151;step();
  assert.equal(herd.live.has(a.id),false);
  assert.equal(hunt.offer(),null);
  assert.equal(a.root.parent,null);
});

test('interruption before grasp and after lift returns a recoverable model',t=>{
  const s=setup(t),{a,hunt,step}=s;
  s.kill();hunt.offer().run();step(6);step(1,true);
  assert.equal(hunt.held,null);step(30);
  assert.ok(hunt.offer().run());step(210);step(1,true);
  assert.equal(hunt.held,null);step(30);
  assert.ok(hunt.offer().run());step(220);
  assert.equal(hunt.held,a);
});

test('remote lethal packets cannot also become a local claim',t=>{
  const one=setup(t),two=setup(t);
  const row=one.kill();
  two.herd.remote(row);two.step(110);
  assert.ok(two.a.dead && two.a.rest);
  assert.equal(two.hunt.offer(),null);
  assert.equal(two.herd.claim(two.a),false);
});

test('sale reserves one identity against stale, reentrant, false and throwing callbacks',t=>{
  const s=setup(t),{a,hunt}=s;
  s.collect();
  const {sell,transfer}=s.ctx;
  const car={};s.cars.push(car);
  let calls=0;
  const credit=()=>{calls++;return true;};
  assert.equal(sell({...a},credit),false);
  assert.equal(sell(a,()=>false),false);
  assert.equal(sell(a,()=>{throw Error('refused');}),false);
  assert.equal(hunt.held,a);
  const ok=sell(a,()=>{
    assert.equal(sell(a,credit),false);
    assert.equal(transfer(car,a,null),false);
    return credit();
  });
  assert.equal(ok,true);
  assert.equal(sell(a,credit),false);
  assert.equal(calls,1);
  assert.equal(hunt.held,null);
  assert.equal(a.root.parent,null);
  assert.ok(Number.isFinite(s.herd.removed.get(a.id)));
});

function atCounter(s) {
  const {player,world,hunt}=s, a=hunt.held, before=wallet.money();
  const e={nx:0,nz:1,door:[0,-1]},unit={name:'Zkušební řeznictví',e};
  world.interiors={butchers:new Map([[unit,{group:{position:{y:0}}}]])};
  Object.assign(player.pos,{x:0,z:0});
  const pickup={layout:{deskZ:-3.48,edge:2.7},group:{name:'Butcher / '+unit.name}};
  s.visit={scene:{userData:{interiorVisit:{pickup}}},camera:{position:{x:0,z:-1}}};
  pickup.group.parent=s.visit.scene;
  assert.equal(hunt.offer(),null);
  s.visit.camera.position.z=-2.4;
  const order=hunt.offer();
  assert.match(order.label,/Prodat/);
  assert.ok(order.run());
  assert.equal(order.run(),false);
  assert.equal(hunt.held,null);
  assert.equal(wallet.money(),before+Math.round(PRICE.job.hunt[a.species]*a.scale**3));
}
test('walk-in sale with no car',t=>{
  const s=setup(t,'hare');s.collect();atCounter(s);
});

test('a removed non-streaming car returns one recoverable catch, stale cargo cannot unload',t=>{
  const s=setup(t,'rabbit'),{hunt,a,player,cars,step}=s;
  s.collect();
  const car={x:player.pos.x,y:0,z:player.pos.z-.7,heading:0};
  cars.push(car);
  assert.ok(s.ctx.transfer(car,a,null,{animal:a,x:0,z:0,yaw:0}));
  assert.equal(s.ctx.transfer(car,a,null),false);
  cars.length=0;step(30);
  assert.equal(hunt.cargo(car),null);
  assert.equal(s.ctx.transfer(car,null,a),false);
  assert.equal(a.root.parent,s.scene);
  assert.ok(a.root.visible);
  assert.ok(hunt.offer().run());
  step(120);
  assert.equal(hunt.held,a);
  hunt.dispose();hunt.dispose();
  assert.equal(a.root.parent,null);
  assert.equal(hunt.offer(),null);
});

test('real trunk, alternate close, switch car, stream stall, unload and sell once',t=>{
  const s=setup(t,'roe'),{hunt,a,player,game,cars,step}=s;
  s.collect();
  const fleet=new Vehicles(s.scene);
  function parked() {
    const c=fleet.add('octavia',0,-3.3,0);
    c.unlocked=true;c.cid='k:421,131';cars.push(c);
    return c;
  }
  const car=parked(),other=fleet.add('fabia',9,0,0);
  cars.push(other);
  Object.assign(player.pos,{x:0,z:0});step();
  const use=(rx,alt=false)=>{
    const o=alt ? hunt.offer().alt : hunt.offer();
    assert.match(o.label,rx);
    assert.ok(o.run());
    step(65);
  };
  use(/Otevřít/);use(/Zavřít/,true);use(/Otevřít/);use(/Naložit/);
  assert.equal(hunt.cargo(car),a);
  assert.equal(hunt.held,null);
  assert.equal(s.ctx.transfer(car,a,null),false);
  assert.equal(s.ctx.transfer(other,null,a),false);
  use(/Zavřít/,true);
  assert.equal(a.root.visible,false);
  game.car=car;hunt.update(45,cars);game.car=other;hunt.update(1,cars);
  assert.equal(hunt.cargo(other),null);
  assert.equal(hunt.cargo(car),a);
  game.car=null;fleet.remove(car);cars.shift();step();
  assert.equal(hunt.cargo(car),null);
  const replacement=parked();step();
  assert.equal(hunt.cargo(replacement),a);
  use(/Otevřít/);
  assert.ok(hunt.offer().run());step(13);
  assert.ok(hunt.handsBusy);
  use(/Zavřít/,true);
  assert.equal(hunt.handsBusy,false);
  assert.equal(hunt.cargo(replacement),a);
  assert.equal(a.root.visible,false);
  use(/Otevřít/);use(/Vyložit/);
  assert.equal(hunt.held,a);
  assert.equal(a.root.parent,s.scene);
  assert.equal(a.root.scale.x,a.scale);
  assert.equal(hunt.cargo(replacement),null);
  use(/Zavřít/,true);
  atCounter(s);
});

const { Bag }=await import('../js/stores/cart.js');
const { withCargoKits, recoverKits }=await import('../js/hunting/cargo-kits.js');
const { withTrunkFinds }=await import('../js/hunting/trunk-finds.js');
const { kitInCar }=await import('../js/hunting/trunk-gear.js');
const { buyStrap,strapCount,STRAP_ID }=await import('../js/stores/tie-downs.js');

function roofSetup(t,{found=false,kind='octaviaCombi',scale=1}={}) {
  const s=setup(t,'stag',scale),{hunt,player,cars,world,step,a}=s;
  s.collect();
  const values=new Map();
  const store={getItem:k=>values.get(k),setItem(k,v) {
    if(this.fail) throw Error('quota');
    values.set(k,v);
  }};
  const bag=new Bag(withCargoKits(withTrunkFinds(store)));
  world.stores={bag};
  const fleet=new Vehicles(s.scene);
  const car=fleet.add(kind,0,0,0);
  t.after(()=>{for(const c of fleet.cars) fleet.remove(c);});
  car.unlocked=true;
  for(let i=0;i<100;i++) {
    car.cid='k:421,'+i;
    if(!!kitInCar(car)===found)break;
  }
  cars.push(car);
  function stand(x=-1.52,z=.69) {
    Object.assign(player.pos,{x,z});
    player.heading=-Math.PI*.5;
    step();
  }
  const offer=()=>hunt.offer();
  function use(rx,alt=false,n=66) {
    const o=alt ? offer()?.alt : offer();
    assert.match(o?.label??'',rx);
    assert.ok(o.run());
    step(n);
    return o;
  }
  stand();
  assert.match(offer().label,/Položit na střechu.*bez popruhů/);
  if(!found) {
    assert.ok(buyStrap(bag,wallet));
    const stale=offer();
    stand(1.6,-.41);
    assert.equal(stale.run(),false);
    stand();
    car.unlocked=false;
    car._lockDraw=.99;
    assert.equal(stale.run(),false);
    car.unlocked=true;
    use(/Položit/);
    assert.equal(strapCount(bag),1);
    assert.equal(hunt.cargo(car),a);
    assert.match(offer().label,/nezajištěno/);
  }
  return {...s,store,bag,car,stand,offer,use,fleet};
}

test('one kit per rig, guarded saves, full bag, stream and disposal', t=>{
  const {hunt,car,a,bag,world,step,offer,use,store,cars,fleet}=roofSetup(t);
  const old=offer();
  world.stores.bag=new Bag();
  assert.equal(old.run(),false);
  world.stores.bag=bag;
  store.fail=true;
  assert.ok(offer().run());
  assert.equal(strapCount(bag),1);
  assert.ok(!car.mesh.getObjectByName('cargo-tie-downs'));
  store.fail=false;
  use(/Upnout/);
  assert.equal(old.run(),false);
  assert.equal(strapCount(bag),0);
  const belts=car.mesh.getObjectByName('cargo-tie-downs');
  assert.ok(belts.geometry.attributes.position.count>200);
  bag.items.set(STRAP_ID,99);
  use(/Uvolnit/);
  assert.match(offer().label,/Uvolnit/);
  assert.equal(belts.parent,car.mesh.userData.body);
  bag.items.delete(STRAP_ID);
  cars.length=0;fleet.remove(car);step();
  const restored=fleet.add('octaviaCombi',0,0,0);
  restored.cid=car.cid;restored.unlocked=true;
  cars.push(restored);step();
  assert.equal(belts.parent,restored.mesh.userData.body);
  assert.equal(a.root.parent,belts.parent);
  assert.deepEqual(hunt.contents(restored),[a]);
  const release=use(/Uvolnit/);
  assert.equal(release.run(),false);
  assert.equal(strapCount(bag),1);
  assert.equal(belts.parent,null);
  use(/Sundat/,true);
  assert.equal(hunt.held,a);
  use(/Položit/);use(/Upnout/);
  hunt.dispose();hunt.dispose();
  assert.equal(strapCount(bag),1);
  assert.equal(a.root.parent,null);
});

for(const kind of ['compactSUV','short4x4','ranger']) test(kind+' takes a large stag first and a found kit later',t=>{
  const {car,bag,hunt,stand,use,a,notes,step}=roofSetup(t,{found:true,kind,scale:1.06});
  const root=a.root,body=car.mesh.userData.body;
  const load=use(/Položit na střechu/);
  assert.equal(load.run(),false);
  assert.match(notes.at(-1),/sklouznout/);
  assert.equal(hunt.held,null);
  assert.deepEqual(hunt.contents(car),[a]);
  assert.equal(root.parent,body);
  assert.ok(root.visible && root.scale.x===a.scale);
  assertRoofContact(car,a);
  const home=root.position.clone();
  const nearHome=()=>root.parent===body && root.visible && root.position.distanceTo(home)<1e-6;
  const loose=use(/Upnout/);
  assert.match(loose.note,/kufru.*benzínce/);
  assert.equal(strapCount(bag),0);
  assert.equal(car.mesh.getObjectByName('cargo-tie-downs'),undefined);
  assert.ok(nearHome());
  use(/Sundat/,true);
  assert.equal(hunt.held,a);
  assert.deepEqual(hunt.contents(car),[]);
  stand(1.54,.7);
  use(/Položit/);
  stand(0,car.len*.5+.8);
  use(/Otevřít/);
  const kit=use(/Vzít popruhy/);
  assert.equal(kit.run(),false);
  assert.match(notes.at(-1),/bočních dveří.*Upnout/);
  use(/Zavřít/);
  assert.ok(nearHome());
  assert.equal(strapCount(bag),1);
  stand();
  assert.equal(loose.run(),false);
  const tie=use(/Upnout/);
  assert.equal(tie.run(),false);
  assert.equal(tie.alt.run(),false);
  assert.equal(strapCount(bag),0);
  assert.equal(car.mesh.getObjectByName('cargo-tie-downs').parent,body);
  car.speed=14;step(20);car.speed=0;step(20);
  assert.ok(nearHome());
  use(/Uvolnit/);
  use(/Sundat/,true);
  assert.equal(strapCount(bag),1);
  assert.equal(hunt.held.root,root);
  assert.deepEqual(hunt.contents(car),[]);
});

test('roof placement and removal work without an inventory, even after an interrupted lift',t=>{
  const {world,hunt,car,a,use,stand,step}=roofSetup(t,{found:true});
  delete world.stores;
  use(/Položit.*bez popruhů/);
  use(/Upnout/);
  const lift=use(/Sundat/,true,12);
  stand(4,4);
  step(65);
  assert.equal(lift.run(),false);
  assert.equal(hunt.held,null);
  assert.deepEqual(hunt.contents(car),[a]);
  stand();
  use(/Sundat/,true);
  assert.equal(hunt.held,a);
  assert.deepEqual(hunt.contents(car),[]);
});

test('a shifted roof load stays put on a failed save and is centred when tied',t=>{
  const {a,car,bag,store,step,use}=roofSetup(t,{found:true});
  use(/Položit/);
  const home=a.root.position.clone();
  car.speed=1;step(36);
  for(let i=1;i<=30;i++) {car.speed=1-i/30;step();}
  const shifted=a.root.position.clone();
  assert.ok(shifted.distanceTo(home)>.05);
  assert.ok(buyStrap(bag,wallet));
  store.fail=true;
  use(/Upnout/);
  assert.ok(a.root.position.distanceTo(shifted)<1e-6);
  assert.equal(strapCount(bag),1);
  store.fail=false;
  use(/Upnout/);
  assert.ok(a.root.position.distanceTo(home)<1e-6);
  assert.equal(strapCount(bag),0);
});

test('a kit at the centre never blocks taking an animal at the edge, even with full inventory',t=>{
  const {car,bag,hunt,stand,offer,use,a,herd,player,step,notes}=roofSetup(t,{found:true});
  stand(0,3.35);
  use(/Otevřít/);
  assert.match(offer().label,/Nevejde/);
  use(/střecha z boku/);
  assert.match(notes.at(-1),/bez popruhů/);
  use(/Zavřít/,true);
  stand(4,4);
  use(/Odložit/,false,160);
  const b=herd.add({id:'maly',species:'rabbit',x:7,y:0,z:0,scale:1,heading:0});
  herd.down(b,{vx:0,vz:0,vy:0,spin:0});step(90);
  stand(7,.71);
  use(/Vzít/,false,220);
  stand(0,3.35);use(/Otevřít/);use(/Naložit/);
  bag.items.set(STRAP_ID,99);
  use(/taška plná/);
  assert.equal(strapCount(bag),99);
  stand(-.59,3.35);
  use(/Vyložit/);
  assert.equal(hunt.held,b);
  use(/Naložit/);
  stand(0,3.35);
  bag.items.clear();
  const kit=use(/Vzít popruhy/);
  assert.equal(kit.run(),false);
  assert.equal(strapCount(bag),1);
  assert.equal(car.mesh.getObjectByName('trunk-tie-down-kit'),undefined);
  assert.equal(hunt.cargo(car),b);
  assert.ok(player.grounded && a.root.visible);
});

for(const event of ['secured','turn','impact','brake','slope']) test('exposed cargo dynamics: '+event,t=>{
  const empty=event==='brake';
  const s=roofSetup(t,{found:empty}),{hunt,car,a,player,world,game,step,use,bag,scene,cars}=s;
  if(empty) use(/Položit.*bez popruhů/);
  const root=a.root;
  if(event==='secured') use(/Upnout/);
  const local=root.position.clone();
  const dt=1/60;
  game.car=car;
  function drive() {
    car.vGround=Math.abs(car.speed);
    car.x-=Math.sin(car.heading)*car.speed*dt;
    car.z-=Math.cos(car.heading)*car.speed*dt;
    car.mesh.position.set(car.x,car.y,car.z);
    car.mesh.rotation.set(0,car.heading,car._gr||0,'YXZ');
    hunt.update(dt,cars,true);
    assert.equal(root.scale.x,a.scale);
  }
  world.surfaceY=(x,z,near)=>({y:near>4?8:0});
  car.y=8;
  for(let i=0;i<240;i++) {
    car.speed+=event==='slope'?0:3*dt;
    drive();
  }
  assert.equal(hunt.cargo(car),a);
  assert.ok(root.position.distanceTo(local)<1e-6);
  let slid=false;
  for(let i=0;i<170 && hunt.cargo(car);i++) {
    if(event==='brake') car.speed=Math.max(0,car.speed-9*dt);
    else if(event==='impact') car._lat=9;
    else if(event==='slope') car._gr=.6;
    else {car.yaw=.79; car.heading+=car.yaw*dt;}
    drive();
    if(hunt.cargo(car) && root.position.distanceTo(local)>.03) slid=true;
  }
  if(event==='secured') {
    assert.equal(hunt.cargo(car),a);
    assert.ok(root.position.distanceTo(local)<1e-6);
    assert.ok(!slid);
    assert.equal(strapCount(bag),0);
    return;
  }
  assert.ok(slid);
  assert.equal(hunt.cargo(car),null);
  assert.equal(a.rest,false);
  assert.equal(root.parent,scene);
  const pt=root.children[0].getWorldPosition(new Vector3()), q=root.quaternion.clone();
  for(let i=0;i<12;i++)drive();
  if(event!=='slope')assert.ok(pt.distanceTo(root.children[0].getWorldPosition(new Vector3()))>1);
  assert.ok(q.angleTo(root.quaternion)>.09);
  assert.ok(root.children[0].getWorldPosition(new Vector3()).y<pt.y,"horizontal speed must not launch the load upward");
  for(let i=0;i<185;i++)drive();
  assert.ok(a.rest && a.root.visible);
  assert.equal(a.y,8);
  assert.equal(strapCount(bag),empty?0:1);
  game.car=null;
  car.speed=0;
  Object.assign(player.pos,{x:a.x,z:a.z+.7});
  player.y=8;
  world.supportY=()=>8;
  step();
  use(/Vzít na ramena/,false,220);
  assert.equal(hunt.held,a);
  assert.equal(hunt.held.root,root);
});

test('a failed last write returns a tied kit just once in the original save, not another mode',t=>{
  const {store,hunt,bag,use}=roofSetup(t);
  use(/Upnout/);
  const load=key=>{
    const b=new Bag(withCargoKits(withTrunkFinds(store)),key);
    recoverKits(b);
    return strapCount(b);
  };
  store.fail=true;
  hunt.dispose();
  assert.equal(load(bag.key),0);
  store.fail=false;
  assert.equal(load('other'),0);
  assert.equal(load(bag.key),1);
  assert.equal(load(bag.key),1);
});

test('a kit pending in a full save returns once when another kit is used',t=>{
  const {store,hunt,bag,world,use}=roofSetup(t);
  use(/Upnout/);
  bag.items.set(STRAP_ID,99);
  assert.ok(bag.save());
  hunt.dispose();
  const s=roofSetup(t);
  const next=new Bag(withCargoKits(withTrunkFinds(store)),bag.key);
  s.world.stores.bag=next;
  recoverKits(next);
  assert.equal(strapCount(next),99);
  assert.equal(JSON.parse(store.getItem(bag.key)).tiedKits,1);
  s.use(/Upnout/);
  assert.equal(strapCount(next),99);
  assert.equal(JSON.parse(store.getItem(bag.key)).tiedKits,1);
  s.use(/Uvolnit/);
  assert.match(s.offer().label,/Uvolnit/);
  next.items.set(STRAP_ID,98);
  s.use(/Uvolnit/);
  assert.equal(strapCount(next),99);
  assert.equal(JSON.parse(store.getItem(bag.key)).tiedKits,undefined);
  assert.equal(world.stores.bag,bag);
});

test('two stags in one van survive streaming, sell in reverse order for their original individual prices',t=>{
  const s=setup(t,'stag'),{hunt,herd,player,cars,step,a}=s;
  s.collect();
  const fleet=new Vehicles(s.scene);
  t.after(()=>{for(const c of fleet.cars) fleet.remove(c);});
  function park() {
    const van=fleet.add('van',0,-3.3,0);
    Object.assign(van,{cid:'l:310,-780',unlocked:true});
    cars.push(van);
    return van;
  }
  function use(rx) {
    const o=hunt.offer();
    assert.match(o.label,rx);
    assert.ok(o.run());
    step(75);
  }
  const car=park();
  Object.assign(player.pos,{x:0,z:0});
  step();
  use(/Otevřít/);use(/Naložit/);
  const b=herd.add({id:'c22',species:'stag',x:5,z:-.83,y:0,heading:Math.PI*.5,scale:.96});
  herd.down(b,{vx:0,vz:0,vy:0,spin:0});
  player.pos.x=5;step(100);
  use(/Vzít/);step(140);
  Object.assign(player.pos,{x:0,z:0});step();
  use(/Naložit/);
  assert.deepEqual(hunt.contents(car),[a,b]);
  cars.pop();fleet.remove(car);step();
  const van=park();step();
  assert.deepEqual(hunt.contents(van),[a,b]);
  player.pos.x=.5;
  use(/Otevřít/);use(/2\. Jelen/);
  assert.equal(hunt.held,b);
  atCounter(s);
  s.visit=null;step(30);
  assert.deepEqual(hunt.contents(van),[a]);
  use(/Vyložit/);
  assert.equal(hunt.held,a);
  atCounter(s);
  assert.equal(wallet.money(),wallet.START+1600+Math.round(1600*.96**3));
  assert.deepEqual(hunt.contents(van),[]);
});

test('an animal on the roof does not consume boot capacity or change which catch is unloaded',t=>{
  const {hunt,car,a,stand,use,step,herd,bag}=roofSetup(t);
  use(/Upnout/);
  const b=herd.add({id:'c33',species:'hare',x:5,z:-.83,y:0,heading:Math.PI*.5,scale:.91});
  herd.down(b,{vx:0,vz:0,vy:0,spin:0});
  stand(5,0);step(100);
  use(/Vzít do rukou/,false,190);
  stand(.52,3.3);use(/Otevřít/);use(/Naložit.*0\/2/);
  assert.deepEqual(hunt.contents(car),[a,b]);
  use(/Zavřít/,true);
  assert.ok(a.root.visible && !b.root.visible);
  use(/Otevřít/);use(/Vyložit.*Zajíc/);
  assert.equal(hunt.held,b);
  assert.deepEqual(hunt.contents(car),[a]);
  assert.equal(strapCount(bag),0);
});

function assertRoofContact(car,a) {
  const {S}=carShape(car.kind);
  const mesh=a.root.children.find(n=>n.isSkinnedMesh),v=new Vector3();
  a.root.updateMatrixWorld(true);
  let min=Infinity,flank=Infinity;
  for(let i=0;i<mesh.geometry.attributes.position.count;i++) {
    mesh.getVertexPosition(i,v).applyMatrix4(a.root.matrix);
    const gap=v.y-S.topAt(v.z,v.x);
    min=Math.min(min,gap);
    if(v.z>S.green.hdrZ && v.z<S.green.cZ) flank=Math.min(flank,gap);
  }
  assert.ok(min>-.01 && flank<.02,JSON.stringify({kind:car.kind,min,flank}));
}

test('the flank rests on the roof even when a lower antler overhangs the windscreen',t=>{
  const {car,a}=roofSetup(t);
  assertRoofContact(car,a);
});

function rangerSetup(t) {
  const s=setup(t,'stag');
  const {hunt,player,world,step,cars,scene,collect}=s;
  const data=new Map();
  const store={getItem:k=>data.get(k),setItem(k,v){if(this.fail) throw Error('quota'); data.set(k,v);}};
  const bag=new Bag(withCargoKits(withTrunkFinds(store)));
  world.stores={bag};
  const fleet=new Vehicles(scene);
  t.after(()=>{for(const c of fleet.cars) fleet.remove(c);});
  collect();
  function spawn(){
    const c=fleet.add('ranger',0,0,0);
    c.unlocked=true;
    c.cid='l:14010022,9707334';
    cars.push(c);
    return c;
  }
  const car=spawn();
  const behind=()=>{Object.assign(player.pos,{x:0,z:3.72});step();};
  const use=(rx,alt=false,n=66)=>{
    const o=alt?hunt.offer()?.alt:hunt.offer();
    assert.match(o?.label??'',rx);
    assert.ok(o.run());
    step(n);
    return o;
  };
  behind();
  use(/Otevřít čelo/);
  use(/Chybí upínací/);
  assert.equal(hunt.held,s.a);
  assert.ok(buyStrap(bag,wallet));
  return {...s,store,bag,car,behind,use,spawn,fleet};
}

test('Ranger carries a full-size stag across its open gate, keeps the kit through streaming and gives it back once', async t=>{
  const {setCarLod}=await import('../js/vehicles.js');
  const s=rangerSetup(t);
  const {hunt,step,cars,game,a,store,bag,behind,use,spawn,fleet}=s;
  let car=s.car;
  const gate=()=>car.mesh.userData.rangerTailgate.rotation.x;
  const close=hunt.offer().alt;
  use(/Naložit/,false,1);
  assert.equal(close.run(),false);
  assert.equal(hunt.offer()?.alt,undefined);
  step(65);
  assert.equal(strapCount(bag),1);
  assert.equal(gate(),Math.PI/2);
  assert.ok(a.root.visible && a.root.parent===car.mesh.userData.body);
  const old=hunt.offer();
  store.fail=true;
  use(/Upnout/);
  assert.equal(strapCount(bag),1);
  assert.ok(!car.mesh.getObjectByName('cargo-tie-downs'));
  store.fail=false;
  use(/Upnout/);
  assert.equal(old.run(),false);
  assert.equal(old.alt.run(),false);
  assert.equal(strapCount(bag),0);
  const belts=car.mesh.getObjectByName('cargo-tie-downs');
  assert.ok(belts?.visible);
  belts.geometry.computeBoundingBox();
  assert.ok(belts.geometry.boundingBox.min.y>.8 && belts.geometry.boundingBox.max.y>1.3);
  const home=a.root.position.clone();
  game.car=car;
  for(let i=0;i<120;i++){
    car.speed=i<60?i*.21:0;
    car._lat=i<60?5:-5;
    car.heading+=.021;
    step();
    assert.equal(gate(),Math.PI/2);
    assert.ok(a.root.position.distanceTo(home)<1e-6);
  }
  game.car=null;
  setCarLod(car.mesh,true);
  assert.equal(car.mesh.userData.lod.far_,false);
  cars.length=0;fleet.remove(car);step();
  car=spawn();
  setCarLod(car.mesh,true);
  behind();
  assert.equal(gate(),Math.PI/2);
  assert.equal(car.mesh.userData.lod.far_,false);
  assert.equal(belts.parent,car.mesh.userData.body);
  assert.deepEqual(hunt.contents(car),[a]);
  bag.items.set(STRAP_ID,99);
  use(/Uvolnit/);
  assert.equal(belts.parent,car.mesh.userData.body);
  bag.items.delete(STRAP_ID);
  const released=use(/Uvolnit/);
  assert.equal(released.run(),false);
  assert.equal(strapCount(bag),1);
  assert.equal(belts.parent,null);
  use(/Vyložit/,true);
  assert.equal(hunt.held,a);
  assert.equal(a.root.scale.x,1);
  use(/Zavřít čelo/,true);
  assert.equal(gate(),0);
  assert.equal(strapCount(bag),1);
});

test('Ranger loses a loose stag on hard acceleration even with straps in the bag',async t=>{
  const {driveStep}=await import('../js/vehicles.js');
  const {hunt,step,game,a,bag,car,scene,use}=rangerSetup(t);
  const field={surfaceY:()=>({y:0,road:true}),heightAt:()=>0,supportY:()=>0,collide:()=>false};
  use(/Naložit/);
  const tail=car.mesh.userData.rangerTailgate;
  step(40);
  assert.equal(hunt.cargo(car),a);
  game.car=car;
  for(let i=0;i<240;i++) {
    driveStep(car,{gas:1,steer:0},1/60,field);
    step();
    if(hunt.cargo(car)) assert.equal(tail.rotation.x,Math.PI/2);
  }
  assert.equal(hunt.cargo(car),null);
  assert.ok(a.rest && a.root.parent===scene);
  assert.equal(a.root.scale.x,1);
  assert.equal(strapCount(bag),1);
  assert.equal(tail.rotation.x,0);
});
