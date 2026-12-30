import { openVisits } from '../visits/api.js';
import { readAppearance } from '../tuning/model.js';
import { garageActions } from './api.js';
import { stepGuests } from './visits.js';
import { nearest, walk, atBench, atExit } from './layout.js';
import { selectDisplayed } from './model.js';
import { makeShow } from './show.js';
import { walkHud } from './hud.js';

const blocked = ctx => !!(document.body.dataset.panelOpen || ctx.phone?.isOpen || ctx.worldMap?.open ||
  ctx.theftActivity?.busy || ctx.dealer?.open);

// Same lifecycle as the city's pickup interiors. The city owns the frame,
// networking and teardown. No additional animation loop or renderer.
export function createWalk(ctx, session, close) {
  const { guest, home, rows, fleet, authorized, valid } = session;
  const { input, player } = ctx;
  const show = makeShow(rows);
  const { camera, boxes } = show;
  const pos = { x: 0, z: -1.32 };
  const space = { pos, camera, scene: show.scene, yaw: 0, guest };
  const controller = new AbortController();
  const { signal } = controller;
  const origin = { ...player.pos, y: player.y };
  const held = new Set();
  const nearby = () => nearest(pos, boxes);
  session.near = row => nearby()?.row === row;
  let hud, leaving = false, pitch = -.09, pace = 0, message = '', until = 0, refresh = 0;
  let paused = false;

  function note(text) {
    message = text;
    until = 3.2;
    refresh = 0;
  }

  async function choose(box) {
    if (leaving || signal.aborted || blocked(ctx) || session.pending) return;
    let selected = false;
    try { selected = await selectDisplayed(session, box.row); }
    catch (error) { console.warn('Výběr auta', error); }
    if (!valid() || signal.aborted) return;
    if (!selected) return note('Vůz nelze vyměnit. Zkontroluj místo, posádku a náklad.');
    note(box.label + ' čeká na místě předchozího auta.');
  }

  const canUse = () => !guest && !signal.aborted && !leaving && valid() && atBench(pos);
  async function work(action, anchor) {
    if (!canUse() || !authorized() || blocked(ctx)) return;
    try { await action.open({ anchor, canUse }); }
    catch (error) { note('Dílnu se nepodařilo otevřít.'); console.warn('Dílna', error); }
  }

  function display() {
    const enabled = !guest && authorized();
    hud.access(enabled);
    const box = nearby();
    const info = until > 0 ? message : '';
    if (atBench(pos)) {
      const actions = enabled ? garageActions().map(a => ({
        id: a.id, title: a.title, run: anchor => work(a, anchor),
      })) : [];
      hud.show('Dílna', info || (!enabled ? 'Jen prohlížení' : ''), actions);
    } else if (box?.mesh) {
      const active = !guest && fleet.activeCarId() === box.row.id;
      const title = box.number + ' · ' + box.label + ' · ' + box.plate;
      const location = active ? 'Aktivní vůz' : (enabled ? 'Výměna na stávajícím parkovacím místě' : 'Jen prohlížení');
      hud.show(title, info || location, active || !enabled || session.pending ? [] : [
        { id: box.row.id, title: 'Vybrat auto', run: () => choose(box) },
      ]);
    } else {
      const title = !rows.length ? 'Zatím tu nejsou žádná auta' : guest || !enabled
        ? 'Prohlídka garáže' : 'Přijdi k autu nebo ke stolu v dílně';
      hud.show(title, info || (input.touch.active || window.matchMedia('(pointer:coarse)').matches
        ? 'Páčka pro chůzi · Tažením se rozhlédneš'
        : 'WASD chůze · Myš nebo šipky rozhlížení · E akce · Esc ven'));
    }
  }

  function keys(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || blocked(ctx)) return;
    const { code } = e;
    if (code === 'Tab' || (e.target?.closest?.('button') && ['Enter','Space'].includes(code))) return;
    e.stopImmediatePropagation();
    if (e.type === 'keyup') { held.delete(code); return; }
    if (e.repeat) return;
    held.add(code);
    if (code === 'Escape') leaving = true;
    if (code === 'KeyE' || code === 'Enter') { display(); hud.primary(); }
    if (/^Digit[1-9]$/.test(code) && atBench(pos)) { display(); hud.primary(Number(code.slice(-1)) - 1); }
    if (code === 'KeyN' && !guest && authorized()) openVisits();
  }

  function reset() {
    held.clear();
    input.keys.clear();
    input.cancelCombat();
    input.takeDrag();
    input.takeWheel();
  }

  function start() {
    reset();
    player.speed = 0;
    hud = walkHud(guest, home.address || home.name, () => { leaving = true; }, () => {
      if (!guest && !leaving && !blocked(ctx) && authorized()) openVisits();
    });
    for (const type of ['keydown', 'keyup']) window.addEventListener(type, keys, { capture: true, signal });
    window.addEventListener('blur', reset, { signal });
    if (!guest) {
      window.addEventListener('atc:tuning-change', event => {
        if (!authorized()) return;
        const row = rows.find(car => car.id === event.detail?.id);
        if (row) show.restyle(row.id, readAppearance(ctx.profileKey(), row));
        refresh = 0;
      }, { signal });
      window.addEventListener('atc:fleet-change', () => { refresh = 0; }, { signal });
    }
    display();
  }

  function move(dt) {
    const key = code => Number(held.has(code));
    const drag = input.takeDrag();
    space.yaw = (space.yaw + (key('ArrowLeft') - key('ArrowRight')) * dt * 2 - drag.x * .003) % (2 * Math.PI);
    pitch = Math.max(-1.3, Math.min(1.15, pitch - drag.y * .003 + (key('PageUp') - key('PageDown')) * dt));
    const x = input.touch.active ? input.moveX : key('KeyD') - key('KeyA');
    const z = input.touch.active ? input.moveZ : key('KeyS') - key('KeyW') + key('ArrowDown') - key('ArrowUp');
    const speed = key('ShiftLeft') || input.keys.has('ShiftLeft') ? 4.9 : 2.85;
    const s = speed * dt / Math.max(1, Math.hypot(x, z));
    const c = Math.cos(space.yaw), d = Math.sin(space.yaw);
    const x0 = pos.x, z0 = pos.z;
    walk(pos, boxes, s * (x*c + z*d), s * (z*c - x*d));
    pace += Math.hypot(pos.x - x0, pos.z - z0);
  }

  function step(dt, aspect) {
    if (signal.aborted || leaving || !valid() || player.ragdoll || player.inCar ||
        Math.hypot(origin.x-player.pos.x, origin.z-player.pos.z, origin.y-player.y) > .5) return false;
    try {
      show.addOne();
      if (blocked(ctx)) {
        if (!paused) reset();
        paused = true;
      } else {
        if (paused) { reset(); paused = false; refresh = 0; }
        move(Math.min(dt, .08));
        if (atExit(pos)) return false;
        until -= dt;
        refresh -= dt;
        if (refresh <= 0) { display(); refresh = .1; }
      }
      camera.position.set(pos.x, 1.61 + .018 * Math.sin(pace * 4), pos.z);
      camera.rotation.set(pitch, space.yaw, 0, 'YXZ');
      if (camera.aspect !== aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
      stepGuests(dt, space);
      return !signal.aborted && !leaving;
    } catch (error) {
      console.warn('Garáž', error);
      ctx.hint('Garáž se nepodařilo zobrazit.');
      return false;
    }
  }

  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    if (hud) { hud.dispose(); reset(); }
    try { close(); }
    finally { show.dispose(); }
  }

  return { scene: show.scene, camera, step, dispose, space, start };
}
