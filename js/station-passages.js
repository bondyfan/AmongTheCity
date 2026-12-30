import { chunkKey, pointInPolygon } from './geo.js';
import { CHUNK } from './config.js';
import { definitions, prepare, local, worldAt, landing, floorAt, deckAt, nearestOnDeck, nearestInside, fencedOut, inRect, DEPTH } from './station-layout.js';
import { makeBelts } from './station-belts.js';
import { kolinPassage } from './station-kolin.js';
import { pardubiceStation } from './pardubice-station.js';
import { garageCut, rampPaving } from './palac/garage-plan.js';
import { brnoPlan } from './brno-nadrazi/plan.js';
import { brnoStation } from './brno-nadrazi/station.js';
import { landingHeight } from './brno-nadrazi/passages.js';
import { PragueStation } from './praha-nadrazi/station.js';

// The station underpasses: what is drawn, what is walked on,
// what holds a walker in, and the holes the stair mouths leave in the ground.
// The plan of each station is plain data in js/station-layout.js.
const builders = { 'Kolín': kolinPassage, 'Pardubice hl. n.': pardubiceStation };

// Ground photos, paved polygons and mapped flat footways all cover the same
// stair mouth. Cut them with the same rectangle, keeping the rest of each
// streamed chunk and its existing material/shader (including its ortho map).
function cutMaterial(s, source) {
  let mat = s.materials.get(source);
  if (mat) return mat;
  mat = source.clone();
  if (source.defines) mat.defines = { ...source.defines };
  const previous = source.onBeforeCompile;
  mat.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.stationTop = s.ceiling;
    shader.vertexShader =
      'varying vec3 stationPoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nstationPoint=(modelMatrix*vec4(transformed,1.)).xyz;',
      );
    const axis = 'vec2(' + s.c.toFixed(8) + ',' + s.s.toFixed(8) + ')';
    const n = (value) => value.toFixed(2);
    const check = (s.cuts ? s.flights.concat(s.cuts) : s.flights)
      .map(({ span: r, below }) => `(${below ? 'stationPoint.y<stationTop-'+n(below)+' && ' : ''}u>${n(r.u0 - 0.01)} && u<${n(r.u1 + 0.01)} && v>${n(r.v0 - 0.01)} && v<${n(r.v1 + 0.01)})`)
      .join(' || ');
    const box = s.under;
    shader.fragmentShader =
      'varying vec3 stationPoint; uniform float stationTop;\n' +
      shader.fragmentShader.replace(
        'void main() {',
        `void main() {
      vec2 offset=stationPoint.xz-vec2(${s.x.toFixed(2)},${s.z.toFixed(2)});
      float u=dot(offset,${axis}), v=dot(offset,${axis}.yx*vec2(-1.,1.));
      if(stationPoint.y<stationTop && u>${n(box.u0 - 1)} && u<${n(box.u1 + 1)} && v>${n(box.v0 - 1)} && v<${n(box.v1 + 1)} && (${check})) discard;`,
      );
  };
  mat.customProgramCacheKey = () => source.customProgramCacheKey() + s.name;
  s.materials.set(source, mat);
  source.addEventListener('dispose', () => mat.dispose());
  return mat;
}

export class StationPassages {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.parkingCut = garageCut();
    this.paving = [rampPaving()];
    this.prague = new PragueStation(scene, world);
    this.stations = [...definitions, { ...brnoPlan(), build: brnoStation, landingHeight }]
      .map((d) => ({ ...prepare(d), materials: new WeakMap(), ceiling: { value: 0 } }));
  }
  nearby(x, z, reach = 95) {
    return this.stations.find((s) => {
      const { u, v } = local(s, x, z);
      return u > s.box.u0 - reach && u < s.box.u1 + reach && v > s.box.v0 - reach && v < s.box.v1 + reach;
    });
  }
  // The station lives for the session, while the city round it streams.
  // An instanced platform or underpass can otherwise stay on the GPU draw
  // list kilometres beyond the last visible chunk. Keep its physics live.
  updateVisibility(eye, edgeFar) {
    const reach = Math.max(400, edgeFar ?? 900);
    for (const s of this.stations) {
      if (!s.group) continue;
      const {u, v} = local(s, eye.x, eye.z);
      const visible = inRect(s.under, u, v, reach + 20);
      if (!visible && s.group.visible) s.dress?.sleep?.();
      s.group.visible = visible;
      // The canopies and the bay extend past the stair and deck bounds.
      if (s.platformsGroup) s.platformsGroup.visible = inRect(s.box, u, v, reach + 260);
    }
  }
  advanceEscalator(dt, player) {
    this.nearby(player.pos.x, player.pos.z)?.belts?.advance(dt, player);
  }
  // `night` is the sky's 0..1 darkness, for whatever the station lights.
  update(x, z, night = 0, settings) {
    this.prague.update(x, z, night, settings);
    const s = this.nearby(x, z, 400);
    if (!s) return;
    if (!s.group) {
      if (!this.world.terrain.ready(s.x, s.z)) return;
      for (const f of s.flights) {
        const top = landing(f, s.beyond),
          p = worldAt(s, top.u, top.v);
        // (Kolín reads it as it always did; Pardubice has a bridge overhead)
        f.top = s.landingHeight?.(this.world, f, s.beyond) ??
          (s.deck ? this.world.heightAt(p.x, p.z, this.world.terrain.heightAt(p.x, p.z) + 1) : this.world.heightAt(p.x, p.z));
      }
      const tops = s.flights.map((f) => f.top);
      s.tops = new Map(s.flights.map((f) => [f.c, f.top]));
      s.bottom = Math.min(...tops) - DEPTH;
      s.ceiling.value = Math.max(...tops) + 1.5;
      if (s.deck) {
        s.deck.y = this.world.terrain.heightAt(s.x, s.z) + s.deck.rise;
        for (const f of s.ramps) {
          const p = worldAt(s, ...(f.axis === 'u' ? [f.a, f.c] : [f.c, f.a]));
          f.base = this.world.heightAt(p.x, p.z, this.world.terrain.heightAt(p.x, p.z) + 1);
          f.top = s.deck.y;
        }
      }
      s.group = (s.build ?? builders[s.name])(s, this.scene, this.world);
      s.belts = makeBelts(s, s.group);
    }
    s.dress?.update(night, x, z);
  }
  cutAt(cx, cz, chunk) {
    // only the chunks a stair mouth can lie in: within reach of the underground
    const x = (cx + 0.5) * chunk, z = (cz + 0.5) * chunk;
    const near = cut => cut && Math.abs(x-cut.x)<chunk/2+64 && Math.abs(z-cut.z)<chunk/2+64;
    if (near(this.parkingCut)) return this.parkingCut;
    if (near(this.world.clubs?.cut)) return this.world.clubs.cut;
    return this.stations.find(st => {
      const {u,v} = local(st, x, z);
      return inRect(st.under, u, v, chunk * 1.5);
    });
  }
  // Street props need the actual opening, not cuts in foundations
  // beneath intact pavement. The survey height alone spans both.
  surfaceOpening(x,z,pad=0) {
    const site=this.cutAt(Math.floor(x/CHUNK),Math.floor(z/CHUNK),CHUNK);
    if (!site) return false;
    const {u,v}=local(site,x,z);
    return site.flights.some(f=>!f.below && inRect(f.span,u,v,pad));
  }
  // The paved area for a whole rail yard is rendered by the cell of its
  // first vertex. In Pardubice that vertex is over 400 m from the stairs.
  railCut(key) {
    const paved=this.world.city?.chunkIndex?.get(key)?.paved;
    if (!paved) return;
    for (const area of paved) {
      if (area._home!==key || (area.t!=='yard' && area.t!=='platform')) continue;
      for (const station of this.stations) for (const {span:r} of station.flights) {
        const p=worldAt(station,(r.u0+r.u1)/2,(r.v0+r.v1)/2);
        if (pointInPolygon(p.x,p.z,area.o)) return station;
      }
    }
  }
  cut(group, cx, cz, chunk) {
    if (!group) return;
    const s = this.cutAt(cx, cz, chunk);
    const rail = !s && this.railCut(cx+','+cz);
    if (!s && !rail) return;
    group.traverse((o) => {
      if (o.name === 'terraces' && (s === this.parkingCut || s === this.world.clubs?.cut)) return;
      if (!o.isMesh || o.isInstancedMesh || !o.material || o.material.isShaderMaterial) return;
      // WebGPU draws the mesh directly. Keep the live ceiling, which may
      // be surveyed after this chunk arrived, off the shared material.
      if (rail) {
        if (o.material.userData?.streetSurface) o.passageCut=rail;
        return;
      }
      o.passageCut = s;
      o.material = Array.isArray(o.material)
        ? o.material.map((m) => cutMaterial(s, m))
        : cutMaterial(s, o.material);
    });
  }
  // Street pedestrians and seats also stand on raised platform paving.
  walkSurface(x, z, limit = Infinity) {
    if (this.prague.near(x,z)) return this.prague.floor(x,z,limit);
    // Both Brno and Pardubice can remain built after a train journey.
    for (const s of this.stations) {
      if (!s.dress?.surface || Math.abs(x-s.x)>265 || Math.abs(z-s.z)>230) continue;
      const { u, v } = local(s, x, z);
      return floorAt(s, u, v, limit) ?? s.dress.surface(u, v);
    }
    return null;
  }
  floor(x, z, limit) {
    if (this.prague.near(x,z)) return this.prague.floor(x,z,limit);
    const s = this.nearby(x, z);
    if (!s?.group) return null;
    const { u, v } = local(s, x, z);
    return s.dress?.threshold?.(u, v, limit) ?? floorAt(s, u, v, limit)
      ?? deckAt(s, u, v, limit) ?? s.dress?.floor?.(u, v, limit) ?? null;
  }
  inside(x, z, y) {
    if (this.prague.near(x,z)) return this.prague.inside(x,z,y);
    const s = this.nearby(x, z);
    if (!s?.group) return false;
    const { u, v } = local(s, x, z);
    // up on the footbridge, between its glass walls
    if (s.deck && y > s.bottom + DEPTH + 3) return deckAt(s, u, v, y + 0.5) !== null && y > s.deck.y - 4;
    if (y > s.bottom + DEPTH + 3) return false;
    if (floorAt(s, u, v, y + 0.5) !== null && y < s.bottom + DEPTH - 0.22) return true;
    const buildings = this.world.city.chunkIndex.get(chunkKey(x,z))?.buildings;
    return buildings?.some(b => b.t === 'train_station' && pointInPolygon(x,z,b.o)) ?? false;
  }
  // Under a station canopy (a mapped roof, one the station built itself, or a
  // platform canopy that registered itself as extraCover) the camera stays low.
  covered(x, z) {
    if (this.prague.near(x,z)) return this.prague.lid(x,z) !== null;
    const s = this.nearby(x, z, 140);
    if (!s) return false;
    if (this.extraCover?.(x, z)) return true;
    if (s.dress?.cover) {
      const { u, v } = local(s, x, z);
      if (s.dress.cover(u, v)) return true;
    }
    const buildings = this.world.city.chunkIndex.get(chunkKey(x, z))?.buildings;
    return buildings?.some?.((b) => b.t === 'roof' && pointInPolygon(x, z, b.o)) ?? false;
  }
  // The underside of whatever the station has built over (x, z), or null: the
  // camera is kept below it (js/main.js), so it never looks through a canopy.
  lid(x, z) {
    if (this.prague.near(x,z)) return this.prague.lid(x,z);
    const s = this.nearby(x, z, 140);
    if (!s) return null;
    const { u, v } = local(s, x, z),
      own = s.dress?.lid?.(u, v) ?? null;
    if (own !== null) return own;
    const roof = this.world.city.chunkIndex.get(chunkKey(x, z))?.buildings?.find?.((b) => b.t === 'roof' && pointInPolygon(x, z, b.o));
    return roof ? this.world.terrain.heightAt(x, z) + (roof.h ?? 4.3) - 0.25 : null;
  }
  // Keep a walker below the surface in the union of rooms and flights.
  // The upper landing is deliberately open onto the ordinary station floor.
  contain(pos, y, r) {
    if (this.prague.near(pos.x,pos.z)) return this.prague.contain(pos,y,r);
    const s = this.nearby(pos.x, pos.z);
    if (!s?.group) return false;
    const { u, v } = local(s, pos.x, pos.z);
    if (s.deck && y > s.bottom + DEPTH + 1) {
      // on the bridge or high on one of its ramps: the glass keeps him on it
      const on = inRect(s.box, u, v, 2) ? nearestOnDeck(s, u, v, r) : null;
      if (!on || on.d > 1.2 || on.d < 1e-6 || Math.abs(y - on.y) > 0.9 || on.y - on.base < 1.2) return false;
      Object.assign(pos, worldAt(s, on.u, on.v));
      return true;
    }
    if (!inRect(s.under, u, v, 1) || s.dress?.openEnd?.(u, v)) return false;
    if (s.walled) {
      const out = fencedOut(s, u, v, y, r);
      if (out) {
        Object.assign(pos, worldAt(s, out.u, out.v));
        return true;
      }
    }
    if (y > s.bottom + DEPTH - 0.35) return false;
    const best = nearestInside(s, u, v, r);
    if (!best || best.d > 1.2) return false;
    Object.assign(pos, worldAt(s, best.u, best.v));
    return true;
  }
}
