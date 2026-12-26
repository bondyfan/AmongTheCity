import { Vector3, Quaternion } from 'three';
import { smooth } from './ground-contact.js';

const random = Math.random;
const inverse = new Quaternion(), local = new Vector3();
let canvas, animation, owner, charge = 0, cooldown = 0;

// From the contact towards the eye, in the half-space the tread throws
// into. Looking from the front only catches a reversing wheel's spray.
export function lensHit(w, vehicle, camera) {
  const dx = camera.position.x - w.x, dy = camera.position.y - w.y, dz = camera.position.z - w.z;
  const d = Math.sqrt(dx*dx + dy*dy + dz*dz);
  if (d < .5 || d > 13 || dy < 0) return 0;
  const behind = (dx*Math.sin(vehicle.heading) + dz*Math.cos(vehicle.heading)) * Math.sign(w.treadSpeed) / d;
  const throwSpeed = Math.abs(w.treadSpeed) * (1 + .55*w.slip);
  return w.mud * smooth(4, 15, throwSpeed) * smooth(.05, .69, behind)
    * (1 - smooth(4, 13, d)) * (1 - smooth(.68, .94, dy/d));
}

function drop(ctx, x, y, radius, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(radius*(1 + random()*.8), radius);
  ctx.beginPath();
  for (let i=0; i<17; i++) {
    const a = i * Math.PI*2/17, r = .73 + random()*.38;
    ctx.lineTo(Math.cos(a)*r, Math.sin(a)*r);
  }
  ctx.closePath();
  const fill = ctx.createRadialGradient(-.2,-.25,0,0,0,1.08);
  fill.addColorStop(0, '#5e3a21cd');
  fill.addColorStop(.7, '#382314df');
  fill.addColorStop(1, '#28180c45');
  ctx.fillStyle = fill;
  ctx.fill();
  if (radius > 4) {
    ctx.beginPath();
    ctx.arc(.04,.04,.68,3.54,4.35);
    ctx.lineWidth = .084;
    ctx.strokeStyle = '#e5c7a466';
    ctx.stroke();
  }
  ctx.restore();
}

// Rasterise once per hit. The compositor fades the whole transparent
// layer behind the HUD, without another scene pass or a per-frame redraw.
function splash(vehicle, w, camera, hit) {
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'atc-mud-lens';
    canvas.setAttribute('aria-hidden','true');
    canvas.style.cssText = 'pointer-events:none;opacity:0';
    document.getElementById('game').append(canvas);
  }
  const width = Math.round(Math.min(1280, 900*camera.aspect));
  const height = Math.round(width/camera.aspect);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const scale = Math.min(width,height);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,width,height);
  inverse.copy(camera.quaternion).invert();
  local.set(w.x-vehicle.x,0,w.z-vehicle.z).applyQuaternion(inverse);
  const side = Math.abs(local.x) > .07 ? Math.sign(local.x) : random() < .5 ? -1 : 1;
  const count = 4 + Math.floor(6*hit);
  for (let i=0; i<count; i++) {
    const sign = i === 1 || (i && random() < .18) ? -side : side;
    const x = width*(.5 + sign*(.27 + .21*random()));
    const y = height*(.12 + random()*.62);
    const r = scale*(.004 + .018*hit)*(.42 + random()*.85);
    const angle = -sign*(.34 + random()*.94);
    drop(ctx,x,y,r,angle);
    for (let j=0; j<9; j++) {
      const t = (random()-.5)*11*r;
      const px = x+Math.cos(angle)*t+(random()-.5)*5*r;
      const py = y+Math.sin(angle)*t+(random()-.5)*5*r;
      if (Math.abs(px/width-.5)>.22 && py<height*.78)
        drop(ctx,px,py,r*(.06+.21*random()),angle);
    }
  }
  const peak = .5 + .43*hit;
  animation = canvas.animate([{opacity:0}, {opacity:peak,offset:.06},
    {opacity:peak*.9,offset:.24}, {opacity:0}], {duration:1050+850*hit,easing:'ease-out'});
}

export function clearMudLens() {
  animation?.cancel();
  animation = owner = null;
  charge = cooldown = 0;
}

export function updateMudLens(dt, vehicle, camera, wheel, hit, rolling) {
  if (owner !== vehicle || !camera || !rolling) {
    clearMudLens();
    if (!camera || !rolling) return;
    owner = vehicle;
  }
  if ((cooldown -= dt) > 0) return;
  charge = Math.max(0, charge + dt*(hit-.18));
  if (wheel && charge > .055) {
    splash(vehicle, wheel, camera, hit);
    charge = 0;
    cooldown = 2.5 + random()*2.2;
  }
}
