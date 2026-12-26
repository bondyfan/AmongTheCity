import * as THREE from 'three';
import { breakersGLSL } from './breakers.js';
import { reflectionGLSL } from './reflections.js';

let spectrum;
// Bake periodic, directional slopes once. Integer Fourier modes close at
// both texture edges. The shader combines rotated, incommensurate patches
// with different phase speeds. Mipmaps integrate the tiny distant ripples.
export function waveTexture() {
  if (spectrum) return spectrum;
  const n = 256, data = new Uint8Array(4*n*n), field = new Float32Array(data.length);
  let seed = 173;
  const random = () => ((seed = Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296;
  const cos = new Float32Array(n), sin = new Float32Array(n);
  for (let i=0; i<n; i++) {
    cos[i] = Math.cos(2*Math.PI*i/n);
    sin[i] = Math.sin(2*Math.PI*i/n);
  }
  for (let j=0; j<72; j++) {
    const angle = .34 + (random()-.5)*(j%3 ? 1.45 : 5);
    const f = 3 + random()**2 * 46;
    const kx = Math.round(f*Math.cos(angle)), kz = Math.round(f*Math.sin(angle));
    const offset = Math.floor(random()*n);
    for (let z=0, i=0; z<n; z++) {
      for (let x=0, p=kz*z+offset; x<n; x++, p+=kx, i+=4) {
        const c = cos[p & 255];
        field[i] += c*kx/f;
        field[i+1] += c*kz/f;
        field[i+2] += sin[p & 255];
        if (f < 10) field[i+3] += c;
      }
    }
  }
  for (let i=0; i<data.length; i++) {
    data[i] = Math.max(0, Math.min(255, Math.round(127.5 + field[i]*(i%4===3 ? 14 : 9))));
  }
  spectrum = new THREE.DataTexture(data,n,n);
  spectrum.wrapS = spectrum.wrapT = THREE.RepeatWrapping;
  spectrum.magFilter = THREE.LinearFilter;
  spectrum.minFilter = THREE.LinearMipMapLinearFilter;
  spectrum.generateMipmaps = true;
  spectrum.needsUpdate = true;
  return spectrum;
}

export function waterUniforms(extra = {}) {
  return THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: {value:0}, uRain: {value:0}, uWind: {value:1}, uCloud: {value:0},
    uSun: {value:new THREE.Vector3(0,1,0)}, uNight: {value:0},
    uSky: {value:new THREE.Color(0x9fb6cc)}, envMap: {value:null},
    uWake: {value:null}, uWakeBox: {value:new THREE.Vector4(0,0,0,0)},
    uWaves: {value:null}, uQuality: {value:1},
    uContact: {value:new THREE.Vector4(0,0,0,0)}, uPassing: {value:new THREE.Vector4(0,0,0,0)},
    uImpact: {value:new THREE.Vector4(0,0,0,0)},
    uHistory: {value:null}, uLastEye: {value:new THREE.Vector3()},
    uLastClip: {value:new THREE.Matrix4()}, uTrace: {value:0}, ...extra,
  }]);
}

function markVisible() {
  this.userData.drawn = this.uniforms.uQuality.value > 0;
}

// Once per frame for the whole region. Phase is shared across chunks even
// when the renderer spends several milliseconds between their draw calls.
export function updateWater(mat, time, sky, fog, climate, preset) {
  const u = mat.uniforms;
  mat.onBeforeRender = markVisible;
  mat.userData.drawn = false;
  u.uTime.value = time;
  u.uWaves.value = waveTexture();
  u.uQuality.value = preset === 'low' ? 0 : (preset === 'high' || preset === 'ultra') ? 2 : 1;
  u.uTrace.value = u.uQuality.value && mat.userData.fresh ? 1 : 0;
  mat.userData.fresh = false;
  u.uRain.value = climate.rain;
  u.uCloud.value = climate.cloud;
  // Small ripples remain on the water even after the air settles.
  const breeze = climate.wind ?? (.82 + climate.cloud*.46 + climate.rain*.48 - climate.fog*.5);
  u.uWind.value = .12 + breeze*(.88 + Math.sin(time*.23)*.09 + Math.sin(time*.39)*.055);
  if (sky?.sunDir) u.uSun.value.copy(sky.sunDir);
  u.uNight.value = sky?.nightK ?? 0;
  if (fog) u.uSky.value.copy(fog.color);
  sky?.env?.bindWater(mat);
}

export const sharedGLSL = /* glsl */`
  uniform float uTime, uNight, uRain, uWind, uCloud, uQuality;
  uniform vec3 uSun, uSky;
  uniform sampler2D uWaves;
  uniform vec4 uContact, uPassing, uImpact;
  varying vec3 vWorld;
  #include <fog_pars_fragment>
  ${breakersGLSL}
  ${reflectionGLSL}

  float grain(vec2 p) { return texture2D(uWaves,p).a; }

  // Signed intensity distinguishes swimming strokes from a propeller.
  // Work in metres on the existing water polygons, so a moving crest
  // cannot paint a bank, a bridge deck or a road.
  vec3 bowWave(vec2 p, vec4 boat, float fleck) {
    if (boat.w==0.) return vec3(0.);
    vec2 d=p-boat.xy;
    if (dot(d,d)>1100.) return vec3(0.);
    float k=abs(boat.w);
    vec2 back=vec2(sin(boat.z),cos(boat.z));
    float along=dot(d,back), side=dot(d,vec2(back.y,-back.x));
    bool swim=boat.w<0.;
    float a=along+(swim?.47:1.75);
    float lengthM=swim?2.8:5.+25.*k;
    float fade=smoothstep(-.4,.65,a)*(1.-smoothstep(.0,lengthM,a));
    float r=abs(side)-(swim?.22:.69)-a*(swim?.44:.32);
    float band=exp(-abs(r)*(swim?5.:1.55));
    float wash=swim?0.:exp(-abs(side)*1.24)*smoothstep(1.7,3.8,along);
    float wave=sin(r*(swim?23.:6.7)+fleck*2.-uTime*4.6);
    float foam=smoothstep(.22,.62,fleck*(wash+band))*.82;
    return vec3((vec2(back.y,-back.x)*sign(side)-back*.32)*wave*band*.23,foam)*fade*k;
  }
  vec3 surfaceContact(vec2 p,float fleck) {
    vec3 outFlow=bowWave(p,uPassing,fleck);
    if(uWakeBox.z>0.) outFlow+=breakingWake(p,uContact);
    if(uContact.w<0.) outFlow+=bowWave(p,uContact,fleck);
    if (uImpact.w>0.) {
      vec2 d=p-uImpact.xy;
      float r=length(d), t=uImpact.z, k=uImpact.w;
      float edge=r-(.4+2.7*t)*k;
      float smallHit=1.-smoothstep(.3,.65,k);
      float ring=exp(-abs(edge)*(2.5+smallHit*3.))*(1.-smoothstep(.1,2.4,t));
      outFlow.xy+=d/max(.01,r)*cos(edge*(14.+smallHit*12.))*.28*ring;
      outFlow.z+=ring*smoothstep(.26,.64,fleck)*(1.-smallHit*.78);
    }
    return outFlow;
  }

  // Bounded advection: two overlapping time windows. Never multiply a
  // spatially varying flow by total uptime (which stretches it into stripes).
  vec4 drift(vec2 p, vec2 velocity, float t) {
    float a = fract(t*.25), b = fract(a+.5);
    vec2 dx = dFdx(p), dy = dFdy(p);
    vec4 x = textureGrad(uWaves,p-velocity*(4.*a),dx,dy);
    vec4 y = textureGrad(uWaves,p-velocity*(4.*b)+vec2(.31,.67),dx,dy);
    return mix(x,y,smoothstep(.22,.5,abs(a-.5)));
  }
  vec2 rainRings(vec2 p, float t, float pixel) {
    if (uRain < .01 || uQuality < .5 || pixel > .14) return vec2(0.);
    vec2 cell = floor(p*2.);
    vec3 seed = fract(vec3(cell.xyx)*vec3(.1031,.103,.0973));
    seed += dot(seed,seed.yzx+33.33);
    vec2 rnd = fract((seed.xx+seed.yz)*seed.zy);
    float age = fract(t*1.93+rnd.y);
    vec2 d = fract(p*2.) - .28 - .44*rnd;
    float r = length(d);
    float front = r-.25*age;
    return d/max(.001,r) * sin(94.*front) * exp(-270.*front*front)
      * (.075*uRain*age*(1.-age)*4.) * (1.-smoothstep(.025,.12,pixel));
  }

  // Finite solar disc and a broader scattered lobe as detail falls below
  // one pixel. Both disappear at sunset and under dense cloud.
  vec3 sparkle(vec3 n, vec3 viewDir, float pixel) {
    float above = clamp(uSun.y * 5.0, 0.0, 1.0);
    vec3 halfDir = normalize(uSun+viewDir);
    float sharp = mix(1450.,160.,smoothstep(.018,.65,pixel)) / max(1.,uWind);
    float h = clamp(dot(n,halfDir),0.,1.);
    float glint = pow(h,sharp)*sharp*.006 + .14*pow(h,68.);
    vec3 sun = vec3(1.,.89,.70) * glint * above;
    sun += vec3(.009,.013,.012) * max(dot(n, uSun), 0.0) * above;
    vec3 moon = normalize(vec3(-uSun.x,abs(uSun.y)+.22,-uSun.z));
    float lobe = pow(max(dot(n,normalize(moon+viewDir)),0.),280.);
    return (sun + vec3(.082,.097,.14)*lobe*uNight) * (1.-.98*uCloud);
  }
`;
