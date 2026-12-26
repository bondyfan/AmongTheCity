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

export function ease(t, from, to) {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}
