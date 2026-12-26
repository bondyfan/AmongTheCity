import { Vector3 } from '../../libs/three.module.js';
import { down } from '../vitals.js';

// Load with the game, before the first shot. Node also imports the feedback pipeline.
if (import.meta.env) void import('./direction.css');

const ATTACK = .055, HOLD = .18, LIFE = 1.15;
const MAX_OPACITY = .92, MAX_ARCS = 8;
const MERGE_COS = Math.cos(20 * Math.PI / 180);
const smooth = t => t * t * (3 - 2 * t);
const loss = n => Number.isFinite(n) && n > 0 ? n : 0;
const valid = p => Number.isFinite(p?.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

function makeArc(hud) {
  const el = document.createElement('div');
  el.className = 'hit-direction';
  el.setAttribute('aria-hidden', 'true');
  el.style.opacity = '0';
  el.innerHTML = `<svg viewBox="0 0 200 32" width="0">
    <path fill="#ff2631" stroke="#440612" stroke-width="2"
      d="M2 28 Q100 -18 198 28 Q100 4 2 28Z"/>
    <path fill="#ffb59b" d="M35 17 Q100 -6 165 17 Q100 2 35 17Z"/>
  </svg>`;
  hud.append(el);
  return { el, alpha: 0 };
}

export function createDirectionHUD() {
  const arcs = [], forward = new Vector3(), seen = new WeakSet();
  let disposed = false;

  function hit(event) {
    if (disposed || !event || seen.has(event)) return;
    const { source, point, damage, armor } = event;
    const amount = loss(damage) + loss(armor);
    if (!amount || !valid(source) || !valid(point)) return;
    const x = source.x - point.x, z = source.z - point.z;
    if (Math.hypot(x, z) < 1e-6) return;
    const hud = globalThis.document?.getElementById('hud');
    if (!hud) return;
    seen.add(event);

    // Clockwise from world -Z. Never keep live references to either endpoint.
    const bearing = Math.atan2(x, -z);
    // A burst can straddle two existing arcs. Keep the brighter one so their
    // opacities cannot stack when the new hit is between them.
    let arc, start = 0;
    for (let i = arcs.length - 1; i >= 0; --i) {
      const a = arcs[i];
      if (Math.cos(a.bearing - bearing) < MERGE_COS) continue;
      start = Math.max(start, a.alpha);
      if (!arc) arc = a;
      else {
        a.el.remove();
        arcs.splice(i, 1);
      }
    }
    if (!arc) {
      if (arcs.length === MAX_ARCS) {
        arc = arcs.reduce((a, b) => a.age > b.age ? a : b);
      } else {
        arc = makeArc(hud);
        arcs.push(arc);
      }
    }
    // Repeated hits refresh from the visible brightness, including across ±π.
    arc.bearing = bearing;
    arc.start = start;
    arc.peak = Math.min(MAX_OPACITY, Math.max(.69 + amount * .008, start + .11));
    arc.age = 0;
  }

  function update(dt, camera) {
    if (!arcs.length) return;
    // Damage can trigger a death before feedback receives that final impact.
    // Clear just the compass, without cutting the impact sound short.
    if (down()) return reset();
    camera.getWorldDirection(forward);
    // Straight up or down, the camera's right axis still defines the compass.
    const m = camera.matrixWorld.elements;
    const heading = Math.hypot(forward.x, forward.z) > 1e-6
      ? Math.atan2(forward.x, -forward.z) : Math.atan2(m[2], m[0]);
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    for (let i = arcs.length - 1; i >= 0; --i) {
      const arc = arcs[i];
      arc.age += step;
      if (arc.age >= LIFE) {
        arc.el.remove();
        arcs.splice(i, 1);
        continue;
      }
      const rise = smooth(Math.min(1, arc.age / ATTACK));
      const fade = smooth(Math.max(0, (arc.age - HOLD) / (LIFE - HOLD)));
      const style = arc.el.style;
      const alpha = (arc.start + (arc.peak - arc.start) * rise) * (1 - fade);
      if (alpha !== arc.alpha) style.opacity = String(alpha);
      const stretch = arc.start > .3 ? 1 : rise;
      if (stretch !== arc.stretch) style.setProperty('--rise', String(stretch));
      arc.alpha = alpha;
      arc.stretch = stretch;
      const angle = arc.bearing - heading;
      if (angle === arc.angle && camera.aspect === arc.aspect) continue;
      arc.angle = angle;
      arc.aspect = camera.aspect;
      // Intersect a screen-space ray with an inset ellipse. A diagonal stays
      // at 45 degrees even when switching from a wide monitor to portrait.
      const radius = 39 / Math.hypot(Math.sin(angle) / camera.aspect, Math.cos(angle));
      style.setProperty('--bearing', angle + 'rad');
      style.setProperty('--radius', radius + 'dvh');
    }
  }

  function reset() {
    for (const arc of arcs) arc.el.remove();
    arcs.length = 0;
  }

  function dispose() {
    reset();
    disposed = true;
  }

  return { hit, update, reset, dispose };
}
