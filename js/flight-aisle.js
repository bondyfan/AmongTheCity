import { seatAt, ROW_Z } from './airliner-layout.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// During cruise the body belongs to the aircraft. Resolve motion against
// cabin furniture in metres, independent of world terrain, pitch and bank.
export function aisleWalk(seat = '14A') {
  const row = seatAt(parseInt(seat), 'A').z - 0.35;
  let x = 0,
    z = row,
    open = false,
    door = 0;
  let entered = false,
    washed = false;
  const byDoor = () => z > 11.55;
  const inWC = () => entered;
  const nearSeat = () => Math.abs(z - row) < 0.75;
  return {
    get x() {
      return x;
    },
    get z() {
      return z;
    },
    get door() {
      return door;
    },
    get open() {
      return open;
    },
    get row() {
      return 1 + ROW_Z.findIndex((v) => v > z - 0.4);
    },
    get nearSeat() {
      return nearSeat();
    },
    get inside() {
      return inWC();
    },
    reset() {
      x = 0;
      z = row;
      open = entered = washed = false;
      door = 0;
    },
    action() {
      if (nearSeat()) return 'Sednout si na ' + seat;
      if (inWC() && !open && !washed) return 'Použít toaletu a umýt si ruce';
      if (byDoor() && !open) return 'Otevřít dveře WC';
      if (byDoor() && x < 0.09 && open) return 'Zavřít dveře WC';
      return '';
    },
    use() {
      if (nearSeat()) return 'sit';
      if (inWC() && !open && !washed) {
        washed = true;
        return 'wash';
      }
      if (!byDoor() || (open && x > 0.09)) return '';
      if (!open && !entered) z = 12.32;
      open = !open;
      return open ? 'open' : 'close';
    },
    move(dt, input, yaw, limit = -14.75) {
      door = clamp(door + (open ? 1 : -1) * dt * 2.4, 0, 1);
      const f = input?.moveZ || 0,
        r = input?.moveX || 0;
      const speed = z > 11.25 ? 0.85 : 1.65;
      const length = (dt * speed) / Math.max(1, Math.hypot(f, r));
      const dx = (r * Math.cos(yaw) + f * Math.sin(yaw)) * length;
      const dz = (f * Math.cos(yaw) - r * Math.sin(yaw)) * length;
      const oldX = x,
        oldZ = z;
      z = clamp(z + dz, x > 0.1 ? 12.09 : limit, x > 0.1 ? 12.56 : 12.68);
      const pass = door > 0.95 && z >= 12.09 && z <= 12.56;
      x = clamp(x + dx, inWC() && !pass ? 0.48 : -0.075, pass || inWC() ? 0.74 : 0.075);
      if (x > 0.56 && !entered) {
        entered = true;
        open = false;
      }
      if (x < 0.09 && entered) {
        entered = false;
        open = washed = false;
      }
      if (z < 11.4) open = false;
      return Math.hypot(x - oldX, z - oldZ);
    },
  };
}
