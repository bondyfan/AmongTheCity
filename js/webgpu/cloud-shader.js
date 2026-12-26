// Eight different cloud bodies, each with a soft boundary of empty
// voxels. No resources are baked into the game or downloaded at runtime.
export const volumeSize=[160,96,160];
export const compactSize=[96,64,96];

export const bakeClouds = /* wgsl */ `
@group(0) @binding(0) var cells:texture_storage_3d<rgba8unorm,write>;
fn cellHash(p:vec3f) -> f32 {
  var a=fract(p*vec3f(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
fn slice(p:vec3f,k:vec2f) -> f32 {
  let a=mix(cellHash(p),cellHash(p+vec3f(1,0,0)),k.x);
  let b=mix(cellHash(p+vec3f(0,1,0)),cellHash(p+vec3f(1,1,0)),k.x);
  return mix(a,b,k.y);
}
fn cloudNoise(p:vec3f) -> f32 {
  let i=floor(p);
  let f=fract(p);
  let k=f*f*(3.-2.*f);
  return mix(slice(i,k.xy),slice(i+vec3f(0,0,1),k.xy),k.z);
}
// Rounded convection cells, drawn once at two different wavelengths.
fn billows(p:vec3f) -> f32 {
  let base=floor(p);
  let t=fract(p);
  var d=1.;
  for (var i=0u;i<8u;i++) {
    let b=vec3f(vec3u(i,i>>1u,i>>2u)&vec3u(1));
    var u=fract((base+b)*vec3f(.1031,.103,.0973));
    u+=dot(u,u.yxz+33.33);
    let jitter=fract((u.xxy+u.yzz)*u.zyx)-.5;
    let v=b+.72*jitter-t;
    d=min(d,dot(v,v));
  }
  return .54-sqrt(d);
}
@compute @workgroup_size(4,4,4)
fn bake(@builtin(global_invocation_id) id:vec3u) {
  let uv=(vec3f(id)+.5)/vec3f(textureDimensions(cells));
  let local=fract(uv*2.);
  let p=local*2.-1.;
  let seed=floor(uv*2.)*17.73;
  let q=seed+vec3f(3.14,10.36,5.1)+p*vec3f(2.42,1.22,2.1);
  // A low condensation level and a more turbulent crown. Warp the
  // sampling domain before adding smaller billows to the outer lobes.
  let warp=vec3f(cloudNoise(q),cloudNoise(q+18.),cloudNoise(q-38.))-.5;
  let r=q+warp*.56;
  let large=cloudNoise(r+5.);
  let medium=cloudNoise(r*2.35+6.3);
  let fine=cloudNoise(r*5.31-12.6);
  let wisp=cloudNoise(r*11.06+26.1);
  let body=p.xz+.16*warp.xz;
  let base=p.y+.74+.13*warp.y+.055*(fine-.5);
  let radial=dot(body,body);
  let crown=1.-radial*1.52;
  let envelope=min(crown-.4*max(0.,p.y+.13),.68-p.y);
  let lumps=billows(r*1.6)+.54*billows(r*3.83);
  let billow=.91*(large-.5)+.41*(medium-.5)+.24*(fine-.5)+.15*(wisp-.5)+.49*lumps;
  let erosion=.53*envelope+billow-.28;
  let d=min(base,erosion);
  let edge=1.-smoothstep(.82,.98,max(max(abs(p.x),abs(p.z)),abs(p.y)));
  let density=smoothstep(-.1,.16,d)*edge;
  let broad=smoothstep(-.1,.35,min(base,.5*envelope+large-.74))*edge;
  textureStore(cells,id,vec4f(density,broad,lumps+.5,wisp));
}
`;

export const cloudShader=/* wgsl */ `
@group(1) @binding(23) var cloudMass:texture_3d<f32>;

// Keep the low sun's tint without applying the irradiance of the directional
// light to an already luminous cloud. At night the light is the moon.
fn cloudSun() -> vec3f {
  let c=frame.sunlight.rgb;
  return mix(vec3f(1.),c/max(.001,max(c.r,max(c.g,c.b))),smoothstep(.0,.08,c.r));
}
// The four strata from the WebGL sky. Each absorbs some of the light from
// the next one. Return premultiplied scatter and the remaining transmission.
fn stormBank(ray:vec3f,sun:f32,storm:f32,day:f32) -> vec4f {
  let strength=smoothstep(.045,.17,ray.y)*storm*day;
  if (strength<.001) { return vec4f(0.,0.,0.,1.); }
  var trans=1.;
  var layer=vec3f(0.);
  for (var i=0;i<4;i++) {
    let height=f32(i)*.23;
    let pos=ray.xz*(1.2+height*.43)/(ray.y+.14)+frame.sky.x*vec2f(.018,.008);
    let mass=.7*noise(pos+vec2f(0.,height*.35))+.3*noise(pos*2.17+11.);
    let density=smoothstep(.44,.77,mass+.17*storm-.11*height);
    let scatter=mix(vec3f(.29,.335,.396),vec3f(.88,.9,.95),height+.18);
    layer+=(scatter+cloudSun()*(1.-density)*sun*.24)*density*trans;
    trans*=1.-density;
  }
  return vec4f(layer*strength,1.-strength*(1.-trans));
}

struct CloudPoint {
  @builtin(position) clip:vec4f,
  @location(0) @interpolate(perspective,centroid) relative:vec3f,
  @location(1) @interpolate(perspective,centroid) local:vec3f,
  @location(2) @interpolate(flat) index:u32,
}
@vertex fn cloudVertex(@builtin(vertex_index) vertexId:u32,@builtin(instance_index) index:u32) -> CloudPoint {
  // Outward winding. Only the exit face is rasterised, even inside a cloud.
  let quad=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1));
  let q=quad[vertexId%6u];
  let side=select(1.,-1.,vertexId>=18u);
  let face=(vertexId/6u)%3u;
  let v=vec3f(q.x*side,q.y,side);
  let local=select(select(v,v.zxy,face==1u),v.yzx,face==2u);
  let box=items[index].model;
  let xy=box[2].xy;
  let p=local*box[1].xyz;
  let relative=box[0].xyz+vec3f(p.x*xy.x-p.z*xy.y,p.y,p.z*xy.x+p.x*xy.y);
  return CloudPoint(project(frame.view*vec4f(relative,1.)),relative,local,index);
}
fn cloudSpace(dir:vec3f,rot:vec2f,radius:vec3f) -> vec3f {
  return vec3f(dot(dir.xz,rot),dir.y,dir.z*rot.x-dir.x*rot.y)/radius;
}
fn cloudSample(offset:vec3f,p:vec3f) -> vec4f {
  return textureSampleLevel(cloudMass,repeatSampler,offset+.5*saturate(p*.5+.5),0.);
}
@fragment fn cloudFragment(v:CloudPoint) -> @location(0) vec4f {
  let item=items[v.index];
  let box=item.model;
  let d=length(v.relative);
  let ray=v.relative/max(.001,d);
  let dir=cloudSpace(ray,box[2].xy,box[1].xyz);
  let chord=(1.+sign(dir)*v.local)/max(abs(dir),vec3f(.000001));
  let span=max(0.,min(d,min(chord.x,min(chord.y,chord.z))));
  let n=u32(box[2].z);
  let offset=vec3f(vec3u(n,n>>1u,n>>2u)&vec3u(1))*.5;
  let storm=frame.daylight.z;
  let sun=frame.solar.xyz;
  let facing=saturate(dot(ray,sun));
  let towards=cloudSpace(normalize(vec3f(sun.x,max(.08,sun.y),sun.z)),box[2].xy,box[1].xyz);
  let compact=textureDimensions(cloudMass,0).x==${compactSize[0]}u;
  let depth=mix(select(52.,34.,compact),select(29.,19.,compact),smoothstep(600.,3900.,box[1].w));
  let stepSize=span/depth;
  let stride=dir*stepSize;
  let extinction=stepSize*(.019+.009*storm);
  let light=box[3].rgb;
  let dark=item.color.rgb;
  // Integrate continuously from the entry point. Empty border voxels
  // absorb fractional changes of the step count as the aircraft approaches.
  var p=v.local-dir*span+stride*.5;
  let drift=frame.sky.x*.014;
  let shear=vec3f(sin(drift+f32(n)),cos(.79*drift),sin(.61*drift))*.066;
  let fineScale=select(1.-smoothstep(900.,2600.,box[1].w),0.,compact);
  var trans=1.;
  var scattering=vec3f(0.);
  for(var i=0.;i<depth;i+=1.) {
    let cell=p+shear*p.y;
    let mass=cloudSample(offset,cell);
    if(mass.r>.002) {
      // Transmission towards the sun. Near detail casts small shadows,
      // the broader sample blocks light under an overhanging crown.
      let close=cloudSample(offset,cell+towards*32.);
      let far=cloudSample(offset,cell+towards*117.);
      let direct=exp2(-2.28*close.r-1.39*far.r-.81*far.g-.49*mass.g);
      let ambient=smoothstep(-.8,.66,p.y);
      var detail=mass.a-.5;
      if (fineScale>0.) {
        let wisp=textureSampleLevel(cloudMass,repeatSampler,.5+p*.37+shear*.54,0.).a;
        detail+=fineScale*(wisp-.5);
      }
      let k=.02+.26*ambient+1.07*direct+.13*(mass.b-.5)+.095*detail;
      let colour=mix(dark*(.69+.22*ambient),light,k);
      let absorbed=1.-exp2(-extinction*mass.r*max(.15,1.+1.21*detail));
      scattering+=trans*absorbed*colour;
      trans*=1.-absorbed;
      if(trans<.008){ break; }
    }
    p+=stride;
  }
  let alpha=1.-trans;
  let rim=pow(facing,9.)*trans*(1.-storm)*.76;
  scattering+=alpha*(light*rim+vec3f(box[2].w,0.,0.));
  let mist=smoothstep(520.,6300.,box[1].w)*.42;
  scattering=mix(scattering,alpha*frame.haze.rgb,mist);
  return vec4f(scattering,alpha)*box[0].w;
}
`;
