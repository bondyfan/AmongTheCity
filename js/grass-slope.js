// The terrain grid does not describe the cuts made for streets and
// footpaths. Interpolate the actual ground triangles only where the two
// disagree. A weak cache dies with the streamed mesh.
const grids = new WeakMap();
const cell = (x,z) => Math.floor(x/4)*65536 + Math.floor(z/4);

function indexGround(group,mesh) {
  const {geometry:g,scale:s,position:o}=mesh;
  const p=g.attributes.position, idx=g.index;
  const grid=new Map();
  const ox=group.position.x+o.x, oy=group.position.y+o.y, oz=group.position.z+o.z;
  for(let i=0,n=idx?.count ?? p.count;i<n;i+=3) {
    const a=idx ? idx.getX(i) : i;
    // A merged surface mesh can also contain paving, roofs and markings.
    // Only the grass and meadow layers may lift the roots.
    if(g.attributes.surf && g.attributes.surf.getX(a)>1)continue;
    const b=idx ? idx.getX(i+1) : i+1, c=idx ? idx.getX(i+2) : i+2;
    const x=ox+s.x*p.getX(a), z=oz+s.z*p.getZ(a);
    const u=s.x*(p.getX(b)-p.getX(a)), v=s.z*(p.getZ(b)-p.getZ(a));
    const w=s.x*(p.getX(c)-p.getX(a)), h=s.z*(p.getZ(c)-p.getZ(a));
    const det=u*h-w*v;
    if(Math.abs(det)<.0001)continue;
    const face={x,z,u,v,w,h,det,y:oy+s.y*p.getY(a),
      dy:s.y*(p.getY(b)-p.getY(a)),dz:s.y*(p.getY(c)-p.getY(a))};
    const x1=Math.ceil((x+Math.max(0,u,w))/4), z1=Math.ceil((z+Math.max(0,v,h))/4);
    for(let j=Math.floor((z+Math.min(0,v,h))/4);j<z1;j++)
      for(let k=Math.floor((x+Math.min(0,u,w))/4);k<x1;k++) {
        const key=k*65536+j;
        if(!grid.has(key))grid.set(key,[]);
        grid.get(key).push(face);
      }
  }
  return grid;
}

function slopeHeight(group,mesh,x,z,y,edge) {
  if(!mesh?.geometry)return y;
  if(!grids.has(mesh))grids.set(mesh,indexGround(group,mesh));
  const faces=grids.get(mesh).get(cell(x,z));
  if(faces)for(const f of faces) {
    const a=((x-f.x)*f.h-(z-f.z)*f.w)/f.det;
    const b=((z-f.z)*f.u-(x-f.x)*f.v)/f.det;
    if(a<0 || b<0 || a+b>1)continue;
    const height=f.y+f.dy*a+f.dz*b;
    if(height<=y)continue;
    y=height;
    if(edge) {
      // Gradient of the same triangle as the root, in world metres.
      edge.gradeX=(f.dy*f.h-f.dz*f.v)/f.det;
      edge.gradeZ=(f.dz*f.u-f.dy*f.w)/f.det;
    }
  }
  return y;
}

// A park can be drawn by its home chunk over a lower, road-cut photo
// in another chunk. Track both owners as their meshes arrive or leave.
export function bankHeight(yards,key,owners,x,z,edge=null) {
  if(!yards)return -Infinity;
  const ground=yards.ground(key);
  if(!ground.surfaces) {
    ground.surfaces=[];
    for(const home of owners) {
      // The far end of a long approach can be in view while its home
      // chunk only has ground, with the road in a separate streamed group.
      const owner=yards.ground(home);
      for(const group of [owner.group,owner.ribbon]) {
        if(!group)continue;
        for(const mesh of group.children) {
          if(mesh.geometry?.attributes.surf)
            ground.surfaces.push({group,mesh});
        }
      }
    }
  }
  let y=slopeHeight(ground.group,ground.mesh,x,z,-Infinity,edge);
  for(const entry of ground.surfaces)y=slopeHeight(entry.group,entry.mesh,x,z,y,edge);
  return y;
}
