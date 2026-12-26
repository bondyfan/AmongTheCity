import * as T from 'three';
import { WEATHER } from './weather-material.js';

export function bedMaterial(type,distance) {
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  const reach={value:distance};
  mat.userData={woodland:type,reach};
  mat.customProgramCacheKey=()=>'atc-forest-bed-'+type;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uReach=reach;
    shader.uniforms.uWeather=WEATHER;
    shader.vertexShader='uniform float uReach;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 foot=(modelMatrix*instanceMatrix[3]).xyz;
      float d=distance(cameraPosition,foot);
      transformed*=1.-smoothstep(.68*uReach,uReach,d);
    `);
    shader.fragmentShader='uniform vec4 uWeather;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.rgb*=1.-.24*uWeather.y;
      ${type<=31?`diffuseColor.rgb*=mix(vec3(1.+.14*uWeather.w,1.,1.),vec3(1.86,.68,.39),uWeather.z);`:`
      float up=dot(normalize(vNormal),viewMatrix[1].xyz)*(gl_FrontFacing ? 1. : -1.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.75,.83),uWeather.x*smoothstep(.15,.83,up));`}
    `);
  };
  return mat;
}
