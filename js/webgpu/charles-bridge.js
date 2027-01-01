import { ROAD_FINISH } from '../prague-streets.js';

// Decode the two sides before interpolation. Keep the original lane and
// weather coordinates. The deck is the same ribbon as the collision surface.
export const bridgeVertex = /* wgsl */ `
    if (v.position.w==9. && floor(fract(v.paint.y*2.)*16.)==${ROAD_FINISH.charles}.) {
      out.params.y=1024.*(1.+v.paint.x);
      out.params.z=select(-5.,5.,v.paint.y>.5);
    }
`;

export const bridgeMaterials = /* wgsl */ `
// Project onto the real curved road, including its changing gradients.
// Separate the coverage of the mortar from the highlight on its worn lip.
fn bridgeDeck(st:vec2f,a:vec2f,b:vec2f,dx:vec2f,dy:vec2f) -> Ground {
  let px=max(vec2f(.0006),abs(a)+abs(b));
  let close=1.-smoothstep(.030,.18,max(px.x,px.y));
  let bank=4.55-abs(st.y);
  let edge=1.-smoothstep(.33-px.y,.35+px.y,bank);
  let dirt=1.-smoothstep(.0,.63,bank);
  let wear=noise(st*vec2f(.18,.52));
  let rag=vec2f(noise(st*7.1),noise(st*8.6+17.))-.5;
  let p=st+(.014*rag+.009*(wear-.5))*close;
  let row=floor(p.x/.18);
  let width=.197+.093*hash(vec2f(row,43.));
  let middle=vec2f(p.x/.18,p.y/width+hash(vec2f(61.,row)));
  let shoulder=vec2f(p.x/.465,(4.55-abs(p.y))/.34);
  let gutter=bank<.34;
  let coord=select(middle,shoulder,gutter);
  let key=floor(coord);
  let stone=hash(key);
  let halfSize=select(vec2f(.09,width*.5),vec2f(.2325,.17),gutter);
  let q=2.*fract(coord)-1.;
  let rim=(1.-abs(q))*halfSize;
  let radius=.011+.015*stone;
  let delta=max(vec2f(0.),radius-rim);
  let joint=min(min(rim.x,rim.y),radius-length(delta));
  let fw=clamp(dot(px,max(vec2f(.025),delta))/max(.05,delta.x+delta.y),.0008,.16);
  let gap=strip(max(joint,0.),.005+.003*stone,fw);
  let lip=(1.-smoothstep(.004,.023+fw*.55,joint))*(1.-gap);
  let grain=noise(st*68.)-.5;
  let dry=vec3f(.84,.92,1.02);
  let gold=vec3f(1.17,1.04,.89);
  let hue=mix(dry,gold,hash(key+18.));
  let variation=(.62+.77*stone)*hue;
  let micro=grain*(1.-smoothstep(.004,.025,max(px.x,px.y)));
  let joints=1.-.77*gap-.12*lip;
  let granite=vec3f(.161,.157,.15)*(.72+.5*wear+.45*micro);
  var rgb=granite*mix(vec3f(1.),variation*joints,close);
  rgb*=1.-edge*.15-dirt*(.23+.43*(1.-wear));
  // Recover the local tangent frame from continuous metre coordinates.
  let dir=dx*b.y-dy*a.y;
  let signUV=sign(a.x*b.y-b.x*a.y);
  let tangent=dir*(signUV/max(length(dir),.0000001));
  let side=dy*a.x-dx*b.x;
  let across=side*(signUV/max(length(side),.0000001));
  let bevel=q*(.055+.42*lip)+rag*.095;
  let slope=tangent*bevel.x+across*bevel.y*select(1.,-sign(st.y),gutter);
  let bump=slope*close*(1.-frame.weather.y*.67);
  let rough=.61+(.18*grain-.11*(1.-dirt)+.34*gap)*close;
  return Ground(rgb,vec3f(bump.x,0.,bump.y),rough);
}

// The parapet courses continue across chunk boundaries. Subtract the
// survey origin before adding the fragment offset to retain fine detail.
fn bridgeParapet(p:vec3f,n:vec3f,tint:vec3f,dx:vec3f,dy:vec3f,d:f32) -> Ground {
  let local=p+(frame.eye.xyz-vec3f(-96400.,191.,-6100.));
  let top=n.y>.75;
  let u=select(normalize(vec3f(-n.z,0.,n.x)+vec3f(.0001,0.,0.)),vec3f(.976,0.,.218),top);
  let v=cross(u,n);
  let st=vec2f(dot(local,u),dot(local,v));
  let pixel=max(.0006,max(abs(dot(dx,u))+abs(dot(dy,u)),abs(dot(dx,v))+abs(dot(dy,v))));
  let fine=1.-smoothstep(.026,.17,pixel);
  let rain=noise(st*vec2f(3.9,.71));
  let grain=noise(st*38.)-.5;
  let chips=vec2f(noise(st*6.),noise(st*8.8+9.))-.5;
  let chisel=(.027*chips+.009*grain)*fine;
  let row=select((st.y+chisel.y)/.327,.5,top);
  let size=.55+.47*hash(vec2f(floor(row),11.));
  let grid=vec2f((st.x+chisel.x)/size+hash(vec2f(13.,floor(row))),row);
  let units=floor(grid);
  let age=hash(units);
  let face=fract(grid)-.5;
  let rim=(.5-abs(face))*vec2f(size,.327);
  let seam=min(rim.x,rim.y);
  let joint=strip(seam,.008,pixel);
  let bevel=(1.-smoothstep(vec2f(.005),vec2f(.031+pixel*.5),rim))*(1.-joint);
  let wash=.5+.4*rain+.27*noise(st*1.52);
  let micro=grain*(1.-smoothstep(.006,.043,pixel));
  let tone=mix(vec3f(.71,.72,.74),vec3f(1.3,1.16,.94),age);
  let patina=mix(vec3f(.51,.52,.45),vec3f(1.),smoothstep(.55,.95,wash));
  let eroded=fine*mix(.5,1.,age);
  let roughBlack=.13*(1.-smoothstep(0.,.055,seam))*fine;
  let cap=select(1.,1.24,top);
  var rgb=tint*cap*patina*mix(vec3f(.9),tone,1.-smoothstep(47.,105.,d));
  rgb*=wash*(1.+.47*micro+.24*chips.x*fine-roughBlack-.58*joint*fine);
  let slope=(face*.73*bevel+chips*.22)*eroded;
  let normal=normalize(n+u*slope.x+v*slope.y);
  return Ground(rgb*(1.-frame.weather.y*.19),normal,.85-frame.weather.y*.19);
}
`;

// This material belongs to the four tapered lantern panes, whose local
// UVs are stored in the spare pair. Shade the iron and its shadow as well
// as masking the night emission so the cage stays black against the flame.
export const bridgeGlass = /* wgsl */ `
    } else if (style==8. && abs(v.uv.y-.8125)<.001) {
      let paneUV=v.params.yz;
      let rim=min(paneUV,1.-paneUV);
      let cage=1.-smoothstep(vec2f(.035,.024)-unitWidth*.5,vec2f(.066,.065)+unitWidth*.5,rim);
      let brace=strip(abs(paneUV.y-.79),.018,max(.001,unitWidth.y));
      bar=max(max(cage.x,cage.y),brace);
      let core=1.-smoothstep(.0,.52,length((paneUV-.5)*vec2f(.89,1.28)));
      let lamp=mix(vec3f(.19,.168,.113),vec3f(.97,.82,.46),.24+.76*core);
      base=mix(lamp,vec3f(.014,.019,.022),bar);
      emitted+=core*(1.-bar)*frame.daylight.y*vec3f(1.25,.84,.35);
      metal=.35*bar;
      rough=.27+.39*bar;
    } else if (style==3. && abs(v.params.z-.6875)<.001) {
      let sandstone=bridgeParapet(v.position,n,base,dpx,dpy,distance);
      base=sandstone.base; n=sandstone.normal; rough=sandstone.rough;
      emitted+=base*vec3f(1.,.86,.62)*v.params.y*.28*smoothstep(.1,.7,frame.daylight.x);
`;
