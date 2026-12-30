// The two low bits are the left and right lights in the pane's own axes.
// Either row can stop the body if its height band spans the transom.
function solidSides(p, lo, hi) {
  const mask = p.openMask || 0;
  const sash = p.casement;
  const split = p.y + .36 * p.hy;
  let lower = mask & 3;
  if (sash && hi <= p.y + sash.middle + sash.height / 2) lower |= sash.bit;
  let solid = 0;
  if (p.plain || lo < split) solid |= 3 & ~lower;
  if (!p.plain && hi > split) solid |= 3 & ~(mask >> 2);
  return solid;
}

// Circle against a yawed box, shared by the building grid and shop glazing.
// A partially broken window can leave just one half of the box in this band.
export function pushWalkBox(pos, r, p, lo, hi) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  const dx = pos.x - p.x, dz = pos.z - p.z;
  let lx = c * dx - s * dz, hx = p.hx;
  const lz = s * dx + c * dz;
  if (Math.abs(lz) >= p.hz + r || Math.abs(lx) >= hx + r) return false;
  if (p.openMask || p.casement) {
    const sides = solidSides(p, lo, hi);
    if (!sides) return false;
    if (sides !== 3) {
      hx *= .5;
      lx += sides === 1 ? hx : -hx;
    }
  }
  const ox = lx - Math.max(-hx, Math.min(hx, lx));
  const oz = lz - Math.max(-p.hz, Math.min(p.hz, lz));
  let x, z;
  if (ox === 0 && oz === 0) {
    const ex = hx - Math.abs(lx), ez = p.hz - Math.abs(lz);
    if (ex < ez) { x = (Math.sign(lx) || 1) * (ex + r); z = 0; }
    else { x = 0; z = (Math.sign(lz) || 1) * (ez + r); }
  } else {
    const d = Math.hypot(ox, oz);
    if (d >= r) return false;
    x = ox / d * (r - d);
    z = oz / d * (r - d);
  }
  pos.x += c * x + s * z;
  pos.z += -s * x + c * z;
  return true;
}
