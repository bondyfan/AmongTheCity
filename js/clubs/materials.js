import * as T from 'three';
import { clubMaterial } from './lighting.js';
import { DUPLEX } from './plan.js';
import { duplexMaterial } from './duplex/light.js';
import { palette } from './palette.js';

// One indexed batch per room for the architecture and all the tiny fittings.
// Bake metre-space positions into the batch so that tiled surfaces and the
// moving wash continue across adjacent parts without per-fixture lights.
export function studio(root,p,clock,plan) {
  const boxGeo=new T.BoxGeometry(), cylGeo=new T.CylinderGeometry(.5,.5,1,16);
  const pos=[],col=[],nor=[],idx=[],surface=[];
  const point=new T.Vector3(),normal=new T.Vector3(),euler=new T.Euler(),tint=new T.Color();
  function add(geo,x,y,z,w,h,d,color,style=0,rx=0,ry=0,rz=0) {
    const {position,normal:N}=geo.attributes, offset=pos.length/3;
    euler.set(rx,ry,rz);
    tint.set(color);
    for(let i=0;i<position.count;i++) {
      point.fromBufferAttribute(position,i);
      point.set(point.x*w,point.y*h,point.z*d).applyEuler(euler);
      pos.push(x+point.x,y+point.y,z+point.z);
      normal.fromBufferAttribute(N,i).applyEuler(euler);
      nor.push(normal.x,normal.y,normal.z);
      col.push(tint.r,tint.g,tint.b);
      surface.push(style);
    }
    for(const i of geo.index.array) idx.push(i+offset);
  }
  function finish() {
    const g=new T.BufferGeometry();
    for(const [name,arr,size] of [['position',pos,3],['normal',nor,3],['color',col,3],['surface',surface,1]])
      g.setAttribute(name,new T.Float32BufferAttribute(arr,size));
    g.setIndex(idx);
    const mat=new T.MeshBasicMaterial({vertexColors:true});
    if(p.local===DUPLEX.local && (plan?.i===0||plan?.i===2||plan?.i===3))
      duplexMaterial(root,mat,plan,clock);
    else clubMaterial(mat,p,plan,clock);
    root.add(new T.Mesh(g,mat));
    cylGeo.dispose(); boxGeo.dispose();
  }
  return {box:(...args)=>add(boxGeo,...args),cyl:(...args)=>add(cylGeo,...args),finish};
}

// Printed signs, illuminated type and wayfinding. All type is drawn at
// native canvas resolution, with a second smaller line where needed.
export function sign(root,title,sub,x,y,z,w,h,ink,yaw=Math.PI,back='#140f1b') {
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=Math.round(1024*h/w);
  const g=canvas.getContext('2d'), H=canvas.height;
  g.fillStyle=back;g.fillRect(0,0,1024,H);
  g.lineWidth=5;g.strokeStyle=ink;
  g.strokeRect(10,10,1004,H-20);
  g.textAlign='center';g.textBaseline='middle';
  g.shadowColor=ink;g.shadowBlur=22;
  g.fillStyle=ink;
  g.font='900 '+Math.round(H*(sub?.53:.67))+'px Arial';
  g.fillText(title,512,H*(sub?.4:.52),940);
  if(sub) {
    g.font='bold '+Math.round(H*.145)+'px Arial';
    g.fillStyle='#ffedde';
    g.fillText(sub,512,H*.807,935);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
  mesh.position.set(x,y,z);
  mesh.rotation.y=yaw;
  root.add(mesh);
}

export function lights(root,p,H) {
  const beams=[];
  const colors=palette(p).beams;
  const cone=new T.CylinderGeometry(.05,1,1,28,1,true);
  cone.translate(0,-.5,0);
  for(let i=0;i<6;i++) {
    const color=colors[i%colors.length];
    const m=new T.MeshBasicMaterial({color,transparent:true,opacity:.09,blending:T.AdditiveBlending,depthWrite:false});
    m.customProgramCacheKey=()=> 'hall-cone';
    m.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        diffuseColor.a*=.15+.85*pow(clamp(vUv.y,0.,1.),1.45);
        float facing=abs(dot(normalize(shaftN),normalize(shaftV)));
        diffuseColor.a*=pow(smoothstep(.0,.88,facing),1.55);
        #include <opaque_fragment>`);
      shader.vertexShader='varying vec3 shaftN,shaftV;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          #include <project_vertex>
          shaftN=normalMatrix*normal;shaftV=-mvPosition.xyz;`);
      shader.fragmentShader='varying vec3 shaftN,shaftV;\n'+shader.fragmentShader;
    };
    m.defines={USE_UV:1};
    const b=new T.Mesh(cone,m);
    b.position.set((i%3-1)*2.65,H-.29,p.stage-(i<3?.65:5.7));
    root.add(b); beams.push(b);
  }
  return (time,pulse)=>{
    for(let i=0;i<beams.length;i++) {
      const b=beams[i];
      b.rotation.x=(i<3?.6:-.32)+.28*sin(time*.54+i);
      b.rotation.z=(1-i%3)*.51+.31*cos(time*.77+i);
      const radius=Math.min(1.13,H*.267);
      b.scale.set(radius,(H-.28)/(cos(b.rotation.x)*cos(b.rotation.z)),radius);
      b.material.opacity=(i%3===1?.049:.161)+.09*pulse;
    }
  };
}
const {sin,cos}=Math;
