import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { extendEdge, heightsFromBytes } from '../js/mapgrid.js';
import { readStand, trade, request, signName } from '../js/premium/ventures/model.js';
register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { Terrain } = await import('../js/terrain.js');
const { pointInPolygon } = await import('../js/geo.js');
const { riverbedInto } = await import('../js/riverbed.js');
const { makeDeck } = await import('../js/piers/deck.js');
const { PierStream } = await import('../js/piers/world.js');
const { GardenContacts } = await import('../js/brozanska-ultra/contacts.js');
const { WaterPlay } = await import('../js/boating/play.js');
const { types } = await import('../js/boating/models.js');
const { craft, steer } = await import('../js/boating/motion.js');
const { makeMaterials } = await import('../js/meshes.js');
const { Player } = await import('../js/player.js');
const { makePort } = await import('../js/premium/ventures/port.js');
const { counter, counterContact, findSlip, pier, dryReturn, supplier, shore } = await import('../js/premium/ventures/dock.js');
const { install } = await import('../js/premium/ventures/install.js');
const data = path => readFileSync('public/data/regions/cz/'+path);
const tiles = ['0_-2', '0_-1'].map(id => decodeMap(gunzipSync(data('tiles/'+id+'.atc'))));
const rec = JSON.parse(data('piers/0_-1.json')).items.find(p => p.id === pier);
const terrain = new Terrain(4800);
const heights = heightsFromBytes(gunzipSync(data('terrain/0_-1.atg')), terrain.n);
extendEdge(heights,terrain.n);
riverbedInto(heights,0,-1,terrain.n,terrain.res,terrain.tile);
terrain.grids.set('0,-1', heights);
const city = { chunkIndex: new Map(), waterways: tiles.flatMap(t => t.waterways) };
const river = tiles[0].water.find(w => pointInPolygon(...rec.wet, w.o));
assert.ok(river);
const roads = tiles[1].roads.filter(r => r.p.some(([x,z]) => Math.hypot(x-970,z+1120) < 280));
for (let i=4; i<12; i++) for (let j=-13; j<=-5; j++)
  city.chunkIndex.set(i+','+j,{ water: [river], roads, paved: [] });

const name = { name: 'U Vrány', paint: 1 };
const buy = trade(undefined, 'stand', name).next;
const owned = trade(buy, 'boat').next;
const paid = { ...owned, stock: 0, sold: 3, ordered: true };
function setup(initial) {
  const scene = new T.Scene();
  const world = { scene, city, terrain, mats:makeMaterials(), gardens:{contacts:new GardenContacts()},
    supportY(x,z) {
      const deck = this.piers.floor(x,z);
      return Number.isFinite(deck) ? deck : terrain.heightAt(x,z);
    }, collide(){} };
  world.piers = new PierStream(world);
  const player = new Player(scene,970,-1120,0,'port-test');
  const log = [];
  const play = new WaterPlay(scene,world,null,player,{changed(){},hint: msg => log.push(msg)});
  world.piers.live.set(pier,{ deck: makeDeck(rec,play.waters) });
  play.spawnIn = 1e6;
  function walk(x,z) {
    Object.assign(player.pos,{x,z});
    player.y = world.piers.floor(x,z);
    assert.ok(Number.isFinite(player.y));
    player.mesh.position.set(x,player.y,z);
    player.grounded = true;
  }
  walk(965.1,-1115.3);
  const state = { active:true, key:'cz:solo:a', saved:initial, balance:2500 };
  const ctx = { game:{mode:'play'}, graphicsApi:'webgpu', phone:{isOpen:false,close(){}}, scene,
    career:{ isFreePlay:()=>true, ventureState:()=>state.saved, saveVenture(prev,action,data,where) {
      if (state.refuse || state.saved!==prev) return false;
      assert.equal(where.x,shore.x);
      const tx=trade(readStand(prev),action,data);
      state.balance-=tx.cost;
      state.saved=tx.next;
      return true;
    } },
    hint:msg=>log.push(msg), player, world, waterPlay:play, wallet:{canPay:n=>n<=state.balance,canEarn:()=>true},
    profileKey:()=>state.key, regionId:()=>'cz', isBusy:()=>!!state.busy };
  const port = makePort(ctx,{hasPremium:()=>state.active,premiumStatus:()=>({ready:true})});
  const run = (action, input) => port.perform(port.status(),action,input);
  const advance = n => {
    const input={keys:new Set(),moveX:0,moveZ:0};
    for(let i=0;i<n;i++) play.step(1/60,input,0,1,0,false);
  };
  return { ctx, play, port, player, state, run, walk, advance, log };
}

test('invalid and future data stay locked, sales only consume matching orders',()=>{
  assert.equal(readStand(undefined),undefined);
  for (const bad of [null, {}, false, {v:2}, {paint:3}, {stock:34}, {boat:'cabin'}, {sold:-1},
      {stock:1,ordered:true}, {name:'<svg>'}, {dirty:true}]) {
    assert.equal(readStand(bad && typeof bad==='object' && Object.keys(bad).length ? {...owned,...bad} : bad),null);
  }
  assert.equal(signName('  U   Jezu  '),'U Jezu');
  assert.equal(signName('Káva\u202edojem'),'');
  assert.equal(signName('a'.repeat(21)),'');
  assert.ok(trade(buy,'stand',name).error);
  assert.ok(trade(owned,'boat').error);
  assert.ok(trade(owned,'order').error);
  assert.ok(trade(owned,'serve',{drink:'Voda'}).error);
  assert.ok(trade(paid,'unload').error);
});

test('surveyed pier has dry reload path, clear launch lane, buoy, walkable counter and return',()=>{
  const {ctx,play,player,walk,advance}=setup();
  const y=ctx.world.piers.floor(counter.x,counter.z);
  const drop=counterContact(ctx.world,y);
  const q={...counter};
  assert.ok(ctx.world.gardens.contacts.collide(q,.3,{y}));
  drop();
  assert.equal(ctx.world.gardens.contacts.walls.size,0);
  assert.ok(dryReturn(ctx));
  assert.ok(supplier(play.waters)?.w === river);
  const b=findSlip(play);
  assert.ok(b,'the actual Labe needs a navigable berth at w1065844123');
  assert.equal(b.type,types[1]);
  play.add(b);
  walk(973.3,-1124.5);
  assert.equal(play.nearest(),b);
  assert.ok(play.use());
  advance(39);
  assert.equal(player.mesh.parent,b.mesh);
  assert.ok(play.use());
  assert.equal(play.active,false);
  assert.ok(Number.isFinite(ctx.world.piers.floor(player.pos.x,player.pos.z)));
  const start={x:b.x,z:b.z};
  for(let i=0;i<150;i++) steer(b,1/60,1,0,false,play.waters,play.boats);
  assert.ok(Math.hypot(start.x-b.x,start.z-b.z)>9);
});

test('purchase, serve, clean, order, cruise, unload, restore without another fee',()=>{
  const {play,port,state,run,walk,advance}=setup();
  assert.equal(run('stand',name),undefined);
  assert.equal(state.balance,1600);
  assert.equal(run('boat'),undefined);
  const hull=port.status().hull;
  assert.equal(play.boats.length,1);
  assert.ok(run('recall'));
  assert.ok(run('boat'));
  assert.equal(state.balance,350);
  const old=port.status();
  for(let i=0;i<3;i++) assert.equal(run('serve',{drink:request(state.saved)}),undefined);
  assert.equal(state.saved.dirty,true);
  assert.ok(port.perform(old,'serve',{drink:request(old.stand)}));
  assert.equal(run('clean'),undefined);
  assert.equal(run('order'),undefined);
  assert.ok(run('order'));
  assert.equal(state.balance,425);
  assert.ok(run('unload',{delivered:true}));
  walk(973.3,-1124.5);
  play.use();
  advance(40);
  const pos={x:hull.x,z:hull.z,heading:hull.heading};
  const {x,z}=supplier(play.waters);
  Object.assign(hull,{x,z,speed:5});
  port.step();
  assert.equal(port.status().loaded,false);
  hull.speed=1;
  port.step();
  assert.equal(port.status().loaded,true);
  assert.ok(run('unload'));
  state.active=false;
  port.step();
  assert.equal(play.ride,hull,'expiry must not eject the driver');
  Object.assign(hull,pos,{speed:0});
  play.use();
  port.step();
  assert.equal(port.status().moored,true);
  assert.equal(run('unload'),undefined);
  assert.equal(state.saved.stock,3);
  assert.ok(run('unload'));
  port.step();
  assert.equal(play.boats.length,0);
  assert.equal(state.saved.boat,'sport');
  assert.ok(run('recall'));
  state.active=true;
  assert.equal(run('recall'),undefined);
  assert.equal(play.boats.length,1);
  assert.equal(state.balance,425);
  port.dispose();
  assert.equal(play.boats.length,0);
});

test('Free, busy, stale profile, occupied slip and failed saves cannot buy or alter public boats',()=>{
  const {ctx,play,player,port,state,run}=setup();
  state.active=false;
  assert.ok(run('stand',name));
  const b=craft(types[1],river,player.pos.x-2,player.pos.z-2,0);
  play.add(b);
  assert.equal(play.nearest(),b);
  state.active=true;
  state.busy=true;
  assert.ok(run('stand',name));
  state.busy=false;
  state.refuse=true;
  assert.ok(run('stand',name));
  state.refuse=false;
  state.key='cz:solo:b';
  assert.ok(run('stand',name));
  state.key='cz:solo:a';
  assert.equal(state.balance,2500);
  state.balance=800;
  assert.ok(run('stand',name));
  state.balance=2500;
  assert.equal(run('stand',name),undefined);
  ctx.net={};
  assert.ok(run('boat'));
  ctx.net=null;
  for(let i=0;i<5;i++){
    const slip=findSlip(play);
    if(!slip) break;
    play.add(slip);
  }
  const total=play.boats.length;
  assert.ok(run('boat'));
  assert.equal(state.balance,1600);
  assert.equal(state.saved.boat,null);
  player.grounded=false;
  assert.ok(run('style',name));
  port.dispose();
  assert.equal(play.boats.length,total);
  assert.ok(play.boats.includes(b));
});

test('checked at boarding, expired craft and aborted install cannot seize a free boat',()=>{
  const {ctx,state,play,run,port,walk}=setup(owned);
  assert.equal(run('recall'),undefined);
  walk(973.3,-1124.5);
  assert.equal(play.nearest(),port.status().hull);
  state.active=false;
  assert.equal(play.nearest(),null);
  state.active=true;
  assert.ok(play.use());
  port.dispose();
  assert.ok(play.ride);
  play.reset();
  assert.equal(play.boats.length,0);
  let apps=0;
  ctx.phoneHome={registerApp(app){assert.equal(app.id,'ventures');apps++;return ()=>apps--;}};
  const instance=install(ctx);
  assert.equal(apps,1);
  instance.dispose();
  assert.equal(apps,0);
  ctx.net={};
  assert.equal(install(ctx),undefined);
});
