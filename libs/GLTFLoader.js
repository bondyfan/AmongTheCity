import { REVISION } from './three.module.js';

export const { GLTFLoader } = REVISION === '188'
  ? await import('./r188/GLTFLoader.js')
  : await import('./r160/GLTFLoader.js');
