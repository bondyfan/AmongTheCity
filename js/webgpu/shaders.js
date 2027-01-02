import { WORLD_SAMPLES } from './world-samples.js';
import { candleVertex, candleLight, skyReflection } from '../cemetery/light.js';
import { viewDepth } from './view-depth.js';
import { cloudShader } from './cloud-shader.js';
import { cruiseCloudShader } from './cruise-clouds.js';
import { mudWGSL } from '../mud-surface.js';
import { tankPaint } from './tank-paint.js';
import { roomFields, roomLight } from './room-light.js';
import { venueShader, venueVertex } from './venue-shader.js';
import { TRAIN_BODY, TRAIN_GLASS, trainShader } from './train-light.js';
import { windowShader } from './window-pass.js';
import { passageShader } from './passage.js';
import { wetlandWGSL } from '../water/wetland-light.js';
import { marshLight } from '../water/marsh-light.js';
import { bankLight } from '../water/bank-light.js';
import { bridgeVertex, bridgeMaterials, bridgeGlass } from './charles-bridge.js';
import { giShader } from './gi-shader.js';
import { interior } from './interior.js';
import { IMP_COLS, IMP_ROWS, IMP_AO_MAX, IMP_WOOD1, IMP_LEAF0 } from '../treeshader.js';
import { vegetation } from './vegetation.js';
import { meadowMotion } from '../meadow-shader.js';
import { summitGround } from '../kuneticka/surface.js';
import { meadowGround } from '../meadow-bed.js';
import { fenceShader } from './fence.js';
import { grassRoots } from './grass-roots.js';
import { cropShader } from './crops/shader.js';
import { contactFields } from './crops/contact.js';
import { ground } from './ground.js';
import { reflections } from './reflections.js';
import { distantHouse } from './house-glass.js';
import { streetlights } from './streetlights.js';
import { cityFields, cityLight } from './city-light.js';
import { lampGrid } from './lamp-grid.js';
import { EXHAUST, exhaustShader } from './exhaust.js';
import { signalShader, signalVertex, signalColour } from './signals.js';
import { panoramaShader } from './panorama.js';
import { distantLights } from './distant-lights.js';
import { islandVertex, islandSurface, islandLight } from './island.js';
import { airframeShader, airframeFinish } from './airframe.js';
import { standShader } from './airfield.js';
import { oceanShader } from './ocean.js';
import { runwayShader } from './flight-surfaces.js';
import { atmosphere, aerialPerspective } from './atmosphere.js';
import { forestLight } from './forest-light.js';
import { mirror } from './mirror.js';
import { water } from './water.js';
import { wetRoad, wetSurface, poolSurface, RAIN_POOL } from './wet-road.js';
import { inlandWake } from './inland-wake.js';
import { inlandLight } from './inland-light.js';
import { windscreen } from './windscreen.js';
import { sprayShader } from './wheel-spray.js';
import { tyreVolumeShader } from './tyre-volume.js';
import { cabin } from './cabin.js';
import { vehicleFinish } from '../premium/tuning/finish.js';
import { driverWindows, paneFinish } from '../driver-pose/windows.js';
import { facade } from './facade.js';
import { pernerMaterials, pernerStreet } from './pardubice.js';
import { frontShader, frontSurface, frontVertex } from './street-front.js';
import { gradePaint } from './street-finish.js';
import { birdShader } from './birds.js';
import { dogShader } from './dog-coat.js';
import { garmentShader, garmentVertexShader } from './garments.js';
import { portraitLight } from './portrait.js';
import { bedVertex, bedSurface } from './forest-bed.js';
import { ultraTreeShader } from './tree-ultra.js';
import { outdoorLight } from './outdoor-daylight.js';
import { contactShadows } from './contact-shadows.js';
import { sunVisibility } from './sun-visibility.js';
import { personFields, personShadow } from './person-shadow.js';
import { airSearchlight } from './air-searchlight.js';

// Different clip conventions: THREE's perspective and shadow projections
// produce [-w,w] in Z. WebGPU clips at [0,w] and samples textures from the top.
export const shader = /* wgsl */ `
const worldSamples = ${WORLD_SAMPLES}u;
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
  wind: vec4f,
  turf: vec4f,
  tuft: vec4f,
  ${roomFields}
  aerial: vec4f,
  islandBand: vec4f,
  ridgeEdge: vec4f,
  airfield: vec4f,
  gi: vec4f,
  scroll: vec4f,
  surfaceLights: vec4f,
  ${cityFields}
  ${personFields}
  ${contactFields}
  air: vec4f,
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
@group(1) @binding(16) var woodlandMap: texture_2d_array<f32>;
@group(2) @binding(0) var albedo: texture_2d<f32>;
@group(2) @binding(1) var texSampler: sampler;
@group(2) @binding(2) var emission: texture_2d<f32>;
${ground}
${facade}
${bridgeMaterials}
${pernerMaterials}
${interior}
${vegetation}
${cropShader}
${forestLight}
${reflections}
${cabin}
${vehicleFinish}
${driverWindows}
${inlandWake}
${water}
${wetRoad}
${inlandLight}
${windscreen}
${sprayShader}
${tyreVolumeShader}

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
  // A subpixel triangle may cover only one MSAA sample. At the pixel
  // centre its packed colours and shore depth can extrapolate far outside
  // the triangle, turning attenuation into an intense flash at altitude.
  @location(2) @interpolate(perspective,centroid) tint: vec4f,
  @location(3) uv: vec2f,
  @location(4) @interpolate(perspective,centroid) params: vec4f,
  @location(5) @interpolate(flat) index: u32,
  @location(6) finish:vec4f,
}
${birdShader}
${dogShader}
${signalShader}
${garmentShader}
${garmentVertexShader}
${ultraTreeShader}
${contactShadows}
${frontShader}
${passageShader}
fn pose(v:Vertex) -> mat4x4f {
  let item = items[v.index];
  if (item.flags.y == -1.) {
    var model = item.model;
    model[3] -= vec4f(frame.shift.xyz,0.);
    return model;
  }
  if (item.flags.y > 0.) {
    let ids = v.joints + vec4u(u32(item.flags.y)-1u);
    let w = v.weights / max(dot(v.weights,vec4f(1.)),.001);
    let skin=bones[ids.x]*w.x + bones[ids.y]*w.y + bones[ids.z]*w.z + bones[ids.w]*w.w;
    if (item.surface.w==GARMENT) { return item.model*dressedPose(v.position,item,skin); }
    return item.model*skin;
  }
  return item.model;
}
${viewDepth}
${meadowMotion}
fn localPosition(v:Vertex) -> vec4f {
  let item = items[v.index];
  if (item.surface.w==BIRD) { return vec4f(birdPoint(v,item),1.); }
  if (item.surface.w==GARMENT) { return vec4f(garmentPoint(v,item),1.); }
  var p = v.position.xyz;
  if (frame.wood.w>0. && (item.surface.w==12. || item.surface.w==13.)) {
    p=grownPoint(p,item);
  }
  if (item.surface.w == 9.) {
    let origin = item.model[3].xz - select(vec2f(0.),frame.shift.xz,item.flags.y<0.);
    let location = origin+frame.ground.xy;
    if(item.glow.x>=0. && dot(origin,origin)<22500. && cropAt(frame.eye.xz+origin,length(origin))!=0u){
      return vec4f(0.,0.,0.,1.);
    }
    // The eye can overtake a published ring. Taper the actual buffer
    // edge too, without moving the normal camera-relative fade.
    let wide=item.surface.y>50.;
    let ring=select(frame.turf,frame.tuft,wide);
    let offsetXZ=origin-ring.xy;
    let edge=dot(offsetXZ,offsetXZ);
    let reserve=select(1.,1.-smoothstep(select(27.*27.,116.*116.,wide),
      select(40.*40.,151.*151.,wide),edge),ring.z>0. && item.glow.x>=0.);
    if (item.glow.w>0.) {
      let root=item.model[3].xyz-select(vec3f(0.),frame.shift.xyz,item.flags.y<0.);
      return vec4f(meadowPosition(v,item,location,length(root))*reserve,1.);
    }
    let wind = sin(vec2f(1.7,1.1)*frame.ground.z+mat2x2f(.21,.07,.13,-.19)*location);
    let offset = mat2x2f(.066,-.023,.033,.055)*wind*(v.position.w*v.position.w)*frame.wind.y;
    p += vec3f(offset.x,0.,offset.y);
    let relative = item.model[3].xyz-select(vec3f(0.),frame.shift.xyz,item.flags.y<0.);
    let distance = length(relative);
    let coarse = step(50.,item.surface.y);
    let detail = coarse*smoothstep(12.,38.,distance);
    let meadow = smoothstep(.16,.42,item.model[1].y);
    let fade = reserve*(1.-smoothstep(item.surface.x,item.surface.y,distance));
    // From above, the sparse crossed cards on a mown lawn reveal their
    // axes. Narrow them smoothly while the fine blades keep their width.
    let overhead = coarse*(1.-meadow)*smoothstep(.085,.35,abs(relative.y)/max(1.,distance));
    let width = mix(1.,mix(.68+.24*detail,1.+.78*detail,meadow),coarse)*smoothstep(0.,.28,fade)*(1.-.77*overhead);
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
        p.x+=.057*p.y*p.y*sin(2.1*time+root.x*.61+root.z)*frame.wind.y;
        p.y*=1.-.72*frame.weather.x;
      }
      p*=1.-smoothstep(19.,27.,d);
    }
  }
  ${bedVertex}
  if (item.surface.w == 10.) {
    if (v.uv.x==1.) { p.y*=item.uv.x; }
    if ((v.uv.x==0. && item.uv.y==2.) || (v.uv.x==2. && item.uv.y!=2.)) { p=vec3f(0.); }
  }
  return vec4f(p,1.);
}
// Match treeWind in treeshader.js in metres, after instance rotation
// and scale. The listener samples the same gust at ground level.
fn plantPosition(v:Vertex,mat:mat4x4f) -> vec4f {
  let p=mat*localPosition(v);
  let kind=items[v.index].surface.w;
  // Loose paper edge, in metres after decompression. Both passes share it.
  if (kind==3. && v.position.w==7. && v.uv.x==1. && v.uv.y==6./65535.) {
    let wave=.5+.5*sin(frame.wind.x*4.+dot(p.xz+frame.eye.xz,vec2f(.9,1.3)));
    return p+vec4f(0.,.037*wave*wave*min(1.,frame.wind.y)*(1.-frame.weather.y),0.,0.);
  }
  if (kind!=12. && kind!=13.) { return p; }
  let phase=dot(mat[3].xz+frame.eye.xz,vec2f(.071,.113));
  let t=frame.wind.x;
  let gust=.55+.45*sin(t*.31907+phase);
  let sway=.5+.6*sin(t*2.20893+phase*3.1)+.4*sin(t*1.34990+phase*1.7);
  let bend=frame.wind.zw*(frame.wind.y*gust*sway*v.uv.x*(.012*length(p.xyz-mat[3].xyz)+.02));
  return p+vec4f(bend.x,0.,bend.y,0.);
}
@vertex fn caster(v:Vertex) -> @builtin(position) vec4f {
  return sunProject(frame.shadow * plantPosition(v,pose(v)));
}
${airSearchlight}
${fenceShader}
${grassRoots}
struct Twig {
  @builtin(position) clip:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) lod:vec2f,
  @location(2) plane:vec3f,
}
@vertex fn leafCaster(v:Vertex) -> Twig {
  let item=items[v.index];
  let uv=select(vec2f(-1.),v.paint,item.surface.w==13. || v.paint.x< -1.5);
  let mat=pose(v);
  let p=plantPosition(v,mat);
  let leaf=select(0.,v.uv.y,item.surface.w==12.);
  return Twig(sunProject(frame.shadow*p),uv,vec2f(item.surface.w,-item.glow.w),
    crownPlane(p.xyz-mat[3].xyz,mat,leaf));
}
// Paired side shoots fork away from the stem. Use the same silhouette
// in the sun shadow and the colour pass, including the gaps near the tips.
fn branch(uv:vec2f) -> f32 {
  if (frame.wood.w>0.) { return spruceTips(uv); }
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
  let st=vec2f(v.uv.x,1.-v.uv.y);
  let dx=dpdx(st);
  let dy=dpdy(st);
  // Outside the blend a distant crown is entirely solid. Its proxy
  // never has a leaf texture, side shoots or near-canopy openings.
  if (v.lod.x==10. && v.lod.y==0.) { return; }
  if (treeHidden(v.clip.xy,v.lod.x,v.lod.y)) { discard; }
  if (v.uv.x>=0. && textureSampleGrad(leafAlpha,repeatSampler,st,dx,dy).g<.41) { discard; }
  if (v.uv.x< -1.5 && branch(v.uv)<.085) { discard; }
  if (crownOpening(v.plane)) { discard; }
}
@vertex fn vertex(v:Vertex) -> Varying {
  let item = items[v.index];
  let mat = pose(v);
  var p = plantPosition(v,mat);
  var out: Varying;
  ${islandVertex}
  ${gradePaint}
  out.clip = project(frame.view * p);
  out.clip.z = surfaceDepth(out.clip,item.flags.z);
  out.position = p.xyz;
  let m = mat3x3f(mat[0].xyz,mat[1].xyz,mat[2].xyz);
  let squared = vec3f(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
  out.normal = normalize(m * (v.normal.xyz/max(squared,vec3f(1e-14))) + vec3f(0.,1e-10,0.));
  let col = mix(vec4f(1.),v.color,item.flags.x);
  out.tint = item.color * col;
  if (item.surface.w==19. && item.more.z<0.) {
    out.tint=vec4f(bucketLeather(col.rgb,item.color.rgb),1.);
  }
  if (item.surface.w==4.) { out.tint=col; }
  if (item.surface.w == 10. && v.uv.x > .5) { out.tint = vec4f(.105,.066,.042,1.); }
  if ((item.surface.w == 12. || item.surface.w == 13.) && v.uv.y < .5) { out.tint = col; }
  out.uv = v.uv*item.uv.xy + item.uv.zw + v.uv.yx*item.more.xy;
  if (item.surface.w==0. && item.more.z>=2.) {
    let size=sqrt(squared);
    let face=vec2f(select(size.x,size.z,abs(v.normal.x)>.5),select(size.y,size.z,abs(v.normal.y)>.5));
    let st=v.uv*face;
    out.uv=select(st,st.yx,item.more.z==4. && face.x>2.*face.y)*item.uv.xy;
    out.finish=vec4f(v.uv,face);
  }
  if (item.more.z > 0. && item.surface.w != 8.) { out.uv.y = 1.-out.uv.y; }
  out.params = vec4f(v.position.w,v.paint,v.normal.w);
  ${signalVertex}
  ${frontVertex}
  ${candleVertex}
  if (item.surface.w==GARMENT || item.surface.w==83.) { out.params=v.position; }
  if (item.surface.w==DOG) {
    out.params=v.position;
    out.tint=dogTint(v,item);
  }
  if (item.surface.w==BIRD) {
    let q=v.position.xyz;
    out.params=v.position;
    out.uv=vec2f((q.z-.39*q.y+abs(q.x)*.5)*75.,(abs(q.x)-q.z*.16)*65.);
    out.tint=vec4f(birdTint(v,item),1.);
  }
  if (item.surface.w == 2.) {
    out.uv=v.uv;
    out.tint = vec4f(mix(col.rgb,item.color.rgb,v.paint.x),item.color.a);
    out.params.x = f32(v.joints.y)/64.;
    out.finish = vec4f(f32(v.joints.x)/255.,v.weights.y,f32(v.joints.w)/255.,v.weights.x);
    out.clip.z += f32(v.joints.z)*.0000028;
  } else if (item.surface.w==29. && v.position.w>0.) {
    // Keep the broken edge just ahead of the simulated cabin's depth rung.
    out.clip.z += .0000032;
  }
  if (item.surface.w == 10.) {
    out.uv=v.uv;
    if (v.uv.x<.5) { out.tint=vec4f(treePigment(item)*col.rgb,out.tint.a); }
    if (v.uv.x>=3.) {
      let corner=v.uv-vec2f(3.,0.);
      var pos=mat[3].xyz;
      if (v.normal.y<-.5) {
        let grid=vec2f(${IMP_COLS}.,${IMP_ROWS}.);
        let id=item.uv.z;
        if (frame.wood.w>0.) {
          let lean=leaderLean(item);
          pos+=m*vec3f(lean.x,0.,lean.y);
        }
        let radius=sqrt(squared.x);
        let right=normalize(vec3f(frame.view[0].x,frame.view[1].x,frame.view[2].x));
        let up=normalize(vec3f(frame.view[0].y,frame.view[1].y,frame.view[2].y));
        let axis=mix(up*radius,m[1],smoothstep(.42,.93,abs(up.y)));
        let center=pos+axis*item.more.x;
        var span=(corner*2.-1.)*item.uv.w;
        if (frame.wood.w>0. && floor(id*.5)!=9.) { span.x*=crownBreadth(item); }
        // Move the card in front of its stem along the viewing ray, keeping
        // the projected outline and branch attachment fixed at all angles.
        let push=item.uv.w*radius*.5;
        pos=(center+span.x*radius*right+span.y*axis)*(1.-push/max(length(center),push+.5));
        out.params=vec4f(span.x,span.y+item.more.x,1.,0.);
        out.finish=vec4f(right,1.);
        out.normal=up;
        out.tint=vec4f(treePigment(item),item.color.a);
        var cellUV=corner;
        if (frame.wood.w>0.) {
          if (m[0].x<0.) {
            cellUV.x=1.-cellUV.x;
            out.params.z=-1.;
          }
        }
        out.uv=(vec2f(id%grid.x,floor(id/grid.x))+cellUV)/grid;
      } else {
        let r=corner.y*1.45*item.more.y;
        let xz=normalize(v.normal.xz)*r;
        let y=mix(-item.uv.x-.3/max(.1,sqrt(squared.y)),item.more.z,corner.x);
        pos+=m*vec3f(xz.x,y,xz.y);
        out.finish.w=2.;
        out.tint=vec4f(vec3f(.101,.071,.044)*v.color.r,1.);
        if (frame.wood.w>0.) {
          let lean=leaderLean(item)*smoothstep(.07,1.,corner.x);
          pos+=m*vec3f(lean.x,0.,lean.y);
          out.tint=vec4f(farBark(item,corner.x)*v.color.r,1.);
        }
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
    }
    if (v.uv.y>.5) {
      let tip=select(0.,v.weights.x*.5,item.surface.w==13. && v.joints.w==1u);
      out.tint=vec4f(treePigment(item)*(col.rgb+tip),out.tint.a);
    }
  }
  if (item.surface.w == 3.) {
    out.params.w=step(.28125,v.uv.x);
    ${bridgeVertex}
    // Keep site selection fixed as the weather changes. Only the pigment
    // varies, leaving the ordinary street lighting and snow pass intact.
    if (v.position.w==7. && v.uv.y>=4./65535. && v.uv.y<=7./65535.) {
      var tone=out.tint.rgb;
      if (v.uv.y==4./65535.) { tone=mix(tone,vec3f(.28),.82*frame.weather.y); }
      if (v.uv.y==5./65535.) { tone=mix(vec3f(.095,.116,.032),tone,.22+.78*frame.season.z); }
      if (v.uv.y==7./65535.) { tone*=1.-.33*frame.weather.y; }
      out.tint=vec4f(tone,out.tint.a);
      out.uv=vec2f(0.);
    }
    // Interior stations on a fitted asphalt approach are not gutters.
    if (v.position.w==6. && v.uv.y>=0. && v.uv.x>=1.) {
      out.params.w=floor(v.uv.x)*.25;
      out.uv.x=fract(v.uv.x);
    }
  }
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
  if (item.surface.w == WHEEL_SPRAY) {
    out.uv=v.uv;
    out.normal=vec3f(0.,1.,0.);
  }
  if (item.surface.w == 25.) {
    out.uv=v.uv;
    out.tint.a*=1.-smoothstep(115.,150.,item.more.x-v.position.w);
  }
  ${venueVertex}
  out.index = v.index;
  return out;
}

${sunVisibility}
${personShadow}
${giShader}
${outdoorLight}
${windowShader}
${lampGrid}
${cityLight}
${panoramaShader}
${streetlights}
${distantLights}
${mirror}

${atmosphere}
${islandLight}
${aerialPerspective}
${oceanShader}
${airframeShader}
${standShader}
${runwayShader}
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
struct GrassPixel {
  @location(0) color:vec4f,
  @builtin(sample_mask) mask:u32,
}
${wetlandWGSL}
@fragment fn blade(v:Varying) -> GrassPixel {
  let item=items[v.index];
  let uv=select(v.uv,v.params.yz,item.glow.x<0.);
  let tex=textureSample(albedo,texSampler,uv);
  var mask=15u;
  if (item.glow.w==1.) {
    // Thin leaves average down in the mips. Compensate on the sparse
    // ring and stagger the covered samples by tuft so successive layers
    // fill each other's gaps. Never key the pattern to a frame or slot.
    let coarse=item.surface.y>50.;
    let covered=u32(4.*smoothstep(select(.085,.025,coarse),select(.79,.39,coarse),tex.a)+.5);
    if (covered==0u) { discard; }
    let shift=u32(fract(item.color.r*37.)*4.);
    let bits=(1u<<covered)-1u;
    mask=((bits<<shift)|(bits>>(4u-shift)))&15u;
    if (worldSamples==1u) { mask=select(0u,1u,treeNoise(v.clip.xy)<.25*f32(covered)); }
  } else if (v.tint.a*tex.a<item.surface.z) { discard; }
  let n=normalize(v.normal);
  let base=v.tint.rgb*tex.rgb*grassTint();
  let day=1.-frame.ambient.w;
  let hemi=mix(frame.bounce.rgb,frame.ambient.rgb,n.y*.5+.5)*mix(.74,1.48,day);
  var sun=frame.sunlight.rgb*max(dot(n,frame.sun.xyz),0.);
  var shadow=1.;
  if (frame.sun.w>0. && item.more.w>0.) { shadow=shadowAt(v.position,n); }
  if (item.glow.w>0.) {
    let through=max(0.,dot(normalize(v.position),frame.sun.xyz));
    let rim=through*through*through*through*smoothstep(.22,1.,v.params.x)*day;
    sun*=1.+vec3f(1.34,.99,.47)*rim;
  }
  let cover=underTrees(v.position);
  var light=(hemi+sun*shadow*mix(.52,1.,day))*cover;
  let tip=smoothstep(.08,.98,v.params.x);
  var gradient=mix(vec3f(.58,.65,.59),vec3f(1.13,1.03,.86),tip);
  var shine=vec3f(0.);
  if (item.glow.x<0.) {
    let pos=v.position.xz+frame.ground.xy;
    let sampleAt=vec3f(pos.x,v.params.x*item.model[1].y/.53,pos.y);
    let visibility=reedLight(sampleAt);
    let response=reedSun(n,normalize(-v.position),tex.a,uv.x>.25);
    let beam=frame.sunlight.rgb*visibility.y*shadow*mix(.67,1.,cover)*mix(.52,1.,day);
    light=hemi*visibility.x*mix(.62,1.,cover)+response.rgb*beam;
    shine=beam*response.w*.31831;
    gradient=mix(vec3f(.87,.86,.72),vec3f(1.13,1.03,.86),tip);
  } else if (frame.sunlight.w>0. && item.more.w>0.) {
    let k=frame.sunlight.w*(1.-smoothstep(24.,48.,length(v.position)));
    let beam=forestBeam(cover,shadow,k);
    light=forestBounce(hemi*cover,hemi,cover,shadow,k)+sun*beam*mix(.52,1.,day);
    light+=frame.sunlight.rgb*beam*k*max(0.,-dot(n,frame.sun.xyz))*.27*vec3f(1.1,1.,.51);
  }
  if (frame.bounce.w+frame.district.z>0.) {
    light+=localLight(v.position,n,vec3f(0.),0.,0.).diffuse;
  }
  let rgb=base*gradient*(light*.31831+.026*day)+shine;
  return GrassPixel(vec4f(throughAir(rgb,length(v.position),item.flags.w),1.),mask);
}

override ditherCoverage:bool = false;
${WORLD_SAMPLES === 1 ? '@group(3) @binding(0) var<uniform> surfaceFlags:vec4u;' : `
override alphaTest:bool = false;
override blended:bool = false;`}
${roomLight}
${mudWGSL}
${trainShader}
${venueShader}
${exhaustShader}
override surfaceKind:f32 = -1.;
@fragment fn fragment(v:Varying, @builtin(front_facing) front:bool) -> @location(0) vec4f {
  let color=shade(v,front);
  // A road sign still needs its circular cutout without alpha-to-coverage.
  if (ditherCoverage && color.a<=treeNoise(v.clip.xy)) { discard; }
  return color;
}
fn shade(v:Varying, front:bool) -> vec4f {
  ${WORLD_SAMPLES === 1 ? 'let alphaTest=surfaceFlags.x!=0u; let blended=surfaceFlags.y!=0u;' : ''}
  let item = items[v.index];
  let kind = select(item.surface.w,surfaceKind,surfaceKind>=0.);
  let tex = textureSample(albedo,texSampler,v.uv);
  let pixel = fwidth(v.uv);
  let airPixel = fwidth(v.params.xyz);
  let unitWidth = airPixel.yz;
  let stoneWidth = fwidth(v.position);
  let dpx=dpdx(v.position);
  let dpy=dpdy(v.position);
  let auxX = dpdx(v.params.yz);
  let auxY = dpdy(v.params.yz);
  let dx = dpdx(v.position.xz);
  let dy = dpdy(v.position.xz);
  if (kind==${EXHAUST}.) { return exhaustJet(item,v.position); }
  if (item.flags.y< -1. && passageOpening(item.flags.y,v.position)) {discard;}
  let landmark=select(0.,item.more.z,kind==14. && frame.skyline.w>0.);
  let hill=kind==14. && item.more.z<= -3.;
  if (hill) {
    // Let nearby trees and roads keep their depth while the summit changes
    // level of detail. The mesh is a uniformly scaled view of the real hill.
    let d=length(v.position)/item.model[1].y;
    let fade=min(-item.more.z-3.,smoothstep(.59,.83,d/(-item.more.w)));
    if (fract(52.9829*fract(dot(v.clip.xy,vec2f(.06711056,.00583715))))>=fade) { discard; }
  }
  if (frame.skyline.w>0. && item.flags.w>0. && kind!=1. && skylineHandoff(v.position,v.clip.xy,landmark)) { discard; }
  if (kind==24.) {
    let coverage=v.tint.a*tex.a*(1.-.35*frame.lamps.w)*(1.-.88*frame.weather.x);
    return vec4f(v.tint.rgb*coverage,coverage);
  }
  if (kind==16.) { return glassRain(v.uv,item,v.position,pixel,v.clip.xy); }
  if (kind==17.) { return driverMirror(v.uv,item); }
  var alpha = v.tint.a*tex.a;
  if (kind==WHEEL_SPRAY) { alpha*=sprayOpacity(item,v.position,v.uv); }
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
  if (alphaTest && kind!=10. && alpha < item.surface.z) { discard; }
  // Sill flowers occupy cells 2-5 of the reserved row. An ultra shell
  // without the atlas keeps its physical trough and separate geraniums.
  if (kind==7. && item.uv.z>.25 && item.uv.z<.75 && item.uv.w>.875 &&
      (tex.a<.32 || v.params.x< -1.5 || textureDimensions(albedo).x==1u)) { discard; }
  let eye = normalize(-v.position);
  var n = normalize(select(-v.normal,v.normal,front));
  // The pane grid can be mirrored. Both sides of the thin edge catch light.
  if (kind==29. && v.params.x>0. && dot(n,eye)<0.) { n= -n; }
  let distance = length(v.position);
  var base = v.tint.rgb*tex.rgb;
  if (kind==BIRD) { base=birdPlumage(v,abs(item.more.x),pixel); }
  if (kind == 7. && v.params.x < -1.5) { base = v.tint.rgb*vec3f(.847,.831,.776); }
  var rough = item.surface.x;
  if (kind==DOG) {
    rough=v.uv.y;
    if (rough>.8) { base=dogCoat(v,length(stoneWidth),item.color.rgb); }
  }
  if (kind==GARMENT) {
    let textile=clothFinish(v.params,item,garmentColour(v.params,item,base),length(stoneWidth));
    base=textile.rgb;
    rough=textile.a;
  }
  var metal = item.surface.y;
  let night = frame.ambient.w;
  var emitted=vec3f(0.);
  ${candleLight}
  var transmission=0.;
  var shell=v.params.xw;
  ${frontSurface}
  ${bedSurface}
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
      let raw=(data.rg*2.-1.)*vec2f(v.params.z,1.);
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
      if (frame.wood.w>0.) {
        base=mix(farBark(item,1.)*.56,leaf,transmission);
      }
    } else if (frame.wood.w>0.) {
      let grain=noise(w*6.4+(v.position.y+frame.eye.y)*vec2f(.42,.85));
      base*=.66+.77*grain;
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
    let ultra=frame.wood.w>0. && kind!=10.;
    let p=select(v.position+frame.eye.xyz,v.position-item.model[3].xyz,ultra);
    if (ultra && v.uv.y<.5 && v.params.y>1.5) {
      let bole=treeBark(item,v.params.yz,base,n,max(max(stoneWidth.x,stoneWidth.y),stoneWidth.z));
      base=bole.base;
      n=bole.normal;
    } else if (kind!=10. && v.uv.y<.5) {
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
      let pine=ultra && treeTaxon(item)==7u;
      if (needles) {
        let q=v.params.yz;
        let edge=branch(q);
        let side=abs(q.y);
        let tuft=noise(q*vec2f(32.,6.));
        let spine=1.-smoothstep(.012,.036,side);
        var density=edge+.43*(tuft-.5);
        var pigment=.48+tuft;
        if (distance<30.) {
          let detail=1.-smoothstep(15.,30.,distance);
          let fine=1.-smoothstep(10.,19.,distance);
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
        let st=select(vec2f(p.x+.71*p.z,p.y+.35*p.z),crownPattern(p,abs(cross(dpx,dpy))),ultra);
        let broad=noise(select(st,vec2f(.83*p.x+.54*p.z,p.y+.49*p.z-.36*p.x),ultra)*1.72);
        let fine=noise(st*8.6);
        let grain=noise(st*19.7);
        let coverage=.27*broad+.44*fine+.29*grain;
        let lobe=select(n,v.finish.xyz,v.finish.w>.5);
        let rim=abs(dot(lobe,eye));
        if (alphaTest && coverage<select(.591-.26*rim,.604-.225*rim,ultra)) { discard; }
        if (pine) {
          let tuft=noise(st*vec2f(18.,34.));
          if (alphaTest && coverage+.33*(tuft-.5)<.545-.18*rim) { discard; }
          base*=vec3f(1.12,1.15,.96)*(.61+.82*tuft);
        }
        n=normalize(mix(n,lobe,.35)+vec3f(broad-.5,grain-.5,fine-.5)*.51);
        base*=vec3f(.92,.9,.88)*(.54+1.02*coverage)*(.39+.64*noise(st*4.3)+.58*grain);
      }
      let leafReach=select(45.,3.,kind==13.);
      if (alphaTest && !needles && !pine && distance<leafReach && frame.season.w>0.) {
        // Use the triangle plane, not the crown's spherical lighting normal.
        // Cut the nearest clumps with an actual twig from the leaf atlas.
        let axis=abs(cross(dpx,dpy));
        let flat=axis.y>max(axis.x,axis.z);
        let xz=axis.x>axis.z;
        let q=select(select(p.xy,p.zy,xz),p.xz,flat);
        let gx=select(select(dpx.xy,dpx.zy,xz),dpx.xz,flat);
        let gy=select(select(dpy.xy,dpy.zy,xz),dpy.xz,flat);
        let scale=select(vec2f(2.85,1.93),vec2f(3.55,2.38),ultra);
        let warp=select(vec2f(.36,.32),vec2f(.069,.057),ultra);
        let cell=q*scale+warp*vec2f(sin(q.y*11.),sin(q.x*9.));
        let jitter=hash(floor(cell));
        let tiled=vec2f(select(fract(cell.x),1.-fract(cell.x),jitter<.5),fract(cell.y));
        let region=vec2f(.325,.57);
        let leaf=vec2f(.52,.033)+region*tiled;
        let opacity=textureSampleGrad(leafAlpha,repeatSampler,leaf,gx*scale*region,gy*scale*region).g;
        let amount=frame.season.w*(1.-smoothstep(select(18.,1.6,kind==13.),leafReach,distance));
        let density=opacity*.75+.25*noise(q*12.7);
        if (density<.404*amount+1.1*(1.-smoothstep(1.02,2.64,distance))) { discard; }
        let tint=textureSampleGrad(foliage,repeatSampler,leaf,gx*scale*region,gy*scale*region).rgb;
        base*=mix(vec3f(1.),(.55+clamp(tint*vec3f(7.,3.5,9.),vec3f(.02),vec3f(1.6)))*(.74+.46*jitter),amount);
      }
      base*=fogLight*vec3f(1.10,.96,.85);
      transmission=select(1.,select(.34,.52,ultra),needles || pine)*(1.-frame.weather.x*.82);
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
  var hallGlass=false;
  var hallCoat=0.;
  if (kind==14.) {
    let style=round(v.uv.x*16.);
    let pane=style==5. || style==10.;
    let site=v.position+frame.eye.xyz;
    let perner=pernerFront(site);
    var bar=0.;
    if (pane) {
      paneCell=fract(v.params.yz*8.);
      let g=max(vec2f(.0001),unitWidth*8.);
      let span=vec2f(length(stoneWidth.xz),stoneWidth.y);
      let width=.034*g/max(span,vec2f(.0001));
      let edge=1.-smoothstep(width-g*.5,width+g*.5,min(paneCell,1.-paneCell));
      paneDetail=1.-smoothstep(.24,.63,max(g.x,g.y));
      bar=max(edge.x,edge.y)*paneDetail;
      hallGlass=perner && style==10. && n.z<-.98;
      // Only the 68 cm top lights have physical painted steel frames.
      // The ground floor lights are 1.32 m high and still need mullions.
      if (hallGlass && span.y<g.y) { bar=0.; }
      let trim=select(vec3f(.042,.049,.054),vec3f(.78,.76,.70),style==5.);
      base=mix(base*(.82+.30*paneCell.y),trim,bar);
      paneWeight=1.-bar;
      rough=mix(.95,.58,bar);
    ${bridgeGlass}
    } else if (style==13. && v.params.z>.12 && pernerYard(site)) {
      let slab=pernerStone(v.position,n,base,v.params.z,dx,dy);
      base=slab.base; n=slab.normal; rough=slab.rough;
    } else {
      let metres=select(1.,1./max(.001,item.model[1].y),hill);
      let surface=wallMaterial(style,v.position*metres,n,base,dpx*metres,dpy*metres);
      base=surface.base;
      n=surface.normal;
      if (hill && style==0. && base.g>base.r) {
        let q=v.position*metres;
        let leaves=q.xz+frame.eye.xz+vec2f(.36,.79)*(q.y+frame.eye.y);
        let sunflecks=noise(leaves*.74)+noise(leaves*2.7)*.38;
        n=normalize(n*.52+vec3f(.21,.62,.18)*(sunflecks-.21)+vec3f(0.,.42,0.));
        base*=.44+.85*sunflecks;
      }
      rough=surface.rough;
      if (style==8. || style==4.) { metal=select(.57,.21,style==4.); }
      if (perner && (style==8. || style==9.) && v.uv.y<.01) {
        hallCoat=select(mix(.108,.043,smoothstep(.04,.31,base.g)),.079,style==9.);
        metal=0.;
        rough=mix(.32,rough,.36);
      }
      if (style!=14.) {
        // Stone can opt into a neutral architectural lamp using uv1.y.
        let lamp=select(vec3f(1.,.86,.62),vec3f(.87,.97,1.08),style==3. && v.params.z>.99);
        emitted+=base*lamp*v.params.y*.28*smoothstep(.1,.7,frame.daylight.x);
      }
    }
    emitted+=vec3f(1.,.74,.42)*v.uv.y*frame.daylight.y*smoothstep(.1,.7,frame.daylight.x)*(1.-.85*bar);
  }
  if (kind==15.) {
    let style=roofStyle(v.uv);
    if (style>=0) {
      base=roofColour(style,v.position+frame.eye.xyz,n,dpx,dpy,v.tint.rgb);
    } else {
      let size=vec2i(textureDimensions(windows));
      let room=textureLoad(windows,clamp(vec2i(v.params.yz*vec2f(size)),vec2i(0),size-vec2i(5,1)),0);
      let roomLight=room.rgb*(step(room.a,frame.daylight.x)*frame.daylight.y);
      emitted+=roomLight*tex.a;
      if (distance<95. && abs(n.y)<.22) {
        paneWeight=smoothstep(.08,.92,tex.a);
        if (paneWeight<.9) {
          let wall=wallMaterial(0.,v.position,n,base,dpx,dpy);
          let amount=(1.-paneWeight)*(1.-smoothstep(54.,95.,distance));
          base=mix(base,wall.base,amount);
          n=normalize(mix(n,wall.normal,amount));
        }
      }
      ${distantHouse}
    }
  }
  if (kind == 3. && v.params.x >= 0.) {
    // Paved lots can sit a few centimetres above the survey itself.
    if (n.y>.65 && insideSlab(v.position)) {discard;}
    var layer = clamp(i32(round(v.params.x)),0,12);
    if (layer==7 && v.uv.y>.55 && fenceGap(v.uv,pixel)) { discard; }
    // Ultra street pairs contain linear surface data, not a UV decal.
    if (item.more.z<0. || item.glow.w== -3.) { base=v.tint.rgb; alpha=v.tint.a; }
    ${pernerStreet}
    var deck=Ground();
    if (layer==9 && v.params.y>=1023. && distance<82.) {
      deck=bridgeDeck(v.params.yz-vec2f(1024.,0.),auxX,auxY,dx,dy);
    }
    let s = street(layer,v.position,dx,dy,base,n,streetUV,false,v.params.w,item,pixel,0.,vec2f(0.),deck);
    if (pernerLane) { n=normalize(mix(n,s.normal,.13)); }
    else { n=s.normal; }
    base = s.base; rough = s.rough;
    ${wetSurface}
    ${bankLight}
    if(layer==3 || layer==0 || layer==1){base=cropBed(base,v.position,distance);}
  } else if (kind==11.) {
    // The survey slopes through ground-floor rooms on a hillside.
    // Cut only the terrain covered by an installed, intact floor.
    if (insideSlab(v.position)) {discard;}
    // The white placeholder has no aerial photograph. Never classify
    // its grey default tint as paving, including beyond the detail pass.
    let uncharted=textureDimensions(albedo).x==1u;
    let site=frame.eye.xz+v.position.xz;
    let lot=pastureAt(site,distance);
    let photo=select(smoothstep(0.,.65,frame.ground.z-item.surface.x),0.,uncharted);
    if (photo<1.) {
      let dry=.65*noise(site*.043)+.35*noise(site*.15);
      let soil=mix(vec3f(.052,.098,.021),vec3f(.15,.16,.049),dry);
      let crop=mix(vec3f(.104,.084,.034),vec3f(.24,.175,.064),dry);
      base=mix(mix(soil,crop,lot.g),base,photo);
    }
    let planted=groundCover(w,v.position,distance)*(1.-lot.g);
    let cover=max(planted,lot.r);
    if (cover>0.) { base=fieldColour(base,site,planted,lot.r,distance); }
    // The survey leaves space around paths and walls. Missing roots there
    // cannot identify a ploughed field. Only a mapped crop can supply furrows.
    let turf=max(cover,(1.-photo)*(1.-lot.g));
    let farGround=mix(base*mix(vec3f(1.),grassTint(),turf),vec3f(.74,.80,.88),
      .96*frame.weather.x*smoothstep(.48,.93,n.y));
    if (distance<112.) {
      let green=(base.g-max(base.r,base.b))/max(.035,base.g);
      let lawn=max(turf,photo*smoothstep(.045,.19,green));
      let mineral=select(6,9,base.g>.16);
      let layer=select(select(mineral,3,lot.g>.5 && photo<.5),0,lawn>.5);
      let s = street(layer,v.position,dx,dy,base,n,v.uv,true,.5,item,pixel,lawn,v.params.yz,Ground());
      base = mix(s.base,farGround,smoothstep(74.,112.,distance)); n = s.normal; rough = s.rough;
      ${meadowGround}
    } else {
      base=farGround;
      rough=.94;
    }
    ${summitGround}
    base=cropBed(base,v.position,distance);
  }
  ${airframeFinish}
  ${poolSurface}
  if (kind == 8.) {
    metal = .08;
    base = mix(base,vec3f(.16,.23,.31),.35);
  }
  if (kind == 2.) {
    base = v.tint.rgb;
    if (item.more.z>=4. && v.params.y>.5) {
      let axes=mat3x3f(item.model[0].xyz,item.model[1].xyz,item.model[2].xyz);
      let size=abs(dpx*axes)+abs(dpy*axes);
      base=vinyl(base,(v.position-item.model[3].xyz)*axes,item.more.z,vec2f(size.x,max(size.y,size.z)));
    }
    if (v.finish.y>.5 && item.more.z>=0.) { base=mix(item.color.rgb,tex.rgb,tex.a); }
    rough = mix(clamp(v.params.z,.045,.95),rough,v.params.y);
    metal = mix(v.finish.x,metal,v.params.y);
    ${tankPaint}
  }
  var mud=0.;
  if ((kind==2. || kind==0.) && item.glow.w<= -4.) {
    let axes=mat3x3f(item.model[0].xyz,item.model[1].xyz,item.model[2].xyz);
    // Motorcycle models have a uniform rider-dependent scale.
    let p=(v.position-item.model[3].xyz)*axes/max(.001,dot(axes[0],axes[0]));
    let data=bones[u32(-item.glow.w-4.)];
    let soil=mudSurface(p,data);
    mud=soil.a;
    if (kind==2.) {
      mud*=(1.-step(2.,v.params.x))*(1.-.8*clamp(v.finish.y+v.finish.z+abs(v.params.w)*5.,0.,1.));
    }
    base=mix(base,soil.rgb,mud);
    metal*=1.-mud;
    rough=mix(rough,.94-.33*data[3].z,mud);
  }
  if (kind == 4.) {
    let stream=river(w,v.position.xz,v.tint.rgb,v.params.xyz,dx,dy,item,eye);
    n=stream.normal;
    base=stream.colour;
    foam=stream.foam;
    film=.85;
    rough=.12;
    metal=0.;
  }
  ${islandSurface}
  var rgb = base;
  if (kind != 1.) {
    let hemi = mix(frame.bounce.rgb,frame.ambient.rgb,n.y*.5+.5);
    let L = frame.sun.xyz;
    let h = normalize(eye+L);
    var shadow = 1.;
    if (frame.sun.w > 0. && item.more.w > 0.) {
      // The lower paving bed can sit 6 cm below the upper street.
      // Keep its conservative bias so overlaps don't cast a dark seam.
      if (kind==3. && item.more.w>1.) { shadow=shadowAt(v.position,n); }
      else { shadow=surfaceShadow(v.position,n,distance); }
      if (frame.personScale.x>0. && shadow>.001 && distance<85.) {
        shadow=min(shadow,mix(personVisibility(v.position),1.,smoothstep(70.,85.,distance)));
      }
    }
    // The canopy attenuates incident daylight, not emission or the lamps
    // under it. A snow-covered forest floor receives more diffuse bounce.
    var canopyLight=1.;
    if (kind!=4. && kind!=8. && (kind<18. || kind>20.) && frame.canopy.w>0.) {
      canopyLight=underTrees(v.position);
    }
    if ((kind==11. || (kind==3. && v.params.x>=0. && v.params.x<2.5)) &&
        distance>24. && distance<342. && n.y>.58) {
      let reach=smoothstep(24.,73.,distance)*(1.-smoothstep(245.,342.,distance))
        *(1.-smoothstep(22.,78.,abs(v.position.y)));
      let trees=grove(v.position.xz);
      let gap=noise((frame.eye.xz+v.position.xz)*.32);
      let cover=smoothstep(.04,.78,trees.r)*reach*(1.-.33*smoothstep(.58,.93,gap));
      let floorTone=vec3f(.061,.068,.024)*(.64+.72*gap);
      base=mix(base,floorTone,.56*cover*(1.-frame.weather.x));
      canopyLight=min(canopyLight,1.-.83*cover*(1.-.33*frame.weather.x));
    }
    let natural=kind==3. || (kind>=10. && kind<=13.) || kind==21. || kind==22. || (kind>=30. && kind<=35.);
    let forest=select(0.,frame.sunlight.w*(1.-smoothstep(32.,60.,distance)),natural && item.more.w>0.);
    var sun = frame.sunlight.rgb * shadow * canopyLight;
    if (forest>0.) { sun=frame.sunlight.rgb*forestBeam(canopyLight,shadow,forest); }
    let refl = reflect(-eye,n);
    var pool=Pool(vec3f(0.),vec3f(0.));
    if (frame.bounce.w+frame.district.z>0.) {
      let coat=select(0.,.44+.51*(1.-rough),kind==2. || kind==8. || (kind==29. && v.params.x>0.));
      pool=localLight(v.position,n,refl,film,coat);
    }
    if (night>.33 && patrol.lamps[0].source.w>0.) {
      let beam=patrolLight(v.position,n,refl,rough);
      pool.diffuse+=beam.diffuse;
      pool.specular+=beam.specular;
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
    if (frame.wood.w>0. && (kind==12. || kind==13. || (kind==10. && v.finish.w>1.5))) {
      // The ground contact map also lies directly under the trunk.
      // Vertical bark and translucent outer leaves still see the sky.
      let open=select(.41,.34+.21*shell.y,v.uv.y>.5);
      skyFill=max(skyFill,hemi*open);
    }
    if (forest>0.) { skyFill=forestBounce(skyFill,hemi,canopyLight,shadow,forest); }
    // Keep high sun just below the pavement shoulder. The sky and ground
    // supply the rest on both the probe and non-probe paths.
    sun*=mix(vec3f(1.),vec3f(.965,.978,.993),frame.iris.w);
    skyFill*=daylightFill(n,L);
    if (kind==GARMENT || kind==HELD_WEAPON || kind==DOG) {
      skyFill=peopleBounce(skyFill,n,eye,distance);
      if (kind==HELD_WEAPON) { skyFill=max(skyFill,.72*hemi); }
    }
    if (item.flags.y>0. && night>.01 && frame.skyline.w>0.) {
      skyFill+=arcadeBounce(v.position,n)*night*frame.skyline.w;
    }
    if (kind==7. && item.uv.z>=0.) { skyFill=wallSkylight(skyFill,n,diffuseShade); }
    if (kind==14. || kind==15. || kind==8.) { skyFill=masonryFill(skyFill,n,shadow,diffuseShade); }
    if (kind==3. && frame.skyline.w>0.) {
      skyFill+=vec3f(.041,.037,.035)*night*night*frame.skyline.w*max(n.y,0.)*diffuseShade;
    }
    let lit = (skyFill + sun*max(dot(n,L),0.) + pool.diffuse) * .31831;

    let skyColor = mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(0.,.86,refl.y));
    var env = skyColor * diffuseShade * mix(.13,1.,smoothstep(-.12,.15,refl.y));
    let fresnel = pow(1.-max(0.,dot(n,eye)),4.);
    let spec = pow(max(dot(h,n),0.),mix(140.,5.,rough));
    let gloss = (1.-rough)*(1.-rough);
    rgb = base * lit * (1.-.33*metal)
      + gloss * (env*(.1+fresnel*.87+metal*.23) + sun*spec*.55);
    ${portraitLight}
    ${skyReflection}
    if (kind==83. || kind==84.) { rgb+=airframeGlint(eye,n,sun,rough,metal); }
    if (hallCoat>0.) {
      rgb=pernerEnamel(base,lit,refl,skyColor,hallCoat,fresnel,rough,sun,spec);
    }
    if (hallGlass) {
      let glass=pernerGlass(v.position,n,eye,paneCell,paneDetail,base,lit,sun);
      rgb=mix(rgb,glass,paneWeight*(1.-.52*night));
    } else if (paneWeight>.001) {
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
    if (forest>0.) { rgb+=forestScatter(kind,base,n,eye,sun,skyFill,transmission,shell,forest); }
    if (item.flags.y>0. && drySun>.001) {
      // Grazing sunlight on cloth and hair follows the actual sun and
      // vanishes in a cast shadow or when facing the light head-on.
      let backlight=smoothstep(.03,.81,dot(-eye,L));
      let wrap=smoothstep(-.24,.52,dot(n,L));
      rgb+=sun*(.04+sqrt(base)*.13)*backlight*wrap*fresnel*drySun;
    }
    if (kind == 4.) {
      var fres=min(.91,.024+.976*pow(1.-clamp(dot(n,eye),0.,1.),5.)+.066*frame.daylight.w);
      let stillPond=item.surface.z<0. && v.params.x<=0. && v.params.z<1.5 && length(v.tint.rg*2.-1.)<.025;
      var sheltered=0.;
      if (stillPond && length(v.position.xz)<48.) {
        let bed=textureSampleLevel(emission,repeatSampler,w/120.,0.).rg;
        let stain=bed.r*(1.-smoothstep(34.,48.,length(v.position.xz)));
        sheltered=stain;
        // The wave atlas has a separate sediment channel. Refract the
        // view to the stationary bed, as in the WebGL shallow water pass.
        let under=refract(-eye,n,.7502);
        let path=(.06+min(3.4,v.params.y*7.68))/max(.45,-under.y);
        let bedUV=w+under.xz*path;
        let sand=textureSampleGrad(albedo,repeatSampler,bedUV*.36,dx*.36,dy*.36).a;
        let fine=textureSampleGrad(albedo,repeatSampler,(bedUV+n.xz*2.1)*3.25,dx*3.25,dy*3.25).a;
        let grit=.66*sand+.34*fine;
        let depth=smoothstep(.35,4.,v.params.y*32.+grit-.5);
        let silt=mix(vec3f(.102,.071,.029),vec3f(.035,.058,.022),depth);
        base=mix(base,silt*(.52+.88*grit)*(1.-.51*bed.g),stain);
        let ripple=clamp(-dot(n.xz,eye.xz)*2.1,-.052,.085);
        fres*=1.-stain*(.52-.36*fres+.19*bed.g);
        fres=clamp(fres+ripple*stain,.012,.92);
      }
      ${marshLight}
      let storm=frame.daylight.z*frame.daylight.w;
      let clouds=mix(skyColor,vec3f(.69,.73,.77),storm*.81);
      var reflected=clouds*(.44+.56*smoothstep(.02,.19,abs(refl.y)))+night*vec3f(.003,.007,.013);
      // Fill the off-screen part of the pond reflection from the streamed
      // crowns. The later screen-space pass still resolves visible detail.
      if ((stillPond || v.params.z<0.) && distance<76. && refl.y<.85) {
        let trees=reflectedGrove(v.position.xz,refl);
        let edge=(1.-smoothstep(48.,76.,distance))*(1.-smoothstep(.59,.85,refl.y));
        let leaves=mix(vec3f(.043,.061,.018)*grassTint(),vec3f(.17,.18,.16),frame.weather.x);
        let openSky=skyPhotograph(reflected,refl,frame.daylight.w,1.5)*vec3f(1.,.98,.91);
        let pond=mix(openSky,leaves*(.04+frame.daylight.w),.89*trees);
        reflected=mix(reflected,pond,edge);
        fres+=.215*(1.-fres)*edge*(1.-.78*sheltered*smoothstep(.18,.58,refl.y));
      }
      rgb=mix(base*(.038+.962*frame.daylight.w),reflected,fres)+sun*pow(max(0.,dot(h,n)),380.)*.82;
      rgb=mix(rgb,vec3f(.78,.87,.88)*(.033+.87*frame.daylight.w),foam);
      alpha=-1.5-clamp(dot(n.xz,eye.xz),-.35,.35);
      if (flowingWater(v.tint.rgb,v.params.xyz)) {
        let litWater=runningWater(v.position,v.params.xyz,eye,n,base,reflected,fres,sun,h,foam,shadow);
        rgb=litWater.rgb;
        alpha=litWater.a;
      }
    } else if (film>0.) {
      rgb=mix(rgb,base*lit,(.58-film*.24)*smoothstep(0.,.16,film));
      alpha=select(-film,alpha,kind==${RAIN_POOL}.);
    } else if (kind == 2.) {
      let coat=v.params.y*item.glow.z*(1.-mud);
      let glass=step(2.,v.params.x);
      let rot=mat3x3f(item.model[0].xyz,item.model[1].xyz,item.model[2].xyz);
      let local=(v.position-item.model[3].xyz)*rot;
      let slot=u32(item.more.x);
      if (item.uv.x== -3. && driverOpening(local,slot+1u,u32(item.uv.y))) { discard; }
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
      // Teal at normal incidence, cooler blue on the flanks and folds.
      let pearlescence=item.more.y*coat*smoothstep(.04,.92,1.-view);
      let pigment=mix(base,vec3f(.025,.121,.46),pearlescence);
      let paint=mix(pigment,vec3f(.064,.052,.045),dirt)*(1.-.33*coat*skirt);
      let ambientCoat=paint*mix(vec3f(.049),city,.16)*(1.-rough)*(1.-drySun*(.38+.35*enclosure));
      let clearcoat=coat*night*city*(.18+.36*fresnel)*(.6+.4*n.y);
      rgb=paint*lit*(1.-metal*.4)+ambientCoat*(1.-.7*night)+clearcoat;
      rgb+=city*blend*(.063+.58*fresnel)*(.65*coat+gloss*v.params.x*(1.-mud));
      rgb+=coat*city*(.075+.05*metal)*smoothstep(.15,.94,n.y);
      rgb+=sun*(spec*.20*gloss+.68*coat*pow(max(0.,dot(n,h)),310.));
      let rim=pow(1.-view,3.)*smoothstep(-.19,.39,dot(n,L));
      rgb+=drySun*coat*(sun*.132*rim+skyFill*.104*fresnel);
      if (glass>.5 || v.params.x<.01) {
        var interior=vec3f(.018,.022,.03)*(.37+.63*(1.-night));
        if (slot>0u && item.uv.x!= -3. && bones[slot-1u][2].w>.5) {
          interior=cabinColor(local,-eye*rot,-item.model[3].xyz*rot,bones[slot-1u],bones[slot][3],item.uv,night,L*rot,drySun);
        }
        interior*=mix(vec3f(1.),vec3f(.52,.63,.77),drySun*(1.-shadow));
        interior*=1.-.83*night;
        let reflection=.034+.36*(1.-view)+.093*smoothstep(.22,.62,n.y);
        let pane=mix(city,vec3f(dot(city,vec3f(.28,.58,.14))),.34);
        rgb=mix(interior,pane,glass*reflection) + sun*spec*.57*glass;
        rgb*=1.-glass*paneTint(item.more.z);
      }
      // The pane blends over the hood. A packed reflection direction in
      // destination alpha would become a different ray under every bead.
      if (!blended && distance<19. && (glass>.5 || coat>.24) && v.finish.y<.5
          && !all(abs(frame.carLocal[3].xyz)<frame.bounds.xyz)) {
        alpha=vehicleMask(refl,glass>.5 || view<.44);
      }
      if (frame.dealerGate.w>0.) { rgb=dealerFinish(v.position,refl,paint,rgb,coat,glass); }
      let on=select(item.glow.x*mix(1.,frame.lamps.w,v.finish.w),1.,item.glow.x>1.);
      let signal=round(v.params.w*(127./28.));
      let tail=select(0.,on*frame.lamps.y,signal==1.);
      let brake=select(0.,item.glow.y*frame.lamps.z,signal==2.);
      emitted+=vec3f(.887,.922,1.)*on*v.finish.z*frame.lamps.x
        +vec3f(1.,.0116,.0052)*tail+vec3f(1.,.023,.01)*brake;
    ${paneFinish}
    } else if (kind == ${TRAIN_GLASS}.) {
      // The visible normal points towards the eye on both sides. Use the
      // car centre to distinguish looking out from looking into the train.
      let outside=dot(v.position-item.model[3].xyz,n)>0.;
      if (outside) {
        let city=cityReflection(v.position,refl,skyColor,34.);
        let facing=clamp(dot(n,eye),0.,1.);
        let sheen=.16+.39*pow(1.-facing,3.)+.062*frame.weather.y;
        rgb=base*lit*.34+city*vec3f(.78,.93,1.)*sheen+sun*spec*.15;
        if (blended) {
          alpha=mix(.25,item.color.a+.14,1.-night)+.28*fresnel;
        } else {
          // Beyond the furniture LOD retain the occlusion of seat backs
          // and warm ceiling spill, instead of seeing through an empty car.
          let edge=abs(v.uv.x-.5);
          let seats=smoothstep(.15,.31,v.uv.y)*(1.-.53*smoothstep(.36,.51,edge));
          let glow=mix(vec3f(.058,.034,.018),vec3f(.22,.164,.099),v.uv.y);
          rgb=rgb*.66+glow*seats*night*frame.iris.z*min(1.,frame.iris.y);
        }
      } else {
        rgb=base*lit*.37;
        alpha=.105;
      }
    } else if (kind == 8.) {
      let coat=select(rgb,v.tint.rgb,front && item.more.z>256.);
      let window=glazing(v.position,n,v.uv,pixel,item.surface.y,item.more.z,front,skyColor,refl,coat,item.glow.rgb,item.glow.w<0.);
      rgb=window.rgb;
      alpha=window.a;
    }
    // The zero-gain screen still traces the seats, but has no glass to
    // reflect passing headlights. Only the retained fragments reflect them.
    if (kind!=2. || v.params.x>=.01) { rgb+=pool.specular; }
  }
  if (kind != 8. && kind != 2. && kind != 4. && kind!=WHEEL_SPRAY) {
    var radiance=item.glow.rgb;
    if (item.glow.w>0.) {
      radiance*=textureSampleLevel(emission,texSampler,v.uv,0.).rgb;
    }
    rgb+=radiance;
  }
  rgb+=emitted;
  if (kind==WHEEL_SPRAY) { rgb=wetDrop(rgb,v.uv,item.surface.z); }
  ${signalColour}
  if (kind != 1.) { rgb += base*(.031-.030*night)*(1.-.82*smoothstep(.35,2.45,frame.sunlight.r)); }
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
  if (kind==0. && item.more.z>=2.) {
    let edge=min(v.finish.xy,1.-v.finish.xy)*v.finish.zw;
    let margin=min(edge.x,edge.y);
    if (item.more.z==3. && min(v.finish.z,v.finish.w)>1.) {
      let tile=v.finish.xy*round(v.finish.zw/.43);
      let grout=abs(fract(tile+.5)-.5);
      let aa=max(.002,max(pixel.x,pixel.y)*2.56);
      rgb*=1.-.52*(1.-smoothstep(0.,aa+.004,min(grout.x,grout.y)))*min(1.,.017/aa);
    }
    if (item.more.z==4.) {rgb*=.75+.25*smoothstep(0.,.048,margin);}
    if (item.more.z==2. && abs(n.y)<.2) {rgb*=.72+.28*smoothstep(0.,.15,edge.y);}
  }
  if (frame.flatOrigin.w>0. && (kind==0. || kind==7. || kind==GARMENT || kind==HELD_WEAPON)) { rgb=flatShade(v.position,n,base,rgb); }
  if (frame.liftLamp.w>0.) { rgb+=liftFill(v.position,n,base); }
  rgb=underRoof(v.position,rgb);
  if (kind==${TRAIN_BODY}.) {
    rgb=coachColour(u32(item.uv.z),v.position,n,base,rgb,false);
  }
  if (!blended && night>.33 && patrol.lamps[0].source.w>0.) { rgb+=patrolMist(-eye,distance); }
  // The roof removes outdoor irradiance. A lamp inside that room does
  // not shine through the roof, and follows the camera's adapted iris.
  if (frame.roomLights[0].w>0. && (kind==0. || kind==GARMENT)) {
    rgb+=ceilingFill(v.position,n,base)*sqrt(frame.iris.y);
  }
  if (hill) {
    let range=length(frame.eye.xyz-vec3f(4020.,285.,-5390.));
    let altitude=v.position.y/item.model[1].y+frame.eye.y;
    let baseFade=1.-smoothstep(229.,282.,altitude);
    let haze=.175+.41*smoothstep(420.,6850.,range);
    let mist=max(baseFade,max(smoothstep(6700.,8500.,range),-item.glow.w));
    return vec4f(mix(rgb,frame.haze.rgb,mix(haze,1.,mist)),1.);
  }
  if (landmark<0.) {
    let air=throughAir(rgb,skylineDistance(distance),item.flags.w);
    return vec4f(mix(air,frame.haze.rgb,smoothstep(1650.,2370.,distance)),alpha);
  }
  if (frame.aerial.z>15. || frame.aerial.w>0.) {
    let flight=select(smoothstep(15.,70.,frame.aerial.z),1.,frame.aerial.w>0.);
    let aerial=airPerspective(rgb,v.position,distance,item.flags.w);
    return vec4f(mix(throughAir(rgb,distance,item.flags.w),aerial,flight),alpha);
  }
  return vec4f(throughAir(rgb,distance,item.flags.w),alpha);
}
${cloudShader}
${cruiseCloudShader}
@vertex fn skyVertex(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((id<<1u)&2u),f32(id&2u));
  return vec4f(p*2.-1.,0.,1.);
}
fn cumulus(q:vec2f) -> f32 {
  let turn=mat2x2f(1.63,1.22,-1.22,1.63);
  let p=turn*q+17.1;
  return noise(q)*.55+noise(p)*.26+noise(turn*p)*.13+noise(turn*turn*p)*.06;
}
// Share the sky orientation, drift and cloud colour with the water.
fn skyPhotograph(col:vec3f,ray:vec3f,day:f32,lod:f32) -> vec3f {
  let h=clamp(ray.y,0.,1.);
  let sun=max(0.,dot(ray,frame.solar.xyz));
  let coords=vec2f(atan2(ray.z,ray.x)*.159155+.26+.00027*frame.sky.x,.5-asin(h)*.31831);
  let sky=textureSampleLevel(cirrus,repeatSampler,coords,lod).rgb;
  let clear=smoothstep(.025,.24,sky.b-sky.r);
  let air=mix(sky*(1.22+.18*sun),sky*vec3f(.51,.81,1.14),clear)
    *mix(vec3f(1.),cloudSun(),.46*sun*(1.-clear));
  return mix(col,air+.028*frame.haze.rgb,.79*smoothstep(.01,.15,h)*frame.sky.z*day*(1.-.90*frame.daylight.z));
}
@fragment fn skyFragment(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let ndc = p.xy/frame.weather.zw*vec2f(2.,-2.)+vec2f(-1.,1.);
  // Both basis vectors already include the lens scale. Undo it twice
  // so the sun, its screen-space flare and the water horizon agree.
  let aspectInv=frame.weather.w/frame.weather.z;
  let ray = normalize(vec3f(frame.view[0].w,frame.view[1].w,frame.view[2].w)
    +vec3f(frame.view[0].x,frame.view[1].x,frame.view[2].x)*ndc.x/frame.eye.w
    +vec3f(frame.view[0].y,frame.view[1].y,frame.view[2].y)*ndc.y*aspectInv*aspectInv/frame.eye.w);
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
  col=mix(col,light*(1.-.32*storm)+cloudSun()*(.35*pow(sun,4.)*(1.-shade)*day),clouds);
  col=skyPhotograph(col,ray,day,0.);
  if (frame.islandBand.z>0. && ray.y<.34) {
    col=islandSky(col,ray,drift);
  }
  let bankLight=stormBank(ray,sun,storm,day);
  col=bankLight.rgb+bankLight.a*(col+lowSun(ray)*(1.-.86*clouds));
  let star=hash(floor(ray.xz/(h+.6)*850.));
  col+=vec3f(smoothstep(.9981,1.,star)*frame.sky.w*.22*(1.-storm)*smoothstep(.025,.3,h)*(1.-clouds));
  let disc=smoothstep(.99991,.99998,dot(ray,frame.sun.xyz));
  // Only fragments that passed the sky depth test light up the openings.
  let transmission=bankLight.a*(1.-clouds);
  if (frame.ambient.w>.33 && patrol.lamps[0].source.w>0.) { col+=patrolMist(ray,640.); }
  col+=frame.sunlight.w*frame.sunlight.rgb*transmission*(.27*smoothstep(.935,1.,sun)+1.12*smoothstep(.994,1.,sun));
  return vec4f(col + frame.sunlight.rgb*(disc*5.+.14*pow(sun,34.))*transmission,1.);
}
`;
