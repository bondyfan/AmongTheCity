import { driverWindows } from '../../driver-pose/windows.js';
import { vehicleFinish } from './finish.js';

// Same packed vertices, window cutouts and paint masks as on the street.
// The preview has fixed softboxes, independent of the city weather.
export const studio = /* wgsl */ `
struct Part {
  projection:mat4x4f,
  model:mat4x4f,
  eye:vec4f,
  base:vec4f,
  options:vec4f,
}
@group(0) @binding(0) var<uniform> part:Part;
@group(0) @binding(1) var decals:texture_2d<f32>;
@group(0) @binding(2) var linearSampler:sampler;
@group(0) @binding(3) var<storage,read> bones:array<mat4x4f>;
${driverWindows}
${vehicleFinish}
struct Sample {
  @builtin(position) clip:vec4f,
  @location(0) p:vec3f,
  @location(1) n:vec3f,
  @location(2) color:vec3f,
  @location(3) uv:vec2f,
  @location(4) finish:vec4f,
  @location(5) lamps:vec2f,
}
@vertex fn vertex(
  @location(0) pos:vec4f, @location(1) normal:vec4f,
  @location(2) color:vec4f, @location(3) uv:vec2f,
  @location(4) paint:vec2f, @location(5) bits:vec4u, @location(6) weights:vec4f
) -> Sample {
  var v:Sample;
  let p=part.model*vec4f(pos.xyz,1.);
  v.clip=part.projection*p;
  v.p=p.xyz;
  v.n=(part.model*vec4f(normal.xyz,0.)).xyz;
  v.uv=uv;
  v.color=select(part.base.rgb,color.rgb,color.a>.5);
  if (part.options.w>.5) { v.color=bucketLeather(color.rgb,part.base.rgb); }
  v.finish=vec4f(0.,0.,0.,paint.y);
  if (part.options.x==0.) {
    v.clip.z-=f32(bits.z)*.000016;
    v.finish=vec4f(paint.x,step(128.,f32(bits.y)),weights.y,f32(bits.x)/255.);
    v.lamps=vec2f(f32(bits.w)/255.,step(.1,normal.w));
  }
  return v;
}

fn softbox(r:vec3f) -> vec3f {
  let roof=smoothstep(.04,.9,r.y);
  let edge=1.-smoothstep(.015,.083,abs(r.y-.14));
  let strip=1.-smoothstep(.15,.23,abs(abs(r.x)-.48));
  return vec3f(.12,.16,.22)*roof + vec3f(.86,.95,1.)*edge*.56 +
    vec3f(.92,.97,1.)*roof*strip + vec3f(.84,.72,.58)*max(0.,r.z)*smoothstep(.32,.43,r.y);
}

@fragment fn fragment(v:Sample) -> @location(0) vec4f {
  let mode=part.options.x;
  let code=part.options.y;
  let size=fwidth(v.p);
  if (mode==5.) {
    let panel=textureSampleLevel(decals,linearSampler,v.uv,0.);
    if (panel.a<.1) { discard; }
    return panel;
  }
  let pixel=vec2f(size.x,max(size.y,size.z));
  let n=normalize(v.n);
  let eye=normalize(part.eye.xyz-v.p);
  let view=clamp(dot(n,eye),0.,1.);
  let r=reflect(-eye,n);
  let env=softbox(r);
  let flake=pow(1.-view,3.);
  let l=normalize(vec3f(-.5,.9,-.35));
  if (mode==3.) {
    let edge=abs(v.uv-.5)*2.;
    let shadow=.73*(1.-smoothstep(.45,1.,length(edge*edge)));
    return vec4f(vec3f(0.),shadow);
  }
  if (mode==4.) {
    let t=paneTint(code);
    let alpha=mix(.22+.39*flake,.94,t);
    return vec4f((env*.31+vec3f(.018,.035,.057))*(1.-.77*t),alpha);
  }
  var base=v.color;
  let paint=v.finish.x;
  var gloss=v.finish.w*.45;
  if (mode==0.) {
    if (driverOpening(v.p,0u,u32(part.options.z))) { discard; }
    base=mix(base,part.base.rgb,paint);
    if (paint>.5 && code>=4.) { base=vinyl(base,v.p,code,pixel); }
    if (v.finish.z>.5) {
      let tex=textureSampleLevel(decals,linearSampler,v.uv,0.);
      base=mix(part.base.rgb,tex.rgb,tex.a);
    }
    if (v.finish.y>.5) {
      return vec4f((vec3f(.12,.16,.21)+env*.32)*(1.-paneTint(code)),1.);
    }
    gloss+=paint*.6;
  }
  let light=.30+.52*max(0.,n.y)+.79*max(0.,dot(n,l))+.26*max(0.,n.x)+.43*max(0.,n.z);
  let height=select(.45+.55*smoothstep(.16,.88,v.p.y),1.,mode==2.);
  let reflected=env*gloss*(.24+.52*flake);
  let spec=pow(max(0.,dot(r,l)),110.)*gloss;
  var c=base*light*select(height,1.,v.finish.z>.5)+reflected+spec;
  c+=v.lamps.x*vec3f(.51,.65,.77)+v.lamps.y*vec3f(.15,.001,.002);
  return vec4f(pow(max(vec3f(0.),c),vec3f(.4545)),1.);
}
`;
