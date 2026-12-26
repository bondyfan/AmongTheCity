import {
  Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial,
  MeshLambertMaterial, RepeatWrapping, RGBADepthPacking, Vector4,
} from 'three';
import { FAMILIES } from '../../typologycells.js';
import { polygonArea } from '../../geo.js';
import { INTERIOR } from '../../config.js';
import { rng } from '../../seeded.js';
import { ZINC, MORTAR, STUCCO, CLAY, STACK, LEAVES, TIMBER, NICHE, FLAGSTONE } from './geometry.js';

// The shell includes the house's rooms (negative atlas rect), structural
// wall panels, deck and inexpensive surface fittings. Retire only the last
// category, also in the sun's depth pass. Keep footpaths beyond the step.
const shellBoxes = /* glsl */`
  attribute vec4 aUvRect;
  float part() {
    if (aUvRect.x < -.5) return -1.;
    float h = instanceMatrix[1].y, d = length(instanceMatrix[2].xyz);
    if (abs(h - ${INTERIOR.slabT}) < .0005 || (abs(h-.288)<.0005 && abs(length(instanceMatrix[0].xyz)-1.67)<.001)) return 0.;
    if (abs(d - ${INTERIOR.linT + INTERIOR.extT}) < .0005) return ${STUCCO}.;
    return -2.;
  }
`;

function grains() {
  const size = 256, data = new Uint8Array(size*size*4), rand = rng(141563563);
  for (let i=0; i<data.length; ++i) data[i] = rand()*256;
  const t = new DataTexture(data,size,size);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Both the interior ceiling and deck are coarse, unsplit tiles. At a
// skewed gable those boxes can stick out beyond the street wall. Trim
// their exposed pixels against the parcel, keeping the full ceiling inside.
const wallSite = /* glsl */`
  uniform vec2 uRing[16];
  varying vec4 vPanel;
  bool outsideWall(vec2 p) {
    bool odd = false;
    vec2 a = uRing[15];
    for(int i=0;i<16;++i) {
      vec2 b = uRing[i];
      if((a.y>p.y)!=(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) odd = !odd;
      a = b;
    }
    return !odd;
  }
`;

const weather = /* glsl */`
  varying vec3 vFinish;
  varying vec3 vSite;
  uniform sampler2D uGrain;
  uniform vec4 uClimate;
  uniform vec4 uLime;
  vec4 aggregate(vec2 p) { return texture2D(uGrain,p/256.)-.5; }
  // Aggregate in the top coat, coarse inclusions and streaks run through
  // the joints between panels. Dimensions refer to the wall in metres.
  void renderCoat(inout vec3 c, inout vec3 N) {
    float kind = vFinish.x;
    #ifdef STREET_SHELL
      if (vPanel.w<-.5 && outsideWall(vSite.xz)) discard;
    #endif
    if (kind < -.5) { c *= vec3(.8469,.8308,.7758); return; }
    vec3 n = N * mat3(viewMatrix);
    vec3 p = vSite;
    vec2 uv = abs(n.y)>.82 ? p.xz : vec2(dot(p.xz,vec2(-n.z,n.x)),p.y);
    float wet = uClimate.y;
    vec4 sand = aggregate(uv*274.);
    vec4 grit = aggregate(uv*108.);
    vec4 chip = aggregate(uv*26.);
    vec4 mottle = aggregate(uv*2.7+.26*chip.xy);
    float grain = sand.x*.56 + grit.x*.32 + chip.x*.093 + mottle.x*.095;
    float rough = .26;
    if (kind == ${STUCCO}. || kind == ${MORTAR}.) {
      float h = vFinish.y;
      vec4 wash = aggregate(uv*.72);
      vec4 streak = aggregate(uv*vec2(12.,.81));
      vec4 flake = aggregate(uv*7.9+.43*chip.br+.21*grit.gr);
      float crust = mottle.z*.48 + flake.y*.272 + chip.g*.123 + wash.y*.59 + grit.r*.074;
      float cracks = abs(aggregate(uv*1.35+.042*chip.rg+.09*mottle.xy).b);
      float crack = (1.-smoothstep(.002,.006+.75*fwidth(cracks),cracks))*
        smoothstep(.195,.36, wash.a+mottle.r*.32)*(1.-smoothstep(.005,.04,fwidth(uv.x)));
      float broken = smoothstep(.22,.255,crust);
      if (kind == ${STUCCO}.) {
        c = uLime.rgb;
        float cap = vFinish.z;
        float shade = smoothstep(-.14,.86,cap + .07*mottle.g);
        c *= .435 + .565*shade;
        #ifdef STREET_SHELL
          // The top edge of each actual under-sill panel and its width.
          float dist = vPanel.y;
          float span = abs(vPanel.x);
          if (vPanel.z > .5) {
            float trim = 1.-smoothstep(.27,.40,span);
            c *= 1.-.56*trim*exp(-dist*8.6);
            c *= 1.-.16*exp(-abs(span-.29)*64.)*exp(-dist*3.1);
          }
          if (vPanel.w>.5) c *= mix(.37,.95,smoothstep(.03,.25,vPanel.w-.5));
          if (vPanel.z < -.5) {
            c = vec3(.205,.168,.132)*(1.+grain*.51);
            return;
          }
        #endif
        c *= 1. + wash.x*.19 + streak.g*.054 + grain + .054*mottle.y - crack*.39;
        float spall = smoothstep(.327,.35,crust+.13*(1.-smoothstep(.63,1.2,h)));
        c = mix(c,vec3(.39,.32,.24),spall*.81*(1.-smoothstep(.61,1.44,h)));
        c *= 1.-.19*smoothstep(.22,.57,streak.x+wash.b*.58)*(1.-smoothstep(.3,1.75,h));
        c *= 1.-.28*smoothstep(.25,.68,streak.r+wash.b*.42)*(1.-shade);
        rough = .26;
      } else {
        // Old lime, exposed brown render and cooler cement repairs.
        float old = smoothstep(-.22,-.19,crust+.1*streak.y);
        float repair = smoothstep(.05,.08,mottle.y*.26+wash.g+.12*chip.z);
        c = mix(c,vec3(.635,.594,.52),repair*.92);
        c = mix(c,vec3(.29,.215,.149),old*.78);
        float loss = smoothstep(.15,.168,crust-.14*h);
        c = mix(c,vec3(.253,.19,.143),loss);
        c *= 1.21+grain*.92 + wash.r*.29 + (broken-loss)*.18 - crack*.72;
        c *= 1.+.45*exp(-abs(crust-.107-.14*h)*62.);
        c *= 1.-.55*exp(-abs(crust-.155-.14*h)*64.);
        float soak = 1.-smoothstep(-.048,.162,h+.115*mottle.y+.03*chip.a);
        c *= mix(vec3(1.),vec3(.37,.406,.32),soak);
        c *= 1.-.52*vFinish.z*(1.-smoothstep(.12,1.,h));
        rough = .36;
      }
    } else if (kind == ${CLAY}.) {
      if (vFinish.y > -1.) {
        vec2 st = fract(vFinish.yz);
        vec2 edge = min(st,1.-st);
        vec2 fw = min(fwidth(vFinish.yz)*.5,.24);
        vec2 line = smoothstep(vec2(.044,.094)-fw,vec2(.044,.094)+fw+.01,edge);
        c *= (.46+.54*line.y)*(.74+.26*line.x)*(1.+.29*aggregate(floor(vFinish.yz)+.5).x);
      }
      c *= 1.+grain*1.21+mottle.z*.14;
      c += vec3(.25,.20,.12)*smoothstep(.34,.49,chip.z+mottle.g*.33)*.58;
      c *= .93+.18*aggregate(uv*1.35).b;
    } else if (kind == ${STACK}.) {
      vec2 bond = uv*vec2(3.83,12.2);
      bond.x += .5*mod(floor(bond.y),2.);
      vec2 seam = abs(fract(bond)-.5);
      float brick = (1.-smoothstep(.45,.5,seam.x))*(1.-smoothstep(.41,.49,seam.y));
      c = mix(vec3(.29,.239,.193),c*(1.+.38*aggregate(floor(bond)+.5).x),brick)*(1.+grain);
    } else if (kind == ${TIMBER}.) {
      c *= .93+aggregate(uv*vec2(85.,2.)).y*.38+grain*.36;
    } else if (kind == ${LEAVES}.) {
      c = mix(c,c*vec3(.83,.46,.25),uClimate.z);
    } else if (kind == ${FLAGSTONE}.) {
      vec2 rim=min(vFinish.yz,1.-vFinish.yz)*vec2(.68,.37);
      vec2 px=max(fwidth(vFinish.yz)*vec2(.68,.37),vec2(.001));
      vec2 seam=clamp((.004+.5*px-rim)/px,vec2(0.),min(vec2(1.),.008/px));
      c *= 1.+.66*grain+.15*mottle.r-.54*max(seam.x,seam.y);
    } else if (kind == ${NICHE}.) {
      vec2 sides = min(vFinish.yz,1.-vFinish.yz);
      float occlusion = min(sides.x,sides.y);
      c *= (.41+.54*smoothstep(.0,.11,occlusion))*(1.+grain);
      c *= .72+.28*smoothstep(.0,.22,1.-vFinish.z);
    } else {
      c *= 1.+.38*grain;
      rough = .09;
    }
    N = normalize(N + (vec3(grit.yz,chip.a)*.48+chip.rgb*.19+sand.gba*.52)*rough);
    c *= 1.-wet*(.13+.16*clamp(n.y,0.,1.));
    float snow = uClimate.x*smoothstep(.18,.83,n.y+mottle.g*.24);
    c = mix(c,vec3(.88,.916,.96)*(1.+.18*grain),snow);
  }
`;

// Preserve the live glass, its mask of four breakable lights, reflections,
// night lights and interior view. Cotton hangs behind it. The view offset
// shifts its pleats with respect to the real sash and the sill.
const lace = /* glsl */`
  vec4 brozanskaFabric(vec2 pane, float seed, vec3 eye, vec3 N) {
    vec3 ray = normalize(eye)*mat3(viewMatrix);
    vec3 side = normalize(N)*mat3(viewMatrix);
    vec2 uv = pane - .072*vec2(dot(ray.xz,vec2(-side.z,side.x)),ray.y)/max(.3,dot(side,ray));
    float x=uv.x, y=uv.y, f=fwidth(x);
    float fold = sin(108.*x+seed+y*.62+1.6*sin(25.*x));
    float gathers = sin(41.*x+seed+.92*y);
    float k = 1.-smoothstep(.005,.033,f);
    float line = y-.45-.028*cos(x*54.+seed)-.022*fold-.025*gathers;
    float hem = 1.-smoothstep(.0,.034,abs(line-.042));
    vec2 thread = vec2(x*19.,y*28.);
    float motif = sin(thread.x*6.28)*sin(thread.y*6.28);
    float weft = (1.-smoothstep(.015,.052,f))*sin(286.*x+8.*sin(y*96.));
    float gap = smoothstep(.043,.08,abs(x-.5)-.055*(1.-y));
    float cloth = smoothstep(-.012,.012,line)*(.86+.14*gap);
    float lace = .49+.34*hem+.25*k*motif+.16*weft;
    vec3 dark = vec3(.014,.019,.021);
    vec3 linen = vec3(.56,.56,.52)*(.73+.32*fold+.24*gathers+.16*k*cos(172.*x));
    vec3 c = mix(dark,linen,cloth*lace);
    if (seed>.6) {
      float blind = smoothstep(.08,.095,y-.52*(1.-seed));
      c = mix(dark,vec3(.48,.443,.39)*(.87+.25*k*cos(207.*y)),blind);
    }
    float valance = .42+.58*smoothstep(.01,.27,1.-pane.y);
    return vec4(c*valance,.83);
  }
`;

export function houseMaterials() {
  const grain = grains(), state = new Vector4();
  const depth = new MeshDepthMaterial({ depthPacking:RGBADepthPacking });
  depth.onBeforeCompile = shader => {
    shader.vertexShader = shellBoxes + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nif(part() < -1.5) gl_Position = vec4(2.,2.,2.,1.);');
  };
  depth.customProgramCacheKey = () => 'brozanska-depth';
  let glass;
  const all = new Set([depth, grain]);
  return {
    depth, grain,
    climate(c) { state.set(c.snow, c.wet, c.autumn, +c.bare); },
    glass(base) {
      if (glass) return glass;
      glass = base.clone();
      glass.userData.streetGlass = true;
      glass.onBeforeCompile = (sh, renderer) => {
        base.onBeforeCompile(sh,renderer);
        sh.fragmentShader = lace + sh.fragmentShader.replace(
          'vec4 blind=windowFabric(floor(vHome+.5)-1.,vPane,2.*footprint.y);',
          'vec4 blind=brozanskaFabric(vPane,vBlind,vViewPosition,vNormal);');
      };
      glass.customProgramCacheKey = () => 'brozanska-glass-'+base.customProgramCacheKey();
      all.add(glass);
      return glass;
    },
    finish(plan, hex, shell = false, wear = 1) {
      const mat = new MeshLambertMaterial({ vertexColors:true });
      if (!shell) mat.side = DoubleSide;
      const col = new Color(hex);
      mat.userData.houseFinish = { shell, lime:col, base:plan.y0, top:plan.top, wear };
      mat.onBeforeCompile = sh => {
        if (shell) {
          const points = new Float32Array(32);
          for (let i=0; i<16; i++) {
            const [x,z] = plan.ring[Math.min(i,plan.ring.length-1)];
            points.set([x-plan.fr.cx,z-plan.fr.cz],i*2);
          }
          sh.uniforms.uRing = {value:points};
          sh.uniforms.uWall = {value:new Vector4(Math.sign(polygonArea(plan.ring)),plan.sH*FAMILIES.house.band[0],plan.sH*(FAMILIES.house.band[1]-FAMILIES.house.band[0]),0)};
        }
        Object.assign(sh.uniforms, {
          uGrain:{value:grain}, uClimate:{value:state},
          uLime:{value:new Vector4(col.r,col.g,col.b,0)},
          uBase:{value:new Vector4(plan.fr.cx,plan.y0,plan.fr.cz,plan.top-plan.y0)},
        });
        sh.vertexShader = (shell ? shellBoxes+'uniform vec4 uWall; varying vec4 vPanel;\n' : 'attribute vec3 finish;\n') +
          'uniform vec4 uBase; varying vec3 vSite; varying vec3 vFinish;\n' +
          sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
            #ifdef USE_INSTANCING
              vSite = (instanceMatrix * vec4(position,1.)).xyz - uBase.xyz;
            #else
              vSite = position - uBase.xyz;
            #endif
            ${shell ? `vFinish = vec3(part(),vSite.y,uBase.w-vSite.y);
              float h = instanceMatrix[1].y;
              float exterior = -normal.z * uWall.x;
              float bay = abs(h-uWall.y)<.003 && exterior>.5 ? 1. : 0.;
              bool jamb = abs(h-uWall.z)<.003 || abs(h-${INTERIOR.groundLift+INTERIOR.entryH})<.003;
              float reveal = jamb && abs(exterior)<.5 ? .5+(.5-position.z*uWall.x)*.5 : 0.;
              bool lid = abs(h-${INTERIOR.slabT})<.0005 && vSite.y>2.7;
              vPanel = vec4(position.x,(.5-position.y)*h, exterior<-.5 && vFinish.x==${STUCCO}. ? -1. : bay,lid ? -1. : reveal);
              if(vFinish.x < -1.5) gl_Position = vec4(2.,2.,2.,1.);` : 'vFinish = finish;'}`);
        sh.fragmentShader = (shell ? '#define STREET_SHELL\n'+wallSite : '') + weather + sh.fragmentShader.replace('#include <normal_fragment_maps>', `
          renderCoat(diffuseColor.rgb,normal);
          if(vFinish.x<-.5) totalEmissiveRadiance += vec3(.01764,.01938,.02416);`)
          .replace('#include <opaque_fragment>', `
            if (vFinish.x == ${ZINC}.) {
              float fresnel = 1.-abs(dot(normal,normalize(vViewPosition)));
              vec3 r = reflect(-normalize(vViewPosition),normal)*mat3(viewMatrix);
              float skyBand = smoothstep(-.19,.4,r.y) + .56*pow(abs(r.x),15.);
              outgoingLight *= .77+.67*skyBand;
              outgoingLight *= 1.03 + fresnel*.65;
              outgoingLight += vec3(.045,.054,.072)*sqrt(max(0.,dot(outgoingLight,vec3(.333))));
            }
            #include <opaque_fragment>`);
      };
      mat.customProgramCacheKey = () => shell ? 'brozanska-shell' : 'brozanska-finish';
      return mat;
    },
    dispose() { for (const resource of all) resource.dispose(); }
  };
}
