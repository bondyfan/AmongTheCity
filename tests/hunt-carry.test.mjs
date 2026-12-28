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
const {Vehicles}=await import('../js/vehicles.js');
const {createHunting}=await import('../js/hunting/carry.js');
const {createHuntTrunk}=await import('../js/hunting/trunk.js');
const {createHuntSale}=await import('../js/hunting/sale.js');
installDummies();

function setup(t,species='roe') {
  wallet.reset();
  const scene=new Scene(), player=new Player(scene,0,0,0,'hunter:1');
  const input={keys:new Set(),moveX:0,moveZ:0}, cars=[], game={mode:'play'};
  const world={surfaceY:()=>({y:0}),supportY:()=>0,collide:()=>false,city:{chunkIndex:{get:()=>({})}}};
  const herd=world.wildlife=new Wildlife(scene,world);
  const a=herd.add({species,x:0,y:0,z:-1.12,heading:Math.PI*.5,scale:1,id:'w2,0/1'});
  const trunk=createHuntTrunk(),sale=createHuntSale();
  const s={a,player,world,herd,scene,cars,game,input,stowed:0,visit:null};
  const hunt=s.hunt=createHunting({world,scene,player,game,wallet,notify:()=>{},visit:()=>s.visit,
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
  const {player,world,hunt,a}=s;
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
  assert.equal(wallet.money(),wallet.START+PRICE.job.hunt[a.species]);
}
test('walk-in sale with no car',t=>{
  const s=setup(t,'hare');s.collect();atCounter(s);
});

test('a removed non-streaming car returns one recoverable catch, stale cargo cannot unload',t=>{
  const s=setup(t,'rabbit'),{hunt,a,player,cars,step}=s;
  s.collect();
  const car={x:player.pos.x,y:0,z:player.pos.z-.7,heading:0};
  cars.push(car);
  assert.ok(s.ctx.transfer(car,a,null));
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
  const s=setup(t,'boar'),{hunt,a,player,game,cars,step}=s;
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
