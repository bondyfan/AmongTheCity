import { SnowSpray } from '../snow-spray.js';
import { YZ } from './spec.js';

// One rear contact, two narrow fans of ejecta. Keep the powder and soil
// separate so crossing a clear patch never recolours airborne particles.
export class Roost {
  constructor(scene) { this.scene = scene; }

  step(dt, b) {
    if (b && !b.air && b.v > 1 && (b.snow > .07 || b.loose > .23)) {
      const powder = b.snow > .07;
      const key = powder ? 'snow' : 'soil';
      if (!this[key]) {
        const spray = this[key] = new SnowSpray(this.scene);
        spray.left = { dust: 0 };
        spray.right = { dust: 0 };
        if (!powder) spray.mesh.material.color.setHex(0x825632);
      }
      const spray = this[key], d = b.v * dt;
      const s = Math.sin(b.heading), c = Math.cos(b.heading), f = YZ.rearF * b.scale;
      const p = b.rear;
      const depth = powder ? b.snow : b.loose * (.16 + .57 * b.slip);
      const tread = { x: b.x - f*s, z: b.z - f*c, y: b.floor + f*b.grade, sx: p.sx, sz: p.sz, depth };
      if (d > 0) for (const sign of [-1,1]) {
        spray.scatter(sign < 0 ? spray.left : spray.right, tread, -s*d, -c*d, d, sign*c*.32, -sign*s*.32, b.v, b.slip);
      }
    }
    if (this.snow?.n) this.snow.step(dt);
    if (this.soil?.n) this.soil.step(dt);
  }
}
