import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {chainById} from '../js/stores/chains.js';
import {eatLayout} from '../js/stores/eatlayout.js';
import {makeSite} from '../js/stores/site.js';
import {at,fastPlan,periodOf,slotCount} from '../js/stores/schedule.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {buildShellFx}=await import('../js/stores/shellfx.js');
const {venueOf}=await import('../js/webgpu/venue-data.js');
const {WindowViews,windowFaces}=await import('../js/webgpu/window-views.js');

function branch(w,d,chain='mcdonalds') {
  return makeSite({_id:102,o:[[0,0],[w,0],[w,d],[0,d]]},chainById(chain),0);
}

test('restaurant visitors round the corner before recycling, clear of the door posts and terrace',()=>{
  for(const [w,d] of [[38,13.8],[8.1,17],[6,14.8],[36.6,6.6],[44,11]]) {
    const site=branch(w,d), L=eatLayout(site), p=L.approach;
    for(let i=0;i<slotCount(L);i++)for(let cycle=0;cycle<6;cycle++){
      const plan=fastPlan(L,i,cycle), nodes=plan.nodes;
      assert.ok(plan.dur<periodOf(L));
      for(const end of [nodes[0],nodes.at(-1)]) {
        const [u]=site.local(...L.room.at(end.a,end.b));
        assert.ok(Math.abs(u)>site.hu+.45 && end.a>p.a+3);
      }
      const door=nodes.filter(n=>n.a===p.a);
      assert.equal(door.length,2);
      assert.ok(door.every(n=>Math.abs(n.b-p.b)<site.door.w/2-.28));
      assert.ok(Math.abs(door[0].b-door[1].b)>.6);
      // The old schedule released the avatar about four seconds after
      // leaving the restaurant. Follow the same walker past that instant.
      let prev=at(plan,door[1].t0,{});
      for(let f=1;f<=300;f++) {
        const next=at(plan,door[1].t0+f/60,{});
        assert.ok(next.present && Math.hypot(next.a-prev.a,next.b-prev.b)<=plan.speed/60+1e-8);
        assert.ok((next.b-p.b)*p.side>0);
        prev=next;
      }
    }
  }
  assert.equal(eatLayout(branch(20,15,'kfc')).approach,null);
});

test('reflected facade follows pane damage and leaves the shared door glass alone',()=>{
  const shell=buildShellFx(branch(38,13.8),212);
  const window=shell.group.children.find(o=>o.userData.shopWindow);
  assert.equal(venueOf(window,window.material).profile,'shop-window');
  const views=new WindowViews();
  views.track(window);
  assert.equal(views.previous.get(window),9);
  const panel=shell.boxes.find(b=>b.windowId===0), door=shell.boxes.find(b=>b.leaf);
  const leaf=door.leaf.children[0];
  assert.equal(leaf.material,window.material);
  assert.equal(venueOf(leaf,leaf.material),null);
  const count=windowFaces(window,9).length;
  assert.ok(count>4);
  shell.breakPane(panel);
  assert.equal(windowFaces(window,9).length,count-2);
  shell.repairPane(panel);
  assert.equal(windowFaces(window,9).length,count);
  shell.dispose();
});
