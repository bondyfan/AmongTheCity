import { armourParts, sides, paint, shade, deep, lip, iron, steel, seam, nickel,
  cloth, lens, gleam, rail, rim, loft, vertical, forward, lateral, lathe, serial, disc } from './tank-metal.js';
import { flag } from './police-stencil.js';

function cheek(a,s){
  // Separate wedge either side of the trunnion. The central crease projects
  // forwards. A narrow reveal runs between the upper and lower castings.
  const row=(y,w,f,b)=>[[.335*s,y,f],[.667*s,y,f+.157],[w*s,y,b],
    [w*s,y,.302],[.86*s,y,.418],[.325*s,y,-.624]];
  loft(a,[[deep,row(.038,1.128,-1.318,-.535)],[shade,row(.265,1.338,-1.628,-.716)],
    [paint,row(.304,1.345,-1.641,-.725)],[iron,row(.318,1.331,-1.602,-.692)],
    [deep,row(.333,1.341,-1.626,-.708)],[paint,row(.602,1.101,-1.121,-.409)],
    [lip,row(.637,1.033,-1.042,-.372)]],s);
  a.close(()=>{
    for(const t of [.22,.77]){
      const x=.672+.634*t,z=-1.447+.738*t;
      rail(a,deep,[s*x,.33,z],[s*(x-.151*t),.596,z+.447-.141*t],.009,5);
    }
    const p=[s*.637,.674,-.87], q=[s*.956,.674,-.508];
    rail(a,steel,p,q,.012);
    for(const k of [p,q])rail(a,deep,k,[k[0],k[1]-.061,k[2]],.016);
  });
}

function smokeRack(a,s){
  // Offset, splayed banks with recessed rubber caps.
  a.box(deep,.16,.172,.684,s*1.142,.374,-.073);
  for(let j=0;j<4;j++){
    const t=.495+j*.119, c=Math.cos(t), b=Math.sin(t);
    const at=(d,u,v)=>[s*(1.175+d*b+s*u*c+v*b),.34+d-v,-.362+j*.163-d*c+s*u*b-v*c];
    lathe(a,at,[[iron,0,.061],[shade,.166,.061],[iron,.178,.067],
      [iron,.207,.067],[steel,.21,.057],[seam,.201,.049]],9);
  }
}

function bustle(a){
  loft(a,[[deep,rim(.087,1.06,.512,1.977,.147,.097)],
    [paint,rim(.513,1.087,.51,1.942,.152,.113)],[lip,rim(.557,1.039,.55,1.913,.12,.105)]]);
  for(const s of sides){
    a.box(deep,.202,.465,1.359,s*1.126,.336,.985);
    a.box(paint,.176,.421,1.298,s*1.162,.347,.981);
    a.box(lip,.241,.043,1.335,s*1.135,.569,.979);
    a.box(shade,.032,.399,.41,s*1.24,.351,1.401);
    const panel=lateral(s,1.253,.356,.828);
    serial(a,(x,y)=>panel(0,x,y),.027,.032);
    flag(a,.173,(x,y)=>panel(0,x+.338*s,y+.033));
    // Folded canvas and retaining straps in the rear basket.
    a.box(iron,.959,.045,.428,s*.511,.162,2.095);
    const x=s*.511;
    loft(a,[[deep,rim(.176,.423,1.946,2.246,.045,.045,x)],
      [cloth,rim(.417,.416,1.954,2.238,.057,.057,x)],
      [cloth,rim(.494,.363,1.977,2.189,.079,.077,x)]]);
    for(const j of sides) {
      a.box(deep,.052,.025,.253,x+j*.255,.499,2.088,.04);
      a.box(deep,.052,.331,.026,x+j*.255,.334,2.23,.113);
    }
    for(const y of [.23,.513]) a.box(iron,.033,.036,.566,s*1.065,y,2.04);
    a.close(()=>{
      for(const z of [.408,1.263,1.547]) a.box(iron,.034,.079,.041,s*1.255,.53,z);
      for(const y of [.206,.469]) a.box(steel,.029,.03,.225,s*1.266,y,1.408);
      for(let j=0;j<4;j++) a.box(iron,.027,.369,.021,s*(.122+j*.311),.342,2.31);
      for(const z of [1.328,1.641]) a.box(deep,.313,.03,.072,s*.73,.603,z);
    });
    a.tube(iron,.046,.16,s*.839,.661,1.517);
    a.tube(steel,.03,.068,s*.839,.749,1.517);
    rail(a,iron,[s*.839,.775,1.517],[s*.885,1.836,1.672],.008,5);
  }
  for(const y of [.176,.34,.516])a.box(iron,2.155,.032,.029,0,y,2.311);
}

function sight(a,x,h,z,w) {
  loft(a,[[deep,rim(.622,w,z-.177,z+.176,.032,.032,x)],
    [paint,rim(h,w*.91,z-.165,z+.156,.028,.028,x)]]);
  a.box(shade,w*2,.03,.382,x,h+.012,z-.012);
  a.box(seam,w*1.66,.111,.038,x,h-.077,z-.172);
  a.box(lens,w*1.42,.075,.025,x,h-.071,z-.19);
  a.box(gleam,w*1.39,.012,.014,x,h-.044,z-.2);
  a.close(()=>{
    for(const s of sides){
      a.box(iron,.024,.139,.054,x+w*s*.88,h-.085,z-.167);
      for(const y of [h-.042,h-.122])
        disc(a,nickel,forward(x+w*s*.877,y,z-.195),0,.008,6);
    }
    if(w>.15){
      a.box(iron,.016,.083,.012,x+.036,h-.071,z-.205);
      a.box(steel,.122,.021,.191,x-.051,h-.018,z+.155);
      rail(a,deep,[x+.1,h-.025,z+.158],[x+.218,.65,z+.301],.014);
    }
  });
}

function roof(a){
  const at=vertical(-.473,.627,.462);
  lathe(a,at,[[deep,0,.423],[paint,.072,.417],[deep,.078,.397],
    [iron,.169,.397],[lip,.183,.408],[shade,.222,.364],[paint,.245,.324]],24);
  lathe(a,vertical(.471,.621,.677),[[deep,.014,.327],[shade,.084,.331],
    [lip,.104,.317],[paint,.115,.298]],20);
  for(let j=0;j<10;j++){
    const t=j*Math.PI/5;
    const block=(c,r,w,h)=>a.box(c,w,h,.031,-.473+r*Math.sin(t),.754,.462+r*Math.cos(t),0,t);
    block(seam,.398,.191,.074);
    block(lens,.404,.139,.046);
  }
  sight(a,.461,.873,-.489,.206);
  sight(a,-.516,.817,-.242,.119);
  for(const s of sides){
    const x=s*.478, y=s<0 ? .872 : .74, z=s<0 ? .524 : .682;
    a.box(iron,.204,.023,.025,x,y+.05,z);
    for(const j of sides)a.box(iron,.024,.056,.024,x+j*.09,y+.027,z);
  }
  a.close(()=>{
    // Retaining bolts around the commander's hatch.
    for(let i=0;i<12;i++){
      const t=i*Math.PI/6;
      disc(a,iron,vertical(-.473+.294*Math.cos(t),.874,.462+.294*Math.sin(t)),0,.012,6);
    }
    // Protected roof apertures and tie-downs.
    a.box(deep,.339,.036,.491,0,.664,-.312);
    for(let i=0;i<8;i++) a.box(shade,.302,.018,.032,0,.687,-.511+i*.057);
    for(const s of sides) {
      a.box(iron,.378,.073,.105,s*.47,s<0 ? .804 : .735,s<0 ? .838 : .977);
      for(const z of [.118,1.108]) {
        a.box(deep,.024,.072,.201,s*.911,.653,z);
        a.box(steel,.057,.018,.245,s*.911,.695,z);
      }
    }
  });
}

export function turret(){
  const a=armourParts('turret');
  loft(a,[[iron,rim(.012,.964,-1.192,1.639,.396,.27)],
    [deep,rim(.143,1.117,-1.226,1.718,.456,.275)],
    [paint,rim(.576,1.023,-.982,1.636,.374,.207)],
    [lip,rim(.618,.969,-.926,1.578,.353,.206)],
    [paint,rim(.648,.911,-.89,1.538,.318,.183)]]);
  for(const s of sides){
    cheek(a,s);
    smokeRack(a,s);
  }
  bustle(a);
  roof(a);
  return a.geometry();
}

// Kept in sync with the simulated muzzle by police-gear. The hollow
// opening ends exactly at BARREL even at the limits of recoil and pitch.
export const BARREL=3.91;
export function gun(){
  const a=armourParts('gun');
  loft(a,[[iron,rim(-.219,.281,-.416,.339,.068)],
    [shade,rim(-.129,.319,-.537,.367,.112)],
    [paint,rim(.152,.307,-.497,.39,.093)],
    [lip,rim(.226,.258,-.362,.349,.067)]]);
  const bore=forward(0,0,0);
  lathe(a,bore,[[deep,.409,.215],[iron,.501,.208],[cloth,.529,.195],
    [shade,.563,.192],[cloth,.602,.181],[deep,.642,.182],
    [cloth,.694,.161],[iron,.715,.15],[iron,.779,.146],
    [paint,.787,.131],[shade,1.014,.113],
    // The eccentric fume extractor sits high and close to the mantlet.
    // At full recoil the thinner tube clears the sliding hatch handle.
    [iron,1.038,.121],[paint,1.104,.154,-.035],[paint,1.436,.148,-.045],
    [lip,1.517,.102,-.012],[paint,1.58,.075],[paint,2.519,.075],
    [paint,2.564,.085],[paint,3.319,.085],
    [iron,3.342,.082],[shade,3.718,.081],[iron,3.747,.1],
    [steel,BARREL-.015,.1],[nickel,BARREL,.092],
    [iron,BARREL,.067],[seam,BARREL-.084,.063],[0x070806,BARREL-.403,.062]],20);
  a.close(()=>{
    for(const [t,r] of [[.85,.136],[.997,.123],[1.527,.098],[2.207,.083],[2.984,.092],[3.3,.093]]){
      lathe(a,bore,[[iron,t-.016,r-.006],[lip,t-.01,r],[shade,t+.014,r],[iron,t+.02,r-.006]],16,false);
    }
    rail(a,iron,[-.052,.058,-2.202],[-.052,.067,-3.288],.007);
    a.box(shade,.077,.048,.161,.008,.102,-3.747);
    a.box(lens,.051,.026,.008,.008,.105,-3.829);
  });
  return a.geometry();
}
