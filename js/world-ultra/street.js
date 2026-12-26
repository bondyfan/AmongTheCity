import { RepeatWrapping, TextureLoader } from 'three';
import { CHUNK } from '../config.js';
import { STONE } from '../miru-material.js';
import { brozanskaChunks } from '../brozanska-ultra/street.js';
import { avenueChunks } from '../miru-ultra/materials.js';

// Work in the road builder's coordinates. The centre of a junction has
// no wear channel. Its asphalt still shares the repair and aggregate maps
// with all the approaches. Negative wear is reserved for airport surfaces.
const finish = /* glsl */ `
  float streetType = floor(vSurf+.5);
  vec2 stepX = dFdx(vWorldXZ), stepY = dFdy(vWorldXZ);
  vec2 verge = vec2(vUv.x*256., (vUv.y-.5)*16.);
  vec2 px = max(fwidth(verge),vec2(.001));
  vec2 footprint = abs(stepX)+abs(stepY);
  float nearEye = 1.-smoothstep(32.,63.,length(vViewPosition));
  float closeUp = 1.-smoothstep(.028,.16,max(footprint.x,footprint.y));
  float response = nearEye*(1.-stoneK);
  vec2 relief = vec2(0.);
  float polish = 0.;
  bool asphalt = streetType==6. && vUv.y>=0.;
  bool paint = streetType==11. && vUv.y>.99;
  bool slabs = streetType==12. && vUv.y>=.49;
  bool lip = streetType==7. && vUv.y>.05 && vUv.y<.45;
  bool fence = streetType==7. && vUv.y>.55;
  if (response>.001 && (asphalt || paint || slabs || lip || fence)) {
    // All map frequencies and the rotated second sample repeat over
    // 4800 metres, independent of which worker compressed the vertices.
    vec2 p = vWorldXZ;
    vec4 chip = textureGrad(uStreetGrit,p*.59,stepX*.59,stepY*.59);
    float grain = chip.r-.52;
    relief = (chip.gb-.5)*closeUp;
    if (asphalt || paint) {
      vec2 span = vec2(32.,16.);
      vec4 cut = textureGrad(uStreetCuts,(p+.024*(chip.gb-.5))/span,stepX/span,stepY/span);
      vec2 f = vec2(-.29,.29);
      grain += .59*(textureGrad(uStreetGrit,p.yx*f,stepX.yx*f,stepY.yx*f).r-.52);
      float age = textureGrad(uStreetGrit,p/24.,stepX/24.,stepY/24.).r;
      float tar = clamp(.94*cut.g+1.22*cut.b,0.,1.);
      float repair = cut.r*smoothstep(.28,.65,age);
      float pits = (1.-chip.a)*closeUp;
      if (asphalt) {
        float lane = abs(fract((vUv.x-.25)*16.)-.5);
        float wheels = vUv.y*exp(-91.*(lane-.255)*(lane-.255));
        float spill = smoothstep(.47,.95,vUv.y)*exp(-160.*lane*lane);
        float shoulder = min(vAcross,1.-vAcross);
        float rinse = smoothstep(.014,.027,shoulder)*(1.-smoothstep(.027,.051,shoulder))*smoothstep(.01,.26,vUv.y);
        vec3 base = mix(vec3(.128,.125,.121),vec3(.071,.072,.076),repair);
        base *= (.84+.31*age)*(1.-.19*wheels-.14*spill-.48*tar-.39*pits);
        base *= max(.24,1.+grain*(1.08-.23*wheels)+.51*max(0.,grain));
        base *= 1.-.34*gutter-.13*rinse;
        base += vec3(.083,.068,.042)*rinse*smoothstep(.14,.43,grain);
        diffuseColor.rgb = mix(diffuseColor.rgb,base,.83*response);
        polish = .16*wheels+.14*repair+.27*tar;
      } else {
        diffuseColor.rgb *= 1.+response*(.54*grain-.47*tar-.46*pits);
      }
    } else if (slabs) {
      // A 128 m U wrap contains an integer number of courses.
      vec2 size = vec2(.32,.185);
      vec2 st = verge/size;
      st.x += .5*mod(floor(st.y),2.);
      vec2 rim = (.5-abs(fract(st)-.5))*size;
      vec2 seam = clamp((.0035+.5*px-rim)/px,vec2(0.),min(vec2(1.),.007/px));
      float joint = max(seam.x,seam.y);
      float wear = atcHash(mod(floor(st),vec2(400.,128.)));
      float border = 1.-smoothstep(.03,.24,verge.y);
      vec3 block = mix(vec3(.225,.216,.20),vec3(.348,.326,.298),wear);
      block *= 1.+grain*.51-.53*joint-.29*border;
      diffuseColor.rgb = mix(diffuseColor.rgb,block,.82*response*closeUp);
    } else if (fence) {
      float run = fract(vUv.x*4.)*16.-.25;
      float board = run*8.;
      float width = max(.001,px.x*2.);
      float joint = abs(fract(board+.5)-.5);
      float slat = clamp((.035+.5*width-joint)/width,0.,min(1.,.07/width));
      float knot = atcHash(vec2(mod(floor(board),128.),11.));
      float damp = 1.-smoothstep(.6,.76,vUv.y);
      float shade = 1.+.2*grain-.39*damp+step(.75,vUv.x)*(.31*knot-.14-.5*slat);
      diffuseColor.rgb *= mix(1.,shade,response*(1.-smoothstep(.29,.92,width)));
    } else {
      float wash = 1.-smoothstep(.1,.2,vUv.y);
      float block = atcHash(vec2(mod(floor(verge.x),128.),17.));
      diffuseColor.rgb *= 1.+response*(.57*grain+.27*(block-.5)-.27*wash);
      float slot = abs(mod(verge.x+8.,32.)-16.);
      float inlet = (1.-smoothstep(.22,.25,slot))*(1.-smoothstep(.154,.18,vUv.y));
      float rib = smoothstep(.33,.46,abs(fract(slot*18.)-.5));
      diffuseColor.rgb *= 1.-response*inlet*(.88-.37*rib);
    }
  }`;

export function finishStreet(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    if (surf==11. && uv.y>.99) transformed.y += (uv.x-.5)/length(modelMatrix[1].xyz);`);
  shader.fragmentShader = 'uniform sampler2D uStreetGrit, uStreetCuts;\n' + shader.fragmentShader
    .replace(STONE, STONE + finish)
    .replace('#include <lights_physical_fragment>', `
      float amount = response*(1.-snowK)*(1.-filmK);
      normal = normalize(normal + mat3(viewMatrix)*vec3(relief.x,0.,relief.y)*amount*.32);
      roughnessFactor = max(.16,roughnessFactor-amount*polish*(1.-wetK));
      #include <lights_physical_fragment>`);
}

export function streetLayer(renderer) {
  const loader = new TextureLoader(), variants = new Map(), bindings = new Map();
  const owners = new Set();
  let cellX, cellZ, scan = -Infinity;
  const uniforms = {uStreetGrit:{value:null}, uStreetCuts:{value:null}};
  let disposed = false;
  function load(name, slot) {
    loader.load('/assets/brozanska-ultra/street/'+name+'.png', map => {
      if (disposed) return map.dispose();
      map.flipY = false;
      map.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
      map.wrapS = map.wrapT = RepeatWrapping;
      slot.value = map;
    });
  }
  load('grit',uniforms.uStreetGrit);
  load('repairs',uniforms.uStreetCuts);

  function drop(mesh, item) {
    const {source,entry} = item;
    if (mesh.material===entry.mat) mesh.material = source;
    if (!--entry.refs) {
      entry.mat.dispose();
      variants.delete(source);
    }
    bindings.delete(mesh);
  }
  function bind(mesh,key,group) {
    const source = mesh.material;
    let entry = variants.get(source);
    if (!entry) {
      const mat = source.clone();
      mat.defines = { ...source.defines };
      delete mat.userData.streetSurface;
      mat.name = 'world-ultra:asphalt';
      mat.userData.roadMaps = { grit:uniforms.uStreetGrit, repairs:uniforms.uStreetCuts };
      mat.customProgramCacheKey = () => source.customProgramCacheKey()+'-street-ultra';
      mat.onBeforeCompile = (shader,renderer) => {
        source.onBeforeCompile.call(mat,shader,renderer);
        finishStreet(shader,uniforms);
      };
      entry = {mat,refs:0};
      variants.set(source,entry);
    }
    entry.refs++;
    bindings.set(mesh,{key,group,source,entry});
    mesh.material = entry.mat;
  }
  return {
    update({camera,world,now=0},bro,mir) {
      if (disposed || !uniforms.uStreetGrit.value || !uniforms.uStreetCuts.value) return;
      const {x,z} = camera.position, i = Math.floor(x/CHUNK), j = Math.floor(z/CHUNK);
      const local = key => (bro && brozanskaChunks.includes(key)) || (mir && avenueChunks.includes(key));
      if (i!==cellX || j!==cellZ || now>=scan) {
        cellX=i;
        cellZ=j;
        scan=now+350;
        owners.clear();
        for (let a=i-1;a<=i+1;a++) for (let b=j-1;b<=j+1;b++) {
          const key=a+','+b, cell=world.city?.chunkIndex?.get(key);
          owners.add(key);
          if (!cell) continue;
          // A ribbon is owned by its first vertex, sometimes kilometres
          // away. Use the same cell references as the far-road streamer.
          for (const list of [cell.roads,cell.barriers]) for (const f of list ?? [])
            if (f._home && !f._runway) owners.add(f._home);
        }
      }
      for (const [mesh,item] of bindings) {
        const {key,group} = item;
        if ((world.built.get(key)!==group && world._farRibbons?.get(key)!==group) ||
            mesh.parent!==group || mesh.material!==item.entry.mat || local(key) ||
            (!owners.has(key) && (Math.abs(group.position.x-x)>CHUNK*2 || Math.abs(group.position.z-z)>CHUNK*2)))
          drop(mesh,item);
      }
      for (const key of owners) {
        const group = world._farRibbons?.get(key) ?? world.built.get(key);
        if (!group || local(key)) continue;
        for (const mesh of group.children) {
          if (mesh.material?.userData?.streetSurface && !bindings.has(mesh)) bind(mesh,key,group);
        }
      }
      return bindings.size;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const [mesh,item] of bindings) drop(mesh,item);
      for (const u of Object.values(uniforms)) u.value?.dispose();
    },
  };
}
