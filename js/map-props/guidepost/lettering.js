// Five rows of bit masks per capital. Combine vertical strokes first, then
// join adjacent columns of the same height into single quads. No font or
// canvas is needed when a tile is meshed off the main thread.
const rows = {
  A:'25755', B:'65656', C:'34443', D:'65556', E:'74647', F:'74644', G:'34553',
  H:'55755', I:'11111', J:'11152', K:'55655', L:'44447', M:[17,27,21,17,17],
  N:[9,13,15,11,9], O:'25552', P:'65644', Q:[6,9,9,10,5], R:'65655',
  S:'34216', T:'72222', U:'55552', V:[17,17,10,10,4], W:[17,17,21,27,17],
  X:'55255', Y:'55222', Z:'71247',
  0:'75557', 1:'13111', 2:'61247', 3:'71216', 4:'55711', 5:'74616',
  6:'34752', 7:'71122', 8:'25252', 9:'25716',
  '-':'00700', '.':'00001', ',':'00012', ':':'01010', '/':'11244',
  '(':'12221', ')':'21112', "'":'11000', '"':'55000', '_':'00007', ' ':'00000',
};

function strokes(bits) {
  const width = Math.max(1, ...Array.from(bits, n => (+n).toString(2).length));
  const boxes = [];
  for (let x = 0; x < width; x++) {
    const mask = 1 << (width - 1 - x);
    for (let top = 0; top < 5; top++) {
      if (!(bits[top] & mask)) continue;
      let end = top + 1;
      while (end < 5 && (bits[end] & mask)) end++;
      const last = boxes.find(b => b[2] === x && b[1] === 5-end && b[3] === 5-top);
      if (last) last[2]++;
      else boxes.push([x, 5-end, x+1, 5-top]);
      top = end - 1;
    }
  }
  return { width, boxes };
}
const font = Object.fromEntries(Object.entries(rows).map(([c, bits]) => [c, strokes(bits)]));

// Keep accents above the capitals. Coordinates are in the same grid as
// the glyph, measured from its horizontal centre and from the baseline.
const accents = {
  '\u0301': [[-.65,5.45,.35,6.1], [.1,6,1.1,6.65]],
  '\u030c': [[-1.5,6,-.5,6.7], [-.5,5.4,.5,6.1], [.5,6,1.5,6.7]],
  '\u030a': [[-1.15,5.45,1.15,5.9], [-1.15,6.55,1.15,7], [-1.15,5.9,-.35,6.55], [.35,5.9,1.15,6.55]],
  '\u0308': [[-1.45,5.6,-.45,6.5], [.45,5.6,1.45,6.5]],
};

function line(text) {
  const boxes = [];
  let u = 0;
  for (const char of text) {
    const [base, accent, extra] = char.normalize('NFD');
    const g = font[base];
    if (!g || extra || (accent && !accents[accent])) return null;
    for (const [a,b,c,d] of g.boxes) boxes.push([u+a,b,u+c,d]);
    if (accent) {
      const centre = u + g.width/2;
      for (const [a,b,c,d] of accents[accent]) boxes.push([centre+a,b,centre+c,d]);
    }
    u += g.width + 1;
  }
  return { width: u-1, boxes };
}

// No truncation: a partial place name can identify the wrong place. Fit
// whole words on two lines, or use the surveyed reference if available.
export function labelLines(meta, pitch = 0) {
  for (const value of [meta?.name, meta?.ref]) {
    if (typeof value !== 'string' || value.length > 40) continue;
    const text = value.normalize('NFC').trim().toUpperCase()
      .replace(/\s+/g,' ').replace(/[–‑]/g,'-').replace(/[„“”]/g,'"');
    if (!text || !/[\p{L}\d]/u.test(text)) continue;
    const whole = line(text);
    if (!whole) continue;
    if (whole.width <= 46 && whole.width*pitch <= .59) return [whole];
    let best = whole.width, lines = [whole];
    for (let i = 1; i < text.length - 1; i++) {
      if (text[i] !== ' ' && text[i-1] !== '-') continue;
      const a = line(text.slice(0,i).trim()), b = line(text.slice(i).trim());
      const width = Math.max(a.width, b.width);
      if (width < best) { best = width; lines = [a,b]; }
    }
    if (best <= 70 && best*pitch <= .7) return lines;
  }
  return [];
}

export function lettering(rect, lines, pitch) {
  if (!lines.length) {
    rect(-.014,.011,.014,.069);
    rect(-.014,.082,.014,.107);
    return;
  }
  const step = Math.max(pitch, Math.min(lines.length === 2 ? .012 : .016, .59 / Math.max(...lines.map(l => l.width))));
  const rise = lines.length === 2 ? .0105 : .016;
  for (let i=0; i<lines.length; i++) {
    const { width, boxes } = lines[i];
    const y = lines.length === 2 ? .046 - i*.082 : -.017;
    for (const [a,b,c,d] of boxes)
      rect((a-width/2)*step, y+b*rise, (c-width/2)*step, y+d*rise);
  }
}
