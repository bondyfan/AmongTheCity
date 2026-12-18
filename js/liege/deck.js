// The two footways in OSM run in opposite directions and have separate
// approaches. Align both to the same grade as the four lanes. Values are
// from the game road profile at the abutments, including the asphalt.
export const bridgeAxis = [3142.5,-143433.4,54.8,169.8];
export const deckAt = u => 62.882 + u*.00065;

export function isFragnee(way) {
  if (!way.br || way.p?.length!==2) return false;
  const [a,b] = way.p;
  const west = a[0]<b[0] ? a : b, east = a[0]<b[0] ? b : a;
  return Math.abs(west[0]-3057.6)<3 && Math.abs(west[1]+143406)<8 &&
    Math.abs(east[0]-3227.4)<3 && Math.abs(east[1]+143460.8)<8;
}

export function walkGrade(way,dist,length) {
  const d = Math.max(0,Math.min(length,dist)) - length/2;
  return deckAt(way.p[0][0]<way.p[1][0] ? d : -d);
}

// Short split lanes at the east abutment share one junction with two
// independent roads. Tie their profile samples to the same four nodes,
// tapering back into the measured profile on the long quay approach.
function junction([x,z]) {
  if (Math.abs(x-3227.4)<.4 && Math.abs(z+143460.8)<.4) return deckAt(89)-.2;
  if (Math.abs(x-3232.9)<.4 && Math.abs(z+143461)<.4) return 62.68;
  if (Math.abs(x-3248.6)<.4 && Math.abs(z+143464.8)<.4) return 62.52;
  if (Math.abs(x-3252.2)<.4 && Math.abs(z+143474.7)<.4) return 62.52;
}

export function approachProfile(way,profile) {
  const a = junction(way.p[0]), b = junction(way.p.at(-1));
  if (a===undefined && b===undefined) return profile;
  const {n,ds} = profile;
  const y = new Float32Array(profile.y);
  for (let i=0;i<n;i++) {
    if (a!==undefined && b!==undefined) y[i] = a + (b-a)*i/(n-1);
    else {
      const along = (a!==undefined ? i : n-1-i)*ds;
      const t = Math.min(1,along/Math.min(42,(n-1)*ds));
      y[i] += ((a ?? b)-y[i])*(1-t*t*(3-2*t));
    }
  }
  return {...profile,y};
}
