// Tooth crossings in seconds, shared by the jaw motion and the dry cabin sound.
const teeth=[0,.036,.067,.094,.118,.140,.161,.182,.205,.231,.262];
export const latchTime=teeth.at(-1);
export function jawClosure(t) {
  if(t<=0) return 0;
  if(t>=latchTime) return 1;
  let i=0;
  while(t>teeth[i+1]) i++;
  const f=(t-teeth[i])/(teeth[i+1]-teeth[i]);
  return (i+f*(.65+.35*f))/(teeth.length-1);
}

// A light pawl hitting successive teeth, with a much lower double impact
// as both rubber pads come to rest. One short buffer, no per-frame timers.
export function ratchetSamples(rate) {
  const data=new Float32Array(Math.ceil((latchTime+.105)*rate));
  let seed=341;
  function impact(start,gain,hz,damping) {
    const offset=Math.round(start*rate);
    for(let i=0;i<rate*.065;i++) {
      const t=i/rate, phase=t*hz*2*Math.PI;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const snap=(seed/2147483648-1)*Math.exp(-t*1150);
      const ring=Math.sin(phase)+.48*Math.sin(phase*1.72)+.32*Math.sin(phase*2.52);
      data[offset+i]+=gain*(snap*.65+ring*.52*Math.exp(-t*damping));
    }
  }
  teeth.forEach((start,i)=>{
    const strength=.28+(i%3)*.035;
    impact(start,strength,2580+i*41,420);
    impact(start+.004,strength*.53,1360+i*28,360);
  });
  impact(latchTime,.52,624,148);
  impact(latchTime+.008,.34,946,215);
  impact(latchTime+.012,.21,286,102);
  return data;
}

let buffer;
export function playRatchet(graph) {
  if(!graph) return;
  const {ctx,dry}=graph;
  if(!buffer) {
    const samples=ratchetSamples(48000);
    buffer=ctx.createBuffer(1,samples.length,48000);
    buffer.getChannelData(0).set(samples);
  }
  const src=ctx.createBufferSource();
  src.buffer=buffer;
  src.connect(dry);
  src.start();
  return src;
}
