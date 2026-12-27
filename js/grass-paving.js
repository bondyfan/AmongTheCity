// pavingBed rounds the two-metre cells on the actual terrain triangles.
// The outline can move in either direction. Only query the mixed border
// cells and only index the local slabs and setts, once per streamed group.
import { CHUNK } from './config.js';
import { SEAL_RES } from './sealed.js';

const N = CHUNK / SEAL_RES;
const grids = new WeakMap();
const cell = (x,z) => Math.floor(x/4)*65536 + Math.floor(z/4);
const margin = .7;

export function pavingBorder(sealed) {
  const border = new Uint8Array(sealed.length);
  for (let j=0; j<N; j++) for (let i=0; i<N; i++) {
    const k=j*N+i;
    for (let z=Math.max(0,j-1); z<=Math.min(N-1,j+1); z++) {
      const a=z*N+Math.max(0,i-1), b=z*N+Math.min(N-1,i+1);
      if (sealed[a]!==sealed[k] || sealed[z*N+i]!==sealed[k] || sealed[b]!==sealed[k]) {
        border[k]=1+sealed[k];
        break;
      }
    }
  }
  return border;
}

function indexPaving(group) {
  const grid = new Map();
  for (const mesh of group.children) {
    const g=mesh.geometry, surf=g?.attributes.surf;
    if (!surf || mesh.castShadow) continue;
    const p=g.attributes.position, idx=g.index, s=mesh.scale;
    const ox=group.position.x+mesh.position.x, oz=group.position.z+mesh.position.z;
    for (let i=0,n=idx?.count ?? p.count; i<n; i+=3) {
      const a=idx ? idx.getX(i) : i;
      const surface=surf.getX(a);
      if (surface!==8 && surface!==9) continue;
      const b=idx ? idx.getX(i+1) : i+1, c=idx ? idx.getX(i+2) : i+2;
      const ax=ox+s.x*p.getX(a), az=oz+s.z*p.getZ(a);
      const bx=ox+s.x*p.getX(b), bz=oz+s.z*p.getZ(b);
      const cx=ox+s.x*p.getX(c), cz=oz+s.z*p.getZ(c);
      const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax);
      if (Math.abs(det)<1e-8) continue;
      const tri={ax,az,bx,bz,cx,cz,det};
      const x1=Math.floor((Math.max(ax,bx,cx)+margin)/4);
      const z1=Math.floor((Math.max(az,bz,cz)+margin)/4);
      for (let j=Math.floor((Math.min(az,bz,cz)-margin)/4);j<=z1;j++)
        for (let k=Math.floor((Math.min(ax,bx,cx)-margin)/4);k<=x1;k++) {
          const id=k*65536+j;
          if (!grid.has(id)) grid.set(id,[]);
          grid.get(id).push(tri);
        }
    }
  }
  return grid;
}

function trim(edge,x,z,ax,az,bx,bz) {
  const dx=bx-ax, dz=bz-az;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
  const u=x-ax-t*dx, v=z-az-t*dz, d2=u*u+v*v;
  if (d2>0 && d2<margin*margin && d2<edge.distance*edge.distance) {
    edge.distance=Math.sqrt(d2);
    edge.nx=u/edge.distance;
    edge.nz=v/edge.distance;
  }
}

// Keep the full blade length along a mapped edge, and limit how far
// the tuft can spread across it. Only mixed pavement cells call this.
export function trimLawn(edge,x,z,lawn) {
  const ring = points => {
    for (let i=0, j=points.length-1; i<points.length; j=i++)
      trim(edge,x,z,points[j][0],points[j][1],points[i][0],points[i][1]);
  };
  ring(lawn.o);
  for (const hole of lawn.i ?? []) ring(hole);
}

export function onPaving(ground,x,z,border,edge) {
  // Keep the original answer while the chunk is missing. YardCover
  // watches the group and requests a fresh fill on arrival or replacement.
  const group=ground.group;
  if (!group?.children) return border===2;
  if (!grids.has(group)) grids.set(group,indexPaving(group));
  const faces=grids.get(group).get(cell(x,z));
  if (!faces) return false;
  for (const {ax,az,bx,bz,cx,cz,det} of faces) {
    const u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det;
    const v=((z-az)*(bx-ax)-(x-ax)*(bz-az))/det;
    if (u>=0 && v>=0 && u+v<=1) return true;
    if (edge) {
      trim(edge,x,z,ax,az,bx,bz);
      trim(edge,x,z,bx,bz,cx,cz);
      trim(edge,x,z,cx,cz,ax,az);
    }
  }
  return false;
}
