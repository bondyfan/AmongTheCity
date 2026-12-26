import { INTERIOR } from '../config.js';

// Street batches carry no colour map transform. Negative flip tags select
// their paired data maps, leaving the uploaded road UVs untouched.
export const ROAD = { asphalt:-1, brozanska:-2, crossing:-3, avenue:-4 };
export const FRONT = {
  house:102, shell:103, avenue:104, wire:105, stone:106, timber:107, foliage:108, linden:109, bark:110,
};
const gardens = { 'garden-wire':FRONT.wire, 'garden-stone':FRONT.stone,
  'garden-wood':FRONT.timber, 'garden-leaves':FRONT.foliage };

export function streetInstance(out,k,m,local) {
  const {roadMaps:maps,avenueGround,avenueFacade,houseFinish:house,streetGlass,linden}=m.userData;
  if (maps) {
    if (m.userData.islandRelief?.band.value.z>0) return;
    out[k+38]=maps.granite ? ROAD.avenue : !maps.crossing ? ROAD.asphalt :
      maps.crossing.value ? ROAD.crossing : ROAD.brozanska;
    out[k+23]=-(maps.weight?.value ?? 1);
  } else if (avenueGround) {
    out[k+27]=11;
  } else if (avenueFacade) {
    out[k+27]=FRONT.avenue;
  } else if (house) {
    if (house.shell) {
      // Only structural wall boxes. Leave room atlas, floors and fittings alone.
      if (!local) return;
      const e=local.elements;
      if (out[k+30]<0 || Math.abs(Math.hypot(e[8],e[9],e[10])-INTERIOR.extT-INTERIOR.linT)>.0005) return;
      out[k+27]=FRONT.shell;
      house.lime.toArray(out,k+16);
      out[k+28]=house.base;
      out[k+29]=house.top;
    } else {
      out[k+27]=FRONT.house;
      house.lime.toArray(out,k+28);
    }
    // The street shader computes final roughness from the finish.
    out[k+24]=house.wear ?? 1;
  } else if (streetGlass && out[k+27]===8) {
    out[k+23]=-1;
  } else if (linden) {
    out[k+27]=m.map ? FRONT.linden : FRONT.bark;
  } else if (gardens[m.name]) {
    out[k+27]=gardens[m.name];
  }
}
