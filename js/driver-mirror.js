import * as THREE from 'three';
import { COVER, COVER_GLSL } from './street-cover.js';
import { U, SKY_GLSL } from './carpaint.js';
import { climate } from './climate.js';

// The lens is a convex fan in body space. A rear-facing perspective camera's
// X axis points left in the car, so flip the sampled image exactly once.
const frag = /* glsl */`
  ${COVER_GLSL}
  ${SKY_GLSL}
  varying vec2 vUV;
  uniform vec3 eye, back;
  uniform sampler2D rear;
  uniform bool live;
  uniform vec4 nearCar[4], carTint[4];
  uniform float storm, snow;
  // Alpha holds depth. Interpolate coverage separately to keep the empty
  // black clear colour from outlining branches, poles and roof edges.
  vec4 rearTap(vec2 uv) {
    vec2 grid = vec2(textureSize(rear,0));
    vec2 p = clamp(uv*grid-.5,vec2(0.),grid-1.001);
    ivec2 i = ivec2(p);
    vec2 t = fract(p);
    vec4 a=texelFetch(rear,i,0), b=texelFetch(rear,i+ivec2(1,0),0);
    vec4 c=texelFetch(rear,i+ivec2(0,1),0), d=texelFetch(rear,i+ivec2(1),0);
    vec4 mask=step(vec4(.001),vec4(a.a,b.a,c.a,d.a));
    vec4 w=vec4((1.-t.x)*(1.-t.y),t.x*(1.-t.y),(1.-t.x)*t.y,t.x*t.y)*mask;
    float fill=dot(w,vec4(1.));
    if(fill<.35) return vec4(0.);
    return (w.x*a+w.y*b+w.z*c+w.w*d)/fill;
  }
  void main(){
    vec2 q = vUV*2.-1.;
    vec2 uv = q*(.914 + .086*dot(q,q));
    vec3 right = normalize(vec3(back.z,0.,-back.x));
    vec3 up = cross(back,right);
    vec3 ray = normalize(back + .32492*(2.28*uv.x*right + uv.y*up));
    vec3 sky = carSky(vec3(ray.x,max(.015,ray.y),ray.z),.02);
    sky = mix(sky, uCarSky[1]*vec3(.68,.67,.67),storm*.92);
    vec3 light = uCarSky[1]*(1.-.39*storm);
    float ground = ray.y<-.001 ? (1.1/-ray.y) : 150.;
    vec3 groundTint = mix(vec3(.29),vec3(.72,.79,.86),snow);
    vec3 col = mix(groundTint*light,sky,smoothstep(-.044,.007,ray.y));
    float stopAt = min(ground,95.);
    if (!live && ground<70.) {
      vec2 p=eye.xz+ray.xz*ground;
      col*=.85+.22*smoothstep(1.,23.,ground)+.024*sin(dot(p,vec2(1.7,-2.1)));
    }
    if (live) {
      vec4 im = rearTap(vec2(.5-.5*uv.x,.5+.5*uv.y));
      if (im.a>.008) {
        stopAt = im.a*72.;
        col = im.rgb*vec3(.96,1.,1.02)*(1.-storm*.37);
      }
    } else {
      // Only a nearby, loaded vehicle can contribute. Its bounding radius,
      // height and paint come from the live body, never a lane guess.
      for (int i=0;i<4;i++) {
        vec4 c=nearCar[i];
        if (c.w<=0.) continue;
        vec3 delta = c.xyz-eye;
        float z = dot(delta.xz,ray.xz)/max(.01,dot(ray.xz,ray.xz));
        if (z<.1 || z>stopAt) continue;
        float x = length(delta.xz-z*ray.xz)/c.w;
        float h = (z*ray.y-delta.y)/carTint[i].w;
        float halfBody=1.-.27*smoothstep(.48,.95,h)-.12*smoothstep(.93,1.,h);
        if(h>.02 && h<1.-.11*x*x && x<halfBody){
          stopAt=z;
          vec3 body=carTint[i].rgb*light;
          float glass=smoothstep(.52,.63,h)*(1.-smoothstep(.85,.96,h));
          vec3 finish=mix(body*(.58+.42*(1.-x*x)),light*(.045+.23*h),glass);
          finish+=light*(.18*exp(-abs(h-.53)*18.)+.11*exp(-abs(h-.91)*26.));
          float bumper=smoothstep(.14,.26,h);
          col=mix(vec3(.022)*light,finish,bumper);
        }
      }
    }
    // Local roof and underside in metres. Only march over the lens pixels.
    float lo=.1;
    for(int i=0;i<14;i++){
      float r=1.5+float(i)*(1.55+float(i)*.405);
      if (lo>=stopAt-.2) break;
      r=min(r,stopAt);
      vec3 p=eye+r*ray;
      vec2 roof=streetCover(p.xz);
      if (p.y<roof.x && p.y>roof.y-.12) {
        float hi=r;
        for(int j=0;j<4;j++){
          float t=(hi+lo)*.5;
          vec3 b=eye+t*ray;
          vec2 h=streetCover(b.xz);
          if(b.y<h.x && b.y>h.y-.12) hi=t;
          else lo=t;
        }
        stopAt=hi;
        p=eye+ray*hi;
        vec2 st=vec2(dot(p.xz,vec2(.43,.36)),(p.y-roof.y)*.32);
        vec2 w=abs(fract(st)-.5);
        float win=1.-smoothstep(.19,.28,max(w.x,w.y));
        vec3 wall=mix(vec3(.54,.49,.43),vec3(.22,.23,.25),fract(roof.x*.27));
        col=light*mix(wall,vec3(.085,.12,.17),win*.82);
        break;
      }
      lo=r;
    }
    col=mix(col,sky,.68*smoothstep(29.,84.,stopAt));
    col*=vec3(.83,.91,.98)*(1.-.30*smoothstep(.67,1.,dot(q,q)));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function lens({vertices,side,texCoords}, car) {
  const pos = new Float32Array(vertices);
  const uv = texCoords ?? [.5,.5], ix=[];
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    if(!texCoords) uv.push(.5+.5*Math.cos(a),.5+.5*Math.sin(a));
    ix.push(0,i+1,1+(i+1)%16);
  }
  for(let i=2;i<pos.length;i+=3) pos[i]+=.002;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(ix);
  const rows=()=>({value:Array.from({length:4},()=>new THREE.Vector4(0,0,0,0))});
  const u={...COVER,...U, eye:{value:new THREE.Vector3()}, back:{value:new THREE.Vector3()},
    nearCar:rows(), carTint:rows(), rear:{value:null}, live:{value:false}, storm:{value:0}, snow:{value:0}};
  const m=new THREE.ShaderMaterial({name:'Driver lens',uniforms:u,fragmentShader:frag,vertexShader:`
    varying vec2 vUV;
    void main(){vUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `});
  const mesh=new THREE.Mesh(g,m);
  mesh.name='Driver lens '+side;
  mesh.userData.frames=0;
  const distances=new Float32Array(4), delta=new THREE.Vector3(), bounds=new THREE.Vector3();
  let next=0;
  function pose() {
    u.eye.value.fromArray(pos).applyMatrix4(mesh.matrixWorld);
    u.back.value.set(.31*side,-.068,1).transformDirection(mesh.matrixWorld);
    // The WebGPU lens intersects the car's contact plane. On a slope the
    // horizon in the mirror can be well above the world horizon.
    if (Number.isFinite(car.y)) {
      const m=mesh.matrixWorld.elements;
      const x=u.eye.value.x-car.x, y=u.eye.value.y-car.y, z=u.eye.value.z-car.z;
      mesh.userData.lensHeight=(m[4]*x+m[5]*y+m[6]*z)/Math.hypot(m[4],m[5],m[6]);
      mesh.userData.loose=car.offroad ?? 0;
    }
    u.storm.value=climate.rain+.74*climate.flakes;
    u.snow.value=climate.snow;
  }
  mesh.onBeforeRender=(renderer,scene)=>{
    pose();
    if(u.live.value || performance.now()<next) return;
    next=performance.now()+98;
    distances.fill(38*38);
    for(const entry of u.nearCar.value) entry.w=0;
    for(const o of scene.children){
      const carBody=o.userData.carState?.body;
      if (!carBody || !o.visible || o===car.mesh) continue;
      delta.subVectors(o.position,u.eye.value);
      const d=delta.lengthSq();
      if(d>38*38 || delta.dot(u.back.value)<.6*Math.sqrt(d)) continue;
      let slot=0;
      for(let j=1;j<4;j++) if(distances[j]>distances[slot]) slot=j;
      if(d>=distances[slot]) continue;
      const geo=carBody.geometry;
      if(!geo.boundingBox) geo.computeBoundingBox();
      geo.boundingBox.getSize(bounds);
      distances[slot]=d;
      const rgb=carBody.material.color;
      u.nearCar.value[slot].set(o.position.x,o.position.y,o.position.z,bounds.x*.48);
      u.carTint.value[slot].set(rgb.r,rgb.g,rgb.b,bounds.y);
    }
  };
  return { mesh,u,pose };
}
