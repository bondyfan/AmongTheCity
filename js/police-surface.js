import * as THREE from 'three';
import { LAMP_DIRECT_U, LAMP_DIRECT_GLSL, LAMP_DIRECT_WORLD } from './lampmap.js';
import { localLight } from './roomlight.js';
import { laneSide } from './regions.js';
import { patrolCap } from './police-cap.js';
import { patrolVest, patrolInsignia } from './patrol-vest.js';

// Front, back (upside down) and hat patches in the original 1792 x 1280
// UV layout. The small crowd tile uses exactly the same untransformed UVs.
const badges = {
  pm03: [[626,579,48,20], [512,222,-148,-57], [1557,717,44,17]],
  pm06: [[512,616,112,37], [512,343,-116,-38]],
  pm07: [[556,595,64,23], [514,297,-136,-44]],
  pf01: [[417,494,55,24], [512,258,-158,-44], [1690,1227,45,21]],
};

let lettering;

const varying = /* glsl */`
  varying vec4 vUniform;
  varying vec2 vClothUV;
  uniform float uFemale;
`;

const portrait = /* glsl */`
  uniform float uLid, uCapped;
`;
const expression = /* glsl */`
  if (feature == 1.) {
    // Fit the volume of the two short haircuts under the band at the nape.
    float tuck = uCapped * smoothstep(1.686,1.713,position.y);
    transformed.z -= .014*tuck*smoothstep(.018,.075,position.z);
    transformed.x *= 1.-.058*tuck;
    // Close only the eyelids. The eyeballs have a separate UV island.
    if (uv.y < .37) {
      vec3 p = vec3(abs(position.x)-.032,position.y-mix(1.687,1.614,uFemale),
        position.z+mix(.112,.045,uFemale));
      float lid = (1.-smoothstep(.012,.024,abs(p.x)))*(1.-smoothstep(.006,.017,abs(p.y)))
        * (1.-smoothstep(.004,.024,p.z)) * uLid;
      transformed.y -= (p.y+.002)*lid;
      transformed.z -= .003*lid;
    }
  }
`;

const surface = /* glsl */`
  uniform vec4 uBar, uChest, uBack, uHat;
  uniform sampler2D uTape;
  uniform float uCzech, uRed;
  vec3 tape(vec3 dye, vec2 p, vec4 rect) {
    vec2 uv = (p-rect.xy)/rect.zw + .5;
    vec2 texel = uv * vec2(1.,.25);
    vec2 dx = dFdx(texel), dy = dFdy(texel);
    if (max(abs(uv.x-.5),abs(uv.y-.5)) > .5) return dye;
    return textureGrad(uTape,texel,dx,dy).rgb;
  }
  vec3 shoulderPatch(vec3 dye, vec3 p, float pixel) {
    // Project in bind space along the upper sleeve on each rig.
    vec2 offset = vec2(abs(p.x)-.30,p.y-mix(1.38,1.337,uFemale));
    if (dot(offset,vec2(.68,.73)) < -.034) return dye;
    vec2 q = vec2(-sign(p.x)*(p.z-mix(.016,.06,uFemale)),dot(offset,vec2(.73,-.68)));
    if (p.x > 0.) {
      vec2 uv = q / vec2(.085,.108) + .5;
      vec2 emblem = (vec2(8.,142.) + uv * vec2(198.,254.))/512.;
      vec2 dx = dFdx(emblem), dy = dFdy(emblem);
      if (max(abs(uv.x-.5),abs(uv.y-.5))<.5) return textureGrad(uTape,emblem,dx,dy).rgb;
      return dye;
    }
    float d = max(abs(q.x)-.034,abs(q.y)-.022);
    float aa = max(.0004,pixel*.38);
    float field = 1.-smoothstep(-aa,aa,d);
    vec3 tricolor = mix(vec3(.71),vec3(.44,.018,.033),smoothstep(-aa,aa,q.y));
    tricolor = mix(tricolor,vec3(.013,.055,.18),1.-smoothstep(-aa,aa,q.x+1.55*abs(q.y)));
    return mix(dye,mix(vec3(.009,.015,.029),tricolor,field),1.-smoothstep(.004-aa,.004+aa,d));
  }
`;

const finish = /* glsl */`
  vec3 bindP = vUniform.xyz;
  vec2 atlas = vClothUV * vec2(1792.,1280.);
  vec3 dye = diffuseColor.rgb;
  float featureId = vUniform.w;
  float skin = 0., eye = 0.;
  float pixel = length(fwidth(bindP));
  float detail = 1.-smoothstep(.001,.004,pixel);
  if (featureId > 3.5) {
    dye = texture2D(uTape,vClothUV).rgb;
    roughnessFactor = .79;
  } else if (featureId > 2.5) {
    // The bill curves below the band. Embroidery follows the crown.
    float seam = abs(fract(6.*vClothUV.x)-.5);
    float stitch = 1.-smoothstep(.005,.026,seam);
    float piping = 1.-smoothstep(.0006,.0023,abs(bindP.y-1.727+.084*(bindP.z+.02)));
    dye = vec3(.016,.029,.054) * (1.-.33*stitch);
    if (vClothUV.y < .5) {
      dye += vec3(.07,.085,.10)*piping;
      if (bindP.z < -.09) dye = tape(dye,bindP.xy,vec4(0.,1.761,-.114,-.029));
    } else {
      dye *= .63 + .58*smoothstep(.90,.97,vClothUV.x);
    }
    roughnessFactor = .79;
  } else if (featureId > .5) {
    // Separate eye islands, skin and solid hair on the same head mesh.
    eye = step(1170.,atlas.x)*step(atlas.x,1300.)*step(644.,atlas.y)*step(atlas.y,774.);
    vec3 face = vec3(abs(bindP.x),bindP.y-mix(1.687,1.614,uFemale),
      bindP.z+mix(.112,.045,uFemale));
    float cheek = 1.-smoothstep(.006,.041,length(face-vec3(.046,-.032,.003)));
    float brow = 1.-smoothstep(.006,.025,length(face.xy-vec2(.031,.01)));
    float shade = smoothstep(-.04,.046,face.y)*(1.-smoothstep(.015,.07,face.z));
    float pore = fract(52.982*fract(dot(floor(atlas),vec2(.06711,.00584))))-.5;
    skin = (1.-eye)*smoothstep(.022,.14,dye.r-dye.b);
    dye *= 1.+skin*(vec3(-.052,.051,.121)+cheek*vec3(.072,-.046,-.06)
      - .12*brow - .30*shade + .07*pore*detail);
    // Keep the eyelid shadow on the iris, with a smoother cornea.
    dye *= 1.+eye*(.21-.48*smoothstep(-.002,.005,face.y));
    roughnessFactor = mix(mix(.69,.56+.075*detail*pore,skin),.21,eye);
    dye = tape(dye,atlas,uHat);
  } else {
    // Navy field shirt and darker ballistic carrier. Preserve the folds,
    // uncovered hands, pale trim, hardware and the existing duty belt.
    float lum = dot(dye,vec3(.299,.587,.114));
    skin = smoothstep(.024,.10,dye.r-dye.b)*smoothstep(.13,.21,abs(bindP.x));
    float cloth = (1.-skin)*smoothstep(.09,.24,bindP.y);
    float shirt = smoothstep(.19,.62,lum)*step(atlas.y,940.)*step(atlas.x,1024.);
    vec3 fabric = vec3(.014,.028,.051)*(.34+5.1*sqrt(lum));
    fabric = mix(fabric,vec3(.085,.15,.235)*(.32+lum),shirt);
    if (uCzech > .5) {
      // Dark intervention uniform under the separate carrier. Suppress
      // the original shirt lettering and keep its highlights and folds.
      fabric = vec3(.014,.022,.035)*(.60+2.55*sqrt(lum));
      if (abs(bindP.x)<.17 && bindP.y>1.08 && bindP.y<1.4) fabric *= .54;
      vec2 oldBack = abs((atlas-uBack.xy)/uBack.zw);
      vec2 oldFront = abs((atlas-uChest.xy)/uChest.zw);
      if (min(max(oldBack.x,oldBack.y),max(oldFront.x,oldFront.y)) < .55)
        fabric = vec3(.012,.017,.024);
    }
    dye = mix(dye,fabric,cloth);
    if (uCzech > .5) dye = shoulderPatch(dye,bindP,pixel);
    if (uCzech < .5) dye = tape(tape(dye,atlas,uChest),atlas,uBack);
    dye = tape(dye,atlas,uHat);
    roughnessFactor = mix(.84,.59,skin);
  }
  diffuseColor.rgb = dye;
`;

const lighting = /* glsl */`
  // Sample the frame's existing pools here, before coverage is resolved.
  // The actual surface normal also distinguishes the underside of a chin
  // or cap peak from a horizontal surface facing the sky.
  if (uLampDMap.z > 0.) {
    ${LAMP_DIRECT_WORLD}
    vec3 fill = atcLampDirect(atcLampW,atcLampUp,0.,material.diffuseColor);
    float wrap = mix(.36,1.08,smoothstep(-.86,.42,atcLampUp));
    reflectedLight.indirectDiffuse += fill * wrap;
  }
  #if NUM_HEMI_LIGHTS > 0
    // Soft bounce under the jaw. No view-dependent contour on hair or skin.
    float facing = dot(normal,hemisphereLights[0].direction);
    irradiance += hemisphereLights[0].groundColor * (.43-.24*facing)
      + hemisphereLights[0].skyColor * (.11+.20*skin);
    // The two small corneas reflect the available sky.
    float glint = max(0.,dot(reflect(-geometryViewDir,normal),hemisphereLights[0].direction));
    reflectedLight.indirectSpecular += hemisphereLights[0].skyColor*eye*.22*pow(glint,8.);
  #endif
  if (uBar.w > 0.) {
    vec3 toBar = uBar.xyz + vViewPosition;
    float d2 = dot(toBar,toBar);
    vec3 L = toBar * inversesqrt(max(d2,.0001));
    float incidence = max(0.,dot(normal,L));
    float sheen = pow(max(0.,dot(reflect(-L,normal),geometryViewDir)),18.);
    vec3 flash = mix(vec3(.028,.20,1.),vec3(.87,.026,.033),uRed)
      * uBar.w * (1.-smoothstep(16.,49.,d2))/(1.+d2);
    reflectedLight.directDiffuse += flash * material.diffuseColor * incidence * .76;
    reflectedLight.directSpecular += flash * incidence * sheen * (.042+.092*skin+.12*eye);
  }
`;

// One material per deployed body so partners sharing an atlas can stand
// beside different light bars. Textures, cap buffers and the program are shared.
export function fitPatrol(body) {
  const avatar = body.avatar, base = body.parts?.cluster;
  const layout = badges[avatar?.id];
  if (!layout || !base?.skeleton || typeof document === 'undefined') return null;
  const [chest,back,hat=[-10,-10,1,1]] = layout;
  const material = avatar.material.clone();
  const bar = new THREE.Vector4(0,0,0,0);
  const position = new THREE.Vector3();
  const geometry = patrolCap(avatar);
  const czech = laneSide()>0;
  lettering ??= patrolInsignia(czech);
  const uniforms = {
    uChest:{value:new THREE.Vector4(...chest)}, uBack:{value:new THREE.Vector4(...back)},
    uHat:{value:new THREE.Vector4(...hat)}, uFemale:{value:+(avatar.sex==='f')},
    uTape:{value:lettering}, uBar:{value:bar}, uRed:{value:0},
    uCzech:{value:+czech}, uCapped:{value:+!!geometry}, uLid:{value:0},
  };
  material.customProgramCacheKey = () => 'patrol-uniform-1';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,LAMP_DIRECT_U,uniforms);
    shader.vertexShader = varying + portrait + 'attribute float feature;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUniform = vec4(position,feature);
        vClothUV = uv;
        ${expression}`);
    shader.fragmentShader = varying + surface + LAMP_DIRECT_GLSL + shader.fragmentShader
      .replace('#include <map_fragment>', 'if (vUniform.w < 2.5) {\n#include <map_fragment>\n}')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n'+finish)
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n'+lighting)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        #ifndef TONE_MAPPING
          // Above the wet film range even for one covered sample out of four.
          if (uLampDMap.z > 0. && uLampDK.x < .5) gl_FragColor.a = 9.;
        #endif`);
  };
  localLight(material);
  base.material = material;
  base.receiveShadow = true;
  const accessories = [];
  function attach(buffer,name) {
    const mesh = new THREE.SkinnedMesh(buffer,material);
    mesh.name = name;
    mesh.bindMode = base.bindMode;
    mesh.bind(base.skeleton,base.bindMatrix);
    mesh.boundingSphere = base.boundingSphere;
    mesh.renderOrder = 2;
    mesh.receiveShadow = true;
    base.add(mesh);
    accessories.push(mesh);
  }
  if (geometry) attach(geometry,'patrol-cap');
  if (czech) attach(patrolVest(avatar),'patrol-vest');

  let patrol;
  material.onBeforeRender = (renderer,scene,camera) => {
    material.map = avatar.material.map;
    const seed = body.state.seed;
    const t = (performance.now()*.001 + seed*.017) % (3.4 + (seed%19)*.089);
    uniforms.uLid.value = .1+.9*Math.max(0,1-Math.abs(t-.09)/.085);
    const lamps = patrol?._cop;
    const lamp = lamps?.st === 1 ? lamps.l : lamps?.st === 2 ? lamps.r : null;
    bar.w = 0;
    uniforms.uRed.value = +(!!lamps?.redLeft && lamps.st === 1);
    if (!patrol?.siren || !lamp?.parent) return;
    lamp.getWorldPosition(position).applyMatrix4(camera.matrixWorldInverse);
    bar.set(position.x,position.y,position.z,1);
  };
  return {
    assign(car) {
      patrol = car;
      for (const mesh of accessories) mesh.visible = base.material === material;
    },
    dispose() {
      for (const mesh of accessories) mesh.removeFromParent();
      material.dispose();
    },
  };
}
