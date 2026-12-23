import { frac } from './fuel.js';
import { makeThrustDrive, thrustStep } from './thrustdrive.js';
import { THRUST_KINDS } from './enginekinds.js';

// Track screen of the October prototype. Use the actual street map in the
// circuit slot. The demonstration read 5500 psi, the game stores a fraction.
// https://evxl.co/2026/10/16/tesla-roadster-interior-fixed-seat-thruster-gauge/
export function roadsterDisplay(g,car) {
  const local=makeThrustDrive(THRUST_KINDS.roadster.drive);
  const red='#ff453e', ink='#fff4ef', soft='#f38c80';
  function text(value,x,y,px,col=red,width=190){
    g.font='600 '+px+'px system-ui, sans-serif';
    g.fillStyle=col;
    g.save();
    g.translate(x,y);
    g.scale(1.30,1);
    g.fillText(String(value),0,0,width/1.30);
    g.restore();
  }
  function bar(x,y,width,t){
    g.fillStyle='#4b191e';
    g.fillRect(x,y,width,4);
    g.fillStyle=red;
    g.fillRect(x,y,Math.round(t*width),4);
  }
  return {
    step(dt,drive) {
      // The audio worklet is optional. During silent play use its same
      // valve model, keeping the last tank level across audio changes.
      if (drive?.tank != null) {
        local.tank=drive.tank;
        local.thrust=drive.thrust;
      } else {
        thrustStep(local,Math.abs(car.speed || 0),car.driveLoad || 0,dt);
      }
    },
    draw(speed,time,chart,radar,street,radio) {
      g.save();
      g.translate(512,0);
      g.fillStyle='#09080c';
      g.fillRect(0,0,512,224);
      if (car.ignition !== 'off') {
        if (chart) {
          g.drawImage(chart,238,30,260,163);
          g.globalCompositeOperation='multiply';
          g.fillStyle='#ff5349';
          g.fillRect(238,30,260,163);
          g.globalCompositeOperation='source-over';
        }
        g.fillStyle='#752328';
        for(const y of [26,196]) g.fillRect(13,y,486,1);
        g.fillRect(226,31,1,160);
        const reverse=car.speed<-.1;
        const gear=reverse ? 'R' : speed ? 'D' : 'P';
        for(const [i,key] of ['P','R','N','D'].entries()){
          if(gear===key) {
            g.fillStyle=red;
            g.fillRect(17+i*26,6,23,17);
          }
          text(key,28+i*26,15,16,gear===key?'#170809':soft);
        }
        text('ROADSTER',186,15,15);
        text(Math.round(frac(car)*100)+'%',392,15,16,ink);
        text(time,468,15,16);
        text(speed,114,73,78,ink,139);
        text('km/h',197,91,16,soft);
        const psi=Math.round(local.tank*5500/10)*10;
        text('THRUSTER',72,129,14,red,83);
        text(psi+' PSI',169,129,15,ink,96);
        bar(39,144,169,local.tank);
        text('THRUST',84,168,15);
        text(Math.round(local.thrust*100)+'%',166,168,16,ink);
        bar(39,182,169,local.thrust);
        const turn=radar?.waypoint && radar.nav?.nextTurn;
        const cue=turn && ['left','right'].includes(turn.dir) && turn.dist<1000
          ? (turn.dir==='left'?'↰ ':'↱ ')+Math.round(turn.dist)+' m' : '';
        text(cue || street || 'NAV',368,210,16,soft,245);
        text(radio ? radio.station.name+' '+radio.volume+'%' : 'TRACK MODE',120,210,15,red,192);
      }
      g.restore();
    }
  };
}
