import {
  BackSide, Color, Matrix4, MeshDepthMaterial, NearestFilter, OrthographicCamera,
  RGBADepthPacking, Scene, ShaderChunk, Vector3, WebGLRenderTarget,
} from 'three';

// Keep the full sun map for the neighbourhood. Only static architectural
// projections need centimetre precision, and only on nearby owned walls.
const SIZE=2048, HALF=18, STEP=2*HALF/SIZE;
const enabled='#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0';
const lighting=ShaderChunk.lights_fragment_begin.replace(
  /getShadow\( directionalShadowMap\[ i \].*?vDirectionalShadowCoord\[ i \] \)/,
  'windowVisibility($&, directionalLightShadow.shadowRadius)');

function receive(mat,uniforms) {
  const original=mat.onBeforeCompile, key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-window-shadow';
  mat.onBeforeCompile=function(sh,renderer) {
    original.call(this,sh,renderer);
    Object.assign(sh.uniforms,uniforms);
    sh.vertexShader='uniform mat4 uWindowMatrix; varying vec4 vWindowShadow;\n'+
      sh.vertexShader.replace('#include <shadowmap_vertex>',`#include <shadowmap_vertex>
      ${enabled}
        vWindowShadow = uWindowMatrix * (worldPosition + vec4(shadowWorldNormal * .028, 0.));
      #endif`);
    sh.fragmentShader=sh.fragmentShader.replace('#include <shadowmap_pars_fragment>',`#include <shadowmap_pars_fragment>
      ${enabled}
        varying vec4 vWindowShadow;
        uniform sampler2D uWindowDepth;
        uniform float uWindowWeight;
        float windowVisibility(float sun, float radius) {
          float edge=length(vWindowShadow.xy-.5);
          if(uWindowWeight<=0. || edge>=.46 || sun<=0. || vWindowShadow.z<=0. || vWindowShadow.z>=1.) return sun;
          float fine=getShadow(uWindowDepth,vec2(${SIZE}.),0.,radius,vWindowShadow);
          // One visibility factor. A tree, tower or passing vehicle in
          // the main map must still be able to shade the whole wall.
          return mix(sun,min(sun,fine),uWindowWeight*(1.-smoothstep(.32,.46,edge)));
        }
      #endif`).replace('#include <lights_fragment_begin>',lighting);
  };
}

export function windowShadows(renderer) {
  const pass=new Scene(), depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking,side:BackSide});
  const ortho=new OrthographicCamera(-HALF,HALF,HALF,-HALF,1,125);
  const matrix=new Matrix4(), right=new Vector3(), up=new Vector3(), center=new Vector3();
  const uniforms={uWindowDepth:{value:null},uWindowMatrix:{value:matrix},uWindowWeight:{value:0}};
  pass.matrixWorldAutoUpdate=false;
  pass.overrideMaterial=depth;
  pass.background=new Color(0xffffff);
  let target, signature;
  function release() {
    target?.dispose();
    target=signature=null;
    uniforms.uWindowDepth.value=null;
    uniforms.uWindowWeight.value=0;
  }
  function update(frame,active,local) {
    const {camera,sky,climate,weight}=frame, dir=sky._held;
    if (local || !renderer.setRenderTarget || !renderer.shadowMap?.enabled || !sky.sun.castShadow || !dir ||
        sky.sunDir.y<=.08 || weight<=0 || climate.cloud>=.94 || !active.size) return release();
    const c=camera.position;
    camera.getWorldDirection(center);
    center.multiplyScalar(8).add(c);
    center.y=c.y+2;
    right.set(dir.z,0,-dir.x).normalize();
    up.crossVectors(dir,right);
    // Reuse a static map through short steps. Snap in the light's
    // frame to keep the sampling grid fixed when crossing a cell.
    const grid=32*STEP;
    const x=Math.round(center.dot(right)/grid)*grid, y=Math.round(center.dot(up)/grid)*grid;
    const z=Math.round(center.dot(dir)/4)*4;
    center.copy(right).multiplyScalar(x).addScaledVector(up,y).addScaledVector(dir,z);
    let key=dir.x+','+dir.y+','+dir.z+','+x+','+y+','+z;
    // Borrow leaf references for this draw only. The originals stay
    // attached to the city and keep their materials and visibility.
    const list=pass.children;
    try {
      for (const entry of active.values()) {
        const m=entry.model, mesh=entry.caster;
        if (!mesh?.visible || !mesh.castShadow || !m.group.visible || !mesh.parent ||
            m.damaged || mesh.children.length || entry.range>35) continue;
        key+=':'+mesh.id+'/'+(mesh.instanceMatrix?.version ?? mesh.geometry.drawRange.count);
        list.push(mesh);
      }
      if (!list.length) return release();
      uniforms.uWindowWeight.value=weight*Math.min(1,(sky.sunDir.y-.08)*6,(.94-climate.cloud)*3);
      if (key===signature) return;
      for (const mesh of list) mesh.updateWorldMatrix(true,false);
      ortho.position.copy(center).addScaledVector(dir,64);
      ortho.lookAt(center);
      ortho.updateMatrixWorld();
      matrix.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)
        .multiply(ortho.projectionMatrix).multiply(ortho.matrixWorldInverse);
      target ??= new WebGLRenderTarget(SIZE,SIZE,{minFilter:NearestFilter,magFilter:NearestFilter});
      const saved=renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(pass,ortho);
      } finally {
        renderer.setRenderTarget(saved);
      }
      uniforms.uWindowDepth.value=target.texture;
      signature=key;
    } finally {
      list.length=0;
    }
  }
  return {receive:mat=>receive(mat,uniforms),update,dispose(){release();depth.dispose()}};
}
