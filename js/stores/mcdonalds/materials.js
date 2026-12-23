import * as T from 'three';
import { indoorMaterial,fieldGLSL } from '../../indoor-light/core.js';
import { fittings } from '../../indoor-light/retail.js';

export const oak=1, steel=2, tiles=3, lamp=4, ribs=5, grout=6;
export const ceiling=/* glsl */`
  vec3 restaurantCeiling(vec2 p,float day,float edge) {
    vec2 grid=indoorCell(p);
    vec2 lines=abs(mod(p+.3,.6)-.3);
    vec2 aa=fwidth(p);
    float seam=max(1.-smoothstep(.002,.006+aa.x,lines.x),1.-smoothstep(.002,.006+aa.y,lines.y));
    float gap=abs(grid.x-1.24);
    float housing=1.-smoothstep(.085,.12+aa.x,gap);
    float shade=.068+.019*day+.025*indoorGrain(p*31.);
    vec2 fixture=indoorLamp(p,min(.13,max(aa.x,aa.y)));
    float light=dot(fixture,vec2(1.22,4.6));
    return vec3(.91,.935,.96)*shade*(1.-.56*seam)*(1.-.74*housing)*(1.-.64*edge)
      +vec3(1.,.876,.673)*(light+.12*exp(-gap*9.));
  }
`;

export function furniture(uniforms) {
  const mat=new T.MeshBasicMaterial({vertexColors:true});
  return indoorMaterial(mat,'mcdonalds-room',uniforms,sh=>{
    const v='varying vec3 mcP,mcN,mcRay; varying float mcFinish;\n';
    sh.vertexShader=v+'attribute float finish;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      mcP=position;mcN=normal;mcFinish=finish;
      mcRay=(modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix);
    `);
    sh.fragmentShader=v+fieldGLSL+fittings+`
      uniform vec3 shopOrigin,lampTint;
      uniform float shopExposure,shopPower;
    `+sh.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 n=normalize(mcN),ray=normalize(mcRay);
      vec3 p=mcP-shopOrigin;
      vec2 uv=abs(n.y)>.75?p.xz:vec2(abs(n.z)>.66?p.x:p.z,p.y);
      vec4 field=indoorAt(mcP.xz);
      field.g=indoorPool(p.xz);
      float day=smoothstep(.34,1.,shopExposure);
      vec3 tint=vec3(1.,.846,.68);
      vec3 illumination=indoorBounce(tint,field,day)*.48+vec3(.39,.349,.32);
      float edge=pow(1.-max(0.,dot(-ray,n)),3.);
      float foot=1.-.57*field.r*exp(-3.9*max(0.,p.y));
      float side=.88+.16*n.y+.09*n.x+.095*n.z;
      vec3 base=outgoingLight;
      float gloss=.027;
      if(abs(mcFinish-1.)<.1||abs(mcFinish-5.)<.1) {
        float grain=indoorGrain(uv*vec2(72.,2.)+.54*indoorGrain(uv*6.));
        base*=.69+.38*grain+.23*indoorGrain(uv*vec2(9.,.95));
        if(mcFinish>4.5){
          float freq=13.*fwidth(uv.x);
          float seam=abs(fract(uv.x*13.)-.5);
          float slat=smoothstep(.024,.1+.31*freq,seam);
          base*=mix(.23+.77*slat,.888,smoothstep(.18,.83,freq));
        }
      } else if(abs(mcFinish-2.)<.1) {
        vec3 r=reflect(ray,n);
        base*=.57+.56*smoothstep(-.4,.4,r.y)+.08*indoorGrain(uv*vec2(3.,320.));
        base+=vec3(.42,.39,.33)*pow(abs(cos(r.x*6.+1.8*r.z)),17.);
        gloss=.39;
      } else if(abs(mcFinish-3.)<.1||abs(mcFinish-6.)<.1) {
        vec2 q=uv*(mcFinish<4.?vec2(2.28,7.3):vec2(4.,8.));
        q.x+=.5*mod(floor(q.y),2.);
        vec2 gap=abs(fract(q)-.5);
        vec2 seam=smoothstep(vec2(.478)-fwidth(q),vec2(.5),gap);
        base*=.74+.46*indoorHash(floor(q));
        base=mix(base,vec3(.15),max(seam.x,seam.y)*.54);
        gloss=.1;
      }
      vec3 lit=base*illumination*foot*side+gloss*(edge*.24+.05*field.g);
      if(abs(mcFinish-4.)<.1)lit=base*2.7;
      outgoingLight=lit*shopExposure*shopPower;
      #include <opaque_fragment>
    `);
  });
}

export function print(texture,uniforms) {
  const mat=new T.MeshBasicMaterial({map:texture});
  return indoorMaterial(mat,'mcdonalds-print',uniforms,sh=>{
    sh.fragmentShader='uniform float shopExposure,shopPower;\n'+sh.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight*=shopExposure*shopPower*1.12;
      #include <opaque_fragment>
    `);
  });
}
