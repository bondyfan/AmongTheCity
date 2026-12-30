// One local DOM and Web Audio fixture. No save, city, accounts or leaderboard.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { lines } from '../js/welcome/kuba/dialogue.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const ids=['challenge','free','bet','broke','loss','lossFree','draw','forfeit','forfeitFree','retryFree'];
const errors=[];
let server,browser,page;
try {
  server=await createServer({server:{host:'127.0.0.1',port:5493,watch:null,hmr:false},
    optimizeDeps:{noDiscovery:true},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const request=route.request();
    if (request.url()===url) return route.fulfill({contentType:'text/html',body:
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/style.css">'+
      '<link rel="stylesheet" href="/js/race/style.css"><link rel="stylesheet" href="/js/race/organizer-offer.css">'+
      '<link rel="stylesheet" href="/js/race/organizer-finale.css"><body><button>Audio</button></body>'});
    if (request.method()==='GET' && request.url().startsWith(url)) return route.continue();
    errors.push(request.url());
    return route.abort();
  });
  await page.goto(url);
  await page.evaluate(async ids=>{
    const {organizerOffer}=await import('/js/race/organizer-offer.js');
    const {finalePanel}=await import('/js/race/organizer-panel.js');
    const {startAudio}=await import('/js/race/start-audio.js');
    const {celebrationSound,SPEAK}=await import('/js/race/organizer-audio.js');
    const {initAudio,cachedSound,audioGraph,warmSounds}=await import('/js/audio.js');
    const {getSettings}=await import('/js/settings.js');
    const {speak,warmSpeech,isSpeaking}=await import('/js/welcome/kuba/speech.js');
    window.settings=getSettings();
    Object.assign(settings,{chatVoice:true,volume:.6});
    const bank=[...ids,'thanks','count','respect'];
    const buffer=id=>cachedSound('dubina/mise/'+id);
    window.ready=()=>!!audioGraph() && bank.every(buffer);
    document.querySelector('button').onclick=()=>{
      initAudio();
      warmSpeech(...ids,'thanks');
      warmSounds(['dubina/mise/count','dubina/mise/respect','dubina/fans','paper_exchange']);
    };
    window.sounds=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(at,offset,duration) {
      const id=bank.find(id=>this.buffer===buffer(id));
      if (id) sounds.push([id,offset,duration]);
      else if (Math.abs(this.buffer.duration-.28)<.001) sounds.push(['cap']);
      return start.apply(this,arguments);
    };
    window.isSpeaking=isSpeaking;
    window.actions=[];
    window.ask=(mission,money)=>{
      window.balance=money;
      window.offer=organizerOffer({mission,money:()=>balance,
        start(choice) { actions.push(choice.organizerBet); return true; },
        otherRaces() { actions.push('other'); }});
    };
    window.kuba=()=>speak('thanks',{caption:(_,text)=>{window.thanks=text;}});
    window.finish=(outcome,stake,mission=true,balance=0)=>{
      window.receipt?.dispose();
      window.receipt=finalePanel({outcome,stake,balance,mission,delta:0},{
        retry(amount) { actions.push(['retry',amount]); return true; },
        leave() { actions.push('leave'); return true; },
      });
      receipt.show();
    };
    window.cues=(chatVoice,volume,paid)=>{
      Object.assign(settings,{chatVoice,volume});
      sounds.length=0;
      const sound=startAudio({});
      const at=audioGraph().ctx.currentTime+.1;
      sound.begin(at,3);
      for (let beat=3;beat>=0;beat--) sound.cue(beat,at+3-beat);
      sound.stop();
      const end=celebrationSound(paid);
      end.step(SPEAK);
      end.step(SPEAK+2.28);
      end.stop();
      return sounds;
    };
  },ids);
  await page.getByText('Audio',{exact:true}).click();
  await page.waitForFunction(()=>ready());
  const heard=async id=>page.waitForFunction(id=>sounds.at(-1)?.[0]===id,id);
  const silent=async()=>assert.equal(await page.evaluate(()=>isSpeaking()),false);
  const ask=(mission,balance)=>page.evaluate(args=>ask(...args),[mission,balance]);
  const quote=page.locator('.db-challenge');
  const accept=page.locator('.db-bet .db-primary');
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.evaluate(()=>{kuba();});
  await heard('thanks');
  await ask(true,700);
  await heard('challenge');
  assert.equal(await page.evaluate(()=>thanks),'');
  assert.ok(await accept.isEnabled());
  const top=(await accept.boundingBox()).y;
  for (const [,,words] of lines.challenge) {
    await page.waitForFunction(words=>document.querySelector('.db-challenge').textContent.includes(words),words);
    assert.equal((await accept.boundingBox()).y,top,'the wager button must stay in place');
  }
  await page.waitForFunction(()=>!isSpeaking());
  assert.match(await quote.textContent(),/výstřel/);
  await page.evaluate(()=>{window.balance=0; offer.refreshBalance();});
  await heard('free');
  await accept.click();
  await silent();
  await ask(false,50);
  await heard('bet');
  await page.locator('.db-bet-input').fill('12');
  assert.equal(await page.evaluate(()=>sounds.filter(([id])=>id==='bet').length),1);
  await button('Časovka, žebříček a přátelé').click();
  await silent();
  await ask(false,0);
  await heard('broke');
  assert.ok(await accept.isHidden());
  await page.keyboard.press('Escape');
  await silent();
  assert.deepEqual(await page.evaluate(()=>actions),[{stake:0,mission:true},'other']);
  const finish=(...args)=>page.evaluate(args=>finish(...args),args);
  for (const [outcome,stake,id] of [['loss',70,'loss'],['loss',0,'lossFree'],['draw',0,'draw'],
    ['forfeit',70,'forfeit'],['forfeit',0,'forfeitFree']]) {
    await finish(outcome,stake);
    await heard(id);
    assert.equal(await page.locator('.db-host-quote').textContent(),'„'+lines[id][0][2]+'“');
    await button('Hrát znovu').click();
    await heard('retryFree');
    await button('Zpět').click();
    await silent();
  }
  await button('Hrát znovu').click();
  await button('Jet bez sázky').click();
  await silent();
  assert.deepEqual(await page.evaluate(()=>actions.at(-1)),['retry',0]);
  await finish('loss',50,false,0);
  assert.ok(await button('Nová sázka').isHidden());
  await button('Odejít ze závodu').click();
  await silent();
  await finish('draw',50,false,100);
  await button('Nová sázka').click();
  await heard('bet');
  await page.evaluate(()=>receipt.dispose());
  await silent();
  await finish('cancel',0);
  await silent();
  await page.evaluate(()=>receipt.dispose());
  const played=await page.evaluate(()=>cues(true,.6,true));
  assert.deepEqual(played.filter(([id])=>id==='count'),[0,1,2,3].map(offset=>['count',offset,.75]));
  assert.equal(played.filter(([id])=>id==='cap').length,1);
  assert.equal(played.filter(([id])=>id==='respect').length,2);
  const free=await page.evaluate(()=>cues(true,.6,false));
  assert.ok(free.some(([id,offset])=>id==='respect' && offset>=4.69));
  assert.deepEqual(await page.evaluate(()=>cues(true,0,true)),[['cap']]);
  assert.deepEqual(await page.evaluate(()=>cues(false,.6,true)),[['cap']]);
  await ask(true,150);
  await page.waitForFunction(()=>document.querySelector('.db-challenge').textContent.includes('Dubinu'));
  await accept.click();
  await silent();
  assert.deepEqual(await page.evaluate(()=>sounds),[['cap']]);
  assert.deepEqual(errors,[]);
  console.log('PASS organizer speech: offers, timed captions, receipts, retries, countdown and both win endings.');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
