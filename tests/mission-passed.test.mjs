import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { missionCredit,missionPassed,clearVictory } from '../js/mission-passed.js';
import * as wallet from '../js/wallet.js';

function setup(t) {
  const prior=Object.getOwnPropertyDescriptor(globalThis,'document');
  const createElement=()=>({
    children:[],attrs:{},
    append(...items){ this.children.push(...items); },
    setAttribute(k,v){ this.attrs[k]=v; },
    remove(){ this.removed=true; },
  });
  const doc={createElement,body:createElement(),documentElement:{classList:{contains:()=>false}}};
  Object.defineProperty(globalThis,'document',{configurable:true,value:doc});
  t.after(()=>{
    clearVictory();
    if (prior) Object.defineProperty(globalThis,'document',prior);
    else delete globalThis.document;
  });
  return doc;
}

test('the completion cue exists and awards reflect only the credit that landed',()=>{
  assert.ok(statSync(new URL('../public/assets/sounds/mission-passed.mp3',import.meta.url)).size>5000);
  wallet.setMoney(230);
  assert.equal(missionCredit(wallet,850,'odvoz'),850);
  assert.equal(wallet.money(),1080);
  assert.equal(missionCredit(wallet,0,'opakování'),0);
  wallet.setMoney(wallet.MONEY_MAX-7);
  assert.equal(missionCredit(wallet,250000,'kufřík'),7);
});

test('one visible result at a time, desktop phone shortcut, and no made-up replay award',t=>{
  const doc=setup(t);
  missionPassed('Poslední sázka',{amount:250000});
  const first=doc.body.children[0];
  assert.equal(first.attrs.role,'status');
  assert.match(first.children[2].textContent,/^\+250\s000\sKč$/);
  assert.equal(first.children.at(-1).children[0].textContent,'P');
  assert.equal(first.children.at(-1).children.at(-1).textContent,'Kampaně');
  missionPassed('Poslední sázka',{detail:'Opakování dokončeno.'});
  assert.equal(first.removed,true);
  assert.ok(!doc.body.children[1].children.some(c=>c.className==='mp-amount'));
});

test('a touch race keeps the result inside the receipt and suggests the phone menu',t=>{
  const doc=setup(t);
  doc.documentElement.classList={contains:name=>name==='mobile'};
  const into=doc.createElement();
  missionPassed('První jízda',{into});
  assert.equal(doc.body.children.length,0);
  const win=into.children[0];
  assert.equal(win.children[1].textContent,'Mise splněna');
  assert.match(win.children.at(-1).children[0],/Mobil → Kampaně/);
});
