import { PIN_U, PIN_V, roofPin } from './typologycells.js';

// Historic street blocks around Old Town Square and both bridgeheads.
// Include the waterfront where the soft old-town boundary bisects houses.
// A procedural roof can randomly pick slate even from the red palette.
// Never override an explicit slate, sheet, or concrete material.
export function pragueClay(f, roof) {
  if (roof.shape === 'flat' || (roof.style !== 'tile' &&
      !(roof.src === 'proc' && roof.style === 'slate'))) return false;
  const [x,z] = f.o[0];
  if (!((x > -95810 && x < -95420 && z > -6380 && z < -6020) ||
        (x > -96890 && x < -96040 && z > -6250 && z < -5830))) return false;
  return (roof.hex >> 16) > 1.32 * ((roof.hex >> 8) & 255);
}

// Keep the individual roof's hue, with a warmer clay body showing through
// the patina. The darkest procedural reds otherwise look nearly purple.
export function firedClay([r,g,b]) {
  return [.65*r+.166, .64*g+.081, .62*b+.045];
}

const UP = [0,1,0], DOWN = [0,-1,0];
const zinc = [.121,.114,.11], joint = [.042,.032,.029];
const tint = (rgb,k) => rgb.map(c => c*k);
function quad(sink,a,b,c,d,normal,rgb) {
  sink.triFacing(...a,...b,...c,...normal,...rgb);
  sink.triFacing(...a,...c,...d,...normal,...rgb);
}

export function windowOnSlope(sink,fr,a,b) {
  const {cx,cz,ax,az,bx,bz,tan,yE,R2} = fr;
  const pane = (x,z,h) => {
    const u = a+x, v = b+z;
    return [cx+u*ax+v*bx,yE+R2-tan*Math.abs(v)+h,cz+u*az+v*bz];
  };
  function rect(w,d,h,rgb) {
    const p=pane(-w,-d,h), q=pane(w,-d,h), r=pane(w,d,h), s=pane(-w,d,h);
    sink.triFacing(...p,...q,...r,0,1,0,...rgb);
    sink.triFacing(...p,...r,...s,0,1,0,...rgb);
  }
  rect(.69,.86,.04,[.049,.042,.041]);
  rect(.60,.78,.09,[.19,.176,.162]);
  rect(.54,.69,.122,[.06,.091,.132]);
  rect(.032,.7,.147,[.08,.069,.061]);
}

// Sweep a continuous clay section along the ridge. Seams are in the
// atlas, so the count is constant even for a long row of houses.
function caps(sink, point, face, half, tan, rgb) {
  const section = [[-.21,-.21*tan-.03],[-.18,.011],[-.105,.113],[0,.146],
    [.105,.113],[.18,.011],[.21,-.21*tan-.03]];
  const end = sign => section.map(([b,y]) => point(sign*half,b,y));
  const l = end(-1), r = end(1);
  sink.pinTo?.(...roofPin('barrel'));
  for (let i=1; i<section.length; i++)
    quad(sink,l[i-1],r[i-1],r[i],l[i],UP,rgb);
  sink.pinTo?.(PIN_U,PIN_V);
  for (const sign of [-1,1]) {
    const p = sign<0 ? l : r;
    for (let i=1; i<p.length-1; ++i)
      sink.triFacing(...p[0],...p[i],...p[i+1],...face(sign),...tint(rgb,.64));
  }
}

// Coordinates in the ridge frame, relative to the top of the truss.
// Return the gable edge under the tiles to the plaster, closing the
// existing open strip between the sloping plane and the end wall.
export function ridgeTrim(sink, fr, rgb, wall, overhang) {
  const {cx,cz,ax,az,bx,bz,A,ra,tan,yE,R2,W2,hipped} = fr;
  const point = (a,b,y) => [cx+a*ax+b*bx,yE+R2+y,cz+a*az+b*bz];
  const face = s => [s*ax,0,s*az];
  if (ra>.5) caps(sink,point,face,ra+(hipped ? 0 : .055),tan,tint(rgb,.91));
  if (hipped) return;
  for (const end of [-1,1]) for (const side of [-1,1]) {
    const peak = (a,y) => point(end*(A+a),0,y);
    const foot = (a,y) => point(end*(A+a),side*W2,y-R2);
    const strip = (a,y,b,h,n,c) => quad(sink,peak(a,y),foot(a,y),foot(b,h),peak(b,h),n,c);
    strip(-.16,.045,.045,.065,UP,tint(rgb,1.08));
    strip(.045,.065,.045,-.083,face(end),tint(rgb,.76));
    strip(.045,-.083,-overhang,-.083,DOWN,joint);
    strip(-.045,-.083,-.045,-.153,face(end),zinc);
    strip(-.045,-.153,-overhang,-.153,DOWN,joint);
    strip(-overhang+.094,-.153,-overhang+.094,-.28,face(end),tint(wall,.89));
    strip(-overhang+.094,-.28,-overhang,-.31,DOWN,tint(wall,.63));
  }
}

// A stepped zinc apron and lead upstand. Its four corners follow the
// same slope as the tiles. Avoid spanning a hip or the ridge itself.
function flashing(sink,fr,x,z) {
  const {ax,az,bx,bz,cx,cz,yE,R2,tan,A,ra,hipped} = fr;
  const u = (x-cx)*ax+(z-cz)*az, v = (x-cx)*bx+(z-cz)*bz;
  if (Math.abs(v)<.53 || Math.abs(u)>A-.55 ||
      (hipped && Math.abs(u)>ra+Math.abs(v)-1.08)) return;
  const corner = (a,b,d,h) => [x+d*(a*ax+b*bx),yE+R2-tan*Math.abs(v+d*b)+h,z+d*(a*az+b*bz)];
  const square = [[-1,-1],[1,-1],[1,1],[-1,1]];
  for (let i=0; i<4; ++i) {
    const [a,b] = square[i], [c,d] = square[(i+1)%4];
    const band = (w,y,r,h,n,color) => quad(sink,corner(a,b,w,y),corner(c,d,w,y),
      corner(c,d,r,h),corner(a,b,r,h),n,color);
    const normal = [(a+c)*ax+(b+d)*bx,0,(a+c)*az+(b+d)*bz];
    band(.51,.037,.348,.078,UP,zinc);
    band(.348,.078,.348,.263,normal,[.085,.078,.079]);
    band(.348,.263,.305,.296,UP,[.22,.195,.162]);
  }
}

// Stone string course, corbelled head, two flues and a shared rain slab.
// All emitted directly into the destructible roof's existing triangle sink.
export function chimney(sink,box,fr,x,z,ux,uz,base,top,brick) {
  if (fr) flashing(sink,fr,x,z);
  const course = (radius,y,h,colour) =>
    box(sink,x,z,ux,uz,radius,radius,y,y+h,colour);
  sink.pinTo?.(...roofPin('stack'));
  course(.32,base,top-base,brick ? 0xb69b86 : 0xccbea9);
  sink.pinTo?.(PIN_U,PIN_V);
  if (top-base>1.55) course(.336,top-.85,.039,0x94816e);
  course(.338,top-.16,.048,0x998874);
  course(.37,top-.112,.112,0xccbca1);
  course(.401,top,.078,0x65564b);
  for (const side of [-1,1])
    box(sink,x+side*.173*ux,z+side*.173*uz,ux,uz,.112,.166,top+.078,top+.31,0x793d29);
  course(.444,top+.31,.09,0x393334);
  const underside = (a,b) => [x+.444*(a*ux+b*uz),top+.31,z+.444*(a*uz-b*ux)];
  quad(sink,underside(-1,-1),underside(1,-1),underside(1,1),underside(-1,1),DOWN,joint);
}
