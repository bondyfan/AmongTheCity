import { posAt } from '../../../../expressroute.js';
import { DESTINATION } from './station.js';

// CZ -3_-1. The through tracks in Přelouč have no safe landing on the
// building side. Choose the surveyed southern platform track, which has
// direct foot access to Dukelské náměstí. Route numbers depend on tile order.
const rail = [-13015.22,-873.36];
function platformTrack(trains) {
  for (const route of trains.routes) {
    const stop = route.stops.find(s => s.name === DESTINATION && s.served !== false);
    if (!stop) continue;
    const [x,z] = posAt(route,stop.s);
    if (Math.hypot(x-rail[0],z-rail[1]) > 1.8) continue;
    const dir = posAt(route,stop.s+20)[0] < x ? 1 : -1;
    return {route,stop,dir};
  }
}

// Section beyond the last village. Keep through traffic on the other
// tracks before the dispatcher tries to add an arrival beside the player.
export function reserve(trains,t) {
  if (!t || t.x > -8300 || t.x < -13500) return null;
  return platformTrack(trains)?.route ?? null;
}

// The chainer takes the straight track through the junction. Sample both
// real lines by metres to the platform and ease across the missing switch.
// Only this consist reads the transition. Dispatch still sees the occupied
// destination route, and the rear coach continues along the old track first.
function turnout(train, track, remaining) {
  const {route,stop,dir} = track;
  const pts = route.pts.slice(), ys = route.ys.slice();
  const length = Math.min(230,remaining-155);
  const {cum,ys:old,pts:from} = train.route;
  let j = Math.max(1,Math.min(train.seg,cum.length-1));
  for (let i=0; i<pts.length; i++) {
    const left = (stop.s-route.cum[i])*dir;
    if (left < remaining-length || left > remaining+train.length+30) continue;
    const s = train.s + (remaining-left)*train.dir;
    while (j>1 && cum[j-1]>s) j--;
    while (j<cum.length-1 && cum[j]<s) j++;
    const fraction = (s-cum[j-1])/(cum[j]-cum[j-1]);
    const mix = (a,b) => a+(b-a)*fraction;
    const a = from[j-1], b = from[j];
    const k = Math.min(1,(left-remaining+length)/length);
    const blend = k*k*(3-2*k);
    pts[i] = pts[i].map((v,n) => v+(mix(a[n],b[n])-v)*blend);
    ys[i] += (mix(old[j-1],old[j])-ys[i])*blend;
  }
  return {route,path:{...route,pts,ys},clearAt:remaining-length-train.length-20};
}

export function approach(trains,t) {
  if (t.x > -11400 || t.halted || t.hold || t.nextStopName !== DESTINATION) return;
  const st = t.route.stops.find(s => s.name === DESTINATION);
  if (!st) return;
  const left = (st.s-t.s)*t.dir;
  if (t.turnout && (t.turnout.route !== t.route || left < t.turnout.clearAt)) delete t.turnout;
  if (left > 1200 || left < 540 || t.turnout) return;
  const track = platformTrack(trains);
  if (!track || track.route === t.route) return;
  const {route,stop,dir} = track;
  const s = stop.s - dir*left;
  if ((dir > 0 ? s : route.len-s) < t.length+30) return;
  const [x,z] = posAt(route,s), [a,b] = posAt(t.route,t.s);
  if (Math.hypot(x-a,z-b)>16) return;
  t.turnout = turnout(t,track,left);
  Object.assign(t,{route,dir,s,seg:0,departed:null});
}

// Express.skip can cross the whole junction between frames. Select the same
// track under the normal fade, before the door interlock is computed.
export function arrive(trains,t) {
  if (t !== trains.riding || t.stopName !== DESTINATION || !t.station) return false;
  delete t.turnout;
  const track = platformTrack(trains);
  if (!track) return false;
  const {route,dir,stop} = track;
  if (route !== t.route) {
    Object.assign(t,{route,dir,station:stop,seg:0,departed:null,platformStop:null});
    t.s = trains.stopS(t,stop);
    trains._place(t,0);
    trains._syncRide();
  }
  t._chose = stop;
  return true;
}
