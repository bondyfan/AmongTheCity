import * as T from 'three';
import { START } from '../../server-city/races/course.js';
import { STATION_HOST } from '../welcome/station-meet.js';
import { climate, sampleClimate } from '../climate.js';
import { region } from '../regions.js';
import { climateTimeMs, skyTod } from '../worldclock.js';
import { todClock } from '../sky.js';
import { startCamera } from './start-camera.js';
import { INTRO_MS } from './start-timing.js';
import { arrivalClock, dissolve, ease, prepareArrival, raceLight, RACE_WEATHER } from './arrival.js';
import './arrival.css';

// One draw of tumbling paper in the colours of the station flags. Travel
// across the apron in world space, catching the sun on alternating faces.
function streamers(scene, ground, hostY, count) {
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1,1),
    new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.65}),count);
  const piece = new T.Object3D();
  const colors = [0xffedb5,0x24e6c6,0xffbb43,0xf4fbff,0xf33553].map(c=>new T.Color(c));
  for (let i=0;i<count;i++) mesh.setColorAt(i,colors[i%colors.length]);
  mesh.frustumCulled = false;
  mesh.name = 'dubina-wind';
  scene.add(mesh);
  return {
    update(t) {
      const leaving = t<.47;
      const p = leaving ? STATION_HOST : START;
      const sweep = leaving ? t/.31 : (t-.64)/.28;
      mesh.visible = sweep>0 && sweep<1;
      if (!mesh.visible) return;
      const size = ease(sweep,0,.24)*(1-ease(sweep,.68,1));
      for (let i=0;i<count;i++) {
        const phase = i*2.39996, cycle = sweep*9+phase;
        const depth = (i*37%113)/113;
        const u = sweep + .17*Math.sin(phase*3);
        const r = .55+depth*2.9;
        piece.position.set(p.x+6-10*u+r*Math.cos(cycle),
          (leaving ? hostY : ground)+2+10*(leaving ? sweep*sweep : (1-sweep)**2)+r*Math.sin(cycle),
          p.z+3*Math.sin(phase*1.7));
        piece.rotation.set(cycle*1.65,phase+t*10,cycle+.6*Math.sin(cycle*2));
        piece.scale.set(.046*size,.135*size,1);
        piece.updateMatrix();
        mesh.setMatrixAt(i,piece.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}

function crane(camera,ground) {
  const here = camera.position.clone(), facing = camera.quaternion.clone();
  const skyline = new T.Vector3(), bank = new T.Quaternion();
  const quarter = new T.Vector3(START.x+5.5,ground+1.68,START.z-4.1);
  const aim = new T.Vector3(START.x+.3,ground+.91,START.z);
  const lens = startCamera(camera);
  const end = new T.Vector3(), rotation = new T.Quaternion();
  return (t,car) => {
    if (t>.78) {
      // Sample the starter's actual first frame. Its lens adapts to portrait
      // phones and to the final, settled height of this particular car.
      lens(car,{intro:INTRO_MS,remaining:3000});
      end.copy(camera.position);
      rotation.copy(camera.quaternion);
    }
    // Rise vertically out of the parking aisle before crossing the east
    // wing. Clear the terminal canopy on its south side on the way down.
    // Ease across the skyline while the stationary traffic is reseeded.
    const pan = .45*ease(t,.15,.55)+.55*ease(t,.39,.84), turn = ease(t,.14,.58);
    const rise = ease(t,.04,.39)*(1-ease(t,.5,.84));
    const eye = camera.position.lerpVectors(here,quarter,pan);
    eye.z = here.z+(quarter.z-here.z)*turn;
    eye.y += 34*rise;
    skyline.set(eye.x-32,eye.y+5-14*ease(t,.29,.57),eye.z-8+13*turn);
    camera.lookAt(skyline);
    camera.rotateZ(.055*Math.sin(2*Math.PI*t)*rise);
    bank.copy(camera.quaternion);
    camera.lookAt(aim);
    camera.quaternion.slerp(bank,1-ease(t,.44,.7)).slerp(facing,1-ease(t,.015,.33));
    if (t>.78) {
      const push = ease(t,.78,1);
      eye.lerp(end,push);
      camera.quaternion.slerp(rotation,push);
    }
    camera.updateMatrixWorld();
  };
}

// A guest may be kilometres away. Continue the tilt through the sky while
// the streamer relocates, then take the same approach over the station.
function guestCamera(camera,world) {
  const origin=camera.position.clone(), rotation=camera.quaternion.clone();
  const up=new T.Quaternion().setFromEuler(new T.Euler(1.43,Math.PI/2,0,'YXZ'));
  let approach;
  return (t,car)=>{
    if (t<.47) {
      camera.position.copy(origin);
      camera.quaternion.slerpQuaternions(rotation,up,ease(t,.02,.36));
    } else {
      if (!approach) {
        const ground=world.walkY(START.x,START.z);
        camera.position.set(STATION_HOST.x,ground+3,STATION_HOST.z);
        approach=crane(camera,ground);
      }
      approach(t,car);
      camera.quaternion.slerp(up,1-ease(t,.47,.68));
    }
    camera.updateMatrixWorld();
  };
}

export function arrivalShot({scene, world, camera, buses, low, guest, move, prepare, activate, cancel, loadOrganizer, day}) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ground = !guest && world.walkY(START.x,START.z);
  const from = {...climate}, hour = skyTod();
  const to = sampleClimate(climateTimeMs(),region(),RACE_WEATHER);
  if (day) to.solar = day.solar;
  to.soilWet = 0;
  const frame = !reduced && (guest ? guestCamera(camera,world) : crane(camera,ground));
  const paper = !guest && !reduced && streamers(scene,ground,world.walkY(STATION_HOST.x,STATION_HOST.z),low ? 42 : 124);
  let starter,built,deadline;
  let organizer;
  // Bound the driver import by the same deadline as the map and buses.
  const opponentReady = loadOrganizer?.().then(run=>{ organizer=run; return !!run; });
  const data = guest ? world.city.ensureTiles(START.x,START.z).then(()=>prepareArrival(world.city,buses))
    : prepareArrival(world.city,buses,opponentReady);
  const clock = arrivalClock(reduced,data,ranked=>activate(ranked,starter,organizer));
  const title = document.createElement('div'), label = document.createElement('small');
  const time = document.createElement('strong');
  title.className = 'db-arrival';
  title.setAttribute('aria-hidden','true');
  title.append(label,time);
  document.body.append(title);
  document.body.classList.add('db-arriving');
  const key = e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.stopImmediatePropagation();
    if (e.key==='Escape' && !e.repeat) cancel();
  };
  window.addEventListener('keydown',key,true);
  return {
    get hour() { return day?.hour ?? raceLight(hour,clock.t,reduced); },
    step(seconds, ready) {
      const settled=!guest || !!built?.();
      if (!settled && performance.now()>deadline) throw Error('Start se nenačetl.');
      const done = clock.step(seconds,ready,settled);
      if (guest && !built && clock.t>=.36) {
        built=move();
        deadline=performance.now()+30000;
      }
      if (!starter && clock.t>=.27) starter = prepare();
      dissolve(climate,from,to,clock.t,reduced);
      return done;
    },
    compose(car,session) {
      const t = clock.t;
      if (t>.5) session?.showGrid();
      if (frame) frame(t,car);
      if (paper) paper.update(t);
      label.textContent = clock.waiting ? 'Příprava závodu' : day || t<.6 ? 'Pardubice' : 'Pondělí  /  Léto';
      time.textContent = reduced && !day ? '12:00' : todClock(this.hour);
      title.style.opacity = clock.waiting ? 1 : ease(t,.06,.19)*(1-ease(t,.91,1));
    },
    dispose() {
      window.removeEventListener('keydown',key,true);
      document.body.classList.remove('db-arriving');
      title.remove();
      if (paper) paper.dispose();
    },
  };
}
