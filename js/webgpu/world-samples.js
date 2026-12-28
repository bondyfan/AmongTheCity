import { MOBILE } from '../mobile.js';

// Shared by the colour pass, its depth reader and every pipeline used in it.
// At one sample the pass writes directly into the HDR post-processing input.
export const WORLD_SAMPLES = MOBILE ? 1 : 4;
