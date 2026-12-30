// The same weather and props for the regular crowd and optional marked routes.
// Marked routes are local to a scene, never inserted into multiplayer schedules.
import { climate } from './climate.js';
import { RainGear } from './street-life-rain.js';
import { StreetRoutes } from './street-life-routes.js';
import { OutdoorActions } from './outdoor-actions.js';
import { tod } from './worldclock.js';

export class StreetCrowd {
  constructor(scene, world) {
    this.rain = new RainGear(scene);
    this.routes = new StreetRoutes(scene, world);
    this.actions = new OutdoorActions();
  }

  set(lines) {
    return this.routes.set(lines);
  }
  clear() {
    this.routes.clear();
  }

  update(dt, focus, walkers) {
    this.routes.update(dt, focus, walkers);
    this.actions.update(walkers, focus, tod()*24);
    this.rain.update(dt, climate.rain, walkers, this.routes.active, focus);
  }

  dispose() {
    this.clear();
    this.actions.dispose();
    this.rain.dispose();
  }
}

// For recording in a local copy with only the new modules dropped into js/.
// A game with the integration in streetlife.js already owns its instance.
export function installStreetLife({ life, world, scene }) {
  if (life.crowd) return life.crowd;
  const crowd = (life.crowd = new StreetCrowd(scene, world));
  const { update, dispose } = life;
  life.update = function (...args) {
    update.apply(this, args);
    crowd.update(args[0], args[1], this.peds?.peds ?? []);
  };
  life.dispose = function () {
    crowd.dispose();
    dispose.call(this);
  };
  return crowd;
}
