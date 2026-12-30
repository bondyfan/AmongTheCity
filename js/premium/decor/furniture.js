import { box } from '../../panel-view.js';
import { pieces } from './model.js';

const walnut=0x875238, oak=0xbf8752, brass=0xd4ad63, ink=0x29373b,
  linen=0xffeed3, sea=0x42716e, spice=0xc96b42;
const wood='veneer', cloth='fabric';

// The visible shape faces +Z. Positive plan V points backwards. All pieces
// rotate around the centre of the same rectangle tested by the editor.
export function furniture(space,item,lit,items,preview) {
  const {plan,floor}=space, {type,u,v,r}=item, yaw=r*Math.PI/2;
  const [,w,d,h]=pieces[type], c=Math.cos(yaw), s=Math.sin(yaw);
  const put=(x,y,z,width,height,depth,col,style,tilt)=>{
    const b=box(plan,u+c*x+s*z,floor.y+.02+y,v+s*x-c*z,width,height,depth,col,yaw,style);
    if(tilt) b.pitch=tilt;
    items.push(b);
    return b;
  };
  const legs=(y,width=w,depth=d)=>{
    for(const i of [-1,1]) for(const j of [-1,1])
      put(i*(width/2-.078),y/2,j*(depth/2-.07),.05,y,.05,walnut,wood);
  };
  const book=(x,y,z,col)=>put(x,y,z,.29,.042,.19,col);
  put(0,.002,0,w+.14,.003,d+.11,0x21180e,'contact');
  if(type==='bed' || type==='single') {
    legs(.21);
    put(0,.255,0,w,.23,d,oak,wood);
    put(0,h/2,.055-d/2,w,h,.102,walnut,wood);
    put(0,.424,.04,w-.04,.19,d-.15,linen,cloth);
    put(0,.525,.368,w-.02,.101,d-.75,sea,cloth);
    put(0,.58,-.18,w-.04,.047,.21,linen,cloth);
    const n=type==='bed'?2:1;
    for(let i=0;i<n;i++) put((i-.5*(n-1))*w/n,.62,.345-d/2,w/n-.07,.165,.419,linen,cloth,.12);
  } else if(type==='sofa' || type==='chair') {
    const n=type==='sofa'?3:1;
    legs(.18);
    put(0,.238,0,w,.24,d,sea,cloth);
    put(0,.593,.115-d/2,w,h-.33,.21,sea,cloth,-.08);
    for(const i of [-1,1]) put(i*(w/2-.075),.41,0,.15,.37,d,sea,cloth);
    for(let i=0;i<n;i++) {
      const width=(w-.3)/n,x=(i-(n-1)/2)*width;
      put(x,.392,.089,width-.008,.143,d-.199,0x63918a,cloth);
      put(x,.638,.221-d/2,width-.012,.4,.19,0x4d807b,cloth,-.16);
    }
    put(.5*w-.34,.592,.052,.32,.32,.144,spice,cloth,-.34);
  } else if(type==='table') {
    legs(.4);
    put(0,.404,0,w,.06,d,oak,wood);
    book(-.16,.452,0,ink);
  } else if(type==='wardrobe'||type==='cabinet') {
    const tall=type==='wardrobe';
    put(0,h/2,-.028,w-.012,h,d-.056,walnut,wood);
    put(0,h-.016,0,w,.035,d,oak,wood);
    if(tall) for(const i of [-1,1]) {
      put(i*w/4,h/2,.5*d-.052,w*.5-.013,h-.092,.042,oak,wood);
      put(i*.064,1,.5*d-.018,.019,.26,.034,brass,'round');
    } else for(let j=0;j<3;j++) {
      const y=.18+.24*j;
      put(0,y,.5*d-.05,w-.06,.223,.041,oak,wood);
      put(0,y,.5*d-.018,.15,.018,.021,brass,'bar');
    }
  } else if(type==='kitchen') {
    put(0,.459,-.026,w,.875,.59,sea);
    put(0,.92,0,w,.064,d,linen,'terrazzo');
    for(let i=-1;i<=1;i++) {
      put(i*.5,.485,.28,.486,.77,.033,0x54746c);
      put(i*.5,.782,.314,.18,.015,.029,brass,'bar');
    }
    put(-.39,.964,.04,.47,.02,.38,0x929b99,'brushed');
    put(-.39,1.076,-.206,.032,.232,.032,0xcccccc,'round');
    put(-.39,1.168,-.127,.035,.036,.16,0xcccccc,'spindle');
    put(.394,.964,0,.546,.021,.47,ink);
    for (const i of [-1,1]) put(.394+i*.118,.979,i*.087,.192,.01,.192,0x697074,'round');
  } else if(type==='bookcase') {
    const covers=[spice,ink,linen,brass,sea];
    put(0,h/2,-.148,w,h,.041,walnut,wood);
    for(const i of [-1,1]) put(i*.398,h/2,0,.042,h,d,oak,wood);
    for(let j=0;j<6;j++) {
      put(0,.052+j*.357,0,w,.042,d,oak,wood);
      if(j===5) break;
      for(let i=0;i<5+(j%3);i++) {
        const height=.188+((i*3+j)%5)*.021;
        put((j%2?-1:1)*(.33-i*.064),.075+j*.357+height/2,.015,.06,height,.19,covers[(i+2*j)%5]);
      }
    }
  } else if(type==='lamp') {
    put(0,.039,0,.33,.06,.33,ink,'round');
    put(0,.78,0,.031,1.51,.031,brass,'round');
    put(0,1.497,0,.4,.31,.4,lit?0xffe6af:0x9b9589,'round');
    if(lit) {
      put(0,1.338,0,.393,.013,.393,0xffde95,'diffuser');
      put(0,.006,0,1.8,.002,1.8,0xffcd86,'bounce');
    }
  } else if(type==='plant') {
    put(0,.157,0,.34,.31,.34,spice,'round');
    put(0,.312,0,.295,.015,.295,0x3e2418,'round');
    put(0,.765,0,.028,.934,.028,0x536638,'round');
    for(let i=0;i<13;i++) {
      const t=2.4*i;
      const leaf=put(.112*Math.sin(t),.51+i*.055,.112*Math.cos(t),.14,.335,.043,
        [0x496b36,0x769546,0x284d31][i%3],'leaf',.94);
      leaf.yaw+=t;
    }
  } else if(type==='portrait') {
    put(0,.046,0,.54,.08,.39,walnut,wood);
    put(0,.602,-.044,.076,1.16,.076,brass,'round');
    put(0,1.26,0,.84,.59,.058,ink,wood);
    put(0,1.26,.033,.79,.54,.015,linen);
    if(!item.photo) put(0,1.26,.047,.72,.47,.009,0xffffff,'lake');
  }
  if(preview) {
    for(const i of [-1,1]) {
      put(i*w/2,.036,0,.033,.023,d,preview,'white');
      put(0,.036,i*d/2,w,.023,.033,preview,'white');
    }
    put(0,.045,d/2,.27,.028,.064,preview,'white');
  }
  // Keep the low table above the stair step threshold for walk collision.
  const height=Math.max(.6,h);
  return box(plan,u,floor.y+.02+height/2,v,w,height,d,ink,yaw);
}
