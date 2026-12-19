export function makeHotelMix(ctx,master,assets,talk){
 const sr=24000,bank={"air":[[0,107640,"vent"]],"night":[[107640,155640,"night"]],"motor":[[263280,216000,"fridge"]],"car":[[479280,204000,"traffic"],[683280,192000,"farcar"]],"bell":[[875280,57600,"bell"]],"open":[[932880,26400,"door"]],"close":[[959280,44640,"door"]],"silk":[[1003920,16560,"cloth"],[1020480,19920,"cloth"],[1040400,22801,"cloth"],[1063201,21840,"cloth"]],"paving":[[1085041,8519,"steps"],[1093560,8520,"steps"],[1102080,8520,"steps"],[1110600,8520,"steps"],[1119120,8520,"steps"],[1127640,8520,"steps"],[1136160,8520,"steps"],[1144680,8520,"steps"]],"step":[[1153200,9216,"carpet"],[1162416,9216,"carpet"],[1171632,9217,"carpet"],[1180849,9217,"carpet"],[1190066,9216,"carpet"],[1199282,9216,"carpet"],[1208498,9216,"carpet"],[1217714,9216,"carpet"]],"pad":[[1226930,17953,"bed"],[1244883,17952,"bed"],[1262835,17952,"bed"]],"hit":[[1280787,5304,"contact"],[1286091,5304,"contact"],[1291395,5304,"contact"],[1296699,5303,"contact"],[1302002,5304,"contact"],[1307306,5304,"contact"],[1312610,5304,"contact"],[1317914,5304,"contact"]],"palm":[[1323218,6409,"palm"],[1329627,6408,"palm"],[1336035,6407,"palm"],[1342442,6408,"palm"]],"soft":[[1348850,36000,"soft"],[1384850,26640,"soft"],[1411490,37680,"soft"],[1449170,44160,"soft"],[1493330,42960,"soft"],[1536290,27119,"intense"],[1563409,26400,"intense"]],"warm":[[1589809,25560,"intense"],[1615369,23832,"intense"],[1639201,27840,"intense"],[1667041,35040,"intense"],[1702081,26400,"intense"],[1728481,37680,"warm"],[1766161,20280,"warm"],[1786441,40080,"warm"]],"full":[[1826521,36240,"intense"],[1862761,44400,"intense"],[1907161,28080,"intense"],[1935241,56160,"intense"],[1991401,32376,"rise"],[2023777,24216,"rise"],[2047993,26185,"rise"],[2074178,38064,"rise"],[2112242,31800,"rise"],[2144042,45216,"rise"],[2189258,34080,"rise"]],"inhale":[[2223338,14304,"breath"],[2237642,21336,"breath"],[2258978,13560,"intense"],[2272538,14040,"intense"],[2286578,21360,"intense"],[2307938,12889,"rise"],[2320827,8016,"rise"],[2328843,10344,"rise"],[2339187,14472,"rise"]],"exhale":[[2353659,38137,"breath"],[2391796,31920,"breath"],[2423716,34152,"soft"],[2457868,38881,"soft"]],"reaction":[[2496749,20208,"react"],[2516957,28968,"react"],[2545925,25584,"react"]],"slowIn":[[2571509,24000,"delicate+glide+tiny"],[2619509,24000,"delicate+glide+tiny"],[2667509,24000,"delicate+glide+tiny"],[2715509,24000,"delicate+glide+tiny"],[2763509,24000,"delicate+glide+tiny"],[2811509,24000,"delicate+glide+tiny"],[2859509,24000,"delicate+glide+tiny"],[2907509,24000,"delicate+glide+tiny"],[2955509,24000,"delicate+glide+tiny"],[3003509,24000,"delicate+glide+tiny"],[3051509,24000,"delicate+glide+tiny"],[3099509,24000,"delicate+glide+tiny"]],"slowOut":[[2595509,24000,"delicate+glide+tiny"],[2643509,24000,"delicate+glide+tiny"],[2691509,24000,"delicate+glide+tiny"],[2739509,24000,"delicate+glide+tiny"],[2787509,24000,"delicate+glide+tiny"],[2835509,24000,"delicate+glide+tiny"],[2883509,24000,"delicate+glide+tiny"],[2931509,24000,"delicate+glide+tiny"],[2979509,24000,"delicate+glide+tiny"],[3027509,24000,"delicate+glide+tiny"],[3075509,24000,"delicate+glide+tiny"],[3123509,24000,"delicate+glide+tiny"]],"mediumIn":[[3147509,12000,"delicate+glide+tiny"],[3171509,12000,"delicate+glide+tiny"],[3195509,12000,"delicate+glide+tiny"],[3219509,12000,"delicate+glide+tiny"],[3243509,12000,"delicate+glide+tiny"],[3267509,12000,"delicate+glide+tiny"],[3291509,12000,"delicate+glide+tiny"],[3315509,12000,"delicate+glide+tiny"],[3339509,12000,"delicate+glide+tiny"],[3363509,12000,"delicate+glide+tiny"],[3387509,12000,"delicate+glide+tiny"],[3411509,12000,"delicate+glide+tiny"]],"mediumOut":[[3159509,12000,"delicate+glide+tiny"],[3183509,12000,"delicate+glide+tiny"],[3207509,12000,"delicate+glide+tiny"],[3231509,12000,"delicate+glide+tiny"],[3255509,12000,"delicate+glide+tiny"],[3279509,12000,"delicate+glide+tiny"],[3303509,12000,"delicate+glide+tiny"],[3327509,12000,"delicate+glide+tiny"],[3351509,12000,"delicate+glide+tiny"],[3375509,12000,"delicate+glide+tiny"],[3399509,12000,"delicate+glide+tiny"],[3423509,12000,"delicate+glide+tiny"]],"fastIn":[[3435509,7680,"delicate+tiny"],[3450869,7680,"delicate+tiny"],[3466229,7680,"delicate+tiny"],[3481589,7680,"delicate+tiny"],[3496949,7680,"delicate+tiny"],[3512309,7680,"delicate+tiny"],[3527669,7680,"delicate+tiny"],[3543029,7680,"delicate+tiny"],[3558389,7680,"delicate+tiny"],[3573749,7680,"delicate+tiny"],[3589109,7680,"delicate+tiny"],[3604469,7680,"delicate+tiny"]],"fastOut":[[3443189,7680,"delicate+tiny"],[3458549,7680,"delicate+tiny"],[3473909,7680,"delicate+tiny"],[3489269,7680,"delicate+tiny"],[3504629,7680,"delicate+tiny"],[3519989,7680,"delicate+tiny"],[3535349,7680,"delicate+tiny"],[3550709,7680,"delicate+tiny"],[3566069,7680,"delicate+tiny"],[3581429,7680,"delicate+tiny"],[3596789,7680,"delicate+tiny"],[3612149,7680,"delicate+tiny"]]};
 const pcm=new Int16Array(assets.mix1);
 const audio=ctx.createBuffer(1,pcm.length,sr),mono=audio.getChannelData(0);
 for(let j=0;j<mono.length;j++)mono[j]=pcm[j]/32768;
 const cap=(v,l=0,h=1)=>Math.min(h,Math.max(l,v)),rnd=(l,h)=>l+(h-l)*Math.random();
 const active=new Set(),recent={};
 const pick=name=>{
  const count=bank[name].length;
  if(count===1)return 0;
  let queue=recent[name]||=[];
  const options=[];
  for(let i=0;i<count;i++)if(!queue.includes(i))options.push(i);
  const sel=options[Math.floor(Math.random()*options.length)];
  queue.push(sel);
  if(queue.length>Math.min(count-1,4))queue.shift();
  return sel;
 };
 const bus=dest=>{const b=ctx.createGain();b.connect(dest);return b};
 const streetFilter=ctx.createBiquadFilter();
 streetFilter.type='lowpass';streetFilter.Q.value=-4;
 streetFilter.frequency.value=8700;streetFilter.connect(master);
 const street=bus(streetFilter), hotel=bus(master);
 const loops={};
 for(const name of ['air','night']){
  const [offset,size]=bank[name][0];
  const b=ctx.createBuffer(1,size,sr);
  b.getChannelData(0).set(mono.subarray(offset,offset+size));
  loops[name]=b
 }
 let room=-1,carDue=0,fridgeDue=0,previous=null;
 let voiceEntry=null,nextWord=0,phrase=0,lastVoiceGroup='',nextGroup='';
 let pair=0,position=0;
 const order=[0,5,8,2,7,10,6,9,3,11,1,4,8,1,11,3,6,2,9,0,10,7,4,5];
 function play(tag,volume=1,rate=1,pan=0,delay=0,opts={}){
  const n=opts.which??pick(tag),[first,size]=bank[tag][n];
  const when=ctx.currentTime+delay,src=ctx.createBufferSource(),g=ctx.createGain();
  const loop=!!loops[tag],duration=size/sr,span=opts.length??duration;
  const start=opts.offset??0;
  let p=null;
  src.buffer=loop?loops[tag]:audio;src.loop=loop;
  src.playbackRate.value=rate;g.gain.value=volume;
  const dest=opts.bus||master;
  src.connect(g);
  if(ctx.createStereoPanner){
   p=ctx.createStereoPanner();p.pan.setValueAtTime(pan,when);
   if(opts.to!=null)p.pan.linearRampToValueAtTime(opts.to,when+span/rate);
   g.connect(p);p.connect(dest)
  }else g.connect(dest);
  if(opts.taper){
   const dur=span/rate,fade=Math.min(.025,dur*.1);
   g.gain.setValueAtTime(0,when);
   g.gain.linearRampToValueAtTime(volume,when+fade);
   g.gain.setValueAtTime(volume,when+dur-fade);
   g.gain.linearRampToValueAtTime(0,when+dur)
  }
  const cue={src,g,tag,n,when,first,size,rate,end:when+span/rate,group:opts.group||'foley'};
  active.add(cue);
  src.onended=()=>{active.delete(cue);src.disconnect();g.disconnect();if(p)p.disconnect()};
  if(loop)src.start(when,rnd(0,duration));
  else src.start(when,first/sr+start,span);
  return cue
 }
 function silence(predicate,ms=.027){
  const t=ctx.currentTime;
  for(const entry of active){
   if(!predicate(entry))continue;
   const level=entry.g.gain;
   if(level.cancelAndHoldAtTime)level.cancelAndHoldAtTime(t);
   else level.cancelScheduledValues(t);
   level.setTargetAtTime(0,t,ms*.18);
   try{entry.src.stop(t+ms)}catch{}
   active.delete(entry)
  }
 }
 function environment(indoor){
  const now=ctx.currentTime;
  const first=room<0;
  if(first){
   street.gain.value=.0001;hotel.gain.value=.0001;
   play('night',.067,1,-.04,0,{group:'ambient',bus:street});
   play('air',.065,1,.21,0,{group:'ambient',bus:hotel});
   carDue=now+rnd(1.0,2.7);fridgeDue=Infinity;
  }
  if(indoor>.7&&room<=.7){fridgeDue=now+rnd(3.1,6.1)}
  if(indoor<.3&&room>=.3)fridgeDue=Infinity;
  if(first||Math.abs(indoor-room)>.015||((indoor===1||indoor===0)&&room!==indoor)){
   room=indoor;
   street.gain.setTargetAtTime(1-.68*room,now,.31);
   hotel.gain.setTargetAtTime(room,now,.28);
   streetFilter.frequency.setTargetAtTime(9100*Math.pow(.145,room),now,.27);
  }
  if(now>=carDue){
   const dir=Math.random()<.5?-1:1;
   play('car',rnd(.204,.285),rnd(.915,1.055),-.59*dir,0,{group:'ambient',bus:street,to:.59*dir});
   carDue=now+rnd(21,46);
  }
  if(room>.7&&now>=fridgeDue){
   play('motor',rnd(.051,.067),rnd(.985,1.014),-.48,0,{group:'ambient',bus:hotel});
   fridgeDue=now+rnd(38,70);
  }
 }
 function voice(tag,volume,pan,delay=0){
  const now=ctx.currentTime;
  if(voiceEntry&&now<voiceEntry.end)silence(e=>e.group==='voice',.048);
  let which=pick(tag);
  // A few very quiet takes work in two different registers.
  if(voiceEntry&&bank[tag][which][2]===bank[voiceEntry.tag][voiceEntry.n][2]&&
     Math.abs(bank[tag][which][0]-voiceEntry.first)<sr*.1&&bank[tag].length>1)which=pick(tag);
  const pitch=tag==='soft'?1.017:tag==='warm'?1.006:1;
  voiceEntry=play(tag,volume*rnd(.91,1.06),pitch*rnd(.979,1.025),pan,delay,{group:'voice',which});
  lastVoiceGroup=tag;
  return voiceEntry.end
 }
 function gesture(){
  play('palm',.67,rnd(.93,1.012),.08);
  if(talk()?.speaking)return;
  nextWord=voice('reaction',.46,-.135,.069)+rnd(.28,.61);nextGroup=''
 }
 function phrasing(a,focus){
  if(talk()?.speaking)return;
  const now=ctx.currentTime,mode=a.mode;
  if(!nextWord)nextWord=now+.26;
  if(now<nextWord||(voiceEntry&&now<voiceEntry.end))return;
  const louder=mode===2;
  const expression=cap(.7*a.load+.3*a.drive);
  const volume=([.303,.373,.425][mode]+.069*expression)*focus;
  // Let a breath finish on its own time. Longer phrases span several movements.
  let tag=nextGroup;
  if(!tag){
   if(mode===0)tag=Math.random()<.72?'soft':'warm';
   else if(mode===1)tag=Math.random()<(phrase===0?.85:.57)?'warm':Math.random()<.61?'soft':'full';
   else tag=Math.random()<.83?'full':'warm';
   if(phrase%5===3&&!louder)tag='exhale';
   if(phrase%4===0&&louder)tag='full';
   if(phrase>0&&(tag==='warm'||tag==='soft')&&Math.random()<.60&&lastVoiceGroup!=='inhale'){
    nextGroup=tag;nextWord=voice('inhale',volume*.70,-.16)+rnd(.034,.12);return
   }
  }
  if(!nextGroup&&now-nextWord<.24&&Math.cos(a.phase)>.75)return;
  nextGroup='';
  nextWord=voice(tag,volume*(tag==='exhale'?.71:1),-.16)+
   (mode===0?rnd(.78,1.49):mode===1?rnd(.39,.92):rnd(.12,.42));
  phrase++;
 }
 function mouth(){
  if(!voiceEntry||voiceEntry.tag==='inhale')return 0;
  const delta=(ctx.currentTime-voiceEntry.when)*voiceEntry.rate;
  const k=Math.round(delta*sr);
  if(k<0||k>=voiceEntry.size)return 0;
  const lo=Math.max(0,k-1248),hi=Math.min(voiceEntry.size,k+1056);
  let energy=0;
  for(let j=lo;j<hi;j+=6){const v=mono[voiceEntry.first+j];energy+=v*v}
  return cap(3.8*Math.sqrt(energy*6/Math.max(1,hi-lo)))
 }
 function movement(back,mode,speed,proximity){
  if(!back)pair=order[position];
  const tag=['slow','medium','fast'][mode]+(back?'Out':'In');
  const half=5.3/([4,8,20][mode]*speed),width=bank[tag][pair][1]/sr;
  const rate=(mode===2?1.012:cap(Math.pow(speed,.32),.835,1.115))*rnd(.973,1.027);
  const center=half*((back?[.486,.511,.67]:[.407,.45,.306])[mode]+rnd(-.012,.012));
  const len=Math.min(width,half*(mode===2?back?1.19:.587:.89)*rate);
  const delay=Math.max(0,center-len/(2*rate));
  const volume=[.117,.127,.106][mode]*(.74+.26*proximity)*rnd(.94,1.06);
  play(tag,volume,rate,.055,delay,{which:pair,offset:(width-len)*.5,length:len,taper:true,group:'beat'});
  if(back)position=(position+1)%order.length
 }
 const turn=Math.PI*2;
 function film(a,speed,view){
  const {phase,mode}=a,proximity=view===2?1:view===3||view===4?.36:.68;
  phrasing(a,view===3?1.07:view===2?.81:.94);
  if(previous===null){previous=phase;return}
  const dist=(phase-previous+1000*turn)%turn;
  const crossed=p=>{const d=(p-previous+1000*turn)%turn;return d>.000001&&d<=dist+.000001&&dist<5.4};
  const intro=[.54,.035,.01][mode];
  if(crossed(intro))movement(false,mode,speed,proximity);
  if(crossed(Math.PI+intro))movement(true,mode,speed,proximity);
  if(mode===2&&crossed(2.78)){
   const energy=cap(.77+.115*a.drive+.052*a.load+.06*proximity);
   play('hit',.41*energy*rnd(.91,1.055),rnd(.955,1.03),.078,0,{group:'beat'})
  }
  previous=phase
 }
 function changeTempo(){previous=null;silence(e=>e.group==='beat');nextGroup=''}
 function clearScene(){silence(e=>e.group!=='ambient');previous=null;voiceEntry=null;nextWord=0;phrase=0;nextGroup='';lastVoiceGroup=''}
 function reset(){clearScene();silence(()=>true,.046);room=-1}
 return {environment,film,play,gesture,mouth,changeTempo,clearScene,reset,busy(){return !!voiceEntry&&ctx.currentTime<voiceEntry.end}}
}
export function makeHotelTalk({dialogue,assets,root,listen,playback,busForVoice}){
 const data=dialogue;
 const sampleRate=24000;
 const element=document.createElement('div');
 element.id='hotelLine';element.setAttribute('role','status');
 element.setAttribute('aria-live','polite');element.setAttribute('aria-atomic','true');
 element.lang='cs';element.hidden=true;
 const css=document.createElement('style');css.textContent=`
 #hotelLine{position:fixed;left:50%;transform:translateX(-50%);width:max-content;max-width:min(38em,88vw);
 box-sizing:border-box;pointer-events:none;z-index:4;background:rgba(23,12,32,.84);
 color:#fff9f0;font:500 clamp(16px,1.35vw,22px)/1.39 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
 text-shadow:0 1px 3px #160920;text-wrap:balance;text-align:center;padding:.39em .89em;border-radius:12px;
 bottom:max(104px,calc(85px + env(safe-area-inset-bottom)));box-shadow:0 3px 20px #11041a35;}
 #hotelLine[hidden],.suite:has(#choice:not([hidden]),#custom:not([hidden])) #hotelLine{display:none!important}
 @media(max-width:780px),(pointer:coarse){.suite.walking #hotelLine{bottom:calc(159px + env(safe-area-inset-bottom));max-width:92vw}}
 @media(max-width:570px){.suite:not(.walking) #hotelLine{bottom:calc(135px + env(safe-area-inset-bottom))}}
 @media(max-height:500px){#hotelLine,.suite.walking #hotelLine,.suite:not(.walking) #hotelLine{bottom:73px;max-width:60vw;font-size:15px}}
 `;
 root.append(css,element);
 let current=null,source=null,scheduled=null,pending=false,room=0,mode='',nextIn=0;
 const decks=[[],[]],last=[-1,-1];
 function shuffle(){
  const ids=[3,4,5,6];
  for(let n=ids.length-1;n>0;n--){
   const j=Math.floor(Math.random()*(n+1));
   [ids[j],ids[n]]=[ids[n],ids[j]];
  }
  if(ids[3]===last[room])[ids[0],ids[3]]=[ids[3],ids[0]];
  return ids;
 }
 function select(){
  if(mode==='film'){
   if(!decks[room].length)decks[room]=shuffle();
   // Prefer softer lines at slow tempo and a direct line in the fast mode.
   const order=decks[room],speed=playback().mode??1;
   let idx=order.length-1;
   if(speed!==1){
    const preferred=order.findIndex(i=>i!==last[room]&&(speed===2?i>4:i<5));
    if(preferred>=0)idx=preferred;
   }
   if(order[idx]===last[room]&&idx>0)idx--;
   last[room]=order.splice(idx,1)[0];
   return data[room][last[room]];
  }
  return data[room][{welcome:0,invite:1,cafe:2}[mode]];
 }
 function playable(clip,ctx){
  const pcm=new Int16Array(assets.voices,clip.offset,clip.samples);
  const buffer=ctx.createBuffer(1,pcm.length,sampleRate);
  const output=buffer.getChannelData(0);
  for(let n=0;n<pcm.length;n++)output[n]=pcm[n]/32768;
  return buffer;
 }
 function release(){
  if(!source)return;
  const {node,volume,ctx,start}=source;
  if(current)current.elapsed=Math.max(0,ctx.currentTime-start);
  const now=ctx.currentTime;
  volume.gain.cancelScheduledValues(now);
  volume.gain.setTargetAtTime(0,now,.004);
  try{node.stop(now+.023)}catch{}
  source=null;
 }
 function voice(bus){
  if(!current||!bus||source||current.elapsed>=current.clip.duration-.015)return;
  const {ctx,master}=bus,node=ctx.createBufferSource(),volume=ctx.createGain();
  node.buffer=playable(current.clip,ctx);
  node.connect(volume);volume.connect(master);
  node.onended=()=>{node.disconnect();volume.disconnect()};
  volume.gain.value=0;volume.gain.setTargetAtTime(mode==='film'?.61:.69,ctx.currentTime,.006);
  const start=ctx.currentTime-current.elapsed;
  node.start(0,current.elapsed);source={node,volume,ctx,start};
 }
 function stop(){
  release();current=null;mode='';scheduled=null;pending=false;
  element.hidden=true;element.textContent='';
 }
 function cue(kind,roomId){
  if(!['welcome','film','invite','cafe'].includes(kind))return;
  stop();mode=kind;room=roomId===1?1:0;
  nextIn=kind==='film'?4.2+Math.random()*1.7:kind==='cafe'?.64:.06;
  scheduled=true;
 }
 function isPaused(){
  return document.hidden||(mode==='film'&&!playback().running);
 }
 // Both partners derive the spoken line and the lip envelope from the
 // shared elapsed time. Only the local audio graph plays the samples.
 function sharedVoice(elapsed,bus) {
  const age=elapsed-4.5, slot=Math.floor(age/17);
  const clip=data[room][3+slot%4];
  const offset=age-slot*17;
  if(age<0 || offset>=clip.duration){
   if(current){release();current=null;element.hidden=true;element.textContent=''}
   pending=offset>16.6;
   return
  }
  if(current?.clip!==clip){
   release();current={clip,elapsed:offset};
   element.textContent=clip.text;element.hidden=false
  }
  pending=false;
  if(source && (!bus || Math.abs(source.ctx.currentTime-source.start-offset)>.15))release();
  current.elapsed=offset;
  if(!source && bus)voice(bus);
 }
 function tick(dt,elapsed){
  if(!mode)return;
  if(isPaused()){release();return}
  const bus=busForVoice();
  if(mode==='film' && Number.isFinite(elapsed))return sharedVoice(elapsed,bus);
  if(current){
   if(!bus&&source)release();
   if(source)current.elapsed=Math.max(0,source.ctx.currentTime-source.start);
   else current.elapsed+=dt;
   if(current.elapsed>=current.clip.duration){
    release();current=null;element.hidden=true;element.textContent='';
    if(mode==='film'){nextIn=11+Math.random()*10;scheduled=true}
    else mode='';
   }else if(!source&&bus)voice(bus);
   return;
  }
  if(!scheduled)return;
  nextIn-=dt;
  if(nextIn>0)return;
  // Reserve the next breath before starting speech. Existing breaths can finish.
  pending=true;
  if(bus?.busy)return;
  const clip=select();current={clip,elapsed:0};
  scheduled=false;pending=false;
  element.textContent=clip.text;element.hidden=false;
  voice(bus);
 }
 listen(document,'visibilitychange',()=>{if(document.hidden)release()});
 listen(window,'pagehide',release);
 return {cue,tick,stop,
  get speaking(){return !!current||pending},
  get mouth(){
   if(!current||isPaused())return 0;
   const i=current.elapsed*30,j=Math.floor(i),levels=current.clip.mouth;
   return ((levels[j]||0)*(1-i+j)+(levels[j+1]||0)*(i-j))/255;
  }
 };
}
