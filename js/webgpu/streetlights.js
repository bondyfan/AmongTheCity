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

// The reflected ray defines a plane through the eye and the light. On
// wet stone a rough normal spreads it far more along the road than across.
fn streak(ray:vec3f,u:vec3f) -> f32 {
  let crossTrack=ray.x*u.z-ray.z*u.x;
  let error=ray.y-u.y;
  let width=.16+.84*max(.0,1.-u.y*u.y);
  let profile=exp2(-748.*crossTrack*crossTrack/width-6.2*error*error);
  return profile*smoothstep(-.06,.08,dot(ray.xz,u.xz));
}

struct Pool { diffuse:vec3f, specular:vec3f }
fn localLight(p:vec3f,n:vec3f,ray:vec3f,film:f32,coat:f32) -> Pool {
  var light=vec3f(0.);
  var shine=vec3f(0.);
  var bits=lightsAt(p);
  // Daylight strobes affect only a few cells. Skip the wet-surface noise
  // as well as the entire light loop elsewhere.
  if (bits==0u && frame.district.z<=0.) { return Pool(light,shine); }
  let up=smoothstep(.55,.93,n.y);
  let paving=up>.5 && coat==0. && dot(ray,ray)>.5;
  let wet=sqrt(film)*up;
  let w=frame.ground.xy+p.xz;
  var grain=1.;
  if (wet>.0) {
    let fleck=noise(w*vec2f(23.,17.));
    grain=.18+1.67*fleck*fleck;
  }
  while (bits!=0u) {
    let i=firstTrailingBit(bits);
    bits&=bits-1u;
    let l=frame.lights[i];
    if (l.direction.w==0. && l.color.w<2.5) { continue; }
    let dir=l.position.xyz-p;
    let d2=dot(dir,dir);
    if (d2>=l.position.w) { continue; }
    let u=dir*inverseSqrt(max(d2,.001));
    let incidence=max(0.,dot(n,u));
    if (l.direction.w>0.) {
      let beam=headlight(l,dir);
      let spill=exp2(-.0058*d2)*max(.0,dot(-u,l.direction.xyz));
      if (beam+spill<.001) { continue; }
      var path=streetPath(p,dir);
      if (paving) { path*=carShadow(p,dir); }
      let energy=l.color.rgb*path;
      light+=energy*(beam*(.04+max(incidence,n.y*.49))*1.78+spill*incidence*.14*(1.-.74*up));
      if (wet>0. && dir.y>0.) {
        let offset=select(0.,.62,l.direction.w>6.);
        let arm=vec3f(-l.direction.z,0.,l.direction.x)*offset;
        let pair=streak(ray,normalize(dir+arm))+streak(ray,normalize(dir-arm));
        shine+=energy*wet*grain*pair*(sqrt(beam)*.72+.24*spill);
      }
    } else if (l.direction.w<0.) {
      let back=-dot(dir,l.direction.xyz);
      let side=dot(dir.xz,vec2f(-l.direction.z,l.direction.x));
      let spread=smoothstep(-.16,.33,back)*exp2(-1.48*side*side-.61*back*back);
      let direct=spread*(.19+.81*incidence)/(d2+.59);
      light+=l.color.rgb*direct*1.52;
      let ground=up*smoothstep(.06,.45,dir.y);
      let trail=streak(ray,u)*smoothstep(-.25,.25,back)*(1.-smoothstep(4.,13.,d2));
      shine+=l.color.rgb*ground*(.020*spread+wet*grain*(.11*spread+1.18*trail));
    } else if (l.color.w==4.) {
      // The emitter is on the exposed side of the damaged facade. Stop at
      // its plane even before the streaming street occlusion field refreshes.
      let outside=l.direction.y-dot(dir.xz,l.direction.xz);
      if (outside<-.12) { continue; }
      var path=streetPath(p,dir)*smoothstep(-.12,.24,outside);
      if (paving) { path*=carShadow(p,dir); }
      let reach=1.-d2/l.position.w;
      let energy=l.color.rgb*(path*reach*reach/(d2+7.));
      // Wrap a broad front of burning rubble around cloth and faces. A
      // separate lobe slides across clearcoat as the vehicle turns.
      let wrap=max(0.,dot(n,u)*.77+.23);
      light+=energy*(.045+.955*wrap);
      if (coat>0.) {
        let a=clamp(dot(ray,u),0.,1.);
        shine+=energy*coat*incidence*(.13*pow(a,9.)+.52*pow(a,42.));
      }
      if (wet>0. && dir.y>0.) { shine+=energy*wet*grain*streak(ray,u)*.49; }
    } else {
      // The banks throw a wide horizontal fan. The top cover and the
      // plinth cut the steep rays, particularly on the patrol's own roof.
      let elevation=abs(dot(u,l.direction.xyz));
      let fan=1.-.91*smoothstep(.35,.98,elevation);
      var path=streetPath(p,dir);
      if (paving) { path*=carShadow(p,dir); }
      let fade=1.-d2/l.position.w;
      let pulse=l.color.rgb*(path*fan*fade*fade/(d2+1.85));
      let wrap=max(0.,.09+.91*dot(n,u));
      light+=pulse*wrap*(1.-.32*wet);
      if (coat>0. && incidence>0.) {
        let a=clamp(dot(ray,u),0.,1.);
        shine+=pulse*coat*incidence*(.18*pow(a,9.)+1.2*pow(a,96.));
      }
      if (wet>0. && dir.y>0.) {
        shine+=pulse*wet*grain*streak(ray,u)*1.48;
      }
    }
  }

  if (frame.district.z<=0.) { return Pool(light,shine); }
  let range=streetRange(p);
  let q=vec3f(p.x-frame.district.x,p.y+frame.eye.y,p.z-frame.district.y);
  for(var j=range.x;j<range.y;j++) {
    let l=streetCells.lamps[streetCells.indices[j]];
    let dir=l.head.xyz-q;
    let d2=dot(dir,dir);
    if (d2>=l.head.w) { continue; }
    let u=dir*inverseSqrt(max(d2,.001));
    let incidence=max(0.,dot(n,u));
    let gas=l.energy.w;
    let falloff=1.-d2/l.head.w;
    var path=streetPath(p,dir);
    if (paving) { path*=carShadow(p,dir); }
    let energy=l.energy.rgb*(frame.district.z*falloff*falloff*path/(d2+3.));
    let beam=smoothstep(-.32,.50,u.y);
    let response=.037+incidence*mix(.17+.70*beam,.84+.26*beam,gas)+up*.13*beam;
    light+=energy*response*(1.-.39*wet);
    if (paving && u.y>0. && wet+gas>0.) {
      let trail=streak(ray,u);
      let grit=mix(grain,.35+1.15*noise(w*4.),gas);
      shine+=energy*grit*trail*(wet*1.67+gas*.48);
    }
    if (coat>0.) {
      let a=clamp(dot(ray,u),0.,1.);
      shine+=energy*coat*(.13*pow(a,18.)+1.46*pow(a,226.));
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
    if (l.direction.w>=0.) { return skip; }
    let p=l.position.xyz;
    var clip=project(frame.view*vec4f(p-normalize(p)*.18,1.));
    let view=smoothstep(.06,.68,dot(-normalize(p),l.direction.xyz));
    let radius=clamp(frame.weather.w*.32/max(1.,clip.w),7.,90.);
    clip+=vec4f(st*pixel*radius*clip.w,0.,0.);
    return Speck(clip,st,vec4f(l.color.rgb*.27*view,1.));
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
  if (frame.bounds.x>0. && all(abs((frame.carLocal*vec4f(p,1.)).xyz)<frame.bounds.xyz)) { return skip; }
  let fade=smoothstep(1.,2.8,clip.w)*(1.-smoothstep(9.,16.,length(p)));
  if (fade<=0.) { return skip; }
  var col=vec3f(.80,.89,1.)*mix(1.15,.095,frame.ambient.w);
  var bits=lightsAt(p);
  while (bits!=0u) {
    let l=frame.lights[firstTrailingBit(bits)];
    bits&=bits-1u;
    let d=l.position.xyz-p;
    if (l.color.w==3.) {
      let reach=max(0.,1.-dot(d,d)/l.position.w);
      col+=l.color.rgb*(.33*reach*reach/(dot(d,d)+2.));
    } else if (l.color.w==4.) {
      let reach=max(0.,1.-dot(d,d)/l.position.w);
      let path=smoothstep(-.12,.24,l.direction.y-dot(d.xz,l.direction.xz));
      col+=l.color.rgb*(.18*path*reach*reach/(dot(d,d)+7.));
    } else if(l.direction.w>0.) { col+=l.color.rgb*headlight(l,d)*1.8; }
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
