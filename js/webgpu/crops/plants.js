// Indexed templates. All distances are in metres except y which is relative
// to the height of the mature cultivar. The shader grows each stand in place.
const {sin,cos,PI}=Math, TAU=2*PI;
const along=(p,a,r,y=0)=>[p[0]+cos(a)*r,p[1]+y,p[2]+sin(a)*r];

class Plant {
  vertices=[];
  triangles=[];
  point(p,role,n,shade,u=0,v=0) {
    return this.vertices.push(...p,role,...n,shade,u,v)/10-1;
  }
  quad(a,b,c,d){this.triangles.push(a,b,c,c,b,d);}
  stem(a,b,r,role=0,sides=3){
    const first=this.vertices.length/10;
    for(let i=0;i<sides;i++){
      const t=PI*2*i/sides;
      const n=[cos(t),.1,sin(t)];
      this.point(along(a,t,r,0),role,n,.85);
      this.point(along(b,t,r*.63,0),role,n,1);
      const u=first+i*2,v=first+(i+1)%sides*2;
      if(sides===2 && i===1)break;
      this.quad(u,v,u+1,v+1);
    }
    if(sides===2){
      this.quad(this.point(along(a,PI/2,r,0),role,[1,.1,0],.89),
        this.point(along(a,-PI/2,r,0),role,[1,.1,0],.89),
        this.point(along(b,PI/2,r*.66,0),role,[1,.1,0],1),
        this.point(along(b,-PI/2,r*.66,0),role,[1,.1,0],1));
    }
  }
  // Cambered blades with a pronounced midrib, rolled edges and drooping tips.
  leaf(p,a,length,rise,drop,width,steps=4,broad=false){
    for(let j=0;j<=steps;j++){
      const t=j/steps;
      const w=width*(.024+(broad?sin(PI*t)**.54:(1-t*t)*(.58+.62*t)));
      const q=along(p,a,length*t,rise*t-drop*t*t);
      const twist=a+PI/2+.32*sin(a*3+4*t);
      const lift=(rise-2*t*drop)/length;
      const start=this.vertices.length/10;
      const ridge=steps>=3;
      for(let u=-1;u<=1;u+=ridge?1:2){
        const curl=.27*u*sin(a+5*t);
        const edge=along(q,twist,u*w,w*(u===0?.48:curl));
        this.point(edge,1,[-cos(a)*lift+u*.54*cos(twist),1,-sin(a)*lift+u*.54*sin(twist)],.62+.42*t+curl*.38,u,t);
      }
      if(j){
        const prev=start-(ridge?3:2);
        this.quad(prev,prev+1,start,start+1);
        if(ridge)this.quad(prev+1,prev+2,start+1,start+2);
      }
    }
  }
  // A pair of tapered rings plus poles for grains, capsules and anthers.
  pod(p,r,h,role,n=5){
    const a=this.point(along(p,0,0,-h),role,[0,-1,0],.68,0,0);
    const b=this.point(along(p,0,0,h),role,[0,1,0],1.08,0,1);
    for(let i=0;i<n;i++){
      const t=i*TAU/n;
      const u=this.point(along(p,t,r,0),role,[cos(t),.22,sin(t)],.95,cos(t),.5);
      const v=i+1===n?a+2:u+1;
      this.triangles.push(a,u,v,b,v,u);
    }
  }
  cup(p,r,role,count,petals=2){
    for(let i=0;i<count;i++){
      const t=i*TAU/count;
      const base=this.point(p,role,[0,1,0],.5,0,0);
      for(let j=0;j<=petals;j++) {
        const u=(2*j/petals-1),a=t+u*3.72/count;
        const tip=along(p,a,r*(1-.29*u*u),r*(.43+.16*cos(i*4+j)+.21*cos(a+p[1]*35)));
        const k=this.point(tip,role,[.38*cos(a),1,.38*sin(a)],1+.12*sin(j+i),u,1);
        if(j)this.triangles.push(base,k-1,k);
      }
    }
  }
  // Thin tapered silhouettes cost two triangles at a distance.
  blade(a,b,angle,w,role,arch=0){
    const n=[sin(angle),.22,-cos(angle)];
    const mid=a.map((v,i)=>.54*v+.46*b[i]);
    mid[1]+=arch;
    this.quad(this.point(a,role,n,.57,0,0),this.point(along(mid,angle,-w),role,n,.89,-1,.46),
      this.point(along(mid,angle,w),role,n,.99,1,.46),this.point(b,role,n,1.08,0,1));
  }
}

function grain(m,near,barley){
  const count=near?5:4;
  for(let i=0;i<count;i++){
    const a=i*2.4, h=.913+.056*cos(7*i),r=(near?.056:.105)*Math.sqrt(i);
    const p=along([0,-.045,0],a,r),q=along(p,a,r*.45+.023,h);
    if(near){
      m.stem(p,q,.004,0,3);
      for(let k=0;k<3;k++){
        const s=.15+k*.23;
        m.leaf(along(p,a,(r*.5+.023)*s,s*h),a+k*PI,.17,.34,.235,.014,2);
      }
      for(let j=0;j<7;j++){
        const b=a+j*PI,base=along(along(q,a,.0028*j),b,.005,j*.015-.012);
        m.pod(base,.0085-.00035*j,.021,2,3);
        const point=along(base,b,.013,barley?.124:.048);
        m.triangles.push(m.point(along(base,b+PI/2,.0018,0),2,[0,1,0],1),
          m.point(along(base,b-PI/2,.0018,0),2,[0,1,0],1),m.point(point,2,[0,1,0],1.12));
      }
    } else {
      m.blade(p,q,a,.025,0);
      m.blade(along(p,a,0,.24),along(q,a,.19,-.12),a+1.6,.04,1);
      m.blade(along(q,a,0,-.083),along(q,a,.038,.112),a+.74,.021,10);
      m.blade(along(q,a,0,-.157),along(q,a+2.2,.073,.064),a+2.6,.017,10);
    }
  }
}

function shoots(m,near){
  // The simplified tufts cover a wider row. Balance the blade area per
  // square metre so that the young crop doesn't thin out in a circle.
  for(let i=0;i<(near?5:10);i++){
    const a=2.4*i;
    const base=along([0,-.08,0],a,(near?.075:.114)*Math.sqrt(i));
    for(let k=0;k<3;k++){
      const b=a+k*2.39;
      m.leaf(base,b,.25-.035*k,1.75+.12*sin(b),.96-.064*k,near?.035:.075,near?2:1);
    }
  }
}

function maize(m,near){
  m.stem([0,-.035,0],[0,.91,0],near?.019:.031,0,near?6:3);
  const count=near?11:6;
  for(let i=0;i<count;i++){
    const t=i/count,a=i*PI+.37*sin(19*i);
    m.leaf([0,.045+t*.78,0],a,.48+.27*sin(t*PI)-.24*t,.4-.12*t,.49-.38*t,
      (.054+.016*sin(t*PI))*(near?1:1.75),near?7:2);
  }
  if(!near){
    for(let i=0;i<4;i++)m.blade([0,.89,0],along([0,1.04-.015*i,0],i*2.4,.103),i*2.4+.88,.012,5);
    return;
  }
  for(let j=0;j<2;j++){
    const a=j*PI+.41,p=along([0,.43+.14*j,0],a,.041,0);
    m.pod(p,.043,.075,1,7);
    for(let k=-2;k<=2;k++)m.stem(along(p,a,.006*k,.052),along(p,a+k,.025,.089+.006*cos(k)),.0016,5);
  }
  for(let i=0;i<8;i++){
    const tip=along([0,.85,0],i*2.4,i===0?0:.128,.19-i*.014);
    m.stem([0,.88,0],tip,.0027,5);
    m.pod(tip,.004,.032,5,3);
  }
}
function rape(m,near){
  m.stem([0,-.04,0],[0,near?.99:.84,0],near?.008:.012);
  for(let i=0;i<(near?6:3);i++){
    const a=i*2.4;
    m.leaf([0,.06+.083*i,0],a,.23,.22,.16,near?.057:.118,near?3:2,true);
    const tip=along([0,.85+.028*i,0],a,i===5?0:.174-.009*i,0);
    m.stem([0,.38+.065*i,0],tip,near?.004:.013,0,near?3:2);
    if(near){
      for(let j=0;j<7;j++){
        const b=j*2.4+i*1.6,q=along(tip,b,.028,j*.015-.072);
        m.cup(q,.024+.004*cos(b),3,4,2);
        m.blade(along(tip,b,0,-.15+j*.014),along(tip,b,.04,-.084+j*.014),b+.83,.006,7);
      }
    } else {
      for(let j=0;j<5;j++)m.cup(along(tip,j*2.4,.065,j*.021-.041),.058,3,4,1);
    }
  }
}
const poppyTip=i=>along([0,.92-.09*i,0],i*2.4,.07+.025*i);
export const wildCentres=[0,1].map(i=>along(poppyTip(i),0,0,.019));

function poppy(m,near,wild){
  for(let i=0;i<(wild?2:3);i++){
    const a=i*2.4;
    const top=poppyTip(i);
    m.stem([0,-.04,0],top,.005,wild?8:0);
    if(!wild){
      m.leaf(along([0,.17,0],a,.021,0),a,.21,.35,.23,near?.057:.12,near?3:2,true);
      m.pod(top,.029,.035,7);
    }
    m.cup(top,(wild?.052:.06)*(near?1:1.6),wild?6:3,4,near?6:2);
    if(near)m.pod(along(top,0,0,.009),.012,.013,wild?9:4,6);
  }
}
function sunflower(m,near){
  m.stem([0,-.03,0],[0,.91,0],.019,0,near?6:3);
  for(let i=0;i<(near?10:6);i++){
    m.leaf([0,.07+i*(near?.078:.13),0],i*2.4,.34,.19,.27,near?.123:.18,near?4:2,true);
  }
  // Tilt the disk away from the stem. The ray florets curl over the rim.
  const centre=[.078,.945,0];
  const at=(a,r,h)=>[centre[0]-.52*r*cos(a)+h,centre[1]+.5*r*cos(a)+.32*h,r*sin(a)];
  const n=[.86,.52,0];
  const mid=m.point(at(0,0,.027),4,n,.82);
  const count=near?27:16;
  for(let i=0;i<count;i++){
    const t=i*TAU/count;
    const a=m.point(at(t,.105,0),4,n,1,cos(t),sin(t));
    const b=m.point(at(t+TAU/count,.105,0),4,n,1,cos(t+TAU/count),sin(t+TAU/count));
    m.triangles.push(mid,a,b);
    const r=.163+.012*sin(i*7),offset=.013*cos(i*8);
    const u=m.point(at(t-.14,.09,-.006),3,n,.55,-1,0);
    const v=m.point(at(t+.14,.09,-.006),3,n,.67,1,0);
    const a1=m.point(at(t-.113,r*.88,offset-.012),3,n,1.02,-1,.75);
    const b1=m.point(at(t+.092,r*.88,offset-.012),3,n,.93,1,.75);
    const w=m.point(at(t+.041,r,offset-.027),3,n,1.12,0,1);
    m.quad(u,v,a1,b1);
    m.triangles.push(a1,b1,w);
  }
}
function rosette(m,near,beet){
  if(!beet)m.stem([0,-.06,0],[0,.91,0],.013);
  for(let i=0;i<(near?11:6);i++) {
    const t=i/(near?11:6);
    m.leaf([0,beet?-.055:t*.62,0],i*2.4,.36-.16*t,beet?.89:.49,beet?.63-.6*t:.38,
      (beet?.12:.079)*(near?1:1.45),near?4:2,true);
    if(!beet&&i%2===0)m.cup(along([0,.68+t*.29,0],i*2.4,.08,0),.035,3,5,1);
  }
}

// Opaque tufts on a subset of the original roots. Leaves cross in world
// space so a row still has depth from the side and from above. Each broad
// blade gathers several plants, but the tips stay at their original height.
export function tuft(shape){
  const m=new Plant();
  if(shape==='wild'){
    // Two small camera-facing blooms. The stalks are hidden in the grain.
    for(const centre of wildCentres){
      const corner=(u,v)=>m.point(centre,6,[0,1,0],1,u,v);
      m.quad(corner(-1,0),corner(0,1),corner(0,-1),corner(1,0));
    }
    return m;
  }
  if(shape==='grain'||shape==='barley'){
    // Spread the ears across the spacing of the missing neighbours. Keep
    // each on a slim stalk, including when looking down between the rows.
    for(let i=0;i<4;i++){
      const a=i*2.4,r=.24*Math.sqrt(i);
      const base=along([0,-.045,0],a,.48*r);
      const top=along([0,.89+.064*cos(i*4),0],a,r);
      m.blade(base,top,a+.31,.063,0);
      m.blade(along(top,a,-.045,-.115),along(top,a,.044,shape==='barley'?.157:.117),a+1.1,.032,10);
    }
    return m;
  }
  if(shape==='maize'){
    // Folded leaves arch across the row like the closer maize. The
    // stem ends under the tassel instead of becoming a large green cone.
    m.blade([0,-.04,0],[0,.91,0],.72,.083,0);
    for(let i=0;i<5;i++){
      const t=.1+i*.181,a=i*PI+.37*sin(19*i);
      const p=[0,.045+t*.78,0];
      const tip=along(p,a,.54+.26*sin(t*PI)-.24*t,.26*t-.09);
      m.blade(p,tip,a+1.57,.19,1,.14-.067*t);
    }
    for(let i=0;i<2;i++)m.blade([0,.86,0],along([0,1.04-.015*i,0],i*2.4,.1),i*2.4+.88,.016,5);
    return m;
  }
  const sun=shape==='sun';
  const poppy=shape==='poppy',rape=shape==='rape';
  // An upright silhouette and shorter leaves growing out of the sides
  // read as a canopy instead of a continuous line of pointed spikes.
  m.blade([0,-.045,0],[.04,sun?.94:.82,0],.72,.11,0);
  for(let i=0;i<3;i++){
    const a=i*2.4;
    const h=(poppy||rape?.58:.76)-.17*i;
    const base=along([0,h-.15,0],a,-.06);
    const tip=along([0,h,0],a,.37);
    m.blade(base,tip,a+1.57,.21,1);
  }
  if(sun){
    // The same disk inclination, centre and pigment as the detailed head.
    // Interpolate local coordinates for its seed circle and yellow rays.
    const n=[.86,.52,0];
    for(let i=0;i<9;i++){
      const t=TAU*i/9,u=cos(t),v=sin(t);
      const p=[.075-.099*u,.945+.092*u,.187*v];
      const k=m.point(p,11,n,1,u,v);
      if(i>=2)m.triangles.push(k-i,k-1,k);
    }
  }else if(shape!=='beet'&&shape!=='shoots'){
    for(let i=0;i<3;i++){
      const top=along([0,.91-.073*i,0],i*2.4,.15+.04*i);
      const r=rape?.21:poppy?.14:.067;
      m.cup(top,r,3,4,1);
    }
  }
  return m;
}

export function model(shape,near){
  const m=new Plant();
  if(shape==='straw'){
    for(let i=0;i<7;i++){
      const p=along([0,-.08,0],i*2.4,.175*Math.sqrt(i));
      m.stem(p,along(p,i*2.4,.07,.87+.23*cos(i*4)),.033);
    }
  } else if(shape==='shoots')shoots(m,near);
  else if(shape==='grain'||shape==='barley') grain(m,near,shape==='barley');
  else if(shape==='maize')maize(m,near);
  else if(shape==='rape')rape(m,near);
  else if(shape==='sun')sunflower(m,near);
  else if(shape==='poppy'||shape==='wild')poppy(m,near,shape==='wild');
  else rosette(m,near,shape==='beet');
  return m;
}
