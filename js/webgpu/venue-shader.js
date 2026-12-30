import { VENUE } from './venue-data.js';
import { CELLS } from '../stores/goodstex.js';
import { shopLights, shopSurfaces } from './shop-shader.js';
import { mallSurfaces } from './mall-shader.js';
import { indoorPeopleShader } from './indoor-people-shader.js';
import { hallSurface } from './hall-shader.js';
import { clubSurfaces } from './club-shader.js';
import { danceHall } from './dance-hall.js';
import { parkingSurfaces } from './parking-shader.js';
import { passageSurfaces } from './passage-shader.js';
import { threshold } from '../palac/garage-plan.js';

export const venueVertex=/* wgsl */`
  if(item.surface.w==GARMENT) {
    let wardrobe=bones[u32(-item.glow.w)];
    if(wardrobe[1].x== -2.) {out.params.w=streetPanel(v,wardrobe[2],wardrobe[3].w);}
  }
  if(item.surface.w==${VENUE}.) {
    out.params=v.position;
    if(item.surface.x==6.) {
      // Only faces tagged as stock use the selected cell. The remainder
      // sample a single white texel, retaining their own vertex colours.
      let size=${CELLS}.;
      out.uv=select(vec2f(1.-.5/size),(item.glow.xy+vec2f(v.uv.x,1.-v.uv.y))/size,v.position.w>.5);
    }
    if(item.surface.x==26.) {
      let right=normalize(vec3f(frame.view[0].x,frame.view[1].x,frame.view[2].x));
      let up=normalize(vec3f(frame.view[0].y,frame.view[1].y,frame.view[2].y));
      out.position=mat[3].xyz+(right*v.position.x+up*v.position.y)*length(m[0])+.042*cross(right,up);
      out.clip=project(frame.view*vec4f(out.position,1.));
    }
    if(item.surface.x==27.) {
      out.finish=vec4f(m*vec3f(v.position.x,0.,v.position.z),0.);
    }
  }`;

export const venueShader=/* wgsl */`
${shopLights}
${shopSurfaces}
${mallSurfaces}
${indoorPeopleShader}
${clubSurfaces}
${danceHall}
${parkingSurfaces}
${passageSurfaces}
${hallSurface}

fn dxShaft(v:Varying,t:f32,axis:vec3f) -> f32 {
  let across=cross(axis,-v.position);
  let x=dot(normalize(v.finish.xyz),across)/max(length(across),.001);
  let k=1.-v.uv.y;
  let haze=.81+.12*sin(16.*k+t+4.*x)+.07*sin(8.*x-2.*t+4.*k);
  let rays=.71+.19*sin(15.*x+t*.7)+.10*cos(27.*x-t*.91);
  let body=exp(-3.1*x*x)*rays+.48*exp(-31.*x*x);
  return body*haze*(1.-smoothstep(.72,1.,abs(x)))*clamp(v.uv.y,0.,1.)*smoothstep(.18,1.,length(v.position));
}
fn dxChrome(style:u32,v:Varying,r:vec3f,edge:f32,aa:f32) -> vec3f {
  let amber=vec3f(.87,.46,.17);
  let band=exp(-19.*abs(r.y-.43));
  let stripe=pow(abs(r.z),14.);
  if(style==30u) {
    let y=v.uv.y+.17*normalize(-v.position).y;
    let grain=sin(v.uv.y*850.)*sin(v.uv.y*177.43)*(1.-smoothstep(.001,.008,aa));
    let steel=.18+.081*sin(8.*y)+.057*sin(21.*y)+.048*grain;
    return vec3f(.71,.61,.62)*steel+vec3f(.116,.097,.15)*stripe+amber*(band+.82*exp(-17.*abs(y-.037)));
  }
  if(style==32u) {
    let y=v.params.y;
    let variant=fract(itemSeed(v)*6.37);
    let tag=step(abs(y-.116),.029+.034*variant);
    let label=mix(vec3f(.057,.015,.008),amber*.64,step(.31,variant));
    let glass=v.tint.rgb*(.39+edge+1.23*exp(-39.*y));
    return mix(glass,label,tag)+amber*(.41*stripe+.39*edge)*(1.-.82*tag);
  }
  return vec3f(.061,.047,.052)+amber*(1.12*band+.66*stripe)+vec3f(.19,.13,.43)*edge;
}
fn itemSeed(v:Varying) -> f32 {
  return items[v.index].model[3].z+frame.eye.z;
}

@fragment fn venueFragment(v:Varying,@builtin(front_facing) front:bool) -> @location(0) vec4f {
  let item=items[v.index];
  let style=u32(item.surface.x);
  let slot=u32(item.surface.y);
  let tex=textureSample(albedo,texSampler,v.uv);
  var base=v.tint*tex;
  if(item.surface.w==GARMENT) {base=vec4f(garmentColour(v.params,item,base.rgb),base.a);}
  let normal=normalize(select(-v.normal,v.normal,front)+vec3f(0.,1e-8,0.));
  let eye=normalize(-v.position);
  let ray=reflect(-eye,normal);
  let rim=pow(1.-clamp(abs(dot(eye,normal)),0.,1.),2.);
  let pixel=length(fwidth(v.position));
  let aa=pixel*.68;
  let width=length(fwidth(v.uv));
  let face=cross(dpdy(v.params.xyz),dpdx(v.params.xyz));
  let m=item.model;
  let rot=mat3x3f(m[0].xyz,m[1].xyz,m[2].xyz);
  let view=normalize(eye*rot);
  let localN=normalize(select(-face,face,dot(face,view)>0.)+vec3f(0.,1e-10,0.));
  if(base.a<item.surface.z) {discard;}
  let gain=frame.iris.z*min(1.,frame.iris.y);
  if(style==36u) {
    return vec4f(danceSurface(slot,v.params,v.tint.rgb,localN,view,aa)*gain,v.tint.a);
  }
  if(style==37u) {return vec4f(v.tint.rgb*gain,guestShadow(v.uv)*v.tint.a);}
  if(style>=38u && style<=41u) {
    if(-v.params.z>=${threshold}. || v.params.y>=0.) {return vec4f(underRoof(v.position,base.rgb),base.a);}
    let paint=select(v.tint.rgb,base.rgb,style==41u);
    return vec4f(garageSurface(v,style,slot,paint,localN,view,aa)*gain,v.tint.a);
  }
  if(style==42u) {return vec4f(passageSurface(v,slot,normal,eye,aa)*gain,v.tint.a);}
  var colour=base;
  if(style<=8u) {
    let rgb=shopFinish(v,style,slot,base.rgb,normal,aa);
    return vec4f(underRoof(v.position,rgb),base.a);
  }
  if(style==9u) {
    if(!front) {return vec4f(.052,.073,.079,.065);}
    let sky=mix(frame.haze.rgb,frame.zenith.rgb,smoothstep(0.,.86,ray.y));
    let city=reflectedWindow(v.position,normal,vec2f(0.),ray,sky,45.);
    let fresnel=rim*rim;
    let seal=min(v.uv,1.-v.uv);
    let shade=smoothstep(.002,.026+width,min(seal.x,seal.y));
    let glass=city*vec3f(.64,.74,.78)+vec3f(.014,.019,.018);
    return vec4f(glass*shade,mix(.66,.16+.55*fresnel+.052*frame.weather.y,shade));
  }
  if(style<=16u) {
    colour=gallery(v,style,slot,base,localN,view,aa);
    return vec4f(colour.rgb*gain,colour.a);
  }
  if(style==17u || (style>=43u && style<=49u)) {
    var surface=base.rgb;
    if(item.surface.w==GARMENT) {surface=clothFinish(v.params,item,surface,pixel).rgb;}
    if(style==48u) {return vec4f(dancePerson(slot,v.position,normal,eye,surface)*gain,base.a);}
    if(style==49u) {return vec4f(coachColour(slot,v.position,normal,surface,vec3f(0.),true),base.a);}
    if(style!=17u) {return vec4f(indoorPerson(style,slot,v.position,normal,surface,gain),base.a);}
    return vec4f(surface*mallVisitor(v.position,normal)*gain,base.a);
  }
  if(style<=22u) {return dxRoom(v,style,slot,base,normal,eye,aa);}
  if(style==23u) {
    let wash=item.glow.rgb;
    let light=vec3f(.096,.071,.089)+wash*(.22+.12*normal.y+.07*normal.x);
    let sheen=select(.11,.03,item.surface.w==GARMENT && v.params.w>2.5);
    return vec4f((base.rgb*light+sheen*wash*rim*rim)*gain,base.a);
  }
  if(style==35u) {return vec4f(dxGallery(v.params,bones[slot],base.rgb,normal,rim)*gain,base.a);}
  if(style==24u || style==25u) {
    return vec4f(dxVideo(v.uv,bones[slot],style==24u,width)*gain,1.);
  }
  if(style==26u) {
    let st=v.uv*2.-1.;
    let d=dot(st,st);
    let halo=max(0.,1.-d)*(.22*exp(-4.*d)+.46*exp(-39.*d)+.85*exp(-355.*d));
    return vec4f(v.tint.rgb*gain,halo);
  }
  if(style==27u) {
    return vec4f(v.tint.rgb*gain,dxShaft(v,bones[slot][0].x,-m[1].xyz));
  }
  if(style==28u) {
    let core=max(0.,1.-abs(v.uv.y*2.-1.));
    return vec4f(base.rgb*gain,base.a*core*core*(1.-smoothstep(.2,1.,v.uv.x)));
  }
  if(style==29u) {
    let t=bones[slot][0].x;
    let st=(v.uv+vec2f(t,0.))*vec2f(34.,17.);
    let tile=floor(st);
    let a=tile*.185-vec2f(t*6.283,0.);
    let left=pow(max(0.,cos(a.x*3.+a.y*2.+t*3.)),14.);
    let right=pow(max(0.,sin(a.x*2.-a.y*4.)),12.);
    let spark=(.08+hash(tile)*1.7)*(1.-.77*mallTile(st,width*18.));
    return vec4f(gain*spark*(vec3f(.12,.14,.23)+vec3f(.4,.8,1.)*left+vec3f(1.,.53,.81)*right),1.);
  }
  if(style==34u) {return vec4f(hallFinish(v,localN,view,tex.rgb,aa),1.);}
  if(style==33u) {
    let live=reflectedWindow(v.position,normal,vec2f(0.),ray,vec3f(.24,.205,.168),0.);
    return vec4f(underRoof(v.position,.63*live*base.rgb+.042),1.);
  }
  return vec4f(dxChrome(style,v,ray,rim,width)*gain,base.a);
}
`;
