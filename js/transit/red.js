import * as THREE from 'three';
import { rect, rrect, ellipse } from '../carbody.js';
import { roundBox } from '../cabinkit.js';
import { TRANSIT_BODY } from '../transitbody.js';

// The red fleet shares the glass mask and silver chevron of Pardubice's
// 32Tr. The shorter bus has a different rear door, vents and a diesel roof.
// Leave the lower panels in the actual traffic paint, also on remote cars.
const finish=(hex,r=.46,m=.05)=>({c:new THREE.Color(hex).toArray(),r,m});
const silver=finish(0xbcc4c7,.31,.52);
const graphite=finish(0x32383d,.6);
const glass=finish(0xd0e1e6,.18,.23);
const yellow=finish(0xffbf14);
const blue=finish(0x176793);
const red=finish(0xc7192b,.29);
const end={h:.49,hu:.2};
const pair={...end,mirror:true};
const side={h:1.2,hu:.15};

// Original winged shield, repeated at a smaller scale on the nose.
function shield(draw,u,v,s,M) {
  const shape=(p,mat,depth)=>draw(p.map(([x,y])=>[u+x*s,v+y*s]),mat,depth);
  shape([[-.43,.44],[.43,.44],[.34,-.16],[0,-.52],[-.34,-.16]],M.white,.013);
  shape([[-.33,.35],[.33,.35],[.25,-.13],[0,-.39],[-.25,-.13]],red,.018);
  shape([[-.13,.19],[.13,.19],[.1,-.07],[0,-.21],[-.1,-.07]],M.white,.023);
  for(const sign of [-1,1]) for(let i=0;i<3;i++){
    const x=sign*(.73+i*.18), y=.015+.158*i;
    shape([[.38*sign,y],[x,y],[x+sign*.116,y+.105],[.38*sign,y+.105]],M.white,.014);
  }
}

function nose(c,{M,box}) {
  const d=(p,mat,eps=.005,opt=end)=>c.d('front',p,mat,{...opt,eps});
  const rr=c.lod ? rect : rrect;
  // The black mask descends into a shallow point above the plate.
  d([[0,.873],[.71,1.076],[1.121,1.18],[1.121,2.52],[1.081,2.696],[.978,2.785],[.76,2.825],
    [-.76,2.825],[-.978,2.785],[-1.081,2.696],[-1.121,2.52],[-1.121,1.18],[-.71,1.076]],M.gloss);
  c.g('front',rr(-1.078,1.197,1.078,2.562,.115,3),{...end,eps:.012});
  d([[0,.791],[.769,1.008],[.79,1.094],[0,.881]],silver,.01,pair);
  d([[-.57,.321],[-.486,.61],[-.393,.659],[.393,.659],[.486,.61],[.57,.321]],M.dark);
  // Silver lamp pods grow into the white corner pillars. Keep the
  // indicators and dipped beam in the renderer's animated channels.
  d([[.674,.616],[1.121,.748],[1.121,1.206],[.741,1.075],[.642,.996],[.604,.892],[.614,.758]],silver,.009,pair);
  d([[.541,.325],[1.114,.366],[1.121,.748],[.675,.627],[.618,.534]],M.lens,.009,pair);
  for(const x of [.738,.956]) {
    const y=x<.8 ? .788 : .855;
    d(ellipse(x,y,.084,.085,c.lod?6:14),graphite,.014,{...pair,shotPart:'head'});
    c.put(c.head,'front',ellipse(x,y,.052,.05,c.lod?6:12),null,{...pair,eps:.036,gate:1});
  }
  c.put(c.indicator,'front',ellipse(1.054,.967,.044,.036,10),null,{...end,eps:.022});
  c.near(()=>{
    d(ellipse(1.054,.967,.042,.034,10),M.amber,.016,pair);
    for(let i=0;i<6;i++) {
      const x=.772+.048*i, y=1.026+.016*i;
      d(ellipse(x,y,.018,.018,8),graphite,.015,pair);
      c.put(c.head,'front',ellipse(x,y,.012,.012,8),null,{...pair,eps:.019});
    }
    for (const [x,y] of [[.738,.788],[.956,.855],[.875,.513]]) {
      for (const sign of [-1,1]) {
        const rim=new THREE.CylinderGeometry(.062,.075,.025,12,1,true)
          .rotateX(-Math.PI/2).translate(sign*x,y,c.S.z0-.018);
        c.detail.add(rim,silver);
      }
      const lens={...pair,shotPart:'head'};
      d(ellipse(x,y,.062,.062,12),M.dark,.03,lens);
      d(ellipse(x,y,.049,.049,12),glass,.032,lens);
      d(ellipse(x,y,.029,.029,10),M.mirror,.033,lens);
      d(rect(x-.032,y+.018,x+.032,y+.029),M.white,.034,lens);
    }
    for(let i=0;i<5;i++) d(rect(-.456,.34+.052*i,.456,.356+.052*i),graphite,.009);
    d(ellipse(0,1.043,.065,.065,16),silver,.01);
    d(ellipse(0,1.043,.047,.047,16),M.dark,.013);
    d([[0,.999],[.032,1.058],[0,1.079],[-.032,1.058]],silver,.017);
    shield(d,-.466,.747,.106,M);
    // Wiper arms stand proud of the close glass cutout.
    for(const x of [-.967,.044]) {
      d(ellipse(x,1.184,.031,.03,10),graphite,.021);
      d([[x-.016,1.193],[x+.013,1.172],[x+.496,1.312],[x+.469,1.336]],graphite,.053);
      d([[x+.021,1.297],[x+.909,1.34],[x+.909,1.371],[x+.021,1.327]],M.rubber,.062);
    }
    d(rect(.802,2.57,.961,2.591),M.amber,.01,pair);
  });
  const z=c.S.z0;
  for(const s of [-1,1]){
    const x=s*(c.K.wid/2+.198);
    c.detail.add(box(.389,.064,.058,x-s*.17,2.565,z+.134,s*.25),M.dark);
    c.detail.add(box(.056,.20,.065,x,2.492,z+.088),M.dark);
    const shell=c.lod ? new THREE.BoxGeometry(.184,.393,.15) : roundBox(.202,.411,.167,.078);
    c.detail.add(shell.rotateY(-s*.22).translate(x,2.237,z+.093),M.dark);
    c.near(()=>{
      c.detail.add(box(.144,.237,.013,x-s*.018,2.288,z+.17,-s*.22),M.mirror);
      c.detail.add(box(.136,.076,.013,x-s*.018,2.126,z+.17,-s*.22),silver);
      c.detail.add(box(.129,.13,.142,s*1.178,2.545,z+.174),graphite);
    });
  }
}

function pane(c,poly,opt) {
  c.g('side',poly,{eps:.013,...opt});
  if(!c.lod) c.panes.at(-1).saloon=true;
}

function doors(c,{M,box},ranges) {
  for(const [a,b] of ranges) {
    const m=(a+b)/2;
    const d=(p,mat,eps)=>c.d('side',p,mat,{...side,eps});
    d(rect(a,.292,b,2.51),M.rubber,.01);
    d(rect(a+.032,.318,b-.032,.368),yellow,.014);
    for(const [u,v] of [[a+.067,m-.026],[m+.026,b-.067]]) {
      pane(c,(c.lod?rect:rrect)(u,.54,v,2.391,.027,2),{...side,eps:.017});
      d(rect(u,.397,v,.503),silver,.016);
      if(c.lod) continue;
      d(rect(u,1.14,v,1.17),graphite,.055);
      c.detail.add(box(.03,1.452,.03,1.158,1.48,(u+v)/2),red);
      c.detail.add(box(.039,.091,.069,1.158,1.2,(u+v)/2),yellow);
    }
    c.near(()=>{
      for(const z of [a+.028,b-.028]) {
        d(rect(z-.009,.393,z+.009,2.416),silver,.021);
        for (const y of [.7,2.108]) d(rect(z-.017,y,z+.017,y+.088),graphite,.025);
      }
      d(ellipse(m+.121,1.272,.047,.047,12),yellow,.056);
      d(ellipse(m+.121,1.272,.029,.029,12),graphite,.059);
      d(ellipse(m+.121,1.272,.019,.019,10),yellow,.063);
      if(Math.abs(m)<1) {
        d(ellipse(m-.138,1.409,.093,.093,16),blue,.056);
        d(ellipse(m-.14,1.458,.016,.016,8),M.white,.059);
        d(rect(m-.164,1.39,m-.119,1.432),M.white,.06);
        d(rect(m-.146,1.35,m-.13,1.39),M.white,.06);
      }
    });
  }
}

function flanks(c,tools,trolley) {
  const {M}=tools;
  const {z0,z1,R,wheelR,arches}=c.S;
  const {doors:centres,halfWidth}=TRANSIT_BODY[c.kind];
  const ranges=Object.entries(centres).map(([name,d])=>[z0+d-halfWidth[name],z0+d+halfWidth[name]]);
  const left=trolley ? [[-5.73,-4.47],[-4.39,-2.87],[-2.79,-1.30],[-1.22,.19],[.27,1.71],[1.79,3.3],[3.38,4.78],[4.86,5.65]]
    : [[-5.12,-4],[-3.92,-2.44],[-2.36,-.9],[-.82,.54],[.62,2.01],[2.09,3.51],[3.59,4.96]];
  const right=trolley ? [[-4.39,-2.88],[-2.8,-.81],[.81,2.52],[2.6,4.38]]
    : [[-3.95,-2.43],[-2.35,-1],[.6,1.52],[2.9,4.02],[4.10,4.96]];
  for(const s of [-1,1]){
    const opt={...side,flip:s<0};
    const band=(a,b,y,t,mat,eps=.005)=>c.band(c.detail,a,b,y,t,mat,{...opt,eps});
    const draw=(poly,mat,eps)=>c.d('side',poly,mat,{...opt,eps});
    const nose=z0+.085, tail=z1-.135;
    band(nose,tail,1.168,2.647,M.gloss);
    band(nose,tail,1.109,1.168,M.white);
    band(nose,tail,2.647,2.713,red);
    // At this height the roof is already curving inwards. Sample the
    // rolled edge along its profile so no red sliver cuts through it.
    c.band(c.detail,z0+.274,z1-.265,2.714,2.856,M.white,{...opt,eps:.012,h:.033});
    c.d('side',[[nose,.34],[z0+.403,.34],[z0+.368,.464],[z0+.305,.645],
      [z0+.305,2.48],[z0+.24,2.678],[nose,2.678]],M.white,{...opt,eps:.014,hu:.049});
    band(z0+.308,z0+.386,.315,2.588,M.dark,.012);
    const rear=c.K.axle+R+.064;
    band(rear,tail,.32,1.108,M.white);
    const gaps=s>0 ? ranges.slice() : [];
    for(const z of arches) gaps.push([z-R-.055,z+R+.055]);
    let start=nose;
    gaps.push([tail,tail]);
    for(const [a,b] of gaps.sort(([a],[b])=>a-b)){
      if(a>start+.055) band(start,a,.298,.387,M.rubber,.008);
      start=b;
    }
    for (const [a,b] of s>0 ? right : left) {
      pane(c,(c.lod?rect:rrect)(a,1.237,b,2.526,.038,2),opt);
      if(!c.lod && b-a>1.3 && !(s>0 && a< -2.85)) {
        const slider=a+(b-a)*.56;
        band(a,b,2.223,2.248,graphite,.054);
        band(slider,slider+.024,2.245,2.52,M.rubber,.054);
        band(slider+.03,slider+.127,2.295,2.315,silver,.055);
      }
    }
    for(const z of arches) {
      const n=c.lod?8:18;
      // Follow each real arch. A straight white belt here used to paint
      // the middle of the front tyre on every trolleybus.
      const pt=(i,r)=>[z+r*Math.cos(i*Math.PI/n),wheelR+r*Math.sin(i*Math.PI/n)];
      for(let i=0;i<n;i++)
        draw([pt(i,R+.003),pt(i,R+.058),pt(i+1,R+.058),pt(i+1,R+.003)],M.white,.008);
      for(const sign of [-1,1]){
        const a=z+sign*(R+.03);
        band(a-.027,a+.027,.30,wheelR,M.white,.009);
      }
    }
    c.near(()=>{
      const logo=s<0 ? 0 : trolley ? 1.99 : 1.05;
      shield(draw,logo,.78,s<0?.481:trolley?.388:.323,M);
      for(const z of [-2.32,-1.26,1.36,2.55,z1-.542]) {
        if((s>0 && ranges.some(([a,b])=>z>=a && z<=b)) || Math.abs(z-logo)<.43) continue;
        band(z-.006,z+.006,.39,1.107,graphite,.012);
        band(z+.036,z+.127,.968,.988,silver,.014);
      }
      for(const z of [arches[0]+.707,arches[1]-.71,z1-.687]) {
        if(s>0 && ranges.some(([a,b])=>z>=a && z<=b)) continue;
        band(z-.087,z+.087,.475,.536,M.rubber,.011);
        band(z-.067,z+.067,.488,.523,M.amber,.015);
      }
      if(!trolley || s<0){
        band(rear+.095,z1-.387,.53,.912,graphite,.011);
        for(let i=0;i<8;i++) band(rear+.106,z1-.396,.539+.047*i,.554+.047*i,silver,.015);
      }
    });
  }
  doors(c,tools,ranges);
}

function tail(c,{M,box},trolley) {
  const d=(poly,mat,eps=.005,opt=end)=>c.d('rear',poly,mat,{...opt,eps});
  const rr=c.lod ? rect : rrect;
  d(rect(-1.129,.319,1.129,2.669),M.white);
  d(rr(-1.114,1.538,1.114,2.644,.091,3),M.gloss,.009);
  c.g('rear',rr(-.99,1.763,.99,2.551,.048,2),{...end,eps:.014});
  d(rect(-1.11,.326,1.11,.447),graphite,.009);
  d(rect(-.326,.48,.326,.713),M.dark,.011);
  d([[0,.841],[.805,.989],[.805,1.109],[0,.958]],red,.01,pair);
  const lens={...pair,shotPart:'tail'};
  d(rr(.884,.564,1.094,1.474,.084,2),M.lens,.009,lens);
  for(const y of [.715,1.232])
    c.put(c.tail,'rear',ellipse(.988,y,.064,.066,c.lod?6:12),null,{...pair,eps:.022,gate:1});
  c.put(c.indicator,'rear',ellipse(.99,1.391,.058,.06,10),null,{...end,eps:.023});
  c.near(()=>{
    d(rect(-.805,1.205,.805,1.435),graphite,.009);
    for(let i=0;i<6;i++) d(rect(-.79,1.217+.036*i,.79,1.228+.036*i),silver,.013);
    for(const y of [.715,.889,1.06,1.232,1.391]) {
      d(ellipse(.988,y,.079,.079,14),silver,.014,lens);
      d(ellipse(.988,y,.066,.066,12),y===1.391?M.amber:y===.889?glass:M.ruby,.018,lens);
    }
    d(rect(.637,.532,.806,.564),M.ruby,.011,pair);
    d(rect(.837,.453,.849,1.526),graphite,.011,pair);
    c.put(c.brake,'rear',ellipse(.988,1.06,.062,.062,12),null,{...pair,eps:.022});
    c.put(c.brake,'rear',rect(-.301,2.563,.301,2.606),null,{...end,eps:.016});
    if(!trolley) c.detail.add(box(.225,.079,.142,-.72,.321,c.S.z1-.035),M.dark);
  });
}

function roof(c,{M,box},trolley) {
  const y=c.S.topAt(0,0), width=c.K.wid;
  // White fairing above the red pinstripe, ending before the pole pivots.
  const a=c.S.z0+.55,b=trolley ? 1.288 : c.S.z1-.72;
  for(const s of [-1,1]) {
    const x=s*(width/2-.104);
    const panel=new THREE.BoxGeometry(.147,.398,b-a);
    const p=panel.attributes.position;
    for(let i=0;i<p.count;i++) {
      if(p.getY(i)>0) p.setZ(i,p.getZ(i)+(p.getZ(i)<0 ? .296 : -.142));
    }
    c.detail.add(panel.translate(x,y+.024,(a+b)/2),M.white);
    c.near(()=>{
      for(let z=a+1.79;z<b-.14;z+=1.79)
        c.detail.add(box(.15,.323,.012,x,y+.052,z),silver);
    });
  }
  if(!trolley){
    c.detail.add(box(1.746,.23,2.798,0,y+.075,.924),M.white);
    c.near(()=>{
      c.detail.add(box(1.631,.042,2.642,0,y+.184,.924),silver);
      for(const z of [-3.162,3.349]) {
        c.detail.add(box(.835,.045,.749,0,y+.01,z),graphite);
        c.detail.add(box(.801,.041,.72,0,y+.043,z),M.white);
      }
    });
  }
  c.near(()=>{
    for(const z of trolley?[-4.295,-2.085]:[.319,1.55]) {
      const h=c.S.topAt(z,0)+(trolley ? (z< -3 ? .258 : .32) : .224);
      c.detail.add(new THREE.CylinderGeometry(.445,.445,.033,18).translate(0,h,z),M.rubber);
      for(let i=-4;i<=4;i++) c.detail.add(box(2*Math.sqrt(.2-i*i*.01),.02,.024,0,h+.022,z+i*.1),silver);
    }
  });
}

export function redTransit(c,tools) {
  const trolley=c.kind==='trolleybus';
  nose(c,tools);
  flanks(c,tools,trolley);
  tail(c,tools,trolley);
  roof(c,tools,trolley);
}
