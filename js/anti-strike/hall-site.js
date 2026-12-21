// Písková Lhota, north side of Polabská. Czech tile -11,-3. South is +Z.
// The arena beyond the ticket gates lives in the match scene. Only the
// public foyer is walkable in the street simulation.
export const HALL = Object.freeze({
  x:-49340, z:-11420, y:187.34, width:320, depth:260, height:50,
  door:Object.freeze({x:-49340,z:-11272}), label:'Anti Strike', town:'Písková Lhota', street:'Polabská',
});
export const FRONT = 146;
export const RAMP_GRADE = .013;
export const TICKET = 250;

export function inLobby(p, y=p.y) {
  return Math.abs(p.x-HALL.x)<13.7 && p.z>HALL.z+130 && p.z<HALL.z+FRONT && Math.abs(y-HALL.y)<1.25;
}

export function atDesk(p, y=p.y) {
  return inLobby(p,y) && Math.abs(p.x-HALL.x)<8 && p.z<=HALL.z+143.5;
}

// Footprint coordinates also drive the render batches. The loading dock
// behind the sliding inner door is deliberately solid until both tickets clear.
export const SHELL = [-160,160,-130,130];
export const FOYER = [-14,14,130,FRONT];
export const WALLS = [
  [-14,-13.7,130,FRONT],[13.7,14,130,FRONT],
  [-14,-3.2,FRONT-.28,FRONT],[3.2,14,FRONT-.28,FRONT],
];
export const MACHINES = [[-4.8,-3.2,135,136],[3.2,4.8,135,136]];

export function hallFloor(x,z,maxY) {
  x=Math.abs(x-HALL.x);
  z-=HALL.z;
  if (x>160 || z< -130 || z>161) return;
  if (z<=130 && maxY>=HALL.y+50) return HALL.y+50;
  if (x<=14 && z>=130 && z<=FRONT && maxY>=HALL.y+8) return HALL.y+8;
  if (x>14 || z<130) return;
  const y=HALL.y-RAMP_GRADE*Math.max(0,z-FRONT);
  if (maxY>=y) return y;
}

function covers([l,r,b,f],x,z) { return x>=l && x<=r && z>=b && z<=f; }

export function hallSolid(x,y,z,open=0) {
  x-=HALL.x; z-=HALL.z; y-=HALL.y;
  if (Math.abs(x)>160 || z< -130 || z>FRONT || y< -1.6 || y>50) return false;
  if (z<=130) return true;
  if (Math.abs(x)>14 || y>8) return false;
  if (y>7.55 || y<0 || (z>=FRONT-.28 && (Math.abs(x)>=3.2*open || y>=4.8))) return true;
  return WALLS.some(r=>covers(r,x,z)) || (y<2.1 && MACHINES.some(r=>covers(r,x,z)));
}

// The same wall must stop a walker outside and one trying to walk out
// sideways. Resolve against the nearest face, never across the whole foyer.
export function hallCollide(pos,r,opts,open=0) {
  let x=pos.x-HALL.x, z=pos.z-HALL.z;
  if (Math.abs(x)>160+r || z< -130-r || z>FRONT+r) return false;
  const y=(opts?.y ?? opts?.yLo ?? opts?.aboveY ?? HALL.y)-HALL.y;
  if (y>50 || y< -2) return false;
  let hit=false;
  function push([l,h,b,f]) {
    if (x<=l-r || x>=h+r || z<=b-r || z>=f+r) return;
    const d=Math.min(x-l,h-x,z-b,f-z);
    if (d===x-l) x=l-r;
    else if (d===h-x) x=h+r;
    else if (d===z-b) z=b-r;
    else z=f+r;
    hit=true;
  }
  push(SHELL);
  if (y<=8) {
    if (!opts?.interior) push(FOYER);
    else {
      for (const wall of WALLS) push(wall);
      if (y<2.1) for (const kiosk of MACHINES) push(kiosk);
      if (open<1 || y>=4.8) {
        const gap=y>=4.8 ? 0 : open*3.2;
        if (gap<=r) push([-3.2,3.2,FRONT-.28,FRONT]);
        else {
          push([-3.2,-gap,FRONT-.28,FRONT]);
          push([gap,3.2,FRONT-.28,FRONT]);
        }
      }
    }
  }
  if (hit) { pos.x=x+HALL.x; pos.z=z+HALL.z; }
  return hit;
}
