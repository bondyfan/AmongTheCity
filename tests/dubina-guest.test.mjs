import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guestConsent,incoming,sameDuel} from '../js/race/guest-consent.js';
import {startVisit,resumeVisit,hasWelcomeRace,returnToWelcome,welcomeRoute} from '../js/welcome/return.js';
import {useSaves} from '../js/account-saves.js';
import {blank,browserStore,FREE_SAVE_KEY} from '../js/savegame.js';

function fixture() {
  const invite={id:'one',from:'f',to:'me',name:'Test',expiresAt:20000};
  const state={uid:'me',connected:true,rider:'a',match:null,invite};
  const match={id:'one',uid:'f',name:'Test',role:'guest'};
  const reply=Promise.withResolvers(),actions=[],starts=[];
  const channel={socialState:()=>state,serverNow:()=>1000,
    socialAction(action,{id}) {
      actions.push([action,id]);
      return action==='acceptInvite'?reply.promise:Promise.resolve();
    }};
  const guest=guestConsent(channel,{available:()=>true,notice:()=>{},
    launch:c=>{starts.push(c);return true;}});
  const choice={name:'Local',soundtrack:Promise.resolve(null),personal:Promise.resolve(null)};
  return {invite,match,state,reply,starts,actions,guest,choice,accept:()=>guest.accept('one',null,()=>choice)};
}

for (const replyFirst of [true,false]) test('guest waits for both consent and match, replyFirst='+replyFirst,async()=>{
  const {state,match,reply,starts,actions,guest,choice,accept}=fixture();
  guest.check();
  assert.ok(accept());
  assert.equal(accept(),false);
  if (replyFirst) {reply.resolve();await reply.promise;}
  else {state.match=match;guest.check();}
  assert.equal(starts.length,0);
  state.match=match;
  reply.resolve();
  await reply.promise;
  guest.check();guest.check();
  assert.deepEqual(actions,[['acceptInvite','one']]);
  assert.equal(starts.length,1);
  assert.equal(starts[0].live,match);
  assert.equal(starts[0].soundtrack,choice.soundtrack);
  assert.equal(starts[0].personal,choice.personal);
  assert.ok(sameDuel(state,'me',match));
  assert.ok(!sameDuel(state,'other',match));
});

for (const how of ['uid','rider','cancel','disconnect','host','left','stale','dismiss','timeout'])
  test('no automatic start on '+how,async()=>{
    const {state,match,reply,starts,guest,accept}=fixture();
    assert.ok(accept());
    state.match={...match};
    if (how==='uid') state.uid='other';
    if (how==='rider') state.rider='b';
    if (how==='cancel') state.match=state.invite=null;
    if (how==='disconnect') state.connected=false;
    if (how==='host') state.match.role='host';
    if (how==='left') guest.left('one');
    if (how==='stale') state.match.id='two';
    if (how==='dismiss') guest.close();
    if (how==='timeout') reply.reject(Error('timeout'));
    guest.check();
    Object.assign(state,{uid:'me',rider:'a',connected:true,match});
    reply.resolve();
    await reply.promise.catch(()=>{});
    guest.check();
    assert.deepEqual(starts,[]);
  });

test('only an unexpired invitation addressed to this player is actionable',()=>{
  const {state,guest,actions,match,starts}=fixture();
  assert.equal(incoming(state,20000),null);
  assert.equal(incoming({...state,uid:'f'},1000),null);
  assert.ok(guest.decline('one'));
  state.match=match;
  guest.check();
  assert.deepEqual(actions,[['declineInvite','one']]);
  assert.deepEqual(starts,[]);
});

function visit(mode) {
  for (const key of ['localStorage','sessionStorage']) {
    const rows=new Map();
    Object.defineProperty(globalThis,key,{configurable:true,value:{getItem:k=>rows.get(k)??null,
      setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)}});
  }
  useSaves({uid:'me',store:k=>browserStore('me:'+k)});
  globalThis.location=Object.assign(new URL('https://game.example/'),{reload(){}});
  globalThis.history={state:{},replaceState(state,title,url){this.state=state;location.href=url;}};
  const store=browserStore(mode==='server'?'atc-mp-me-relaxed':'me:'+FREE_SAVE_KEY);
  assert.ok(store.save({...blank(),money:1907,pos:{x:18,z:-70,h:.1}},1000));
  const choice={uid:'me',mode,world:'relaxed',version:7,realistic:false,freeroam:true};
  assert.ok(startVisit(choice,()=>!hasWelcomeRace()));
  assert.ok(hasWelcomeRace());
  return store;
}

for (const mode of ['single','server']) test(mode+' visitor resumes the correct save exactly once',()=>{
  const store=visit(mode),saved=store.load().state;
  assert.doesNotMatch(sessionStorage.getItem('atc-welcome-race'),/money|pos|name|rider|ticket|soundtrack/);
  assert.equal(returnToWelcome(true),true);
  const choice=resumeVisit();
  assert.equal(choice.mode,mode);
  if (mode==='server') assert.deepEqual(choice,{mode,uid:'me',world:'relaxed',version:7,resume:true});
  assert.equal(resumeVisit(),null);
  assert.equal(welcomeRoute(),null);
  assert.deepEqual(store.load().state,saved);
});

test('a replaced session or a different user cannot resume a room',()=>{
  const store=visit('server');
  store.save({...blank(),pos:{x:3,z:-2,h:1}},2000);
  assert.equal(hasWelcomeRace(),false);
  visit('server');
  assert.ok(returnToWelcome(false));
  useSaves({uid:'somebody-else'});
  assert.equal(resumeVisit(),null);
});
