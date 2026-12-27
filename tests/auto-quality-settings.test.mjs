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
  const updates=[];
  const s=mod.initSettings((settings,key)=>updates.push(key));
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
  const reset=()=>controls.find(c=>c.innerHTML==='Obnovit výchozí kvalitu a rozlišení')
    .dispatchEvent(new Event('click'));
  return {s,mod,field,change,play,reset,updates};
}

test('clean UI, unrelated save, reset via button and restart all show both Auto choices',async()=>{
  store.clear();
  const start=await load();
  assert.equal(start.s.graphicsApi,'webgpu');
  assert.equal(start.field('preset').value,'auto');
  assert.equal(start.field('resScale').value,'0');
  start.change('showFps',true);
  assert.equal(saved().preset,'auto');
  const menu=await load();
  assert.equal(menu.field('preset').value,'auto');
  menu.play(60,25);
  assert.equal(menu.s.preset,'ultra');
  assert.equal(menu.field('preset').value,'auto');
  assert.ok(store.has(key+'-quality-estimate'));
  menu.change('resScale',2);
  menu.change('grass',false);
  assert.equal(saved().preset,'custom');
  menu.reset();
  assert.equal(menu.s.preset,'medium');
  assert.equal(menu.field('preset').value,'auto');
  assert.equal(menu.field('resScale').value,'0');
  assert.equal(menu.updates.at(-1),'preset');
  assert.equal(saved().preset,'auto');
  assert.equal(saved().resScale,0);
  assert.equal(saved().customBase,undefined);
  assert.equal(saved().grass,undefined);
  assert.ok(!store.has(key+'-quality-estimate'));
  const reload=await load();
  assert.equal(reload.field('preset').value,'auto');
  assert.equal(reload.field('resScale').value,'0');
  assert.equal(reload.s.showFps,true);
});

test('color grading defaults on and its checkbox persists independently of quality',async()=>{
  store.clear();
  const start=await load();
  assert.equal(start.field('colorGrading').type,'checkbox');
  assert.equal(start.field('colorGrading').checked,true);
  start.change('colorGrading',false);
  assert.equal(start.updates.at(-1),'colorGrading');
  assert.equal(saved().colorGrading,false);
  assert.equal(saved().preset,'auto');
  const reload=await load();
  assert.equal(reload.field('colorGrading').checked,false);
  for (const preset of ['ultra','low','auto']) {
    reload.change('preset',preset);
    assert.equal(reload.s.colorGrading,false);
    assert.equal(saved().colorGrading,false);
  }
  reload.play(60,25);
  assert.equal(reload.s.colorGrading,false);
  reload.change('colorGrading',true);
  assert.equal((await load()).s.colorGrading,true);
  for (const legacy of [{},{colorGrading:.4}]) {
    store.set(key,JSON.stringify({preset:'custom',v:2,...legacy}));
    assert.equal((await load()).s.colorGrading,true);
  }
});

test('visibility, resize, resolution change and manual choices discard partial evidence',async()=>{
  store.clear();
  const {s,field,play,change,mod,updates}=await load();
  play(30,5.9);
  document.dispatchEvent(new Event('visibilitychange'));
  play(30,5.9);
  window.dispatchEvent(new Event('resize'));
  play(30,5.9);
  change('resScale',2);
  play(30,5.9);
  assert.deepEqual(updates,['resScale']);
  play(30,.2);
  assert.deepEqual(updates,['resScale','autoQuality']);
  assert.equal(field('preset').value,'auto');
  assert.equal(s.preset,'low');
  assert.ok(s.ortho && s.tramMasts && s.shadows && s.ao);
  assert.equal(mod.quality.ratio,undefined);
  assert.equal(saved().resScale,2);
  assert.deepEqual([s.traffic,s.peds,s.police],[120,60,.7]);
  change('preset','ultra');
  play(30,60);
  assert.equal(s.preset,'ultra');
  assert.equal(s.resScale,2);
  assert.equal((await load()).field('preset').value,'ultra');
});

test('an old estimate cannot select a starting tier or override a manual resolution',async()=>{
  store.clear();
  store.set(key+'-quality-estimate',JSON.stringify({v:1,level:0,ratio:.75,scale:0,gi:true,pixels:1280*720}));
  const {s,play,change,mod,updates}=await load();
  assert.equal(s.preset,'medium');
  play(30,6.1);
  assert.deepEqual(updates,['resScale']);
  assert.equal(mod.quality.ratio,.875);
  change('resScale',1);
  assert.equal(mod.quality.ratio,undefined);
  play(40,25);
  assert.equal(s.resScale,1);
  change('resScale',0);
  assert.equal(mod.quality.ratio,1);
  assert.equal(saved().preset,'auto');
});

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
  assert.equal(cached.s.preset,'ultra');
  cached.change('treeDetailR',150);
  const custom=await load();
  custom.play(60,50);
  assert.equal(custom.field('preset').value,'custom');
  assert.equal(custom.s.treeDetailR,150);
  assert.equal(custom.s.customBase,'ultra');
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
