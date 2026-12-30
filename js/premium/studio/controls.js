import { el } from '../../panel.js';
import { button } from './gallery.js';
import { clamp, defaults, interpolate, poseChoices } from './director.js';
import { filters } from './media.js';

function select(parent, name, options) {
  const box = el('label', 'st-field', name);
  const control = el('select');
  control.setAttribute('aria-label', name);
  for (const [value, label] of options) control.add(new Option(label, value));
  box.append(control);
  parent.append(box);
  return control;
}

function slider(parent, name, initial, min, max, step, unit) {
  const text = el('span', '', name), value = el('span');
  const box = el('label', 'st-field st-slider');
  const input = el('input');
  input.type = 'range';
  input.min = min;
  input.max = max;
  input.step = step;
  input.setAttribute('aria-label', name);
  const update = () => { value.textContent = input.value.replace('.', ',') + unit; };
  const set = n => { input.value = n; update(); };
  set(initial);
  input.oninput = update;
  box.append(text, value, input);
  parent.append(box);
  return { set, get: () => input.valueAsNumber, box };
}

export function controls(player, canvas) {
  const fieldset = el('fieldset', 'st-options');
  const camera = el('div'), styling = el('div'), motion = el('div');
  const tabs = el('div', 'st-tabs');
  const sections = [camera, styling, motion];
  ['Záběr', 'Vzhled', 'Režie'].forEach((name, i) => {
    const tab = button(name, () => {
      sections.forEach((section, j) => {
        section.hidden = i !== j;
        tabs.children[j].setAttribute('aria-pressed', String(i === j));
      });
      fieldset.parentElement.scrollTop = 0;
    });
    tab.setAttribute('aria-pressed', String(!i));
    tabs.append(tab);
  });
  fieldset.append(tabs, ...sections);
  styling.hidden = motion.hidden = true;
  const car = player.inCar;
  const base = defaults(car);
  const lens = {
    yaw: slider(camera, car ? 'Úhel kolem auta' : 'Úhel kolem postavy', base.yaw, -180, 180, 1, '°'),
    distance: slider(camera, 'Vzdálenost', base.distance, car ? 3.5 : .9, 10, .1, ' m'),
    height: slider(camera, 'Výška kamery', base.height, .2, 6, .1, ' m'),
    target: slider(camera, 'Výška cíle', base.target, .2, 2.4, .05, ' m'),
    fov: slider(camera, 'Zorné pole', base.fov, 20, 85, 1, '°'),
    roll: slider(camera, 'Náklon', base.roll, -30, 30, 1, '°'),
  };
  const reset = button('Obnovit záběr', () => {
    for (const [key, field] of Object.entries(lens)) field.set(base[key]);
  });
  camera.append(reset);
  const values = () => ({
    yaw: lens.yaw.get(), distance: lens.distance.get(), height: lens.height.get(),
    target: lens.target.get(), fov: lens.fov.get(), roll: lens.roll.get(),
  });
  let drag;
  canvas.onpointerdown = e => {
    if (fieldset.disabled || !e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: lens.yaw.get(), height: lens.height.get() };
  };
  canvas.onpointermove = e => {
    if (fieldset.disabled || drag?.id !== e.pointerId) return;
    lens.yaw.set(((drag.yaw + (e.clientX - drag.x) * .55 + 540) % 360 + 360) % 360 - 180);
    lens.height.set(drag.height + (drag.y - e.clientY) / 80);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = () => { drag = null; };

  const format = select(styling, 'Formát', [['screen', 'Podle hry'], ['wide', '16:9'], ['portrait', '9:16'], ['square', '1:1']]);
  const filter = select(styling, 'Filtr', filters);
  const exposure = slider(styling, 'Jas', 0, -40, 40, 1, ' %');
  const choices = poseChoices(player);
  const pose = select(styling, 'Póza', choices);
  const phase = slider(styling, 'Okamžik pózy', 45, 0, 100, 1, ' %');
  phase.box.hidden = true;
  pose.onchange = () => { phase.box.hidden = !pose.value; };
  if (choices.length === 1) {
    pose.disabled = true;
    styling.append(el('p', 'st-note', car ? 'Pózu si vyber, až vystoupíš.' : 'Tato postava nemá další pózy.'));
  }

  const path = select(motion, 'Pohyb', [
    ['still', 'Pevná kamera'], ['orbit', 'Oblouk 90°'], ['push', 'Nájezd'], ['rise', 'Jeřáb'], ['custom', 'Vlastní jízda'],
  ]);
  const seconds = slider(motion, 'Délka videa', 6, 2, 12, 1, ' s');
  let mark;
  const save = button('Nastavit začátek', () => {
    mark = values();
    path.value = 'custom';
    save.textContent = 'Změnit začátek';
    help.textContent = 'Začátek uložen. V části Záběr nastav konec jízdy.';
  });
  const help = el('p', 'st-note', 'Pro vlastní jízdu nastav začátek, pak uprav záběr pro konec videa.');
  motion.append(save, help, el('p', 'st-note', 'Video se nahrává bez zvuku. Hra běží dál.'));
  function trajectory() {
    const end = values(), start = { ...end };
    if (path.value === 'orbit') end.yaw += 90;
    if (path.value === 'push') {
      end.distance = clamp(end.distance * .52, car ? 3.5 : .9, 10);
      end.fov = Math.max(20, end.fov - 6);
    }
    if (path.value === 'rise') end.height = end.height > 4 ? .8 : 5.4;
    if (path.value === 'custom') {
      if (!mark) return null;
      Object.assign(start, mark);
    }
    return { seconds: seconds.get(), at: ratio => interpolate(start, end, ratio) };
  }
  return {
    fieldset, trajectory, values,
    look: () => ({ format: format.value, filter: filter.value, exposure: exposure.get() }),
    pose: () => pose.value, phase: () => phase.get() / 100,
  };
}
