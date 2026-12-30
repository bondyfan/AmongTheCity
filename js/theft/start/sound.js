import { audioGraph } from '../../audio.js';

// Small mechanical transients on the cabin bus. Nothing is scheduled beyond
// the current click and the bus owns the game's mute and volume.
export function instrumentSound() {
  const active = new Set();
  function play(name) {
    const graph = audioGraph();
    if (!graph) return;
    const { ctx, dry } = graph;
    function transient(start, end, ms, peak, type = 'triangle') {
      const now = ctx.currentTime, until = now + ms / 1000;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(start, now);
      osc.frequency.exponentialRampToValueAtTime(end, until);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(peak, now + .002);
      gain.gain.exponentialRampToValueAtTime(.0001, until);
      osc.connect(gain).connect(dry);
      function dispose() {
        active.delete(dispose);
        osc.onended = null;
        osc.disconnect();
        gain.disconnect();
      }
      active.add(dispose);
      osc.onended = dispose;
      osc.start(now);
      osc.stop(until + .002);
    }
    switch (name) {
      case 'tick': transient(1010,570,21,.038); break;
      case 'zone': transient(1220,860,75,.05,'sine'); break;
      case 'press': transient(340,86,74,.11); break;
      case 'tile': transient(1320,480,34,.053); transient(430,165,66,.077); break;
      case 'error': transient(172,47,215,.12,'sawtooth'); break;
      case 'hit': transient(670,1190,95,.073,'sine'); transient(285,115,72,.084); break;
      case 'success': transient(490,1760,222,.086,'sine'); transient(217,51,290,.14); break;
    }
  }
  return { play, stop() { for (const dispose of active) dispose(); } };
}
