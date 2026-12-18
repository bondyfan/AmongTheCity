import { decal } from './parts.js';

function dial(c, x, y, r, i) {
  c.save();
  c.translate(x, y);
  const circle = (r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
  };
  circle(r, '#0c1012');
  circle(r * 0.93, '#92958d');
  circle(r * 0.89, '#162025');
  if (i === 1) {
    c.save();
    c.beginPath();
    c.arc(0, 0, 0.68 * r, 0, 7);
    c.clip();
    c.fillStyle = '#4b8db9';
    c.fillRect(-r, -r, r * 2, r);
    c.fillStyle = '#9c6945';
    c.fillRect(-r, 0, r * 2, r);
    c.fillStyle = 'white';
    c.fillRect(-r, 0, r * 2, 3);
    c.restore();
  }
  c.fillStyle = '#eee';
  c.font = 'bold ' + Math.floor(r * 0.16) + 'px Arial';
  c.textAlign = 'center';
  for (let t = 0; t < 40; t++) {
    c.fillRect(-1.5, -r * 0.86, 3, t % 4 === 0 ? r * 0.15 : r * 0.06);
    if (t % 4 === 0 && i !== 1) c.fillText(t / 4, 0, -r * 0.51);
    c.rotate(Math.PI / 20);
  }
  if (i !== 1) {
    c.fillText(['KNOTS', '', 'ALT', 'RPM', 'VSI', 'MAP', 'FUEL', 'OIL', 'AMP'][i], 0, r * 0.3);
    if (i === 0 || i === 3) {
      c.restore();
      return;
    }
    c.rotate(i * 2.7 + 0.9);
    c.fillStyle = i === 3 ? '#ffc039' : 'white';
    c.fillRect(-2, -r * 0.73, 4, r * 0.9);
    circle(0.085 * r, '#9b9d92');
  }
  c.restore();
}

export function instruments(jet) {
  if (!jet)
    return decal(
      0.37,
      0.49,
      c => {
        c.fillStyle = '#363e40';
        c.fillRect(0, 0, 768, 1024);
        c.fillStyle = '#d5dad6';
        c.font = 'bold 33px Arial';
        c.fillText('R22    BETA II', 225, 51);
        for (let i = 0; i < 9; i++)
          dial(c, 142 + (i % 3) * 242, 200 + Math.floor(i / 3) * 235, i < 6 ? 116 : 89, i);
        c.fillStyle = '#14191b';
        c.fillRect(120, 788, 528, 108);
        c.fillStyle = '#f7b157';
        c.font = '48px monospace';
        c.fillText('118.80   121.50', 154, 858);
        for (let i = 0; i < 10; i++) {
          c.fillStyle = i === 9 ? '#ff4924' : '#adafa9';
          c.fillRect(55 + i * 70, 942, 29, 44);
        }
      },
      true
    );
  return decal(
    0.84,
    0.34,
    c => {
      c.fillStyle = '#252a2e';
      c.fillRect(0, 0, 768, 320);
      for (let i = 0; i < 3; i++) {
        c.save();
        c.translate(130 + 254 * i, 150);
        c.fillStyle = '#070d0e';
        c.fillRect(-122, -136, 244, 275);
        c.fillStyle = ['#12232b', '#203932', '#0e201f'][i];
        c.fillRect(-99, -109, 198, 219);
        for (let j = -3; j <= 3; j++)
          for (let k of [-1, 1]) {
            c.fillStyle = '#535858';
            c.fillRect(k * 110 - 5, j * 30 - 7, 10, 14);
            c.fillRect(j * 27 - 8, k * 122 - 6, 16, 12);
          }
        c.strokeStyle = '#58c4a0';
        c.fillStyle = '#94edb1';
        c.font = '12px monospace';
        c.fillText(['   FLIGHT     IAS', 'NAV     LKPD', ' SYS      ENG'][i], -90, -89);
        for (let j = 1; j <= 4; j++) {
          c.beginPath();
          if (i === 0) c.rect(-j * 14, -52 + j * 22, j * 28, 1);
          if (i === 1) c.arc(0, 70, j * 39, Math.PI * 1.3, 1.7 * Math.PI);
          if (i === 2) c.rect(-78, -86 + j * 37, 35 + j * 24, 8);
          c.stroke();
        }
        c.strokeStyle = '#ffce62';
        c.beginPath();
        c.moveTo(-44, 49);
        c.lineTo(0, -6);
        c.lineTo(53, 15);
        c.stroke();
        c.restore();
      }
    },
    true
  );
}

// One active pilot, so the flight symbology can move between aircraft
// without keeping a dynamic canvas on every copy parked in another city.
let display,
  painted = 0;
export function showFlightData(parent, jet) {
  if (typeof document === 'undefined') return;
  display ??= decal(0.25, 0.189, () => {}, true, 320);
  if (!display.material) return;
  if (display.parent !== parent) {
    parent.add(display);
    display.position.set(0, 0.957, -4.158);
    display.rotation.x = -0.25;
    display.material.side = 0;
    display.material.map.generateMipmaps = false;
  }
  display.visible = true;
  const now = performance.now();
  if (now - painted < 65) return;
  painted = now;
  const map = display.material.map,
    c = map.image.getContext('2d');
  c.clearRect(0, 0, 320, 242);
  c.fillStyle = c.strokeStyle = '#7dff9d';
  c.font = 'bold 22px monospace';
  c.textAlign = 'center';
  c.lineWidth = 3;
  c.fillText(Math.round(jet.kmh) + '', 46, 84);
  c.fillText(Math.round(jet.y) + '', 269, 84);
  c.fillText(Math.floor((360 - (jet.heading * 180) / Math.PI) % 360) + '°', 160, 29);
  c.fillRect(131, 119, 24, 3);
  c.fillRect(165, 119, 24, 3);
  c.save();
  c.translate(160, 120);
  c.rotate(jet.roll);
  c.translate(0, jet.pitch * 169);
  for (let i = -3; i <= 3; i++) c.fillRect(-41, i * 29, i === 0 ? 82 : 40, 2);
  c.restore();
  if (jet.reheat) c.fillText('AB', 48, 198);
  if (jet._gear.visible) c.fillText('GEAR', 261, 198);
  map.needsUpdate = true;
}
export function hideFlightData(parent) {
  if (display?.parent === parent) display.visible = false;
}
