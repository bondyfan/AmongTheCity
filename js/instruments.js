// A single small atlas for the active cabin. The instrument panel occupies
// the left half, the in-dash map the right. No extra scene or camera pass.
import * as THREE from 'three';

const TAU = 2 * Math.PI;
const themes = {
  octavia: ['OCTAVIA', '#60f2bc'], octaviaCombi: ['OCTAVIA   COMBI', '#60f2bc'],
  fabia: ['FABIA', '#bfff73'], bmw: ['BMW    3', '#ff7047'],
  mercedes: ['E-KLASSE', '#72caff'], tesla: ['MODEL  3', '#58baff'], roadster: ['ROADSTER', '#f65044'],
};

export function panelGeometry(panels) {
  const pos = [], uv = [], ix = [];
  for (const { x, y, z, w, h, tilt, centre } of panels) {
    const off = pos.length / 3;
    for (const v of [-1, 1]) for (const u of [-1, 1]) {
      pos.push(x + u * w / 2, y + v * h * Math.cos(tilt) / 2, z - v * h * Math.sin(tilt) / 2);
      uv.push((centre ? .75 : .25) + u * .248, .5 + v * .495);
    }
    ix.push(off, off+1, off+3, off, off+3, off+2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(ix);
  return geo;
}

function dial(g, x, fraction, colour, max) {
  const start = .375 * TAU, span = .75 * TAU, f = Math.max(0, Math.min(1, fraction));
  const arc = (r, t, width, c) => {
    g.beginPath(); g.strokeStyle = c; g.lineWidth = width;
    g.arc(x, 109, r, start, start + span * t); g.stroke();
  };
  arc(76, 1, 4, '#466477');
  arc(75, f, 7, colour);
  for (let j = 0; j <= 32; j++) {
    const a = start + span * j / 32, c = Math.cos(a), s = Math.sin(a);
    const long = !(j % 4), r = long ? 56 : 63;
    g.beginPath(); g.moveTo(x + c*r, 109 + s*r); g.lineTo(x + c*69, 109 + s*69);
    g.strokeStyle = long ? '#e5f4ff' : '#89a2b8'; g.lineWidth = long ? 3 : 1.6; g.stroke();
    if (long) g.fillText(String(j * max / 32), x + c*44, 109 + s*44);
  }
  const angle = start + span*f;
  g.beginPath(); g.moveTo(x, 109); g.lineTo(x + Math.cos(angle)*68, 109 + Math.sin(angle)*68);
  g.lineWidth = 4; g.strokeStyle = '#ff554c'; g.stroke();
  g.beginPath(); g.arc(x, 109, 6, 0, TAU); g.fill();
}

export function makeInstruments(geometry, car) {
  const cv = document.createElement('canvas'), chart = document.createElement('canvas');
  cv.width = 1024; cv.height = 224;
  const g = cv.getContext('2d');
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, mat);
  const [name, accent] = themes[car.kind] ?? ['TRIP', '#ffad46'];
  const ev = car.kind === 'tesla' || car.kind === 'roadster';
  const label = (str, x, y, size, colour, weight = 600, width = 480) => {
    g.font = weight + ' ' + size + 'px system-ui, sans-serif';
    g.fillStyle = colour; g.fillText(str, x, y, width);
  };
  let elapsed = 1, mapTime = 1, hasMap = false, previous = -1;
  function update(dt, drive, radar, street, hour, night = 0, radio = null) {
    elapsed += dt; mapTime += dt;
    const speed = Math.round((car.vGround ?? Math.abs(car.speed || 0)) * 3.6);
    if (elapsed < 1 / 15 && speed === previous) return;
    previous = speed;
    elapsed %= 1 / 15;
    if (radar && mapTime >= .2) {
      hasMap = !!radar.snapshot(chart);
      mapTime %= .2;
    }
    const gear = car.speed < -.1 ? 'R' : speed ? 'D' + (drive?.gear != null ? drive.gear + 1 : '') : 'P';
    const minutes = Math.floor((hour ?? 0) * 1440) % 1440;
    const time = String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#070c12'; g.fillRect(0, 0, cv.width, cv.height);
    if (!ev) {
      g.font = '600 13px system-ui'; g.fillStyle = '#c9e3ff';
      dial(g, 94, speed / 240, accent, 240);
      // The needle wakes up before the first combustion cycle.
      const rpm = car.ignition === 'off' ? 0 : car.ignition === 'cranking' ? 225 : drive?.rpm;
      if (rpm != null) {
        dial(g, 418, rpm / 8000, accent, 8);
        label('× 1000', 418, 169, 16, '#ddeeff');
      } else {
        const heading = (Math.round(-(car.heading || 0) * 180 / Math.PI) % 360 + 360) % 360;
        label(heading + '°', 418, 115, 36, accent);
        label('KURZ', 418, 157, 16, '#ddeeff');
      }
      label('km/h', 94, 169, 16, '#ddeeff');
      label(gear, 256, 39, 28, accent);
      label(speed, 256, 111, 82, '#ffffff', 600);
      label('km/h', 256, 170, 20, '#a6bace');
      label(name, 256, 204, 16, accent);
    }
    g.fillStyle = '#101b26'; g.fillRect(514, 0, 508, 224);
    if (hasMap) {
      // Take the centre rectangle, leaving the circular HUD rim on the HUD.
      const w = chart.width;
      g.drawImage(chart, w*.12, w*.22, w*.76, w*.56, 725, 0, 300, 224);
    }
    g.fillStyle = accent; g.fillRect(534, 48, 166, 3);
    label(name, 617, 26, 19, '#ccdcea', 600, 170);
    label(ev ? speed : time, 617, 102, ev ? 77 : 48, '#ffffff', 550, 170);
    label(ev ? gear + '    km/h' : 'NAVIGACE', 617, 153, 21, accent);
    label(street || (ev ? time : gear), 617, 193, 21, '#dde9f4', 500, 177);
    if (radio) {
      // The top strip stays readable even when the bottom of the map is
      // below the wheel. Share the existing atlas, including its refresh cap.
      g.fillStyle = '#08121bf5'; g.fillRect(725, 0, 299, 68);
      g.fillStyle = accent; g.fillRect(725, 65, 299, 3);
      label(radio.station.name, 838, 33, 38, '#ffffff', 700, 204);
      label(radio.status === 'live' ? radio.volume + '%' : '…', 978, 34, 24, accent, 650, 66);
    }
    mat.color.setScalar(1 - night * .54);
    map.needsUpdate = true;
  }
  update(0);
  return { mesh, update, dispose() { map.dispose(); mat.dispose(); } };
}
