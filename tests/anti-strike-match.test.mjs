import test from 'node:test';
import assert from 'node:assert/strict';
import { Round, validSnapshot, validSession, action, atBase } from '../js/anti-strike/match-rules.js';
import { bases, sites, free, move, ray } from '../js/anti-strike/match-map.js';
import { MatchChannel, pack } from '../js/anti-strike/match-channel.js';
import { ARMS } from '../js/armory.js';
import { LIMITS } from '../server-city/protocol.js';

const ticket={id:'round-1',players:['b','a'],mode:'bomb'};
const pad=(p,o)=>Object.assign(p,{x:o.x,z:o.z});
const send=(game,i,t,cmd={})=>game.input(i,{seq:game.players[i].seq+1,forward:0,side:0,slot:2,
  yaw:game.players[i].yaw,pitch:0,phase:game.phase,round:game.round,...cmd},t);
function gameAtStart(mode='bomb') {
  const g=new Round({...ticket,mode},0);
  for (const i of [0,1])send(g,i,0,{team:i});
  g.players.forEach((p,i)=>pad(p,bases[i]));
  g.step(.1,10);g.step(.1,3011);
  assert.equal(g.phase,'live');
  return g;
}
function hold(g,i,t,n) {
  for(let k=0;k<n;k++){send(g,i,t,{use:true});g.step(.05,t);t+=50;}
}
test('Anti Strike requires distinct ticket holders, balanced teams and both players physically in the start zones',()=>{
  for (const players of [['a'],['a','a'],['a',null],Array(9).fill('a')])
    assert.equal(validSession({...ticket,players}),false);
  const g=new Round(ticket,0);
  for (const i of [0,1])send(g,i,10,{team:0});
  assert.equal(g.phase,'teams');
  assert.equal(g.players[1].team,null);
  send(g,1,20,{team:1});
  assert.equal(g.phase,'staging');
  for(let k=1;k<=32;k++) {
    for(const i of [0,1])send(g,i,20+k*50,{forward:1,held:true});
    g.step(.05,20+k*50);
  }
  assert.ok(g.players.every(atBase));assert.equal(g.phase,'count');
  assert.ok(g.players.every(p=>!p.shots));
  g.players[1].x+=6;
  g.step(.01,1700);assert.equal(g.phase,'staging');
  pad(g.players[1],bases[1]);g.step(.01,1800);
  assert.equal(g.phase,'count');assert.equal(g.until,4800);
  g.step(.01,4799);assert.equal(g.phase,'count');
  g.step(.01,4800);assert.equal(g.phase,'live');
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
  g.stage(0);g.phase='live';g.until=10000;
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
  for(;t<5200;t+=50){
    for(const i of [1,0]){
      const phase=last?.phase??'teams';
      const forward=phase==='staging' ? 1:0;
      links[i].update(.05,t,{forward,side:0,round:1,slot:2,yaw:i?0:Math.PI,pitch:0,team:i,phase});
    }
  }
  assert.equal(last.phase,'live');
  assert.ok(last.players.every(atBase));
  links[1].leave();assert.equal(closed,1);
});
