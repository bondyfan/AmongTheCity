import { WORLD_SAMPLES } from './world-samples.js';
import { upload } from './geometry.js';

// Keep the resident parcel mesh compact. Its coordinates are already relative
// to the square, and each triangle's seed identifies roof, wall or riverbank.
export function drawPanorama(pass,world,mesh,format,depth) {
  const {device,module,cache}=world;
  const entry=cache.get(mesh.geometry);
  if (!entry.vertices) {
    const {position,seed,bankNormal}=mesh.geometry.attributes;
    const packed=new Float32Array(position.count*5);
    const slopes=new Int8Array(packed.buffer);
    for(let i=0;i<position.count;i++) {
      const k=i*5;
      packed[k]=position.getX(i);
      packed[k+1]=position.getY(i);
      packed[k+2]=position.getZ(i);
      packed[k+3]=seed.getX(i);
      // The bank's canopy directions are already signed normalised bytes.
      slopes[4*k+16]=bankNormal.array[3*i];
      slopes[4*k+17]=bankNormal.array[3*i+1];
      slopes[4*k+18]=bankNormal.array[3*i+2];
    }
    entry.vertices=upload(device,null,packed,GPUBufferUsage.VERTEX);
    entry.count=position.count;
  }
  world.skyline ??= device.createRenderPipeline({
    label:'Old Town skyline',
    layout:device.createPipelineLayout({bindGroupLayouts:[world.dataLayout]}),
    vertex:{module,entryPoint:'skylineVertex',buffers:[{arrayStride:20,
      attributes:[{shaderLocation:0,offset:0,format:'float32x4'},
        {shaderLocation:1,offset:16,format:'snorm8x4'}]}]},
    fragment:{module,entryPoint:'skylineFragment',targets:[{format}]},
    primitive:{cullMode:'back'},multisample:{count:WORLD_SAMPLES},
    depthStencil:{format:depth,depthWriteEnabled:true,depthCompare:'greater-equal'},
  });
  pass.setPipeline(world.skyline);
  pass.setBindGroup(0,world.group);
  pass.setVertexBuffer(0,entry.vertices);
  pass.draw(entry.count);
}

export const panoramaShader=/* wgsl */ `
fn skylineEdge() -> f32 {
  return frame.skyline.z*mix(.80,.847,frame.district.w);
}
// A streamed roof rendered at the fog limit would occlude the more distant
// parcel with a solid patch of horizon colour. Hand off over the same square
// used by the panorama, and keep the layer disabled until its mesh is ready.
fn skylineHandoff(p:vec3f,pixel:vec2f,landmark:f32) -> bool {
  // The Powder Tower and other silhouettes are separate meshes. The parcel
  // layer never replaces their upper storeys. When a detailed model exists
  // underneath, match the overlap in landmarksfar.js and landmarksmat.js.
  if (landmark<0.) {
    if (landmark> -1.5) { return false; }
    let reach=frame.zenith.w/(.88*(1.-(260./900.)*frame.ambient.w));
    let show=smoothstep(.70*reach,.90*reach,length(p.xz));
    return show<=fract(52.9829189*fract(dot(pixel,vec2f(.06711056,.00583715))));
  }
  let q=abs(p.xz-frame.skyline.xy);
  let edge=skylineEdge();
  // Keep the overlap narrower than one house. A long dissolve would leave
  // entire church towers stippled against the clear sky.
  let span=mix(.029,.006,frame.district.w);
  let fade=smoothstep(edge,edge+frame.skyline.z*span,max(q.x,q.y))*frame.skyline.w;
  return fade>fract(52.9829189*fract(dot(pixel,vec2f(.06711056,.00583715))));
}
fn skylineDistance(distance:f32) -> f32 {
  return min(distance,220.+(distance-220.)*.06);
}

struct Skyline {
  @builtin(position) clip:vec4f,
  @location(0) point:vec3f,
  @location(1) @interpolate(flat) seed:f32,
  @location(2) slope:vec3f,
}
@vertex fn skylineVertex(@location(0) v:vec4f,@location(1) slope:vec4f) -> Skyline {
  let eye=vec3f(frame.skyline.x,-frame.eye.y,frame.skyline.y);
  return Skyline(project(frame.view*vec4f(v.xyz+eye,1.)),v.xyz,v.w,slope.xyz);
}

@fragment fn skylineFragment(v:Skyline) -> @location(0) vec4f {
  let p=v.point;
  let d=max(abs(p.x),abs(p.z));
  let dx=dpdx(p);
  let dy=dpdy(p);
  var n=normalize(cross(dy,dx));
  let night=frame.ambient.w;
  if (d<skylineEdge()) { discard; }
  let far=smoothstep(430.,2350.,d);
  let seed=v.seed;
  var colour=vec3f(.09,.071,.047);
  var lamp=vec3f(0.);
  if (seed<0.) {
    if (seed< -5.5) { colour=vec3f(.29,.223,.159); }
    else if (seed< -4.05) {
      let uv=p.xz+p.y*vec2f(.81,-.68);
      let leaf=noise(uv*.52)*.64+noise(uv*1.28)*.36;
      if (length(v.slope.xz)-.22*abs(v.slope.y)>.73+.44*leaf) { discard; }
      n=normalize(v.slope+vec3f(leaf-.5,.19,.5-leaf));
      colour=mix(vec3f(.012,.036,.015),vec3f(.125,.174,.039),.6*fract(-seed)+.4*leaf)
        *(.28+1.25*leaf)*(.39+.61*smoothstep(-.32,.56,v.slope.y));
    }
    else if (seed< -2.5) { colour=vec3f(.043,.079,.023)*(.63+.5*fract(-seed)); }
    else if (seed< -1.5) { colour=vec3f(.041,.093,.107); }
  } else if (seed>1.) {
    colour=mix(vec3f(.123,.038,.017),vec3f(.394,.105,.041),fract(seed));
    if (seed>2.) { colour=mix(vec3f(.065,.073,.09),vec3f(.237,.219,.18),fract(seed)); }
  } else {
    let side=normalize(vec2f(n.z,-n.x)+.0001);
    let q=vec2f(dot(p.xz,side)*(.28+.09*seed),p.y*(.257+.046*seed));
    let rnd=hash(floor(q)+floor(seed*100.));
    let fw=vec2f(abs(dot(dx.xz,side))+abs(dot(dy.xz,side)),abs(dx.y)+abs(dy.y));
    let w=clamp(fw*.32,vec2f(.025),vec2f(.82));
    let aperture=1.-smoothstep(vec2f(.18,.28)-w*.44,vec2f(.18,.28)+w*.56,abs(fract(q)-.5));
    let pane=aperture.x*aperture.y;
    colour=mix(vec3f(.29,.234,.18),vec3f(.55,.454,.31),seed)*(1.-(.58+.26*rnd)*pane);
    lamp=vec3f(.32,.147,.044)*night*smoothstep(.57,.98,rnd)*pane;
  }
  let sun=frame.sunlight.rgb*max(0.,dot(n,frame.sun.xyz));
  let hemi=mix(frame.bounce.rgb,frame.ambient.rgb,n.y*.5+.5);
  let lit=(hemi+sun)*.31831+night*vec3f(.034,.024,.021)*(.55+.45*n.y);
  let veil=mix(.21+.46*far,.10+.29*far,night);
  let fade=frame.skyline.w*(1.-smoothstep(1650.,2370.,d));
  let c=mix(colour*lit,frame.haze.rgb,veil)+lamp*(1.-.7*far);
  return vec4f(mix(frame.haze.rgb,c,fade),1.);
}
`;
