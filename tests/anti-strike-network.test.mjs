import test from 'node:test';
import assert from 'node:assert/strict';
import { MatchChannel, pack } from '../js/anti-strike/match-channel.js';
import { LIMITS, PROTOCOL_VERSION } from '../server-city/protocol.js';
import { Hub } from '../server-city/hub.js';

const ctrl=extra=>({forward:0,side:0,slot:2,yaw:0,pitch:0,round:1,phase:'live',...extra});
const near=(x,y,d=.001)=>assert.ok(Math.abs(x-y)<d,`${x} != ${y}`);
function setup(n=2) {
  const players='abcdefgh'.slice(0,n).split('');
  const ticket={id:'round-1',players,mode:'elimination',mapId:'dead-dust'};
  const states=[],ended=[],events=[];
  const links=players.map((uid,i)=>{
    states.push([]);
    const net={uid,online:true,remotes:new Map(players.map(u=>[u,{state:{joined:1}}])),
      net:{_ws:{bufferedAmount:0},sendEvent(ev,to){
        events.push({ev:{...structuredClone(ev),from:uid},to});
      }}};
    return new MatchChannel(net,ticket,0,s=>states[i].push(s),s=>ended.push(s));
  });
  const [host,guest]=links,game=host.host;
  game.phase='live';game.until=100000;
  game.players.forEach((p,i)=>{
    Object.assign(p,{armed:true,team:i%2,x:-10,z:i%2?30:-30,yaw:0});
    p.arms.equip(2,false);p.arms.draw=0;
  });
  const deliver=at=>{
    for(const {ev,to} of events.splice(0))links[players.indexOf(to)].receive(ev,at);
  };
  return {game,host,guest,links,states,ended,events,deliver};
}

test('the real host timer steps 60 Hz with no render callbacks, bounds a suspension and stops',t=>{
  let at=0,id=0;
  const timers=new Map();
  t.mock.method(globalThis,'setTimeout',(run,delay)=>{timers.set(++id,{run,due:at+delay});return id;});
  t.mock.method(globalThis,'clearTimeout',k=>timers.delete(k));
  function run(now){
    at=now;
    for(const [key,job] of timers)if(job.due<=at) {
      timers.delete(key);job.run();
    }
  }
  const {host,game,events}=setup();
  const step=t.mock.method(game,'step');
  host.start(()=>at);host.start(()=>at);
  for(let i=1;i<=1001;i++)run(i);
  assert.equal(step.mock.callCount(),60);
  assert.ok(step.mock.calls.every(c=>c.arguments[0]===1/60));
  assert.ok(events.length<=10);
  const old=events.length;
  run(5000);
  assert.equal(step.mock.callCount(),66);
  assert.equal(events.length,old+1);
  host.stop();run(6000);assert.equal(timers.size,0);
  assert.equal(step.mock.callCount(),66);
});

test('one second has the same motion at 15, 30, 60 and 120 fps even with nonsense render dt',()=>{
  for(const fps of [15,30,60,120]) {
    const {host,game}=setup();
    for(let i=0;i<=fps;i++)host.update(i%2?.1:0,i*1000/fps,ctrl({side:1}));
    near(game.players[0].x,-3.65);
    assert.equal(host.tick,60);
    assert.ok(host.inputs[0].queue.length<=1);
  }
});

test('a late command never moves a player through earlier catch-up ticks',()=>{
  const {host,guest,game,deliver}=setup();
  guest.update(.01,0,ctrl({side:1}));deliver(92);
  host.update(.1,100,ctrl());
  near(game.players[1].x,-10+6.35/60);
  assert.equal(game.players[1].seq,1);
});

test('one short click, tap and reload survive lost controls, duplicates and repeat sampling',()=>{
  const {host,guest,game,events,states,deliver}=setup();
  const p=game.players[1];
  host.update(0,0,ctrl());deliver(0);
  guest.update(.01,1,ctrl({tapSide:1,pressed:true,changed:true}));
  const lost=events.shift().ev;
  guest.update(.01,51,ctrl());
  const retry=events[0].ev;
  assert.equal(retry.data.edges[0].seq,lost.data.seq);
  deliver(55);host.receive(retry,56);host.receive(lost,57);
  host.update(0,100,ctrl());
  const packet=events[0].ev;
  deliver(100);guest.receive(packet,101);
  for(let i=0;i<100;i++)guest.sample(102+i);
  near(p.x,-10+6.35/60);
  assert.equal(p.shots,1);
  assert.equal(p.arms.ammo.rounds,29);
  for(const view of states)assert.equal(view.flatMap(s=>s.effects).length,1);
  assert.equal(guest.ack,2);
  let loads=0;
  p.arms.onMechanism=kind=>{if(kind==='out')loads++;};
  guest.update(0,110,ctrl({reload:true}));events.length=0;
  guest.update(0,160,ctrl());
  assert.equal(events[0].ev.data.edges.length,1);
  deliver(165);
  for(let at=170;at<2300;at+=20){
    guest.update(.02,at,ctrl());deliver(at);host.update(.02,at,ctrl());deliver(at);
  }
  assert.equal(loads,1);
  assert.equal(p.arms.ammo.rounds,30);assert.equal(p.shots,1);
});

test('a released E tap is accepted at the physical rack and does not stay held',()=>{
  const {host,guest,game,deliver}=setup();
  game.stage(0);
  const p=game.players[1];p.x=7;p.z=44;
  guest.update(.01,0,ctrl({phase:'staging',usePressed:true}));
  deliver(3);host.update(.01,17,ctrl({phase:'staging'}));
  assert.equal(p.armed,true);assert.equal(p.using,false);assert.equal(p.controls.use,false);
  assert.equal(game.players[0].armed,false);
});

test('guest movement is speculative only, converges on stop and resets on death and respawn',()=>{
  const {host,guest,game,states,deliver}=setup();
  host.update(0,0,ctrl());deliver(30);
  guest.update(0,35,ctrl({side:1,changed:true}));
  near(guest.sample(55)[1].x,-10+.127);
  near(states[1][0].players[1].x,-10);
  near(game.players[1].x,-10);
  deliver(65);
  host.update(.01,100,ctrl());deliver(145);
  assert.equal(guest.ack,1);
  assert.ok(guest.sample(146)[1].x>game.players[1].x);
  guest.update(0,155,ctrl({changed:true}));deliver(177);
  for(let t=200;t<=800;t+=100){host.update(.01,t,ctrl());deliver(t+30);}
  near(guest.sample(845)[1].x,game.players[1].x,.005);
  game.players[1].hp=0;
  host.update(.01,900,ctrl());deliver(930);
  near(guest.sample(945)[1].x,game.players[1].x);
  game.round++;game.stage(1000);
  host.update(.01,1000,ctrl({phase:'staging',round:2}));deliver(1035);
  near(guest.sample(1040)[1].z,game.players[1].z);
});

test('peers interpolate on host time, cross the yaw seam and stop extrapolating at 75 ms',()=>{
  const {game,guest}=setup();
  const p=game.players[0];
  const send=(seq,at,now,x,yaw)=>{
    Object.assign(p,{x,yaw,speed:6});
    guest.receive({id:'round-1',kind:'state',type:'anti-match',from:'a',
      data:pack({...game.snapshot(seq),at})},now);
  };
  send(1,0,25,-10,3.10);send(2,100,138,-9.4,-3.10);
  near(guest.sample(150)[0].x,-9.7);
  near(Math.abs(guest.sample(150)[0].yaw),Math.PI);
  near(guest.sample(275)[0].x,-8.95);
  near(guest.sample(1000)[0].x,-8.95);
  assert.equal(guest.sample(1000)[0].speed,0);
  near(game.players[0].x,-9.4);
});

test('malformed clocks, versions, replay and untrusted input fields cannot move authority',()=>{
  assert.equal(PROTOCOL_VERSION,1);
  const {host,game,guest,events,states}=setup();
  host.update(0,0,ctrl());
  const snapshot=events.shift().ev;
  for(const patch of [{v:2},{at:NaN},{at:Infinity},{at:1e10}])
    guest.receive({...snapshot,data:{...snapshot.data,...patch}},15);
  assert.equal(states[1].length,0);
  guest.receive(snapshot,15);
  const input={id:'round-1',type:'anti-match',from:'b',kind:'controls'};
  for(const fields of [{v:3},{seq:-2},{yaw:Infinity},{side:2},{slot:19},{edges:Array(4).fill({})}])
    host.receive({...input,data:ctrl({v:1,seq:1,pressed:true,...fields})},19);
  host.update(0,40,ctrl());
  assert.equal(game.players[1].seq,0);
  host.receive({...input,data:ctrl({v:1,seq:2,x:3,team:0,hp:3,dt:5,at:0,shots:22})},45);
  host.update(0,70,ctrl());
  const p=game.players[1];
  assert.deepEqual([p.x,p.team,p.hp,p.shots,p.seq],[-10,1,100,0,2]);
});

test('an outage freezes inputs and prediction, then closes once after nine seconds',()=>{
  const {host,guest,game,deliver,ended}=setup();
  host.update(0,0,ctrl());deliver(10);
  guest.update(0,20,ctrl({side:1}));deliver(25);
  for(let t=50;t<=700;t+=50)host.update(.05,t,ctrl());
  near(game.players[1].x,-10+25*6.35/60);
  near(guest.sample(500)[1].x,guest.sample(8000)[1].x);
  for(const link of [guest,host]){
    link.update(0,9100,ctrl());link.update(0,9150,ctrl());
  }
  assert.equal(ended.length,2);
  assert.equal(guest.sample(9200),undefined);
});

test('a saturated socket skips obsolete states and resumes with one current batch',()=>{
  const {host,game,events}=setup(8);
  host.net.net._ws.bufferedAmount=65000;
  for(let t=0;t<1000;t+=10)host.update(0,t,ctrl({side:1}));
  assert.equal(events.length,0);
  host.net.net._ws.bufferedAmount=0;host.update(0,1000,ctrl());
  assert.equal(events.length,7);
  near(events[0].ev.data.players[0][0],game.players[0].x);
});

test('the eight-seat match stays within frame, rolling byte and message budgets during heavy fire',()=>{
  const {host,game,events}=setup(8);
  const window=[];
  let count=0;
  for(let at=0;at<3300;at+=10) {
    for(const p of game.players) {
      p.pitch=1.2333;p.yaw=-2.345;p.progress=.334;p.arms.kick=.256;p.arms.zoom=.788;
    }
    game.effects=Array.from({length:16},(_,i)=>[i%8,2,-30.555,1.456,-24.395,0]);
    host.update(0,at,ctrl());
    for(const {ev,to} of events.splice(0)) {
      const frame=Buffer.byteLength(JSON.stringify({t:'event',ev,to}));
      assert.ok(frame<LIMITS.event);count++;
      window.push({frame,at});
    }
    while(window.length && window[0].at<=at-1000)window.shift();
    assert.ok(window.length<=70);
    assert.ok(window.reduce((n,r)=>n+r.frame,0)<=65*1024);
  }
  assert.ok(count>=98);
});

test('host input between renders survives a complete down/up pair, without duplicating a shot',t=>{
  const {host,game}=setup();
  let at=0,wake;
  t.mock.method(globalThis,'setTimeout',fn=>{wake=fn;return 1;});
  t.mock.method(globalThis,'clearTimeout',()=>{wake=null;});
  const c=ctrl();
  host.start(()=>at,()=>c);
  Object.assign(c,{tapSide:1,changed:true,pressed:true});
  for(at=17;at<200;at+=17)wake();
  host.update(.1,201,c);
  near(game.players[0].x,-10+6.35/60);
  assert.equal(game.players[0].shots,1);
  host.stop();
  assert.equal(wake,null);
});

test('a late command from a previous round cannot grant equipment, steer or fire',()=>{
  const {host,game,guest,deliver}=setup();
  game.round++;game.stage(0);
  const p=game.players[1];p.x=7;p.z=44;
  guest.update(0,0,ctrl({tapSide:1,pressed:true,usePressed:true,held:true,side:1}));
  deliver(10);
  host.update(0,50,ctrl({round:2,phase:'staging'}));
  near(p.x,7);assert.equal(p.armed,false);assert.equal(p.shots,0);
});

test('the unmodified city Hub relays simultaneous eight-player fire with city states in the same window',()=>{
  const {host,game,links,states,ended}=setup(8);
  let now=0;
  const hub=new Hub({now:()=>now});
  const send=(conn,body)=>{
    const raw=JSON.stringify(body);
    hub.message(conn,raw,Buffer.byteLength(raw));
    assert.ok(!conn.winOver && !conn.dead);
  };
  // Join in reverse order. City room ownership and match ownership differ.
  const peers=links.slice().reverse().map(link=>{
    const uid=link.net.uid;
    const conn={readyState:1,send(raw){
      const {t,ev}=JSON.parse(raw);
      if(t==='event')link.receive(ev,now);
    }};
    assert.ok(hub.open(conn,'fixture-'+uid));
    send(conn,{t:'hello',uid});
    link.net.net.sendEvent=(ev,to)=>send(conn,{t:'event',ev,to});
    return {link,conn};
  });
  assert.equal(hub.players,8);
  assert.notEqual(hub.room.authorityUid,host.net.uid);
  for(const p of game.players)p.x+=p.i;
  for(;now<3600;now+=10) {
    for(const {link,conn} of peers) {
      if(now%100===0)send(conn,{t:'state',state:{x:1,y:0,z:2,joined:1}});
      link.update(.01,now,ctrl({pitch:1.2,held:now<2900,pressed:now===0,changed:now===0||now===2900}));
    }
  }
  assert.deepEqual(ended,[]);
  assert.equal(game.phase,'live');
  for(const p of game.players)assert.equal(p.shots,30);
  for(const log of states) {
    assert.equal(log.flatMap(s=>s.effects).length,240);
    assert.ok(log.at(-1).players.every(p=>p.mag===0));
  }
  for(const {link,conn} of peers){link.stop();hub.closed(conn);}
  assert.equal(hub.sockets,0);
});
