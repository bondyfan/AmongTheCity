import { houseGlass } from './house-glass.js';

// Use the city's live, damage-aware footprint atlas for nearby reflections.
// A miss keeps the sky or ground. There is no stand-in city beyond town.
export const reflections = /* wgsl */ `
fn cityReflection(p:vec3f, ray:vec3f, sky:vec3f, reach:f32) -> vec3f {
  let soil=mix(vec3f(.084,.082,.077),vec3f(.51,.56,.63),frame.weather.x);
  let ground=soil*(frame.ambient.rgb*.36+frame.sunlight.rgb*.24);
  let reflected=mix(ground,sky,smoothstep(-.19,.06,ray.y));
  if (dot(p,p)>reach*reach || ray.y<-.42 || (frame.town.w==0. && frame.canopy.w==0.)) { return reflected; }
  let town=frame.eye.xyz-frame.town.xyz;
  for(var i=1.; i<=10.; i+=1.) {
    let q=p+ray*(1.22+i*(1.05+i*.38));
    let local=q+town;
    let at=local.xz*frame.town.w;
    if (frame.town.w>0. && max(abs(at.x),abs(at.y))<.489) {
      let section=textureSampleLevel(field,repeatSampler,at+.5,0.).gb*127.5-32.;
      if (section.x>section.y+1.6 && local.y<section.x && local.y>section.y-.35) {
        return mix(reflected,sky*vec3f(.34,.31,.29),.87);
      }
    }
    let tree=(q.xz-frame.canopy.xy)*frame.canopy.z;
    if (frame.canopy.w>0. && max(abs(tree.x),abs(tree.y))<.48) {
      let heights=textureSampleLevel(canopyMaps,repeatSampler,tree+.5,1,0.).rgb;
      if (heights.z>.04) {
        let h=(q.y-frame.season.x)*heights.z-heights.x;
        if (h>heights.y*.28 && h<heights.y) {
          // A canopy-field hit has no species tag. Keep some evergreen
          // cover in this fallback for rays outside the reflected views.
          let leaf=vec3f(.09,.17,.07);
          let foliage=mix(mix(leaf,deciduous(leaf,.51),.61),vec3f(.33,.37,.38),frame.weather.x);
          return mix(reflected,sky*foliage,min(.95,heights.z*1.6));
        }
      }
    }
  }
  return reflected;
}

// Reserve negative half floats below -2 for close vehicle reflections. An
// octahedral view direction plus a coating bit fits into one finite half.
// Wet streets and rivers retain their original [-1.85,0] masks.
fn vehicleMask(ray:vec3f,glaze:bool) -> f32 {
  let r=frame.view*vec4f(ray,0.);
  let v=vec3f(r.x,r.y*frame.weather.w/frame.weather.z,r.w*sqrt(frame.eye.w));
  let oct=v/(abs(v.x)+abs(v.y)+abs(v.z));
  let folded=(1.-abs(oct.yx))*select(vec2f(-1.),vec2f(1.),oct.xy>=vec2f(0.));
  let st=select(folded,oct.xy,v.z>=0.)*.5+.5;
  let coord=vec2u(round(st*vec2f(95.,63.)));
  let code=coord.x+96u*coord.y+select(0u,6144u,glaze);
  return -unpack2x16float(0x4000u+code).x;
}

${houseGlass}
fn glazing(p:vec3f, n:vec3f, uv:vec2f, fw:vec2f, rank:f32, home:f32, outside:bool,
    sky:vec3f, ray:vec3f, tint:vec3f, glow:vec3f, dressed:bool) -> vec4f {
  let phase=rank%16.;
  let plain=phase>4.;
  let edge=min(min(uv.x,1.-uv.x)*.9,min(uv.y,1.-uv.y)*1.6);
  let w=clamp(.5*fw,vec2f(.002),vec2f(.085));
  let bars=1.-smoothstep(vec2f(.024,.017)-w,vec2f(.024,.017)+w,abs(uv-vec2f(.5,.68)));
  let frameK=max(select(max(bars.x,bars.y),0.,plain),1.-smoothstep(.027,.043,edge));
  let pane=u32(uv.x>.5)+2u*u32(uv.y>.68);
  // The visitor supplies actual trim and fabric. UV X runs right to left
  // from inside, for either winding. Keep the impact bits on the piece axes.
  if (home< -1.5) {
    if ((home== -3. || home== -5.) && uv.x<.5 && (plain || uv.y<.68)) { return vec4f(0.); }
    let bit=select(pane,pane^1u,home< -3.5);
    if (!plain && (u32(rank/16.) & (1u<<bit))!=0u) { return vec4f(0.); }
    if (!outside) { return vec4f(tint,.09); }
    let fresnel=pow(1.-clamp(dot(normalize(-p),n),.0,1.),4.);
    let reflection=reflectedWindow(p,n,vec2f(0.),ray,sky,45.);
    return vec4f(reflection*(.29+.48*fresnel)+tint*.14,.28+.44*fresnel);
  }
  if (!plain && (u32(rank/16.) & (1u<<pane))!=0u && frameK<.5) { return vec4f(0.); }
  if (!outside && !plain) { return mix(vec4f(tint,.12),vec4f(.036,.039,.043,1.),frameK); }
  let lamp=step(phase%8.,frame.ambient.w)*step(.004,glow.r+glow.g+glow.b);
  let far=smoothstep(9.,55.,length(p));
  let shade=1.-smoothstep(.02,.16,edge);
  let blind=select(0.,smoothstep(.47,.52,uv.y+.31*hash(vec2f(home,12.))),home>.5);
  let city=reflectedWindow(p,n,vec2f(0.),ray,sky,45.);
  if (home>256.) {
    let eye=normalize(-p);
    let angle=clamp(dot(eye,n),.06,1.);
    let behind=uv-vec2f(dot(eye,vec3f(-n.z,0.,n.x)),eye.y)*.063*(1.-far)/max(angle,.28);
    let reflected=city*(.06+.39*pow(1.-angle,4.)+.06*frame.weather.y);
    let light=glow*step(phase,frame.daylight.x)*frame.daylight.y;
    let paneColor=housePane(uv,behind,fw,home-257.,tint,reflected,light);
    return vec4f(paneColor.rgb,mix(.44,.98,max(max(lamp,far),paneColor.a)));
  }
  var c=mix(tint,vec3f(.17,.145,.12)*(.86+.14*cos(uv.y*138.)),blind);
  c=(c*.68+city*.26)*(1.-shade*.31);
  if (dressed && outside && far<1.) {
    let eye=normalize(-p);
    let facing=clamp(dot(eye,n),.06,1.);
    let fresnel=pow(1.-facing,4.);
    let tangent=vec3f(-n.z,0.,n.x);
    let behind=uv-vec2f(dot(eye,tangent),eye.y)*.068/max(.26,facing);
    let seed=hash(vec2f(home,phase));
    let pleat=cos(behind.x*86.+2.*sin(4.1*behind.y))*(1.-smoothstep(.018,.069,fw.x));
    let folds=smoothstep(.04,.085,abs(behind.x-.5)-(.11+.13*seed)*(1.-behind.y));
    let curtain=vec3f(.38,.37,.33)*(.78+.18*pleat)*(.31+.69*smoothstep(.0,.27,1.-behind.y));
    var inner=mix(c*.58,curtain,folds*.69*(1.-frame.ambient.w));
    if (plain || home<.5) { inner=tint*.42; }
    let seal=1.-smoothstep(.021,.071,edge);
    let reflected=city*(.32+.51*fresnel+.11*frame.weather.y);
    c=mix(c,(inner*(1.-fresnel)+reflected)*(1.-.49*seal-.16*shade),1.-far);
  }
  c+=glow*lamp*(.19+.23*uv.y);
  let opacity=mix(.56,.94,max(lamp,max(far,blind)));
  return mix(vec4f(c,opacity),vec4f(vec3f(.023,.026,.031)*(.22+.78*(1.-frame.ambient.w)),1.),frameK);
}
`;
