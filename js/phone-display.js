// The local glass has fewer pixels than the interactive panel. Reflow just
// the visible labels, never serialise the DOM, forms or a player's account.
const W = 264, H = 552;
const symbols = {
  route: 'M6 4l12 6-12 9 2-8z', story: 'M3 5q5-2 9 1q4-3 9-1v14q-4-2-9 1q-5-3-9-1zM12 6v14',
  messages: 'M6 4h12q4 0 4 4v6q0 4-4 4h-7l-6 4 1-4q-4 0-4-4V8q0-4 4-4zM7 11h.2M12 11h.2M17 11h.2',
  contacts: 'M8 9a4 4 0 1 1 8 0a4 4 0 1 1-8 0M4 20a8 6 0 0 1 16 0',
  tickets: 'M2 5h20v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6zM15 5v14',
  bank: 'M2 9l10-6 10 6zM5 11v7M12 11v7M19 11v7M2 21h20',
};

function box(g, x, y, w, h, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

function label(g, text, x, y, size, width, color = '#fff') {
  g.fillStyle = color;
  g.font = '650 ' + size + 'px system-ui, sans-serif';
  g.fillText(text, x, y, width);
}

function visible(node, bounds) {
  const r = node.getBoundingClientRect();
  return r.width && r.bottom > bounds.top && r.top < bounds.bottom;
}

function launcher(g, body, bounds, clock) {
  label(g, clock, 132, 85, 66, 222);
  const notice = body.querySelector('.ph-notice strong');
  const alert = notice && visible(notice, bounds);
  if (alert) {
    box(g, 9, 134, 246, 54, 18, '#102534dc');
    label(g, notice.textContent, 132, 160, 21, 220);
  }
  const top = alert ? 201 : 136;
  box(g, 9, top, 246, 524 - top, 22, '#0f1b30df');
  let i = 0;
  for (const app of body.querySelectorAll('.ph-app')) {
    if (!visible(app, bounds)) continue;
    const tile = app.querySelector('.ph-icon'), name = app.querySelector('.ph-label').textContent;
    const x = 53 + (i % 3) * 79, y = top + 44 + Math.floor(i / 3) * 104;
    box(g, x - 28, y - 28, 56, 56, 16, getComputedStyle(tile).getPropertyValue('--tile').trim() || '#2976bc');
    const path = symbols[app.dataset.app] || tile.querySelector('path')?.getAttribute('d');
    if (path) {
      g.save();
      g.translate(x - 18, y - 18);
      g.scale(1.5, 1.5);
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.lineJoin = g.lineCap = 'round';
      g.stroke(new Path2D(path));
      g.restore();
    } else label(g, name[0], x, y, 34, 48);
    if (tile.classList.contains('ph-missed')) box(g, x + 17, y - 31, 16, 16, 8, '#ff6154');
    label(g, name, x, y + 44, 18, 74);
    if (++i === 9) break;
  }
}

// Mirror the call on both the hand and dashboard glass. Keep the two
// choices in the same order and colours even at instrument-panel size.
function incoming(g, body) {
  // The thumb rests across the bottom third of the handheld glass.
  const mounted = !!body.closest('.ph-mounted');
  const avatar = mounted ? 198 : 141, icons = mounted ? 416 : 281;
  label(g, body.querySelector('.kb-status').textContent, 132, mounted ? 94 : 64, 24, 226);
  box(g, 84, avatar - 48, 96, 96, 48, '#aaffdf');
  label(g, body.querySelector('.kb-avatar').textContent, 132, avatar, 50, 80, '#0c2032');
  label(g, body.querySelector('strong').textContent, 132, mounted ? 290 : 217, 40, 226);
  for (const [i, button] of body.querySelectorAll('.kb-action').entries()) {
    const x = i ? 193 : 71;
    box(g, x - 34, icons - 34, 68, 68, 34, i ? '#e14753' : '#20b277');
    g.save();
    g.translate(x, icons);
    if (i) g.rotate(.75 * Math.PI);
    g.scale(1.5, 1.5);
    g.translate(-12, -12);
    g.fillStyle = '#fff';
    g.fill(new Path2D(button.querySelector('path').getAttribute('d')));
    g.restore();
    label(g, button.getAttribute('aria-label'), x, icons + 56, 21, 112);
  }
}

function application(g, body, bounds, title) {
  label(g, title, 132, 77, 36, 228);
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  let y = 110, node;
  while ((node = walker.nextNode()) && y < 483) {
    const parent = node.parentElement, text = node.nodeValue.trim();
    if (!text || parent.closest('[aria-hidden=true], [hidden], script, style, textarea, select, svg, .ph-avatar') ||
        !visible(parent, bounds)) continue;
    const action = parent.closest('button');
    const strong = parent.matches('strong, b, h2, h3, .kb-clock');
    const size = strong ? 26 : 21;
    g.font = '650 ' + size + 'px system-ui';
    let line = '';
    for (const word of text.split(/\s+/)) {
      if (line && g.measureText(line + ' ' + word).width > 220) {
        label(g, line, 132, y + 16, size, 226, strong ? '#90f7db' : '#f1f6fc');
        y += size + 4;
        if (y > 486) return;
        line = '';
      }
      line += (line ? ' ' : '') + word;
    }
    if (action) box(g, 13, y, 238, 36, 12, action.classList.contains('kb-no') ? '#a13145' : '#177268');
    label(g, line, 132, y + 17, size, 226, strong ? '#90f7db' : '#fff');
    y += size + 19;
  }
}

export function localDisplay(panel) {
  let canvas, dirty = true, version = 0;
  const invalidate = () => { dirty = true; };
  panel.body.addEventListener('scroll', invalidate, { passive: true });
  return {
    invalidate,
    get version() { return version; },
    read(screen) {
      if (!panel.isOpen || !screen) return null;
      if (!dirty) return canvas;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
      }
      const g = canvas.getContext('2d');
      const home = panel.card.classList.contains('ph-launcher');
      const clock = panel.card.querySelector('.ph-time').textContent;
      const bounds = panel.body.getBoundingClientRect();
      const bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, home ? '#2e5779' : '#18344c');
      if (home) bg.addColorStop(.4, '#a97d72');
      bg.addColorStop(1, '#071528');
      box(g, 0, 0, W, H, 36, bg);
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      box(g, 92, 9, 80, 21, 11, '#030508');
      label(g, '5G', 205, 21, 15, 30);
      box(g, 221, 15, 20, 10, 3, '#fff');
      if (home) launcher(g, panel.body, bounds, clock);
      else {
        label(g, clock, 48, 21, 17, 64);
        if (screen.call && screen.ringing) incoming(g, panel.body);
        else application(g, panel.body, bounds, screen.title);
      }
      box(g, 91, 534, 82, 6, 3, '#eaf3ff');
      dirty = false;
      version++;
      return canvas;
    },
  };
}
