// Plan in metres. The same solids drive the mesh, the minimap and both
// authoritative and predicted movement. X increases from the lobby into play.
export const bases = [
  { x:-7, z:-28, name:'P', label:'Policie', color:0x42dfff, ink:'#072735' },
  { x: 7, z: 28, name:'T', label:'Teroristé', color:0xff8645, ink:'#40180e' },
];
export const gateX=-45, laneX=-41.5, laneZ=44;
// Stagger the pairs so the first guest is visible to the host on entry.
// The city projection also uses these seats for its final camera pose.
export const spawn=i=>({
  x:(i%2 ? -50.3 : -52.75)+Math.floor(i/4)*1.2,
  z:[-.78,.78,-2.36,2.36][i%4],yaw:-Math.PI/2,
});
export const teamName=(mode,i)=>mode==='bomb'?bases[i].label:(i?'Oranžoví':'Modří');
export const teamRole=(mode,i)=>mode==='bomb'?(i?'POLOŽ NÁLOŽ':'BRAŇ A + B'):'ELIMINACE';

export function solid(x,z,w,d,h) {
  return {x,z,w,d,h,x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2};
}
export const gatePosts=[solid(gateX,0,.54,2.3,4.65)];
export const passages=[
  solid(-55,0,.4,14.4,4.65),
  solid(-41.5,0,7,.4,3.8),
];
export const paths=bases.map(({x},i)=>{
  const s=i?1:-1;
  gatePosts.push(solid(gateX,6.225*s,.54,1.55,4.65));
  passages.push(
    solid(-50,s*7,10,.4,4.65),
    solid(gateX,27*s,.4,40,4.2),
    solid(-37.8,s*39,.4,4,5),
    solid((x-2.4-38)/2,s*41,x-2.4+38,.4,4.2),
    solid((x+3.4-45)/2,s*47,x+3.4+45,.4,4.2),
    solid(x+3.2,s*44,.4,6.4,4.2),
  );
  return {
    entry:solid(gateX,3.3*s,.12,4.3,3.2),
    rack:solid(x+2.6,s*laneZ,.8,4.6,2.7),
    counter:solid(x+1.68,s*laneZ,1.04,4.6,.67),
    shutter:solid(x,41*s,4.8,.18,4.1),
    rails:[-1,1].map(side=>solid(x+side*2.52,s*30.8,.24,8.8,1.15)),
    barrier:solid(x,26.5*s,4.8,.2,1.15),
    line:solid(x,28*s,4.8,2.4,.02),
  };
});
export const stagingSolids=[...gatePosts,...passages,...paths.flatMap(r=>[r.rack,r.counter,r.barrier,...r.rails])];
export const capacity=g=>Math.ceil(g.players.length/2);
export const occupied=(g,i)=>g.players.reduce((n,q)=>n+Number(q.team===i),0);
export const preparing=g=>g.phase==='teams'||g.phase==='staging'||g.phase==='count';
export const openLane=(g,i)=>g.phase!=='teams' && preparing(g) && g.players.every(q=>q.team!==i||q.armed);
export const canEnter=(g,i)=>g.phase==='teams' && occupied(g,i)<capacity(g);
export function atRack(p) {
  if (p.team==null) return false;
  const r=paths[p.team].rack;
  return Math.abs(p.z-r.z)<=r.d/2+.1 && p.x>=r.x0-2.55 && p.x<r.x0;
}
export function atBase(p) {
  if (p.team==null) return false;
  const r=paths[p.team].line;
  return p.x>=r.x0 && p.x<=r.x1 && p.z>=r.z0 && p.z<=r.z1;
}
