// One occupied car. Only these uniforms change as lights pass over the roof.
// The same mounted materials work in daylight, after dark and (for the
// driver's body) on foot. No PointLights or extra passes.
import * as THREE from 'three';
import { COVER } from './street-cover.js';
import { sameLevel } from './levelsep.js';
import { lightBlockers } from './light-blockers.js';

const local = COVER.uCabinLocal.value, bounds = COVER.uCabinBounds.value;
const screen = new THREE.Vector4(), side = new THREE.Vector4(), sill = new THREE.Vector4();
const heads = [new THREE.Vector4(), new THREE.Vector4()];
const colours = [new THREE.Color(), new THREE.Color()];
export const glazingLights = {
  uCabLights: { value: heads }, uCabTint: { value: colours },
};
const lamps = {
  uCabinLocal: COVER.uCabinLocal, uCabinBounds: COVER.uCabinBounds,
  uCabScreen: { value: screen }, uCabSide: { value: side }, uCabSill: { value: sill },
  ...glazingLights,
};
export { lamps as cabinLights };
export const cabinFinishes = new WeakMap();

export const CABIN_VOLUME = /* glsl */`
  uniform mat4 uCabinLocal;
  uniform vec4 uCabinBounds;
  bool inCabin(vec3 p) {
    return all(lessThan(abs(p), uCabinBounds.xyz));
  }
`;

const glass = /* glsl */`
  ${CABIN_VOLUME}
  uniform vec4 uCabScreen, uCabSide, uCabSill, uCabLights[2];
  uniform vec3 uCabTint[2];

  // Intersect the actual sloping screen and the tapered side glazing. Check
  // all four edges in metres. The roof, A and B pillars interrupt the sweep.
  float cabGlass(vec3 p, vec3 d, float sg) {
    float w = uCabScreen.w*d.y - d.z;
    float t = (p.z-uCabScreen.z-uCabScreen.w*(p.y-uCabScreen.x))/max(w,.0001);
    vec3 q = p+t*d;
    float front = min(q.y-uCabScreen.x, uCabScreen.y-q.y);
    front = min(front, uCabSide.x-uCabSide.y*(q.y-uCabScreen.x)-abs(q.x)-.032);
    front = smoothstep(-.018,.034,front)*step(0.,t)*step(.001,w);

    w = sg*d.x+uCabSide.y*d.y;
    t = (uCabSide.x-sg*p.x-uCabSide.y*(p.y-uCabScreen.x))/max(w,.0001);
    q = p+t*d;
    float a = uCabScreen.z+uCabScreen.w*(q.y-uCabScreen.x);
    float edge = min(min(q.y-uCabSill.x,uCabScreen.y-q.y), min(q.z-a-.052,uCabSide.w-q.z));
    edge = min(edge,abs(q.z-uCabSide.z)-.056);
    float windowK = smoothstep(-.018,.034,edge)*step(0.,t)*step(.001,w);
    return max(front,windowK);
  }

  vec3 cabLight(vec3 p, vec3 normalV, vec3 viewV, vec3 base) {
    mat3 rotation = mat3(uCabinLocal);
    vec3 n = rotation*(normalV*mat3(viewMatrix));
    vec3 v = rotation*(normalize(viewV)*mat3(viewMatrix));
    // Dim instrument spill. The underside of the dash and the footwell
    // receive very little even when a lamp is directly in front of the car.
    float height = smoothstep(-.32,.04,p.y-uCabSill.x);
    vec3 albedo = base/(1.+3.*base);
    vec3 sum = (.00065 + albedo*.008)*vec3(.75,.85,1.)*(.25+.75*height);
    vec3 dial = uCabSill.yzw-p;
    float glow = max(0.,dot(n,normalize(dial)))*exp2(-dot(dial,dial)*14.);
    sum += albedo*vec3(.017,.014,.011)*glow;
    for (int i=0; i<2; ++i) {
      vec4 lamp = uCabLights[i];
      if (lamp.w<=0.) continue;
      vec3 d = normalize(lamp.xyz-p);
      float openGlass = cabGlass(p,d,sign(lamp.x));
      float key = max(0.,dot(n,d));
      float glint = pow(max(0.,dot(n,normalize(v+d))),35.);
      float exposed = openGlass*(.16+.84*height);
      sum += uCabTint[i]*lamp.w*exposed*key*(albedo*.56+.042*glint);
    }
    return sum;
  }
`;

// Install once when making a material. The switches have their own emissive
// ink and the instrument atlas is a separate unlit mesh.
export function cabinMaterial(mat, switches = false, windowPaper = false) {
  cabinFinishes.set(mat, switches ? 'switches' : windowPaper ? 'paper' : 'trim');
  const prior = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => (windowPaper ? 'cab-paper|' : switches ? 'cab-switches|' : 'cab-light|') + key;
  mat.onBeforeCompile = function(sh, renderer) {
    prior.call(this, sh, renderer);
    Object.assign(sh.uniforms, lamps);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + glass)
      .replace('#include <opaque_fragment>', `
        if (uCabinBounds.w > 0. ${switches ? '&& abs(rim.x+2.)>.5' : ''}) {
          vec3 pos = cameraPosition - vViewPosition*mat3(viewMatrix);
          vec3 p = (uCabinLocal*vec4(pos,1.)).xyz;
          if (inCabin(p)) outgoingLight = mix(outgoingLight,
            cabLight(p,normal,vViewPosition,diffuseColor.rgb)
              ${windowPaper ? '+ reflectedLight.indirectDiffuse * .82' : ''},uCabinBounds.w);
        }
        #include <opaque_fragment>`);
  };
  return mat;
}

const centre = new THREE.Vector3(), origin = new THREE.Vector3(), ray = new THREE.Vector3();
const point = new THREE.Vector3(), shift = new THREE.Matrix4();
const trunks = [];
// Intersect the actual outline in plan, then check the height where
// the ray crosses it. Thin noise barriers can sit between ground samples.
function crosses(points,closed,bottom,top) {
  if (top<origin.y || bottom>point.y) return false;
  let a = points[closed ? points.length-1 : 0];
  for (let i=closed ? 0 : 1; i<points.length; i++) {
    const b = points[i], dx = b[0]-a[0], dz = b[1]-a[1];
    const x = a[0]-origin.x, z = a[1]-origin.z;
    a = b;
    const det = ray.x*dz-ray.z*dx;
    if (Math.abs(det)<1e-8) continue;
    const u = (x*ray.z-z*ray.x)/det;
    if (u<0 || u>1) continue;
    const t = (x*dz-z*dx)/det, y = origin.y+t*ray.y;
    if (t>0 && t<1 && y>=bottom && y<=top) return true;
  }
  return false;
}

// A lamp on another deck, behind a wall or hidden by a tree cannot shine
// through the screen. The short segment starts at the top of the dash.
function visible(world, span) {
  ray.subVectors(point, origin);
  const x = (point.x+origin.x)*.5, z = (point.z+origin.z)*.5;
  if (lightBlockers(world,x,z,span*.5,crosses)) return false;
  const count = world.trunksNear?.(x,z,span*.5, origin.y, trunks, false) ?? 0;
  for (let i=0; i<count*3; i+=3) {
    const x = trunks[i]-origin.x, z = trunks[i+1]-origin.z;
    const t = (x*ray.x+z*ray.z)/Math.max(.001, span*span);
    if (t>0 && t<1 && Math.hypot(x-t*ray.x,z-t*ray.z)<trunks[i+2]) return false;
  }
  const dist = ray.length();
  return !world.interiors?.traceImpact?.(origin, ray.multiplyScalar(1/dist), dist);
}

// Reuse the live instance data. It already contains the arm offset, both
// heads of a motorway mast, landmark lanterns, output and district tint.
export function updateCabinLight(car, world, night, pools, glows) {
  const cabin = car?.mesh?.userData?.cabin, cab = cabin?.userData, s = cab?.spec;
  const k = THREE.MathUtils.smoothstep(night, .24, .93);
  bounds.set(0,0,0,0);
  if (!s) return;
  if (cab.badge) cab.badge.material.color.setScalar(1-.9975*k);

  // The precipitation pass needs the occupied volume even at noon.
  cabin.updateWorldMatrix(true,false);
  const cy = (s.floorY+s.roofY)*.5, cz = (s.cowlZ+s.backZ)*.5;
  local.copy(cabin.matrixWorld).invert().premultiply(shift.makeTranslation(0,-cy,-cz));
  bounds.set(s.K.wid*.5+.025, s.roofY-cy+.08, s.backZ-cz+.09, k);
  if (!k) return;
  const half = s.g ? Math.max(s.iwF+.017,s.pillarX) : s.pillarX;
  const h = Math.max(.05,s.roofY-s.scrY);
  screen.set(s.scrY-cy,s.roofY-cy-.032,s.cowlZ-cz,(s.hdrZ-s.cowlZ)/h);
  side.set(half,(half-s.pillarX)/h,s.bpillarZ-cz,s.backZ-cz-.045);
  sill.set(s.beltY-cy,cab.steering.position.x,s.beltY-cy-.06,s.dashZ-cz);
  heads[0].w = heads[1].w = 0;
  if (!glows?.count) return;
  origin.set(0,s.beltY+.13,s.dashZ).applyMatrix4(cabin.matrixWorld);
  const matrix = glows.instanceMatrix.array, ground = pools.instanceMatrix.array;
  for (let i=0; i<glows.count; i++) {
    const j = i*16+12;
    const dx = matrix[j]-origin.x, dz = matrix[j+2]-origin.z;
    const r2 = dx*dx+dz*dz;
    if (r2>=20*20) continue;
    const span = Math.sqrt(r2);
    if (!sameLevel(car.mesh.position.y,ground[j+1],span)) continue;
    const dy = matrix[j+1]-origin.y;
    if (dy<1) continue;
    const strength = (1-THREE.MathUtils.smoothstep(r2,100,400))*dy*dy/(dy*dy+r2);
    if (strength<=heads[1].w) continue;
    point.fromArray(matrix,j);
    if (!visible(world,span)) continue;
    const slot = strength>heads[0].w ? 0 : 1;
    if (!slot) { heads[1].copy(heads[0]); colours[1].copy(colours[0]); }
    centre.copy(point).applyMatrix4(local);
    heads[slot].set(centre.x,centre.y,centre.z,strength);
    pools.getColorAt(i,colours[slot]);
  }
}
