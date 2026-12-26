export const streetlights = /* wgsl */ `
fn lightsAt(p:vec3f) -> u32 {
  let cell=vec2i(floor(p.xz/14.))+8;
  if (any(cell<vec2i(0)) || any(cell>=vec2i(16))) { return 0u; }
  return u32(frame.grid[cell.y*4+cell.x/4][cell.x%4]);
}

// The beam axis includes the slope of the road. Keep its long footprint
// on the ground, with a much sharper cutoff above the driver's eye.
fn headlight(l:Light,delta:vec3f) -> f32 {
  let along=-dot(delta,l.direction.xyz);
  let lateral=abs(dot(delta.xz,vec2f(-l.direction.z,l.direction.x)));
  let width=l.direction.w*(.21+.036*max(0.,along));
  let height=delta.y+along*l.direction.y;
  let cone=(1.-smoothstep(.08,1.15,lateral/width))*smoothstep(-.4,.4,along);
  let cutoff=smoothstep(-.36,.42,height)*(1.-smoothstep(1.7,4.7,height));
  return cone*cutoff*(1.-smoothstep(8.,39.,along))/(1.+.0038*along*along);
}

struct Pool { diffuse:vec3f, specular:vec3f }
fn localLight(p:vec3f,n:vec3f,ray:vec3f,film:f32,coat:f32) -> Pool {
  var light=vec3f(0.);
  var shine=vec3f(0.);
  var bits=lightsAt(p);
  while (bits!=0u) {
    let i=firstTrailingBit(bits);
    bits&=bits-1u;
    let l=frame.lights[i];
    let dir=l.position.xyz-p;
    let d2=dot(dir,dir);
    if (d2>=l.position.w) { continue; }
    let u=dir*inverseSqrt(max(d2,.001));
    let incidence=max(0.,dot(n,u));
    if (l.direction.w>0.) {
      let beam=headlight(l,dir);
      let spill=exp2(-.0058*d2)*max(.0,dot(-u,l.direction.xyz));
      light+=l.color.rgb*(beam*(.17+max(incidence,n.y*.76))*3.65+spill*incidence*.23*(1.-.74*max(n.y,0.)));
      continue;
    }
    if (l.direction.w<0.) {
      let back=-dot(dir,l.direction.xyz);
      let side=dot(dir.xz,vec2f(-l.direction.z,l.direction.x));
      let spread=smoothstep(-.16,.33,back)*exp2(-1.48*side*side-.61*back*back);
      let direct=spread*(.19+.81*incidence)/(d2+.59);
      light+=l.color.rgb*direct*1.52;
      // A soft diffuse return is still visible on dry ground.
      let ground=spread*smoothstep(.32,.89,n.y)*smoothstep(.06,.45,dir.y);
      shine+=l.color.rgb*ground*(.061+film*exp2(-side*side*8.)*(.42+.63*film));
      continue;
    }
    let falloff=1.-d2/l.position.w;
    let intensity=l.color.rgb*(falloff*falloff/(d2+3.));
    let shade=smoothstep(-.28,.25,u.y);
    let up=smoothstep(.45,.95,n.y);
    light+=intensity*(.026+incidence*(.14+.72*shade)+up*(.32+.41*shade));
    if (film>0. && u.y>0.) {
      // Wet, uneven paving spreads the lamp vertically. Keep the streak
      // tied to the bearing of the light, including just off screen.
      let crossTrack=ray.x*u.z-ray.z*u.x;
      let error=ray.y-u.y;
      let width=1.+5.*error*error;
      let trail=exp2(-420.*crossTrack*crossTrack/width-5.8*error*error);
      shine+=intensity*film*trail*step(0.,dot(ray.xz,u.xz))*.82;
    }
    if (coat>0.) {
      let a=max(0.,dot(ray,u));
      shine+=intensity*coat*(.19*pow(a,24.)+1.4*pow(a,168.));
    }
  }
  return Pool(light,shine);
}

// Small, depth-tested lamp halos and falling rain share one instanced draw.
// Positions are world anchored so the drops move relative to the vehicle.
struct Speck { @builtin(position) clip:vec4f, @location(0) st:vec2f, @location(1) tint:vec4f }
@vertex fn mist(@builtin(instance_index) index:u32,@builtin(vertex_index) vertexId:u32) -> Speck {
  let corner=array<vec2f,6>(vec2f(-1.,1.),vec2f(1.,1.),vec2f(-1.,-1.),vec2f(-1.,-1.),vec2f(1.,1.),vec2f(1.,-1.));
  let st=corner[vertexId];
  let pixel=vec2f(2.)/frame.weather.zw;
  let skip=Speck(vec4f(2.,2.,2.,1.),st,vec4f(0.));
  let lamps=u32(frame.bounce.w);
  if (index<lamps) {
    let l=frame.lights[index];
    if (l.color.w<.5) { return skip; }
    let p=l.position.xyz;
    var clip=project(frame.view*vec4f(p-normalize(p)*.18,1.));
    let rear=l.direction.w<0.;
    let view=select(1.,smoothstep(.06,.68,dot(-normalize(p),l.direction.xyz)),rear);
    let radius=clamp(frame.weather.w*select(.78,.32,rear)/max(1.,clip.w),7.,90.);
    clip+=vec4f(st*pixel*radius*clip.w,0.,0.);
    return Speck(clip,st,vec4f(l.color.rgb*select(.011,.27,rear)*view,1.));
  }
  let seed=vec2f(f32(index-lamps),3.);
  let r=vec3f(hash(seed),hash(seed+1.),hash(seed+2.));
  let rain=frame.streak.w;
  let speed=mix(1.25+1.7*r.z,12.+6.*r.z,rain);
  let fall=vec3f(.83,-speed,.24);
  let span=vec3f(32.,17.,32.);
  let p=(fract(r+(fall*frame.ground.z-frame.eye.xyz)/span)-.5)*span;
  var clip=project(frame.view*vec4f(p,1.));
  if (clip.w<1. || abs(clip.x)>clip.w*1.1 || abs(clip.y)>clip.w*1.1) { return skip; }
  let fade=smoothstep(1.,2.8,clip.w)*(1.-smoothstep(9.,16.,length(p)));
  if (fade<=0.) { return skip; }
  var col=vec3f(.80,.89,1.)*mix(1.15,.095,frame.ambient.w);
  var bits=lightsAt(p);
  while (bits!=0u) {
    let l=frame.lights[firstTrailingBit(bits)];
    bits&=bits-1u;
    let d=l.position.xyz-p;
    if(l.direction.w>0.) { col+=l.color.rgb*headlight(l,d)*1.8; }
    else { col+=l.color.rgb*(.25/(dot(d,d)+5.)); }
  }
  let v=frame.view*vec4f(fall-vec3f(frame.streak.x,0.,frame.streak.y),0.);
  let motion=v.xy-clip.xy*v.w/clip.w;
  let shift=motion/max(.001,length(motion));
  let scale=frame.weather.w/800.;
  let lengthPx=clamp(scale*length(motion)*1.8/clip.w,1.,12.);
  let width=clamp(scale*mix(7.5,4.3,rain)/clip.w,.61,2.45);
  let offset=shift*st.y*mix(width,lengthPx,rain)+vec2f(-shift.y,shift.x)*st.x*width;
  clip+=vec4f(offset*pixel*clip.w,0.,0.);
  return Speck(clip,st,vec4f(min(col,vec3f(1.6))*fade*mix(.24+.54*r.y,.052+.23*r.y,rain),0.));
}
@fragment fn sparkle(v:Speck) -> @location(0) vec4f {
  let d=dot(v.st,v.st);
  var glow=1.-smoothstep(.03,1.,d);
  if (v.tint.a>.5) {
    let halo=exp2(-11.*sqrt(d))*.42+exp2(-5.*d)*(.024+.053*frame.ground.w);
    glow=halo+1.16*exp2(-198.*d);
  }
  return vec4f(v.tint.rgb*glow,1.);
}
`;
