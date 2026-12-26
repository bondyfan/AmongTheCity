// Meter incident light at the eye. Reading the finished image would feed the
// exposure back into itself and let headlamps, the sun disc and UI set the iris.
import { MathUtils, ShaderLib, Vector3 } from 'three';
import './heightfog.js';
import { DEPTH } from './station-layout.js';
import { roof, axis, shade } from './indoor-light/profiles.js';

const { smoothstep } = MathUtils;
const forward = new Vector3();
const homeLoss = sun => 2.1 + 1.25 * sun;
const shopLoss = sun => 1.35 + .85 * sun;
const METER_TIME = .1, OPEN_TIME = .83, CLOSE_TIME = .28;

// The hemisphere reaches even a closed room, especially without shadows.
// Attenuate the light on surfaces under the roof, BEFORE either ACES pass.
// Keep the sky and everything seen beyond the walls at street brightness.
// Like heightfog, use shared typed arrays so streaming a new material needs
// no per-frame traversal. Only world meshes participate, never HUD sprites.
const tone = '#include <tonemapping_fragment>';
for (const name of ['basic', 'lambert', 'phong', 'standard', 'physical']) {
  const lib = ShaderLib[name];
  Object.assign(lib.uniforms, {
    atcRoof: { value: roof }, atcRoofAxis: { value: axis }, atcShade: { value: shade },
  });
  lib.fragmentShader = /* glsl */ `
    uniform vec4 atcRoof;
    uniform vec2 atcRoofAxis;
    uniform vec3 atcShade;
  ` + lib.fragmentShader.replace(tone, /* glsl */ `
    #if defined( USE_FOG ) && defined( ATC_FOG_PARS )
      if (atcShade.x > 0.) {
        vec3 p = cameraPosition + vAtcRay;
        vec2 d = p.xz - atcRoof.xy;
        vec2 u = atcRoofAxis;
        vec2 edge = atcRoof.zw - abs(vec2(dot(d, u), dot(d, vec2(-u.y, u.x))));
        float wall = smoothstep(-.05, .26, min(edge.x, edge.y));
        float slab = smoothstep(-.3, -.05, min(p.y - atcShade.y, atcShade.z - p.y));
        // Keep a hot lamp or a shaft of direct sun brighter than the fill.
        float hot = smoothstep(.8, 3., max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b));
        gl_FragColor.rgb *= 1. - atcShade.x * wall * slab * (1. - .45 * hot);
      }
    #endif
    ${tone}
  `);
}

function volume(x, z, hu, hv, ux, uz, bottom, top) {
  roof[0] = x; roof[1] = z; roof[2] = hu; roof[3] = hv;
  axis[0] = ux; axis[1] = uz; shade[1] = bottom; shade[2] = top;
}

// Approximate the fraction of the view filled by a bright opening. A
// small window across the room should stay white, even when centred.
function opening(eye, x, y, z, area) {
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
  const r2 = dx * dx + dy * dy + dz * dz;
  const facing = (forward.x * dx + forward.y * dy + forward.z * dz) / Math.sqrt(.01 + r2);
  return smoothstep(facing, .1, .95) * area / (area + r2);
}

function daylightView(model, eye) {
  const { fr, block, entrance, y0, sH } = model.plan;
  const h = model.house, flat = h?.flat;
  let light = 0;
  if (flat) {
    for (const w of flat.windows) {
      const u = flat.door.u + (w.left + w.right) / 2;
      const v = flat.door.v + flat.side * (flat.depth + w.reach);
      light += opening(eye, fr.cx + fr.ux * u + fr.vx * v, h.floor.y + (w.top + w.base) / 2,
        fr.cz + fr.uz * u + fr.vz * v, (w.right - w.left) * (w.top - w.base));
    }
  } else if (eye.y < y0 + sH && entrance) {
    for (const d of block?.entrances ?? [entrance]) {
      light += opening(eye, d.x, y0 + 1.3, d.z, d.w * 2.2);
    }
  }
  return Math.min(1, light);
}

function buildingVolume(plan) {
  const f = plan.fr;
  volume(f.cx, f.cz, f.hu, f.hv, f.ux, f.uz, plan.y0, plan.top);
}

function shopVolume(shop) {
  const s = shop.site;
  volume(s.ox, s.oz, s.hu, s.hv, s.ux, s.uz, shop.base + s.floor, shop.base + Math.max(s.hF, s.hB));
}

// Keep the room dark through an open door even from the pavement. The
// camera itself still meters the street until it crosses the threshold.
function approach(world, pos, eye, sun) {
  const { x, y, z } = pos;
  const shop = world.stores?.near(x, z, 7);
  if (shop) {
    const d = Math.hypot(shop.doorX - x, shop.doorZ - z, shop.base + shop.site.floor + 1.5 - y);
    if (d < 7) {
      shopVolume(shop);
      return shopLoss(sun) * (1 - smoothstep(d, 2.5, 7));
    }
  }
  // The visit already tracks the nearest panel entrance. For generic
  // doors limit the extra scan of streamed models to a few times a second.
  if (eye.scan <= 0) {
    eye.near = world.interiors?.nearestEntrance?.(x, z, 8)?.plan;
    eye.scan = .15;
  }
  const p = world.interiors?.visit?.house?.p ?? eye.near;
  if (!p?.entrance || y >= p.top || y < p.y0 - .5) return 0;
  let d = 7;
  for (const e of p.block?.entrances ?? [p.entrance]) {
    d = Math.min(d, Math.hypot(e.x - x, e.z - z, p.y0 + 1.5 - y));
  }
  if (d === 7) return 0;
  buildingVolume(p);
  return homeLoss(sun) * (1 - smoothstep(d, 2.5, 7));
}

// Recover most of the incident light lost indoors. Even an opening
// filling the view only closes the iris partway until we step outside.
function enclosed(eye, loss, glare = 0) {
  eye.loss = loss;
  return loss * (.86 - .18 * glare);
}

// Return the exposure offset in stops. Query the camera, so the chase
// view, the walker and a car in a garage all cross the same boundary.
function meter(world, camera, eye, sun) {
  const { x, y, z } = camera.position;
  const { clubs, interiors, stores, airport, stationPassages } = world;
  eye.loss = 0;
  if (clubs?.inside(x, z, y)) {
    const { p, base, plan } = clubs.near;
    if (clubs.near.terrace?.(x,z,y)) return 0;
    volume(p.x + p.s * p.end / 2, p.z + p.c * p.end / 2, p.width, p.end / 2,
      p.c, -p.s, base, base + p.drop + plan.H);
    return enclosed(eye, 1.45 + .6 * sun);
  }
  const shop = stores?.at(x, z);
  if (shop && y >= shop.base + shop.site.floor && y < stores.lid(x, z)) {
    const s = shop.site;
    const floor = shop.base + s.floor;
    shopVolume(shop);
    camera.getWorldDirection(forward);
    const glare = opening(camera.position, s.door.x, floor + 1.4, s.door.z, s.door.w * 3);
    return enclosed(eye, shopLoss(sun), glare);
  }
  const glazed = .45 + .5 * sun;
  const model = interiors?.modelAt(x, z);
  const plan = model?.plan;
  if (plan && y >= plan.y0 && y < plan.top) {
    if (model === interiors.palac) {
      // The underground parking deck has no skylights. The gallery above
      // it has its own baked lighting and a glazed roof.
      if (y >= plan.y0 + plan.sH) return glazed;
      volume(x, z, 220, 220, 1, 0, plan.y0, plan.y0 + plan.sH - .5);
      return enclosed(eye, 1.95 + sun);
    }
    buildingVolume(plan);
    camera.getWorldDirection(forward);
    return enclosed(eye, homeLoss(sun), daylightView(model, camera.position));
  }
  if (stationPassages?.inside(x, z, y)) {
    const s = stationPassages.nearby(x, z);
    // A street-level glazed foyer can exist without a modelled underpass.
    if (!s || y >= s.bottom + DEPTH - .22) return glazed;
    volume(x, z, 180, 180, 1, 0, s.bottom, s.bottom + DEPTH - .3);
    return enclosed(eye, 1.8 + sun);
  }
  if (airport?.covered(x, z) && y >= airport.floor(x, z, Infinity) && y < airport.lid(x, z)) {
    return glazed;
  }
  eye.loss = approach(world, camera.position, eye, sun);
  return 0;
}

export class EyeExposure {
  stops = 0;
  reading = 0;
  shade = 0;
  scan = 0;

  begin(renderer, sky, world, camera, elapsed) {
    const day = smoothstep(sky.sunDir.y, 0, .16) * (1 - smoothstep(sky.nightK, 0, .45));
    if (!world || !day) {
      this.stops = this.reading = this.shade = 0;
      return;
    }
    const dt = Math.min(elapsed, .1);
    const sun = smoothstep(sky.sunI, 0, 3);
    this.scan -= dt;
    // Resolve a camera rig before testing the roof. In a cut from a hall to
    // a street view the player can still be standing under the ceiling.
    camera.updateMatrixWorld?.();
    const target = meter(world, camera, this, sun);
    if (!target && !this.loss && !this.stops && !this.shade) return;
    // Two coupled exponential responses in stops. Integrate both over
    // the frame so a slower device gets the same delay at the threshold.
    const a = Math.exp(-dt / METER_TIME);
    const reading = target + (this.reading - target) * a;
    const tau = reading > this.stops ? OPEN_TIME : CLOSE_TIME;
    const b = Math.exp(-dt / tau);
    const lag = (this.reading - target) * METER_TIME / (METER_TIME - tau);
    this.stops = target + (this.stops - target) * b + lag * (a - b);
    this.reading = reading;
    this.shade += (this.loss - this.shade) * (1 - Math.exp(-dt / .08));
    if (!target && this.stops < .001) this.stops = this.reading = 0;
    if (!this.loss && this.shade < .001) this.shade = 0;
    if (!this.stops && !this.shade) return;
    this.base = sky.exposure;
    shade[0] = 1 - 2 ** (-day * this.shade);
    renderer.toneMappingExposure = this.base * 2 ** (day * this.stops);
  }

  end(renderer) {
    if (this.base == null) return;
    renderer.toneMappingExposure = this.base;
    this.base = null;
    shade[0] = 0;
  }
}
