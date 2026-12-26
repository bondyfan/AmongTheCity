// A handful of soft, irregular billows at wing height. One dynamic instance
// buffer, faded at both ends of a bank, no fog applied inside the cabin.
import * as T from 'three';

export function cloudBanks(scene) {
  const count = 48,
    period = 1320;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const ctx = c.getContext('2d');
  let seed = 7109;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 230; i++) {
    const a = rnd() * Math.PI * 2,
      r = Math.sqrt(rnd());
    const x = 128 + Math.cos(a) * r * 95,
      y = 75 + Math.sin(a) * r * 41;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 15 + 17 * rnd());
    const v = Math.floor(245 - (57 * y) / 144 + 10 * rnd());
    g.addColorStop(0, 'rgba(' + v + ',' + v + ',255,.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 33, y - 33, 66, 66);
  }
  const tex = new T.CanvasTexture(c);
  const uniforms = { puff: { value: tex }, tint: { value: new T.Color() } };
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
    varying vec2 vUv;
    varying float alpha;
    void main(){
      vec4 mv=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
      alpha=instanceMatrix[2].z*smoothstep(3.,21.,-mv.z);
      mv.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
      gl_Position=projectionMatrix*mv;
      vUv=uv;
    }`,
    fragmentShader: `
    uniform sampler2D puff; uniform vec3 tint;
    varying vec2 vUv;
    varying float alpha;
    void main(){
      vec4 c=texture2D(puff,vUv);
      gl_FragColor=vec4(tint*c.rgb*(.78+.29*vUv.y),c.a*alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, count);
  mesh.userData.flightClouds = true;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.name = 'Let • průlet mraky';
  scene.add(mesh);
  // During the handoff from the local terrain to cruise, a cloud encloses
  // the wing and the chase camera. Depth testing keeps the cabin clear.
  const mist = new T.Mesh(
    new T.SphereGeometry(88, 20, 12),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: T.BackSide,
      fog: false,
    })
  );
  mist.visible = false;
  scene.add(mist);
  const puffs = Array.from({ length: count }, (_, i) => ({
    x: (rnd() - 0.5) * 760,
    y: -72 + rnd() * 104,
    z: (i % 4) * 330 + rnd() * 149,
    w: 104 + rnd() * 186,
  }));
  const matrix = new T.Matrix4(),
    nightCol = new T.Color(0.076, 0.097, 0.18);
  return {
    hide() {
      mesh.visible = mist.visible = false;
    },
    update(plane, time, night, sun, strength, mistLevel) {
      mesh.visible = true;
      mesh.position.set(plane.x, plane.y, plane.z);
      mesh.rotation.y = plane.heading;
      uniforms.tint.value.copy(sun).lerp(nightCol, night);
      mist.visible = mistLevel > 0;
      if (mist.visible) {
        mist.position.copy(mesh.position);
        mist.material.color.copy(uniforms.tint.value).multiplyScalar(0.82);
        mist.material.opacity = mistLevel;
      }
      for (let i = 0; i < count; i++) {
        const p = puffs[i],
          z = ((p.z + time * 24) % period) - period / 2;
        const alpha = Math.min(1, (period / 2 - Math.abs(z)) / 160) * 0.76 * strength;
        matrix.makeScale(p.w, p.w * 0.46, alpha).setPosition(p.x, p.y, z);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mist.removeFromParent();
      mist.geometry.dispose();
      mist.material.dispose();
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mat.dispose();
      tex.dispose();
      mesh.dispose();
    },
  };
}
