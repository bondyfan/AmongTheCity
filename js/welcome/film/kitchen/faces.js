import { ease, mix } from './studio.js';

// Points are local seconds, mouth aperture and lip width. Closing on
// consonants gives both syllables of "babi" a distinct lip contact.
const speech={
  gran:[[1.65,0,1],[1.76,.48,1.19],[1.89,.23,1.09],[2.04,.85,.66],[2.15,.22,.85],
    [2.28,.6,1.05],[2.39,.18,.9],[2.53,1,1.08],[2.65,.12,.87],[2.77,.16,.71],
    [2.92,.93,.62],[3.02,.34,.83],[3.14,.72,1.1],[3.25,0,1]],
  boy:[[3.65,0,1],[3.77,.86,.61],[3.94,.76,.66],[4.02,0,1],[4.09,0,1],
    [4.2,1,1.13],[4.3,0,.91],[4.41,.58,1.15],[4.55,0,1]],
  girl:[[4.95,0,1],[5.08,.67,.59],[5.23,.56,.63],[5.34,.16,.77],[5.46,.38,.96],
    [5.56,.14,.95],[5.72,.88,.57],[5.84,.71,.64],[5.95,0,1]],
};

export function speechAt(who,t) {
  const keys=speech[who];
  for(let i=1;i<keys.length;i++) {
    const [a,lo]=keys[i-1], [b,hi]=keys[i];
    if(t>=a && t<b) return mix(lo,hi,ease(t,a,b));
  }
  return 0;
}
