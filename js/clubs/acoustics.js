import { BAR, STAIR, clamp } from './plan.js';

function ease(x) {
  const t=clamp(x);
  return t*t*(3-2*t);
}

// Each opening radiates into the previous space. Do not measure distance
// straight through the basement ceiling, the back wall or the sound lobby.
export function transmission(p,u,v,inside) {
  const street=Math.hypot(u,v);
  const approach=clamp(1-street/34);
  const faced=1/(1+Math.max(0,Math.abs(u)-1.2)*.34+Math.max(0,v)*.62);
  const door=approach*faced;
  if (!inside) return {
    gain:approach**2*(.044+.144*faced), hz:80+70*door**2,
    space:.025*door, width:.06*door, source:0, openness:0,
  };
  const lower=p===BAR?STAIR.end:1.75;
  const entry=ease(v/lower);
  const side=Math.max(0,Math.abs(u)-1.45);
  const lounge=p===BAR ? ease((-u-3.6)/1.8)*ease((14.6-v)/2) : 0;
  const hall=ease((v-lower)/(p.gate-lower));
  const open=ease((v-p.gate+1.9)/4.6);
  const near=ease((v-p.gate-2)/3.6);
  const portal=1/(1+side*.37*(1-open));
  const direct=(.45*open+.55*near)*portal;
  const gain=(.188+.16*entry+.095*hall)*portal*(1-.41*lounge)+.49*direct;
  const hz=(150+430*entry**2+980*hall**2)*portal*(1-.52*lounge)+17600*direct**2;
  return {gain,hz,space:.025+.08*entry+.1*open,width:.06+.21*entry+.73*open,
    source:p.gate+(p.stage-p.gate)*open,openness:entry};
}

// Material law for city sounds reaching a person inside the club.
export function envelope(p,u,v) {
  const shut=ease(v/(p===BAR?7:4));
  return {gain:1-.965*shut,hz:18000*(1-shut)**3+260};
}
