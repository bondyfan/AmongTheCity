import * as THREE from 'three';
import { YZ } from './spec.js';

// One transparent quad follows the plane between patches, independently
// of the lean and pitch of the chassis. Fade each tyre as it unloads.
let quad;
export function contactShadow(scene) {
  quad ??= new THREE.PlaneGeometry(1.34, 2.45).rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -2,
    uniforms: { weight: {value:new THREE.Vector3()} },
    vertexShader: `
      varying vec2 offset;
      void main() {
        offset = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 offset;
      uniform vec3 weight;
      float tyre(float z) {
        vec2 d = vec2(offset.x,offset.y-z);
        return .58*exp2(-dot(d*d,vec2(125.,42.))) + .24*exp2(-dot(d*d,vec2(35.,12.)));
      }
      void main() {
        float frame = .26*weight.z*exp2(-dot(offset*offset,vec2(8.,3.)));
        float tread = weight.x*tyre(${-YZ.frontF}) + weight.y*tyre(${-YZ.rearF});
        gl_FragColor = vec4(.006,.009,.014,frame+(1.-frame)*tread);
      }`
  }));
  scene.add(shadow);
  return shadow;
}

export function shadeTyres(mesh,b) {
  const pitch = b.grade == null ? b.pitch : Math.atan(b.grade);
  const rise = Math.max(0, (b.height ?? b.y) - (b.floor ?? b.y));
  mesh.visible = !b.far && rise < 1;
  if (!mesh.visible) return;
  const load = Math.max(0, 1 - rise * 4);
  mesh.material.uniforms.weight.value.set(load * Math.max(0, 1 - (b.lift || 0) * 5), load, 1 - rise);
  mesh.position.set(b.x,(b.floor ?? b.y)+.043,b.z);
  mesh.rotation.set(pitch,b.heading,0,'YXZ');
  mesh.scale.setScalar(b.scale);
}
