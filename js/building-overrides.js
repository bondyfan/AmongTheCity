// Hand-built replacements for individual footprints. Add the builder and its
// surveyed anchor here. No city boundary, tile number or generated ID needed.
// See docs/BUILDING-OVERRIDES.md for the inspection command and collision API.
import { gatePavingPlan } from './zelena-brana.js';
import { buildBrana, buildPredbrani, branaSolids } from './landmarks-brana.js';
import { buildDivadlo, divadloSolids } from './landmarks-divadlo.js';
import { brnoModels } from './brno-nadrazi/registry.js';

export const BUILDING_OVERRIDES = [
  ...brnoModels,
  { id: 'zelena-brana', name: 'Zelená brána', at: [1565.4, -700.4], area: 70, top: 38,
    build: buildBrana, solids: branaSolids, paving: gatePavingPlan },
  { id: 'predbrani', at: [1555.1, -695.4], area: 86, r: 5, top: 10,
    build: buildPredbrani, solids: branaSolids },
  { id: 'divadlo', name: 'Východočeské divadlo', at: [1550.2, -568.4], area: 1153, r: 12, top: 14.6,
    build: buildDivadlo, solids: divadloSolids },
];
