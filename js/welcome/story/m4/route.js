import { bayPosition, STOP_HALF_LENGTH, STOP_HALF_WIDTH } from '../../../k-silu.js';
export { SHELTER } from '../../../k-silu.js';

// Service loop at Lidl, Husova roundabout, Na Drážce, Dašická, K Silu,
// Průmyslová. Metres in the CZ tiles 0_-1, 0_0 and 1_0. Points follow the
// right lane, not the road axis. Third value is a local speed cap in m/s.
const tow = [
  [3426.1,-1385.2,5], [3416.4,-1371.6,6], [3411.6,-1369,5], [3402.4,-1368,6],
  [3397.7,-1368.3,7], [3388,-1367.4,7], [3379,-1363.7,7],
  [3371.2,-1357.4,7], [3366.7,-1350.7,7], [3363.6,-1343,7],
  [3362.7,-1335.2,7], [3363.7,-1327.2,7], [3367,-1319.5,7],
  [3372,-1312,7], [3378,-1307,6], [3381,-1296,8], [3380,-1287,8],
  [3376,-1280,9], [3368,-1270,11], [3357,-1260,12],
  [3302.5,-1210.4], [3256.5,-1161.1], [3243,-1144.5], [3226,-1119],
  [3209.7,-1090], [3183.9,-1035.6], [3163.8,-978.9],
  [3018.4,-545.2], [3012,-528], [3009.5,-516.6], [2982,-438.6],
  [2960.4,-381.3], [2931.7,-317.5], [2918,-288.4],
  [2893.5,-241.6,5,'left'], [2914,-228,9], [2941.7,-212.6,12],
  [2981,-196.4], [3033.2,-178], [3048,-171.7], [3090.6,-149.5],
  [3224.2,-76.3], [3244.6,-66.6], [3272,-56.1], [3306,-46.1],
  [3462.2,-5.1], [3709.3,47.9], [3765.2,60.9,6],
  [3771.9,88.4,10], [3778.9,109.5,10], [3783.8,118.8,10],
  [3789.6,127.6,10], [3798.4,136.2,11], [4042.8,329.3],
  [4052.3,335.5,5,'right'], [4048.9,342.5,7], [4014.3,418.9,8],
  [4006.9,437.2,8], [4003.8,447.1,8], [4000.2,462.8,8],
  [3998.2,479.7,7,'cover'], [3999.9,504.2,7], [4002.1,525.9,4],
  [4038.5,521.4,8,'wait'], [4095,514.1], [4125,512.1],
  [4161.7,510.8], [4213,511.9], [4257.5,514], [4314.8,520.2],
  [4354.1,527], [4408.9,539], [4441.9,546.7,11], [4453.5,549.6],
  [4516.3,568.4], [4564.6,584.9], [4599.1,597.8], [4638.5,617.5],
  [4684.6,639.1], [4696.7,644.3], [4720,651.5], [4815.3,673.6],
  [4985,711.4,4,'gate'], [4989.8,687.1,5], [4994.1,680.2,5],
  [4995.9,675.6,6], [5003.6,640.4,0],
];

const patrol = [
  [4058.4,514.8], [4005.6,521.6], [4002.6,503.9], [4000.9,479.8],
  [4002.8,463.2], [4006.4,447.9], [4009.5,438.2], [4016.9,419.9],
  [4051.5,343.4], [4055.2,335.9], [4070,344], [4124,371],
];

export const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

export function underRoof(car) {
  const {u,v}=bayPosition(car);
  return Math.abs(u)<STOP_HALF_WIDTH && Math.abs(v)<STOP_HALF_LENGTH;
}

// Round only the last few metres at a bend. A spline through the raw points
// would cut across whole blocks when the two adjacent roads are long.
export function makeRoute(police = false) {
  const points = police ? patrol : tow;
  const path = [], marks = {};
  let length = 0;
  function add(x,z,limit = 13.8) {
    const prev = path.at(-1);
    if (prev) length += Math.hypot(prev.x-x,prev.z-z);
    path.push({x,z,limit,at:length});
  }
  add(...points[0]);
  for (let i=1;i<points.length-1;i++) {
    const [x,z,v,mark] = points[i];
    const arm = ([a,b]) => {
      const t = Math.min(.45, (v<6 ? 6 : 8) / Math.hypot(a-x,b-z));
      return [(a-x)*t,(b-z)*t];
    };
    const [ax,az] = arm(points[i-1]), [bx,bz] = arm(points[i+1]);
    for (let n=0;n<=8;n++) {
      const t = n/8, a = (1-t)**2, b = t*t;
      add(x+a*ax+b*bx,z+a*az+b*bz,v);
      if (mark && n===4) marks[mark] = length;
    }
  }
  add(...points.at(-1));
  function segment(d) {
    let a=0, b=path.length-1;
    while (b-a>1) {
      const m=(a+b)>>1;
      if (path[m].at>d) b=m;
      else a=m;
    }
    return a;
  }
  function point(d) {
    d=Math.min(length,Math.max(0,d));
    const i=segment(d), a=path[i], b=path[i+1], t=(d-a.at)/(b.at-a.at);
    return { x:a.x+t*(b.x-a.x), z:a.z+t*(b.z-a.z) };
  }
  function pose(d) {
    const a=point(d-1.6), b=point(d+1.6);
    return { ...point(d), h:Math.atan2(a.x-b.x,a.z-b.z) };
  }
  function speed(d) {
    const i=segment(d), a=path[i];
    // Release the cap after the turn, and allow 3 m/s² for braking.
    let limit = a.at+3>d ? a.limit : 13.8;
    for (let j=i+1;j<path.length && path[j].at-d<32;j++) {
      const p=path[j];
      limit=Math.min(limit,Math.sqrt(p.limit**2+6*(p.at-d)));
    }
    return limit;
  }
  return { length, marks, pose, speed };
}
