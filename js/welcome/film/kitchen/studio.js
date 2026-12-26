import * as T from 'three';

export const tau = Math.PI * 2;
export const clamp = x => Math.max(0, Math.min(1, x));
export const mix = (a, b, k) => a + (b - a) * k;
export function ease(t, a, b) {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
}

export function group(parent, name, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// Bake a grazing window highlight into the close-up cooking props.
// One indexed, vertex-coloured mesh per rigid part, including all its details.
export function studio(mobile) {
  const resources = new Set();
  const own = obj => { resources.add(obj); return obj; };
  const paint = options => own(new T.MeshBasicMaterial({ fog:false, toneMapped:false, ...options }));
  const solid = paint({ vertexColors:true });
  const surfaces=new Map();
  function texture(size,pixels,repeat=false) {
    const map=own(new T.DataTexture(pixels,size,size));
    if(repeat) map.wrapS=map.wrapT=T.RepeatWrapping;
    map.generateMipmaps=true;
    map.magFilter=T.LinearFilter;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.needsUpdate=true;
    return map;
  }
  const quality = mobile ? 10 : 14;
  const ball = new T.SphereGeometry(1, quality, quality - 4);
  const bead = new T.SphereGeometry(1, 8, 6);
  const box = new T.BoxGeometry();
  const can = new T.CylinderGeometry(1, 1, 1, quality);
  const matrix = new T.Matrix4(), normal = new T.Matrix3(), rot = new T.Quaternion();
  const pos = new T.Vector3(), n = new T.Vector3(), scale = new T.Vector3();
  const angles = new T.Euler(), colour = new T.Color();
  const noRotation = [0,0,0], full = [1,1,1];

  function mesh(parent, name, geometry, material = solid) {
    const part = new T.Mesh(own(geometry), material);
    part.name = name;
    parent.add(part);
    return part;
  }

  function batch(parent, name, build, illumination, finish) {
    const xyz = [], rgb = [], normals = [], indices = [], uv=[];
    function add(shape, color, at, size = full, rotation = noRotation, gloss = 0) {
      const first = xyz.length / 3;
      const { position, normal:ns } = shape.attributes;
      rot.setFromEuler(angles.set(...rotation));
      matrix.compose(pos.fromArray(at), rot, scale.fromArray(size));
      normal.getNormalMatrix(matrix);
      colour.set(color);
      for (let i = 0; i < position.count; i++) {
        pos.fromBufferAttribute(position, i).applyMatrix4(matrix);
        n.fromBufferAttribute(ns, i).applyMatrix3(normal).normalize();
        xyz.push(pos.x, pos.y, pos.z);
        normals.push(n.x, n.y, n.z);
        if(finish) finish.project(uv,pos,n);
        const sun = Math.max(0, .36*n.x + .68*n.y - .634*n.z);
        const rim = Math.pow(Math.max(0,.65*n.x+.39*n.y-.65*n.z),6);
        const bounce = .233 + .092*n.y - .056*n.z;
        const spec = gloss * Math.max(0, .842*n.x + .487*n.y - .231*n.z) ** 22;
        const exposure = illumination ? illumination(pos,n) : 1;
        rgb.push(
          (colour.r * (bounce + 1.95*sun + 1.3*rim) + spec + .21*rim) * exposure,
          (colour.g * (bounce + 1.28*sun + .97*rim) + spec*.79 + .112*rim) * exposure,
          (colour.b * (bounce*1.14 + .72*sun + .45*rim) + spec*.46 + .036*rim) * exposure);
      }
      const idx = shape.index;
      for (let j = 0; j < (idx?.count ?? position.count); j++) indices.push(first + (idx ? idx.getX(j) : j));
    }
    function tube(color, path, radius, sides = 6) {
      const points = path.map(p => new T.Vector3(...p));
      const curve = points.length === 2 ? new T.LineCurve3(...points) : new T.CatmullRomCurve3(points);
      add(new T.TubeGeometry(curve, points.length === 2 ? 1 : points.length*3, radius, sides), color, noRotation);
    }
    build({
      tube, add,
      oval: (c,p,s,r,g) => add(ball,c,p,s,r,g),
      dot: (c,p,s,r,g) => add(bead,c,p,s,r,g),
      box: (c,p,s,r,g) => add(box,c,p,s,r,g),
      can: (c,p,r,h,a,g) => add(can,c,p,[r,h,r],a,g),
      ring: (c,p,r,w,a=[Math.PI/2,0,0],g=0,steps=24) =>
        add(new T.TorusGeometry(r,w,6,steps),c,p,full,a,g),
      lathe: (c,p,profile,g=0,steps=32) =>
        add(new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),steps),c,p,full,noRotation,g),
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    geometry.setIndex(indices);
    if(finish) {
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      if(!surfaces.has(finish.map)) surfaces.set(finish.map,paint({vertexColors:true,map:finish.map}));
      return mesh(parent,name,geometry,surfaces.get(finish.map));
    }
    return mesh(parent,name,geometry);
  }

  // Shared soft falloff for contact shadows and translucent steam.
  const pixels = new Uint8Array(64*64*4).fill(255);
  for (let i=0; i<4096; i++) {
    const x=(i%64-31.5)/32, y=((i>>6)-31.5)/32;
    pixels[i*4+3]=255*Math.max(0,1-x*x-y*y)**2;
  }
  const fade = own(new T.DataTexture(pixels,64,64));
  fade.magFilter = fade.minFilter = T.LinearFilter;
  fade.needsUpdate = true;
  const plane = new T.PlaneGeometry();
  const umbra = paint({ color:0x401e20, map:fade, transparent:true, opacity:.55, depthWrite:false });
  function shadow(parent,x,y,z,w,d) {
    const m=mesh(parent,'contact',plane,umbra);
    m.position.set(x,y,z);
    m.scale.set(w,d,1);
    m.rotation.x=-Math.PI/2;
    return m;
  }
  function dispose() {
    resources.forEach(o => o.dispose());
    resources.clear();
  }
  return { batch, mesh, paint, texture, shadow, plane, fade, dispose, mobile };
}
