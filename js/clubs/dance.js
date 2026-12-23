const {sin,cos,PI,max,min,atan2,acos,hypot}=Math;
const sides=['L','R'];
const clamp=x=>max(0,min(1,x));
function smooth(x) {
  const k=clamp(x);
  return k*k*(3-2*k);
}

// Solve each leg to the floor in the driver's own proportions. Roll the
// plane of the knee towards its ankle, then cancel both angles at the shoe.
// The loaded foot is stationary while the free foot can tap or step.
function weight(j,x,z,drop,step=0,tap=0) {
  j.body.position.set(x,-drop,z);
  for(const hand of sides) {
    const s=hand==='R'?1:-1,leg=j['leg'+hand],knee=j['knee'+hand],foot=j['foot'+hand];
    const thigh=-knee.position.y,shin=-foot.position.y;
    const free=max(0,-s*step)**2;
    const down=thigh+shin-drop-tap*free;
    const dx=s*(.075+.03*free)-x,forward=z+.038*s+tap*free*1.27;
    const vertical=hypot(dx,down);
    const bend=acos(min(1,(vertical*vertical+forward*forward-thigh*thigh-shin*shin)/(2*thigh*shin)));
    const roll=atan2(dx,down);
    const pitch=atan2(forward,vertical)+atan2(shin*sin(bend),thigh+shin*cos(bend));
    leg.rotation.set(pitch,0,roll,'ZXY');
    knee.rotation.x=-bend;
    foot.rotation.set(bend-pitch-.8*tap*free,0,-roll);
  }
}

// The room clock is in radians per beat. Pairs share the weight transfer,
// with a slight delay for the follower. Shoulder and hand phrases stay solo.
function dancer(a,b,pulse,look,close) {
  const {phase:q,sync,style,rate,lead,c}=a,j=c.parts;
  const phase=lead?sync+.13*lead:q;
  const clock=b*rate,side=clock*.5+phase;
  const beat=clock+phase*.62;
  const dip=.5+.5*cos(beat),step=sin(side);
  const roll=sin(side*.5+q),accent=cos(b*.25+q);
  const feel=.81+.18*sin(b/8+q)+.22*pulse;
  const low=style===1||style===6,shift=style===5?.126:low?.098:.079;
  const lean=lead?.5+.5*cos(b/4+sync):0;
  weight(j,shift*step,.026*roll,.032+(low?.079:.046)*dip*feel,step,low?.105:.043);
  j.torso.rotation.set(-.04-(low?.19:.088)*dip-.086*lean,
    (style===3?.34:.17)*cos(side),step*(style===5?.19:.097));
  j.chest.rotation.set(.072*sin(beat-.4),.088*roll,-.084*cos(side+.65));
  j.head.rotation.set(.103*sin(beat-.56)+.07*lean,
    -.13*cos(side)+.16*roll+look*.53,-.093*step);
  // A call from the booth every sixteen beats. Each section answers a
  // little later. Between calls, arms rise in individual four-bar phrases.
  const call=smooth((cos((b-2.6-.39*q)/16)-.78)*5);
  const answer=a.seed%4===0?call:0;
  for(const hand of sides) {
    const s=hand==='R'?1:-1,main=s===(a.seed&1?1:-1);
    const wave=sin(beat+.6*s),reach=main?1:.26;
    let up=.16+.098*wave,wide=.15,fold=.71+.29*s*step,twist=.12*s;
    let raised=answer*reach;
    switch(style) {
      case 0: // relaxed step, hand tracing the backbeat
        up+=.22*(1-s*step);fold+=.31*reach;
        break;
      case 1: // low shuffle, short alternating pulls
        up+=.31-.38*s*step;fold+=.59+.29*s*step;
        break;
      case 2: // a rolling hand overhead
        raised=max(raised,reach*smooth(.69+.72*roll));
        wide+=.15+.12*wave;twist+=.19*sin(side);
        break;
      case 3: // elbows lead a twisting upper body
        wide+=.31+.21*s*step;fold=1.28+.32*wave;
        up+=.17+.19*wave;twist+=s*.37;
        break;
      case 4: // two hands up, dropping one shoulder at a time
        raised=max(raised,smooth(.38+.81*accent+.21*s*step));
        wide+=.21;fold+=.32;
        break;
      case 5: // slower, wide hip roll
        up+=.13*roll;wide+=.12+.11*s*roll;fold+=.46*reach;
        break;
      case 6: // off-beat fist pump
        raised=max(raised,reach*smooth(.52+.57*sin(b/4+q)));
        up+=.29*reach;fold+=.41;
    }
    const lift=raised*(1-.69*close);
    up+=(2.6+.26*wave-up)*lift;
    fold+=(.38-.2*wave-fold)*lift;
    wide+=(.19+.13*roll*s-wide)*lift;
    j['arm'+hand].rotation.set(up,twist,s*wide);
    j['elbow'+hand].rotation.x=fold;
  }
  c.fist?.(style===6?.87:.19);
}

function booth(a,b,pulse) {
  const j=a.c.parts;
  const cue=smooth((cos(b/16)-.88)*9),nod=cos(b-.5);
  weight(j,.083*sin(b/4),-.021,.026+.02*pulse);
  j.torso.rotation.set(-.19+.15*cue-.035*nod,.12*sin(b/2),.052*sin(b/4));
  j.head.rotation.set(-.23+.085*nod+.31*cue,.22*sin(b/4),.06*sin(b/2));
  j.armL.rotation.set(.77+.15*nod+1.79*cue,-.14,-.27);
  j.elbowL.rotation.x=.64-.39*cue;
  j.armR.rotation.set(.74+.12*sin(b/2),.34+.23*sin(b/4),.081);
  j.elbowR.rotation.x=.72+.13*cos(b/2);
}

function counter(a,t,look) {
  const j=a.c.parts,work=t*1.52+a.phase;
  const serve=smooth(.55+.66*sin(work*.52));
  weight(j,.087*cos(work*.52),-.031,.025+.018*serve);
  j.torso.rotation.set(-.11-.13*serve,.27*cos(work*.52),.06*sin(work));
  j.head.rotation.set(-.29+.36*serve,.16*cos(work)+look,0);
  j.armL.rotation.set(.53+.32*serve,-.13,-.12);
  j.elbowL.rotation.x=.69+.13*cos(work);
  j.armR.rotation.set(.48+.39*serve,.12+.17*sin(work),.19);
  j.elbowR.rotation.x=1.08-.42*serve+.21*cos(work*2);
}

function conversation(a,t,look,close) {
  const {c,role,phase:q}=a,j=c.parts;
  const time=.89*t+q;
  const turn=1.37*t+(a.chat??q)+(a.turn??0);
  const talk=smooth(.39+.72*cos(turn)),nod=sin(4.7*t+q);
  const gesture=talk*(.54+.46*sin(3.1*t+q))*(1-close);
  const sit=role==='sit',watch=role==='watch';
  const tilt=.064*sin(time*.65);
  const resting=a.seed%3===0&&!sit;
  if(!sit)weight(j,tilt,.009*sin(time),.022);
  j.torso.rotation.set(-.034-(sit?.108:.038)*talk,.11*sin(time)+.12*gesture,tilt);
  j.chest.rotation.x=.021*sin(time*1.7);
  j.head.rotation.set((watch?-.34:.029)+(.077-.053*talk)*nod,
    look+.19*sin(time*1.18)+(sit?.44*cos(a.turn-PI/2):0),.074*sin(time*.72));
  j.armL.rotation.set((sit?.39:resting?-.19:.042)+.33*gesture,
    resting?-.61:-.17,resting?-.36:-.135-.14*gesture);
  j.elbowL.rotation.x=(sit?1.03:resting?.86:.22)+.73*gesture;
  if(a.drink) {
    const toast=smooth(.6*sin(.93*t+q)+.43);
    j.armR.rotation.set(.24+.09*toast,.32+.14*gesture,.07+.05*gesture);
    j.elbowR.rotation.x=1.34+.51*toast+.16*gesture;
    c.fist?.(.52);
  } else {
    j.armR.rotation.set((sit?.37:a.order?.32:.066)+.35*gesture,.14+.14*talk,.12+.17*gesture);
    j.elbowR.rotation.x=(sit?1.03:a.order?1.31:.18+.43*sin(q)**2)+.78*talk+.13*nod;
    c.fist?.(.13);
  }
  c.mouth?.(talk*(.35+.32*sin(13*t+q)));
}

export function poseGuest(a,t,b,pulse,du,dv,d) {
  const close=smooth((1.53-d)*1.41);
  const delta=atan2(du,dv)-a.h;
  const look=smooth((2.85-d)*.75)*(1+cos(delta))*.41*sin(delta);
  switch(a.role) {
    case 'dance':return dancer(a,b,pulse,look,close);
    case 'dj':return booth(a,b,pulse);
    case 'staff':
    case 'host':return counter(a,t,look);
    case 'guard': {
      const j=a.c.parts;
      weight(j,.017*cos(t),0,.017);
      j.head.rotation.set(-.042-.076*close,.19*sin(t*.79)+look,0);
      j.torso.rotation.y=.066*sin(t*.55)+.23*look;
      for(const hand of sides) {
        const s=hand==='R'?1:-1;
        j['arm'+hand].rotation.set(.095,s*.92,s*.034);
        j['elbow'+hand].rotation.x=.84-.09*s;
      }
      break;
    }
    default:conversation(a,t,look,close);
  }
}
