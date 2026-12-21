import * as THREE from 'three';
import { patchPeopleMaterial } from '../../peoplemat.js';

// The uniform follows the original fabric and skinning. Coordinates are
// measured on the upright model so the stitching bends with the torso.
export function apron(actor, index) {
  const {rig,material} = actor.avatar;
  const mesh = actor.parts.cluster;
  const coat = material.clone();
  const badge = document.createElement('canvas');
  badge.width=256; badge.height=80;
  const ctx=badge.getContext('2d');
  ctx.font='bold 64px Georgia';
  ctx.textAlign='center';
  ctx.fillStyle='#ffdfab';
  ctx.fillText('COCO',128,62);
  const mark = new THREE.CanvasTexture(badge);
  mark.colorSpace = THREE.SRGBColorSpace;
  const dims = new THREE.Vector4(rig.dims.hipY,rig.dims.neckY,rig.dims.shoulderX,
    Math.abs(rig.worldP[rig.map.handR*3]));
  mesh.material = patchPeopleMaterial(coat,'coco-apron',sh=>{
    sh.uniforms.measure = {value:dims};
    sh.uniforms.mark = {value:mark};
    sh.uniforms.shirt = {value:new THREE.Color([0x222328,0x423431,0x31313b][index%3])};
    sh.vertexShader = 'attribute float feature; varying vec4 cloth;\n'+sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncloth=vec4(position,feature);');
    sh.fragmentShader = 'varying vec4 cloth; uniform vec4 measure; uniform sampler2D mark; uniform vec3 shirt;\n'+
      sh.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        float x=abs(cloth.x), y=(cloth.y-measure.x)/(measure.y-measure.x);
        float sleeve=(x-measure.z)/(measure.w-measure.z);
        if(cloth.w<.5 && cloth.y>.125 && sleeve<.94 && y<1. && (y<.88 || x>.064 || cloth.z<-.064)){
          float fold=.69+.59*sqrt(dot(diffuseColor.rgb,vec3(.3,.55,.15)));
          vec3 dye=y<.065 ? vec3(.016,.017,.022) : shirt;
          if(cloth.z<0. && sleeve<0. && y>.02){
            float strap=abs(x-.101-max(0.,y-.74)*.11);
            if(y<.72 && (x<.127 || y<.49)) dye=vec3(.032,.030,.031);
            if(y>.672 && strap<.015) dye=vec3(.121,.063,.029);
            if(length(vec2(strap,(y-.69)*.55))<.006) dye=vec3(.92,.56,.25);
            if(x<.084 && abs(y-.58)<.05){
              vec4 ink=texture2D(mark,vec2(.5-cloth.x/.168,.5+(y-.58)*10.));
              dye=mix(dye,ink.rgb,ink.a);
            }
            if(x<.102 && abs(y-.35)<.004) dye=vec3(.19,.109,.068);
          }
          diffuseColor=vec4(dye*fold,1.);
        }`);
  });
  const render = mesh.onBeforeRender;
  mesh.onBeforeRender = function(...args) {
    coat.map=material.map;
    render.apply(this,args);
  };
  return () => { mark.dispose(); coat.dispose(); };
}
