import {beforeEach,test} from 'node:test';
import {register} from 'node:module';
import assert from 'node:assert/strict';
import {freeSlot,validSaveSlot,characterName} from '../js/free-slots.js';
import {accountSaves,guestCopies,soloKey,soloStore,useSaves} from '../js/account-saves.js';
import {createFreeCharacter,deleteFreeProfile,freeProfiles,freeChoice,freeNameConflict,freeNameError,nameFreeProfile} from '../js/free-profiles.js';
import {blank,browserStore,FREE_SAVE_KEY,SAVE_KEY,welcomeState,parse} from '../js/savegame.js';
import {welcomeKey,welcomeStore,startVisit,settleOrganizerBet,returnToWelcome,resumeVisit} from '../js/welcome/return.js';
import {setCatalog} from '../js/characters/cast.js';
import {loadMyLook} from '../js/characters/appearance.js';
import {setMoney,money as balance} from '../js/wallet.js';
import {_setRegionForTest,regionKey} from '../js/regions.js';
import {FINISH} from '../server-city/races/course.js';
import {withTrunkFinds} from '../js/hunting/trunk-finds.js';

const hg='1-hg_owen-hg_owen';
const find=id=>freeProfiles().profiles.find(p=>p.id===id);
const add=(name,realistic=true)=>createFreeCharacter(name,hg,realistic,soloKey(''));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function storage() {
  const values=new Map();
  return {get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,
    setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
beforeEach(()=>{
  _setRegionForTest('cz');
  useSaves(null);
  for (const key of ['localStorage','sessionStorage'])
    Object.defineProperty(globalThis,key,{configurable:true,value:storage()});
  globalThis.location=Object.assign(new URL('https://game.example/'),{reload(){}});
  globalThis.history={state:null,replaceState(state,title,url){this.state=state;location.href=url;}};
  setCatalog([{id:'m01',sex:'m',kind:'adult'},{id:'f01',sex:'f',kind:'adult'},
    {id:'hg_owen',sex:'m',kind:'adult',hg:true,creator:true}]);
});

function legacy() {
  const common={...blank(),stats:{walked:771},ach:{start:42},wardrobe:{paid:{owned:5,worn:1}},
    car:{kind:'octavia',x:10,z:90,h:0,damage:.3,fuel:12,color:0x123456},tickets:{os:3,r:2}};
  browserStore(FREE_SAVE_KEY).save({...common,look:'1-f01-f01',played:612,money:8754,pos:{x:-95668,z:-6192,h:1}},99);
  welcomeStore().save({...common,look:'1-m01-m01',played:815,money:3756,pos:{x:21,z:-121,h:.4},
    welcome:welcomeState({phase:'kuba',kuba:{called:135,picked:true}})},100);
  localStorage.setItem('atc-bag-free','{"voda":2}');
  localStorage.setItem(welcomeKey()+'-bag','{"chleb":5}');
  localStorage.setItem('atc-name','Multiplayer');
  localStorage.setItem(SAVE_KEY,'unrelated campaign');
}
function nameBoth() {
  for (const [id,name] of [['ordinary','Eliška Krátká'],['welcome','Jiří Říha']]) {
    const p=find(id);
    assert.equal(freeChoice(p,p.code,'resume'),null);
    const next=nameFreeProfile(p,name);
    assert.equal(next.id,id);
    assert.equal(next.name,name);
    assert.equal(next.code,p.code);
    assert.equal(next.key,p.key);
    const strip=({savedAt,freeCharacter,welcome,...rest})=>({...rest,welcome:welcome&&{...welcome,revision:null}});
    assert.deepEqual(strip(next.state),strip(p.state));
    assert.equal(nameFreeProfile(p,'Zastaralý výběr'),null);
  }
}
function simulation(t) {
  register(new URL('./three-alias.mjs',import.meta.url));
  t.mock.timers.enable({apis:['setTimeout']});
  const dom=new Proxy(function(){},{
    get:(_,key)=>key===Symbol.toPrimitive?()=>'':key===Symbol.iterator?function*(){}:
      key==='length'?0:key==='hidden'?true:dom,
    set:()=>true,apply:()=>dom,construct:()=>dom,
  });
  globalThis.document=globalThis.window=dom;
}
const host=()=>({game:{mode:'play'},input:{onKey(){}},parked:[],parkedFleet:[],world:{city:{pois:[],paved:[]}},
  vehicles:{add:(kind,x,z,heading,color)=>({kind,x,z,heading,color})},
  player:{pos:{x:75,z:-119},heading:.8,y:221,grounded:true}});

test('buying a strap checkpoints the bag and money together even on immediate reload',async t=>{
  simulation(t);
  const {Bag}=await import('../js/stores/cart.js');
  const {withCargoKits}=await import('../js/hunting/cargo-kits.js');
  const {buyStrap,strapCount,STRAP_ID}=await import('../js/stores/tie-downs.js');
  const wallet=await import('../js/wallet.js');
  const created=add('Hana',true);
  const id=created.freeId;
  const c=await import('../js/career.js?strap-checkout');
  c.choose(freeChoice(find(id),hg,'start'));
  const world=host();
  c.attach(world);
  c.update(.02);
  c.kubaCampaign().phase='explore';
  assert.ok(c.saveFreeOpening());
  const key=c.freeBagKey();
  const bag=new Bag(withCargoKits(withTrunkFinds(c.freeBagStorage())),key);
  world.world.stores={bag};
  bag.payEquipment=c.payEquipment;
  setMoney(2500);
  assert.equal(buyStrap(bag,wallet),true);
  assert.equal(balance(),2251);
  const saved=find(id).state;
  assert.equal(saved.money,2251);
  assert.equal(saved.stats.spent,249);
  assert.equal(saved.freeCharacter.bag[STRAP_ID],1);
  const put=localStorage.setItem;
  localStorage.setItem=(k,v)=>{
    if(k===created.freeOwner) throw Error('quota');
    put(k,v);
  };
  assert.equal(buyStrap(bag,wallet),false);
  localStorage.setItem=put;
  assert.equal(strapCount(bag),1);
  assert.equal(balance(),2251);
  const next=await import('../js/career.js?strap-reload');
  next.choose(freeChoice(find(id),hg,'resume'));
  setMoney(2500);
  next.attach(host());
  next.update(.02);
  assert.equal(balance(),2251);
  assert.equal(strapCount(new Bag(next.freeBagStorage(),key)),1);
});

test('two legacy games and a third character keep distinct checkpoints and bags across reloads',async t=>{
  simulation(t);
  legacy();
  nameBoth();
  const oldKeys=[welcomeKey(),FREE_SAVE_KEY,'atc-bag-free',welcomeKey()+'-bag',SAVE_KEY,'atc-name'];
  const original=oldKeys.map(k=>localStorage.getItem(k));
  const created=add('Štěpán Tábor',false);
  assert.equal(created.freeOpening,'start');
  const id=created.freeId;
  assert.equal(find(id).state.freeCharacter.initial,true);
  const c=await import('../js/career.js?roster-create');
  c.choose(freeChoice(find(id),hg,'start'));
  assert.equal(c.freeOpening(),'start');
  assert.equal(c.freeBagKey(),created.freeOwner+'-bag');
  assert.equal(c.kubaCampaign().phase,'film');
  c.attach(host());
  c.update(.02);
  const bag=withTrunkFinds(c.freeBagStorage());
  const key=c.freeBagKey();
  assert.equal(bag.getItem(key),null);
  bag.finds.add('octavia|p:127');
  bag.setItem(key,'{"rohlik":2}');
  bag.setItem(key,'{"rohlik":1,"tiedKits":1}');
  c.kubaCampaign().phase='explore';
  assert.ok(c.saveFreeOpening());
  assert.equal(c.saveFreeOpening(),false);
  setMoney(4192);
  Object.assign(c.kubaCampaign(),{phase:'kuba',kuba:{called:138,picked:true}});
  c.update(.9);
  assert.ok(c.saveWelcome());
  assert.ok(c.autosave('mission'));
  assert.equal(find(id).state.freeCharacter.initial,undefined);
  assert.equal(find(id).state.played,1);
  assert.equal(find(id).state.freeCharacter.bag.rohlik,1);
  assert.equal(find(id).state.freeCharacter.bag.tiedKits,1);
  assert.deepEqual(find(id).state.freeCharacter.bag.trunkFinds,['octavia|p:127']);
  assert.deepEqual(oldKeys.map(k=>localStorage.getItem(k)),original);
  const choices=[
    ['ordinary',8754,-95668,612,'1-f01-f01','voda',2],
    ['welcome',3756,21,815,'1-m01-m01','chleb',5],
    [id,4192,75,1,hg,'rohlik',1],
  ];
  for (const pass of [1,2]) {
    const career=await import('../js/career.js?roster-'+pass);
    for (const [key,money,x,played,look,item,count] of choices.reverse()) {
      const p=find(key);
      assert.equal(freeProfiles().profiles.length,3);
      career.choose(freeChoice(p,p.code,'resume'));
      assert.equal(career.startPoint().x,x);
      assert.equal(career.debug.state.money,money);
      assert.equal(career.debug.state.played,played);
      career.attach(host());
      career.update(.02);
      assert.equal(balance(),money);
      assert.equal(career.debug.garage.car?.kind, p.state.car?.kind);
      assert.equal(loadMyLook(),look);
      assert.equal(JSON.parse(career.freeBagStorage().getItem(career.freeBagKey()))[item],count);
      if (key!=='ordinary') assert.ok(career.kubaCampaign().kuba.picked);
      assert.equal(career.live().choice.freeName,p.name);
    }
  }
  assert.deepEqual(oldKeys.map(k=>localStorage.getItem(k)),original);
  const stale=freeChoice(find(id),hg,'restart');
  const selected=soloStore(freeSlot(id));
  selected.save({...selected.peek().state,money:5600},Date.now()+2000);
  assert.equal(c.ownsChoice(stale),false);
  assert.equal(c.autosave('mission'),false);
  assert.throws(()=>bag.setItem(key,'{}'));
  assert.equal(find(id).state.money,5600);
});

test('unique names, pending writes, explicit guest copy and a remote-only login use the correct owner',async()=>{
  const guest=add('Zuzana Černá');
  localStorage.setItem(guest.freeOwner+'-bag','{"voda":3,"atcBagAt":253}');
  const remote={};
  const calls=[];
  const send=async(_,row)=>{
    assert.equal(row.uid,'A');
    assert.ok(validSaveSlot(row.slot));
    calls.push(row);
    remote[row.slot]={revision:row.revision,state:parse(JSON.stringify(row.state)).state};
  };
  useSaves(accountSaves({uid:'A',saves:{}},async()=>{throw Error('offline');},()=>{}));
  assert.equal(freeProfiles().profiles.length,0);
  const first=add('Zuzana Bílá');
  assert.equal(add('zUZANA   BÍLÁ'.normalize('NFD'),false),null);
  const second=add('Zuzana Šedá',false);
  assert.equal(new Set([first.freeId,second.freeId,guest.freeId]).size,3);
  assert.equal(freeProfiles().profiles.length,2);
  const frozen=find(first.freeId);
  await tick();
  useSaves(accountSaves({uid:'B',saves:{}},assert.fail,assert.fail));
  assert.equal(freeProfiles().profiles.length,0);
  assert.equal(freeChoice(frozen,hg,'start'),null);
  assert.equal(createFreeCharacter('X',hg,true,'A:'),null);
  useSaves(accountSaves({uid:'A',saves:{}},send,assert.fail));
  assert.equal(freeProfiles().profiles.length,2);
  await tick();
  assert.equal(calls.length,2);
  assert.equal(guestCopies().length,1);
  assert.equal(guestCopies()[0].copy(),true);
  assert.equal(guestCopies().length,0);
  await tick();
  useSaves(null);
  assert.deepEqual(freeProfiles().profiles.map(p=>p.id),[guest.freeId]);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage()});
  useSaves(accountSaves({uid:'A',saves:remote},send,assert.fail));
  assert.equal(freeProfiles().profiles.length,3);
  assert.equal(find(first.freeId).realistic,true);
  assert.equal(find(second.freeId).realistic,false);
  assert.equal(find(guest.freeId).state.freeCharacter.bag.voda,3);
  assert.equal(calls.length,3);
});

test('race settlement and finish target the selected ID once, even with identical balances and timestamps',()=>{
  legacy();
  const a=add('Petra'), b=add('Petr');
  for (const choice of [a,b]) {
    const s=soloStore(freeSlot(choice.freeId));
    s.save({...s.peek().state,pos:{x:21,z:-112,h:1},money:3114,
      welcome:welcomeState({phase:'station',kuba:{outcome:'delivered',paid:true}})},125);
  }
  const targets=[a.freeOwner,FREE_SAVE_KEY,welcomeKey()];
  const before=targets.map(k=>localStorage.getItem(k));
  const bet={organizerBet:{mission:true,stake:3114}};
  assert.equal(startVisit({...b,uid:null,freeOwner:a.freeOwner},()=>true,bet),false);
  assert.ok(startVisit({...b,uid:null},()=>true,bet));
  assert.equal(settleOrganizerBet('win').balance,6228);
  assert.equal(settleOrganizerBet('win').balance,6228);
  assert.ok(returnToWelcome(true));
  const choice=resumeVisit();
  assert.equal(choice.freeId,b.freeId);
  assert.equal(choice.freeOwner,b.freeOwner);
  assert.equal(resumeVisit(),null);
  const saved=find(b.freeId);
  assert.equal(saved.name,'Petr');
  assert.equal(saved.state.money,6228);
  assert.equal(saved.state.welcome.next.won,true);
  assert.equal(saved.state.pos.x,FINISH.x);
  assert.deepEqual(targets.map(k=>localStorage.getItem(k)),before);
});

test('different regional addresses, replay and stale ownership never redirect a write to another character',async t=>{
  simulation(t);
  const a=add('Lukáš'), b=add('Alena');
  for(const [choice,x] of [[a,101],[b,302]]) {
    const store=soloStore(choice.freeOwner);
    store.save({...store.peek().state,pos:{x,z:-94000,h:1,rg:'mahe'}},222);
  }
  const p=find(b.freeId);
  assert.equal(p.place,'Mahé');
  const cross=freeChoice(p,hg,'resume');
  assert.equal(cross.resumePos.x,302);
  assert.equal(cross.resumeRegion,'mahe');
  const c=await import('../js/career.js?roster-region');
  const original=localStorage.getItem(p.key);
  c.choose(freeChoice(p,hg,'replay'));
  assert.equal(c.freeOpening(),'replay');
  c.debug.store.save(blank());
  assert.equal(localStorage.getItem(p.key),original);
  _setRegionForTest('mahe');
  c.choose(cross);
  assert.equal(c.startPoint().x,302);
  assert.equal(c.live().choice.freeId,b.freeId);
  assert.equal(c.ownsChoice({...cross,freeId:a.freeId}),false);
  assert.equal(c.ownsChoice({...cross,freeId:'../foo'}),false);
  useSaves({uid:'someone-else'});
  assert.equal(c.ownsChoice(cross),false);
  assert.throws(()=>c.freeBagStorage().setItem(c.freeBagKey(),'{}'));
  useSaves(null);
  _setRegionForTest('be-liege');
  assert.equal(freeProfiles().profiles.length,0);
  const slot=regionKey(p.key);
  assert.ok(validSaveSlot(slot));
  browserStore(slot).save({...p.state,pos:{x:123,z:-144000,h:1,rg:'be-liege'}});
  assert.equal(find(b.freeId).state.pos.x,123);
  _setRegionForTest('cz');
  assert.equal(find(b.freeId).state.pos.x,302);
  assert.equal(localStorage.getItem(p.key),original);
});

test('invalid addresses, unreadable old games, blocked storage and stale naming stay isolated',()=>{
  for(const key of ['atc-save-free-welcome','atc-save-free-p-1','atc-save-free-p-'+'a'.repeat(32)+':pending',
    'A:atc-save-free','atc-save-p-'+'b'.repeat(32)]) assert.equal(validSaveSlot(key),false);
  assert.equal(characterName('  Iva   Nová  '),'Iva Nová');
  legacy();
  const p=find('ordinary');
  browserStore(FREE_SAVE_KEY).save({...p.state,money:12345},777);
  assert.equal(nameFreeProfile(p,'Alena'),null);
  assert.equal(find('ordinary').state.money,12345);
  localStorage.setItem(FREE_SAVE_KEY,'{"v":99}');
  localStorage.setItem(welcomeKey(),'{bad');
  const extra=add('Ivana');
  assert.ok(find(extra.freeId));
  assert.equal(freeProfiles().blocked,true);
  assert.equal(localStorage.getItem(FREE_SAVE_KEY),'{"v":99}');
  assert.equal(localStorage.getItem(welcomeKey()),'{bad');
  localStorage.setItem=()=>{throw Error('quota');};
  assert.equal(add('Martin'),null);
  assert.equal(freeProfiles().profiles.length,1);
});

test('deleting one guest, ordinary or welcome character only removes its own game, look and bag',async()=>{
  legacy();
  nameBoth();
  const {freeId}=add('Jitka');
  for (const id of [freeId,'welcome','ordinary']) {
    const p=find(id);
    const bag=id==='ordinary'?'atc-bag-free':p.key+'-bag';
    const look=(id==='ordinary'?'':p.key+':')+'atc-look-free';
    localStorage.setItem(bag,'{"voda":5}');
    localStorage.setItem(look,p.code);
    const selected=find(id);
    const others=freeProfiles().profiles.filter(row=>row.id!==id);
    assert.equal(await deleteFreeProfile(selected),true);
    assert.equal(await deleteFreeProfile(selected),false);
    assert.deepEqual(freeProfiles().profiles,others);
    for (const key of [bag,look,p.key]) assert.equal(localStorage.getItem(key),null);
  }
  assert.equal(localStorage.getItem('atc-name'),'Multiplayer');
  assert.equal(localStorage.getItem(SAVE_KEY),'unrelated campaign');
  assert.equal(freeProfiles().profiles.length,0);
  assert.ok(add('Jitka'));
});

test('stale saves, changed bags, changed owners and denied storage cannot delete another selection',async()=>{
  legacy();
  const previous=find('ordinary');
  browserStore(FREE_SAVE_KEY).save({...previous.state,money:300},1001);
  assert.equal(await deleteFreeProfile(previous),false);
  const changed=find('welcome');
  localStorage.setItem(welcomeKey()+'-bag','{"voda":8}');
  assert.equal(await deleteFreeProfile(changed),false);
  const current=find('ordinary');
  useSaves(accountSaves({uid:'A'},assert.fail,assert.fail));
  assert.equal(await deleteFreeProfile(current),false);
  useSaves(null);
  localStorage.removeItem=()=>{throw Error('denied');};
  assert.equal(await deleteFreeProfile(current),false);
  assert.equal(find('ordinary').state.money,300);
  assert.ok(find('welcome'));
});

test('account deletion waits for the save, uses its revision once and leaves the guest copy alone',async()=>{
  const guest=add('Zita');
  const sent=[];
  useSaves(accountSaves({uid:'A'},(action,row)=>new Promise(resolve=>{
    sent.push({action,row,finish:()=>resolve({revision:row.revision})});
  }),assert.fail));
  assert.ok(guestCopies()[0].copy());
  const selected=find(guest.freeId);
  const deleting=deleteFreeProfile(selected);
  assert.equal(await deleteFreeProfile(selected),false);
  assert.equal(sent.length,1);
  sent[0].finish();
  await tick();
  assert.equal(sent.length,2);
  const {action,row}=sent[1];
  assert.equal(action,'save');
  assert.equal(row.uid,'A');
  assert.equal(row.slot,guest.freeOwner);
  assert.equal(row.base,sent[0].row.revision);
  assert.equal(row.state,null);
  assert.ok(find(guest.freeId));
  sent[1].finish();
  assert.equal(await deleting,true);
  assert.equal(find(guest.freeId),undefined);
  assert.equal(localStorage.getItem(selected.key+':pending'),null);
  useSaves(null);
  assert.equal(find(guest.freeId).name,'Zita');
});

test('a refused account deletion preserves the selection and never retries on login',async()=>{
  const guest=add('Antonín');
  const saves={[guest.freeOwner]:{revision:'first',state:find(guest.freeId).state}};
  let count=0;
  const account=accountSaves({uid:'A',saves},async()=>{
    count++;
    throw Object.assign(Error('conflict'),{status:409});
  },assert.fail);
  useSaves(account);
  const selected=find(guest.freeId);
  assert.equal(await deleteFreeProfile(selected),false);
  assert.equal(localStorage.getItem(selected.key+':pending'),null);
  assert.deepEqual(find(guest.freeId),selected);
  account.retry();
  assert.equal(count,1);
});

test('a local welcome or look-only profile on an account never sends a remote deletion',async()=>{
  legacy();
  useSaves(accountSaves({uid:'A'},assert.fail,assert.fail));
  localStorage.setItem('A:atc-look-free',hg);
  localStorage.setItem(welcomeKey()+':atc-look-free',hg);
  assert.equal(find('ordinary').saved,false);
  assert.equal(await deleteFreeProfile(find('ordinary')),true);
  assert.equal(await deleteFreeProfile(find('welcome')),true);
  assert.equal(freeProfiles().profiles.length,0);
  useSaves(null);
  assert.equal(freeProfiles().profiles.length,2);
});

test('switching owner during an outstanding save cancels the follow-up deletion',async()=>{
  let finish;
  const rows=[];
  useSaves(accountSaves({uid:'A'},(_,row)=>new Promise(resolve=>{
    rows.push(row);
    finish=resolve;
  }),assert.fail));
  const {freeId}=add('Ludvík');
  const deleting=deleteFreeProfile(find(freeId));
  useSaves(accountSaves({uid:'B'},assert.fail,assert.fail));
  finish();
  assert.equal(await deleting,false);
  assert.equal(rows.length,1);
  assert.ok(rows[0].state);
});

test('Frank can be recreated immediately after deleting a character on an account, without importing a guest',async()=>{
  const guest=add('Frank');
  const remote={};
  const send=async(_,row)=>{
    assert.equal(row.base,remote[row.slot]?.revision ?? null);
    remote[row.slot]={revision:row.revision,state:row.state};
    return {revision:row.revision};
  };
  useSaves(accountSaves({uid:'A'},send,assert.fail));
  assert.equal(freeNameConflict('Frank'),null);
  const first=add('Frank');
  assert.equal(freeNameConflict('frank'),'solo');
  assert.equal(await deleteFreeProfile(find(first.freeId)),true);
  assert.equal(freeNameConflict('Frank'),null);
  const second=add('Frank');
  assert.notEqual(second.freeId,first.freeId);
  assert.equal(await freeNameError(second),null);
  useSaves(accountSaves({uid:'A',saves:remote},send,assert.fail));
  assert.deepEqual(freeProfiles().profiles.map(p=>p.id),[second.freeId]);
  assert.ok(await deleteFreeProfile(find(second.freeId)));
  useSaves(accountSaves({uid:'A',saves:remote},send,assert.fail));
  assert.equal(freeNameConflict('Frank'),null);
  useSaves(null);
  assert.equal(find(guest.freeId).name,'Frank');
});

test('refreshing the same account forgets deleted slots, retains pending progress and rejects old handles',async()=>{
  const guest=add('Frank');
  const old=find(guest.freeId).state;
  const original={[guest.freeOwner]:{revision:'1',state:old}};
  const account=accountSaves({uid:'A',saves:original},async()=>{throw Error('offline');},()=>{});
  useSaves(account);
  const oldStore=soloStore(guest.freeOwner);
  assert.equal(freeNameConflict('Frank'),'solo');
  const second=add('Marie');
  await tick();
  account.refresh({[guest.freeOwner]:{revision:'2',state:null}});
  assert.equal(freeNameConflict('Frank'),null);
  assert.equal(oldStore.save(old),false);
  assert.equal(find(second.freeId).name,'Marie');
  assert.ok(localStorage.getItem(second.freeOwner+':pending'));
  localStorage.setItem('A:atc-look-free',hg);
  account.refresh({[FREE_SAVE_KEY]:{revision:'3',state:null}});
  assert.equal(find('ordinary'),undefined);
  assert.ok(add('Frank'));
  await tick();
});

test('a remote deletion retires an older offline checkpoint without losing its progress',async()=>{
  const {freeId,freeOwner:slot}=add('Frank');
  const state=find(freeId).state;
  const account=accountSaves({uid:'A',saves:{[slot]:{revision:'first',state}}},
    async()=>{throw Error('offline');},()=>{});
  useSaves(account);
  const store=soloStore(slot);
  assert.ok(store.save({...state,money:4817},200));
  await tick();
  account.refresh({[slot]:{revision:'deleted',state:null}});
  const key=soloKey(slot)+':pending';
  assert.equal(localStorage.getItem(key),null);
  assert.equal(JSON.parse(localStorage.getItem(key+':conflict')).state.money,4817);
  assert.equal(freeNameConflict('Frank'),null);
  assert.equal(store.save(state),false);
});

test('rejected names retain a recovery copy without retrying or reserving that name on the next login',async()=>{
  const warnings=[];
  const send=async()=>{throw Object.assign(Error('taken'),{status:409,code:'name_taken',mode:'solo'});};
  const original={...blank(),pos:{x:1,z:2},money:7851,look:hg,savedAt:2};
  const saves={[FREE_SAVE_KEY]:{revision:'rev',state:original}};
  useSaves(accountSaves({uid:'A',saves},send,msg=>warnings.push(msg)));
  const saved=nameFreeProfile(find('ordinary'),'Frank');
  assert.match(await freeNameError(saved),/volné hře/);
  assert.equal(find('ordinary').name,'');
  assert.equal(find('ordinary').state.money,7851);
  const draft=add('Frank');
  assert.match(await freeNameError(draft),/volné hře/);
  assert.equal(freeNameConflict('Frank'),null);
  assert.equal(warnings.length,2);
  const key=draft.freeOwner+':pending';
  assert.equal(localStorage.getItem(key),null);
  assert.equal(JSON.parse(localStorage.getItem(key+':conflict')).state.freeCharacter.name,'Frank');
  useSaves(accountSaves({uid:'A',saves},assert.fail,assert.fail));
  assert.equal(freeNameConflict('Frank'),null);
  assert.equal(find('ordinary').state.money,7851);
});

// A police resolution can retire an old charge, never checkpoint the street
// or copy an in-progress mission to a different character.
const frankSlot=freeSlot('a'.repeat(32));
const charge={heat:24,crime:'krádež auta'};
const clean={heat:0,crime:''};
const frank=()=>({...blank(),savedAt:5123,point:'equipment',money:7480,played:422,
  freeCharacter:{name:'Frank',realistic:true,bag:{lockpick:2,atcBagAt:10}},
  pos:{x:25,z:-123,h:.25},look:hg,stats:{walked:520},tickets:{os:3,r:2},
  guns:[{slot:1,rounds:9,reserve:16}],lsd:3,wanted:charge,
  welcome:welcomeState({phase:'kuba',kuba:{called:135,picked:true},next:{won:true}})});

async function pursuitGame(t) {
  simulation(t);
  const c=await import('../js/career.js?pursuit');
  const w=await import('../js/wanted.js');
  const vitals=await import('../js/vitals.js');
  const advance=seconds=>{for(let i=0;i<seconds*4;i++) w.update(.25,{});};
  function enter(choice,h=host()) {
    const p=find('a'.repeat(32));
    c.choose(choice??freeChoice(p,p.code,'resume'));
    c.attach(h);
    c.update(.02);
    return h;
  }
  t.after(()=>{w.reset(); vitals.reset(); useSaves(null);});
  return {c,w,vitals,advance,enter};
}

test('Frank keeps a live pursuit on reload, then loses just that pursuit after a full unseen minute',async t=>{
  const {c,w,advance,enter}=await pursuitGame(t);
  const store=browserStore(frankSlot);
  store.save(frank(),5123);
  const before=store.peek().state;
  enter();
  assert.equal(w.lastStarEvent().source,'restore');
  advance(61);
  assert.ok(w.searching());
  assert.equal(w.stars(),1);
  assert.deepEqual(store.peek().state,before);
  const h=enter();
  assert.equal(w.stars(),1);
  advance(55);
  w.confirmSight({},null,true);
  advance(10);
  assert.ok(w.stars());
  setMoney(99999);
  h.player.pos.x=4200;
  c.kubaCampaign().next.won=false;
  c.freeBagStorage().setItem(c.freeBagKey(),'{"lockpick":1}');
  w.add('zabiti');
  assert.ok(w.stars()>1);
  advance(63);
  const after=store.peek().state;
  assert.equal(w.stars(),0);
  assert.ok(after.savedAt>before.savedAt);
  assert.deepEqual(after,{...before,wanted:clean,savedAt:after.savedAt});
  assert.equal(balance(),99999);
  assert.equal(c.kubaCampaign().next.won,false);
  assert.equal(c.freeBagStorage().snapshot().lockpick,1);
  enter();
  assert.equal(w.stars(),0);
  assert.equal(balance(),7480);
  assert.ok(c.kubaCampaign().next.won);
  w.add('kradez');
  assert.ok(c.autosave('equipment'));
  assert.equal(store.peek().state.wanted.heat,24);
  assert.ok(c.reloadLast());
  assert.equal(w.stars(),1);
  advance(63);
  assert.deepEqual(store.peek().state.wanted,clean);
  assert.ok(c.reloadLast());
  assert.equal(w.stars(),0);
  assert.ok(c.autosave('mission'));
});

test('a different character, reset, relaxed rules, denied write or another tab cannot pardon Frank',async t=>{
  const {w,enter,advance}=await pursuitGame(t);
  const original=JSON.stringify(frank());
  localStorage.setItem(frankSlot,original);
  const other=add('Hana');
  enter();
  assert.equal(w.stars(),1);
  enter(other);
  assert.equal(w.stars(),0);
  w.add('kradez');
  advance(63);
  enter();
  w.reset();
  w.add('strelba');
  advance(63);
  const p=find('a'.repeat(32));
  enter(freeChoice(p,hg,'resume',false));
  assert.equal(w.stars(),0);
  assert.equal(localStorage.getItem(frankSlot),original);
  enter();
  const put=localStorage.setItem;
  localStorage.setItem=()=>{throw Error('quota');};
  advance(63);
  localStorage.setItem=put;
  assert.equal(localStorage.getItem(frankSlot),original);
  enter();
  const changed=JSON.stringify({...frank(),money:510, savedAt:6200});
  localStorage.setItem(frankSlot,changed);
  advance(63);
  assert.equal(localStorage.getItem(frankSlot),changed);
});

test('a pending account checkpoint queues its resolution on the same revision and survives an offline reopen',async t=>{
  const {c,w,enter,advance}=await pursuitGame(t);
  const guest=JSON.stringify(frank());
  localStorage.setItem(frankSlot,guest);
  const saves={[frankSlot]:{revision:'first',state:{...frank(),wanted:clean}}};
  const calls=[];
  const send=(_,row)=>new Promise(resolve=>calls.push({row,resolve}));
  useSaves(accountSaves({uid:'A',saves},send,assert.fail));
  enter();
  w.add('kradez');
  assert.ok(c.autosave('mission'));
  advance(63);
  const key='A:'+frankSlot+':pending';
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].row.state.wanted,charge);
  assert.deepEqual(JSON.parse(localStorage.getItem(key)).state.wanted,clean);
  calls[0].resolve();
  await tick();
  assert.equal(calls.length,2);
  assert.equal(calls[1].row.base,calls[0].row.revision);
  assert.deepEqual(calls[1].row.state.wanted,clean);
  useSaves(accountSaves({uid:'A',saves},send,assert.fail));
  enter();
  assert.equal(w.stars(),0);
  assert.equal(calls[2].row.revision,calls[1].row.revision);
  calls[2].resolve();
  await tick();
  assert.equal(localStorage.getItem(key),null);
  assert.equal(localStorage.getItem(frankSlot),guest);
  useSaves(null);
  enter();
  useSaves(accountSaves({uid:'B'},assert.fail,assert.fail));
  advance(63);
  assert.equal(localStorage.getItem(frankSlot),guest);
});

test('release updates the local welcome revision and permits the next normal save',async t=>{
  const {c,w,enter}=await pursuitGame(t);
  const store=welcomeStore();
  assert.ok(store.save(frank(),5123));
  const before=find('welcome');
  enter(freeChoice(before,hg,'resume'));
  w.clear('released');
  assert.deepEqual(store.peek().state.wanted,clean);
  assert.notEqual(find('welcome').state.welcome.revision,before.state.welcome.revision);
  assert.ok(c.saveWelcome());
});

test('a v2 pursuit stays active unless the old hospital card already charges for it',async t=>{
  const {w,enter,advance}=await pursuitGame(t);
  const {PRICE}=await import('../js/prices.js');
  const old=JSON.stringify({...frank(),v:2,prologue:'done'});
  localStorage.setItem(SAVE_KEY,old);
  enter({mode:'single'});
  assert.equal(w.stars(),1);
  assert.equal(localStorage.getItem(SAVE_KEY),old);
  advance(63);
  assert.deepEqual(browserStore().peek().state,{...parse(old).state,wanted:clean});
  const legacy=JSON.stringify({...frank(),v:2,prologue:'done',owed:{stars:1}});
  localStorage.setItem(SAVE_KEY,legacy);
  for(let i=0;i<2;i++) {
    enter({mode:'single'});
    assert.equal(w.stars(),0);
    assert.equal(balance(),7480-PRICE.hospital.fee-PRICE.fine.perStar);
    assert.equal(localStorage.getItem(SAVE_KEY),legacy);
  }
});

test('a death card leaves the pursuit intact, revival fines the live player before clearance',async t=>{
  const {w,enter,vitals}=await pursuitGame(t);
  const {PRICE}=await import('../js/prices.js');
  const store=browserStore(frankSlot);
  store.save(frank(),5123);
  enter();
  vitals.damage(9999,'test');
  assert.deepEqual(store.peek().state.wanted,charge);
  vitals.revive();
  assert.equal(balance(),7480-PRICE.fine.perStar);
  assert.equal(w.stars(),0);
  assert.deepEqual(store.peek().state.wanted,clean);
});

test('multiplayer pursuit updates only the local record for the same player and world',async t=>{
  const {w,enter,advance}=await pursuitGame(t);
  const original=JSON.stringify(frank());
  const slot='atc-mp-A-realistic';
  const others=[frankSlot,SAVE_KEY,'atc-mp-A-relaxed','atc-mp-B-realistic'];
  for (const key of [slot,...others]) localStorage.setItem(key,original);
  useSaves(accountSaves({uid:'A'},assert.fail,assert.fail));
  enter({mode:'server',uid:'A',world:'relaxed'});
  assert.equal(w.stars(),0);
  enter({mode:'server',uid:'A',world:'realistic'});
  assert.equal(w.stars(),1);
  advance(63);
  assert.deepEqual(browserStore(slot).peek().state.wanted,clean);
  for (const key of others) assert.equal(localStorage.getItem(key),original);
});

test('menu transfer keeps the saved weapons and pursuit, a live crossing continues that pursuit',async t=>{
  const {c,w,enter,advance}=await pursuitGame(t);
  const {enterRegion,setCarryHook,_resetArrivalForTest}=await import('../js/regions.js');
  const {arrivalChoice}=await import('../js/regionboot.js');
  t.after(()=>{setCarryHook(null);_setRegionForTest('cz');_resetArrivalForTest();});
  const store=browserStore(frankSlot);
  const pos={x:302,z:-94000,h:1,rg:'mahe'};
  store.save({...frank(),pos},5123);
  const choice=freeChoice(find('a'.repeat(32)),hg,'resume');
  enterRegion('mahe',pos,{resume:true,live:{choice}},{sessionStorage});
  _setRegionForTest('mahe');
  _resetArrivalForTest();
  const weapons=[];
  const h=host();
  h.footCombat={restoreWeapons:guns=>weapons.push(guns),arms:{snapshot:()=>weapons.at(-1)}};
  enter(arrivalChoice(),h);
  assert.deepEqual(weapons,[frank().guns]);
  assert.equal(w.stars(),1);
  setMoney(5000);
  w.add('zabiti');
  const stars=w.stars();
  setCarryHook(c.live);
  enterRegion('cz',{x:25,z:-122},{},{sessionStorage});
  _setRegionForTest('cz');
  _resetArrivalForTest();
  enter(arrivalChoice());
  assert.equal(balance(),5000);
  assert.equal(w.stars(),stars);
  advance(63);
  assert.deepEqual(store.peek().state.wanted,clean);
  assert.equal(store.peek().state.money,7480);
});
