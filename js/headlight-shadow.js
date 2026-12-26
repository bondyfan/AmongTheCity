// A horizontal depth profile per dipped beam. Project nearby silhouettes
// onto the two lamps, once each, then share those depths between the road
// light map, the low preset and the existing pair of Three spotlights.
// Cost is independent of mesh detail and needs no extra scene draws.
import * as THREE from 'three';
import { COVER } from './street-cover.js';
import { lightBlockers } from './light-blockers.js';
import { BEAM_NOSE } from './poolspot.js';
import { sameLevel } from './levelsep.js';

const BINS = 128, LIMIT = 55, SLOPE = .64;
export const LAMP_OFFSET = .62;
const depths = new Float32Array(BINS*2);
const basis = COVER.uDrivenBeam.value; // centre of bumper xz, unit right vector xz
export const HEADLIGHT_U = {
  atcNose: { value: basis },
  atcStops: { value: depths },
  atcLampOffset: { value: LAMP_OFFSET },
};
export const HEADLIGHT_GLSL = /* glsl */`
  uniform vec4 atcNose;
  uniform vec4 atcStops[${BINS/2}];
  float atcReach(int index, float dist) {
    float depth = atcStops[index / 4][index % 4];
    // Leave the receiver itself lit. Bias by the bin footprint at this depth.
    return 1.-smoothstep(.10+.006*dist,.36+.014*dist,dist-depth);
  }
  float atcVisible(float across, float dist, int slot) {
    float u = across/max(dist,.01)*${(BINS/(2*SLOPE)).toFixed(2)} + ${(BINS/2-.5).toFixed(1)};
    u = clamp(u,0.,${(BINS-1.001).toFixed(3)});
    int bin = slot*${BINS}+int(u);
    return mix(atcReach(bin,dist),atcReach(bin+1,dist),fract(u));
  }
  vec2 atcLightPlane(vec2 xz) {
    vec2 d = xz-atcNose.xy;
    return vec2(dot(d,atcNose.zw),dot(d,vec2(atcNose.w,-atcNose.z)));
  }
`;

// Both slots exist at startup. Typed arrays retain identity through Three's
// uniform cloning. Skip projection for dark lights and outside the cones.
const chunk = THREE.ShaderChunk;
chunk.lights_pars_begin = chunk.lights_pars_begin
  .replace('struct SpotLight {', HEADLIGHT_GLSL + '\nstruct SpotLight {')
  .replace('if ( spotAttenuation > 0.0 ) {',
    'if ( spotAttenuation > 0.0 && any(greaterThan(spotLight.color,vec3(0.))) ) {');
chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(
  'getSpotLightInfo( spotLight, geometryPosition, directLight );', /* glsl */`
  getSpotLightInfo( spotLight, geometryPosition, directLight );
  #if NUM_SPOT_LIGHTS == 2
    if (directLight.visible && dot(atcNose.zw,atcNose.zw)>.5) {
      vec3 offset = (geometryPosition-spotLight.position)*mat3(viewMatrix);
      float dist = dot(offset.xz,vec2(atcNose.w,-atcNose.z));
      float side = dot(offset.xz,atcNose.zw);
      float visibility = atcVisible(side,dist,UNROLLED_LOOP_INDEX);
      // The road already receives the projected beam. A second grazing
      // specular on it would upset the composite's albedo reconstruction.
      float up = dot(geometryNormal,viewMatrix[1].xyz);
      float slope = -(spotLight.direction*mat3(viewMatrix)).y;
      float cutoff = 1.-smoothstep(.14,.29,offset.y/max(.1,dist)-slope);
      directLight.color *= visibility*cutoff*(1.-smoothstep(.58,.98,up));
    }
  #endif`);
for (const lib of Object.values(THREE.ShaderLib)) {
  if (lib.uniforms?.spotLights) Object.assign(lib.uniforms,HEADLIGHT_U);
}
Object.assign(THREE.UniformsLib.lights,HEADLIGHT_U);

// Rasterize a line in the lamp plane, clipping at the near plane first.
// 1/z interpolates linearly in projected space. Conservative edge bins
// keep even a narrow pole from flickering as the car turns.
function segment(x0,z0,x1,z1) {
  if (Math.max(z0,z1)<.05 || Math.min(z0,z1)>LIMIT ||
      Math.min(x0,x1)>SLOPE*Math.max(z0,z1)+1 ||
      Math.max(x0,x1)<-SLOPE*Math.max(z0,z1)-1) return;
  if (z0<.05) { x0+=(x1-x0)*(.05-z0)/(z1-z0); z0=.05; }
  if (z1<.05) { x1+=(x0-x1)*(.05-z1)/(z0-z1); z1=.05; }
  for (let slot=0;slot<2;slot++) {
    const spacing = HEADLIGHT_U.atcLampOffset.value;
    const lamp = slot ? spacing : -spacing;
    const a = BINS*.5*(1+(x0-lamp)/(z0*SLOPE));
    const b = BINS*.5*(1+(x1-lamp)/(z1*SLOPE));
    const first = Math.max(0,Math.floor(Math.min(a,b)));
    const last = Math.min(BINS-1,Math.floor(Math.max(a,b)));
    for (let i=first;i<=last;i++) {
      const t = a===b ? 0 : Math.max(0,Math.min(1,(i+.5-a)/(b-a)));
      const j = slot*BINS+i;
      depths[j] = Math.min(depths[j],1/((1-t)/z0+t/z1));
    }
  }
}

function right(x,z) { return (x-basis[0])*basis[2]+(z-basis[1])*basis[3]; }
function ahead(x,z) { return (x-basis[0])*basis[3]-(z-basis[1])*basis[2]; }
function polyline(points,closed) {
  let prev = points[closed ? points.length-1 : 0];
  let x = right(prev[0],prev[1]), z = ahead(prev[0],prev[1]);
  for (let i=closed ? 0 : 1; i<points.length; i++) {
    const p = points[i], nx = right(p[0],p[1]), nz = ahead(p[0],p[1]);
    segment(x,z,nx,nz);
    x=nx; z=nz;
  }
}

const trunks = [], poles = [];
let beamY;
function wallProfile(points,closed,bottom,top) {
  if (bottom<=beamY+.3 && top>=beamY-.3) polyline(points,closed);
}

function vehicle(c,y) {
  if (c.mesh?.visible===false || !sameLevel(c.mesh?.position.y ?? c.y,y)) return;
  const x = right(c.x,c.z), z = ahead(c.x,c.z);
  const l = (c.len ?? 4.5)*.49, w = (c.wid ?? 1.8)*.48;
  if (z < -l-w || z>LIMIT+l || Math.abs(x)>z*SLOPE+l+w+1) return;
  const cos = Math.cos(c.heading ?? 0), sin = Math.sin(c.heading ?? 0);
  const a = basis[2]*cos-basis[3]*sin, b = basis[3]*cos+basis[2]*sin;
  const u = w*a, v = w*b, s = -l*b, t = l*a;
  for (let sign=-1;sign<=1;sign+=2) {
    segment(x+sign*s-u,z+sign*t-v,x+sign*s+u,z+sign*t+v);
    segment(x+sign*u-s,z+sign*v-t,x+sign*u+s,z+sign*v+t);
  }
}

export function headlightShadows(world,car,cars) {
  HEADLIGHT_U.atcLampOffset.value = car?.singleLamp ? 0 : LAMP_OFFSET;
  if (!car || (car.brokenLamps & 3)===3) {
    basis.fill(0);
    return;
  }
  depths.fill(LIMIT+1);
  const co = Math.cos(car.heading), si = Math.sin(car.heading);
  basis[0] = car.x-si*BEAM_NOSE; basis[1] = car.z-co*BEAM_NOSE;
  basis[2] = co; basis[3] = -si;
  const y = car.mesh?.position.y ?? car.y ?? 0;
  const cx = basis[0]-si*31, cz = basis[1]-co*31;
  beamY = car.lensY ?? y+.75;
  lightBlockers(world,cx,cz,43,wallProfile);
  const n = world.trunksNear?.(cx,cz,43,beamY,trunks) ?? 0;
  for (let i=0;i<3*n;i+=3) {
    const x = right(trunks[i],trunks[i+1]), z = ahead(trunks[i],trunks[i+1]), r = trunks[i+2];
    segment(x-r,z,x+r,z);
  }
  if (world.poles?.near) for (const p of world.poles.near(cx,cz,43,poles)) {
    if (!sameLevel(p.y,y)) continue;
    const x = right(p.x,p.z), z = ahead(p.x,p.z);
    segment(x-.09,z,x+.09,z);
  }
  if (cars) for (const c of cars) if (c!==car) vehicle(c,y);
}
