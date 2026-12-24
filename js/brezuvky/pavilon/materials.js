import { bindField, indoorMaterial } from '../../indoor-light/core.js';

export const OAK=1, RUG=2, WEAVE=3, QUILT=4, TILE=5, LIT=6, GLASS=7, METAL=8,
  LINEN=9, ART=10, MIRROR=11, FLORAL=12, SIGN=20;

function paintings(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width=1024;
  canvas.height=1024;
  const ctx=canvas.getContext('2d');
  // Top half, an original illustration of the surrounding wooded hills.
  const sky=ctx.createLinearGradient(0,0,0,415);
  sky.addColorStop(0,'#556682');
  sky.addColorStop(.7,'#edbd8a');
  sky.addColorStop(1,'#eee8c2');
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,1024,512);
  ctx.fillStyle='#ffedb9';
  ctx.beginPath(); ctx.arc(674,205,77,0,Math.PI*2); ctx.fill();
  for(let i=0;i<5;i++) {
    ctx.fillStyle=['#a0807c','#6d6779','#4f5b69','#32494e','#1c3237'][i];
    ctx.beginPath();
    for(let j=0;j<=1024;j+=4) {
      const h=243+i*45+42*Math.sin(j/122+3*i)+12*Math.sin(j/50)+6*Math.sin(j*3.1);
      ctx.lineTo(j,h);
      if (i>=2 && j%20===0) {
        ctx.lineTo(j+3,h-14-i*9*Math.abs(Math.sin(j)));
        ctx.lineTo(j+7,h);
      }
    }
    ctx.lineTo(1024,512);ctx.lineTo(0,512);ctx.fill();
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  const signs=['201','202','203','204','205','206','207','208','209','Apartmá','Pokoje','201 – 206','207 – 209','Bazén','Moulin Rouge','Atrium'];
  signs.forEach((s,i)=>{
    const x=i%4*256,y=512+(i>>2)*128;
    ctx.fillStyle='#292022'; ctx.fillRect(x,y,256,128);
    ctx.strokeStyle='#c3975c'; ctx.lineWidth=4; ctx.strokeRect(x+10,y+10,236,108);
    ctx.fillStyle='#ffde9e';
    ctx.font=(s.length>4?'italic 48px Georgia':'bold 74px Georgia');
    ctx.fillText(s,x+128,y+68,212);
  });
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

const vary = 'varying vec3 wingP, wingN, wingEye; varying vec2 wingUV, wingFinish;\n';
const shaderSource = /* glsl */`
uniform sampler2D indoorAtlas, wingArt;
uniform vec4 indoorBounds;
uniform float wingNight, wingLight[11];
vec3 wingShade(vec3 base) {
  vec3 p=wingP,n=normalize(wingN),eye=normalize(wingEye);
  float k=wingFinish.x;
  int i=int(wingFinish.y+.5);
  float on=wingLight[i];
  float high=smoothstep(2.65,3.43,p.y);
  vec2 atlas=(p.xz-indoorBounds.xy)*indoorBounds.zw;
  atlas.y*=.5;
  vec3 field=mix(texture2D(indoorAtlas,atlas).rgb,texture2D(indoorAtlas,atlas+vec2(0.,.5)).rgb,high);
  float floorH=min(abs(p.y),abs(p.y-3.32));
  float ao=1.-.76*field.r*(1.-smoothstep(.0,.76,floorH));
  vec2 uv=abs(n.y)>.62?p.xz:abs(n.x)>.67?p.zy:p.xy;
  float day=1.-wingNight;
  float sky=field.b*day*(i==0?.48:.76);
  vec3 warm=vec3(1.,.72,.47);
  vec3 light=vec3(.076,.085,.12)+day*vec3(.18,.19,.2)+sky*vec3(.78,.93,1.22)
          +on*(vec3(.21,.17,.13)+warm*(.47*field.g+.39*field.g*field.g));
  light*=.81+.15*n.y+.09*n.x+.054*n.z;
  float grain=indoorGrain(uv*116.);
  float gloss=.015;
  if(k==1.) {
    base*=.59+.42*indoorGrain(uv*vec2(4.,38.))+.23*grain;
    gloss=.26;
  } else if(k==2.) {
    base*=.68+.46*grain+.21*indoorGrain(uv*25.);
    if(i>0) {
      vec2 sprig=fract(uv*1.33)-.5;
      float petals=sin(atan(sprig.y,sprig.x)*5.);
      base=mix(base,vec3(.32,.107,.116),.39*(1.-smoothstep(.05,.085,length(sprig)+.029*petals)));
    }
  } else if(k==3.) {
    vec2 cell=uv*4.;
    float wave=.16*sin(cell.y*4.8)+.18*cos(cell.x*3.);
    vec2 q=fract(cell+wave)-.5;
    float code=indoorHash(floor(cell+wave));
    base=mix(base,code<.48?vec3(.105,.18,.23):vec3(.43,.18,.087),.66*smoothstep(.22,.285,abs(q.x)+abs(q.y)));
    base*=.75+.3*grain+.15*sin(q.y*32.);
  } else if(k==4.) {
    vec2 q=fract(uv*1.95)-.5;
    vec2 r=abs(q);
    float m=max(r.x,r.y);
    base=mix(base,vec3(.93,.88,.72),.48*(1.-smoothstep(.12,.14,m))+.42*(1.-smoothstep(.01,.021,abs(m-.18))));
    base*=.87+.23*grain+.061*sin(uv.y*74.+sin(uv.x*9.));
  } else if(k==5.) {
    vec2 slab=uv*3.;
    vec2 edge=abs(fract(slab+.5)-.5);
    base*=.78+.22*smoothstep(.0,.026,min(edge.x,edge.y))+.09*indoorHash(floor(slab));
    gloss=.32;
  } else if(k==6.) {
    return base*(.16+on*3.1);
  } else if(k==7.) {
    float trees=indoorGrain(uv*vec2(4.,1.4))+.22*indoorGrain(uv*14.);
    float haze=smoothstep(.31,.76,wingUV.y+.39*trees);
    vec3 screen=mix(vec3(.28,.41,.26),base*1.65,haze);
    return mix(vec3(.016,.033,.074),screen,day)+.068*warm*on;
  } else if(k==8.) {
    gloss=.91;
  } else if(k==9.) {
    base*=.78+.18*grain+.17*indoorGrain(uv*vec2(38.,3.));
  } else if(k==10.) {
    base=texture2D(wingArt,vec2(.01,.51)+wingUV*vec2(.98,.48)).rgb;
    gloss=.16;
  } else if(k==11.) {
    vec3 r=reflect(-eye,n);
    base*=.48+.38*smoothstep(-.6,.6,r.y)+.14*sin(3.*r.x+2.*r.y);
    gloss=.64;
  } else if(k==12.) {
    vec2 weave=uv*7.5;
    float petals=indoorGrain(weave*4.+indoorGrain(weave*2.)*2.);
    base=mix(base,vec3(.86,.87,.94),smoothstep(.41,.6,petals))*(.79+.3*grain);
  } else if(k>19.5) {
    float label=floor(k-19.5);
    vec2 origin=vec2(mod(label,4.)*.25,.375-floor(label*.25)*.125);
    base=texture2D(wingArt,origin+vec2(.004)+wingUV*vec2(.242,.117)).rgb;
    light=max(light,vec3(.89,.8,.69));
  } else base*=.956+grain*.088;
  vec3 r=reflect(-eye,n);
  float shine=.12*pow(1.-abs(dot(eye,n)),4.)+.4*pow(max(0.,dot(r,normalize(vec3(.47,.81,-.37)))),26.);
  return ao*light*(base+gloss*shine);
}
`;

export function material(T, field, lights, dusk) {
  const uniforms={...bindField(field),wingArt:{value:paintings(T)},wingLight:{value:lights},wingNight:dusk};
  const mat=new T.MeshBasicMaterial({vertexColors:true});
  mat.addEventListener('dispose',()=>{
    uniforms.indoorAtlas.value.dispose();
    uniforms.wingArt.value?.dispose();
  });
  return indoorMaterial(mat,'brezuvky-pavilon',uniforms,s=>{
    s.vertexShader=vary+'attribute vec2 finish;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      wingP=position; wingN=normal; wingFinish=finish; wingUV=uv;
      wingEye= -mvPosition.xyz * mat3(modelViewMatrix);`);
    s.fragmentShader=vary+shaderSource+s.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=wingShade(diffuseColor.rgb)*indoorDim(wingNight);
      #include <opaque_fragment>`);
  });
}
