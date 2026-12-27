// DOG_YARD_ONLY=guard CAPTURE_DIR=... with the gated dog-interactions-browser.mjs.
// Two existing gardens on opposite sides of the same road. No injected dogs,
// damage, simulation ticks or manual signals. Walk in and out using game input.
import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {wavBytes} from '../dev/render-car-audio.mjs';

// Tee the game's own destination connections, including cabin filters and
// volume. The observer produces silence and never records system audio.
export async function observeMix(page) {
  await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect;
    const outputs=new WeakMap();
    AudioNode.prototype.connect=function(node,...args) {
      if (node===this.context.destination) {
        if (!outputs.has(this.context)) outputs.set(this.context,this.context.createGain());
        connect.call(this,outputs.get(this.context));
      }
      return connect.call(this,node,...args);
    };
    window.recordMix=async ctx=>{
      AudioNode.prototype.connect=connect;
      const code=`registerProcessor('yard-mix',class extends AudioWorkletProcessor {
        constructor() {
          super();
          this.port.onmessage=()=>{
            this.t=currentTime;
            this.i=0;
            this.channels=[new Float32Array(sampleRate*3),new Float32Array(sampleRate*3)];
          };
        }
        process([input],[out]) {
          if (!this.channels) return true;
          const n=Math.min(out[0].length,this.channels[0].length-this.i);
          for (let c=0;c<2;c++) {
            const source=input[c]||input[0];
            if (source) this.channels[c].set(source.subarray(0,n),this.i);
          }
          this.i+=n;
          if (this.i===this.channels[0].length) {
            this.port.postMessage({t:this.t,channels:this.channels});
            this.channels=null;
          }
          return true;
        }
      });`;
      const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      const tap=new AudioWorkletNode(ctx,'yard-mix',{channelCount:2,channelCountMode:'explicit'});
      outputs.get(ctx).connect(tap).connect(ctx.destination);
      return ()=>new Promise(resolve=>{
        tap.port.onmessage=({data})=>resolve({t:data.t,sr:ctx.sampleRate,channels:data.channels.map(c=>Array.from(c))});
        tap.port.postMessage(true);
      });
    };
  });
}

export async function checkGuard(page) {
  const dir=process.env.CAPTURE_DIR;
  if (dir) await mkdir(dir,{recursive:true});
  const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:85000});
  const api=await page.evaluate(async()=>{
    const device=checkGPU();
    const {world,player,life:{dogs}}=__atc;
    const {yardDepth}=await import('/js/dog-yard-path.js');
    const {overrideTod,overrideSky}=await import('/js/worldclock.js');
    const {audioGraph,spatialState,cachedSound}=await import('/js/audio.js');
    if (!audioGraph() || dogs!==world.dogs) throw Error('Game sound or dog system missing');
    const record=await window.recordMix?.(audioGraph().ctx);
    const events=[], samples=[], play=dogs.env.sound;
    const place=({x,z})=>{
      Object.assign(player.pos,{x,z});
      player.y=world.walkY(x,z);
    };
    const time=h=>{overrideTod(h/24);overrideSky(h/24);};
    const depth=d=>yardDepth(d.yard.ring,player.pos.x,player.pos.z);
    const observe=d=>({
      t:dogs.now,hour:dogs.env.hourOf(),id:d.id,hp:__atc.vitals.hp(),mode:d.mode,
      player:[player.pos.x,player.pos.z],depth:depth(d),dog:[d.x,d.z],
      dogDepth:yardDepth(d.yard.ring,d.x,d.z),gap:Math.hypot(d.x-player.pos.x,d.z-player.pos.z),
    });
    dogs.env.sound=(d,kind)=>{
      if (!d.yard || !d.atFence) return play(d,kind);
      // Observe the actual buffer handed to Web Audio for this cue only.
      const ctx=audioGraph().ctx, create=ctx.createBufferSource;
      let source,played;
      ctx.createBufferSource=()=>source=create.call(ctx);
      try { played=play(d,kind); } finally { delete ctx.createBufferSource; }
      const voice=spatialState().findLast(v=>v.x===d.x && v.z===d.z);
      const take=['deep','high'].map(size=>'dog_watch_'+size+'_'+(d.lastCall+1))
        .find(name=>source?.buffer && cachedSound(name)===source.buffer);
      const event={...observe(d),kind,played,level:voice?.level,pan:voice?.pan,variant:d.lastCall,
        rate:source?.playbackRate.value,context:ctx.state,take,audioTime:ctx.currentTime,master:audioGraph().master.gain.value};
      events.push(event);
      if (played && source?.buffer && samples.length<18) {
        samples.push({event,buffer:source.buffer});
      }
      return played;
    };
    const x=901.6,z=-3890;
    await world.city.ensureTiles(x,z);
    world.terrain.ensure?.(x,z);
    time(10);
    place({x,z});
    window.guardTest={time,place,depth,observe,events,samples,yardDepth,record};
    return {api:__atc.graphicsApi,device:device.constructor.name,vendor:device.adapterInfo.vendor,
      architecture:device.adapterInfo.architecture};
  });
  const steps=[],sites=[];
  const snap=async name=>{
    const row=await page.evaluate(async()=>{
      await checkGPU().queue.onSubmittedWorkDone();
      const {observe,d}=guardTest;
      return {...observe(d),visible:__atc.life.dogs.visible.includes(d)};
    });
    row.name=name;
    steps.push(row);
    console.log(name,JSON.stringify(row));
    assert.ok(row.visible && row.dogDepth>0);
    if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:90});
    return row;
  };
  const walk=async offset=>{
    await page.evaluate(async offset=>{
      checkGPU();
      const {input:{touch},player,cam}=__atc;
      const goal=guardTest.point(offset);
      const deadline=performance.now()+24000;
      try {
        while (true) {
          const dx=goal.x-player.pos.x,dz=goal.z-player.pos.z,r=Math.hypot(dx,dz);
          if (r<.18) break;
          if (performance.now()>deadline) throw Error('Gate blocked '+JSON.stringify({goal,pos:player.pos}));
          const yaw=cam().camYaw,c=Math.cos(yaw),s=Math.sin(yaw);
          const scale=Math.min(1,r*1.6)/r;
          Object.assign(touch,{active:true,mx:(dx*c-dz*s)*scale,mz:(dx*s+dz*c)*scale});
          await new Promise(requestAnimationFrame);
        }
      } finally { Object.assign(touch,{active:false,mx:0,mz:0}); }
    },offset);
  };
  const elapsed=async seconds=>{
    const until=await page.evaluate(seconds=>__atc.life.dogs.now+seconds,seconds);
    await wait(until=>!!checkGPU() && __atc.life.dogs.now>=until,until);
  };
  try {
    for (const [id,label,attack] of [[141566821,'calm',false],[141563914,'attack',true]]) {
      await wait(id=>!!checkGPU() && __atc.life.dogs.visible.some(d=>d.id==='cz/garden/'+id),id);
      const site=await page.evaluate(id=>{
        checkGPU();
        const {life:{dogs},world,cam,input}=__atc;
        const {plan,parts}=world.gardens.live.get(id);
        const d=dogs.yards.get(plan.yard.id);
        const {a,b,normal:n}=plan.openings.find(g=>g.front);
        const point=offset=>({x:(a.x+b.x)*.5+n.x*offset,z:(a.z+b.z)*.5+n.z*offset});
        // Verify a physical panel in daylight as well as the open gate at night.
        // Parked cars can prevent standing directly in front of some panels.
        let panel;
        for (const piece of parts) {
          if (piece.broken || !['wood','iron'].includes(piece.kind)) continue;
          const {a,b}=piece, len=Math.hypot(a.x-b.x,a.z-b.z);
          const x=(a.x+b.x)*.5,z=(a.z+b.z)*.5;
          const nx=(a.z-b.z)/len,nz=(b.x-a.x)/len;
          const p={x:x+nx*1.98,z:z+nz*1.98};
          if (Math.abs(guardTest.yardDepth(d.yard.ring,p.x,p.z)+1.98)>.001 ||
              !world.gardens.contacts.collide({x,z},.05)) continue;
          const y=world.walkY(p.x,p.z);
          if (world.collide({...p},.46,{interior:true,yLo:y+.03,yHi:y+1.6,aboveY:y+.3})) continue;
          panel={p,x,z,nx,nz,kind:piece.kind};
          if (nx*n.x+nz*n.z>.99) break;
        }
        if (!panel) throw Error('No accessible panel');
        const face=(x,z)=>{
          const sens=input.locked ? .0026 : .004;
          input.dragX+=(cam().camYaw-Math.atan2(x,z))/sens;
          input.dragY+=(.47-cam().camPitch)/sens;
        };
        Object.assign(guardTest,{d,point,panel,n,face});
        guardTest.time(10);
        guardTest.place(point(3.2));
        return {id:d.id,breed:d.breed.key,attack:d.aggressive,gate:[a,b],panel};
      },id);
      sites.push(site);
      console.log('Site',site);
      assert.equal(site.attack,attack);
      for (const hour of [10,23]) {
        await page.evaluate(h=>{guardTest.time(h);guardTest.place(guardTest.point(3.2));},hour);
        await elapsed(.9);
        if (dir) {
          await page.evaluate(()=>{checkGPU();guardTest.mix=guardTest.record();});
          await page.waitForTimeout(500);
        }
        const start=await page.evaluate(hour=>{
          checkGPU();
          const {events,d,observe,place,point,panel,n,face}=guardTest;
          const before=observe(d);
          if (hour===10) { face(panel.nx,panel.nz); place(panel.p); }
          else { face(n.x,n.z); place(point(1.98)); }
          return {before,count:events.length};
        },hour);
        assert.ok(start.before.depth<-2.55);
        await elapsed(1.8);
        const row=await snap(label+'-'+hour);
        const warnings=await page.evaluate(n=>guardTest.events.slice(n).filter(e=>e.id===guardTest.d.id && e.played),start.count);
        if (dir) {
          const {channels,sr,t}=await page.evaluate(()=>guardTest.mix);
          row.mixStart=t;
          await writeFile(join(dir,label+'-'+hour+'-mix.wav'),wavBytes(channels,sr));
          assert.ok(channels.some(a=>a.some(x=>Math.abs(x)>.01)));
        }
        assert.equal(warnings.length,2,JSON.stringify(warnings));
        assert.ok(warnings.every(w=>w.level>0 && w.context==='running' && w.kind==='yard' && w.take));
        assert.notEqual(warnings[0].take,warnings[1].take);
        assert.ok(Math.abs(row.depth+1.98)<.06 && row.hour===hour && row.hp===start.before.hp);
      }
      await page.evaluate(()=>guardTest.time(11));
      await walk(-3.3);
      const entry=await snap(label+'-entry');
      assert.ok(entry.depth>0);
      if (attack) await wait(hp=>!!checkGPU() && __atc.vitals.hp()<hp,entry.hp);
      else await elapsed(8);
      const inside=await snap(label+'-inside');
      assert.equal(entry.hp-inside.hp,attack?14:0);
      assert.equal(inside.mode,attack?'chase':'circle');
      await walk(3.2);
      const left=await snap(label+'-left');
      assert.ok(left.depth<-2.55 && !['circle','chase'].includes(left.mode));
      await elapsed(2);
      const after=await page.evaluate(()=>guardTest.observe(guardTest.d));
      assert.equal(after.hp,left.hp);
      await wait(()=>!!checkGPU() && guardTest.d.mode==='patrol');
      const home=await snap(label+'-home');
      assert.equal(home.hp,left.hp);
      const calls=await page.evaluate(()=>guardTest.events.filter(e=>e.id===guardTest.d.id && e.played));
      assert.ok(calls.filter(e=>e.depth>0 && e.kind==='yard').length>=2);
      assert.ok(calls.every(e=>e.dogDepth>0 && (e.kind!=='bite' || e.depth>0)));
    }
  } finally {
    const data=await page.evaluate(()=>{
      checkGPU();
      return {events:guardTest.events,samples:guardTest.samples.map(({event,buffer})=>
        ({event,rate:buffer.sampleRate,a:Array.from(buffer.getChannelData(0))}))};
    });
    console.log('Events',JSON.stringify(data.events));
    if (dir) {
      await writeFile(join(dir,'guard.json'),JSON.stringify({api,sites,steps,events:data.events},null,2));
      for (const label of ['calm','attack']) {
        const sample=data.samples.find(s=>s.event.id===steps.find(r=>r.name.startsWith(label))?.id);
        if (sample) await writeFile(join(dir,label+'-bark.wav'),wavBytes([sample.a],sample.rate));
      }
    }
  }
}
