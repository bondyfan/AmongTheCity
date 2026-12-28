import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { Combat } = await import('../js/combat.js');
const { Player } = await import('../js/player.js');
const { CopTargets, copFistStep } = await import('../js/copfists.js');
const { FootCombat } = await import('../js/foot-combat.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { GardenContacts } = await import('../js/brozanska-ultra/contacts.js');
const { Dogs } = await import('../js/dogs.js');
const { DOG_BREEDS, PROP } = await import('../js/pedprops.js');
const { makeDog } = await import('../js/dogwalk.js');
const { MOVES } = await import('../js/fightmoves.js');
const { groundKick } = await import('../js/fightpose.js');
const { makeHuman } = await import('../js/characters/human.js');
const { installDummies } = await import('../js/characters/dummy.js');
const avatars = installDummies();

function street(t) {
  const people = [], hits = [], sounds = [], cars = [], world = {};
  const player = { pos:{x:0,z:0}, y:0, grounded:true, heading:0 };
  const source = {
    peds:people, nearest:Pedestrians.prototype.nearest,
    hurt(p,b) { hits.push({p,...b}); p.hp -= b.dmg; }
  };
  const c = new Combat({targets:[source]});
  c.impacts = Object.assign(Object.create(FootCombat.prototype), {
    world, cars:()=>cars, stats:{blows:0}, surface(){}, feedback(){}
  });
  const step = (dt,ctx) => c.update(dt,{player,...ctx});
  step(.01);
  function kennel() {
    return world.dogs ??= new Dogs(new Scene(),{world,sound:(d,event)=>sounds.push(event)});
  }
  function dog(i) {
    const dogs = kennel();
    const d = Object.assign(makeDog(4242,DOG_BREEDS[i],{x:0,z:0,h:0,side:1}),
      {id:dogs.loose.size+1, x:.045,z:-.68,h:0,tint:0xad8041,loose:true});
    dogs.loose.set(d.id,d);
    dogs.update(0,[],player.pos);
    return d;
  }
  t.after(()=>world.dogs?.dispose());
  function person(opts) {
    const p = {x:.045,z:-.66,heading:Math.PI/2,state:'down',hp:100,...opts};
    people.push(p);
    return p;
  }
  return {c,step,dog,kennel,person,hits,sounds,world,cars,player};
}

for (const [i,breed] of DOG_BREEDS.entries()) {
  test('an ordinary tap interrupts the '+breed.key+' dog once, on foot contact',t=>{
    const {c,step,dog,player,sounds,world} = street(t);
    const d = dog(i);
    d.incident = {windup:.12};
    assert.ok(c.strike());
    assert.equal(c.move,'pushKick');
    assert.ok(player.kickPlant);
    assert.equal(c.strike(),false);
    step(.20); step(MOVES.pushKick.open-.201);
    assert.deepEqual(sounds,[]);
    assert.equal(d.incident.windup,.12);
    step(.005);
    assert.deepEqual(sounds,['yelp']);
    assert.equal(d.incident.windup,0);
    assert.ok(d.incident.nextBite > world.dogs.now+1);
    world.dogs.update(.12,[],player.pos);
    assert.ok(!d.dead && d.z < -.97);
    step(.01); step(.02); step(.24); step(.23);
    assert.deepEqual(sounds,['yelp']);
    assert.equal(player.kickPlant,false);
  });
}

test('a folded shin can be in reach even with the pelvis outside the arc',t=>{
  const {c,step,person,hits} = street(t);
  const j = {hips:{x:1.04,y:.14,z:-.8},chest:{x:1.34,y:.15,z:-.85},
    lowerLegL:{x:.37,y:.19,z:-.62},footL:{x:-.06,y:.08,z:-.72}};
  const p = person({x:1.04,z:-.8,lyingHeading:1,cit:{joints:()=>j}});
  c.strike();
  assert.equal(c.move,'kick');
  step(.21); step(.24); // skip the entire contact window
  assert.equal(hits.length,1);
  assert.equal(p.hp,80);
  assert.equal(hits[0].launch,false);
  assert.equal(hits[0].vy,0);
});

test('a lateral legacy fall uses the rotated feet as its anchor',t=>{
  const {c,step,person} = street(t);
  const p = person({x:-1.16,mesh:{quaternion:{x:0,y:0,z:-Math.SQRT1_2,w:Math.SQRT1_2}}});
  c.strike(); step(.2); step(.16);
  assert.equal(p.hp,80);
});

test('a missed stomp cannot transfer to a neighbour or retry inside the window',t=>{
  const {c,step,person,hits} = street(t);
  const p = person({state:'ko',prone:true});
  c.strike(); step(.22);
  p.prone = false;
  person();
  step(.125);
  p.prone = true;
  step(.02);
  assert.deepEqual(hits,[]);
});

test('a knockdown only allows the stomp after the trunk has settled',t=>{
  const {c,person,player} = street(t);
  const joints = {hips:{x:0,y:.32,z:-.65},chest:{x:0,y:.61,z:-.74},
    lowerLegR:{x:.08,y:.19,z:-.78},footR:{x:.07,y:.08,z:-.59}};
  const p = person({state:'ko',mesh:{},cit:{joints:()=>joints,actDur:()=>.833,act(){}}});
  const r = {p,t0:0,mode:'fall'};
  c.crowd._now=.48;
  c.crowd._fall(r,.01);
  assert.ok(r.touchedDown && !p.prone);
  c.crowd._now=.8;
  c.crowd._fall(r,.01);
  assert.ok(p.prone);
  assert.equal(c._groundTarget(player),false);
  joints.hips.y=.14;
  joints.chest.y=.16;
  c.strike();
  assert.equal(c.move,'kick');
});

test('a stomp cannot turn into a push when a dog moves in during recovery',t=>{
  const {c,step,dog,person,hits,sounds} = street(t);
  const p = person({state:'ko',prone:true});
  c.strike(); step(.2);
  p.prone = false;
  dog(1);
  step(.17);
  assert.equal(c.move,'kick');
  assert.deepEqual([hits,sounds],[[],[]]);
});

test('removing a dog during windup cannot redirect to a second dog or a person',t=>{
  const {c,step,dog,person,hits,sounds,world} = street(t);
  const d = dog(2);
  c.strike(); step(.19);
  world.dogs.loose.delete(d.id);
  dog(3);
  person();
  step(.17);
  assert.deepEqual([hits,sounds],[[],[]]);
});

test('leaving range, turning, jumping or drawing a weapon prevents contact',t=>{
  for (const change of ['distance','turn','jump','weapon','dead','height']) {
    const {c,step,dog,sounds,player} = street(t);
    const d = dog(3);
    c.strike(); step(.22);
    if (change==='distance') d.z=-2;
    if (change==='jump') player.grounded=false;
    if (change==='dead') d.dead=true;
    if (change==='height') d.gy=2;
    step(.15,{armed:change==='weapon',camYaw:change==='turn' ? Math.PI : 0});
    assert.deepEqual(sounds,[],change);
    c.reset();
    assert.equal(player.kickPlant,false);
  }
});

test('solid cover arriving during the downswing blocks people and dogs',t=>{
  for (const type of ['wall','door','car','fence','gate']) for (const animal of [true,false]) {
    const {c,step,dog,person,hits,sounds,world,cars} = street(t);
    if (animal) dog(3); else person();
    c.strike(); step(.23);
    assert.equal(c.move,animal ? 'pushKick' : 'kick');
    if (type==='wall') world.solidAt=(x,y,z)=>z<-.26;
    if (type==='door') world.interiors={traceImpact:()=>({kind:'door',distance:.3})};
    if (type==='car') cars.push({x:0,z:-.35,len:.2,wid:1});
    if (type==='fence' || type==='gate') {
      const contacts=new GardenContacts();
      contacts.segment(-1,-.4,1,-.4,.04,0,1.3);
      if (type==='fence') world.gardens={contacts};
      else world.gardenContacts=contacts;
    }
    step(.13);
    assert.deepEqual([hits,sounds],[[],[]],type);
  }
});

test('standing punches ignore falling, hidden, carried and distant bodies',t=>{
  const {c,step,person,dog,hits} = street(t);
  const p = person({state:'walk'});
  person({state:'rag'}); person({carried:true}); person({mesh:{visible:false}});
  person({z:-1.7}); person({z:.6}); person({state:'ko',prone:false});
  dog(3).z=-1.24;
  c.strike(); step(.2);
  assert.equal(c.move,'jab');
  assert.equal(hits.length,1);
  assert.ok(hits[0].p===p);
});

test('a standing target straight ahead keeps the jab when a dog is beside them',t=>{
  const {c,step,dog,person,sounds} = street(t);
  const p = person({x:0,z:-1,state:'walk'});
  dog(3).x=.25;
  c.strike(); step(.2);
  assert.equal(c.move,'jab');
  assert.equal(p.hp,88);
  assert.deepEqual(sounds,[]);
});

test('recoil respects a taut leash and preserves the connection to the walker',t=>{
  const {c,step,kennel,player,sounds} = street(t);
  const dogs = kennel();
  const owner = {pid:17,prop:PROP.DOG,breed:1,propTint:0x68472c,
    heading:0,x:0,z:.5,speed:0,state:'walk'};
  dogs.update(0,[owner],player.pos);
  const d = owner.dog;
  Object.assign(d,{x:0,z:-.69});
  c.strike(); step(.2); step(.15);
  dogs.update(.2,[owner],player.pos);
  assert.deepEqual(sounds,['yelp']);
  assert.equal(d.z,-.69);
  assert.equal(d.recoil.travel,0);
  assert.equal(c._kick.foot.recoil,d.recoil);
  assert.ok(d.head < 0 && owner.dog===d && !d.loose);
});

test('a guard dog recoils inside the plot and cannot bite through the kick',t=>{
  const {c,step,kennel,player,sounds} = street(t);
  const dogs = kennel();
  const yard = {id:'yard',seed:65539,ring:[[-2,-1.3],[2,-1.3],[2,2],[-2,2]],
    points:[{x:0,z:-.66},{x:.1,z:-.66}]};
  dogs.env.forEachDogYard = (focus,range,visit)=>visit(yard);
  dogs.update(0,[],player.pos);
  const d = dogs.yards.get(yard.id);
  Object.assign(d,{h:Math.PI,x:0,z:-.66,windup:.16,bite:.96});
  c.strike(); step(.2); step(.16);
  dogs.update(.2,[],player.pos);
  assert.ok(sounds.includes('yelp'));
  assert.equal(d.windup,0);
  assert.equal(d.bite,0);
  assert.ok(d.nextBite > dogs.now && d.z>=-.77);
});

test('a protruding neck cannot take a hit through the gate behind it',t=>{
  const {c,step,dog,world,sounds} = street(t);
  Object.assign(dog(3),{z:-.97,h:Math.PI});
  const contacts = world.gardenContacts = new GardenContacts();
  contacts.segment(-1,-.87,1,-.87,.04,0,1.3);
  c.strike(); step(.2); step(.15);
  assert.equal(c.move,'pushKick');
  assert.deepEqual(sounds,[]);
});

test('a prone officer flinches and stays down, a recycled slot never takes the blow',t=>{
  for (const recycle of [true,false]) {
    const {c,step} = street(t);
    const times = [];
    const r = {x:.045,y:0,z:-.68,hp:100,heading:1.55,gen:0,state:'cover',
      fist:{mode:'lie',t0:0,until:2},body:{actDur:()=>.84,act:(key,t)=>times.push(t)}};
    c.targets = [new CopTargets({out:[r],_t:1})];
    c.strike(); step(.24);
    assert.equal(c.move,'kick');
    if (recycle) r.gen++;
    step(.12);
    copFistStep(r,1.02,.02,{});
    assert.equal(r.hp,recycle ? 100 : 80);
    assert.equal(r.fist.mode,'lie');
    assert.equal(times[0]<.84,!recycle);
  }
});

test('dispatch holds the patient but lets a settled ragdoll absorb the impulse',()=>{
  const crowd = Object.assign(Object.create(Pedestrians.prototype),{_gy:()=>0});
  const position = {x:0,y:0,z:-.68};
  const p = {x:0,z:-.68,state:'down',mesh:{position},hp:85,lyingHeading:0,rescueCase:{},
    cit:{beginFall:()=>dt=>{position.z-=dt;return true;}}};
  crowd.hurt(p,{move:'kick',dmg:20,panic:0});
  crowd._ragStep(p,.02);
  assert.equal(p.fall,null);
  assert.ok(p.z<-.69);
  crowd._ragStep(p,4);
  assert.equal(p.state,'down');
  assert.equal(p.hp,65);
});

test('holding forward plants the player for the kick and releases on recovery',t=>{
  const {c,person} = street(t);
  const player = new Player(new Scene(),0,0,0,'runner:1');
  t.after(()=>player.dispose());
  const input = {moveX:0,moveZ:0,keys:new Set()};
  const world = {collide:()=>false,supportY:()=>0};
  const tick = ()=>{
    player.update(1/60,{input,world,camYaw:0});
    c.update(1/60,{player,camYaw:0,input});
  };
  tick(); tick();
  const p = person();
  input.moveZ = -1;
  c.strike();
  for (let i=0;i<42;i++) tick();
  assert.equal(p.hp,80);
  assert.equal(player.pos.z,0);
  for (let i=0;i<15;i++) tick();
  assert.ok(player.pos.z<0);
});

test('the push extends heel first, down and through contact with a planted left foot',t=>{
  const m = MOVES.pushKick;
  assert.ok(m.open < MOVES.kick.open);
  for (const avatar of avatars) {
    const b = makeHuman(avatar,{}, {near:true});
    t.after(()=>b.dispose());
    for (const height of [.16,.46]) {
      const pose = (sec,recoil)=>{
        b.walk(0,0);
        groundKick(b,sec/m.end,{height,forward:.50,side:.04,recoil},m);
        b.pose();
        return b.joints();
      };
      const knee = pose(.195), hit = pose(m.open), through = pose(.355), back = pose(.57);
      const pinned = pose(.436,{travel:0});
      assert.ok(Math.abs(pinned.footR.z-hit.footR.z)<.05);
      assert.ok(hit.footR.z < knee.footR.z-.18);
      assert.ok(hit.footR.y < knee.footR.y-.10);
      assert.ok(hit.toesR.y > hit.footR.y);
      assert.ok(through.footR.z < hit.footR.z-.15);
      assert.ok(knee.footL.distanceTo(through.footL)<.035);
      assert.ok(back.footR.y < .17);
    }
  }
});

test('the supporting ankle stays planted as the sole descends to two heights',t=>{
  for (const avatar of avatars) {
    const b = makeHuman(avatar,{}, {near:true});
    t.after(()=>b.dispose());
    for (const height of [.175,.49]) {
      const pose = sec=>{
        b.walk(0,0);
        groundKick(b,sec/MOVES.kick.end,{height,forward:.66,side:.04});
        b.pose();
        return b.joints();
      };
      const apex = pose(.235), hit = pose(MOVES.kick.open), back = pose(.675);
      assert.ok(apex.footR.y > hit.footR.y+.08);
      assert.ok(Math.abs(hit.toesR.y-height)<.065);
      assert.ok(Math.abs(hit.toesR.z+.66)<.09);
      assert.ok(apex.footL.distanceTo(hit.footL)<.035);
      assert.ok(back.footL.distanceTo(hit.footL)<.035);
      assert.ok(back.footR.y < .17);
    }
  }
});
