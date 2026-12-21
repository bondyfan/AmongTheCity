import { DoubleSide, MeshLambertMaterial, MeshDepthMaterial, RGBADepthPacking } from 'three';
import { lampDirectPatch } from '../../lampmap.js';
import { weatherGround, WEATHER } from '../../weather-material.js';

function material(kind, surface, extra = {}) {
  const m = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, ...extra });
  m.name = 'garden-' + kind;
  m.customProgramCacheKey = () => m.name;
  m.onBeforeCompile = (shader) => {
    lampDirectPatch(shader, true);
    shader.uniforms.uWeather = WEATHER;
    shader.vertexShader =
      'varying vec2 vPanel; varying vec3 vGarden;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vGarden = position;
        vPanel = uv;
      `,
      );
    shader.fragmentShader = 'varying vec2 vPanel; varying vec3 vGarden;\n' + shader.fragmentShader;
    if (kind === 'stone' || kind === 'wood') weatherGround(shader);
    else shader.fragmentShader = 'uniform vec4 uWeather;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n' + surface,
    );
  };
  return m;
}

// The mesh is real fence panels between the posts. Integrate wire coverage
// across a pixel at oblique angles so a long run doesn't flash in motion.
const mesh = `
  vec2 cells = vPanel*vec2(18.,9.);
  vec2 span = max(fwidth(cells),vec2(.0001));
  vec2 dist = abs(fract(cells+.5)-.5);
  vec2 halfWire = vec2(.041,.023);
  vec2 area = clamp((halfWire+.5*span-dist)/span,vec2(0.),min(vec2(1.),2.*halfWire/span));
  area = mix(area,2.*halfWire,smoothstep(.35,1.,span));
  diffuseColor.a = 1.-(1.-area.x)*(1.-area.y);
  if(diffuseColor.a<.004) discard;
  diffuseColor.rgb *= 1.32-.55*dist.x;
`;
const weather = `
  float cap = dot(viewMatrix[1].xyz,normalize(vNormal)) * (gl_FrontFacing ? 1. : -1.);
  diffuseColor.rgb *= 1.-.22*uWeather.y;
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.69,.75,.81),uWeather.x*smoothstep(.35,.91,cap));
`;
const stone = `
  vec2 q = vGarden.xz+vGarden.y*vec2(.59,1.33);
  float chip = texture2D(uBanks,q*.61).g;
  float patches = texture2D(uBanks,q*.48).r;
  float salt = texture2D(uBanks,q*1.93).g;
  float runs = texture2D(uBanks,vec2(vGarden.x+vGarden.z,vGarden.y*.16)*1.8).r;
  diffuseColor.rgb *= (.31+.47*chip+.41*salt+.46*patches) * (.54+.88*runs);
  diffuseColor.rgb *= mix(vec3(.58,.65,.49),vec3(1.),smoothstep(.2,.48,patches+.17*chip));
  vec2 bevel = abs(vPanel) - .5;
  float rim = .5-max(abs(bevel.x),abs(bevel.y));
  float aa = max(.001,fwidth(rim)*.58);
  if(vPanel.x<0.) {
    float joint = 1.-smoothstep(.006-aa,.006+aa,rim);
    diffuseColor.rgb *= 1.-.67*joint + .21*(1.-smoothstep(.003,.016,abs(rim-.014)));
  }
`;
const wood = `
  vec2 grain = vec2(vGarden.x+vGarden.z+.11*vGarden.y,vGarden.y*.19);
  float fissure = texture2D(uBanks,grain*2.7).r;
  float bark = texture2D(uBanks,grain*.95).g;
  diffuseColor.rgb *= .48+.61*bark+.75*fissure;
  diffuseColor.rgb *= mix(vec3(.41,.36,.33),vec3(1.),smoothstep(.25,.55,fissure));
`;
const veins = `
  if (vPanel.y>=0.) {
    float x = abs(vPanel.x), v = vPanel.y;
    float rib = 1.-smoothstep(.009,.058+fwidth(x),x);
    float fork = abs(fract((v-.26*x-.14*x*x)*7.)-.5);
    float vein = 1.-smoothstep(.013,.079,fork);
    float k = (1.-smoothstep(.021,.22,fwidth(v)))*(.47*rib+.24*vein);
    vec3 leaf = diffuseColor.rgb*(1.+vec3(1.1,1.,.51)*k);
    float hue = smoothstep(.19,.89,leaf.r/leaf.g);
    diffuseColor.rgb = mix(leaf,leaf.g*vec3(1.75,.39+.55*hue,.085),uWeather.z);
    diffuseColor.rgb *= vec3(1.+.45*uWeather.w,1.+.18*uWeather.w,1.)*(1.-.24*uWeather.y);
  }
`;

function breeze(shader, clock) {
  shader.uniforms.uGardenTime = clock;
  shader.vertexShader =
    'uniform float uGardenTime;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
    // The base of every shoot stays attached to its branch. Displace
    // both the colour and the shadow vertex by the same amount.
    vec3 p = instanceMatrix[3].xyz;
    float phase = dot(p,vec3(2.1,.8,1.5));
    float k = sin(uGardenTime*2.1+phase)*.039 + .017*sin(5.5*uGardenTime+phase*.57);
    float lever = length(mat3(instanceMatrix)*transformed);
    vec3 delta = vec3(k,.42*k,k*.63)*lever;
    transformed += (delta*mat3(instanceMatrix))/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);
    #include <project_vertex>
  `,
    );
}

export function finishes() {
  const clock = { value: 0 };
  const leaves = material('leaves', veins);
  const base = leaves.onBeforeCompile;
  leaves.onBeforeCompile = (shader) => {
    base(shader);
    breeze(shader, clock);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `
      #include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float through = max(0.,-dot(normal,directionalLights[0].direction));
        reflectedLight.directDiffuse += diffuseColor.rgb * RECIPROCAL_PI * (
          .085*directionalLights[0].color + directLight.color * vec3(1.13,.91,.38)*through);
      #endif
    `,
    );
  };
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  depth.customProgramCacheKey = () => 'garden-shoot-depth';
  depth.onBeforeCompile = (shader) => breeze(shader, clock);
  return {
    clock,
    leaves,
    depth,
    stone: material('stone', stone + weather),
    wood: material('wood', wood + weather),
    metal: material('metal', weather),
    wire: material('wire', mesh, { transparent: true, depthWrite: false, forceSinglePass: true }),
    flowers: material('flowers', ''),
  };
}
