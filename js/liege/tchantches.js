// Rue Puits-en-Sock splits at the crossing. The long corridor's independent
// profile ended 0.725 m above the roundabout approach. The zebra sits over
// the overlapping end discs. Keep its short approach level over their radius
// or the flat disc at the end of the long way cuts through the paint.
const CROSSING_Y=63.123;
export function puitsGrade(way,profile) {
  const atCrossing=([x,z])=>Math.hypot(x-3334.6,z+145698.5)<.15;
  const start=atCrossing(way.p[0]);
  if(way.br || way.n!=='Rue Puits-en-Sock' || (!start && !atCrossing(way.p.at(-1))))return profile;
  const {n,ds}=profile, y=new Float32Array(profile.y);
  const delta=CROSSING_Y-y[start?0:n-1],run=Math.min(40,(n-1)*ds);
  const approach=run<15;
  const flat=approach ? Math.min((way.w??9)*.5,run*.4) : 0;
  const far=y[start?n-1:0];
  for(let i=0;i<n-1;i++){
    const t=Math.min(1,(run-i*ds)/(run-flat));
    if(t<=0) break;
    const j=start?i:n-1-i, blend=t*t*(3-2*t);
    y[j]=approach ? far+(CROSSING_Y-far)*blend : y[j]+delta*blend;
  }
  return {...profile,y};
}

// Cross sections between the backs of the kerbs on Pont Saint-Nicolas
// and Puits-en-Sock. Local z, west x and level, east x and level, in metres
// from (3320,-145700). The first two stations meet the roundabout pavement.
const rows=[
  [1.78,4.25,63.25,5.72,63.30],
  [2.65,2.53,63.31,7.09,63.44],
  [4,2.8,63.39,8.54,63.50],
  [5.7,3.8,63.47,10.43,63.52],
  [8.4,5.39,63.60,12.58,63.56],
  [11.2,7.05,63.73,14.82,63.65],
  [13.5,8.38,63.84,16.66,63.74],
  [16,9.43,63.96,18.64,63.84],
];
export const forecourt=rows.map(([z,x,y,u,h])=>[
  [3320+x,y,z-145700],[3320+u,h,z-145700]
]);

// Same diagonal as Kit.quad(A,B,C,D). No terrain interpolation beneath
// the paving, even when the height tile has already been conformed.
export function forecourtY(x,z) {
  if(x<3322 || x>3339 || z<forecourt[0][0][2] || z>forecourt.at(-1)[0][2])return null;
  for(let i=1;i<forecourt.length;i++) {
    const [D,C]=forecourt[i];
    if(z>C[2])continue;
    const [A,B]=forecourt[i-1];
    const t=(z-A[2])/(C[2]-A[2]);
    if(x<A[0]+t*(D[0]-A[0]) || x>B[0]+t*(C[0]-B[0]))return null;
    const dx=x-(A[0]+t*(C[0]-A[0]));
    const slope=dx>0 ? (B[1]-A[1])/(B[0]-A[0]) : (C[1]-D[1])/(C[0]-D[0]);
    return A[1]+t*(C[1]-A[1])+dx*slope;
  }
  return null;
}
