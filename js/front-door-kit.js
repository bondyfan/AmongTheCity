import { INTERIOR as I } from './config.js';
import { roomUse } from './room-detail/scope.js';

// The city mesh, economy street and destructible wall share the same bay.
// Branded and scripted portals keep their own fitted entrance and controls.
export function ordinaryDoor(p,f) {
  if (!p.entrance || p.block || p.arcade || p.epee || p.alza || p.storeFittings ||
      p.brand || f.sealed || f._counter || f._sf!=null || f._alza) return false;
  const d=p.entrance;
  if (f._butchers?.some(({e})=>e.i===d.i && Math.hypot(e.x-d.x,e.z-d.z)<(d.w+e.w)/2+.15)) return false;
  return !!roomUse(p,0,f) || p.use==='church';
}

export function openingHeight(p) {
  const available=p.sH-I.groundLift-(p.storeys>1 ? I.slabT : 0);
  return Math.min(I.entryH+(p.entryRise??0),available-.025);
}

// Local +Z points into the street. The lower stone course extends below
// the pavement so a sloping verge never reveals the underside of the step.
export function doorKit(p,street=false) {
  const e=p.entrance, yaw=Math.atan2(e.nx,e.nz), floor=p.y0+I.groundLift;
  const h=openingHeight(p), half=e.w/2;
  const church=p.use==='church', traditional=church || p.typ==='tenement';
  const house=p.use==='house', wood=traditional || house;
  const seed=(p.rows?.seed??p.id)>>>0;
  const base=p.rows?.joinery?.oak ?? (wood ? [0x976444,0x916540,0x885735,0x52695d] :
    [0x345751,0x42545b,0x4c5d6e,0x445556])[seed%4];
  const trim=p.rows?.joinery?.sill ?? (traditional ? 0xdbcdb0 : 0xcac6b9);
  const metal=wood?0xd4a75d:0xc2cbca, shadow=wood?0x372318:0x202c30;
  const depth=street ? .068 : -.133, hinge=half-Math.min(.092,e.w*.05);
  const nominal=traditional ? 2.19 : 2.1;
  const top=p.entryRise || h-nominal<=.164 ? h-.076 : nominal;
  const parts=[], wings=[];
  const point=(x,z)=>({x:e.x+x*e.nz+z*e.nx,z:e.z-x*e.nx+z*e.nz});
  function put(x,y,z,w,height,d,col) {
    const b={...point(x,z),y:floor+y,hx:w/2,hy:height/2,hz:d/2,yaw,
      k:1,col,kind:'ext',pin:true,style:'paint'};
    parts.push(b);
    return b;
  }
  const sill=put(0,-.116,-.036,e.w+.042,.264,1.19,0xa69b88);
  const path=church && p.approach?.[0];
  let landing;
  if (path) {
    const {start,end,top}=path, n=Math.ceil((end-start)/.66), step=(end-start)/n;
    landing=put(0,top-I.groundLift-.101,(start+end)/2,1.67,.185,end-start,0x897e70);
    landing.top=p.y0+top;
    landing.end=end;
    for(let i=0;i<n;i++) put(0,top-I.groundLift-.014,start+(i+.5)*step,1.67,.028,
      step-.012,i%2 ? 0xb9ae99 : 0xb4a893);
  }
  put(0,.01,.055,e.w,.036,.128,metal);
  put(0,-.03,.563,e.w+.05,.08,.04,0xcac2ae);
  put(0,-.32,.37,e.w+.02,.38,.38,0x857969);
  // A low storey has no structural header in the shell. Return the
  // plaster down to the casing without adding a network damage index.
  const gap=p.sH-I.groundLift-h;
  if (gap>0 && p.sH<I.groundLift+I.entryH+.25)
    put(0,h+gap/2,-.25,e.w,gap,.5,p.wallHex??trim);
  put(0,h-.039,-.188,e.w+.02,.083,.46,base);
  put(0,h-.012,.048,e.w+.118,.098,.116,trim);
  if (street && p.typ==='tenement' && gap>.31 && e.len>e.w+.75) {
    put(0,h+.089,.075,e.w+.432,.177,.16,trim);
    put(0,h+.204,.117,e.w+.63,.068,.258,trim);
    for(const s of [-1,1]) {
      put(s*(half+.092),h/2,.083,.195,h,.2,trim);
      put(s*(half+.092),.077,.091,.249,.487,.231,0x948979);
    }
  }
  if (church && gap>.44 && e.len>e.w+1) {
    // Moulded limestone portal, with a projecting cap and central keystone.
    const ash=0xc9baa1, light=0xf5ebce;
    put(0,h+.109,.076,e.w+.61,.195,.19,ash);
    put(0,h+.218,.104,e.w+.78,.068,.258,trim);
    put(0,h+.282,.121,e.w+.85,.063,.323,light);
    put(0,h+.067,.179,.269,.256,.11,light);
    for(const s of [-1,1]) {
      const x=s*(half+.13);
      put(x,h/2,.048,.247,h,.154,trim);
      put(x,.072,.077,.323,.552,.22,ash);
      put(x,.356,.097,.36,.078,.248,light);
      put(x,h-.069,.085,.317,.147,.228,light);
      if(!street) put(x,h/2+.116,.136,.112,h-.669,.042,light);
    }
  }
  if (h-top>.164) {
    const band=h-top-.135;
    put(0,top+.033,depth,e.w-.1,.066,.132,base);
    put(0,top+.063+band/2,depth,e.w-.14,band,.048,0x74909a);
    for(const k of (traditional?[-.48,0,.48]:[0]))
      put(k*half,top+.063+band/2,depth,.036,band,.085,base);
  }
  for(const s of [-1,1]) {
    put(s*(half-.021),h/2,-.201,.076,h,.5,trim);
    put(s*(half-.063),h/2,depth,.078,h,.155,base);
    if(!street) put(s*(half-.043),h/2,.056,.104,h,.046,trim);
    const span=hinge+.0001;
    const solid={bot:floor+.023,top:floor+top,y:floor+(top+.023)/2,
      hx:span/2,hy:(top-.023)/2,hz:.042,kind:'prop'};
    const bits=[];
    function leaf(u,y,z,w,height,d,c) {
      const b=put(0,y,0,w,height,d,c);
      b.movingDoor=true;
      // The deep reveal and canopy shade these inset surfaces on both sides.
      if (!street) b.k=wood ? 1.65 : 1.38;
      bits.push({u:s*u,z,b});
      return b;
    }
    const width=span-.15, kick=wood ? .75 : .34;
    leaf(0,(top+.026)/2,0,span,top-.026,.074,base);
    // Rebated panels and frosted upper lights hide unfinished rooms.
    const inset=wood ? [0xb88255,0xad815a,0xb47c50,0x789180][seed%4] : 0x72909a;
    const upper=top-kick-.22, mid=kick+.09+upper/2;
    for(const face of (street?[1]:[-1,1])) {
      leaf(0,mid,face*.039,width,upper,.012,shadow);
      leaf(0,mid,face*.048,width-.053,upper-.055,.014,traditional?inset:0x8db0ba);
      leaf(0,kick/2+.033,face*.041,width,kick-.15,.016,shadow);
      leaf(0,kick/2+.033,face*.051,width-.058,kick-.213,.017,inset);
      if(!street) {
        if(traditional) {
          leaf(0,mid,face*.056,.035,upper-.05,.023,base);
          for (const edge of [-1,1]) {
            leaf(edge*(width/2-.034),mid,face*.057,.019,upper-.052,.021,base);
            if (church) leaf(edge*width*.226,mid,face*.059,.019,upper-.05,.021,base);
          }
          leaf(0,mid,face*.056,width-.03,.042,.024,base);
        } else {
          leaf(0,mid+.16*upper,face*.06,width,.045,.032,base);
          leaf(0,mid+.314*upper,face*.056,width-.055,.27*upper,.008,0x8faab4);
        }
        leaf(0,.084,face*.045,span-.022,.061,.022,0x95816a);
      }
      const lock=-span/2+.075;
      leaf(lock,1.035,face*.061,.061,.247,.043,metal);
      if(!street) for (const y of [.271,top-.264])
        leaf(span/2-.032,y,face*.042,.038,.151,.041,metal);
      leaf(lock,1.085,face*.108,.04,.043,.081,metal);
      solid[face>0?'grip':'reverseGrip']=leaf(lock+.056,1.085,face*.15,.151,.033,.036,metal);
      if(!street) leaf(lock,.983,face*.085,.011,.029,.008,shadow);
    }
    wings.push({s,bits,solid});
  }
  function pose(angle) {
    const sin=Math.sin(angle), cos=Math.cos(angle);
    for(const {s,bits,solid} of wings) {
      const x=s*(hinge-solid.hx*cos), z=depth-solid.hx*sin;
      Object.assign(solid,point(x,z),{yaw:yaw-s*angle});
      for(const {u,z:v,b} of bits) {
        const pos=point(x+cos*u-s*sin*v,z+s*sin*u+cos*v);
        b.x=pos.x;b.z=pos.z;b.yaw=solid.yaw;
      }
    }
  }
  pose(0);
  return {parts,wings,pose,leaves:wings.map(w=>w.solid),sill,landing,depth,top,floor};
}
