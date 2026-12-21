// ---- Map marks: the gameplay glyphs both maps draw ----
// Both maps share these shapes and colours. A rim mark points to an offscreen target.

const TAU = Math.PI * 2;
const DARK = 'rgba(14,18,26,0.92)';

export const MARK_COLOR = {
  car: '#8fe3a0',
  showroom: '#54e3d3',
  clothing: '#ff9aca',
  club: '#ff84bc',
  arena: '#ff9149',
  prism: '#f065ff',
  fuel: '#7fb6ff',
  goal: '#cfe0ff',
  airport: '#b9a4ff',
  story: '#ffc860',
};

/** Draw one mark centred on (sx, sy). `s` is its half-size in canvas pixels. */
export function drawMark(g, kind, sx, sy, s) {
  if (kind === 'airport') return drawPlane(g, sx, sy, s * 1.25);
  g.fillStyle = MARK_COLOR[kind] ?? '#ffffff';
  g.strokeStyle = DARK;
  // the pump's drop is the smallest shape here: a full-weight outline eats it
  g.lineWidth = Math.max(1, s * (kind === 'fuel' ? 0.18 : 0.3));
  g.beginPath();
  if (kind === 'arena') {
    g.arc(sx,sy,s*1.35,0,TAU);
    g.fill(); g.stroke();
    g.beginPath();
    g.arc(sx,sy,s*.74,0,TAU);
    g.moveTo(sx-s*.34,sy); g.lineTo(sx+s*.34,sy);
    g.moveTo(sx,sy-s*.34); g.lineTo(sx,sy+s*.34);
    g.stroke();
    return;
  }
  if (kind === 'prism') {
    for (let i=0; i<8; i++) {
      const r=s*(i%2 ? .54 : 1.28), a=i*TAU/8;
      g.lineTo(sx+Math.cos(a)*r, sy+Math.sin(a)*r);
    }
    g.closePath();
  } else if (kind === 'club') {
    g.save();
    g.arc(sx, sy, s * 1.36, 0, TAU);
    g.fill(); g.stroke();
    g.fillStyle = DARK;
    g.font = 'bold ' + s*2.35 + 'px Arial';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('♫', sx, sy);
    g.restore();
    return;
  } else if (kind === 'clothing') {
    for(const [x,y] of [[-.4,-1.2],[0,-.8],[.4,-1.2],[1.45,-.66],[1.15,.06],[.76,-.1],[.76,1.15],[-.76,1.15],[-.76,-.1],[-1.15,.06],[-1.45,-.66]])
      g.lineTo(sx+x*s,sy+y*s);
    g.closePath();
  } else if (kind === 'showroom') {
    g.moveTo(sx - s * 1.3, sy + s * 0.8);
    g.lineTo(sx - s * 1.3, sy);
    g.lineTo(sx - s * 0.65, sy - s);
    g.lineTo(sx + s * 0.65, sy - s);
    g.lineTo(sx + s * 1.3, sy);
    g.lineTo(sx + s * 1.3, sy + s * 0.8);
    g.closePath();
  } else if (kind === 'car') {
    // a little house-shaped pentagon: "this one is home"
    g.moveTo(sx, sy - s * 1.15);
    g.lineTo(sx + s, sy - s * 0.2);
    g.lineTo(sx + s * 0.72, sy + s);
    g.lineTo(sx - s * 0.72, sy + s);
    g.lineTo(sx - s, sy - s * 0.2);
    g.closePath();
  } else if (kind === 'story') {
    g.moveTo(sx, sy - s * 1.3);
    g.lineTo(sx + s * 1.1, sy);
    g.lineTo(sx, sy + s * 1.3);
    g.lineTo(sx - s * 1.1, sy);
    g.closePath();
  } else if (kind === 'fuel') {
    g.moveTo(sx, sy - s * 1.1);
    g.quadraticCurveTo(sx + s * 1.1, sy + s * 0.2, sx, sy + s * 0.95);
    g.quadraticCurveTo(sx - s * 1.1, sy + s * 0.2, sx, sy - s * 1.1);
  } else {
    g.arc(sx, sy, s, 0, TAU);
  }
  g.fill();
  g.stroke();
  if (kind === 'showroom') {
    g.fillStyle = DARK;
    g.fillRect(sx - s * 0.8, sy, s * 0.5, s * 0.4);
    g.fillRect(sx + s * 0.3, sy, s * 0.5, s * 0.4);
  }
  if (kind === 'goal' || kind === 'story' || kind === 'prism') {
    g.beginPath();
    g.arc(sx, sy, s * 0.34, 0, TAU);
    g.fillStyle = DARK;
    g.fill();
  }
}

/** A chevron on the rim of a circle of radius R around (0,0) in the CURRENT
 *  transform, pointing along (dx, dz). The minimap's own waypoint trick. */
export function drawRimMark(g, kind, dx, dz, R, a) {
  const len = Math.hypot(dx, dz) || 1, rr = R - a * 0.95;
  g.save();
  g.translate(dx / len * rr, dz / len * rr);
  g.rotate(Math.atan2(dz, dx));
  const s = a * 0.72;
  g.beginPath();
  g.moveTo(s, 0);
  g.lineTo(-s * 0.55, s * 0.72);
  g.lineTo(-s * 0.18, 0);
  g.lineTo(-s * 0.55, -s * 0.72);
  g.closePath();
  g.fillStyle = MARK_COLOR[kind] ?? '#ffffff';
  g.strokeStyle = DARK;
  g.lineWidth = 1.2;
  g.fill();
  g.stroke();
  g.restore();
}

// An airport: a lavender disc with a dark aircraft on it, nose up (north).
function drawPlane(g, sx, sy, s) {
  g.beginPath();
  g.arc(sx, sy, s, 0, TAU);
  g.fillStyle = MARK_COLOR.airport;
  g.strokeStyle = DARK;
  g.lineWidth = Math.max(1, s * 0.16);
  g.fill();
  g.stroke();
  const u = s * 0.78;
  g.beginPath();
  // fuselage, wings swept back, tailplane
  g.moveTo(sx, sy - u);
  g.lineTo(sx + u * 0.12, sy - u * 0.62);
  g.lineTo(sx + u * 0.12, sy - u * 0.18);
  g.lineTo(sx + u * 0.86, sy + u * 0.22);
  g.lineTo(sx + u * 0.86, sy + u * 0.4);
  g.lineTo(sx + u * 0.12, sy + u * 0.2);
  g.lineTo(sx + u * 0.1, sy + u * 0.62);
  g.lineTo(sx + u * 0.36, sy + u * 0.82);
  g.lineTo(sx + u * 0.36, sy + u * 0.94);
  g.lineTo(sx, sy + u * 0.84);
  g.lineTo(sx - u * 0.36, sy + u * 0.94);
  g.lineTo(sx - u * 0.36, sy + u * 0.82);
  g.lineTo(sx - u * 0.1, sy + u * 0.62);
  g.lineTo(sx - u * 0.12, sy + u * 0.2);
  g.lineTo(sx - u * 0.86, sy + u * 0.4);
  g.lineTo(sx - u * 0.86, sy + u * 0.22);
  g.lineTo(sx - u * 0.12, sy - u * 0.18);
  g.lineTo(sx - u * 0.12, sy - u * 0.62);
  g.closePath();
  g.fillStyle = DARK;
  g.fill();
}
