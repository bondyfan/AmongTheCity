import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { CrimeLaw, CALL_T } from '../js/crimelaw.js';
import { brokerMessages } from '../js/theft/trade/messages.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { OutdoorActions } = await import('../js/outdoor-actions.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { makeCitizen } = await import('../js/citizen.js');
installDummies();

test('one visible witness holds a phone until the call completes, the patrol sees the car, or an arrest cancels it',()=>{
  const c = makeCitizen({seed:4,archetype:'m30'});
  const p = {x:2,z:5,cit:c,pid:1,state:'walk',pose:0,arch:'m30',prop:0};
  const hands = c.parts.handR.children, before = hands.length;
  const actions = new OutdoorActions(), charges=[];
  let police = false;
  const law = new CrimeLaw({policeAt:()=>police, witnesses:()=>[p],
    wanted:{add:(kind,_,id,source)=>charges.push(source)}});
  for (const how of ['call','police','cancel']) {
    const car = {x:3,z:4}, incident = {};
    police = false;
    law.observeTheft(car,10,incident);
    law.update(2);
    actions.update([p],p,15);
    assert.equal(hands.length,before+1);
    assert.ok(Number.isFinite(c.parts.armR.rotation.x));
    if (how==='cancel') law.clear();
    if (how==='police') { police=true; law.observeTheft(car,10,incident); }
    law.update(CALL_T);
    actions.update([p],p,15);
    assert.equal(hands.length,before);
    assert.equal(incident.call,null);
  }
  assert.deepEqual(charges,['call','police']);
  police=false;
  Object.assign(p,{speed:1.3,heading:0});
  const car = {x:p.x,z:p.z-4};
  law.observeTheft(car,10,{draw:12});
  assert.equal(law.nextCall(),5);
  law.clear();
  law.observeTheft({...car,securityCopy:true},10,{draw:12});
  assert.equal(law.nextCall(),CALL_T);
  law.clear();
  actions.dispose();
  c.dispose();
});

test('an equipped player gets one actionable local lead, cleared on acceptance',()=>{
  const offers=[{name:'Škoda Fabia',ready:true,car:{},paint:'modrá',max:1320}];
  const messages=[], phone={show(screen){this.screen=screen;}}, dealer={trade:{screen:{}}};
  const jobs={available:()=>true,offers:()=>offers};
  let tools=false;
  const inbox=brokerMessages({phoneHome:{brokerMessage:m=>messages.push(m)},
    player:{},phone,dealer,notify(){}},{toolFor:()=>tools},jobs);
  inbox.step(9);
  assert.equal(messages.length,0);
  tools=true;
  inbox.step(4);
  inbox.step(11);
  assert.equal(messages.length,1);
  assert.match(messages[0].text,/Fabia.+modrá/);
  messages[0].open();
  assert.equal(phone.screen,dealer.trade.screen);
  jobs.active={};
  inbox.step(.01);
  assert.equal(messages.at(-1),null);
});
