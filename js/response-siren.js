import { audioGraph, gainAt, panAt } from './audio.js';

// A two-tone warning on the game's exterior bus. The envelope also goes
// silent when the game stops ticking while a tab or menu is paused.
export function warning(low=435,high=580,period=.43,range=290) {
  let voice=null;
  function stop() {
    if (!voice) return;
    const {osc,pan,gain}=voice;
    const now=osc.context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0,now,.014);
    osc.onended=()=>{ osc.disconnect(); pan.disconnect(); gain.disconnect(); };
    osc.stop(now+.08);
    voice=null;
  }
  function update(p,t) {
    const bus=audioGraph(),volume=bus && p && gainAt(.15,p.x,p.z,range);
    if (!volume) return stop();
    const {ctx,exterior}=bus,now=ctx.currentTime;
    if (!voice) {
      const osc=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
      osc.type='triangle';
      gain.gain.value=0;
      osc.connect(gain).connect(pan).connect(exterior);
      osc.start();
      voice={osc,gain,pan};
    }
    const {osc,gain,pan}=voice;
    osc.frequency.setTargetAtTime(t%(period*2)<period ? low : high,now,.018);
    pan.pan.setTargetAtTime(panAt(p.x,p.z),now,.04);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(volume,now,.045);
    gain.gain.setTargetAtTime(0,now+.21,.06);
  }
  return {update,stop};
}
