import { VIEWS, ROWS, TILE_W, TILE_H, FRAME_W, FRAME_H, BACK, AHEAD, ELEV } from '../characters/seatrows.js';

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
fn sleeveDepth(p:vec3f, dir:vec3f, a:vec3f, b:vec3f, r:f32) -> f32 {
  let axis=b-a;
  let along=normalize(axis);
  let off=normalize(cross(along,select(vec3f(0.,0.,1.),vec3f(1.,0.,0.),abs(along.z)>.96)));
  let basis=mat3x3f(off,along,cross(off,along));
  return roundedSeat((p-.5*(a+b))*basis,dir*basis,vec3f(0.),vec3f(r,length(axis)*.5+r*.69,r));
}
fn cabinColor(p:vec3f, dir:vec3f, camera:vec3f, cabin:mat4x4f, driver:vec4f, seats:vec4f, night:f32, light:vec3f, dry:f32) -> vec3f {
  let a=cabin[0]; let b=cabin[1]; let c=cabin[2]; let chair=cabin[3];
  // The reinforced partition screens the rear compartment of a carrier.
  if (c.w>1.5 && p.z>.32) {
    return vec3f(.009,.014,.021)*(.66+.34*smoothstep(a.z,a.w,p.y))*(1.-.88*night);
  }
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
    } else if (row== -4. && i==0) {
      // Geometry follows the private driver's posed bones in cabin space.
      // Reproject only the face into the original seated portrait.
      let pose=bones[u32(seats.w)];
      let arms=bones[u32(seats.w)+1u];
      let spine=pose[1].xyz-pose[0].xyz;
      let up=normalize(spine);
      let across=normalize(cross(up,vec3f(0.,0.,1.)));
      let axes=mat3x3f(across,up,cross(across,up));
      let bodyCenter=pose[0].xyz+.59*spine;
      let bodyHit=roundedSeat((p-bodyCenter)*axes,dir*axes,vec3f(0.),vec3f(.194,length(spine)*.55+.074,.116));
      let skull=pose[2].xyz;
      let skullHit=roundedSeat(p,dir,skull,vec3f(.099,.109,.106));
      var cloth=driver.rgb;
      if (pose[0].w>=0.) {
        let at=vec2f(.5+.5/${VIEWS}.,(pose[0].w+.43)/${ROWS}.);
        let shirt=textureSampleLevel(emission,texSampler,at,0.);
        if (shirt.a>.45) { cloth=shirt.rgb/shirt.a; }
      }
      if (arms[0].w>0.) {
        for (var j=0;j<2;j++) {
          let elbow=arms[2*j].xyz;
          let shoulder=pose[1].xyz+across*select(-.161,.161,j==1);
          let sleeve=sleeveDepth(p,dir,shoulder,elbow,.061);
          let fore=sleeveDepth(p,dir,elbow,arms[2*j+1].xyz,.048);
          if (sleeve<t) { t=sleeve; color=cloth*.84; }
          if (fore<t) { t=fore; color=mix(cloth,vec3f(.28,.136,.092),.48); }
        }
      }
      if (bodyHit<t) {
        t=bodyHit;
        let rel=(p+t*dir-bodyCenter)*axes;
        color=cloth*(1.16-abs(rel.x)*2.6+rel.y*.56);
      }
      if (skullHit<t) {
        t=skullHit;
        let local=p+t*dir-skull;
        let top=pose[3].xyz;
        let crown=dot(local,top);
        let right=vec3f(pose[1].w,pose[2].w,pose[3].w);
        let headAxes=mat3x3f(right,top,cross(right,top));
        let normal=local*headAxes;
        color=select(vec3f(.36,.19,.102),vec3f(.047,.031,.023),crown>.043 || normal.z>.025);
        if (pose[0].w>=0. && arms[0].w>0.) {
          let look=(-dir)*headAxes;
          let turn=6.2831853/${VIEWS}.;
          let side=(floor(atan2(look.x,look.z+.00001)/turn+.5)+${VIEWS}.)%${VIEWS}.;
          let view=vec2f(sin(side*turn),cos(side*turn));
          let q=normal+vec3f(0.,arms[0].w-${FRAME_H/2},arms[1].w+${AHEAD});
          let uv=vec2f(dot(q.xz,vec2f(view.y,-view.x))/${FRAME_W},
            (q.y*${Math.cos(ELEV)}-dot(q.xz,view)*${Math.sin(ELEV)})/${FRAME_H})+.5;
          let tile=vec2f(side,pose[0].w)+clamp(uv,vec2f(.01),vec2f(.99));
          let face=textureSampleLevel(emission,texSampler,tile/vec2f(${VIEWS}.,${ROWS}.),0.);
          if (face.a>.4) { color=mix(color,face.rgb/face.a,1.-smoothstep(.46,.93,abs(look.y))); }
        }
        color*=.62+.54*max(0.,dot(normalize(local),normalize(light+vec3f(0.,1.,0.))));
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
      if (chair.w<0.) {
        let close=dot(camera,camera)<121.;
        let army=driver.g>.1;
        if (face==t && face<100.) {
          let q=p+t*dir-skull;
          let covered=(q.y < -.013 && !army) || q.z>.012;
          let skin=select(vec3f(.28,.136,.076),driver.rgb,covered);
          let shade=.57+.36*dot(normalize(q),normalize(light+vec3f(0.,1.,-.3)));
          color=skin*shade;
        }
        let helmet=roundedSeat(p,dir,skull+vec3f(0.,.082,-.008),vec3f(.122,.091,.146));
        if (helmet<t) {
          t=helmet;
          let crown=p+t*dir-skull;
          color=driver.rgb*mix(.36,1.8,smoothstep(.029,.157,crown.y));
          if (crown.y<.068 || (abs(crown.x)<.027 && crown.z < -.11)) { color*=.31; }
        }
        let visor=roundedSeat(p,dir,skull+vec3f(0.,.017,-.09),vec3f(.088,.032,.03));
        if (visor<t) {
          t=visor;
          let q=p+t*dir-skull;
          color=vec3f(.015,.021,.033)+vec3f(.092,.119,.131)*smoothstep(.012,.036,q.y);
          if (abs(q.x)<.01 || abs(q.x)>.076) { color*=.24; }
        }
        if (i==0 && close) {
          let rim=base+vec3f(0.,.42,-.45);
          let along=(rim.z-p.z)*inv.z;
          let radius=length((p+along*dir-rim).xy);
          if (along>0. && along<t && abs(radius-.193)<.02) {
            t=along;
            color=vec3f(.019,.022,.024);
          }
          for (var j=0;j<2;j++) {
            let signX=select(-1.,1.,j==1);
            let armStart=base+vec3f(.18*signX,.37,.025);
            let hand=rim+vec3f(.157*signX,.11,0.);
            let arm=sleeveDepth(p,dir,armStart,hand,.061);
            if (arm<t) { t=arm; color=driver.rgb*1.3; }
            let glove=roundedSeat(p,dir,hand,vec3f(.054,.057,.048));
            if (glove<t) { t=glove; color=vec3f(.024,.028,.031); }
          }
        }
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
