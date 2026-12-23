import { setFarEdge } from './heightfog.js';
import { squareDaylight } from './landmarks-tyn-daylight.js';
import { riverbank } from './landmarks-tyn-riverbank.js';
// Low detail blocks beyond the streamed streets, using only resident map tiles.
// Draw in metres relative to the square, so window coordinates stay precise.
import * as THREE from 'three';
import { hash2 } from './landmarkskit.js';

const X = -95620, Z = -6180;
const material = () => new THREE.ShaderMaterial({
  uniforms: { air:{value:new THREE.Color()}, night:{value:0}, edge:{value:400}, blend:{value:1},
    daylight:{value:0}, sun:{value:new THREE.Vector3()} },
  vertexShader: `
    attribute float seed;
    attribute vec3 bankNormal;
    varying float tone;
    varying vec3 p, slope;
    void main() {
      p = position;
      slope = bankNormal;
      tone = seed;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    uniform vec3 air, sun;
    uniform float night, edge, blend, daylight;
    varying float tone;
    varying vec3 p, slope;
    float hash(vec2 p) {
      vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float grain(vec2 q){
      vec2 i=floor(q), f=fract(q);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                 mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
    }
    void main() {

      float d = max(abs(p.x),abs(p.z));
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      if (d < edge*mix(.80,.847,daylight)) discard;
      float far = smoothstep(450.,2400.,d);
      vec3 col, light=vec3(0.);
      if(tone<0.) {
        float mottling=grain(p.xz*.043), fleck=grain((p.xz+vec2(.5,.8)*p.y)*.36);
        if(tone < -5.5)col=vec3(.29,.223,.159)*(.79+.32*fleck);
        else if(tone < -4.05) {
          // Break up silhouettes in world space so the fine detail tracks
          // the moving view, even on the far side of the river.
          vec2 uv=p.xz+vec2(.81,-.68)*p.y;
          float cluster=grain(uv*.57);
          float twig=grain(uv*1.28);
          float leaf=.4*cluster+.36*fleck+.24*twig;
          float rim=length(slope.xz)-.22*abs(slope.y);
          if(rim>.74+.45*leaf)discard;
          n=normalize(slope+vec3(cluster-.5,leaf-.35,twig-.5)*1.48);
          float green=.50*fract(-tone)+.26*mottling+.24*cluster;
          col=mix(vec3(.012,.036,.015),vec3(.125,.174,.039),green);
          col*=(.15+1.6*leaf)*(.39+.61*smoothstep(-.32,.56,slope.y));
        } else if(tone < -2.5) {
          col=mix(vec3(.043,.079,.023),vec3(.157,.162,.065),mottling);
          col*=(.64+.65*fleck)*(tone < -3.5 ? .47 : 1.);
        } else if(tone < -1.5) {
          float ripples=grain(p.xz*vec2(.15,1.43));
          col=mix(vec3(.036,.103,.119),vec3(.17,.24,.286),.29*mottling+.56*ripples);
        } else col=mix(vec3(.075,.067,.056),vec3(.185,.156,.118),mottling)*(.75+.43*fleck);
        col *= mix(1.,.049,night);
      } else if(tone>1.) {
        float tile=fract(tone);
        col=mix(vec3(.123,.038,.017),vec3(.394,.105,.041),tile);
        if (tone>2.)col=mix(vec3(.065,.073,.09),vec3(.237,.219,.18),tile);
        col*=.8+.32*grain(p.xz*.34);
        col*=mix(1.,.044,night);
      } else {
        vec2 along=normalize(vec2(n.z,-n.x)+.0001);
        vec2 q=vec2(dot(p.xz,along)*(.28+.09*tone),p.y*(.257+.046*tone));
        float h=hash(floor(q)+floor(tone*100.));
        vec2 f=abs(fract(q)-.5);
        vec2 w=clamp(fwidth(q),.025,.6);
        vec2 aperture=1.-smoothstep(vec2(.18,.28)-w*.4,vec2(.18,.28)+w*.6,f);
        float pane=aperture.x*aperture.y;
        vec3 plaster=mix(vec3(.37,.256,.139),vec3(.55,.454,.31),tone);
        if(tone<.24)plaster=mix(vec3(.19,.178,.14),vec3(.39,.412,.355),tone*4.);
        float ledge=smoothstep(.33-w.y*.3,.43+w.y*.3,f.y);
        col=plaster*(1.-(.58+.26*h)*pane)*(.99-.16*ledge);
        col*=mix(1.,.057,night);
        light=vec3(.39,.17,.047)*night*smoothstep(.57,.98,h)*pane;
      }
      // The remote roof planes catch the same side light as the tiled
      // roofs nearby. Give each street a shaded side down to the cornice.
      float incidence=max(dot(n,sun),0.);
      vec3 lit=vec3(.39,.46,.58)+vec3(1.3,1.115,.87)*incidence;
      if(tone<0. && tone>-2.5)lit=vec3(.70,.78,.85);
      col*=mix(vec3(1.),lit,daylight);
      // Start the overlap at the colour of the distant roof. Fading from
      // sky colour here left a bright seam between the two runs of houses.
      float enter=mix(smoothstep(edge*.80,edge*.94,d),1.,daylight);
      float fade=blend*enter*(1.-smoothstep(1650.,2370.,d));
      float veil=mix(.32+.49*far,.07+.50*far,daylight);
      if(tone<0.)veil*=1.-.39*daylight;
      col=mix(col,air,veil*(1.-.45*night));
      gl_FragColor=vec4(mix(air,col+light*(1.-.65*far),fade),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

// In each parcel the longest wall sets the ridge. Avoid filling a whole
// courtyard with a single box. No changes to the playable building or terrain.
export function panoramaBlock(f, terrain, tri) {
  let length=0, x,z,u,v;
  for(let i=0;i<f.o.length;i++){
    const [a,b]=f.o[i], [c,d]=f.o[(i+1)%f.o.length];
    const l=Math.hypot(c-a,d-b);
    if(l>length) { length=l; x=(a+c)*.5; z=(b+d)*.5; u=(c-a)/l; v=(d-b)/l; }
  }
  if(length<4)return;
  // The longest wall sits on the edge of the lot. The building extends
  // into the lot and should not sit halfway across the road or the river.
  let span=0;
  for(const [px,pz] of f.o) {
    const side=(pz-z)*u-(px-x)*v;
    if(Math.abs(side)>Math.abs(span))span=side;
  }
  if(Math.abs(span)<1)return;
  const a=Math.min(32,length*.5), b=Math.min(9,a,Math.abs(span)*.5);
  x-=v*b*Math.sign(span); z+=u*b*Math.sign(span);
  if(!terrain.ready(x,z))return;
  const y=terrain.heightAt(x,z);
  x-=X; z-=Z;
  const noise=hash2(x,z);
  const h=y+Math.min(f.h,38), r=f.r==='flat'?0:Math.max(0,Math.min(f.rh||b*.72,7));
  const roof=(r===0||hash2(x,z,36)<.12?2.01:1.01)+.92*hash2(x,z,71);
  const p=(s,t,k)=>[x+u*s-v*t,k,z+v*s+u*t];
  const base=[p(-a,-b,y-7),p(-a,b,y-7),p(a,b,y-7),p(a,-b,y-7)];
  const e=base.map(([x,_,z])=>[x,h,z]);
  const inset=Math.min(.92*a,b,r);
  const l=p(-a+inset,0,h+r), m=p(a-inset,0,h+r);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    tri(base[i],base[j],e[j],noise);
    tri(base[i],e[j],e[i],noise);
    if(r>0)tri(e[i],e[j],i<2?l:m,roof);
  }
  if(!r) {
    tri(e[0],e[1],e[2],roof);
    tri(e[2],e[3],e[0],roof);
    return;
  }
  // Complete the two long planes from opposite corners of the eaves.
  tri(e[2],m,l,roof);
  tri(e[0],l,m,roof);
}

export function panorama(scene, world) {
  const daylight = squareDaylight(scene);
  const pos=[], seeds=[], slopes=[], seen=new Set(), t=world.terrain;
  const tri=(a,b,c,h)=>{
    if(a.length===6) {
      for(const v of [a,b,c]) {
        pos.push(v[0],v[1],v[2]);
        slopes.push(Math.round(127*v[3]),Math.round(127*v[4]),Math.round(127*v[5]));
      }
    } else {
      pos.push(...a,...b,...c);
      slopes.push(0,0,0,0,0,0,0,0,0);
    }
    seeds.push(h,h,h);
  };
  let ground=riverbank(world,X,Z,tri);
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
        panoramaBlock(f,t,tri);
      }
      ground(x,z);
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
        geo.setAttribute('bankNormal',new THREE.Int8BufferAttribute(slopes,3,true));
        pos.length=seeds.length=slopes.length=0; seen.clear();
        ground=null;
        mesh=new THREE.Mesh(geo,material());
        mesh.position.set(X,0,Z);
        mesh.name='Staré Město / panorama';
        scene.add(mesh);
      }
      mesh.visible=blend>.1;
      const u=mesh.material.uniforms;
      u.air.value.copy(scene.fog.color); u.night.value=night;
      const clear=daylight(night,blend,u.sun.value);
      u.daylight.value=clear;
      // Preserve the actual streets further out when they are resident.
      const radius=Math.min(410+87*clear,scene.fog.far*(.73+.055*clear));
      if(blend>.1)setFarEdge(X,Z,radius*(.81+.043*clear),radius*(1.14-.282*clear),true);
      u.edge.value=radius; u.blend.value=blend;
    },
    dispose(){
      if(mesh){ mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
    },
  };
}
