import { toDisc } from './minimapchrome.js';
import { crewPresent, onFoot } from './police-presence.js';

const point = {};
const TAU = Math.PI * 2;

// Draw in the clipped map layer. A small shield stays upright as the map
// turns. The red bar belongs only to units assigned to the current pursuit.
function mark(g, T, R, actor, kind, alert, chasing, dpr) {
  const p = toDisc(T, actor.x - T.ox, actor.z - T.oz, point);
  if (!(p.x*p.x + p.y*p.y < R*R)) return;
  const r = dpr * (alert ? 6.4 : 4.1) * (kind === 'foot' ? .72 : 1);
  g.save();
  g.translate(T.cx+p.x, T.cy+p.y);
  g.lineJoin = 'round';
  g.beginPath();
  if (kind === 'car') {
    g.moveTo(0,-r);
    g.lineTo(.9*r,-.68*r);
    g.lineTo(.77*r,.38*r);
    g.lineTo(0,1.08*r);
    g.lineTo(-.77*r,.38*r);
    g.lineTo(-.9*r,-.68*r);
    g.closePath();
  } else {
    g.arc(0,0,r,0,TAU);
  }
  g.strokeStyle = '#091627';
  g.lineWidth = dpr * (alert ? 4 : 2.4);
  g.stroke();
  g.fillStyle = alert ? '#1165e8' : '#3277ab';
  g.fill();
  g.strokeStyle = alert ? '#ffffff' : '#a9dbff';
  g.lineWidth = dpr * (alert ? 1.6 : 1);
  g.stroke();
  if (alert && chasing) {
    g.fillStyle = '#ff354f';
    g.fillRect(-.85*r, -.65*r, 1.7*r, .58*r);
  }
  if (kind === 'air') {
    g.rotate(Math.PI/4);
    g.fillStyle = '#fff';
    g.fillRect(-1.35*r,-dpr,2.7*r,2*dpr);
    g.fillRect(-dpr,-1.35*r,2*dpr,2.7*r);
  } else if (alert && kind === 'car') {
    g.fillStyle = '#fff';
    g.fillRect(-.48*r,.06*r,.96*r,.25*r);
  }
  g.restore();
}

function pursuing(u) {
  return !!u && !u.release && !u.cordon && !u.free && !u.dead;
}

export function drawPolice(g, T, R, opts, dpr) {
  const police = opts?.police;
  const alert = opts?.stars > 0;
  if (opts?.patrols) for (const c of opts.patrols) {
    if (!c.pursuit && c !== opts.playerCar && crewPresent(c,c.ai))
      mark(g,T,R,c,'car',alert,false,dpr);
  }
  // Police.cars also includes occupied cordons and released cars. The latter
  // remain ordinary patrols until they leave the scene.
  if (police?.cars) for (const c of police.cars) {
    if (c !== opts.playerCar && crewPresent(c,c.pursuit))
      mark(g,T,R,c,'car',alert,pursuing(c.pursuit),dpr);
  }
  if (police?.officers?.out) for (const o of police.officers.out) {
    if (onFoot(o)) mark(g,T,R,o,'foot',alert,pursuing(o.unit) && o.state !== 'back',dpr);
  }
  if (opts?.stars === 5 && police?.air?.units) for (const u of police.air.units) {
    if (pursuing(u)) mark(g,T,R,u,'air',true,true,dpr);
  }
}
