import * as THREE from 'three';
import { Batch, sides } from './geometry.js';
import { Labels, destinationBoard, printMaterial } from './lettering.js';
import { boarding, shell } from './body.js';
import { interior } from './interior.js';
import { coachLight } from './light.js';

const common={vertexColors:true,side:THREE.DoubleSide};
const enamel=new THREE.MeshPhongMaterial({...common,specular:0x242c35,shininess:39});
const coachPaint=new THREE.MeshStandardMaterial({...common,roughness:.58});
const tintedGlass=new THREE.MeshStandardMaterial({...common,roughness:.24,transparent:true,
  opacity:.46,depthWrite:false});
tintedGlass.userData.trainGlazing=true;
tintedGlass.forceSinglePass=true;
const distantGlass=new THREE.MeshStandardMaterial({...common,roughness:.24});
distantGlass.userData.trainGlazing=true;
const distant=new THREE.MeshLambertMaterial(common);
const glow=new THREE.MeshBasicMaterial(common);
const furnishing=new THREE.MeshLambertMaterial(common);
// Simulate diffuse spill from the continuous ceiling fixtures, without
// adding scene lights on every passing carriage.
function insideLight(shader) {
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    outgoingLight += vec3(.24,.22,.2) * diffuseColor.rgb;
    #include <opaque_fragment>`);
}
furnishing.onBeforeCompile=insideLight;
const head=new THREE.MeshBasicMaterial({color:0xfff0cf,side:THREE.DoubleSide});
const tail=new THREE.MeshBasicMaterial({color:0xff2411,side:THREE.DoubleSide});
const shadow=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false});
const glazing=new THREE.MeshPhongMaterial({...common,transparent:true,opacity:0.36,depthWrite:false,
  specular:0x6a8290,shininess:73});
glazing.forceSinglePass=true;
head.color.multiplyScalar(3.2);
tail.color.multiplyScalar(1.9);
glazing.onBeforeCompile = shader => {
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    float grazing = 1.0 - abs(dot(normal,normalize(vViewPosition)));
    outgoingLight = mix(outgoingLight,vec3(.12,.2,.26),.23 + grazing*.52);
    float horizon = smoothstep(-.05,.42,reflect(-normalize(vViewPosition),normal).y);
    outgoingLight += vec3(.08,.127,.165) * horizon;
    diffuseColor.a = mix(diffuseColor.a,.89,grazing*grazing);
    #include <opaque_fragment>`);
};

// The fabric weave fades at sub-pixel scale. Coordinates stay attached to
// the moving coach, even while the body leans into a bend.
const textile=new THREE.MeshLambertMaterial(common);
textile.onBeforeCompile = shader => {
  insideLight(shader);
  shader.vertexShader='varying vec3 seatPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n seatPos = position;');
  shader.fragmentShader='varying vec3 seatPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 p = vec2(seatPos.z,seatPos.y+seatPos.x*.76)*118.;
    float fade = 1.-smoothstep(.15,1.,length(fwidth(p)));
    float fleck = fract(sin(dot(floor(p),vec2(34.15,81.79)))*7467.42);
    vec3 c = diffuseColor.rgb;
    if (c.b > c.r * 2. && c.b > .1) {
      c *= .99 + fade * (.31*(fleck-.5) + .09*sin(p.y*3.));
      if(c.b > c.g*2.81 && fleck>.973) c=mix(c,vec3(.65,.21,.08),.77*fade);
    }
    diffuseColor.rgb = c;
  `);
};

function geometry(s,far) {
  // Keep the distant logo and paint in one draw even with both lamp sets on.
  const labels = new Labels(), b = far && s.type==='193' ? labels : new Batch(), glass = new Batch();
  const lamps = new Batch(), high = new Batch();
  shell({b,far,labels,glass,lamps,high},s);
  const out = {body:b.finish(),glass:glass.finish()};
  if (far) {
    out.lamps=lamps.finish(); out.high=high.finish();
    // Keep the caster behind both sloping windscreens, even at their tops.
    const inset=s.type==='193'?2.62:s.role==='cab'?3:1.2;
    out.shade=new THREE.BoxGeometry(s.pitch-inset,3.12,s.width-0.18);
    out.shade.translate(s.mid,1.49,0);
  } else {
    if (s.passenger) {
      const room=new Batch(), glow=new Batch(), seats=new Batch();
      interior({b:room,seats,labels,glow},s);
      out.room=room.finish(); out.glow=glow.finish(); out.seats=seats.finish();
      out.doors=sides.map(t=>boarding(s,t));
    }
    out.labels=labels.finish();
  }
  return out;
}

// Finite cache keyed by the actual variant, not the service or the route.
// Repeated Bmpz cars share their buffers. Only a station's nearby vehicles
// pay for building the interior.
const stock=new Map();
function parts(s) {
  const key=[s.family,s.type,s.cabF,s.cabB].join('/');
  let item=stock.get(key);
  if (!item) {
    item={far:geometry(s,true), get near() { return this.detail??=geometry(s,false); }};
    stock.set(key,item);
  }
  return item;
}

function add(group,geo,mat,name) {
  if (!geo||!mat) return null;
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name=name;
  group.add(mesh);
  return mesh;
}
export function fleetCoach(spec,destination,first,last) {
  const group=new THREE.Group(), body=new THREE.Group(), model=new THREE.Group();
  const near=new THREE.Group(), room=new THREE.Group();
  group.name=spec.family+' '+spec.type;
  group.add(body); body.add(model); model.add(near); near.add(room);
  model.rotation.y=Math.PI/2;
  model.position.set(0,spec.rise,spec.mid);
  const G=parts(spec);
  const light=spec.passenger && coachLight(model,spec);
  const reg=spec.family==='regiojet', paint=reg?coachPaint:enamel;
  const farPaint=spec.type==='193' ? printMaterial()??paint : reg?paint:distant;
  const far=add(model,G.far.body,farPaint,'distant');
  far.receiveShadow=reg;
  const panes=add(model,G.far.glass,distantGlass,'distant windows');
  const lowBeam=add(model,G.far.lamps,head,'lamps');
  const highBeam=add(model,G.far.high,head,'top lamp');
  const proxy=add(near,G.far.shade,shadow,'shadow');
  proxy.castShadow=true;
  const leaves=[];
  let boards, windows, closed=1, side=0, enabled, built=false;
  function show() {
    if (built) return;
    built=true;
    const g=G.near;
    const shell=add(near,g.body,paint,'shell');
    const markings=add(near,g.labels,printMaterial(),'markings');
    windows=add(near,g.glass,reg?tintedGlass:glazing,'windows');
    if(reg) {
      shell.receiveShadow=true;
      if(markings) markings.receiveShadow=true;
      if(windows) windows.receiveShadow=true;
    }
    if(windows) windows.renderOrder=2;
    add(room,g.room,furnishing,'saloon'); add(room,g.seats,textile,'seats'); add(room,g.glow,glow,'lighting');
    if(light) {
      shell.trainLight=light;
      for(const mesh of room.children) if(mesh.material!==glow) mesh.trainLight=light;
    }
    for (const [j,x] of spec.doors.entries()) {
      for (const [i,t] of sides.entries()) {
        const leaf=add(near,g.doors[i].leaf,paint,'door');
        leaf.receiveShadow=reg;
        leaf.trainLight=light;
        const step=add(near,g.doors[i].step,distant,'steps');
        step.position.x=x;
        leaves.push({x,j,t,leaf,step});
      }
    }
    boards=destinationBoard(spec,near);
    boards.destination?.(destination);
    doors(closed,side,enabled);
  }
  function doors(value,platform=0,mask) {
    closed=value; side=platform; enabled=mask;
    for (const {x,j,t,leaf,step} of leaves) {
      const open=(!side||t===side) && mask?.[j]!==false ? 1-closed : 0;
      const slide=Math.min(1,open*1.24);
      leaf.position.set(x-Math.sign(x)*1.535*slide,0,t*0.154*Math.min(1,open*6));
      step.visible=open>0.05;
      step.scale.z=0.56+0.44*slide;
    }
  }
  function lamps(flip) {
    const leading=first!==!!flip;
    if(lowBeam) {
      lowBeam.material=leading?head:tail;
      if(spec.type==='193') lowBeam.userData.trainBeam=leading;
    }
    if(highBeam) highBeam.visible=leading;
  }
  near.visible=false;
  lamps(false);
  return {
    group,body,model,spec,first,last,doors,lamps,
    destination(text) { destination=text; boards?.destination?.(text); },
    dispose() { boards?.dispose?.(); },
    lod(d) {
      const whole=d<(near.visible?118:100);
      if(whole) show();
      near.visible=whole; far.visible=!whole;
      room.visible=d<(room.visible?62:51);
      if(panes) {
        panes.visible=!whole;
        if(whole) windows.material=room.visible?tintedGlass:distantGlass;
      }
      return whole;
    },
    get whole() {return near.visible;},
  };
}
