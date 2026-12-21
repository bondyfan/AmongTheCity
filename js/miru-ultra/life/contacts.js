import * as THREE from 'three';

// Soft ambient occlusion under the table feet and chairs, even in building
// shade. The four corners follow the pavement slope and batch in one draw.
export function contacts(edge, floor) {
  const pos = [],
    coords = [],
    index = [];
  return {
    add(u, d, rx, rz, a) {
      const first = pos.length / 3;
      for (const [x, z] of [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ]) {
        const s = u + x * rx,
          t = d + z * rz;
        const [px, pz] = edge.point(s, t);
        pos.push(px, edge.y + floor(s, t) + 0.028, pz);
        coords.push(x, z, a);
      }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    },
    finish() {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('spot', new THREE.Float32BufferAttribute(coords, 3));
      geo.setIndex(index);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        vertexShader: `
          attribute vec3 spot;
          varying vec3 vSpot;
          void main(){
            vSpot=spot;
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,
        fragmentShader: `
          varying vec3 vSpot;
          void main(){
            float d=dot(vSpot.xy,vSpot.xy);
            gl_FragColor=vec4(.008,.009,.014,vSpot.z*(1.-smoothstep(.0,.97,d)));
          }`,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'Sarrasin • stíny';
      mesh.renderOrder = -1;
      return mesh;
    },
  };
}
