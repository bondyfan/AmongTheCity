// ---- shadowpace.js: how often the shadow map is redrawn ----------------------
// The shadow pass draws the whole neighbourhood a second time, from the light.
// Two waves of work made that neighbourhood 40 percent more triangles and the
// box it is drawn into 60 percent larger, and gave the night a shadow-casting
// moon. Measured in the old town at midnight on the medium preset: the pass was
// 5.9 ms of an 18.8 ms frame, nearly a third, for shadows that are a faint blue
// under a light that does not move in a minute. That is where the night frame
// went over the original's (wave 3 table: +19 percent in the old town, +35
// percent in the wood).
//
// So below the high tier the MOON's shadows are redrawn every other frame.
// Nothing swims: three computes the shadow matrix when it draws the map and
// keeps it with the map, so a frame that skips the pass samples the old map
// through the old matrix, exactly as it was drawn. The only thing that is late
// is a moving caster's shadow, by one frame. In sunlight the medium tier
// holds the full rate until it starts missing its frame budget.

let odd = 0;
let elapsed = 0, frames = 0, recovery = 0;

// Average a short run of frames. A single upload should not switch modes.
// Give the renderer two seconds of headroom before restoring every pass.
export function shadowPressure(dt) {
  if (dt <= 0 || dt > .1) return false;
  elapsed += Math.min(dt, .024);
  if (++frames === 24) {
    if (elapsed > .01735 * frames) recovery = 5;
    else if (recovery > 0) recovery--;
    frames = elapsed = 0;
  }
  return recovery > 0;
}

/**
 * Call once per RENDERED frame.
 * @param settings  the live settings (js/settings.js)
 * @param nightK    0 by day, 1 at deep night (sky.nightK)
 * @returns true when the shadow map should be drawn this frame
 */
export function shadowDue(settings, nightK, overcast = 0, busy = false) {
  odd ^= 1;
  // the high tier (and any custom profile that asked for its 4096 map) pays
  // for every frame
  if ((settings?.shadowRes ?? 2048) >= 4096) return true;
  // The direct component is also very weak under heavy cloud.
  return (nightK <= NIGHT_FROM && overcast < .72 && !busy) || odd === 0;
}

// The moon has taken over from the sun by here (sky.js hands the one light
// over through twilight); below it the light is still the low sun.
const NIGHT_FROM = 0.6;
