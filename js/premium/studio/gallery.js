import { el } from '../../panel.js';
import { deleteShot, LIMIT, listShots, MAX_BYTES, original } from './album.js';

export function button(text, click, cls = '') {
  const b = el('button', 'st-button ' + cls, text);
  b.type = 'button';
  b.addEventListener('click', click);
  return b;
}

export function download(file, url, when) {
  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'video/mp4' ? 'mp4' : 'webm';
  const link = el('a', 'st-button st-primary', 'Stáhnout ' + ext.toUpperCase());
  link.href = url;
  link.download = 'AmongTheCity-' + when + '.' + ext;
  return link;
}

export function gallery(ctx, owner, body, valid, launch, gate) {
  const urls = [];
  let version = 0, player;
  function clear() {
    version++;
    if (player) {
      player.pause();
      player.removeAttribute('src');
      player.load();
      player = null;
    }
    for (const url of urls) URL.revokeObjectURL(url);
    urls.length = 0;
    body.replaceChildren();
  }
  function url(file) {
    const src = URL.createObjectURL(file);
    urls.push(src);
    return src;
  }

  const camera = button('', launch, 'st-primary');
  let reason, entitlement;
  function refresh() {
    const { blocked, premium } = gate();
    if (reason === blocked && entitlement === premium) return;
    reason = blocked;
    entitlement = premium;
    camera.textContent = premium ? 'Otevřít kameru' : 'Kamera · Premium';
    camera.disabled = !!blocked;
    info.textContent = blocked || 'Fotky a tichá videa zůstávají jen v tomto prohlížeči. Důležité záběry si stáhni.';
  }
  const info = el('p', 'st-note');
  async function list() {
    clear();
    const ticket = version;
    const bar = el('div', 'st-bar');
    const count = el('h3', '', 'Moje album');
    bar.append(count, camera);
    const grid = el('div', 'st-gallery');
    const note = el('p', 'st-note', 'Načítám album…');
    note.setAttribute('role', 'status');
    refresh();
    body.append(bar, info, grid, note);
    (camera.disabled ? body.closest('.atc-pn') : camera).focus({ preventScroll: true });
    try {
      const rows = await listShots(ctx);
      if (ticket !== version || !valid()) return;
      const used = rows.reduce((sum, item) => sum + item.bytes, 0);
      count.textContent += ' · ' + rows.length + '/' + LIMIT;
      note.textContent = rows.length
        ? (used / 1048576).toLocaleString('cs-CZ', { maximumFractionDigits: 1 }) + ' z ' +
          (MAX_BYTES / 1048576) + ' MB · Kliknutím otevřeš originál.'
        : 'Zatím tu nemáš žádné záběry. Fotky z alba si můžeš vystavit doma.';
      for (const item of rows) {
        const tile = button('', () => detail(item), 'st-tile');
        const image = el('img');
        image.alt = '';
        image.loading = 'lazy';
        image.src = url(item.poster);
        tile.append(image, el('span', '', item.title));
        grid.append(tile);
      }
    } catch {
      if (ticket === version) note.textContent = 'Album není dostupné. Nový záběr si můžeš rovnou stáhnout.';
    }
  }

  async function detail(item) {
    clear();
    const ticket = version;
    const back = button('Zpět do alba', list);
    const bar = el('div', 'st-bar');
    const note = el('p', 'st-note', 'Načítám originál…');
    note.setAttribute('role', 'status');
    const actions = el('div', 'st-actions');
    const preview = el('div', 'st-detail');
    bar.append(back, el('strong', '', item.title));
    body.append(bar, preview, note, actions);
    back.focus();
    let file;
    try { file = await original(ctx, item); } catch { /* the thumbnail still identifies the entry */ }
    if (ticket !== version || !valid()) return;
    if (file) {
      const src = url(file);
      const media = el(item.kind === 'video' ? 'video' : 'img');
      if (item.kind === 'video') {
        player = media;
        media.controls = media.playsInline = media.muted = true;
      } else media.alt = item.title;
      media.src = src;
      preview.append(media);
      actions.append(download(file, src, item.createdAt));
      note.textContent = item.width + ' × ' + item.height + (item.kind === 'photo' ? ' · Fotku můžeš vystavit doma.' : ' · Bez zvuku');
    } else note.textContent = 'Originál není dostupný.';
    const remove = button('Smazat', () => {
      const cancel = button('Ponechat', () => {
        confirm.replaceWith(remove);
        remove.focus();
      });
      const confirm = el('div', 'st-actions');
      const yes = button('Trvale smazat', async () => {
        if (!valid() || ticket !== version) return;
        yes.disabled = cancel.disabled = true;
        try {
          await deleteShot(ctx, owner, item.id);
          if (ticket === version && valid()) list();
        } catch {
          note.textContent = 'Smazání se nezdařilo.';
          yes.disabled = cancel.disabled = false;
        }
      }, 'st-danger');
      confirm.append(cancel, yes);
      remove.replaceWith(confirm);
      cancel.focus();
    });
    actions.append(remove);
  }
  list();
  return { dispose: clear, refresh };
}
