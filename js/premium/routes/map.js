import { el } from '../../panel.js';
import { button, distance } from './controls.js';
import { snapRoad } from './roads.js';
import { gap } from './validation.js';
import { paint } from './paint.js';

const arrows = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] };

export function routeMap(ctx, root, route, place) {
  const player = () => ctx.game?.car ?? ctx.player.pos;
  const canvas = el('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'group');
  canvas.setAttribute('aria-label', 'Mapa trasy. Šipkami posouváš střed, se Shiftem rychleji. Plus a minus mění měřítko.' +
    (place ? ' Enter umístí bod na silnici uprostřed.' : ''));
  const position = el('p', 'rt-location');
  position.setAttribute('role', 'status');
  const bar = el('div', 'rt-row rt-tools');
  const add = place && button('Přidat bod', () => placeAt(view), 'rt-accent');
  for (const [label, name, factor] of [['+', 'Přiblížit', 1.5], ['−', 'Oddálit', 1/1.5]]) {
    const b = button(label, () => zoom(factor));
    b.setAttribute('aria-label', name);
    bar.append(b);
  }
  bar.append(button('Ke mně', () => center(player())), button('Celá trasa', fit));
  if (add) bar.append(add);
  root.append(canvas, position, bar);

  const view = { x: player().x, z: player().z, w: 0, h: 0, scale: .5 };
  let drag, fitting = route.points.length > 1, frame;
  function draw() {
    const {w,h} = view;
    if (!w || !h) return;
    const g = canvas.getContext('2d');
    g.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    const origin = player();
    paint(g,ctx.city,view,origin,route.points,!!place);
    const snap = snapRoad(ctx.city, view);
    const label = (snap?.street ?? 'Mimo načtené silnice') + ' · ' + distance(gap(view,origin)) +
      ' od tebe · X ' + Math.round(view.x) + ', Z ' + Math.round(view.z);
    if (position.textContent !== label) position.textContent = label;
  }
  function fit() {
    const p = route.points;
    if (!p.length) return center(player());
    fitting = true;
    const xs = p.map(a => a.x), zs = p.map(a => a.z);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    view.x = (x0+x1)/2;
    view.z = (z0+z1)/2;
    view.scale = Math.min((view.w-56)/Math.max(x1-x0,180), (view.h-70)/Math.max(z1-z0,130));
    draw();
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 80 || h < 80) return;
    const dpr = Math.min(devicePixelRatio || 1,2);
    canvas.width = Math.round(w*dpr);
    canvas.height = Math.round(h*dpr);
    if (!view.w) view.scale = Math.max(w,h)/850;
    view.w = w;
    view.h = h;
    if (fitting) fit(); else draw();
  }
  function center(at) {
    fitting = false;
    view.x = at.x;
    view.z = at.z;
    view.scale = Math.max(view.scale, Math.max(view.w,view.h)/850);
    draw();
  }
  function zoom(by) {
    fitting = false;
    const size = Math.max(view.w,view.h);
    view.scale = Math.min(size/130, Math.max(Math.min(view.scale,size/5800), view.scale*by));
    draw();
  }
  function placeAt(at) {
    place?.(snapRoad(ctx.city, at));
  }
  canvas.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (Object.hasOwn(arrows,e.key)) {
      const [dx,dz] = arrows[e.key];
      const step = (e.shiftKey ? 75 : 12)/view.scale;
      fitting = false;
      view.x += dx*step;
      view.z += dz*step;
      draw();
    } else if (['+','='].includes(e.key)) zoom(1.5);
    else if (e.key === '-') zoom(1/1.5);
    else if (place && ['Enter',' '].includes(e.key)) { if (!e.repeat) placeAt(view); }
    else return;
    e.preventDefault();
  });
  canvas.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1.2 : 1/1.2);
  }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) { drag = null; return; }
    canvas.setPointerCapture(e.pointerId);
    drag = { id:e.pointerId, u:e.clientX, v:e.clientY, x:view.x, z:view.z };
  });
  function move(e) {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX-drag.u, dz = e.clientY-drag.v;
    if (!drag.moved && Math.hypot(dx,dz) < 6) return;
    drag.moved = true;
    fitting = false;
    view.x = drag.x-dx/view.scale;
    view.z = drag.z-dz/view.scale;
    frame ??= requestAnimationFrame(() => { frame = null; draw(); });
  }
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return;
    move(e);
    const tap = !drag.moved;
    drag = null;
    const r = canvas.getBoundingClientRect();
    if (place && tap && e.clientX >= r.left && e.clientY >= r.top && e.clientX < r.right && e.clientY < r.bottom) {
      placeAt({ x:view.x+(e.clientX-r.left-r.width/2)/view.scale,
        z:view.z+(e.clientY-r.top-r.height/2)/view.scale });
    }
  });
  for (const event of ['pointercancel','lostpointercapture']) {
    canvas.addEventListener(event, e => { if (drag?.id === e.pointerId) drag = null; });
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return { draw, center, canvas, add, dispose() {
    observer.disconnect();
    if (frame != null) cancelAnimationFrame(frame);
    canvas.width = canvas.height = 0;
  } };
}
