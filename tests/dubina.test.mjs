import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { START, FINISH, INTERVAL, formatTime, validTrace, validName } from '../server-city/races/course.js';
import { setup, results, prune, RETENTION } from '../server-city/races/results.js';
import { drivingClock, personalRecord, playbackRows, poseAt, sample, record } from '../js/race/timing.js';

function ride(duration=120000) {
  const rows=[sample({...START,y:221},0)];
  for(let t=200;t<=duration;t+=200) {
    const k=t/duration;
    const c={x:START.x+(FINISH.x-START.x)*k,z:START.z+(FINISH.z-START.z)*k,y:221,heading:Math.PI};
    if (record(rows,c,t)) break;
  }
  return rows;
}
function board(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const sql={exec(q,...args) {
    if (q.startsWith('CREATE')) return db.exec(q);
    const st=db.prepare(q);
    if(q.startsWith('SELECT'))return {toArray:()=>st.all(...args)};
    return st.run(...args);
  }};
  setup(sql);
  return sql;
}
function save(sql,rider,name,duration,time) {
  const {ticket}=results(sql,'start',{rider},time-duration-3000);
  return results(sql,'finish',{rider,name,ticket,trace:ride(duration)},time);
}

test('Dubina: timing, finish radius, final short sample and angle wrap',()=>{
  const rows=ride();
  assert.ok(validTrace(rows));
  assert.equal(formatTime(61123),'1:01,12');
  const end=rows.at(-1);
  end[0]=rows.at(-2)[0]+100;
  assert.ok(validTrace(rows));
  const pose=poseAt([[0,0,10,20,3100],[200,100,20,30,-3100]],100);
  assert.ok(Math.abs(pose.heading-Math.PI)<1e-6);
  assert.equal(pose.x,5);
  assert.equal(pose.y,2.5);
  assert.equal(poseAt(rows,999999).x,end[1]/10);
});

test('Dubina: race time follows physics including fractional frames and a stationary car',()=>{
  const car={...START,y:221};
  for (const hz of [20,30,60,144]) {
    const clock=drivingClock(), rows=[sample(car,0)];
    let ms;
    for (let frame=0;frame<3*hz;frame++) {
      ms=clock.advance(1/hz);
      record(rows,car,ms);
    }
    assert.equal(ms,3000);
    assert.equal(clock.advance(.05),3050);
    assert.equal(clock.advance(0),3050);
    // At 144 Hz a frame doesn't fall exactly on every 200 ms boundary.
    assert.ok(ms-rows.at(-1)[0]<INTERVAL);
    for (let i=1;i<rows.length;i++) {
      const gap=rows[i][0]-rows[i-1][0];
      assert.ok(gap>=INTERVAL && gap<=INTERVAL+Math.ceil(1000/hz));
      assert.deepEqual(rows[i].slice(1),rows[0].slice(1));
    }
    assert.equal(playbackRows(rows),rows);
  }
});

test('Dubina: a loading hitch cannot freeze a new recording or change the leaderboard time',t=>{
  const sql=board(t), rider=crypto.randomUUID();
  const {ticket}=results(sql,'start',{rider},0);
  const car={...START,y:221}, clock=drivingClock();
  const trace=[sample(car,0)];
  let wall=3000;
  for (let n=0;n<8000;n++) {
    const elapsed=n===90 ? .92 : 1/60;
    wall+=elapsed*1000;
    const ms=clock.advance(Math.min(elapsed,.05));
    car.x=START.x+(FINISH.x-START.x)*ms/120000;
    car.z=START.z+(FINISH.z-START.z)*ms/120000;
    if (record(trace,car,ms)) break;
  }
  assert.ok(validTrace(trace));
  assert.ok(trace.slice(1).every(([ms],i)=>ms-trace[i][0]<=250));
  const score=results(sql,'finish',{rider,name:'Jana',ticket,trace},Math.round(wall));
  assert.equal(score.best.ms,trace.at(-1)[0]);
  assert.ok(wall-3000-score.best.ms>=869);
  assert.equal(playbackRows(trace),trace);
});

test('Dubina: soften an old hitch only in playback, keep stops, path and finish intact',()=>{
  const old=ride();
  for (const row of old.slice(40)) row[0]+=900;
  const saved=structuredClone(old);
  const view=playbackRows(old);
  assert.ok(validTrace(old));
  assert.deepEqual(old,saved);
  assert.notEqual(view,old);
  assert.deepEqual(view.map(r=>r.slice(1)),old.map(r=>r.slice(1)));
  assert.deepEqual(view[0],old[0]);
  assert.deepEqual(view.at(-1),old.at(-1));
  assert.ok(view.slice(1).every(([ms],i)=>ms>view[i][0]));
  assert.ok(view[40][0]-view[39][0]<400);
  const stopped=structuredClone(old);
  stopped[40]=[old[40][0],...old[39].slice(1)];
  assert.equal(playbackRows(stopped),stopped);
  const brake=structuredClone(old);
  brake[41]=[old[41][0],...old[40].slice(1)];
  assert.equal(playbackRows(brake),brake);
});
test('Dubina: invalid names, jumps, stalled samples, wrong start or destination fail',()=>{
  assert.equal(validName('<script>'),false);
  assert.equal(validName('Řidič 01'),true);
  assert.equal(validName(' '),false);
  for (const mutate of [r=>r[0][1]+=100, r=>r.splice(30,40),r=>r[15][0]++,r=>r[30][2]=NaN,
    r=>r[10][1]+=900,r=>r.pop(),r=>r.push(r.at(-1)),r=>r[50][4]=5000]) {
    const rows=ride();mutate(rows);assert.equal(validTrace(rows),false);
  }
  assert.equal(validTrace(ride(45000)),false);
});
test('Dubina: one timed start per attempt, no public browser IDs, correct owner',t=>{
  const sql=board(t), rider=crypto.randomUUID();
  const ticket=results(sql,'start',{rider},100).ticket;
  const data={ticket,rider,name:'Jarda',trace:ride()};
  assert.equal(results(sql,'finish',data,1000).error,409);
  assert.equal(results(sql,'finish',{...data,rider:crypto.randomUUID()},150000).error,409);
  const score=results(sql,'finish',data,150000);
  assert.equal(score.best.rank,1);
  assert.ok(!JSON.stringify(score).includes(rider));
  assert.equal(results(sql,'finish',data,151000).runId,score.runId);
  assert.equal(results(sql,'finish',{...data,name:'Jiný'},151000).error,409);
  assert.equal(results(sql,'finish',{...data,trace:ride(100000)},151000).error,409);
  assert.equal(results(sql,'replay',{id:ticket},151000).error,404);
});
test('Dubina: two friends, slower attempt, new PB, stable shared challenge and expiry',t=>{
  const sql=board(t), a=crypto.randomUUID(), b=crypto.randomUUID();
  const old=save(sql,a,'Adam',120000,300000);
  assert.equal(save(sql,b,'Bára',110000,310000).best.rank,1);
  const slower=save(sql,a,'Adam',140000,500000);
  assert.equal(slower.best.rank,2);
  assert.equal(slower.best.id,old.runId);
  const pb=save(sql,a,'Adam',99000,630000);
  assert.deepEqual(pb.top.map(r=>r.name),['Adam','Bára']);
  assert.equal(pb.best.id,pb.runId);
  const original=results(sql,'replay',{id:old.runId},650000);
  assert.equal(original.ms,old.best.ms);
  assert.equal(original.bestMs,pb.best.ms);
  assert.deepEqual(original.trace,ride());
  assert.equal(results(sql,'board',{rider:b},650000).best.rank,2);
  assert.equal(results(sql,'replay',{id:old.runId},RETENTION+300001).error,404);
  prune(sql,RETENTION+320000);
  assert.equal(results(sql,'board',{rider:b},RETENTION+320000).best,null);
  assert.equal(results(sql,'board',{rider:a},RETENTION+320000).top.length,1);
});
test('Dubina: replay PB belongs to the rider even after renaming, ties and expiry',t=>{
  const sql=board(t), a=crypto.randomUUID(), b=crypto.randomUUID();
  const fast=save(sql,a,'Dřívější',101000,200000);
  const link=save(sql,a,'Jana',130000,400000);
  save(sql,b,'Jana',98000,450000);
  const replay=now=>results(sql,'replay',{id:link.runId},now);
  const run=replay(500000);
  assert.equal(run.name,'Jana');
  assert.equal(run.ms,ride(130000).at(-1)[0]);
  assert.equal(run.bestMs,fast.best.ms);
  assert.deepEqual(Object.keys(run).sort(),['bestMs','id','ms','name','trace']);
  assert.ok(!JSON.stringify(run).includes(a));
  assert.equal(replay(RETENTION+200001).bestMs,run.ms);
});
test('Dubina: top 20, tied time and personal position beyond first page',t=>{
  const sql=board(t);
  for(let i=0;i<21;i++) save(sql,crypto.randomUUID(),'Závodník '+i,120000,300000+i);
  const slow=save(sql,crypto.randomUUID(),'Marek',130000,400000);
  assert.equal(slow.top.length,20);
  assert.equal(slow.best.rank,22);
  const personal=personalRecord();
  const replay=results(sql,'replay',{id:slow.best.id},300001);
  assert.ok(personal.offer(replay));
  assert.equal(personal.best.id,slow.runId);
  assert.deepEqual(personal.best.trace,ride(130000));
});

test('Dubina: the next start uses the fastest trace even before the server replies',()=>{
  const personal=personalRecord();
  assert.equal(personal.best,null);
  assert.equal(personal.offer(null),false);
  const old={ms:120000,trace:ride(120000)};
  const fresh={ms:99000,trace:ride(99000)};
  assert.ok(personal.offer(old));
  assert.equal(personal.offer({ms:135000,trace:ride(135000)}),false);
  assert.equal(personal.best,old);
  assert.ok(personal.offer(fresh));
  assert.equal(personal.offer(old),false);
  assert.equal(personal.offer({...fresh}),false);
  assert.equal(personal.best,fresh);
});
