import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Combat } from '../js/combat.js';
import { CopTargets } from '../js/copfists.js';
import { CrimeLaw, CALL_T } from '../js/crimelaw.js';
import * as W from '../js/wanted.js';
import { ARMS } from '../js/armory.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { FootCombat } = await import('../js/foot-combat.js');

function incident(before = 0) {
  W.reset();
  if (before) W.add(before);
  const cop = { state:'seize', x:0, y:0, z:-6, hp:100, gen:1 };
  const reports = [];
  const law = new CrimeLaw({ wanted:W, witnesses:()=>[{}, {}, {}] });
  const combat = new Combat({ targets:[new CopTargets({ out:[cop] })] });
  const report = (...args) => { reports.push(args[0]); law.report(...args); };
  combat.onCrime(report);
  const gun = Object.assign(Object.create(FootCombat.prototype), {
    combat, report, world:{}, stats:{ shots:0, hunted:0 }, alertAt:0, cars:()=>[],
    hands:{}, sounds:{ fire(){} }, hud:{ feedback(){} }, fx:{ fire(){}, impact(){} },
  });
  const advance = secs => {
    for(let i=0;i<Math.round(secs*60);i++) { law.update(1/60); W.update(1/60); }
  };
  advance(1);
  function shoot(y=1.1,x=0,slot=1) {
    gun.arms={ slot, gun:ARMS[slot], zoom:0 };
    gun.fire({pos:{x:0,z:0},y:0,heading:0}, {
      position:{x:0,y:1.408,z:0}, getWorldDirection:d=>d.set(x,y-1.408,-6).normalize()
    },0);
  }
  return {shoot,advance,law,gun,reports,cop};
}

for (const patrol of [true,false]) {
  test('noise, harmless impacts and hunting never alert '+(patrol?'a patrol':'witnesses'),()=>{
    const {gun,shoot,advance,law,reports} = incident();
    const messages=[];
    law.policeAt=()=>patrol;
    law.toast=text=>messages.push(text);
    gun.combat.targets=[];
    shoot(10);
    gun.world.heightAt=()=>0;
    shoot(-1);
    assert.equal(gun.stats.last.kind,'ground');
    gun.world.interiors={
      traceImpact:()=>({distance:2,kind:'solid',point:{x:0,y:1,z:-2}}),
      applyImpact:()=>({handled:true,destroyed:false}),
    };
    shoot();
    assert.equal(gun.stats.last.kind,'solid');
    delete gun.world.interiors;
    for (const kind of ['birds','wildlife']) {
      const object={};
      gun.world[kind]={trace:()=>({distance:3,object}),hit:()=>({hp:0}),name:()=>kind};
      shoot();
      delete gun.world[kind];
    }
    assert.equal(gun.stats.hunted,2);
    assert.equal(law.calls.length,0);
    advance(CALL_T+1);
    assert.deepEqual([reports,messages,W.heat(),W.stars(),W.radioReports.reason],[[],[],0,0,null]);

    // Missing first must not suppress a damaging shot in the same burst.
    const car={x:0,y:0,z:-5};
    gun.cars=()=>[car];
    shoot();
    shoot();
    assert.equal(car.damage,.032);
    assert.deepEqual(reports,['strelba']);
    assert.equal(law.calls.length,patrol ? 0 : 1);
    assert.equal(W.stars(),patrol ? 1 : 0);
    advance(CALL_T+1);
    assert.deepEqual([W.stars(),W.radioReports.reason],[1,'shooting']);
  });
}

test('a shotgun can hit game and break a window in the same shot, with one report',()=>{
  const {gun,shoot,reports,law} = incident();
  gun.combat.targets=[];
  const object={};
  gun.world.birds={trace:(o,d)=>Math.hypot(d.x,d.y)<.001 ? {distance:2,object} : null,
    hit:()=>({hp:0}),name:()=>'Holub'};
  let hits=0;
  gun.world.interiors={
    traceImpact:(o,d)=>({distance:4,kind:'solid',point:{x:o.x+d.x*4,y:o.y+d.y*4,z:o.z+d.z*4}}),
    applyImpact:()=>({handled:true,pane:true,stage:++hits,destroyed:false}),
  };
  shoot(1.408,0,9);
  assert.equal(gun.stats.hunted,1);
  assert.equal(hits,ARMS[9].pellets-1);
  assert.deepEqual(reports,['strelba']);
  assert.equal(law.calls.length,1);
});

test('only new damage counts, including a door that is still standing',()=>{
  const {gun,shoot,reports}=incident();
  const car={x:0,z:-3,damage:1.2};
  gun.cars=()=>[car];
  shoot();
  assert.equal(gun.stats.last.kind,'car');
  assert.deepEqual(reports,[]);
  gun.world.interiors={
    traceImpact:()=>({distance:.5,kind:'door',point:{x:0,y:1,z:-.5}}),
    applyImpact:()=>({handled:true,destroyed:false}),
  };
  shoot();
  assert.deepEqual(reports,['strelba']);
});

test('a burst already reported as an injury gets no second call for property damage',()=>{
  const {gun,shoot,law,reports}=incident();
  shoot();
  const car={x:0,z:-4};
  gun.cars=()=>[car];
  shoot();
  assert.equal(car.damage,.016);
  assert.deepEqual(reports,['napadeni_policisty']);
  assert.equal(law.calls.length,0);
});

test('one shot takes exactly one path from crosshair through officer health to the police report', () => {
  for (const [height,kind,hp,heat,stars] of [[1.1,'body',66,46,2],[1.61,'head',0,80,3]]) {
    const {gun,shoot,advance,reports,law,cop} = incident();
    shoot(height);
    advance(CALL_T+1);
    assert.equal(gun.stats.shots,1);
    assert.equal(gun.stats.last.kind,kind);
    assert.equal(cop.hp,hp);
    assert.deepEqual(reports,[hp ? 'napadeni_policisty' : 'zabiti_policisty']);
    assert.equal(law.calls.length,0);
    assert.equal(W.heat(),heat);
    assert.equal(W.stars(),stars);
  }
});

test('repeated shots and the later death of the same officer upgrade one charge', () => {
  const {shoot,advance,cop,reports} = incident();
  for (const [hp,heat,stars] of [[66,46,2],[32,46,2],[0,80,3]]) {
    shoot();
    advance(.6);
    assert.deepEqual([cop.hp,W.heat(),W.stars(),W.victims()],[hp,heat,stars,1]);
  }
  assert.equal(reports.length,3);
});

test('the previous 200 point exploits stop at four even after a delayed call', () => {
  for (const [prior,y,damage,total] of [[156,1.1,false,202],[120,1.61,false,200],[130,1.1,true,200]]) {
    const {gun,shoot,advance,law} = incident(prior);
    if (damage) {
      gun.cars=()=>[{x:5,z:-6}];
      shoot(1,5);
      advance(1);
    }
    shoot(y);
    assert.equal(law.calls.length,damage ? 1 : 0);
    advance(CALL_T+1);
    assert.deepEqual([W.heat(),W.stars(),W.victims()],[total,4,1]);
  }
});

test('only different reported victims reach five, even with multiple callers for each one', () => {
  for (const [crime,levels] of [
    ['zabiti',[2,3,3,4]], ['zabiti_policisty',[3,3,4]],
    ['postreleni',[1,2,3,3,3,4]], ['napadeni_policisty',[2,3,3,3,4]],
    ['srazeni',[1,2,3,3,3,4]],
  ]) {
    const {law,advance} = incident();
    for (let n=1;n<=12;n++) {
      const victim = {};
      law.report(crime,1,1,victim);
      law.report(crime,1,1,victim);
      advance(CALL_T+1);
      law.report(crime,1,1,victim);
      advance(.6);
      assert.equal(W.victims(),n,crime);
      assert.equal(W.stars(),n===12 ? 5 : levels[n-1] ?? 4,crime+' '+n);
    }
    const save = W.snapshot();
    advance(75);
    assert.deepEqual([W.stars(),W.victims()],[0,0]);
    W.restore(save);
    assert.equal(W.stars(),5);
    W.clear();
    assert.equal(W.victims(),0);
  }
});

test('a late witness cannot add the injury again after a police-confirmed death', () => {
  const {law,advance} = incident();
  const person={};
  law.report('postreleni',0,0,person);
  advance(1);
  person.dead=true;
  law.policeAt=()=>true;
  law.report('zabiti',0,0,person);
  advance(CALL_T+1);
  assert.deepEqual([W.victims(),W.heat(),W.stars()],[1,52,2]);
  for(let i=0;i<30;i++) { law.report('strelba',0,0); advance(1); }
  assert.deepEqual([W.victims(),W.stars()],[1,4]);
});

test('distinct victims in the same frame each count once, including at the heat cap', () => {
  const {law} = incident();
  law.policeAt=()=>true;
  for(let i=1;i<=12;i++) {
    const p={};
    for (const crime of ['srazeni','zabiti','zabiti']) law.report(crime,0,0,p);
    assert.equal(W.victims(),i);
    assert.equal(W.heat(),Math.min(260,52*i));
    assert.equal(W.stars()===5,i===12);
  }
});

test('reload preserves the count, legacy saves and score alone cannot unlock five', async () => {
  const {sanitize} = await import('../js/savegame.js');
  const {law} = incident();
  for(let i=0;i<11;i++) law.report('zabiti_policisty',0,0,{});
  const save = sanitize({wanted:W.snapshot()});
  W.restore(save.wanted);
  assert.deepEqual([W.stars(),W.victims()],[4,11]);
  law.report('napadeni_policisty',0,0,{});
  assert.equal(W.stars(),5);
  W.restore({heat:260,crime:'zabití'});
  assert.deepEqual([W.stars(),W.victims()],[4,0]);
});
