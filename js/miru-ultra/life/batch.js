import * as THREE from 'three';
import { FRONTAGE, reflectionU } from '../../miru-reflections.js';

// Metres along the surveyed wall, height above its footing, depth into the room.
// The two lots wind the same way. In particular, negative depth is pavement.
export function edge(plan, i) {
  const [x, z] = plan.ring[i],
    b = plan.ring[(i + 1) % plan.ring.length];
  const len = Math.hypot(b[0] - x, b[1] - z);
  const c = (b[0] - x) / len,
    s = (b[1] - z) / len;
  return {
    x,
    z,
    len,
    c,
    s,
    y: plan.y0,
    yaw: Math.atan2(-s, c),
    point(u, d) {
      return [x + c * u - s * d, z + s * u + c * d];
    },
  };
}

function glass(night) {
  // Reproject the game's surveyed elevation atlas per fragment, including
  // across a pane boundary. The perpendicular street falls outside the atlas.
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: { ...reflectionU, night },
    vertexShader: `
      varying vec3 wp, n;
      varying vec2 st;
      void main() {
        vec4 p = modelMatrix * vec4(position,1.);
        wp = p.xyz; n = mat3(modelMatrix)*normal; st = uv;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      ${FRONTAGE}
      varying vec3 wp, n;
      varying vec2 st;
      uniform float night;
      void main() {
        vec3 eye = normalize(wp - cameraPosition);
        vec3 ray = reflect(eye, normalize(n));
        float angle = 1.-abs(dot(eye,normalize(n)));
        float rim = min(min(st.x,1.-st.x),min(st.y,1.-st.y));
        vec3 sky = mix(vec3(.64,.74,.85),vec3(.17,.38,.69),smoothstep(.0,.68,ray.y));
        float h = wp.y - 220. + ray.y*23.;
        vec2 bay = fract(vec2(dot(wp.xz+ray.xz*23.,vec2(.24,.31)), h*.29));
        float dark = smoothstep(.16,.18,bay.x)*(1.-smoothstep(.74,.76,bay.x))
                   * smoothstep(.23,.25,bay.y)*(1.-smoothstep(.75,.77,bay.y));
        vec3 side = mix(vec3(.55,.45,.34),vec3(.083,.11,.14),dark);
        side = mix(vec3(.23,.24,.23),side,smoothstep(.04,.4,h));
        side = mix(side,sky,smoothstep(12.,12.12,h));
        vec3 light = frontage(wp,ray,sky,side);
        // Shallow tint at the upper and lower seals.
        light *= .76 + .24*smoothstep(.04,.29,min(st.y,1.-st.y));
        light *= mix(vec3(.87,.99,1.08),vec3(.068,.095,.15),night);
        float a = .175+.44*angle*angle+.24*(1.-smoothstep(.0,.016,rim));
        gl_FragColor = vec4(light,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Bake static fittings into indexed surfaces. No mesh, material or callback
// per lamp, leaf or chair. Each visible set makes one opaque draw plus glass.
export function batch(name, parent, light) {
  const group = new THREE.Group();
  group.name = name;
  parent.add(group);
  const positions = [],
    normals = [],
    colors = [],
    lamps = [],
    indices = [];
  const panes = [],
    paneNormals = [],
    uv = [],
    paneIndices = [];
  const boxGeo = new THREE.BoxGeometry(),
    roundGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const leafGeo = new THREE.OctahedronGeometry(0.5);
  const base = new THREE.Matrix4(),
    local = new THREE.Matrix4(),
    transform = new THREE.Matrix4();
  const normal = new THREE.Matrix3(),
    rot = new THREE.Quaternion(),
    euler = new THREE.Euler();
  const p = new THREE.Vector3(),
    scl = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  let wall;
  function use(e) {
    wall = e;
    base.makeRotationY(e.yaw).setPosition(e.x, e.y, e.z);
  }
  function put(g, x, y, z, w, h, d, col, light, tilt) {
    if (tilt?.isQuaternion) rot.copy(tilt);
    else rot.setFromEuler(euler.set(tilt?.[0] || 0, tilt?.[1] || 0, tilt?.[2] || 0));
    local.compose(p.set(x, y, z), rot, scl.set(w, h, d));
    transform.multiplyMatrices(base, local);
    normal.getNormalMatrix(transform);
    color.setHex(col);
    const start = positions.length / 3,
      a = g.attributes;
    for (let i = 0; i < a.position.count; i++) {
      p.fromBufferAttribute(a.position, i).applyMatrix4(transform);
      positions.push(p.x, p.y, p.z);
      p.fromBufferAttribute(a.normal, i).applyNormalMatrix(normal);
      normals.push(p.x, p.y, p.z);
      const ao = 0.88 + 0.12 * (a.position.getY(i) + 0.5);
      colors.push(color.r * ao, color.g * ao, color.b * ao);
      lamps.push(light);
    }
    const idx = g.index;
    for (let i = 0; i < (idx?.count ?? a.position.count); i++) indices.push(start + (idx ? idx.getX(i) : i));
  }
  function pane(u, y, z, w, h) {
    const start = panes.length / 3;
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const [x, pz] = wall.point(u + (a - 0.5) * w, z);
      panes.push(x, wall.y + y + (b - 0.5) * h, pz);
      paneNormals.push(wall.s, 0, -wall.c);
      uv.push(a, b);
    }
    paneIndices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }
  function rod(a, b, w, col, light = 0) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    rot.setFromUnitVectors(up, p.set(dx, dy, dz).normalize());
    put(roundGeo, a[0] + dx / 2, a[1] + dy / 2, a[2] + dz / 2, w, Math.hypot(dx, dy, dz), w, col, light, rot);
  }
  function mesh(pos, n, idx, mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    group.add(m);
    return m;
  }
  function finish() {
    boxGeo.dispose();
    roundGeo.dispose();
    leafGeo.dispose();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uShopPower = light.power;
      shader.vertexShader =
        'attribute float glow; varying float illumination;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nillumination = glow;');
      shader.fragmentShader =
        'varying float illumination; uniform float uShopPower;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          vec3 warm = vec3(1.,.82,.64)*vColor.rgb;
          outgoingLight += illumination*warm*uShopPower;
          #include <opaque_fragment>`
        );
    };
    mat.customProgramCacheKey = () => 'atc-miru-life-1';
    const m = mesh(positions, normals, indices, mat);
    m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    m.geometry.setAttribute('glow', new THREE.Float32BufferAttribute(lamps, 1));
    m.receiveShadow = true;
    m.castShadow = true;
    if (panes.length) {
      const glazing = mesh(panes, paneNormals, paneIndices, glass(light.night));
      glazing.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    }
    return group;
  }
  return {
    use,
    pane,
    rod,
    finish,
    box: (x, y, z, w, h, d, c, k = 0, r) => put(boxGeo, x, y, z, w, h, d, c, k, r),
    round: (x, y, z, w, h, d, c, k = 0, r) => put(roundGeo, x, y, z, w, h, d, c, k, r),
    leaf: (x, y, z, w, h, d, c, k = 0, r) => put(leafGeo, x, y, z, w, h, d, c, k, r),
  };
}
