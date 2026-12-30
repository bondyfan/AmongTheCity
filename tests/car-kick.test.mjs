import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { Combat, MOVES } = await import('../js/combat.js');
const { FootCombat } = await import('../js/foot-combat.js');
const { Vehicles } = await import('../js/vehicles.js');
const { makeHuman } = await import('../js/characters/human.js');
const { installDummies } = await import('../js/characters/dummy.js');
const avatars = installDummies();

function street(car = {x:0,z:-1.6,heading:Math.PI/2,len:4,wid:1.8}) {
  const cars = [car], people = [], hits = [], swings = [], world = {};
  const player = {pos:{x:0,z:0},y:0,heading:0,grounded:true};
  const src = {nearest(x,z,r,want) { return people.find(want); }, hurt(p,b) { p.hp -= b.dmg; }};
  const c = new Combat({targets:[src]});
  c.impacts = Object.assign(Object.create(FootCombat.prototype), {
    world, cars:()=>cars, stats:{blows:0}, feedback(){},
    surface(hit,kind,damage) { hits.push({hit,kind,damage,move:c.move}); }
  });
  c.onSwing(m=>swings.push(m));
  const step = (dt,ctx) => c.update(dt,{player,...ctx});
  step(.01);
  const combo = () => {
    c.strike('light');
    step(.16);
    c.strike('light');
    step(.14);
  };
  return {c,step,combo,player,car,cars,people,hits,swings,world};
}

test('three light taps meet the actual side panel once per strike, fist, heel, fist',t=>{
  const fleet = new Vehicles(new Scene());
  const car = fleet.add('octavia',0,-1.54,Math.PI/2,0x325689);
  t.after(()=>fleet.remove(car));
  const {c,combo,step,player,hits,swings} = street(car);
  combo();
  assert.equal(c.move,'carKick');
  assert.equal(player.kickPlant,true);
  step(.21); step(MOVES.carKick.open-.211);
  assert.equal(hits.length,1);
  step(.005); step(.02);
  assert.equal(hits.length,2);
  const {hit} = hits[1];
  assert.equal(hit.object,car);
  assert.equal(hit.kind,'car');
  assert.equal(hit.part,'body');
  assert.ok(hit.anchor.isMesh);
  assert.ok(hit.point.y>.5 && hit.point.y<.85 && hit.point.y<hits[0].hit.point.y-.4);
  assert.ok(Math.abs(hit.distance-c._kick.foot.forward)<.001);
  c.strike('light');
  step(.24); step(.04);
  assert.equal(player.kickPlant,false);
  step(.23); step(.02);
  assert.deepEqual(swings,['jab','carKick','hook']);
  assert.deepEqual(hits.map(h=>h.move),swings);
  assert.deepEqual(hits.map(h=>h.damage),[25,MOVES.carKick.dmg,42]);
  assert.ok(hits.every(h=>h.kind==='melee' && h.hit.object===car));
  assert.equal(c.impacts.stats.blows,3);
});

test('holding attack uses the same combo and sends one material impact per hit',()=>{
  const {c,step,car,swings} = street();
  const impacts = [];
  delete c.impacts.surface;
  c.impacts.fx = {impact(hit,melee) { impacts.push({hit,melee,move:c.move}); }};
  for (let i=0;i<115;i++) step(1/60,{input:{attackHeld:true}});
  assert.deepEqual(swings,['jab','carKick','hook']);
  assert.deepEqual(impacts.map(r=>r.move),swings);
  assert.ok(impacts.every(r=>r.melee && r.hit.object===car));
});

test('a late frame retraces a moving car at contact and cannot double hit',()=>{
  const {combo,step,car,hits} = street();
  combo();
  step(.22);
  car.z -= .13;
  step(.18); step(.20);
  assert.equal(hits.length,2);
  assert.ok(Math.abs(hits[1].hit.point.z+.83)<1e-6);
});

test('the kick misses once, without transferring to a different car or a person',()=>{
  for (const change of ['depart','turn','height','replace','wall','gate','person','weapon','jump','board']) {
    const {combo,step,player,car,cars,world,people,hits,c} = street();
    combo();
    assert.equal(c.move,'carKick');
    step(.20);
    const p = {x:0,z:-.46,state:'walk',hp:100};
    if (change==='depart') car.z -= 2;
    if (change==='height') car.y = 3;
    if (change==='replace') cars[0] = {...car};
    if (change==='wall') world.solidAt = (x,y,z)=>z<-.26;
    if (change==='gate') world.gardenContacts = {collide:p=>p.z<-.2};
    if (change==='person') people.push(p);
    if (change==='jump') player.grounded = false;
    if (change==='board') player.boarding = {};
    step(.105,{camYaw:change==='turn' ? Math.PI : 0, armed:change==='weapon'});
    // Restore the original hit while the window is still open.
    car.z=-1.6; car.y=0; cars[0]=car; people.length=0;
    delete world.solidAt; delete world.gardenContacts;
    step(.015,{camYaw:0});
    assert.equal(hits.length,1,change);
    assert.equal(p.hp,100);
    c.reset();
    assert.equal(player.kickPlant,false);
  }
});

test('a cross stays a punch outside heel range, behind cover or facing a fighter',()=>{
  for (const state of ['behind','far','hidden','ghost','tram','gap','fence','fighter','air']) {
    const {c,combo,car,world,player,people} = street();
    if (state==='behind') car.z = 1.6;
    if (state==='far') car.z = -2.22;
    if (state==='hidden') car.mesh = {visible:false};
    if (state==='ghost') car.ghost = true;
    if (state==='tram') car.tram = true;
    if (state==='gap') car.mesh = {userData:{traceCar:()=>null}};
    if (state==='fence') world.gardenContacts = {collide:p=>p.z<-.2};
    if (state==='fighter') people.push({x:.42,z:-.5,state:'brawl',hp:100});
    if (state==='air') player.grounded = false;
    combo();
    assert.equal(c.move,'cross',state);
  }
});

test('a grounded target keeps priority on the second tap and taking cover cancels the kick',()=>{
  const {c,step,people,player,hits} = street();
  c.strike();
  step(.16);
  people.push({x:.045,z:-.46,heading:Math.PI/2,state:'down',hp:100});
  c.strike();
  step(.14);
  assert.equal(c.move,'kick');
  step(.23); step(.13);
  assert.equal(people[0].hp,80);
  assert.equal(hits.length,1);
  c.reset();
  people.length=0;
  c.strike();
  step(.16);
  c.strike();
  step(.14);
  assert.equal(c.move,'carKick');
  step(.18);
  step(.15,{hold:true});
  assert.equal(c.move,null);
  assert.equal(player.kickPlant,false);
  assert.equal(hits.length,2);
});

test('the heel rises to the panel, braces there and retracts over a planted left foot',t=>{
  for (const avatar of avatars) {
    const b = makeHuman(avatar,{}, {near:true});
    b.group.scale.setScalar(.9);
    t.after(()=>b.dispose());
    for (const distance of [.38,.72,.87]) {
      const {c,combo,step,player,car} = street();
      player._cit = b;
      car.z = -distance-car.wid/2;
      combo();
      assert.equal(c.move,'carKick');
      const pose = dt=>{
        step(dt);
        b.walk(0,0);
        player.combatPose();
        b.pose();
        return b.joints();
      };
      const knee = pose(.165), hit = pose(.136), back = pose(.215), rest = pose(.078);
      assert.ok(hit.footR.y > .48 && hit.toesR.y>hit.footR.y+.09);
      assert.ok(hit.footR.z < knee.footR.z-.17 && back.footR.z > hit.footR.z+.17);
      assert.ok(Math.abs(hit.footR.z+distance-.09)<.05);
      assert.ok(Math.abs(hit.footR.y+.054-c._kick.foot.height)<.055);
      assert.ok(knee.footL.distanceTo(hit.footL)<.035 && back.footL.distanceTo(hit.footL)<.035);
      assert.ok(rest.footR.y<.17);
    }
  }
});
