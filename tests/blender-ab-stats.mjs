// Samples are taken at the end of real, visible game frames. The first
// timestamp sets a baseline. No clipping of slow frames or reloading the city.
function median(values) {
  const a = [...values].sort((a, b) => a - b);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function measured(rows) {
  const intervals = [];
  for (let i = 1; i < rows.length; i++) {
    const dt = rows[i][0] - rows[i - 1][0];
    if (!(dt > 0)) throw new Error('Invalid game frame interval');
    intervals.push(dt);
  }
  intervals.sort((a, b) => a - b);
  const frames = intervals.length;
  const seconds = (rows.at(-1)[0] - rows[0][0]) / 1000;
  return {
    frames, seconds, fps: frames / seconds,
    // Keep the definition used in js/gamedisplay.js.
    low: frames >= 100 ? 1000 / intervals[Math.ceil(frames * .99) - 1] : null,
    medianMs: median(intervals),
    calls: median(rows.slice(1).map(row => row[1])),
    triangles: median(rows.slice(1).map(row => row[2])),
  };
}

export function summarize(samples) {
  const result = {};
  for (const phase of new Set(samples.map(s => s.phase))) {
    const pairs = samples.filter(s => s.phase === phase);
    const cam = pairs[0].ref.cam;
    for (const { ref } of pairs) {
      if (ref.game !== 'play' || ref.api !== pairs[0].ref.api ||
          ref.actor !== pairs[0].ref.actor ||
          cam.some((x, i) => Math.abs(x - ref.cam[i]) > .001)) {
        throw new Error('Different game views during ' + phase);
      }
    }
    const compare = {};
    for (const enabled of [false, true]) {
      const variant = pairs.filter(s => s.on === enabled);
      if (variant.length * 2 !== pairs.length) throw new Error('Unpaired A/B sample');
      const runs = variant.map(s => measured(s.rows));
      const mid = k => median(runs.map(s => s[k]));
      compare[enabled ? 'after' : 'before'] = {
        runs, fps: mid('fps'), medianMs: mid('medianMs'),
        low: runs.every(v => v.low !== null) ? mid('low') : null,
        calls: mid('calls'), triangles: mid('triangles'),
        modelTris: variant[0].ref.tris,
        range: [Math.min(...runs.map(r => r.fps)), Math.max(...runs.map(r => r.fps))],
      };
    }
    const { before, after } = compare;
    compare.delta = {
      fps: after.fps - before.fps, percent: 100 * (after.fps / before.fps - 1),
      low: before.low && after.low ? 100 * (after.low / before.low - 1) : null,
      calls: after.calls - before.calls, tris: after.modelTris - before.modelTris,
    };
    result[phase] = compare;
  }
  return result;
}
