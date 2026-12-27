// Palackého třída 241. The point at the car park corner is shared by
// the two glazed elevations. Both the chunk worker and live shell use it.
// Reference: https://cdn.alza.cz/Foto/ImgGalery/boxyaprodejny/orig/613_5.jpg
const inset=3.24;
export function isPardubice(f) {
  return f.o?.length===5 && f.o[1][0]===304.3 && f.o[1][1]===-291.3 &&
    f.o[2][0]===293.8 && f.o[2][1]===-286.7 && f.u==='electronics' && /^Alza(?:\.cz)?$/i.test(f.n);
}

export function cornerDoor(ring) {
  const [x,z]=ring[1],[a,b]=ring[2],len=Math.hypot(a-x,b-z);
  const t=inset/len;
  return {i:1,len,t,w:2,x:x+t*(a-x),z:z+t*(b-z),nx:(b-z)/len,nz:(x-a)/len,pardubice:true};
}

// Turn the shop down the long axis. The side entrance opens into the sales
// floor and the divider faces the rest of the 30 m hall. Interior distances
// are estimates within the mapped footprint.
export function cornerSize(p) {
  const e=p.entrance,sideDoor=inset-.2;
  const frame={x:e.x+sideDoor*e.nz-5.08*e.nx,z:e.z-sideDoor*e.nx-5.08*e.nz,
    nx:e.nz,nz:-e.nx};
  const width=9.60,depth=29.82;
  return {width,depth,area:width*depth,door:e.w,height:3.18,sideDoor,frame};
}

// Frontage coordinates are relative to the outside corner, with u going
// right as viewed from the parking bays and v pointing towards the cars.
function frame(e) {
  const c=e.nz,s=e.nx,yaw=Math.atan2(s,c);
  return (u,v,y,w,h,d,col,side=false)=>({
    x:e.x+c*(u+inset)+s*v,z:e.z-s*(u+inset)+c*v,y,
    hx:w/2,hy:h/2,hz:d/2,yaw:yaw+(side?Math.PI/2:0),col,
  });
}

export function cornerFacade(e,y0,emit) {
  const make=frame(e);
  const dark=0x323b46,trim=0x525b65,metal=0xa9adb1;
  function panel(side,u,lo,hi,w,col,d=.16,offset=-.08,glass=false) {
    const b=make(side?offset:u,side?-u:offset,y0+(lo+hi)/2,w,hi-lo,d,col,side);
    emit(b,glass);
  }
  function cladding(side,from,to,offset) {
    const count=Math.ceil((to-from)/3.3),w=(to-from)/count;
    for(let i=0;i<count;i++) {
      const u=from+w*(i+.5);
      panel(side,u,0,3.8,w,metal,.18,offset);
      panel(side,u,0,.37,w,trim,.04,offset+.10);
      panel(side,u,.37,3.77,.018,trim,.01,offset+.092);
      for(const y of [1.31,2.52])panel(side,u,y,y+.013,w,trim,.01,offset+.093);
    }
  }
  cladding(false,-30.45,-6.2,-.08);
  cladding(true,5.86,10.18,-.08);
  cladding(false,-30.45,0,-10.07);
  cladding(true,0,10.18,-30.34);
  function glassWall(side,posts) {
    const start=posts[0],end=posts.at(-1),center=(end+start)/2;
    panel(side,center,3.36,3.8,end-start,metal);
    panel(side,center,3.27,3.39,end-start,dark);
    panel(side,center,2.70,2.81,end-start,dark);
    for(const u of posts)panel(side,u,.18,3.34,.105,dark,.19);
    for(let i=1;i<posts.length;i++) {
      const a=posts[i-1],b=posts[i],u=(a+b)/2,w=b-a-.10;
      panel(side,u,2.81,3.27,w,0x879ea5,.024,-.085,true);
      if(!side && Math.abs(u+inset)<.01) {
        panel(false,u,2.62,2.7,w,dark,.28);
        panel(false,u,2.65,2.69,.32,0x101419,.07,.092);
        panel(false,u,0,.17,w,0x909396,.48,.22);
        panel(false,u,0,.30,w,trim,.48,-.25);
        // The sliding leaves park against the neighbouring panes.
        // Both guide rails lie outside the two metre opening.
        for(const k of [-1,1]) {
          const x=u+k*1.52;
          panel(false,x,.32,2.62,1,0x92a6ac,.024,.044,true);
          panel(false,x+k*.49,.3,2.62,.052,dark,.066,.044);
          panel(false,x,.31,.412,1,dark,.062,.044);
          panel(false,x,2.55,2.62,1,dark,.062,.044);
          for(let j=-3;j<=3;j++) panel(false,x+j*.127,1.37,1.415,.064,0xe7ebeb,.012,.06);
        }
        continue;
      }
      panel(side,u,0,.39,w,dark);
      panel(side,u,.39,2.70,w,0x92a6ac,.026,-.086,true);
    }
  }
  glassWall(false,[-6.2,-inset-1.05,-inset+1.05,-.065]);
  glassWall(true,[.065,2.11,4.0,5.86]);
  for(const [side,u,w] of [[false,-15.22,30.46],[true,5.08,10.22]]) {
    panel(side,u,3.35,4.32,w,metal,.17,.036);
    panel(side,u,4.32,4.412,w,trim,.21,.038);
  }
}

export function cornerBoards({entrance:e,y0},mark) {
  const make=frame(e),boards=[];
  function board(side,u,y,w,h,id) {
    const offset=y>3?.153:.018;
    const b=make(side?offset:u,side?-u:offset,y0+y,w,h,.064,0xf5f6f7,side);
    const ink=0x102c57;
    boards.push({...b,dress:[],mark:mark({shop:{style:'brand',logo:'alza613-'+id,lit:y>3},
      sign:b.col,trim:ink})});
  }
  for(const side of [false,true]) {
    board(side,side?2.45:-7.35,3.835,4.9,.94,'lime');
    board(side,side?7.35:-2.45,3.835,4.9,.94,'name');
  }
  board(false,-8.13,2.69,3.58,1.02,'service');
  board(true,3.99,1.545,3.62,2.21,'delivery');
  return boards;
}
