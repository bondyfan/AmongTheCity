// Vite serves this ignored file from the checkout. It is intentionally
// outside public/ and not imported into the production bundle.
const TRACK='/local-assets/dubina/speed.mp3';
const SIZE=5473672;
const DIGEST='95380fbd2b0e3c53b959ac87dc1708efb36988e868a321af27c07041ad6a3f54';
async function loadSpeed(signal) {
  const res=await fetch(TRACK,{signal,mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store'});
  // A local SPA server can answer a missing asset with its HTML shell and 200.
  if (!res.ok || /^text\/html\b/i.test(res.headers.get('content-type'))) return null;
  const bytes=await res.arrayBuffer();
  if (bytes.byteLength!==SIZE) return null;
  if (globalThis.crypto?.subtle) {
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    if (hex!==DIGEST) return null;
  }
  return bytes;
}

// Only the race picker preloads the recording. Keep one promise for the
// selected run and all its retries. A stalled fetch or decoder cannot hold GO.
export function preloadSpeed() {
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  const timer=setTimeout(cancel,8000);
  const bytes=loadSpeed(controller.signal).catch(()=>null).finally(()=>clearTimeout(timer));
  async function decode(ctx) {
    if (!ctx) { cancel(); return null; }
    let timeout;
    const fallback=new Promise(resolve=>{
      timeout=setTimeout(()=>{ cancel(); resolve(null); },8000);
    });
    const decoded=bytes.then(data=>data && decodeSpeed(ctx,data));
    try { return await Promise.race([decoded,fallback]); }
    catch { return null; }
    finally { clearTimeout(timeout); }
  }
  return {bytes,decode,cancel};
}

// Stereo downmix, first 1 ms window above -8.24 dBFS after the swell.
// The sustained downbeat is sample 1,001,171 at 48 kHz. Find it again in
// the browser's PCM to account for MP3 padding and output resampling.
export function dropSample(buffer) {
  const hz=buffer.sampleRate;
  const left=buffer.getChannelData(0), right=buffer.getChannelData(1);
  const width=Math.round(hz/1000);
  const start=Math.round(20.76*hz);
  const power=i=>((left[i]+right[i])*.5)**2;
  let sum=0;
  for (let i=start;i<21*hz;i++) {
    sum+=power(i);
    if (i>=start+width) sum-=power(i-width);
    if (sum>=width*.15) return i-width+1;
  }
  throw Error('Chybí nástup skladby.');
}

export async function decodeSpeed(ctx,bytes) {
  const buffer=await ctx.decodeAudioData(bytes);
  return {buffer,drop:dropSample(buffer)/buffer.sampleRate};
}

// The receiver owns volume, station changes and the lifetime of this source.
// Its gain envelope is independent of the dry bus and of the start cues.
export function speedPlayer({ctx,dry},{buffer,drop},ended) {
  let node,volume,guard,origin,resumeAt,level=0;
  function stop() {
    resumeAt=null;
    if (!node) return;
    node.onended=null;
    node.stop();
    node.disconnect();
    volume.disconnect();
    guard.disconnect();
    node=null;
  }
  function play(when,offset,go) {
    stop();
    origin=when-offset;
    node=ctx.createBufferSource();
    node.buffer=buffer;
    node.onended=()=>{ stop(); ended(); };
    volume=ctx.createGain();
    volume.gain.value=level;
    guard=ctx.createGain();
    const mix=ctx.createGain();
    mix.gain.setValueAtTime(0,when);
    mix.gain.linearRampToValueAtTime(go ? .40 : .68,when+(go ? .16 : .04));
    if (go) {
      // Leave space for the PA, then open up into the drop.
      mix.gain.setValueAtTime(.40,go-.32);
      mix.gain.linearRampToValueAtTime(.68,go);
    }
    node.connect(volume).connect(mix).connect(guard).connect(dry);
    node.start(when,offset);
  }
  return {
    name:'Speed',
    start(when,lead) { play(when,drop-lead,when+lead); },
    resume(elapsed) { play(ctx.currentTime,drop+elapsed); },
    level(value) {
      level=value;
      if (node) volume.gain.setTargetAtTime(value,ctx.currentTime,.015);
    },
    // Never leave an unattended drop playing through a frozen countdown.
    // Renew only from a live game frame. Release the gate at GO.
    through(until) {
      if (!node) return;
      const gain=guard.gain, t=ctx.currentTime;
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(1,t);
      if (until!==null) {
        gain.setValueAtTime(1,Math.max(t,until-.008));
        gain.linearRampToValueAtTime(0,until);
      }
    },
    visibility(hidden) {
      if (hidden && node) {
        const offset=ctx.currentTime-origin;
        stop();
        if (offset>=drop && offset<buffer.duration) resumeAt=offset;
      } else if (!hidden && resumeAt!=null) play(ctx.currentTime,resumeAt);
    },
    stop,
  };
}
