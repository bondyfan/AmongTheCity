import { airCutoff, distanceGain } from './spatialsfx.js';

export const SWEEP_SECONDS = 5;
export const SOUND_RANGE = 27;
export const SPRINKLER_SOUND = 'lawn_sprinkler.wav';

export function startSprinkler({ctx,exterior}, phase, buffer) {
  const src=ctx.createBufferSource(), gain=ctx.createGain(), air=ctx.createBiquadFilter();
  const pan=ctx.createStereoPanner?.();
  src.buffer=buffer;
  src.loop=true;
  gain.gain.value=0;
  air.type='lowpass';
  air.Q.value=-2;
  src.connect(air);
  air.connect(gain);
  if (pan) { gain.connect(pan); pan.connect(exterior); }
  else gain.connect(exterior);
  src.onended=()=>{ src.disconnect(); air.disconnect(); gain.disconnect(); pan?.disconnect(); };
  src.start(ctx.currentTime,phase);
  let lastLevel=-1, lastTone=0, lastPan=-2;
  return {
    move(distance,side,pressure) {
      const t=ctx.currentTime;
      const level=.36*pressure*distanceGain(distance,3,SOUND_RANGE);
      const hz=airCutoff(distance,SOUND_RANGE);
      if (Math.abs(level-lastLevel)>.0005) {
        gain.gain.setTargetAtTime(level,t,.06);
        lastLevel=level;
      }
      if (Math.abs(hz-lastTone)>40) {
        air.frequency.setTargetAtTime(hz,t,.08);
        lastTone=hz;
      }
      if (pan && Math.abs(side-lastPan)>.004) {
        pan.pan.setTargetAtTime(side*.86,t,.045);
        lastPan=side;
      }
    },
    stop() {
      const t=ctx.currentTime;
      gain.gain.setTargetAtTime(0,t,.024);
      src.stop(t+.15);
    }
  };
}
