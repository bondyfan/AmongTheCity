import { VIEWS, ROWS, TILE_W, TILE_H, FRAME_W, FRAME_H, BACK, AHEAD } from '../characters/seatrows.js';

// Near cars use the same local seat, window and door dimensions as
// carglass.js. Trace only the visible pane pixels, never the entire vehicle.
export const cabin = /* wgsl */ `
fn onDoor(p:vec3f, door:mat4x4f) -> bool {
  let a=door[0]; let b=door[1]; let c=door[2];
  return p.x*c.x>=c.y && p.z>=a.x && p.z<=a.y && p.y>=a.z && p.y<=a.w
     && (p.y<=b.x || p.z>=b.y+(p.y-b.z)*b.w);
}
fn seatDistance(pos:vec3f, inv:vec3f, center:vec3f, halfSize:vec3f) -> f32 {
  let d=(center-pos)*inv;
  let halfRay=abs(inv)*halfSize;
  let lo=d-halfRay; let hi=d+halfRay;
  let t=max(lo.x,max(lo.y,lo.z));
  return select(100.,t,t>.001 && t<min(hi.x,min(hi.y,hi.z)));
}
fn roundedSeat(p:vec3f, dir:vec3f, center:vec3f, radius:vec3f) -> f32 {
  let o=(p-center)/radius;
  let d=dir/radius;
  let a=dot(d,d);
  let b=dot(o,d);
  let delta=b*b-a*(dot(o,o)-1.);
  let t=(-b-sqrt(max(0.,delta)))/a;
  return select(100.,t,delta>=0. && t>0.);
}
fn cabinColor(p:vec3f, dir:vec3f, camera:vec3f, cabin:mat4x4f, driver:vec4f, seats:vec4f, night:f32, light:vec3f, dry:f32) -> vec3f {
  let a=cabin[0]; let b=cabin[1]; let c=cabin[2]; let chair=cabin[3];
  let inv=sign(dir+1.e-7)/max(abs(dir),vec3f(1.e-5));
  let center=vec3f(0.,(a.y+a.w)*.5,(b.x+b.z)*.5);
  let edge=vec3f(a.x,(a.w-a.y)*.5,(b.z-b.x)*.5);
  let exitT=(center-p)*inv+abs(inv)*edge;
  var t=max(0.,min(exitT.x,min(exitT.y,exitT.z)));
  let exitPt=p+t*dir;
  var color=select(vec3f(.021,.026,.032),vec3f(.155,.21,.272),exitPt.y>a.z && exitPt.y<a.w-.07);
  if (exitPt.z<b.y+.08 || abs(exitPt.z-b.w-.06)<.066) { color*=.23; }
  let dash=seatDistance(p,inv,vec3f(0.,(a.y+a.z)*.5,(b.x+b.y)*.5),vec3f(a.x,(a.z-a.y)*.5,(b.y-b.x)*.5));
  if (dash<t) { t=dash; color=vec3f(.033,.039,.045); }
  for(var i=0;i<2;i++) {
    let x=select(c.x,-c.x,i==1)*seats.z;
    let base=vec3f(x,c.y,b.w);
    let back=seatDistance(p,inv,base+vec3f(0.,.26,.3),vec3f(c.z,.29,.06));
    let head=roundedSeat(p,dir,base+vec3f(0.,.64,.286),vec3f(c.z*.53,.10,.062));
    let pad=seatDistance(p,inv,base-vec3f(0.,.052,0.),vec3f(c.z,.065,.26));
    let hit=min(pad,min(head,back));
    if (hit<t) {
      t=hit;
      let seatHit=p+dir*t-base;
      let panel=abs(seatHit.x)/max(.01,c.z);
      let seam=1.-smoothstep(.015,.05,abs(panel-.67));
      var cushion=.55-.24*seam-.21*smoothstep(.72,1.,panel);
      if (hit==head) {
        let normal=normalize((seatHit-vec3f(0.,.64,.286))/vec3f(c.z*.53,.10,.062));
        cushion=.33+.43*max(dot(normal,normalize(light+vec3f(0.,.73,0.))),0.);
      }
      color=chair.rgb*cushion+.005;
    }
    let row=seats[i];
    let occupied=select(row!= -1.,driver.w>1.5 || row!= -1.,i==0);
    if (row>=0.) {
      let seat=base+vec3f(0.,0.,${(BACK-AHEAD).toFixed(4)});
      let view=normalize(camera.xz-seat.xz+1.e-6);
      let dist=dot(seat.xz-p.xz,view)/min(-1.e-5,dot(dir.xz,view));
      let q=p+dir*dist-seat;
      let uv=vec2f(dot(q.xz,vec2f(view.y,-view.x))/${FRAME_W}+.5,q.y/${FRAME_H});
      if (dist>0. && dist<t && all(uv>vec2f(0.)) && all(uv<vec2f(1.))) {
        let az=atan2(view.x,view.y)*(${VIEWS}./6.2831853);
        let side=(floor(az+.5)+${VIEWS}.)%${VIEWS}.;
        let edge=vec2f(.5/${TILE_W}.,.5/${TILE_H}.);
        let at=(vec2f(side,row)+clamp(uv,edge,1.-edge))/vec2f(${VIEWS}.,${ROWS}.);
        let human=textureSampleLevel(emission,texSampler,at,0.);
        if (human.a>.45) {
          t=dist;
          color=human.rgb/human.a*1.25;
        }
      }
    } else if (occupied) {
      // No catalogue model, or a new row still in transit.
      let lean=select(0.,-.19*seats.z*seats.w,i==0);
      let torso=roundedSeat(p,dir,base+vec3f(lean*.53,.31,.06),vec3f(.207,.314,.133));
      let skull=base+vec3f(lean,.674,.027);
      let face=roundedSeat(p,dir,skull,vec3f(.094,.129,.107));
      if (torso<t) { t=torso; color=driver.rgb; }
      if (face<t) {
        t=face;
        let local=p+t*dir-skull;
        color=select(vec3f(.36,.19,.102),vec3f(.047,.031,.023),local.y>.052 || local.z>.026);
      }
    }
  }
  // Follow the sun ray from the seat to the first side or end window.
  // The roof lip and belt line cut off direct sun inside the cabin.
  let hit=p+t*dir;
  let invLight=sign(light.xz+1.e-6)/max(abs(light.xz),vec2f(1.e-5));
  let wall=(center.xz-hit.xz)*invLight+abs(invLight)*edge.xz;
  let gap=hit+light*max(.0,min(wall.x,wall.y));
  let roof=1.-smoothstep(a.w-.155,a.w+.025,gap.y);
  let pillar=smoothstep(.035,.107,abs(gap.z-b.w-.33));
  let through=roof*pillar*smoothstep(a.z-.04,a.z+.06,gap.y);
  let shade=mix(.41,1.,smoothstep(a.z-.29,a.z+.12,hit.y));
  let tint=1.-.56*smoothstep(b.w+.15,b.w+.58,p.z);
  let daylight=mix(vec3f(1.),vec3f(.44,.49,.59)+vec3f(.94,.80,.62)*through,dry);
  return color*shade*tint*(1.-.88*night)*vec3f(.51,.60,.65)*daylight;
}
`;
