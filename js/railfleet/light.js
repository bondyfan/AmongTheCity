import { Color } from 'three';
import { lampColour, stripOffset } from './interior.js';

// Geometry and materials can be shared across the whole fleet. The frame of
// the ceiling fixtures belongs to just one moving, banking coach.
export function coachLight(model, spec) {
  // Inner faces of the end walls, seating area, half-width and fixture spacing.
  const layout = spec ? [
    spec.cabB ?? spec.back+.24, spec.cabF ?? spec.front-.24, spec.lo, spec.hi,
    spec.width/2, stripOffset(spec), spec.bays[0].step, 0,
  ] : [-10.1,16.1,-9.435,11,1.56,.71,2.27,1];
  new Color(spec ? lampColour(spec) : 0xffedcd).toArray(layout,8);
  const uniforms = {train:model,layout};
  model.passengerLight = {profile:'train-person',uniforms};
  return {profile:'train-body',uniforms};
}
