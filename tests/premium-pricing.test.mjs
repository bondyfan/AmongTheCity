import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openPricing } from '../js/premium/pricing/open.js';
import { groups, previewIndex, previews } from '../js/premium/pricing/features.js';
import { emblem } from '../js/premium/pricing/symbols.js';
import { illustration } from '../js/premium/pricing/scenes.js';
import { billingMode } from '../js/premium/pricing/plans.js';
import { PRICES } from '../js/premium/access.js';
import { offerCopy } from '../js/premium/offers/catalog.js';

test('pricing is inert outside a browser and imports no 3D runtime', async () => {
  assert.equal(await openPricing(), false);
  assert.equal(await openPricing({ feature: 'creator', source: 'menu' }), false);
  assert.equal(typeof globalThis.document, 'undefined');
});

test('each offer has its own labelled preview and local illustration', () => {
  assert.equal(previews.length, 25);
  assert.equal(new Set(previews.map(p => p.id)).size, previews.length);
  assert.equal(new Set(previews.map(p => illustration(p.art))).size, previews.length);
  assert.deepEqual(groups.map(group => group.name), ['Svět','Auta','Domov','Styl','Parta']);
  for (const [index, item] of previews.entries()) {
    assert.ok(offerCopy(item.id)?.title, item.id);
    assert.equal(previewIndex(item.id), index);
    assert.ok(item.title && item.description && item.hint);
    assert.doesNotMatch(emblem(item.id), /undefined/);
    assert.doesNotMatch(item.description, /připravujeme|v plánu|bude v ceně/iu);
    const art = illustration(item.art);
    assert.match(art, /^<svg .*aria-hidden="true">/);
    assert.doesNotMatch(art, /undefined|<script|https?:|href=/);
  }
  for (const invalid of ['__proto__', 'constructor', '<img>', undefined, null, {}])
    assert.equal(previewIndex(invalid), 0);
});

test('solo settings and hosted multiplayer are separate offers', () => {
  const solo = offerCopy('world', 'settings/world');
  assert.equal(solo.back, 'Zpět do nastavení');
  assert.match(solo.benefit, /Jen v sólové hře.*počasí.*roční období.*hustotu provozu.*vypnout policii/);
  assert.equal(previews[previewIndex('world')].description, solo.benefit);
  assert.match(previews[previewIndex('rooms')].description, /místnost.*přátele.*bez Premium/);
  assert.notEqual(previewIndex('world'), previewIndex('rooms'));
});

test('rail requires paid tickets, quick travel only advertises the return home', () => {
  const rail = previews[previewIndex('rail')];
  const travel = previews[previewIndex('travel')];
  assert.equal(rail.description, offerCopy('rail').benefit);
  assert.match(rail.description, /Jízdenku.*koupíš.*herní peníze.*nástupišti/);
  assert.match(offerCopy('rail').free, /v misích/);
  assert.equal(travel.description, offerCopy('travel').benefit);
  assert.match(travel.description, /domů/);
  for (const item of [rail,travel]) {
    const copy = [item.title,item.hint,item.description,offerCopy(item.id).free,illustration(item.art)].join(' ');
    assert.doesNotMatch(copy, /bez jízdenky|bez čekání|zdarma|Praha|Pardubice|mezi městy/i);
  }
});

test('Premium can propose features and fixes, Free can vote and ranking is a priority', () => {
  const offer = offerCopy('feedback', 'feedback');
  const item = previews[previewIndex('feedback')];
  assert.equal(item.id, 'feedback');
  assert.equal(offer.back, 'Zpět k návrhům');
  assert.equal(offer.benefit, item.description);
  assert.match(item.description, /S Premium přidáš nápad nebo nahlásíš chybu.*Hlasovat můžeš i zdarma.*přednost/);
  assert.match(offer.free, /bez Premium.*hlasovat/);
});

test('preview never starts billing, even on a checkout-enabled server', () => {
  assert.deepEqual(PRICES, { monthly: 99 });
  for (const status of [null, {ready:false,active:true}, {ready:true,checkoutAvailable:true},
    {ready:true,portalAvailable:true}]) {
    assert.equal(billingMode(status, true), 'preview');
    assert.equal(billingMode(status, false), 'preview');
  }
  assert.equal(billingMode({ready:true,active:true}), 'active');
});

test('plain menu keeps previews lazy and contains no old one-time offer', async () => {
  const sources = await Promise.all(['menu', 'welcome/premium/index', 'welcome/premium/style',
    'premium/pricing/open', 'premium/pricing/plans'].map(name =>
    readFile(new URL('../js/' + name + '.js', import.meta.url), 'utf8')));
  assert.match(sources[1], /await import\('..\/..\/premium\/pricing\/open.js'\)/);
  assert.doesNotMatch(sources.join(''), /299 Kč|jednorázově|premium-poster|899 Kč|ročně|yearly/);
});
