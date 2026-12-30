import { placement, RANGE, speakers } from './radiospeakers.js';
import { MOBILE } from './mobile.js';
import { RadioStream } from './radiostream.js';

// Direct MP3 streams while using a car. No relays, recordings or prefetch.
// Fixed output trims soften the measured steps between broadcasters.
// https://fajnradio.cz/ and https://www.evropa2.cz/live
// https://oocradio.com/resources
// https://www.omeradio.com/public/about/how-to-listen
export const STATIONS = [
  { name: 'Fajn rádio', url: 'https://ice.abradio.cz/fajn128.mp3', trim: .65 },
  // The iPhone endpoint ends the initial response after a 32 KiB probe.
  // The continuation request carries the live broadcast.
  { name: 'Evropa 2', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/EVROPA2.mp3', trim: .6, liveOffset: 32768 },
  { name: 'OOC Radio', url: 'https://radio.oocradio.com/', trim: .44 },
  { name: 'OME Radio', url: 'https://nexus.omeradio.com/listen/omeradio/radio.mp3', trim: .70 },
];

export function radioKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || e.isComposing
      || e.target?.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName)) return;
  // Also accept the printed + and - on Czech keyboards and the numeric pad.
  if (e.key === '+' || e.code === 'NumpadAdd') return 'up';
  if (e.key === '-' || e.code === 'NumpadSubtract') return 'down';
  if (e.code === 'Equal') return 'up';
  if (e.code === 'Minus') return 'down';
  if (e.repeat) return;
  if (e.code === 'KeyR') return 'power';
  if (e.code === 'Comma') return 'prev';
  if (e.code === 'Period') return 'next';
}

// One receiver per player, left in the actual car until switched off or
// another car is taken. One timer owns fading, the watchdog and retries.
export class CarRadio {
  constructor(graph, rightHandDrive = false, makeSpeakers = speakers) {
    this.graph = graph;
    this.rightHandDrive = rightHandDrive;
    this.makeSpeakers = makeSpeakers;
    this.car = null;
    this.index = 0;
    this.volume = 60;
    this.status = 'off';
    this.failures = 0;
    this.hidden = false;
    this.offline = false;
    this.ride = null;
    this.rideMuted = false;
  }

  get station() { return this.local ?? STATIONS[this.index]; }

  // A local source occupies the same receiver as a stream. Power, retune
  // and a different car all release it before a connection can start.
  playLocal(car,source) {
    this.stop(true);
    this.car = car;
    this.local = source;
    this.status = 'local';
    this.setLevel();
  }

  // Only a completed driver entry powers up the receiver. No frame polling
  // can undo a later manual power-off, retune or volume change.
  enter(car, random = Math.random) {
    if (!car || car.proxy) return;
    this.follow(null);
    const index = random() < .5 ? 0 : 1;
    if (this.car === car && this.index === index && this.status !== 'blocked' && this.status !== 'parked') return;
    this.car = car;
    this.index = index;
    this.failures = 0;
    this.retune();
  }

  setLevel() {
    if (this.local) return this.local.level(this.volume / 100);
    if (this.status === 'live' || this.status === 'silent') this.mix?.level(this.volume / 100 * (this.cranking ? .38 : 1));
  }

  // Follow the driver only from a real passenger seat. Remember the local
  // preset and leave volume and mute under this listener's control.
  follow(ride) {
    if (ride !== this.ride) {
      if (this.ride) this.index = this.ownPreset;
      if (ride) this.ownPreset = this.index;
      this.ride = ride;
      this.stop(true);
    }
    if (!ride) return;
    const channel = ride.station;
    if (!Number.isInteger(channel) || channel < 1 || channel > STATIONS.length || this.rideMuted) {
      if (this.car) this.stop(true);
      return;
    }
    if (this.car === ride && this.index === channel - 1) return;
    this.index = channel - 1;
    this.car = ride;
    this.failures = 0;
    this.retune();
  }

  command(car, key, preset) {
    if (!car || this.hidden) return;
    if (key === 'up' || key === 'down') {
      this.volume = Math.min(100, Math.max(0, this.volume + (key === 'up' ? 5 : -5)));
      this.setLevel();
      return;
    }
    if (car.proxy) {
      if (car !== this.ride || key !== 'power' || !car.station) return;
      if (this.status === 'blocked') return this.connect();
      this.rideMuted = !this.rideMuted;
      this.follow(car);
      return;
    }
    if (key === 'power' && this.car === car && this.status !== 'blocked') {
      this.stop();
      return;
    }
    if (key === 'preset') {
      const index = STATIONS.findIndex(station => station.name === preset);
      if (index < 0 || this.local || this.ride) return;
      if (this.car === car && this.index === index && ['live', 'loading'].includes(this.status)) return;
      this.index = index;
    } else if (key === 'prev' || key === 'next') {
      this.index = (this.index + (key === 'next' ? 1 : -1) + STATIONS.length) % STATIONS.length;
    }
    this.car = car;
    this.failures = 0;
    this.retune();
  }

  release() {
    clearTimeout(this.timer);
    this.attempt = null;
    this.local?.stop();
    this.local = null;
    const media = this.media;
    if (!media) return;
    this.media = null;
    media.onplaying = media.ontimeupdate = media.onwaiting = media.onerror = media.onended = null;
    if (media instanceof RadioStream) media.close();
    else {
      media.pause();
      media.removeAttribute('src');
      media.load();
    }
    this.mix?.dispose();
    this.mix = null;
  }

  // Invalidate the handlers immediately, including a late play() rejection.
  // Otherwise the old station's watchdog can cancel the fade-out timer.
  fade(done) {
    clearTimeout(this.timer);
    this.attempt = null;
    if (!this.mix) return done();
    this.mix.level(0);
    this.timer = setTimeout(done, 85);
  }

  retune() {
    this.status = 'loading';
    this.fade(() => this.connect());
  }

  connect() {
    this.release();
    if (!this.car || this.hidden) return;
    if (this.offline) { this.status = 'retry'; return; }
    this.status = 'loading';
    const graph = this.graph();
    if (!graph) { this.status = 'blocked'; return; }
    const media = this.attempt = this.media = MOBILE ? new RadioStream(graph.ctx, this.station.liveOffset) : new Audio();
    if (!MOBILE) {
      // Opaque streams are silent through createMediaElementSource.
      media.crossOrigin = 'anonymous';
      media.preload = 'none';
    }
    const fail = (error) => {
      if (this.attempt !== media) return;
      this.release();
      if (error?.name === 'NotAllowedError' || graph.ctx.state !== 'running') {
        this.status = 'blocked';
        return;
      }
      this.status = 'retry';
      const seconds = Math.min(45, 2 ** Math.min(++this.failures, 6));
      this.timer = setTimeout(() => this.connect(), seconds * 1000);
    };
    const watch = (ms) => {
      clearTimeout(this.timer);
      this.timer = setTimeout(fail, ms);
    };
    let last = 0, lastSound = 0;
    media.onplaying = () => {
      if (this.attempt !== media) return;
      if (graph.ctx.state !== 'running') return fail();
      this.status = 'live';
      this.setLevel();
      watch(8000);
    };
    media.onwaiting = () => {
      if (this.attempt !== media || this.status === 'loading') return;
      this.status = 'loading';
      watch(8000);
    };
    media.ontimeupdate = () => {
      if (this.attempt !== media || this.status === 'loading' || media.currentTime <= last) return;
      last = media.currentTime;
      if (this.mix.hasSignal()) {
        lastSound = last;
        this.status = 'live';
        if (last > 6) this.failures = 0;
      } else if (last - lastSound > 6) {
        this.status = 'silent';
      }
      watch(8000);
    };
    media.onerror = media.onended = fail;
    try {
      this.mix = this.makeSpeakers(graph, media, this.rightHandDrive, this.station.trim);
      media.src = this.station.url;
      watch(15000);
      media.play().catch(fail);
    } catch (error) {
      fail(error);
    }
  }

  network(offline) {
    this.offline = offline;
    if (this.local) return;
    if (!this.car || this.status === 'parked' || this.status === 'blocked') return;
    if (offline) {
      this.release();
      this.status = 'retry';
    } else if (this.status === 'retry') this.connect();
  }

  visibility(hidden) {
    this.hidden = hidden;
    if (this.local) return this.local.visibility(hidden);
    if (hidden) this.release();
    else if (this.car && this.status !== 'parked' && this.status !== 'blocked') this.connect();
  }

  frame(driving, inside, camera, pedestrian, direction, door, room) {
    const source = this.car;
    if (!source || this.hidden) return;
    if ((driving && source !== driving) || source.mesh?.parent === null || source.mesh?.visible === false) {
      this.stop(true);
      return;
    }
    // Stop spending bandwidth out of earshot. Re-entering retunes to live.
    if (!driving && Math.hypot(source.x - pedestrian.x, source.z - pedestrian.z) >= RANGE) {
      // The club still uses this decoded Evropa 2 feed. Silence the car
      // speakers until the last listener releases it.
      if (this.mix?.club) {
        this.mix.place({ cabin: 0, outside: 0, cutoff: 1250, pan: 0 });
        return;
      }
      if (this.status !== 'parked') {
        this.release();
        this.status = 'parked';
      }
      return;
    }
    if (this.status === 'parked') {
      if (!driving) return;
      this.connect();
    }
    const cranking = source.ignition === 'cranking';
    if (this.cranking !== cranking) {
      this.cranking = cranking;
      this.setLevel();
    }
    if (!this.mix) return;
    const sound = placement(source, driving, inside, driving ? camera : pedestrian, direction, door);
    if (!driving && room?.club) {
      sound.outside *= room.gain;
      sound.cutoff = Math.min(sound.cutoff, room.hz);
    }
    this.mix.place(sound);
  }

  stop(immediate = false) {
    this.car = null;
    this.status = 'off';
    if (immediate) this.release();
    else this.fade(() => this.release());
  }
}
