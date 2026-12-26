import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
register(new URL('./three-alias.mjs', import.meta.url));

const key='atc-settings', store=new Map();
globalThis.localStorage={
  getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k),
};
globalThis.innerWidth=1280;
globalThis.innerHeight=720;
globalThis.location=new URL('https://example.invalid/');
const saved=()=>JSON.parse(store.get(key));
let sequence=0;
async function load() {
  const controls=[];
  class Element extends EventTarget {
    children=[];
    style={};
    dataset={};
    classList={contains:()=>false,toggle(){}};
    setAttribute(){}
    append(...children){this.children.push(...children);}
    appendChild(child){this.append(child); return child;}
    get lastChild(){return this.children.at(-1);}
  }
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{
    head:new Element(), body:new Element(),
    createElement() { const e=new Element(); controls.push(e); return e; },
  });
  const mod=await import('../js/settings.js?auto-test='+ ++sequence);
  const s=mod.initSettings(()=>{});
  const field=name=>controls.find(c=>c.name===name);
  const change=(name,value)=>{
    const c=field(name);
    if (typeof value==='boolean') c.checked=value;
    else c.value=String(value);
    c.dispatchEvent(new Event('change'));
  };
  let t=1;
  const play=(fps,seconds)=>{
    for(let i=0;i<fps*seconds;i++) mod.quality.frame(t+=1000/fps);
  };
  return {s,mod,field,change,play};
}

test('ambiguous legacy defaults, explicit profiles and individual switches survive upgrade',async()=>{
  for (const preset of ['low','medium','high','ultra','custom']) {
    store.clear();
    store.set(key,JSON.stringify({preset,resScale:1,v:2}));
    const {s,play,field}=await load();
    play(20,50);
    play(60,40);
    assert.equal(field('preset').value,preset);
    assert.equal(s.preset,preset);
    assert.equal(s.resScale,1);
  }
  store.set(key,JSON.stringify({shadows:false,treeDetailR:150,v:2}));
  const {s}=await load();
  assert.equal(s.preset,'custom');
  assert.equal(s.shadows,false);
  assert.equal(s.treeDetailR,150);
});

test('a pending trial can be interrupted from the actual settings menu, including co-op and reload',async()=>{
  store.clear();
  const {s,field,play,change,mod}=await load();
  assert.equal(field('preset').value,'auto');
  assert.equal(s.preset,'medium');
  play(60,7);
  assert.equal(s.preset,'high');
  change('showFps',true);
  assert.equal(saved().preset,'auto');
  assert.equal(saved().shadowRes,undefined);
  change('preset','medium');
  mod.shareWorld();
  window.dispatchEvent(new Event('resize'));
  play(60,30);
  assert.equal(s.preset,'medium');
  assert.equal(saved().preset,'medium');
  const reload=await load();
  reload.play(60,30);
  assert.equal(reload.field('preset').value,'medium');
  reload.change('preset','auto');
  reload.play(60,25);
  assert.equal(reload.s.preset,'ultra');
  assert.equal(saved().preset,'auto');
  const cached=await load();
  assert.equal(cached.s.preset,'ultra');
  assert.equal(cached.field('preset').value,'auto');
  assert.equal(cached.s.showFps,true);
  cached.change('resScale',.75);
  cached.play(18,30);
  assert.equal(cached.s.resScale,.75);
  assert.equal(cached.mod.quality.ratio,undefined);
  assert.equal(cached.s.preset,'low');
  cached.change('treeDetailR',150);
  const custom=await load();
  custom.play(60,50);
  assert.equal(custom.field('preset').value,'custom');
  assert.equal(custom.s.treeDetailR,150);
  assert.equal(custom.s.customBase,'low');
  assert.equal(custom.s.resScale,.75);
});

test('invalid cache and corrupt preference data fall back to Auto without erasing saves',async()=>{
  store.clear();
  store.set(key,'bad');
  store.set('atc-save','untouched');
  store.set(key+'-quality-estimate','bad');
  const {s,change,field}=await load();
  assert.equal(s.preset,'medium');
  assert.equal(field('preset').value,'auto');
  change('grass',false);
  assert.equal((await load()).s.grass,false);
  assert.equal(store.get('atc-save'),'untouched');
});
