import { windowShader } from './window-pass.js';
import { giShader } from './gi-shader.js';
import { interior } from './interior.js';
import { IMP_COLS, IMP_ROWS, IMP_AO_MAX, IMP_WOOD1, IMP_LEAF0 } from '../treeshader.js';
import { vegetation } from './vegetation.js';
import { ground } from './ground.js';
import { reflections } from './reflections.js';
import { streetlights } from './streetlights.js';
import { distantLights } from './distant-lights.js';
import { mirror } from './mirror.js';
import { water } from './water.js';
import { windscreen } from './windscreen.js';
import { cabin } from './cabin.js';
import { facade } from './facade.js';

// Different clip conventions: THREE's perspective and shadow projections
// produce [-w,w] in Z. WebGPU clips at [0,w] and samples textures from the top.
export const shader = /* wgsl */ `
struct Light {
  position: vec4f,
  color: vec4f,
  direction: vec4f,
}
struct Frame {
  view: mat4x4f,
  shadow: mat4x4f,
  sun: vec4f,
  sunlight: vec4f,
  ambient: vec4f,
  bounce: vec4f,
  haze: vec4f,
  zenith: vec4f,
  eye: vec4f,
  weather: vec4f,
  scales: array<vec4f,4>,
  lights: array<Light,24>,
  shift: vec4f,
  town: vec4f,
  foot: vec4f,
  ground: vec4f,
  daylight: vec4f,
  sky: vec4f,
  solar: vec4f,
  streak: vec4f,
  grid: array<vec4f,64>,
  carLocal: mat4x4f,
  bounds: vec4f,
  screen: vec4f,
  trim: vec4f,
  sill: vec4f,
  cabLights: array<vec4f,2>,
  cabTint: array<vec4f,2>,
  canopy: vec4f,
  season: vec4f,
  wood: vec4f,
  lamps: vec4f,
  nearTown: vec4f,
  farTown: vec4f,
  landEdge: vec4f,
  wall: vec4f,
  gi: vec4f,
  scroll: vec4f,
  roofMetres: array<vec4f,4>,
  roofAverage: array<vec4f,4>,
}
struct Item {
  model: mat4x4f,
  color: vec4f,
  glow: vec4f,
  surface: vec4f,
  uv: vec4f,
  flags: vec4f,
  more: vec4f,
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> items: array<Item>;
@group(0) @binding(2) var<storage, read> bones: array<mat4x4f>;
@group(1) @binding(0) var depth: texture_depth_2d;
@group(1) @binding(1) var pcf: sampler_comparison;
@group(1) @binding(2) var paving: texture_2d_array<f32>;
@group(1) @binding(3) var repeatSampler: sampler;
@group(1) @binding(4) var normals: texture_2d_array<f32>;
@group(1) @binding(5) var stone: texture_2d<f32>;
@group(1) @binding(6) var stoneNormal: texture_2d<f32>;
@group(1) @binding(7) var stoneRough: texture_2d<f32>;
@group(1) @binding(8) var field: texture_2d<f32>;
@group(1) @binding(9) var groundSampler: sampler;
@group(1) @binding(10) var foliage: texture_2d<f32>;
@group(1) @binding(11) var leafAlpha: texture_2d<f32>;
@group(1) @binding(12) var windows: texture_2d<f32>;
@group(1) @binding(13) var cirrus: texture_2d<f32>;
@group(1) @binding(14) var canopyMaps: texture_2d_array<f32>;
@group(1) @binding(16) var woodMask: texture_2d<f32>;
@group(2) @binding(0) var albedo: texture_2d<f32>;
@group(2) @binding(1) var texSampler: sampler;
@group(2) @binding(2) var emission: texture_2d<f32>;
${ground}
${facade}
${interior}
${vegetation}
${reflections}
${cabin}
${water}
${windscreen}

struct Vertex {
  @location(0) position: vec4f,
  @location(1) normal: vec4f,
  @location(2) color: vec4f,
  @location(3) uv: vec2f,
  @location(4) paint: vec2f,
  @location(5) joints: vec4u,
  @location(6) weights: vec4f,
  @builtin(vertex_index) vertexId: u32,
  @builtin(instance_index) index: u32,
}
struct Varying {
  @builtin(position) clip: vec4f,
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) tint: vec4f,
  @location(3) uv: vec2f,
  @location(4) params: vec4f,
  @location(5) @interpolate(flat) index: u32,
  @location(6) finish:vec4f,
}
fn pose(v:Vertex) -> mat4x4f {
  let item = items[v.index];
  if (item.flags.y < 0.) {
    var model = item.model;
    model[3] -= vec4f(frame.shift.xyz,0.);
    return model;
  }
  if (item.flags.y > 0.) {
    let ids = v.joints + vec4u(u32(item.flags.y)-1u);
    let w = v.weights / max(dot(v.weights,vec4f(1.)),.001);
    return item.model * (bones[ids.x]*w.x + bones[ids.y]*w.y + bones[ids.z]*w.z + bones[ids.w]*w.w);
  }
  return item.model;
}
fn project(pos:vec4f) -> vec4f {
  return vec4f(pos.xy, (pos.z+pos.w)*.5, pos.w);
}
fn localPosition(v:Vertex) -> vec4f {
  let item = items[v.index];
  var p = v.position.xyz;
  if (item.surface.w == 9.) {
    let origin = item.model[3].xz - select(vec2f(0.),frame.shift.xz,item.flags.y<0.);
    let location = origin+frame.ground.xy;
    let wind = sin(vec2f(1.7,1.1)*frame.ground.z+mat2x2f(.21,.07,.13,-.19)*location);
    let offset = mat2x2f(.066,-.023,.033,.055)*wind*(v.position.w*v.position.w);
    p += vec3f(offset.x,0.,offset.y);
    let distance = length(item.model[3].xyz-select(vec3f(0.),frame.shift.xyz,item.flags.y<0.));
    let coarse = step(50.,item.surface.y);
    let detail = coarse*smoothstep(12.,38.,distance);
    let meadow = smoothstep(.16,.42,item.model[1].y);
    let fade = 1.-smoothstep(item.surface.x,item.surface.y,distance);
    let width = mix(1.,mix(.68+.24*detail,1.+.78*detail,meadow),coarse)*smoothstep(0.,.28,fade);
    p *= vec3f(width,fade*(1.+.2*detail),width);
  }
  if (item.surface.w>=21. && item.surface.w<=23.) {
    let relative=item.model[3].xyz-select(vec3f(0.),frame.shift.xyz,item.flags.y<0.);
    let root=relative+frame.eye.xyz;
    let d=length(relative);
    let time=frame.ground.z;
    if (item.surface.w==23.) {
      let phase=dot(root.xz,vec2f(3.13,7.83));
      let t=time*(1.9+.43*sin(phase))+phase;
      p.y+=abs(p.x)*sin(72.*time+phase)*1.3;
      p*=1.-smoothstep(8.,11.,d);
      p+=vec3f(.52*cos(t)+.23*sin(2.4*t),.26*sin(2.25*t)+.18*cos(.71*t),.44*sin(t*1.12));
    } else {
      if (item.surface.w==22.) {
        p.x+=.057*p.y*p.y*sin(2.1*time+root.x*.61+root.z);
        p.y*=1.-.72*frame.weather.x;
      }
      p*=1.-smoothstep(19.,27.,d);
    }
  }
  if (item.surface.w == 10.) {
    if (v.uv.x==1.) { p.y*=item.uv.x; }
    if ((v.uv.x==0. && item.uv.y==2.) || (v.uv.x==2. && item.uv.y!=2.)) { p=vec3f(0.); }
  }
  return vec4f(p,1.);
}
@vertex fn caster(v:Vertex) -> @builtin(position) vec4f {
  return project(frame.shadow * (pose(v) * localPosition(v)));
}
struct Twig { @builtin(position) clip:vec4f, @location(0) uv:vec2f }
@vertex fn leafCaster(v:Vertex) -> Twig {
  return Twig(project(frame.shadow*(pose(v)*localPosition(v))),v.paint);
}
// Paired side shoots fork away from the stem. Use the same silhouette
// in the sun shadow and the colour pass, including the gaps near the tips.
fn branch(uv:vec2f) -> f32 {
  let t=-uv.x-2.;
  let side=abs(uv.y);
  let u=(t-.165*side+.033*side*side)*15.+.32*uv.y+.16*sin(24.*t+side*2.7);
  let finger=abs(fract(u)-.5)*2.;
  let tip=.79+.205*sin(floor(u)*17.+sign(uv.y));
  // Space between twigs extends almost to the spine, with shorter
  // branchlets towards the leading edge and the drooping outer tips.
  let offshoot=min(tip-side,.99-finger-.58*side);
  return max(.78-6.*side,offshoot);
}
@fragment fn leafMask(v:Twig) {
  let mask=textureSample(leafAlpha,repeatSampler,vec2f(v.uv.x,1.-v.uv.y)).g;
  if ((v.uv.x>=0. && mask<.41) || (v.uv.x< -1.5 && branch(v.uv)<.085)) { discard; }
}
@vertex fn vertex(v:Vertex) -> Varying {
  let item = items[v.index];
  let mat = pose(v);
  let p = mat * localPosition(v);
  var out: Varying;
  out.clip = project(frame.view * p);
  out.clip.z += item.flags.z * out.clip.w;
  out.position = p.xyz;
  let m = mat3x3f(mat[0].xyz,mat[1].xyz,mat[2].xyz);
  let squared = vec3f(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
  out.normal = normalize(m * (v.normal.xyz/max(squared,vec3f(1e-14))) + vec3f(0.,1e-10,0.));
  let col = mix(vec4f(1.),v.color,item.flags.x);
  out.tint = item.color * col;
  if (item.surface.w == 10. && v.uv.x > .5) { out.tint = vec4f(.105,.066,.042,1.); }
  if ((item.surface.w == 12. || item.surface.w == 13.) && v.uv.y < .5) { out.tint = col; }
  out.uv = v.uv*item.uv.xy + item.uv.zw + v.uv.yx*item.more.xy;
  if (item.more.z > 0. && item.surface.w != 8.) { out.uv.y = 1.-out.uv.y; }
  out.params = vec4f(v.position.w,v.paint,v.normal.w);
  if (item.surface.w == 2.) {
    out.uv=v.uv;
    out.tint = vec4f(mix(col.rgb,item.color.rgb,v.paint.x),item.color.a);
    out.params.x = f32(v.joints.y)/64.;
    out.finish = vec4f(f32(v.joints.x)/255.,v.weights.y,f32(v.joints.w)/255.,v.weights.x);
    out.clip.z -= f32(v.joints.z)*.0000028;
  }
  if (item.surface.w == 10.) {
    out.uv=v.uv;
    if (v.uv.x>=3.) {
      let corner=v.uv-vec2f(3.,0.);
      var pos=mat[3].xyz;
      if (v.normal.y<-.5) {
        let grid=vec2f(${IMP_COLS}.,${IMP_ROWS}.);
        let id=item.uv.z;
        let radius=sqrt(squared.x);
        let right=normalize(vec3f(frame.view[0].x,frame.view[1].x,frame.view[2].x));
        let up=normalize(vec3f(frame.view[0].y,frame.view[1].y,frame.view[2].y));
        let axis=mix(up*radius,m[1],smoothstep(.42,.93,abs(up.y)));
        let center=pos+axis*item.more.x;
        let span=(corner*2.-1.)*item.uv.w;
        // Move the card in front of its stem along the viewing ray, keeping
        // the projected outline and branch attachment fixed at all angles.
        let push=item.uv.w*radius*.5;
        pos=(center+span.x*radius*right+span.y*axis)*(1.-push/max(length(center),push+.5));
        out.params=vec4f(span.x,span.y+item.more.x,0.,0.);
        out.finish=vec4f(right,1.);
        out.normal=up;
        out.tint=item.color;
        out.uv=(vec2f(id%grid.x,floor(id/grid.x))+corner)/grid;
      } else {
        let r=corner.y*1.45*item.more.y;
        let xz=normalize(v.normal.xz)*r;
        let y=mix(-item.uv.x-.3/max(.1,sqrt(squared.y)),item.more.z,corner.x);
        pos+=m*vec3f(xz.x,y,xz.y);
        out.finish.w=2.;
        out.tint=vec4f(vec3f(.101,.071,.044)*v.color.r,1.);
        out.uv=vec2f(1.,0.);
      }
      out.position=pos;
      out.clip=project(frame.view*vec4f(pos,1.));
    }
  }
  if (item.surface.w==12. || item.surface.w==13.) {
    let shell=crownLight((p.xyz-mat[3].xyz)/max(vec3f(.01),sqrt(squared)));
    out.params.x=shell.x;
    out.params.w=shell.y;
    if (v.joints.w==1u) {
      let geo=vec3f(v.joints.xyz)/127.5-1.;
      out.finish=vec4f(normalize(m*(geo/max(squared,vec3f(1e-14)))),1.);
      if (item.surface.w==13. && v.uv.y>.5) {
        out.tint+=vec4f(item.color.rgb*v.weights.x*.5,0.);
      }
    }
  }
  if (item.surface.w == 3.) { out.params.w=step(.28125,v.uv.x); }
  if (item.surface.w == 8.) { out.uv = v.position.xy+.5; }
  if (item.surface.w == 7. && (abs(v.normal.z)<.5 || item.uv.z<0.)) {
    out.params.x = -2.;
  }
  if (item.surface.w == 9.) {
    let cell = u32(floor(v.uv.x)*3. + floor(item.color.r*83.))%4u;
    out.uv = (vec2f(f32(cell),step(.265,mat[1].y))+fract(v.uv))/vec2f(4.,2.);
  }
  if (item.surface.w == 16.) {
    out.uv=vec2f(v.position.x,(v.position.y-item.uv.w)/item.uv.z)/item.uv.x;
  }
  // The lens shares more.x with the nearby vehicle table, not a UV shear.
  if (item.surface.w == 17.) { out.uv=v.uv; }
  if (item.surface.w == 25.) {
    out.uv=v.uv;
    out.tint.a*=1.-smoothstep(115.,150.,item.more.x-v.position.w);
  }
  if (item.surface.w == 24.) {
    let edge=v.vertexId&3u;
    out.uv.x=select(1.,-1.,edge==0u || edge==3u);
  }
  out.index = v.index;
  return out;
}

fn shadowAt(p:vec3f,n:vec3f) -> f32 {
  let h = frame.shadow * vec4f(p + n*.074,1.);
  let uv = h.xy*vec2f(.5,-.5)+.5;
  if (any(uv<vec2f(0.)) || any(uv>vec2f(1.)) || abs(h.z)>1.) { return 1.; }
  let z = h.z*.5+.5-.00014;
  let d = .66/f32(textureDimensions(depth).x);
  return .25*(textureSampleCompareLevel(depth,pcf,uv+vec2f(d,d),z)
    +textureSampleCompareLevel(depth,pcf,uv+vec2f(-d,d),z)
    +textureSampleCompareLevel(depth,pcf,uv+vec2f(d,-d),z)
    +textureSampleCompareLevel(depth,pcf,uv-vec2f(d,d),z));
}
${giShader}
${windowShader}
${streetlights}
${distantLights}
${mirror}

fn fogAmount(distance:f32) -> f32 {
  let mist=frame.ground.w*mix(.17,.18,frame.ambient.w)*smoothstep(12.,182.,distance);
  // A low optical depth is visible long before the streaming fog wall.
  // Keep the first rows of trees and the walls behind them at the same
  // optical depth. Strong white airlight erases the shaded leaf clusters.
  let air=(1.-frame.ambient.w)*(1.-frame.ground.w)*.16*smoothstep(23.,236.,distance);
  return max(mist+air,smoothstep(frame.haze.w,frame.zenith.w,distance));
}
fn roofCover(p:vec3f,dir:vec2f,reach:f32) -> f32 {
  let uv=.5+(p.xz+dir*reach)*frame.town.w;
  let h=textureSampleLevel(field,repeatSampler,uv,0.).gb*127.5-32.;
  return step(h.y+1.,h.x)*smoothstep(0.,1.25,(h.x-p.y)/reach);
}
// Reject the wall behind a surface. A nearby building and its farther
// roofline occupy the same sector of the sky, so only take the higher one.
fn skyLoss(p:vec3f,n:vec3f) -> f32 {
  let point=p+(frame.eye.xyz-frame.town.xyz);
  let reach=1.-smoothstep(.31,.43,max(abs(point.x),abs(point.z))*frame.town.w);
  if (reach<=0.) { return 0.; }
  var dir=vec2f(.924,.383);
  var shade=0.;
  for (var i=0;i<4;i++) {
    let weight=clamp(1.+1.45*dot(n.xz,dir),0.,2.);
    shade+=weight*max(roofCover(point,dir,3.8),.8*roofCover(point,dir,12.));
    dir=vec2f(-dir.y,dir.x);
  }
  return .25*shade*reach;
}

// Tufts have many overlapping cutouts. Keep the fragment shader small,
// shade both faces from the same normal, and never sample glass or paint.
@fragment fn blade(v:Varying) -> @location(0) vec4f {
  let item=items[v.index];
  let tex=textureSample(albedo,texSampler,v.uv);
  if (v.tint.a*tex.a<item.surface.z) { discard; }
  let n=normalize(v.normal);
  let base=v.tint.rgb*tex.rgb*grassTint();
  let day=1.-frame.ambient.w;
  let hemi=mix(frame.bounce.rgb,frame.ambient.rgb,n.y*.5+.5)*mix(.74,1.48,day);
  var sun=frame.sunlight.rgb*max(dot(n,frame.sun.xyz),0.);
  if (frame.sun.w>0. && item.more.w>0.) { sun*=shadowAt(v.position,n); }
  var light=(hemi+sun*mix(.52,1.,day))*underTrees(v.position);
  if (frame.bounce.w>0.) {
    light+=localLight(v.position,n,vec3f(0.),0.,0.).diffuse;
  }
  let tip=smoothstep(.08,.98,v.params.x);
  let rgb=base*mix(vec3f(.58,.65,.59),vec3f(1.13,1.03,.86),tip)*(light*.31831+.026*day);
  return vec4f(mix(rgb,frame.haze.rgb,fogAmount(length(v.position))*item.flags.w),1.);
}

override alphaTest:bool = false;
override blended:bool = false;
override surfaceKind:f32 = -1.;
@fragment fn fragment(v:Varying, @builtin(front_facing) front:bool) -> @location(0) vec4f {
  let item = items[v.index];
  let kind = select(item.surface.w,surfaceKind,surfaceKind>=0.);
  let tex = textureSample(albedo,texSampler,v.uv);
  let pixel = fwidth(v.uv);
  let unitWidth = fwidth(v.params.yz);
  let stoneWidth = fwidth(v.position);
  let dpx=dpdx(v.position);
  let dpy=dpdy(v.position);
  let auxX = dpdx(v.params.yz);
  let auxY = dpdy(v.params.yz);
  let dx = dpdx(v.position.xz);
  let dy = dpdy(v.position.xz);
  if (kind==24.) {
    let feather=1.-smoothstep(.44,1.,abs(v.uv.x));
    return vec4f(v.tint.rgb*(1.-frame.lamps.w),v.tint.a*(1.-.35*frame.lamps.w)*feather*(1.-.88*frame.weather.x));
  }
  if (kind==16.) { return glassRain(v.uv,item,v.position,pixel); }
  if (kind==17.) { return driverMirror(v.uv,item); }
  var alpha = v.tint.a*tex.a;
  var film=0.;
  var foam=0.;
  let footprint=max(length(dx),length(dy));
  let w=v.position.xz+frame.ground.xy;
  var scanned = vec3f(1.);
  if (alphaTest && kind==13. && v.params.y>=0.) {
    let st=vec2f(v.params.y,1.-v.params.z);
    if (textureSampleGrad(leafAlpha,repeatSampler,st,auxX,auxY).g<.41) { discard; }
    scanned=textureSampleGrad(foliage,repeatSampler,st,auxX,auxY).rgb;
  }
  if (kind == 5.) {
    let d = abs(v.uv-.5);
    let r = length(max(d-vec2f(.13,.21),vec2f(0.))*vec2f(2.78,3.55));
    alpha *= .55*(1.-smoothstep(.24,1.,r));
  }
  if (kind == 6.) {
    let d = v.uv-.5;
    alpha *= .64*exp2(-dot(d,d)*28.);
  }
  if (alphaTest && kind!=10. && alpha < item.surface.z) { discard; }
  let eye = normalize(-v.position);
  var n = normalize(select(-v.normal,v.normal,front));
  let distance = length(v.position);
  var base = v.tint.rgb*tex.rgb;
  if (kind == 7. && v.params.x < -1.5) { base = v.tint.rgb*vec3f(.847,.831,.776); }
  var rough = item.surface.x;
  var metal = item.surface.y;
  let night = frame.ambient.w;
  var emitted=vec3f(0.);
  var transmission=0.;
  var shell=v.params.xw;
  if (kind==10. && v.finish.w>0.) {
    base=v.tint.rgb;
    alpha=1.;
    if (v.finish.w<1.5) {
      let dims=vec2f(textureDimensions(albedo));
      let lod=clamp(log2(max(.01,max(pixel.x*dims.x,pixel.y*dims.y)*.8)),0.,log2(dims.x/${IMP_COLS}.)-4.);
      let cell=textureSampleLevel(albedo,texSampler,v.uv,lod);
      alpha=smoothstep(.15,.83,cell.a*(1.+.22*lod));
      if (alpha<.08) { discard; }
      // RGB is premultiplied by sample coverage, including in the mip chain.
      let data=cell.rgb/max(cell.a,.001);
      let raw=data.rg*2.-1.;
      let xy=raw/max(1.,length(raw));
      let right=v.finish.xyz;
      let up=v.normal;
      n=normalize(right*xy.x+up*xy.y+cross(right,up)*sqrt(max(0.,1.-dot(xy,xy))));
      let shellZ=.76*sqrt(max(0.,.86-dot(v.params.xy,v.params.xy)));
      shell=crownLight(right*v.params.x+up*v.params.y+eye*shellZ);
      let ao=max(0.,data.b-${IMP_LEAF0})*${IMP_AO_MAX/(1-IMP_LEAF0)};
      transmission=smoothstep(${IMP_WOOD1},${IMP_LEAF0},data.b);
      let tips=smoothstep(.98,1.66,ao);
      // Mip filtering blends shade and sky gaps at distance. Keep the
      // leaf colour in linear light and preserve the more muted conifers.
      let species=floor(item.uv.z*.5);
      let needles=species==6. || species==7.;
      let diffuse=mix(v.tint.rgb,vec3f(dot(v.tint.rgb,vec3f(.30,.58,.12))),.13);
      let leaf=diffuse*ao*mix(vec3f(.94,.91,.85),vec3f(1.13,1.04,.69),tips)
        *select(1.12,.91,needles);
      base=mix(vec3f(.041,.029,.019),leaf,transmission);
    }
  }
  if (kind==19.) {
    rough=clamp(v.params.y,.045,1.);
    metal=v.params.z;
  }
  if (kind==10. && v.uv.x>1.5) {
    base=mix(base,vec3f(.49,.54,.61),frame.weather.x*smoothstep(.18,.84,n.y));
  }
  if (kind==12. || kind==13. || (kind==10. && v.finish.w==0. && v.uv.x<.5)) {
    let p=v.position+frame.eye.xyz;
    if (kind!=10. && v.uv.y<.5) {
      let along=select(p.x,p.z,abs(n.x)>abs(n.z));
      let bark=vec2f(along+.039*noise(p.zy*5.)+.014*noise(p.xy*15.),p.y*.285);
      let seam=noise(bark*13.);
      let split=noise(bark*37.);
      let grain=noise(bark*154.);
      let ridge=smoothstep(.04,.51,seam*.55+split*.31+grain*.14);
      base*=.16+ridge*(.08+.54*seam+.78*split+.63*grain);
      if (distance<19.) {
        let blotch=noise(p.xz*4.+p.y*.9)*.58+noise(bark*7.)*.29+grain*.13;
        let damp=smoothstep(.54,.77,blotch)*(1.-smoothstep(10.,19.,distance));
        base=mix(base,vec3f(.087,.113,.034)*(.24+1.3*split+grain*.44),damp*.72);
      }
      emitted+=base*frame.sunlight.rgb*.019;
    } else {
      let fogLight=mix(.93,.68,smoothstep(-.2,.95,n.y))*(1.-.17*frame.weather.y);
      let needles=kind==12. && v.params.y< -1.5;
      if (needles) {
        let q=v.params.yz;
        let edge=branch(q);
        let side=abs(q.y);
        let tuft=noise(q*vec2f(32.,6.));
        let spine=1.-smoothstep(.012,.036,side);
        var density=edge+.43*(tuft-.5);
        var pigment=.48+tuft;
        if (distance<22.) {
          let detail=1.-smoothstep(8.,22.,distance);
          let fine=1.-smoothstep(4.,10.,distance);
          let pins=noise(vec2f(q.x*243.+side*43.,q.y*58.));
          // Secondary sprays grow in opposing pairs off each side shoot.
          let fork=abs(fract((-q.x-.165*side+.033*side*side)*15.+.32*q.y)-.5);
          let needle=noise(vec2f(q.x*161.+fork*14.,side*106.-fork*7.));
          density+=detail*(.54*(pins-.5)+.87*(needle-.5)*fine)*smoothstep(.01,.29,side);
          pigment+=detail*(.73*(pins-.5)+.84*(needle-.5));
        }
        let fade=1.-smoothstep(1.16,3.8,distance);
        if (density<.052+.13*(1.-smoothstep(7.,24.,distance))+fade*1.35) { discard; }
        base*=vec3f(1.42,1.05,.81)*max(.12,pigment);
        base=mix(base,vec3f(.061,.039,.023),spine*.86);
        let mantle=smoothstep(.22,.7,.62*tuft+.38*noise(p.xz*1.8+p.y*.63));
        base=mix(base,vec3f(.69,.75,.83),mantle*frame.weather.x*(.52+.46*abs(n.y)));
      } else if (kind==13.) {
        let sunward=smoothstep(-.4,.95,n.y);
        base*=scanned*mix(vec3f(13.9,7.6,21.),vec3f(16.6,8.75,22.5),sunward);
      } else {
        let st=vec2f(p.x+.71*p.z,p.y+.35*p.z);
        let broad=noise(st*1.72);
        let fine=noise(st*8.6);
        let grain=noise(st*19.7);
        let coverage=.27*broad+.44*fine+.29*grain;
        let lobe=select(n,v.finish.xyz,v.finish.w>.5);
        if (alphaTest && coverage<.591-.26*abs(dot(lobe,eye))) { discard; }
        n=normalize(mix(n,lobe,.35)+vec3f(broad-.5,grain-.5,fine-.5)*.51);
        base*=vec3f(.92,.9,.88)*(.54+1.02*coverage)*(.39+.64*noise(st*4.3)+.58*grain);
      }
      let leafReach=select(39.,3.,kind==13.);
      if (alphaTest && !needles && distance<leafReach) {
        // Use the triangle plane, not the crown's spherical lighting normal.
        // Cut the nearest clumps with an actual twig from the leaf atlas.
        let axis=abs(cross(dpx,dpy));
        let flat=axis.y>max(axis.x,axis.z);
        let xz=axis.x>axis.z;
        let q=select(select(p.xy,p.zy,xz),p.xz,flat);
        let gx=select(select(dpx.xy,dpx.zy,xz),dpx.xz,flat);
        let gy=select(select(dpy.xy,dpy.zy,xz),dpy.xz,flat);
        let scale=vec2f(2.85,1.93);
        let cell=q*scale+vec2f(.36*sin(q.y*11.),.32*sin(q.x*9.));
        let jitter=hash(floor(cell));
        let tiled=vec2f(select(fract(cell.x),1.-fract(cell.x),jitter<.5),fract(cell.y));
        let region=vec2f(.325,.57);
        let leaf=vec2f(.52,.033)+region*tiled;
        let opacity=textureSampleGrad(leafAlpha,repeatSampler,leaf,gx*scale*region,gy*scale*region).g;
        let amount=1.-smoothstep(select(9.,1.6,kind==13.),leafReach,distance);
        let density=opacity*.75+.25*noise(q*12.7);
        if (density<.404*amount+1.1*(1.-smoothstep(1.02,2.64,distance))) { discard; }
        let tint=textureSampleGrad(foliage,repeatSampler,leaf,gx*scale*region,gy*scale*region).rgb;
        base*=mix(vec3f(1.),(.55+clamp(tint*vec3f(7.,3.5,9.),vec3f(.02),vec3f(1.6)))*(.74+.46*jitter),amount);
      }
      base*=fogLight*vec3f(1.10,.96,.85);
      transmission=select(1.,.34,needles)*(1.-frame.weather.x*.82);
    }
    var load=smoothstep(.15,.83,n.y);
    if (kind==10. && item.uv.y==1.) {
      let snowLine=v.uv.y+.31*(noise(p.xz*1.4+p.y*.76)-.5);
      load=.053+.74*smoothstep(.075,.46,snowLine);
    }
    base=mix(base,vec3f(.78,.84,.92),frame.weather.x*load);
  }
  var paneWeight=0.;
  var paneCell=vec2f(.5);
  var paneDetail=0.;
  if (kind==14.) {
    let style=round(v.uv.x*16.);
    let pane=style==5. || style==10.;
    var bar=0.;
    if (pane) {
      paneCell=fract(v.params.yz*8.);
      let g=max(vec2f(.0001),unitWidth*8.);
      let span=vec2f(length(stoneWidth.xz),stoneWidth.y);
      let width=.034*g/max(span,vec2f(.0001));
      let edge=1.-smoothstep(width-g*.5,width+g*.5,min(paneCell,1.-paneCell));
      paneDetail=1.-smoothstep(.24,.63,max(g.x,g.y));
      bar=max(edge.x,edge.y)*paneDetail;
      let trim=select(vec3f(.042,.049,.054),vec3f(.78,.76,.70),style==5.);
      base=mix(base*(.82+.30*paneCell.y),trim,bar);
      paneWeight=1.-bar;
      rough=mix(.95,.58,bar);
    } else {
      let surface=wallMaterial(style,v.position,n,base,dpx,dpy);
      base=surface.base;
      n=surface.normal;
      rough=surface.rough;
      if (style==8. || style==4.) { metal=.57; }
      if (style!=14.) { emitted+=base*vec3f(1.,.86,.62)*v.params.y*.28*smoothstep(.1,.7,frame.daylight.x); }
    }
    emitted+=vec3f(1.,.74,.42)*v.uv.y*frame.daylight.y*smoothstep(.1,.7,frame.daylight.x)*(1.-.85*bar);
  }
  if (kind==15.) {
    let style=roofStyle(v.uv);
    if (style>=0) {
      base=roofColour(style,v.position+frame.eye.xyz,n,dpx,dpy,v.tint.rgb);
    } else {
      let size=vec2i(textureDimensions(windows));
      let room=textureLoad(windows,clamp(vec2i(v.params.yz*vec2f(size)),vec2i(0),size-1),0);
      emitted+=room.rgb*(tex.a*step(room.a,frame.daylight.x)*frame.daylight.y);
      if (distance<95. && abs(n.y)<.22) {
        paneWeight=smoothstep(.08,.92,tex.a);
        if (paneWeight<.9) {
          let wall=wallMaterial(0.,v.position,n,base,dpx,dpy);
          let amount=(1.-paneWeight)*(1.-smoothstep(54.,95.,distance));
          base=mix(base,wall.base,amount);
          n=normalize(mix(n,wall.normal,amount));
        }
      }
    }
  }
  if (kind == 3. && v.params.x >= 0.) {
    let layer = clamp(i32(round(v.params.x)),0,12);
    let s = street(layer,v.position,dx,dy,base,n,v.uv,false,v.params.w);
    base = s.base; n = s.normal; rough = s.rough;
    if (!blended && s.water>.01 && n.y>.78 && layer>=6 && distance<82.) {
      let wet=wetStone(w,layer,footprint,s.water);
      film=wet.x*(1.-smoothstep(52.,82.,distance));
      n=normalize(mix(n,vec3f(0.,1.,0.),min(.96,film*1.14))+vec3f(wet.y,0.,wet.z));
      rough=mix(rough,.09,film);
      base*=1.-film*.23;
    }
  } else if (kind==11. && distance>=112. && frame.weather.x>.001) {
    base=mix(base,vec3f(.74,.80,.88),.96*frame.weather.x*smoothstep(.48,.93,n.y));
    rough=.94;
  } else if (kind == 11. && distance < 112.) {
    let layer = select(select(6,9,base.g>.16),0,base.g>base.r*1.12 && base.g>base.b*1.21);
    let s = street(layer,v.position,dx,dy,base,n,v.uv,true,.5);
    base = s.base; n = s.normal; rough = s.rough;
  }
  if (kind == 8.) {
    metal = .08;
    base = mix(base,vec3f(.16,.23,.31),.35);
  }
  if (kind == 2.) {
    base = v.tint.rgb;
    if (v.finish.y>.5 && item.more.z>=0.) { base=mix(item.color.rgb,tex.rgb,tex.a); }
    rough = mix(clamp(v.params.z,.045,.95),rough,v.params.y);
    metal = mix(v.finish.x,metal,v.params.y);
  }
  if (kind == 4.) {
    let stream=river(w,v.position.xz,v.tint.rgb,v.params.xyz,dx,dy,item);
    n=stream.normal;
    base=stream.colour;
    foam=stream.foam;
    film=.85;
    rough=.12;
    metal=0.;
  }
  var rgb = base;
  if (kind != 1.) {
    let hemi = mix(frame.bounce.rgb,frame.ambient.rgb,n.y*.5+.5);
    let L = frame.sun.xyz;
    let h = normalize(eye+L);
    var shadow = 1.;
    if (frame.sun.w > 0. && item.more.w > 0.) { shadow = shadowAt(v.position,n); }
    // The canopy attenuates incident daylight, not emission or the lamps
    // under it. A snow-covered forest floor receives more diffuse bounce.
    var canopyLight=1.;
    if (kind!=4. && kind!=8. && (kind<18. || kind>20.) && frame.canopy.w>0.) {
      canopyLight=underTrees(v.position);
    }
    let sun = frame.sunlight.rgb * shadow * canopyLight;
    let refl = reflect(-eye,n);
    var pool=Pool(vec3f(0.),vec3f(0.));
    if (frame.bounce.w>0.) {
      let coat=select(0.,.44+.51*(1.-rough),kind==2. || kind==8.);
      pool=localLight(v.position,n,refl,film,coat);
    }
    let drySun=smoothstep(.35,2.45,frame.sunlight.r)*(1.-frame.weather.y);
    var enclosure=0.;
    if (frame.town.w>0. && drySun>.001 && distance<78. && kind!=4. && kind!=13.) {
      enclosure=skyLoss(v.position,n)*drySun*(1.-smoothstep(54.,78.,distance));
    }
    let diffuseShade=mix(canopyLight,1.,.57*frame.weather.x+.29*night)*(1.-.72*enclosure);
    let fallback=hemi*diffuseShade*mix(vec3f(1.),vec3f(.83,.91,1.),drySun*(1.-shadow));
    var skyFill=fallback;
    if (frame.gi.w>0. && distance<73. && kind!=4.) {
      let wood=mix(canopyLight,1.,.57*frame.weather.x+.29*night);
      skyFill=wood*probeLighting(v.position,n,fallback/max(.001,wood));
    }
    let lit = (skyFill + sun*max(dot(n,L),0.) + pool.diffuse) * .31831;

    let skyColor = mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(0.,.86,refl.y));
    var env = skyColor * diffuseShade * mix(.13,1.,smoothstep(-.12,.15,refl.y));
    let fresnel = pow(1.-max(0.,dot(n,eye)),4.);
    let spec = pow(max(dot(h,n),0.),mix(140.,5.,rough));
    let gloss = (1.-rough)*(1.-rough);
    rgb = base * lit * (1.-.33*metal)
      + gloss * (env*(.1+fresnel*.87+metal*.23) + sun*spec*.55);
    if (paneWeight>.001) {
      let glass=facadeGlass(v.position,n,eye,paneCell,paneDetail,base,lit,sun);
      rgb=mix(rgb,glass,paneWeight*(1.-.52*night));
    }
    if (transmission>0. && night<.995) {
      let forward=smoothstep(.22,.97,dot(-eye,L));
      let back=max(0.,dot(-n,L));
      let through=shell.x;
      let scatter=sun*(.034+through*(.14+back*(.36+.56*forward)));
      // In the shaded interior the lower leaves still see the sky through
      // gaps. Indirect light is cooler and carries no direct sun highlight.
      let diffuse=mix(skyFill,hemi,.26+.22*shell.y)*mix(vec3f(.87,.99,1.18),vec3f(1.),shell.y);
      let bounce=diffuse*(.38+.23*back)*(1.-.61*through);
      let frontLight=sun*max(0.,dot(n,L))*(.45+.65*through);
      var interiorLight=diffuse;
      if (kind==10. && v.finish.w==1.) {
        // The card has no back surface. Represent the light scattered by
        // unseen branches with the sky already attenuated by canopy cover.
        interiorLight+=hemi*(.14+.24*back)*canopyLight*(1.-.7*through);
        interiorLight+=frame.sunlight.rgb*(.034+.079*back)*vec3f(1.03,1.,.57);
      }
      let leaf=base*(interiorLight+frontLight+(scatter+bounce)*vec3f(1.08,1.,.61)+pool.diffuse)*.31831;
      rgb=mix(rgb,leaf,transmission*(1.-night));
    }
    if (item.flags.y>0. && drySun>.001) {
      // Grazing sunlight on cloth and hair follows the actual sun and
      // vanishes in a cast shadow or when facing the light head-on.
      let backlight=smoothstep(.03,.81,dot(-eye,L));
      let wrap=smoothstep(-.24,.52,dot(n,L));
      rgb+=sun*(.04+sqrt(base)*.13)*backlight*wrap*fresnel*drySun;
    }
    if (kind == 4.) {
      let fres=min(.91,.024+.976*pow(1.-clamp(dot(n,eye),0.,1.),5.)+.066*frame.daylight.w);
      let storm=frame.daylight.z*frame.daylight.w;
      let clouds=mix(skyColor,vec3f(.69,.73,.77),storm*.81);
      let reflected=clouds*(.44+.56*smoothstep(.02,.19,abs(refl.y)))+night*vec3f(.003,.007,.013);
      rgb=mix(base*(.038+.962*frame.daylight.w),reflected,fres)+sun*pow(max(0.,dot(h,n)),380.)*.82;
      rgb=mix(rgb,vec3f(.78,.87,.88)*(.033+.87*frame.daylight.w),foam);
      alpha=-1.5-clamp(dot(n.xz,eye.xz),-.35,.35);
    } else if (film>0.) {
      rgb=mix(base*lit,rgb,.42+film*.24);
      alpha=-film;
    } else if (kind == 2.) {
      let coat=v.params.y*item.glow.z;
      let glass=step(2.,v.params.x);
      let rot=mat3x3f(item.model[0].xyz,item.model[1].xyz,item.model[2].xyz);
      let local=(v.position-item.model[3].xyz)*rot;
      let slot=u32(item.more.x);
      if (alphaTest && slot>0u) {
        let door=bones[slot];
        let leaf=door[2].z>1.5;
        if (onDoor(local,door)!=leaf || (leaf && (glass>.5 || v.params.x<.01))) { discard; }
      }
      let city=cityReflection(v.position,refl,skyColor,45.);
      let view=clamp(dot(eye,n),0.,1.);
      let blend=mix(.17,1.,smoothstep(-.2,.11,refl.y));
      let skirt=1.-smoothstep(.10,.91,local.y);
      let dirt=coat*skirt*(.35+.41*(1.-item.glow.z));
      let paint=mix(base,vec3f(.064,.052,.045),dirt)*(1.-.33*coat*skirt);
      let ambientCoat=paint*mix(vec3f(.049),city,.16)*(1.-rough)*(1.-drySun*(.38+.35*enclosure));
      let clearcoat=coat*night*city*(.18+.36*fresnel)*(.6+.4*n.y);
      rgb=paint*lit*(1.-metal*.4)+ambientCoat*(1.-.7*night)+clearcoat;
      rgb+=city*blend*(.063+.58*fresnel)*(.65*coat+gloss*v.params.x);
      rgb+=coat*city*(.075+.05*metal)*smoothstep(.15,.94,n.y);
      rgb+=sun*(spec*.20*gloss+.68*coat*pow(max(0.,dot(n,h)),310.));
      let rim=pow(1.-view,3.)*smoothstep(-.19,.39,dot(n,L));
      rgb+=drySun*coat*(sun*.132*rim+skyFill*.104*fresnel);
      if (glass>.5 || v.params.x<.01) {
        var interior=vec3f(.018,.022,.03)*(.37+.63*(1.-night));
        if (slot>0u && bones[slot-1u][2].w>.5) {
          interior=cabinColor(local,-eye*rot,-item.model[3].xyz*rot,bones[slot-1u],bones[slot][3],item.uv,night,L*rot,drySun);
        }
        interior*=mix(vec3f(1.),vec3f(.52,.63,.77),drySun*(1.-shadow));
        interior*=1.-.83*night;
        let reflection=.034+.36*(1.-view)+.093*smoothstep(.22,.62,n.y);
        let pane=mix(city,vec3f(dot(city,vec3f(.28,.58,.14))),.34);
        rgb=mix(interior,pane,glass*reflection) + sun*spec*.57*glass;
      }
      if (!blended && distance<19. && (glass>.5 || coat>.24) && v.finish.y<.5) {
        alpha=vehicleMask(refl,glass>.5 || view<.44);
      }
      let on=item.glow.x*mix(1.,frame.lamps.w,v.finish.w);
      let signal=round(v.params.w*(127./28.));
      let tail=select(0.,on*frame.lamps.y,signal==1.);
      let brake=select(0.,item.glow.x*item.glow.y*frame.lamps.z,signal==2.);
      emitted+=vec3f(.887,.922,1.)*on*v.finish.z*frame.lamps.x
        +vec3f(1.,.0116,.0052)*tail+vec3f(1.,.023,.01)*brake;
    } else if (kind == 8.) {
      let window=glazing(v.position,n,v.uv,pixel,item.surface.y,item.more.z,front,skyColor,refl,rgb,item.glow.rgb);
      rgb=window.rgb;
      alpha=window.a;
    }
    rgb+=pool.specular;
  }
  if (kind != 8. && kind != 2. && kind != 4.) {
    var radiance=item.glow.rgb;
    if (item.glow.w>0.) {
      radiance*=textureSampleLevel(emission,texSampler,v.uv,0.).rgb;
    }
    rgb+=radiance;
  }
  rgb+=emitted;
  if (kind == 5. || kind == 6.) { rgb = vec3f(0.); }
  else if (kind != 1.) { rgb += base*(.031-.030*night)*(1.-.82*smoothstep(.35,2.45,frame.sunlight.r)); }
  if (kind==21.) {
    let rind=noise(vec2f(w.x+w.y,v.position.y+frame.eye.y)*157.);
    rgb*=.61+.82*rind;
  }
  if (kind==22.) {
    rgb*=mix(vec3f(.95,1.,.84),vec3f(1.43,.67,.38),frame.season.z);
    rgb+=base*frame.sunlight.rgb*(.026+.091*max(0.,dot(-n,frame.sun.xyz)));
  }
  if (kind==23.) { rgb+=base*frame.sunlight.rgb*.34; }
  if (kind>=18. && kind<=20.) {
    if (kind==19. && abs(v.uv.x+2.)<.5) {
      rgb=base*(.25+.55*night)+rgb*(1.-.94*night);
    } else if (frame.bounds.w>0.) {
      let p=(frame.carLocal*vec4f(v.position,1.)).xyz;
      if (all(abs(p)<frame.bounds.xyz)) {
        var inside=cabinLight(p,n,eye,base,rough);
        if (kind==20.) { inside+=base*frame.ambient.rgb*.26; }
        rgb=mix(rgb,inside,frame.bounds.w);
      }
    }
  }
  let fog = fogAmount(distance)*item.flags.w;
  return vec4f(mix(rgb,frame.haze.rgb,fog),alpha);
}
@vertex fn skyVertex(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((id<<1u)&2u),f32(id&2u));
  return vec4f(p*2.-1.,1.,1.);
}
fn cumulus(q:vec2f) -> f32 {
  let turn=mat2x2f(1.63,1.22,-1.22,1.63);
  let p=turn*q+17.1;
  return noise(q)*.55+noise(p)*.26+noise(turn*p)*.13+noise(turn*turn*p)*.06;
}
@fragment fn skyFragment(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let ndc = p.xy/frame.weather.zw*vec2f(2.,-2.)+vec2f(-1.,1.);
  let ray = normalize(vec3f(frame.view[0].w,frame.view[1].w,frame.view[2].w)
    +vec3f(frame.view[0].x,frame.view[1].x,frame.view[2].x)*ndc.x/frame.eye.w
    +vec3f(frame.view[0].y,frame.view[1].y,frame.view[2].y)*ndc.y*frame.weather.w/frame.weather.z/frame.eye.w);
  let h=max(ray.y,0.);
  let day=frame.daylight.w*smoothstep(.003,.095,frame.daylight.w);
  let storm=frame.daylight.z;
  let sun=max(0.,dot(ray,frame.solar.xyz));
  let t=pow(1.-h,1.8);
  var col=mix(frame.zenith.rgb,frame.haze.rgb,mix(t,t*t,.46*frame.sky.z*(1.-storm)*day));
  col+=vec3f(.51,.16,.065)*pow(sun,6.)*frame.solar.w;
  let drift=frame.sky.x;
  let q=ray.xz/(h+.18)*.55+drift*vec2f(.0065,.0028);
  let bank=.72*cumulus(q*1.1)+.28*cumulus(q*3.1+40.);
  let clouds=smoothstep(.54,.72,bank+.32*storm)*smoothstep(.015,.14,h)*frame.sky.y;
  let shade=smoothstep(.47,.89,bank+.12*storm);
  let light=mix(mix(vec3f(.0007,.00095,.0016),vec3f(.00015,.00023,.000405),shade),mix(vec3f(1.08,1.06,1.02),vec3f(.72,.76,.84),shade),day);
  col=mix(col,light*(1.-.32*storm)+vec3f(.35*pow(sun,4.)*(1.-shade)*day),clouds);
  let coords=vec2f(atan2(ray.z,ray.x)*.159155+.26+.00027*drift,.5-asin(h)*.31831);
  let sky=textureSampleLevel(cirrus,repeatSampler,coords,0.).rgb;
  let clear=smoothstep(.025,.24,sky.b-sky.r);
  let air=mix(sky*(1.22+.18*sun),sky*vec3f(.51,.81,1.14),clear);
  col=mix(col,air+.028*frame.haze.rgb,.79*smoothstep(.01,.15,h)*frame.sky.z*day*(1.-.90*storm));
  let star=hash(floor(ray.xz/(h+.6)*850.));
  col+=vec3f(smoothstep(.9981,1.,star)*frame.sky.w*.22*(1.-storm)*smoothstep(.025,.3,h)*(1.-clouds));
  let disc=smoothstep(.99991,.99998,dot(ray,frame.sun.xyz));
  return vec4f(col + frame.sunlight.rgb*(disc*5.+.14*pow(sun,34.))*(1.-clouds),1.);
}
`;
