import test from 'node:test';
import assert from 'node:assert/strict';
import { Round, validSnapshot, validSession, action, atBase } from '../js/anti-strike/match-rules.js';
import { atRack, canEnter, openLane, paths, laneX, laneZ } from '../js/anti-strike/match-route.js';
import { bases, sites, free, move, ray } from '../js/anti-strike/match-map.js';
import { MatchChannel, pack } from '../js/anti-strike/match-channel.js';
import { ARMS } from '../js/armory.js';
import { LIMITS } from '../server-city/protocol.js';

const ticket={id:'round-1',players:['b','a'],mode:'bomb'};
const pad=(p,o)=>Object.assign(p,{x:o.x,z:o.z});
const send=(game,i,t,cmd={})=>game.input(i,{seq:game.players[i].seq+1,forward:0,side:0,slot:2,
  yaw:game.players[i].yaw,pitch:0,phase:game.phase,round:game.round,...cmd},t);
function command(p,x,z){
  const dist=Math.hypot(p.x-x,p.z-z);
  return dist<.02?{}:{yaw:Math.atan2(p.x-x,p.z-z),forward:Math.min(1,dist/(6.35*.05))};
}
function tick(g,override=()=>({})){
  g.time=(g.time??-35000)+50;
  for(const p of g.players)send(g,p.i,g.time,override(p));
  g.step(.05,g.time);
}
function walk(g,target,extra=()=>({})){
  for(let n=0;n<200;n++) {
    if(g.players.every(p=>!target(p)||Math.hypot(p.x-target(p)[0],p.z-target(p)[1])<.02))return;
    const before=g.players.map(p=>[p.x,p.z]);
    tick(g,p=>({...target(p)&&command(p,...target(p)),...extra(p)}));
    for(const p of g.players)assert.ok(Math.hypot(p.x-before[p.i][0],p.z-before[p.i][1])<=.318);
  }
  assert.fail('blocked '+JSON.stringify(g.players.map(p=>[p.team,p.x,p.z,target(p)])));
}
function toRacks(g,extra) {
  walk(g,p=>[-50,paths[p.i%2].entry.z],extra);
  walk(g,p=>[laneX,paths[p.i%2].entry.z],extra);
  assert.equal(g.phase,'staging');
  walk(g,p=>[laneX,p.team?laneZ:-laneZ],extra);
  walk(g,p=>[bases[p.team].x,p.team?laneZ:-laneZ],extra);
  assert.ok(g.players.every(atRack));
}
function toLine(g){
  tick(g);
  tick(g,()=>({use:true}));
  assert.ok(g.players.every(p=>p.armed));
  walk(g,p=>[bases[p.team].x,p.team?laneZ:-laneZ]);
  walk(g,p=>[bases[p.team].x,bases[p.team].z]);
  assert.ok(g.players.every(atBase));assert.equal(g.phase,'count');
}
function start(g,cmd){
  for(let n=0;n<62 && g.phase==='count';n++)tick(g,cmd);
  assert.equal(g.phase,'live');
}
function gameAtStart(mode='bomb') {
  const g=new Round({...ticket,mode},-35000);
  toRacks(g);toLine(g);start(g);
  return g;
}
function hold(g,i,t,n) {
  for(let k=0;k<n;k++){send(g,i,t,{use:true});g.step(.05,t);t+=50;}
}
test('Anti Strike requires distinct ticket holders, a physical crossing and balanced capacity',()=>{
  for (const players of [['a'],['a','a'],['a',null],Array(9).fill('a')])
    assert.equal(validSession({...ticket,players}),false);
  assert.equal(validSession({...ticket,mapId:'other'}),false);
  const g=new Round(ticket,0);
  for(let n=0;n<65;n++)tick(g,()=>({team:0,armed:true,slot:3,forward:1,yaw:-Math.PI/2,use:true,held:true}));
  assert.ok(g.players.every(p=>p.team===null && !p.armed && p.x< -45));
  walk(g,()=>[-49,-3.3]);
  for(let n=0;n<30;n++)tick(g,()=>({forward:1,yaw:-Math.PI/2}));
  assert.equal(g.players[0].team,0);
  assert.equal(g.players[1].team,null);assert.ok(g.players[1].x< -45);
  assert.equal(canEnter(g,0),false);
  walk(g,p=>p.i?[-47,-3.3]:null);
  walk(g,p=>p.i?[-47,3.3]:null);
  walk(g,p=>p.i?[laneX,3.3]:null);
  assert.equal(g.players[1].team,1);
});
for(const mode of ['bomb','elimination'])for(const count of [2,3,8]) {
  test(mode+' with '+count+' players walks both routes, needs a fresh pickup and a full uninterrupted countdown',()=>{
    const g=new Round({...ticket,mode,players:'abcdefgh'.slice(0,count).split('')},-35000);
    assert.ok(validSnapshot(g.snapshot(1),count,0));
    assert.equal(new Set(g.players.map(p=>p.x+'/'+p.z)).size,count);
    toRacks(g,()=>({use:true,held:true,pressed:true,slot:3,reload:true}));
    assert.ok(g.players.every(p=>!p.armed && !p.arms.slot && !p.shots));
    tick(g);
    tick(g,p=>({use:p.i!==0}));
    assert.equal(g.players[0].armed,false);
    assert.equal(openLane(g,0),false);
    for(let n=0;n<25;n++)tick(g,p=>p.i?{}:{yaw:Math.PI,forward:1});
    assert.ok(g.players[0].z< -41);
    walk(g,p=>p.i?null:[-7,-44]);
    toLine(g);
    assert.ok(validSnapshot(g.snapshot(2),count,1));
    const deadline=g.until;
    for(let n=0;n<51;n++)tick(g,()=>({held:true,pressed:true}));
    walk(g,p=>p.i?null:[-7,-31]);
    assert.equal(g.phase,'staging');assert.equal(g.until,0);
    walk(g,p=>p.i?null:[-7,-28]);
    assert.ok(g.until>deadline);
    for(let n=0;n<54;n++)tick(g,()=>({forward:1,held:true,pressed:true}));
    assert.equal(g.phase,'count');
    assert.ok(g.players.every(p=>Math.abs(p.z)>26.9 && !p.shots));
    start(g,()=>({held:true,pressed:true}));
    tick(g,()=>({held:true,pressed:true}));
    tick(g,()=>({phase:'count',pressed:true}));
    assert.ok(g.players.every(p=>!p.shots));
    tick(g);
    tick(g,()=>({held:true,pressed:true}));
    assert.ok(g.players.every(p=>p.shots===1));
  });
}
test('new round retains sides but requires another pickup and walk, missing input cancels countdown',()=>{
  const g=gameAtStart();
  g.finish(1,'eliminated',g.time);g.time=g.until;tick(g);
  assert.equal(g.round,2);assert.equal(g.phase,'staging');
  assert.ok(g.players.every(p=>p.i===p.team && !p.armed && !p.arms.slot && !p.shots));
  walk(g,p=>[bases[p.team].x,p.team?laneZ:-laneZ]);
  toLine(g);g.time+=1500;
  g.step(.05,g.time);assert.equal(g.phase,'staging');
  tick(g);start(g);
});
test('both marked sites reachable via multiple clear lanes while solid walls stop walking and shots',()=>{
  for(const start of bases) {
    const seen=new Set(),queue=[[start.x,start.z]];
    for(let i=0;i<queue.length;i++) {
      const [x,z]=queue[i];
      for(const [a,b] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]) {
        const key=a+','+b;
        if(!seen.has(key)&&free(a,b)) {seen.add(key);queue.push([a,b]);}
      }
    }
    for(const p of [...sites,...bases,{x:-24,z:0},{x:24,z:0},{x:3,z:-2}])assert.ok(seen.has(p.x+','+p.z));
  }
  const p={x:7,z:28,hp:100},q={x:7,z:12,hp:100};
  assert.equal(ray(p,[p,q],0,0,100).victim,undefined);
  move(p,0,-18);assert.ok(p.z>22);
});
test('both objectives accept only stationary planting, defend after the last attacker, reward defuse before detonation',()=>{
  for(const site of sites) {
    const g=gameAtStart(),[cop,enemy]=g.players;
    pad(enemy,site);hold(g,1,4000,20);
    assert.ok(enemy.progress>.3);
    send(g,1,5000,{use:true,side:1});g.step(.1,5000);
    assert.equal(enemy.progress,0);
    hold(g,1,5100,51);
    assert.equal(g.phase,'planted');assert.equal(g.bomb.name,site.name);
    enemy.hp=0;g.step(.02,8000);
    assert.equal(g.phase,'planted');
    assert.equal(action(g,cop),undefined);
    pad(cop,g.bomb);hold(g,0,8200,82);
    assert.equal(g.phase,'result');assert.equal(g.reason,'defused');assert.deepEqual(g.score,[1,0]);
    g.step(.05,g.until);
    assert.equal(g.phase,'staging');assert.equal(g.round,2);assert.equal(enemy.hp,100);assert.equal(g.bomb,null);
  }
});
test('blast and timer outcomes, elimination has no planting and resolves ties separately',()=>{
  const g=gameAtStart();
  pad(g.players[1],sites[1]);hold(g,1,4020,51);
  g.step(.05,g.until);
  assert.equal(g.reason,'blast');assert.equal(g.score[1],1);
  const round=gameAtStart();
  round.step(.05,round.until);assert.equal(round.winner,0);
  const e=gameAtStart('elimination');
  pad(e.players[1],sites[0]);hold(e,1,4000,52);
  assert.equal(e.bomb,null);
  e.step(.05,e.until);assert.equal(e.reason,'draw');
});
test('hit simulation rejects forged controls, cycles replica weapons and ends after two victories',()=>{
  const g=gameAtStart();
  for(const cmd of [{slot:19},{yaw:Infinity},{slot:'3'},{forward:4},{seq:1}])assert.equal(send(g,0,3300,cmd),false);
  const p=g.players[0],q=g.players[1];
  pad(p,{x:7,z:30});pad(q,{x:7,z:25});
  g.score[0]=1;
  for(let i=0;i<8;i++){
    send(g,0,4000+50*i,{slot:3,yaw:0,pressed:i===7,hp:9999,x:24,damage:0});
    g.step(.05,4000+50*i);
  }
  assert.equal(p.x,7);assert.equal(p.hp,100);assert.equal(q.hp,0);
  assert.equal(g.phase,'end');assert.equal(g.winner,0);assert.equal(p.kills,1);
  assert.equal(p.arms.ammo.rounds,ARMS[3].mag-1);assert.deepEqual(p.arms.snapshot(),[]);
});
test('match channel rejects foreign, stale, malformed or replayed packets and ends when membership changes',()=>{
  const messages=[],delivered=[],ended=[];
  const net={uid:'b',online:true,remotes:new Map([['a',{state:{joined:1}}]]),net:{sendEvent:(...a)=>messages.push(a)}};
  const link=new MatchChannel(net,ticket,0,x=>delivered.push(x),x=>ended.push(x));
  const game=gameAtStart();
  const data=game.snapshot(1);
  const packet={from:'a',id:ticket.id,type:'anti-match',kind:'state',data:pack(data)};
  assert.ok(validSnapshot(data,2,0));
  for (const patch of [{from:'b'},{from:'c'},{id:'other'},{kind:'controls'},{rg:'mahe'},
    {data:{...data,players:[]}}, {data:{...packet.data,effects:[[1,0,1,2,3,4]]}}])link.receive({...packet,...patch},3330);
  assert.equal(delivered.length,0);
  link.receive(packet,3400);link.receive(packet,3500);
  assert.equal(delivered.length,1);
  link.update(.02,3600,{});assert.equal(messages[0][1],'a');
  net.remotes.get('a').state.joined=4412;
  link.update(.02,3700,{});assert.equal(ended.length,1);
});
test('eight simultaneous players and tracers fit the event lane and leave room for regular city state',()=>{
  const players='abcdefgh'.split('');
  const net={uid:'a',online:true,remotes:new Map(players.map(k=>[k,{state:{joined:1}}])),net:{sendEvent(ev,to){
    const len=Buffer.byteLength(JSON.stringify({t:'event',ev,to}));assert.ok(len<LIMITS.event);size+=len;
  }}};
  const link=new MatchChannel(net,{...ticket,players},0,()=>{},()=>{});
  const g=link.host;
  g.players.forEach((p,i)=>{p.team=i%2;});
  g.stage(0);
  g.players.forEach(p=>{p.armed=true;p.arms.equip(2,false);pad(p,bases[p.team]);});
  g.phase='live';g.until=10000;
  let size=0;
  for(let n=0;n<60;n++){
    if(g.effects.length<16)g.effects.push([0,2,34.339,1.431,-34.004,1],[1,2,31.245,1.431,-34.004,1]);
    link.update(.016,1000*n/60,{});
  }
  assert.ok(size<LIMITS.bytesPerSec*.82,'match bytes/s '+size);
});
test('a guest starts and stops a private round through the same addressed packets as the relay',()=>{
  let t=0,last,closed=0;
  const links=[];
  const roster=['a','b'];
  for(const [index,uid] of roster.entries()){
    const net={uid,online:true,remotes:new Map([[roster[1-index],{state:{joined:1}}]]),
      net:{sendEvent(ev,to){
        assert.equal(to,roster[1-index]);
        links[1-index].receive({...structuredClone(ev),from:uid},t);
      }}};
    links.push(new MatchChannel(net,ticket,0,g=>{if(index)last=g;},()=>closed++));
  }
  const next=[0,0];
  for(;t<40000 && last?.phase!=='live';t+=50){
    for(const i of [1,0]){
      const phase=last?.phase??'teams';
      const p=last?.players[i],s=i?1:-1;
      const targets=[[-50,s*3.3],[laneX,s*3.3],[laneX,s*laneZ],[7*s,s*laneZ],[7*s,28*s]];
      let c={};
      if(p){
        const [x,z]=targets[next[i]];
        if(Math.hypot(p.x-x,p.z-z)<.6){
          if(next[i]===3&&!p.armed)c.use=true;
          else if(next[i]<4)next[i]++;
        }else c=command(p,x,z);
      }
      links[i].update(.05,t,{forward:0,side:0,round:1,slot:2,yaw:p?.yaw??0,pitch:0,phase,...c});
    }
  }
  assert.equal(last.phase,'live');
  assert.ok(last.players.every(atBase));
  links[1].leave();assert.equal(closed,1);
});

test('both start enclosures are solid until live, with back shutters closed for bullets during play',()=>{
  const g=new Round(ticket,-35000);
  toRacks(g);toLine(g);
  for(let n=0;n<40;n++)tick(g,()=>({yaw:-Math.PI/2,forward:1}));
  for(const p of g.players)assert.ok(p.x<=bases[p.team].x+2.061);
  start(g);
  for(let n=0;n<5;n++)tick(g,()=>({yaw:-Math.PI/2,forward:1}));
  for(const p of g.players) {
    assert.ok(p.x>bases[p.team].x+2.4);
    const at={...bases[p.team],hp:100};
    const outside={x:at.x,z:p.team?44:-44,hp:100};
    assert.equal(ray(at,[at,outside],p.team?Math.PI:0,0,50).victim,undefined);
    move(at,0,p.team?25:-25);
    assert.ok(Math.abs(at.z)<41 && Math.abs(at.z)>40);
  }
});
test('a late or malformed snapshot cannot grant replicas before pickup or fire in staging',()=>{
  const g=new Round(ticket,0),s=g.snapshot(1);
  assert.ok(validSnapshot(s,2,0));
  for (const patch of [{ack:-1},{armed:true},{mag:30},{team:2},{x:-60},{z:70},
    {slot:3},{reload:.25},{zoom:1},{draw:.1},{kick:.1}]) {
    const bad=structuredClone(s);
    Object.assign(bad.players[1],patch);
    assert.ok(!validSnapshot(bad,2,0));
  }
  assert.ok(!validSnapshot({...s,effects:[[0,2,1,1,1,0]]},2,0));
  assert.ok(!validSnapshot({...s,bomb:sites[0]},2,0));
  assert.ok(!validSnapshot({...s,reason:'draw'},2,0));
  assert.ok(!validSnapshot({...s,phase:'live'},2,0));
  assert.ok(!validSnapshot(s,2,1));
});
test('a disconnected participant cancels even during a countdown before a live step can run',()=>{
  const roster=new Map([['b',{state:{joined:1}}]]),ended=[];
  const net={uid:'a',online:true,remotes:roster,net:{sendEvent(){}}};
  const link=new MatchChannel(net,ticket,0,()=>{},reason=>ended.push(reason));
  const g=link.host;
  toRacks(g);toLine(g);
  roster.delete('b');
  link.update(.05,g.until,{});
  assert.equal(ended.length,1);
  assert.equal(g.phase,'count');
  assert.equal(link.closed,true);
  assert.equal(link.sample(g.until),undefined);
});
test('a team may walk and collect before the final choice but cannot pass the rear shutter',()=>{
  const g=new Round(ticket,-35000);
  for(const [x,z] of [[-50,-3.3],[laneX,-3.3],[laneX,-laneZ],[-7,-laneZ]])
    walk(g,p=>p.i?null:[x,z]);
  tick(g,()=>({use:true}));
  assert.equal(g.phase,'teams');
  assert.equal(g.players[0].armed,true);
  assert.equal(g.players[1].armed,false);
  for(let n=0;n<40;n++)tick(g,p=>p.i?{}:{yaw:Math.PI,forward:1});
  assert.ok(g.players[0].z< -41);
  assert.equal(g.phase,'teams');
  for(const [x,z] of [[-50,3.3],[laneX,3.3]])walk(g,p=>p.i?[x,z]:null);
  assert.ok(openLane(g,0));
  walk(g,p=>p.i?null:[-7,-28]);
  assert.equal(g.phase,'staging');
  assert.equal(g.until,0);
});
