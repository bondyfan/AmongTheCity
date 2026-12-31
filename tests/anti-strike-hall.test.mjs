import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HALL, clearHallPlants, hallPaving, atDesk, hallCollide, hallFloor, hallSolid, inLobby } from '../js/anti-strike/hall-site.js';
import { Tickets } from '../js/anti-strike/hall-tickets.js';
import { register } from 'node:module';
import { GrassMask } from '../js/grassmask.js';
import { Terrain } from '../js/terrain.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { decodeMap } from '../js/mapcodec.js';
import { setPlayRules } from '../js/playrules.js';
import * as wallet from '../js/wallet.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { contactFloor }=await import('../js/characters/ground-probe.js');
const {x,z,y}=HALL;
const local=(u=0,v=139)=>({x:x+u,y,z:z+v});
const feet={interior:true,yLo:y+.2};
const tile=path=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+path,import.meta.url)));
test('Písková Lhota, clear apron on actual Polabská, terrain meets the ramp within a step',()=>{
  const map=decodeMap(tile('tiles/-11_-3.atc'));
  const road=map.roads.find(r=>r.n==='Polabská' && r.p.some(([u,v])=>Math.hypot(u-x,v-z-198)<22));
  assert.ok(road?.d);
  const terrain=new Terrain();
  terrain.grids.set('-11,-3',heightsFromBytes(tile('terrain/-11_-3.atg'),241));
  for (let u=-12;u<=12;u+=2) for (let v=110;v<=194;v++) {
    if (v>161 && Math.abs(u)>8) continue;
    const top=hallFloor(x+u,z+v,Infinity);
    const floor=hallFloor(x+u,z+v,y+.3);
    assert.equal(contactFloor({antiStrike:{floor:hallFloor}},x+u,z+v,floor),floor);
    const ground=terrain.heightAt(x+u,z+v);
    assert.ok(top>=floor);
    assert.ok(Math.abs(ground-floor)<.66);
    assert.ok(ground+.11<floor);
    if(v>110)assert.ok(Math.abs(floor-hallFloor(x+u,z+v-1,y+.3))<.035);
  }
  for (const n of ['buildings','green','roads','rails','water','waterways','barriers','power']) {
    for (const o of map[n]) for (const [u,v] of o.o??o.p) {
      assert.ok(Math.abs(u-x)>160 || v<z-130 || v>z+146,n+' in hall');
    }
  }
});

test('street access, sliding doors, ticket machines, inner gate and ceiling agree with the floor',()=>{
  assert.equal(inLobby(HALL.door,y),false);
  assert.ok(atDesk(local(4,137)));
  assert.ok(!atDesk(local()));
  assert.ok(!atDesk(local(0,128)));
  assert.ok(!atDesk(local(0,145)));
  assert.equal(hallFloor(x,z+139,y+20),y+8);
  assert.equal(hallFloor(x,z,y+55),y+50);
  assert.equal(hallFloor(x,z+139,y+.2),y);
  assert.equal(hallFloor(0,0,Infinity),undefined);
  assert.equal(hallSolid(x,y+1,z+146),true);
  assert.equal(hallSolid(x,y+1,z+146,1),false);
  const person=local(0,146.1);
  assert.equal(hallCollide(person,.38,feet),true);
  assert.ok(person.z>=z+146.37);
  for (let v=151;v>131;v-=.11) assert.ok(!hallCollide(local(0,v),.38,feet,1));
  assert.ok(hallCollide(local(4,136.02),.38,feet,1));
  assert.ok(hallCollide(local(13.6,139),.38,feet,1));
  assert.ok(hallCollide(local(0,130.3),.38,feet,1));
  assert.ok(hallCollide(local(0,146.2),.55,{y},1));
  assert.ok(!hallCollide(local(),.55,{y:y+12},1));
  assert.ok(!hallCollide(local(0,0),.55,{y:y+51},1));
});

function room(ids=['rob','eva'],delay=80) {
  let time=100000,serial=0;
  const wire=[], people=new Map();
  function sender(id,to,ev) {
    wire.push({at:time+delay,to,ev:{...structuredClone(ev),from:id}});
  }
  for (const uid of ids) {
    const state=local(4,137.5), dreams=[], sessions=[], notices=[];
    const net={uid,online:true,remotes:new Map(),net:{joined:180+people.size,sendEvent:(ev,to)=>sender(uid,to,ev)}};
    state.joined=net.net.joined;
    const bank={cash:990,costs:[],canPay(price){ return this.cash>=price; },
      pay(price){ this.costs.push(price); this.cash-=price; return true; },earn(price){ this.cash+=price; }};
    const player={pos:state,y};
    const tickets=new Tickets({net,player,bank,clock:()=>time,localClock:()=>time-98000,token:()=>('ticket-'+(++serial)),
      onDream:()=>dreams.push(time),onEnter:s=>{sessions.push(s);return true;},onCancel:m=>notices.push(m)});
    people.set(uid,{tickets,state,dreams,sessions,notices,net,bank});
  }
  for (const [uid,a] of people) for (const [from,b] of people) {
    if (uid!==from) a.net.remotes.set(from,{state:b.state,lastSeen:time-98000});
  }
  const step=(ms=40)=>{
    for (let i=0;i<ms;i+=40) {
      time+=40;
      for (const a of people.values()) for (const r of a.net.remotes.values()) r.lastSeen=time-98000;
      while (wire.length && wire[0].at<=time) {
        const {to,ev}=wire.shift();
        people.get(to).tickets.receive(ev);
      }
      for (const a of people.values()) a.tickets.update();
    }
  };
  return {all:[...people.values()],step,wire};
}
test('solo, two tabs of the same identity, stale or absent avatar, vehicle, other region and no funds never charge',()=>{
  for (const ids of [['a'],['a:t1','a:t2']]) {
    const {all:[a]}=room(ids);
    assert.ok(!a.tickets.buy());
    assert.equal(a.bank.cash,990);
  }
  const {all:[a,b]}=room();
  for (const bad of [{rg:'mahe'},{y:y+4},{z:z+150},{veh:{}},{down:true},{aid:true}]) {
    const old={...b.state};
    Object.assign(b.state,bad);
    assert.ok(!a.tickets.buy());
    for (const key of Object.keys(bad)) delete b.state[key];
    Object.assign(b.state,old);
  }
  const r=a.net.remotes.get('eva');
  r.lastSeen-=9000;
  assert.ok(!a.tickets.buy());
  r.lastSeen+=9000;
  a.bank.cash=100;
  assert.ok(!a.tickets.buy());
  assert.deepEqual(a.bank.costs,[]);
});

function collect(all,step,mode='bomb') {
  for(const {tickets} of all){
    assert.ok(tickets.choose(mode));
    assert.ok(tickets.buy());
    assert.ok(!tickets.buy());
    assert.ok(!tickets.take());
    assert.ok(!tickets.ready());
  }
  step(720);
  for(const [i,{tickets,state}] of all.entries()){
    state.x=x-4;
    assert.ok(!tickets.take());
    state.x=x+4;
    assert.ok(tickets.take());
    assert.ok(!tickets.take());
    assert.ok(!tickets.ready());
    Object.assign(state,local(i*2-7,115.5));
  }
  step(1100);
}
function visit(all,step,mode) {
  collect(all,step,mode);
  for(const {tickets} of all){
    assert.ok(tickets.ready());
    assert.ok(!tickets.ready());
  }
}
test('walk with paid ticket, collect once at the original drawer and consent only at the map',()=>{
  const {all,step}=room(),[a,b]=all;
  collect(all,step);
  assert.ok(a.tickets.ready());
  step(7000);
  assert.equal(a.sessions.length,0);
  assert.equal(a.bank.cash,740);
  assert.ok(b.tickets.ready());
  step(9000);
  assert.deepEqual(a.sessions,b.sessions);
  assert.equal(a.sessions.length,1);
  assert.deepEqual(a.sessions[0].players,['eva','rob']);
  assert.equal(a.sessions[0].mode,'bomb');
  assert.equal(a.sessions[0].mapId,'dead-dust');
  assert.equal(a.dreams.length,1);
  for (const p of all) {
    p.tickets.cancel();
    p.tickets.finish(false);
    assert.equal(p.bank.cash,740);
    Object.assign(p.state,local(4,137));
  }
  visit(all,step,'elimination');
  step(9000);
  assert.equal(a.sessions.length,2);
  assert.equal(a.sessions[1].mode,'elimination');
  assert.notEqual(a.sessions[1].id,a.sessions[0].id);
  a.tickets.finish(true);
  a.tickets.finish(true);
  assert.equal(a.bank.cash,740);
});

test('one player per pad, a simultaneous claim never admits a duplicate',()=>{
  for(const simultaneous of [false,true]) {
    const {all,step}=room(),[a,b]=all;
    collect(all,step);
    Object.assign(a.state,local(-5,116));
    assert.ok(b.tickets.ready());
    if(!simultaneous)step(600);
    assert.equal(a.tickets.ready(),simultaneous);
    step(400);
    assert.equal(a.tickets.used,false);
    assert.equal(a.bank.cash,simultaneous?990:740);
    assert.equal(a.sessions.length,0);
    if(!simultaneous) {
      Object.assign(a.state,local(-7,116));
      assert.ok(a.tickets.ready());
      step(8500);
      assert.equal(a.sessions.length,1);
    }
  }
});

test('different modes and an empty waiting room cannot activate',()=>{
  const {all,step}=room(),[a,b]=all;
  collect(all,step);
  b.tickets.cancel();
  Object.assign(b.state,local(-4,137));
  step(800);
  assert.ok(!a.tickets.ready());
  assert.ok(b.tickets.choose('elimination'));
  assert.ok(b.tickets.buy());
  step(800);
  assert.ok(b.tickets.take());
  Object.assign(b.state,local(3,116));
  step(900);
  assert.ok(!a.tickets.ready());
  assert.ok(!b.tickets.ready());
  assert.equal(b.bank.cash,740);
});

test('a late cancellation or disconnect before admission releases every ticket exactly once',()=>{
  for (const reason of ['close','disconnect','leave','switch']) {
    const {all,step}=room();
    visit(all,step);
    step(4000);
    const [a,b]=all;
    assert.equal(b.dreams.length,1);
    if (reason==='close') b.tickets.cancel();
    if (reason==='disconnect') { a.net.remotes.clear(); b.net.online=false; }
    if (reason==='leave') b.state.z=z+150;
    if (reason==='switch') { a.state.joined++; b.state.joined++; a.net.net.joined++; b.net.net.joined++; }
    step(6000);
    for (const p of all) {
      assert.deepEqual(p.sessions,[]);
      p.tickets.cancel();
      assert.equal(p.bank.cash,990);
    }
  }
});

test('all eight consenting players get one common match under delayed delivery',()=>{
  const {all,step}=room(['u8','a','c','f','ui','v','w','z'],310);
  visit(all,step,'elimination');
  step(12000);
  for (const p of all) {
    assert.equal(p.sessions.length,1);
    assert.deepEqual(p.sessions[0],all[0].sessions[0]);
    assert.equal(p.sessions[0].players.length,8);
    assert.equal(p.sessions[0].mode,'elimination');
    assert.deepEqual(p.bank.costs,[250]);
  }
});

test('a prepared peer can confirm on its ticket when every separate ack is lost',()=>{
  const {all,step,wire}=room(),[guest,host]=all;
  visit(all,step);
  let lost=0;
  for(let i=0;i<900 && !host.sessions.length;i++){
    for(let k=wire.length-1;k>=0;k--)if(wire[k].ev.kind==='ack'){
      wire.splice(k,1);
      lost++;
    }
    step();
  }
  assert.ok(lost>0);
  assert.deepEqual(all.map(p=>p.notices),[[],[]]);
  assert.equal(host.sessions.length,1);
  assert.deepEqual(guest.sessions,host.sessions);
});

test('both seats wait for slow WebGPU work while it makes progress, including a slow host',async()=>{
  for(const slow of [0,1]){
    const {all,step}=room(),[guest,host]=all;
    let advance,finish;
    all[slow].tickets.onPrepare=(_,progress)=>new Promise(resolve=>{advance=progress;finish=resolve;});
    visit(all,step);
    step(4000);
    for(const n of [1,2,3]){
      step(12000);
      advance?.(n);
    }
    assert.deepEqual(all.map(p=>p.notices),[[],[]]);
    assert.ok(all.every(p=>p.tickets.phase==='forming' && !p.dreams.length));
    finish(true);
    await Promise.resolve();
    step(6000);
    assert.equal(host.sessions.length,1);
    assert.deepEqual(guest.sessions,host.sessions);
    assert.ok(all.every(p=>p.bank.cash===740));
  }
});

test('a frozen preparation times out for both seats and refunds only once',async()=>{
  const {all,step}=room();
  let finish;
  all[0].tickets.onPrepare=(_,progress)=>new Promise(resolve=>{progress?.(1);finish=resolve;});
  visit(all,step);
  step(36000);
  finish(true);
  await Promise.resolve();
  step(1000);
  for(const p of all){
    assert.deepEqual(p.notices,['Příprava arény trvala příliš dlouho.']);
    assert.equal(p.sessions.length,0);
    assert.equal(p.bank.cash,990);
  }
});

test('a different session cannot acknowledge this one and new progress has a hard deadline',()=>{
  const {all,step}=room(),[guest,host]=all;
  let advance;
  guest.tickets.onPrepare=(_,progress)=>new Promise(()=>{advance=progress;});
  visit(all,step);
  step(4000);
  const id=host.tickets.party.id;
  guest.tickets.send(host.net.uid,'ticket',{id:'older-session',carried:true,ready:true,prepared:true});
  guest.tickets.send(host.net.uid,'ticket',{id,carried:true,ready:true,loading:100,prepared:false});
  step(400);
  assert.equal(host.tickets.party.acks.size,0);
  assert.equal(host.tickets.party.progress.has(guest.net.uid),false);
  for(let n=1;n<=9;n++){
    advance(n);
    step(10000);
  }
  for(const p of all){
    assert.deepEqual(p.notices,['Příprava arény trvala příliš dlouho.']);
    assert.equal(p.dreams.length,0);
    assert.equal(p.bank.cash,990);
  }
});

test('a peer cannot create an admission out of an unconfirmed ticket or inject a new wallet price',()=>{
  const {all:[a,b],step}=room();
  a.tickets.buy();
  const ev={type:'anti-hall',from:'eva',at:100000,joined:b.state.joined,ticket:'ticket-evil',
    mode:'bomb',players:['eva','rob'],seats:['ticket-evil',a.tickets.ticket],id:'match-001',ready:true,price:0,start:100000};
  for (const kind of ['ticket','gather','ack','launch']) a.tickets.receive({...ev,kind});
  step(5000);
  assert.deepEqual(a.sessions,[]);
  assert.equal(a.bank.cash,740);
  a.tickets.cancel();
  assert.equal(a.bank.cash,990);
});

test('existing free play waiver cannot generate refunds out of thin air',()=>{
  const {all:[a]}=room();
  a.tickets.bank=wallet;
  wallet.reset();
  const initial=wallet.money();
  setPlayRules({mode:'server',world:'relaxed'});
  try {
    assert.equal(a.tickets.price,0);
    assert.ok(a.tickets.buy());
    a.tickets.cancel();
    assert.equal(wallet.money(),initial);
  } finally { setPlayRules(null); }
});


test('no client pays twice across cancellation, disconnect, late GPU completion or renderer failure',async()=>{
  for (const reason of ['disconnect','change','prepare','error','timeout','late','lostLaunch','lostReceipt']) {
    const {all,step,wire}=room(),[a,b]=all;
    let resolve;
    if(reason==='prepare')a.tickets.onPrepare=()=>Promise.resolve(false);
    if(reason==='error')b.tickets.onPrepare=()=>{throw Error('device');};
    if(reason==='late'||reason==='timeout')a.tickets.onPrepare=()=>new Promise(r=>resolve=r);
    if(reason==='disconnect') {
      a.tickets.buy();
      a.net.online=false;
      step(300);
    } else {
      visit(all,step);
      if(reason==='lostLaunch'||reason==='lostReceipt'){
        for(let i=0;i<200;i++){
          for(let k=wire.length-1;k>=0;k--){
            const e=wire[k].ev;
            if(reason==='lostLaunch'?e.kind==='launch':e.kind==='ticket' && e.start)wire.splice(k,1);
          }
          step();
        }
      } else {
        step(3200);
        if(reason==='change')Object.assign(b.state,local(-3,116));
        if(reason==='late'){a.tickets.cancel();resolve(true);}
        await Promise.resolve();
        step(35000);
      }
    }
    for(const p of all){
      assert.deepEqual(p.sessions,[],reason);
      assert.equal(p.bank.cash,990,reason);
      p.tickets.cancel();
      assert.equal(p.bank.cash,990);
    }
  }
});

test('moving out, door clearance, station stops and return from the waiting room',()=>{
  for(let v=154;v>114.8;v-=.1)assert.ok(!hallCollide(local(0,v),.38,feet,1,1));
  assert.ok(!hallSolid(x,y+1,z+130,1,1));
  assert.ok(hallSolid(x,y+1,z+130,1,0));
  assert.ok(hallCollide(local(1,114.6),.38,feet,1,1));
  assert.ok(hallCollide(local(0,110.25),.38,feet,1,1));
  assert.ok(hallCollide(local(13.45,118),.38,feet,1,1));
  assert.equal(hallFloor(x,z+115,y+.4),y);
  assert.equal(hallFloor(x,z+115,Infinity),y+50);
});

test('grass and distant pasture masks respect the complete slab and preserve neighbouring fields',()=>{
  const city={chunkIndex:new Map()}, m=new GrassMask(city);
  for(let i=-414;i<=-409;i++)for(let j=-97;j<=-93;j++){
    const left=i*120,back=j*120,key=i+','+j;
    city.chunkIndex.set(key,{green:[{o:[[left,back],[left+120,back],[left+120,back+120],[left,back+120]],t:'meadow'}],
      buildings:[],roads:[],rails:[],water:[],trees:[],paved:[]});
    m._build(key);
    const far=new Uint32Array(256).fill(255);
    clearHallPlants(far,16,7.5,left,back);
    for(let k=0;k<256;k++) {
      const px=left+(k%16+.5)*7.5,pz=back+(Math.floor(k/16)+.5)*7.5;
      if(hallPaving(px,pz,0))assert.equal(far[k],0);
      if(!hallPaving(px,pz,9))assert.equal(far[k],255);
    }
  }
  for(let i=-160;i<=160;i+=2)for(let j=-130;j<=194;j+=2){
    if(hallPaving(x+i,z+j,0))assert.equal(m.heightAt(x+i,z+j,true),0);
  }
  assert.ok(m.heightAt(x+25,z+145)>0);
});

test('the greeting follows the voice settings and fires only on a fresh visit after cooldown',async()=>{
  const {greeter,greeting}=await import('../js/anti-strike/hall-greeting.js');
  const heard=[];
  let now=500;
  const greet=greeter((...args)=>heard.push(args),()=>now);
  const player={pos:local(0,151),y}, on={chatter:true,chatVoice:true,volume:.7};
  const move=(v,settings=on)=>{player.pos.z=z+v;return greet(player,settings,false);};
  assert.equal(move(151),0);
  assert.ok(move(144)>3);
  assert.equal(heard[0][0],greeting);
  assert.ok(heard[0][1]<x);
  now+=2000;
  move(146.1);move(145);
  move(151);move(145);
  now+=51000;move(144);
  assert.equal(heard.length,1);
  move(151);move(145);
  assert.equal(heard.length,2);
  for(const off of [{chatter:false},{chatVoice:false},{volume:0}]) {
    now+=51000;move(151);move(145,{...on,...off});move(143);
  }
  assert.equal(heard.length,2);
});

test('a late third consent cannot be substituted into a prepared two-player roster',()=>{
  const {all,step}=room(['a','b','c']),[a,b,c]=all;
  collect(all,step);
  assert.ok(a.tickets.ready() && b.tickets.ready());
  step(4100);
  assert.equal(a.tickets.phase,'dream');
  assert.ok(c.tickets.ready());
  step(5800);
  for(const p of all){
    assert.equal(p.sessions.length,0);
    assert.equal(p.bank.cash,990);
  }
});

test('one dropped launch is retried and an unverified, mismatched map cannot claim a seat',()=>{
  const {all,step,wire}=room(),[a,b]=all;
  visit(all,step);
  a.tickets.receive({type:'anti-hall',kind:'ticket',ticket:b.tickets.ticket,from:'eva',at:101810,
    joined:b.state.joined,mode:'bomb',mapId:'wrong',carried:true,ready:true});
  assert.equal(a.tickets.group().length,1);
  let lost=false;
  for(let i=0;i<220;i++){
    const j=wire.findIndex(({ev})=>ev.kind==='launch');
    if(!lost && j!==-1){wire.splice(j,1);lost=true;}
    step();
  }
  assert.ok(lost);
  assert.equal(a.sessions.length,1);
  assert.deepEqual(a.sessions,b.sessions);
  assert.equal(a.tickets.start,b.tickets.start);
  assert.equal(b.dreams.length,1);
});

test('distant foliage respects the same building outline even in a tile without houses',async()=>{
  const {distant}=await import('../js/woodland.js');
  const world={terrain:{heightAt:()=>187},canopy:{heightAt:()=>17},city:{chunkIndex:new Map()}};
  function positions(){
    const job=distant(world,x-240,z-240,480,false,16);
    let r;
    do r=job.next();while(!r.done);
    return r.value;
  }
  const old=positions();
  world.antiStrike={paved:hallPaving};
  const kept=positions();
  assert.ok(kept.length>0 && kept.length<old.length);
  for(let i=0;i<kept.length;i+=10)
    assert.ok(!hallPaving(x-240+kept[i],z-240+kept[i+2],kept[i+4]));
});
