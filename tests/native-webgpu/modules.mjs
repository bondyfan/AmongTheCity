export {resolve} from '../three-alias.mjs';

// This test captures the 3D canvas, without compositing HTML panels.
export function load(url,context,next) {
  if(url.endsWith('.css'))return {format:'module',source:'',shortCircuit:true};
  return next(url,context);
}
