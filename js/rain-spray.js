import * as THREE from 'three';
import { lampDirectPatch } from './lampmap.js';

const LIMIT = 1024;

// Bilinear filtering rounds the edges of close spray. Mipmaps average
// its fine streaks as the sheet recedes to a few pixels.
function sprayNoise() {
  const size = 128;
  const data = Uint8Array.from({ length: size*size }, () => Math.random()*256);
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// One lit batch for the whole street. Streaks stretch along the projected
// velocity even in a mirror, broader sheets break into mist as they rise.
export class RainSpray {
  constructor(scene) {
    this.drops = Array.from({ length: LIMIT }, () => ({}));
    this.n = 0;
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry();
    geo.setIndex(quad.index);
    for (const [k,v] of Object.entries(quad.attributes)) geo.setAttribute(k, v);
    for (const [key,size] of [['centre',3], ['motion',4], ['color',4]]) {
      geo.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(LIMIT*size), size)
        .setUsage(THREE.DynamicDrawUsage));
    }
    const mat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, vertexColors: true });
    const grain = sprayNoise();
    mat.customProgramCacheKey = () => 'rain-spray-v1';
    mat.onBeforeCompile = shader => {
      lampDirectPatch(shader);
      shader.uniforms.uSprayGrain = { value: grain };
      const vary = 'varying vec2 vDrop, vGrain; varying float vMist;\n';
      shader.vertexShader = vary + 'attribute vec3 centre; attribute vec4 motion;\n' + shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.,1.,0.);')
        .replace('#include <begin_vertex>', 'vec3 transformed = centre;')
        .replace('#include <project_vertex>', `
          vec4 mvPosition = modelViewMatrix * vec4(centre, 1.);
          vec3 vel = mat3(modelViewMatrix) * motion.xyz;
          vec2 speed = vel.xy + vel.z * mvPosition.xy / max(.1,-mvPosition.z);
          float len = length(speed);
          vec2 along = len > .001 ? speed / len : vec2(0.,1.);
          vDrop = position.xy * 2.;
          vMist = step(motion.w, 0.);
          vGrain = vDrop * vec2(.38,.19) + fract(motion.xz * vec2(12.,18.));
          float width = abs(motion.w);
          float stretch = min(width * 2.2, (.006 + vMist*.032) * len);
          mvPosition.xy += along * (width + stretch) * position.y
            + vec2(along.y,-along.x) * width * position.x;
          gl_Position = projectionMatrix * mvPosition;`);
      shader.fragmentShader = 'uniform sampler2D uSprayGrain;\n' + vary + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float d = dot(vDrop,vDrop);
        float edge = max(0.,1.-d);
        // The denser core forms narrow broken jets. Fine beads catch
        // small bright highlights along the leading edge.
        float spray = edge*edge;
        if (vMist > .5) {
          float strands = texture2D(uSprayGrain,vGrain).r;
          float foam = texture2D(uSprayGrain,vGrain*2.7).r;
          spray *= .1 + .92 * smoothstep(.16,.88,.68*strands + .32*foam);
        }
        diffuseColor.a *= mix(edge, spray, vMist);
        diffuseColor.rgb *= 1.2 - .48*vDrop.y;
      `);
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'rain-spray';
    this.mesh.userData.wheelSpray = true;
    this.mesh.renderOrder = 5;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  // A sliding tread carries the thin film momentarily, releasing a low
  // bright fan. Drops in standing water still use the slower pool splash.
  atomise(p,rightX,rightZ,dirX,dirZ,speed,depth,count) {
    const first=this.n;
    this.scatter(p,rightX,rightZ,dirX,dirZ,speed,depth,count);
    for (let i=first;i<this.n;i++) {
      const q=this.drops[i];
      const carry=Math.min(24,speed)*(.32+.45*Math.random());
      q.vx+=dirX*carry+rightX*.9;
      q.vz+=dirZ*carry+rightZ*.9;
      q.vy*=1.25;
      q.slope=p.sx*q.vx+p.sz*q.vz;
      q.glint=q.width<0 ? 1.65 : 3.6;
      q.width*=1.24;
    }
  }

  scatter(p, rightX, rightZ, dirX, dirZ, speed, depth, count, mud=false, water=0, leading=false) {
    const surge = Math.min(1,water/.2);
    const energy = Math.min(1, speed / 22) ** .68 * Math.sqrt(depth)*(1+.46*surge);
    for (let i = 0; i < count && this.n < LIMIT; i++) {
      const q = this.drops[this.n++];
      q.glint = 1;
      // The leading tyres push a short curling sheet ahead of the contact
      // patch. Keep the fine spray drifting back behind both axles.
      const bow = leading && water>.025 && Math.random()<.54*surge;
      const mist = bow || Math.random() < (mud ? .17 : .28+.16*surge);
      const side = (.46 + (mud ? 2.45 : 4.9) * energy) * (.36 + .76 * Math.random());
      const back = bow ? -speed*(.7+.35*Math.random()) :
        (.34 + 3.4 * energy) * (mud ? Math.random() : Math.random() * 1.5 - .32);
      q.vx = rightX * side - dirX * back;
      q.vz = rightZ * side - dirZ * back;
      q.vy = (.53 + (mud ? 3.35 : 4.5) * energy) * (.35 + .72 * Math.random());
      if (bow) q.vy*=.67;
      q.x = p.x + rightX * .09 + (bow ? .22*dirX : 0);
      q.z = p.z + rightZ * .09 + (bow ? .22*dirZ : 0);
      q.floor = p.y + water;
      q.y = q.floor + .048;
      q.slope = p.sx*q.vx + p.sz*q.vz;
      q.soil = mud ? .045 + .13*Math.random() : 0;
      q.width = (mist ? -.12 - .19*Math.random() : .008 + .016*Math.random()) * (.54 + .64*energy);
      if (mist) q.width *= 1+.72*surge;
      if (mud && !mist) q.width *= 1.72;
      q.alpha = (mist ? .50 : .89) * (.62 + .38 * depth);
      q.age = 0;
      q.life = bow ? .16+.12*energy : (mist ? .13 : .21) + energy * (.19 + .18 * Math.random());
    }
  }

  update(dt) {
    const g = this.mesh.geometry;
    const { centre, motion, color } = g.attributes;
    for (let i = 0; i < this.n;) {
      const q = this.drops[i];
      q.age += dt;
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      q.y += (q.vy - 4.905 * dt) * dt;
      q.vy -= 9.81 * dt;
      q.floor += q.slope * dt;
      if (q.age >= q.life || q.y < q.floor) {
        this.drops[i] = this.drops[--this.n];
        this.drops[this.n] = q;
        continue;
      }
      const t = q.age / q.life;
      centre.setXYZ(i, q.x, q.y, q.z);
      motion.setXYZW(i, q.vx, q.vy, q.vz, q.width * (q.width < 0 ? 1 + .99*t : 1 - .41*t));
      const s = q.soil;
      color.setXYZW(i, s || .69*q.glint, s ? s*.61 : .82*q.glint, s ? s*.33 : .93*q.glint, q.alpha * (1 - t*t));
      i++;
    }
    g.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) centre.needsUpdate = motion.needsUpdate = color.needsUpdate = true;
  }
}
