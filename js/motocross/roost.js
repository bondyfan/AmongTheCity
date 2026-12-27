import { SnowSpray } from '../snow-spray.js';
import { looseSoil } from '../tyre-imprint.js';
import { offroadWheels, soilWetness } from '../offroad-contact.js';
import { climate } from '../climate.js';
import { SURF } from '../surfaces.js';
import { YZ } from './spec.js';

// The driven tyre throws a plume. The unpowered front tyre only pushes
// a low bow of powder aside when its tread actually cuts into deep snow.
export class Roost {
  constructor(scene) {
    this.scene = scene;
    this.tread = {};
    this.bow = [{dust:0},{dust:0}];
  }

  displace(front, b, d) {
    const spray = this.snow, s = Math.sin(b.heading), c = Math.cos(b.heading);
    const start = spray.n;
    for (let i=0; i<2; i++) {
      const side = i ? .6 : -.6;
      spray.scatter(this.bow[i],front,-s*d,-c*d,d,c*side,-s*side,b.v,0,YZ.frontHalf*b.scale);
    }
    for (let i=start; i<spray.n; i++) {
      const p = spray.particles[i];
      p.x -= .12*s; p.z -= .12*c;
      p.floor += .12*b.grade;
      p.y = p.floor + .025;
      p.vx *= .55; p.vz *= .55; p.slope *= .55;
      p.vy *= .32;
      p.size *= .76;
      p.life *= .42;
    }
  }

  step(dt, b) {
    // The front can be on a different material, or in the air as the
    // powered tyre climbs a bank. Only the rear contact throws a plume.
    const wheels = offroadWheels(b), tyre = wheels[1];
    const p = tyre ?? b?.rear;
    const dx = tyre?.x-this.x, dz = tyre?.z-this.z;
    const distance = Math.hypot(dx,dz);
    const moved = tyre && this.b===b && distance>.001 && distance<.48+b.v*dt*1.8;
    this.b=b; this.x=tyre?.x; this.z=tyre?.z;
    const active = p && !b.air && b.v > 1 && dt<=.21 &&
      (tyre ? tyre.grounded && moved : !b.terrain?.wheels);
    const powder = active && (p.depth ?? b.snow) > .07;
    const bow = moved && dt<=.21 && b.v>2 && wheels[0]?.grounded && wheels[0].rut>.035;
    // Chunks come from the shared contact. Only fine dust remains here.
    const dry = active && !powder && climate.snow<.05 && Math.max(climate.wet,soilWetness())<.46;
    const loose = dry && p.id>=SURF.farm && p.id!=null && !(p.mud>.15) ? looseSoil(p) : 0;
    if (powder || bow || loose > .23) {
      const key = powder || bow ? 'snow' : 'soil';
      if (!this[key]) {
        const spray = this[key] = new SnowSpray(this.scene);
        spray.left = { dust: 0 };
        spray.right = { dust: 0 };
        if (key === 'soil') {
          spray.mistOnly = true;
          spray.mesh.material.color.setHex(0xa2907a);
        }
      }
      const spray = this[key], d = tyre ? distance : b.v * dt;
      const s = Math.sin(b.heading), c = Math.cos(b.heading), f = YZ.rearF * b.scale;
      const depth = powder ? p.depth ?? b.snow : loose * (.035 + .16 * b.slip);
      const reach = f * Math.cos(Math.atan(b.grade));
      const x = tyre?.x ?? b.x - reach*s, z = tyre?.z ?? b.z - reach*c;
      // The grip sample can lag the wheel. Extrapolate over its tangent
      // for short distances, then fall back to the current wheel plane.
      const near = Math.hypot(x-p.x,z-p.z)<1.25;
      const y = near ? p.y + p.sx*(x-p.x) + p.sz*(z-p.z) : b.floor + reach*b.grade;
      const tread = this.tread;
      tread.x=x; tread.z=z; tread.y=y; tread.sx=p.sx; tread.sz=p.sz; tread.depth=depth;
      if (bow) this.displace(wheels[0], b, d);
      if (d > 0 && (powder || key === 'soil')) for (let sign=-1;sign<=1;sign+=2) {
        spray.scatter(sign < 0 ? spray.left : spray.right, tread, tyre ? dx : -s*d, tyre ? dz : -c*d, d,
          sign*c*.32, -sign*s*.32, b.v, b.slip, YZ.rearHalf*b.scale);
      }
    }
    if (this.snow?.n) this.snow.step(dt);
    if (this.soil?.n) this.soil.step(dt);
  }
}
