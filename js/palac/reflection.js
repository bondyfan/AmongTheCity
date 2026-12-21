import * as THREE from 'three';
import { BASE,H,local,inside } from './plan.js';

// A small planar reflection of the static architecture only. Re-use the
// existing batches, including the lettering atlas. No city, shadows, glass,
// recursive floor or post effects are submitted to this camera.
export function floorMirror(batch,uniforms) {
  const view=new THREE.PerspectiveCamera();
  view.matrixAutoUpdate=false;
  const scene=new THREE.Scene();
  const plane={value:0},night=uniforms.mallNight;
  const surfaces=new Map(),simplified=[];
  const last=new THREE.Vector3(),rotation=new THREE.Quaternion();
  let target,prevNight=-1,dirty=true;
  function paint(type) {
    if(surfaces.has(type))return surfaces.get(type);
    const mat=new THREE.ShaderMaterial({
      uniforms:{plane,night,letters:{value:batch.materials[type]?.map??batch.atlas.texture}},
      side:THREE.DoubleSide,vertexColors:true,
      vertexShader:`
        varying vec3 tint;
        varying vec2 st;
        varying float altitude;
        void main(){
          st=uv;
          tint=color;
          altitude=position.y;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 tint;
        varying vec2 st;
        varying float altitude;
        uniform sampler2D letters;
        uniform float plane,night;
        void main(){
          if(altitude<plane+.055)discard;
          vec3 c=${['sign','retail','fashionPrint'].includes(type)?'texture2D(letters,st).rgb*1.35':
            type==='light'?'tint*vec3(5.,3.55,2.)':'tint*vec3(.54,.46,.39)'};
          gl_FragColor=vec4(sqrt(c)*.42,1.);
        }`,
    });
    surfaces.set(type,mat);
    return mat;
  }
  function include(geometry,type,shop) {
    if(!['in','stone','mirror','sign','light','coco','boutique','fashionPrint','retail'].includes(type))return;
    if(shop&&(type==='in'||type==='coco'||type==='boutique')){
      // Omit individual shoes, hangers and other small stock. Reuse
      // vertex buffers and only keep an index of the larger faces.
      const indices=[],p=geometry.attributes.position.array;
      for(let j=0;j<p.length;j+=12){
        const edge=i=>Math.abs(p[j]-p[j+i])+Math.abs(p[j+1]-p[j+i+1])+Math.abs(p[j+2]-p[j+i+2]);
        if(edge(3)*edge(9)<.19)continue;
        const a=j/3;
        indices.push(a,a+1,a+2,a,a+2,a+3);
      }
      if(!indices.length)return;
      const proxy=new THREE.BufferGeometry();
      for(const attr of ['position','color'])proxy.setAttribute(attr,geometry.attributes[attr]);
      proxy.setIndex(indices);
      simplified.push(proxy);
      geometry=proxy;
    }
    scene.add(new THREE.Mesh(geometry,paint(type)));
    dirty=true;
  }
  function render(renderer,main,camera) {
    if(main!==batch.scene)return;
    const {x,y,z}=camera.position;
    const h=y-BASE,n=Math.floor(h/H);
    const {u,v}=local(x,z);
    if(!uniforms.mallDetail.value||!camera.isPerspectiveCamera||n<0||n>2||!inside(u,v)){
      uniforms.mirrorLevel.value=-1;
      return;
    }
    const level=n*H;
    uniforms.mirrorLevel.value=level;
    if(!dirty&&plane.value===level&&last.distanceToSquared(camera.position)<.0004&&
       rotation.angleTo(camera.quaternion)<.12&&Math.abs(prevNight-night.value)<.04)return;
    if(!target){
      target=new THREE.WebGLRenderTarget(640,400);
      uniforms.mallMirror.value=target.texture;
    }
    plane.value=level;
    last.copy(camera.position);
    rotation.copy(camera.quaternion);
    prevNight=night.value;
    // The mirror and the sampled positions share the mall's local frame.
    view.matrix.copy(batch.root.matrixWorld).invert().multiply(camera.matrixWorld);
    for(const i of [1,5,9,13])view.matrix.elements[i]*=-1;
    view.matrix.elements[13]+=2*level;
    view.updateMatrixWorld(true);
    view.projectionMatrix.copy(camera.projectionMatrix);
    view.projectionMatrix.elements[0]*=.8;
    view.projectionMatrix.elements[5]*=.8;
    uniforms.mallProject.value.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
    const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const auto=renderer.info.autoReset;
    try {
      renderer.info.autoReset=false;
      scene.background??=new THREE.Color();
      scene.background.setRGB(.51,.59,.65).multiplyScalar(1-.81*prevNight);
      renderer.setRenderTarget(target);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear();
      renderer.render(scene,view);
      dirty=false;
    }finally{
      renderer.setRenderTarget(previous,face,mip);
      renderer.info.autoReset=auto;
    }
  }
  return {include,render,invalidate(){dirty=true;},dispose(){
    for(const m of surfaces.values())m.dispose();
    for(const g of simplified)g.dispose();
    target?.dispose();
    scene.clear();
  }};
}
