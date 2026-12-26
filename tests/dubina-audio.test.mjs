import test from 'node:test';
import assert from 'node:assert/strict';
import { startTiming, outputSeconds } from '../js/race/start-timing.js';
import { dropSample, preloadSpeed, speedPlayer } from '../js/race/speed.js';
import { starterCap } from '../js/race/start-audio.js';
import { CarRadio } from '../js/carradio.js';

test('Speed only requests its local race asset and skips unavailable, HTML or truncated responses',async t=>{
  let response;
  const request=t.mock.method(globalThis,'fetch',async ()=>response);
  const decoder=t.mock.fn();
  const shell=new Response('<html></html>',{headers:{'content-type':'text/html; charset=UTF-8'}});
  for (response of [new Response(null,{status:404}),shell,new Response('not audio')]) {
    const track=preloadSpeed();
    assert.equal(await track.decode({decodeAudioData:decoder}),null);
  }
  assert.equal(decoder.mock.calls.length,0);
  assert.equal(shell.bodyUsed,false);
  assert.equal(request.mock.calls.length,3);
  for (const {arguments:[path,options]} of request.mock.calls) {
    assert.equal(path,'/local-assets/dubina/speed.mp3');
    assert.equal(options.mode,'same-origin');
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');
    assert.equal(options.body,undefined);
  }
});

test('Closing the picker cancels preparation, and a stalled response cannot lock the car',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const request=t.mock.method(globalThis,'fetch',(_,options)=>new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});
  }));
  const closed=preloadSpeed();
  closed.cancel();
  assert.equal(await closed.bytes,null);
  const hanging=preloadSpeed();
  const result=hanging.decode({});
  t.mock.timers.tick(8000);
  assert.equal(await result,null);
  assert.ok(request.mock.calls.every(call=>call.arguments[1].signal.aborted));
});

function session(hz=48000,delay=.085) {
  const events=[];
  const ctx={sampleRate:hz,currentTime:0,baseLatency:.01,outputLatency:delay-.01};
  const clock=startTiming({
    stop(){ events.push(['stop']); },
    begin(at,lead){ events.push(['start',at,lead]); },
    cue(beat,at){ events.push([beat,at,ctx.currentTime]); },
    resume(elapsed){ events.push(['resume',elapsed]); },
    through(until){ ctx.until=until; }
  });
  function tick(ms,ready=true,paused=false) {
    ctx.currentTime=ms/1000;
    return clock.frame(ms,ready,paused,ctx);
  }
  return {clock,tick,ctx,events};
}

test('Output timestamps are extrapolated to the presented frame, with latency fallback',()=>{
  const ctx={currentTime:3.75,baseLatency:.01,outputLatency:.1};
  assert.ok(Math.abs(outputSeconds(ctx,800)-3.64)<1e-8);
  ctx.getOutputTimestamp=()=>({contextTime:3.659,performanceTime:780});
  assert.ok(Math.abs(outputSeconds(ctx,800)-3.679)<1e-8);
  assert.equal(outputSeconds(ctx,940),3.75);
  assert.ok(Math.abs(outputSeconds(ctx,1300)-3.64)<1e-8);
});

test('Sound starts after the ticket, GO follows the device, one integer second per cue',()=>{
  for (const rate of [44100,48000]) for (const fps of [15,30,60,144]) {
    const {clock,tick,events}=session(rate);
    clock.reset(true);
    for(let n=0;n<10;n++) assert.equal(tick(n*1000,false).beat,null);
    assert.deepEqual(events,[['stop']]);
    const changes=[];
    for (let i=0;i<6*fps;i++) {
      const ms=10000+i*1000/fps;
      const frame=tick(ms);
      if (frame.changed) changes.push([frame.beat,ms]);
    }
    const [,start,...words]=events;
    assert.equal(start[2],5.4);
    assert.deepEqual(changes.map(c=>c[0]),[3,2,1,0]);
    assert.deepEqual(words.map(w=>w[0]),[3,2,1,0]);
    for (const [i,[beat,t]] of changes.entries()) {
      const [,at,scheduled]=words[i];
      assert.ok(Math.abs(at+beat-start[1]-start[2])<1e-8);
      assert.ok(at>=scheduled,'must be scheduled before rendering');
      const error=t-(at+.085)*1000;
      assert.ok(error>=-.001 && error<=1000/fps+.001);
    }
  }
});

test('Stall across zero, panel and hidden tab discard old cues, including the music deadline',()=>{
  const {clock,tick,ctx,events}=session();
  clock.reset(false);
  for (let t=0;t<=2950;t+=50) tick(t);
  assert.ok(ctx.until<=3.066);
  assert.equal(tick(4550).beat,null);
  assert.equal(tick(4720).beat,3);
  assert.equal(tick(4800,true,true),null);
  assert.equal(tick(9400).beat,null);
  assert.equal(tick(9450,false).beat,null);
  for(let t=9600;t<=13000;t+=20) tick(t);
  assert.equal(events.filter(e=>e[0]===0).length,1);
  assert.equal(events.filter(e=>e[0]==='start').length,4);
  assert.equal(ctx.until,null);
});

test('A measured downbeat is relative to decoded samples, including encoder padding',()=>{
  for (const rate of [44100,48000]) {
    const samples=new Float32Array(21*rate);
    samples.fill(.5,Math.round(20.86*rate));
    const buffer={sampleRate:rate,getChannelData:()=>samples};
    assert.ok(Math.abs(dropSample(buffer)/rate-20.86)<.0005);
    samples.fill(0);
    assert.throws(()=>dropSample(buffer));
  }
});

test('A stall inside the device queue cannot fire another cap or let the music run away',()=>{
  const {clock,tick,ctx,events}=session();
  clock.reset(false);
  for (let t=0;t<=3050;t+=10) tick(t);
  assert.ok(ctx.until>3.065 && ctx.until<3.3);
  assert.equal(tick(5600).beat,0);
  assert.equal(events.filter(e=>e[0]===0).length,1);
  assert.equal(events.at(-1)[0],'resume');
  assert.ok(events.at(-1)[1]<.22);
  assert.equal(ctx.until,null);
});

test('The starting cap is mono, short, with an immediate crack and a decaying tail',()=>{
  const pcm=new Float32Array(13440);
  starterCap({sampleRate:48000,createBuffer(ch,n) {
    assert.equal(ch,1); assert.equal(n,pcm.length);
    return {getChannelData:()=>pcm};
  }});
  const peak=from=>Math.max(...pcm.slice(from).map(Math.abs));
  assert.ok(peak(0)>.8 && peak(12000)<.01 && pcm[0]!==0);
});

test('A local receiver has no stream, respects volume, visibility, power and stale end events',()=>{
  const nodes=[];
  const mock=()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(v){this.value=v;}},
    connect(next){this.next=next;return next;},disconnect(){}});
  const ctx={currentTime:2,createGain:mock,createBufferSource() {
    const node={...mock(),start(t,offset){this.offset=offset;},stop(){this.stopped=true;}};
    nodes.push(node); return node;
  }};
  const radio=new CarRadio(()=>{throw Error('unexpected stream');});
  const car={};
  let ends=0;
  const local=speedPlayer({ctx,dry:mock()},{buffer:{duration:170},drop:20},()=>ends++);
  radio.playLocal(car,local);
  local.start(2,5.4);
  assert.equal(nodes[0].offset,14.6);
  assert.equal(radio.station.name,'Speed');
  assert.equal(nodes[0].next.gain.value,.6);
  for (let i=0;i<12;i++) radio.command(car,'down');
  assert.equal(nodes[0].next.gain.value,0);
  radio.network(true);
  assert.equal(radio.status,'local');
  ctx.currentTime=13;
  radio.visibility(true);
  assert.ok(nodes[0].stopped && !nodes[0].onended);
  ctx.currentTime=90;
  radio.visibility(false);
  assert.equal(nodes[1].offset,25.6);
  radio.command(car,'power');
  assert.equal(radio.status,'off');
  assert.ok(nodes[1].stopped && !nodes[1].onended && !radio.local);
  assert.equal(ends,0);
});
