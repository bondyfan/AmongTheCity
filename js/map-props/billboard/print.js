import { ShapeUtils, Vector2 } from 'three';

// Original display capitals on a ten-unit baseline. Inner contours cut
// through to the paper. Keeping the accents separate lets narrow Í fit too.
const bowl = [0,0, 5.7,0, 7.3,.5, 8,2, 8,4.4, 7.3,5.9, 5.7,6.4];
const counter = [2.4,2, 5,2, 5.6,2.5, 5.6,3.8, 5,4.4, 2.4,4.4];
const type = {
  A:[[0,10, 2.9,0, 5.9,0, 8.8,10, 6.3,10, 5.8,8, 3,8, 2.5,10], [3.4,6, 4.4,2.4, 5.4,6]],
  B:[[0,0, 6,0, 7.5,.7, 8,2, 8,3.7, 7,4.8, 8.2,6, 8.2,8, 7.6,9.3, 6,10, 0,10],
    [2.4,2, 5,2, 5.6,2.4, 5.6,3.5, 5,3.9, 2.4,3.9],
    [2.4,5.8, 5,5.8, 5.8,6.3, 5.8,7.5, 5,8, 2.4,8]],
  C:[[8,3.7, 5.5,3.7, 5.5,2.8, 4.9,2.1, 3,2.1, 2.4,2.8, 2.4,7.2, 3,7.9, 4.9,7.9, 5.5,7.2,
    5.5,6.3, 8,6.3, 8,8, 7.2,9.4, 5.6,10, 2.4,10, .8,9.4, 0,8, 0,2, .8,.6, 2.4,0, 5.6,0, 7.2,.6, 8,2]],
  D:[[0,0, 4.9,0, 6.7,.5, 7.6,1.5, 8,3, 8,7, 7.6,8.5, 6.7,9.5, 4.9,10, 0,10],
    [2.4,2.1, 4.4,2.1, 5.5,3, 5.5,7, 4.4,7.9, 2.4,7.9]],
  E:[[0,0, 7.2,0, 7.2,2.1, 2.4,2.1, 2.4,3.95, 6.6,3.95, 6.6,6, 2.4,6, 2.4,7.9, 7.2,7.9, 7.2,10, 0,10]],
  H:[[0,0, 2.4,0, 2.4,3.9, 5.6,3.9, 5.6,0, 8,0, 8,10, 5.6,10, 5.6,6.1, 2.4,6.1, 2.4,10, 0,10]],
  I:[[0,0, 2.5,0, 2.5,10, 0,10]],
  K:[[0,0, 2.4,0, 2.4,4, 5.6,0, 8.5,0, 4.8,4.5, 8.7,10, 5.6,10, 3.2,6.4, 2.4,7.3, 2.4,10, 0,10]],
  L:[[0,0, 2.4,0, 2.4,7.8, 7,7.8, 7,10, 0,10]],
  M:[[0,0, 3,0, 5,5, 7,0, 10,0, 10,10, 7.6,10, 7.6,4.1, 5.8,8.6, 4.2,8.6, 2.4,4.1, 2.4,10, 0,10]],
  N:[[0,0, 2.4,0, 5.9,5.8, 5.9,0, 8.2,0, 8.2,10, 5.8,10, 2.3,4.3, 2.3,10, 0,10]],
  O:[[0,2.5, .6,1, 2,0, 6,0, 7.4,1, 8,2.5, 8,7.5, 7.4,9, 6,10, 2,10, .6,9, 0,7.5],
    [2.5,2.9, 3.2,2.1, 4.8,2.1, 5.5,2.9, 5.5,7.1, 4.8,7.9, 3.2,7.9, 2.5,7.1]],
  P:[[...bowl, 2.4,6.4, 2.4,10, 0,10],counter],
  R:[[...bowl, 8.4,10, 5.5,10, 3.1,6.4, 2.4,6.4, 2.4,10, 0,10],counter],
  S:[[7.9,3, 5.5,3, 5,2, 3,2, 2.5,2.6, 2.5,3.2, 3,3.6, 6.7,4.6, 8,5.9, 8,8.2, 7,9.5, 5.9,10,
    2.1,10, .7,9.3, 0,8, 0,7, 2.5,7, 3,8, 5,8, 5.5,7.5, 5.5,6.7, 5,6.3, 1.3,5.3, 0,4, 0,1.9, 1,.5,
    2.1,0, 5.8,0, 7.2,.8, 7.9,2]],
  T:[[0,0, 8,0, 8,2.2, 5.25,2.2, 5.25,10, 2.75,10, 2.75,2.2, 0,2.2]],
  U:[[0,0, 2.5,0, 2.5,7, 3.2,7.9, 4.8,7.9, 5.5,7, 5.5,0, 8,0, 8,7.5, 7.4,9, 6,10, 2,10, .6,9, 0,7.5]],
  V:[[0,0, 2.6,0, 4.45,7, 6.3,0, 8.9,0, 6,10, 2.9,10]],
  Y:[[0,0, 2.7,0, 4.4,4, 6.1,0, 8.8,0, 5.65,6.3, 5.65,10, 3.15,10, 3.15,6.3]],
  Z:[[0,0, 7.8,0, 7.8,2, 3,7.9, 7.8,7.9, 7.8,10, 0,10, 0,8, 4.8,2.1, 0,2.1]],
};

// Everything on one sheet occupies one plane. Each ink shape cuts its own
// outline out of its parent, so even at Czech map coordinates 100 km from
// the origin the words cannot fight with their background in the depth buffer.
export class Ink {
  constructor(color, path) {
    this.color = color;
    this.ring = [];
    for (let i=0; i<path.length; i+=2) this.ring.push(new Vector2(path[i], path[i+1]));
    this.children = [];
  }
  shape(color, ...path) {
    const child = new Ink(color, path);
    this.children.push(child);
    return child;
  }
  rect(color, x, y, w, h) {
    return this.shape(color, x,y, x+w,y, x+w,y+h, x,y+h);
  }
  disc(color, x, y, w, h = w, n = 16) {
    const path = [];
    for (let i=0; i<n; i++) {
      const a = i * Math.PI * 2/n;
      path.push(x + Math.cos(a)*w, y + Math.sin(a)*h);
    }
    return this.shape(color, ...path);
  }
  text(color, word, x, y, width, height, lean = 0, gap = 1.55) {
    const letters = Array.from(word, ch => {
      const [letter,accent] = ch.normalize('NFD');
      const glyph = type[letter];
      const w = ch === ' ' ? 3.5 : Math.max(...glyph[0].filter((_,i) => i%2 === 0));
      return { glyph, accent, w };
    });
    const sx = width / (letters.reduce((sum,g) => sum + g.w + gap, 0) - gap);
    for (const {glyph,accent,w} of letters) {
      if (glyph) {
        const path = coords => coords.map((v,i) => i%2 ? y+v*height/10 : x+sx*(v+lean*(10-coords[i+1])));
        const face = this.shape(color, ...path(glyph[0]));
        for (const hole of glyph.slice(1)) face.shape(this.color, ...path(hole));
        if (accent) {
          const a = w/2;
          this.shape(color, ...path(accent === '\u030c'
            ? [a-3,-2.9,a-1.1,-2.9,a,-2,a+1.1,-2.9,a+3,-2.9,a+1,-.7,a-1,-.7]
            : [a-1.4,-.7,a,-2.9,a+2.9,-2.9,a+.6,-.7]));
        }
      }
      x += sx*(w+gap);
    }
  }
  // Triangulate once per design and worker. Save coordinates in the same
  // order as a front-facing TriSink triangle after the Y axis is inverted.
  plates(out = []) {
    const holes = this.children.map(p => p.ring);
    const faces = ShapeUtils.triangulateShape(this.ring, holes);
    const points = this.ring.concat(...holes);
    const triangles = [];
    for (const [i,j,k] of faces) {
      const a = points[i], b = points[k], c = points[j];
      // Earcut can leave a zero area sliver along an italic stem.
      if ((b.y-a.y)*(c.x-a.x) - (b.x-a.x)*(c.y-a.y) > 1e-8) triangles.push(a,b,c);
    }
    out.push({ color: this.color, triangles });
    for (const child of this.children) child.plates(out);
    return out;
  }
}
