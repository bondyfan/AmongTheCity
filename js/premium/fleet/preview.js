import { el } from '../../panel.js';

// The tuning studio draws a real stock car on demand, separate from the
// street. While it loads, keep the last selection and allow normal shopping.
export function showroomPreview(studio) {
  const life = new AbortController();
  const canvas = el('canvas');
  canvas.style.aspectRatio = '15 / 8';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label','3D náhled vozu, otáčení tahem nebo šipkami');
  const label = el('small','','Připravuji náhled vozu');
  const angles = el('div','show-angles');
  angles.setAttribute('role','group');
  angles.setAttribute('aria-label','Pohled na vůz');
  const views = [['body','Zepředu'],['side','Z boku'],['rear','Zezadu'],['cockpit','Interiér']];
  for (const [id,title] of views) {
    const b = el('button','',title);
    b.type = 'button';
    b.dataset.angle = id;
    b.onclick = () => view?.setView(id);
    angles.append(b);
  }
  const photo = el('div','show-photo');
  photo.append(canvas,label);
  studio.append(photo,angles);
  let current, view, stock;
  function change(id) {
    for (const b of angles.children) b.setAttribute('aria-pressed',b.dataset.angle===id);
    label.textContent = id==='cockpit' ? '' : 'Tažením otočíš vůz';
    studio.dataset.angle = id;
  }
  function failed() {
    if (life.signal.aborted) return;
    life.abort();
    canvas.remove();
    angles.remove();
    label.textContent = '3D náhled není k dispozici';
  }
  async function load() {
    const [{ preview },{ normalizeAppearance }] = await Promise.all([
      import('../tuning/preview.js'), import('../tuning/model.js'),
    ]);
    if (life.signal.aborted) return;
    stock = normalizeAppearance();
    view = await preview(canvas,life.signal,failed,change);
    if (!view || life.signal.aborted) return;
    if (current) view.set(current,stock);
  }
  load().catch(failed);
  return {
    canvas,
    select(kind,color,look) {
      const previous = current?.kind === kind && studio.dataset.angle;
      current = { kind,color,look };
      if (!life.signal.aborted) view?.set(current,stock);
      if (previous && previous!=='free') view?.setView(previous);
    },
    dispose() { life.abort(); },
  };
}
