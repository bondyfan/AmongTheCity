import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { InstanceWalls } from '../model-damage/instances.js';
import { HALL, FRONT } from './hall-site.js';

// Fixed lights only. The powered leaves, check-in barrier, scanners, opaque
// fascia and lobby collision stay with the hall, independently of these slots.
export function glazing(group,damage) {
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial({
    color:new Color(0x356474),roughness:.22,transparent:true,opacity:.58,depthWrite:false,
  }),16);
  const walls=new InstanceWalls(group,damage,'anti');
  for(const s of [-1,1])for(let i=0;i<4;i++)for(let row=0;row<2;row++){
    const index=walls.boxes.length,lo=row?1.15:0,hi=row?4.8:1.05;
    mesh.setMatrixAt(index,new Matrix4().makeScale(2.42,hi-lo,.035)
      .setPosition(s*(4.58+2.6*i),(lo+hi)/2,145.86));
    walls.add(mesh,index,{key:index+1});
  }
  mesh.name='Anti Strike / zasklení foyer';
  mesh.computeBoundingSphere();
  group.add(mesh);
  walls.connect();
  // In these openings the live panes answer projectile rays. Leave a
  // permanent waist rail so losing a pane creates no entry shortcut.
  walls.opening=(x,y,z,open=0)=>z>=HALL.z+FRONT-.28 && z<=HALL.z+FRONT &&
    (y>HALL.y+4.78 || Math.abs(Math.abs(x-HALL.x)-(1.6+open*3.22))>1.59) &&
    walls.boxes.some(b=>Math.abs(x-b.x)<b.hx && Math.abs(y-b.y)<b.hy);
  return walls;
}
