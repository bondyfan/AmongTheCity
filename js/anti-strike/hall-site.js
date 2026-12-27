// North side of Polabská, Czech tile -11,-3. South is +Z.
export const HALL = Object.freeze({
  x:-49340, z:-11420, y:187.64, width:320, depth:260, height:50,
  door:Object.freeze({x:-49340,z:-11272}), label:'Anti Strike', town:'Písková Lhota', street:'Polabská',
});
export const FRONT=146, TICKET=250, DRAWER_MS=560;
export const SHELL=[-160,160,-130,130];
export const FOYER=[-14,14,130,FRONT];
export const WALLS=[
  [-14,-13.7,130,FRONT],[13.7,14,130,FRONT],
  [-14,-3.2,FRONT-.28,FRONT],[3.2,14,FRONT-.28,FRONT],
];
export const MACHINES=[[-4.8,-3.2,135,136.2],[3.2,4.8,135,136.2]];
export const STAFF=[[-2.65,140.5],[5.7,135.85]];
export const STATIONS=Array.from({length:8},(_,i)=>i*2-7);
const fixtures=[...MACHINES,...STAFF.map(([x,z])=>[x-.31,x+.31,z-.28,z+.28]),
  ...STATIONS.map(x=>[x-.34,x+.34,113.65,114.35])];
const inner=[[-160,160,-130,110],[-160,-13.7,110,130],[13.7,160,110,130],
  [-14,-2.4,129.7,130.3],[2.4,14,129.7,130.3]];
// One level slab, then two grades meeting the raised pavement of Polabská.
// The visual surface and the walker's support use the same break points.
export const APPROACH=[[146,0,14],[161,-.32,14],[180,-.24,8],[194,.11,8]];
export function grade(z) {
  for(let i=1;i<APPROACH.length;i++) {
    const [a,y]=APPROACH[i-1],[b,h]=APPROACH[i];
    if(z<=b)return y+(h-y)*(z-a)/(b-a);
  }
}

export function inLobby(p,y=p.y) {
  return Math.abs(p.x-HALL.x)<13.7 && p.z>HALL.z+110 && p.z<HALL.z+FRONT && Math.abs(y-HALL.y)<1.25;
}
export function deskAt(p,y=p.y) {
  const x=p.x-HALL.x,z=p.z-HALL.z;
  if(inLobby(p,y) && z>136.2 && z<=138.8 && Math.abs(Math.abs(x)-4)<1.6)return x<0?-4:4;
}
export const atDesk=(p,y)=>deskAt(p,y)!==undefined;
export function stationAt(p,y=p.y) {
  if(!inLobby(p,y) || p.z<HALL.z+114.35 || p.z>HALL.z+117.2)return;
  return STATIONS.find(x=>Math.abs(p.x-HALL.x-x)<=1);
}

export function hallPaving(x,z,pad=.85) {
  x=Math.abs(x-HALL.x);z-=HALL.z;
  return x<=160+pad && z>=-130-pad && (z<=130+pad || x<=14+pad &&
    (z<=161+pad || x<=8+pad && z<=194+pad));
}

export function hallFloor(x,z,maxY=Infinity) {
  x=Math.abs(x-HALL.x);z-=HALL.z;
  if(x>160 || z< -130 || z>194)return;
  if(z<=130 && maxY>=HALL.y+50)return HALL.y+50;
  if(x<=14 && z>130 && z<=FRONT && maxY>=HALL.y+8)return HALL.y+8;
  if(z>130 && x>(z>161?8:14))return;
  const y=HALL.y+(z>FRONT?grade(z):0);
  if(maxY>=y)return y;
}

function covers([l,r,b,f],x,z) { return x>=l && x<=r && z>=b && z<=f; }
export function hallSolid(x,y,z,open=0,gate=0) {
  x-=HALL.x;z-=HALL.z;y-=HALL.y;
  if(Math.abs(x)>160 || z< -130 || z>FRONT || y< -1.6 || y>50)return false;
  if(z<=130 && (y<0 || y>=49 || Math.abs(x)>=159.5 || z<=-129.5))return true;
  if(Math.abs(z-130)<=.3 && (Math.abs(x)>=2.4*gate || y>=4 || y<0))return true;
  if(z>=130 && Math.abs(x)<=14 && y<=8 && (y>7.55 || y<0 ||
     z>=FRONT-.28 && (Math.abs(x)>=3.2*open || y>=4.8) || WALLS.some(r=>covers(r,x,z))))return true;
  if(z<130 && y<=1.05 && (Math.abs(z-110)<.13 && Math.abs(x)<14 || z>=110 && Math.abs(Math.abs(x)-13.7)<.13))return true;
  return y<2.1 && fixtures.some((r,i)=>(i<4 || y<1.1) && covers(r,x,z));
}

export function hallCollide(pos,r,opts,open=0,gate=0) {
  let x=pos.x-HALL.x,z=pos.z-HALL.z;
  if(Math.abs(x)>160+r || z< -130-r || z>FRONT+r)return false;
  const y=(opts?.y ?? opts?.yLo ?? opts?.aboveY ?? HALL.y)-HALL.y;
  if(y>50 || y< -2)return false;
  let hit=false;
  function push([l,h,b,f]) {
    if(x<=l-r || x>=h+r || z<=b-r || z>=f+r)return;
    const d=Math.min(x-l,h-x,z-b,f-z);
    if(d===x-l)x=l-r;
    else if(d===h-x)x=h+r;
    else if(d===z-b)z=b-r;
    else z=f+r;
    hit=true;
  }
  function door(width,gap,b,f) {
    if(gap<=r)push([-width,width,b,f]);
    else if(gap<width) {push([-width,-gap,b,f]);push([gap,width,b,f]);}
  }
  if(!opts?.interior || y>7.55) {
    push(SHELL);
    if(y<=8)push(FOYER);
  } else {
    for(const wall of inner)push(wall);
    for(const wall of WALLS)push(wall);
    if(y<2.1)for(const obj of fixtures)push(obj);
    door(3.2,y>=4.8?0:3.2*open,FRONT-.28,FRONT);
    door(2.4,y>=4?0:2.4*gate,129.7,130.3);
  }
  if(hit){pos.x=x+HALL.x;pos.z=z+HALL.z;}
  return hit;
}

// Clear both centimetre masks and the coarser WebGPU pasture grid at source.
// Keep a fringe for swaying blades or a coarse texel touching the edge.
export function clearHallPlants(grid,n,step,left,back) {
  if(Math.abs(left+n*step/2-HALL.x)>162+n*step/2 || Math.abs(back+n*step/2-HALL.z)>196+n*step/2)return;
  for(let j=0;j<n;j++) {
    const z=back+(j+.5)*step-HALL.z,pad=step*.5+.8;
    if(z< -130-pad || z>194+pad)continue;
    const w=z<=130+pad?160:z<=161+pad?14:8;
    const i=Math.max(0,Math.floor((HALL.x-left-w-.8)/step));
    const end=Math.min(n,Math.ceil((HALL.x-left+w+.8)/step));
    if(i<end)grid.fill(0,j*n+i,j*n+end);
  }
}
