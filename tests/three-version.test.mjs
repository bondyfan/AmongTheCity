import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readThreeRevision, saveThreeRevision, threeRevision } from '../js/three-version.js';
import { regionIdFrom } from '../js/regions.js';

function replace(t,key,value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis,key,descriptor);
    else delete globalThis[key];
  });
}

test('experimental Three.js is opt-in and changing a preference cannot swap a live scene', t => {
  const entries = new Map([['atc-settings','unchanged']]);
  replace(t,'localStorage',{getItem:k=>entries.get(k),setItem:(k,v)=>entries.set(k,v)});
  assert.equal(readThreeRevision(),'160');
  entries.set('atc-three-revision','unknown');
  assert.equal(readThreeRevision(),'160');
  assert.equal(saveThreeRevision('999'),false);
  assert.equal(saveThreeRevision('188'),true);
  assert.equal(readThreeRevision(),'188');
  assert.equal(threeRevision,'160');
  assert.equal(saveThreeRevision('160'),true);
  assert.equal(readThreeRevision(),'160');
  assert.equal(entries.get('atc-settings'),'unchanged');
});

test('blocked storage keeps the default and does not report a saved change', t => {
  const denied=()=>{throw new Error('denied');};
  replace(t,'localStorage',{getItem:denied,setItem:denied});
  assert.equal(readThreeRevision(),'160');
  assert.equal(saveThreeRevision('188'),false);
});

test('mesh worker takes the page revision while keeping its own region', async t => {
  replace(t,'localStorage',{getItem:()=> '188'});
  const selected=await import('../js/three-version.js?experimental');
  replace(t,'WorkerGlobalScope',Object);
  const name=selected.meshWorkerName('be-liege');
  replace(t,'name',name);
  assert.equal(readThreeRevision(),'188');
  assert.equal(regionIdFrom('',name),'be-liege');
  Object.defineProperty(globalThis,'name',{configurable:true,value:'atc-mesh-mahe'});
  assert.equal(readThreeRevision(),'160');
  assert.equal(regionIdFrom('',globalThis.name),'mahe');
});
