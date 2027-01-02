import { REVISION } from './three.module.js';

export const { mergeGeometries, mergeVertices, toTrianglesDrawMode } = REVISION === '188'
  ? await import('./r188/BufferGeometryUtils.js')
  : await import('./r160/BufferGeometryUtils.js');
