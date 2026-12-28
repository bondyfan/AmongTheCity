import { WORLD_SAMPLES } from './world-samples.js';
import { screenReflection } from './screen-reflection.js';
import { forestPost } from './forest-light.js';
import { outdoorTone } from './outdoor-daylight.js';

// Linear HDR colour and the depth of the world pass. Only the final
// fullscreen pass encodes sRGB. The half-resolution pass shares its taps
// between ambient occlusion, bloom and the sunlight mask.
export const postShader = /* wgsl */ `
struct Controls {
  size:vec4f,     // inverse dimensions, depth coefficients
  camera:vec4f,   // pixels at one metre, exposure, blur, vertical blur scale
  effects:vec4f,  // AO, bloom, rays, flare
  sun:vec4f,
  light:vec4f,
  lift:vec4f,
  gain:vec4f,
  up:vec4f,
  shadow:mat4x4f,
  axes:mat3x3f,
  grove:vec4f,
  toSun:vec4f,
  contactSun:vec4f,
  night:vec4f,    // night highlights, outdoor daylight, film mix, daylight at the eye
  film:vec4f,     // golden hour, dusk to night, rain, outdoor exposure ratio
}
@group(0) @binding(0) var<uniform> u:Controls;
@group(0) @binding(1) var bilinear:sampler;
@group(0) @binding(2) var scene:texture_2d<f32>;
@group(0) @binding(3) var zmap:${WORLD_SAMPLES===1 ? 'texture_depth_2d' : 'texture_depth_multisampled_2d'};
@group(0) @binding(4) var filtered:texture_2d<f32>;
@group(0) @binding(5) var sunDepth:texture_depth_2d;
@group(0) @binding(6) var canopyMap:texture_2d<f32>;
@group(0) @binding(7) var compareSun:sampler_comparison;

struct Quad { @builtin(position) clip:vec4f, @location(0) uv:vec2f }
@vertex fn vertex(@builtin(vertex_index) id:u32) -> Quad {
  let p=vec2f(f32((id<<1u)&2u),f32(id&2u));
  return Quad(vec4f(p*2.-1.,0.,1.),vec2f(p.x,1.-p.y));
}
fn raw(p:vec2f) -> f32 {
  return textureLoad(zmap,clamp(vec2i(p),vec2i(0),vec2i(textureDimensions(zmap))-1),0);
}
fn linearDepth(z:f32) -> f32 {
  return u.size.z/(u.size.w+z);
}
// Reconstruct negative-Z view coordinates. On each axis the nearer
// depth difference gives the surface tangent, even beside a silhouette.
fn viewAt(px:vec2f) -> vec3f {
  let z=linearDepth(raw(px));
  return vec3f((px-.5/u.size.xy)*vec2f(1.,-1.)/u.camera.x,-1.)*z;
}
fn tangent(a:vec3f,b:vec3f) -> vec3f {
  return select(b,a,abs(a.z)<abs(b.z));
}
// A narrow post can fall between all the rotating taps at the foot of
// its shadow. Keep a fixed inner ring in metres on the receiving plane.
fn supportAngle(delta:vec3f,n:vec3f) -> f32 {
  let r2=dot(delta,delta);
  let angle=max(0.,dot(delta,n)-.004)*inverseSqrt(max(.0001,r2));
  return angle*(1.-smoothstep(.0064,.0441,r2));
}
const DAY_START=.02;
fn visibility(uv:vec2f) -> f32 {
  let day=smoothstep(DAY_START,.65,u.sun.w);
  // Anchor daylight samples at even pixel indices. The resolve can then
  // fetch the very same depth, including on odd-sized render targets.
  let grid=ceil(vec2f(textureDimensions(zmap))*.5);
  let px=select(floor(uv/u.size.xy),2.*floor(uv*grid),day>0.)+.5;
  let p=viewAt(px);
  let d=-p.z;
  if (u.effects.x==0. || d>80.) { return 1.; }
  let x=vec2f(select(2.,1.,day>0.),0.);
  let tx=tangent(viewAt(px+x)-p,p-viewAt(px-x));
  let ty=tangent(viewAt(px-x.yx)-p,p-viewAt(px+x.yx));
  let metres=d/u.camera.x;
  // Neither neighbour lies on a thin silhouette. Don't derive a normal
  // from the background, but allow for steep depth gradients on roads.
  if (day>0. && max(abs(tx.z),abs(ty.z))>.08+metres*(8.+d)) { return 1.; }
  let n=normalize(cross(tx,ty));
  let radius=clamp(mix(1.56,1.22,day)/metres,6.,125.);
  let bias=mix(.006+.0016*d,.0035+.0009*d,day);
  let inner2=mix(.08,.012,day);
  // Interleave four spiral orientations at half resolution. All distances
  // are in metres, so a car behind a foreground pole cannot shade the pole.
  let cell=vec2u(px*.5)&vec2u(1);
  let angle=f32(cell.x+cell.y*2u)*1.57079633;
  var dir=vec2f(cos(angle),sin(angle));
  var cavity=0.;
  for (var i=0;i<9;i++) {
    let v=f32(i)/8.;
    let span=2.+radius*v*v;
    let delta=viewAt(px+round(dir*span))-p;
    let r2=dot(delta,delta);
    let above=max(0.,dot(n,delta)-bias)*inverseSqrt(max(r2,.00001));
    // Close taps resolve shallow creases. Limit their reach in depth so
    // a foreground silhouette cannot paint a dark rim on a wall behind it.
    let footprint=span*metres;
    let reach2=mix(3.8,min(2.1,.10+6.*footprint*footprint),day);
    let weight=1.-smoothstep(inner2,reach2,r2);
    cavity+=above*weight*(1.+.18*day*(1.-v));
    dir=mat2x2f(-.73737,.67549,-.67549,-.73737)*dir;
  }
  // The reflection uniform uses forward +Z. viewAt reconstructs forward -Z.
  let viewUp=vec3f(u.up.xy,-u.up.z);
  let ground=u.night.y*smoothstep(.68,.92,dot(n,viewUp))*(1.-smoothstep(9.,19.,d));
  if (ground>.005 && textureDimensions(sunDepth).x>=4096u) {
    let steps=clamp(round(.07/max(vec2f(.001),vec2f(length(tx),length(ty)))),vec2f(1.),vec2f(12.));
    let right=vec2f(steps.x,0.);
    let up=vec2f(0.,steps.y);
    let a=max(supportAngle(viewAt(px+right)-p,n),supportAngle(viewAt(px-right)-p,n));
    let b=max(supportAngle(viewAt(px+up)-p,n),supportAngle(viewAt(px-up)-p,n));
    cavity+=ground*(max(a,b)+.35*min(a,b));
  }
  let contact=u.contactSun.w*smoothstep(.08,.38,dot(n,u.contactSun.xyz))*(1.-smoothstep(13.,35.,d));
  var blocked=0.;
  if (contact>.005) {
    // Start just above the receiving pixel. Allow thicker blockers as
    // the march spacing grows, then fade into the regular shadow map.
    let pad=.0035+.65*metres;
    let origin=p+n*(1.4*pad);
    for(var i=1;i<=5;i++) {
      let s=f32(i);
      let travel=s*(.008+.017*s);
      let ray=origin+u.contactSun.xyz*travel;
      if (ray.z>=0.) { break; }
      let st=.5/u.size.xy+ray.xy*vec2f(1.,-1.)*u.camera.x/(-ray.z);
      if (any(st<vec2f(0.)) || any(st>=1./u.size.xy)) { break; }
      let dz=-ray.z-linearDepth(raw(st));
      let thickness=.055+.26*travel;
      let hit=smoothstep(pad,2.4*pad,dz)*(1.-smoothstep(.35*thickness,thickness,dz-2.4*pad));
      blocked=max(blocked,hit*(1.-smoothstep(.04,.64,travel)));
    }
  }
  let ao=1.-min(.70,cavity*.221)*(1.-smoothstep(42.,80.,d));
  return ao*(1.-.5*contact*blocked);
}
// Filter four individual visibility values before any bilinear mixing.
// The depth window widens on distant roads where one pixel spans more ground.
fn daylightVisibility(pixel:vec2f,z:f32) -> f32 {
  let base=floor((pixel-1.)*.5);
  let last=vec2f(textureDimensions(filtered))-1.;
  let tolerance=.04+z*(.012+min(.035,z/u.camera.x));
  var darkness=0.;
  var taps=0.;
  for(var i=0;i<4;i++) {
    let off=vec2f(f32(i&1),f32(i>>1));
    let q=clamp(base+off,vec2f(0.),last);
    let at=q*2.+.5;
    let gap=abs(linearDepth(raw(at))-z);
    let delta=at-pixel;
    let k=(1.-smoothstep(.2*tolerance,tolerance,gap))*(1.-.09*dot(delta,delta));
    darkness+=(1.-textureLoad(filtered,vec2i(q),0).a)*k;
    taps+=k;
  }
  // Thin geometry may have no representative in the half-size buffer.
  return 1.-darkness/max(taps,.25);
}
// Integrate only the air between the eye and the first visible surface.
// A fixed subpixel pattern avoids a random shimmer when the camera rests.
fn woodlandAir(uv:vec2f) -> vec3f {
  let pixel=uv/u.size.xy;
  let ray=u.axes*vec3f((uv-.5)*vec2f(1.,-1.)/u.size.xy/u.camera.x,1.);
  let dir=normalize(ray);
  let lengthM=min(43.,length(ray)*linearDepth(raw(pixel)));
  if (lengthM<.65) { return vec3f(0.); }
  let phase=pow(max(0.,dot(dir,u.toSun.xyz)),4.);
  let jitter=fract(52.982*fract(dot(floor(pixel*.5),vec2f(.06711,.005837))));
  let stride=lengthM/10.;
  var lit=0.;
  for (var i=0;i<10;i++) {
    let p=dir*((f32(i)+jitter)*stride);
    let clip=u.shadow*vec4f(p,1.);
    let shadowUV=clip.xy*vec2f(.5,-.5)+.5;
    let gap=textureSampleCompareLevel(sunDepth,compareSun,shadowUV,clip.z*.5+.4999);
    let sky=textureSampleLevel(canopyMap,bilinear,(p.xz-u.grove.xy)*u.grove.z+.5,0.).r;
    let edge=1.-smoothstep(.88,1.,max(abs(clip.x),abs(clip.y)));
    lit+=gap*edge*(.32+.68*sky);
  }
  // Skylight scattered in shade is separate from direct shafts through gaps.
  let diffuse=mix(vec3f(.00019,.00031,.00043),vec3f(.000086,.000105,.000126),u.toSun.w);
  let air=diffuse*lengthM*(1.+u.grove.w);
  lit*=1.+u.light.w*(.82*phase*phase-.24);
  let shafts=lit*stride*(.00168+.010*phase)*vec3f(1.,.88,.59)*u.light.rgb;
  return u.up.w*(air+shafts);
}
@fragment fn soften(v:Quad) -> @location(0) vec4f {
  var glow=vec3f(0.);
  if (u.effects.y>0.) {
    let stepUV=u.size.xy*1.6;
    for(var i=0;i<4;i++) {
      let off=vec2f(f32(i&1),f32(i>>1))*2.-1.;
      let c=textureSampleLevel(scene,bilinear,v.uv+off*stepUV,0.).rgb;
      let y=max(max(c.x,c.y),c.z);
      // Limit glare by peak energy, preserving the colour of the flashing
      // bank even when a single sample sees a very bright LED.
      let glare=1.+u.night.x*.48*max(0.,y*u.camera.y-.85);
      glow+=c*(smoothstep(.52,1.96,y*u.camera.y)/glare);
    }
    // Prevent tiny lit markings on the wheel from bleeding into the hands.
    let near=smoothstep(.85,2.1,linearDepth(raw(v.uv/u.size.xy)));
    glow=min(glow*.25,vec3f(7.))*(.12+.88*near);
    // Reuse the four HDR samples for a soft shoulder on small bright gaps.
    glow*=1.+u.light.w*.42*smoothstep(.11,.92,glow.g);
  }
  glow*=u.effects.y;
  if (u.up.w>0.) { glow+=woodlandAir(v.uv); }
  return vec4f(glow,visibility(v.uv));
}
const LUMA=vec3f(.2126,.7152,.0722);
${outdoorTone}
fn adaptedTone(exposed:vec3f,a:mat3x3f,b:mat3x3f) -> vec3f {
  // Keep the existing response in rooms, at night and in bad weather.
  let peak=max(exposed.r,max(exposed.g,exposed.b));
  let shoulder=1.+u.night.x*.27*max(0.,peak-.42);
  let x=a*(exposed/(.6*shoulder));
  let c=clamp(b*((x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081)),vec3f(0.),vec3f(1.));
  var t=1.-c;
  t*=t; t*=t; t*=t*sqrt(t);
  var y=sqrt(c+c*t*.95);
  y+=.27*y*(1.-y)*(2.*y-1.);
  return clamp(mix(vec3f(dot(y*y,LUMA)),y*y,1.025),vec3f(0.),vec3f(1.));
}
// Compress before gamut clipping. One scale for all three channels keeps
// coloured lamps and warm reflections together through the shoulder.
fn filmShoulder(x:vec3f) -> vec3f {
  let high=max(0.,max(x.r,max(x.g,x.b))-.46);
  let knee=high*high/(.32+high);
  return x*(1.-u.night.z*(.30+.34*u.night.w)*knee/(1.+knee));
}
fn filmColor(c:vec3f,exposed:vec3f) -> vec3f {
  // Grade in approximately perceptual space. Saturation follows the colour
  // already present, leaving room for skin tones, brake lights and foliage.
  let p=sqrt(saturate(c));
  let y=dot(p,LUMA);
  let chroma=max(p.r,max(p.g,p.b))-min(p.r,min(p.g,p.b));
  let soft=1.-smoothstep(.07,.46,chroma);
  let gold=u.film.x;
  let night=u.film.y;
  let rain=u.film.z;
  let day=u.night.w*(1.-gold);
  let shade=1.-smoothstep(.14,.55,y);
  let lights=smoothstep(.25,.68,y)*(1.-smoothstep(.76,.985,y));
  let cool=smoothstep(-.025,.16,p.b-p.r);
  let warm=smoothstep(.015,.16,p.r-p.b);
  let green=smoothstep(.015,.12,p.g-max(p.r,p.b));
  let boost=(.23+.59*u.film.w+.18*night)*soft*(1.-.58*warm)*(1.-.52*green);
  var q=p+(p-y)*(.5*boost);
  q+=y*(1.-y)*(.36*(2.*y-.81)+(.56*night+.19*u.light.w)*shade);
  // Cyan skylight against sunlit ochre, turning indigo in the rain.
  let blue=mix(vec3f(-.16,.056,.115),vec3f(-.16,.12,.59),night);
  let shadows=mix(blue,vec3f(.038,-.095,.32),gold);
  q+=shadows*(shade*y*soft*(.42+.58*u.film.w+.54*rain)*(1.-.8*warm));
  q+=day*lights*mix(vec3f(.058,.024,-.056),vec3f(-.12,.005,.086),cool);
  q+=green*mix(vec3f(.036,.024,-.014),vec3f(-.025,.018,.068),shade)*(1.-night);
  q+=night*lights*mix(vec3f(.12,.032,-.112),vec3f(-.13,.061,.16),cool);
  // The sunset gradient runs from rose to honey to bright cream. Use
  // the HDR signal for the last step so the disc stays brighter than clouds.
  let amber=mix(vec3f(.72,.19,.23),vec3f(1.,.69,.105),smoothstep(.54,.955,y));
  let glow=smoothstep(.93,1.95,exposed.r);
  let sun=mix(mix(amber,vec3f(1.,.91,.54),glow),vec3f(1.,1.,.97),smoothstep(1.95,4.,exposed.r));
  let violet=mix(vec3f(.28,.18,.52),vec3f(.93,.40,.55),smoothstep(.54,.95,y));
  let sky=mix(sun,violet,smoothstep(-.05,.19,p.b-p.r)*(1.-glow));
  q=mix(q,sky,gold*smoothstep(.24,.83,y)*(.29+.61*soft));
  q+=gold*vec3f(.09,.039,-.103)*lights*(1.-cool);
  q=saturate(q);
  return mix(c,q*q,u.night.z);
}
fn outputColor(rgb:vec3f,uv:vec2f) -> vec3f {
  let a=mat3x3f(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);
  let b=mat3x3f(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  var exposed=max(rgb,vec3f(0.))*u.camera.y;
  if (u.night.z>0.) { exposed=filmShoulder(exposed); }
  var c=vec3f(0.);
  if (u.night.y<1.) { c=adaptedTone(exposed,a,b); }
  if (u.night.y>0.) {
    c=mix(c,saturate(b*daylightTone(a*exposed)),u.night.y);
  }
  let l=dot(c,LUMA);
  c=c*mix(vec3f(1.),u.gain.xyz,smoothstep(0.,.85,l))+u.lift.xyz*(1.-l)*(1.-l);
  c=mix(vec3f(dot(c,LUMA)),c,u.gain.w);
  if (u.night.z>0.) { c=filmColor(c,exposed); }
  c=clamp(c,vec3f(0.),vec3f(1.));
  let d=uv-.5;
  c*=1.-u.lift.w*smoothstep(.04,.5,dot(d,d));
  return select(c*12.92,1.055*pow(c,vec3f(1./2.4))-.055,c>vec3f(.0031308));
}
${screenReflection}
${forestPost}
@fragment fn compose(v:Quad) -> @location(0) vec4f {
  let uv=v.uv;
  let inv=u.size.xy;
  let pixel=textureLoad(scene,vec2i(v.clip.xy),0);
  var c=pixel.rgb;
  if (u.camera.z>.0005) {
    let delta=uv-vec2f(.5,.46);
    let blur=delta*vec2f(1.,u.camera.w)*smoothstep(.09,.49,length(delta))*u.camera.z;
    for(var i=1;i<=5;i++) { c+=textureSampleLevel(scene,bilinear,uv-blur*(f32(i)*.2),0.).rgb; }
    c/=6.;
  }
  if (pixel.a<= -2.) { c=vehicleScene(uv,-pixel.a,c); }
  else if (pixel.a<-.025) { c=reflectedScene(uv,-pixel.a,c); }
  if (u.effects.x+u.effects.y+u.up.w>0.) {
    let f=textureSampleLevel(filtered,bilinear,uv,0.);
    if (u.effects.x>0.) {
      // Blur only within a depth layer so the sky stays clean around trees.
      let z=linearDepth(raw(v.clip.xy));
      if (z<80.) {
        var shade=1.;
        if (u.sun.w>DAY_START) {
          shade=daylightVisibility(v.clip.xy,z);
        } else {
          var occ=f.a*2.;
          var taps=2.;
          for(var i=0;i<4;i++) {
            let off=vec2f(f32(i&1),f32(i>>1))*2.-1.;
            let q=uv+off*inv*1.6;
            let gap=abs(linearDepth(raw(q/inv))-z);
            let k=1.-smoothstep(.035,.12+z*.035,gap);
            occ+=textureSampleLevel(filtered,bilinear,q,0.).a*k;
            taps+=k;
          }
          shade=occ/taps;
        }
        c*=mix(shade,1.,smoothstep(.7,1.9,dot(c,LUMA)));
      }
    }
    if (u.effects.y+u.up.w>0.) {
      var haze=f.rgb*3.;
      var axis=vec2f(1.,0.);
      for(var i=0;i<8;i++) {
        let span=select(4.,11.,(i&1)==1);
        haze+=textureSampleLevel(filtered,bilinear,uv+axis*inv*span,0.).rgb;
        axis=mat2x2f(.7071,.7071,-.7071,.7071)*axis;
      }
      c+=haze/11.;
    }
  }
  if (u.sun.z>0.) {
    let delta=u.sun.xy-uv;
    if (u.effects.z>.001) {
      var rays=0.;
      for(var i=1;i<=9;i++) {
        let k=f32(i)/10.;
        rays+=(1.-k*.62)*step(raw((uv+delta*k)/inv),0.);
      }
      c+=u.light.rgb*u.effects.z*rays*.016*(1.-smoothstep(.05,.72,length(delta)));
    }
    if (u.effects.w>0.) {
      let disc=discVisibility(inv);
      let axis=(u.sun.xy-.5);
      let ratio=vec2f(inv.y/inv.x,1.);
      let halo=exp(-length(delta*ratio)*7.);
      let ghost=exp(-length((uv-.5+.58*axis)*ratio)*32.);
      c+=u.light.rgb*u.effects.w*disc*(.53*halo+.25*ghost);
    }
  }
  return vec4f(outputColor(c,uv),1.);
}
`;
