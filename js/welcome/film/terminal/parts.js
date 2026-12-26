import * as THREE from 'three';

export function ease(a, b, t) {
  const u = Math.max(0, Math.min(1, (t-a)/(b-a)));
  return u*u*(3-2*u);
}

export function group(parent, name) {
  const object = new THREE.Group();
  object.name = name;
  parent.add(object);
  return object;
}

// One set per shot. Only objects made here (and the private skeletons) go
// into the release list. The avatar bank owns its own surfaces and maps.
export function parts(own) {
  const box = own(new THREE.BoxGeometry());
  const round = own(new THREE.CylinderGeometry(1, 1, 1, 20));
  const paint = own(new THREE.MeshStandardMaterial({ roughness: .48, metalness: .08 }));
  const light = own(new THREE.MeshBasicMaterial());
  const glass = own(new THREE.MeshStandardMaterial({
    roughness: .16, opacity: .38, transparent: true, depthWrite: false,
  }));
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color(), pose = new THREE.Object3D();

  // A set of rigid fittings moves as one part, including when the body
  // pitches under braking. No per-frame instance uploads.
  function batch(parent) {
    const bins = [];
    function add(geometry, material, color) {
      let bin = bins.find(b => b.geometry === geometry && b.material === material);
      if (!bin) bins.push(bin = { geometry, material, matrices: [], colors: [] });
      pose.updateMatrix();
      bin.matrices.push(pose.matrix.clone());
      bin.colors.push(color);
    }
    function panel(color, x, y, z, w, h, d, material = paint, tilt = 0) {
      pose.position.set(x, y, z);
      pose.rotation.set(tilt, 0, 0);
      pose.scale.set(w, h, d);
      add(box, material, color);
    }
    function rod(color, x, y, z, u, v, w, radius, material = paint) {
      pose.position.set((x+u)/2, (y+v)/2, (z+w)/2);
      const axis = new THREE.Vector3(u-x, v-y, w-z);
      pose.scale.set(radius, axis.length(), radius);
      pose.quaternion.setFromUnitVectors(up, axis.normalize());
      add(round, material, color);
    }
    function finish() {
      for (const { geometry, material, matrices, colors } of bins) {
        const mesh = own(new THREE.InstancedMesh(geometry, material, matrices.length));
        matrices.forEach((m, i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, tint.setHex(colors[i]));
        });
        mesh.castShadow = material === paint;
        mesh.receiveShadow = material === paint;
        parent.add(mesh);
      }
    }
    return { panel, rod, finish };
  }

  // Small soft contacts also work when the quality preset disables the sun.
  const pixels = new Uint8Array(32*32*4);
  for (let i=0; i<1024; i++) {
    const r = Math.hypot(i%32-15.5, (i>>5)-15.5)/16;
    pixels[i*4+3] = 150*Math.max(0, 1-r*r)**2;
  }
  const map = own(new THREE.DataTexture(pixels, 32, 32));
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const shadowMat = own(new THREE.MeshBasicMaterial({
    map, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1,
  }));
  const plane = own(new THREE.PlaneGeometry().rotateX(-Math.PI/2));
  function contact(parent, w, d) {
    const mesh = new THREE.Mesh(plane, shadowMat);
    mesh.scale.set(w, 1, d);
    mesh.position.y = .024;
    parent.add(mesh);
    return mesh;
  }
  return { batch, glass, light, contact };
}
