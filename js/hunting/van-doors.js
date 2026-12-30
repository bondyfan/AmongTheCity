import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { Soup } from '../carbody.js';
import { carShape } from '../vehicles.js';
import { cutBody } from './trunk-cut.js';

const trim=new MeshStandardMaterial({vertexColors:true,roughness:.72});
const paint=hex=>({c:new Color(hex).toArray(),r:.74,m:0});
const rubber=paint(0x22252b), liner=paint(0x858890), steel=paint(0xc8ccd0), wood=paint(0x99724e);
function box(s,mat,x,y,z,w,h,d) {
  s.add(new BoxGeometry(w,h,d).translate(x,y,z),mat);
}

// The panel van ends at a vertical cap. Split that cap through its centre
// retaining the original UVs, lights and paint on both outward-opening doors.
export function vanDoors(car) {
  const { S,K }=carShape(car.kind);
  const W=.748, Y=S.topAt(S.z1,0), F=K.green.sts[2][0]+.03, B=S.z1;
  const spec={tail:B,front:F,width:W,topWidth:W,hingeY:Y,hingeZ:B-.113,
    floor:.55,sill:.575,belt:S.yShoulder(B)};
  const source=car.mesh.userData.carState.body;
  const cut=cutBody(source.geometry,spec);
  const halves=cutBody(cut.lid,spec,true);
  cut.lid.dispose();
  const group=new Group(), leaves=[], moving=[];
  group.name='van-bay';
  const layers=source.layers.mask;
  function part(parent,name,geometry,material=trim) {
    const mesh=new Mesh(geometry,material);
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.renderOrder=source.renderOrder;
    parent.add(mesh);
    return mesh;
  }
  moving.push(part(group,'van-shell',cut.shell,source.material));
  const bay=new Soup(true), mid=(B+F)/2, depth=B-F-.012;
  const wallHeight=Y-.55, wallCenter=.54+wallHeight*.5;
  box(bay,wood,0,.524,mid,2*W+.02,.052,depth);
  box(bay,liner,0,wallCenter,F,2*W,wallHeight,.032);
  box(bay,liner,0,Y-.021,mid,W*2,.036,depth);
  for(let i=-5;i<=5;i++) {
    box(bay,rubber,i*.13,.551,mid,.011,.003,depth-.08);
    box(bay,steel,i*.126,1.26,F+.021,.041,1.18,.022);
  }
  box(bay,rubber,0,.553,B-.036,W*2,.044,.08);
  box(bay,rubber,0,Y-.026,B-.022,W*2,.048,.045);
  for(const s of [-1,1]) {
    box(bay,liner,s*(W+.008),wallCenter,mid,.024,wallHeight,depth);
    for(let i=0;i<5;i++) box(bay,steel,s*(W-.005),1.24,F+.23+.42*i,.016,1.29,.046);
    for(const y of [.78,1.34]) box(bay,rubber,s*(W-.004),y,mid,.014,.078,depth);
    const pivot=new Group();
    pivot.name='van-door-'+(s<0?'left':'right');
    pivot.position.set(s*W,0,B-.06);
    const leaf=new Group();
    leaf.position.copy(pivot.position).negate();
    pivot.add(leaf);
    group.add(pivot);
    leaves.push({s,pivot});
    moving.push(part(leaf,'van-panel',s<0?halves.shell:halves.lid,source.material));
    const lining=new Soup(true), x=s*W*.5;
    box(lining,rubber,x,1.236,B-.103,W-.006,1.33,.038);
    for(const y of [.904,1.55]) {
      box(lining,liner,x,y,B-.126,W-.071,.554,.019);
      for(let j=-2;j<=2;j++)box(lining,steel,x+.118*j,y,B-.138,.038,.438,.015);
      box(lining,steel,s*(W-.049),y,B-.128,.087,.108,.073);
    }
    box(lining,rubber,s*.164,1.21,B-.147,.168,.044,.064);
    box(lining,steel,s*.164,1.21,B-.181,.093,.017,.007);
    part(leaf,'van-lining',lining.build());
  }
  part(group,'van-floor',bay.build());
  source.parent.add(group);
  source.layers.disableAll();
  return {spec,
    move(k) {
      for (const mesh of moving) mesh.material=source.material;
      for (const {s,pivot} of leaves) pivot.rotation.y=s*1.94*k*k*(3-2*k);
    },
    dispose() {
      group.removeFromParent();
      group.traverse(o=>o.geometry?.dispose());
      source.layers.mask=layers;
    },
  };
}
