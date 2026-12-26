import test from 'node:test';
import assert from 'node:assert/strict';
import { friendRoom, makeFriendRoom } from '../js/social/friend-room.js';
import { FRIEND, friendLayout } from '../js/social/friend-marks.js';
import { drawPeers } from '../js/minimapchrome.js';
import { WorldMap } from '../js/worldmap.js';

const one = { uid:'abc12345', name:'Tereza', x:30, z:5 };
const two = { ...one, uid:'second12345', x:-30 };
const state = (data={}) => ({ uid:'own', connected:true, friends:[], incoming:[], outgoing:[], ...data });
const accepted = state({friends:[{...one,online:true}]});
const joined = { online:true, names:[one,two] };
const T = {ox:0,oz:0,cx:110,cy:110,k:1,s:0,c:1};

test('friend marks require an accepted online UID and current room membership, never matching by name', () => {
  const room = makeFriendRoom();
  room.self('own');
  room.status(joined);
  room.social(state({incoming:[one],outgoing:[two]}));
  assert.deepEqual(room.players.map(p=>p.uid), [one.uid,two.uid]);
  assert.ok(!room.players.some(p => 'x' in p || 'z' in p));
  assert.ok(!room.marked(one.uid) && !room.marked(two.uid));
  room.social(accepted);
  assert.ok(room.marked(one.uid) && !room.marked(two.uid));
  room.social(state({friends:[{...one,online:false}]}));
  assert.equal(room.marked(one.uid),false);
  room.social(accepted);
  room.status({names:[two]});
  assert.equal(room.marked(one.uid),false);
  room.status(joined);
  room.social(state());
  assert.equal(room.marked(one.uid),false);
});

test('disconnect, different login and returning to the same account invalidate stale highlights', () => {
  const room = makeFriendRoom();
  room.status(joined);
  room.social(accepted);
  room.self('own');
  assert.equal(room.marked(one.uid),true);
  room.social({...accepted,connected:false});
  assert.equal(room.marked(one.uid),false);
  room.social({...accepted,uid:'also'});
  assert.equal(room.players.length,0);
  assert.equal(room.marked(one.uid),false);
  room.social(accepted);
  assert.equal(room.marked(one.uid),true);
  room.status({online:false});
  room.status({online:true});
  assert.equal(room.marked(one.uid),false);
  assert.deepEqual(room.players,[]);
});

function capture() {
  const labels=[], fills=[];
  const g = new Proxy({
    fillText(label) {labels.push([label,this.fillStyle]);},
    fill() {fills.push(this.fillStyle);},
    measureText: text => ({width:text.length*7}),
  },{get:(o,k)=>o[k] ?? (()=>{})});
  return {g, labels, fills};
}
test('both maps draw the same friend and no positions from social-only or other-region records', () => {
  friendRoom.self('own');
  friendRoom.status(joined);
  const a=Object.assign(Object.create(WorldMap.prototype),{
    _dpr:1, _px:0, _pz:0, cx:0, cz:0, _ps:{}, _peerLabels:[], _labelCount:0,
  });
  const snapshots = peers => {
    const mini=capture(), world=capture();
    a._peers = peers;
    a._labelCount = 0;
    a._drawPeers(world.g,660,480,1);
    drawPeers(mini.g,T,106,peers,0,0,11,'11px sans-serif');
    return [mini,world];
  };
  friendRoom.social(accepted);
  const [mini,world]=snapshots([one,two]);
  assert.equal(mini.labels.filter(([,style])=>style===FRIEND).length,1);
  assert.equal(world.fills.filter(s=>s===FRIEND).length,2);
  assert.notEqual(friendRoom.tag(one.uid),friendRoom.tag(two.uid));
  for (const p of [one,two]) {
    assert.ok(world.labels.some(([label])=>label.startsWith('Tereza ' + friendRoom.tag(p.uid))));
  }
  assert.equal(a._labelCount,2);
  for (const b of a._peerLabels.slice(0,2)) {
    assert.equal(a._peerHit(b.x+b.w*.5,b.y+b.h*.5)?.uid,b.uid);
  }
  for (const out of snapshots([two])) assert.ok(!out.fills.includes(FRIEND));
  friendRoom.social(state({outgoing:[one]}));
  for (const out of snapshots([one,two])) assert.ok(!out.fills.includes(FRIEND));
  friendRoom.status({online:false});
});

test('minimap keeps stars and names clear of the GPS pin, player arrow and north', () => {
  for (const a of [7,11,18]) {
    const R=a*9.5, dpr=a/10;
    for (const [x,y] of [[0,0],[0,-R*2],[R*.6,0],[-R*.55,R*.45],[0,R*.5]]) {
      const points=[{name:'Tereza',x,y}];
      const r=friendLayout(points,T,R,a,{x,z:y},dpr,()=>a*3.4);
      const {mx,my,label}=points[0];
      assert.ok(Math.hypot(mx,my)>r+a && Math.hypot(mx,my)<R-r);
      assert.ok(Math.hypot(mx,my+R-a)>r+a);
      assert.ok(Math.hypot(mx-x,my-y)>r+.72*a);
      assert.ok(label);
      assert.ok(Math.hypot(Math.abs(label.x)+label.w,Math.abs(label.y)+label.h)<R);
    }
  }
});
