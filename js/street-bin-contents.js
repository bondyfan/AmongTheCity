import { at } from './propkit.js';
import { frame } from './street-details/kit.js';

// Coordinates relative to the mouth. The crushed paper sits partly inside
// the sack, so there is no gap between the contents and the dark opening.
function paper({P,sink,col,rnd},u,y,v,r,seed,colour) {
  // Two uneven crests give each scrap a crease across the top.
  const dx=.49*r*Math.sin(seed+Math.PI/6), dz=.49*r*Math.cos(seed+Math.PI/6);
  const peak=P(u+dx,y+r,v+dz), ridge=P(u-dx,y+.63*r,v-dz);
  const bottom=P(u,y-r,v);
  const points=[];
  for (let i=0;i<6;i++) {
    const a=seed+i*Math.PI/3, d=r*(.76+.31*rnd(seed+i));
    points.push(P(u+Math.sin(a)*d,y+(rnd(seed+6+i)-.46)*r,v+Math.cos(a)*d));
  }
  for (let i=0;i<6;i++) {
    const a=points[i], b=points[(i+1)%6];
    const top=i>=2 && i<5 ? ridge : peak;
    sink.tri(...a,...b,...top,...col(colour));
    sink.tri(...b,...a,...bottom,...col(colour));
  }
  sink.tri(...points[2],...ridge,...peak,...col(colour));
  sink.tri(...points[5],...peak,...ridge,...col(colour));
}

// A tilted takeaway cup wedged into the pile by its narrow end.
function cup({P,sink,col},u,y,v,tilt,paint) {
  const s=Math.sin(tilt), c=Math.cos(tilt);
  const point=(h,x,z)=>P(u+c*x+s*h,y-s*x+c*h,v+z);
  let prev;
  for (const [h,r,colour] of [[0,.032],[.038,.036,0xe6d6b8],[.113,.047,paint],
    [.125,.051,0xfff3db],[.142,.044,0x422c26]]) {
    const row=[];
    for (let i=0;i<7;i++) {
      const a=i*2*Math.PI/7;
      row.push(point(h,r*Math.sin(a),r*Math.cos(a)));
    }
    if (prev) for (let i=0;i<7;i++) {
      const j=(i+1)%7;
      sink.quad(...prev[i],...prev[j],...row[j],...row[i],...col(colour));
    }
    prev=row;
  }
  for (let i=0;i<7;i++) sink.tri(...prev[i],...prev[(i+1)%7],...point(.142,0,0),...col(0x291e1a));
}

// Crinkled folds turn over the lip and hang against the front panel.
function fold({face,rnd},front,mouth,side) {
  const width=.028+.013*rnd(273);
  let prev;
  for (let i=0;i<=6;i++) {
    const x=(i-3)*width+side*.022;
    const v=front+.012+(i%2)*.012;
    const row=[[x*.7,.041,mouth*.43],[x,.021+(i%2)*.014,v],
      [x*.9,-(i===3 ? .095 : .055)-rnd(277+i)*.08,v+.012*rnd(284+i)]];
    if (prev) for (let j=0;j<2;j++)
      face(prev[j+1],row[j+1],row[j],prev[j],i%2 ? 0x394550 : 0x202930);
    prev=row;
  }
  // Sometimes a till slip or a striped paper wrapper catches on the lip.
  const item=rnd(274);
  if (item>.72) return;
  const slip=item<.45, w=slip ? .032 : .055, colour=slip ? 0xefe9d4 : 0xd9a044;
  const u=-side*.044, v=front+.045;
  const strip=(a,b,paint=colour)=>face([u-w,...b],[u+w,...b],[u+w,...a],[u-w,...a],paint);
  strip([.04,mouth*.36],[.065,v-.034]);
  strip([.065,v-.034],[-.018,v]);
  if (!slip) {
    strip([-.018,v],[-.035,v+.007],0xa63224);
    strip([-.035,v+.007],[-.067,v+.028]);
    return;
  }
  strip([-.018,v],[-.099,v+.016]);
  for (let i=0;i<3;i++) {
    const a=-.04+i*.012,z=v+.005+(-a-.018)*.2;
    face([u-.02,a,z],[u+.016,a,z],[u+.016,a+.005,z-.001],[u-.02,a+.005,z-.001],0x877862);
  }
}

export function fillBin({x,y,z,h,bin,rnd,score},{sink,col}) {
  const {offset,rim,front,mouth}=bin;
  const [a,b]=at(x,z,h,0,offset);
  // Rotate the pile independently of the fold, which hugs the front.
  const k={...frame(sink,col,a,y+rim,b,h+(rnd(272)-.5)*1.5),sink,col,rnd};
  const spill=score<.07, side=rnd(232)<.5 ? -1 : 1;
  const top=spill ? .052 : -.018;
  k.ring(0,-.076,0,top+.076,mouth,mouth*.91,9,0x343a3b,1);
  paper(k,-side*mouth*.43,top,.013,.081,233,0xdfd5bd);
  paper(k,side*.018,top,-mouth*.46,.068,245,rnd(275)<.5 ? 0xc58440 : 0x8caa91);
  paper(k,side*.034,top-.009,mouth*.45,.058,257,0xe8e5d9);
  if (rnd(269)<(spill ? .81 : .55))
    cup(k,side*.039,top-.039,.008,side*(.35+.53*rnd(270)),rnd(271)<.5 ? 0xbd4029 : 0x267481);
  else if (spill)
    paper(k,side*.067,.077,.016,.072,303,0xb87f42);
  if (spill) {
    paper(k,-side*.035,.092+rnd(276)*.022,-.017,.06,291,0xf5ebd6);
    fold({...frame(sink,col,a,y+rim,b,h),rnd},front,mouth,side);
  }
  return spill ? 'overflow' : 'full';
}
