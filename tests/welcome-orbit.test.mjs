import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const {Group,PerspectiveCamera,Vector3} = await import('three');
const {createShot} = await import('../js/welcome/film/terminal/index.js');
const {lens} = await import('../js/welcome/film/lens.js');
const {shots} = await import('../js/welcome/film/cut.js');
const paint = new Proxy({}, {get:(_,key)=>key==='measureText' ? ()=>({width:200}) : ()=>{}});
globalThis.document ??= {createElement:()=>({getContext:()=>paint})};

const player = Object.freeze({pos:Object.freeze({x:25,z:-122}),heading:0,y:221});
const loanCar = Object.freeze({x:27.298,z:-119.702,heading:-Math.PI/4});
const stop = x=>Object.freeze({x,z:-131.46,kind:'bus',speed:0,len:11});
const ground = ()=>221;
const degrees = 180/Math.PI;

function measure({cars=[],dx=0,mobile=false,reduced=false,service=null}) {
  const root = new Group();
  const ctx = {player,loanCar,traffic:{cars:service ? [...cars,service] : cars}};
  const shot = createShot({ctx,root,ground,mobile,reduced});
  const camera = new PerspectiveCamera(55,mobile ? 390/844 : 16/9,.5,1000);
  camera.position.set(25,224.585,-117.168);
  camera.lookAt(25,222.5,-122);
  const rig = lens(camera);
  const bus = root.getObjectByName('terminal-bus');
  const begin = dx ? 5.72 : 5.32;
  const samples = [];
  let prev, approachTurn=0, approachSpeed=0;
  try {
    assert.equal(bus?.parent.position.x ?? null,dx);
    for (let i=0;i<=567;i++) {
      const t = i/60;
      if (service?.speed) {
        service.x = 15.7+service.speed*(t-4.9);
        service.z = -124.46+.016*(service.x-15.7);
      }
      rig.restore();
      const view = shot.sample(t);
      rig.frame(view,shots.at(-1).start+t);
      const {x,y,z}=camera.position;
      const h=y-player.y;
      if (bus) {
        const centre=bus.getWorldPosition(new Vector3());
        assert.ok(Math.abs(centre.x-x)>5.65 || Math.abs(centre.z-z)>1.45 || h>3.5,'bus at '+t);
      }
      for (const c of ctx.traffic.cars)
        assert.ok(Math.abs(c.x-x)>5.65 || Math.abs(c.z-z)>1.45 || h>3.5,'traffic at '+t);
      assert.ok(Math.hypot(x-22.1,z+135.3)>.27,'timetable at '+t);
      assert.ok(x<29.8 || z< -118.5,'shelter at '+t);
      if (prev && t<begin) {
        approachTurn=Math.max(approachTurn,camera.quaternion.angleTo(prev.q)*60*degrees);
        approachSpeed=Math.max(approachSpeed,camera.position.distanceTo(prev.eye)*60);
      }
      prev={eye:camera.position.clone(),q:camera.quaternion.clone()};
      if (t<begin) continue;
      const yaw = Math.atan2(25-x,-122-z)*degrees;
      const radius = Math.hypot(x-25,z+122);
      const face = Math.hypot(radius,h-1.65);
      const q = camera.quaternion.clone();
      const last = samples.at(-1);
      const angle = yaw < -90 ? yaw+360 : yaw;
      const delta = last ? angle-last.angle : 0;
      const speed = last ? camera.position.distanceTo(last.eye)*60 : 0;
      const turn = last ? q.angleTo(last.q)*60*degrees : 0;
      samples.push({angle,radius,face,q,eye:camera.position.clone(),turn,speed});
      assert.ok(delta>=-1e-6 && delta<1.6,'orbit direction at '+t+' '+delta);
      assert.ok(face>2.55 && h>2.2,'foreground at '+t);
      if (t>=8.5) assert.ok(Math.abs(x-25)<1e-6 && z>-117.2,'handoff at '+t);
      for (const height of [0,1.86]) {
        const v=new Vector3(25,player.y+height,-122).project(camera);
        assert.ok(Math.max(Math.abs(v.x),Math.abs(v.y))<1 && v.z<1,'framing at '+t+' '+JSON.stringify(v));
      }
    }
    const sweep = samples.at(-1).angle-samples[0].angle;
    const minFace=Math.min(...samples.map(s=>s.face));
    const turn=Math.max(...samples.map(s=>s.turn));
    const speed=Math.max(...samples.map(s=>s.speed));
    console.log({dx,mobile,reduced,sweep,minFace,turn,speed,approachTurn,approachSpeed});
    assert.ok(sweep>(reduced ? 150 : 175) && sweep<195);
    assert.ok(turn<130 && speed<12);
    return turn;
  } finally { rig.restore(); shot.dispose(); }
}

test('both alternate berths and a fully occupied island still join the walking camera',()=>{
  measure({cars:[stop(29)],dx:19,mobile:true});
  measure({cars:[stop(36)],dx:-18});
  measure({cars:[stop(29),stop(48)],dx:null});
});

test('the 606 can cross the orbit or stop at the kerb without a lens collision',()=>{
  measure({service:{...stop(25),z:-124.3}});
  measure({service:{...stop(25),z:-124.3},mobile:true,cars:[stop(29)],dx:19});
  measure({service:{...stop(0),z:-124.7,speed:5},mobile:true,cars:[stop(29)],dx:19});
});

test('reduced motion shortens the sweep and slows the turn',()=>{
  const normal=measure({});
  assert.ok(measure({reduced:true})<normal);
});
