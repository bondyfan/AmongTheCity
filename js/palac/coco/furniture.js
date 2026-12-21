import {black,nickel,enamel,steel,leather,quilt,mirror} from './geometry.js';

const graphite=0x26272c,hide=0x191920;
const products=[0xf1eddd,0x413737,0xb47438,0x242531,0x577e91,0x876052,0xe5d6b7,0x392937,0xb84c38];

function bottle({cylinder,detail,part,target},x,z,h,i,key){
  const n=i%products.length,l=[.16,.11,.13,.19,.085][n%5],r=l<.12?.041:.029;
  part('bottle'+key,()=>{
    target(x,z,r*2,r*2,l+.025,h);
    cylinder(x,z,h,r,l,products[n],0,detail?6:4);
    cylinder(x,z,h+l,l<.12?r:.016,l<.12?.014:.032,n%2?nickel:black,steel,detail?6:4);
    if(detail)cylinder(x,z,h+l*.25,r+.001,l*.37,n%2?0xd4c9a9:0x343038,0,6);
  });
}

function fern({spin,face,detail},x,z,h){
  spin(x,z,[[.073,h],[.096,h+.148],[0,h+.148]],0x43444a,steel,8);
  const count=detail?17:8;
  for(let i=0;i<count;i++){
    const a=2.4*i,r=.075+.058*(i%3),dx=Math.sin(a),dz=Math.cos(a);
    const leaf=(w,t,y)=>[x+w*dz+t*dx,z-w*dx+t*dz,h+y];
    face(leaf(-.02,.024,.14),leaf(.019,.024,.14),leaf(.027,.6*r,.31),leaf(-.019,.6*r,.31),0x526c2e);
    const tip=leaf(0,r,.63-1.6*r);
    face(leaf(-.019,.6*r,.31),leaf(.027,.6*r,.31),tip,tip,i%2?0x86b347:0x598630);
  }
}

// Quilted back, steel side plates, pump, hydraulic pedestal and boot rest.
function chair(g,s,z){
  const {spin,pad,box,bar,solid,detail}=g,x=s*2.52;
  solid(x,z,.77,.71,1.04);
  solid(x+s*.5,z,.28,.46,.39);
  spin(x,z,[[.327,.03],[.33,.056],[.278,.081],[.102,.115],[.088,.35],
    [.134,.385],[.133,.425],[0,.425]],nickel,steel,detail?24:12);
  box(x,z,.415,.56,.58,.087,black);
  pad(x,z,.49,.59,.56,.115,hide);
  pad(x-s*.31,z,.535,.566,.52,.139,hide,s,quilt);
  box(x-s*.387,z,.89,.018,.118,.24,nickel,steel);
  pad(x-s*.364,z,1.078,.294,.15,.113,black,s);
  for(const a of [-1,1]){
    const side=z+a*.322;
    box(x,side,.473,.55,.049,.213,graphite,leather);
    box(x,side+a*.03,.495,.488,.018,.067,nickel,steel);
    box(x+s*.167,side,.54,.055,.06,.182,nickel,steel);
    pad(x,side,.713,.575,.105,.083,hide);
    box(x+s*.315,z+a*.181,.245,.055,.032,.222,nickel,steel);
    box(x+s*.47,z+a*.181,.214,.36,.032,.05,nickel,steel);
    if(detail)box(x-s*.21,side+a*.047,.505,.039,.018,.039,0xb69b69,steel);
  }
  box(x+s*.315,z,.31,.068,.318,.132,black,leather);
  box(x+s*.606,z,.247,.25,.46,.038,nickel,steel);
  box(x+s*.606,z,.285,.215,.425,.014,graphite);
  if(detail){
    for(let i=-3;i<=3;i++)box(x+s*.605,z+i*.051,.298,.186,.013,.008,black);
    bar([x,z],[x-s*.38,z-.1],.17,.029,.035,nickel,steel);
    box(x-s*.38,z-.1,.171,.089,.147,.025,black);
  }
}

function trolley(g,s,z,i){
  const {box,cylinder,bar,detail,spin}=g,x=s*3.47;
  box(x,z,.109,.568,.565,.732,0x1d1d23,0,true);
  box(x,z,.837,.594,.6,.05,graphite,steel);
  for(const d of [-1,1]){
    cylinder(x-s*.207,z+d*.214,.03,.045,.086,black,0,6);
    box(x,z+d*.283,.885,.573,.018,.041,black);
  }
  for(let n=0;n<5;n++){
    box(x-s*.29,z,.18+n*.127,.019,.53,.115,graphite);
    box(x-s*.312,z,.266+n*.127,.035,.417,.018,nickel,steel);
  }
  for(let j=0;j<4;j++)bottle(g,x+s*.2,z-.18+j*.109,.89,i+j,j);
  if(!detail)return;
  // Clippers with foil heads, comb and shears on the top tray.
  for(const a of [-1,1]){
    const q=z+.109*a;
    bar([x-s*.2,q],[x-s*.02,q+.02],.89,.06,.042,a>0?0x8c4239:black);
    box(x-s*.025,q+.02,.891,.049,.068,.033,nickel,steel);
    spin(x-s*.14,q,[[.012,.933],[0,.933]],nickel,steel,6);
    bar([x-s*.132,z],[x-s*.019,z+.024*a],.891,.008,.007,nickel,steel);
    spin(x-s*.145,z+.017*a,[[.018,.898],[.012,.898]],nickel,steel,8);
  }
  box(x,z-.215,.89,.18,.012,.013,0xb3905d);
  for(let i=0;i<14;i++)box(x-.079+i*.012,z-.199,.89,.005,.033,.01,0xb3905d);
}

export function station(g,s,z,i){
  const {box,face,bar}=g;
  g.part('chair'+i,()=>chair(g,s,z));
  box(s*3.812,z,.194,.071,1.023,2.13,0x0b0c10);
  const v=(q,h)=>[s*3.773,z+q,h];
  g.part('mirror'+i,()=>{
    g.target(s*3.773,z,.009,.984,2.087,.217);
    face(v(-.492,.217),v(.492,.217),v(.492,2.304),v(-.492,2.304),enamel,mirror);
  },'glass');
  g.part('shelf'+i,()=>{
    box(s*3.619,z,.89,.325,1.025,.058,0x17181c,0,true);
    box(s*3.453,z,.915,.012,1.021,.014,0x737781,steel);
    for(let j=0;j<4;j++)bottle(g,s*3.613,z-.411+j*.098,.95,i+j*2,j);
  },'shelf');
  const side=z+.789;
  g.part('trolley'+i,()=>trolley(g,s,side,i),'shelf');
  g.part('rack'+i,()=>rack(g,s,side,i),'shelf');
  g.part('clipper'+i,()=>{
    g.target(s*3.59,side,.14,.18,.093,1.412);
    bar([s*3.568,side-.085],[s*3.621,side+.07],1.412,.086,.093,graphite);
    box(s*3.59,side,1.493,.051,.035,.083,black);
  });
}

function rack(g,s,side,i){
  const {box,detail}=g;
  // Fine black wire product rack between the tall mirrors.
  for(const dir of [-1,1]){
    box(s*3.648,side+.226*dir,1.566,.013,.012,.732,black);
    box(s*3.739,side+.226*dir,2.276,.19,.012,.013,black);
  }
  for(const y of [1.563,1.926,2.281]){
    box(s*3.738,side,y,.201,.47,.026,black);
    if(y<2.2)for(let j=0;j<3;j++)bottle(g,s*3.715,side-.119+j*.111,y+.027,i+j+(y>1.8?4:2),y+'.'+j);
  }
  if(detail){
    fern(g,s*3.713,side,2.31);
    g.target(s*3.713,side,.21,.21,.38,2.31);
  }
}

export function wash(g,x){
  const {box,pad,spin,cylinder,solid,detail}=g,z=9.18;
  solid(x,z-.459,.802,1.635,1.03);
  box(x,z,.036,.437,.46,.75,black);
  box(x,z-.79,.031,.666,.81,.355,graphite);
  pad(x,z-.833,.39,.66,.72,.126,black);
  for(const s of [-1,1]){
    pad(x+s*.33,z-.775,.368,.64,.319,.121,black,s);
    box(x+s*.325,z-.785,.35,.069,.57,.047,nickel,steel);
  }
  for(let j=0;j<4;j++)pad(x,z-.534+j*.063,.442+j*.102,.625,.228,.135,black);
  // Elliptical open ceramic bowl, with drain, neck cushion and mixer.
  spin(x,z,[[.188,.745],[.326,.845],[.359,.995],[.345,1.014],[.31,1.005],
    [.273,.908],[.153,.843],[.066,.822],[0,.82]],0xfafafa,0,detail?24:12,.818);
  cylinder(x,z,.82,.039,.01,nickel,steel,8);
  pad(x,z-.257,.972,.226,.098,.069,black);
  cylinder(x+.18,z+.156,.937,.026,.188,nickel,steel,8);
  box(x+.18,z+.097,1.087,.038,.157,.041,nickel,steel);
  for(let j=0;j<3;j++)bottle(g,x-.32+j*.098,z+.388,.99,j+4,j);
  box(x,z+.413,.945,.81,.19,.044,black);
}

function circularRack(g){
  const {box,spin,solid,detail}=g;
  const z=4.7;
  solid(0,z,.65,.65,4.14);
  spin(0,z,[[.365,.025],[.365,4.19]],0xc3b39f,0,detail?24:14);
  for(let i=0;i<9;i++){
    const y=.32+i*.382;
    spin(0,z,[[.367,y],[.51,y],[.51,y+.026],[.367,y+.026]],black,0,detail?24:14);
    g.target(0,z,.91,.91,.026,y);
    if(i>0&&i<6)for(let j=0;j<12;j++){
      const a=j*.356-2;
      if((j+2*i)%6===1)continue;
      bottle(g,.44*Math.sin(a),z-.44*Math.cos(a),y+.03,i*2+j,i+'.'+j);
    }
  }
  for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI/4;
    box(.49*Math.sin(a),z-.49*Math.cos(a),.04,.023,.023,3.54,black);
  }
  if(detail)for(const x of [-.26,0,.26])fern(g,x,z-.396,2.65);
}

function desk({box}){
  // Black reception desk with a silver all-in-one display facing the staff.
  box(-.161,3.54,.035,1.301,.562,.931,0x1c1a1c,0,true);
  box(-.161,3.54,.966,1.352,.611,.056,0x38363b,steel);
  box(-.161,3.252,.145,1.25,.019,.723,0x28272a);
  box(.109,3.529,1.026,.206,.16,.017,nickel,steel);
  box(.109,3.54,1.036,.088,.034,.189,nickel,steel);
  box(.109,3.556,1.147,.526,.044,.323,0xb9b9b9);
  box(.109,3.581,1.18,.505,.01,.275,0x141923);
  box(-.615,3.39,1.026,.129,.19,.064,black);
}

export function reception(g){
  const {box,pad,solid,part}=g;
  part('round',()=>circularRack(g),'shelf');
  part('desk',()=>desk(g),'shelf');
  for(const s of [-1,1])part('waiting'+s,()=>{
    const x=s*.669;
    solid(x,5.395,.747,.764,1.067);
    box(x,5.395,.131,.625,.644,.246,black);
    pad(x,5.395,.37,.681,.681,.14,graphite);
    pad(x-s*.312,5.395,.419,.672,.648,.146,black,s,quilt);
    for(const a of [-1,1])pad(x,5.395+a*.34,.334,.661,.123,.374,black);
  });
}
