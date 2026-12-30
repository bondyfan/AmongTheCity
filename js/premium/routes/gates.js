import { el } from '../../panel.js';
import { button, gate, summary } from './controls.js';
import { routeMap } from './map.js';
import { snapRoad } from './roads.js';
import { pointsError } from './validation.js';

export function pointLabel(ctx, points, i) {
  const p = points[i];
  const street = snapRoad(ctx.city, p, 2)?.street;
  const location = street && street !== 'Silnice' ? street : 'X ' + Math.round(p.x) + ', Z ' + Math.round(p.z);
  return gate(i, points.length) + ' · ' + location;
}

export function editGates(ctx, root, draft, canEdit, onChange) {
  const history = [];
  let action = null;
  const heading = el('h3');
  const help = el('p', 'rt-note', 'Klepni na silnici v okolí. První bod je start, poslední cíl. Mapu posuneš tahem nebo šipkami, Enter přidá bod.');
  root.append(heading,help);
  const map = routeMap(ctx, root, draft, place);
  const message = el('p', 'rt-message');
  message.setAttribute('role','status');
  const spoken = el('p','rt-spoken');
  spoken.setAttribute('role','status');
  const select = el('select');
  select.setAttribute('aria-label','Vybraný bod');
  select.addEventListener('change', () => {
    cancel();
    map.center(draft.points[select.selectedIndex]);
  });
  const tools = el('div', 'rt-row');
  const move = button('Přesunout', () => prepare('move'));
  const insert = button('Vložit za', () => prepare('insert'));
  const remove = button('Odebrat', () => {
    const next = draft.points.slice();
    next.splice(select.selectedIndex, 1);
    change(next, select.selectedIndex);
  });
  const undo = button('Zpět o krok', () => {
    if (!canEdit() || !history.length) return;
    draft.points = history.pop();
    update();
    map.canvas.focus({ preventScroll:true });
  });
  const stop = button('Zrušit výběr', () => { cancel(); map.canvas.focus(); });
  tools.append(move,insert,remove,undo,stop);
  root.append(message,spoken,select,tools);

  function cancel() {
    action = null;
    stop.hidden = true;
    message.textContent = '';
    map.add.textContent = draft.points.length ? 'Přidat bod' : 'Přidat start';
  }
  function prepare(kind) {
    const index = select.selectedIndex;
    action = { kind, index };
    const label = gate(index, draft.points.length);
    stop.hidden = false;
    message.textContent = (kind === 'move' ? 'Přesunout bod ' : 'Vložit bod za ') + label + '. Vyber místo na mapě.';
    map.add.textContent = kind === 'move' ? 'Přesunout sem' : 'Vložit sem';
    map.center(draft.points[index]);
    map.canvas.focus();
  }
  function place(hit) {
    if (!hit) {
      message.textContent = 'Tady není načtená silnice. Přibliž mapu nebo se vrať ke své poloze.';
      return;
    }
    const next = draft.points.slice();
    const move = action?.kind === 'move';
    const index = !action ? next.length : action.index + (move ? 0 : 1);
    next.splice(index, move ? 1 : 0, { x: hit.x, z: hit.z });
    change(next, index);
  }
  function change(points, index) {
    if (!canEdit()) return;
    const error = pointsError(points,draft.region,true);
    if (error) { message.textContent = error; return; }
    history.push(draft.points);
    if (history.length > 50) history.shift();
    draft.points = points;
    update(index);
  }
  function update(index = draft.points.length-1) {
    cancel();
    const p = draft.points;
    heading.textContent = summary(p);
    select.replaceChildren(...p.map((_,i) => el('option', '', pointLabel(ctx,p,i))));
    select.selectedIndex = Math.min(index, p.length-1);
    select.disabled = move.disabled = insert.disabled = remove.disabled = !p.length;
    undo.disabled = !history.length;
    spoken.textContent = p.length ? pointLabel(ctx,p,select.selectedIndex) + '. ' + summary(p) : 'Vyber místo startu.';
    onChange();
    map.draw();
  }
  update();
  return map;
}
