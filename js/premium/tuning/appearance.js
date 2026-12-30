import { CanvasTexture, Color, SRGBColorSpace } from 'three';
import { SEATS } from '../../cabinkit.js';
import { wheelGeo } from '../../carwheels.js';
import { soloPart } from '../../carinstances.js';
import { kindOf } from '../../vehicles.js';
import { paintFinish } from '../../carbodymat.js';
import { normalizeAppearance, isStock, pitches } from './model.js';

// Keep the badge and lettering. Both existing plate quads sample this copy.
// Registration on the mesh and the shared atlas stay with the original car.
function plateAtlas(base, code) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 384;
  const x = cv.getContext('2d');
  x.drawImage(base.image,0,0,512,384);
  x.translate(0,272);
  x.fillStyle = '#14191f';
  x.fillRect(0,0,512,112);
  x.fillStyle = '#fafbf8';
  x.fillRect(5,5,502,102);
  x.fillStyle = '#17419c';
  x.fillRect(5,5,58,102);
  x.fillStyle = '#ffd646';
  for (let i=0; i<12; i++) {
    const angle = i*Math.PI/6;
    x.fillRect(32+18*Math.cos(angle),32+18*Math.sin(angle),4,4);
  }
  x.textAlign = 'center';
  x.fillStyle = '#fff';
  x.font = 'bold 29px sans-serif';
  x.fillText('CZ',34,95);
  x.fillStyle = '#101419';
  x.font = 'bold 89px sans-serif';
  for (let i=0; i<8; i++) x.fillText(code[i],94+52*i+(i>=3?18:0),88,47);
  const texture = new CanvasTexture(cv);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const films = { stock:0, smoke:1, night:2 };
const patterns = { stock:0, ice:1, ink:2, rally:3, flash:4 };
const attached = new WeakMap();

// Store presentation on this particular mesh, never on a pooled material,
// shared geometry, plate ID, tyre contact, drivetrain or collision hull.
export function applyAppearance(group, car, appearance) {
  const st = group?.userData?.carState;
  const style = normalizeAppearance(appearance);
  const previous = attached.get(group);
  const reused = style.plate && previous?.plate===style.plate ? previous.decal : null;
  previous?.release(!!reused);
  if (!st || isStock(style)) return () => {};
  const seat = SEATS.find(row=>row[0]===style.seat);
  const K = kindOf(car.kind);
  const wheels = group.userData.lod.wheels;
  const rims = style.rims==='stock' ? null : [-1,1].map(side=>wheelGeo(K.wheelR,
    K.wheelW ?? (K.wheelR>.34 ? .25 : .225),style.rims,side));
  const finish = {
    paint:style.paint ? new Color(style.paint) : null,
    surface:style.paint ? paintFinish(style.paint) : null,
    // Two low bits for tint, the rest identify the livery in finish.js.
    code:patterns[style.wrap]*4+films[style.tint],
    seat:seat ? new Color(seat[1]) : null,
    floor:seat ? new Color(seat[2]) : null,
    decal:reused ?? (style.plate ? plateAtlas(st.decal,style.plate) : null),
    pitch:pitches[style.sound],
  };
  const bodies = [st.body, st.rangerPanel, st.rx7Lights].filter(Boolean);
  if (finish.paint || finish.code>=4) {
    soloPart(group,st.far,true,'tuning');
    bodies.push(st.far);
  }
  for (const body of bodies) body.carFinish = finish;
  if (rims) wheels.forEach((wheel,i)=>{
    wheel.rimGeometry = rims[i%2];
    soloPart(group,wheel,true,'tuning');
  });
  const release = keepPlate => {
    if (attached.get(group)?.release!==release) return;
    attached.delete(group);
    for (const body of bodies) delete body.carFinish;
    if (bodies.includes(st.far)) soloPart(group,st.far,false,'tuning');
    if (rims) for (const wheel of wheels) {
      delete wheel.rimGeometry;
      soloPart(group,wheel,false,'tuning');
    }
    if (!keepPlate) finish.decal?.dispose();
  };
  attached.set(group,{release,plate:style.plate,decal:finish.decal});
  return () => release(false);
}
