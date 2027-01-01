import {test} from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeMap} from '../js/mapcodec.js';
import {Tickets, fare} from '../js/tickets.js';
import {boardingMode} from '../js/premium/rail/boarding.js';
import {setPlayRules} from '../js/playrules.js';
import {STATION_DROPOFF} from '../js/welcome/station-meet.js';
import {lines} from '../js/welcome/story/m2/lines.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Trains} = await import('../js/trains.js');
const {Express} = await import('../js/express.js');
const {mount} = await import('../js/welcome/story/m2/train/index.js');
const {board,departure,doors,nearest,platformPath,point,passage,DESTINATION,ORIGIN} =
  await import('../js/welcome/story/m2/train/station.js');
const {toWorld} = await import('../js/traindeck.js');
const {railPush,heavyAtGrade} = await import('../js/railbarrier.js');
const {WALK} = await import('../js/config.js');
const dt = 1/15;
function play({cash=850,held=0,mode='tickets'} = {}) {
  setPlayRules({mode:'single',freeroam:true,realistic:mode!=='free'});
  const say = [], errors = [], events = [];
  let done=0, hint='', target, stop;
  const mission = {
    say(id,finish) {
      assert.ok(lines[id]);
      say.push(id);
      stop=finish;
      return {stop(){stop=null;}};
    },
    complete(){done++;},fail(reason){errors.push(reason);},
    hint(value){hint=value;},target(p){target=p;},
  };
  const tickets = new Tickets({
    pay(n){if (cash<n) return false; cash-=n; return true;},
    say(event){ events.push(event); },
  });
  tickets.baseRailMode = t => boardingMode(false,ex.connection,t,mode==='premium');
  tickets.restore({r:held});
  const player = {pos:{...STATION_DROPOFF},y:.3,heading:1,mesh:{position:{set(){}},rotation:{}},
    _cit:{parts:{torso:{rotation:{}},armR:{rotation:{}},head:{rotation:{}}}},_sit(){},_stand(){}};
  const city={rails:[],pois:[],paved:[],chunkIndex:{has:()=>true}};
  const tr = new Trains({add(){},remove(){}},city,{
    player,canBoard:t=>tickets.canBoard(t),onBoard:t=>tickets.board(t),onAlight:()=>tickets.alight(),
  });
  const ex = new Express(tr,city,player,tickets);
  const old = {...tr.opts};
  tr._spawnT=1e6;
  function add(names) {
    for (const n of names) {
      const file = new URL('../public/data/regions/cz/tiles/'+n+'.atc', import.meta.url);
      const data = decodeMap(gunzipSync(readFileSync(file)));
      for (const way of data.rails) city.rails.push({...way,_id:city.rails.length+1});
      city.pois.push(...data.pois);
      city.paved.push(...data.paved.filter(p=>p.t==='platform'));
    }
    tr._pending=true;
    tr.update(dt,null);
  }
  add(['0_-1','-1_-1','0_0','-1_0']);
  const ctx = {active:true,player,trains:tr,express:ex,tickets,wallet:{money:()=>cash},game:{},
    world:{stationPassages:{nearby:()=>({bottom:-4})}},ticketScreen:{},phone:{},
    showPhone(screen){Object.assign(this.phone,{screen,isOpen:true});}};
  const run = mount(ctx,mission);
  function frame() {
    tr.update(dt,player.pos);
    ex.update(dt,player.pos);
    tickets.update(dt,tr.riding,()=>tr.alight());
    tr.posePlayer(dt);
    run.update(dt);
    assert.deepEqual(errors,[]);
  }
  function wait(fn,seconds=75) {
    for(let i=0; i<seconds/dt && !fn(); i++) frame();
    assert.ok(fn(),hint);
  }
  function move(p,y=.3) { Object.assign(player.pos,p); player.y=y; frame(); }
  function hall() { move(board); }
  function platform() {
    const {platform,track}=departure(ex,ex.train);
    assert.equal(platform.n,4);
    assert.equal(track,8);
    const path=platformPath(platform.n);
    move(path[0]);
    move(path[1],-4);
    move(path[2],-4);
    assert.match(passage(ctx,platform).label,/Nahoru/);
    move(path[3]);
  }
  function enter() {
    platform();
    wait(()=>ex.train?.halted && ex.train.closed===0);
    const t=ex.train;
    assert.equal(t.stopName,ORIGIN);
    const door=nearest(doors(t),player.pos);
    assert.ok(door);
    for(const v of [3.4,2.4,1.8,1.2,.6,0]) {
      move(toWorld(door.f,door.u,door.f.side*v));
      if (v>1.3) assert.deepEqual(target,door.inside,'keep walking through the door');
    }
    assert.equal(tr.riding,t);
    assert.equal(tickets.ride.id,t.id);
    assert.equal(run.use(),false);
    move(toWorld(door.f,Math.sign(door.u)*7.5,0));
    assert.equal(run.use(),true);
    wait(()=>tr.seated,2);
    wait(()=>!t.halted,6);
    return t;
  }
  function talk() {
    for (let i=0;i<5;i++) { stop?.();frame(); }
    assert.deepEqual(say.slice(-4),['whose','races','why','curious']);
  }
  function arrive() {
    wait(()=>tr.riding?.stopName===DESTINATION && tr.riding.closed===0,500);
    const t=tr.riding;
    assert.equal(done,0);
    const door=nearest(doors(t),player.pos);
    assert.ok(door);
    assert.ok(!city.rails.some(r=>heavyAtGrade(r) && railPush(r,door.outside.x,door.outside.z,WALK.radius,{})));
    assert.ok(door.outside.z > -890 && door.outside.z < -845);
    ctx.active=false;
    for(let i=0;i<720;i++)frame();
    assert.equal(t.closed,0);
    assert.equal(run.use(),false);
    ctx.active=true;
    assert.equal(run.use(),true);
    wait(()=>!tr._seat.taken,2);
    for(const v of [0,.5,1,1.5,2]) {
      move(toWorld(door.f,door.u,v*door.f.side));
      if (tr.riding) assert.equal(target,null,'no road GPS on board');
      else assert.deepEqual(target,door.outside,'keep walking out to the platform');
    }
    assert.equal(tr.riding,null);
    assert.equal(done,0,'still on the steps');
    assert.equal(tr.board(t),false,'exit steps cannot start another ride in Přelouč');
    move(door.outside);
    frame();
    assert.equal(done,1);
    assert.equal(say.at(-1),'off');
    run.dispose();
    run.dispose();
    assert.equal(ex.connection,undefined);
    assert.equal(tr.opts.onBoard,old.onBoard);
    assert.equal(tr.opts.canBoard,old.canBoard);
    wait(()=>!t.halted,12);
  }
  return {run,ctx,tr,ex,tickets,player,events,say,old,add,move,frame,wait,hall,platform,enter,talk,arrive,
    get hint(){return hint;},get target(){return target;},get done(){return done;}};
}

test('live Czech map, ticket bought on the phone, physical boarding, uninterrupted drive and exit',()=>{
  const p=play();
  assert.equal(p.run.use(),false);
  p.hall();
  assert.match(p.hint,/Jízdenky/);
  assert.equal(p.run.use(),true);
  assert.equal(p.ctx.phone.screen,p.ctx.ticketScreen);
  assert.equal(p.run.use(),false);
  assert.ok(p.tickets.buy('r').ok);
  p.ctx.phone.isOpen=false;
  p.frame();
  const t=p.enter();
  p.talk();
  p.add(['-2_-1','-2_0']);
  p.wait(()=>t.x < -8300,380);
  p.add(['-3_-1','-3_0']);
  let last=t.x;
  for (let i=0;i<240/dt && !t.halted && t.x>-13500;i++) {
    p.frame();
    assert.ok(Math.abs(t.x-last)<3,'continuous wheel position');
    last=t.x;
  }
  assert.equal(t.stopName,DESTINATION);
  p.arrive();
  assert.deepEqual(p.events,['bought','ok']);
  assert.equal(p.ctx.wallet.money(),850-fare('r'));
  assert.equal(p.tickets.count('r'),0);
  assert.equal(p.tickets.buy('r').reason,'restricted');
  assert.equal(p.tr._mayBoard(t),false);
  assert.deepEqual(p.say,['ticket','board','sit','whose','races','why','curious','off']);
});

test('skip queued during conversation uses the real express and opens the forecourt side',async()=>{
  const p=play({held:1});
  p.hall();
  const t=p.enter();
  assert.equal(t.speed,0);
  assert.doesNotMatch(p.hint,/N zrychlí/);
  p.add(['-2_-1','-2_0']);
  p.add(['-3_-1','-3_0']);
  p.ex.fade=async()=>{};
  p.wait(()=>t.speed>0,1);
  assert.match(p.hint,/N zrychlí/);
  assert.equal(await p.ex.skip(null),false);
  assert.equal(p.ex.skipping,false);
  p.talk();
  assert.equal(p.ex.skipping,true);
  for(let i=0;i<80 && p.ex.skipping;i++) {
    await new Promise(resolve=>setTimeout(resolve,60));
    p.frame();
  }
  assert.equal(t.stopName,DESTINATION);
  p.arrive();
  assert.deepEqual(p.events,['ok']);
  assert.equal(p.ctx.wallet.money(),850);
  assert.ok(!p.say.includes('ticket'));
});

test('Premium needs a paid R ticket during M2 just like Free',()=>{
  const p=play({mode:'premium'});
  p.hall();
  assert.match(p.hint,/Jízdenky/);
  assert.ok(p.tickets.buy('r').ok);
  p.frame();
  const t=p.enter();
  assert.ok(p.tickets.paidRide(t));
  p.wait(()=>p.tickets.ride.state==='valid',10);
  assert.deepEqual(p.events,['bought','ok']);
  assert.equal(p.ctx.wallet.money(),850-fare('r'));
  assert.equal(p.tickets.count('r'),0);
  p.run.dispose();
});

test('Kuba covers one ride when broke, including Premium, without a reusable stamp',()=>{
  for(const mode of ['tickets','premium','free']) {
    const p=play({cash:0,mode});
    p.hall();
    if(mode!=='free') assert.match(p.hint,/Kuba má lístek/);
    const t=p.enter();
    assert.equal(p.tickets.ride.state,'valid');
    assert.ok(p.tickets.paidRide(t));
    assert.equal(p.tickets.validOn,null);
    assert.deepEqual(p.tickets.snapshot(),{os:0,r:0});
    assert.equal(p.ex.connection.deferSkip(t),true);
    p.run.dispose();
    assert.equal(p.tickets.paidRide(t),false);
    assert.equal(p.tickets.canBoard(t),false);
    for(let i=0;i<150;i++) p.frame();
    assert.equal(p.tr.riding,t);
    assert.equal(p.done,0);
    assert.deepEqual(p.events,[]);
    assert.equal(p.ex.skipping,false);
  }
});

test('a missed train can be replaced, a different train never consumes the R ticket',()=>{
  const p=play({held:1});
  p.hall();
  p.platform();
  assert.match(passage(p.ctx,departure(p.ex,null).platform).label,/Ke koleji 8/);
  p.wait(()=>p.ex.train?.halted && p.ex.train.closed===0);
  const old=p.ex.train;
  assert.equal(p.tr._mayBoard({...old,id:777,express:null}),false);
  p.wait(()=>!old.halted,100);
  assert.ok(p.say.includes('missed'));
  assert.equal(p.done,0);
  p.wait(()=>p.ex.train!==old && p.ex.train.halted && p.ex.train.closed===0,120);
  assert.equal(p.tr._mayBoard(p.ex.train),true);
  assert.equal(p.tickets.count('r'),1);
  p.run.dispose();
  assert.equal(p.tr._mayBoard(old),false);
  assert.equal(p.ex.connection,undefined);
});

test('a valid stamp on this train survives a walk back onto the platform and re-entry',()=>{
  const p=play();
  p.ex._spawn(p.ex._origin().R,p.ex._origin().st,50,0,p.player.pos);
  const t=p.ex.train;
  p.tickets.validOn=t.id;
  p.hall();
  p.platform();
  p.wait(()=>t.halted && t.closed===0);
  const door=nearest(doors(t),p.player.pos);
  for (const v of [2,1.1,0,1.1,2,3.4]) p.move(toWorld(door.f,door.u,v*door.f.side));
  assert.equal(p.tr.riding,null);
  assert.equal(p.done,0);
  assert.equal(p.tickets.validOn,t.id);
  assert.equal(p.enter(),t);
  assert.equal(p.tickets.ride.state,'valid');
  assert.deepEqual(p.events,[]);
  assert.equal(p.ctx.wallet.money(),850);
  p.run.dispose();
});

test('the other underpass and a wrong island both lead back to the departing platform',()=>{
  const p=play({held:1});
  p.hall();
  p.move(point(36.8,-25),-4);
  assert.match(passage(p.ctx,departure(p.ex,null).platform).label,/roh/);
  p.move(point(49.5,43.1),-4);
  assert.match(passage(p.ctx,departure(p.ex,null).platform).label,/Nahoru na 4/);
  p.move(point(22,24.4));
  assert.match(passage(p.ctx,departure(p.ex,null).platform).label,/Zpět/);
  p.move(point(7,24.4),-2);
  assert.match(passage(p.ctx,departure(p.ex,null).platform).label,/Dolů/);
  p.run.dispose();
});

test('boarding in a vehicle, phone overlays and cancellation leave no active mission controls',()=>{
  const p=play();
  p.player.inCar={};
  p.hall();
  assert.equal(p.run.use(),false);
  p.player.inCar=null;
  p.player.boarding={};
  p.frame();
  assert.equal(p.run.use(),false);
  p.player.boarding=null;
  p.ctx.active=false;
  p.move(point(0,-34));
  assert.deepEqual(p.say,[]);
  p.ctx.active=true;
  p.frame();
  assert.deepEqual(p.say,['ticket']);
  p.run.dispose();
  assert.equal(p.run.use(),false);
  assert.equal(p.tr.opts.onBoard,p.old.onBoard);
  assert.equal(p.tr.opts.canBoard,p.old.canBoard);
  assert.equal(p.ex.connection,undefined);
});

test('a late rail-service wrapper cannot keep the mission gate after cancellation',()=>{
  const p=play({mode:'premium',held:1});
  const next=p.tr.opts.canBoard;
  const rail=t=>next(t) && t.id!==2;
  p.tr.opts.canBoard=rail;
  assert.equal(p.tr._mayBoard({id:1}),false);
  p.run.dispose();
  assert.equal(p.tr.opts.canBoard,rail);
  assert.equal(p.tr._mayBoard({id:1}),true);
  assert.equal(p.tr._mayBoard({id:2}),false);
});
