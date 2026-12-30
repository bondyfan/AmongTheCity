// Seconds on the continuous sound negative. Leave the leading and trailing
// sounds of a cut intact even when the picture changes instantly.
export const shots = [
  { name: 'arrival', start: 0, end: 6.6 },
  { name: 'kitchen', start: 6.6, end: 13.4, lead: 2.45 },
  { name: 'pernerka', start: 13.4, end: 15.85, lead: .5 },
  { name: 'mason', start: 15.85, end: 19.55, lead: 1.15 },
  { name: 'palac', start: 19.55, end: 22.7, lead: 1.2 },
  { name: 'miru', start: 22.7, end: 26.55, lead: 1.75 },
  { name: 'street', start: 26.55, end: 31.05, lead: 2.15 },
  { name: 'terminal', start: 31.05, end: 40.5, lead: 1.75 },
];
export const filmEnd = shots.at(-1).end;
export const handoffStart = filmEnd - .85;
export const fallbackStart = filmEnd - 3.1;
export const reduceMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const byName = Object.fromEntries(shots.map(shot => [shot.name, shot]));

// The accessible cut keeps the original dialogue and camera timing.
const cranes = { ...byName.pernerka, end:14.625 };
const drill = { ...byName.mason, start:16.64, end:18.49 };
export const supper = { ...byName.kitchen, end:byName.kitchen.start + 3 };
export const freeShots = [byName.arrival,cranes,drill,supper,byName.palac,
  byName.miru,byName.street,byName.terminal];
export const features = [
  { name: 'cigarette', after:'palac', duration:3.15, from:'palac', to:'miru' },
  { name: 'pursuit', after:'miru', duration:10.2, from:'miru' },
].map(cut => {
  const at=byName[cut.after].end;
  return { ...cut, feature:true, at, start:at, end:at+cut.duration };
});
for (const shot of features) byName[shot.name] = shot;

// The corner and the family share one actor and one continuous camera.
export const hockey = { after:'mason', at:drill.end, name:'hockey', to:'kitchen', duration:3 };
export const descent = { after:'kitchen', at:supper.end, name:'window', from:'kitchen', duration:2.4 };

export const inserts = [
  { at:0, chapter:0, duration:8.7 },
  { after:'arrival', at:byName.arrival.end, name:'island', to:'pernerka', duration:2.55 },
  hockey,
  descent,
  { after:'kitchen', at:supper.end, chapter:1, duration:6.6 },
  byName.cigarette,
  byName.pursuit,
  { after:'miru', at:byName.miru.end, chapter:2, duration:2.4 },
  { after:'street', at:byName.street.end, name:'station', from:'street', to:'terminal', duration:3.1 },
];

// A healthy movie ends on its own media clock. Bound a wedged decoder
// separately so a broken insert cannot swallow the rest of the film.
export const openingLength = freeShots.reduce((total,s) => total + (s.end - s.start), 0) +
  inserts.reduce((total, cut) => total + cut.duration, 0);
export const openingTimeout = Math.ceil(openingLength + 20);

// A late picture can be the one frame that furnished the apartment.
// Only rewind if the next picture is still late. A missing shot instead
// jumps the picture ahead of the sound and must skip speech immediately.
export function needsSeek(drift, previousDrift) {
  return drift < -.14 || (drift > .14 && previousDrift > .14);
}

export const captions = [
  [2.55, 5.48, 'Stanice Pardubice hlavní nádraží.'],
  [8.18, 9.91, 'Jídlo je na stole!'],
  [10.14, 11.39, 'Jó, babi!'],
  [11.48, 12.72, 'Už jdu!'],
  [27.51, 28.80, 'Nech to bejt!'],
  [28.87, 30.44, 'Vždyť jo.'],
];

// Same three lines, with the pauses cut out of vecere.mp3.
export const freeCaptions = [
  captions[0],
  [supper.start, 7.84, captions[1][2]],
  [7.84, 8.63, captions[2][2]],
  [8.63, supper.end, captions[3][2]],
  ...captions.slice(4),
];

export function ease(t, from, to) {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}
