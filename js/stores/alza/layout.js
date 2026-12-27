// Local x points right facing the desk, -z into the shop. The racks start
// beyond the cross aisle so every bay is accessible from the same opening.
export function pickupLayout({width,depth,height,door,sideDoor}) {
  const payZ=-1.85, payD=2.54, deskD=.78, deskOffset=1.62;
  // In shallow units leave 10 cm between the cabinet and the counter.
  // Move the divider with the counter to preserve the staff passage.
  const limit=payZ-payD/2-.10-deskD/2-deskOffset;
  const edge=width/2, split=sideDoor?-8.35:Math.min(limit,-depth*.59), rear=-depth;
  const gate=edge-1.09, end=gate-.85, start=-edge+.23;
  const cx=(start+end)/2, span=end-start, deskZ=split+deskOffset;
  const deskW=Math.min(5.3,span-.1), desks=deskW>=4.8 ? 3 : 2;
  const items=[];
  function put(type,x,z,w,d,h,extra) {
    items.push({type,x,z,w,d,h,...extra});
  }
  if(sideDoor) {
    // The corner glazing itself closes the first two bays.
    put('wall',edge-.06,rear/2,.12,depth,height);
    put('wall',-edge+.06,(rear-6.02)/2,.12,depth-6.02,height);
    put('front',(edge-2.95)/2,-.06,edge+2.95,.12,height);
  } else {
    for(const side of [-1,1]) {
      put('wall',side*(edge-.06),rear/2,.12,depth,height);
      put('front',side*(width+door)/4,-.37,(width-door)/2,.12,height);
    }
  }
  put('wall',0,rear+.06,width,.12,height);
  put('divider',(-edge+end)/2,split,end+edge,.14,height);
  put('divider',(edge+gate+.85)/2,split,edge-gate-.85,.14,height);
  put('accessories',cx,split+.22,span,.30,2.1);
  put('desk',cx,deskZ,deskW,deskD,1.02,{desks});
  if(sideDoor) {
    put('pay',edge-.4,payZ,.56,payD,2.46,{reverse:true});
    put('sides',edge-.29,-5.27,.34,3.54,2.16);
    put('phones',-1.92,-.94,3.18,.87,.92);
    put('island',1.09,-1.48,1.06,2.13,1.23);
  } else {
    put('pay',-edge+.4,payZ,.56,payD,2.46);
    const sideRun=Math.min(4,-deskZ-.6);
    put('sides',edge-.29,-.65-sideRun/2,.34,sideRun,2.16);
    if (width>=7.4 && deskZ< -3.72) put('demo',edge-2.11,-2.49,.86,1.56,.94);
    if (width>=9 && deskZ< -4.9) put('bench',-edge+.42,-4.26,.60,1.7,.61);
  }
  const columns=sideDoor?5:Math.max(3,Math.floor((width-.8)/2.24)+1);
  const sections=sideDoor?3:1;
  const gap=1.56,back=sideDoor?gap:.19;
  const length=(depth+split-back-1.35-(sections-1)*gap)/sections;
  for(let j=0;j<sections;j++) for(let i=0;i<columns;i++) {
    const x=(width-1.04)*(i/(columns-1)-.5);
    put('rack',x,split-1.35-length/2-j*(length+gap),.72,length,2.28,{row:i,section:j});
  }
  const clerkX=cx+deskW*(.5/desks-.5)+.28;
  return {items,edge,gate,cx,clerkX,split,deskZ,deskW,desks,width,depth,height,door,sideDoor};
}

// Structural partitions take part in normal collision, ballistics and damage.
// The decorative finish wraps them with 2 cm of clearance on both sides.
export function pickupPieces(out,p,push) {
  const e=p.alza.frame??p.entrance,y=p.floors[0].y,yaw=Math.atan2(e.nx,e.nz);
  const emit=(x,z,w,d,h,bottom,col,kind)=>{
    const piece=push(out,e.x+e.nz*x+e.nx*z,y+bottom+h/2,
      e.z-e.nx*x+e.nz*z,(w-.04)/2,h/2,(d-.04)/2,yaw,col,kind,kind==='prop',1,1);
    piece.pickup=true;
  };
  const l=pickupLayout(p.alza);
  emit(0,-l.depth/2,l.width,l.depth,.044,l.height+.011,0xe3e4e6,'ceil');
  if(!l.sideDoor)emit(0,-.37,l.door,.12,l.height-2.21,2.19,0xebeae6,'wall');
  emit(l.gate,l.split,1.7,.14,l.height-2.21,2.19,0xebeae6,'wall');
  for (const {type,x,z,w,d,h} of l.items) {
    const wall=['wall','front','divider'].includes(type);
    if (type==='rack') {
      for (let i=0;i<5;i++) emit(x,z,w,d,.039,.18+i*.506,0x596371,'prop');
    } else if(type==='phones') emit(x,z,w,d,.065,.87,0xdfdfdf,'prop');
    else if(type==='island') emit(x,z,w,d,.79,.05,0x1b2028,'prop');
    else emit(x,z,w,d,h-.024,0,wall ? 0xebeae6 :
      type==='pay'?0x333539:0xdfdfdf,wall?'wall':'prop');
  }
}
