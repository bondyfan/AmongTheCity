import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { catalog, homeById } from '../js/premium/homes/catalog.js';
import { readHomes, homeChange } from '../js/premium/homes/ledger.js';
import { bindPremiumAccount, hasPremium, refreshPremium } from '../js/premium/access.js';
import { grantPass } from '../js/premium/visits/guest.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { activeHome, ownedHomes, insideHome, bindHomes } = await import('../js/premium/homes/model.js');
const { install } = await import('../js/premium/homes/install.js');
const [studio, flat, second, cottage] = catalog;

async function fixture(t) {
  let active = true;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/account/premium/status');
    return Response.json({uid:'a', mode:'test', active, plan:'monthly',
      serverTime:Date.now(), expiresAt:Date.now()+60000});
  });
  const window = globalThis.window = new EventTarget();
  await bindPremiumAccount('a', true);
  assert.ok(hasPremium());
  t.after(() => { delete globalThis.window; return bindPremiumAccount(null,false); });
  const ctx = {
    game:{mode:'play'}, profileKey:()=> 'cz:realistic:a', regionId:()=> 'cz', account:()=>({uid:'a'}),
    graphicsApi:'webgpu', player:{pos:{x:0,z:0}, y:0, grounded:true}, world:{interiors:{}},
    signal:new AbortController().signal, isBusy:()=>false, career:{ homeState:()=>undefined },
  };
  return {ctx, window, change:async value=>{active=value; await refreshPremium();}};
}

test('no account state on import, no unowned selection, duplicate purchase or unknown version', () => {
  assert.deepEqual([activeHome(),ownedHomes(),insideHome()],[null,[],null]);
  assert.equal(homeById('__proto__'), null);
  assert.equal(new Set(catalog.map(h=>h.id)).size, catalog.length);
  assert.equal(catalog.filter(h=>h.price===0).length,1);
  assert.equal(homeChange(undefined,studio.id,'buy'),null);
  assert.equal(homeChange(undefined,flat.id,'select'),null);
  const a = homeChange(undefined,flat.id,'buy');
  assert.equal(a.cost,flat.price);
  assert.equal(homeChange(a.next,flat.id,'buy'),null);
  assert.equal(homeChange(a.next,second.id,'select'),null);
  assert.equal(readHomes(a.next).active,studio);
  assert.equal(readHomes(homeChange(a.next,flat.id,'select').next).active,flat);
  for (const raw of [null, {}, false, {...a.next,v:2}, {...a.next,active:second.id},
    {...a.next,ids:[flat.id,flat.id]}, {...a.next,ids:['unknown']}, {...a.next,ids:[{}]}]) {
    assert.equal(readHomes(raw),null);
    assert.equal(homeChange(raw,flat.id,'buy'),null);
  }
  assert.ok(Object.isFrozen(homeById(flat.id)));
});

test('one pair of events across expiry, renewal, guest passes and account switch', async t => {
  const {ctx,window,change} = await fixture(t);
  const {player} = ctx, sim = ctx.world.interiors;
  const {buildingId:id,x,z} = cottage;
  const model = {interiorBuilt:true,plan:{id,use:'house',ordinaryDoor:true,y0:0,top:4,sH:3,
    entrance:{x:x-1.78,z,nx:1,nz:0},floors:[{y:0}]}};
  sim.visit = {rooms:{model}};
  sim.models = new Map([[id,model]]);
  sim.modelAt = X => X===x-3 ? model : null;
  let raw = homeChange(undefined,cottage.id,'buy').next;
  raw = homeChange(raw,cottage.id,'select').next;
  ctx.career.homeState = () => raw;
  const events=[];
  for(const name of ['enter','leave']) window.addEventListener('atc:home-'+name,e=>events.push([name,e.detail.home.id]));
  const session=bindHomes(ctx);
  t.after(session.dispose);
  assert.equal(activeHome(),cottage);
  ownedHomes().length=0;
  assert.deepEqual(ownedHomes(),[studio,cottage]);
  assert.equal(insideHome(),null);
  const clear=grantPass(player,cottage);
  player.pos={x:x-3,z};
  session.step(.12);
  assert.equal(insideHome(),null);
  clear();
  session.step(.12);
  session.step(.12);
  assert.equal(insideHome(),cottage);
  assert.equal(player.home.buildingId,id);
  await change(false);
  assert.deepEqual([activeHome(),ownedHomes(),insideHome()],[null,[],cottage]);
  player.pos.x=x;
  session.step(.12);
  assert.equal(player.home,undefined);
  player.pos.x=x-3;
  session.step(.12);
  assert.deepEqual(events,[['enter',cottage.id],['leave',cottage.id]]);
  await change(true);
  assert.equal(activeHome(),cottage);
  assert.equal(insideHome(),cottage);
  ctx.account=()=>({uid:'b'});
  assert.equal(activeHome(),null);
  assert.equal(insideHome(),null);
  session.step(.12);
  assert.equal(player.home,undefined);
  assert.equal(events.length,4);
  session.dispose();
  assert.equal(sim.homeReserved,undefined);
});

test('only the correct door is reserved, including before the first checkpoint', async t => {
  const {ctx,change} = await fixture(t);
  const sim = ctx.world.interiors;
  const plan = {id:studio.buildingId, use:'flats',
    entrance:{x:studio.x-1.78,z:studio.z,nx:1,nz:0}};
  const door = {id:studio.flat,fi:studio.floor};
  delete ctx.career;
  const session=bindHomes(ctx);
  t.after(session.dispose);
  assert.equal(activeHome(),studio);
  assert.equal(sim.homeReserved({plan},door),true);
  assert.equal(sim.homeReserved({plan},{id:'D1.2',fi:1}),false);
  assert.equal(sim.homeReserved({plan:{...plan,id:flat.buildingId}},door),false);
  await change(false);
  assert.equal(sim.homeReserved({plan},door),false);
  const clear=grantPass(ctx.player,studio);
  assert.equal(sim.homeReserved({plan},door),true);
  clear();
  assert.equal(sim.homeReserved({plan},door),false);
});

class Element {
  children=[];
  constructor(tag) { this.tag=tag; }
  append(...items) {this.children.push(...items);}
  replaceChildren(...items) { this.children=items; }
  setAttribute() {}
  addEventListener(name,fn){this[name]=fn;}
  querySelector() {return null;}
  all() {return [this,...this.children.flatMap(n=>n.all())];}
}

test('phone confirms, rechecks, pays once, chooses, routes and unregisters', async t => {
  const {ctx,change} = await fixture(t);
  globalThis.document={createElement:tag=>new Element(tag)};
  t.after(()=>delete globalThis.document);
  const body=new Element('body');
  let app,raw,balance=flat.price+20,waypoint;
  ctx.phoneHome={registerApp(next){app=next;return ()=>{app=null;};}};
  ctx.showPhone=screen=>{ctx.phone.isOpen=true;ctx.phone.screen=screen;screen.build(body);screen.refresh();};
  ctx.phone={close(){this.isOpen=false;this.screen.leave();}};
  ctx.wallet={money:()=>balance,canPay:n=>balance>=n};
  ctx.worldMap={setWaypoint(x,z){waypoint=[x,z];}};
  ctx.hint=()=>{};
  ctx.world.interiors.models = new Map();
  ctx.career={ homeState:()=>raw, multiplayerKey:()=>null,
    saveHome(previous,id,action){
      assert.equal(previous,raw);
      const {cost,next}=homeChange(previous,id,action);
      balance-=cost;
      raw=next;
      return true;
    },
  };
  const instance=install(ctx);
  t.after(()=>instance.dispose());
  assert.equal(app.id,'homes');
  app.open();
  const button = text => {
    const b=body.all().find(n=>n.tag==='button' && [n,...n.children].some(c=>c.textContent?.startsWith(text)));
    assert.ok(b,text);
    return b;
  };
  assert.equal(activeHome(),studio);
  button(flat.name).click();
  button('Koupit').click();
  assert.equal(raw,undefined);
  button('Zrušit').click();
  assert.equal(raw,undefined);
  button('Koupit').click();
  await change(false);
  button('Potvrdit').click();
  assert.equal(raw,undefined);
  await change(true);
  ctx.phone.screen.refresh();
  button('Koupit').click();
  balance--;
  button('Potvrdit').click();
  assert.equal(raw,undefined);
  balance++;
  button('Koupit').click();
  const confirm=button('Potvrdit');
  confirm.click();
  confirm.click();
  assert.equal(balance,20);
  assert.equal(activeHome(),studio);
  button('Nastavit').click();
  assert.equal(activeHome(),flat);
  button('Navigovat').click();
  assert.deepEqual(waypoint,[flat.x,flat.z]);
  instance.dispose();
  assert.equal(app,null);
  assert.deepEqual(ownedHomes(),[]);
});
