import { bindField, fieldGLSL, indoorMaterial } from '../../indoor-light/core.js';

// A single room-space program, independent of how many street lights are
// active outside. Ripples distort a reflected view of the built room.
const shading=/* glsl */`
uniform vec4 hotelClock;
uniform sampler2D poolMap;
uniform mat4 poolProjection;
uniform float roomLights[9];
vec4 lightingAt(vec2 p,float level) {
  vec2 uv=(p-indoorBounds.xy)*indoorBounds.zw;
  if(any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.))))return vec4(0.);
  return texture2D(indoorAtlas,vec2(uv.x,(uv.y+level)/3.));
}
float roomLight(vec3 p) {
  if(p.y<6.3)return 1.;
  if(p.z< -6.276 && p.x>= -1.51)return roomLights[clamp(int((p.x+1.51)/4.32),0,6)];
  if(p.z> -4.585 && p.x> -4.753 && p.x<3.207)return roomLights[7];
  if(p.z> -4.585 && p.x>16.91 && p.x<24.87)return roomLights[8];
  return 1.;
}
float seams(vec2 uv) {
  vec2 edge=abs(fract(uv+.5)-.5);
  vec2 aa=clamp(fwidth(uv),vec2(.001),vec2(.18));
  vec2 s=smoothstep(vec2(0.),aa+.014,edge);
  return min(s.x,s.y);
}
vec3 mirrorAt(vec3 p,vec2 warp) {
  vec4 q=poolProjection*vec4(p.x,.02,p.z,1.);
  vec2 uv=.5+.5*q.xy/max(.01,q.w)+warp;
  return texture2D(poolMap,clamp(uv,.001,.999)).rgb;
}
vec3 swimming(vec3 p,vec3 eye,bool spa,float day,float t) {
  vec2 uv=p.xz*vec2(4.,9.);
  float a=indoorGrain(uv+vec2(.45,-.5)*t),b=indoorGrain(uv.yx*1.72-.61*t);
  if(spa) {
    vec3 base=vec3(.012,.324,.45)*(.58+a*.68);
    return base+hotelClock.z*vec3(.38,.57,.63)*smoothstep(.42,.79,indoorGrain(uv*5.+t*3.4));
  }
  float radius=length((p.xz-vec2(23.752,2.335))*vec2(.86,1.15));
  float rings=sin(21.*radius-6.9*t)*exp(-1.27*radius);
  float small=indoorGrain(p.xz*vec2(18.,31.)+t*.84);
  vec2 slope=(vec2(a,b)-.5)*.021+(small-.5)*.032+rings*.036;
  vec3 reflected=mirrorAt(p,slope);
  reflected*=.69;
  vec3 deep=mix(vec3(.006,.053,.09),vec3(.034,.183,.246),day);
  float caustic=.5+.5*sin(p.z*18.+p.x*8.+4.*a+sin(t+p.z*6.));
  deep+=vec3(.005,.022,.021)*(caustic*caustic+a);
  vec2 beacon=vec2(abs(p.x-22.31)-2.489,abs(p.z-3.54)-1.47);
  deep+=vec3(.127,.45,.43)/(1.+14.*dot(beacon,beacon));
  deep+=vec3(1.09,.94,.46)*exp(-112.*dot(beacon,beacon));
  float steps=clamp(floor((p.z-7.18+a*.092)*3.1),0.,4.);
  if(p.z>7.23 && abs(p.x-22.43)<1.073) {
    float rise=smoothstep(.04,.31,fract((p.z-7.18+a*.092)*3.1));
    deep=deep*.61+(.49+rise*.51)*steps*vec3(.088,.125,.11);
  }
  float f=.118+.814*pow(1.-abs(eye.y),2.83);
  float foam=1.-smoothstep(.13,.74,radius+.38*(small-.5));
  vec3 water=mix(deep,reflected,f)+rings*.038+vec3(.41,.66,.68)*foam;
  return water+vec3(.04,.087,.094)*pow(small,6.);
}
vec3 hotelShade(vec3 p,vec3 n,vec3 eye,vec3 base,float s) {
  float t=hotelClock.x,night=hotelClock.y,day=1.-night;
  if(s>7.5 && s<9.5)return swimming(p,eye,s>8.5,day,t);
  if(s==17.) {
    vec2 flow=vec2(41.*(p.x-1.6*p.z)+.9*sin(1.7*t+p.z*4.),p.y*3.4+t*6.);
    float streak=indoorGrain(flow)+.44*indoorGrain(flow*vec2(3.21,1.35));
    float spray=indoorGrain(p.xz*89.+p.y*61.+t*6.4);
    if(streak+.28*spray<.41)discard;
    return mix(vec3(.04,.211,.242),base*1.48,smoothstep(.16,1.77,streak+.39*spray))*(.63+.37*day);
  }
  if(s==18.)return base*(.63+.77*indoorGrain(p.xz*48.+4.*t));
  if(s==10. || s==14.) {
    // Layered hill silhouettes behind the opaque exterior glazing and
    // original prints above the beds. The pool uses the actual terrain.
    bool printArt=s==14.;
    vec2 uv=printArt?vec2(4.*p.x,5.*(p.y-(p.y>6.?7.412:4.77))):
      vec2(p.x-2.*eye.x,(p.y>3.?p.y-4.6:p.y-1.42)-2.*eye.y);
    float ridge=sin(uv.x*1.46)*.143+.063*sin(5.*uv.x)+.05*indoorGrain(uv*18.);
    vec3 hills=mix(vec3(.94,.77,.53),base,smoothstep(.14,.79,uv.y));
    if(uv.y<ridge+.32)hills=vec3(.245,.342,.413);
    if(uv.y<.14*sin(uv.x*2.+3.)+.02)hills=vec3(.126,.219,.179);
    if(uv.y<ridge-.36)hills=vec3(.171,.237,.089);
    if(!printArt)return (hills+.14)*(.048+day*1.55);
    base=hills;
  }
  if(s==3. || s==12. || s==13.)
    return base*(s==3.?2.7:s==12.?1.6+.6*sin(t*2.+p.x):.054+roomLight(p)*2.2);
  bool high=p.y>3.126;
  bool loft=p.y>=6.28;
  float level=loft?2.:(high?1.:0.);
  vec4 field=lightingAt(p.xz,level);
  bool club=!high && p.x>16.25 && p.z< -1.02;
  bool pool=!loft && p.x>16.25 && p.z>=-2.37;
  float poolMix=!loft && p.x>16.25 ? smoothstep(-3.54,-1.02,p.z) : 0.;
  float floorH=p.y-level*3.15;
  float daylit=day*(high?(pool?smoothstep(1.,10.,p.z):.29):field.b);
  float occlusion=1.-.85*field.r*(1.-smoothstep(.03,1.21,floorH));
  vec3 light=vec3(.31,.28,.26)+field.g*vec3(.81,.57,.37)+daylit*vec3(.73,.86,1.);
  if(high&&!pool)light=vec3(.14,.126,.112)+daylit+vec3(.72,.54,.39)*(.45+.64*field.g)*roomLight(p);
  if(club) {
    float wave=.5+.5*sin(p.z*1.55+p.x*1.38+2.*t);
    vec3 wash=mix(vec3(.68,.16,.099),vec3(1.,.035,.13),wave);
    light=vec3(.165,.119,.113)+field.g*vec3(.77,.39,.2)+wash*(.38+.55*night);
    vec2 spot=p.xz-vec2(22.32+1.54*cos(t*.62),-4.67+.97*sin(t*.71));
    light+=wash*1.7*exp(-1.85*dot(spot,spot));
    vec2 bar=vec2(max(abs(p.x-22.45)-2.87,0.),p.z+8.51);
    light+=vec3(3.92,.109,.064)*exp(-1.44*dot(bar,bar)-.95*p.y);
  }
  if(poolMix>0.)light=mix(light,vec3(.156,.166,.18)+field.g*vec3(.49,.39,.31)
      +day*(.16+.81*smoothstep(-1.,10.,p.z))*vec3(.78,.89,1.)
      +vec3(.017,.113,.154)*max(0.,1.-p.y*.42),poolMix);
  if(poolMix>0. && p.x>23.44 && p.y<4.2)
    light+=vec3(.4,.287,.166)*exp(-.51*abs(2.65-p.z))*poolMix;
  if(p.x< -1.53 && high && p.z< -6.42)light+=vec3(.157,.117,.086);
  if(pool || (p.x>9.6 && p.x<13.17 && p.z< -6.)) {
    float wave=.5+.5*sin(9.*p.x+sin(t+p.z*11.)+p.y*4.+cos(t*.81+p.x*11.));
    light+=vec3(.024,.121,.19)*pow(wave,4.)*max(0.,1.-p.y*.28);
  }
  light*=.77+.22*n.y+.12*n.x+.088*n.z;
  light*=1.-.22*smoothstep(2.62,3.04,floorH)*(1.-poolMix);
  vec2 uv=abs(n.y)>.68?p.xz:abs(n.x)>.7?p.zy:p.xy;
  float gloss=.015;
  if(s==15.) {
    vec2 stone=vec2(p.z+p.x*.678,p.y+.141*p.z-.23*p.x);
    float grains=indoorGrain(stone*4.64)+.53*indoorGrain(stone*16.)+.17*indoorGrain(stone*83.);
    float strata=indoorGrain(stone*vec2(1.8,11.)+grains*1.38);
    base*=.26+.73*grains+.29*strata+.23*indoorGrain(uv*112.);
    base*=mix(vec3(.54,.496,.483),vec3(1.),smoothstep(.05,.46,strata));
    light*=.84+.37*n.y-.19*n.x;
    gloss=.15;
  } else if(s==16.) {
    base*=.74+.31*indoorGrain(uv*66.)+.22*sin(uv.y*46.+uv.x*35.);
    light*=1.24+.38*abs(n.y);
    gloss=.038;
  } else if(s==19.) {
    vec2 tile=uv*2.83;
    base*=mix(.48,1.,seams(tile))*(.74+.17*indoorHash(floor(tile))+.182*indoorGrain(uv*25.));
    float strength=.035+.155*pow(1.-abs(eye.y),2.);
    if(n.y>.9)base+=mirrorAt(p,vec2(indoorGrain(uv*62.)-.5)*.008)*strength;
    gloss=.33;
  } else if(s==1.) {
    base*=.69+.41*indoorGrain(uv*vec2(44.,2.))+.16*indoorGrain(uv*vec2(108.,5.));
    gloss=.15;
  } else if(s==2.) {
    base*=1.24;
    if(pool) {
      vec3 spec=reflect(-eye,n);
      base*=.26+smoothstep(-.46,.63,spec.y);
      base+=vec3(.88,.81,.63)*pow(max(0.,spec.z),8.);
    }
    gloss=.85;
  } else if(s==4.) {
    vec2 tile=uv*2.4;
    base*=mix(.53,1.,seams(tile))*(.84+.25*indoorHash(floor(tile)));
    gloss=.24;
  } else if(s==5. || s==6.) {
    base*=.78+.36*indoorGrain(uv*197.);
    if(s==6.) {
      vec2 patchUV=uv*5.;
      base=mix(base,base.bgr,.48*indoorHash(floor(patchUV)));
      base*=.56+.53*seams(patchUV)+.12*sin(uv.y*166.);
    }
  } else if(s==7.) {
    base*=.52+.64*indoorGrain(uv*5.)+.26*indoorGrain(uv*51.);
  } else if(s==11.) {
    vec2 cell=uv*2.6;
    base*=.48+.38*mod(floor(cell.x)+floor(cell.y),2.);
    gloss=.53;
  } else base*=.94+.08*indoorGrain(uv*80.);
  vec3 r=reflect(-eye,n);
  float edge=pow(1.-abs(dot(eye,n)),4.);
  vec2 mirrorP=indoorReflection(p.xz,r.xz,r.y,abs(3.12-floorH));
  float reflection=lightingAt(mirrorP,level).g*smoothstep(.03,.38,r.y);
  float glint=pow(max(0.,dot(r,normalize(vec3(.41,.84,.32)))),26.);
  return occlusion*(light*base+gloss*(.07*edge+.27*reflection*reflection+.54*glint)*light);
}
`;

export function hotelMaterial(T,field) {
  const mat=new T.MeshBasicMaterial({vertexColors:true});
  const pool={poolMap:{value:null},poolProjection:{value:new T.Matrix4()}};
  mat.userData.pool=pool;
  const uniforms={...bindField(field),...pool,hotelClock:{value:new T.Vector4(0,0,0,1)},
    roomLights:{value:new Float32Array(9).fill(1)}};
  mat.userData.lights=uniforms.roomLights.value;
  mat.userData.clock=uniforms.hotelClock;
  mat.addEventListener('dispose',()=>uniforms.indoorAtlas.value.dispose());
  return indoorMaterial(mat,'brezuvky',uniforms,shader=>{
    const vary='varying vec3 hotelP,hotelN,hotelEye; varying float hotelS;\n';
    shader.vertexShader=vary+'uniform vec4 hotelClock; attribute float surface;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
      hotelP=position; hotelN=normal; hotelS=surface;
      if(surface==18.) {
        float phase=fract(hotelClock.x*2.3+dot(position.xz,vec2(2.4,-3.6)));
        vec3 drop=vec3(.07*sin(phase*3.+position.x*11.),.224*phase*(1.-phase),.041*cos(phase*5.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position+drop,1.);
      }
      hotelEye= -mvPosition.xyz * mat3(modelViewMatrix);`);
    shader.fragmentShader=vary+fieldGLSL+shading+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      outgoingLight=hotelShade(hotelP,normalize(hotelN),normalize(hotelEye),diffuseColor.rgb,floor(hotelS+.5))
        *indoorDim(hotelClock.y);
      #include <opaque_fragment>`);
  });
}
