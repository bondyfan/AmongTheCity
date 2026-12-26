import { Vector4, Color } from 'three';
import { CHUNK } from '../../config.js';

// Project reflected rays onto nearby facing elevations, including the side
// street beyond the two strips used by the shop windows. No scene capture.
const LIMIT = 6;
const blank = n => Array.from({length:n},()=>new Vector4(0,0,0,0));

export function facingWalls(world, id, edges) {
  const candidates = new Map(), cells = world.city?.chunkIndex;
  if (!cells) return [];
  for (const {x,z,ux,uz,length} of edges) {
    const cx=x+ux*length/2, cz=z+uz*length/2;
    for (let i=Math.floor((cx-72)/CHUNK); i<=Math.floor((cx+72)/CHUNK); i++)
      for (let j=Math.floor((cz-72)/CHUNK); j<=Math.floor((cz+72)/CHUNK); j++)
        for (const b of cells.get(i+','+j)?.buildings ?? []) {
          if (!b.o || b._id===id || !(b.h>=3)) continue;
          for (let k=0;k<b.o.length;k++) {
            const [a,c]=b.o[k], [end,f]=b.o[(k+1)%b.o.length];
            const dx=end-a, dz=f-c, span=Math.hypot(dx,dz);
            if (span<6 || Math.abs(dx*ux+dz*uz)<span*.76) continue;
            const tx=a+dx*.5-cx, tz=c+dz*.5-cz;
            const across=ux*tz-uz*tx;
            if (across<6 || across>66) continue;
            const side = Math.max(0,Math.abs(ux*tx+uz*tz)-span*.5);
            const score=across+side*.65;
            if (score>72 || score>=(candidates.get(b.o[k])?.score ?? Infinity)) continue;
            candidates.set(b.o[k],{b,score,segment:new Vector4(a,c,dx,dz)});
          }
        }
  }
  return [...candidates.values()].sort((a,b)=>a.score-b.score || a.b._id-b.b._id || a.segment.x-b.segment.x || a.segment.y-b.segment.y).slice(0,LIMIT);
}

const reflection = /* glsl */ `
  uniform vec4 uOpposite[${LIMIT}], uCladding[${LIMIT}];
  uniform vec3 uGlassAir;
  uniform float uPitch[${LIMIT}];
  uniform float uStreetBase;
  varying float vStreetPane;

  vec3 avenueGlass(vec3 p, vec3 ray, float wobble) {
    float wet = uGlassAir.x;
    vec3 sky = mix(vec3(.46,.59,.78),vec3(.129,.295,.58),smoothstep(.0,.54,ray.y));
    sky = mix(sky,vec3(.41,.44,.47),wet*.81);
    // The fallback follows the avenue atlas. The cross street is drawn
    // directly from the facing walls, with open sky in between.
    vec3 result = frontage(p,ray,sky,sky);
    float closest=75.;
    for(int i=0;i<${LIMIT};i++) {
      vec4 wall = uOpposite[i];
      vec4 facing = uCladding[i];
      if (facing.w<=0.) continue;
      vec2 n = vec2(-wall.w,wall.z);
      float den = dot(ray.xz,n);
      if (abs(den)<.001) continue;
      float t = dot(wall.xy-p.xz,n)/den;
      if (t<=1. || t>=closest) continue;
      float width = length(wall.zw);
      float s = dot(p.xz+t*ray.xz-wall.xy,wall.zw)/width;
      float h = p.y+t*ray.y-uStreetBase;
      float pitch = uPitch[i]*min(3.2,width*.16);
      float slope = clamp(min(s,width-s)*.82,0.,pitch);
      float chimney = 1.-smoothstep(.20,.33,abs(s-width*.62));
      slope += chimney*.68*uPitch[i];
      float roof = h-facing.w;
      if (s<0. || s>width || roof>slope+.1) continue;
      closest=t;
      vec2 bay = vec2(s/width,h/facing.w)*max(vec2(1.),floor(vec2(width/2.65,facing.w/3.3)+.5));
      vec2 d = abs(fract(bay)-.5);
      float opening = (1.-smoothstep(.19,.25,d.x))*(1.-smoothstep(.24,.31,d.y));
      float mullion = 1.-smoothstep(.0,.038,d.x);
      float cornice = 1.-smoothstep(.018,.085,.5-d.y);
      vec3 c = mix(facing.rgb,vec3(.047,.063,.078),opening*(1.-mullion*.54));
      c *= 1.-.33*cornice;
      float band = smoothstep(.19,.235,d.x)*(1.-smoothstep(.235,.284,d.x));
      c *= 1.+.18*band*(1.-smoothstep(.24,.31,d.y));
      float chimneyShade = .62*chimney*step(pitch-.25,roof);
      vec3 tile = mix(vec3(.32,.107,.06),vec3(.81,.87,.94),uGlassAir.y);
      c = mix(c,tile*(1.-chimneyShade),smoothstep(-.17,.03,roof)*uPitch[i]);
      c *= 1.-.5*(1.-smoothstep(.0,.24,abs(roof)));
      result = mix(c,sky,smoothstep(slope-.08,slope+.1,roof));
    }
    result *= mix(vec3(.048,.075,.13),vec3(1.),uGlassAir.z);
    return result * (1.+.06*wobble);
  }
`;

// Preserve the game's instance data, quarter-pane holes, blinds, interior
// view and night lights. Only the outside of selected windows is coated.
const coating = /* glsl */ `
  if (gl_FrontFacing && vStreetPane>.5 && vHome>=0. && uFx.z>.0) {
    vec3 eye = normalize(vViewPosition);
    vec3 p = cameraPosition - vViewPosition*mat3(viewMatrix);
    float angle = 1.-clamp(dot(normal,eye),0.,1.);
    float amount = (1.-bars)*(1.-smoothstep(43.,80.,length(vViewPosition)));
    amount *= 1.-litOn*clamp(uNight.y,0.,1.);
    vec3 ray = reflect(-eye,normal)*mat3(viewMatrix);
    // Millimetric bow in each sheet breaks the reflection at a mullion.
    float bow = (vPane.x-.5)*(.012+.009*vBlind);
    ray.xz += vec2(-ray.z,ray.x)*bow;
    ray.y += (vPane.y-.5)*.009+.009*(vBlind-.5);
    vec3 mirror = avenueGlass(p,ray,vBlind-.5);
    float fresnel = angle*angle;
    float rim = .5+.5*smoothstep(.02,.15,trim);
    float reveal = mix(.63,1.,smoothstep(.0,.32,1.-vPane.y));
    float alpha = mix(.47,.67,plain)+(.2*fresnel+.04*uGlassAir.x);
    float strength = mix(.138,.275,plain)+.33*fresnel;
    vec3 tint = mix(vec3(.57,.59,.57),vec3(.19,.23,.27),plain);
    // Faint roller blinds just inside a few office windows. Their lower
    // edges shift against the frame, leaving the room lights visible.
    float depth = ray.y/max(.42,dot(eye,normal));
    float drop = smoothstep(.83,.845,vBlind)*plain;
    float blind = drop*smoothstep(.0,.025,vPane.y+.07*depth-(.63+.29*fract(vBlind*35.)));
    vec3 inner = mix(outgoingLight*tint,vec3(.23,.207,.166)*uGlassAir.z,blind);
    // A linen screen recessed behind selected domestic sashes. The
    // weave disappears before its spacing falls below the pixel footprint.
    if (plain<.5 && vHome<.5) {
      vec3 n = normal*mat3(viewMatrix);
      float x = vPane.x+.105*dot(ray.xz,vec2(n.z,-n.x))/max(.38,dot(eye,normal));
      float side = min(x,1.-x);
      float fabric = (1.-smoothstep(.085,.18+.18*vBlind,side))*smoothstep(.23,.41,vBlind);
      float folds = .74+.26*cos(71.*x+3.*vBlind)*(1.-smoothstep(.02,.07,footprint.x));
      vec3 linen = vec3(.34,.303,.246)*folds*uGlassAir.z;
      inner = mix(inner,linen,fabric*.75);
      alpha += fabric*.19;
    }
    vec3 coated = inner*reveal + mirror*strength*rim*(.76+.24*reveal);
    outgoingLight = mix(outgoingLight,coated,amount);
    diffuseColor.a = mix(diffuseColor.a,mix(max(alpha,diffuseColor.a*.78),alpha,plain),amount);
  }
`;

export function glaze(model, edges, world, weather) {
  const mesh = model._glass;
  if (!mesh || !edges.length) return;
  const source = mesh.material, material = source.clone();
  const segments = blank(3), walls = blank(LIMIT), cladding = blank(LIMIT);
  const pitch = new Float32Array(LIMIT), first = new Float32Array(segments.length);
  const base=model.plan.y0;
  edges.forEach(({x,z,ux,uz,length,ground},i)=>{
    first[i]=base+ground;
    segments[i].set(x,z,ux*length,uz*length);
  });
  const other = facingWalls(world,model.f._id,edges);
  other.forEach(({segment,b},i)=>{
    walls[i].copy(segment);
    pitch[i]=b.r==='flat' || b.t==='office' ? 0 : 1;
    const color=new Color(b.c ?? 0xd7bfa7);
    cladding[i].set(color.r,color.g,color.b,b.h);
  });
  material.name = 'miru-front:glass';
  material.userData.streetGlass = true;
  material.onBeforeCompile = (shader,renderer) => {
    source.onBeforeCompile(shader,renderer);
    Object.assign(shader.uniforms,{
      uMiruSides:{value:segments}, uFirstPane:{value:first}, uStreetBase:{value:base}, uPitch:{value:pitch},
      uOpposite:{value:walls}, uCladding:{value:cladding}, uGlassAir:{value:weather},
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uMiruSides[3];
        uniform float uFirstPane[3];
        varying float vStreetPane;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vStreetPane=0.;
        for (int i=0;i<3;i++) {
          vec4 side = uMiruSides[i];
          vec2 offset = instanceMatrix[3].xz-side.xy;
          float span = length(side.zw);
          float t = dot(offset,side.zw);
          float d = dot(offset,vec2(-side.w,side.z));
          if (instanceMatrix[3].y>uFirstPane[i] && t>0. && t<span*span && abs(d)<.55*span
              && abs(dot(instanceMatrix[0].xz,vec2(-side.w,side.z)))<span*.001) vStreetPane=1.;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', reflection+'\nvoid main() {')
      .replace('#include <opaque_fragment>', coating+'\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = ()=>'miru-glass-v1/'+source.customProgramCacheKey();
  mesh.material=material;
  return {
    mesh,
    update(models) {
      for (let i=0;i<other.length;i++) {
        const {b}=other[i];
        cladding[i].w=models.get(b._id)?.damaged ? 0 : b.h;
      }
    },
    dispose() {
      if (mesh.material===material) mesh.material=source;
      material.dispose();
    }
  };
}
