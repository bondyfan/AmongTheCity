import { directions,oak,walnut,steel,coal,white,counter,plant,till,light } from './fixtures.js';

function chair(g,x,z,c){
  g.box(x,z,0,.511,.51,.44,coal,'in',true);
  g.box(x,z,.435,.615,.592,.127,c,'in',true);
  g.box(x,z-.268,.526,.615,.092,.535,c,'in',true);
}
function desk(g,x,z,w,c){
  const {box}=g;
  box(x,z,0,w*.84,.46,.751,c,'in',true);
  box(x,z,.748,w,.912,.089,white,'in',true);
  box(x+.255,z,.837,.097,.123,.27,steel);
  box(x+.255,z,1,.653,.095,.419,coal);
  g.panel('console',x+.255,z-.056,1.031,.591,.361);
  chair(g,x-.23,z-.952,c);
}

export function office(g){
  const {fit,w,d,box,bg,panel,trim,label,round}=g;
  if(fit==='odds'||fit==='exchange'){
    const z=d*.634,exchange=fit==='exchange';
    const h=counter(g,0,z,w*.73,bg,coal);
    till(g,.064,z,h);
    if(exchange){
      box(0,z+.088,h,w*.69,.081,1.23,0xb6d7dd,'glass',true);
      box(0,z+.1,2.26,w*.694,.073,.066,trim);
      label('EUR   USD   GBP',0,z-.422,.48,w*.668,.294);
      panel('board',0,d-.241,.712,w-.576,1.913);
    }else{
      for(let i=-1;i<=1;i++){
        box(i*1.937,z+.388,1.831,1.912,.092,1.136,coal);
        panel(i===0?'motor':'board',i*1.937,z+.334,1.862,1.847,1.067);
      }
      for(const s of directions)chair(g,s*2.587,2.147,coal);
    }
    return;
  }
  if(fit==='blue'||fit==='travel'){
    const z=d-3.25;
    panel(fit==='travel'?'sunset':'sea',0,d-.247,.416,w-.65,2.26);
    desk(g,0,z,w*.61,bg);
    for(const s of directions){
      const x=s*(w*.5-.54);
      box(x,1.297,0,.533,.663,1.592,trim,'in',true);
      panel(s>0?'sea':'landscape',x,.947,.651,.51,.862);
      if(fit==='travel')plant(g,x,1.287,1.6,.176,white);
      if(fit==='blue')box(x,1.29,1.56,.6,.668,.068,white);
    }
    return;
  }
  const air=fit==='air',n=air?4:3;
  for(let i=0;i<n;i++){
    const x=w*((i+.5)/n-.5),z=d-(air?2.6:3.311);
    desk(g,x,z,2.699,air?trim:bg);
    if(i>0){
      const a=x-w/(2*n);
      box(a,z,0,.102,3.562,1.45,air?oak:bg,'in',true);
      box(a,z,1.45,.061,3.561,1.072,0x9ebac8,'glass',true);
    }
    panel(air?'landscape':'city',x,d-.256,.667,3.373,1.91);
  }
  for(const s of directions){
    const x=s*(w/2-1.577);
    if(s>0){
      box(x,1.117,0,1.36,.681,2.21,bg,'in',true);
      box(x,.748,.74,1.114,.136,.93,coal);
      panel('console',x,.664,.973,.81,.564);
      label('BANKOMAT',x,.752,1.819,1.215,.244);
    }else{
      plant(g,x,1.41,0,.438,trim);
      g.hit(x,1.41,0,.883,.883,.803);
      light(g,x,1.41,2.441,.43,trim);
    }
    if(!air){
      round(x*.68,2.717,.631,.61,.065,oak);
      box(x*.68,2.717,0,.428,.406,.635,steel,'in',true);
      chair(g,x*.68,1.674,trim);
    }
  }
}

export function personal(g){
  const {box,panel,round,w,d,bg,fit,trim,detail}=g;
  if(fit==='hair'){
    panel('mirror',0,d-.238,.904,1.28,1.711);
    for(const s of directions)box(s*.686,d-.263,.955,.043,.05,1.669,0xffedcd,'light');
    chair(g,0,2.152,bg);
    box(0,2.77,.783,1.88,.279,.072,walnut,'in',true);
    for(let i=0;i<4;i++)round(-.831+i*.163,2.774,.86,.057,.207,i%2?white:trim);
    return;
  }
  if(fit==='nails'){
    for(const s of directions){
      for(let j=0;j<3;j++){
        const x=s*2.522,z=3.49+j*3.379;
        box(x,z,0,1.433,.572,.76,trim,'in',true);
        box(x,z,.75,1.576,.821,.064,white,'in',true);
        chair(g,x,z-.961,bg);chair(g,x,z+.946,trim);
        box(x-.28,z,.814,.395,.23,.172,bg);
        box(x+.38,z,.814,.044,.037,.471,steel);
        box(x+.19,z,1.249,.451,.119,.053,white,'light');
        if(detail)for(let i=0;i<4;i++)round(x+.097*i,z+.158,.813,.034,.103,0x9a2230+i*0x110907);
      }
      panel('nails',s*2.32,d-.241,.485,4.419,2.223);
      panel('mirror',s*(w/2-.21),6.259,.714,6.692,1.916,-s);
    }
    return;
  }
  const focal=fit==='frames';
  const z=d-2.814;
  for(const s of directions){
    const x=s*(w/2-.521),count=focal?2:3;
    for(let j=0;j<count;j++){
      const a=2.49+j*3.062;
      box(x,a,0,.61,2.914,2.411,white,'in',true);
      panel('glasses',x-s*.318,a,.629,2.832,1.584,-s);
      box(x,a,2.243,.697,2.913,.052,0xeef9ff,'light');
    }
    g.part(s<0?'counter':'counterRight',()=>{
      const x=s*2.36,z=1.558,y=counter(g,x,z,1.541,trim,white,.926);
      g.part('case',()=>box(x,z,y,1.436,.698,.493,0x99bfce,'glass',true),'glass');
      for(let i=-1;i<=1;i++)g.part('item'+i,()=>{
        const a=x+i*.438;
        g.hit(a,z,y+.025,.38,.28,.21);
        panel('glasses',a,z-.141,y+.025,.38,.21);
      });
    },'shelf');
  }
  desk(g,0,z,w*.45,bg);
  if(focal){
    box(2.48,z,0,1.123,.732,.912,steel,'in',true);
    box(2.48,z,.913,.502,.512,.592,white);
    box(2.48,z-.283,1.108,.191,.101,.168,coal);
  }else{
    panel('mirror',-2.163,d-.242,.723,2.293,1.972);
    plant(g,2.298,z,0,.42);
    g.hit(2.298,z,0,.84,.84,.74);
  }
}

export function playroom(g){
  const {box,round,strip,trim,bg}=g;
  const y=counter(g,-5.666,2.163,5.713,bg,white);
  till(g,-5.657,2.163,y);
  for(const s of directions){
    const x=s*5.487;
    strip(x,11.821,.045,8.637,13.568,s===1?0x8dc3c6:0xe49a8e);
    for(let j=0;j<3;j++){
      const z=7.299+j*4.16,c=[0xe27548,bg,trim][j];
      for(const u of directions)box(x+u*2.174,z,0,.461,.477,2.257,c,'in',true);
      box(x,z,2.209,4.82,.521,.434,c);
      round(x+s*1.063,z,0,.672,.742,c);
      g.hit(x+s*1.063,z,0,1.31,1.31,.742);
    }
  }
  for(let i=0;i<4;i++){
    const y=.491*i,x=4.25+i*.88;
    box(x,2.461,0,.86,1.257,y+.482,[trim,0x94c342,bg,0xe68174][i],'in',true);
  }
}

function auditorium(g,cinema){
  const {w,d,box,panel,strip,detail,label}=g;
  if(cinema){
    const y=counter(g,0,5,9,0x742530,coal);
    label(g.lineKey,0,4.558,.306,6.154,.43);
    for(let i=-1;i<=1;i++){
      const x=i*2.61;
      till(g,x,5,y);
      box(x,5.31,2.14,2.414,.15,1.132,coal);
      panel(['city','night','motor'][i+1],x,5.218,2.184,2.29,1.05);
      for(const j of directions)box(x+j*.851,5.31,3.26,.049,.05,1.41,steel);
      if(detail)for(let j=0;j<3;j++){
        g.round(x-.9+j*.291,5,y,.103,.247,0xb5212e,.132);
        g.round(x-.9+j*.291,5,y+.246,.136,.066,0xffe49e,.093);
      }
    }
    for(let j=-2;j<=2;j++){
      box(4*j,8,0,3.72,.22,3.9,coal,'in',true);
      panel(['motor','night','city','sea','landscape'][j+2],4*j,7.861,.513,3.394,2.963);
      box(4*j,7.834,3.581,3.535,.071,.067,0xff9b44,'light');
    }
    for(const s of directions)label('SÁL   01',s*11.58,7.92,2.491,2.971,.42);
  }else{
    box(0,d-2.41,0,18,4.29,.35,walnut,'in',true);
    box(-5.9,d-3.37,.35,1.123,.892,.98,g.bg,'in',true);
    panel('city',0,d-.31,1.23,9.31,3.021);
    label('PROJEKCE',0,d-.334,3.411,4.26,.51);
  }
  if(cinema)box(0,d-.38,1.28,17,.15,3.15,0xf1eddd,'light');
  for(let j=0;j<(cinema?5:6);j++)for(let i=-8;i<=8;i++)if(i!==0&&Math.abs(i)!==5){
    const z=(cinema?12:5)+j*(cinema?1.721:1.84);
    box(i*1.02,z,0,.8,.68,.51,coal,'in',true);
    box(i*1.02,z-.3,.4,.79,.19,.88,cinema?0x8b2332:0x5c737c,'in',true);
    if(detail)box(i*1.02+.369,z,.461,.079,.554,.17,steel);
  }
  for(const s of directions){
    strip(s*10.58,d/2,.052,.075,d-2,cinema?0xff8839:steel,'light');
    for(let j=0;j<5;j++)box(s*(w*.5-.251),3+j*3.762,.51,.141,.245,2.936,g.trim,'light');
  }
}
function gym(g){
  const {box,strip,panel,label,trim}=g;
  for(const s of directions){
    for(let j=0;j<4;j++)panel('mirror',s*14.657,6+j*8.631,.44,8.464,2.815,-s);
    strip(s*5.32,20.31,.043,9.623,36.12,0x464b4d);
    for(const x of [1.196,9.197])strip(x*s,20.31,.047,.046,36,trim);
    box(s*6.25,4,2.982,5.622,.081,.697,coal);
    label(s>0?'KARDIO':'FITNESS',s*6.25,3.939,3.061,4.721,.495);
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const x=s*(2.71+2.841*i),z=7+7*j;
      box(x,z,0,1.3,2.4,.36,coal,'in',true);
      if(s===1){
        strip(x,z,.368,.916,2.229,0x575c61);
        box(x,z+1,.32,1,.23,1.25,steel,'in',true);
        box(x,z+1,1.56,1.24,.4,.12,trim);
        panel('board',x,z+.87,1.09,.781,.405);
      }else{
        box(x,z,.36,.671,1.931,.196,0x353230);
        for(const i of directions){
          box(x+i*.549,z+.781,.363,.094,.133,1.129,steel,'in',true);
          box(x+i*.89,z+.781,1.14,.231,.542,.542,coal);
        }
        box(x,z+.781,1.379,2.137,.076,.076,steel);
      }
    }
  }
}
export function venue(g){
  const {box,fit,trim,label}=g;
  if(fit==='gym')return gym(g);
  if(fit==='hall'||fit==='cinema')return auditorium(g,fit==='cinema');
  // Garage wash bay, clear through the middle.
  for(const s of directions){
    box(s*2,4,0,.82,1,3.38,trim,'in',true);
    box(s*2,3.47,.39,.104,.073,2.64,white,'light');
    for(let i=0;i<6;i++)g.round(s*2.828,4,.18+i*.436,.417,.423,i%2?trim:0x4bb4b9);
    box(s*2.82,4,0,.431,.52,2.91,steel,'in',true);
    box(s*1.31,4,.03,.125,6.01,.058,0xf5c840);
  }
  box(0,4,3.32,5,1,.42,trim);
  label(g.brand,0,3.48,3.363,4.9,.34);
}
