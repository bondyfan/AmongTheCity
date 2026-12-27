// One shared species atlas. The distant sample represents the outline of
// a stand (including the dark understory), never a collidable trunk.
import * as THREE from 'three';
import { TREE_U, IMP_COLS, IMP_ROWS, IMP_LEAF0, IMP_WOOD1, IMP_AO_MAX } from './treeshader.js';
import { TREE_SNOW } from './tree-snow.js';
import { SP, rnd, treeSpec, crownColor } from './treeshapes.js';
import { CHUNK } from './config.js';
import { treeRoads, inTreeRoad } from './tree-roads.js';

export function seed(i,j) {
  let a = Math.imul(i,0x27d4eb2d) ^ Math.imul(j,0x165667b1);
  a = Math.imul(a^(a>>>13),0x85ebca6b);
  return ((a^(a>>>16))>>>0)%1000003;
}

export function standMaterial(uniforms, horizon) {
  const mat = new THREE.MeshLambertMaterial();
  if (horizon) mat.defines = { ATC_NO_EDGE: 1 };
  mat.customProgramCacheKey = () => 'atc-stand-'+Number(horizon);
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,TREE_U,uniforms);
    const head = `
      uniform vec4 uWoodRing;
      uniform vec4 uWoodRange;
      varying vec3 vWood;
      varying vec3 vStand;
      varying vec2 vLocal;
      varying float vShare;
    `;
    shader.vertexShader = head + `
      uniform vec4 uTreeImpCell[${IMP_COLS*IMP_ROWS}];
      attribute vec4 aPlace;
      attribute vec3 aShape;
      attribute vec3 aTint;
    ` + shader.vertexShader.replace('#include <project_vertex>',`
      vec4 mvPosition = modelViewMatrix * vec4(aPlace.xyz,1.);
      vec2 world = modelMatrix[3].xz+aPlace.xz;
      vec2 delta = abs(world-uWoodRing.xy);
      float d = length(world-cameraPosition.xz);
      float cell = aShape.y;
      vec4 frame = uTreeImpCell[int(cell+.5)];
      vLocal = uv;
      vWood = aTint;
      vStand = vec3((vec2(mod(cell,${IMP_COLS}.),floor(cell/${IMP_COLS}.))+uv)/vec2(${IMP_COLS}.,${IMP_ROWS}.),aShape.z);
      float width = aShape.x;
      float height = aPlace.w;
      // The quad includes the atlas border. A shrub begins just below
      // its foot, and a stand has a continuous dark base on slopes.
      float base = .5*height;
      float halfH = height * frame.x * .54;
      ${horizon ? `
        float edge=max(delta.x,delta.y);
        vShare = smoothstep(uWoodRing.z,uWoodRing.w,edge) *
          (1.-smoothstep(.82*uWoodRange.x,uWoodRange.x,d));
        halfH = height * .78;
        base = height*.39;
      ` : `
        float limit = uWoodRange.y * min(1.,.51+height*.37);
        vShare = 1.-smoothstep(.73*limit,limit,d);
        halfH = height * frame.x * .54;
        base += height * .54 * frame.y;
      `}
      mvPosition.xy += vec2(position.x*width*frame.x,base + position.y*halfH);
      gl_Position = vShare<.001 ? vec4(2.,2.,2.,1.) : projectionMatrix*mvPosition;
    `);
    shader.fragmentShader = head + `
      uniform sampler2D uTreeImp;
      uniform float uTreeImpLod;
      uniform vec4 uWeather;
      vec3 woodNormal;
      ${TREE_SNOW}
    ` + shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 tc = vStand.xy;
      vec2 px = tc*vec2(textureSize(uTreeImp,0));
      vec2 dx=dFdx(px), dy=dFdy(px);
      float lod=clamp(.5*log2(max(.001,max(dot(dx,dx),dot(dy,dy)))),0.,uTreeImpLod);
      vec4 atlas=textureLod(uTreeImp,tc,lod);
      float cover=atlas.a*(1.+.18*lod);
      float foot=0.;
      ${horizon ? `
        // Carry the foot down into the far ground, even under thin crowns.
        float margin = abs(vLocal.x-.5);
        foot = (1.-smoothstep(.21,.49,vLocal.y))*(1.-smoothstep(.18,.34,margin));
        cover = max(cover,foot);
      ` : ''}
      float dither=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if (cover < .47 || dither>vShare) discard;
      vec3 packedTree=atlas.rgb/max(.004,atlas.a);
      vec2 n=clamp(packedTree.rg*2.-1.,-1.,1.);
      woodNormal=normalize(vec3(n,sqrt(max(.05,1.-dot(n,n)))));
      float density = max(0.,packedTree.b-${IMP_LEAF0})*${IMP_AO_MAX/(1-IMP_LEAF0)};
      float light = mix(clamp(density,.48,1.3),.43,foot)*mix(.48,1.09,smoothstep(.12,.79,vLocal.y));
      vec3 leaf=mix(vWood,vWood.g*vec3(1.35,.76,.14),uWeather.z*vStand.z);
      diffuseColor.rgb=leaf*light*(1.-uWeather.y*.18);
      if (uWeather.x > .001) {
        float foliage=smoothstep(${IMP_WOOD1},${IMP_LEAF0},packedTree.b);
        float shade=mix(.65,density,foliage);
        float shelf=min(1.,packedTree.b/${IMP_WOOD1});
        float loadK=treeLoad(foliage,woodNormal.y,shelf,shade,uWeather.x);
        // Never coat the synthetic fill below the distant tree line.
        diffuseColor.rgb=treePowder(diffuseColor.rgb,loadK*(1.-foot),shade,uWeather.x);
      }
    `).replace('#include <normal_fragment_begin>',`
       #include <normal_fragment_begin>
       normal=${horizon?'normalize(mix(woodNormal,vec3(0.,.26,.97),.52))':'woodNormal'};
    `);
  };
  return mat;
}

export function standMesh(items,material,x0,z0,size) {
  if (!items.length) return null;
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2,2);
  g.setIndex(quad.index);
  for (const [k,v] of Object.entries(quad.attributes)) g.setAttribute(k,v);
  const buffer=new THREE.InstancedInterleavedBuffer(new Float32Array(items),10);
  g.instanceCount = items.length/10;
  for(const [name,n,start] of [['aPlace',4,0],['aShape',3,4],['aTint',3,7]])
    g.setAttribute(name,new THREE.InterleavedBufferAttribute(buffer,n,start));
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<items.length;i+=10) {
    lo=Math.min(lo,items[i+1]-items[i+3]*.5);
    hi=Math.max(hi,items[i+1]+items[i+3]*1.3);
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(size/2,(lo+hi)/2,size/2),
    Math.hypot(size*.71+32,(hi-lo)/2));
  const mesh = new THREE.Mesh(g,material);
  mesh.position.set(x0,0,z0);mesh.matrixAutoUpdate=false;mesh.updateMatrix();
  mesh.name='stand';mesh.receiveShadow=false;
  return mesh;
}

// Take the dominant sample of a small patch. Separate coverage from height
// so a hedge stays narrow and a solid wood gets an overlapping outline.
export function* distant(world,x0,z0,size,island,step) {
  const {terrain,canopy}=world;
  const out=[], spec={}, color=new THREE.Color();
  const plans=new Map(), stand={stand:true};
  const N=size/step,neutral=new THREE.Color(.073,.128,.057);
  for(let j=0;j<N;j++) {
    for(let i=0;i<N;i++) {
      const id=seed(x0/step+i,z0/step+j);
      const x=x0+(i+.17+.66*rnd(id,3))*step,z=z0+(j+.17+.66*rnd(id,4))*step;
      const r=step*.24;
      let h=0, trees=0;
      for(let k=0;k<4;k++){
        const a=canopy.heightAt(x+(k&1?r:-r),z+(k&2?r:-r));
        if (a>=3 && a<=36) { h=Math.max(h,a);trees++; }
      }
      if(!trees)continue;
      const y=terrain.heightAt(x,z);
      if(island && y<1.35)continue;
      const cx=Math.floor(x/CHUNK),cz=Math.floor(z/CHUNK),key=cx+','+cz;
      const cell=world.city.chunkIndex.get(key);
      if(cell?.buildings?.length>5 || cell?.roads?.some(r=>r._runway))continue;
      const slope=Math.min(1,Math.abs(terrain.heightAt(x+7,z)-y)/7);
      treeSpec({seed:id,x,z,wild:true,forest:true,h},h,spec);
      crownColor(spec,color);
      const conifer=spec.sp===SP.SPRUCE || spec.sp===SP.PINE;
      // A palm reading describes a whole clump here. Use the local coastal
      // canopy as its base and let individual fronds resolve closer in.
      const sp=spec.sp===SP.PALM?SP.CHESTNUT:spec.sp;
      const height=spec.h*(.83+.24*rnd(id,8))*(1-slope*.13);
      const radius=Math.min(.94*step, spec.rx*.52+step*(.15+.088*trees)*(.86+.31*rnd(id,6)));
      if(world.antiStrike?.paved?.(x,z,radius))continue;
      if(!plans.has(key))plans.set(key,treeRoads(world.city,cx,cz));
      const plan=plans.get(key);
      if(plan){
        stand.x=x;stand.z=z;stand.height=height;stand.radius=radius;stand.base=y-1.6;
        if(inTreeRoad(plan,stand,spec,terrain,terrain))continue;
      }
      const shade=(.77+.22*rnd(id,2))*(1-.24*slope);
      color.lerp(neutral,.6).multiplyScalar(shade);
      color.b+=.019;
      out.push(x-x0,y-1.6,z-z0,height,radius,sp*2+spec.variant,Number(!conifer),color.r,color.g,color.b);
    }
    if(j%5===4)yield;
  }
  return out;
}
