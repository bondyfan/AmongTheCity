import { TYPES,VARIANTS } from './calendar.js';
import { COARSE, FINE, NEAR, RUT } from './atlas.js';
import { TRACK_WORDS } from './tracks.js';

export const cropShader=/* wgsl */ `
struct CropSeason {
  habit:vec4f, // height in metres, flowering, dry-down, stubble
  leaf:vec4f, // pigment and maturity
  bud:vec4f, // pigment and wild poppy fraction
  canopy:vec4f, // pigment and cover
}
struct CropMaps {
  reach:vec4f,
  timing:array<CropSeason,${TYPES*VARIANTS}>,
  plots:array<u32>,
}
@group(0) @binding(4) var<storage,read> crops:CropMaps;
fn plotKey(cell:vec2i)->u32 {
  return u32(cell.x+16384+(cell.y+16384)*32768);
}
fn coarsePlot(site:vec2f)->u32 {
  let cell=vec2i(floor(site/240.));
  let slot=(cell.x&31)+32*(cell.y&31);
  let at=u32(slot)*${COARSE*COARSE/2+1}u;
  if(crops.plots[at]!=plotKey(cell)){return 0u;}
  let uv=vec2i(floor((site-vec2f(cell)*240.)*${COARSE/240}));
  let k=u32(uv.x+${COARSE}*uv.y);
  return (crops.plots[at+1u+k/2u]>>((k&1u)*16u))&65535u;
}
fn cropAt(site:vec2f,d:f32)->u32 {
  if(d>=crops.reach.x){return 0u;}
  if(d<80. && crops.reach.w>0.){
    let cell=vec2i(floor(site/60.));
    let slot=(cell.x&3)+4*(cell.y&3);
    let at=${NEAR}u+u32(slot)*${FINE*FINE+1}u;
    if(crops.plots[at]==plotKey(cell)){
      let uv=vec2i(floor(site*2.))-cell*${FINE};
      return crops.plots[at+1u+u32(uv.x+${FINE}*uv.y)];
    }
  }
  return coarsePlot(site);
}
fn cropTrack(site:vec2f)->f32 {
  let index=vec2i(floor(site*5.));
  let cell=vec2i(floor(vec2f(index)/60.));
  let at=${RUT}u+u32((cell.x&15)+16*(cell.y&15))*${TRACK_WORDS}u;
  if(crops.plots[at]!=plotKey(cell)){return 0.;}
  let local=index-60*cell;
  let k=u32(local.x+60*local.y);
  return f32((crops.plots[at+1u+k/4u]>>((k&3u)*8u))&255u)/255.;
}
fn cropHue(data:u32,base:vec3f)->vec3f {
  if(data==0u){return base;}
  let top=crops.timing[data&255u].canopy;
  return mix(vec3f(.143,.079,.039),top.rgb,top.a);
}
fn cropBed(base:vec3f,p:vec3f,d:f32)->vec3f {
  if(d>=crops.reach.x || frame.weather.x>.72){return base;}
  let site=frame.eye.xz+p.xz;
  let fade=(1.-smoothstep(.72*crops.reach.x,crops.reach.x,d))*(1.-smoothstep(.01,.72,frame.weather.x));
  if(d>=80. || crops.reach.w==0.){
    // Interpolate canopy colours across parcel edges, never numeric crop IDs.
    let cellSize=${240/COARSE}.;
    let uv=site/cellSize-.5;
    let a=(floor(uv)+.5)*cellSize;
    let c=coarsePlot(a);
    let e=coarsePlot(a+vec2f(cellSize,0.));
    let f=coarsePlot(a+vec2f(0.,cellSize));
    let g=coarsePlot(a+cellSize);
    if((c|e|f|g)==0u){return base;}
    let w=fract(uv);
    let colour=mix(mix(cropHue(c,base),cropHue(e,base),w.x),mix(cropHue(f,base),cropHue(g,base),w.x),w.y);
    let angle=f32(c>>8u)*.0122718463;
    let across=dot(site,vec2f(-sin(angle),cos(angle)));
    let broad=noise(site*.038);
    let detail=noise(site*.39);
    let streak=cos(across*1.14+.52*broad);
    let variation=.69+.33*broad+.27*detail+.058*streak;
    return mix(base,colour*variation,fade);
  }
  let data=cropAt(site,d);
  if(data==0u){return base;}
  let id=data&255u;
  let s=crops.timing[id];
  let angle=f32((data>>8u)&255u)*.0122718463;
  let across=dot(site,vec2f(-sin(angle),cos(angle)));
  let maize=(id>>3u)==6u || (id>>3u)==7u;
  let broad=noise(site*.038);
  let strip=cos(across*1.14);
  let fine=1.-smoothstep(25.,105.,d);
  var grain=1.;
  var track=0.;
  var rows=0.;
  if(fine>0.){
    track=cropTrack(site)*fine;
    grain+=fine*(.44*(noise(site*5.8)-.5)+.28*(noise(site*1.47)-.5));
    rows=cos(across*select(20.944,8.37758,maize))*fine;
  }
  let earth=vec3f(.143,.079,.039)*(.78+.36*broad+.19*rows+.055*strip)*grain
    *(1.+.62*(noise(site*31.)-.5)*(1.-smoothstep(4.,15.,d)));
  let near=crops.reach.z*(1.-smoothstep(.4,2.,s.habit.x-1.));
  let tall=smoothstep(.04,.44,s.habit.x);
  let low=mix(1.,smoothstep(.33*near,max(1.,near),d),tall);
  let cover=s.canopy.a*(.42+.58*low)*(.92+.08*rows);
  let top=s.canopy.rgb*(.82+.31*broad+.064*strip+.07*rows)*grain;
  let occlusion=1.-.59*tall*(1.-low)*(1.-.8*track);
  let colour=mix(earth,top,cover*(1.-.84*track))*(1.-.33*track)*occlusion;
  return mix(base,colour,fade);
}

struct CropIn {
  @location(0) local:vec4f,
  @location(1) normal:vec4f,
  @location(2) uv:vec2f,
  @location(3) root:vec4f,
  @location(4) angle:vec4f,
}
struct CropOut {
  @builtin(position) clip:vec4f,
  @location(0) p:vec3f,
  @location(2) @interpolate(perspective,centroid) colour:vec3f,
  @location(3) detail:vec4f,
}
@vertex fn cropVertex(v:CropIn)->CropOut {
  var out:CropOut;
  let id=u32(v.angle.z);
  let s=crops.timing[id];
  let role=v.local.w;
  let root=v.root.xyz-frame.eye.xyz;
  let d=length(root);
  let tier=v.angle.w;
  let high=crops.reach.y;
  let end=crops.reach.z;
  let near=1.-smoothstep(high*.81,high,d);
  let far=1.-smoothstep(end*.61,end,d);
  let middle=smoothstep(high*.67,high*.89,d)*far;
  let fade=select(select(near,middle,tier>0.),far,s.habit.w>0.);
  let wild=role==6. || role==8. || role==9.;
  let bud=role==3. || role==4. || role==2. || role==5. || role==10.;
  let blossom=select(s.habit.y,s.bud.w,wild);
  let age=s.leaf.w;
  var scale=1.;
  if(bud || wild) {scale=blossom;}
  if(role==7.) {scale=(1.-blossom)*smoothstep(.9,1.,age);}
  if(s.habit.w>0. && role!=0.) {scale=0.;}
  if(fade<.005 || scale<=fract(v.root.w*43.) || s.habit.x<=0.){
    out.clip=vec4f(0.,0.,-1.,1.);
    return out;
  }
  let track=cropTrack(v.root.xz);
  let h=v.root.w*s.habit.x;
  let tip=v.local.y;
  let spin=mat2x2f(v.angle.xy,vec2f(-v.angle.y,v.angle.x));
  let width=mix(.28,1.,smoothstep(.01,.74,age))*(.5+.5*v.root.w);
  var pos=spin*v.local.xz*width;
  let t=frame.ground.z;
  let w=frame.wind.zw;
  let gust=sin(dot(v.root.xz,vec2f(.54,.19))-t*1.7)
    +.42*sin(dot(v.root.xz,vec2f(.33,-.77))-t*2.6);
  let sway=(.045+.043*gust)*frame.wind.y*h;
  let bend=tip*tip*(.58+.42*age);
  pos+=bend*(w*sway+vec2f(.013*gust,0.)+track*h*vec2f(.41,.44));
  let stem=tip*h*(1.-.9*track);
  // Shrink geometry into the understorey. Fully opaque triangles keep
  // early depth rejection for the many occluded layers inside a field.
  let height=stem*fade;
  out.p=root+vec3f(pos.x,height,pos.y);
  out.clip=project(frame.view*vec4f(out.p,1.));
  let nxz=spin*v.normal.xz;
  let n=normalize(vec3f(nxz.x,v.normal.y,nxz.y));
  var pigment=s.leaf.rgb;
  if(role==0.){pigment=mix(pigment,vec3f(.54,.319,.086),s.habit.w);}
  if(bud){pigment=s.bud.rgb;}
  if(role==4. || role==9.){pigment=vec3f(.059,.021,.005);}
  if(role==5.){pigment=vec3f(.37,.198,.053);}
  if(role==6.){pigment=vec3f(.68,.006,.003);}
  if(role==7.){pigment=mix(vec3f(.12,.2,.08),vec3f(.42,.255,.112),s.habit.z);}
  if(role==8.){pigment=vec3f(.106,.185,.036);}
  let vigour=smoothstep(.8,1.11,v.root.w);
  let exposed=smoothstep(.22,1.,tip)*(.61+.39*vigour);
  let juvenile=1.-smoothstep(.42,.82,age);
  let light=(.16+.75*exposed+.29*juvenile)*(.79+.26*vigour);
  let hue=mix(vec3f(.79,.92,1.06),vec3f(1.11,1.,.79),vigour);
  out.colour=pigment*hue*(light*v.normal.w)*(1.-.29*track);
  // Interpolate the irradiance on each blade. Only foreground surfaces
  // need the shadow receiver and vein detail at pixel resolution.
  let sun=abs(dot(n,frame.sun.xyz));
  var lightTerm:vec3f;
  if(tier>0.){
    let sky=mix(frame.bounce.rgb,frame.ambient.rgb,.68);
    lightTerm=sky*.69+frame.sunlight.rgb*(.14+.38*sun)*(.59+.41*exposed);
  }else{
    let ambient=mix(frame.bounce.rgb,frame.ambient.rgb,.55+.23*abs(n.y))*mix(.61,.78,frame.ambient.w);
    let rim=pow(saturate(-dot(frame.sun.xyz,normalize(-out.p))),5.);
    lightTerm=ambient+frame.sunlight.rgb*(.083+.39*sun+rim*.24)*(.42+.58*exposed);
  }
  out.colour=throughAir(out.colour*lightTerm*(1.-.18*frame.weather.y),d,1.);
  out.detail=vec4f(v.uv,role,select(exposed,-1.,tier>0.));
  return out;
}
@fragment fn cropFragment(v:CropOut)->@location(0) vec4f {
  if(v.detail.w<0.){
    var brightness=1.;
    if(v.detail.z==10.){
      brightness=.98+.32*cos(v.detail.y*37.-abs(v.detail.x)*4.);
    }
    return vec4f(v.colour*brightness,1.);
  }
  var shadow=1.;
  if(frame.sun.w>0.){
    let h=(frame.shadow*vec4f(v.p+vec3f(0.,.062,0.),1.)).xyz;
    if(all(abs(h)<vec3f(1.))){
      shadow=textureSampleCompareLevel(depth,pcf,h.xy*vec2f(.5,-.5)+.5,h.z*.5+.49986);
    }
  }
  let role=v.detail.z;
  var grain=1.;
  if(role==1.){
    let across=abs(v.detail.x);
    let veins=noise(vec2f(across*31.,v.detail.y*3.1));
    grain=.89+.47*(1.-smoothstep(.009,.058,across))+.27*veins-.18*across;
  } else if(role==4.){
    let r=length(v.detail.xy);
    grain=.56+1.6*smoothstep(.42,.93,r)+.71*noise(v.detail.xy*49.);
  } else if(role==2.){
    grain=.64+.51*smoothstep(.03,.81,v.detail.y)+.11*cos(v.detail.x*18.);
  } else if(role==3. || role==6.){
    grain=.18+.68*smoothstep(.16,.84,v.detail.y)+.08*cos(v.detail.x*9.);
  }
  return vec4f(v.colour*grain*(.47+.53*shadow),1.);
}
`;
