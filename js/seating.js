// ---- seating.js: where a BODY goes on a car seat ---------------------------
//
// Door animations still use the boarding anchor at 0.35 of the width.
// The interior, the rider and the driver's eyes share a second position
// far enough inboard to clear the glass at shoulder height.
//
// Pure numbers, no three: the net layer imports this headless.

import { PLAYER_SCALE } from './config.js';

// The seat anchor is the cushion top; a seated figure's origin (its feet when
// standing) hangs this far below it, which rests the underside of the thigh on
// the cushion: hip joint 0.915 m up the reference body, thigh 0.094 thick.
export const SIT_DROP = 0.82 * PLAYER_SCALE;

// half a seated adult across the shoulders, arms included
const HALF_BODY = 0.27 * PLAYER_SCALE;

/**
 * The body's sideways seat position for a CAR seat anchor at local x = ax.
 * The car's width is read back out of the anchor itself (ax is 0.35 of it),
 * so a ghost car that is only a kind name works too. The greenhouse at
 * shoulder height is about 0.80 of the half width (the tumblehome), and the
 * body has to fit inside that with its own half width to spare.
 */
export function seatX(ax) {
  const m = Math.abs(ax);
  if (!(m > 0)) return 0;
  // Centre hips, steering column and eyes on the cushion, leaving room
  // for the armrest between the outside shoulder and the door card.
  const width = m / .35;
  const lim = Math.max(.2, Math.min(width * .212, width * .4 - HALF_BODY));
  return ax < 0 ? -Math.min(m, lim) : Math.min(m, lim);
}
