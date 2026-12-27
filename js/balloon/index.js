import * as T from 'three';
import { crossing, fairWeather, flightLevel, halfFlight, lift, plan, position, range, smooth } from './flight.js';
import { envelope, silk } from './envelope.js';
import { flame, rig } from './basket.js';
import { board, lookAround } from './people.js';

// The streamed ground's fog wall is only a few blocks away. Like clouds,
// this has its own aerial fade, still depth-tested against the whole city.
class Balloon {
  constructor(scene) {
    this.root = new T.Group();
    this.root.name = 'Sightseeing balloon';
    this.bag = new T.Mesh(envelope(false), silk());
    this.bag.name = 'Balloon envelope';
    this.basket = new T.Mesh(rig(false), new T.MeshStandardMaterial({
      vertexColors: true, roughness: .8, transparent: true, fog: false,
    }));
    this.basket.name = 'Balloon basket';
    this.far = [this.bag.geometry, this.basket.geometry];
    this.jet = flame();
    this.root.add(this.bag, this.basket, this.jet);
    scene.add(this.root);
  }

  fade(opacity) {
    if (opacity < .91) this.releaseCrew();
    this.root.visible = opacity > .001;
    this.bag.material.opacity = this.basket.material.opacity = this.jet.material.opacity = opacity;
  }

  releaseCrew() {
    if (!this.crew) return;
    for (const person of this.crew) person.dispose();
    this.near[1].setDrawRange(0, Infinity);
    this.crew = null;
  }

  draw(at, y, d, t, phase, fire, opacity) {
    const close = d < (this.close ? 240 : 195);
    if (close) this.near ??= [envelope(true), rig(true)];
    this.close = close;
    [this.bag.geometry, this.basket.geometry] = close ? this.near : this.far;
    this.root.position.set(at.x, y, at.z);
    this.root.rotation.set(.006 * Math.sin(.33 * t + phase), phase + .21 * Math.sin(t * .048),
      .01 * Math.cos(.27 * t + phase), 'YXZ');
    this.jet.visible = fire > .001 && d < 550;
    this.jet.scale.y = fire * (.98 + .07 * Math.sin(22 * t) + .05 * Math.sin(34 * t));
    this.bag.material.emissiveIntensity = fire * (.67 + .025 * Math.sin(22 * t));
    this.fade(opacity);
    if (d > 75) this.releaseCrew();
    if (d < 60 && opacity > .98 && !this.crew) {
      this.crew = board(this.root);
      if (this.crew) this.basket.geometry.setDrawRange(0, this.basket.geometry.userData.emptyBasket);
    }
    if (this.crew) lookAround(this.crew, t, fire);
  }

  dispose() {
    this.releaseCrew();
    this.root.removeFromParent();
    for (const g of this.far) g.dispose();
    for (const g of this.near ?? []) g.dispose();
    this.jet.geometry.dispose();
    this.bag.material.map.dispose();
    this.bag.material.emissiveMap.dispose();
    for (const child of this.root.children) child.material.dispose();
  }
}

export class BalloonSky {
  constructor(scene) {
    this.scene = scene;
    this.visibility = 0;
  }

  update(eye, terrain, climate, day, ms, elapsed) {
    const pass = crossing(eye, day, climate.solar);
    const dt = Math.min(.25, elapsed);
    // A room-clock change, season switch or scrub can skip the whole flight.
    // Fade the last pose first, even if the new hour has another crossing.
    if (!pass || (this.flight && (pass.route !== this.flight.route ||
        Math.abs(pass.t - this.lastT) > 2))) {
      if (!this.flight) return;
      const alpha = (this.model?.bag.material.opacity ?? 0) - dt / 4;
      if (alpha > 0) this.model.fade(alpha);
      else this.dispose();
      return;
    }
    const { route, t } = pass;
    const weather = fairWeather(climate) ? 1 : 0;
    if (!this.flight) {
      if (!weather) return;
      this.flight = plan(route, Math.round(ms / 1000 - t) * 1000);
    }
    this.lastT = t;
    if (this.level == null) {
      if (this.waitForGrid > 0) {
        this.waitForGrid -= dt;
        return;
      }
      this.level = flightLevel(this.flight, terrain);
      if (this.level == null) {
        this.waitForGrid = .5;
        return;
      }
    }
    const { phase } = this.flight;
    const at = position(this.flight, t);
    const { height, fire } = lift(t, phase);
    const y = this.level + height;
    const d = Math.hypot(eye.x - at.x, eye.z - at.z, eye.y - y - 14);
    const change = dt / 6;
    this.visibility += Math.max(-change, Math.min(change, weather - this.visibility));
    const opacity = smooth(this.visibility) * smooth((halfFlight - Math.abs(t)) / 32)
      * smooth((range - d) / 1520);
    if (opacity <= .001) {
      this.model?.fade(0);
      return;
    }
    this.model ??= new Balloon(this.scene);
    this.model.draw(at, y, d, t, phase, fire, opacity);
  }

  dispose() {
    this.model?.dispose();
    this.model = this.flight = this.level = null;
    this.waitForGrid = 0;
    this.visibility = 0;
  }
}
