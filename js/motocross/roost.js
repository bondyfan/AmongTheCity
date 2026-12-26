import { SnowSpray } from '../snow-spray.js';
import { looseSoil } from '../tyre-imprint.js';
import { YZ } from './spec.js';

// One rear contact, two narrow fans of ejecta. Keep the powder and soil
// separate so crossing a clear patch never recolours airborne particles.
export class Roost {
  constructor(scene) { this.scene = scene; }

  step(dt, b) {
    // The front can be on a different material, or in the air as the
    // powered tyre climbs a bank. Only the rear contact throws a plume.
    const active = b && !b.air && b.v > 1;
    const powder = active && (b.rear.depth ?? b.snow) > .07;
    const loose = active && !powder ? looseSoil(b.rear,b.loose) : 0;
    if (powder || loose > .23) {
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
      const depth = powder ? p.depth ?? b.snow : loose * (.16 + .57 * b.slip);
      const reach = f * Math.cos(Math.atan(b.grade));
      const x = b.x - reach*s, z = b.z - reach*c;
      // The grip sample can lag the wheel. Extrapolate over its tangent
      // for short distances, then fall back to the current wheel plane.
      const near = Math.hypot(x-p.x,z-p.z)<1.25;
      const y = near ? p.y + p.sx*(x-p.x) + p.sz*(z-p.z) : b.floor + reach*b.grade;
      const tread = { x, z, y, sx: p.sx, sz: p.sz, depth };
      if (d > 0) for (const sign of [-1,1]) {
        spray.scatter(sign < 0 ? spray.left : spray.right, tread, -s*d, -c*d, d,
          sign*c*.32, -sign*s*.32, b.v, b.slip, YZ.rearHalf*b.scale);
      }
    }
    if (this.snow?.n) this.snow.step(dt);
    if (this.soil?.n) this.soil.step(dt);
  }
}
