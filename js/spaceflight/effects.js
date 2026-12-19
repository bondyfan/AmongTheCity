import * as T from 'three';
import { smooth,clamp } from './profile.js';

const plumeShader=`
varying vec2 v;
uniform float time;
uniform float vacuum;
float hash(vec2 p){return fract(sin(dot(mod(p,991.),vec2(23.37,90.13)))*4378.5);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main() {
  float h=1.-v.y;
  vec2 q=vec2(v.x*6.,h*17.-time*23.);
  float gas=.65*noise(q)+.35*noise(q*2.7);
  float core=exp(-h*(4.+gas));
  float diamonds=.65+.35*sin(68.*pow(h,.7));
  float light=clamp(.15+core+gas*.34+diamonds*.12-h*.47,0.,1.);
  vec3 flame=mix(vec3(1.,.26,.04),vec3(.39,.66,1.),vacuum);
  flame=mix(flame,vec3(1.,.97,.78),smoothstep(.52,.98,light));
  gl_FragColor=vec4(flame,light*(1.-smoothstep(.48,1.,h))*(1.-.6*vacuum));
}`;

export function effects(site) {
  const {root,vehicle,mission:m}=site;
  const exhaust=new T.Group(), steam=new T.Group();
  root.add(steam);vehicle.add(exhaust);
  const uniforms={time:{value:0},vacuum:{value:0}};
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`
      varying vec2 v;uniform float time;uniform float vacuum;
      void main(){
        v=uv;
        float h=1.-uv.y;
        vec3 p=position;
        p.xz*=1.+h*(vacuum*2.+.14*sin(time*39.+uv.x*37.+h*41.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,fragmentShader:plumeShader});
  const geo=new T.CylinderGeometry(1.38,4,1,32,28,true).translate(0,-.5,0);
  const fires=(m.heavy?[-4.05,0,4.05]:[0]).map(x=>{
    const mesh=new T.Mesh(geo,mat);
    mesh.renderOrder=2;
    mesh.position.x=x; mesh.frustumCulled=false;
    exhaust.add(mesh);
    return mesh;
  });
  // Soft light from the plume scattered in the vapour at the base.
  const haloGeo=new T.PlaneGeometry(1,1);
  const haloMat=new T.ShaderMaterial({
    uniforms:{power:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 v;
      void main(){
        vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
        mv.xy+=position.xy*34.;
        v=uv-.5;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 v;
      uniform float power;
      void main(){
        float s=dot(v,v);
        gl_FragColor=vec4(1.,.44,.115,power*(exp(-s*19.)*.43+exp(-s*95.)*.87));
      }`,
  });
  const glow=new T.Mesh(haloGeo,haloMat);
  glow.renderOrder=3;glow.frustumCulled=false;
  exhaust.add(glow);
  const puffGeo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  puffGeo.instanceCount=204;
  const puffMat=new T.ShaderMaterial({
    uniforms:{time:uniforms.time},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time;
      varying vec2 v;
      varying float tone;
      float rnd(float n){return fract(sin(n*77.121)*8272.39);}
      void main(){
        float id=float(gl_InstanceID);
        float a=rnd(id)*6.283;
        float age=max(0.,time+1.24-rnd(id+300.)*4.4);
        float r=(5.+8.*rnd(id+51.))*sqrt(age*1.5);
        float h=(.3+3.*rnd(id+120.))*age;
        vec3 p=vec3(cos(a)*r+age*1.3,h-2.,sin(a)*r);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        mv.xy+=position.xy*(6.+8.*rnd(id+33.))*sqrt(age);
        gl_Position=projectionMatrix*mv;
        tone=.6+.35*rnd(id+65.);
        v=uv-.5;
      }`,
    fragmentShader:`
      varying vec2 v;
      varying float tone;
      uniform float time;
      void main(){
        float r=length(v);
        float grain=sin(v.x*25.+tone*12.)*sin(v.y*34.+time*.8);
        float a=(1.-smoothstep(.08,.47,r+.022*grain))*.68;
        vec3 color=mix(vec3(.44,.45,.46),vec3(1.),tone+v.y*.65-r);
        color+=vec3(.2,.07,0.)*(1.-smoothstep(.1,2.1,time));
        gl_FragColor=vec4(color,a*(1.-smoothstep(8.,13.,time)));
      }`});
  const vapor=new T.Mesh(puffGeo,puffMat);
  vapor.frustumCulled=false;steam.add(vapor);
  return {
    update({t,thrust,h}) {
      uniforms.time.value=t;
      uniforms.vacuum.value=smooth(9000,64000,h);
      steam.visible=t>-1.24 && t<13;
      exhaust.visible=thrust>0;
      const second=t>=m.core;
      exhaust.position.y=second?41.25:.12;
      glow.position.y=-Math.min(5,h+1.8);
      haloMat.uniforms.power.value=thrust*(1-smooth(500,35000,h))*(1+.12*Math.sin(t*82));
      for(const mesh of fires) {
        const k=mesh.position.x===0 ? thrust : thrust*(1-smooth(m.side-.9,m.side,t));
        mesh.visible=k>0;
        mesh.scale.y=(second?25:m.heavy?54:45)*k*(1+.075*Math.sin(t*41+mesh.position.x));
        mesh.scale.x=mesh.scale.z=(second?.84:1)*(.35+.65*clamp(k*2));
      }
    },
    dispose(){
      steam.removeFromParent();exhaust.removeFromParent();
      geo.dispose();mat.dispose();puffGeo.dispose();puffMat.dispose();haloGeo.dispose();haloMat.dispose();
    },
  };
}
