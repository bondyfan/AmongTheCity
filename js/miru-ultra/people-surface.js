import { Vector3, Vector4, Matrix4, Color } from 'three';
import { SLOT } from '../characters/skeletonmap.js';
import { fabric, finish } from './people-fabric.js';
import { expression } from './people/portrait.js';
import { hairpiece } from './people/hair.js';
import { frames } from './people-frames.js';
import { garmentRows } from '../characters/fabric.js';

// Dye and cut follow the person even if they leave the bench, get up or
// respawn on a different client. No dependency on draw order or neighbours.
const swatches = [
  [0x385f6a, 0x806950, 0x493128],
  [0x9c5e48, 0x243241, 0x322323],
  [0xb69b77, 0x494138, 0x59362a],
  [0xe3ceaf, 0x273753, 0x573327],
  [0xf3e6c7, 0x77754e, 0x31201b],
  [0x64705a, 0x3c2b33, 0x76513a],
];

const rotate = `
uniform vec4 seamFit, seamMotion;
uniform vec3 seamPivot, seamPelvis;
uniform mat4 seamCrown;
mat3 seamTurn(float yaw, float pitch, float roll) {
  vec3 c = cos(vec3(yaw, pitch, roll)), s = sin(vec3(yaw, pitch, roll));
  return mat3(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x)
       * mat3(1.,0.,0., 0.,c.y,s.y, 0.,-s.y,c.y)
       * mat3(c.z,s.z,0., -s.z,c.z,0., 0.,0.,1.);
}
`;
const normal = `
  float seamTorso = smoothstep(seamFit.x, seamFit.x+.28, position.y);
  // The ponytail has an opaque core in the head island as well as wisps
  // in the separate hair island. Both must follow the same turn.
  bool seamTail = seamCut.x > .5 && feature > .5 && position.z > .12 && uv.y > .39;
  float seamHead = feature > 1.5 || seamTail ? 1. :
    smoothstep(seamFit.y-.025,seamFit.y+.059,position.y)
    * (1.-smoothstep(.085,.15,abs(position.x)));
  mat3 seamBend = seamTurn(0.,seamMotion.z*seamTorso,seamMotion.w*seamTorso);
  mat3 seamLook = seamTurn(seamMotion.x*seamHead,seamMotion.y*seamHead,0.);
  objectNormal = seamBend * seamLook * objectNormal;
`;
const bind = `
  vSeamBind = vec4(position,feature);
  vSeamUV = uv;
  ${expression}
  if (seamTail && seamCut.y < .5) {
    float tip = smoothstep(.0,.21,1.655-position.y);
    transformed.x += seamStrength * tip*(.34*position.x + .011*sin(58.*position.y));
    transformed.z += seamStrength * tip*(.014 + .012*cos(49.*position.y));
  }
  // Loft the loose cotton above the belt. The seams and shading below
  // use the same rest coordinates even at full stride.
  if (seamCut.w > .5 && feature < .5) {
    float loose = (1.-smoothstep(.14,.20,abs(position.x))) *
      smoothstep(.945,.99,position.y)*(1.-smoothstep(1.05,1.31,position.y));
    transformed += normal * loose * seamStrength * (.005+.005*sin(76.*position.y+12.*position.x));
  }
`;
const posedVertex = `
  if (seamTail && seamCut.y > .5) {
    // The tips usually trail the neck. A pinned chignon follows the skull.
    float t = clamp((1.66-position.y)*3.65,0.,1.);
    vec3 knot = vec3(position.x*(1.+.42*sin(t*3.14)),1.664-.078*t,
      position.z + .025*sin(3.14*t) - .032*t*t);
    transformed = mix(transformed,(seamCrown*vec4(knot,1.)).xyz,seamStrength);
  }
  vSeamPos = transformed;
  transformed = seamLook * (transformed - seamPivot) + seamPivot;
  transformed = seamBend * (transformed - seamPelvis) + seamPelvis;
`;

const shared = `
uniform float seamStrength;
uniform vec4 seamCut, seamFace;
varying vec4 vSeamBind;
varying vec3 vSeamPos;
varying vec2 vSeamUV;
`;

// The mesh resolves its clip immediately before this callback. Read just
// six locations from the freshly posed palette, including foot planting.
// No extra solve, bone writes or second skin.
const sample = new Matrix4();
function anchor(rig, name) {
  const bone = rig.slotBone[SLOT[name]];
  return { bone, value: new Vector3(), rest: new Vector3().fromArray(rig.worldP, bone * 3) };
}

export function dress(mesh, avatar, cit, ped, seed) {
  const original = mesh.material;
  const material = original.clone();
  // Keep the original cut and dyes when the Ultra detail layer takes over.
  const rows = material.userData.garment ??= garmentRows(avatar);
  rows.push(...Array(16).fill(0));
  rows[7] = 1;
  const { rig } = avatar;
  const d = rig.dims;
  const chosen = !!(cit.worn || cit.clothes?.coat || cit.clothes?.tee);
  const dye = !!ped && !chosen && avatar.kind === 'adult' && !cit.outfit?.role;
  const style = seed % swatches.length;
  const [top, skirt, hair] = swatches[style];
  const m01 = avatar.id === 'm01';
  const face = avatar.id==='m08' ? new Vector4(1.687,-.112,0,+!chosen)
    : avatar.id==='f02' ? new Vector4(1.617,-.045,0,0) : new Vector4(0,0,0,0);
  const f02 = dye && avatar.id === 'f02';
  const shades = f02 && style === 3 && cit.headAvatar === avatar ? frames(mesh) : null;
  const pose = new Vector4(0,0,0,0);
  const strength = { value: 0 };
  const bones = {
    seamPivot: anchor(rig, 'head'), seamPelvis: anchor(rig, 'hips'),
    seamEl: anchor(rig, 'lowerArmL'), seamEr: anchor(rig, 'lowerArmR'),
    seamHl: anchor(rig, 'handL'), seamHr: anchor(rig, 'handR'),
  };
  const points = Object.values(bones);
  const uniforms = {
    ...bones, seamStrength: strength,
    seamCrown: { value: new Matrix4() },
    seamMotion: { value: pose }, seamFace: { value: face },
    seamFit: { value: new Vector4(d.hipY, d.neckY, d.shoulderX, d.shoulderY) },
    seamCut: { value: new Vector4(+f02, +(style % 2 === 0), 0, +(m01 && !chosen)) },
    seamDye: { value: new Vector3(+dye, style, +(style === 4 || style === 1)) },
    seamTop: { value: new Color(top) }, seamSkirt: { value: new Color(skirt) },
    seamHair: { value: new Color(hair) },
  };
  const key = original.customProgramCacheKey() + '-miru-people-3';
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = function (shader, renderer) {
    original.onBeforeCompile.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const feature = shader.vertexShader.includes('attribute float feature;') ? '' : 'attribute float feature;\n';
    shader.vertexShader = feature + shared + rotate + shader.vertexShader
      .replace('#include <defaultnormal_vertex>', normal + '\n#include <defaultnormal_vertex>')
      .replace('#include <skinning_vertex>', bind + '\n#include <skinning_vertex>\n' + posedVertex);
    shader.fragmentShader = shared + fabric + shader.fragmentShader
      .replace('#include <alphatest_fragment>', `
        #include <alphatest_fragment>
        if (seamCut.z > .5 && vSeamBind.w > 1.5) discard;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + finish)
      .replace('#include <opaque_fragment>', `
        // The skin rim can turn the dark roots silver in backlight.
        if (seamCut.z > .5 && vSeamBind.w > .5) {
          float crown = smoothstep(1.65,1.71,y) * (1.-smoothstep(.035,.12,luma));
          outgoingLight -= .92*crown*max(outgoingLight-totalDiffuse,vec3(0.));
        }
        #include <opaque_fragment>`);
  };
  material.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
    original.onBeforeRender.call(this, renderer, scene, camera, geometry, object, group);
    // The game can promote the atlas tile to its full textile mid-visit.
    this.map = original.map;
    surface.resolve?.();
    const palette = object.skeleton.boneMatrices;
    uniforms.seamCrown.value.fromArray(palette, bones.seamPivot.bone * 16);
    for (const p of points) p.value.copy(p.rest).applyMatrix4(sample.fromArray(palette, p.bone * 16));
    bones.seamPivot.value.toArray(rows,8);
    rows[11] = strength.value;
    bones.seamPelvis.value.toArray(rows,12);
    pose.toArray(rows,32);
    uniforms.seamFit.value.toArray(rows,36);
    uniforms.seamCut.value.toArray(rows,40);
    face.toArray(rows,44);
    if (surface.locks?.accessory.visible) {
      surface.locks.follow(uniforms.seamCrown.value, bones.seamPivot.value, bones.seamPelvis.value, pose);
    }
    if (shades?.accessory.visible) {
      shades.follow(uniforms.seamCrown.value, bones.seamPivot.value, bones.seamPelvis.value, pose);
    }
  };
  // The shared High body casts shadows but doesn't receive them. The
  // tighter Ultra shadow map resolves cuffs and the canopy above the seats.
  const receive = mesh.receiveShadow;
  mesh.receiveShadow = true;
  mesh.material = material;
  const surface = { mesh, material, pose, strength, shades, face,
    groom(enabled) {
      if (enabled && this.locks === undefined) {
        this.locks = hairpiece(mesh,avatar.id,style%2===0) ?? null;
      }
      if (this.locks) this.locks.accessory.visible = enabled;
      // The m01 head already carries the solid cut. Its broad flyaway cards
      // form a shiny band through the swept locks when both layers are drawn.
      uniforms.seamCut.value.z = +(m01 && !!this.locks?.accessory.visible);
    },
    dispose() {
      this.locks?.dispose();
      shades?.dispose();
      if (mesh.material === material) mesh.material = original;
      mesh.receiveShadow = receive;
      material.dispose();
    },
  };
  return surface;
}
