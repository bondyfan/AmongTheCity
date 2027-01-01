// One atlas for the active cabin. The right half holds either a built-in
// display or the separate radio and phone of an older car.
import * as THREE from 'three';
import { roadsterDisplay } from './roadster-display.js';
import { octaviaCabin, octaviaDisplay } from './octavia-display.js';
import { classicCabin, classicGauges, gaugeDrive } from './classic-gauges.js';
import { drawPhone } from './dashboard-phone.js';

const WIDTH = 1024, HEIGHT = 224;
const TAU = 2 * Math.PI;
const themes = {
  silvia: ['SILVIA   Spec-R', '#72f1ed'],
  ranger: ['WILDTRAK', '#f7a84a'],
  rx7: ['RX-7   13B', '#ffa34f'],
  picasso: ['C4 PICASSO', '#b9f4ed'],
  bmw: ['BMW    3', '#ff7047'],
  mercedes: ['E-KLASSE', '#72caff'], tesla: ['MODEL  3', '#58baff'],
};

export function panelGeometry(panels) {
  const pos = [], uv = [], ix = [];
  for (const { x=0, y=0, z=0, w, h, tilt=0, centre, atlas } of panels) {
    const off = pos.length / 3;
    for (const v of [-1, 1]) for (const u of [-1, 1]) {
      pos.push(x + u * w / 2, y + v * h * Math.cos(tilt) / 2, z - v * h * Math.sin(tilt) / 2);
      if (atlas) {
        // Canvas coordinates start at the top. Inset half a texel for linear filtering.
        uv.push((atlas.x + (u < 0 ? .5 : atlas.w - .5)) / WIDTH,
          1 - (atlas.y + (v > 0 ? .5 : atlas.h - .5)) / HEIGHT);
      } else uv.push((centre ? .75 : .25) + u * .248, .5 + v * .495);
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
  const ticks = max === 5 || max === 10 ? max * 4 : 32;
  for (let j = 0; j <= ticks; j++) {
    const a = start + span * j / ticks, c = Math.cos(a), s = Math.sin(a);
    const long = !(j % 4), r = long ? 56 : 63;
    g.beginPath(); g.moveTo(x + c*r, 109 + s*r); g.lineTo(x + c*69, 109 + s*69);
    g.strokeStyle = long ? '#e5f4ff' : '#89a2b8'; g.lineWidth = long ? 3 : 1.6; g.stroke();
    if (long) g.fillText(String(j * max / ticks), x + c*44, 109 + s*44);
  }
  const angle = start + span*f;
  g.beginPath(); g.moveTo(x, 109); g.lineTo(x + Math.cos(angle)*68, 109 + Math.sin(angle)*68);
  g.lineWidth = 4; g.strokeStyle = '#ff554c'; g.stroke();
  g.beginPath(); g.arc(x, 109, 6, 0, TAU); g.fill();
}

export function makeInstruments(geometry, car) {
  const cv = document.createElement('canvas'), chart = document.createElement('canvas');
  cv.width = WIDTH; cv.height = HEIGHT;
  chart.width = 300; chart.height = 224;
  const g = cv.getContext('2d');
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, mat);
  const [name, accent] = themes[car.kind] ?? ['TRIP', '#ffad46'];
  const ev = car.kind === 'tesla';
  const roadster = car.kind === 'roadster' ? roadsterDisplay(g,car) : null;
  const octavia = octaviaCabin(car.kind) ? octaviaDisplay(g,car) : null;
  if(octavia) { chart.width=286; chart.height=180; }
  const classic = classicCabin(car.kind) ? gaugeDrive(car) : null;
  if (classic) { chart.width=165; chart.height=330; }
  const label = (str, x, y, size, colour, weight = 600, width = 480) => {
    g.font = weight + ' ' + size + 'px system-ui, sans-serif';
    g.fillStyle = colour; g.fillText(str, x, y, width);
  };
  let elapsed = 1, mapTime = 1, hasMap = false, previous = -1;
  let showingApps = false;
  function update(dt, drive, radar, street, hour, night = 0, radio = null, apps = null) {
    roadster?.step(dt,drive);
    if(octavia) drive=octavia.step(drive,dt);
    if (classic) drive = classic(drive,dt);
    elapsed += dt; mapTime += dt;
    const speed = Math.round((car.vGround ?? Math.abs(car.speed || 0)) * 3.6);
    if (elapsed < 1 / 15 && speed === previous && showingApps === !!apps) return;
    showingApps = !!apps;
    previous = speed;
    elapsed %= 1 / 15;
    if (radar && mapTime >= .1) {
      hasMap = radar.drawDashboard(chart, car);
      mapTime %= .1;
    }
    const gear = car.speed < -.1 ? 'R' : speed ? 'D' + (drive?.gear != null ? drive.gear + 1 : '') : 'P';
    const minutes = Math.floor((hour ?? 0) * 1440) % 1440;
    const time = String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (octavia) {
      octavia.draw(drive,speed,gear,time,hasMap ? chart : null,radar,street,radio);
      mat.color.setScalar(car.ignition === 'off' ? .26 : 1 - night * .39);
      map.needsUpdate = true;
      return;
    }
    if (roadster) {
      roadster.draw(speed,time,hasMap ? chart : null,radar,street,radio);
      mat.color.setScalar(1 - night * .39);
      map.needsUpdate = true;
      return;
    }
    if (classic) {
      classicGauges(g,car,drive,time,radio);
      drawPhone(g,hasMap ? chart : null,radar,street,time,apps);
      mat.color.setScalar(1 - night * .22);
      map.needsUpdate = true;
      return;
    }
    g.fillStyle = '#070c12'; g.fillRect(0, 0, cv.width, cv.height);
    if (car.kind === 'picasso') {
      // The centre LCD has a horizontal rev counter and a large digital speed.
      const rpm = car.ignition === 'off' ? 0 : car.ignition === 'cranking' ? 225 : drive?.rpm ?? 790;
      for (let i = 0; i < 25; i++) {
        g.fillStyle = i*200 < rpm ? (i >= 21 ? '#ff7952' : accent) : '#1f343f';
        g.fillRect(22+i*12, 46, 9, 22);
      }
      for (let i = 0; i <= 5; i++) label(i, 22+i*60, 25, 23, accent);
      label(speed, 146, 144, 139, accent);
      label('km/h', 292, 168, 36, accent);
      label(time, 421, 57, 48, accent);
      label(gear, 420, 151, 68, accent);
    } else if (!ev) {
      g.font = '600 13px system-ui'; g.fillStyle = '#c9e3ff';
      dial(g, 94, speed / 240, accent, 240);
      // The needle wakes up before the first combustion cycle.
      const rpm = car.ignition === 'off' ? 0 : car.ignition === 'cranking' ? 225 : drive?.rpm;
      if (rpm != null) {
        const scale = car.kind === 'ranger' ? 5 : car.kind === 'rx7' ? 10 : 8;
        dial(g, 418, rpm / (1000*scale), car.kind === 'rx7' && rpm > 8000 ? '#ff4539' : accent, scale);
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
    if (car.kind === 'ranger') {
      // The centre half of the atlas is stretched onto a portrait display.
      g.save();
      g.translate(514,0);
      g.scale(508/182,224/258);
      g.fillStyle='#192e43'; g.fillRect(0,0,182,29);
      label(time,31,15,12,'white');
      label('4×4',150,15,12,accent);
      if (hasMap) g.drawImage(chart,0,30,182,139);
      else label(name,91,92,20,accent);
      g.fillStyle='#26527d'; g.fillRect(0,171,182,39);
      label(street || 'Navigace',91,190,13,'white',600,167);
      label(radio?.station?.name || 'Ford Ranger',91,235,13,accent,600,167);
      g.restore();
      mat.color.setScalar(1 - night * .42);
      map.needsUpdate = true;
      return;
    }
    if (hasMap) g.drawImage(chart, 724, 0);
    g.fillStyle = accent; g.fillRect(530, 54, 177, 3);
    const station = radio ? radio.station.name + (radio.status === 'live' ? '  ' + radio.volume + '%' : ' …') : name;
    label(station, 618, 29, 22, '#ccdcea', 600, 183);
    const turn = radar?.waypoint && radar.nav?.nextTurn;
    const instruction = turn && (turn.dir === 'left' || turn.dir === 'right') && turn.dist < 1000
      ? (turn.dir === 'left' ? '↰ ' : '↱ ') + Math.round(turn.dist) + ' m' : '';
    label(ev ? speed : instruction || time, 618, 105, ev ? 74 : 47, '#ffffff', 600, 182);
    label(ev ? gear + '    km/h' : instruction ? time : 'NAVIGACE', 618, 153, 21, accent);
    label(street || (ev ? time : gear), 618, 193, 21, '#dde9f4', 500, 177);
    mat.color.setScalar(1 - night * .54);
    map.needsUpdate = true;
  }
  update(0);
  return { mesh, update, dispose() { map.dispose(); mat.dispose(); } };
}
