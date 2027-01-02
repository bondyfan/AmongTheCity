import test from 'node:test';
import assert from 'node:assert/strict';
import { toolbarState } from '../js/safari-toolbar.js';

const phone = { width:440, height:956 };
const view = (height, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });

test('landscape Safari distinguishes usable height from a visible toolbar on either side', () => {
  for (const screen of [phone, { width:956, height:440 }]) {
    assert.equal(toolbarState(screen,956,376,view(376)), 'bars');
    assert.equal(toolbarState(screen,956,440,view(376)), 'bars');
    assert.equal(toolbarState(screen,956,440,view(440)), 'expanded');
    assert.equal(toolbarState(screen,956,440,view(419,20)), 'expanded');
    assert.equal(toolbarState(screen,956,376,{height:376}), 'bars');
    assert.equal(toolbarState(screen,956,376,null), 'bars');
    assert.equal(toolbarState(screen,956,440,null), 'expanded');
  }
});

test('portrait, keyboard, editing, zoom and split view cannot request a swipe', () => {
  assert.equal(toolbarState(phone,440,956,view(956)), 'unknown');
  assert.equal(toolbarState(phone,956,376,view(141)), 'unknown');
  assert.equal(toolbarState(phone,956,440,view(190,250)), 'unknown');
  assert.equal(toolbarState(phone,956,440,{}), 'unknown');
  assert.equal(toolbarState(phone,956,376,view(376),true), 'unknown');
  assert.equal(toolbarState(phone,956,440,view(357,0,1.25)), 'unknown');
  assert.equal(toolbarState(phone,667,375,view(375)), 'unknown');
});
