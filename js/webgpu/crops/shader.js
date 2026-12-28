import { TYPES,VARIANTS,plantType,spacing } from './calendar.js';
import { COARSE, FINE, NEAR, RUT } from './atlas.js';
import { TRACK_WORDS } from './tracks.js';
import { GRID } from './survey.js';
import { wildCentres } from './plants.js';
import { cropContact } from './contact.js';

const rows=Array.from({length:TYPES},(_,kind)=>spacing[plantType(kind)][2]);

export const cropShader=/* wgsl */ `
${cropContact}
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
  if(d<max(80.,crops.reach.w) && crops.reach.w>0.){
    let cell=vec2i(floor(site/60.));
    let coord=(cell+32766)%${GRID};
    let slot=coord.x+${GRID}*coord.y;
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
// Keep the row phase fixed across the detailed and coarse parcel maps.
// Filter the furrows by the projected size of a pixel along the row normal.
const rowWidths=array<f32,${TYPES}>(${rows.join(',')});
fn cropBed(base:vec3f,p:vec3f,d:f32)->vec3f {
  if(d>=crops.reach.x || frame.weather.x>.72){return base;}
  let site=frame.eye.xz+p.xz;
  let fade=(1.-smoothstep(.72*crops.reach.x,crops.reach.x,d))*(1.-smoothstep(.01,.72,frame.weather.x));
  let boundary=max(80.,crops.reach.w);
  let coarse=select(1.,smoothstep(.8*boundary,boundary,d),crops.reach.w>0.);
  var data=0u;
  var colour=base;
  if(coarse<1.){
    data=cropAt(site,d);
    if(data==0u && coarse==0.){return base;}
    colour=cropHue(data,base);
  }
  if(coarse>0.){
    // Interpolate canopy colours across parcel edges, never numeric crop IDs.
    let cellSize=${240/COARSE}.;
    let uv=site/cellSize-.5;
    let a=(floor(uv)+.5)*cellSize;
    let c=coarsePlot(a);
    let e=coarsePlot(a+vec2f(cellSize,0.));
    let f=coarsePlot(a+vec2f(0.,cellSize));
    let g=coarsePlot(a+cellSize);
    if((c|e|f|g|data)==0u){return base;}
    let w=fract(uv);
    let distant=mix(mix(cropHue(c,base),cropHue(e,base),w.x),mix(cropHue(f,base),cropHue(g,base),w.x),w.y);
    let other=select(select(c,e,w.x>.5),select(f,g,w.x>.5),w.y>.5);
    if(coarse<1. && (data&65535u)!=other){
      let aColour=cropPattern(colour,data,site,p,d);
      let bColour=cropPattern(distant,other,site,p,d);
      return mix(base,mix(aColour,bColour,coarse),fade);
    }
    colour=mix(colour,distant,coarse);
    data=other;
  }
  return mix(base,cropPattern(colour,data,site,p,d),fade);
}
fn cropPattern(hue:vec3f,data:u32,site:vec2f,p:vec3f,d:f32)->vec3f {
  if(data==0u){return hue;}
  var colour=hue;
  let id=data&255u;
  let kind=id>>3u;
  let s=crops.timing[id];
  let angle=f32((data>>8u)&255u)*.0122718463;
  let axis=vec2f(cos(angle),sin(angle));
  let normal=vec2f(-axis.y,axis.x);
  let across=dot(site,normal);
  let row=rowWidths[kind];
  let wide=row>.7;
  let pitch=2.*d/(frame.weather.z*sqrt(frame.eye.w));
  let footprint=pitch*(1.+abs(dot(p.xz,normal))/max(.4,abs(p.y)));
  let resolved=1.-smoothstep(.23,.66,footprint/row);
  let rows=cos(across*6.2831853/row)*resolved;
  let broad=noise(site*.038);
  let strip=cos(across*1.14);
  let detail=noise(site*.39);
  var tone=.73+.31*broad+.23*detail+.053*strip+select(.09,.24,wide)*rows;
  if(d<240.){
    let fine=(1.-smoothstep(.12,.45,pitch))*(1.-smoothstep(165.,240.,d));
    let along=dot(site,axis);
    let tufts=noise(vec2f(along*2.35,across/row));
    tone+=fine*(.66*(tufts-.5)+.46*(noise(site*5.8)-.5));
    // Flecks of blossom in the same rows as the geometry, down to the
    // resolution of a pixel. Unresolved flowers contribute only their mean.
    let bloom=s.habit.y*s.canopy.w*fine*resolved;
    if(bloom>0. && (kind==10u || kind==8u || kind==9u)){
      let petal=smoothstep(.57,.84,tufts)*smoothstep(.25,1.,rows);
      let tint=select(.32,.43,kind==10u);
      colour+=s.bud.rgb*bloom*(petal-.07)*tint;
    }
  }
  var track=0.;
  if(crops.reach.w>0. && d<102.){track=cropTrack(site)*(1.-smoothstep(74.,102.,d));}
  // The gaps between distant ears see more of the canopy than of the
  // soil. Match the row shading before the first plants start thinning.
  let cereal=kind<=3u || kind==6u || kind==7u || kind==16u;
  let end=max(1.,crops.reach.z);
  let reach=max(1.,crops.reach.w);
  let roots=select(1.-smoothstep(.19*reach,.77*reach,d),
    1.-smoothstep(.2*end,1.18*end,d),cereal);
  let cover=s.canopy.a*smoothstep(.05,.46,s.habit.x);
  // From above, the tops fill more of the gaps between rows. Reduce
  // the extra ground shadow where it would draw a dark disc below us.
  let overhead=smoothstep(.22,.85,abs(p.y)/max(1.,d));
  let shade=cover*roots*select(1.,1.-.33*overhead,cereal);
  if(cereal){
    colour*=1.-cover*(1.-roots)*select(.27,.42,kind<=3u);
  }
  var earth=vec3f(.143,.079,.039);
  if(d<15.){earth*=1.+.62*(noise(site*31.)-.5)*(1.-smoothstep(4.,15.,d));}
  let under=mix(colour,earth,max(track*.9,shade*.34))*(1.-.52*shade)*(1.-.41*track);
  return max(vec3f(0.),under*tone);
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
  let tier=floor(v.angle.w);
  let cutoff=fract(v.angle.w);
  let high=max(.01,crops.reach.y);
  let end=crops.reach.z;
  let near=1.-smoothstep(high*.75*cutoff,high*cutoff,d);
  let far=tier>1.;
  let limit=crops.reach.w*cutoff*(1.-fract(v.angle.z));
  // Recover the same middle-tier handoff for both meshes on this root.
  let swap=end*select(cutoff,.68+.32*sqrt(max(0.,(cutoff-.44)/.56)),far);
  let cluster=smoothstep(.71*swap,.96*swap,d)*(1.-smoothstep(limit*.67,limit,d));
  let handoff=1.-smoothstep(.74*swap,swap,d);
  let middle=select(smoothstep(high*.55,high*.82,d),1.,s.habit.w>0.)*handoff;
  let fade=select(select(near,middle,tier>0.),cluster,far);
  let wild=role==6. || role==8. || role==9.;
  let bud=role==3. || role==4. || role==2. || role==5. || role==10. || role==11.;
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
  var local=v.local.xyz;
  if(wild && !far && role!=8.){
    // Shrink each cup in place. Its two stems end at different heights.
    let centre=select(vec3f(${wildCentres[0]}),vec3f(${wildCentres[1]}),local.y<.91);
    local=mix(centre,local,fade);
  }
  let tip=local.y;
  let spin=mat2x2f(v.angle.xy,vec2f(-v.angle.y,v.angle.x));
  let spread=select(fade,1.,wild);
  let width=mix(.28,1.,smoothstep(.01,.74,age))*(.5+.5*v.root.w)*spread;
  var pos=spin*local.xz*width;
  let t=frame.ground.z;
  let w=frame.wind.zw;
  let gust=sin(dot(v.root.xz,vec2f(.54,.19))-t*1.7)
    +.42*sin(dot(v.root.xz,vec2f(.33,-.77))-t*2.6);
  let sway=(.045+.043*gust)*frame.wind.y*h;
  let bend=tip*tip*(.58+.42*age);
  pos+=bend*(w*sway+vec2f(.013*gust,0.)+track*h*vec2f(.41,.44));
  // Let individual silhouettes narrow without lowering the entire skyline.
  // Contract the flower around its centre so it never becomes a bright line.
  let pivot=select(.9,.945,(id>>3u)==10u);
  let drop=select(0.,(tip-pivot)*(1.-spread),bud);
  let height=(tip-drop)*h*(1.-.9*track)*(.97+.03*spread);
  out.p=brushCar(root,vec3f(pos.x,height,pos.y),h);
  out.clip=project(frame.view*vec4f(out.p,1.));
  if(far && role==6.){
    // Preserve a small red fleck as the cup goes subpixel, with a bound
    // in world space so the dispersed outer fade still reaches zero.
    let pixels=.5*sqrt(frame.eye.w)*frame.weather.z/max(.01,out.clip.w);
    let radius=clamp(1.65,.069*pixels,.155*pixels)*fade*(1.-.8*track);
    let aspect=mix(.43+.48*abs(out.p.y)/d,.8,smoothstep(18.,42.,d));
    out.clip+=vec4f(v.uv*vec2f(1.,aspect)*(2.*radius*out.clip.w)/frame.weather.zw,0.,0.);
  }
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
    if(v.detail.z==11.){
      let r=length(v.detail.xy);
      let ray=cos(16.*atan2(v.detail.x,v.detail.y));
      let petal=smoothstep(.54,.65,r)*(1.-smoothstep(.79+.13*ray,1.,r));
      return vec4f(v.colour*mix(vec3f(.059,.039,.41),vec3f(.97+.23*ray),petal),1.);
    }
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
