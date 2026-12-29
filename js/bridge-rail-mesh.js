import { railPlan, STRIDE } from './bridge-rails.js';
import { SURF } from './surfaces.js';

// Linear colours. Alternating the two bends keeps the zinc folds legible
// in the shade, where both faces receive much the same ambient light.
const zinc=[.45,.49,.53], light=[.63,.66,.68], shadow=[.21,.245,.28];
const concrete=[.34,.33,.305], blue=[.055,.15,.23], plate=[.13,.16,.18];
const finishes = [[concrete,zinc],[shadow,zinc,light,shadow,zinc,light],[blue]];
const white=[.94,.96,.93], amber=[1,.23,.012];

function quad(sink,a,b,c,d,normal,color) {
  sink.triFacing(...a,...b,...c,...normal,...color);
  sink.triFacing(...a,...c,...d,...normal,...color);
}

// Deck stations carry a mitred inward vector. Only the short fittings use
// the chord tangent. The beams share every cross section at the joints.
function piece(sink,run,a,dark) {
  const {v,sections}=run, b=a+STRIDE;
  const dx=v[b]-v[a], dz=v[b+1]-v[a+1], length=Math.hypot(dx,dz);
  if (length<.01) return;
  const tx=dx/length, tz=dz/length, nx=v[a+3], nz=v[a+4];
  const inner=[nx,0,nz], outer=[-nx,0,-nz], up=[0,1,0], down=[0,-1,0];
  const fore=[tx,0,tz], aft=[-tx,0,-tz];
  const point=(u,h,t)=>[
    v[a]+dx*t+u*(nx+(v[b+3]-nx)*t),
    v[a+2]+(v[b+2]-v[a+2])*t+h,
    v[a+1]+dz*t+u*(nz+(v[b+4]-nz)*t),
  ];
  const panel=(u,h,w,k,n,c,t=0,s=1)=>
    quad(sink,point(u,h,t),point(u,h,s),point(w,k,s),point(w,k,t),n,c);
  const end=(u,h,w,k,t,n,c)=>
    quad(sink,point(u,h,t),point(w,h,t),point(w,k,t),point(u,k,t),n,c);

  for (let j=0;j<sections.length;j++) {
    const {face,back}=sections[j], col=finishes[j];
    const [u,h]=face[0], [w,k]=face.at(-1);
    for (let i=1;i<face.length;i++) panel(...face[i-1],...face[i],inner,col[i-1]);
    panel(back,h,back,k,outer,j===2 ? blue : shadow);
    panel(back,k,w,k,up,j===2 ? blue : light);
    if (h) panel(back,h,u,h,down,shadow);
    // Boxed end shoes close both the corrugation and its support.
    if (!a) end(back,h,j===1 ? run.width : u,k,0,aft,plate);
    if (b+STRIDE===v.length) end(back,h,j===1 ? run.width : u,k,1,fore,plate);
  }

  // Anchored upright and spacer, clamping plate and reflective tabs.
  function post(t,marker) {
    const span=width=>[Math.max(0,t-width/length),Math.min(1,t+width/length)];
    const [l,r]=span(.064), [p,q]=span(.115);
    panel(0,.15,0,1.02,outer,dark,l,r);
    panel(.14,.15,.14,1.02,inner,blue,l,r);
    end(0,.15,.14,1.02,l,aft,dark);
    end(0,.15,.14,1.02,r,fore,dark);
    panel(.014,.19,.208,.19,up,plate,p,q);
    panel(.208,.155,.208,.19,inner,shadow,p,q);
    end(.014,.155,.208,.19,p,aft,plate);
    end(.014,.155,.208,.19,q,fore,plate);
    panel(.183,.574,.183,.626,inner,plate,p,q);
    if (marker) {
      end(.06,.815,.139,.98,l-.001,aft,white);
      end(.06,.815,.139,.98,r+.001,fore,amber);
      panel(.142,.815,.142,.98,inner,white,l,r);
    }
  }
  const inset=Math.min(.5,.15/length);
  if (!a && length>.4) post(inset,false);
  post(1-inset, a%(STRIDE*4)===0);
}

export function drawBridgeRails(sink, road, terrain, paint) {
  sink.at(SURF.concrete);
  const dark=[paint.r,paint.g,paint.b];
  for (const run of railPlan(road,terrain))
    for (let a=0;a+STRIDE<run.v.length;a+=STRIDE) piece(sink,run,a,dark);
}
