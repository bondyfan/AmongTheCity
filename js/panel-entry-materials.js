import * as THREE from 'three';
import { FIELD, TOWN_GLASS, townUniforms } from './street-light.js';
import { weatherGround } from './weather-material.js';
import { FACADE_FX } from './facadefx.js';

// Unit boxes in Batch. Dirt stays in panel space as the hinges rotate.
// Scale in metres keeps the grain size constant across narrow extrusions.
const local = /* glsl */ `
  varying vec3 entryPos, entrySize, entryFace;
`;
const metric = /* glsl */ `
  entryPos = position;
  entryFace = normal;
  entrySize = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
`;
const shared = /* glsl */ `
  vec3 dims = entrySize;
  vec3 mm = entryPos * dims;
  vec3 face = abs(entryFace);
  vec2 st = face.y > .9 ? mm.xz : (face.x > .9 ? mm.zy : mm.xy);
  vec2 size = face.y > .9 ? dims.xz : (face.x > .9 ? dims.zy : dims.xy);
  vec2 border = size * .5 - abs(st);
  float nearEdge = min(border.x,border.y);
  vec3 viewDir = normalize(vViewPosition);
  float incidence = max(0.,dot(normal,viewDir));
  vec3 env = vec3(.45);
  #if NUM_HEMI_LIGHTS > 0
    env = hemisphereLights[0].skyColor * RECIPROCAL_PI;
  #endif
  vec2 coord = st + size * .38;
  vec2 dirt = texture2D(uBanks,coord * .8).rg;
  float stain = texture2D(uBanks,coord * vec2(3.1,.22)).r;
  float wet = uWeather.y;
`;

const stone = /* glsl */ `
  float rim = 1. - smoothstep(.001,.013,nearEdge);
  float aggregate = texture2D(uBanks,coord * .61).g;
  // Measure from the nose, as much of the foundation can be below grade.
  float low = smoothstep(.016,.14,dims.y*.5-mm.y) * (1.-face.y);
  float moss = smoothstep(.41,.69,stain*.45+dirt.x*.55);
  float soak = wet*.19*step(.025,dims.y) + low*(.24+.36*moss);
  float worn = smoothstep(.75,.92,aggregate);
  outgoingLight *= (1. + .57*(aggregate-.5) + .34*(dirt.y-.5) + .69*(dirt.x-.5)) * (1.-soak);
  outgoingLight *= mix(vec3(1.),vec3(.64,.77,.48),moss*low);
  outgoingLight += env*(.073*worn + .024*rim*aggregate + .046*wet*face.y*(1.-incidence));
  if (entryFace.y > .9 && dims.z > .22 && dims.y > .1) {
    // Dirt where the riser meets the tread and spots of windblown snow.
    float back = smoothstep(.0,.11,border.y) + step(.0,entryPos.z);
    outgoingLight *= (.53 + .47 * min(1.,back)) * (.78+.22*smoothstep(.04,.31,border.x));
    float cover = uWeather.x * smoothstep(.2,.62,dirt.x+.23*abs(entryPos.x));
    outgoingLight = mix(outgoingLight,env*.92,cover);
  }
`;
const metal = /* glsl */ `
  float rim = 1.-smoothstep(.0002,.004,nearEdge);
  float fade = 1.-smoothstep(4.,16.,length(vViewPosition));
  float wear = smoothstep(.61,.8,dirt.x*.55+stain*.45);
  float streak = texture2D(uBanks,coord*vec2(2.6,.035)).g;
  float brushed = texture2D(uBanks,coord*vec2(.08,1.3)).g;
  vec3 ray = reflect(-viewDir,normal)*mat3(viewMatrix);
  float shine = smoothstep(.07,.22,ray.y+.09*ray.x);
  outgoingLight *= (1. + .28*(brushed-.5)+.28*(dirt.y-.5)-.38*wear-.18*streak);
  outgoingLight += env * (.022*shine+.008+.017*wet+.028*rim*fade) * (.54+streak*.67);
  outgoingLight += env * .115 * smoothstep(.68,.81,stain)*smoothstep(.53,.71,dirt.y)*fade;
  if (entryFace.y < -.9 && dims.z > 1.) {
    float chips = smoothstep(.66,.83,.72*dirt.x+.28*dirt.y);
    outgoingLight += env*vec3(.18,.139,.083)*chips*fade;
  }
`;
const pull = /* glsl */ `
  vec3 r = reflect(-viewDir,normal)*mat3(viewMatrix);
  float strip = pow(max(0.,dot(r.xz,vec2(.6,.8))),8.) + pow(max(0.,-dot(r.xz,vec2(.95,.31))),12.);
  float sky = smoothstep(-.4,.15,r.y);
  outgoingLight = outgoingLight*.43 + env * (.036+.25*sky+.85*strip) * (.93+.14*dirt.y);
`;
const glazing = /* glsl */ `
  vec3 ray = reflect(-viewDir, normal) * mat3(viewMatrix);
  vec3 point = cameraPosition - vViewPosition*mat3(viewMatrix);
  // The inner face transmits most of the view back out to the street.
  float outer = step(.5,entryFace.z);
  float fresnel = pow(1.-incidence,4.);
  vec3 sky = env * vec3(1.,.95,.87);
  vec3 reflection = mix(sky*.16,sky,smoothstep(-.29,.29,ray.y));
  if (outer > .5 && uTownOrigin.w > .0 && uEntryFx.z > .0 && ray.y>-.18 && ray.y<.8 && length(vViewPosition)<34.) {
    // Sample at equal depths along the pane normal. A row of parallel
    // flats then stays in one depth slice across the width of the glass.
    vec3 wall = townGlass(point,ray/max(.68,incidence),sky,reflection);
    reflection = mix(reflection,wall,smoothstep(-.18,-.025,ray.y));
  }
  float streak = texture2D(uBanks,coord * vec2(1.94,.075)).g;
  float soil = (1.-smoothstep(.06,.19,nearEdge))*(.5+.7*dirt.x) + .26*streak;
  float rain = outer*wet*max(.0,streak-.5)*dirt.x;
  float strength = (.045+.30*outer+.38*fresnel)*uEntryFx.z;
  diffuseColor.a = clamp(.105+.105*outer+.36*fresnel+.088*soil+.19*rain,.1,.76);
  outgoingLight = outgoingLight*.175 + reflection*strength/diffuseColor.a + env*(soil*.046+.19*rain);
`;

function finish(name, body, glass = false) {
  const mat = new THREE.MeshLambertMaterial({
    transparent: glass, depthWrite: !glass, emissive: glass ? 0 : 0x0b0b0b,
  });
  mat.customProgramCacheKey = () => 'entrance-' + name;
  mat.onBeforeCompile = shader => {
    weatherGround(shader);
    if (glass) Object.assign(shader.uniforms, townUniforms, { uEntryFx:FACADE_FX });
    shader.vertexShader = local + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + metric);
    shader.fragmentShader = local + (glass ? FIELD + TOWN_GLASS + '\nuniform vec4 uEntryFx;\n' : '') +
      shader.fragmentShader.replace('#include <opaque_fragment>', '{\n' + shared + body + '}\n#include <opaque_fragment>');
  };
  return mat;
}
export const entryMaterials = {
  entryGlass: finish('glass', glazing, true),
  entryStone: finish('stone', stone),
  entryMetal: finish('metal', metal),
  entryPull: finish('pull', pull),
};
