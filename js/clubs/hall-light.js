import * as T from 'three';

// A small, tileable field of independent grains. The mip chain keeps the
// grazing reflections quiet in motion and the same map serves both batches.
let patina;
function grainMap() {
  if(patina) return patina;
  const data=new Uint8Array(256*256*4);
  let seed=127;
  for(let i=0;i<data.length;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  patina=new T.DataTexture(data,256,256);
  patina.wrapS=patina.wrapT=T.RepeatWrapping;
  patina.generateMipmaps=true;
  patina.minFilter=T.LinearMipmapLinearFilter;
  patina.magFilter=T.LinearFilter;
  patina.needsUpdate=true;
  return patina;
}

export const finish={door:6,metal:7,mat:8,glass:9,bulb:10,meter:11};

export function hallLight(shader) {
  shader.uniforms.patina={value:grainMap()};
  shader.vertexShader='varying vec3 eyeRay;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    eyeRay=(cameraPosition-(modelMatrix*vec4(position,1.)).xyz)*mat3(modelMatrix);`);
  shader.fragmentShader=`
    varying vec3 eyeRay;
    uniform sampler2D patina;
    float falloff(vec3 d){return 1./(1.+dot(d,d));}
    float streak(vec2 delta,vec2 size) {
      vec2 r=delta/size;
      return exp(-dot(r,r));
    }
  `+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 n=normalize(clubN),p=clubP,eye=normalize(eyeRay);
    vec2 uv=abs(n.y)>.7?p.xz:vec2(abs(n.z)>.7?p.x:p.z,p.y);
    vec3 grit=texture2D(patina,uv*1.35).rgb-.5;
    vec3 wear=texture2D(patina,uv*.216).rgb-.5;
    vec3 clouds=texture2D(patina,uv*.028).rgb-.5;
    float rough=grit.x+.7*wear.r+.52*clouds.b;
    vec3 base=outgoingLight;
    float t=clubTime.x,pulse=clubTime.y;
    float hall=smoothstep(3.63,5.25,p.z);
    vec3 amber=vec3(1.,.43,.123);
    vec3 ruby=vec3(1.,.016,.093),blue=vec3(.036,.16,1.);
    float sweep=sin(.74*t+p.z*1.07);
    float side=smoothstep(-1.6,1.6,p.x+.95*sweep);
    vec3 wash=mix(blue,ruby,side);
    float shade=.68+.22*n.y-.08*n.z+.05*n.x;
    vec3 a=vec3(abs(p.x)-1.721,p.y-2.87,p.z-3.63);
    float pool=falloff(a*vec3(3.9,3.55,3.1));
    float street=falloff(vec3(abs(p.x)-2.36,p.y-2.48,p.z+.46)*2.);
    float bar=falloff(vec3((p.x-1.75)*1.95,(p.y-1.84)*1.6,max(0.,abs(p.z-8.)-2.4)));
    float cove=falloff(vec3((abs(p.x)-3.36)*3.,(p.y-2.66)*2.8,mod(p.z-.85,3.)-1.5));
    float edge=pow(1.-clamp(dot(eye,n),0.,1.),3.);
    vec3 fill=vec3(.036,.026,.057)+amber*(.064+6.4*pool+1.1*street+1.04*bar+.32*cove);
    fill+=hall*wash*(.2+.22*pulse+.12*sweep);
    if(finish>1.5 && finish<2.5) {
      // Broken edges, pale recessed mortar, individual fired faces.
      vec2 b=(uv+.004*wear.xy+.006*clouds.xy+.002*grit.yz)*vec2(3.77,10.65);
      b.x+=mod(floor(b.y),2.)*.5;
      float brick=texture2D(patina,(floor(b)+.5)/256.).g;
      vec2 seam=min(fract(b),1.-fract(b))*vec2(2.82,1.);
      float d=min(seam.x,seam.y);
      base*=vec3(.44+.78*brick,.41+.87*brick,.54+.45*brick)*max(.15,1.+.54*rough+.54*clouds.r);
      base=mix(vec3(.103,.078,.061)*(1.+rough*.58),base,smoothstep(.03,.064,d));
      base*=.43+.57*smoothstep(.034,.1,d);
      base*=1.+.62*smoothstep(.83,.95,fract(b.y))*smoothstep(.032,.077,d);
      base*=.42+.58*smoothstep(0.,.66,p.y);
      base*=.43+.75*pool+.63*street+.36*bar+.26*clouds.r;
      base+=pool*vec3(.25,.2,.13)*(.67+.79*rough);
    }
    if(finish>2.5 && finish<3.5) {
      float plank=uv.x*7.7;
      float fibre=texture2D(patina,uv*vec2(.65,.022)).b;
      base*=(.55+.42*fibre+.17*rough)*(.49+.51*smoothstep(0.,.027,fract(plank)));
    }
    vec3 lit=base*fill*shade;
    if(finish>3.5 && finish<4.5) {
      // Intersect the eye ray with the virtual light positions below
      // the stone. Stretch the lobes along the reflected viewing direction.
      vec2 tile=p.xz*1.88+vec2(.5,.12);
      float id=texture2D(patina,(floor(tile)+.5)/256.).r;
      vec2 g=min(fract(tile),1.-fract(tile));
      float grout=min(g.x,g.y);
      vec2 bend=.085*grit.xy+.13*wear.xy+.13*clouds.yz;
      vec2 offset=eyeRay.xz/max(.38,eyeRay.y);
      vec2 lamp=p.xz-2.87*offset+3.*bend;
      lamp.x=abs(lamp.x)-1.721;
      lamp.y-=3.63;
      float brass=streak(lamp,vec2(.37,4.1))+.26*streak(lamp,vec2(.83,4.9));
      vec2 r=p.xz+bend;
      float spill=streak(vec2(r.x-1.26,r.y-6.),vec2(.29,2.9));
      float dance=smoothstep(-.8,5.4,r.y)*(.57+.37*pulse);
      vec3 neon=ruby*streak(vec2(r.x-.42-.31*sweep,r.y-8.),vec2(.34,5.7))
               +blue*streak(vec2(r.x+.5-.21*sweep,r.y-8.),vec2(.42,6.1));
      vec2 spot=r-vec2(1.8*sin(t*.71),14.+cos(t*.65));
      neon+=wash*(.085+.52*streak(spot,vec2(.95,1.6))+.29*pow(.5+.5*cos(r.x*2.7+r.y+sweep),5.));
      float barLine=streak(vec2(r.x-1.11,r.y-4.1),vec2(.163,2.52));
      float sideLight=streak(vec2(abs(r.x)-.933,r.y-1.43),vec2(.118,1.97));
      vec3 glint=amber*(brass*.63+spill*.084+.052*bar+.29*barLine+.198*sideLight)+dance*neon*.37;
      float shadeUnderTable=streak(r-vec2(-1.91,2.935),vec2(.59,.62));
      glint*=1.-.85*shadeUnderTable;
      glint*=.45+.55*smoothstep(.06,.68,p.z+1.);
      lit*=.48+.38*id+.35*rough;
      lit+=glint*(.15+.49*id+.27*edge)*max(.02,1.+rough*1.17+.54*wear.g);
      lit*=.23+.77*smoothstep(.003,.012,grout);
      lit+=.009*amber*smoothstep(.982,.998,fract(tile.y));
    }
    if(finish>.5 && finish<1.5) lit=base*(.55+.13*pulse);
    if(finish>4.5 && finish<5.5) lit=base*(.17+.115*n.y+.038*n.x+.054*rough);
    if(finish>5.5 && finish<7.5) {
      float fibre=texture2D(patina,uv*vec2(1.,.015)).g;
      float fleck=smoothstep(.78,.96,grit.x+wear.y*.77+clouds.x*.61);
      vec3 shine=reflect(-eye,n);
      vec3 lamp=normalize(vec3(-sign(p.x)*1.721,2.87,3.63)-p);
      float glint=pow(max(0.,dot(shine,lamp)+.047*rough),47.);
      float metal=step(6.5,finish);
      float brass=smoothstep(.04,.31,base.r)*metal;
      float shineK=mix(.17,1.,brass);
      lit=base*(.53*fill+vec3(.088,.046,.045))*(.49+.44*fibre+.34*rough+.17*metal);
      lit+=amber*shineK*(.09*fleck+.065*edge+.37*glint+.095*metal*pow(abs(n.y),5.));
      lit+=amber*brass*pow(max(0.,dot(shine,normalize(vec3(.63,.5,-.4)))),19.);
      lit+=ruby*.025*(1.-metal)*streak(vec2(p.y-1.45,p.z-.6),vec2(.23,1.2));
    }
    if(finish>7.5 && finish<8.5) {
      float ribs=sin(p.z*392.)*(1.-smoothstep(.001,.009,fwidth(p.z)));
      lit=base*(.36+.19*ribs+.15*rough);
    }
    if(finish>8.5 && finish<9.5) {
      float smear=streak(vec2(abs(p.x)-2.38,p.y-2.14),vec2(.14,.46));
      lit=vec3(.006,.004,.008)+amber*(.039*street+.153*smear+.04*rough*street)+.024*edge;
    }
    if(finish>9.5 && finish<10.5) lit=vec3(2.7,1.19,.31);
    if(finish>10.5) {
      float channel=floor(p.x/.081+.5);
      float amplitude=.32+.22*sin(t*4.5+channel*.89)+.12*sin(t*7.+channel*.5)+.46*pulse;
      float segment=(p.y-.97)*25.;
      float on=step(floor(segment),floor(13.*amplitude));
      lit=base*(.034+.62*on)*(.24+.76*smoothstep(.04,.34,fract(segment)));
    }
    #ifdef TONE_MAPPING
      lit/=max(1.,toneMappingExposure*1.06);
    #endif
    outgoingLight=lit;
    #include <opaque_fragment>`);
}
