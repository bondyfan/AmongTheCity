import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Sprite, SpriteMaterial,
  CanvasTexture, SRGBColorSpace, Vector3 } from 'three';
import { garageSet, ROOM } from '../../../heist-garage.js';
import { scenery } from '../../../prologue-kit.js';
import { garage } from './route.js';
import { actor } from './scenes.js';

function ease(t) {
  t = Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}

// Use the actual print from the file in the warehouse. It sits on the
// bench for both visits. Keep the clue legible even if the image is late.
function print(url,own) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 600;
  const g = canvas.getContext('2d');
  g.fillStyle = '#d4d7d4';
  g.fillRect(0,0,960,600);
  g.fillStyle = '#192c39';
  g.fillRect(55,74,850,338);
  g.fillStyle = '#ffe151';
  g.fillRect(564,260,280,126);
  g.font = 'bold 92px system-ui';
  g.fillStyle = '#202629';
  g.fillText('017',612,354);
  g.font = 'italic 54px Georgia';
  g.fillText('Mercedes   /   Na Staré poště',110,516);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  own(() => texture.dispose());
  if (globalThis.Image) {
    const image = new Image();
    image.onload = () => {
      g.drawImage(image,0,0,960,600);
      texture.needsUpdate = true;
    };
    image.src = url;
    own(() => { image.onload = null; });
  }
  return texture;
}

function table(group,own) {
  const kit = scenery(group);
  own(() => kit.dispose());
  kit.box(0,-.48,0,1.56,.90,.63,0x344247);
  kit.box(0,-.034,0,1.64,.068,.69,0x83684f);
  for (let i=0; i<5; i++) {
    kit.box(0,-.16-i*.17,-.321,1.48,.152,.025,0x29414a);
    kit.box(0,-.13-i*.17,-.35,.27,.025,.048,0x979994);
  }
  // Paper edges and an old key.
  kit.box(0,.002,0,.386,.004,.254,0xe9e5d7,0,true);
  kit.box(.277,.013,.046,.069,.021,.063,0x1e2024);
  kit.box(.277,.01,-.03,.026,.008,.102,0xbfb8a7);
  for (let i=0;i<4;i++) kit.box(.291,.01,-.07+i*.012,.013,.008,.006,0xbfb8a7);
  kit.finish();
  const wide = print(new URL('../m5/photo.webp',import.meta.url).href,own);
  const detail = print(new URL('../m5/detail.webp',import.meta.url).href,own);
  const paper = new Mesh(new PlaneGeometry(.36,.225),new MeshBasicMaterial({map:wide}));
  paper.name = 'M7 · Mercedes 017';
  paper.rotation.set(-Math.PI/2,Math.PI,0,'YXZ');
  paper.position.y = .005;
  group.add(paper);
  own(() => {
    paper.removeFromParent();
    paper.geometry.dispose();
    paper.material.dispose();
  });
  return close => { paper.material.map = close ? detail : wide; };
}

// The original handover faces away from the open door, towards the car.
// In the reverse shot the opening frames the depot across Na Staré poště.
function backdrop(scene,at,own) {
  const group = new Group(), k = scenery(group);
  scene.add(group);
  at(0,0,0,group.position);
  own(() => k.dispose());
  k.box(-2,3.7,-10.65,26,7.4,.15,0x868985);
  k.box(-2,.28,-10.5,26,.56,.14,0x505456);
  k.box(-2,0,-9.6,26,.12,1.8,0x858585);
  k.box(-2,.1,-8.7,26,.2,.11,0xb7b5ab);
  for (let x=-13; x<9; x+=4) {
    k.box(x,1.83,-10.47,.16,3.66,.25,0x505456);
    k.box(x+2,1.84,-10.52,3.4,1.64,.15,0x2a3943);
    k.box(x+2,1.84,-10.42,3.4,.05,.05,0xb7b5ab);
    for (let i=1;i<4;i++) k.box(x+.3+i*.85,1.84,-10.42,.045,1.64,.05,0xb7b5ab);
  }
  k.finish();
}

// Same below-street room as the handover in 7B. The lens takes the
// player's place at the bench without moving or recasting their avatar.
export function workshop(ctx,own,returning) {
  const { camera, scene } = ctx;
  const room = garageSet(scene,ctx.world);
  own(() => room.dispose());
  const at = room.at, focus = new Vector3();
  const man = actor(ctx,'Vašek',garage,own);
  at(1.09,0,-1.39,man.group.position);
  const bench = new Group();
  at(.8,.94,-2.16,bench.position);
  scene.add(bench);
  const crop = table(bench,own);
  if (!returning) backdrop(scene,at,own);

  const remote = new Group(), fob = scenery(remote);
  own(() => fob.dispose());
  fob.box(0,0,0,.053,.105,.032,0x182028);
  fob.box(0,-.029,-.018,.034,.022,.006,0xd94723);
  fob.finish();
  remote.position.set(0,-.068,-.031);
  man.parts.handR.add(remote);

  // The city's WebGPU pass takes local spill from the same lamp sprites
  // as the work lights in the warehouse. No change to the street clock.
  const lamp = new Sprite(new SpriteMaterial({color:0xffddaa,transparent:true,opacity:0,depthWrite:false}));
  lamp.name = 'Patrol beacon';
  lamp.userData.beaconPower = 2.4;
  lamp.rotation.z = Math.PI;
  at(.6,2.3,-1.98,lamp.position);
  scene.add(lamp);
  own(() => { lamp.removeFromParent(); lamp.material.dispose(); });

  const roller = new Group(), slats = scenery(roller);
  roller.name = 'M7 · Vnitřní roleta';
  scene.add(roller);
  own(() => slats.dispose());
  const { W, L, H } = ROOM;
  for (let i=0; i<20; i++) {
    slats.box(0,(i+.5)*H/20,0,W,H/20-.003,.055,i===10 || i===11 ? 0xbfc6bf : 0x254063);
  }
  slats.box(0,.035,.01,W,.07,.09,0x22252a);
  slats.finish();
  function lower(t) {
    const open = 1-ease((t-.35)/2.13);
    at(0,H*open,-L/2+.11,roller.position);
    return open;
  }
  room.open(true);
  lower(returning ? 3 : 0);

  function pose(line,stage,age) {
    if (stage === 'opening') return;
    const closing = stage === 'closing';
    const glance = stage === 'inspect' || ['case','herken','villa','tags','buyer'].includes(line?.id);
    man.group.rotation.y = closing ? .42-.28*ease(age/.64) : .42;
    man.talk?.(line?.who === 'Vašek' ? .26 : 0);
    man.standPose();
    const {head,armR,elbowR} = man.parts;
    if (glance) head.rotation.x -= .36;
    if (closing) {
      const press = ease(age/.35)*(1-ease((age-1.08)/.65));
      armR.rotation.x += press*.62;
      armR.rotation.z += press*.25;
      elbowR.rotation.x += press*1.14;
      head.rotation.y -= ease(age/.7)*.26;
    }
  }

  function shoot(line,stage,age) {
    const id = line?.id;
    const t = ease((line?.age ?? age)/3.2);
    const portrait = camera.aspect < 1;
    const close = ['herken','together','tags','buyer'].includes(id);
    crop(close);
    if (close || id === 'case' || id === 'villa' || stage === 'inspect') {
      // The glass is on the right, the reflected case on the left.
      const x = .8 + (close ? id === 'buyer' ? .017 : -.065 : 0);
      const distance = Math.max(close ? .215 : .365,(close ? .33 : .56)/camera.aspect);
      at(x+.006,.945+distance*(1-.09*t),-2.23,camera.position);
      at(x,.945,-2.17,focus);
    } else if (stage === 'closing' || stage === 'kolin') {
      at(2.63,1.54,-.58+.22*t,camera.position);
      at(.48,1.26,-2.65,focus);
    } else {
      const head = man.headTop || 1.8;
      const push = id === 'origin' || id === 'findhim' ? .24+.15*t : .09*t;
      at(.47,head-.17,-2.96+push-(portrait ? .34 : 0),camera.position);
      at(1.03,head-.32,-1.39,focus);
    }
    camera.lookAt(focus);
  }
  return {lower,pose,shoot};
}

// A timed film frame under the phone, driven only by active mission time.
export function cinema({camera,camReset},own) {
  let lens, veil, text, hud, prompt;
  // The mapped building also offers a generic door on F. Keep the
  // mission's knock prompt unambiguous only within reach of a shutter.
  function street(atDoor) {
    if (!atDoor) return prompt?.remove();
    if (!globalThis.document?.head || prompt?.isConnected) return;
    prompt ??= document.createElement('style');
    prompt.textContent = '#hud #action-hint,.touch-actions [data-control="KeyF"]{visibility:hidden!important}';
    document.head.append(prompt);
  }
  function title() {
    veil = document.createElement('div');
    veil.className = 'm7-kolin';
    veil.style.cssText = 'pointer-events:none;position:fixed;inset:0;z-index:24;background:#03070b;display:grid;place-items:center';
    text = document.createElement('div');
    text.style.cssText = 'text-align:center;color:#fff9ee;font-family:system-ui;line-height:1.35';
    const city = document.createElement('strong'), date = document.createElement('div');
    city.textContent = 'KOLÍN';
    city.style.cssText = 'display:block;font-size:clamp(34px,8vmin,92px);letter-spacing:.18em;padding-left:.18em;font-weight:800';
    date.textContent = 'O DVA TÝDNY DŘÍVE';
    date.style.cssText = 'color:#ffda76;font-size:clamp(12px,2vmin,21px);letter-spacing:.26em;padding-left:.26em';
    text.append(city,date);
    veil.append(text);
    document.body.append(veil);
    own(() => veil.remove());
  }
  function frame(stage,age) {
    if (!lens) {
      street(false);
      lens = { fov:camera.fov,near:camera.near };
      if (globalThis.document?.head) {
        hud ??= document.createElement('style');
        hud.textContent = `
          #hud :is(#action-hint,#hud-help,#status-hud,#minimap,#minimap-map,#place-hud,#nav-hud),
          #hud > .atc-fullscreen,#atc-gear,#toasts,.car-camera-hint,.touch-pad,
          .touch-actions button:not([data-control="KeyE"]) {visibility:hidden!important}
          body>.kb-subtitle {bottom:max(6vh,env(safe-area-inset-bottom));max-width:min(90vw,760px)}
        `;
        document.head.append(hud);
      }
    }
    camera.fov = stage === 'opening' ? 54 : 42;
    camera.near = .045;
    camera.updateProjectionMatrix();
    if (stage !== 'closing' && stage !== 'kolin') return;
    if (!globalThis.document?.body) return;
    if (!veil) title();
    const card = stage === 'kolin';
    veil.style.visibility = 'visible';
    veil.style.opacity = card ? '1' : String(ease((age-2.3)/.83));
    text.style.opacity = card ? String(ease(age/.52)*ease((4.1-age)/.65)) : '0';
  }
  function release() {
    street(false);
    if (!lens) return;
    hud?.remove();
    if (veil) veil.style.visibility = 'hidden';
    Object.assign(camera,lens);
    camera.updateProjectionMatrix();
    lens = null;
    camReset();
  }
  own(release);
  return {frame,release,street};
}
