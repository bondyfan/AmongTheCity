// Door treads and short access walks are created after the map was indexed.
// Use the active plans without painting a permanent gap in the city mask.
import { classify } from './interiors.js';
import { facadeRows } from './typology.js';
import { frontageAccess } from './front-access.js';

const key = (x,z) => Math.floor(x/8)*65536 + Math.floor(z/8);

export class GrassAccess {
  constructor() {
    this.grid = new Map();
    this.sources = [];
    this.fronts = new WeakMap();
  }

  update(world,x,z) {
    const interiors = world?.interiors;
    const walks = world?.clubs?.walkways;
    let n=0, changed=false;
    for (const list of [interiors?.models, interiors?.exteriors, walks, world?.stationPassages?.paving]) {
      if (!list) continue;
      for (const model of list.values()) {
        const plan = model.plan;
        const doors = plan?.block?.entrances ?? model.doors;
        if (!model.frontDoor && !plan?.approach?.some(Boolean) && !doors?.length) continue;
        const first = doors?.[0] ?? plan?.entrance;
        if (!first || Math.abs(first.x-x)>85 || Math.abs(first.z-z)>85) continue;
        if (this.sources[n] !== model) {
          this.sources[n] = model;
          changed=true;
        }
        n++;
      }
    }
    if (!changed && n===this.sources.length) return false;
    this.sources.length=n;
    this.grid.clear();
    for (const source of this.sources) this.add(world,source);
    return true;
  }

  add(world,model) {
    let plan=model.plan ?? this.fronts.get(model);
    if (!plan) {
      // The lightweight street front retains only doors and ground height.
      const f=model.f;
      const rows=facadeRows(f,classify(f));
      plan={ring:f.o, y0:model.ground+(f.y??0), rows,
        block:model.panel ? {entrances:model.doors} : null,
        typ:rows.typ, entrance:model.doors[0], ordinaryDoor:model.ordinaryDoor};
      frontageAccess(plan,world.city?.chunkIndex.get(f._home),world.terrain);
      this.fronts.set(model,plan);
    }
    const doors=plan.block?.entrances ?? [plan.entrance];
    for (let i=0;i<doors.length;i++) {
      const door=doors[i], approach=plan.approach?.[i];
      if (!door || !(approach || plan.block || model.frontDoor || model.ordinaryDoor)) continue;
      const end=approach?.end ?? (plan.block ? 1.19 : .62);
      const half=(door.w+.37)*.5;
      const a={door,end,half,step:approach?.start ?? 1.19};
      const r=end+half+.4;
      for(let x=Math.floor((door.x-r)/8); x<=Math.floor((door.x+r)/8); x++)
        for(let z=Math.floor((door.z-r)/8); z<=Math.floor((door.z+r)/8); z++) {
          const k=key(x*8,z*8);
          if(!this.grid.has(k))this.grid.set(k,[]);
          this.grid.get(k).push(a);
        }
    }
  }

  // Keep the roots clear and trim any leaf that would cross the slab.
  contains(x,z,edge) {
    const paths=this.grid.get(key(x,z));
    if(!paths)return false;
    for(const {door:d,end,half,step} of paths) {
      const px=x-d.x, pz=z-d.z;
      const along=px*d.nx+pz*d.nz, across=px*d.nz-pz*d.nx;
      const side=Math.abs(across)-(along<step ? half : .835);
      if(along<-.3 || along>end+.32 || side>.32)continue;
      if(side<.10 && along<end+.10)return true;
      if(Math.max(side,along-end)>=edge.distance)continue;
      edge.distance=Math.max(side,along-end);
      const sign=Math.sign(across);
      edge.nx=side>along-end ? d.nz*sign : d.nx;
      edge.nz=side>along-end ? -d.nx*sign : d.nz;
    }
    return false;
  }
}
