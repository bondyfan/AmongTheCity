import { fieldGLSL } from '../../indoor-light/core.js';
import { spotGLSL } from './lightBeams.js';
import { DOOR, stage } from './plan.js';

const common=/* glsl */`
  ${fieldGLSL}
  uniform vec2 dxClock;
  uniform float dxNight;
  const vec3 honey=vec3(1.,.44,.147);
  const vec3 pearl=vec3(1.,.68,.4);
  const vec3 violet=vec3(.29,.12,1.);
  const vec3 gold=vec3(1.,.58,.22);
  const float door=${DOOR};
  float sqr(float a) { return a*a; }
  float pool(vec2 p,vec2 size) { vec2 d=p/size;return exp2(-dot(d,d)); }
  float band(float a,float w) { return exp2(-sqr(a/w)); }
  float soft(vec3 p) { return 1./(1.+dot(p,p)); }
  float lambert(vec3 n,vec3 l) { return max(0.,dot(n,normalize(l))); }
  vec3 spec(vec3 r,float e) {
    // Bright windows and LED rails separated by dark truss members.
    float h=r.y+.074*sin(r.x*7.+r.z);
    float pane=.29+.71*pow(abs(sin(r.z*17.+r.x*12.)),6.);
    return pearl*(.7*band(h-.37,.046)+.34*band(h+.13,.018)
      +.22*band(h-.17,.13)*pane)+violet*(.09*band(h+.08,.28)+.19*band(h-.6,.13))
      +e*vec3(.045,.026,.057);
  }
`;

const frontLight=/* glsl */`
  vec3 illuminate(vec3 p,vec3 n) {
    float x=abs(p.x-door);
    float hall=smoothstep(-1.1,1.3,p.z);
    float lift=soft(vec3((x-1.)*1.35,(p.y-1.66)*.71,(p.z-5.58)*1.13));
    vec3 canopy=vec3(1.81-x,3.28-p.y,-.89-p.z);
    float blue=soft(canopy*.69);
    float poster=soft(vec3(x-1.76,p.y-1.41,p.z+.64)*vec3(1.13,.91,1.27));
    vec3 lamp=vec3(.93-x,3.05-p.y,.675-mod(p.z-.62+.675,1.35));
    vec3 mirrorN=vec3(sign(p.x-door)*n.x,n.y,n.z);
    float sconce=hall*soft(lamp*vec3(1.64,.86,1.28));
    vec3 light=mix(vec3(.096,.069,.113),vec3(.142,.075,.046),hall);
    light+=honey*(.33*hall+1.93*lift+sconce*(.82+3.46*lambert(mirrorN,lamp)));
    light+=violet*blue*(.61+2.24*lambert(mirrorN,canopy));
    light+=vec3(.86,.24,.93)*poster*.58;
    light+=pearl*(1.-hall)*(.25+.49*lambert(n,vec3(-.72,.59,-.34)));
    light+=vec3(.52,.35,1.)*pool(vec2(x-1.37,p.z+1.12),vec2(.51,1.18))*.95;
    return light*(.78+.22*n.y)*(.63+.37*smoothstep(-.16,.5,p.y));
  }
`;

const mainLight=/* glsl */`
  ${spotGLSL}
  vec3 illuminate(vec3 p,vec3 n) {
    vec2 d=p.xz-decks;
    d.y*=facing;
    float bar=indoorAt(p.xz).g;
    float room=pool(d+vec2(0.,5.),vec2(8.,7.));
    float dj=pool(d,vec2(2.6,1.77));
    float stepLight=band(length(p.xz-vec2(-3.,18.))-2.3,1.42);
    float side=sin(.96*dxClock.x+d.x*.96+d.y*.7);
    vec3 light=vec3(.046,.032,.069)+violet*(.065+.137*stepLight);
    light+=honey*bar*bar*(.32+1.46*band(p.y-1.74,1.12))*(.9+.31*n.y);
    light+=room*(.27+.11*dxClock.y+.095*side)*(edm?vec3(.29,.31,1.32):vec3(.71,.34,1.));
    light+=room*beamTint*(.132+.28*lambert(n,vec3(.36,.86,.54*facing)));
    light+=screenTint*(.17+.16*dxClock.y)*lambert(n,vec3(-d.x,1.92-p.y,(1.-d.y)*facing))*room;
    light+=dj*(vec3(.45,.32,.28)+1.42*pearl*lambert(n,vec3(-d.x,3.-p.y,(-1.7-d.y)*facing)));
    light+=beamTint*spotLux(p,n)*2.8;
    // Keep an open terrace and readable route from the lift.
    float terrace=edm?1.-smoothstep(-9.2,-8.9,p.x):
      max(smoothstep(13.9,14.2,p.x),1.-smoothstep(6.88,7.15,p.z));
    float cove=edm?band(p.x+9.,.77):max(band(p.z-6.57,.82),band(p.x-13.84,.77));
    light+=vec3(.13,.129,.19)*terrace+gold*(.27*cove+.32*pool(p.xz-vec2(door,10.),vec2(3.,2.)));
    return light*(1.-.72*smoothstep(2.58,3.85,p.y));
  }
`;

export function lightGLSL(i) {
  const [x,z]=stage[i]??stage[2];
  return common+`
    const vec2 decks=vec2(${x}.0,${z}.0);
    const bool edm=${i===3};
    const float facing=edm?-1.:1.;
    const vec3 beamTint=edm?vec3(.51,.69,1.33):pearl;
    const vec3 screenTint=edm?vec3(.82,.19,1.):honey;
  `+(i?mainLight:frontLight);
}

const foyerMirror=/* glsl */`
  vec3 reflection(vec3 p,vec3 ray,vec2 bend) {
    vec2 uv=p.xz-vec2(door,0.)+bend;
    vec2 spot=uv+ray.xz*(3.04/max(.04,ray.y));
    float row=band(mod(spot.y-.62+.675,1.35)-.675,.31);
    float aisle=smoothstep(-2.,.9,spot.y)*(1.-smoothstep(5.,9.,spot.y));
    float down=band(abs(spot.x)-.93,.137)*aisle*(.28+.72*row);
    float depth=(5.62-uv.y)/max(.04,ray.z);
    vec2 lift=vec2(abs(uv.x+depth*ray.x)-1.,depth*ray.y);
    float doors=(.64*band(lift.x,.061)+.23*band(abs(lift.x)-.49,.088)
      +.14*band(lift.x,.52))*(1.-smoothstep(.72,2.4,lift.y))*step(.04,ray.z);
    vec2 entry=uv+ray.xz*(1.39/max(.09,ray.y));
    float prints=pool(vec2(abs(entry.x)-1.75,entry.y+.64),vec2(.51,2.1));
    float spill=pool(vec2(abs(uv.x)-1.31,uv.y+1.51),vec2(.43,1.67));
    return gold*(.62*down+.46*doors)*smoothstep(-2.,.84,p.z)+violet*(.49*prints+.23*spill)
       +honey*.091*pool(uv-vec2(0.,3.84),vec2(1.7,2.3));
  }
`;

const floorMirror=/* glsl */`
  vec3 reflection(vec3 p,vec3 ray,vec2 bend) {
    vec2 uv=p.xz+bend;
    vec2 bar=uv+ray.xz*(1.64/max(.062,ray.y));
    float counter=pow(indoorAt(bar).g,3.);
    vec2 d=uv-decks;
    d.y*=facing;
    float depth=(-1.12-d.y)/max(.02,ray.z*facing);
    float x=d.x+depth*ray.x;
    float y=depth*ray.y;
    float booth=pool(vec2(x,y-1.),vec2(2.36,.74))*step(.05,ray.z*facing)*step(0.,depth);
    float screen=pow(.5+.5*sin(6.1*x+1.7*sin(x*2.7+dxClock.x)+2.4*y),3.);
    vec3 result=honey*.16*counter+screenTint*(.098+.42*screen)*booth;
    // Images of the very same moving heads, broadened by the stone's grain.
    vec2 slope=ray.xz/max(.05,ray.y);
    for(int j=0;j<6;j++){
      vec2 ceiling=uv+slope*dxSource[j].y;
      vec2 delta=ceiling-dxSource[j].xz;
      float lamp=pool(delta,vec2(.33,1.18))+.19*pool(delta,vec2(.91,2.41));
      result+=(edm?beamTint:gold)*dxSource[j].w*.57*lamp;
    }
    result+=violet*.116*pool(d+vec2(0.,7.),vec2(5.,6.))*
      (.16+.84*pow(abs(sin(uv.x*2.83+.29*dxClock.x+uv.y*.39)),6.));
    return result;
  }
`;

const stone=/* glsl */`
  uniform sampler2D dxStone,dxPeople;
  uniform vec4 dxZone;
  float crowdAt(vec2 pos){
    vec2 uv=(pos-dxZone.xy)*dxZone.zw;
    vec2 edge=min(uv,1.-uv);
    return texture2D(dxPeople,uv).r*smoothstep(0.,.05,min(edge.x,edge.y));
  }
  vec3 floorLight(vec3 p,vec3 eye,vec3 n,vec3 base,vec3 fine,vec3 grain,float edge) {
    float apron=1.-smoothstep(-.12,.01,p.z);
    vec2 tile=p.xz*mix(1.52,9.3,apron);
    vec2 g=abs(fract(tile)-.5);
    float id=texture2D(dxStone,(floor(tile)+.5)/128.).r;
    float width=min(.26,.65*max(fwidth(tile.x),fwidth(tile.y)));
    float seam=smoothstep(.492-width,.5+width,max(g.x,g.y)+.018*apron);
    vec3 ray=reflect(-eye,n);
    vec2 bend=.071*fine.rg+.134*grain.rg+.064*(id-.5);
    vec3 incoming=reflection(p,ray,bend);
    vec2 dir=ray.xz/max(.08,ray.y);
    float silhouettes=.63*crowdAt(p.xz+.81*dir+bend)+.28*crowdAt(p.xz+.27*dir);
    float contact=1.-.86*indoorAt(p.xz).r;
    float gloss=(.59+.88*edge)*max(.18,1.+grain.b*.81+fine.b*.91);
    vec3 diffuse=base*(.72+.35*id+.18*fine.x+.19*grain.g);
    return (diffuse*(1.-.48*silhouettes)+incoming*gloss*(1.-silhouettes))
      *contact*(1.-.58*seam);
  }
`;

export function shadeArchitecture(shader,i) {
  const main=i!==0;
  const varying='varying vec3 dxP,dxN,dxEye; varying float dxFinish;\n';
  shader.vertexShader=varying+'attribute float surface;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>',`
      #include <begin_vertex>
      dxP=position; dxN=normal; dxFinish=surface;
      dxEye=(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix)-position;
    `);
  shader.fragmentShader=varying+lightGLSL(i)+(main?floorMirror:foyerMirror)+stone+
    shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 p=dxP, n=normalize(dxN), eye=normalize(dxEye);
      vec2 uv=abs(n.y)>.65?p.xz:vec2(abs(n.z)>.65?p.x:p.z,p.y);
      vec3 fine=texture2D(dxStone,uv*1.29).rgb-.5;
      vec3 grain=texture2D(dxStone,uv*.15).rgb-.5;
      float v=.33*fine.g+.32*grain.r;
      float edge=pow(1.-clamp(dot(n,eye),0.,1.),3.);
      vec3 base=outgoingLight, lit=base*illuminate(p,n);
      if(dxFinish<.5)lit*=.92+v*.54;
      else if(dxFinish<1.5)lit=base*${main?'(1.48+.38*dxClock.y)':'1.43'};
      else if(dxFinish<2.5) {
        float vein=sin(uv.x*9.+uv.y*4.+grain.r*2.7+.23*fine.g);
        lit*=.92+v*.71+.19*vein;
        lit+=pearl*edge*.044;
      } else if(dxFinish<3.5) {
        float fibre=texture2D(dxStone,uv*vec2(.82,.017)).b;
        lit*=.64+.37*fibre+.17*v;
      } else if(dxFinish<4.5) {
        if(n.y>.5)lit=floorLight(p,eye,n,lit*${main?'.59':'1.06'},fine,grain,edge);
      } else if(dxFinish<5.5)lit*=.92+.19*v+.27*edge;
      else if(dxFinish<7.5 || (dxFinish>8.5 && dxFinish<9.5)){
        vec3 r=reflect(-eye,n);
        float bright=smoothstep(.03,.44,max(base.r,base.b));
        vec3 chrome=spec(r,edge);
        float grainK=.74+.42*texture2D(dxStone,uv*vec2(.08,1.26)).g;
        float metal=dxFinish>8.5?.22:.18+.88*bright;
        ${main?`
          vec3 a=normalize(vec3(decks.x,2.,decks.y)-p);
          chrome+=screenTint*(.091+.083*dxClock.y)*pow(max(0.,dot(a,r)),6.);
          float overhead=smoothstep(2.84,3.8,p.y);
          chrome*=1.-.43*overhead;
          chrome+=screenTint*overhead*(.016+.125*band(abs(r.y)-.24,.146));
          chrome+=pearl*.168*sqr(indoorAt(p.xz).g)*band(r.y-.15,.37);
        `:`
          vec3 d=vec3(door-p.x,3.31-p.y,-.92-p.z);
          chrome+=violet*soft(d*.56)*(.32+1.6*pow(max(0.,dot(normalize(d),r)),11.));
          chrome+=gold*.33*band(r.y-.03,.19)*smoothstep(.2,2.1,p.z);
        `}
        lit=(lit*.65+chrome*metal*mix(vec3(1.),base,.45))*grainK;
      } else if(dxFinish>9.5)lit=vec3(3.35,1.52,.47);
      #ifdef TONE_MAPPING
        lit/=max(1.,toneMappingExposure);
      #else
        lit*=mix(1.,.68,dxNight);
      #endif
      outgoingLight=lit;
      #include <opaque_fragment>`);
}
