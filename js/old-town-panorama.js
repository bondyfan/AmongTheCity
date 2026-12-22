import { setFarEdge } from './heightfog.js';
// Low detail blocks beyond the streamed streets, using only resident map tiles.
// Draw in metres relative to the square, so window coordinates stay precise.
import * as THREE from 'three';
import { hash2 } from './landmarkskit.js';

const X = -95620, Z = -6180;
const material = () => new THREE.ShaderMaterial({
  uniforms: { air:{value:new THREE.Color()}, night:{value:0}, edge:{value:400}, blend:{value:1} },
  vertexShader: `
    attribute float seed;
    varying float tone;
    varying vec3 p;
    void main() {
      p = position;
      tone = seed;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    uniform vec3 air;
    uniform float night, edge, blend;
    varying float tone;
    varying vec3 p;
    float hash(vec2 p) {
      vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    void main() {

      float d = max(abs(p.x),abs(p.z));
      if (d < edge*.80) discard;
      float far = smoothstep(450.,2400.,d);
      vec3 col, light=vec3(0.);
      if(tone<0.) {
        col = p.y < 185.5 ? vec3(.12,.19,.25) : vec3(.13,.14,.095);
        col *= mix(1.,.049,night);
      } else if(tone>1.) {
        col=mix(vec3(.12,.048,.025),vec3(.33,.096,.045),fract(tone));
        col*=mix(1.,.044,night);
      } else {
        vec2 q=vec2(dot(p.xz,vec2(.82,.71))*.33,p.y*.295);
        float h=hash(floor(q)+floor(tone*100.));
        vec2 f=abs(fract(q)-.5);
        vec2 w=clamp(fwidth(q),.025,.6);
        vec2 aperture=1.-smoothstep(vec2(.18,.28)-w*.4,vec2(.18,.28)+w*.6,f);
        float pane=aperture.x*aperture.y;
        col=vec3(.34,.26,.18)*(.46+.46*tone)*(1.-.56*pane);
        col*=mix(1.,.057,night);
        light=vec3(.39,.17,.047)*night*smoothstep(.57,.98,h)*pane;
      }
      float fade=blend*smoothstep(edge*.80,edge*.94,d)*(1.-smoothstep(1650.,2370.,d));
      col=mix(col,air,(.32+.49*far)*(1.-.45*night));
      gl_FragColor=vec4(mix(air,col+light*(1.-.65*far),fade),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

// In each parcel the longest wall sets the ridge. Avoid filling a whole
// courtyard with a single box. No changes to the playable building or terrain.
function block(f, terrain, tri) {
  let length=0, x,z,u,v;
  for(let i=0;i<f.o.length;i++){
    const [a,b]=f.o[i], [c,d]=f.o[(i+1)%f.o.length];
    const l=Math.hypot(c-a,d-b);
    if(l>length) { length=l; x=(a+c)*.5; z=(b+d)*.5; u=(c-a)/l; v=(d-b)/l; }
  }
  if(length<4 || !terrain.ready(x,z))return;
  const y=terrain.heightAt(x,z), a=Math.min(32,length*.56), b=Math.min(9,a*.77);
  x-=X; z-=Z;
  const noise=hash2(x,z);
  const h=y+Math.min(f.h,38), r=f.r==='flat'?0:Math.min(b*.72,6);
  const p=(s,t,k)=>[x+u*s-v*t,k,z+v*s+u*t];
  const base=[p(-a,-b,y-7),p(-a,b,y-7),p(a,b,y-7),p(a,-b,y-7)];
  const e=base.map(([x,_,z])=>[x,h,z]);
  const l=p(-a+r,0,h+r), m=p(a-r,0,h+r);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    tri(base[i],base[j],e[j],noise);
    tri(base[i],e[j],e[i],noise);
    tri(e[i],e[j],i<2?l:m,1.01+noise*.9);
  }
  tri(e[1],m,l,1.01+noise*.9);
  tri(e[3],l,m,1.09+noise*.9);
}

export function panorama(scene, world) {
  const pos=[], seeds=[], seen=new Set(), t=world.terrain;
  const tri=(a,b,c,h)=>{pos.push(...a,...b,...c);seeds.push(h,h,h);};
  let row=-19, mesh;
  function collect(j) {
    for(let i=-19;i<=19;i++){
      const x=X+120*i,z=Z+120*j;
      const d=Math.hypot(i,j)*120;
      if(d<120||d>2350)continue;
      const key=Math.floor(x/120)+','+Math.floor(z/120);
      const features=world.city.chunkIndex.get(key)?.buildings;
      for(const f of features??[]) {
        if(f.h<6 || !f.o || seen.has(f)) continue;
        seen.add(f);
        if(d>1290 && hash2(...f.o[0])<.54)continue;
        block(f,t,tri);
      }
      const point=(a,b)=>{
        const h=t.ready(x+a,z+b) ? t.heightAt(x+a,z+b) : 187;
        return [i*120+a,Math.max(h,180)-3,j*120+b];
      };
      for(let a=0;a<120;a+=40)for(let b=0;b<120;b+=40){
        const p=point(a,b),q=point(a,b+40),r=point(a+40,b+40),s=point(a+40,b);
        tri(p,q,r,-1);tri(p,r,s,-1);
      }
    }
  }
  return {
    update(night,blend) {
      if(!mesh){
        collect(row++);
        if(row<=19)return;
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('seed',new THREE.Float32BufferAttribute(seeds,1));
        pos.length=seeds.length=0; seen.clear();
        mesh=new THREE.Mesh(geo,material());
        mesh.position.set(X,0,Z);
        mesh.name='Staré Město / panorama';
        scene.add(mesh);
      }
      mesh.visible=blend>.1;
      const u=mesh.material.uniforms;
      u.air.value.copy(scene.fog.color); u.night.value=night;
      const radius=Math.min(410,scene.fog.far*.73);
      if(blend>.1)setFarEdge(X,Z,radius*.81,radius*1.14,true);
      u.edge.value=radius; u.blend.value=blend;
    },
    dispose(){
      if(mesh){ mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
    },
  };
}
