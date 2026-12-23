import * as THREE from 'three';

// Off-axis projection through the four edges of a vertical mirror. The eye
// behind the glass looks out along its normal, reversing the horizontal axis.
export function mirrorFrustum(camera, eye, centre, yaw, width, height) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const dx = eye.x - centre.x, dz = eye.z - centre.z;
  const distance = dx * s + dz * c;
  if (distance < 0.025 || dx * dx + dz * dz > 36) return false;
  const x = dx * c - dz * s, y = centre.y - eye.y;
  camera.position.set(eye.x - 2 * distance * s, eye.y, eye.z - 2 * distance * c);
  camera.rotation.y = Math.PI + yaw;
  camera.near = distance;
  camera.far = distance + 12;
  camera.projectionMatrix.makePerspective(x - width / 2, x + width / 2,
    y + height / 2, y - height / 2, camera.near, camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return true;
}

export function interiorMirror(group, yaw, width, height) {
  const target = new THREE.WebGLRenderTarget(320, Math.round(320 * height / width));
  target.texture.repeat.x = -1;
  target.texture.offset.x = 1;
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: target.texture, color: 0xe9eeeb }));
  mirror.rotation.y = yaw;
  mirror.userData.interiorMirror = true;
  group.add(mirror);
  const reflected = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const last = new THREE.Vector3(Infinity, Infinity, Infinity), eye = new THREE.Vector3();
  reflected.background = new THREE.Color(0x918e82);
  reflected.add(new THREE.HemisphereLight(0xfff4e3, 0xada593, 2.45));
  reflected.matrixWorldAutoUpdate = false;
  reflected.updateMatrixWorld();
  mirror.onBeforeRender = (renderer, scene, view) => {
    if (!view.isPerspectiveCamera || view === camera) return;
    eye.setFromMatrixPosition(view.matrixWorld);
    if (!mirrorFrustum(camera, eye, mirror.position, yaw, width, height)) return;
    if (eye.distanceToSquared(last) < 0.000004) return;
    last.copy(eye);
    // Borrow only this building's visible meshes for one pass. Keep parents,
    // world transforms and the game's own shadow maps intact.
    for (const mesh of group.children) {
      if (mesh.visible && mesh.isMesh && !mesh.userData.interiorMirror) reflected.children.push(mesh);
    }
    const previous = renderer.getRenderTarget(), auto = renderer.info.autoReset;
    const shadows = renderer.shadowMap.autoUpdate;
    try {
      renderer.info.autoReset = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(reflected, camera);
    } finally {
      reflected.children.length = 1;
      renderer.setRenderTarget(previous);
      renderer.shadowMap.autoUpdate = shadows;
      renderer.info.autoReset = auto;
    }
  };
  mirror.invalidate = () => last.set(Infinity, Infinity, Infinity);
  mirror.dispose = () => {
    mirror.removeFromParent();
    target.dispose();
    mirror.geometry.dispose();
    mirror.material.dispose();
  };
  return mirror;
}
