// The whole exterior keeps one shader, including glass and brushed alloy.
// Tag triangles in the existing batches instead of splitting by material.
import * as THREE from 'three';
import { Bag } from './airliner-geom.js';
import { DOOR_L1 } from './airliner-layout.js';

export const COAT = { enamel: 0, metal: 1, glass: 2, matte: 3, skin: 4, door: 5, cowling: 6 };

export class Exterior extends Bag {
  finishes = [];
  part(geometry, color, finish = COAT.enamel) {
    super.add(geometry, color);
    while (this.finishes.length < this.vertexCount) this.finishes.push(finish);
    return this;
  }
  add(geometry, color) { return this.part(geometry, color); }
  build() {
    const g = super.build();
    g.setAttribute('finish', new THREE.Uint8BufferAttribute(this.finishes, 1));
    return g;
  }
}

const shared = `
  varying float vFinish;
  varying vec3 vLocal;
`;

// Filter small painted details in screen space, even at grazing angles.
const paint = `
  float hair(float d, float halfWidth) {
    float fw = max(.0001, fwidth(d));
    return (1. - smoothstep(max(0.,halfWidth-.5*fw),halfWidth+.5*fw, abs(d)))
      * min(1.,2.*halfWidth/fw);
  }
  float panel(vec2 p, vec2 extent, float radius) {
    vec2 d = abs(p) - extent + radius;
    return length(max(d,0.)) + min(max(d.x,d.y),0.) - radius;
  }
  vec3 airframe(vec3 col, vec3 p) {
    float z = p.z;
    vec2 uv = vec2(z, p.y);
    // Clear of the radome, sweep the stripes together below the windshield.
    float trim = smoothstep(-19.75,-17.12,z);
    float h = p.y - 3.94 + .29*(1.-trim) - .22*smoothstep(12.,17.,z);
    col = mix(col, vec3(.006,.026,.088), hair(h-.077*trim,.080*trim));
    col = mix(col, vec3(.008,.44,.49), hair(h+.067*trim,.068*trim));
    col *= 1. - .15*(1.-smoothstep(2.15,2.52,p.y));
    float joints = hair(fract((z+.83)*.61)-.5,.006);
    col *= 1. - .19*joints - .3*hair(z+19.45,.012);
    vec2 pos = vec2(z < 0. ? z+15.6 : z-12.13,p.y-4.25);
    float door = panel(pos, vec2(.394,.895),.12);
    col = mix(col,vec3(.09,.108,.13),hair(door,.023));
    col *= 1. - .38*hair(door-.036,.012);
    col = mix(col,vec3(.022,.055,.091), 1.-smoothstep(.064,.094,length(pos-vec2(0.,.28))));
    col = mix(col,vec3(.55,.044,.008), hair(panel(pos-vec2(.14,.07),vec2(.093,.016),.009),.012));
    col *= 1. - .52*hair(panel(pos+vec2(.0,.875),vec2(.30,.047),.03),.025);
    float cargo = panel(vec2(abs(z+.48)-8.,p.y-2.37),vec2(.94,.47),.1);
    if(p.x>0.) col *= 1. - .25*hair(cargo,.012);
    col *= 1.-.33*hair(panel(uv+vec2(17.6,-3.18),vec2(.26,.17),.035),.012);
    // Soft occlusion at the belly fairing and wing roots.
    vec2 wing = vec2((z-1.)*.22, (p.y-2.65)*1.25);
    return col * (1.-.38*(1.-smoothstep(.45,1.3,length(wing))));
  }
  vec3 enginePaint(vec3 col, vec3 p) {
    float d = p.z+2.;
    col = mix(col,vec3(.005,.028,.09),hair(d+1.822,.047));
    col = mix(col,vec3(.004,.39,.45),hair(d+1.69,.09));
    float seam = min(abs(d+1.),abs(d-.63));
    col *= 1.-.52*hair(seam,.013)-.27*hair(seam-.04,.006);
    col *= 1.-.45*hair(panel(vec2(d+.62,p.y-.98),vec2(.22,.12),.03),.011);
    return col * (1.-.34*smoothstep(2.26,2.55,p.y));
  }
`;

export function exteriorMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors:true, envMapIntensity:1.26 });
  mat.userData.airliner=true;
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shared + 'attribute float finish;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `
      #include <begin_vertex>
      vFinish = finish;
      vLocal = position;
      if(finish == 5.) vLocal.z += ${DOOR_L1.z-DOOR_L1.w/2};
    `);
    shader.fragmentShader = shared + paint + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        if (vFinish > 5.5) diffuseColor.rgb = enginePaint(diffuseColor.rgb, vLocal);
        else if(vFinish > 3.5) diffuseColor.rgb = airframe(diffuseColor.rgb, vLocal);
      `)
      // Standard takes the live PMREM from scene.environment (envmap.js).
      // Let the same sun and cloud map drive each surface's specular lobe.
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        bool alloy = vFinish > .5 && vFinish < 1.5;
        bool glass = vFinish > 1.5 && vFinish < 2.5;
        bool matte = vFinish > 2.5 && vFinish < 3.5;
        roughnessFactor = matte ? .83 : alloy ? .195 : glass ? .115 : .282;
      `)
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        metalnessFactor = alloy ? .74 : glass ? .16 : .012;
      `)
      .replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        if (glass) material.specularColor = vec3(.152,.195,.248);
        if (matte) material.specularColor = vec3(.013);
      `);
  };
  return mat;
}
