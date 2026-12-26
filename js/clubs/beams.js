import { indoorProfile } from '../indoor-light/profiles.js';
import * as T from 'three';
import { palette } from './palette.js';

const shows=new WeakMap();

// The stage, the dancers and the air sample the same six moving heads.
// xyz is in floor coordinates, w is the power at source or radius at impact.
export function stageSpots(root) {
  if(!shows.has(root)) {
    const vectors=()=>({value:Array.from({length:6},()=>new T.Vector4())});
    shows.set(root,{dxSource:vectors(),dxHit:vectors()});
  }
  return shows.get(root);
}

export const spotGLSL=/* glsl */`
  uniform vec4 dxSource[6], dxHit[6];
  float lampPower(int j,vec3 p,vec3 n) {
      vec3 axis=dxHit[j].xyz-dxSource[j].xyz;
      float reach=max(.01,length(axis));
      vec3 dir=axis/reach;
      vec3 rel=p-dxSource[j].xyz;
      float along=dot(rel,dir);
      vec3 offset=rel-dir*along;
      float radius=.09+dxHit[j].w*clamp(along/reach,0.,1.1);
      float radius2=dot(offset,offset)/(radius*radius);
      float lamp=dxSource[j].w*(.16+.84*max(0.,dot(-dir,n)));
      return lamp*max(0.,1.-radius2)*smoothstep(0.,.24,along);
  }
  float spotLux(vec3 p,vec3 n) {
    float light=0.;
    for(int j=0;j<6;j++)light+=lampPower(j,p,n);
    return light;
  }
`;

function additive(vertexShader,fragment,clock) {
  return new T.ShaderMaterial({
    uniforms:{time:clock},vertexShader,
    fragmentShader:`
      uniform float time;
      varying vec3 tint;
      varying vec2 st;
      ${fragment}
      void main() {
        gl_FragColor=vec4(tint,brightness());
        #ifdef TONE_MAPPING
          gl_FragColor.rgb/=max(1.,toneMappingExposure);
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false
  });
}

// Lens bloom in metres. Only the small halo faces the eye. The beam itself
// has a circular section, including when walking across or under its axis.
export function halos(parent,count,clock) {
  const mat=additive(`
    varying vec3 tint;
    varying vec2 st;
    void main() {
      tint=instanceColor; st=uv*2.-1.;
      vec4 mv=modelViewMatrix*instanceMatrix[3];
      mv.xy+=position.xy*instanceMatrix[0].x;
      mv.z+=.042;
      gl_Position=projectionMatrix*mv;
    }`,`
    float brightness() {
      float rr=dot(st,st);
      return max(0.,1.-rr)*(.22*exp(-4.*rr)+.46*exp(-39.*rr)+.85*exp(-355.*rr));
    }`,clock);
  const glow=new T.InstancedMesh(new T.PlaneGeometry(),mat,count);
  indoorProfile(mat,'halo',{clock});
  glow.frustumCulled=false;
  parent.add(glow);
  const matrix=new T.Matrix4(),tint=new T.Color();
  return (i,x,y,z,size,color,k=1)=>{
    glow.setMatrixAt(i,matrix.makeScale(size,size,size).setPosition(x,y,z));
    glow.setColorAt(i,tint.set(color).multiplyScalar(k));
    glow.instanceMatrix.needsUpdate=glow.instanceColor.needsUpdate=true;
  };
}

export function shafts(parent,count) {
  const clock={value:0},glow=halos(parent,count,clock);
  const cone=new T.CylinderGeometry(.048,1,1,24,1,true);
  cone.translate(0,-.5,0);
  const mat=additive(`
    varying vec3 tint,radial,axis,eye;
    varying vec2 st;
    void main() {
      mat4 m=modelViewMatrix*instanceMatrix;
      vec4 mv=m*vec4(position,1.);
      radial=mat3(m)*vec3(position.x,0.,position.z);
      axis=-m[1].xyz;
      eye=-mv.xyz;
      tint=instanceColor;
      st=uv;
      gl_Position=projectionMatrix*mv;
    }`,`
    varying vec3 radial,axis,eye;
    float brightness() {
      vec3 across=cross(axis,eye);
      float x=dot(normalize(radial),across)/max(length(across),.001);
      float k=1.-st.y;
      float haze=.81+.12*sin(16.*k+time+4.*x)+.07*sin(8.*x-2.*time+4.*k);
      float rays=.71+.19*sin(15.*x+time*.7)+.10*cos(27.*x-time*.91);
      float body=exp(-3.1*x*x)*rays+.48*exp(-31.*x*x);
      return body*haze*(1.-smoothstep(.72,1.,abs(x)))*clamp(st.y,0.,1.)
        *smoothstep(.18,1.,length(eye));
    }`,clock);
  const beams=new T.InstancedMesh(cone,mat,count);
  indoorProfile(mat,'shaft',{clock});
  beams.frustumCulled=false;
  parent.add(beams);
  const m=new T.Matrix4(),down=new T.Vector3(0,-1,0),dir=new T.Vector3();
  const aim=new T.Quaternion(),scale=new T.Vector3(),tint=new T.Color();
  return (j,t,start,end,r,color,power)=>{
    clock.value=t;
    dir.subVectors(end,start);
    scale.set(r,dir.length(),r);
    aim.setFromUnitVectors(down,dir.normalize());
    beams.setMatrixAt(j,m.compose(start,aim,scale));
    beams.setColorAt(j,tint.set(color).multiplyScalar(power));
    beams.instanceMatrix.needsUpdate=beams.instanceColor.needsUpdate=true;
    glow(j,start.x,start.y,start.z,1.45*r,color,power*2.7);
  };
}

// A small moving occupancy mask, separate from the static bounce map.
// Reflecting two heights through this mask breaks up the LED reflections
// behind guests without drawing the character meshes a second time.
export function silhouettes(x0,z0,span) {
  const n=128, data=new Uint8Array(n*n);
  const texture=new T.DataTexture(data,n,n,T.RedFormat);
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  const zone=new T.Vector4(x0,z0,1/span,1/span);
  const r=n*zone.z*.31;
  function add(u,v) {
    const x=(u-zone.x)*zone.z*n-.5,z=(v-zone.y)*zone.w*n-.5;
    for(let i=Math.max(0,Math.floor(z-r));i<=Math.min(n-1,z+r);i++)
      for(let j=Math.max(0,Math.floor(x-r));j<=Math.min(n-1,x+r);j++){
        const value=Math.min(255,372*(1.-((x-j)**2+(z-i)**2)/(r*r)));
        if(value>data[i*n+j])data[i*n+j]=value;
      }
  }
  return {texture,zone,add,clear:()=>data.fill(0)};
}

export const crowdGLSL=/* glsl */`
  uniform sampler2D dxPeople;
  uniform vec4 dxZone;
  float crowdAt(vec2 pos){
    vec2 uv=(pos-dxZone.xy)*dxZone.zw;
    vec2 edge=min(uv,1.-uv);
    return texture2D(dxPeople,uv).r*smoothstep(0.,.05,min(edge.x,edge.y));
  }
`;

// Lens positions are also the mounting points used by the geometry batch.
export function rigLayout(p,H) {
  const x=Math.min(p.width-.86,3.54),d=Math.min(5.7,(p.stage-p.gate)*.6);
  return [p.stage-.65,p.stage-d].flatMap((z,row)=>[-1,0,1].map((s,j)=>({
    x:s*x,y:H-.56,z,row,side:s,color:palette(p).beams[j]
  })));
}

export function lights(root,p,H) {
  const draw=shafts(root,6),{dxSource,dxHit}=stageSpots(root);
  const rig=rigLayout(p,H),from=new T.Vector3(),to=new T.Vector3();
  const half=Math.min(p.width-.92,4.4);
  const span=Math.min(8.7,p.stage-p.gate-1.1);
  return (t,pulse)=>{
    for(let i=0;i<rig.length;i++) {
      const {x,y,z,side,row,color}=rig[i];
      const pan=Math.sin(.64*t+row*2.7+side*.87),sweep=Math.cos(.77*t+side*2.1-row);
      from.set(x,y,z);
      to.set(half*(side*.46+pan*.43),0,p.stage-span*((row?.65:.42)+.24*sweep));
      const radius=.68+y*.068+.09*pan;
      const power=(row?.33:.55)+.13*sweep+.43*pulse;
      dxSource.value[i].set(x,y,z,power);
      dxHit.value[i].set(to.x,0,to.z,radius);
      draw(i,t,from,to,radius,color,power);
    }
  };
}
