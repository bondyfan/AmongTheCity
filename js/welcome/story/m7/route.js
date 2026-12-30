import { track } from '../../../heist-farmer.js';
import { city, farm } from '../../../heist-route.js';

export const shop = { x: 1607.6, z: -4229.7 };
export const kuba = { x: 1605.7, z: -4229.45 };
export function meetingSpot(parked) {
  // The free Golf can spawn next to the workshop when loading a save.
  return [[shop,kuba],[{x:1597,z:-4231},{x:1595,z:-4231}],
    [{x:1610.7,z:-4225},{x:1608.8,z:-4225}]].find(pair =>
    pair.every(p=>parked.every(c=>Math.hypot(c.x-p.x,c.z-p.z)>(c.len ?? 5)*.5+.65)));
}
export const jarda = farm.yard;
export const yard = { x: 875, z: 108.7 };
export const garage = city.door;
export const bays = [
  { x: 1608.7, z: -4236.83, h: -1.49 },
  { x: 1609.2, z: -4233.15, h: -1.18 },
  { x: 1618.4, z: -4238.65, h: -1.46 },
];

// Tile 0_-1. Leave by service road 4571, over a timber crossing on
// waterway 9. Stay north of the pitches, then follow farm track 995.
export const bridge = { x: 1627.6, z: -4239.8, h: -1.42 };
export const tails = [
  { x: 1611.8, z: -4254, h: -2.78 },
  { x: 1608.5, z: -4263.8, h: -2.78 },
];
export function escapeRoute(bay) {
  const way = track([
    [bay.x, bay.z], ...(bay.x < 1614 ? [[1612.4,-4237.1],[1615.7,-4238.1]] : []),
    [1620,-4238.7],[1627.6,-4239.8],[1636,-4241.1],[1649,-4243.4],
    [1700,-4251],[1780,-4262],[1830,-4284],[1874,-4299],[1933,-4327],
    [2005,-4359],[2050,-4367],[2150,-4373],[2250,-4394],[2340,-4418],
    [2420,-4415],[2494.1,-4388.1],[2514.8,-4392.8],[2526.9,-4394.1],
    [2603.8,-4383.5],[2625.4,-4383.9],[2644.2,-4387.5],[2662.1,-4393.8],
    [2686.3,-4406],[2710.9,-4420.2],[2724,-4424],[2738,-4417],
    [2780,-4387],[2860,-4301],[2919,-4220],[2940,-4167],[2946,-4112],
    [2955,-4060],[2965,-4021],[2972,-4009],[2982,-3995],[2983.5,-3990.5]
  ]);
  return { ...way, merge: bridge.x + 12 - bay.x };
}

export function beside(p, right, forward = 0, h = p.heading) {
  const s = Math.sin(h), c = Math.cos(h);
  return { x: p.x + c * right - s * forward, z: p.z - s * right - c * forward };
}

export const ground = (world,x,z) => world.surfaceY?.(x,z)?.y ?? world.heightAt(x,z);
export function deckHeight(world) {
  const a = beside(bridge,0,-6,bridge.h), b = beside(bridge,0,6,bridge.h);
  return (ground(world,a.x,a.z) + ground(world,b.x,b.z)) * .5 + .09;
}

// The vehicle pass runs before welcome.update. Keep both poses together
// so the passenger and the rear camera see this frame's turn.
export function drive(car, world, point, heading, speed, deck) {
  const turn = heading - car.heading;
  car.steer = Math.max(-.46, Math.min(.46, Math.atan2(Math.sin(turn),Math.cos(turn)) * 6));
  car.x = point.x;
  car.z = point.z;
  car.speed = speed;
  car.heading = heading;
  const over = Math.abs(point.x - bridge.x) < 6.1 && Math.abs(point.z - bridge.z) < 3.5;
  car.y = over ? deck : ground(world,car.x,car.z);
  car._grounded = true;
  car.mesh.position.set(car.x,car.y,car.z);
  car.mesh.rotation.y = heading;
}

export function advance(way, ride, dt) {
  const { distance:s, speed } = ride;
  const left = way.length - s;
  const h = way.heading(s);
  const a = way.heading(s + 26) - h;
  const bend = Math.abs(Math.atan2(Math.sin(a),Math.cos(a)));
  const limit = s < 39 ? 11 : left < 75 ? 11 : left < 320 ? 23 : 29;
  const target = Math.min(limit, 31 / (1 + bend * 1.65), Math.sqrt(7 * left) + .25);
  ride.speed += Math.min(4.4 * dt, Math.max(-6 * dt, target - speed));
  ride.distance = Math.min(way.length, s + ride.speed * dt);
  if (ride.distance === way.length) ride.speed = 0;
}
