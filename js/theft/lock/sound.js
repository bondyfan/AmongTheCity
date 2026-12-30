import { audioGraph } from '../../audio.js';

// Short, damped impacts, routed through the existing game volume and mute.
export function makeCues(digital) {
  let lastTick = -1;
  return (name, signal) => {
    const graph = audioGraph();
    if (!graph) return;
    const { ctx, master } = graph;
    const now = ctx.currentTime;
    function impact(hz, amplitude, seconds, delay = 0, end = .68, type = 'triangle') {
      const t = now + delay, osc = ctx.createOscillator(), env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.exponentialRampToValueAtTime(hz * end, t + seconds);
      env.gain.setValueAtTime(.0001, t);
      env.gain.linearRampToValueAtTime(amplitude, t + .001);
      env.gain.exponentialRampToValueAtTime(.0001, t + seconds);
      osc.connect(env);
      env.connect(master);
      osc.start(t);
      osc.stop(t + seconds);
    }
    switch (name) {
      case 'tick':
        if (now - lastTick < .048) return;
        lastTick = now;
        impact(540 + 1470 * signal, .018 + .032 * signal, .028);
        break;
      case 'peak':
        impact(digital ? 1320 : 940, .06, .092, 0, .94, 'sine');
        impact(2210, .033, .045);
        break;
      case 'press':
        impact(320, .085, .064);
        impact(1740, .052, .037);
        break;
      case 'zone':
        impact(1860, .062, .116, 0, .89, 'sine');
        break;
      case 'slip':
        impact(760, .08, .133, 0, .2, 'sawtooth');
        impact(244, .094, .117, .045, .48);
        break;
      case 'open':
      case 'set':
        impact(digital ? 2240 : 2040, .09, .051);
        impact(486, .087, .069, .018);
        if (name === 'open') {
          impact(136, .18, .19, .092);
          impact(1030, .07, .13, .091);
        }
    }
  };
}
