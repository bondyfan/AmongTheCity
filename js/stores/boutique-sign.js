import * as T from 'three';

export function storeColors(name) {
  const [ink, paper, velvet] = {
    'New Yorker': ['#191a1e', '#fff9ec', 0x783744],
    'H&M': ['#b1132e', '#fff9f0', 0x864253],
    KiK: ['#bd202c', '#fffefa', 0x983245],
    Pepco: ['#153d70', '#fff8ec', 0x25516e],
    'Takko Fashion': ['#f3c43f', '#232322', 0x525048],
    Sinsay: ['#f6efe7', '#202021', 0x46534d],
    'C&A': ['#fff9ed', '#173050', 0x2f4360],
  }[name];
  return { ink, paper, velvet };
}
export function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
export function lettering(label, ink, paper, size = 85) {
  return paint(768, 160, (g, w, h) => {
    g.fillStyle = paper;
    g.fillRect(0, 0, w, h);
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 ' + size + 'px Arial, sans-serif';
    g.fillText(label, w / 2, h / 2 + 5, w - 39);
  });
}
