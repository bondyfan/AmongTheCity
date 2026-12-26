import { indoorProfile } from '../../indoor-light/profiles.js';
// Fixed local illumination and simplified reflections. No extra scene
// renders, per-frame updates, global lights or changes to other batches.
const varyings=`
varying vec3 salonP;
varying vec3 salonRay;
varying float finish;
`;
export function materials(k,{u,v,a,b,width,depth},y) {
  if(!k.materials)return;
  const setup=shader=>{
    shader.uniforms.mallPower=k.lighting.power;
    shader.uniforms.unitOrigin={value:[u,y,-v]};
    shader.uniforms.unitFrame={value:[a,b,8/width,10/depth]};
    shader.vertexShader=varyings+`
      uniform vec3 unitOrigin;
      uniform vec4 unitFrame;
      vec3 salon(vec3 p){
        vec2 dr=vec2(dot(p.xz,-unitFrame.yx),dot(p.xz,unitFrame.xy*vec2(-1.,1.)));
        return vec3(dr*unitFrame.zw,p.y);
      }
    `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      salonP=salon(position-unitOrigin);
      salonRay=salon((modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix));
      finish=uv.x;`);
    shader.fragmentShader=varyings+surfaces+shader.fragmentShader.replace(
      '#include <color_fragment>','#include <color_fragment>\n diffuseColor=coat(diffuseColor);');
  };
  for(const [key,base] of [['coco','light'],['cocoGlass','glass']]){
    const material=k.materials[key]=k.materials[base].clone();
    material.onBeforeCompile=setup;
    indoorProfile(material,key,{mallPower:k.lighting.power,origin:[u,y,-v],basis:[a,b,8/width,10/depth]});
    material.customProgramCacheKey=()=> 'coco181';
  }
}

const surfaces=`
uniform sampler2D mallPower;
float panelPower(float x){
  return texture2D(mallPower,vec2(x<0. ? .5 : 1.5,216.5)/vec2(64.,224.)).r;
}
float fleck(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noiseAt(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(fleck(i),fleck(i+vec2(1,0)),f.x),
             mix(fleck(i+vec2(0,1)),fleck(i+1.),f.x),f.y);
}
float cloud(vec2 p) {
  return .54*noiseAt(p)+.27*noiseAt(p*2.7)+.13*noiseAt(p*6.9)+.06*noiseAt(p*18.);
}
float pool(vec2 p){return exp(-dot(p,p));}
// Distance to an edge in the two suspended honeycombs.
float honey(vec2 p){
  vec2 q=vec2(abs(p.x)-2.55,p.y-5.56);
  if(abs(q.x)>1.03||abs(q.y)>2.86)return 0.;
  vec2 stepSize=vec2(1.47,.8487);
  vec2 a=mod(q+stepSize*.5,stepSize)-stepSize*.5,b=mod(q,stepSize)-stepSize*.5;
  vec2 uv=abs(dot(a,a)<dot(b,b)?a:b);
  float d=abs(max(dot(uv,vec2(.866,.5)),uv.y)-.42435);
  return (1.-smoothstep(.012,.036,d))*panelPower(p.x);
}
// Analytic room reflected by the vertical mirrors. The reflected sight
// line hits the opposite wall, glazing, column, floor or lighting first.
vec3 reflectedRoom(vec3 p,vec3 r){
  vec3 t=(mix(vec3(-3.84,1.52,0.),vec3(3.84,9.82,4.1),step(0.,r))-p)/(r+.00001);
  float l=min(t.x,min(t.y,t.z));
  vec3 q=p+r*l;
  vec3 c=vec3(.052,.057,.066);
  if(l==t.x){
    if(q.x<0.)c=vec3(.30,.29,.28);
    float station=abs(mod(q.y-2.95,2.)-1.);
    if(q.z<2.32&&station<.5)c=vec3(.095,.108,.122);
    if(q.z<.96||station<.48&&q.z>2.26)c*=.28;
    if(q.z<1.38&&station>.58)c*=.26;
  }else if(l==t.y&&r.y<0.){
    c=vec3(.46,.395,.305)*(.54+.44*smoothstep(.03,.095,abs(mod(q.x+.86,2.)-1.)));
    if(abs(q.z-2.85)<.055)c+=.55;
    if(q.z>3.1)c*=.37;
  }else if(l==t.y){
    c*=.23+.6*step(.91,fract(q.z*7.));
  }else c*=.32;
  float tc=dot(vec2(0.,4.7)-p.xy,r.xy)/max(.001,dot(r.xy,r.xy));
  vec3 col=p+r*tc;
  if(tc>0.&&tc<l&&length(col.xy-vec2(0.,4.7))<.52){
    c=vec3(.225,.179,.124)*(.15+.85*step(.12,fract(col.z*2.6)));
    l=tc;
  }
  // The opposite cabinets and chair silhouettes break up the reflection.
  float seat=(sign(r.x)*2.52-p.x)/(r.x+.00001);
  vec3 chair=p+seat*r;
  float side=abs(mod(chair.y-2.95,2.)-1.);
  if(seat>0.&&seat<l&&chair.y>3.5&&chair.y<8.5){
    float width=chair.z<.48?.105:chair.z<.85?.35:chair.z<1.09?.27:.14;
    if(side<width&&chair.z<1.22){
      c=vec3(.018,.021,.027)+.19*step(.74,chair.z)*step(chair.z,.78);
      l=seat;
    }
  }
  float lamp=(2.91-p.z)/max(.0001,r.z);
  if(lamp>0.&&lamp<l)c+=vec3(.82,.92,1.)*honey(p.xy+lamp*r.xy);
  return c;
}
vec4 coat(vec4 base){
  vec3 p=salonP,eye=normalize(salonRay);
  vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  vec3 r=reflect(eye,n);
  float rim=1.-abs(dot(eye,n));
  float x=abs(p.x),z=p.y,h=p.z;
  vec2 row=vec2(x-2.55,(z-5.65)*.32);
  float lamp=pool(row*.78)*panelPower(p.x);
  vec3 rgb=base.rgb;
  if(finish>5.5&&finish<6.5)return vec4(rgb*(abs(h-2.93)<.06?2.45:1.),1.);
  if(finish>7.5&&finish<8.5){
    vec3 q=p+r*(6./max(.3,abs(r.y)));
    float streak=abs(q.z-3.75-.04*q.x*q.x);
    float glow=1.-smoothstep(.035,.18,streak);
    float rail=1.-smoothstep(.015,.052,abs(q.z-1.13));
    return vec4(vec3(.58,.55,.5)+glow*.52,.046+.18*rim*rim+.24*glow+.115*rail);
  }
  if(finish>4.5&&finish<5.5)return vec4(reflectedRoom(p,r)*.82+vec3(.019,.024,.03)+.055*rim,1.);
  if(finish>3.5&&finish<4.5){
    vec2 uv=p.xy;
    float g=cloud(uv*1.35);
    float seam=abs(sin(uv.x*2.47+uv.y*.73+g*5.+.42*cloud(uv*8.)));
    float vein=.51*exp(-seam*28.)+.17*exp(-seam*5.);
    rgb+=vec3(vein*(.04+g*g)+.034*g*g);
    vec2 refl=uv+r.xy*(2.91/max(.04,r.z));
    rgb+=vec3(.105,.12,.143)*honey(refl+.17*g)*smoothstep(.12,.75,r.z);
    float shade=pool((uv-vec2(0.,4.58))*vec2(.85,.57));
    float dz=abs(mod(z-2.95,2.)-1.);
    shade+=pool(vec2(x-2.52,dz)*1.6)*smoothstep(2.85,3.8,z);
    shade+=pool(vec2(x-.84,z-8.72)*1.35)+pool(vec2(x-.67,z-5.39)*2.);
    shade+=.9*pool(vec2(x+.06,z-3.46)*vec2(1.47,2.4));
    shade+=.7*pool(vec2(x-3.72,dz-.73)*2.55);
    rgb*=max(.12,1.-.86*shade)*(.56+.86*lamp+.47*rim);
    return vec4(rgb,1.);
  }
  float sparkle=pow(max(0.,r.z),8.)+.7*pow(max(0.,-r.y),9.);
  float light=.61+.22*n.z+.17*n.x+.73*lamp+.25*pool(vec2(x*.74,(z-4.1)*.86));
  if(x>2.65){
    float j=clamp(floor((z-3.1)/1.45+.5),0.,4.);
    float live=texture2D(mallPower,vec2(p.x<0. ? .5 : 1.5,217.5+j)/vec2(64.,224.)).r;
    light*=1.-.53*(1.-live)*pool(vec2(x-3.43,z-3.1-j*1.45)*2.7);
  }
  if(finish>2.5&&finish<3.5){
    vec2 uv=p.xz*vec2(3.34,6.68);
    uv.x+=.5*mod(floor(uv.y),2.);
    vec2 edge=abs(fract(uv)-.5);
    float d=max(edge.x,edge.y);
    float bevel=smoothstep(.39,.46,d)*(1.-smoothstep(.465,.49,d));
    float shine=.056+.44*pow(max(0.,r.z),3.)+.12*noiseAt(floor(uv));
    float glint=pool(vec2((x-2.48)*.75,(h-2.44)*2.3));
    rgb+=bevel*(shine*(.5+lamp)+glint*.59)+.018*smoothstep(.48,.5,d);
    rgb+=.08*glint+.007*fleck(floor(uv));
    rgb+=.54*honey(p.xy+r.xy*(2.91-h)/max(.001,r.z))*step(h,2.9);
  }else if(finish>6.5){
    light*=.6+.55*pool(vec2((h-2.78)*.99,(z-5.7)*.29));
    light+=.17*cloud(p.yz*2.)+.07*fleck(floor(p.yz*275.));
    rgb+=vec3(.11,.14,.18)*pool(vec2((h-2.95)*2.6,(z-5.7)*.29));
  }else if(finish>.5&&finish<1.5){
    float stripe=smoothstep(.07,.1,r.z)-smoothstep(.21,.26,r.z);
    light=.075+.84*sparkle+.75*stripe+.46*rim;
    light+=1.36*pow(max(0.,cos(8.*atan(r.x,r.y))),16.);
  }else if(finish>1.5){
    float stitch=1.;
    if(finish>8.5){
      vec2 uv=vec2(p.y*8.5+h*6.,p.y*8.5-h*6.);
      vec2 f=abs(fract(uv)-.5);
      stitch=.34+.66*smoothstep(.015,.24,.5-max(f.x,f.y));
    }
    rgb=(rgb+.055*sparkle+.073*rim*rim+.011*lamp)*stitch;
  }
  return vec4(rgb*light*vec3(.975,.993,1.),1.);
}
`;
