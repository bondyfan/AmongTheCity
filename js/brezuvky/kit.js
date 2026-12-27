import * as T from 'three';
import { InstanceWalls } from '../model-damage/instances.js';

function gable() {
  const shape=new T.Shape();
  shape.moveTo(-.5,0); shape.lineTo(.5,0); shape.lineTo(0,1); shape.closePath();
  return new T.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false}).translate(0,0,-.5);
}

export function canvasMap(w,h,paint) {
  const canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

// Wall, timber, standing seam, stone setts and the runners are drawn locally.
// Each batch shares both its geometry and its paint across the whole site.
function finish(kind) {
  let seed=814;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  return canvasMap(512,512,(g,w,h)=>{
    g.fillStyle='#eeeeee'; g.fillRect(0,0,w,h);
    if (kind==='paver') {
      g.fillStyle='#898989'; g.fillRect(0,0,w,h);
      for (let j=0;j<20;j++) for(let i=-1;i<12;i++){
        const v=192+rand()*53;
        g.fillStyle='rgb('+v+','+v+','+v+')';
        g.fillRect((i+j%2*.5)*w/12,j*h/20,w/12-1.6,h/20-1.9);
      }
    }
    if (kind==='seam') for (let j=0;j<w;j+=16) {
      g.fillStyle='#999999';g.fillRect(j,0,1.8,h);
      g.fillStyle='white';g.fillRect(j+2,0,1,h);
    }
    if (kind==='wood') for(let i=0;i<1100;i++) {
      g.fillStyle='rgba(55,31,20,'+rand()*.21+')';
      g.fillRect(rand()*600-90,rand()*h,rand()*170,1+rand()*3);
    }
    if (kind==='felt') {
      for (let i=0;i<w;i+=3) {
        g.fillStyle='#c2c2c2';g.fillRect(i,0,1,h);
      }
      for(const x of [3,11,w-11,w-3]) {g.fillStyle='#909490';g.fillRect(x,0,2,h);}
    }
    const a=g.getImageData(0,0,w,h);
    for(let i=0;i<a.data.length;i+=4) {
      const v=(rand()-.5)*(kind==='lawn'?130:kind==='felt'?115:kind==='wall'?28:38);
      for(let j=0;j<3;j++) a.data[i+j]+=v;
    }
    g.putImageData(a,0,0);
  });
}

export function kit(group,damage) {
  const walls=damage && new InstanceWalls(group,damage,'hotel');
  const batches=new Map(), maps=new Map(), solids=[], night={value:0};
  const white=new T.Color(), q=new T.Quaternion(), axis=new T.Vector3(0,1,0);
  const objects=[];
  function part(shape,kind,color,x,y,z,w,h,d,rot,target) {
    const key=shape+'/'+kind;
    if (!batches.has(key)) batches.set(key,{shape,kind,list:[]});
    const turn=rot?.isQuaternion?rot:q.setFromEuler(new T.Euler(...(rot??[0,0,0])));
    batches.get(key).list.push([new T.Matrix4().compose(new T.Vector3(x,y,z),turn,new T.Vector3(w,h,d)),color,target]);
  }
  function box(x,y,z,w,h,d,col,kind='flat',rot,target) { part('box',kind,col,x,y,z,w,h,d,rot,target); }
  function solid(x0,x1,y0,y1,z0,z1) { solids.push({x0,x1,y0,y1,z0,z1}); }
  function block(x0,x1,y0,y1,z0,z1,col,kind='wall',key) {
    const split=walls && !key && Math.min(x1-x0,z1-z0)<1.1;
    const nx=split?Math.ceil((x1-x0)/2.5):1,nz=split?Math.ceil((z1-z0)/2.5):1,ny=split?Math.ceil((y1-y0)/2.5):1;
    const w=(x1-x0)/nx,h=(y1-y0)/ny,d=(z1-z0)/nz;
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let l=0;l<nz;l++){
      const x=x0+i*w,y=y0+j*h,z=z0+l*d;
      solid(x,x+w,y,y+h,z,z+d);
      box(x+w/2,y+h/2,z+d/2,w,h,d,col,kind,null,{key,solid:solids.at(-1)});
    }
  }
  function rod(a,b,d,col,kind='flat') {
    const v=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]), len=v.length();
    const rot=q.setFromUnitVectors(axis,v.normalize());
    part('rod',kind,col,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,d,len,d,rot);
  }
  function label(x,y,z,w,h,ang,paint) {
    const map=canvasMap(1024,Math.max(96,Math.round(1024*h/w)),paint);
    const mat=new T.MeshLambertMaterial({map,emissiveMap:map,emissive:0xffffff});
    const sign=new T.Mesh(new T.PlaneGeometry(w,h),mat);
    sign.position.set(x,y,z); sign.rotation.y=ang;
    group.add(sign);objects.push(sign);
  }
  function batch() {
    for(const {shape,kind,list} of batches.values()) {
      const geo=shape==='gable'?gable():shape==='box'?new T.BoxGeometry():shape==='rod'?new T.CylinderGeometry(.5,.5,1,8):
        shape==='cone'?new T.ConeGeometry(.5,1,10):new T.IcosahedronGeometry(.5,1);
      const mat=new T.MeshLambertMaterial();
      if (['seam','wall','wood','paver','felt','lawn'].includes(kind)) {
        if (!maps.has(kind)) maps.set(kind,finish(kind));
        mat.map=maps.get(kind);
      }
      if(kind==='glass') { mat.transparent=true; mat.opacity=.23; mat.depthWrite=false; }
      if(kind==='lit' || kind==='lamp' || kind==='neon') {
        mat.emissive.setHex(kind==='lit'?0xffa85a:kind==='neon'?0xe21325:0xffd697);
      } else {
        // Warm spill from the doorway sconces and garden lamps. Evaluate in
        // hotel coordinates, before the large world translation loses detail.
        mat.onBeforeCompile=shader=>{
          shader.uniforms.uDusk=night;
          shader.vertexShader='varying vec3 vHotel;\n'+shader.vertexShader.replace('#include <project_vertex>',
            'vHotel=(instanceMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
          shader.fragmentShader='varying vec3 vHotel; uniform float uDusk;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
            #include <emissivemap_fragment>
            vec3 p=vHotel;
            float spill=0.;
            if (p.x<9.) {
              vec3 a=vec3(abs(p.x)-2.,p.y-2.25,p.z-.48);
              vec3 b=vec3(p.x+6.,p.y-5.22,abs(p.z+7.3)-1.44);
              vec3 c=vec3(p.x+10.2,p.y-2.36,abs(p.z+7.3)-1.47);
              spill=.9/(1.+dot(a,a))+.85/(1.+dot(b,b))+.65/(1.+dot(c,c));
            }
            vec3 d=vec3(abs(p.x-22.2)-5.8,p.y-1.1,p.z-12.);
            vec3 e=vec3(p.x-34.,p.y-1.,p.z-14.);
            vec3 f=vec3(abs(p.x-.19)-6.49,p.y-.85,p.z-13.25);
            spill+=1.2/(1.+dot(d,d))+.72/(1.+dot(e,e))+1.9/(1.+dot(f,f));
            totalEmissiveRadiance+=uDusk*diffuseColor.rgb*vec3(1.,.55,.21)*spill;
          `);
        };
      }
      const mesh=new T.InstancedMesh(geo,mat,list.length);
      mesh.name='Březůvky / '+kind;
      mesh.castShadow=kind!=='glass' && kind!=='lamp';
      mesh.receiveShadow=true;
      list.forEach(([m,color,target],i)=>{
        mesh.setMatrixAt(i,m);mesh.setColorAt(i,white.setHex(color));
        if(target)walls?.add(mesh,i,target);
      });
      mesh.computeBoundingSphere();
      group.add(mesh); objects.push(mesh);
    }
    batches.clear();
    walls?.connect();
    return {
      solids,
      update(dt,p,k) {
        night.value=k;
        for(const m of objects) if (m.material.emissive.r) {
          const power=m.name.endsWith('lamp') ? .38+1.59*k : m.name.endsWith('neon') ? .24+1.6*k :
            m.name.endsWith('lit') ? .015+.47*k : .06+.9*k;
          m.material.emissiveIntensity=power;
        }
      },
      dispose() {
        walls?.dispose();
        for(const m of objects) {
          m.dispose?.();m.geometry.dispose();
          if(m.material.map) maps.set(m.material.map.uuid,m.material.map);
          m.material.dispose();m.removeFromParent();
        }
        for(const map of new Set(maps.values())) map.dispose();
      },
    };
  }
  return {part,box,rod,block,solid,label,batch};
}
