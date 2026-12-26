import { indoorProfile } from '../../indoor-light/profiles.js';
import * as T from 'three';
import { LIFTS, levels } from './plan.js';

const iron=0x332935, brass=0xb69256, steel=0x887f85;
const face=[5.62,9.32],mid=7.47;
const smooth=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);

// Brushed steel on both landings and in the car. Soft ribbons of reflected
// light travel across the grain as the observer moves and the doors slide.
function brushed() {
  const mat=new T.MeshBasicMaterial({toneMapped:false});
  mat.defines={USE_UV:1};
  mat.customProgramCacheKey=()=> 'duplex-steel';
  indoorProfile(mat,'dx-steel');
  mat.onBeforeCompile=shader=>{
    const decl='varying vec3 steelView;\n';
    shader.vertexShader=decl+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      steelView=(cameraPosition-(modelMatrix*vec4(position,1.)).xyz)*mat3(modelMatrix);`);
    shader.fragmentShader=decl+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eye=normalize(steelView);
      // MSAA can extrapolate UVs far past a thin, nearly edge-on return.
      vec2 uv=clamp(vUv,0.,1.);
      float y=uv.y+.17*eye.y;
      float grain=sin(uv.y*850.)*sin(uv.y*177.43)*(1.-smoothstep(.001,.008,fwidth(vUv.y)));
      float v=.184+.084*sin(8.*y)+.048*sin(21.*y)+.043*grain;
      v+=.187*exp(-13.*abs(y-.587));
      float rim=exp(-19.*min(uv.x,1.-uv.x));
      float side=pow(.5+.5*cos(6.*uv.x-3.*eye.x),2.);
      outgoingLight=vec3(.071,.058,.07)+vec3(.67,.52,.45)*v
        +vec3(.136,.117,.18)*side+vec3(.78,.367,.12)*rim
        +vec3(.84,.52,.27)*exp(-17.*abs(y-.037))
        +vec3(.27,.22,.35)*exp(-23.*abs(y-.71));
      outgoingLight*=.12+.31*smoothstep(.0,.017,min(uv.y,1.-uv.y));
      #include <opaque_fragment>`);
  };
  return mat;
}

function block(root,x,y,z,w,h,d,color) {
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),color.isMaterial?color:new T.MeshBasicMaterial({color}));
  mesh.position.set(x,y,z);
  root.add(mesh);
  return mesh;
}

// Recess each pair into the pocket on its own landing, never through the
// rider. The second landing opens on the opposite face of the car.
export function landing(root,x,up) {
  const pocket=new T.Group(),panel=brushed();
  pocket.position.set(x,0,face[up?0:1]);
  root.add(pocket);
  for(const s of [-1,1]){
    const leaf=new T.Group();
    pocket.add(leaf);
    block(leaf,0,1.056,0,.443,2.112,.06,panel);
    block(leaf,-s*.216,1.056,0,.011,2.112,.067,0xffdba6);
  }
  const open=k=>{
    for(const [index,s] of [-1,1].entries())pocket.children[index].position.x=s*(.223+.464*k);
  };
  open(0);
  return open;
}

function car(root) {
  const body=new T.Group();
  root.add(body);
  const screens=[],gates=[],panel=brushed();
  for(const s of [-1,1]){
    block(body,s*.74,1.16,0,.04,2.32,1.95,panel);
    block(body,s*.711,1.55,0,.027,.92,1.67,0x241c2a);
    for(const d of [-1,1]){
      block(body,s*.687,1.55,d*.808,.018,.92,.012,brass);
      block(body,s*.687,1.55+d*.43,0,.018,.014,1.622,brass);
    }
    block(body,s*.65,1.03,0,.064,.06,1.77,brass);
    block(body,s*.62,2.275,0,.06,.021,1.77,0xffdba6);
    const gate=new T.Group();
    body.add(gate);gates.push(gate);
    block(gate,0,1.16,s*.948,1.51,2.32,.05,panel);
    for(const x of [-.447,0,.447])block(gate,x,1.16,s*.915,.016,2.32,.02,iron);
    block(gate,0,1.77,s*.895,.75,.301,.035,0x18131a);
    const c=document.createElement('canvas');
    c.width=384;c.height=144;
    const map=new T.CanvasTexture(c);
    map.colorSpace=T.SRGBColorSpace;
    const screen=new T.Mesh(new T.PlaneGeometry(.72,.27),new T.MeshBasicMaterial({map}));
    screen.rotation.y=s>0?Math.PI:0;
    screen.position.set(0,1.77,s*.869);
    gate.add(screen);
    screens.push(map);
  }
  block(body,0,-.045,0,1.5,.09,1.93,iron);
  for(const s of [-1,1]){
    block(body,s*.587,.003,0,.013,.005,1.61,brass);
    block(body,0,.003,s*.806,1.188,.005,.012,brass);
    block(body,0,2.266,s*.673,.88,.028,.044,0xffebce);
  }
  block(body,0,2.33,0,1.5,.08,1.93,steel);
  let last;
  return {body,gates,show(floor,up){
    const value=(up?'↑ ':'↓ ')+floor;
    if(last===value)return;
    for(const map of screens) {
      const g=map.image.getContext('2d');
      g.fillStyle='#100c15';g.fillRect(0,0,384,144);
      g.textAlign='center';g.fillStyle='#ffd687';g.font='bold 34px Arial';
      g.fillText('D U P L E X',192,38);
      g.fillStyle='#c0f6ff';g.font='bold 88px Arial';g.fillText(value,192,122);
      map.needsUpdate=true;
    }
    last=value;
  }};
}

export class Ride {
  constructor(site,player,u,v,up) {
    this.site=site;this.player=player;this.up=up;
    this.v=v;this.u=u;this.start=site.p.local(player.pos.x,player.pos.z).u;
    this.index=LIFTS.indexOf(u);
    this.cab=site.cab??=car(site.front);
    this.cab.body.visible=true;
    this.t=0;
    this.step(0,player);
  }
  doors(i,k) {
    this.site.floors[i].root?.userData.leaves?.[this.index](k);
  }
  close() {
    this.doors(0,0);this.doors(2,0);
    this.cab.body.visible=false;
  }
  step(dt,player) {
    const {up,site,u,cab}=this;
    const local=site.p.local(player.pos.x,player.pos.z);
    if(player!==this.player||player.ragdoll||player.held||Math.abs(local.u-u)>2.2||Math.abs(local.v-mid)>5) {
      this.close();return false;
    }
    const t=this.t+=dt;
    const travel=smooth(t,1.28,4.24),height=levels[2]*(up?travel:1-travel);
    const enter=smooth(t,.31,.98),leave=smooth(t,4.57,5.25);
    this.doors(up?0:2,smooth(t,0,.31)-smooth(t,.98,1.28));
    this.doors(up?2:0,smooth(t,4.24,4.57)-smooth(t,5.25,5.57));
    cab.body.position.set(u,height,mid);
    cab.gates[up?0:1].position.x=1.6*(1-smooth(t,.94,1.26));
    cab.gates[up?1:0].position.x=1.6*smooth(t,4.24,4.58);
    this.floor=Math.round(6*height/levels[2]);
    cab.show(this.floor,up);
    const v=this.v+(mid-this.v)*enter+((up?10.76:4.15)-mid)*leave;
    const pt=site.p.at(this.start+(u-this.start)*smooth(t,0,.4),v);
    Object.assign(player.pos,pt);
    player.y=site.base+height;
    player.vy=player.speed=0;
    player.grounded=true;
    player.mesh.position.set(pt.x,player.y,pt.z);
    player._cit?.walk(0,0,0,0);
    if(t<5.57)return true;
    this.close();return false;
  }
}
