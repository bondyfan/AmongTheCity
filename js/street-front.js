import { frontageAccess } from './front-access.js';
import { doorKit, ordinaryDoor } from './front-door-kit.js';
import { dressFloor } from './front-detail.js';
import { facadeRows, edgeRoles } from './typology.js';
// Street detail for the economy setting. The existing city mesh still draws
// the walls and roofs. One instanced draw per building adds everything that
// sticks out, without allocating a destructible shell or its collision grid.
import { INTERIOR } from './config.js';
import { streetPlan } from './interiors.js';
import { emitBalconies } from './pieces.js';
import { Batch } from './panel-view.js';
import { buildingWallHex } from './meshes.js';
import { entranceTrim } from './panel-fittings.js';

function streetDoor(items, door, plan) {
  const { nx, nz, w } = door;
  const yaw = Math.atan2(nx, nz);
  const base = plan.y0 + INTERIOR.groundLift;
  const h = Math.min(2.36+(plan.entryRise ?? 0), plan.sH - INTERIOR.slabT - INTERIOR.groundLift - 0.01);
  const ink = plan.rows?.joinery?.oak ?? plan.block?.ink ?? 0x434d52;
  const at = (u, y, out, width, height, depth, col) => {
    items.push({ x: door.x + u * nz + out * nx, z: door.z - u * nx + out * nz, y: base + y,
      hx: width / 2, hy: height / 2, hz: depth / 2, yaw, col, style: 'paint' });
  };
  // Opaque panes hide the painted window underneath until the real opening
  // takes over. The canopy and steps line up with the interactive entrance.
  at(0, h / 2, 0.035, w, h, 0.06, 0x344953);
  for (const x of [-w / 2, 0, w / 2]) at(x, h / 2, 0.083, 0.09, h, 0.065, ink);
  for (const y of [0.12, 0.89, h - 0.05]) at(0, y, 0.083, w + 0.09, y < 0.2 ? 0.24 : 0.1, 0.07, ink);
  for (const x of [-0.14, 0.14]) at(x, 1.1, 0.14, 0.05, 0.55, 0.05, 0xe0dcc5);
  if (plan.block) {
    entranceTrim(at, plan.block, w, h);
    at(1.27, 1.82, 0.05, 0.44, 0.26, 0.04, 0xa5281d);
  }
}

export function streetFront(scene, f, cell, ground, terrain) {
  const p = streetPlan(f, cell?.roads, cell?.buildings, ground);
  const doors = p.block?.entrances ?? (p.entrance ? [p.entrance] : []);
  const items = [];
  if (p.rows?.balc) {
    p.wallHex = buildingWallHex(f);
    items._seed = p.id;
    items._seq = 0;
    emitBalconies(items,p,p.rows,true);
    const count=items.length;
    for(let i=0;i<count;i++) {
      items[i].style='paint';
      if(items[i].dress) for(const box of items[i].dress) {
        box.style='paint'; items.push(box);
      }
    }
  }
  p.rows ??= facadeRows(f,p.use);
  p.typ=p.rows.typ;
  p.ring=f.o;
  p.id=f._id;
  p.brand=f._brand;
  p.ordinaryDoor=ordinaryDoor(p,f);
  frontageAccess(p,cell,terrain);
  if(p.rows.seed){
    p.nova=!!f._nova;
    const roles=edgeRoles(p.ring,p.rows,p.entrance?.i);
    const add=box=>{box.style='paint';items.push(box)};
    for(let edge=0;edge<p.ring.length;edge++)
      for(let fi=0;fi<Math.min(p.storeys,6);fi++) dressFloor(p,edge,roles[edge],fi,add,true);
  }
  if (p.ordinaryDoor) items.push(...doorKit(p,true).parts);
  else for (const door of doors) streetDoor(items, door, p);
  const batch = new Batch(scene);
  batch.draw(items);
  return { f, doors, ground, batch, panel: !!p.block, ordinaryDoor:p.ordinaryDoor };
}
