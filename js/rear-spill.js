import * as THREE from 'three';

// Two small pools per vehicle in one draw. Keep the falloff in metres:
// the headlight map's 75 cm texels would make the two lamps shimmer together.
const CAPACITY = 256;
const pose = new THREE.Matrix4(), local = new THREE.Matrix4();
const colour = new THREE.Color();
const unit = new THREE.Vector3(1,1,1);

export class RearSpill {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(4.6, 4).rotateX(-Math.PI/2).translate(0,0,1.3);
    const material = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,
      // The composite stores the wet-road mask above 1 in destination
      // alpha. Adding light must not create a puddle under every car.
      blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor,
      blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
      polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
      vertexShader: `
        varying vec2 ground;
        varying vec3 power;
        void main() {
          ground = position.xz;
          power = instanceColor;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 ground;
        varying vec3 power;
        void main() {
          // The bumper cuts off most of the light under the car. A soft
          // fan opens out behind the lens, with a little diffuse bounce.
          float z = ground.y;
          float spread = .54 + .31 * max(0.,z);
          vec2 p = vec2(ground.x/spread, (z-.34)/1.14);
          float cone = exp2(-1.6*dot(p,p));
          float bounce = exp2(-1.45*dot(ground,ground));
          float falloff = (.76*cone + .24*bounce) * smoothstep(-.65,.22,z);
          gl_FragColor = vec4(power*falloff,1.);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = this.mesh = new THREE.InstancedMesh(geo,material,CAPACITY);
    mesh.name = 'Rear lamp spill';
    mesh.count = 0;
    mesh.visible = mesh.frustumCulled = false;
    mesh.renderOrder = -.5; // over the contact shadows, under glass and spray
    mesh.setColorAt(0,colour);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
  }

  begin(night,focus) {
    this.mesh.count = 0;
    this.night = night;
    this.focus = focus;
  }

  add(root, car) {
    const mesh = this.mesh;
    if (!root.visible || !this.night || mesh.count>CAPACITY-2) return;
    const state = root.userData.carState;
    const brake = state ? state.brake : root.userData.brake?.visible;
    const lit = state ? state.lit : brake || car.ai || car._litT>0 || car===this.focus;
    const blink = car._bl;
    if (!lit && !blink) return;
    const pos = root.position, f = this.focus;
    const d2 = f ? (pos.x-f.x)**2 + (pos.z-f.z)**2 : 0;
    if (d2 >= 65*65) return;
    const air = car.air>0 ? Math.max(0,car.y-(car._surf ?? car.y)) : 0;
    const fade = this.night * Math.min(1,(65*65-d2)/2400) * Math.max(0,1-air);
    if (!fade) return;
    // The root follows the road grade. Suspension and body roll are on a
    // separate child, so pressing the brake cannot lift the pool off the road.
    pose.compose(pos,root.quaternion,unit);
    pose.elements[13] += .045-air;
    const trailer = car._tr?.grp;
    if (trailer) pose.multiply(local.compose(trailer.position,trailer.quaternion,unit));
    const rear = car.len/2 - (trailer?.position.z ?? 0);
    const mask = car.brokenLamps ?? 0;
    for (let side=-1;side<=1;side+=2) {
      if (mask & (side<0 ? 4 : 8)) continue;
      const amber = (side<0 ? blink?.L : blink?.R)?.[0]?.visible;
      if (!lit && !amber) continue;
      const red = lit ? (brake ? .049 : .016) : 0;
      colour.setRGB(red,red*.024,red*.012);
      if (amber) { colour.r+=.032; colour.g+=.012; }
      colour.multiplyScalar(fade);
      local.makeTranslation(side*car.wid*.34,0,rear).premultiply(pose);
      mesh.setMatrixAt(mesh.count,local);
      mesh.setColorAt(mesh.count++,colour);
    }
  }

  finish() {
    const mesh = this.mesh;
    mesh.visible = mesh.count>0;
    if (mesh.visible) mesh.instanceColor.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
  }
}
