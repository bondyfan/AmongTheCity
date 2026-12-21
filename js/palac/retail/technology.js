import { directions,coal,oak,steel,white,cold,counter,till,rack } from './fixtures.js';

function display(g,x,z,y,key,w,ratio=.58,turn=0){
  const side=turn!==0,h=w*ratio;
  g.box(x,z,y,side?.19:w,side?w:.19,h,coal);
  g.panel(key,x+turn*.102,z-(side?0:.102),y+.026,w-.052,h-.052,turn);
}
function washer(g,x,z,y,c){
  const {box,panel}=g;
  box(x,z,y,.758,.71,.97,c);
  box(x,z-.362,y+.756,.721,.022,.147,steel);
  box(x+.151,z-.388,y+.77,.255,.021,.083,coal);
  // Two concentric rings on the front of a drum.
  for(const [r,depth,mat] of [[.268,.367,steel],[.215,.379,0x324353]]){
    const p=i=>[x+r*Math.sin(i*Math.PI/6),z-depth,y+.409+r*Math.cos(i*Math.PI/6)];
    for(let i=0;i<12;i+=2)g.face([x,z-depth,y+.409],p(i),p(i+1),p(i+2),mat);
  }
  if(g.detail)panel('console',x+.151,z-.403,y+.777,.21,.062);
}
function kettle(g,x,z,y,c){
  g.round(x,z,y,.148,.283,c,.113);
  g.round(x,z,y+.283,.115,.039,coal);
  g.box(x-.146,z,y+.115,.124,.064,.125,c);
  g.box(x+.141,z,y+.056,.067,.065,.223,coal);
}

function displayTable(g,x,z,l,type){
  const {box,round,detail,fit,trim}=g;
  const y=counter(g,x,z,1.12,fit==='studio'?oak:white,fit==='gaming'?coal:fit==='studio'?oak:white,.86,l);
  const n=Math.max(2,Math.floor(l/.76));
  for(let j=0;j<n;j++){
    const b=z+(j-(n-1)/2)*l/n,s=j%2?1:-1;
    if(type==='kettle')kettle(g,x,b,y,j%2?trim:steel);
    else if(type==='mixer'){
      round(x,b,y,.134,.194,steel,.203);
      box(x+.194,b,y,.109,.191,.41,trim);
      box(x+.059,b,y+.351,.386,.184,.121,trim);
      if(detail)box(x-.047,b,y+.167,.045,.045,.203,steel);
    }else if(type==='laptop'){
      box(x,b,y,.561,.48,.037,steel);
      box(x-s*.19,b,y+.035,.069,.484,.34,coal);
      g.panel(j%2?'night':'landscape',x-s*.148,b,y+.062,.439,.289,s);
      if(detail)box(x+s*.034,b,y+.04,.19,.368,.009,coal);
    }else{
      for(const side of directions){
        box(x+side*.31,b,y,.14,.125,.114,steel);
        box(x+side*.34,b,y+.063,.053,.147,.264,coal);
        g.panel(s===1?'sunset':'console',x+side*.374,b,y+.086,.124,.211,side);
      }
    }
  }
}

function superstore(g){
  const {box,w,d,panel,label,trim,detail}=g;
  for(const s of directions){
    const x=s*5.85;
    const h=counter(g,x,1.24,4.52,g.bg,white);
    label(s>0?'TELEFONY':'TV A AUDIO',x,.806,.34,3.62,.33);
    for(let i=-1;i<=1;i++)display(g,x+i*1.36,1.22,h,['landscape','sunset','night'][i+1],1.23);
    for(let j=0;j<5;j++){
      const z=5.72+7.5*j,key=s<0?['TV A AUDIO','POČÍTAČE','TELEFONY','MALÉ SPOTŘEBIČE','VELKÉ SPOTŘEBIČE'][j]:'VÝDEJ';
      if(s<0){
        box(0,z,3.37,5.41,.11,.498,g.bg);
        label(key,0,z-.075,3.419,4.95,.387);
        for(const dir of directions)box(dir*2.31,z,3.86,.038,.038,.74,steel);
      }
      const wallX=s*(w/2-.55);
      box(wallX,z,0,.6,7.19,2.915,g.bg,'in',true);
      for(let i=-1;i<=1;i++){
        const b=z+i*2.31;
        if(j<2){
          for(let p=0;p<2;p++)display(g,wallX-s*.39,b,.36+p*1.24,
            ['night','city','landscape','sea','motor','sunset'][(i+j+1+3*p)%6],2.13,.546,-s);
        }else panel(j===2?'phones':j===3?'boxes':'home',wallX-s*.317,b,.191,2.19,2.47,-s);
      }
      if(j===0){
        for(let i=0;i<2;i++){
          const a=s*(2.79+i*3.08);
          box(a,z,0,.67,4.36,2.13,coal,'in',true);
          for(const dir of directions)for(const j of [-1,1])
            display(g,a+dir*.43,z+j*1.069,.61,['night','sea','landscape','motor'][i+(j+1)],2.01,.58,dir);
          display(g,a,z-2.28,.39,i?'sunset':'console',.69,2.26);
          box(a,z,2.13,.71,4.43,.058,trim,'light');
        }
      }else if(j<4){
        displayTable(g,s*2.8,z,3.81,['','laptop','phone','mixer'][j]);
        if(j===3)displayTable(g,s*5.76,z,3.81,'kettle');
        else rack(g,s*5.76,z,4.33,j===2?'cases':'phones',1.61);
      }else{
        for(let i=0;i<3;i++){
          const a=s*(2.12+1.763*i);
          g.hit(a,z,0,1.571,.714,.984);
          for(const dir of directions)washer(g,a+dir*.398,z,0,i===1?steel:white);
          box(a,z+1.72,0,1.518,.89,2.077,steel,'in',true);
          box(a,z+1.26,.781,1.518,.079,.058,coal);
          if(detail)box(a,z+1.24,1.061,.063,.084,.698,coal);
        }
      }
    }
  }
  const y=counter(g,0,d-3.55,8.92,g.bg,trim);
  label('VÝDEJ',0,d-4,.309,4.32,.44);
  for(let i=-1;i<=1;i++)till(g,i*2.21,d-3.55,y);
}

export function technology(g){
  const {box,w,d,fit,label,panel,trim,bg,detail}=g;
  if(fit==='electro')return superstore(g);
  if(fit==='photo'){
    for(let j=0;j<5;j++){
      const x=w/2-.57,z=2.51+j*2.68;
      box(x,z,0,.731,1.411,.986,white,'in',true);
      display(g,x,z,1,j%2?'landscape':'sunset',1.17,.75,-1);
      box(-x,z,.49,.21,2.51,1.924,bg,'in',true);
      panel(['sea','sunset','city','landscape','night'][j],-x+.12,z,.564,2.32,1.762,1);
    }
    return;
  }
  const app=fit==='appliances',studio=fit==='studio',gaming=fit==='gaming';
  const z=d-2.28;
  const y=counter(g,0,z,w*.56,studio?oak:bg,white);
  till(g,.35,z,y);

  if(fit==='repair')label('SERVIS',0,z-.455,.33,2.6,.391);
  if(app){
    for(const s of directions){
      displayTable(g,s*2.36,4.96,4.16,s===1?'mixer':'kettle');
      for(let j=0;j<3;j++){
        const x=s*(w/2-1.19),z=2.1+3.17*j;
        box(x,z,0,1.38,1.22,.583,steel,'in',true);
        washer(g,x,z,.59,j%2?white:steel);
      }
    }
    return;
  }
  const runs=d>15?2:1;
  for(const s of directions){
    const x=s*(w/2-.56);
    for(let j=0;j<runs;j++){
      const a=2.81+j*6.48, key=studio?'landscape':gaming?'night':fit==='red'?'motor':fit==='magenta'?'sunset':'console';
      box(x,a,0,.57,3.55,2.66,studio?white:bg,'in',true);
      panel((s>0&&j===0)?'phones':key,x-s*.301,a,.653,3.31,1.773,-s);
      box(x,a,2.51,.63,3.44,.051,cold,'light');
      if(gaming&&s===1){
        const h=counter(g,1.76,a+.98,1.32,coal,trim);
        display(g,1.76,a+.98,h+.12,'night',1.155);
        box(1.76,a+.96,h,.132,.132,.151,steel);
        box(1.76,a+.98,h+.84,1.164,.057,.027,trim,'light');
      }else if(fit==='mobile'||fit==='red'){
        const b=a+.29;
        g.hit(s*1.76,b,0,1.31,1.31,.997);
        g.round(s*1.76,b,0,.48,.827,fit==='red'?bg:white);
        g.round(s*1.76,b,.827,.666,.137,fit==='red'?white:trim);
        for(let i=-1;i<=1;i++)display(g,s*1.76+i*.312,b,.966,key,.167,1.72);
      }else displayTable(g,s*(w*.216),a+.57,Math.min(3.34,d-5.11),studio||gaming||j?'laptop':'phone');
      if(detail&&fit==='magenta')box(s*1.73,a+.58,3.114,1.213,3.55,.116,bg,'light');
    }
    if(d>14)rack(g,x,d-5.2,2.714,s===1?'cases':'phones',1.49);
  }
}
