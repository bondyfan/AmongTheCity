import { BufferGeometry, Color, Float32BufferAttribute, Int16BufferAttribute, Vector3 } from 'three';

export const PAINT = 0, PLASTER = 1, STONE = 2, ZINC = 3, CLAY = 4, PANEL = 5, LAMP = 6, BASE = 7;
const tint = new Color();

// One indexed batch per building. Coordinates in each elevation are metres
// right, up from the foundation and out from the actual exterior wall.
export class Masonry {
  positions = [];
  colors = [];
  surface = [];
  indices = [];
  profile = [];

  face(a, b, c, d, hex, finish = PAINT, gain = 1, top = gain, opening = null) {
    const start = this.positions.length / 3;
    const { x, z, ux, uz, base, phase } = this.edge;
    tint.setHex(hex);
    for (const [u, y, depth] of [a, b, c, d]) {
      this.positions.push(x + ux*u - uz*depth, base + y, z + uz*u + ux*depth);
      const k = this.positions.length/3 - start <= 2 ? gain : top;
      this.colors.push(tint.r*k, tint.g*k, tint.b*k);
      this.surface.push(u + phase, y, depth, finish);
      // Signed millimetres. On solid pieces these are distances to the
      // four edges. Plaster follows the opening across separate wall pieces.
      if (opening) {
        this.profile.push(Math.round((u-opening.u)*1000), Math.round((y-opening.low)*1000),
          Math.round(opening.p.hx*1000), Math.round((opening.high-y)*1000));
      } else if (finish===PLASTER || finish===CLAY || finish===ZINC || finish===LAMP) {
        this.profile.push(0,0,0,0);
      } else {
        this.profile.push(Math.min(32767,Math.round((u-a[0])*1000)),
          Math.round((y-a[1])*1000), Math.min(32767,Math.round((c[0]-u)*1000)),
          Math.round((c[1]-y)*1000));
      }
    }
    this.indices.push(start, start+1, start+2, start, start+2, start+3);
  }

  panel(l, r, low, high, depth, ...args) {
    if (r-l < .001 || high-low < .001) return;
    this.face([l,low,depth],[r,low,depth],[r,high,depth],[l,high,depth],...args);
  }

  box(x, y, z, width, height, depth, hex, finish = PAINT, k = 1) {
    const l=x-width/2, r=x+width/2, b=y-height/2, t=y+height/2, f=z+depth/2, a=z-depth/2;
    const A=[l,b,f], B=[r,b,f], C=[r,t,f], D=[l,t,f];
    const E=[l,b,a], F=[r,b,a], G=[r,t,a], H=[l,t,a];
    this.face(A,B,C,D,hex,finish,k*.93,k);
    this.face(F,E,H,G,hex,finish,k*.68);
    this.face(E,A,D,H,hex,finish,k*.8);
    this.face(B,F,G,C,hex,finish,k*.8);
    this.face(D,C,G,H,hex,finish,k);
    this.face(E,F,B,A,hex,finish,k*.54);
  }

  pipe(from, to, radius, hex, finish = ZINC, sides = 10) {
    const start = new Vector3(...from), end = new Vector3(...to);
    const axis = end.clone().sub(start).normalize();
    const u = new Vector3(0,0,1).cross(axis).normalize();
    const v = axis.clone().cross(u);
    let a,b;
    for (let i=0; i<=sides; i++) {
      const t = i*Math.PI*2/sides;
      const p = u.clone().multiplyScalar(radius*Math.cos(t)).addScaledVector(v,radius*Math.sin(t));
      const c = start.clone().add(p).toArray(), d = end.clone().add(p).toArray();
      if (i) this.face(a,c,d,b,hex,finish);
      a=c; b=d;
    }
  }

  geometry() {
    const geo = new BufferGeometry();
    geo.setIndex(this.indices);
    geo.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geo.setAttribute('color',new Float32BufferAttribute(this.colors,3));
    geo.setAttribute('surface',new Float32BufferAttribute(this.surface,4));
    geo.setAttribute('profile',new Int16BufferAttribute(this.profile,4));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
}
