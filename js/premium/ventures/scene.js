import * as T from 'three';
import { Batch, pos, paint } from '../../brozanska-ultra/gardens/geometry.js';
import { counter, counterContact, heading } from './dock.js';
import { paints } from './model.js';

const cream = 0xfff0cc, brass = 0xe7ad50, oak = 0xa2653e, dark = 0x243133;
function group(name) {
  const root = new T.Group(), batch = new Batch();
  root.name = name;
  return {
    root,
    box(x,y,z,w,h,d,c) { batch.box(pos(x,y,z), w,h,d,paint(c)); },
    post(x,y,z,r,h,c,top=r) {
      batch.rod(pos(x,y,z), pos(x,y+h,z), r, top, paint(c), 12, true);
    },
    finish() {
      const body = new T.Mesh(batch.finish(), new T.MeshStandardMaterial({ vertexColors: true, roughness: .72 }));
      body.castShadow = body.receiveShadow = true;
      root.add(body);
      return root;
    },
  };
}

function board(root, title, caption, ink, y, z, width) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const pen = canvas.getContext('2d');
  if (!pen) return;
  pen.fillStyle = ink;
  pen.fillRect(0,0,512,128);
  pen.strokeStyle = '#e6bf83';
  pen.lineWidth = 3;
  pen.strokeRect(7,7,498,114);
  pen.fillStyle = '#fff4da';
  pen.textAlign = 'center';
  pen.font = 'bold 64px Georgia, serif';
  pen.fillText(title, 256, caption ? 70 : 85, 470);
  pen.font = 'bold 24px system-ui, sans-serif';
  if (caption) pen.fillText(caption, 256, 104, 460);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(new T.PlaneGeometry(width,width/4), new T.MeshBasicMaterial({ map }));
  mesh.position.set(0,y,z);
  root.add(mesh);
}

function kiosk(stand) {
  const { root, box, post, finish } = group('Labská kavárna');
  const hue = paints[stand?.paint ?? 0].color;
  // Slatted front, brass rails, a service ledge and a striped valance.
  box(0,.46,0,1.76,.92,1.21,dark);
  for (let i=-7;i<=7;i++) box(i*.116,.49,.617,.109,.78,.024,i%2 ? oak : 0xbc8150);
  for (const x of [-.84,.84]) {
    box(x,1.15,-.55,.09,2.3,.09,hue);
    box(x,1.15,.49,.07,2.3,.07,hue);
  }
  box(0,1.54,-.58,1.74,1.28,.05,oak);
  box(0,.95,.07,1.86,.09,1.44,cream);
  box(0,.89,.76,1.85,.04,.05,brass);
  box(0,.14,.64,1.74,.06,.03,hue);
  box(0,2.24,0,1.92,.17,1.52,hue);
  for (let i=-5;i<=5;i++) {
    const color = i%2 ? hue : cream;
    box(i*.18,2.28,.16,.18,.08,1.72,color);
    box(i*.18,2.13,.97,.18,.26,.055,color);
  }
  box(0,2.55,.11,1.86,.49,.095,dark);
  board(root, stand?.name ?? 'Káva na Labi',
    stand ? 'PARDUBICE   •   PŘÍSTAV' : 'VOLNÝ STÁNEK', hue, 2.55,.164,1.8);
  // Espresso machine, pressure gauge, grinder and cups. The service lamp
  // changes with the actual condition. A sold portion disappears from the rail.
  box(-.34,1.24,-.11,.63,.49,.48,dark);
  box(-.34,1.37,.14,.61,.18,.04,hue);
  box(-.34,1.03,.22,.52,.06,.24,0xb4bdba);
  for (const x of [-.47,-.23]) {
    post(x,1.21,.16,.06,.11,brass);
    box(x,1.19,.25,.04,.03,.19,dark);
  }
  box(-.34,1.39,.17,.065,.044,.025,stand?.dirty ? 0xf04218 : brass);
  post(.33,1,-.28,.1,.3,dark);
  post(.33,1.3,-.28,.07,.17,0x563623,.146);
  post(.33,1.47,-.28,.146,.035,brass);
  for (let i=0;i<(stand?.stock ?? 0);i++) {
    const x = .22 + i*.16;
    post(x,1,.43,.045,.133,cream,.062);
    post(x,1.06,.43,.058,.044,hue);
    post(x,1.133,.43,.066,.017,dark);
  }
  if (!stand || !stand.stock) {
    for (let j=0;j<7;j++) box(0,1.06+j*.131,.52,1.6,.128,.045,hue);
    board(root, stand?.dirty ? 'Úklid' : 'Zavřeno', '', '#182f33',1.45,.55,1.1);
  }
  root.rotation.y = heading + Math.PI;
  return finish();
}

function fittings(stand, loaded) {
  const { root, box, post, finish } = group('Vydra');
  const hue = paints[stand.paint].color;
  post(-.66,.47,2.58,.021,1.08,brass);
  box(-.48,1.4,2.58,.38,.22,.019,hue);
  box(-.48,1.4,2.59,.38,.035,.01,cream);
  board(root, 'VYDRA', '', hue, .35,3.151,1.02);
  if (loaded) {
    box(0,.38,1.48,.91,.51,.73,oak);
    for (const x of [-.27,.27]) box(x,.39,1.48,.055,.55,.75,cream);
    box(0,.656,1.48,.94,.06,.77,0xc1894b);
  }
  return finish();
}

function marker() {
  const { post, box, finish } = group('Zásobovací bóje');
  const amber = 0xffb400;
  post(0,-.17,0,.96,.46,amber,.81);
  post(0,.28,0,.49,1.48,amber,.2);
  post(0,.67,0,.44,.28,cream,.37);
  post(0,1.73,0,.13,1.83,dark);
  box(.61,3.16,0,1.31,.79,.055,amber);
  box(.61,3.16,0,1.32,.15,.058,dark);
  const root = finish();
  const ring = new T.Mesh(new T.TorusGeometry(6.7,.075,5,64),
    new T.MeshBasicMaterial({ color: amber }));
  ring.rotation.x = Math.PI/2;
  ring.position.y = .14;
  root.add(ring);
  return root;
}

function remove(root) {
  root?.removeFromParent();
  root?.traverse(m => {
    m.geometry?.dispose();
    m.material?.map?.dispose();
    m.material?.dispose();
  });
}

export function portScene(ctx) {
  let standMesh, standKey, clear, trim, trimKey, buoy;
  function update({ dock, stand, y, boat, cargo, buoy: source }) {
    const key = dock && [stand?.name,stand?.paint,stand?.stock,stand?.dirty,y].join('/');
    if (key !== standKey) {
      remove(standMesh);
      clear?.();
      standKey = key;
      standMesh = clear = null;
      if (dock) {
        standMesh = kiosk(stand);
        standMesh.position.set(counter.x,y,counter.z);
        ctx.scene.add(standMesh);
        clear = counterContact(ctx.world, y);
      }
    }
    const next = boat && stand && stand.paint + '/' + !!cargo;
    if (trimKey !== next || trim?.parent !== boat?.mesh) {
      remove(trim);
      trim = null;
      trimKey = next;
      if (next) { trim = fittings(stand, cargo); boat.mesh.add(trim); }
    }
    if (!source && buoy) { remove(buoy); buoy = null; }
    if (source) {
      if (!buoy) { buoy = marker(); ctx.scene.add(buoy); }
      buoy.position.set(source.x, source.y, source.z);
    }
  }
  return { update, dispose() { clear?.(); remove(standMesh); remove(buoy); remove(trim); } };
}
