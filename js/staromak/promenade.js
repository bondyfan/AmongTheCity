import { CatmullRomCurve3, Vector3 } from 'three';
import { hash2 } from '../landmarkskit.js';
import { cafeSeats } from './terraces.js';

// Routes on the paving, in metres east and south of the square origin.
// Round the corners and walk by arc length. In particular, keep the strip
// between the market and Týn clear of the tree and the rows of stalls.
function circuit(points, parties, speed) {
  const curve = new CatmullRomCurve3(points.map(([x,z])=>new Vector3(x,0,z)),true);
  const length = curve.getLength();
  return {curve,length,parties,speed};
}
const walks = [
  circuit([[8,-41],[18,-44],[24,-34],[27,-16],[31,-6],[24,-4],[17,-10],[12,-24]],22,1.14),
  circuit([[0,-5],[4,-16],[10,-20],[14,-12],[21,-5],[18,3],[8,6],[-1,8],[-14,14],[-30,23],[-36,22],[-30,14],[-11,5]],24,1.28),
  circuit([[-47,1],[-39,-3],[-32,-1],[-31,7],[-38,14],[-41,22],[-47,22],[-44,12]],12,1.04),
  circuit([[-42,-34],[-36,-37],[-20,-36],[-14,-40],[-9,-48],[-2,-52],[2,-46],[-9,-40],[-17,-33],[-31,-32]],12,1.18),
];

// Conversations and small audiences in the light near the arcades. The
// third value is party size.
const gatherings = [
  [22,-40,4],[12,-37,3],[19,-33,2],[23,-29,3],[15,-28,4],[8,-27,3],
  [10,-23,2],[22,-21,5],[19,-16,3],[11,-14,2],[6,-10,3],[24,-9,2],
  [31,-11,3],[34,-5,2],[36,-1,3],[21,1,2],[15,-2,4],[10,1,3],
  [3,2,2],[-4,5,4],[-14,8,2],[-26,18,3],[-34,28,4],[-42,30,3],
  [-48,33,5],[-53,38,3],[-38,6,2],[-43,9,3],[-11,-43,3],[-2,-47,2],
];
const a=new Vector3(), b=new Vector3(), prev=new Vector3();
export function sampleCircuit(path,seconds,out){
  const {route,dir,side,offset}=path;
  const {curve,length,speed}=route;
  const t=(offset+dir*seconds*speed)/length;
  const u=t-Math.floor(t);
  curve.getPointAt(u,a);
  const radius=2.5, ahead=radius/length, v=u+ahead;
  curve.getPointAt(v>=1?v-1:v,b);
  curve.getPointAt(u<ahead?u+1-ahead:u-ahead,prev);
  // The average tangent shortens on a sharp turn. Let the party close
  // ranks there instead of whipping the outside walker around the bend.
  b.sub(prev).multiplyScalar(.5/radius);
  out.x=a.x+side*b.z;
  out.z=a.z-side*b.x;
  out.yaw=Math.atan2(-dir*b.x,-dir*b.z);
  out.speed=speed;
  return out;
}

export function promenade() {
  const list=[];
  for(const [lane,route] of walks.entries()){
    for(let i=0;i<route.parties;i++){
      const n=[2,1,3,2,2,1,2][(i+lane)%7];
      const dir=i%2 ? -1 : 1;
      const lead=(i+.44*hash2(i,lane,73))*route.length/route.parties;
      for(let j=0;j<n;j++){
        const side=dir*(.82+(j-(n-1)*.5)*.69);
        const offset=lead+hash2(i,j,lane+82)*.61;
        list.push({circuit:{route,dir,side,offset},member:j});
      }
    }
  }
  for(const [i,[x,z,n]] of gatherings.entries()){
    const phi=hash2(i,54)*2*Math.PI;
    for(let j=0;j<n;j++){
      const arc=phi+(j+hash2(i,j)*.19)*Math.PI*2/n;
      const r=.39+n*.13+hash2(j,i)*.24;
      const px=x+Math.sin(arc)*r,pz=z+Math.cos(arc)*r;
      // The clock audience faces the tower, conversations face inward.
      const yaw=x< -39 && z>=30 ? Math.atan2(px+61,pz-29) : arc;
      list.push({x:px,z:pz,yaw,member:j});
    }
  }
  for(const seat of cafeSeats())list.push({...seat,seated:true});
  // Populate all parts of the square while the avatars stream in.
  return list.map((p,i)=>({...p,order:hash2(i,173)})).sort((a,b)=>a.order-b.order);
}
