import { el } from '../../panel.js';
import { hasPremium } from '../access.js';
import { saveShot } from './album.js';
import { cameraBlock, createDirector } from './director.js';
import { watchScene } from './frames.js';
import { button, download } from './gallery.js';
import { photograph, record, surface, videoType } from './media.js';
import { controls } from './controls.js';

export function cameraScreen({ ctx, owner, panel, valid, album }) {
  const view = surface(), { canvas } = view;
  const director = createDirector(ctx), ui = controls(ctx.player, canvas);
  const source = ctx.gpuCanvas, car = ctx.game.car;
  const supported = !!videoType(canvas);
  const preview = el('div', 'st-preview');
  canvas.setAttribute('aria-label', 'Náhled záběru. Tažením změníš úhel a výšku.');
  preview.append(canvas);
  const sidebar = el('div', 'st-sidebar');
  sidebar.append(ui.fieldset);
  const note = el('div', 'st-note');
  note.setAttribute('role', 'status');
  const buttons = el('div', 'st-actions');
  const back = button('Album', album);
  const photo = button('Vyfotit', () => start('photo'), 'st-primary');
  const play = button('Přehrát', () => move ? reset() : start('play'));
  const video = button('Nahrát', () => recording ? recording.stop() : start('video'), 'st-video');
  const layout = el('div', 'st-camera');
  buttons.append(back, play, photo, video);
  layout.append(preview, sidebar, note, buttons);
  panel.body.replaceChildren(layout);
  let move, recording, request, saving = false, disposed = false, ready = false;
  let nextDraw = 0, fallbackUrl, progress;
  const unavailable = 'Tento prohlížeč neumí nahrávat. Fotky si můžeš uložit dál.';
  const hint = supported ? 'Tažením v náhledu otočíš kameru. V Režii nastavíš pohyb videa.' : unavailable;
  note.textContent = hint;
  function refresh() {
    if (disposed) return;
    const locked = !hasPremium();
    const busy = !!(move || recording || saving || request);
    back.disabled = !!(recording || saving || request);
    photo.disabled = !ready || locked || busy;
    ui.fieldset.disabled = busy || locked;
    play.disabled = !ready || locked || !!(recording || saving || request);
    play.textContent = move && !recording ? 'Zastavit' : 'Přehrát';
    video.disabled = !supported || !ready || (!recording && (locked || busy));
    video.textContent = recording ? 'Ukončit' : 'Nahrát';
    video.classList.toggle('st-live', !!recording);
    if (locked && !busy && !fallbackUrl) {
      note.textContent = 'Přístup ke kameře skončil. Uložené záběry najdeš v albu.';
    }
    if (document.activeElement === document.body) panel.card.focus({ preventScroll: true });
  }
  function reset() {
    move = null;
    progress = null;
    panel.sub.textContent = '';
    refresh();
  }
  function start(kind) {
    if (disposed || saving || request || move || recording || !ready) return;
    if (!valid() || cameraBlock(ctx)) return panel.close();
    if (!hasPremium()) return refresh();
    const path = ui.trajectory();
    if (!path && kind !== 'photo') {
      note.textContent = 'V Režii nejdřív nastav začátek vlastní jízdy.';
      return;
    }
    if (fallbackUrl) { URL.revokeObjectURL(fallbackUrl); fallbackUrl = null; }
    note.textContent = kind === 'photo' ? 'Ukládám fotku…' : kind === 'play' ? 'Zkouška pohybu kamery' : 'Nahrávám bez zvuku…';
    request = { kind, path };
    refresh();
  }
  async function finish(result) {
    saving = true;
    try {
      const shot = await result;
      recording = null;
      if (!disposed) reset();
      if (ctx.signal.aborted || owner !== ctx.profileKey()) return;
      try {
        await saveShot(ctx, owner, shot);
        if (!disposed && valid()) note.textContent = 'Uloženo do alba. Odtud si záběr můžeš stáhnout.';
      } catch (error) {
        if (disposed || !valid()) {
          if (!ctx.signal.aborted && owner === ctx.profileKey()) ctx.hint('Záběr se nepodařilo uložit.');
          return;
        }
        note.textContent = error.message === 'full' ? 'Album je plné. Stáhni si záběr teď. ' : 'Uložení selhalo. Stáhni si záběr teď. ';
        fallbackUrl = URL.createObjectURL(shot.file);
        note.append(download(shot.file, fallbackUrl, Date.now()));
      }
    } catch {
      if (!disposed) note.textContent = 'Záznam se nezdařil. Zkus kratší záběr nebo fotku.';
    } finally {
      recording = null;
      saving = false;
      if (!disposed) reset();
    }
  }

  const initial = setTimeout(() => { if (!ready) failed(); }, 6000);
  function failed() {
    if (disposed) return;
    panel.close();
    ctx.hint('Náhled není dostupný. Hra pokračuje.');
  }
  function before(frame, gpu) {
    if (!valid() || cameraBlock(ctx) || gpu !== source || frame.player !== ctx.player ||
        frame.opening || ctx.game.car !== car) {
      panel.close();
      return;
    }
    if (!hasPremium() && !recording && !request && !saving) {
      if (!fallbackUrl) album();
      return;
    }
    const now = performance.now();
    if (request?.path && request.kind !== 'photo' && !move) move = { ...request.path, start: now };
    const t = move ? (now - move.start) / (1000 * move.seconds) : 0;
    if (move) {
      const elapsed = Math.min(move.seconds, Math.floor(t * move.seconds));
      if (progress !== elapsed) {
        progress = elapsed;
        panel.sub.textContent = elapsed + ' / ' + move.seconds + ' s';
      }
    }
    return director(frame, move ? move.at(t) : ui.values(), ui.pose(), ui.phase());
  }
  function present(gpu) {
    const now = performance.now();
    if (now < nextDraw && !request) return;
    // Keep fractional time so a 30 Hz game can feed a 24 Hz recording.
    // Skip missed frames instead of working through a backlog after a stall.
    const period = 1000 / 24;
    nextDraw = now + period - Math.max(0, now - nextDraw) % period;
    const look = ui.look();
    view.draw(gpu, look, 1280, !!recording);
    if (!ready) {
      clearTimeout(initial);
      ready = true;
      refresh();
    }
    if (request) {
      const { kind } = request;
      request = null;
      if (kind === 'photo') finish(photograph(gpu, look));
      if (kind === 'video') {
        try {
          recording = record(canvas, move.seconds);
          finish(recording.done);
        } catch {
          note.textContent = unavailable;
          reset();
        }
      }
      refresh();
    }
    if (move && !recording && now >= move.start + move.seconds * 1000) {
      note.textContent = hint;
      reset();
    }
  }
  refresh();
  back.focus();
  // Graphics loss can stop both the render callback and the premium step.
  const removed = new MutationObserver(() => { if (!source.isConnected) failed(); });
  removed.observe(source.parentNode, { childList: true });
  const detach = watchScene(ctx.scene, { before, present, failed });
  return { refresh, dispose() {
    disposed = true;
    clearTimeout(initial);
    removed.disconnect();
    detach();
    recording?.stop();
    view.release();
    if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
  } };
}
