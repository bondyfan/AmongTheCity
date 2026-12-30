import { shoots } from './brozanska-ultra/gardens/plants.js';
import { DoubleSide, MeshLambertMaterial } from 'three';
import { climate } from './climate.js';
import { GardenContacts } from './brozanska-ultra/contacts.js';
import { gardenHouse, gardenPlan } from './garden-plan.js';
import { gardenMesh } from './garden-mesh.js';
import { FenceBreaks } from './fence-breaks.js';
import { distPointToSegment, pointInPolygon } from './geo.js';
import { CHUNK } from './config.js';
import { near } from './plot-site.js';
import { neighbours, sharedBoundary } from './garden-shared.js';
import { foldGate } from './garden-gates.js';
import { updateGates } from './garden-access.js';
import { VillageGardens } from './village-gardens/residents.js';

// Independent of shell streaming: the economy preset has doors, but no
// full models until a player approaches them. All tiers use the same plan.
export class GardenStream {
  contacts = new GardenContacts();
  material = new MeshLambertMaterial({vertexColors:true});
  live = new Map();
  gated = new Set();
  manual = new Set();
  paved = new Set();
  queue = [];
  refit = new Set();
  rejected = new WeakSet();
  revision = 0;

  constructor(world,region) {
    this.world = world;
    this.region = region;
    this.fences = new FenceBreaks(world);
  }

  foliage = () => this.leafKit ??= {
    shapes:shoots(),
    skin:{leaves:new MeshLambertMaterial({vertexColors:true,side:DoubleSide})},
  };

  // The solo loan may arrive before the first mesh or even before scan().
  // Consult the same parcels once per search, without streaming extra meshes.
  parkingTest() {
    const cache=new Map();
    return (x,z,heading)=>{
      const s=Math.sin(heading),c=Math.cos(heading);
      const i1=Math.floor((x+30)/CHUNK),j1=Math.floor((z+30)/CHUNK);
      for (let i=Math.floor((x-30)/CHUNK);i<=i1;i++) for (let j=Math.floor((z-30)/CHUNK);j<=j1;j++) {
        const cell=this.world.city.chunkIndex.get(i+','+j);
        for (const f of cell?.buildings??[]) {
          if (this.rejected.has(f) || !near(f,x,z,30) || !gardenHouse(f)) continue;
          if (!cache.has(f)) {
            const plan=this.live.get(f._id)?.plan ?? gardenPlan(this.world,f,this.region);
            cache.set(f,plan && {
              ring:plan.poly?.map(p=>[p.x,p.z]),
              edges:[...plan.sections,...(plan.openings??[]).map(g=>[g.a,g.b]),...(plan.drives??[]),
                ...(plan.gate ? [plan.gate] : [])],
            });
          }
          const plot=cache.get(f);
          if (plot===null) return false;
          if (!plot) continue;
          if (plot.ring && pointInPolygon(x,z,plot.ring)) return false;
          // Swept discs cover both bumpers, the driver's door and pull-out.
          for (const [a,b] of plot.edges) {
            if (Math.abs(a.x-x)>13 || Math.abs(a.z-z)>13) continue;
            for (let k=-2;k<=3;k++) {
              if (distPointToSegment(x-s*k,z-c*k,a.x,a.z,b.x,b.z)<1.48) return false;
            }
            if (distPointToSegment(x-c*1.65,z+s*1.65,a.x,a.z,b.x,b.z)<.62) return false;
          }
        }
      }
      return true;
    };
  }

  forEachDogYard(focus,range,visit) {
    for (const item of this.live.values()) {
      const {yard}=item.plan;
      if (!item.remove || !yard) continue;
      const [a,b]=yard.points;
      if (distPointToSegment(focus.x,focus.z,a.x,a.z,b.x,b.z)<=range) visit(yard);
    }
  }

  scan(candidates,interiors) {
    const low = !interiors.prefetch, far = interiors.drawR > 200;
    const range = low ? 64 : far ? 108 : 85;
    const budget = low ? 18 : far ? 38 : 28;
    const keep = new Set();
    if (interiors.focus) {
      this.x = interiors.focus.x;
      this.z = interiors.focus.z;
    }
    this.ranks = new Map();
    this.queue.length = 0;
    for (const [distance,f] of candidates) {
      if (distance > range+12 || keep.size >= budget) break;
      const id = f._id, current = this.live.get(id);
      if ((distance > range && !current) || this.rejected.has(f) || !gardenHouse(f) ||
          interiors.models.get(id)?.damaged || this.world.stores?.recs?.has(id)) continue;
      if (current && current.f !== f) this.drop(id);
      const detail = !low && distance < (far ? 46 : 32) + (current?.detail ? 8 : 0);
      this.ranks.set(id, distance);
      if (this.live.has(id)) {
        keep.add(id);
        if (current.leaves) current.leaves.geometry = distance < 10 ? this.leafKit.shapes.near : this.leafKit.shapes.distant;
      }
      if (!this.live.has(id) || detail!==current.detail) this.queue.push({id,f,detail});
    }
    for (const id of this.live.keys()) if (!keep.has(id)) this.drop(id);
    this.budget = budget;
    this.queue.reverse();
  }

  step(focus,dt) {
    this.fences.step(dt,focus);
    // A warp can precede the next quarter-second neighbourhood scan.
    if (focus && Math.hypot(focus.x-this.x,focus.z-this.z) > 60) {
      this.queue.length = 0;
      for (const id of this.live.keys()) this.drop(id);
      return;
    }
    // At most one new draw per frame. A costly survey yields before the
    // mesh. Missing map / height data is retried on the next nearby scan.
    const end = performance.now()+1.1;
    while (this.queue.length || this.refit.size) {
      let job;
      if (this.refit.size) {
        const [key]=this.refit;
        this.refit.delete(key);
        const other=this.live.get(key);
        if (!other) continue;
        job={id:key,f:other.f,detail:other.detail,plan:other.plan};
      } else job=this.queue.pop();
      const {id,f,detail} = job, old = this.live.get(id);
      let evict;
      if (!old && this.live.size >= this.budget) {
        let far = this.ranks.get(id);
        for (const other of this.live.keys()) {
          if (this.ranks.get(other) > far) {
            far = this.ranks.get(other);
            evict = other;
          }
        }
        if (evict === undefined) continue;
      }
      if (!old && this.world.built && !this.world.built.get(f._home)) continue;
      const plan = old?.plan ?? job.plan ?? gardenPlan(this.world,f,this.region);
      if (plan === false) this.rejected.add(f);
      if (plan) {
        if (performance.now() >= end && !job.plan) {
          this.queue.push({...job,plan});
          break;
        }
        if (evict !== undefined) this.drop(evict);
        const visiblePlan=sharedBoundary(plan,id,this.live);
        const item = { f,plan,detail,caps:visiblePlan.caps,
          ...gardenMesh(id,visiblePlan,this.region,detail,this.material,this.foliage) };
        item.gates?.forEach((g,i)=>{
          const previous=old?.gates?.[i];
          if (!previous) { g.fresh=true; return; }
          g.hold=previous.hold;
          foldGate(g,previous.travel);
        });
        // Detail changes do not move any post or blade of grass.
        if (old) {
          const visible = !!old.remove;
          if (visible) this.unmountFence(old);
          this.releaseMesh(old);
          this.range(item);
          item.remove = old.remove;
          if (visible) {
            this.mountFence(item);
            this.world.scene.add(item.mesh);
            if (old.caps?.length || item.caps?.length) this.refitNeighbours(item);
          }
        } else if (!this.manual.has(id)) this.attach(item);
        this.live.set(id,item);
        break;
      }
      if (performance.now() >= end) break;
    }
    if (this.bare !== climate.bare) {
      this.bare = climate.bare;
      for (const item of this.live.values()) this.range(item);
    }
    updateGates(this,dt);
    this.village?.update(this,focus);
  }

  range(item) {
    const {mesh,f,pathCount,bareCount,coast} = item;
    const start = this.paved.has(f._id) ? pathCount : 0;
    const end = climate.bare && !coast ? bareCount : mesh.geometry.index.count;
    if (item.leaves) item.leaves.visible = end > bareCount;
    mesh.geometry.setDrawRange(start,end-start);
  }

  mountFence(item) {
    const {parts,f,high}=item;
    this.fences.mount(f._id,parts,item);
    if (item.gates) this.gated.add(item);
    for (const piece of parts) if (!piece.broken) this.mountPiece(piece,high);
  }

  mountPiece(piece,high) {
    const {a,b,kind} = piece;
    const lo = Math.min(a.y,b.y)-.19, hi = Math.max(a.y,b.y)+high+.13;
    if (kind === 'pier') piece.clear = this.contacts.disc(a.x,a.z,.108,lo,hi);
    else if (piece.panels) {
      const joints=new Set();
      const clear=piece.panels.map(({a,b})=>this.contacts.segment(a.x,a.z,b.x,b.z,.04,
        Math.min(a.y,b.y)+.07,Math.max(a.y,b.y)+high,joints));
      piece.clear=()=>{ for (const remove of clear) remove(); };
    } else if (kind === 'gate') {
      const wall = this.contacts.segment(a.x,a.z,b.x,b.z,.047,a.y+.15,a.y+high,false);
      const tip = this.contacts.disc(b.x,b.z,.047,a.y+.15,a.y+high);
      piece.clear = () => { wall(); tip(); };
    } else piece.clear = this.contacts.segment(a.x,a.z,b.x,b.z,.108,lo,hi,false);
  }

  unmountFence(item) {
    this.gated.delete(item);
    const {parts,f}=item;
    this.fences.unmount(f._id,parts);
    for (const p of parts) {
      p.clear?.();
      p.clear = null;
    }
  }

  attach(item) {
    const {mesh,plan} = item;
    if (plan.kitchen) (this.village??=new VillageGardens()).sites.add(plan.kitchen);
    const remove = item.remove = [];
    this.mountFence(item);
    if (plan.path.length) {
      const path = plan.path, vector = p=>[p.x,p.y,p.z];
      const [a,,b] = path[0].map(vector), [d,,c] = path.at(-1).map(vector);
      // A footprint for grass only. Preserve the existing walking surface.
      remove.push(this.contacts.triangle(a,b,c),this.contacts.triangle(a,c,d));
      if (this.ranks.get(item.f._id)<40) this.revision++;
    }
    this.range(item);
    this.world.scene.add(mesh);
    this.refitNeighbours(item);
  }

  refitNeighbours(item) {
    const id=item.f._id;
    for (const [key,other] of this.live) {
      if (key>id && neighbours(item.plan,id,other.plan,key)) this.refit.add(key);
    }
  }

  detach(item) {
    if (!item.remove) return;
    if (item.plan.kitchen) this.village.drop(item.plan.kitchen);
    item.mesh.removeFromParent();
    this.unmountFence(item);
    for (const remove of item.remove) remove();
    item.remove = null;
    this.refitNeighbours(item);
    if (item.plan.path.length && (this.ranks.get(item.f._id) ?? 0)<40) this.revision++;
  }

  // The hand-drawn Ultra gardens arrive independently, one at a time.
  // Change ownership synchronously, including each garden's solid shapes.
  surveyed(id,active) {
    const item = this.live.get(id);
    if (active) {
      this.manual.add(id);
      if (item) this.detach(item);
    } else if (this.manual.delete(id) && item) this.attach(item);
  }

  // A local Ultra facade can supply more detailed paving inside our gate.
  paving(id,active) {
    if (active) this.paved.add(id);
    else this.paved.delete(id);
    const item = this.live.get(id);
    if (item) this.range(item);
  }

  releaseMesh(item) {
    item.mesh.removeFromParent();
    item.mesh.geometry.dispose();
    item.gateGeometry?.dispose();
    item.leaves?.dispose();
  }

  drop(id) {
    const item = this.live.get(id);
    this.detach(item);
    this.releaseMesh(item);
    this.live.delete(id);
    this.refit.delete(id);
  }

  dispose() {
    for (const id of this.live.keys()) this.drop(id);
    this.queue.length = 0;
    this.ranks?.clear();
    this.manual.clear();
    this.paved.clear();
    this.fences.dispose();
    this.material.dispose();
    this.leafKit?.shapes.near.dispose();
    this.leafKit?.shapes.distant.dispose();
    this.leafKit?.skin.leaves.dispose();
  }
}
