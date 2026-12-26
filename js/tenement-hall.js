import { hallBatch } from './hall-surface.js';

const bronze=0xb58342, brass=0xdfb675, black=0x252928, enamel=0x3e5550, oak=0x6d4029;
const ivory=0xefe3ca, sand=0xc6b79e, stone=0x998e7c, sage=0x7d998a, inlay=0x344c47;

// Ordinary thresholds use the actual opening and reveal of the streamed
// house. Nothing from the large vaulted passage below is assumed to fit.
export function entryJoinery(plan, finish, clearHeight, items, leaves) {
  const e = plan.entrance;
  if (!e || e.w < 1.6 || e.len < e.w + .35 || clearHeight < 2.12) return;
  const yaw = Math.atan2(e.nx, e.nz), floor = plan.floors[0].y;
  const at = (u, d) => ({x:e.x + u * e.nz - d * e.nx, z:e.z - u * e.nx - d * e.nz});
  const put = (u, y, d, w, h, depth, col, style) => {
    items.push({...at(u, d), y:floor+y, hx:w/2, hy:h/2, hz:depth/2, col, style, yaw});
  };
  const {historic, house, modern, wood, ink} = finish;
  const h = Math.min(2.4+(plan.entryRise ?? 0), clearHeight - .025);
  const top = plan.entryRise ? h-.088 : Math.min(h-.088, house ? 2.08 : 2.15), half = e.w/2;
  const colour = plan.rows?.joinery?.oak ?? (modern ? ink : wood), frame = modern ? 'entryMetal' : 'veneer';
  const hardware = historic ? brass : 0xbfc6bf;
  put(0,.009,.245,e.w,.022,.49,0xafa596,'entryStone');
  put(0,.022,.052,e.w,.012,.044,hardware,'brushed');
  put(0,h-.038,.234,e.w,.076,.409,colour,frame);
  if (h - top > .17) {
    put(0,top+.035,.162,e.w-.09,.07,.15,colour,frame);
    put(0,(h+top)/2,.155,e.w-.12,h-top-.14,.018,0xc0d3ce,'entryGlass');
    const n = historic ? 4 : 2;
    for (let i=1;i<n;i++) put(e.w*i/n-half,(h+top)/2,.145,.034,h-top-.12,.06,colour,frame);
  }
  for (const side of [-1,1]) {
    const x = side * (half-.028);
    put(x,h/2,.247,.067,h,.48,colour,frame);
    put(x-side*.038,top/2,.09,.019,top,.046,hardware,'brushed');
    // Both leaves are parked open, just inside the reveal. Check the
    // recess at a skewed corner before projecting into the room.
    const mid = side*(half-.105), length = half-.078, back = .11+length;
    const tip = at(mid,back);
    if (!plan._foot(tip.x,tip.z,.075)) continue;
    const d = .11 + length/2, kick = house ? .80 : historic ? .65 : .26;
    const leaf = (y, z, height, depth, tint=colour, style=frame, width=.071) =>
      put(mid,y,z,width,height,depth,tint,style);
    for (const z of [.154,back-.044]) leaf(top/2,z,top-.036,.088);
    leaf(.064,d,.093,length-.16);
    leaf(top-.064,d,.093,length-.16);
    leaf(kick,d,.082,length-.16);
    leaf((kick+.07)/2,d,kick-.15,length-.16,colour,frame,.042);
    leaf((top+kick-.07)/2,d,top-kick-.15,length-.16,0xb6c9c4,'entryGlass',.014);
    if (historic) {
      for (const z of [d-length*.145,d+length*.145]) leaf((top+kick-.07)/2,z,top-kick-.15,.025);
      leaf((kick+.07)/2,d,kick-.25,length-.27,0x97633e,'veneer',.058);
    }
    const grip = mid-side*.094;
    for (const y of [.96,1.27]) put(mid-side*.065,y,back-.107,.095,.026,.037,hardware,'brushed');
    put(grip,1.115,back-.107,.03,.35,.03,hardware,'entryPull');
    leaves.push({...at(mid,d),y:floor+top/2,hx:.041,hy:top/2,hz:length/2,
      yaw,bot:floor,top:floor+top,kind:'prop'});
  }
}

// Everything is measured from the finished threshold. Depth increases inwards.
function entry({box,orb,rod}) {
  for(const s of [-1,1]){
    box(s*.946,1.22,.04,.119,2.44,.24,oak,2);
    box(s*.974,1.22,-.095,.116,2.44,.058,0x563222,2);
    box(s*.92,1.19,-.135,.018,2.37,.024,0xb08351,2);
    box(s*.867,1.035,.492,.079,2.07,.865,oak,2);
    for(const z of [.117,.872]){
      box(s*.856,1.033,z,.114,2.056,.121,0x673821,2);
      box(s*.797,1.033,z,.019,2.056,.018,0xa36c42,2);
    }
    for(const h of [.11,.68,1.922])box(s*.856,h,.487,.117,.127,.755,0x6b402a,2);
    for(const h of [.214,.566,1.824])box(s*.804,h,.493,.045,.036,.65,0xaf7750,2);
    box(s*.818,.394,.49,.038,.34,.525,0x895335,2);
    box(s*.79,.104,.49,.018,.137,.66,bronze,3);
    box(s*.785,1.193,.85,.042,.394,.083,bronze,3);
    rod(s*.731,1.021,.85,s*.731,1.352,.85,.019,brass,3);
    for (const y of [1.035,1.34])rod(s*.73,y,.85,s*.81,y,.85,.017,brass,3);
    for(let i=0;i<3;i++)box(s*.809,.93+i*.289,.485,.021,.018,.654,0x55391c,2);
    for(const z of [.266,.486,.714])box(s*.809,1.29,z,.021,1.053,.019,0x593d28,2);
  }
  box(0,2.15,.011,1.8,.108,.219,oak,2);
  box(0,2.368,.04,1.81,.16,.17,0x543422,2);
  for(let i=-3;i<=3;i++)box(.223*i,2.237,.032,.024,.185,.054,bronze,3);
  box(1.122,1.29,-.246,.187,.435,.047,black,3);
  box(1.122,1.29,-.277,.168,.406,.02,0xa49679,3);
  for(let i=0;i<8;i++){
    box(1.104,1.365-i*.034,-.289,.092,.019,.01,ivory);
    orb(1.178,1.365-i*.034,-.299,.012,.012,.009,black);
  }
  for(let i=0;i<6;i++)box(1.122,1.455-i*.009,-.294,.112,.004,.006,black);
  for(const [z,y,d] of [[-.67,-.151,.41],[-.209,.011,.48]]){
    box(0,y,z,2.08,.03,d,0xcbbeaa);
    box(0,y-.027,z-d/2,2.065,.044,.032,0x7b7264);
    for(const x of [-.54,.54])box(x,y+.016,z,.005,.002,d,0x6a6154);
  }
  box(0,.026,.495,1.49,.018,.75,black);
  box(0,.037,.495,1.425,.011,.684,0x936a42,6);
  box(0,.03,.036,1.78,.033,.072,brass,3);
}

function post({box,orb}) {
  box(-1.164,1.347,1.976,.105,1.169,1.726,0x303935);
  box(-1.102,1.351,1.976,.067,1.118,1.668,0x9d8e6e,3);
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    const z=1.367+.406*col,y=1.737-row*.26;
    box(-1.062,y,z,.027,.251,.396,0x243330);
    box(-1.04,y,z,.029,.241,.386,[0x335551,0x42625b,0x3f5b52][(row*5+col*11)%3]);
    box(-1.017,y+.051,z,.023,.043,.298,bronze,3);
    box(-1.001,y+.048,z,.01,.021,.269,0x201c15);
    box(-1.011,y+.077,z,.033,.014,.311,brass,3);
    box(-1.013,y-.045,z-.029,.022,.063,.174,brass,3);
    box(-.998,y-.045,z-.029,.011,.044,.153,0xf6ebd0);
    box(-.992,y-.045,z-.024,.003,.008,.072+((row+col)%3)*.018,0x453924);
    orb(-1.013,y-.047,z+.129,.021,.022,.022,brass,3);
    box(-.991,y-.047,z+.129,.006,.02,.004,black);
  }
  box(-1.11,1.931,1.976,.233,.038,1.769,oak,2);
  box(-1.112,.766,1.976,.224,.042,1.765,oak,2);
  box(1.178,1.565,2.095,1.002,1.29,.076,oak,2,-Math.PI/2);
  box(1.133,1.565,2.095,.932,1.213,.022,ivory,5,-Math.PI/2);
  for(const s of [-1,1]){
    box(1.106,1.565,2.095+s*.495,.059,1.33,.051,oak,2);
    box(1.106,1.565+s*.638,2.095,.059,.055,1.01,oak,2);
    box(1.073,1.565+s*.638,2.095,.018,.01,.99,bronze,3);
  }
  box(1.192,1.203,1.25,.056,.112,.091,ivory);
  orb(1.155,1.203,1.25,.022,.031,.031,0xe4c89e,3);
}
function arcade({box,rod,orb}) {
  // Painted plaster, terrazzo skirting and a brass line on the dado.
  for(const s of [-1,1]){
    box(s*1.225,1.352,2.324,.034,2.714,4.52,ivory);
    box(s*1.195,.584,2.328,.023,1.168,4.496,sage);
    for(const [h,t,w,c] of [[.084,.166,.064,inlay],[.178,.026,.069,stone],[1.113,.019,.051,0x576458],[1.172,.067,.068,inlay],[1.221,.023,.072,sand],[2.566,.076,.085,sand],[2.611,.068,.134,ivory],[2.659,.065,.185,sand]]){
      box(s*1.185,h,2.337,w,t,4.47,c);
    }
    for(const z of [1.01,4.4]){
      box(s*1.139,1.719,z,.151,1.763,.208,ivory);
      box(s*1.122,.585,z,.167,1.17,.213,0x6a8978);
      for(const [y,h,w,c] of [[.106,.213,.282,inlay],[1.174,.103,.26,0x435f53],[1.246,.037,.25,sand],[2.198,.123,.27,sand],[2.28,.074,.321,ivory]]){
        box(s*1.101,y,z,w-.058,h,w,c);
      }
    }
  }
  box(0,2.687,4.195,2.458,.082,8.35,0xf6e9ce);
  box(0,.003,2.31,2.442,.023,4.656,0xfffcf8,1);
  box(0,.003,5.75,9.82,.023,2.24,0xeae3d5,1);
  box(0,.003,7.595,5.18,.023,1.453,0xf6efe4,1);
  // Shallow, concentric segmental arches cast a shadow across the passage.
  for(const d of [1.013,4.411]){
    for(let i=0;i<36;i++){
      const x=-1.05+2.10*i/36,X=x+2.1/36;
      const base=u=>2.30+.273*(1-(u/1.05)**2);
      const h=base((x+X)/2);
      box((x+X)/2,(h+2.68)/2,d,.061,2.68-h,.159,0xe5d6b7);
      for(const s of [-1,1]) {
        rod(x,base(x),d+s*.094,X,base(X),d+s*.094,.027,ivory);
        rod(x,base(x)+.059,d+s*.08,X,base(X)+.059,d+s*.08,.017,0xb6a885);
      }
    }
    box(0,2.567,d,.147,.147,.259,0xf0dec0);
  }
  for(const [x,z] of [[0,1.914],[0,4.94],[.658,7.532],[-3.4,5.81],[3.4,5.81]]){
    orb(x,2.625,z,.146,.036,.146,black);
    rod(x,2.616,z,x,2.525,z,.043,bronze,3);
    orb(x,2.534,z,.096,.037,.096,brass,3);
    orb(x,2.423,z,.122,.121,.122,0xffe6af,4);
    orb(x,2.309,z,.023,.021,.023,brass,3);
  }
}
function staircase({box,rod,orb},plan){
  const run=plan.core.run, e=plan.entrance, f=plan.fr;
  const ev=(e.x-f.cx)*f.vx+(e.z-f.cz)*f.vz, edge=ev-run.v1, back=ev-run.v0;
  const n=plan.core.steps, width=plan.core.runL,g=width/n,h=(plan.floors[1].y-plan.floors[0].y)/n;
  const x=i=>width*.5-g*(i+.5),y=i=>h*(i+1);
  box(0,1.35,back-.126,5.286,2.692,.025,0xe1d3b9);
  for(const s of [-1,1]){
    box(s*2.628,1.328,8.292,.032,2.655,2.916,ivory);
    box(s*2.602,.59,8.292,.028,1.184,2.914,sage);
    box(s*2.587,1.205,8.292,.046,.048,2.914,inlay);
    box(s*2.301,1.265,6.912,.222,2.53,.362,sand);
    box(s*2.294,.591,6.912,.242,1.181,.377,enamel);
    box(s*2.294,.089,6.912,.323,.173,.447,inlay);
    box(s*2.282,2.444,6.912,.365,.161,.44,ivory);
  }
  box(0,2.552,6.91,4.68,.125,.386,ivory);
  box(0,2.467,6.91,4.642,.057,.414,sand);
  for(let i=0;i<n;i++){
    box(x(i),y(i)-.006,edge+.723,g+.007,.044,1.383,0xb4a897);
    box(x(i)+.026,y(i)-.021,edge+.048,g+.018,.078,.093,0x62584a);
    box(x(i)+g*.46,y(i)-.022,edge+.727,.052,.054,1.366,0xd1c4ad);
    if(i<4)continue;
    const a=x(i),b=y(i);
    rod(a,b,edge+.046,a,b+.897,edge+.046,.023,black);
    rod(a,b+.067,edge+.046,a,b+.143,edge+.046,.043,bronze,3);
    orb(a,b+.538,edge+.046,.049,.071,.049,black);
    orb(a,b+.542,edge+.046,.051,.023,.051,bronze,3);
    if(i>4){
      const u=x(i-1),v=y(i-1);
      rod(u,v+.84,edge+.046,a,b+.84,edge+.046,.023,black);
      rod(u,v+.165,edge+.046,a,b+.165,edge+.046,.018,black);
      rod(u,v+.904,edge+.046,a,b+.904,edge+.046,.044,oak,2);
      for(const k of [-1,1]){
        const mid=(u+a)/2,hh=(v+b)/2+.51;
        rod(mid,hh+.234,edge+.046,mid+k*.105,hh+.08,edge+.046,.012,black);
        rod(mid,hh-.223,edge+.046,mid+k*.105,hh+.08,edge+.046,.012,black);
      }
    }
  }
  // The concrete spandrel is clad in timber, including the meter cupboard.
  for(let i=0;i<n;i++){
    const xi=x(i),top=y(i)-.061;
    if(xi< -2.61) continue;
    box(xi,top/2,edge+.017,g+.005,top,.048,0x6a8074,2);
    box(xi,top-.036,edge-.005,g+.004,.08,.048,0x495c52,2);
    box(xi,.066,edge-.012,g+.005,.126,.05,inlay);
    box(xi-g*.45,top/2,edge-.012,.019,top,.021,0x516a60,2);
  }
  for(const s of [-1,1]){
    const xi=-1.372+s*.302;
    box(xi,1.036,edge-.04,.606,1.798,.052,0x2d443a,2);
    box(xi,1.034,edge-.074,.588,1.761,.046,0x7d9284,2);
    for(const y of [.507,1.369]){
      box(xi,y,edge-.107,.456,y<.6?.473:.955,.026,0x495a51,2);
      box(xi,y,edge-.123,.421,y<.6?.437:.921,.018,0x6d8676,2);
    }
    orb(xi-s*.171,.842,edge-.146,.028,.028,.038,brass,3);
  }
  box(-1.37,1.976,edge-.059,1.33,.102,.136,0x33493f,2);
  box(-1.37,.136,edge-.062,1.33,.071,.135,0x33493f,2);
  for(const x of [-2.008,-.738])box(x,1.05,edge-.051,.074,1.916,.103,0x3e5549,2);
  for(let i=0;i<5;i++)box(-1.063,1.589+i*.041,edge-.138,.298,.012,.014,0x37473c);
  rod(x(4),.01,edge+.046,x(4),y(4)+.947,edge+.046,.065,0x41332b);
  orb(x(4),y(4)+1.02,edge+.046,.088,.091,.088,bronze,3);
  rod(x(0),.958,back-.244,x(n-1),y(n-1)+.811,back-.244,.039,oak,2);
}
export function dressArcade(m){
  if(typeof document==='undefined')return null;
  const b=hallBatch(),p=m.plan,e=p.entrance;
  entry(b);arcade(b);post(b);staircase(b,p);
  const a=b.finish(),mesh=a.mesh,base=p.floors[0].y;
  const yaw=Math.atan2(e.nx,e.nz);
  mesh.rotation.y=yaw;mesh.position.set(e.x,base,e.z);
  m.group.add(mesh);
  const solids=[];
  function obstacle(x,d,w,t,h){
    solids.push({x:e.x+e.nz*x-e.nx*d,z:e.z-e.nx*x-e.nz*d,bot:base,top:base+h,
      hx:w/2,hz:t/2,yaw,kind:'prop'});
  }
  for(const s of [-1,1]) obstacle(s*.87,.467,.155,.926,2.08);
  obstacle(-1.102,1.977,.201,1.73,1.94);
  return {dispose:a.dispose,solids,overlaps(x,y,z,r){
    const dx=x-e.x,dz=z-e.z;
    return Math.abs(dx*e.nz-dz*e.nx)<r+4.9 && Math.abs(y-base-1.42)<r+1.5 &&
      Math.abs(dx*e.nx+dz*e.nz+4.6)<r+5.5;
  }};
}
