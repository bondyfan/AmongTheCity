import * as THREE from 'three';
import { climate } from '../climate.js';
import { CHUNK } from '../config.js';
import { C,S,local } from './plan.js';

// One projected view per street, borrowing nearby outdoor batches.
// Never render the main scene recursively (glass, people, floor mirrors, post).
// Both captures are lazy and can be reprojected between camera updates.
function streetView(batch,world,axis) {
  const view=new THREE.PerspectiveCamera(),scene=new THREE.Scene();
  const project={value:new THREE.Matrix4()},texture={value:null},weight={value:0};
  // Read only the current world matrices. These render-list entries keep
  // their original parents and are released immediately after each capture.
  scene.matrixWorldAutoUpdate=false;
  const eye=new THREE.Vector3(),turn=new THREE.Quaternion();
  const transform=new THREE.Matrix4(),flip=new THREE.Matrix4().makeScale(-1,1,1);
  const reflection=new THREE.Matrix4().makeScale(axis===0?-1:1,1,axis===2?-1:1);
  reflection.elements[12+axis]=axis===0?342.19:.19;
  view.matrixAutoUpdate=false;
  const bounds=axis===0?
    new THREE.Box3(new THREE.Vector3(170.8,-1,-119),new THREE.Vector3(173.1,22,0)):
    new THREE.Box3(new THREE.Vector3(59,-1,0),new THREE.Vector3(171,16,1));
  const frustum=new THREE.Frustum();
  let target,last=-Infinity;
  // Skip cells wholly behind the plane. Leave a margin for structures
  // owned by a neighbouring cell and spanning the boundary.
  function behind(x,z,pad){
    const dx=x-788.6,dz=z+484.3;
    return (axis===0?C*dx-S*dz-171:S*dx+C*dz)<-pad;
  }
  function collect(camera){
    const {x,z}=camera.position;
    for(const light of batch.scene.children)
      if(light.isHemisphereLight||light.isDirectionalLight)scene.children.push(light);
    for(let i=Math.floor(x/CHUNK)-1;i<=Math.floor(x/CHUNK)+1;i++)
      for(let j=Math.floor(z/CHUNK)-1;j<=Math.floor(z/CHUNK)+1;j++){
        const cx=(i+.5)*CHUNK,cz=(j+.5)*CHUNK;
        if(behind(cx,cz,CHUNK*.78))continue;
        const chunk=world.built.get(i+','+j);
        if(!chunk?.visible)continue;
        for(const m of chunk.children){
          if(m.name==='buildings'){
            for(const shell of m.children)if(shell.castShadow)scene.children.push(shell);
          }else if(m.name==='trees-far'||m.userData.kind==='street'||m.userData.kind==='mast'||
                   (m.material===world.mats.flat&&Math.abs(cx-x)<CHUNK&&Math.abs(cz-z)<CHUNK))
            scene.children.push(m);
        }
      }
    // A promoted building has already been removed from the city batch.
    // Include its current shell, windows and roof, without the rooms.
    for(const model of world.interiors.models.values()){
      const b=model.bb;
      if(!model.group?.visible||x<b.minX-130||x>b.maxX+130||z<b.minZ-130||z>b.maxZ+130)continue;
      if(behind((b.minX+b.maxX)/2,(b.minZ+b.maxZ)/2,.6*Math.max(b.maxX-b.minX,b.maxZ-b.minZ)))continue;
      for(const m of model.group.children)if(m.castShadow||m===model._glass)scene.children.push(m);
    }
    scene.fog=batch.scene.fog;
  }
  function update(renderer,camera,amount) {
    weight.value=amount;
    if(!amount)return;
    const time=performance.now(),dt=time-last;
    const detail=world.interiors.prefetch;
    const moved=eye.distanceToSquared(camera.position);
    if(dt<650&&turn.angleTo(camera.quaternion)<.105&&
       (moved<.09||moved<3.24&&dt<(detail?106:190)))return;
    transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(batch.root.matrixWorld);
    if(!frustum.setFromProjectionMatrix(transform).intersectsBox(bounds)){
      weight.value=0;
      return;
    }
    target??=new THREE.WebGLRenderTarget(576,324);
    // Reflect in mall coordinates, then reverse camera X to restore handedness.
    const root=batch.root.matrixWorld;
    transform.copy(root).invert().multiply(camera.matrixWorld);
    view.matrix.copy(root).multiply(reflection).multiply(transform).multiply(flip);
    view.updateMatrixWorld(true);
    view.projectionMatrix.copy(camera.projectionMatrix);
    view.projectionMatrix.elements[0]*=.86;
    view.projectionMatrix.elements[5]*=.86;
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    project.value.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse).multiply(root);
    const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const auto=renderer.info.autoReset,alpha=renderer.getClearAlpha();
    const shadows=renderer.shadowMap.enabled;
    try {
      collect(camera);
      renderer.shadowMap.enabled=false;
      renderer.info.autoReset=false;
      renderer.setRenderTarget(target);
      renderer.setClearAlpha(0);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear();
      renderer.render(scene,view);
      texture.value=target.texture;
      eye.copy(camera.position);
      turn.copy(camera.quaternion);
      last=time;
    }finally{
      scene.children.length=0;
      renderer.shadowMap.enabled=shadows;
      renderer.setRenderTarget(previous,face,mip);
      renderer.setClearAlpha(alpha);
      renderer.info.autoReset=auto;
    }
  }
  return {project,texture,weight,update,dispose(){target?.dispose();}};
}

export function streetGlass(batch,world){
  const east=streetView(batch,world,0),south=streetView(batch,world,2);
  const uniforms={
    eastProject:east.project,southProject:south.project,eastMap:east.texture,southMap:south.texture,
    eastWeight:east.weight,southWeight:south.weight,streetSky:{value:null},
    streetNight:{value:0},streetWet:{value:0},streetSkyReady:{value:false}
  };
  const make=side=>{
    // WebGPU uses the base tint directly, including the panes at the
    // bridge door. Opaque white would hide the displays and the street.
    const mat=new THREE.MeshBasicMaterial({side,transparent:true,depthWrite:false,
      color:0x688393,opacity:side===THREE.FrontSide?.32:.17});
    // Same 128 px PMREM sky as the rest of the city (SkyEnv).
    mat.defines={ENVMAP_TYPE_CUBE_UV:'',CUBEUV_TEXEL_WIDTH:1/384,CUBEUV_TEXEL_HEIGHT:1/512,CUBEUV_MAX_MIP:'7.0'};
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader='varying vec3 streetPos,streetEye;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',`#include <begin_vertex>
        streetPos=position;
        streetEye=(modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix);`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        #include <cube_uv_reflection_fragment>
        varying vec3 streetPos,streetEye;
        uniform sampler2D streetSky,eastMap,southMap;
        uniform mat4 modelMatrix,eastProject,southProject;
        uniform float streetWet,streetNight,eastWeight,southWeight;
        uniform bool streetSkyReady;`).replace('#include <color_fragment>',glassFinish);
    };
    return mat;
  };
  batch.materials.streetGlass=make(THREE.FrontSide);
  batch.materials.streetBack=make(THREE.BackSide);
  function render(renderer,scene,camera) {
    if(batch.scene!==scene||!camera.isPerspectiveCamera)return;
    const {x,y,z}=camera.position,{u,v}=local(x,z);
    uniforms.streetSky.value=scene.environment;
    uniforms.streetSkyReady.value=!!scene.environment;
    uniforms.streetWet.value=climate.wet;
    const gain=distance=>world?.built?THREE.MathUtils.smoothstep(85-distance,0,40):0;
    const h=Math.abs(y-batch.root.position.y);
    east.update(renderer,camera,u>171?gain(Math.hypot(u-171,h,Math.max(0,-v,v-119))):0);
    south.update(renderer,camera,v<0?gain(Math.hypot(v,h,Math.max(0,59-u,u-171))):0);
  }
  // Only the material's onBeforeCompile shader reads these two render targets.
  render.webglOnly=true;
  return {render,night:uniforms.streetNight,dispose(){east.dispose();south.dispose();}};
}

const glassFinish=`
  vec3 ray=normalize(streetEye);
  vec3 normal=normalize(cross(dFdx(streetPos),dFdy(streetPos)));
  bool east=abs(normal.x)>.5;
  float angle=abs(dot(ray,normal));
  vec3 reflected=reflect(ray,normal);
  vec3 skyDir=mat3(modelMatrix)*reflected;
  vec3 sky=streetSkyReady?textureCubeUV(streetSky,skyDir,.058+streetWet*.08).rgb:vec3(.22);
  float night=streetNight;
  float dist=length(streetEye);
  float fresnel=pow(1.-angle,3.);
  vec3 tint=vec3(.014,.047,.061)*(1.-.91*night);
  #ifdef FLIP_SIDED
    // Looking from the inside: keep the actual street visible through the glass.
    diffuseColor=vec4(tint,.11+.25*fresnel);
  #else
    float amount=east?eastWeight:southWeight;
    vec3 ground=vec3(.17,.18,.19)*(1.-.94*night);
    vec3 incoming=mix(ground,sky,smoothstep(-.04,.015,reflected.y));
    if(amount>0.){
      // A recessed door and the projecting stairwell share their main wall's
      // image. Compensate for depth when projecting onto that mirror plane.
      vec3 sampleAt=streetPos;
      if(east)sampleAt.x=342.19-streetPos.x;
      else sampleAt.z=.19-streetPos.z;
      // Reproject every frame even between captures. Intersect the ray
      // with the approximate opposite frontage or the street below.
      float reach=min(105.,52./max(.1,angle));
      if(reflected.y<-.001)reach=min(reach,(streetPos.y+1.)/-reflected.y);
      sampleAt+=reflected*reach;
      vec4 clip=(east?eastProject:southProject)*vec4(sampleAt,1.);
      vec2 uv=clip.xy/max(.001,clip.w)*.5+.5;
      float border=max(abs(uv.x-.5),abs(uv.y-.5));
      vec4 city=east?texture2D(eastMap,uv):texture2D(southMap,uv);
      incoming=mix(incoming,city.rgb,amount*city.a*(1.-smoothstep(.46,.5,border)));
    }
    float underRoof=1.-smoothstep(3.3,4.,streetPos.y);
    float shelter=east?underRoof*(1.-smoothstep(14.,15.,-streetPos.z)):0.;
    float light=(1.-night*.74)*(1.-.27*shelter);
    vec3 glass=incoming*vec3(.46,.71,.83)*(.52+.57*fresnel)+tint*.35;
    float alpha=mix(.36,.82,light)+.25*fresnel+.04*streetWet;
    diffuseColor=vec4(glass,mix(min(.98,alpha),1.,smoothstep(130.,220.,dist)));
  #endif
`;
