export {resolve} from '../../tests/three-alias.mjs';

// The desktop HUD is drawn on the WebGPU surface.
export function load(url,context,next) {
  if(url.endsWith('.css'))return {format:'module',source:'',shortCircuit:true};
  return next(url,context);
}
