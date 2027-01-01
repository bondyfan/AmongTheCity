import { missionCredit, missionPassed } from './mission-passed.js';
import { scanClothingSigns } from './stores/clothing-signs.js';
import { clothingPlaces, seller, visits as clothingVisits } from './stores/clothing.js';
import { baseId as outfitOwner } from './identity.js';
import { readWardrobe, setOutfit, garments, togglePiece } from './characters/clothes.js';
import { hasCut } from './premium/style/catalog.js';
import { changedHouses, restoreHouses } from './building-changes.js';
// ---- Career: something to do, and a reason to come back ----
// The integrator for the gameplay layer. main.js calls seven small hooks and
// knows nothing else about any of this:
//
//   career.choose(choice)            after the menu: read the save (or not)
//   await career.spawn(player, city) in boot(): stand the player at the save's spot
//   career.attach(host)              in boot(): hand over the live game
//   career.update(dt)                every step
//   career.use()                     E pressed on foot with no car in reach
//   career.throttle(car, gas)        the pedal, which a dry tank does not answer
//   career.footHint(el, car)         the on-foot action hint, for food and B
//
// What lives where:
//   ownership   js/garage.js
//   the numbers js/progress.js, js/onboarding.js, js/savegame.js (all pure)
//   screens     js/statspanel.js, js/shoppanel.js, js/tracker.js,
//               js/toasts.js (and js/careertips.js decides when to raise one)
//
// EVERYTHING HERE IS THE LOCAL PLAYER'S. Money, the owned car, the
// online stats and the save stay on this device and are never read from a peer,
// so co-op is the same game with other people in it.
//
// THE GAME IS WRITTEN ONLY AT AUTOSAVE POINTS (Frank, 20 Nov 2026: "To se musí
// ukládat jenom jako na autosavy"; js/autosave.js lists them). No timer, no
// save on the way out, none on the death card. Resolving a saved pursuit
// amends just its police record. Reload still goes back to the last point. The
// campaign, the free roam after it and co-op all follow the same rule.

import * as wallet from './wallet.js';
import { hasPremium as housingAccess } from './premium/access.js';
import { homeChange } from './premium/homes/ledger.js';
import { readStand, trade as portTrade } from './premium/ventures/model.js';
import { hasPremium as portAccess } from './premium/access.js';
import { FREE_BAG_KEY, charge, relaxed, setPlayRules } from './playrules.js';
import { tickets } from './tickets.js';
import * as vitals from './vitals.js';
import * as fuel from './fuel.js';
import * as wanted from './wanted.js';
import { PRICE, kc } from './prices.js';
import { automaticTod, devTimeMode, setSoloTime } from './worldclock.js';
import { soloKey, soloStore } from './account-saves.js';
import { browserStore, blank, SAVE_KEY, makeStore, welcomeState, sanitize } from './savegame.js';
import { freeSlot, validFreeId } from './free-slots.js';
import { characterBag } from './free-bag.js';
import { welcomeStore, welcomeKey, takeRaceParking } from './welcome/return.js';
import { missionParking } from './welcome/mission-parking.js';
import { currentMemory, leaveMemory } from './welcome/memories/index.js';
import { isPursued } from './welcome/police-rule.js';
import { freeFilm } from './welcome/free-menu.js';
import { STATION_HOST } from './welcome/station-meet.js';
import { restoreKuba } from './welcome/campaign.js';
import { isPoint, notice, PART_ONE_END } from './autosave.js';
import { loadMyLook, saveMyLook, lookCodeFor, selectLookSlot, validLook, missingModel, decodeLook } from './characters/appearance.js';
import { Progress } from './progress.js';
import { Onboarding } from './onboarding.js';
import { JobBeacon } from './jobworld.js';
import { Garage } from './garage.js';
import { ShowSales } from './stores/showsales.js';
import { showPlaces } from './stores/showplaces.js';
import { carLabel } from './vehicles.js';
import { foodPlaceAt, nearestStop, snapStopToRoute, FOOD_TYPES } from './jobplaces.js';
import { StatsPanel } from './statspanel.js';
import { FoodPanel, CarPanel, energyOf } from './shoppanel.js';
import { anyPanelOpen } from './panel.js';
import { setObjective } from './tracker.js';
import { toast } from './toasts.js';
import { discover, contextTips, payAwards, food, foodScan } from './careertips.js';
import { startPoint as pickStart } from './startplace.js';
import { standY, groundReady, motorwaySave } from './savespot.js';
import { storyStart, newTrip, street, stationEntry, stationExit, kolinPlatform, pardubicePlatform } from './prologue-route.js';
import { start as heistStart } from './heist-route.js';
import { retry } from './story-retry.js';
import { HALL } from './anti-strike/hall-site.js';
import { region, regionId, regionKey, arrival } from './regions.js';
import { airportMarks } from './airport-marks.js';
import { mapPlaces, nearbyPlaces } from './worldmap/places.js';
import { MARKS as clubMarks } from './clubs/plan.js';
import { hotelMark } from './brezuvky/site.js';
import { PARTS, partOf } from './campaignparts.js';

let store = browserStore();

let h = null;                  // main.js's host (see careerHost there)
let state = blank();           // the loaded save, until attach() has applied it
let loadNote = null;           // 'corrupt' | 'newer' | null, said once in play
let online = null;
export const multiplayerKey = () => online && 'atc-mp-' + online.uid + '-' + online.world;
let startPick = null;          // the menu's START_PLACES id, or null
let solo = true;
let houses = null;

export function restoreBuildings(world) {
  houses = solo ? world?.interiors?.visit?.ledger : null;
  if (houses) restoreHouses(houses, state.buildings, regionId());
}
let freeroam = false;
let memory = null, memoryResult;
// The first sky and traffic update precede apply(). Keep the checkpoint
// hour until the first frame back in town, including races and train trips.
export let campaignTime = null;
let parkOnReturn = false;
export const returningFromMission = () => parkOnReturn;
export const memoryPart = () => memory?.part;
let welcomeOwner = null;
let freeGuard = null;
let savedPursuit = null;
let bagStorage = null;
export const freeBagStorage = () => bagStorage;
let freeIntro = null, meetSlot = null;
export const freeOpening = () => freeIntro;
export const freeMeet = () => !!meetSlot;
export const welcome = () => welcomeOwner && regionId() === 'cz' ? state.welcome : null;
// All free characters can play Kuba's story. Only the local welcome slot
// uses the revision-based storage and return ticket.
export const kubaCampaign = () => meetSlot ? state.welcome : welcome();
export const freeBagKey = () => welcomeOwner ? welcomeOwner + '-bag'
  : freeGuard?.id ? regionKey(freeGuard.owner) + '-bag' : regionKey(soloKey(FREE_BAG_KEY));
export const welcomeReady = () => applied && !pendingStand;
// Settle just the streamed floor during an otherwise suspended retry.
export const settleMissionGround = dt => standSaved(dt,true);
export const isFreePlay = () => freeroam;
export const ownedVehicle = () => garage?.car ?? null;
let progress = null, onb = null, introBeacon = null, introPin = null, garage = null;
let statsPanel = null, foodPanel = null, carPanel = null;
let applied = false;           // the save has been put into the live game
let played = 0, slowT = 0, markT = 0, trackT = 0;
let lastX = null, lastZ = null, lastSafe = null;
// A save made at the wheel on the D11: where the owned car goes in the save
// (its hard shoulder, js/savespot.js), valid while `ok`.
const carStop = { ok: false, cx: 0, cz: 0, h: 0, px: 0, pz: 0, py: 0, deck: false };
// The saved spot spawn() moved the player to, until standSaved() has found its
// floor: { x, z, y, t } (y NaN for an older save), or null.
let pendingStand = null;
const STAND_WAIT = 20;         // s: then stand on what there is rather than hover
let fuelT = -99, dryToldAt = -99, now = 0;
let unsavedTold = false;       // "nothing is being saved" has been said (once is enough)
const tips = {};
const marks = [];              // the one array both maps read
const pumps = [];              // fuel POIs seen so far: { x, z }
const onbCtx = { dt: 0, x: 0, z: 0, onFoot: false, inCar: false, walkedM: 0 };

// ---- before the world exists ------------------------------------------------

// Reject a stale handover before looking up a slot on a different account.
export function ownsChoice(choice) {
  if (choice?.memory !== undefined) return choice.mode === 'single' && choice.campaign === true &&
    !choice.freeroam && !choice.race && !choice.start && !arrival() && currentMemory(choice.memory);
  if (choice?.freeId !== undefined && (!validFreeId(choice.freeId) || !choice.freeOwner ||
      choice.mode !== 'single' || !choice.freeroam || choice.welcome || choice.race)) return false;
  if (choice?.welcomeOwner !== undefined && choice.welcomeOwner !== welcomeKey()) return false;
  if (choice?.freeOwner !== undefined && choice.freeOwner !== soloKey(freeSlot(choice.freeId))) return false;
  if (choice?.freeCheckpoint === undefined) return true;
  // The world can take a while to load after confirming a restart.
  const saved = (choice.welcome ? welcomeStore() : soloStore(regionKey(freeSlot(choice.freeId)))).peek();
  return saved.ok && choice.freeCheckpoint ===
    (choice.welcome ? saved.state.welcome?.revision : saved.state.savedAt);
}

export function choose(choice) {
  if (!ownsChoice(choice)) throw Error('Účet nebo postava se změnily.');
  memory = choice?.memory ?? null;
  memoryResult = choice?.memoryResult;
  heistOn = memory?.part === 2;
  replaying = null;
  selectedReplay = null;
  retry.isolate(memory);
  // An in-place race still needs the attached world until the return reload.
  if (!choice?.race) {
    applied = false;
    h = pendingStand = lastSafe = lastX = lastZ = null;
    carStop.ok = false;
    for (const key of Object.keys(tips)) delete tips[key];
  }
  houses = null;
  solo = choice?.mode !== 'server';
  online = !solo && choice.uid ? { uid: choice.uid, world: choice.world, version: choice.version } : null;
  startPick = typeof choice?.start === 'string' ? choice.start : null;
  freeroam = solo && !!choice?.freeroam;
  freeIntro = freeFilm(choice, regionId(), arrival());
  welcomeOwner = freeroam && !choice.race && choice.welcome === true && choice.realistic === true
    && (regionId() === 'cz' || arrival()?.carry?.live?.choice?.welcome) ? welcomeKey() : null;
  if (welcomeOwner) startPick = null; // a continuation may be far from Pardubice
  setPlayRules(choice);
  // A clean slot has nothing to restore. Never inherit another character's
  // stars, even when the next choice is made in this same document.
  savedPursuit = null;
  wanted.clear();
  // Keep the paid and free economies separate, including across accounts.
  // Neither a race nor a film replay can load or write an actual career.
  store = memory || choice?.race || freeIntro === 'replay' ? makeStore({ getItem:()=>null, setItem(){}, removeItem(){} })
    : online ? browserStore(regionKey(multiplayerKey()))
    : welcomeOwner ? (regionId() === 'cz' ? welcomeStore() : browserStore(welcomeOwner + '-' + regionId()))
    : soloStore(regionKey(freeroam ? freeSlot(choice.freeId) : SAVE_KEY));
  const res = store.load();
  freeGuard = freeroam && !choice.race && !welcomeOwner && freeIntro !== 'replay'
    ? { id:choice.freeId, owner:soloKey(freeSlot(choice.freeId)), savedAt:res.ok ? res.state.savedAt : null } : null;
  // Starting over is a new in-memory career. Keep the old checkpoint
  // (and its revision guard) until the first successful autosave.
  const restart = freeroam && choice.restartFree && !choice.race && !arrival() && res.ok &&
    (welcomeOwner ? choice.welcomeOwner === welcomeOwner : choice.freeOwner === freeGuard?.owner);
  if (res.reason !== 'empty' && !restart && !res.state.freeCharacter?.initial) freeIntro = null;
  state = restart ? { ...blank(), freeCharacter:res.state.freeCharacter } : res.state;
  const trip = arrival()?.carry?.testDrive;
  if (trip?.returning && trip.origin?.region===regionId() &&
      trip.checkpoint?.owner===driveOwner() && trip.checkpoint.revision===state.savedAt) {
    state = sanitize(trip.checkpoint.data);
  }
  if (freeGuard?.id && !state.freeCharacter && arrival() && choice.freeName)
    state.freeCharacter = { name:choice.freeName, realistic:!relaxed };
  bagStorage = null;
  if (state.freeCharacter && (freeGuard || welcomeOwner)) {
    const bag = characterBag(freeBagKey(),state.freeCharacter.bag,restart,
      () => bag === bagStorage && checkpointCurrent());
    bagStorage = bag;
  } else if (restart) {
    try { localStorage.removeItem(freeBagKey()); } catch {}
  }
  // A continuation can be anywhere, including a save far from the station.
  meetSlot = freeroam && regionId() === 'cz' && !choice.welcome && !choice.race &&
    !choice.campaign && freeIntro !== 'replay' && (!startPick || startPick === 'pardubice')
    ? { opening:freeIntro === 'start' } : null;
  if (welcomeOwner && regionId() === 'cz') {
    if (!state.welcome) state = { ...blank(), freeCharacter:state.freeCharacter,
      welcome: welcomeState({revision:res.state.welcome?.revision}) };
    else if (state.welcome.phase === 'film' && !state.freeCharacter?.initial) state.welcome.phase = 'explore';
  } else if (meetSlot) {
    state.welcome ??= welcomeState({phase:freeIntro === 'start' ? 'film' : 'explore'});
    if (!freeIntro && state.welcome.phase === 'film') state.welcome.phase = 'explore';
  } else if (!freeroam || choice.race || choice.campaign) delete state.welcome;
  if (kubaCampaign()) restoreKuba(state.welcome);
  campaignTime = solo && kubaCampaign() && !arrival() && state.savedAt > 0 && Number.isFinite(state.tod)
    ? state.tod : null;
  parkOnReturn = (takeRaceParking(store,state) || memoryResult > 0) && !!kubaCampaign();
  const carried = arrival()?.carry?.live;
  if (carried?.wardrobe && carried.choice?.uid === choice.uid && carried.choice?.world === choice.world)
    state.wardrobe = readWardrobe(carried.wardrobe);
  setOutfit(outfitOwner(), closet().worn);
  // A position belongs to the region it was taken in (js/regions.js): Mahé's
  // metres are not Pardubice's. Another region's spot is dropped, the rest of
  // the career (money, car, stats) comes along.
  if (state.pos && (state.pos.rg ?? 'cz') !== regionId()) state = { ...state, pos: null };
  // the look chosen in the creator lives in localStorage; a save made with one
  // brings it back to a browser that lost it
  if (online) {
    // Only the explicit return choice uses the authenticated world's position.
    // City starts and flights must ignore the local career save.
    state.pos = choice.resume && choice.position?.rg === regionId() ? choice.position : null;
    state.onb.done = true;
  }
  if (!online && !memory) {
    // A linked race must not initialize the ordinary free character from a legacy campaign.
    const owner = freeIntro === 'replay' ? 'atc-film' : choice?.race ? 'atc-race'
      : freeGuard?.id ? regionKey(freeGuard.owner) : welcomeOwner;
    selectLookSlot(freeroam, state.look, owner ? key => owner + ':' + key : soloKey);
    if (freeroam && !choice.race && (!arrival() || !state.look) && validLook(choice.freeLook))
      state.look = saveMyLook(choice.freeLook);
  }
  if (freeroam || memory) state.onb.done = true;
  if (memory?.part === 2) state.prologue = 'done';
  let story = freeroam ? null : storyStart(solo, startPick, state.prologue, res.reason === 'empty');
  if (!story && choice?.campaign && campaignHere()) story = 'bridge';
  // The live wanted module only receives the checkpoint later, in apply().
  if (story && story !== 'done' && !relaxed && !state.owed && wanted.savedStars(state.wanted)) {
    story = state.prologue = null;
  }
  if (story && story !== 'done') {
    state.onb.done = true;
    beginStory();
  }
  loadNote = res.reason === 'corrupt' || res.reason === 'newer' ? res.reason : null;
}

/** A chapter selects the objective. The position is always in the streamed world. */
export const storyTrip = () => state.storyTrip;
export function activeStory() {
  // (the campaign is Czech: on Mahé there is no chapter to play)
  return solo && !freeroam && startPick !== 'praha' && region().czech ? state.prologue : null;
}
// THE CAMPAIGN IS NOT SAVED BEFORE ITS END (Frank, 18 Nov 2026): a missed train
// or a death starts it again from the street in Kolín, and so does closing the
// tab. The chapter lives in memory only; the first write is the one for 'done'.
function beginStory() {
  let previous = state.storyTrip?.platform;
  if (!memory) try { previous = Number(localStorage.getItem('atc-last-platform')); } catch {}
  state.prologue = 'bridge';
  state.pos = null;
  state.storyTrip = newTrip(previous);
  if (!memory) try { localStorage.setItem('atc-last-platform', state.storyTrip.platform); } catch {}
}
export function checkpointStory(stage) {
  if (isPursued(wanted)) return;
  if (memory && (memory.part !== 1 || !partOneRunning())) return;
  if (stage === 'done' && state.prologue === 'done') return;
  state.prologue = stage;
  if (stage === 'done') retry.clear();   // part two's films are new to him
  if (memory && stage === 'done') return leaveMemory(memory, true);
  // part one of the campaign is a mission completed: its end is a point, and
  // the one write made while part two is still ahead (only part one holds it)
  if (stage === 'done' && applied) savePassed({held:partOneRunning()});
  if (stage === 'done') {
    if (replaying === 'part1') replaying = null;
    const next = nextPart();
    missionPassed(PARTS[0].title,{detail:next ? 'Další mise · ' + next.title + ' · ' + next.place : 'Kampaň zopakována'});
  }
}
/** The campaign from its first frame again: a new platform, a full countdown. */
export function restartStory() {
  beginStory();
  return state.storyTrip;
}
const partOneRunning = () => !!state?.prologue && state.prologue !== 'done' && solo && !freeroam && startPick !== 'praha';
const storyRunning = () => !!memory || partOneRunning() || heistPending();

// PART TWO (js/heist.js) is DUE once part one is saved as done, and RUNS only
// once it has been started: at its start mark by Vašek's door, from the
// Kampaně tab, or as a replay (Frank, 25 Nov 2026: a part never begins by
// itself when the last one ends). It is played in one sitting like part one:
// nothing is written while it runs, and the next write says it is over. The
// start lives in memory, so a save made between the parts, or by an older
// build that started part two on its own, opens in free roam with the mark.
let heistOn = false;
const campaignHere = () => !!state && solo && !freeroam && startPick !== 'praha' && region().czech;
const heistDue = () => campaignHere() && state.prologue === 'done' && state.heist !== 'done';
export function heistPending() {
  return heistOn && heistDue();
}
export function completeHeist() {
  if (isPursued(wanted)) return;
  if (state.heist === 'done' || (memory && (memory.part !== 2 || !heistPending()))) return;
  retry.clear();
  if (memory) {
    heistOn = false;
    state.heist = 'done';
    return leaveMemory(memory, true);
  }
  // THE BRIEFCASE IS PAID ONCE (Frank, 22 Nov 2026: the money was never added
  // to the wallet; and whoever plays the part again gets nothing a second
  // time, and is told so). A save that finished part two before this existed
  // has never been paid, so its first replay pays.
  const pay = heistReward();
  const amount = missionCredit(wallet,pay,'kufřík');
  if (pay) state.heistPaid = true;
  state.heist = 'done';
  replaying = null;
  heistOn = false;
  if (applied) savePassed({held:storyRunning()});
  missionPassed(PARTS[1].title,{amount,detail:pay ? 'Peníze z kufříku jsou tvoje.' : 'Odměnu už máš, podruhé se nevyplácí.'});
}
/** What finishing part two would pay now: the briefcase, or 0 once it has been paid. */
export function heistReward() {
  return memory || state.heistPaid ? 0 : PRICE.story.briefcase;
}
/** The last line of part two's end card: what he gets, or that he does not. */
export function heistRewardNote() {
  if (memory) return 'Peníze z kufříku jsou na operaci dcery.';
  return heistReward()
    ? 'Poslední vlak · v kufříku ' + kc(PRICE.story.briefcase)
    : 'Opakování · odměnu ' + kc(PRICE.story.briefcase) + ' už máš, podruhé se nevyplácí';
}

// ---- playing a finished campaign again (js/campaignmenu.js) -----------------
// A replay lives in memory like the campaign itself: the chapter is put back
// to its start, nothing is written while it runs, and its end writes the same
// 'done' the save already held. Closing the tab in the middle changes nothing.
let replaying = null;          // 'part1' | 'part2' while a finished part is played again
let selectedReplay = null;     // Only a start mark, never a running or saved replay
export const replayOf = () => replaying;
/** The campaigns there are, for the settings tab. */
// (a part being replayed is still a finished one: its card must not say otherwise)
export function campaigns() {
  const able = campaignHere() && applied;
  const busy = partOneRunning() || heistPending();
  const done = { part1: state?.prologue === 'done', part2: state?.heist === 'done' };
  return {
    able, busy, replaying, freeroam, memory:memoryPart(),
    running: partOneRunning() ? 'part1' : heistPending() ? 'part2' : null,
    list: PARTS.map((p) => ({ id: p.id, title: p.title, sub: p.sub, place: p.place,
      done: done[p.id] || replaying === p.id,
      reward: !memory && p.id === 'part2' ? PRICE.story.briefcase : 0, paid: p.id === 'part2' && !!state?.heistPaid })),
  };
}
/**
 * The part that waits at its start mark: the first one not yet finished, or
 * null (all done, one running, a replay on, co-op, Prague, free roam, Mahé).
 * { id, n, title, sub, at: { x, z, h }, place } (js/campaignparts.js).
 */
export function nextPart() {
  if (!campaignHere() || !applied || storyRunning() || replaying) return null;
  if (state.prologue !== 'done') return partOf('part1');
  if (state.heist !== 'done') return partOf('part2');
  return null;
}
/** May this part be started now: a finished one again, or the one that waits. */
export const canStart = (part) => canReplay(part) || nextPart()?.id === part;
export function choosePart(part) {
  if (!canStart(part)) return null;
  selectedReplay = canReplay(part) ? partOf(part) : null;
  return partOf(part);
}
export const waitingPart = () => selectedReplay ?? nextPart();
/**
 * Start `part`: the replay of a finished one, or the first play of the one
 * that waits. Returns where it begins ({ x, z, h? }), or null. main.js moves
 * the player there under the black card, as for a replay.
 */
export function beginPart(part) {
  if (isPursued(wanted)) return null;
  if (canReplay(part)) return beginReplay(part);
  if (nextPart()?.id !== part) return null;
  selectedReplay = null;
  if (part === 'part1') { beginStory(); return startPoint(); }
  heistOn = true;
  return { ...partOf('part2').at };
}
/**
 * QUIT THE PART THAT RUNS (Frank, 25 Nov 2026: "kampan se musi dat ukoncit").
 * Nothing is written: a part is saved only at its end, so the save on disk is
 * already the game from before it began. A first play is unfinished again and
 * waits at its start; a replay leaves the part finished as it was. Whatever
 * happened meanwhile in the live game (money, the clock) stays.
 */
export function quitCampaign() {
  if (memory) { leaveMemory(memory, false); return true; }
  if (!partOneRunning() && !heistPending() && !replaying) return false;
  if (partOneRunning()) state.prologue = replaying === 'part1' ? 'done' : null;
  if (heistOn) { heistOn = false; if (replaying === 'part2') state.heist = 'done'; }
  replaying = null;
  return true;
}
/** May this part be started again now? Only a finished one, and never over a running one. */
export function canReplay(part) {
  if (memory) return false;
  const c = campaigns();
  return c.able && !c.busy && !!c.list.find((p) => p.id === part)?.done;
}
/**
 * Put the campaign back to the start of `part`. Returns where it begins
 * ({ x, z, h? }), or null when it may not be replayed. main.js moves the
 * player there and starts the part the way it starts after a failure.
 */
export function beginReplay(part) {
  if (isPursued(wanted)) return null;
  if (!canReplay(part)) return null;
  selectedReplay = null;
  replaying = part;
  retry.mark();                // he has seen its films: T skips them
  if (part === 'part1') { beginStory(); return startPoint(); }
  state.heist = null;          // part two is pending again; the save still says done
  heistOn = true;
  return { ...PART_ONE_END };
}

/** Where boot begins, before the world exists: the save's spot when it is in
 *  the city the menu shows, else that city's square (js/startplace.js).
 *  { x, z, heading, place, saved }. A start in the other city drops the
 *  saved position, so spawn() below does not walk the player back to it. */
export function startPoint() {
  const chapter = activeStory();
  if (chapter && chapter !== 'done') {
    const fallback = { bridge: street, station: stationEntry, coach: kolinPlatform, arrival: pardubicePlatform, forecourt: stationExit }[chapter];
    const p = state.pos ?? fallback;
    const place = p.x < -38000 ? { name: 'Kolín', to: 'do Kolína' } : pickStart(null, p).place;
    return { x: p.x, z: p.z, heading: p.h, place, saved: !!state.pos };
  }
  if (heistPending()) {
    const p = heistStart;
    return { x: p.x, z: p.z, heading: p.h, place: pickStart(null, p).place, saved: true };
  }
  const sp = pickStart(startPick, state.pos);
  if (!sp.saved && state.pos) state = { ...state, pos: null };
  return sp;
}

/** Stand the player where the save left them. The tile under that spot is
 *  fetched first, so the boot warm-up builds the right neighbourhood. */
export async function spawn(player, city) {
  const p = state.pos;
  if (!p) return;
  try {
    await Promise.race([
      Promise.resolve(city.ensureTiles?.(p.x, p.z)),
      new Promise((r) => setTimeout(r, 12000)),
    ]);
  } catch { /* a tile that will not load: the streamer retries in play */ }
  player.pos.x = p.x; player.pos.z = p.z; player.heading = p.h;
  // The height is put down later (standSaved), once the world can say which
  // level is there: here the terrain has not even arrived. Until then the
  // walk controller would take the LOWEST level under a deck (the player
  // starts at y 0, so everything is overhead): the riverbed under Charles
  // Bridge, the D11 under an overpass.
  pendingStand = { x: p.x, z: p.z, y: Number.isFinite(p.y) ? p.y : NaN, t: 0 };
  if (Number.isFinite(p.y)) { player.y = p.y; player.vy = 0; }
}

// Stand the restored player on the saved level, as soon as the chunk cell,
// the height map and the earthworks under the spot are in (js/savespot.js
// groundReady). Until then they are held where the save was taken (or, for an
// old save with no height, kept from falling), so a restore that runs before
// the bridge's tile exists does not drop them into the river under it.
function standSaved(dt, mission = false) {
  const ps = pendingStand, p = h?.player, world = h?.world;
  if (!ps || !p || !world) return;
  // anything else moved them (a teleport, a car, the death card): not ours now
  if (p.inCar || h.game?.car || vitals.down() || Math.abs(p.pos.x - ps.x) > 0.5 || Math.abs(p.pos.z - ps.z) > 0.5) {
    pendingStand = null;
    return;
  }
  ps.t += dt;
  // A loaded Palác deck supports a returning customer independently of
  // the terrain tile beneath it. Only trust a match at the saved height.
  const mall = world.interiors?.palac;
  const deck = Number.isFinite(ps.y) && mall?.covered?.(ps.x, ps.z)
    ? mall.floor(ps.x, ps.z, ps.y + .3) : NaN;
  const onDeck = Math.abs(deck - ps.y) < .05;
  // A paved square without indexed roads can fail groundReady even
  // after streaming. For a live retry, match the recorded walkable floor
  // across a fully built neighbourhood before releasing the player.
  const sameFloor = mission && Number.isFinite(ps.y) && world.ready(p.pos) &&
    world.terrain.ready(ps.x,ps.z) && Math.abs(world.supportY(ps.x,ps.z,ps.y+.3)-ps.y)<.3;
  if (!onDeck && !sameFloor && !groundReady(world, ps.x, ps.z) && ps.t < STAND_WAIT) {
    if (Number.isFinite(ps.y)) p.y = ps.y;
    p.vy = 0;
    return;
  }
  p.y = onDeck ? deck : standY(world, ps.x, ps.z, ps.y);
  p.vy = 0; p.grounded = true;
  pendingStand = null;
}

// ---- wiring -------------------------------------------------------------------

export function attach(host) {
  h = host;
  progress = new Progress(state.stats, state.ach);
  onb = new Onboarding(state.onb);
  Object.assign(tips, state.onb.tips);
  played = state.played;
  garage = new Garage(h, () => h === host && applied && !vitals.down() && !storyRunning() && checkpointCurrent(), solo);
  if (h.world?.stores) {
    h.world.stores.sales = new ShowSales(h, garage, wallet, () => applied && playable() && !storyRunning(), car => {
      progress.bump('carsBought');
      const p = h.player.pos;
      rebuildMarks(p.x,p.z);
      const metres = Math.round(Math.hypot(car.x-p.x,car.z-p.z));
      toast(carLabel(car), { icon:'🚗', kind:'good', sub:'Tvoje auto čeká venku · ' + metres + ' m · E nasednout' });
    });
  }
  introBeacon = new JobBeacon(h.scene);
  introPin = null;
  statsPanel = new StatsPanel();
  foodPanel = new FoodPanel({ onBuy: buyFood, money: wallet.money });
  carPanel = new CarPanel({ money: wallet.money, garage,
    onBuy: (car, quote) => {
      if (!playable() || garage.carAt(h.player.pos.x, h.player.pos.z) !== car || !garage.buy(car, quote)) return false;
      progress.bump('carsBought');
      // (kept by the next autosave point, not now: nothing is written in between)
      toast('Auto je tvoje', { icon: '🚗', kind: 'good', sub: 'Najdeš ho na mapě' });
      return true;
    },
    onCanister: (car) => {
      if (!garage.canister(car)) return false;
      toast('Palivo doplněno', { icon: '⛽', kind: 'good' });
      return true;
    },
    onRepair: (car) => {
      if (!garage.repair(car)) return false;
      progress.bump('repairs');
      toast('Opraveno', { icon: '🔧', kind: 'good' });
      return true;
    } });

  const key = (code, fn) => h.input.onKey(code, () => { if (playable()) fn(); });
  key('KeyG', () => (statsPanel.isOpen ? statsPanel.close() : openStats()));
  key('KeyB', () => (carPanel.isOpen ? carPanel.close() : openCar()));
  key('KeyX', () => {
    if (onb.done || anyPanelOpen()) return;
    onb.skip();
    guideIntro(null);
    toast('Úvod přeskočen', { icon: '⏭️', sub: 'G přehled · M mapa' });
  });

  // Money out is a statistic whoever spent it; a fill-up is counted once per
  // stop, not once per koruna the pump bills.
  wallet.onChange((money, delta, what) => {
    if (!applied || what === 'set') return;
    if (delta < 0) progress.addSpent(-delta);
    if (what === 'výkup zvěře') progress.addEarned(delta);
    if (what === 'palivo') {
      if (now - fuelT > 8) progress.bump('refuels');
      fuelT = now;
    }
  });
  // The police settle up at the hospital: a fine per star, then a clean sheet.
  // Paid as far as the wallet goes, because pay() is all-or-nothing and being
  // broke must not be the way to keep the stars AND the money.
  vitals.onRevive(reason => {
    if (reason === 'mission') return;
    const stars = wanted.stars();
    // main.js has stood the body up at the hospital before reviving it: that
    // is where the next autosave point finds you, whether or not the feet have
    // found the ground by then
    // (no height: the hospital is stood on its own floor, see js/savespot.js)
    if (lastSafe && h?.player) { lastSafe.x = h.player.pos.x; lastSafe.z = h.player.pos.z; lastSafe.y = NaN; }
    // under the first star there is nothing to fine, but the residue goes
    // too: as in GTA, you wake up with a clean sheet (the pending calls were
    // hung up at the death itself, js/crimelaw.js)
    if (stars <= 0) { if (wanted.heat() > 0) wanted.clear(); return; }
    const fine = payFine(stars);
    wanted.clear('hospital');
    toast('Pokuta ' + kc(fine), { icon: '🚓', kind: 'warn', sub: 'Hledanost smazána' });
  });
  // Going down writes nothing, and neither does closing the tab (there is no
  // pagehide or visibilitychange writer any more): both leave the save as the
  // last autosave point wrote it. A save from an older build can still carry
  // an unpaid hospital bill (`owed`), and loading that one pays it.

  // boot has warmed the spawn's neighbourhood by now: usually it can stand at once
  standSaved(0);
}

// Keys only act in play, and never under somebody else's modal (the settings
// panel or the map).
function playable() {
  if (!h || h.game.mode !== 'play' || vitals.down()) return false;
  return !document.body.dataset.panelOpen || anyPanelOpen();
}

// What the police take per star, as far as the wallet goes: pay() is
// all-or-nothing, and being broke must not be the way to keep the stars AND
// the money. Returns what was paid.
function payFine(stars) {
  const fine = Math.max(0, Math.min(wallet.money(), stars * PRICE.fine.perStar));
  if (fine > 0) wallet.pay(fine, 'pokuta');
  return fine;
}

// The bill a save written on the death card carries: the same two charges, in
// the same order, as the live game makes four seconds after you fall. The fee
// is atomic like main.js's own (a player who cannot cover the bed wakes up
// owing nothing), then the fine.
function settleOwed(stars) {
  const fee = wallet.pay(PRICE.hospital.fee, 'nemocnice') ? PRICE.hospital.fee : 0;
  const fine = stars > 0 ? payFine(stars) : 0;
  toast('Probouzíš se v nemocnici', { icon: '🏥', kind: 'warn', ms: 8000,
    sub: 'Léčba ' + kc(fee) + (stars > 0 ? ' · pokuta ' + kc(fine) : '') });
}

// Said once, when it turns out nothing is being kept: the browser blocks site
// storage, or it is full. Everything else about the game works, which is
// exactly why it has to be said.
function tellUnsaved() {
  if (unsavedTold) return;
  unsavedTold = true;
  toast('Hra se neukládá', { icon: '⚠️', kind: 'warn', ms: 12000,
    sub: welcomeOwner || meetSlot ? 'Zkontroluj profil, volné místo a rozehranou hru v jiné kartě. Původní pozice zůstala zachovaná.'
      : 'Prohlížeč nepovolil úložiště. Postup po zavření zmizí.' });
}

// Put the saved game into the live one on the first step after boot.
function apply() {
  applied = true;
  const s = state;
  const came = arrival();
  const live = came?.carry?.live;
  // Menu resumes on another map and some test drives carry only the choice.
  // A full handover always includes the wallet, even when it is empty.
  const useLive = Number.isFinite(live?.money);
  if (s.savedAt > 0) {
    wallet.setMoney(s.money);
    h.footCombat?.restoreWeapons(s.guns, h.player);
    h.world?.stores?.traders?.pocket.restore(s.lsd);
    tickets.restore(s.tickets);
    vitals.restore(s.vitals);
    garage.restore(s.car, solo, s.fleet);
    if (solo && s.tod !== null) setSoloTime(s.tod);
    if (s.pos) h.camReset?.();
    // A live handover supplies its own search. Dispatch only once.
    if (!useLive && s.wanted.heat > 0) restorePursuit(s);
    if (s.owed && !relaxed) settleOwed(s.owed.stars);
    else if (memoryResult === undefined && !s.freeCharacter?.initial && activeStory() !== 'forecourt' && !arrival() && !storyRunning())
      toast('Vítej zpět', { icon: '💾', sub: kc(s.money) + ' · pokračuješ od posledního uložení', ms: 7000 });
  }
  // Arrived from another region (js/regions.js): the game as it was the moment
  // you left beats the last save (the ticket is paid), but it is NOT written,
  // saves stay autosave-only. The flight's landing hour too, alone only.
  if (useLive) applyLive(live);
  const landTod = came?.carry?.flight?.tod;
  if (solo && Number.isFinite(landTod)) setSoloTime(((landTod % 1) + 1) % 1);
  if (loadNote === 'corrupt')
    toast('Uložená hra se nedala načíst', { icon: '⚠️', kind: 'warn', sub: 'Začínáš novou. Původní data jsou odložená.', ms: 9000 });
  if (loadNote === 'newer')
    toast('Uložená hra je z novější verze', { icon: '⚠️', kind: 'warn', sub: 'Tahle verze ji nepřepíše. Hraješ bez ukládání.', ms: 9000 });
  // (the newer-version case has just said so in its own words)
  else if (!store.writable()) tellUnsaved();
  if (h.minimap) h.minimap.markers = marks;
  if (h.worldMap) h.worldMap.markers = marks;
  if (h.minimap) void mapPlaces();
  const city = h.world?.city;
  const takePumps = (pois) => { for (const p of pois ?? []) if (p.t === 'fuel' && p.p) pumps.push({ x: p.p[0], z: p.p[1], shop: !!p.shop }); };
  takePumps(city?.pois);
  city?.onTileLoaded?.((t) => takePumps(t.pois));
}

// ---- crossing to another region (js/regions.js) ------------------------------
// What a reload would otherwise roll back to the last autosave: money, health,
// the stars on you, and the menu's choice (co-op or alone) so the other side
// boots straight into play. main.js hands this to regions.setCarryHook.
export function live() {
  return {
    wardrobe: readWardrobe(state.wardrobe),
    money: wallet.money(),
    lsd: h?.world?.stores?.traders?.pocket.count ?? 0,
    guns: h?.footCombat?.arms.snapshot() ?? [],
    vitals: { hp: vitals.hp(), armour: vitals.armour(), energy: vitals.energy() },
    wanted: wanted.snapshot(),
    ...(savedPursuit && { pursuitCheckpoint:savedPursuit.ref }),
    choice: { mode: solo ? 'single' : 'server', start: startPick, freeroam, ...online,
      ...(freeGuard && { freeOwner:freeGuard.owner, freeId:freeGuard.id }),
      ...(freeGuard?.id && { freeLook:state.look || loadMyLook() }),
      ...(state.freeCharacter && { freeName:state.freeCharacter.name }),
      ...(welcomeOwner ? { welcome: true, welcomeOwner } : {}), realistic: (freeroam || !solo) && !relaxed },
  };
}
function applyLive(l) {
  if (Number.isFinite(l.money)) wallet.setMoney(l.money);
  h.footCombat?.restoreWeapons(l.guns, h.player);
  h.world?.stores?.traders?.pocket.restore(l.lsd);
  if (l.vitals) vitals.restore(l.vitals);
  wanted.restore(l.wanted);
  if (l.pursuitCheckpoint) trackPursuit(state.savedAt, l.pursuitCheckpoint);
}

// ---- saving -------------------------------------------------------------------

function driveOwner() {
  return regionKey(multiplayerKey() || welcomeOwner || freeGuard?.owner || soloKey(SAVE_KEY));
}

// Cross-region test drives round-trip the current state in the one-shot
// handover. Never commit a save or overwrite a later edit from a second tab.
export function testDriveCheckpoint() {
  if (!checkpointCurrent()) throw Error('Uložená hra se změnila.');
  return { owner:driveOwner(), revision:store.peek().state.savedAt,
    data:{ ...snapshot(), savedAt:Date.now() } };
}

function snapshot() {
  const car = garage.snapshot();
  // the owned car, driven on the D11 when the save is taken, is saved on its
  // hard shoulder beside where its driver is saved (see update)
  if (car && carStop.ok && h.game.car && h.game.car === garage.car) {
    car.x = carStop.cx; car.z = carStop.cz; car.h = carStop.h;
  }
  return {
    ...(state.welcome ? { welcome: state.welcome } : {}),
    ...(state.freeCharacter && { freeCharacter:{ name:state.freeCharacter.name, realistic:!relaxed,
      bag:bagStorage?.snapshot() } }),
    ...(state.ventures !== undefined && { ventures: state.ventures }),
    ...(state.homes !== undefined && { homes: state.homes }),
    wardrobe: readWardrobe(state.wardrobe),
    money: wallet.money(),
    guns: h?.footCombat?.arms.snapshot() ?? [],
    lsd: h?.world?.stores?.traders?.pocket.count ?? 0,
    tickets: tickets.snapshot(),
    buildings: changedHouses(houses, state.buildings, regionId()),
    prologue: state.prologue,
    heist: state.heist ?? null,
    heistPaid: !!state.heistPaid,
    storyTrip: state.storyTrip,
    pos: lastSafe && regionId() !== 'cz' ? { ...lastSafe, rg: regionId() } : lastSafe,
    tod: solo ? automaticTod() : null,
    played: Math.round(played),
    vitals: { hp: vitals.hp(), armour: vitals.armour(), energy: vitals.energy() },
    car, fleet:garage.snapshotFleet(),
    stats: progress.stats, ach: progress.unlocked,
    onb: { ...onb.toJSON(), tips },
    wanted: wanted.snapshot(),
    owed: null,
    look: online ? null : missingModel(state.look) ? state.look : lookCodeFor(outfitOwner()) || loadMyLook(),
  };
}

/**
 * An autosave point has been reached (js/autosave.js POINTS: 'mission' now,
 * 'sleep' once there is a flat): write the game as it is this frame and say
 * "Uloženo". Refused (false, nothing written)
 * for a point that is not one, while down (the body is mid-teleport), before
 * the loaded save has been applied (that would overwrite it blank) and while
 * a campaign part runs (its end is the point: checkpointStory, completeHeist).
 */
export function autosave(point) {
  return write(point, storyRunning());
}

// Bag.changeEquipment has staged the item and rolls it back if we decline.
// Include it in the character checkpoint with the post-purchase balance
// before publishing the debit to the wallet and its synchronous listeners.
export function payEquipment(bag, price, name) {
  if (!bag || bag !== h?.world?.stores?.bag || !wallet.canPay(price)) return false;
  const cost = charge(price);
  if (!cost) return true;
  const stats = { ...progress.stats, spent: progress.stats.spent + cost };
  if (!write('equipment', storyRunning(), { money: wallet.money() - cost, stats }, true)) return false;
  return wallet.pay(cost, name);
}

const portSlot = () => relaxed ? 'relaxed' : 'realistic';
export function ventureState() {
  const slots = state.ventures;
  if (slots !== undefined && (!slots || typeof slots !== 'object' || Array.isArray(slots))) return null;
  return slots?.[portSlot()];
}

// Persist the exact new balance in the same checkpoint as the sale. Only
// publish to the live wallet after storage accepts it, including its revision.
export function saveVenture(previous, action, input, shore) {
  if ((!freeGuard && !welcomeOwner) || regionId() !== 'cz' || !dressingReady() ||
      previous === null || previous !== ventureState() || !h.player.grounded ||
      (!portAccess() && action !== 'unload') ||
      ![shore?.x, shore?.z, shore?.y].every(Number.isFinite)) return false;
  const { next, cost, label } = portTrade(readStand(previous), action, input);
  if (!next || !(cost < 0 ? wallet.canEarn(-cost) : wallet.canPay(cost))) return false;
  const ventures = { ...state.ventures, [portSlot()]: next };
  const price = charge(cost), money = wallet.money() - price;
  const stats = { ...progress.stats };
  if (price > 0) stats.spent += price;
  if (price < 0) stats.earned -= price;
  if (!write('ventures', false, { ventures, money, stats, pos: shore }, true)) return false;
  state.ventures = ventures;
  if (cost < 0) { progress.addEarned(-cost); wallet.earn(-cost, label); }
  else if (cost > 0) wallet.pay(cost, label);
  return true;
}

// The home and its price must survive or roll back together. The saved
// balance already includes the debit before wallet listeners see the sale.
const homeSlot = () => relaxed ? 'relaxed' : 'realistic';
export function homeState() {
  const slots = state.homes;
  if (slots === undefined) return undefined;
  return slots && typeof slots === 'object' && !Array.isArray(slots) ? slots[homeSlot()] : null;
}

export function saveHome(previous, id, action) {
  if ((!freeGuard && !welcomeOwner && !online) || regionId() !== 'cz' || !dressingReady() ||
      !h.player?.grounded || !housingAccess() || previous !== homeState()) return false;
  const change = homeChange(previous, id, action);
  if (!change || !wallet.canPay(change.cost)) return false;
  const homes = { ...state.homes, [homeSlot()]: change.next };
  const cost = charge(change.cost);
  const stats = { ...progress.stats, spent: progress.stats.spent + cost };
  if (!write('homes', false, { homes, money: wallet.money() - cost, stats }, true)) return false;
  state.homes = homes;
  if (cost) wallet.pay(cost, 'nemovitost');
  return true;
}

// Welcome checkpoints include the whole career in the same local write.
// The activity itself supplies the feedback for these milestones.
export function saveWelcome({ passed = false } = {}) {
  if (!kubaCampaign()) return false;
  return passed ? savePassed({quiet:true}) : write('mission', false, null, true);
}

// Commit the new bay with the mission. A refused save leaves the car
// where the previous checkpoint and the other tab expect to find it.
function savePassed({held = false, quiet = false, returning = false}) {
  const parking = !held && solo && applied && missionParking(h, garage);
  if (returning && !parking) return;
  // A return already has its checkpoint. Do not copy any startup defaults
  // over the saved time, player, wardrobe or inventory while loading.
  const changes = parking ? { ...(returning && state), car:parking.saved } : null;
  if (!write('mission', held, changes, quiet)) return false;
  if (parking) parking.apply();
  return true;
}
// Hand over the revision we actually wrote, never a later tab's checkpoint.
export function saveForMemory() {
  if (!freeroam || !welcomeReady() || isPursued(wanted) || !saveWelcome()) return null;
  return welcomeOwner ? { welcome:true, owner:welcomeOwner, realistic:true, revision:state.welcome.revision }
    : { owner:freeGuard.owner, freeId:freeGuard.id, realistic:!relaxed, revision:freeGuard.savedAt };
}

// Each real second behind the loading screen would cost a minute in town.
export function revealMemoryReturn() {
  if (campaignTime !== null && devTimeMode() === 'auto') setSoloTime(campaignTime);
  campaignTime = null;
  if (memoryResult === undefined) return;
  if (memoryResult>0) {
    missionPassed(memoryResult===1 ? '7A · Poslední vlak' : '7B · Auto pod Kunětickou horou',{
      detail:memoryResult===1 ? 'Další vzpomínku najdeš u Vaškovy garáže Na Staré poště.' :
        'Peníze z kufříku patří tátovi na operaci dcery.',
    });
  } else toast(memoryResult < 0 ? 'Vzpomínku se nepodařilo uložit' : 'Zpátky v současnosti', {
    icon:'🎬', kind:memoryResult < 0 ? 'warn' : 'good', ms:5500,
    sub:'U Vaškovy garáže ji můžeš zkusit znovu. Trasu najdeš v mobilu v Kampaních.',
  });
  memoryResult = undefined;
}
// A new free game's first checkpoint is the handover, including a skip.
// Never replace a save that appeared while the film was running.
export function saveFreeOpening() {
  if (!meetSlot?.opening || !saveFreeVisit()) return false;
  meetSlot.opening = false;
  return true;
}
export function saveFreeVisit() {
  return !!meetSlot && write('mission', false, null, true);
}
// Purchases and autosaves share the same guard, including the time between
// the station handover and the grid. Merely checking never writes a backup.
function checkpointCurrent() {
  // Multiplayer saves are local to the account and world. A second tab
  // must not erase a deed from the first, even through an unrelated save.
  if (online) {
    const disk = store.peek();
    return JSON.stringify(disk.state.homes) === JSON.stringify(state.homes);
  }
  if (welcomeOwner) {
    if (welcomeOwner !== welcomeKey()) return false;
    if (regionId() !== 'cz') return true;
    const current = store.peek();
    return (current.reason === 'empty' ? '' : current.state.welcome?.revision) === state.welcome?.revision;
  }
  if (!freeGuard) return true;
  if (freeGuard.owner !== soloKey(freeSlot(freeGuard.id))) return false;
  const current = store.peek();
  return current.ok ? current.state.savedAt === freeGuard.savedAt
    : current.reason === 'empty' && freeGuard.savedAt === null;
}

// The old death card already bills the player for these stars.
function restorePursuit(checkpoint) {
  wanted.restore(checkpoint.owed ? null : checkpoint.wanted);
  trackPursuit(checkpoint.savedAt);
}

// Bind only a pursuit actually restored from, or written to, this checkpoint.
// One pursuit may escalate many times. Any reset breaks the association.
function trackPursuit(savedAt, carried = null) {
  savedPursuit = null;
  if (!wanted.stars() || memory || !savedAt) return;
  const {ok, state:s} = store.peek();
  if (!ok || s.savedAt !== savedAt || s.owed || !s.wanted.heat) return;
  // A live crossing may carry more stars than the original checkpoint.
  // Keep the link only if both maps share that very same save.
  const owner = soloKey('');
  const ref = JSON.stringify([owner, store.key, savedAt, s.welcome?.revision, s.wanted]);
  if (carried ? ref !== carried : s.wanted.heat !== +wanted.heat().toFixed(1)) return;
  savedPursuit = { owner, ref, stamp:JSON.stringify(s) };
}

wanted.onStars((stars, prev, reason) => {
  if (stars || !savedPursuit) return;
  const pursuit = savedPursuit;
  savedPursuit = null;
  if (reason !== 'escaped' && reason !== 'released' && reason !== 'hospital') return;
  if (!applied || !h || vitals.down() || pursuit.owner !== soloKey('') || !checkpointCurrent()) return;
  const {ok, state:checkpoint} = store.peek();
  if (!ok || JSON.stringify(checkpoint) !== pursuit.stamp) return;
  // Never take a live snapshot here. Keep the saved position, mission,
  // wallet, bag and time. Free slots use savedAt as their revision token.
  checkpoint.wanted = { heat:0, crime:'' };
  const savedAt = checkpoint.savedAt + (freeGuard ? 1 : 0);
  if (!store.save(checkpoint, savedAt)) { tellUnsaved(); return; }
  if (freeGuard) freeGuard.savedAt = savedAt;
  if (welcomeOwner && regionId() === 'cz') state.welcome.revision = checkpoint.welcome.revision;
  state.wanted = checkpoint.wanted;
});

// `held`: a story still running holds the write back. The end of part one
// passes only partOneRunning() (false by then): part two is not running.
function write(point, held, changes, quiet = false) {
  if (memory || !isPoint(point) || !applied || !h || vitals.down() || held || h.game.car?.testDrive==='loan') return false;
  if (!checkpointCurrent()) { tellUnsaved(); return false; }
  // where you stand NOW: a mission's end may have just put you somewhere
  // (part one stands you at Vašek's door), and update() has not seen it yet
  markSafe(true);
  const savedAt = freeGuard ? Math.max(Date.now(), (freeGuard.savedAt ?? 0) + 1) : Date.now();
  const ok = store.save({ ...snapshot(), ...changes, point }, savedAt);
  if (ok) {
    if (freeGuard) freeGuard.savedAt = savedAt;
    trackPursuit(savedAt);
    if (quiet) return true;
    const n = notice(point);
    toast(n.text, { icon: n.icon, sub: n.sub, ms: n.ms });
  } else if (loadNote !== 'newer') tellUnsaved();
  return ok;
}

// A transfer contributes no kilometres to walking progress. A distant
// mission start can need the same ground streaming as a loaded save.
export function transferred(stand = null) {
  lastX = lastZ = null;
  pendingStand = stand && !groundReady(h?.world,stand.x,stand.z) ? { ...stand,t:0 } : null;
}

/**
 * Restore the last state written to disk, including the same police record
 * as on a full page reload. Returns the saved spot, or null when there is
 * nothing to go back to (then nothing was touched).
 */
export function reloadLast() {
  if (!applied || !h || storyRunning()) return null;
  const s = store.load().state;
  if (!(s?.savedAt > 0) || !s.pos || (s.pos.rg ?? 'cz') !== regionId()) return null;
  if (!garage.reload(s.car, s.fleet)) return null;
  state.wardrobe = readWardrobe(s.wardrobe);
  state.ventures = s.ventures;
  state.homes = s.homes;
  if (setOutfit(outfitOwner(), closet().worn)) h.player.reskin?.();
  wallet.setMoney(s.money);
  h.footCombat?.restoreWeapons(s.guns, h.player);
  h.world?.stores?.traders?.pocket.restore(s.lsd);
  tickets.restore(s.tickets);
  vitals.restore(s.vitals);
  restorePursuit(s);
  if (s.owed && !relaxed) settleOwed(s.owed.stars);
  const p = h.player;
  p.pos.x = s.pos.x; p.pos.z = s.pos.z;
  if (Number.isFinite(s.pos.h)) p.heading = s.pos.h;
  pendingStand = { x: s.pos.x, z: s.pos.z, y: Number.isFinite(s.pos.y) ? s.pos.y : NaN, t: 0 };
  if (Number.isFinite(s.pos.y)) { p.y = s.pos.y; p.vy = 0; }
  lastSafe = { ...s.pos };
  lastX = lastZ = null;
  return s.pos;
}

// ---- verbs ----------------------------------------------------------------------

export const closet = () => state.wardrobe[relaxed ? 'free' : 'paid'];
export const dressingReady = () => applied && !pendingStand && !storyRunning() && !vitals.down() && h?.game.mode === 'play';
export const canDress = () => dressingReady() && !h.game.car && !h.game.heli && !h.game.jet &&
  !h.trains?.riding && h.player.canReskin?.();

// Only persist an actual edit already accepted by the local creator.
// The salon stages state.look before publishing, so it never writes twice.
export function checkpointWardrobeLook(code) {
  if (!solo || !canDress() || !code || code === state.look || code !== loadMyLook() ||
      code !== lookCodeFor(outfitOwner()) || validLook(code) !== code) return false;
  if (!write('clothing', storyRunning(), { look:code })) return false;
  state.look = code;
  return true;
}

// Stage the cut in the same write as progress. Publish it only after that
// write succeeds. Online appearance belongs to the versioned profile.
export async function saveHaircut(code, updateProfile) {
  if (!canDress() || !code || validLook(code) !== code || !hasCut(closet(), decodeLook(code).cut)) return false;
  if (online) {
    const character = await updateProfile(online.version, code);
    if (character.look !== code) return false;
    online.version = character.version;
  } else {
    if (!write('haircut', storyRunning(), { look: code })) return false;
    state.look = saveMyLook(code);
  }
  return true;
}

// Wardrobe changes are explicit autosave points. Save the payment and the
// purchase together. If the browser rejects the save, restore both.
export function dress(g,fitting) {
  if (!canDress() || !garments.includes(g)) return 'Teď se nemůžeš převléct.';
  const c=closet(), previous={...c}, balance=wallet.money();
  if (!(c.owned & g.bit)) {
    if (!fitting?.shop || fitting.phase !== 'pose' || fitting.shown !== togglePiece(c.worn,g) ||
        fitting.shop !== seller(h.player,h.world)) return 'Vyzkoušej si oblečení v kabince prodejny.';
    if (!wallet.pay(g.price,'oblečení')) return 'Nemáš dost peněz.';
    c.owned |= g.bit;
  }
  c.worn=togglePiece(c.worn,g);
  if (!autosave('clothing')) {
    Object.assign(c,previous);
    if (wallet.money()!==balance) wallet.setMoney(balance);
    return 'Šatník se nepodařilo uložit. Platba byla zrušena.';
  }
  setOutfit(outfitOwner(),c.worn);
  h.player.reskin();
  return '';
}

function buyFood(plate) {
  if (vitals.down() || !wallet.pay(plate.price, 'jídlo')) return false;
  vitals.heal(plate.hp);
  vitals.eat(energyOf(plate));
  progress.bump('meals');
  toast(plate.name, { icon: '🍴', kind: 'good', sub: '+' + plate.hp + ' zdraví · sytost doplněna' });
  return true;
}

/** E on foot with no car in reach: the food counter, if this is one. */
export function use() {
  if (!playable() || !h.player || heistPending()) return false;
  const counter = h.world?.stores?.here?.full?.shop.foodAt?.(h.player.pos.x, h.player.pos.z);
  if (counter) { foodPanel.show(counter); return true; }
  // a chain store with shelves and tills of its own sells its own way (js/stores/)
  if (h.world?.stores?.near(h.player.pos.x, h.player.pos.z)) return false;
  const mall = h.world?.interiors?.palac?.food(h.player);
  const v = mall === undefined ? foodPlaceAt(h.world?.city, h.player.pos.x, h.player.pos.z, undefined, h.player.y) : mall;
  if (!v) return false;
  // a chain that is a tenant of a bigger building sells its own goods at its own prices
  if (h.world?.stores?.tenant(v.name)) return true;
  foodPanel.show(v);
  return true;
}

function openCar() {
  if (h.game.car?.testDrive) return;
  if (h.world?.stores?.sales?.open()) return;
  const p = h.player;
  const car = garage.carAt(p.pos.x, p.pos.z);
  if (car?.story) return;
  // The street panel reaches farther than a showroom stand. On foot only
  // the dealer above can offer a display car, including at the entrance.
  if (!h.game.car && car?._show && !car._show.gone && !car.owned) {
    toast('Přijď k vystavenému autu nebo jeho cenovce', { icon:'🚗' });
    return;
  }
  if (!car && garage.count) { carPanel.showFleet(); return; }
  if (!car) { toast('Postav se k zaparkovanému autu', { icon: '🚗', sub: relaxed ? 'B · převzít nebo opravit auto zdarma' : 'B: koupit auto nebo opravit svoje' }); return; }
  if (h.inspectCar?.(car)) return;
  carPanel.show(garage.view(car));
}

// A read-only snapshot for the phone. Award checks and payouts stay here.
export function phoneProfile() {
  return {
    name: solo ? state.freeCharacter?.name : undefined,
    unlocked: { ...progress?.unlocked },
    driveM: progress?.stats.driveM ?? 0,
    districts: progress?.stats.districts.length ?? 0,
  };
}

function openStats() {
  const c = garage.car;
  statsPanel.show({ progress, played, money: wallet.money(),
    car: c ? carLabel(c) : null });
}

/** The pedal. A dry tank coasts: no drive forward or back, brakes untouched. */
export function throttle(car, gas) {
  if (!car || !fuel.dry(car)) return gas;
  if (gas !== 0 && now - dryToldAt > 12) {
    dryToldAt = now;
    toast('Došlo palivo', { icon: '⛽', kind: 'warn', sub: 'Pumpy jsou na mapě. Pěšky, nebo jiným autem.' });
  }
  // The foot brake is the SAME pedal: vehicles.js tyreStep reads the pedal
  // against the direction of travel (past 0.05 m/s) as CAR.brake and anything
  // else as drive. So that half is passed on, and only the drive half is cut:
  // returning 0 for everything left a dry car at 120 km/h with the handbrake
  // and nothing else.
  const v = car.speed ?? 0;
  return (gas < 0 && v > 0.05) || (gas > 0 && v < -0.05) ? gas : 0;
}

/** main.js's on-foot action hint, after it has had its say. Adds the two verbs
 *  this layer brought: E at a food place, B at a car. */
export function footHint(el, car) {
  if (!h || !applied) return;
  if (car) {
    // B deals in PARKED cars (garage.carAt). A car stopped in traffic can be
    // boarded but not bought from the pavement, so it keeps main.js's own hint.
    if (!h.parked.includes(car) || car.story || car.armourKind) return;
    el.innerHTML = car.theftAccess || car.securityCopy ? '<kbd>E</kbd> nastoupit'
      : car === garage.car
      ? '<kbd>E</kbd> nastoupit · <kbd>B</kbd> tvoje auto'
      : car === h.loanCar ? '<kbd>E</kbd> nastoupit · ' + carLabel(car) + ' · odemčeno'
      : relaxed ? '<kbd>E</kbd> nastoupit · <kbd>B</kbd> převzít zdarma'
      : '<kbd>E</kbd> nastoupit · <kbd>B</kbd> koupit';
    return;
  }
  if (!food.html) return;
  el.innerHTML = food.html;
  el.classList.remove('hidden');
}

// ---- the step ---------------------------------------------------------------------

export function update(dt) {
  if (!h || !h.player) return;
  if (pendingStand) standSaved(dt);
  if (!applied) apply();
  // M3 and the two memories run in separate worlds. Wait for the real
  // garage, the player's restored level and the local collision data.
  if (parkOnReturn && !pendingStand) {
    parkOnReturn = false;
    savePassed({quiet:true, returning:true});
  }
  now += dt;
  played += dt;
  const p = h.player, g = h.game, car = g.car;
  // The trip to Brno is not driven distance, a mission or a save location.
  if (car?.testDrive === 'loan') { lastX = lastZ = null; return; }
  const onFoot = !car && !g.heli && !g.jet && !p.inCar && !p.transitRide && !h.trains?.riding;
  const x = car ? car.x : p.pos.x, z = car ? car.z : p.pos.z;

  // metres, by what you were doing while you covered them
  let moved = 0;
  if (lastX !== null) {
    moved = Math.hypot(x - lastX, z - lastZ);
    if (car) progress.addDrive(moved);
    else if (onFoot && !h.storyTrain?.()) progress.addWalk(moved);
  }
  lastX = x; lastZ = z;
  markSafe(false);

  // the introduction
  if (!onb.done) {
    const c = onbCtx;
    c.dt = dt; c.x = x; c.z = z; c.onFoot = onFoot; c.inCar = !!car;
    introBeacon.update(dt, h.world, h.sky?.nightK ?? 0);
    const target = onb.target;
    if (onb.name === 'drive' && target && !target.snap && snapStopToRoute(target, h.navigation, h.world?.city))
      guideIntro(target, true);
    c.walkedM = onFoot ? moved : 0;
    const ev = onb.update(c);
    for (const e of ev) {
      if (e.type === 'step') {
        guideIntro(null);
        if (e.reward > 0) {
          wallet.earn(e.reward, 'odměna');
          progress.addEarned(e.reward);
          toast('Jsi na místě  +' + kc(e.reward), { icon: '📍', kind: 'good', sub: 'Tady se dá najíst: vystup a stiskni E' });
        }
      } else if (e.type === 'finished') {
        toast('Úvod máš za sebou', { icon: '🎓', kind: 'good', sub: 'G přehled a úspěchy · B koupit auto · M mapa' });
      }
    }
  }

  slowT -= dt;
  if (slowT <= 0) { slowT = 0.4; slow(x, z, onFoot, car); }
  markT -= dt;
  if (markT <= 0) { markT = 1; rebuildMarks(x, z); }

  trackT -= dt;
  if (trackT <= 0) { trackT = 0.15; setObjective(introView(x, z)); }

}

// Where the next autosave point should put you: the last place you were on
// the ground, on foot or at the wheel. Never mid-air, on a train or on the
// death card. `now` is an autosave point taking the spot this very frame,
// feet on the ground or not (a mission's end has just stood you there).
function markSafe(now) {
  const p = h.player, g = h.game, car = g.car;
  if (car?.testDrive === 'loan') return;
  if (p.transitRide && !car) {
    const stop = p.transitRide.safe;
    if (stop) {
      lastSafe ??= {};
      lastSafe.x = stop.x; lastSafe.z = stop.z; lastSafe.y = stop.y; lastSafe.h = stop.heading;
      carStop.ok = false;
    }
    return;
  }
  const onFoot = !car && !g.heli && !g.jet && !p.inCar && !h.trains?.riding;
  if (!((onFoot && (now || p.grounded !== false)) || car) || vitals.down()) return;
  const visit = clothingVisits.get(p);
  if (visit) { Object.assign(lastSafe ??= {}, visit.path.origin); return; }
  const x = car ? car.x : p.pos.x, z = car ? car.z : p.pos.z;
  (lastSafe ??= { x: 0, z: 0, h: 0, y: NaN });
  // At the wheel, the spot is beside the driver's door: a reload starts on
  // foot, and standing INSIDE the car you were driving is no way to wake up.
  // Heading 0 faces -z here, so the driver's left is (-cos h, sin h).
  const hd = car ? car.heading : p.heading;
  const off = car ? (car.wid ?? 1.8) / 2 + 1.1 : 0;
  lastSafe.x = x - Math.cos(hd) * off; lastSafe.z = z + Math.sin(hd) * off; lastSafe.h = hd;
  // ...and the LEVEL it was on: a deck, or the road under one (savespot.js)
  const y = car ? car.y : p.y;
  lastSafe.y = Number.isFinite(y) ? y : NaN;
  // On the D11 the door is the median or a running lane at 130: the driver
  // is saved behind the guard rail and the car on its hard shoulder, when
  // both spots are on the car's level (js/savespot.js motorwaySave).
  carStop.ok = false;
  if (car && motorwaySave(h.world, x, z, car.heading, y, carStop)) {
    lastSafe.x = carStop.px; lastSafe.z = carStop.pz; lastSafe.h = carStop.h; lastSafe.y = carStop.py;
  }
}

// Everything that does not need to run every frame.
function slow(x, z, onFoot, car) {
  if (garage.unplaced || garage.stored.length) garage.reconcileParked();
  discover(progress, h.placeFinder?.town ?? null);
  // (part two's villa is a restaurant on the map; a chain store sells its own way, js/stores/)
  foodScan(h.world?.city, x, z, onFoot && !heistPending() && !h.world?.stores?.near(x, z) &&
    !h.world?.interiors?.palac?.covered(x,z), h.player?.y);
  // the introduction's targets come from the world, so they are found here
  if (onb.needsTarget) {
    if (onb.name === 'car') {
      let best = null, bd = 80;
      for (const c of h.parked) {
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < bd) { bd = d; best = c; }
      }
      if (best) { onb.setTarget({ x: best.x, z: best.z, name: 'Zaparkované auto opodál' }); guideIntro(onb.target, false); }
    } else {
      const t = nearestStop(h.world?.city, x, z, FOOD_TYPES, 220, 900);
      if (t) {
        if (t.street && t.street !== t.name) t.name += ', ' + t.street;
        onb.setTarget(t); guideIntro(t, true);
      }
    }
  }
  contextTips(tips, car);
  payAwards(progress);
}

// Only clear a waypoint placed by the introduction. Keep the player's own pin.
function guideIntro(target, route = false) {
  introBeacon.set(target);
  const map = h.worldMap;
  if (!map) return;
  if (route && target) {
    map.setWaypoint(target.x, target.z);
    introPin = map.waypoint;
  } else {
    if (introPin && map.waypoint === introPin) map.setWaypoint(null);
    introPin = null;
  }
}

function fmtDist(m) {
  if (!(m >= 0)) return '';
  if (m < 950) return Math.round(m / 10) * 10 + ' m';
  return (m / 1000).toFixed(1).replace('.', ',') + ' km';
}

function introView(x, z) {
  const v = onb.view();
  if (!v) return null;
  const t = v.target;
  return { cls: 'intro', icon: v.icon, title: v.title + '  ' + v.step + '/' + v.of,
    where: v.where ?? '', dist: t ? fmtDist(Math.hypot(t.x - x, t.z - z)) : '',
    pay: v.reward ? '+' + kc(v.reward) : '',
    keys: v.keys + ' · <kbd>X</kbd> přeskočit úvod' };
}

// The marks both maps draw. One array, emptied and refilled once a second: the
// maps hold it by reference, so nothing is handed over per frame.
function rebuildMarks(x, z) {
  marks.length = 0;
  scanClothingSigns(h,x,z);
  for (const p of clothingPlaces()) if (Math.abs(p.x-x)<800 && Math.abs(p.z-z)<800) marks.push(p);
  for (const p of showPlaces().places) if (Math.abs(p.x-x)<800 && Math.abs(p.z-z)<800) marks.push(p);
  if (!nearbyPlaces(marks,x,z,800,800)) {
    for (const p of pumps) if (Math.abs(p.x - x) < 6000 && Math.abs(p.z - z) < 6000)
      marks.push({ x: p.x, z: p.z, kind: 'fuel', rim: false, label: p.shop ? 'Prodejna · popruhy' : undefined });
  }
  // the airports the flight leaves from (js/airport-marks.js)
  for (const m of airportMarks()) marks.push(m);
  if (region().id === 'cz') marks.push(...clubMarks,hotelMark,{...HALL.door,kind:'arena',label:HALL.label});
  // the part of the campaign that waits at its start (js/campaignparts.js)
  const next = waitingPart();
  if (next) marks.push({ x: next.at.x, z: next.at.z, kind: 'story', rim: true, label: next.title });
  const c = garage.car;
  if (c && h.game.car !== c) marks.push({ x: c.x, z: c.z, kind: 'car', rim: true });
  const loan = h.loanCar;
  if (loan && !loan.fleetStored && loan !== c && loan !== h.game.car)
    marks.push({ x: loan.x, z: loan.z, kind: 'car', rim: true, label: carLabel(loan) });
  if (welcome() || freeMeet()) marks.push({ ...STATION_HOST, kind:'story', label:'Na Dubinu! · pořadatel', rim:false });
  const pickup = h.kubaMarker;
  if (pickup) marks.push(pickup);
}

/** For the console and a harness: the live pieces. */
export const debug = {
  get progress() { return progress; },
  get garage() { return garage; }, get onboarding() { return onb; },
  get marks() { return marks; }, get state() { return state; }, get store() { return store; }, snapshot, autosave,
};
