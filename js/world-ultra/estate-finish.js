import { polygonArea } from '../geo.js';
import { INTERIOR } from '../config.js';
import { FX_MAP_FRAGMENT } from '../facadefx.js';
import { ATLAS_N, ATLAS_M, BAYS, FAMILIES } from '../typologycells.js';
import { SKIRT, GRAVEL } from './estate-front.js';

// Use the unmirrored bay address. BoxGeometry's back face reverses u,
// whereas the builder subdivides all four wall pieces along the same edge.
// Never derive a joint grid from world axes or from a fixed panel width.
const vertex=/* glsl */`
  vec3 dims=vec3(length(instanceMatrix[0].xyz),instanceMatrix[1].y,length(instanceMatrix[2].xyz));
  vec3 local=(instanceMatrix*vec4(position,1.)).xyz-uStreetWall.xyz;
  vEstateSite=vec4(local,0.);
  vEstateBay=vec4(0.);
  if(aUvRect.x>=0.) {
    bool castWall=abs(dims.z-${(INTERIOR.extT+INTERIOR.linT).toFixed(3)})<.001 && aUvRect.z>aUvRect.x;
    // The slab ends flush with the wall mesh. Give the exterior coat
    // 14 mm of thickness to keep the coplanar concrete from flashing.
    if(castWall && -position.z*uEstate.x>.0) transformed.z-=uEstate.x*.014/dims.z;
    if(castWall && -normal.z*uEstate.x>.5) {
      vec2 scale=vec2(${ATLAS_N*BAYS}.,${ATLAS_M}.);
      vec2 span=(aUvRect.zw-aUvRect.xy)*scale;
      vec2 center=(aUvRect.xy+aUvRect.zw)*.5*scale;
      vec2 addr=fract(center)+position.xy*span;
      float bayWidth=dims.x/max(.01,span.x);
      int bay=int(mod(floor(center.x),${BAYS}.));
      bool blank=span.y>.99;
      vEstateBay=vec4(addr,bayWidth,blank ? -1. : uBalconies[bay]);
      vEstateSite.w=1.;
    } else if(abs(dims.x-2.4)<.002 && abs(dims.y-.88)<.002 && abs(dims.z-.07)<.002) {
      vEstateSite.w=2.;
      vEstateBay.xy=position.xy*dims.xy;
    } else if(abs(dims.z-1.35)<.002 && abs(dims.y-.18)<.002 && abs(dims.x-2.4)<.002 ||
              abs(dims.z-1.29)<.002 && abs(dims.y-1.04)<.002 && abs(dims.x-.12)<.002) {
      vEstateSite.w=3.;
      vEstateBay=vec4(position.xyz*dims,dims.y);
    }
  }
`;

const shared=/* glsl */`
  varying vec4 vEstateSite,vEstateBay;
  uniform vec4 uStreetWall,uEstate,uBalconies;
`;

// At full coverage the colour below the finish is discarded. Skip the
// generic weather and plaster in that area only, retaining the sill shadows
// and the original weather on every uncovered piece and through the fade.
const fullCoverage=29;
const undercoat=/* glsl */`
  if(vEstateSite.w>.5 && dot(vViewPosition,vViewPosition)<=${fullCoverage*fullCoverage}.) fxSkip=1.;
  ${FX_MAP_FRAGMENT}
`;

const plaster=/* glsl */`
  vec3 pos=vEstateSite.xyz;
  vec3 front=normal*mat3(viewMatrix);
  vec2 axis=vec2(-front.z,front.x);
  vec2 st=vec2(dot(pos.xz,axis),pos.y);
  if(abs(front.y)>.6) st=pos.xz;
  st+=uEstate.z;
  vec2 footprint=max(fwidth(st),vec2(.0001));
  float reach=1.-smoothstep(${fullCoverage}.,uFacadeFade,length(vViewPosition));
  float kind=vEstateSite.w;
  if(kind>.5 && reach>.0) {
    vec4 chip=texture2D(uFleck,st*.35)-.5;
    vec4 wash=texture2D(uFleck,st*.009)-.5;
    vec4 run=texture2D(uFleck,st*vec2(.137,.004))-.5;
    vec3 surface=vColor.rgb;
    float grit=.36*chip.r+.13*(texture2D(uFleck,st*.086).g-.5);
    float age=.13*wash.r+.047*run.b+.075*(texture2D(uFleck,st*.002).a-.5);
    float wet=uAir.x;
    if(kind<1.5) {
      // The ground floor and the top have their own row in the atlas.
      float pitch=uStreetWall.w;
      vec2 size=vec2(vEstateBay.z,pitch);
      vec2 q=vEstateBay.xy;
      vec2 d=min(q,1.-q)*size;
      vec2 joint=clamp((.010+.5*footprint-d)/footprint,vec2(0.),min(vec2(1.),.020/footprint));
      float seam=max(joint.x,joint.y);
      vec2 nearJoint=exp(-d*43.);
      float exposed=uEstate.w;
      // Colour drift belongs to the whole casting, including both jambs.
      float section=floor(pos.y/pitch+.0001);
      float mid=dot(pos.xz,axis)-uEstate.x*(q.x-.5)*size.x;
      float batch=fxHash(vec2(floor(mid*2.+.5),section+uEstate.z));
      vec3 mineral=mix(surface,vec3(dot(surface,vec3(.27,.65,.08))),.22);
      mineral*=vec3(1.125,1.04,.937)*(1.02+.125*(batch-.5));
      float stain=smoothstep(-.19,.44,run.x+.34*wash.y);
      float x=abs(q.x-.5)*size.x;
      float drop=(${FAMILIES.panel.band[0]}-q.y)*pitch;
      float edge=x-${FAMILIES.panel.frac*.5}*size.x;
      float windowBay=step(.0,vEstateBay.w);
      float drip=exp(-max(0.,drop)*2.8)*step(.0,drop)*windowBay;
      float lip=(1.-smoothstep(.0,.13,edge))*drip;
      float trails=exp(-abs(edge-.018)*16.)*drip;
      float under=(1.-q.y)*pitch;
      float balcony=max(0.,vEstateBay.w)*step(.01,uEstate.y-pos.y-under-pitch-.05);
      float ao=balcony*exp(-max(0.,under-.2)*1.78)*(1.-smoothstep(1.08,1.52,x));
      float damp=1.-smoothstep(.29,1.03,pos.y+.095*wash.z);
      float reveal=windowBay*(1.-smoothstep(-.015,.102,edge))*smoothstep(.28,.34,q.y)*(1.-smoothstep(.74,.79,q.y));
      float jointAge=max(nearJoint.x,nearJoint.y);
      mineral*=max(.25,1.+grit+age-.085*stain-.126*wet-.28*damp);
      mineral*=1.-(.61*seam+.115*jointAge)*exposed;
      mineral*=1.-lip*(.19+.23*stain)-.33*trails*stain-.26*reveal;
      mineral*=1.-.33*ao-.073*stain*ao;
      fxAo=mix(fxAo,1.-.31*ao-.11*reveal,reach);
      fxGlassK*=1.-reach;
      surface=mineral;
    } else if(kind<2.5) {
      // Faded enamel, small washers at the corners, deposits below the
      // top channel and in the bottom hem. Keep the household's paint.
      vec2 rim=vec2(1.2,.44)-abs(vEstateBay.xy);
      float line=min(rim.x,rim.y);
      float rivet=length(rim-vec2(.118,.086));
      float bolt=(1.-smoothstep(.009,.018+footprint.x*.3,rivet))*(1.-smoothstep(.012,.036,footprint.x));
      float chalk=smoothstep(.03,.46,run.b+.31*wash.g);
      float rust=smoothstep(.22,.40,run.r+.19*wash.x)*exp(-line*16.);
      surface*=1.39+age+.15*run.g+.32*grit-.42*exp(-line*13.);
      surface+=vec3(.041,.036,.026)*chalk;
      surface=mix(surface,vec3(.21,.105,.055),.68*rust);
      surface=mix(surface,vec3(.45,.44,.41),bolt*.86);
    } else {
      float edge=vEstateBay.w*.5-abs(vEstateBay.y);
      float drips=smoothstep(-.08,.42,run.g+.45*wash.g);
      float soot=.19*exp(-edge*16.)+.16*drips;
      surface=mix(surface,vec3(.56,.527,.48),.56)*(1.09+age+grit-soot);
      if(front.y<-.5) surface*=.72+.2*smoothstep(-.56,.63,vEstateBay.z*uEstate.x*-1.);
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,surface,reach);
    normal=normalize(normal+mat3(viewMatrix)*vec3(axis.x*chip.g,chip.b,axis.y*chip.g)*reach*.18);
  }
`;

export function estateWall(sh,plan,seed) {
  sh.uniforms.uEstate={value:[Math.sign(polygonArea(plan.ring)),plan.sH*plan.storeys,seed%251,plan.rows.variant%4<2?1:.53]};
  sh.uniforms.uBalconies={value:plan.rows.balc};
  sh.vertexShader=shared+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>'+vertex);
  sh.fragmentShader=shared+`uniform sampler2D uFleck; uniform vec3 uAir; uniform float uFacadeFade;
    `+sh.fragmentShader.replace(FX_MAP_FRAGMENT,undercoat)
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>'+plaster);
}

function extend(mat,suffix,apply) {
  const prior=mat.onBeforeCompile, key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+suffix;
  mat.onBeforeCompile=function(sh,renderer) {
    prior.call(this,sh,renderer);
    apply(sh);
  };
}

// The finish already binds the seasonal state and a mipmapped aggregate.
// Reuse those samples for a stone mosaic plinth and the broken gravel edge.
export function estateBase(mat) {
  extend(mat,'-estate-base',sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',/* glsl */`
      #include <color_fragment>
      if(vFinish.x==${GRAVEL}. || vFinish.x==${SKIRT}.) {
        vec3 n=normalize(vNormal)*mat3(viewMatrix);
        bool bed=vFinish.x==${GRAVEL}.;
        vec2 st=bed?vSite.xz:vec2(dot(vSite.xz,vec2(-n.z,n.x)),vSite.y);
        vec3 fleck=aggregate(st*(bed?37.:138.)).rgb;
        float grey=aggregate(st*4.82).r;
        float wetLine=1.-smoothstep(.04,.44,st.y+grey*.12);
        float shade=bed ? .39+.73*smoothstep(0.,.78,vFinish.y) : 1.27-.42*wetLine;
        float stone=smoothstep(-.06,.08,fleck.g);
        diffuseColor.rgb*=shade*(.78+.49*stone+.73*fleck.r+.25*grey);
        diffuseColor.rgb+=vec3(.069,.055,.041)*smoothstep(.14,.46,fleck.b);
      }`);
  });
}

export function estateGlass(mat) {
  // Start with the live reflection of the opposite wall. Keep the
  // shatter mask, night emissions and the view from the rooms intact.
  extend(mat,'-estate-window',sh=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',/* glsl */`
      if(gl_FrontFacing && vHome>.5 && plain<.5 && uFx.z>.0) {
        float reach=1.-smoothstep(34.,71.,length(vViewPosition));
        float day=clamp(uGlassAir.z,0.,1.);
        float dark=1.-litOn*clamp(uNight.y,0.,1.);
        vec3 look=normalize(vViewPosition);
        vec3 worldLook=look*mat3(viewMatrix);
        vec3 side=normal*mat3(viewMatrix);
        vec2 offset=vec2(dot(worldLook.xz,vec2(-side.z,side.x)),worldLook.y);
        vec2 cloth=vPane-.073*offset/max(.36,dot(normal,look));
        float code=floor(vHome+.5)-1.;
        float tint=mod(floor(code/16.),4.);
        float depth=mod(code,16.)*.061;
        float screen=smoothstep(1.-depth-.006,1.-depth+.006,cloth.y)*step(.02,depth);
        float slats=cos(cloth.y*204.)*(1.-smoothstep(.006,.018,footprint.y));
        float folds=sin(cloth.x*86.+vBlind*3.+cloth.y*.54)+.75*sin(cloth.x*37.+vBlind*6.);
        float hem=.092+.161*vBlind+.034*folds;
        float gauze=(1.-smoothstep(hem,hem+.042,min(cloth.x,1.-cloth.x)))*step(.5,tint);
        vec3 clothCol=mix(vec3(.82,.76,.62),vec3(.75,.85,.89),step(.5,tint)*step(tint,1.5));
        vec3 fabric=clothCol*(.104+.04*folds)*gauze;
        fabric=mix(fabric,clothCol*(.175+.064*slats),screen);
        vec2 bar=abs(vPane-vec2(.5,.68))-vec2(.024,.017);
        float lip=min(trim-.030,min(bar.x,bar.y));
        float seal=1.-smoothstep(.001,.012+footprint.x,lip);
        float rim=.59+.41*smoothstep(.0,.15,trim);
        float glint=.78+.22*smoothstep(.12,.77,vPane.y);
        vec3 sash=vec3(.39,.406,.393)*(.13+.87*day)*glint*rim;
        vec3 room=outgoingLight*(.31+.35*vBlind)+fabric*day*rim;
        room*=1.-.66*seal;
        float alpha=mix(.78,.97,max(screen,gauze));
        outgoingLight=mix(outgoingLight,mix(room,sash,bars),reach*dark);
        diffuseColor.a=mix(diffuseColor.a,mix(alpha,1.,bars),reach*dark);
      }
      #include <opaque_fragment>`);
  });
}
