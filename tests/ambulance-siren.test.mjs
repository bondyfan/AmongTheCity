import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const { ambulanceBuffer, ambulanceWarning } = await import('../js/ambulance-siren.js');
const { setListener } = await import('../js/audio.js');

function graph() {
  const nodes = [], exterior = {};
  function node(kind, param) {
    const n = {
      kind, targets:[],
      [param]:{
        cancelScheduledValues() {},
        setTargetAtTime(v,t) { this.value=v; if (v>0) this.positive=v; this.at=t; },
      },
      connect(target) { this.targets.push(target); return target; },
      disconnect() { this.closed=true; },
      start(t) { this.began=t; },
      stop(t) { this.end=t; },
    };
    nodes.push(n);
    return n;
  }
  const ctx = {
    currentTime:0,
    createBuffer(channels,size,rate) {
      const data = new Float32Array(size);
      return {duration:size/rate,rate,getChannelData:()=>data};
    },
    createBufferSource:()=>node('source','playbackRate'),
    createGain:()=>node('gain','gain'),
    createBiquadFilter:()=>Object.assign(node('filter','frequency'),{Q:{}}),
    createStereoPanner:()=>node('pan','pan'),
    createDelay:()=>node('delay','delayTime'),
  };
  return {ctx,exterior,nodes};
}

test('both horn tones and their upper partials ring across the short repeating buffer',()=>{
  const {ctx} = graph();
  const buf = ambulanceBuffer(ctx), data = buf.getChannelData(0);
  assert.equal(ambulanceBuffer(ctx),buf);
  assert.ok(data.every(v=>Number.isFinite(v) && Math.abs(v)<=1));
  assert.ok(Math.abs(data.at(-1)-data[0])<.15);
  function partial(t,hz) {
    let a=0, b=0;
    for (let i=t*buf.rate;i<(t+.2)*buf.rate;i++) {
      const phase = i*2*Math.PI*hz/buf.rate;
      a += data[i]*Math.cos(phase);
      b += data[i]*Math.sin(phase);
    }
    return 2*Math.hypot(a,b)/(.2*buf.rate);
  }
  for (const [t,f,other] of [[.1,465,620],[.5,620,465]]) {
    assert.ok(partial(t,f)>.36 && partial(t,other)<.01 && partial(t,1860)>.14);
  }
});

test('the approaching and receding van moves across the listener, with a filtered reflection and fade',()=>{
  const bus = graph(), {ctx,nodes,exterior} = bus;
  const siren = ambulanceWarning(620,()=>bus);
  setListener(0,0,0,-1);
  const van = {x:-360,z:0,car:{}};
  function hear(x) {
    ctx.currentTime+=.05;
    van.x=x;
    siren.update(van,Math.abs(x),.05);
  }
  hear(-700);
  assert.equal(nodes.length,0);
  hear(-360);
  const [source,level,air,pan,delay,echo] = nodes;
  const far=level.gain.positive, cutoff=air.frequency.value, reflection=echo.gain.value;
  assert.ok(far>.004 && far<.02 && pan.pan.value<0 && source.loop);
  assert.equal(air.type,'lowpass');
  assert.ok(delay.delayTime.value>0 && echo.targets.includes(exterior) && pan.targets.includes(exterior));
  hear(-359);
  assert.ok(source.playbackRate.value>1.04);
  hear(12);
  assert.equal(source.playbackRate.value,1);
  assert.ok(level.gain.positive>far*10 && air.frequency.value>cutoff && echo.gain.value<reflection);
  assert.ok(pan.pan.value>0);
  hear(13);
  assert.ok(source.playbackRate.value<.96);
  assert.equal(nodes.length,6);
  assert.ok(level.gain.value===0 && level.gain.at>ctx.currentTime && source.end>level.gain.at);
  siren.update(null);
  assert.ok(source.end<ctx.currentTime+.1);
  source.onended();
  assert.ok(nodes.every(n=>n.closed));
});
