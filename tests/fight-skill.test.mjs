import test from 'node:test';
import assert from 'node:assert/strict';
import { Combat } from '../js/combat.js';
import { fighterOf, readPunch, responseOf } from '../js/fightmoves.js';
import { hullContains, hullPushOut } from '../js/carhull.js';

function fighter(skill, read) {
  for (let pid=1; pid<=2000; pid++) {
    const profile = fighterOf(pid);
    if (profile.skill === skill && responseOf(pid, 'm30', 88) === 'fight' &&
        (!read || readPunch(pid, 0, profile, false) === read)) return pid;
  }
  assert.fail('No fighter found');
}

function encounter(pid, world = {}) {
  const player = { pos: { x: 0, z: 0 }, heading: 0, y: 0 };
  const poses = [], hits = [], feedback = [], crimes = [];
  const joint = () => ({ rotation: { x:0, y:0, z:0 } });
  const p = { x: 0, z: -1, heading: Math.PI, pid, arch: 'm30', hp: 100, state: 'walk',
    mesh: { position: { y: 0 } }, animate() {},
    cit: { act(role) { poses.push(role); }, actDur: () => .5,
      parts: { chest:joint(), torso:joint(), head:joint(), legL:joint(), legR:joint() } } };
  const peds = {
    peds:[p],
    nearest(x,z,r,want) { return Math.hypot(p.x-x,p.z-z) < r && want(p) ? p : null; },
    hurt(p, b) { p.hp -= b.dmg; if (b.down) p.state = 'ko'; return true; },
    takeOver(p,state) { p.state = state; return true; },
    handBack(p) { p.state = 'walk'; },
  };
  const c = new Combat({ peds, vitals:{ damage(n) { hits.push({n, t:c.now}); } } });
  c.onCrime(kind => crimes.push(kind));
  c.impacts = { world, melee:()=>false, separated:()=>false, feedback:msg=>feedback.push(msg) };
  function step(dt = 1/60) {
    c.update(dt, {player});
  }
  function wait(seconds) { for (let i=0; i<Math.round(seconds*60); i++) step(); }
  step();
  return {c, player, p, step, wait, hits, crimes, feedback, poses};
}

test('nerve and technique vary independently, and decisions do not reroll per frame', () => {
  const counts = {};
  for (let id=1; id<=5000; id++) {
    const profile = fighterOf(id);
    assert.equal(profile, fighterOf(id));
    const r = counts[profile.skill] ??= {total:0, dodge:0, fight:0};
    r.total++;
    if (responseOf(id, 'm30', 88) === 'fight') r.fight++;
    if (['left', 'right'].includes(readPunch(id, 0, profile, false))) r.dodge++;
    assert.notEqual(readPunch(id, 0, profile, true),'parry');
  }
  for (const r of Object.values(counts)) assert.ok(r.fight/r.total > .5 && r.fight/r.total < .73);
  assert.ok(counts.novice.dodge/counts.novice.total < .13);
  assert.ok(counts.regular.dodge/counts.regular.total > .16);
  assert.ok(counts.trained.dodge/counts.trained.total > .34);
});

test('a trained fighter can interrupt a fast combination with a visible slip and a reply', () => {
  const {c, p, wait, feedback, crimes, hits} = encounter(fighter('trained','right'));
  c.strike();
  wait(.2);
  assert.equal(p.hp,88);
  assert.equal(p.brawl,true);
  c.strike();
  wait(.19);
  assert.equal(c.move,'cross');
  assert.ok(Math.abs(p.x) > .1 && Math.abs(p.cit.parts.chest.rotation.z) > .1);
  wait(.14);
  assert.equal(c._contactAt,-Infinity);
  assert.equal(p.hp,88);
  assert.deepEqual(crimes,['rvacka']);
  assert.ok(feedback.includes('Úhyb'));
  c.strike();
  wait(.7);
  assert.equal(p.state,'brawl');
  assert.ok(hits.length > 0);
  assert.equal(p.cit.parts.chest.rotation.z,0);
});

test('a quick front parry also opens a counter, without awarding damage for the block', () => {
  const {c, p, wait, feedback, hits, crimes} = encounter(fighter('trained','parry'));
  c.strike(); wait(.2); c.strike(); wait(.85);
  assert.equal(p.hp,88);
  assert.ok(feedback.includes('Vykryto'));
  assert.equal(hits.length,1);
  assert.equal(crimes.length,1);
});

test('a slip needs space, can switch sides and cannot phase through new obstacles', () => {
  for (const mode of ['blocked','reverse','late','drop']) {
    let closed = false;
    const world = {
      collide:pos=>mode==='blocked' || (mode==='late' && closed) || (mode==='reverse' && pos.x<0),
      supportY:()=>mode==='drop' ? -2 : 0,
    };
    const {c,p,player,wait,step} = encounter(fighter('trained','right'), world);
    assert.ok(c.crowd.challenge(p,player));
    c.strike('heavy');
    wait(.05);
    closed = true;
    step(.22);
    if (mode==='reverse') {
      assert.ok(p.x > .25);
      assert.equal(p.hp,100);
    } else {
      assert.ok(Math.abs(p.x) < .15);
      assert.equal(p.hp,68);
    }
  }
});

test('no dodge during a punch, from behind or against a well-timed player counter', () => {
  for (const mode of ['busy','rear','counter']) {
    const {c,p,player,wait} = encounter(fighter('trained','left'));
    c.crowd.challenge(p,player);
    if (mode==='busy') wait(.42);
    if (mode==='rear') p.heading=0;
    if (mode==='counter') c.counterUntil=c.now+.5;
    c.strike('heavy');
    assert.equal(c.crowd.list[0].slip,null);
    if (mode!=='busy') { wait(.29); assert.equal(p.hp,mode==='counter' ? 52 : 68); }
  }
});

test('driver comes round either end of a rotated car, never punching through the body', () => {
  for (const heading of [0,.9,-2.8]) for (const end of [-1,1]) {
    const cs = Math.cos(heading), sn = Math.sin(heading);
    const car = {x:0,z:0,len:4.7,wid:1.9,heading,y:0};
    const world = { carHulls:()=>[car], collide:(pos,r)=>hullPushOut(pos,r,car), supportY:()=>0 };
    const {c,p,player,step,hits,crimes,poses} = encounter(fighter('regular'),world);
    const place = (x,z)=>({x:x*cs+z*sn,z:z*cs-x*sn});
    Object.assign(p,place(-1.5,end*.35));
    player.pos=place(1.48,end*.25);
    c.impacts.separated=()=>Math.abs(p.x*cs-p.z*sn)<1 && Math.abs(p.z*cs+p.x*sn)<2.35;
    assert.ok(c.crowd.challenge(p,player));
    assert.equal(c.crowd.challenge(p,player),false);
    let farthest=0;
    for (let i=0; i<420 && !hits.length; i++) {
      step();
      farthest=Math.max(farthest,end*(p.z*cs+p.x*sn));
      assert.ok(!hullContains(car,p.x,p.z,.27));
      if (p.x*cs-p.z*sn < 0) assert.equal(hits.length,0);
    }
    assert.ok(farthest>2.6);
    assert.equal(hits.length,1);
    assert.equal(crimes.length,0);
    assert.ok(!poses.includes('hitHead'));
    player.inCar=car;
    step();
    assert.equal(p.brawl,false);
    assert.equal(p.state,'walk');
  }
});

test('weaker opponents take longer to land their first blow and do less damage', () => {
  const first = ['novice','regular','trained'].map(skill=>{
    const {c,p,player,wait,hits}=encounter(fighter(skill));
    c.crowd.challenge(p,player);
    wait(1.22);
    return hits[0];
  });
  assert.ok(first[0].t > first[1].t && first[1].t > first[2].t);
  assert.deepEqual(first.map(h=>h.n),[4,6,8]);
});

test('no aggression from an absent or injured driver, no reaching through a wall', () => {
  const {c,p,player,wait,hits}=encounter(fighter('regular'));
  assert.ok(!c.crowd.challenge({...p},player));
  p.hp=30;
  assert.ok(!c.crowd.challenge(p,player));
  p.hp=100;
  c.crowd.challenge(p,player);
  c.impacts.separated=()=>true;
  wait(1.5);
  assert.equal(hits.length,0);
  assert.equal(c.crowd.list.length,0);
  assert.equal(p.brawl,false);
});

test('a trained walker can see an opening hook, step away and return it without losing health', () => {
  const {c,p,wait,hits,crimes}=encounter(fighter('trained','right'));
  c.strike('heavy');
  wait(.25);
  assert.ok(Math.abs(p.x)>.25);
  assert.equal(p.hp,100);
  assert.deepEqual(crimes,[]);
  wait(.6);
  assert.equal(p.brawl,true);
  assert.equal(hits[0].n,8);
});

test('no free dodge against a surprise hook or from behind cover or another target', () => {
  for (const mode of ['untrained','rear','sitting','wall','blocked','bystander','panic']) {
    const {c,p,wait}=encounter(fighter(mode==='untrained'?'regular':'trained','left'),
      {collide:()=>mode==='blocked'});
    if(mode==='sitting') p.pose=2;
    if(mode==='panic') p.calm=1;
    if(mode==='rear') p.heading=0;
    if(mode==='wall') c.impacts.separated=()=>true;
    if(mode==='bystander') c.targets.push({nearest:()=>({...p,z:-.6}),hurt:()=>false});
    c.strike('heavy');
    assert.equal(c.crowd.list.length,0,mode);
    if(mode==='wall' || mode==='bystander') continue;
    wait(.25);
    assert.equal(p.hp,68,mode);
  }
});

test('a trained one-two leaves time to guard, and a blocked jab earns no quick follow-up', () => {
  for (const guard of ['early','late','none']) {
    const {c,p,player,hits}=encounter(fighter('trained'));
    c.crowd.challenge(p,player);
    for(let i=0;i<80;i++) {
      const block=guard==='early' || (guard==='late' && i>=56);
      c.update(1/60,{player,block});
    }
    assert.equal(hits.length,guard==='none' ? 2 : 1);
    if(guard==='none') assert.ok(hits[1].t - hits[0].t > .4);
    if(guard==='late') assert.ok(c.counterUntil>c.now);
    if(guard==='early') assert.ok(hits[0].n<=2);
  }
});
