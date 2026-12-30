import { audioGraph, warmSounds, cachedSound } from '../../audio.js';
import { engineKind } from '../../enginekinds.js';
import { pitches } from './model.js';

// A short, player-initiated pitch reference on the game's existing bus.
// No engine starts, no driving inputs, no audio context or volume changes.
export function audition(kind) {
  const spec = engineKind(kind)?.eng;
  const sample = 'eng_' + (spec?.diesel ? 'diesel' : spec?.cyl>=6 ? 'six' : 'petrol') + '_low';
  if (spec) warmSounds([sample],true);
  let source;
  function stop() {
    source?.stop();
    source = null;
  }
  return {
    stop,
    play(sound) {
      stop();
      const graph = audioGraph();
      if (!graph) return 'Zvuk hry není dostupný.';
      const { ctx, master } = graph;
      const pitch = pitches[sound];
      if (spec) {
        const buffer = cachedSound(sample);
        if (!buffer) return buffer===null ? 'Zvuková ukázka není dostupná.' : 'Ukázka se ještě nenačetla.';
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = pitch;
      } else {
        source = ctx.createOscillator();
        source.type = 'triangle';
        source.frequency.setValueAtTime(330*pitch,ctx.currentTime);
        source.frequency.linearRampToValueAtTime(680*pitch,ctx.currentTime+.83);
      }
      const gain = ctx.createGain(), t = ctx.currentTime;
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(spec ? .28 : .037,t+.07);
      gain.gain.linearRampToValueAtTime(0,t+1.35);
      source.connect(gain).connect(master);
      source.onended = function () { this.disconnect(); gain.disconnect(); };
      source.start(t);
      source.stop(t+1.36);
      return '';
    },
  };
}
