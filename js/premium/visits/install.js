import { hasPremium, onPremiumChange } from '../access.js';
import * as rooms from '../rooms/api.js';
import * as homes from '../homes/model.js';
import * as garage from '../garages/visits.js';
import * as decor from '../decor/visits.js';
import { mount } from './mount.js';

export function install(ctx) {
  if (ctx.signal.aborted || ctx.graphicsApi !== 'webgpu' || !ctx.profileKey()) return {};
  return mount(ctx, { rooms, homes, garage, hasPremium, onPremiumChange, decor });
}
