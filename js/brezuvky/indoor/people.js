import { tod } from '../../worldclock.js';
import { makeNightBar } from './night-bar.js';
import { makeFloor } from './parket/floor.js';
import { makeGuests } from './parket/guests.js';
import { makeStage } from './parket/stage.js';

export function nightProgram(day) {
  return day>=23/24 || day<4/24;
}

export function people(k) {
  const bar=makeNightBar(k);
  const floor=makeFloor(k);
  const stage=makeStage(k);
  const guests=makeGuests(k);
  let disposed=false;
  return {
    step(t,player) {
      if(disposed)return;
      const {x,y=0,z}=player;
      const gallery=x>=16.3 && z>=-3.2;
      const near=x>=-7 && x<=29 && z>=-12 && z<=10.55 && (y<2.42 || gallery);
      // Read the HUD clock once, independently of the animation phase and sky.
      const day=tod(),show=nightProgram(day);
      const beats=t*112/60;
      bar.step(t,player,show);
      stage.step(beats,show && near,day>=1.5/24 && day<4/24);
      guests.step(t,player,beats,show,near);
    },
    dispose() {
      if(disposed)return;
      disposed=true;
      guests.dispose();
      floor.dispose();
      stage.dispose();
      bar.dispose();
    }
  };
}
