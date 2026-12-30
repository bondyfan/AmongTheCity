import { openTrunkView } from '../../../hunting/trunk-view.js';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { setCarLod } from '../../../vehicles.js';
import { holdCabin, setCabin, sfxOr } from '../../../audio.js';
import { clamp, distance, offset } from './route.js';

const unlatch = () => sfxOr('car_door_open','door_open',.66,.86);
const thump = () => sfxOr('car_door_slam','door_close',.74,.81);

// The same two scratches by which the player identified Tereza's BMW.
// The lid replaces the outer shell only while the hinges are animated.
function scratches(parent) {
  const marks=new Group();
  for (const [x,y,length,height,colour,angle] of [
    [.39,.809,.34,.016,0xc8bbb2,-.09],[.58,.792,.14,.012,0x5c4645,.13],
  ]) {
    const mark=new Mesh(new BoxGeometry(length,height,.018),new MeshStandardMaterial({color:colour}));
    mark.position.set(x,y,2.344);
    mark.rotation.z=angle;
    marks.add(mark);
  }
  parent.add(marks);
  return marks;
}

export function atBoot(player,car) {
  const x=player.pos.x-car.x, z=player.pos.z-car.z;
  const s=Math.sin(car.heading), c=Math.cos(car.heading);
  const back=x*s+z*c-car.len*.5;
  return !player.inCar && !player.boarding && !player.exiting && player.grounded &&
    Math.abs(player.y-car.y)<.85 && Math.abs(x*c-z*s)<1.36 && back>-.41 && back<1.84;
}

export function luggage(ctx,car) {
  const player=ctx.player;
  const shell=car.mesh.userData.body ?? car.mesh;
  const marks=scratches(shell);
  let lid, k=0, aim=0, inside, climb=0, muffled=false, lining, masked;

  // The host still offers the ordinary hunting inventory at this bumper.
  // Keep the mission's one action visible until the player steps away.
  function maskHint(hide) {
    if (hide && !masked) {
      const style=globalThis.document?.getElementById?.('action-hint')?.style;
      if (!style) return;
      masked={style,previous:style.visibility};
      style.visibility='hidden';
    } else if (!hide && masked) {
      if (masked.style.visibility==='hidden') masked.style.visibility=masked.previous;
      masked=null;
    }
  }
  function open() {
    if (!lid) {
      setCarLod(car.mesh,false);
      lid=openTrunkView(car);
      car.mesh.getObjectByName('trunk-lid')?.parent.add(marks);
      const trim=car.mesh.getObjectByName('trunk-lining');
      if (trim) {
        lining=trim.material.clone();
        trim.material=lining;
      }
    }
    aim=1;
    unlatch();
  }
  function hide() {
    const {mesh,pos,y,heading}=player;
    inside={mesh,visible:mesh.visible,x:pos.x,z:pos.z,y,heading};
    mesh.visible=false;
    climb=0;
  }
  function unmute() {
    if (!muffled) return;
    holdCabin(0);
    setCabin(0);
    muffled=false;
  }
  // Keep the walk controller's collision point on the clear side of the
  // bumper while the first-person view moves inside. Never take a seat.
  function pin() {
    if (!inside || player.ragdoll || player.inCar) return;
    const {x,z,y,heading}=inside;
    Object.assign(player.pos,{x,z});
    Object.assign(player,{y,heading,speed:0,vy:0,grounded:true});
    player.mesh.position.set(x,y,z);
  }
  function emerge() {
    unmute();
    if (!inside) return;
    pin();
    useCloseLens(false);
    inside.mesh.visible=inside.visible;
    inside=null;
    ctx.camReset();
  }

  // The host's chase camera clips the first half metre. In the boot that
  // would remove the lining and show trees through the closed metal lid.
  function useCloseLens(on) {
    const camera=ctx.camera;
    if (on) {
      inside.near ??= camera.near;
      if (camera.near===.025) return;
      camera.near=.025;
    } else {
      if (inside.near==null) return;
      if (camera.near!==.025) { inside.near=null; return; }
      camera.near=inside.near;
      inside.near=null;
    }
    camera.updateProjectionMatrix();
  }
  function reset() {
    emerge();
    shell.add(marks);
    lid?.dispose();
    lining?.dispose();
    lining=null;
    lid=null;
    k=aim=0;
  }
  function dispose() {
    maskHint(false);
    reset();
    marks.removeFromParent();
    for (const m of marks.children) { m.geometry.dispose(); m.material.dispose(); }
  }
  function update(dt,patrol) {
    maskHint(!!inside || atBoot(player,car));
    if (!lid) return;
    if (inside) { pin(); climb=clamp(climb+dt/.6); }
    // At the seam a flash of blue leaks in from the right half of the bar.
    // Use this lid's own lining. Stock cars share the original material.
    if (lining && inside) {
      const bar=patrol?._cop;
      const flash=bar?.st===2 ? bar.power*clamp((50-distance(patrol,car))/33) : 0;
      lining.emissive.setRGB(.002,.002+.031*flash,.002+.15*flash);
    }
    const before=k;
    k=clamp(k+dt*(aim?1/.52:-1/.4));
    lid.move(k);
    if (!k && before) {
      thump();
      if (inside) { holdCabin(1); muffled=true; }
      else reset();
    }
  }

  // Inside the lid, then a low reveal of the cruiser, an over-shoulder
  // angle through the driver's door and a reverse on the back bench.
  function shot(search,elapsed) {
    if (!inside) return;
    const camera=ctx.camera;
    function frame(x,y,z,a,b,c) {
      const eye=offset(car,x,z), focus=offset(car,a,c);
      camera.position.set(eye.x,car.y+y,eye.z);
      camera.lookAt(focus.x,car.y+b,focus.z);
      camera.updateMatrixWorld(true);
    }
    const detail=!search && elapsed>7.5 && elapsed<8.9;
    useCloseLens(!!aim || k>0 || elapsed<.36 || detail);
    if (!search || aim) {
      if (k>0 || elapsed<.36) {
        const c=climb*climb*(3-2*climb);
        frame(.07,1.52-.87*c,3.01-1.11*c,0,1.46,3.75);
      } else if (detail) {
        frame(.09,.634,1.59,.01,.666,2.4);
      } else {
        frame(-1.09,.73+.22*clamp(elapsed/5),1.96,-.24,1.28,8.5);
      }
      return;
    }
    const {time,run}=search;
    if (run>.36) {
      frame(-4.3,2.18+run*.14,-8.6,.6+Math.max(0,run-1)*4.7,1,-1.3);
    } else if (time<3.45) {
      frame(-1.38-.2*time,1.04+.09*time,1.76,-.28,1.23,8.9-time*1.14);
    } else if (time<6.87) {
      frame(-2.72,1.5,1.92-(time-3.45)*.12,-.66,1.01,-.36);
    } else {
      frame(2.58,1.56,-.63+(time-6.87)*.13,.66,1.05,1.08);
    }
  }
  return {
    open, hide, emerge, update, shot, dispose,
    close() { aim=0; },
    release() { unmute(); open(); },
    get openWide() { return k===1 && !!aim; },
    get seated() { return climb===1; },
    get closed() { return !k && !aim; },
    get inside() { return !!inside; },
  };
}
