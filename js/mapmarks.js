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
  prism: '#eb93ff',
  fuel: '#8ac2ff',
  butcher: '#ff9387',
  cemetery: '#dfebd1',
  barber: '#ffd292',
  hospital: '#ff717e',
  police: '#8cafff',
  fire_station: '#ffab62',
  station: '#ffdb70',
  goal: '#cfe0ff',
  airport: '#b9a4ff',
  story: '#ffc860',
};

// One path per symbol on a 32-unit grid. Negative space is cut through to
// the coloured plate, keeping counters visible on either light or dark maps.
const icons = {
  prism: 'M7.5 15.5 15.5 7.5A6.37 6.37 0 0 1 24.5 16.5L16.5 24.5A6.37 6.37 0 0 1 7.5 15.5Z M13.5 13.5 17.5 9.5A3.54 3.54 0 0 1 22.5 14.5L18.5 18.5Z',
  fuel: 'M6 26V23H8V8Q8 6 10 6H18Q20 6 20 8V14Q24 14 24 18V21Q24 22 25 22Q26 22 26 21V15L23 13V10L21 8 23 6 28 11V21C28 25.8 21.5 25.8 21.5 21V18Q21.5 16.5 20 16.5V23H22V26Z M10.5 9V14H17.5V9Z',
  butcher: 'M5 10 19 6 21 9 27 7.5 28 11 21 13 23 21 10 25Q7 21 5 10Z M9 13A1.5 1.5 0 1 0 9 10 1.5 1.5 0 1 0 9 13 M9.5 20 20 17 20.5 19 10.5 22Z',
  cemetery: 'M6 26V23H8V13A8 8 0 0 1 24 13V23H26V26Z M14.5 9V12H11.5V15H14.5V20H17.5V15H20.5V12H17.5V9Z',
  hospital: 'M12.5 5H19.5V12.5H27V19.5H19.5V27H12.5V19.5H5V12.5H12.5Z',
  police: 'M16 5Q21 8 26 8C26 19 24 23 16 28 8 23 6 19 6 8Q11 8 16 5Z M16 9 18 13 22.5 13.5 19 16.5 20 21 16 19 12 21 13 16.5 9.5 13.5 14 13Z',
  fire_station: 'M15 4C24 10 16 13 21 15Q23 13 23 10C34 28 10 33 7 21Q6 16 11 10L11 15Q16 10 15 4Z M16 15C16 19 12 20 13 23A3.5 3.5 0 0 0 20 22Q20 19 16 15Z',
  station: 'M7 10Q7 5 16 5T25 10V19Q25 22 22 22L26 27H22L20 24H12L10 27H6L10 22Q7 22 7 19Z M10 9V15H22V9Z M12 18A1.5 1.5 0 1 0 12 21 1.5 1.5 0 1 0 12 18 M20 18A1.5 1.5 0 1 0 20 21 1.5 1.5 0 1 0 20 18',
  barber: 'M13.5 12 16 14 24 6Q26 8 24 10L18 16 24 22Q26 24 24 26L16 18 13.5 20A4.5 4.5 0 1 1 12 18L14 16 12 14A4.5 4.5 0 1 1 13.5 12Z M9.5 8A2 2 0 1 0 9.5 12 2 2 0 1 0 9.5 8 M9.5 20A2 2 0 1 0 9.5 24 2 2 0 1 0 9.5 20',
  car: 'M5 17 8 10Q9 8 11 8H21Q23 8 24 10L27 17V24H23V22H9V24H5Z M9 15H23L21 11H11Z M8 17V20H12V17Z M20 17V20H24V17Z',
  showroom: 'M5 12 16 5 27 12V24H24V14L16 9 8 14V24H5Z M10 19 12 14H20L22 19V24H19V22H13V24H10Z M13 18H19L18 16H14Z',
  clothing: 'M5 11 12 7Q16 14 20 7L27 11 25 16 22 15V25H10V15L7 16Z',
  club: 'M11 10 24 6V20C24 26 15 26 15 21Q15 17 21 17V12L14 14V22C14 28 5 28 5 23Q5 19 11 19Z',
  airport: 'M14 13V8Q16 2 18 8V13L27 18V21L18 18V22L21 24V26L16 25 11 26V24L14 22V18L5 21V18Z',
};
const paths = new Map();

/** Draw one mark centred on (sx, sy). `s` is its half-size in canvas pixels. */
export function drawMark(g, kind, sx, sy, s) {
  g.fillStyle = MARK_COLOR[kind] ?? '#ffffff';
  g.strokeStyle = DARK;
  g.lineWidth = Math.max(1, s * .23);
  g.beginPath();
  if (Object.hasOwn(icons,kind)) {
    let path = paths.get(kind);
    if (!path) paths.set(kind,path = new Path2D(icons[kind]));
    const radius = s*1.25, scale = radius/16;
    g.arc(sx,sy,radius,0,TAU);
    g.fill(); g.stroke();
    g.save();
    g.translate(sx-16*scale,sy-16*scale);
    g.scale(scale,scale);
    g.fillStyle = DARK;
    g.fill(path,'evenodd');
    g.restore();
    return;
  }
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
  if (kind === 'story') {
    g.moveTo(sx, sy - s * 1.3);
    g.lineTo(sx + s * 1.1, sy);
    g.lineTo(sx, sy + s * 1.3);
    g.lineTo(sx - s * 1.1, sy);
    g.closePath();
  } else {
    g.arc(sx, sy, s, 0, TAU);
  }
  g.fill();
  g.stroke();
  if (kind === 'goal' || kind === 'story') {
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
