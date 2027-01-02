import { freeShots, inserts } from './cut.js';

// The 1.225 s crane shot rounds up to 74 pictures in the 60 Hz master.
// Round each source independently, exactly as in the offline camera.
export const fps = 60;
export const reelCuts = [];
let frame = 0;
function add(shot) {
  const millis = Math.round(1000 * (shot.duration ?? (shot.end - shot.start)));
  const count = Math.round(fps * millis / 1000);
  reelCuts.push({ shot, name:shot.name ?? 'montage-' + shot.chapter, first:frame, count });
  frame += count;
}
add(inserts[0]);
for (const shot of freeShots) {
  if (shot.name === 'street') break;
  add(shot);
  for (const cut of inserts) if (cut.after === shot.name) add(cut);
}
export const reelLength = frame / fps;
export function picture(time) {
  const i = Math.max(0, Math.min(frame-1, Math.round(time * fps)));
  const cut = reelCuts.find(c => i < c.first + c.count);
  return { ...cut, local:(i - cut.first) / fps };
}
