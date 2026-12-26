// Shared by the game and the race Worker. Coordinates in the Czech game frame.
export const START = { x: 7.5, z: -125.5, heading: -Math.PI / 2 - 0.016 };
export const FINISH = { x: 3455.1, z: -1403.2, radius: 8 };
export const LIMIT = 600000;
export const INTERVAL = 200;
export const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const validId = value => typeof value === 'string' && ID.test(value);
export const validName = name => typeof name === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,13}$/u.test(name) && name === name.trim();
export const distance = (x,z) => Math.hypot(x - FINISH.x, z - FINISH.z);
export function formatTime(ms) {
  const pad = n => String(n).padStart(2, '0');
  return Math.floor(ms/60000) + ':' + pad(Math.floor(ms/1000)%60) + ',' + pad(Math.floor(ms/10)%100);
}

// Sample [elapsed ms, x dm, z dm, height dm, yaw milliradians]. Untrusted on both ends.
export function validTrace(rows) {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > LIMIT / INTERVAL + 2) return false;
  let previous, travelled = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isSafeInteger)) return false;
    const [t,x,z,y,h] = row;
    if (t < 0 || t > LIMIT || Math.abs(x) > 120000 || Math.abs(z) > 120000 ||
        y < 0 || y > 8000 || Math.abs(h) > 3142) return false;
    if (previous) {
      const dt = t - previous[0];
      const step = Math.hypot(x-previous[1],z-previous[2])/10;
      if (dt <= 0 || dt > 5000 || (i < rows.length - 1 && dt < INTERVAL) ||
          step > 3 + dt * .074 || Math.abs(y-previous[3]) > 50 + dt * .4) return false;
      travelled += step;
      if (travelled > t * .067 + 5) return false;
    } else if (t !== 0 || Math.hypot(x/10-START.x,z/10-START.z) > 1) return false;
    if ((distance(x/10,z/10) <= FINISH.radius) !== (i === rows.length - 1)) return false;
    previous = row;
  }
  return previous[0] >= 60000;
}
