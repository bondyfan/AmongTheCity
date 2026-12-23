import * as T from 'three';
import { DOOR, headroom, stage } from './plan.js';

const {sin,cos}=Math;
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
  float spotLux(vec3 p, vec3 n) {
    float light=0.;
    for(int j=0;j<6;j++){
      vec3 axis=dxHit[j].xyz-dxSource[j].xyz;
      float reach=max(.01,length(axis));
      vec3 dir=axis/reach;
      vec3 rel=p-dxSource[j].xyz;
      float along=dot(rel,dir);
      vec3 offset=rel-dir*along;
      float radius=.09+dxHit[j].w*clamp(along/reach,0.,1.1);
      float radius2=dot(offset,offset)/(radius*radius);
      float lamp=dxSource[j].w*(.16+.84*max(0.,dot(-dir,n)));
      light+=lamp*max(0.,1.-radius2)*smoothstep(0.,.24,along);
    }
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
function halos(parent,count,clock) {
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
  glow.frustumCulled=false;
  parent.add(glow);
  const matrix=new T.Matrix4(),tint=new T.Color();
  return (i,x,y,z,size,color,k=1)=>{
    glow.setMatrixAt(i,matrix.makeScale(size,size,size).setPosition(x,y,z));
    glow.setColorAt(i,tint.set(color).multiplyScalar(k));
    glow.instanceMatrix.needsUpdate=glow.instanceColor.needsUpdate=true;
  };
}

function shafts(parent,count) {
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

export function danceBeams(rig,h,floor) {
  const {dxSource,dxHit}=stageSpots(rig.parent);
  const [u,v]=stage[floor], draw=shafts(rig,6);
  const edm=floor===3,sign=edm?-1:1;
  const start=new T.Vector3(),end=new T.Vector3();
  return (t,pulse)=>{
    for(let i=0;i<6;i++) {
      const row=i>>1,s=i%2?1:-1;
      const sweep=sin(t*.74+row*1.83), pan=cos(.49*t+row*1.38);
      const height=edm&&row===0?headroom[3]:h;
      start.set(s*(row===0?2.15:4.3),height-.53,-.65-2.53*row);
      end.set(s*(row===0?1.19:1.75)+sweep*1.59,
        0,-4.6-row*2.25+s*pan*1.37);
      const power=.53+.31*sin(.91*t+row*2.1+s*.56)+.61*pulse;
      const radius=1.13+.23*pan+.16*pulse;
      dxSource.value[i].set(u+sign*start.x,start.y,v+sign*start.z,power);
      dxHit.value[i].set(u+sign*end.x,0,v+sign*end.z,radius);
      const color=edm?(s===1?0x3198ff:0xad45ff):(row===1?0xff9949:0xffbc73);
      draw(i,t,start,end,radius,color,power);
    }
  };
}

export function entranceBeams(root) {
  const draw=shafts(root,5);
  const start=new T.Vector3(),end=new T.Vector3(),xs=[-2.19,-1.73,0,1.73,2.19];
  const glow=halos(root,10,{value:0});
  for(let i=0;i<8;i++)
    glow(i,DOOR+(i%2?.93:-.93),3.01,.62+(i>>1)*1.35,.96,0xffac49,.8);
  for(let i=0;i<2;i++)glow(8+i,DOOR+(i?1.75:-1.75),1.46,-.72,2.34,0x9647fc,.42);
  return t=>{
    for(let j=0;j<xs.length;j++){
      const side=xs[j],outer=Math.abs(side)>2;
      start.set(DOOR+side,3.38,-.84);
      end.set(start.x-.18*side+.22*sin(t*.71+j),outer?5.83:5.11,-1.52);
      const strength=outer?.84:.19+.07*sin(t+j);
      draw(j,t,start,end,outer?.61:.47,outer?0x6641ff:0x2958ff,strength);
    }
  };
}

export function stageGlow(root) {
  const glow=halos(root,3,{value:0}),[u,v]=stage[2];
  return (t,pulse)=>{
    glow(0,u,1.87,v+1.54,6.35,0xff8a30,.52+.34*pulse);
    for(let i=1;i<=2;i++)
      glow(i,u+(i===1?-2.8:2.8),1.67,v+1.1,3.67,0xffaf68,.49+.22*sin(t*1.2+i*2.3));
  };
}
