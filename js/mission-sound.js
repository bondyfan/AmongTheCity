import { audioGraph, cachedSound, warmSounds } from './audio.js';

const cues = ['mission-slow','mission-failed','mission-resume'];
export const warmFailure = () => warmSounds(cues,true);

// The street is slowing down, the audio clock is not. Drop a cold cue if
// decoding finishes after its beat. Never queue a sound in a suspended tab.
export function failureScore() {
  warmFailure();
  const active = new Set();
  let age = 0, pending = [[0,0,.68],[1,.32,.72]];
  function tick(dt) {
    age += dt;
    pending = pending.filter(([index,at,level]) => {
      if (age < at) return true;
      if (age > at + .22) return false;
      const buffer = cachedSound(cues[index]), graph = audioGraph();
      if (!buffer || !graph || document.hidden) return buffer !== null;
      const {ctx,dry} = graph;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      const shot = {source,gain,ctx};
      source.buffer = buffer;
      source.loop = false;
      gain.gain.value = level;
      source.connect(gain);
      gain.connect(dry);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        active.delete(shot);
      };
      active.add(shot);
      source.start();
      return false;
    });
  }
  function stop() {
    pending = [];
    for (const {source,gain,ctx} of active) {
      gain.gain.setTargetAtTime(0,ctx.currentTime,.028);
      source.stop(ctx.currentTime+.14);
    }
    active.clear();
  }
  tick(0);
  return {
    tick, stop,
    resume() {
      stop();
      pending = [[2,age,.78]];
      tick(0);
    },
  };
}
