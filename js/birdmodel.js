// ---- birdmodel.js: one bird, drawn two hundred times in one call -------------
// Distinct silhouettes, bills and feather patterns in one instanced draw.
// THE WINGS MOVE IN THE VERTEX SHADER. Each wing vertex knows which side it is
// on and how far out along the span it sits (`aWing`); each instance says where
// in the beat it is, how far the wings are open and how deep the beat is
// (`iFlap`). So a flying flock costs the CPU one small matrix per bird and
// nothing per vertex, and a bird sitting on a lamp costs nothing at all: its
// matrix is written once, and the peck of one on the pavement comes off a
// shared clock uniform.
//
// Frame: y up, the bird FACES -z like everything else that walks here, feet on
// the origin. Lengths are a town pigeon's (33 cm bill to tail, 66 cm across).

import * as THREE from 'three';
import { plumeGeometry, ROOT_X, ROOT_Y, ROOT_Z } from './birdfeathers.js';

/** Instances the one mesh holds: perched, flying and passing overhead together. */
export const BIRD_MAX = 444;

/** How far a standing bird carries its chest up, radians: in the air the owner levels it out by this much. */
export const REST_TILT = 0.42;

let _geo = null;
export function birdGeometry() {
  if (!_geo) {
    _geo = plumeGeometry();
    _geo.computeBoundingSphere();
  }
  return _geo;
}

/** The clock the perched birds peck by: one uniform for every bird. */
export const birdClock = { value: 0 };

// Species index is negative in the fall. The material and its geometry stay
// the same when a bird is shot, including while its flock is out of sight.
const MARKS = /* glsl */`
varying vec3 vBirdPoint;
varying vec2 vBirdMarks;
`;

const PLUMAGE = /* glsl */`
{
  float k = abs(iKind);
  float zone = aWing.z;
  bool talons = k >= 5.;
  vBirdPoint = position;
  vBirdMarks = vec2(k, zone);
  if (zone == 0.) {
    float underside = 1. - smoothstep(.065, .135, position.y + position.z * .42);
    if (k == 5.) vColor = mix(vColor, vec3(.71,.64,.52), underside);
    if (k == 2.) vColor = mix(vColor, vec3(.43,.32,.2), underside);
    if (k == 1.) vColor *= 1. + underside * .36;
    float head = smoothstep(.16, .19, position.y);
    float collar = smoothstep(.12, .17, position.y-position.z*.09)*(1.-head);
    if (k == 1.) {
      vColor *= mix(vec3(1.), vec3(.31,.78,.62), collar);
      vColor *= 1. - head*.38;
    }
    if (k == 2. || k == 5.) vColor *= 1.+.62*collar-.55*head;
    if (k == 6.) vColor *= 1.+(collar+head)*vec3(1.4,.97,.48);
  } else if (zone == 3. || zone == 4.) {
    if (talons || k == 4.) vColor = color * vec3(.93,.42,.055);
    else if (k == 1. && zone == 4.) vColor = color * vec3(.49,.12,.08);
    else vColor *= .32;
    if (talons && position.z < -.12) vColor = vec3(.018,.014,.013);
  } else if (zone == 6.) {
    if (k == 4.) vColor *= aWing.y > .7 ? .05 : .72;
    if (k == 5.) vColor *= vec3(.83,.94,1.15);
  } else if (zone == 7. && k == 6.) vColor = color * vec3(1.,.96,.89);
  else if (zone == 8.) vColor = iKind < 0. || k == 3. ? vec3(.012) : vec3(.88,.34,.05);
  else if (zone == 9.) vColor = vec3(.006);
}
`;

const BARS = /* glsl */`
{
  float k = vBirdMarks.x, zone = vBirdMarks.y;
  vec3 p = vBirdPoint;
  if (k == 5. && zone < .5 && p.y + p.z * .42 < .10) {
    // Narrow, curved chest barring. Fade before sub-pixel lines alias.
    float stripe = (p.z - .39*p.y + abs(p.x)*.5)*75.;
    float cover = smoothstep(.27,.44,abs(fract(stripe)-.5));
    diffuseColor.rgb *= 1. - .67 * cover * (1.-smoothstep(.15,.55,fwidth(stripe)));
  }
  if (k == 5. && zone < .5 && p.y > .18) {
    float brow = abs(p.y-.199+p.z*.083);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.85,.78,.62),1.-smoothstep(.002,.004,brow));
  }
  if (abs(zone-6.) < .1) {
    float along = abs(p.x) - p.z * .16;
    float feather = along * 65.;
    float v = p.z + .006 * pow(abs(fract(feather)-.5)*2., 2.);
    float grain = abs(fract(v * 48.) - .5);
    float layered = smoothstep(.34,.48,grain) + .4*smoothstep(.35,.5,abs(fract(feather)-.5));
    diffuseColor.rgb *= 1.09 - .29 * layered * (1.-smoothstep(.11,.5,fwidth(feather)));
    if (along < .21) diffuseColor.rgb *= 1. + .24*smoothstep(.04,.21,along);
  }
  if (abs(zone-6.) < .1 && k == 1.) {
    float u = abs(p.x) - p.z * .35;
    float bar = min(abs(u-.144),abs(u-.19));
    diffuseColor.rgb *= .25 + .75 * smoothstep(.005,.011,bar);
  }
  if (k == 5. && zone > 5.5 && zone < 7.5) {
    float u = zone < 6.5 ? abs(p.x)*17. - p.z*4. : p.z*32.;
    diffuseColor.rgb *= .59 + .41 * smoothstep(.08,.26,abs(fract(u)-.5));
  }
}
`;

const WING_GLSL = /* glsl */`
{
  float bSpread = iFlap.y;
  if (aWing.z == 0. || aWing.z == 3. || aWing.z >= 8.) {
    // The neck extends forwards in flight and relaxes in the fall.
    float ahead = aWing.z == 0. ? smoothstep(.124,.178,position.y) : 1.;
    float extend = max(iKind < 0. ? .76 : 0., bSpread);
    transformed.y -= .038 * ahead * extend;
    transformed.z -= .04 * ahead * extend;
  }
  if (aWing.z == 4.) {
    // Tuck feet up against the underside in flight.
    float tucked = iKind < 0. ? 1. : smoothstep(0., .5, bSpread);
    transformed.y += max(0., .073 - transformed.y) * tucked;
    transformed.z += .029 * tucked;
  }
  if (aWing.z == 3. && transformed.z < -.12 && abs(iKind) >= 5.) transformed.y -= .012;
  if (aWing.z == 7.) {
    transformed.x *= .86 + .58 * bSpread;
    if (abs(iKind) == 5.) transformed.z += max(0., transformed.z-.07)*.23;
  }
  if ( aWing.x != 0.0 ) {
    float bs = aWing.x, bspan = aWing.y;
    if (iKind < 0.) bSpread *= bs < 0. ? .42 : 1.;
    vec3 broot = vec3( bs * ${ROOT_X.toFixed(3)}, ${ROOT_Y.toFixed(3)}, ${ROOT_Z.toFixed(3)} );
    vec3 brel = transformed - broot;
    if (abs(iKind) >= 5.) brel.z *= 1.21;
    if (abs(iKind) == 4.) brel.z += bspan*bspan*.036;
    // closed: the wing lies back along the flank, its tip over the tail
    vec3 fold = vec3(bs*(.012 + .021*sin(bspan*3.14) - .019*bspan),
                    .008 - .076*bspan - .47*brel.z, -.016 + .157*bspan + .24*brel.z);
    brel = mix(fold,brel,bSpread);
    // open: the beat, the outer wing trailing the inner one by a little
    float ba = ( iFlap.z * sin( iFlap.x - bspan * 0.9 ) + 0.10 ) * bSpread * ( 0.55 + 0.75 * bspan );
    float bc = cos( ba ), bn = sin( ba ) * bs;
    transformed = broot + vec3( brel.x * bc - brel.y * bn, brel.x * bn + brel.y * bc, brel.z );
  }
  if ( iKind > 0. && bSpread == 0. && iFlap.z > 0.5 ) {
    // on the ground: two quick pecks now and then, tipping about the feet
    float bk = fract( uBirdT * 0.23 + iFlap.w );
    float bp = bk < 0.16 ? pow( abs(sin( bk * 39.27 )), 2.0 ) * 0.72 : 0.0;
    float pc = cos( bp ), ps = sin( bp );
    transformed = vec3( transformed.x, transformed.y * pc + transformed.z * ps, transformed.z * pc - transformed.y * ps );
  }
}`;

let _mat = null;
/** The one material: vertex pattern x instance colour, wings beaten in the shader. */
export function birdMaterial() {
  if (_mat) return _mat;
  _mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  _mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBirdT = birdClock;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aWing;\nattribute vec4 iFlap;\nattribute float iKind;\nuniform float uBirdT;' + MARKS)
      .replace('#include <color_vertex>', '#include <color_vertex>\n' + PLUMAGE)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WING_GLSL);
    sh.fragmentShader = MARKS + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + BARS);
  };
  _mat.customProgramCacheKey = () => 'atc-bird-4';
  return _mat;
}

/**
 * The instanced mesh every bird is a row of. `flap` is the per-instance
 * attribute the owner fills: (beat phase, wings open 0..1, beat depth in
 * radians OR 1 for "pecks on the ground" while closed, a seed 0..1).
 */
export function makeBirdMesh(max = BIRD_MAX) {
  const geo = birdGeometry().clone();
  const flap = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  flap.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iFlap', flap);
  const kind = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
  kind.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iKind', kind);
  const mesh = new THREE.InstancedMesh(geo, birdMaterial(), max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));       // allocates instanceColor
  mesh.frustumCulled = false;                         // rows are all over the neighbourhood
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.name = 'ptáci';
  return { mesh, flap, kind };
}

export function disposeBirdAssets() {
  _geo?.dispose(); _geo = null;
  _mat?.dispose(); _mat = null;
}
