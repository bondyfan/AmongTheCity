import { roomField, contact, pool, daylight } from '../../indoor-light/field.js';
import { LEVEL } from './layout.js';
import { material, METAL, SIGN } from './materials.js';

// One indexed mesh per room. Position, light atlas and collision boxes all use
// reception coordinates, even when furniture is placed in mirrored room axes.
export function makeBatch(T, root) {
  const field = roomField(28, -11.5, 54, 18.5, 2, 8);
  const lights = new Float32Array(11).fill(1);
  const dusk = {value: 0};
  const paint = material(T, field, lights, dusk);
  const solids = [], switches = [], shapes = {
    box: new T.BoxGeometry(), ball: new T.SphereGeometry(.5, 10, 6),
    pot: new T.CylinderGeometry(.5, .34, 1, 12), rod: new T.CylinderGeometry(.5, .5, 1, 8),
    leaf: new T.OctahedronGeometry(.5), cushion: cushion(T),
    ring: new T.TorusGeometry(.45, .05, 6, 32),
  };
  const vec = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler();
  const axis = new T.Vector3(0, 1, 0), tint = new T.Color();
  let seed = 81;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;

  function zone(id, name, x0 = 0, z0 = 0, side = 1) {
    const xyz = [], normal = [], color = [], style = [], uv = [], index = [];
    const X = u => x0 + u * side;
    function put(shape, u, y, v, w, h, d, col, kind = 0, rot, rise = 0) {
      const g = shapes[shape], a = g.attributes, offset = xyz.length / 3;
      tint.setHex(col);
      if (rot !== q) rot ? q.setFromEuler(e.set(...rot)) : q.identity();
      for (let i = 0; i < a.position.count; i++) {
        vec.fromBufferAttribute(a.position, i);
        vec.set(vec.x*w, vec.y*h + (vec.y+.5)*vec.x*rise, vec.z*d).applyQuaternion(q);
        xyz.push(X(u + vec.x), y + vec.y, z0 + v + vec.z);
        vec.fromBufferAttribute(a.normal, i);
        vec.set(vec.x/w, vec.y/h, vec.z/d).normalize().applyQuaternion(q);
        normal.push(side * vec.x, vec.y, vec.z);
        color.push(tint.r, tint.g, tint.b);
        // Only the wide, upright faces carry text. Other faces are brass.
        const edge = kind >= SIGN && (w < d ? Math.abs(vec.x) : Math.abs(vec.z)) < .5;
        style.push(edge ? METAL : kind, id);
        // Keep lettering legible on either side of the hallway.
        uv.push(side > 0 ? a.uv.getX(i) : 1 - a.uv.getX(i), a.uv.getY(i));
      }
      const idx = g.index?.array;
      for (let i = 0; i < (idx?.length ?? a.position.count); i += 3) {
        const b = side > 0 ? i+1 : i+2, c = side > 0 ? i+2 : i+1;
        index.push(offset + (idx ? idx[i] : i), offset + (idx ? idx[b] : b), offset + (idx ? idx[c] : c));
      }
    }
    function rod(x,y,z, a,b,c, width,col,kind) {
      vec.set(a-x, b-y, c-z);
      const length = vec.length();
      q.setFromUnitVectors(axis, vec.normalize());
      put('rod',(x+a)/2,(y+b)/2,(z+c)/2,width,length,width,col,kind,q);
    }
    function obstacle(u, v, w, d, y0, y1) {
      const x = X(u), z = z0 + v;
      solids.push({x0:x-w/2, x1:x+w/2, z0:z-d/2, z1:z+d/2, y0, y1});
      if (y0 < .1 || Math.abs(y0 - LEVEL) < .1) {
        contact(field.paint, {u:x, v:z, w:w/2, d:d/2}, +(y0 > 3), y1-y0 > 1.25);
      }
    }
    function box(...args) { put('box', ...args); }
    function block(x,y,z,w,h,d,col,kind) {
      box(x,y,z,w,h,d,col,kind);
      obstacle(x,z,w,d,y-h/2,y+h/2);
    }
    function rake(a,b,z,d,bottom,left,right,col) {
      const h=(left+right)/2-bottom;
      put('box',(a+b)/2,bottom+h/2,z,b-a,h,d,col,0,null,right-left);
      obstacle((a+b)/2,z,b-a,d,bottom,Math.max(left,right));
    }
    function light(u,y,v,power = 1,w = .08,d = .08) {
      pool(field.paint, {u:X(u),v:z0+v,w,d,power,n:+(y > LEVEL)});
    }
    function sun(u,y,v,w,d) {
      daylight(field.paint,{u:X(u),v:z0+v,w,d},+(y > LEVEL));
    }
    function toggle(u,y,v) { switches.push({id,x:X(u),y,z:z0+v}); }
    function finish() {
      const g = new T.BufferGeometry();
      for (const [k,a,n] of [['position',xyz,3],['normal',normal,3],['color',color,3],['finish',style,2],['uv',uv,2]]) {
        g.setAttribute(k, new T.Float32BufferAttribute(a,n));
      }
      g.setIndex(index);
      const obj = new T.Mesh(g, paint);
      obj.name = name;
      root.add(obj);
    }
    return { put, box, block, rake, obstacle, rod, light, sun, toggle, random, finish };
  }
  function dispose() {
    for (const g of Object.values(shapes)) g.dispose();
    for (const mesh of root.children) mesh.geometry.dispose();
    paint.dispose();
    root.clear();
    root.removeFromParent();
  }
  return {zone, lights, dusk, switches, solids, dispose};
}

// Soft-edged cushions and folded duvets, with a lightly crowned top.
function cushion(T) {
  const g = new T.BoxGeometry(1,1,1,5,3,5);
  const p = g.attributes.position;
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const rim = x*x+z*z;
    p.setXYZ(i, x*(1-.38*y*y-.24*z*z), y*(1.15-.56*rim), z*(1-.38*y*y-.24*x*x));
  }
  g.computeVertexNormals();
  return g;
}
