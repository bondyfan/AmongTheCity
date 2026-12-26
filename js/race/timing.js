import { distance, FINISH, INTERVAL } from '../../server-city/races/course.js';

// A local finish is available immediately, even if the driver restarts
// before the upload completes or the initial leaderboard arrives late.
export function personalRecord() {
  let best=null;
  return {
    get best() { return best; },
    offer(run) {
      if (!run || (best && run.ms>=best.ms)) return false;
      best=run;
      return true;
    }
  };
}

export function sample(car,t) {
  return [t,Math.round(car.x*10),Math.round(car.z*10),Math.round(car.y*10),
    Math.round(1000*Math.atan2(Math.sin(car.heading),Math.cos(car.heading)))];
}

// Check every physics step even though the replay is stored at only five Hz.
export function record(rows,car,ms) {
  const last = rows.at(-1);
  if (ms <= last[0]) return false;
  const near = distance(car.x,car.z) < FINISH.radius + .1;
  if (!near && ms-last[0] < INTERVAL) return false;
  const next = sample(car,ms);
  const done = distance(next[1]/10,next[2]/10) <= FINISH.radius;
  if (done || ms-last[0] >= INTERVAL) rows.push(next);
  return done;
}

export function poseAt(rows,ms) {
  let lo=0, hi=rows.length-1;
  while (hi-lo>1) {
    const mid=(hi+lo)>>1;
    if (rows[mid][0] <= ms) lo=mid;
    else hi=mid;
  }
  const a=rows[lo], b=rows[hi];
  const k=Math.min(1,Math.max(0,(ms-a[0])/(b[0]-a[0])));
  const coord=i=>(a[i]+(b[i]-a[i])*k)/10;
  const turn=(b[4]-a[4])/1000;
  return {x:coord(1),z:coord(2),y:coord(3),heading:a[4]/1000+Math.atan2(Math.sin(turn),Math.cos(turn))*k};
}
