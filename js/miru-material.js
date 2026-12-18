import * as THREE from 'three';
import { region } from './regions.js';
import { MIRU_COORDS } from './miru.js';

// Assets are shared by all streamed chunks, including those created before
// arrival. Missing files leave the procedural street and weather intact.
export const scans = {
  occlusion: { value: null },
  paving: { value: null },
  normal: { value: null },
  rough: { value: null },
  render: { value: null },
  sky: { value: null },
  leaves: { value: null },
  alpha: { value: null },
};
export const avenueSun = { day: 1, time: 0 };
export const miruLight = { value: 0 };
const czech = region().czech;
// A shared material library for Czech tiles. The extra avenue masks and
// reflections remain local. The low preset never requests the library.
export const daylight = { value: 0 };
export const renderDetail = { value: 0 };
let requested = false;
export function updateMiru(eye, detailed = false) {
  if (!czech) return;
  const d = Math.max(0, Math.abs(eye.x - 1332) - 109, Math.abs(eye.z + 600) - 48, eye.y - 290);
  if (!requested && detailed) {
    requested = true;
    const loader = new THREE.TextureLoader();
    function load(key, file, srgb = false) {
      loader.load('/assets/miru/' + file + '.webp', (t) => {
        t.wrapS = THREE.RepeatWrapping;
        if (key !== 'sky') t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = key === 'paving' ? 8 : 4;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        scans[key].value = t;
      });
    }
    load('paving', 'cobblestone_pavement_diff', true);
    load('normal', 'cobblestone_pavement_nor_gl');
    load('rough', 'cobblestone_pavement_rough');
    load('render', 'plastered_wall_05_diff');
    load('sky', 'clouds', true);
    load('leaves', 'leaves_diff', true);
    load('alpha', 'leaves_alpha');
  }
  miruLight.value = detailed && scans.sky.value ? 1 - THREE.MathUtils.smoothstep(d, 40, 265) : 0;
  renderDetail.value = detailed && scans.render.value ? 1 : 0;
  daylight.value = detailed && scans.sky.value ? .72 + .28*miruLight.value : 0;
}

export function streetScans(shader, ortho = false) {
  Object.assign(shader.uniforms, {
    uStone: scans.paving,
    uMiru: {
      get value() {
        return scans.paving.value && scans.normal.value && scans.rough.value ? miruLight.value : 0;
      },
    },
  });
  if (!ortho)
    Object.assign(shader.uniforms, { uSetts: {
      get value() {
        return scans.paving.value && scans.normal.value && scans.rough.value ? renderDetail.value : 0;
      },
    }, uRelief: scans.normal, uGrain: scans.rough, uShadow: scans.occlusion });
  shader.fragmentShader =
    MIRU_COORDS +
    `
    uniform float uMiru;
    uniform sampler2D uStone;
    vec3 granite(vec2 st, vec2 uv) {
      vec3 c = texture2D(uStone, uv).rgb;
      float y = dot(c,vec3(.30,.59,.11));
      // Separate mineral grains from the darker fill between stones.
      vec3 stone = mix(c*vec3(.84,1.,1.16), vec3(y), .45);
      stone = max(vec3(.022), (stone-.115)*1.89+.198);
      // Wheel polishing, a sawn kerb and the two slotted drains. Limit the
      // very fine cuts by their screen footprint to avoid crawling lines.
      float k = abs(st.y), d = abs(k-2.67), px = max(.001, fwidth(st.y));
      float slot = 1.-smoothstep(.009,.02+px,d);
      float seam = abs(fract(st.x*.83)-.5);
      float blocks = 1.-smoothstep(.46,.51,seam);
      float curb = 1.-smoothstep(.109,.12+px,d);
      float cut = 1.-smoothstep(.006,.026+px,abs(d-.11));
      float polish = exp(-7.*pow(abs(k-.86),2.));
      vec3 base = stone * (1.05 - .12*polish - .12*smoothstep(2.6,2.8,k));
      base = mix(base, vec3(.34,.32,.29) * (.93 + .65*y) * (.55+.45*blocks), curb);
      return base * (1.-min(.94,(slot*blocks*.94+.36*cut)*(.022/(px+.012))))
        * (1.-.33*exp(-3.*d)) * (1.-.32*smoothstep(6.6,10.,k));
    }
  ` +
    shader.fragmentShader;
}

export const STONE_ZONE = /* glsl */ `
  float stoneK = 0.;
  vec2 pavingST = vec2(0.), stoneUV = vec2(0.);
  if (uMiru > .001 && vWorldY > 215. && vWorldY < 224.) {
    vec3 p = cameraPosition - vViewPosition * mat3(viewMatrix);
    pavingST = miruST(p.xz);
    stoneK = miruZone(pavingST) * uMiru;
    // The concrete class also carries the merged furniture. Only drape
    // concrete in the seam between the original roadway and pavement.
    if (abs(vSurf-7.)<.4 && (abs(pavingST.y)>3.36 ||
        inverseTransformDirection(normalize(vNormal),viewMatrix).y<.83)) stoneK=0.;
  }
`;

export const STONE = /* glsl */ `
    if (stoneK > .001) {
      stoneUV = pavingST / vec2(4.65, 3.34);
      vec3 c = granite(pavingST, stoneUV);
      float variation = atcNoise(pavingST * .19);
      vec3 contact = texture2D(uShadow,vec2(pavingST.x/256.,.5+pavingST.y/32.)).rgb;
      float ao = contact.r;
      float grate = smoothstep(.16,.68,contact.r-contact.g);
      float rods = smoothstep(.12,.22,abs(fract(pavingST.x*14.)-.5));
      c = mix(c, vec3(.223,.20,.175)*mix(1.-rods*.79,.58,smoothstep(.01,.05,fwidth(pavingST.x))), grate);
      float stain = atcNoise(pavingST*.78 + 4.);
      c *= (.80 + variation*.38)*(1.-.62*ao);
      c *= mix(vec3(1.),vec3(.73,.65,.56),smoothstep(.48,.84,stain*.51+variation*.49));
      diffuseColor.rgb = mix(diffuseColor.rgb, c, stoneK);
      atcBump = mix(atcBump,.84,stoneK);
      atcSmooth *= 1.-stoneK;
    }
`;
