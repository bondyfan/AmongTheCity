import { distance, FINISH, INTERVAL } from '../../server-city/races/course.js';

// Both intersections are fractional milliseconds on the same physics clock.
// Neither the order of the updates nor a rounded display time decides a race.
export function finishOrder(player, rival) {
  if (player == null) return rival == null ? null : 'loss';
  if (rival == null) return 'win';
  if (Math.abs(player-rival) < 1e-6) return 'draw';
  return player < rival ? 'win' : 'loss';
}

// Only consume time actually integrated by driveStep. Keep fractional
// milliseconds between frames so 60 Hz and 144 Hz reach the same finish.
export function drivingClock() {
  let elapsed=0;
  return {
    advance(dt) {
      elapsed+=dt*1000;
      return Math.round(elapsed);
    }
  };
}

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

// Old replays used wall time. A gap longer than the 200 ms sampling
// interval plus one physics step can make a moving car appear to stop.
// Spread only a clear speed dip between similar moving samples over a
// short stretch of road. Keep both anchors, all poses and the saved time.
export function playbackRows(rows) {
  let display=rows;
  const duration=i=>rows[i][0]-rows[i-1][0];
  const length=i=>Math.hypot(rows[i][1]-rows[i-1][1],rows[i][2]-rows[i-1][2]);
  const speed=i=>100*length(i)/duration(i); // dm/ms to m/s
  for (let i=2;i<rows.length-1;i++) {
    if (duration(i)<=INTERVAL+50 || !length(i)) continue;
    const before=speed(i-1), after=speed(i+1);
    if (Math.min(before,after)<3 || Math.max(before,after)>1.5*Math.min(before,after)) continue;
    const expected=100*length(i)/((before+after)/2);
    if (expected>INTERVAL+50 || expected>=duration(i)*.75) continue;
    let a=i-1, b=i;
    while (a>0 && i-a<=4 && speed(a)>2 && duration(a)<=INTERVAL+50) a--;
    while (b<rows.length-1 && b-i<4 && speed(b+1)>2 && duration(b+1)<=INTERVAL+50) b++;
    // Never adjust an anchor already used by another corrected stretch.
    if (display[a]!==rows[a]) continue;
    const start=rows[a][0], span=rows[b][0]-start;
    const lost=duration(i)-Math.max(1,expected);
    if (display===rows) display=rows.slice();
    for (let j=a+1;j<b;j++) {
      const t=rows[j][0]-start-(j>=i?lost:0);
      display[j]=[start+t*span/(span-lost),...rows[j].slice(1)];
    }
  }
  return display;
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
