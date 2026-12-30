// The high sleeper roof is part of the tractor's paint mesh. Each row
// describes a rounded horizontal section from the visor up to the roof.
const roof = [
  // height, half width, front, rear, corner radius
  [2.32, 1.16, -3.015, -.86, .16],
  [2.49, 1.205, -3.055, -.81, .19],
  [2.83, 1.194, -2.985, -.79, .23],
  [3.04, 1.18, -2.895, -.77, .245],
  [3.30, 1.16, -2.66, -.75, .255],
  [3.54, 1.135, -2.35, -.73, .24],
  [3.68, 1.11, -2.05, -.72, .22],
  [3.76, 1.05, -1.78, -.75, .18],
  [3.79, .96, -1.58, -.84, .15],
];

function sleeperRoof(s, lod) {
  const steps = lod ? 1 : 4;
  let last;
  for (let i=0; i<roof.length; i++) {
    if (lod && (i===2 || i===4 || i===6)) continue;
    const [y,w,front,rear,r] = roof[i];
    const row = [];
    for (let k=0; k<4; k++) {
      const x = (k<2 ? 1 : -1)*(w-r);
      const z = k===0 || k===3 ? front+r : rear-r;
      for (let j=0; j<=steps; j++) {
        const a = (k-1+j/steps)*Math.PI/2;
        row.push(s.v(x+r*Math.cos(a),y,z+r*Math.sin(a)));
      }
    }
    if (last) for (let j=0; j<row.length; j++) {
      const n = (j+1)%row.length;
      const a = row[j]*3, b = row[n]*3;
      s.quad(last[j],last[n],row[n],row[j],s.p[b+2]-s.p[a+2],0,s.p[a]-s.p[b]);
    }
    last = row;
  }
  const cap = s.v(0,3.8,-1.2);
  for (let j=0; j<last.length; j++) s.tri(cap,last[j],last[(j+1)%last.length],0,1,0);
}

export function semiCab(c, { M, box, cylZ }) {
  const { detail:d, S } = c;
  const z = S.z0;
  sleeperRoof(c.paint,c.lod);
  d.add(box(2.28,.136,.164,0,2.38,z+.022,0,-.17),M.gloss);
  for (const sign of [-1,1]) {
    const x = sign*1.398;
    // Main and wide-angle mirrors on one bracket.
    d.add(box(.194,.542,.126,x,1.932,z+.186),M.dark);
    for (const y of [1.681,2.184]) d.add(box(.324,.042,.053,sign*1.265,y,z+.183),M.dark);
    if (c.lod) continue;
    d.add(box(.162,.314,.016,x,2.005,z+.252),M.mirror);
    d.add(box(.162,.102,.016,x,1.765,z+.251,0,-.12),M.mirror);
    d.add(box(.132,.043,.039,sign*.984,2.391,z-.068),M.white);
    d.add(box(.072,.048,.045,sign*1.063,2.391,z-.057),M.amber);
    // Air guide behind the sleeper and retaining bands on the fuel tank.
    c.paint.add(box(.084,1.92,.34,sign*1.167,1.93,-.781,-sign*.095));
    d.add(box(.091,.126,.345,sign*1.167,2.544,-.781,-sign*.095),M.dark);
    for (const dz of [.435,1.065])
      d.add(cylZ(.309,.067,sign*(c.K.wid/2-.36),.66,S.z1+dz,12),M.dark);
    for (const y of [.44,.647,.854])
      d.add(box(.103,.031,.358,sign*1.188,y,z+.342),M.satin);
  }
  c.near(()=>{
    // Recessed steps, handle, lower belt trim and sleeper vents.
    const side = (points,mat) => c.d('side',points,mat,{mirror:true,eps:.008,h:.14});
    side([[z+.128,.37],[z+.463,.37],[z+.558,.96],[z+.128,.96]],M.dark);
    side([[z+.13,1.112],[z+2.18,1.112],[z+2.18,1.194],[z+.13,1.155]],M.dark);
    side([[z+.88,1.31],[z+1.062,1.31],[z+1.062,1.385],[z+.88,1.385]],M.gloss);
    for (const y of [1.912,1.984,2.056,2.128])
      side([[z+1.69,y],[z+2.055,y],[z+2.055,y+.031],[z+1.733,y+.031]],M.dark);
    side([[z+.17,1.015],[z+.31,1.015],[z+.31,1.073],[z+.17,1.073]],M.amber);
  });
}
