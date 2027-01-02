import { updateOldTown } from './old-town.js';
import { loading } from './loading/screen.js';
import { settledSurvey } from './loading/progress.js';
import { releaseWallScratch } from './partywalls.js';
import { roadProgress } from './road-demand.js';
import { MOBILE } from './mobile.js';
import { carPuzzleOrientation, needsLandscape } from './mobile-screen.js';
import { FirstFrame, mobileStart, paintBeforeWork, yieldToBrowser } from './loading/mobile-start.js';
import { installTouch, touchHint } from './touch.js';
import { enterHouse, visiting, visitFrame, visitMessage } from './varin/visit.js';
import { byDoor, updateFront } from './varin/street.js';
import { trafficTimeK } from './dayrhythm.js';
import { parkedKinds } from './traffic-models.js';
import { localCars } from './mahe/fleet.js';
import { updateStreetDetail } from './street-detail.js';
import { installStreetFade } from './settings-street.js';
import { relaxed, setSoloPoliceOff, soloPoliceOff } from './playrules.js';
import { roomRules } from './premium/rooms/environment.js';
import { updateCover } from './street-cover.js';
import { updatePrecipitation } from './precipitation.js';
// ---- Among The City: boot + game loop + camera + HUD ----
// The integrator. Loads the Pardubice data, streams the world in around the
// spawn (the forecourt of hlavní nádraží), owns the walk/drive state machine
// (E enters and leaves cars), the chase camera, the day clock and the HUD.
// Everything heavy lives in the modules: city.js streams meshes, traffic.js
// drives the AI cars, vehicles.js does car physics, sky.js does the light.

import * as THREE from 'three';
import { SPAWN, CITY_DATA_URL, CAR_COLORS, CAR, START_PLACES, FLEET_STRIDE, HOSPITALS } from './config.js';
import { nearestHospital, tilesReady } from './startplace.js';
import { hospitalReturn, underHospitalCanopy } from './hospital-pardubice/exit.js';
import { prefetchHospital, showHospitalLoad } from './hospital-pardubice/preload.js';
import './hospital-pardubice/return.css';
import { region, regionHref, regionKey, unproject, mapUrl, setCarryHook, regionId, REGIONS, enterRegion, arrival, registerSpawns } from './regions.js'; // which world this page is
import { manifestUrl, legacyFallback, needsLegacyAt, arrivalChoice, regionStartPoint } from './regionboot.js';
import { updateWater } from './water/surface.js';
import { WaterPlay } from './boating/play.js';
import { CrowdGround } from './crowd-ground.js';
import { Sea } from './mahe/sea.js';                                      // an island's ocean (js/regions.js `sea`)
import { loadCity, chunkKey, venueAt } from './geo.js';
import { StationPassages } from './station-passages.js';
import { STORES } from './stores/chains.js';
import { SIGN_STYLE } from './stores/signpaint.js';
import { setStoreCity } from './stores/site.js';
import { StoreWorld } from './stores/world.js';
import { makeCitizen } from './citizen.js';
import './stores/crowd.js';
import './stores/eating.js';
import './stores/showroom.js';
import { openCloset, winterStep, warmShop } from './characters/winter.js';
import { enterBoutique, shopping, shopRoom, checkShop, shopFrame, drawShop, shopFillsView } from './stores/boutique.js';
import { atTenant, enterUnit } from './stores/alza/tenant.js';
import { atButcher } from './stores/butcher/street.js';
import { clipShopWindow } from './stores/clothing-signs.js';
import { climate, sampleClimate } from './climate.js';
import { climateTimeMs, worldT } from './worldclock.js';
import { CityWorld } from './city.js';
import { updateSquare as updateVinohrady } from './vinohrady/square.js';
import { planRings, planCarRings } from './streamplan.js';
import { input } from './input.js';
import { createCarCameraHint } from './car-camera-hint.js';
import '../css/car-camera-hint.css';
import '../css/mission-passed.css';
import '../css/mission-failed.css';
import { clearFailure, failureFrame, failureLocked, failureOpen, failureSpeed, missionFailed, showFailureMotion } from './mission-failed.js';
import { warmFailure } from './mission-sound.js';
import { warmVictory } from './mission-passed.js';
import { Player, worldSeatAnchor, localSeatAnchor } from './player.js';
import { canCover, takeCover, leaveCover, lostVehicle } from './player-cover.js';
import { Carjack } from './carjack.js';
import { setDriver, setPassenger, doorOpen } from './cardoor.js';
import { isLocked, unlock } from './carlocks.js';
import { carControls, parkMotion } from './carcontrol.js';
import { DriverlessCars } from './driverless.js';
import { DriverActions } from './driver-pose/actions.js';
import { PhonePlacement } from './driver-pose/phone.js';
import { playRatchet } from './driver-pose/phone-ratchet.js';
import { classicCabin } from './classic-gauges.js';
import { passengerActions, passengerRide } from './driver-pose/passenger.js';
import { Vehicles, driveStep, kindOf, lampMats, carLabel, carSubtitle, eyeAnchor, cabinSpec,
  attachCabin, detachCabin, setVehicleEventSink, pickCarColor, warmTransitBody, warmCabin } from './vehicles.js';
import { Traffic, settlementFactor } from './traffic.js';
import { DriverReactions } from './traffic-reactions.js';
import { RoadWorks } from './mwworksmesh.js';
import { updateStreetLight } from './street-light.js';
import { updateFrontages } from './miru-reflections.js';
import { hasPuddles } from './puddles.js';
import { rainAudio } from './rain-audio.js';
import { LawnSpray } from './lawn-spray.js';
import { RainTyres } from './rain-tyres.js';
import { BikeSplash } from './bike-splash.js';
import { trackSteps, updateMist } from './miru-weather.js';
import { updateMiru, miruLight } from './miru-material.js';
import { MiruUltra } from './miru-ultra.js';
import { WorldUltra } from './world-ultra.js';
import { streetQuality } from './street-quality.js';
import { BrozanskaUltra } from './brozanska-ultra.js';
import { makeSky, updateSky, todClock, EXPOSURE_DAY } from './sky.js';
import { Minimap } from './minimap.js';
import { initAudio, audioGraph, cachedSound, handCue, warmSounds, sfx, sfxOr, sfxAt, setListener, setVolume,
  aircraftAudio, crash,
  ambientStart, nearbyTrafficHum, setOpeningAudio } from './audio.js';
import { listenerProbe } from './indoor-audio.js';
import { footsteps } from './footsteps/index.js';
import { cropRustle } from './crop-audio.js';
import { soundscapes } from './soundscapes/index.js';
import { PoliceRadio } from './police-radio/dispatch.js';
import { StreetDispatch } from './street-dispatch.js';
import { AmbientPursuit } from './ambient-pursuit.js';
import { RadioChannel } from './police-radio/channel.js';
import { PoliceMegaphone } from './police-megaphone.js';
import { MusicClubs } from './clubs/world.js';
import { carStart, carStop, carEngineStop, carDrive, carAudioFrame, carAudioState, carHorn } from './caraudio.js';
import { playerSiren } from './player-siren.js';
import { bindIgnition, takeWheel, releaseWheel, toggleIgnition, ignitionStep, ignitionHint, pumpFor } from './ignition.js';
import { toggleHeadlights } from './car-lights.js';
import { playStarter, prepareStarter } from './starter.js';
import { CarRadio } from './carradio.js';
import { passengerAudio } from './netcaraudio.js';
import { radioHud } from './radiohud.js';
import { bindHudHelp } from './hud-help.js';
import { underBridgeY } from './roadlevels.js';
import { makeDriverView, positionDriverEye, chaseRig } from './driving-view.js';
import { seatLook } from './seat-look.js';
import { FirstPerson, FootView, indoorSpace, underEntrance } from './first-person/view.js';
import { Travel } from './first-person/travel.js';
import { getSettings, quality, shareWorld, climateSettings, setRoomSeason } from './settings.js';
import { nativeDisplay } from './render-host.js';
import { GraphicsApi } from './graphics-api.js';
import { GameDisplay } from './gamedisplay.js';
import { initOrtho } from './ortho.js';
import { GROUND_DETAIL } from './groundglsl.js';
import { Pedestrians } from './pedestrians.js';
import { PedestrianContact } from './pedestrian-contact.js';
import { Chatter, voiceOf } from './chatter.js';
import * as wallet from './wallet.js';
import * as vitals from './vitals.js';
import { shouldEject, launchDamage, impactDamage } from './ejection.js';
import { sameLevel } from './levelsep.js';
import * as fuel from './fuel.js';
import { retry, setHome, parkHome } from './story-retry.js';
import { overCard, dueMove, dueLift, deathGoesTo, MOVE_AT } from './story-over.js';
import { arrestCard, arrestStep, arrestLift, heldPose } from './arrest-card.js';
import { stationTransfer } from './police-station/transfer.js';
import { policeReturn, standOutside } from './police-station/release.js';
import { underStationCanopy } from './police-station/site.js';
import { StationParking } from './police-station/parking.js';
import { straighten } from './garage.js';
import { showTransfer } from './test-drive/load.js';
import { TestDrive, streamCircuit } from './test-drive/session.js';
import './test-drive/style.css';
import { indexPumps, pumpAt as pumpAtForecourt } from './pumps.js';
import * as statusbar from './statusbar.js';
import { PRICE, pumpBrand, pumpPrice, kc2, kc } from './prices.js';
import { Combat } from './combat.js';
import { FootCombat } from './foot-combat.js';
import { FightFx } from './fightfx.js';
import { FightHud } from './fighthud.js';
import { CopTargets } from './copfists.js';
import * as wanted from './wanted.js';
import { Police } from './police.js';
import { armourRange, armourRig } from './armour-drive.js';
import { TankCannon, aimGun, tankHint } from './tank-cannon.js';
import { RoadLaw, policeNear } from './roadlaw.js';
import { crewPresent, seesIncident } from './police-presence.js';
import { residentVisit } from './resident-watch.js';
import { CrimeLaw } from './crimelaw.js';
import { createLawHud } from './lawhud.js';
import { dismissToasts, toast as policeToast } from './toasts.js';
import { Ambulance } from './ambulance.js';
import { ChatBubbles } from './chatbubbles.js';
import { PostFX, gradeFor } from './postfx.js';
import { EyeExposure } from './exposure.js';
import { LOOK_AB } from './lookab.js';
import { setCoverage } from './coverage.js';
import { shadowDue, shadowPressure } from './shadowpace.js';
import { LightPools, playerHeadlights, nightLevels } from './lightpools.js';
import { motoBeam } from './motocross/lamps.js';
import { FarSkyline, inSkyline } from './landmarksfar.js';
import { FarTerrain } from './farterrain.js';
import { FarLandLights } from './farlightsland.js';
import { Openness } from './openness.js';
import { poolLevelAt } from './riverpools.js';
import { setFarEdge } from './heightfog.js';
import { Placement } from './spawn-preview.js';
import { spawnId, tickSolo } from './spawn-life.js';
import { Grass } from './grass.js';
import { Wetlands } from './water/wetlands.js';
import { MarshAnimals } from './water/marsh-animals/index.js';
import { Trees } from './trees.js';
import { ForestFloor } from './forest-floor.js';
import { Wildlife } from './wildlife/herd.js';
import { SmallWildlife } from './wildlife/small/index.js';
import { createHunting } from './hunting/carry.js';
import { createHuntTrunk } from './hunting/trunk.js';
import { createHuntSale } from './hunting/sale.js';
import { huntHint, visitButcher } from './hunting/interactions.js';
import { buildAirfields, nearestParked } from './airfield.js';
import { Clouds } from './clouds.js';
import { BalloonSky } from './balloon/index.js';
import { WorldMap } from './worldmap.js';
import { Trains } from './trains.js';
import { trainPassengers } from './trainpeople.js';
import { boardingMode } from './premium/rail/boarding.js';
import { tickets, sayText } from './tickets.js';
import { makePhone } from './phone.js';
import { Handheld } from './phone-in-hand.js';
import { makePhoneHome } from './phone-home.js';
import { storyPanelOpen } from './welcome/activity.js';
import { cleanStart, isPursued, watchPolice } from './welcome/police-rule.js';
import { createHall } from './anti-strike/hall.js';
import { projectionCamera } from './anti-strike/hall-camera.js';
import { Dealer } from './dealer.js';
import { StreetTraders } from './prism/street.js';
import { anyPanelOpen } from './panel.js';
import { ticketApp } from './phone-tickets.js';
import { Express, screenFade } from './express.js';
import { Weapons } from './weapons.js';
import { RocketWrecks } from './rocket-wrecks.js';
import { rocketTargets } from './rocket-impact.js';
import { createIncidents } from './incidents/index.js';
import { SpeedStreaks } from './speedfx.js';
import { SkidMarks } from './skidmarks.js';
import { updateVehicleMud, clearMudLens } from './vehicle-mud.js';
import { MISSILE } from './config.js';
import { showMenu } from './menu.js';
import { START as raceStart } from '../server-city/races/course.js';
import { prepareOrganizer, prepareRaceStarter, startRace } from './race/play.js';
import { arrivalShot } from './race/arrival-shot.js';
import { leaveDuel, receiveDuels, validMatch, watchEntry } from './race/guest-invite.js';
import { RACE_WEATHER, missionDay, resetRaceInventory } from './race/arrival.js';
import { NOON, prepareBuses, prepareRaceMap, raceTraffic } from './race/traffic.js';
import { setRaceTime, setRoomClock, overrideSky, overrideTod, resetDevTime } from './worldclock.js';
import { initSeated, updateSeated } from './characters/seated.js';
import { loadPeople, whenPeople, peopleMode } from './characters/peopleload.js';
import { showCreator, myLook } from './characters/creator.js';
import { loadMyLook, setLookFor, validLook, decodeLook } from './characters/appearance.js';
import { connectCity, queueEvent, getPlayerName, setPlayerLook, CityNetWS } from './netcity.js';
import { closeNotice, connectNotice } from './netnotice.js';
// ---- the co-op wave, wired in here and nowhere else ----
// worldclock: the day is a pure function of the shared wall clock now, so two
//   players never run two different afternoons (js/worldclock.js explains why).
// identity:   one uid → one look, for our own avatar and for the HUD dot.
// netvehicles: PROXY cars for the peers, the only honest answer to "which car
//   is he in" — see F8 below.
// netui:      the HUD that can say "you are alone now" out loud.
import { tod, skyTod, setEpoch, setSoloTime } from './worldclock.js';
import { ParkingLots } from './parkinglots.js';
import { wireCityLife } from './citylife.js';
import { StreetLife } from './streetlife.js';           // birds, dogs on leads, prams
import { PlayerBikes } from './playerbike.js';
import { Cyclists } from './cyclists.js';
import { inKerbStall } from './kerbparking.js';
import { parkSpots } from './parkspot.js';
import { FreeCar, LOAN_CAR } from './freecar.js';
import { createWelcome, prepareWelcome } from './welcome/flow.js';
import { memoryHost } from './welcome/memories/index.js';
import { fatherLook, restoreLoan } from './welcome/memories/world.js';
import './welcome/kuba/speech.css';
import { speakClip } from './welcome/kuba/speech.js';
import { welcomeKey, hasWelcomeRace, returnToWelcome, settleOrganizerBet, startVisit } from './welcome/return.js';
import { account as gameAccount, onAccountChange, accountNotice } from './account.js';
import { activityRegistry, createPremiumRuntime, profileKeyFor, travelBlocked } from './premium/runtime.js';
import { soloKey } from './account-saves.js';
import { admission, updateHaircut } from './multiplayer.js';
import { isDevMode, onDevModeChange } from './devaccess.js';
import { installDayVote } from './dayvote.js';
import { localUid, strHash, baseId, setOnlineUid } from './identity.js';
import { hash32 } from './seeded.js';
import { makeGhostCars } from './netvehicles.js';
import { StreetRoom } from './streetroom.js';
import { peersNear, ROOM_PARK_TOD } from './roomview.js';
import { makeRides } from './netride.js';
import { aboardHeli, boardHeli, heliUnavailable, nearbyHeli, pilotFlight, seatMatches, skidsDown, updateGrant } from './heli-crew.js';
import { BoatRoom } from './boating/room.js';
import { shareResidents } from './room-residents.js';
import { sharePeople } from './room-people.js';
import { shareInteriors } from './room-interiors.js';
import { RoomChanges } from './room-changes.js';
import { RoomAid } from './room-aid.js';
import { aidHud } from './room-aid-hud.js';
import { RoomCars } from './room-cars.js';
import { PublicCarRepairs } from './public-car-repairs.js';
import { hearShot } from './room-combat.js';
import { RoomPvp } from './room-pvp.js';
import { createPlayerHitFeedback } from './player-hit/feedback.js';
import { wound, clearWounds } from './characters/wounds.js';
import { CarHandoff, driving } from './netcarhandoff.js';
import { makeNetCrew } from './netcrew.js';
import { makeNetUI } from './netui.js';
// ownership, stats, the save: the whole gameplay layer hangs off this one
// module (js/career.js lists the hooks main.js calls, and why there are so few)
import * as career from './career.js';
import { meetVasek } from './prologue-parking.js';
import { createHeist } from './heist.js';
import { fillCampaigns } from './campaignmenu.js';
import { startGate, gateStep, quitSpot, partOf } from './campaignparts.js';
import { campaignMark } from './campaignmark.js';
import { storyClock } from './prologue-clock.js';
// the airport and the flight to the Seychelles (js/flight-life.js says what it owns)
import { airportLife } from './flight-life.js';
import { AirportLights } from './airport-lights.js';   // runway, approach and taxiway lights after dark
import { SPAWNS as AIRPORT_SPAWNS } from './airport-plan.js';
import { PRG_SPAWNS } from './flight-lkpr.js';
import { EBLG } from './flight-lgg.js';
// Every departure page needs the destination's landing spawn.
registerSpawns('be-liege', { 'lgg-arrival': EBLG.land });
registerSpawns('cz', AIRPORT_SPAWNS);
registerSpawns('cz', PRG_SPAWNS);
import { hours as storyHours } from './prologue-route.js';
import { staminaHud } from './stamina.js';
import { exitHudText, setExitLine } from './mwhud.js';
import { MwRetro } from './mwretro.js';
import { setMotorwayAtlasScale } from './mwatlas.js';
import { installSceneGraphPolicy } from './scenegraph.js';
import { cullPeopleShadows } from './citizen.js';                 // people cast only near the camera
import { setWordmarkRenderer } from './wordmarkatlas.js';         // a new shop label uploads only its slot
import './batchflags.js';                                          // __batch: the A/B switches of the draw-call batching

const $id = (id) => document.getElementById(id);

// ---------- renderer / scene ----------
// Ask hybrid laptops for the fast adapter. The browser has the final say.
const renderer = nativeDisplay ?? new THREE.WebGLRenderer({ antialias: !MOBILE, stencil: false, powerPreference: 'high-performance' });
if (MOBILE) document.documentElement.classList.add('mobile');
let touchControls;
let graphicsLost = false;
if (MOBILE) {
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    graphicsLost = true;
    mobileStart.contextInterrupted(true);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    graphicsLost = mobileStart.problem;
    mobileStart.contextInterrupted(false);
  });
}
const display = new GameDisplay(renderer, $id('fps-meter'), THREE.REVISION);
const graphics = new GraphicsApi(display, message => ui?.toast(message, 'info'));
if (MOBILE) graphics.onFailure = error => {
  mobileStart.fail(error, true);
  // An interrupted device owns the city resources. Do not start a second
  // renderer or mark its unconfirmed picture as successful.
  if (!graphics.backend && error?.name === 'NotSupportedError') return false;
  graphicsLost = true;
  return true;
};
const eyeExposure = new EyeExposure();
function resizeDisplay() {
  display.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio, getSettings().resScale, quality.ratio);
}
resizeDisplay();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setWordmarkRenderer(renderer);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = EXPOSURE_DAY;   // sky.js drives it from here on (it opens up at night)
$id('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const lawnSpray = new LawnSpray();
const balloons = region().czech ? new BalloonSky(scene) : null;
const miruDetails = new MiruUltra(), brozanskaDetails = new BrozanskaUltra();
const localDetails = [new WorldUltra(miruDetails, brozanskaDetails), miruDetails, brozanskaDetails];
// the world origin never moves, and hidden subtrees are not multiplied out
// every frame: js/scenegraph.js (9 ms of a Prague frame, measured)
installSceneGraphPolicy(scene);
scene.fog = new THREE.Fog(0xa8b8c8, 180, 900); // sky.js recolors/moves this
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1400);

window.addEventListener('resize', () => {
  resizeDisplay();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// ---------- game state ----------
const game = {
  // The day clock is READ-ONLY here now. It used to be a local accumulator
  // (`game.tod += dt / DAY_LENGTH`), which meant every client ran its own
  // afternoon: a minute of extra loading put two players a permanent in-game
  // hour apart, and since traffic density is scaled by the hour (0.06 at 03:00
  // against 1.45 at 16:00) they could not even have matching traffic in
  // principle. worldclock.tod() derives it from the shared wall clock instead,
  // so there is nothing to seed, nothing to send and nothing to drift. The
  // getter stays because the debug handle and a dozen call sites read it —
  // but NOTHING may write it, hence no setter.
  get tod() { return tod(); },
  mode: 'boot',         // boot → play
  car: null,            // the car the player is driving (null = on foot)
  heli: null,           // the helicopter being flown (null = not flying)
  jet: null,            // …and the Gripen (they are never both set)
};

let world = null, player = null, vehicles = null, traffic = null, sky = null, minimap = null;
let pickupVisit=null;
let premiumRuntime = null, premiumOwner = null, premiumVisit = null;
let hunting=null;
const huntCars=[];
let journey = null, meeting = null, vasekCar = null;
let heist = null;        // part two of the campaign (js/heist.js), after the saved end of part one
let airport = null;      // js/flight-life.js: the terminal, the airliner and the trip, near an airport
let cape = null, spaceflight = null;
let airportLights = null; // js/airport-lights.js: the airport's lights at night
const flightNow = () => airport?.flight ?? null;
// the airliner as something the streamer must keep up with (not at cruise: nothing below is seen)
const airFlier = () => { const f = flightNow(); return f?.flying && f.phase !== 'cruise' ? f.plane : null; };
let carjack = null;      // the drivers pulled out of their cars (js/carjack.js)
let arrest = null;       // { veil, t, moved } while the ZATČEN card is up
let startJourney = null, storyOver = null;
// What part two (js/heist.js) may ask of the game: cars of its own that E can
// find, the estate, who is at the wheel, and a way out of a seat with no door
// animation for when the story moves him.
const heistHost = {
  addCar(kind, x, z, h, color) { const c = vehicles.add(kind, x, z, h, color); parked.push(c); return c; },
  removeCar(c) {
    if (c.sinking) {
      c.dryStart = null;
      if (waterPlay?.finishSinking(c)) return;
    }
    if (game.car === c || player.inCar === c) this.exitCar();
    const i = parked.indexOf(c);
    if (i >= 0) parked.splice(i, 1);
    vehicles.remove(c);
  },
  dropPatrol(c) { vehicles.remove(c); },
  kombi: () => vasekCar,
  mend: (c) => straighten(c),
  // nobody walks in this circle ({ x, z, r }, or null to lift it): js/pedestrians.js _slots
  quiet(area) { if (peds) peds.keepOut = area; if (world?.interiors) world.interiors.keepOut = area; },
  // a story car he has stepped out of is one E can find again (boarding takes it off the list)
  offer(c) { if (game.car !== c && player.inCar !== c && !parked.includes(c)) parked.push(c); },
  // the story moved him: the boom starts again behind him
  camReset() { camInit = false; camYaw = player.heading; },
  // the story's own camera looks this way, so W walks away from it (the villa's rooms)
  aim(yaw) { camYaw = yaw; },
  driving: () => game.car,
  exitCar() {
    const c = game.car;
    if (c) {
      c.ctl = null; parkMotion(c);
      game.car = null;
      fpView = false;
      parked.includes(c) || parked.push(c);
      claimParked(c, false);
      $id('speedo').classList.add('hidden');
      hideCarName();
      carStop();
    }
    if (player.boarding?.veh?.rescue) player.cancelBoarding();
    player.boarding = player.exiting = null;
    if (player.inCar) player.setInCar(null);
  },
  fail: (why) => failStory(why),
};
// The first part returns to Kolín on failure. Only an explicit retry
// restarts the film with a new platform and a full clock.
// Part one's maker, loaded when the campaign first needs it: at boot when it
// is being played, or when a finished one is started again from the settings.
async function journeyFactory() {
  if (startJourney) return;
  const { createPrologue } = await import('./prologue.js');
  startJourney = (stage) => createPrologue({ chapter: stage, scene, world, player, map: worldMap, trip: career.storyTrip(),
    trains, save: career.checkpointStory, input, night: () => sky?.nightK ?? 0, fail: failStory,
    // how many cars the street has so far: the film waits for the number to settle
    crowd: () => parked.length + (traffic?.cars?.size ?? 0) });
}
// A PART OF THE CAMPAIGN BEGINS (js/campaignparts.js): the one that waits at
// its start mark, walked or driven into, or a finished one played again from
// the Kampaně tab (js/campaignmenu.js). The same black card and the same move
// a failure makes, to the start of the part. js/career.js keeps the save as it
// was until the part's own end.
async function startCampaign(part) {
  // The arrest and the replay cannot both transfer the player.
  if (game.mode !== 'play' || net || storyOver || arrest || journey || meeting || heist || vitals.down()) return false;
  if (!career.canStart(part) || !cleanStart({wanted,hint:ui_hint})) return false;
  if (game.heli || game.jet) { ui_hint('Nejdřív přistaň a vystup'); return false; }
  const again = career.canReplay(part);
  if (part === 'part1') await journeyFactory();
  if (storyOver || arrest || vitals.down() || !career.canStart(part)) return false;
  if (!cleanStart({wanted,hint:ui_hint})) return false;
  const veil = document.createElement('div');
  veil.className = 'story-over';
  veil.innerHTML = '<div><strong></strong><span></span></div>';
  veil.querySelector('strong').textContent = part === 'part1' ? 'Poslední vlak · část 1' : 'Poslední vlak · část 2';
  veil.querySelector('span').textContent = again ? 'Kampaň začíná znovu' : 'Kampaň začíná';
  document.body.append(veil);
  requestAnimationFrame(() => veil.classList.add('on'));
  storyOver = overCard({ veil, replay: part });
  return true;
}
// QUIT THE PART THAT RUNS (Frank, 25 Nov 2026: "kampan se musi dat ukoncit..
// asi v nastaveni - kampan a tam ukoncit"). No card and no restart: he stays
// in free roam where he stands, off whatever deck the story stood him on; a
// part played for the first time waits at its start again (js/career.js).
function quitCampaign() {
  if (career.memoryPart()) return career.quitCampaign();
  if (game.mode !== 'play' || net || storyOver || arrest || vitals.down()) return false;
  if (!journey && !meeting && !heist && !career.replayOf()) return false;
  const chapter = career.activeStory(), aboard = !!journey?.aboard;
  journey?.dispose(); journey = null;
  meeting?.close?.(); meeting = null;
  heist?.close(); heist = null;
  if (!career.quitCampaign()) return false;
  storyClock.release();
  document.body.classList.remove('story-cinema');
  heistHost.quiet(null);
  player.held = null;
  if (player.ragdoll) player.endRagdoll();
  const ground = world.heightAt(player.pos.x, player.pos.z);
  const at = quitSpot({ chapter, aboard, inCar: !!(game.car || player.inCar), x: player.pos.x, z: player.pos.z, y: player.y, ground });
  if (at) {
    if (!at.drop) { player.pos.x = at.x; player.pos.z = at.z; }
    player.y = world.heightAt(player.pos.x, player.pos.z);
    player.vy = 0;
    camInit = false;
  }
  campaignGate.armed = false;          // not straight back into the part he left
  policeToast('Kampaň ukončena', { icon: '🎬', ms: 8000,
    sub: career.nextPart() ? 'Můžeš ji začít znovu na jejím startu · značka na mapě' : 'Uložená hra se nemění' });
  return true;
}
// The start of the part that waits: its mark in the world and the gate into it.
const campaignGate = startGate();
let startMark = null;
function navigateCampaign(id) {
  if (game.mode !== 'play' || net || storyOver || !worldMap) return false;
  const part = career.choosePart(id);
  if (!part) return false;
  campaignGate.armed = false;
  phone.close();
  worldMap.setWaypoint(part.at.x, part.at.z);
  ui_hint('Navigace · ' + part.place + ' · Vstup do značky na startu.');
  return true;
}
function pumpCampaignStart(dt) {
  const next = game.mode === 'play' && !net ? career.waitingPart() : null;
  if (next || startMark) {
    startMark ??= campaignMark(scene);
    startMark.update(dt, next, next ? world.heightAt(next.at.x, next.at.z) : 0, player.pos.x, player.pos.z);
  }
  // (the gate is told every frame, a closed start included: while a part runs,
  // or a card is up, it forgets the mark, so the part that waits again after
  // it never begins under his feet: part one ends ON part two's start)
  const open = next && !phone?.isOpen && !storyOver && !arrest && !journey && !meeting && !heist && !vitals.down() && !game.heli && !game.jet;
  if (gateStep(campaignGate, open && !player.bike ? next : null, player.pos.x, player.pos.z, !!(game.car || player.inCar))) startCampaign(next.id);
}
window.addEventListener('atc:campaigns', (e) => {
  const { box, close } = e.detail;
  fillCampaigns(box, { ...career.campaigns(), next: career.nextPart(), inGame: game.mode === 'play', net: !!net }, {
    mobile: welcome?.campaign() ? () => { close(); showPhone(phoneHome.missions); } : null,
    play: (id) => { close(); startCampaign(id); },
    quit: () => { close(); quitCampaign(); },
    // the navigation to the start of the part that waits
    route: (p) => { close(); navigateCampaign(p.id); },
  });
});
// The original chapters and both playable memories share these actors.
// Only the drive home with the stolen Mercedes allows an active search.
let chapterPolice;
function checkChapterPolice() {
  if (storyOver || !(journey || meeting || heist)) {
    chapterPolice?.dispose();
    chapterPolice = null;
    return !!storyOver;
  }
  chapterPolice ??= watchPolice(wanted, () => {
    chapterPolice = null;
    if (journey || meeting || heist) failStory(heist?.stage === 'theft' ? 'spotted' : 'police');
  }, () => heist?.stage === 'run');
  return chapterPolice.check();
}
function failStory(why) {
  if (storyOver || !(startJourney || heist)) return;
  const veil = document.createElement('div');
  veil.className = 'story-over';
  veil.setAttribute('role','alert');
  veil.innerHTML = '<div><strong></strong><span></span></div>';
  // part two does not start the whole campaign again: it has its own way back
  const [head, line] = heist ? heist.failText(why) : [{
    train: 'Poslední vlak odjel', busted: 'Zatkli tě', death: 'Zemřel jsi',
    police: 'Hledá tě policie.',
    estate: 'Vaškův kombík je na odpis', vasek: 'Ztratil jsi Vaška',
  }[why], 'Zpátky do Kolína'];
  const part = heist ? 'part2' : 'part1';
  veil.querySelector('strong').textContent = partOf(part).title;
  veil.querySelector('span').textContent = 'Nový pokus';
  retry.mark();            // he has seen its films: from now on T skips them
  // Release the scene on the first safe step outside its own update.
  storyOver = overCard({ veil, part, t:MOVE_AT, failure:head, detail:line });
}
function offerStoryRetry(o) {
  const memory = career.memoryPart();
  const label = memory ? (memory === 1 ? '7A' : '7B') : partOf(o.part).n;
  missionFailed(label, o.failure, {
    ctx:{...failureHost(),phone,worldMap,player,vehicles}, detail:o.detail,
    restore() {
      if (storyOver !== o) return;
      o.failure = null;
      o.moved = false;
      o.t = MOVE_AT;
      pumpStoryOver(.01);
      resetMissionPlayer();
      police?.reset();
      career.transferred?.({...player.pos,y:player.y});
    },
    retry() {
      if (storyOver !== o) return;
      if (o.part === 'part1') career.restartStory();
      if (o.part === 'part1' && career.activeStory() === 'bridge') journey = startJourney('bridge');
      storyOver = null;
    },
    free() {
      if (storyOver !== o) return;
      campaignGate.armed = false;
      // Leaving a memory restores the real character at its entry point.
      // Keep the disposable world blocked while that document unloads.
      if (!memory) storyOver = null;
      career.quitCampaign();
    },
  });
}
function pumpStoryOver(dt) {
  const o = storyOver;
  if (!o || (o.failure && o.moved)) return;
  // The cover fades in before beginPart. A report during that fade vetoes
  // the transfer and leaves both the player and the search where they are.
  if (o.replay && !o.at && !cleanStart({wanted,hint:ui_hint})) {
    o.veil.remove();
    storyOver = null;
    return;
  }
  // (js/story-over.js keeps the card's clock: a death UNDER the card, while the
  // start is still being built, makes this move and its revive due again)
  if (dueMove(o, dt, vitals.down())) {
    if (o.failure && vasekCar?.sinking) waterPlay.finishSinking(vasekCar);
    if (o.failure && heist) { heist.close(); heist = null; }
    // part two has its own way back, and its own start when it is replayed
    const two = heist || o.replay === 'part2' || o.part === 'part2';
    if (!two) { journey?.dispose(); journey = null; meeting?.close?.(); meeting = null; }
    if (player.ragdoll) player.endRagdoll();
    heistHost.exitCar();
    trains?.eject();
    if (o.failure) {
      chapterPolice?.dispose();
      chapterPolice = null;
      storyClock.release();
      document.body.classList.remove('story-cinema');
      if (vitals.down()) resetMissionPlayer();
      return offerStoryRetry(o);
    }
    world.incidents?.reset();
    // Part one starts with Vašek by his estate in front of the station, so the
    // estate goes back to its bay whole (he waits wherever it stands: Frank,
    // 20 Nov 2026, found him missing after a first drive that ended badly).
    if (!two && vasekCar && parkHome(vasekCar)) {
      straighten(vasekCar);
      fuel.fill(vasekCar, Infinity);
      vasekCar.mesh.position.set(vasekCar.x, vasekCar.y, vasekCar.z);
      vasekCar.mesh.rotation.y = vasekCar.heading;
    }
    player.held = null;
    vitals.revive();
    statusbar.hideBanner();
    // Only the explicit retry restores a clean checkpoint. An ordinary
    // chapter start keeps pending reports and any heat below a star.
    if (o.part) {
      wanted.clear?.();
      crimeLaw?.clear();
    }
    let at;
    if (o.part) at = partOf(o.part).at;
    // (a replay begins once: a second move of the same card goes where the first went)
    else if (o.replay) at = o.at ??= career.beginPart(o.replay) ?? { x: player.pos.x, z: player.pos.z };
    else at = career.startPoint();
    if (Number.isFinite(at.h) && (o.part || o.replay === 'part2')) player.heading = at.h;
    player.pos.x = at.x; player.pos.z = at.z;
    player.y = world.terrain.heightAt(at.x, at.z);
    world.city.ensureTiles?.(at.x, at.z)?.catch?.(() => {});
    world.terrain.ensure?.(at.x, at.z);
    camInit = false;
    if (o.part) {
      player.speed = player.vy = 0;
      player.mesh.position.set(at.x,player.y,at.z);
    }
  }
  // wait for the street to exist again (he may have died in Pardubice)
  const ready = o.moved && world.terrain.ready(player.pos.x, player.pos.z) && world.built.has(chunkKey(player.pos.x, player.pos.z));
  if ((heist || !journey) && dueLift(o, ready)) {
    // (a replayed part two is made by the loop below, as it is after part one)
    if (!heist && o.replay !== 'part2' && career.activeStory() === 'bridge') journey = startJourney('bridge');
    o.veil.classList.remove('on');
    setTimeout(() => o.veil.remove(), 900);
    storyOver = null;
  }
}
let roadWorks = null;
let freeCar = null;
let welcome = null, welcomeModules = null;
let raceChoice = null, raceSession = null, raceArrival = null;
let trial = null;
let trialArrival = null;
let cityReveal = null, beginCityReveal = null, raceLeaving = false;
let stopInvites, stopEntry;

function offerDuels() {
  const owner=gameAccount()?.uid;
  const available=()=>owner && gameAccount()?.uid===owner && game.mode==='play' &&
    !raceChoice && !raceArrival && !raceSession && !game.car?.testDrive && !graphicsLost && graphics.active==='webgpu' &&
    regionId()==='cz' && career.dressingReady() && !$id('enter-overlay') && !fistsTaken() &&
    !player.ragdoll && !player.held && !player.vault && !player.boarding && !player.exiting &&
    !game.heli && !game.jet && !player.bike && !trains?.riding && !waterPlay.active &&
    (!player.inCar || player.inCar===game.car) && !worldMap?.open && !antiStrike?.open &&
    !phone?.isOpen && !dealer?.open && !traders?.exchange && !shopping() && !visiting() &&
    !placement?.view && !flightNow()?.busy && !spaceflight?.active && (!net || net.online);
  stopInvites=receiveDuels({enabled:available,multiplayer:!!net,notice:t=>ui.toast(t,'error'),
    begin(choice) {
      if (!available() || !validMatch(choice.live)) return false;
      if (welcome) return welcome.startRace(choice);
      const previous=career.live().choice;
      if (previous.uid && previous.uid!==owner || !career.autosave('mission')) return false;
      return startVisit({...previous,uid:owner},()=>launchRace(choice),choice);
    },
  });
}

function clearRaceControls() {
  input.keys.clear();
  input.cancelCombat();
  input.touch.active = false;
  input.takeDrag();
  input.takeWheel();
  document.exitPointerLock?.();
}

function driveSession() {
  return trial ??= new TestDrive({
    cover(point,back,cancel) {
      const screen=trialArrival ?? showTransfer(loading.country(),point,back,cancel);
      trialArrival=null;
      return screen;
    },
    checkpoint:career.testDriveCheckpoint,
    cross(id,pose,testDrive) {
      try {
        enterRegion(id,pose,{testDrive});
        return true;
      } catch {
        return false;
      }
    },
    scene,world,game,player,vehicles,repair:straighten,toast:policeToast,
    restartEngine:car=>carStart(car.kind),
    ready:()=>graphics.active==='webgpu' && !graphicsLost && !trial.car && walkingNow() &&
      !raceChoice && !journey && !heist && !meeting && !wanted.stars() && !hunting?.handsBusy &&
      !theftActivity?.busy && !travelBlocked(welcome?.campaign()) && !visiting() &&
      career.debug.garage.available(),
    camera(heading) {
      camInit=false; camYaw=heading; camPitch=.23; fpView=false; camDist=CAM_DIST_MIN;
      hintT=0;
      clearRaceControls();
    },
    enter(car) {
      placeFinder?.clearLocation();
      $id('speedo').classList.remove('hidden');
      if (takeWheel(car)) carStart(car.kind);
      radio.enter(car);
      showCarName(car);
    },
    leave(car) {
      fpCabin(null);
      ignitionKey.cancel();
      releaseWheel(car);
      player.setInCar(null);
      game.car=null;
      fpView=false;
      hideCarName();
      $id('speedo').classList.add('hidden');
      radio.stop(true);
      carStop();
    },
    discard(car) {
      driverless.active.delete(car);
      const i=parked.indexOf(car);
      if (i>=0) parked.splice(i,1);
      if (vehicles.cars.has(car)) vehicles.remove(car);
    },
  });
}

function tryCar(kind,color,look,valid) {
  return driveSession().start(kind,color,look,valid);
}

function lockFinish(car, rival) {
  // The last driving step has already billed its real impacts. Drop the
  // velocity sample at the cut, without advancing time or changing HP.
  if (game.car === car) vitals.update(0);
  for (const racer of [car, rival]) {
    parkMotion(racer);
    racer._pv = racer.impactV = racer.impactCos = racer.impactVx = racer.impactVz = 0;
    racer.impactWith = null;
  }
  if (player.inCar === car) player.speed = 0;
  clearRaceControls();
  if (worldMap.open) worldMap.toggle(false);
  phone?.close();
  window.dispatchEvent(new Event('atc:close-settings'));
  fpCabin(null);
  fpView=false;
  carStop();
}

function activateRace(ranked, starter, organizer) {
  if (raceChoice.live && (!ranked || !validMatch(raceChoice.live) || graphics.active!=='webgpu')) {
    cancelArrival();
    return;
  }
  document.querySelector('#controls-hint .at-wheel').innerHTML =
    '<b>WASD</b> řízení · <b>Mezerník</b> ruční brzda · <b>E</b> závod · <b>M</b> mapa · <b>C</b> kamera · <b>R</b> rádio';
  raceSession = startRace(raceChoice, {
    camera, radio, scene, world, game, worldMap, spawn:spawnRaceCar, ranked, starter,
    organizer, lockFinish, cancel:cancelArrival, wanted,
    traffic:raceTraffic(traffic, cityLife, parkingLots, updateBlockers),
  });
  stopEntry?.();
  stopEntry=null;
}

function cancelArrival(error) {
  if (raceLeaving) return;
  raceLeaving=true;
  if (error) console.warn('[welcome] race arrival', error);
  if (raceChoice?.organizerBet && !raceSession?.finished) {
    const receipt=settleOrganizerBet('cancel');
    if (error && receipt?.outcome==='cancel') {
      try { history.replaceState({...history.state,organizerCancelled:true},''); } catch {}
    }
  }
  stopEntry?.();
  stopEntry=null;
  leaveDuel(raceChoice?.live);
  raceArrival?.dispose();
  raceArrival = null;
  raceSession?.dispose?.();
  raceSession = null;
  if (!returnToWelcome(false)) location.reload();
}

function launchRace(choice, savedTime) {
  if (choice.organizerBet && !cleanStart({wanted,hint:ui_hint})) return false;
  if (raceChoice || raceArrival || raceSession || graphics.active !== 'webgpu' || graphicsLost ||
      (choice.organizerBet && (net || choice.live || choice.rival || choice.personal || !career.isFreePlay())) ||
      (choice.live && !validMatch(choice.live)) || (net && choice.live?.role!=='guest') ||
      game.mode !== 'play' || !career.welcomeReady() || vitals.down() || arrest) return false;
  const day = missionDay(choice, savedTime, climate.solar);
  raceArrival = arrivalShot({scene, world, camera, buses:cityLife.buses, day,
    loadOrganizer:choice.organizerBet ? prepareOrganizer : null,
    guest:choice.live?.role==='guest', move:moveToGrid,
    prepare:()=>prepareRaceStarter(scene,world,camera,radio),
    low:MOBILE || getSettings().preset==='low', activate:enterGrid, cancel:cancelArrival});
  try {
    // The station save and return ticket are now durable. Switch every
    // subsequent career write, including automatic ones, to a disposable slot.
    raceChoice = day ? { ...choice, day } : choice;
    stopPremium();
    stopInvites?.();
    if (choice.live) stopEntry=watchEntry(choice.live,cancelArrival);
    if (net) leaveDuelRoom();
    career.choose({mode:'single',start:'pardubice',freeroam:true,realistic:false,race:choice});
    shareWorld();
    resetRaceInventory(world.stores,footCombat,player,!!choice.organizerBet);
    clearRaceControls();
    radio.stop(true);
    crimeLaw?.clear();
    crimeLaw = witnessService = null;
    world.incidents?.dispose();
    streetDispatch?.stop(true);
    streetDispatch = null;
    police?.dispose();
    police = null;
    if (roadLaw) roadLaw.police=null;
    ambulance?.reset();
    world.stationParking?.reset();
    traffic.patrolP = 0;
  } catch (error) { cancelArrival(error); }
  return true;
}

function leaveDuelRoom() {
  // The social socket stays up. The original room receives BYE before
  // the car or the local character moves a single metre towards the grid.
  leaveCity();
  setOnlineUid('');
  setRoomClock(null);
  roomAid=changes=roomCars=null;
  if (rocketWrecks) rocketWrecks.changes=null;
  world.roomImpact=null;
  footCombat.emit=footCombat.pvp=footCombat.sharedDamage=null;
  traffic.street=peds.street=cyclists.street=null;
  traffic.sharedDriverHit=traffic.sharedDriverHealth=null;
  parkingLots.roomTod=parkingLots.moved=null;
  if (cityLife.kerb) cityLife.kerb.roomTod=cityLife.kerb.moved=null;
  if (placement?.ctx) placement.ctx.net=placement.ctx.roomCars=null;
  ui.setStatus({online:null});
}

function moveToGrid() {
  const {x,z}=raceStart;
  if (game.car) {
    const old=game.car;
    siren.stop();
    player.setInCar(null);
    carStop();
    game.car=null;
    vehicles.remove(old);
  }
  Object.assign(player.pos,{x,z});
  world.terrain.ensure?.(x,z);
  player.y=world.walkY(x,z);
  return ()=>world.terrain.ready(x,z) && world.built.has(chunkKey(x,z));
}

function enterGrid(ranked, starter, organizer) {
  if (raceChoice.organizerBet && isPursued(wanted)) throw Error('Hledá tě policie.');
  if (!hasWelcomeRace() || vitals.down() || graphics.active !== 'webgpu') throw Error('Start přerušen');
  if (raceChoice.organizerBet && (!ranked || !organizer)) throw Error('Trať nebo soupeře se nepodařilo načíst.');
  welcome?.dispose();
  welcome = freeCar = null;
  overrideSky(null);
  overrideTod(raceChoice.day?.hour);
  resetDevTime();
  peds.max = cyclists.max = 0;
  cyclists.clear();
  // The first sweep happens before peds.update can empty its last list
  // of people crossing streets. Any one of them suppresses cars within 32 m.
  traffic.actors = traffic.people = traffic.watchers = traffic.walkers = null;
  traffic.parkedHulls = _parkedHulls;
  ui.setSelf({name:raceChoice.name, uid:localUid()});
  activateRace(ranked,starter,organizer);
}

function spawnRaceCar(previous) {
  if (previous) {
    fpCabin(null);
    waterPlay.reset();
    player.endRagdoll();
    if (vitals.down()) { vitals.revive(); statusbar.hideBanner(); }
    driverless.active.delete(previous);
    const index = parked.indexOf(previous);
    if (index >= 0) parked.splice(index,1);
    player.setInCar(null);
    carStop();
    radio.stop(true);
    if (vehicles.cars.has(previous)) vehicles.remove(previous);
  } else if (raceArrival) {
    // The kerb and lot owners have already released their cars in reset().
    // Recreate the seeded fleet without a loan, owned or abandoned vehicle
    // blocking a lane or the timing line.
    for (let i=parked.length-1;i>=0;i--) {
      const car = parked[i];
      if (car._show && !car._show.gone && !car.owned) continue;
      parked.splice(i,1);
      vehicles.remove(car);
    }
    parkedFleet.length = 0;
    _fleetDone.clear();
    placeFleets(world.city);
  }
  vitals.reset();
  playerHit?.reset();
  const {x,z,heading} = raceStart;
  const car = vehicles.add('octavia',x,z,heading,0x2061aa);
  fuel.fill(car,Infinity);
  car.ignition = 'running';
  game.car = car;
  player.setInCar(car);
  Object.assign(player.pos,{x,z});
  player.y = car.y;
  player.heading = heading;
  camInit = false; camYaw = heading; camDist = CAM_DIST_MIN; fpView = false;
  $id('speedo').classList.remove('hidden');
  if (takeWheel(car)) carStart(car.kind);
  input.keys.clear();
  return car;
}
let parkingLots = null;
let cityLife = null;     // crowd, traffic and buses tied together (js/citylife.js)
let peds = null;
const footContact = new PedestrianContact();
let streetLife = null;      // js/streetlife.js: the birds, the dogs and the prams
let bikes = null;
let cyclists = null;     // people on bicycles (js/cyclists.js)
// Where you wake up when you die: the forecourt of the Pardubice hospital
// campus (28 buildings, centroid 2287,293 — the nearest `hospital` POI is a
// node the region filter drops, so this is measured off the BUILDINGS). The
// design's first pick, (2126,104), was 0.6 m from the centreline of Kyjevská:
// you would have come round in the carriageway with traffic on it. This spot
// is 10.8 m from the nearest road and 12.6 m from the nearest wall — near
// enough to walk to a car, far enough not to be run over on arrival.
const HOSPITAL = { x: 2291, z: 295 };
let hospitalExit = null;
function finishHospitalExit() {
  hospitalExit?.screen?.remove();
  hospitalExit = null;
}
function startHospitalExit(destination) {
  hospitalExit = hospitalReturn(destination, player, input, footView.outside);
  showReturn(destination);
}
// Both departures own the same input locks, skip control and camera blend.
function showReturn(destination) {
  if (!hospitalExit) return;
  const screen = hospitalExit.screen = document.createElement('div');
  screen.className = 'hospital-return';
  if (hospitalExit.police) screen.classList.add('police-return');
  screen.innerHTML = '<div class="destination"></div><button type="button">Přeskočit</button>';
  screen.firstElementChild.textContent = destination.name;
  screen.lastElementChild.onclick = hospitalExit.skip;
  if (hospitalExit.load) {
    showHospitalLoad(screen.firstElementChild, loading.country(), destination.name, hospitalExit.load);
    screen.lastElementChild.hidden = true;
  }
  document.body.append(screen);
  chatter?.silence();
}

// Reused across every stepGame — see the note at its use site.
const _vitCtx = { car: null, heli: null, jet: null, player: null, onFoot: true };
const driverless = new DriverlessCars();
const _cbtCtx = { player: null, onFoot: true, camYaw: 0, input: null, block: false, down: false, hold: false };
const _wntCtx = { x: 0, z: 0, onFoot: true, car: null, police: null, ambulance: null };
let stopPoliceCue = null;
const megaphone = new PoliceMegaphone();
const policeRadio = new PoliceRadio(new RadioChannel(audioGraph), regionId() === 'mahe');
function silencePoliceCue() {
  stopPoliceCue?.();
  stopPoliceCue = null;
  megaphone.stop();
}
function policeCue(name, volume) {
  const settings = getSettings();
  if (settings.chatVoice === false || !settings.volume || document.hidden || hospitalExit || vitals.down() || storyOver) return;
  // At arrest the officer is beside the player, no longer on the PA.
  if (name === 'voice_police_hands') {
    stopPoliceCue = handCue(name, volume, 1);
    return stopPoliceCue;
  }
  const graph = audioGraph();
  if (!graph) return;
  const clip = cachedSound(name);
  if (!clip) { warmSounds([name]); return; }
  stopPoliceCue = megaphone.play(graph, clip, volume);
  return stopPoliceCue;
}
function resetPoliceSpeech(detained = false) {
  policeRadio.reset(wanted.radioReports, detained);
  silencePoliceCue();
  heist?.stopRadio();
}
const lawToast = (text, opts) => policeToast(text, { ...opts, group: 'police' });
const _polCtx = { x: 0, z: 0, car: null, onFoot: true, y: NaN };
let _stationT = 0;
let footCombat = null, walkingFrame = false;
let playerHit = null;

let combat = null;       // fists, and what falls out of people — js/combat.js
let fightFx = null;      // a few drops of blood in the air (js/fightfx.js)
let fightHud = null;     // the health bar over whoever you fight (js/fighthud.js)
let _fightTold = false;  // the controls are named once, the first time the fists go up
let police = null;       // the patrol that wants you — js/police.js
let streetDispatch = null;
let ambulance = null;    // and the one that comes for the body — js/ambulance.js
let roadLaw = null;      // the limit of your road and the police who watch it: js/roadlaw.js
let lawHud = null;       // the limit disc and the model line on the HUD: js/lawhud.js
let crimeLaw = null;     // who saw it, who rings it in, and when: js/crimelaw.js
let witnessService = null; // keep the same vitals subscription when police return
let chatter = null;      // who says what, and when — js/chatter.js
let chatBubbles = null;  // …and the sprite it is drawn in — js/chatbubbles.js
let postfx = null;   // bloom + god rays — what makes lamps and headlights GLOW
let clouds = null;                // the sky to fly the machines through
let lightPools = null;            // what the street lamps do to the street
let farSkyline = null;            // Prague's tall landmarks beyond the streamed ring (js/landmarksfar.js)
let farTerrain = null;            // the land beyond it everywhere else (js/farterrain.js)
let waterPlay = null;
let regionSea = null;             // an island region's ocean (js/mahe/sea.js), else null
let island = null;                // Mahé's landmarks and granite (js/mahe/island.js), else null
let farLandLights = null;         // …and its towns' lights at night (js/farlightsland.js)
const _farEdge = [0, 0, 0, 0];
// (js/openness.js: a sight line over the Prague Vltava, the pools over the lowered bed)
const _overVltava = (x, z) => { const l = poolLevelAt(x, z); return l !== null && world.terrain.heightAt(x, z) < l - 0.5; };
const openness = new Openness();  // how open the view is here (js/openness.js)
const _earDir = new THREE.Vector3();
const soundAt = listenerProbe();
let rainTyres;
let bikeSplash;
const _voiceCars = [];            // reused every frame — the pool never keeps it
const _noTrams = [];
const VOICE_SCAN2 = 140 * 140;    // m² — wider than the pool's own 95 m cutoff,
                                  // so a car arriving fast is already a candidate
// Every machine parked at Pardubice and at Prague. `heli` stays as the one
// the player last had business with, because a lot of code below asks about
// "the helicopter" and only ever means the one within arm's reach.
let helis = [], fighters = [], heli = null;
let placement=null;
// the throttle lever's position, kept across frames — a jet's thrust is set,
// not held down, and it must survive letting go of the key
let jetThrottle = 0;
let jetNearest = null;   // the Gripen within reach, for the hint
let jetWasAir = false;   // edge detector for touchdown
let jetBraking = false;  // …and for the brakes, so the sample fires once
let worldMap = null;   // the full-region map on M, and the waypoint it owns
let trains = null;     // České dráhy on the real 532 km network
let trainPeople = null; // who sits in the one near the player (js/trainpeople.js)
let express = null;    // the R train Pardubice - Praha on top of them (js/express.js)
let phone = null, phoneHome = null, ticketScreen = null, dealer = null, antiStrike = null;
const handheld = new Handheld();
function phoneMount() {
  const c = game.car;
  return c && c === player.inCar && player.seat === 0 && classicCabin(c.kind) ? c : null;
}
function interruptPhone() {
  phone?.close();
  handheld.reset();
}
function phoneInterrupted() {
  // doorAnim is only the leaf closing behind us. The panel can already
  // open, while walkingNow() waits for the hand to let go of the door.
  return vitals.down() || arrest || storyOver || hospitalExit || raceArrival || cityReveal || raceSession?.finished ||
    welcome?.filming || player.ragdoll || player.boarding || player.exiting || player.held || player.vault;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) interruptPhone(); });
window.addEventListener('pagehide', interruptPhone);
let theftActivity = null;
let traders = null;
let weapons = null;  // the rocket pod under that machine, and what it does to walls
let cannon = null;
let rocketWrecks;
let streaks = null;  // the air, showing itself past 100 km/h
let skids = null;    // …and the road, remembering what was done to it
let aimMark = null;  // the ring on the ground where the next rocket would land
let _aimT = 0;
const parked = [];      // cars placed by us, enterable RIGHT NOW
const handoff = new CarHandoff(parked);
let changes=null, roomCars=null, roomAid=null;
// …and the deterministic spawn fleet, in spawn order, never spliced. `parked`
// is a working set (a car leaves it when somebody gets in, a stolen taxi joins
// it when somebody gets out), so its indices are a fact about THIS session and
// useless as a name. This one is the fleet placeParkedCars() built from the
// map, so parkedFleet[3] is the same physical Škoda on every client in the
// room — the same property that makes helis[i] a usable claim key.
const parkedFleet = [];

// ---------- multiplayer plumbing (all null / empty in single player) --------
// `ghosts` is the peers' vehicle fleet — proxies we own, keyed by uid. `ui` is
// the co-op HUD. Both are created before the socket, because the HUD has to be
// able to report the connection FAILING, and because a null ghost fleet would
// mean every `ghosts?.` site below silently doing nothing in single player
// where it should simply be cheap.
let ghosts = null;      // makeGhostCars(vehicles) — built in boot()
let rides = null;       // makeRides(…): a passenger seat in a peer's car (js/netride.js), built in boot()
// the other players in the glass of the cars they ride (js/netcrew.js)
const netCrew = makeNetCrew({ setDriver, setPassenger });
// (the local player sits in that seat of that car: their own picture stays)
const _crewKeep = (car, seat) => !!player?.inCar && player.inCar.mesh === car.mesh && player.seat === seat;
let ui = null;          // makeNetUI() — built in start(), before the socket
// uid → the `veh` descriptor object we last handed to ghosts.sync. netcity
// replaces r.state (and with it r.state.veh) wholesale on every packet, so
// object IDENTITY is an exact "is this a new packet?" test — which matters,
// because sync() resets the ghost's dead-reckoning age and calling it every
// frame would quietly disable extrapolation between packets.
const _ghostVeh = new Map();
// uid → index into `helis` that peer has claimed (F22). One machine, one pilot.
const _heliClaims = new Map();
let _heliClaimT = 0;    // s until we re-announce our own claim (late joiners)
let grass = null;       // the ring of instanced tufts around the camera
let wetlands = null;
let marshAnimals = null;
let trees = null;       // the full tree models round the camera, and the shade map
let _myHeliClaim = -1;  // index of the helicopter WE hold, or -1
// uid → index into `parkedFleet` that peer is driving. Same mechanism, and for
// the same reason the helicopter needed one — see claimParked() below.
const _parkClaims = new Map();
let _parkClaimT = 0;
let _myParkClaim = -1;

// ---------- camera rig ----------
// Walk: orbit-follow — eases behind the player's heading, right-drag orbits
// freely, wheel zooms. Drive: chase cam with speed-based distance + FOV kick.
let camYaw = SPAWN.heading;
// Measured: at 0.38 rad plus the height offset the camera looked 30° DOWN and
// the TOP of the frame sat 2.7° BELOW the horizon — the sky was never on
// screen at all, which is why the cloud field looked like it did not exist.
let camPitch = 0.26;         // radians above horizontal
// …and how far BELOW zero it may go, which is the look-up range: 1.1 rad is
// 63° above the horizon, enough to put the clouds over your own roof in frame.
const CAM_PITCH_UP = 1.1;
// The character model is correctly scaled (1.77 m against a 4.9 m car), so
// "the player looks huge" is FRAMING, not size: at 7.5 m with FOV 55 a person
// filled 19 % of the screen height. Standing further back and higher halves
// that and lets the street read as a street.
const CAM_DIST_0 = 14;      // ⌘0 comes back here
// The ends of the wheel's travel. CAM_DIST_MIN is also where BOARDING A CAR
// puts the boom: a car is the thing you want close, and the walking default of
// 14 m read as watching your own car from across the street.
const CAM_DIST_MIN = 5, CAM_DIST_MAX = 26;
let camDist = CAM_DIST_0;
// ON FOOT the boom is its own, and short (Frank, 18 Nov 2026: fourteen metres
// behind a walking man is watching him from across the street). Five metres
// over the shoulder is the default, and the wheel cannot take it past 7.5.
const FOOT_DIST_0 = 5, FOOT_DIST_MIN = 3.2, FOOT_DIST_MAX = 7.5, FOOT_HEIGHT = 0.8;
let footDist = FOOT_DIST_0;
const camSmooth = new THREE.Vector3();
let _camSpeedK = 0;   // eased |speed|/vmax for boom+FOV — see updateCamera
let _camPullT = 1;    // eased occlusion boom factor (1 = full length)
const _camPrevT = new THREE.Vector3();   // last frame's target, for the rigid carry
let camInit = false;
const BASE_FOV = 55;

// ---------- first person (C) ----------
// A vehicle has its own switch. Walking preferences survive the ride,
// and an indoor override lasts until the player steps outside.
let fpView = false;
let pendingPhonePlacement = null;
const FP_FOV = 68;
const driverView = makeDriverView();
const firstPerson = new FirstPerson();
const footView = new FootView();
const travelView = new Travel();
let armSeat = null, armFoot = false, armTravel = false;
function canUseFootView() {
  return player && !fpVehicle() && !game.heli && !game.jet && !player.boarding && !player.exiting &&
    !waterPlay?.escape && !player.ragdoll && !player.held && !fistsTaken();
}
const FP_PITCH_UP = 0.55;  // roof lining
const FP_PITCH_DN = 0.75;  // the pedals
let fpPitch = 0;           // radians either side of the horizon — FP's own axis
// Only the driver's eye needs to see the inside of a pillar at arm's
// length. Restore the longer depth range immediately on leaving the seat.
const CAM_NEAR = 0.5, FP_NEAR = 0.15;
let camNear = CAM_NEAR;
// Hiding our own model is done with a LAYER, not mesh.visible: layers filter
// per camera, so the mesh stays in the graph, stays parented to the car, keeps
// its transform, and every other consumer (and every peer, who rebuilds our
// avatar from network state and never touches this object) sees it unchanged.
const FP_HIDE_LAYER = 2;   // nothing else in the project uses layers at all
let _selfHidden = false, _selfMesh = null;

// Aircraft carry a permanent cockpit on their tilting body.
let headYaw = 0;
function fpVehicle() {
  return game.car ?? player?.inCar ?? null;
}
// Shared view and sound only. Controls and weapons still require game.heli.
const riddenHeli = () => game.heli ?? aboardHeli(player);

// Re-derived from live state every frame rather than latched, so anything that
// ends first person — E, a wreck, losing the seat to the net layer — hands the
// model back on the next frame without needing its own cleanup path.
function fpHideSelf(hide) {
  if (!player || (hide === _selfHidden && _selfMesh === player.mesh)) return;
  _selfMesh = player.mesh;
  _selfHidden = hide;
  player.mesh.traverse((o) => o.layers.set(hide ? FP_HIDE_LAYER : 0));
}

// ---- the interior, grafted onto exactly the car being looked out of ----
// Only attach for a cabin view (including the phone glance) or an open door.
// Avoid keeping interiors on other cars for three reasons, in
// order of weight. (1) The cabin is not culled away when you are outside the
// car — the glass is transparent and the trim is FrontSide facing IN, so a
// dashboard left attached shows through the windscreen from the chase cam as
// a hollow shell. (2) Most drives never press C, and the parked/traffic pool
// runs to ~500 cars: attaching on boarding would be a dozen draw calls bought
// for nothing on every single E. (3) It is nearly free to do it late anyway —
// vehicles.js caches the interior GEOMETRY per kind beside the exterior set,
// so the first C in an Octavia builds it once and every C after that is just
// `new THREE.Mesh` a dozen times over geometry that already exists.
//
// Like fpHideSelf this is re-derived from live state every frame rather than
// latched at the event, which is what makes the teardown total: stepping out
// at 100 km/h, the car exploding, the net layer taking the seat, the vehicle
// streaming out from under the player — every one of those makes fpVehicle()
// return null on the next frame and the graft comes off there. No exit path
// has to remember to clean up, so none of them can forget. The one thing that
// WOULD escape it is the frame loop stopping with a car still under the eye:
// game.mode is written exactly once today (boot → 'play', never back), so the
// only exit from the session is a reload that takes the whole scene with it —
// but a future pause screen or "back to menu" must call fpCabin(null) itself.
let _cabinCar = null;
function fpCabin(car) {
  if (car?.armourKind) car=null;
  if (car === _cabinCar) return;
  // detachCabin only touches car.mesh.userData, so a car that has already
  // been removed from the scene (despawn, wreck cleanup) is still safe to
  // hand back here — it just drops a reference that was about to die anyway.
  // A parked car can keep its door open after the player walks away.
  if (_cabinCar && !doorOpen(_cabinCar)) detachCabin(_cabinCar);
  _cabinCar = car;
  if (car) attachCabin(car);
}

// blast shake: high-frequency positional jitter, decayed by weapons.js. It
// rides on the FINAL camera position rather than on the target, so a launch
// nudges the frame and a detonation slams it without the follow cam fighting
// back — and first person gets the same hit for free.
function camShake() {
  const sh = weapons?.shake ?? 0;
  if (sh <= 0.001) return;
  const t = performance.now() * 0.06;
  camera.position.x += Math.sin(t * 1.7) * sh * 0.42;
  camera.position.y += Math.sin(t * 2.3 + 1.1) * sh * 0.34;
  camera.position.z += Math.cos(t * 1.9 + 0.4) * sh * 0.42;
}

// FOV eases (a hard cut on the C toggle is nauseating, and the speed kick has
// always eased); near is a discrete projection property and snaps.
function applyLens(dt, fov, near) {
  camNear = near;
  let dirty = false;
  if (camera.near !== near) { camera.near = near; dirty = true; }
  if (Math.abs(camera.fov - fov) > 0.2) {
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
    dirty = true;
  }
  if (dirty) camera.updateProjectionMatrix();
}

let _lastLookT = -9; // when the mouse last steered — pauses auto-follow
let _filmed = false;  // the story's film had the camera last frame
function updateCamera(dt) {
  armSeat = null;
  armFoot = false;
  armTravel = false;
  const drag = input.takeDrag();
  if (hospitalExit) drag.x = drag.y = 0;
  if (shopping()) {
    const eye = camera.position;
    fpHideSelf(Math.hypot(eye.x - player.pos.x, eye.y - player.y - 1.55, eye.z - player.pos.z) < .64);
    camNear = camera.near;
    return;
  }
  const appointment = world?.interiors?.palac?.salon.visit;
  if (appointment) {
    fpHideSelf(false);
    applyLens(.25, appointment.frame(camera,dt), .04);
    camInit = false;
    return;
  }
  // the story's films: the opening and the train (journey), then Vašek's table (meeting)
  if ((journey ?? meeting ?? heist)?.frameCamera?.(camera, dt, drag)) {
    fpHideSelf(false);
    camNear = camera.near;
    camInit = false;
    _filmed = true;
    return;
  }
  // seated in the airliner: the passenger's eyes, or the chase from outside (C)
  const flightShot = flightNow()?.frameCamera(camera, dt, drag);
  if (flightShot) {
    fpHideSelf(flightShot === 'inside');
    camNear = camera.near;
    camInit = false;
    _filmed = true;
    return;
  }
  if (traders?.exchange && !dealer?.open) {
    fpHideSelf(true);
    applyLens(.25,traders.exchange.camera(camera),.036);
    camInit = false;
    return;
  }
  if (dealer?.open) {
    fpHideSelf(true);
    applyLens(.25,dealer.frame(camera),.05);
    camInit = false;
    return;
  }
  // The film has just handed the camera back: the boom starts behind him,
  // looking the way he is turned (towards the station), not where it was left.
  if (_filmed) { _filmed = false; camYaw = player.heading; camInit = false; }
  // pointer-locked mouse look uses a finer touch than right-drag
  const sens = input.locked ? 0.0026 : 0.004;
  if (drag.x || drag.y) _lastLookT = performance.now() * 0.001;
  const home = world.interiors?.visit;
  const travelling = player.bike || waterPlay?.active || trains?.riding;
  const venue = world.clubs;
  const work = theftActivity?.focus;
  const transit = player.transitRide;
  const passage = transit?.walk;
  const eyeOnFoot = !work && canUseFootView() && !venue?.dancing && (!!venue?.ride || footView.update(!travelling && indoorSpace(world, player)));
  if (!eyeOnFoot) travelView.reset();
  if (footCombat?.armed && handsFree()) {
    if (fpView) { driverView(null); fpView = false; }
    fpCabin(null);
    const arms=footCombat.arms;
    arms.switchZoom(input.takeWheel());
    const k = sens * arms.sensitivity;
    camYaw -= drag.x * k;
    player.heading = player.mesh.rotation.y = camYaw;
    const hidden = footCombat.frame(camera, player, camYaw, drag.y * k, dt, eyeOnFoot);
    fpHideSelf(hidden || arms.scoped);
    armFoot = hidden && !arms.scoped;
    const fov = armFoot && arms.gun.key === 2 ? THREE.MathUtils.lerp(57, 46, arms.zoom) : arms.fov;
    applyLens(dt * (arms.gun.scope ? 4.5 : 2.8), fov, .075);
    camSmooth.copy(camera.position);
    _camPrevT.set(player.pos.x, player.y + 1.5, player.pos.z);
    camInit = true;
    return;
  }
  // A short glance down for the actual insertion. Never change the player's
  // camera preference, or hold the view against steering or manual look.
  const insertion = game.car && player.driverAction?.car===game.car && player.driverAction.phone;
  if (insertion && (drag.x || drag.y || Math.abs(game.car.speed) > 1 ||
      Math.abs(game.car.steer) > .05 || input.mouse.right || player.exiting || document.body.dataset.panelOpen))
    insertion.glance=false;
  const glance = insertion?.glance;
  const fpCar = fpView ? fpVehicle() : glance ? game.car : null;
  // A seat is lost without anybody pressing E often enough to matter: the car
  // is wrecked, the net layer reclaims the slot, the vehicle streams out. The
  // mode drops itself here instead of in each of those paths, so first person
  // can never come back uninvited on the NEXT car the player gets into.
  if (fpView && !fpCar) fpView = false;
  if (!fpCar) {
    // The chase camera has not followed the car while we were in the
    // seat. Snap it to the new target on the first frame back outside.
    if (camNear === FP_NEAR) {
      driverView(null);
      camInit = false;
    }
    camYaw -= drag.x * sens;
  }
  // Pitch has two homes. The boom's is an ELEVATION above the target that
  // never points at the sky; the driver's is a look angle either side of the
  // horizon. Sharing one variable made C flip you straight into the headliner.
  if (fpCar) fpPitch = Math.max(-FP_PITCH_DN, Math.min(FP_PITCH_UP, fpPitch - drag.y * sens));
  // NEGATIVE pitch is how you look at the sky. Above zero it is an elevation:
  // the boom climbs and the camera looks down at the target, which is all the
  // old floor of 0.06 ever allowed — drag up and the camera simply stopped at
  // eye level ("kamera mě nepustí, abych se díval nahoru"). Below zero the
  // boom stays where it is and the VIEW tilts up instead (see lookUp further
  // down), which is the only thing that can work: dipping the camera under the
  // car would just bury it in the ground clamp.
  else if (game.car?.gunAim) camPitch = Math.max(-.43, Math.min(.46, camPitch + drag.y * sens));
  else camPitch = Math.max(-CAM_PITCH_UP, Math.min(1.15, camPitch + drag.y * sens));
  // consumed in BOTH modes even though first person has no boom: these are
  // one-shot getters, and a notch left sitting in the accumulator would fire
  // the chase cam across the street the moment C switched back.
  if (input.takeZoomHome()) { camDist = CAM_DIST_0; footDist = FOOT_DIST_0; }
  // the wheel zooms the boom that is in use: the walker's, or the vehicle's
  if (game.car || riddenHeli() || game.jet || waterPlay?.ride) camDist = Math.max(CAM_DIST_MIN, Math.min(CAM_DIST_MAX, camDist + input.takeWheel() * 1.4));
  else footDist = Math.max(FOOT_DIST_MIN, Math.min(FOOT_DIST_MAX, footDist + input.takeWheel() * 0.45));
  fpHideSelf(!!fpCar || eyeOnFoot);
  // the cabin is in for the driver's eyes, and for as long as a door stands open
  const cockpit = fpCar && (fpCar.rotorSpeed !== undefined || fpCar.reheat !== undefined);
  fpCabin(cockpit ? null : fpCar ?? player?.doorCar ?? null);
  if (eyeOnFoot) {
    armFoot = !player.vault && !player.doorAnim;
    // Stay on the player's side of the door in small lobbies and on turns.
    // Pitch zero in this view corresponds to the normal walking camera.
    armTravel = travelView.select(player, waterPlay, !!trains?.riding && !walkingFrame);
    if (armTravel) camYaw = travelView.frame(camera, player, camYaw, camPitch);
    else home.frame(camera, player, dt, camYaw, world.clubs?.look(player,camYaw,camPitch) ?? camPitch);
    if (home && world.interiors.epee?.seated) camera.position.y -= world.interiors.epee.drop;
    camInit = false;
    applyLens(dt, 75, .075);
    return;
  }

  if (cockpit) {
    const a = localSeatAnchor(fpCar, player.seat ?? 0);
    headYaw = THREE.MathUtils.clamp(headYaw - drag.x * sens, -1.92, 1.92);
    if (!fpCar.proxy && !input.mouse.right && performance.now() * .001 - _lastLookT > 1.6)
      headYaw *= Math.exp(-dt * 4);
    camYaw = fpCar.heading + headYaw;
    const body = fpCar._body;
    const jet = fpCar.rotorSpeed === undefined;
    camera.position.set(a.x, a.y + (jet ? .765 : .79), a.z - .09);
    if (!jet && player.seat === 1) {
      a.y = camera.position.y;
      a.z = camera.position.z;
      armSeat = a;
    }
    body.localToWorld(camera.position);
    body.getWorldQuaternion(camera.quaternion);
    camera.rotateY(headYaw);
    camera.rotateX(fpPitch - (jet ? .105 : .16));
    camInit = true;
    camShake();
    applyLens(dt, jet ? 77 : 74, FP_NEAR);
    return;
  }
  if (fpCar) {
    const c = fpCar;
    const free = !input.mouse.right && performance.now() * .001 - _lastLookT > 1.6;
    const view = driverView(c, dt, -drag.x * sens, free);
    if (fpView) camYaw = view.yaw;
    const a = eyeAnchor(c, game.car === c ? 0 : (player.seat ?? 1));
    armSeat = a;
    armSeat.driver = game.car === c;
    const action = player.driverAction;
    const focus = action?.car === c ? action.focus : 0;
    const key = firstPerson.ignition, now = performance.now();
    key.update(firstPerson.root, fpView ? c : null, a, action, ignitionKey.preview(c,now), now,
      drag.x || drag.y || input.mouse.right || Math.abs(fpPitch)>.22 || Math.abs(view.yaw-c.heading)>.35 ||
      Math.abs(c.speed)>1 || document.body.dataset.panelOpen);
    const look = key.glance;
    if (look) view.x += key.side*.086*look;
    // Lean into the cabin to leave room between the eye, grip and side glass.
    if (action?.passenger && focus) view.x -= .145 * focus * action.side;
    positionDriverEye(camera, c, a, view);
    c.mesh?.userData.cabin?.userData.panel.update(dt,
      game.car === c || c.proxy ? carAudioState().drivetrain : null,
      minimap, placeFinder?.street, tod(), sky?.nightK, radio.car === c ? radio : null,
      phone?.dock === c ? phone.display : null);
    camInit = true;
    camShake();
    const yaw = look ? THREE.MathUtils.lerp(camYaw,c.heading+key.yaw,look) :
      glance ? c.heading + insertion.yaw : camYaw;
    const normalPitch = fpPitch + view.pitch + focus*.10 + (c._gp ?? 0) * Math.cos(yaw - c.heading);
    const pitch = look ? THREE.MathUtils.lerp(normalPitch,key.pitch,look) : glance ? insertion.pitch : normalPitch;
    const cp = Math.cos(pitch);
    camera.lookAt(camera.position.x - Math.sin(yaw) * cp * 12,
                  camera.position.y + Math.sin(pitch) * 12,
                  camera.position.z - Math.cos(yaw) * cp * 12);
    applyLens(dt, FP_FOV - 12*look + Math.min(1, Math.abs(c.speed) / CAR.vmax) * 3, FP_NEAR);
    return;
  }

  let tx, ty, tz, wantYaw, dist, height, fov, pitchK = 1;
  if (waterPlay?.active) {
    const b = waterPlay.ride, escape = waterPlay.escape;
    wantYaw = player.heading;
    const k = b ? Math.min(1, Math.abs(b.speed) / b.type.speed) : 0;
    const afloat = waterPlay.swim ? waterPlay.swim.blend * (1-(waterPlay.swim.climb?.k ?? 0)) : 1;
    dist = b ? camDist + b.type.len*.49 + 1.2*k : escape ? 8 : footDist*(1-.14*afloat);
    height = b ? 2.45 : escape ? 2.2 : FOOT_HEIGHT + (1.14-FOOT_HEIGHT)*afloat;
    pitchK = 1-.25*afloat;
    tx = player.pos.x; tz = player.pos.z;
    ty = waterPlay.level + (b ? 1.03 : escape ? .76 : .24);
    if (waterPlay.swim) ty = Math.max(ty, player.y+1.5);
    if (escape) ty = Math.max(ty, player.y+.88);
    fov = BASE_FOV + k*9;
  } else if (game.car) {
    const c = game.car;
    // Keep the road ahead in view while the tail swings across the camera.
    const slide = c._drift?.beta;
    wantYaw = c.heading + (slide == null ? Math.max(-.25, Math.min(.25, (c.yaw || 0) * .14)) : .84 * slide);
    const speedK0 = Math.min(1, (slide == null ? Math.abs(c.speed) : c.vGround) / CAR.vmax);
    _camSpeedK += (speedK0 - _camSpeedK) * (1 - Math.exp(-3 * dt));
    const rig = (c.armourDrive ? armourRig : chaseRig)(c, camDist, _camSpeedK, camera.aspect);
    dist = rig.distance; height = rig.lift; pitchK = rig.pitchScale;
    tx = c.x; ty = (c.mesh?.position.y ?? 0) + rig.aim; tz = c.z;
    fov = rig.fov;
  } else if (game.jet) {
    // A Gripen crosses a 120 m chunk in a sixth of a second, so the camera
    // hangs much further back than the helicopter's and widens hard with
    // speed — otherwise the airframe fills the frame and you cannot see what
    // you are about to fly into.
    const j = game.jet;
    wantYaw = j.heading;
    const speedK = Math.min(1, j.speed / 340);
    dist = camDist + 14 + speedK * 26;
    height = 3.2 + speedK * 2.4;
    pitchK = 0.5;
    tx = j.x; ty = j.y + 2.2; tz = j.z;
    fov = BASE_FOV + speedK * 22;     // the world starts to STREAK past
  } else if (riddenHeli()) {
    // flight: hang back but stay close to the machine's own level — a chase
    // cam perched high enough to look down at the fuselage crops the whole sky
    // out of frame, and from a helicopter the sky IS half the view
    const h = riddenHeli();
    wantYaw = h.heading;
    const speedK = Math.min(1, Math.hypot(h.vx ?? 0, h.vz ?? 0) / 62);
    // Keep room for the tail in chase view. Around the sides and nose the
    // wheel can come up to the glass to see the crew at eye level.
    const zoom = Math.max(0, (CAM_DIST_0 - camDist) / (CAM_DIST_0 - CAM_DIST_MIN));
    const close = zoom * THREE.MathUtils.smoothstep(-Math.cos(camYaw - wantYaw), -.65, 0);
    dist = camDist + 6 + speedK * 6 - close * (7.7 + speedK * 6);
    height = THREE.MathUtils.lerp(1.4 + speedK * 0.8, .14, close);
    pitchK = 0.45;                    // flatten the orbit: horizon ~⅔ up frame
    tx = h.x; ty = h.y + 1.4 - .16 * close; tz = h.z;
    fov = BASE_FOV + speedK * 10;
  } else {
    wantYaw = player.ragdoll?.exitHeading ?? player.heading;
    dist = player.ragdoll?.fatal ? 4.25 : footDist + (player.bike ? 0.55 : 0) + (player.ragdoll ? 3 : 0);
    height = FOOT_HEIGHT;
    // player.y, NOT mesh.position.y: once boarding parents the mesh to a
    // vehicle its position is SEAT-LOCAL, and a passenger riding over a bridge
    // deck would drag the camera down to the riverbed. player.y is world space
    // in every state — walking, on a staircase, falling, or sitting.
    tx = player.pos.x; ty = player.y + (player.ragdoll?.fatal ? .96 : 1.5); tz = player.pos.z;
    if (player.ragdoll?.exitHeading != null && !player.ragdoll.fatal) {
      const body = player.ragdoll;
      ty -= .83 * (1 - (body.rise ?? 0)) * Math.min(1, body.t * 4 + Number(body.landed));
      dist -= 3 * (body.rise ?? 0);
    }
    fov = BASE_FOV;
    if (player.bike) {
      const k = Math.min(1, player.speed / 13);
      tx -= Math.sin(wantYaw) * k; tz -= Math.cos(wantYaw) * k;
      ty -= 0.23; height += 0.18;
      fov += k * 5;
      if (bikes.motorized) {
        const fast = Math.min(1, player.speed / 28);
        dist += .34 + fast * .82;
        height += .23 + fast * .28;
        fov += fast * 4;
        ty += Math.sin(player.bike.slope) * k;
        const action = player.driverAction;
        if (bikes.passenger && action?.car === player.bike && action.focus) {
          // Keep the rear rider in the lower third while aiming past the driver.
          const shift = action.side * action.focus * .65;
          tx += Math.cos(camYaw) * shift;
          tz -= Math.sin(camYaw) * shift;
          height *= 1 - .85 * action.focus;
        }
      }
    }
  }
  // auto-follow: yaw eases toward the travel heading only while moving and
  // the mouse hasn't steered for a moment — with mouse look on, the player's
  // hand owns the camera and auto-follow must not wrestle it back
  const moving = game.car ? Math.abs(game.car.speed) > 1.5
    : riddenHeli() ? true : player.speed > 0.5;
  const lookIdle = performance.now() * 0.001 - _lastLookT > 1.6;
  if (moving && !passage && !player.cover && !game.car?.gunAim && !waterPlay?.swim && !input.mouse.right && lookIdle) {
    let d = wantYaw - camYaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const follow = bikes?.motorized ? 8.5 : 4.4;
    camYaw += d * (game.car || player.bike || waterPlay?.ride ? 1 - Math.exp(-follow * dt) : Math.min(1, dt * 1.6));
  }

  // ONE knob, one orbit, all the way through zero — and the aim never leaves
  // the target, because the target staying in the middle of the frame is the
  // point. Below the horizontal the camera does NOT dive under the car (it
  // would be under the tarmac within a metre); it comes IN instead. That is
  // the same geometry from the other side: with the lens near the ground and
  // the car's middle a metre above it, shortening the boom is what steepens
  // the look upward, and by the time it is close the horizon sits under the
  // car and everything over the roof is sky.
  // Frame the hand and door from the kerb without changing the saved orbit.
  // Keep the normal geometry and ceiling checks for a car in a garage.
  let boomYaw = camYaw, elevation = player.ragdoll?.fatal ? .52 : camPitch;
  if (passage) {
    // Frame the step from the pavement, keeping the threshold and both
    // feet in shot as the player turns. The bus can face any direction.
    const h=transit.at.heading;
    const yaw=h+Math.PI/2+(passage.z>1 ? .36 : -.36);
    camYaw=boomYaw=yaw;
    const side=passage.edge-passage.x;
    const along=passage.z-passage.along;
    const k=.48*(1-THREE.MathUtils.smoothstep(Math.abs(along),.5,2.1));
    tx+=(Math.cos(h)*side+Math.sin(h)*along)*k;
    tz+=(Math.cos(h)*along-Math.sin(h)*side)*k;
    ty=transit.at.y+1.24;
    dist=3.45+Math.min(1.3,Math.abs(side)*.66);
    height=.18;
    elevation=.14;
    fov=51;
  } else if (transit?.vehicle.ai?.fixed) {
    dist=Math.max(dist,7.6);
  }
  if (work) {
    const w = work.blend * work.blend * (3 - 2*work.blend);
    const angle = work.yaw - camYaw;
    boomYaw += Math.atan2(Math.sin(angle),Math.cos(angle))*w;
    elevation += (.22-elevation)*w;
    tx += (work.x-tx)*w; ty += (work.y-ty)*w; tz += (work.z-tz)*w;
    dist += (2.05-dist)*w; height += (.15-height)*w; fov += (52-fov)*w;
  }
  const upK = Math.max(0, -elevation) / CAM_PITCH_UP;
  const pitch = elevation * pitchK;
  const hk = 1 - upK;                                   // the height bias lets go
  if (upK > 0) dist = Math.max(3.0, dist * (1 - 0.7 * upK));
  // Indoors the orbit has to shrink or a 14 m boom simply lives in the flat
  // next door. 3.4 m is about as far back as a Czech living room allows.
  // FLYING IS NEVER INDOORS. modelAt() is a 2-D lookup, so overflying a
  // building at 300 m "found" its interior and collapsed a 40 m boom to 3.4 m,
  // then released it on the far side — the camera lunging in and out over
  // every block, which reads as the picture juddering rather than as a camera
  // bug. The helicopter was already excluded; the jet was not, and the jet is
  // the one that crosses a block every fifth of a second.
  const flying = !!(riddenHeli() || game.jet);
  const enclosed = !flying && !game.car && (journey?.aboard || !!trains?.riding || flightNow()?.aboard ||
    world.clubs?.inside(tx,tz,player.y) || world.brezuvky?.inside(tx,tz,player.y) || world.stationPassages?.inside(tx, tz, player.y));
  // (a car is only ever under a store's roof in a showroom, and is looked at from inside it too)
  const inShop = !flying && !!world.stores?.covered(tx, tz);
  const inTerminal = !flying && !game.car && !!world.airport?.covered(tx, tz);
  const parking = !flying && world.interiors?.palac?.garageCamera(tx,tz,game.car?.y ?? player.y);
  const indoors = parking || enclosed || inShop || inTerminal || (!flying && !game.car && (!!world.interiors?.modelAt(tx, tz) || !!world.stationPassages?.covered(tx, tz)));
  const indoorBlend = parking || (indoors ? 1 : 0);
  if (venue?.dancing) dist = venue.danceView(player, camYaw);
  else if (indoors) {
    const limit = parking && game.car ? 6.4 : enclosed ? .85 : 3.4;
    dist = THREE.MathUtils.lerp(dist, Math.min(dist, limit), indoorBlend);
  }
  const flat = Math.cos(pitch) * dist;
  let px = tx + Math.sin(boomYaw) * flat;
  let pz = tz + Math.cos(boomYaw) * flat;
  let py = ty + height * (1 - .75*indoorBlend) * hk + Math.sin(pitch) * dist;
  // The wall behind a compartment seat can be just 35 cm from the cushion.
  // Keep the near plane beyond it without changing where the player looks.
  if (trains?.seated && trains.riding?.family) {
    px = tx + (px-tx)*.58;
    py = ty + (py-ty)*.58;
    pz = tz + (pz-tz)*.58;
  }
  if (parking) py = world.interiors.palac.cameraY(px,pz,py,game.car?.y ?? player.y,parking);
  if (home?.inside) py = underEntrance(home.house, px, py, pz);
  // under a station canopy the lens stays under it too (js/station-passages.js lid)
  if (indoors && !enclosed) {
    const lid = world.stationPassages?.lid(tx, tz) ?? (inShop ? world.stores.lid(tx, tz) : inTerminal ? world.airport.lid(tx, tz) : null);
    if (lid != null && py > lid - 0.35) py = lid - 0.35;
  }
  // …and then it still has to not be inside a wall. March the boom back in
  // from full length until the camera sits in air: the same trick every
  // third-person game uses, done against the interior's own boxes rather than
  // a raycast, because the boxes are already in a spatial hash.
  // MIN_T is a floor, not an option: collapsing the boom onto the target
  // makes lookAt() aim the camera at its own position, which renders as one
  // flat grey wall. 0.2 of a 3.4 m boom is 0.7 m, close enough to clear a
  // 1.5 m stairwell and still be a camera.
  //
  // The march target is computed every frame, but the boom FACTOR is eased:
  // in fast (a wall is a wall — clipping through it is worse than a jolt),
  // out slowly (nothing justifies leaping 4 m backwards in one frame). The
  // old code also re-tested with a SMALLER pad (0.24) than the entry test
  // (0.28), so grazing contact flickered between full boom and an 18 % cut —
  // the direct source of the reported zoom-pop. The march pad is now the
  // larger one, so a spot that trips the entry test also holds the pull.
  let wantT = 1;
  // (in a chain store the walls are the store's own: js/stores/world.js outside)
  const camHit = (x, y, z, pad) => antiStrike?.solid(x,y,z) || world.interiors?.occupied(x, y, z, pad) || (inShop && world.stores.outside(tx, tz, x, z))
    || world.brezuvky?.occupied(x,y,z,pad) || (inTerminal && world.airport.outside(tx, tz, x, z));
  if (parking || home?.inside || (indoors && world.interiors?.palac?.covered(tx,tz))) {
    const delta = new THREE.Vector3(px-tx,py-ty,pz-tz);
    const length = delta.length();
    const wall = world.interiors.traceImpact({x:tx,y:ty,z:tz}, delta.normalize(), length+.16);
    if (wall) wantT = Math.max(.065, (wall.distance-.16)/length);
    if (wantT < _camPullT) { _camPullT = wantT; camInit = false; }
    if (length * wantT < .86) fpHideSelf(true);
  } else if (!flying && camHit(px, py, pz, 0.28)) {
    const bx = px - tx, by = py - ty, bz = pz - tz;
    const MIN_T = 0.2;
    let t = 0.82;
    for (; t > MIN_T; t -= 0.05)
      if (!camHit(tx + bx * t, ty + by * t, tz + bz * t, 0.32)) break;
    wantT = Math.max(MIN_T, t);
  }
  _camPullT += (wantT - _camPullT) * Math.min(1, dt * (wantT < _camPullT ? 10 : 1.6));
  if (_camPullT < 0.999) {
    px = tx + (px - tx) * _camPullT;
    py = ty + (py - ty) * _camPullT;
    pz = tz + (pz - tz) * _camPullT;
  }
  // The lens may already be high enough to reach an overhead road.
  // Choose the floor from the subject's side of the crossing.
  const floorHint = flying ? py : game.car?.y ?? player.y;
  const groundY = waterPlay?.active && waterPlay.waters.at(px,pz)
    ? waterPlay.level+.42 : world.heightAt(px, pz, floorHint) + (camPitch < 0 ? 0.35 : 0.5);
  const want = new THREE.Vector3(px, indoors ? py : Math.max(py, groundY), pz);
  if (!camInit) { camSmooth.copy(want); camInit = true; }
  // The boom is RIGID to the target's own translation: carry the smoothed
  // camera by exactly how far the target moved this frame, and let the lerp
  // below handle only yaw, pitch and boom-length changes. Without this the
  // lerp trailed the car by speed/9 (~4 m flat out), and every build hitch
  // paid that lag back in one step — the "zoomne k autu a zase odzoomne"
  // pump. A jump over ~40 m is a teleport: snap, don't fly across the map.
  else {
    const mdx = tx - _camPrevT.x, mdy = ty - _camPrevT.y, mdz = tz - _camPrevT.z;
    if (mdx * mdx + mdy * mdy + mdz * mdz > 40 * 40) camSmooth.copy(want);
    else camSmooth.x += mdx, camSmooth.y += mdy, camSmooth.z += mdz;
  }
  _camPrevT.set(tx, ty, tz);
  // dt is CAPPED for the smoothing: a 150 ms hitch frame used to saturate the
  // lerp and snap the camera the whole trailing distance in one step — the
  // other half of the zoom-pop. The camera pays a hitch back over the next
  // few frames instead of all at once.
  camSmooth.lerp(want, Math.min(1, Math.min(dt, 0.045) * (bikes?.motorized ? 13 : 9)));
  if (parking===1) camSmooth.y = world.interiors.palac.cameraY(camSmooth.x,camSmooth.z,camSmooth.y,game.car?.y ?? player.y);
  if (home?.inside) camSmooth.y = underEntrance(home.house, camSmooth.x, camSmooth.y, camSmooth.z);
  if (!flying && !indoors) camSmooth.y = underBridgeY(world, tx, ty, tz, camSmooth);
  if (!flying && !indoors && world.brezuvky?.clipCamera(tx,ty,tz,camSmooth)) fpHideSelf(true);
  if (walkingFrame && clipShopWindow(tx,ty,tz,camSmooth)) fpHideSelf(true);
  camera.position.copy(camSmooth);
  const closeToDoor = walkingFrame && venue?.clipEntrance(tx,ty,tz,camera.position);
  if (closeToDoor) fpHideSelf(true);
  if (walkingFrame) underHospitalCanopy(camera.position, player);
  if (walkingFrame) underStationCanopy(camera.position, player);
  if (waterPlay?.active) waterPlay.waters.camera(camera.position,tx,ty,tz,waterPlay.level,!!waterPlay.ride);
  if (!closeToDoor && miruLight.value && player.grounded && moving && !game.car && !riddenHeli() && !game.jet && !input.mouse.right) {
    const k = .016 * miruLight.value * Math.min(1, player.speed / 3);
    const sway = k * Math.sin(player.walkT);
    camera.position.x += Math.cos(camYaw)*sway;
    camera.position.z -= Math.sin(camYaw)*sway;
    camera.position.y += k*.82*Math.sin(2*player.walkT);
  }
  camShake();
  // ALWAYS the target, in every pose: the car is the middle of the picture
  // whether the boom is overhead or down by the kerb. Looking up is the boom
  // going low, not the aim leaving the car.
  camera.lookAt(tx, ty, tz);
  if (work) {
    // Keep the handle in the part of the street left uncovered by the dial.
    const w = work.blend * work.blend * (3 - 2*work.blend);
    if (innerWidth >= 740) {
      const panelWidth = innerHeight <= 510 ? 490 : 558;
      const angle = Math.atan(panelWidth / innerHeight * Math.tan(fov*Math.PI/360));
      camera.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, -angle*w);
    } else camera.rotateX(-.27*w);
  }
  if (player.driverAction && player.driverAction.car===(game.car ?? passengerRide(player)))
    player.driverAction.sight(camera,camYaw,camPitch);
  if (hospitalExit) {
    hospitalExit.frame(camera);
    // Restore the outdoor first-person choice only after reaching the boom.
    const blend = hospitalExit.firstPerson;
    if (blend && footView.outside) {
      const eye = camera.position.clone(), rotation = camera.quaternion.clone();
      home.frame(camera, player, dt, camYaw, camPitch);
      camera.position.lerp(eye, 1 - blend);
      camera.quaternion.slerp(rotation, 1 - blend);
      armFoot = blend > .84;
      fpHideSelf(armFoot);
      applyLens(dt, THREE.MathUtils.lerp(fov, 75, blend), .075);
      return;
    }
  }
  const reading = handheld.lift && !_selfHidden && handheld.shoulder(camera, player, world.interiors);
  applyLens(dt, reading ? THREE.MathUtils.lerp(fov, 47, reading) : fov, home?.inside || reading ? .075 : CAM_NEAR);
}

// ---------- what the player can actually see ----------
// traffic.js and pedestrians.js both refuse to create or destroy an actor the
// player could catch doing it, and both ask the same question through the same
// setViewer() contract (pedestrians.js adopted traffic.js's signature verbatim,
// down to the 0.42 rad margin). One snapshot therefore feeds both.
//
// Both modules accept `{ camera, fogFar }` and will pull the numbers out
// themselves. We hand over the numbers instead, for two reasons. The cheap one:
// getWorldDirection() runs once a frame rather than twice. The real one: the
// two modules then judge the cone from BIT-IDENTICAL inputs, so a car and the
// pedestrian stepping in front of it can never disagree about where the screen
// ends — and the fov is eased every frame (applyLens), so a half-degree
// difference between two reads is not hypothetical.
//
// TIMING — this reads the camera as updateCamera() left it at the END of the
// previous frame. updateCamera() must run after the vehicles have moved, which
// puts it well below traffic.update(); hoisting it would change what the
// clouds, the reticle and the sky see, for a lag of one frame on a yaw. That
// lag is exactly what VIEW_MARGIN is for: 0.42 rad of slack absorbs a 24°
// slew, and a mouse whip fast enough to beat it is a frame in which nobody was
// reading the picture anyway.
const _viewDir = new THREE.Vector3();
// Mutated in place, never reallocated — this runs 60×/s and both callees copy
// what they need out of it synchronously, inside setViewer().
const _viewer = { x: 0, z: 0, dirX: 0, dirZ: 1, fovRad: 1.05, aspect: 16 / 9, fogFar: 900 };
function viewerState() {
  // Until updateCamera() has placed it once, the camera sits at the origin
  // looking down −Z while the player stands kilometres away in Pardubice.
  // Handing that over would protect a cone over empty fields AND declare
  // everything around the player unobserved — on precisely the frame where the
  // whole fleet is minted. "No camera" is the honest answer until there is one;
  // both modules have a documented, safe meaning for null (traffic falls back
  // to v8, pedestrians to a 110 m sphere watched in every direction).
  if (!camInit) return null;
  camera.getWorldDirection(_viewDir);
  _viewer.x = camera.position.x;
  _viewer.z = camera.position.z;
  _viewer.dirX = _viewDir.x;
  _viewer.dirZ = _viewDir.z;
  // Read from the camera, not from camYaw/camPitch: first person sets
  // camera.position/lookAt directly and never touches the boom, and the aim in
  // FP is camYaw + fpPitch rather than camYaw alone. The camera's own world
  // matrix is the one thing true in every mode — chase, driver's seat,
  // helicopter, jet.
  //
  // three.js keeps fov in DEGREES, and applyLens eases it every frame (55°
  // walking, 54–62° in chase, 68–71° from the driver's seat), so it cannot be
  // cached at boot.
  _viewer.fovRad = camera.fov * Math.PI / 180;
  _viewer.aspect = camera.aspect;
  // The fog wall, which is where a fade-in stops being catchable — and it is
  // not a constant. updateHorizon() stretches it with the streamed radius
  // (~634 m on the ground, past 3 km from a helicopter) and sky.js pulls it in
  // at night. Both modules clamp it into their own range, so pass it raw.
  // (round 8: the STREAMED EDGE's wall, sky.edgeFar, not scene.fog.far: an
  // open view moves the wall out over the far land, and the crowd and the
  // cars stream to the window as they always did)
  _viewer.fogFar = sky?.edgeFar ?? scene.fog?.far ?? 900;
  // A camera looking dead vertical has no horizontal bearing and the cone is
  // meaningless. Unreachable today (camPitch tops out at 1.15 rad, fpPitch at
  // 0.75), but say it here rather than letting both modules discover it.
  if (!(Math.abs(_viewer.dirX) + Math.abs(_viewer.dirZ) > 1e-6)) return null;
  return _viewer;
}

// How far ahead of the player the streamer should be looking. Only the fast
// machines get a lead worth having: on foot or in a car the loader is never the
// bottleneck, and a lead there would only blur which chunks count as "near".
const LEAD_S = 2.5;          // seconds of travel to look ahead
const LEAD_MAX = 1600;       // …capped, or Mach 2 would stream a different town
const LEAD_KEEP = 3 * 120;   // metres of built world kept behind the lead point
const _lead = { x: 0, z: 0 };
function leadFocus(focus) {
  _lead.x = focus.x; _lead.z = focus.z;
  const f = game.jet ?? riddenHeli();
  if (!f) return _lead;
  const v = game.jet ? game.jet.speed : Math.hypot(f.vx ?? 0, f.vz ?? 0);
  if (v < 30) return _lead;                    // hovering or taxiing: look here
  // heading convention: dir(h) = (−sin h, −cos h)
  const dx = -Math.sin(f.heading), dz = -Math.cos(f.heading);
  // NEVER LOOK FURTHER THAN YOU BUILD. The lead moves the whole streaming
  // window forward, so a lead past the built edge trades a hole in front for a
  // hole UNDERNEATH — the aircraft's own cell falls out of the near rings and
  // collision starts answering against ground nobody meshed. The old bound was
  // `viewChunks · 120 · 0.6`, which is a guess about the built world dressed as
  // a measurement: it read 720 m whether the world ahead was finished or empty,
  // and it shrank exactly when the full-detail ring contracted at speed — the
  // moment the lead matters most.
  //
  // So ask. `builtReach` walks the flight line and stops at the first cell with
  // no geometry, which answers for THIS machine over THIS ground after THIS
  // long in a straight line, and needs no constant to be right.
  const want = Math.min(v * LEAD_S, LEAD_MAX);
  const reach = world?.builtReach?.(focus.x, focus.z, dx, dz, want + LEAD_KEEP) ?? 0;
  const d = Math.max(0, Math.min(want, reach - LEAD_KEEP));
  _lead.x = focus.x + dx * d;
  _lead.z = focus.z + dz * d;
  return _lead;
}

// How hard to smear the frame. Speed alone is not the input: 130 km/h in a car
// is a rush and 130 km/h in a Gripen is taxiing, so each machine gets its own
// band — where the smear starts, where it maxes out, and how far it goes.
//
// [onset m/s, full m/s, peak uv]. The car band is the one that matters most in
// practice because it is where most of the game is played: it opens at 54 km/h
// and is fully out by 150, which puts real blur on an ordinary fast drive. The
// first cut squared the ramp and opened at 79 km/h, which made 100 km/h worth
// 0.003 uv — arithmetically present, visually nothing.
// Softened for the car after road-testing: 0.05 at 120 km/h read like 400. The
// car is the machine you spend the most time in and the one whose real-world
// speeds everyone has a calibrated feel for, so it gets the gentlest curve of
// the three.
const MB_CAR = [18, 46, 0.026];
const MB_HELI = [25, 60, 0.04];
const MB_JET = [110, 600, 0.085];
// x/y weight of the smear. A car's world streams past sideways; a jet at Mach 2
// is moving so fast that the whole frame goes, so it gets closer to round.
const MB_ANISO_GROUND = [1, 0.45];
const MB_ANISO_JET = [1, 0.8];
function motionBlurAmount() {
  let v = 0, band = null;
  if (game.jet) { v = game.jet.speed; band = MB_JET; }
  else if (game.car) { v = Math.abs(game.car.speed); band = MB_CAR; }
  else if (game.heli) { v = Math.hypot(game.heli.vx ?? 0, game.heli.vz ?? 0); band = MB_HELI; }
  else return 0;
  const [on, full, peak] = band;
  const t = Math.min(1, Math.max(0, (v - on) / (full - on)));
  // pow 1.5, not 2: still nothing at a crawl, but the middle of the band —
  // which is where you actually drive — gets a third of the effect rather
  // than a tenth of it
  return Math.pow(t, 1.5) * peak;
}

// ---------- ghost cars: things to look at, and nothing else ----------
// traffic.js keeps drawing a car whose shared slot has already rolled over, so
// that it can drive off the screen instead of blinking out of it (see the v9
// header there). Such a GHOST is by construction a car NO PEER HAS: on his
// machine that slot string already names the next generation's car, standing
// somewhere else. traffic.cars holds both kinds, so anything that reads that
// Set has to decide which it meant.
//
// The rule: a ghost may be seen and heard. It may not touch shared state.
//   · running a pedestrian over writes the ped's SHARED slot (`held`, the
//     ragdoll, the corpse, the decal) — a ghost doing it kills a walker on one
//     screen and leaves him strolling on the other, for up to a whole TRIP_T;
//   · crashing writes the player's own car, whose pose every peer is watching
//     — bouncing off thin air is the desync everybody actually sees;
//   (boarding one used to be on this list: its door was dead in co-op, which
//   is how "nemůžu otevřít jezdící teslu" came about, 21 Nov 2026: the car you
//   stand in front of until it stops IS a ghost eleven seconds later. It is
//   taken like any other now, and traffic.stealRef() names it to the peers by
//   slot and generation, so nobody deletes the next generation's car for it.)
// Left deliberately ghost-inclusive, because they only move pixels: the
// minimap, the traffic hum, and the rocket pod (a rocket must not fly through
// a car body you can see — and the detonation is computed once here and then
// shipped through world.applyHit, so the peer never recomputes it and cannot
// disagree about the hole).
//
// slotKey() is the canonical question rather than car.ai.ghost: it is the
// public method whose documented contract is exactly "null = the peer has no
// such car", and it also covers a car whose schedule has been torn off.
// A ghost is a car the shared schedule has finished with but that is still on
// screen, so it keeps driving locally with no shared identity. Excluding it
// from the door and from the crash list is right ONLY when there is a peer:
// the whole reason is that on his machine there is nothing there, so boarding
// it or bouncing off it would desync two cities.
//
// In single player there is no other machine, and the exclusion turns into the
// bug the user reported — a car appears in front of you that you cannot get
// into and that your bumper passes straight through. So: no session, no ghosts.
//
// SINCE 21 NOV 2026 A SESSION HAS NONE EITHER. With a peer near, traffic keeps
// a ghost by one test for everybody and drives it on the shared schedule
// (js/traffic.js "the room"), so the car that is on this screen is on his:
// measured in the game, two players back to back on one corner, 3 % of the
// cars around them were on one screen only (it had been more than half). And
// those same rules keep a ghost wherever ANYBODY could see it, not only in
// this camera's cone, so about half the cars round a pair of players are
// ghosts: a bumper that passed through every second car would be a far worse
// lie than the odd car a peer does not draw. With no peer near there is
// nobody to disagree with. So every car on the screen is a wall and can run
// somebody over, in a session as out of one.
function isGhostCar(c) { return false; }

// The AI fleet minus the ghosts — every car both clients agree exists.
// Rebuilt per call: traffic.cars churns every frame and callers hold the
// result only for the length of one update.
function sharedCars() {
  const out = [];
  if (traffic) for (const c of traffic.cars) if (!isGhostCar(c)) out.push(c);
  return out;
}

// ---- how high is the aircraft, really ----------------------------------
// ABOVE GROUND, not above the sea. `flier.y` became an absolute altitude the
// day the terrain landed, and every reader of it kept treating it as height —
// so a helicopter PARKED in Pardubice reported 221 m and one on the Kudlov
// ridge above Zlín 385. The streamer read that as "we are flying" and opened
// every ring to its cap before the rotor had turned: 3 249 chunks built while
// standing still, and the frame rate that goes with them. The lens flare
// believed it too, and burned at altitude strength on the ground.
function aglOf(flier) {
  if (!flier) return 0;
  const g = world?.terrain?.heightAt(flier.x, flier.z) ?? 0;
  return Math.max(0, flier.y - g);
}

// How much lens flare. On the ground the sun is fighting haze, buildings and
// trees, so it is a hint; in the air there is nothing between the lens and it,
// which is exactly when a flare sells the altitude. It also needs the sun to
// actually be UP — postfx already refuses when it is behind the camera.
function flareAmount() {
  const flier = game.jet ?? riddenHeli();
  const alt = aglOf(flier);
  const air = Math.min(1, alt / 900);           // full effect by ~900 m
  return 0.16 + 0.75 * air;
}

// ---------- enter / exit cars ----------
function nearestEnterableCar() {
  let best = null, bd = 3.4;
  const px = player.pos.x, pz = player.pos.z, py = player.y;
  if (meeting?.ready && !driverless.active.has(meeting.car) && !(meeting.car.damage>=1) && Math.hypot(meeting.car.x - px, meeting.car.z - pz) < bd)
    return meeting.car;
  for (const c of parked) {
    // (a car on the deck overhead, or in the street under this bridge, has
    // no door within reach: js/levelsep.js)
    if (c.storyWaiting || c.damage>=1 || c.driverExit || !sameLevel(py, c.y) || driverless.active.has(c) || c._parkKick || c.remoteCoast) continue;
    const d = c.armourKind ? armourRange(c,px,py,pz) : Math.hypot(c.x - px, c.z - pz);
    if (d < bd) { bd = d; best = c; }
  }
  if (police) for (const c of police.cars) {
    if (!c.pursuit) continue;
    const d = armourRange(c,px,py,pz);
    if (d < bd) { bd = d; best = c; }
  }
  if (traffic) for (const c of traffic.cars) {
    // (a ghost's door opens like any other: for a long time it did not in
    // co-op, and a ghost is exactly the car you stood in front of until it
    // stopped. What the peers are told about it is traffic.stealRef's business.)
    if (c.damage>=1 || !sameLevel(py, c.y)) continue;
    const d = Math.hypot(c.x - px, c.z - pz);
    // moving traffic must slow right down before you can yank the door
    if (d < bd && Math.abs(c.speed) < 3 && !c.driver?.gasTime) { bd = d; best = c; }
  }
  if (ambulance) for (const c of ambulance.cars) {
    if (c.playerAid || c.damage>=1 || !sameLevel(py,c.y) || Math.abs(c.speed)>=3) continue;
    const d = Math.hypot(c.x-px,c.z-pz);
    if (d<bd) { bd = d; best = c; }
  }
  // …and the car another PLAYER is driving, by the same rule. What comes back
  // is the proxy's boardable face (`proxy: true`, js/netvehicles.js proxyOf):
  // its passenger seats only, and the E handler never offers its wheel.
  if (net && ghosts) for (const c of ghosts.proxies()) {
    if (c.damage>=1 || !sameLevel(py, c.y)) continue;
    const d = Math.hypot(c.x - px, c.z - pz);
    if (d < bd && Math.abs(c.speed) < 3) { bd = d; best = c; }
  }
  return best;
}

// M opens the region map. It does not pause anything — the city keeps
// streaming and the traffic keeps driving underneath it.
function toggleMap() {
  if (game.mode !== 'play' || !worldMap || dealer?.open || antiStrike?.open || welcome?.filming ||
      raceArrival || cityReveal || raceSession?.finished) return;
  if (document.body.dataset.panelOpen && !worldMap.open && !phone?.isOpen) return;
  if (worldMap.open) return worldMap.toggle(false);
  // Release held controls before the phone starts moving. A moving car can coast.
  input.keys.clear();
  input.touch.active = input.touch.jump = false;
  input.cancelCombat();
  input.takeDrag();
  input.takeWheel();
  ignitionKey.cancel();
  siren.cancel();
  phone?.openMap(() => {
    if (game.mode !== 'play' || document.hidden || document.body.dataset.panelOpen ||
        dealer?.open || antiStrike?.open || welcome?.filming || raceArrival || cityReveal ||
        raceSession?.finished || storyOver || arrest || vitals.down()) return;
    worldMap.toggle(true);
  });
}
input.onKey('KeyM', toggleMap);

// E is a STATE MACHINE now, not a teleport (player.js owns it): boarding
// walks the figure to the door, slides it into the seat over ~0.55 s, and
// only the onSeated callback flips game.car/game.heli — so the chase camera
// stays in walk mode until the body is actually in the chair. Exiting hands
// control back immediately and plays a ~0.35 s step-out.
//
// SEAT REGISTRY — the multiplayer seam. Every enterable vehicle lazily grows
// `veh.seats = [occupant0, occupant1, …]` (created by player.boardVehicle or
// by whoever claims first): slot 0 is the driver/pilot, slot 1 the front
// passenger (a heli explicitly seats these two). Claiming a seat = writing
// any truthy occupant into its slot; the net layer seats REMOTE players by
// claiming a slot and placing their avatar at window.__atc.seatAnchor(veh, i)
// — the world-space anchor exported below. Locally, E takes the lowest free
// seat: the driver's if it's open, the passenger's if a remote player is
// already driving.
const freeSeat = (veh) => !veh.seats?.[0] ? 0 : !veh.seats?.[1] ? 1 : -1;

// ---------- F22: one helicopter, one pilot ----------------------------------
// `helis` holds ONE object per machine and it is a purely local simulation, so
// before this there was no lock at all: two players could each press E on the
// Pardubice machine and each fly "it", ending up flying two different aircraft
// that both claim to be the same one. `seats` is no help — it is a local array
// nobody else writes.
//
// The pilot repeats the pad index in every flight snapshot. Keep the claim
// event for older clients. The right seat never acquires this claim.
//
// The INDEX is the identity. buildAirfields() walks a static AIRFIELDS table,
// so helis[2] is the same machine on every client in the room, forever — which
// is exactly the property vehId()'s colour hash never had.
const CLAIM_REANNOUNCE_S = 5;

// who (if anyone) holds machine `i` — a peer uid, or null
function heliHolder(i) {
  for (const [uid, hi] of _heliClaims) if (hi === i) return uid;
  return null;
}
function nearCabin() {
  const h = nearbyHeli(player, helis, net && ghosts);
  if (!h) return null;
  // A parked or wrecked helicopter must not swallow E beside a closer car.
  const car = nearestEnterableCar(), {x,z} = player.pos;
  return car && Math.hypot(car.x-x,car.z-z) < Math.hypot(h.x-x,h.z-z) ? null : h;
}

// Announce (on=1) or release (on=0) our own claim. Idempotent and free in
// single player: queueEvent's outbox is capped and drained by nobody.
function claimHeli(h, on) {
  pilotFlight(h, h.spawnLife ? -1 : helis.indexOf(h), on);
  // Only permanent airport machines have matching array indices on peers.
  if (h.spawnLife) {
    if (on) roomCars?.start(h);
    else roomCars?.park(h);
    return;
  }
  const i = on ? helis.indexOf(h) : _myHeliClaim;
  if (i < 0) return;
  _myHeliClaim = on ? i : -1;
  _heliClaimT = on ? CLAIM_REANNOUNCE_S : 0;
  if (net) queueEvent('heli_claim', { i, on: on ? 1 : 0 });
}

// A peer's claim landed (or was dropped). The local machine is HIDDEN while
// somebody else flies it, because they are simultaneously flying a ghost copy
// of it built by netvehicles — leaving both on screen would show the same
// helicopter twice, once flying and once parked on its pad.
function setHeliClaim(uid, i, on) {
  if (!Number.isInteger(i) || i < 0 || i >= helis.length || helis[i].spawnLife) return;
  if (on) _heliClaims.set(uid, i);
  else if (_heliClaims.get(uid) === i) {
    _heliClaims.delete(uid);
    // Put the machine back where the pilot left it rather than teleporting it
    // home: their ghost is about to disappear from that spot and the real one
    // reappearing 8 km away on its pad reads as the world resetting itself.
    const p = ghosts?.heliOf(uid);
    const h = helis[i];
    // …but NEVER the machine we are flying ourselves. The claim is advisory —
    // the comment above admits two players can double-book one helicopter
    // inside a round trip — and in that race the loser's release would snatch
    // the aircraft out from under the winner mid-air: position, heading and
    // airborne all overwritten with a peer's landing spot. A double-booked
    // machine has to be double-booked visually; it must not fall out of the sky.
    if (h && h !== game.heli && p && !h.rocketWreck?.grounded
        && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      h.x = p.x; h.z = p.z; h.heading = Number.isFinite(p.heading) ? p.heading : h.heading;
      if (p.damage >= 1 && !(h.damage >= 1)) h.damage = 1;
      h.airborne = h.damage >= 1 && p.airborne;
      h.y = h.airborne ? p.y : world.supportY(p.x, p.z, p.y + .55);
      h.vx = h.airborne ? p.vx : 0; h.vy = h.airborne ? p.vy : 0; h.vz = h.airborne ? p.vz : 0;
      h.rotorSpeed = p.rotorSpeed;
      h.mesh.position.set(h.x, h.y, h.z);
      h.mesh.rotation.y = h.heading;
    }
  }
  applyHeliVisibility();
}

function applyHeliVisibility() {
  for (let i = 0; i < helis.length; i++) {
    const claimed = heliHolder(i) !== null && helis[i] !== game.heli;
    if (helis[i].mesh.visible !== !claimed) helis[i].mesh.visible = !claimed;
  }
}

function leaveHeli(message) {
  if (game.heli) {
    claimHeli(game.heli, false);
    game.heli = null;
    $id('speedo').classList.add('hidden');
  }
  fpView = false;
  hintT = 0;
  if (!message) sfx('door_open', .7);
  player.beginExit(message ? null : { onOut: () => sfx('door_close', .8) });
  if (message) ui_hint(message);
}

// After damage and impact have been accounted for, while the seat still
// identifies the crew. Never send another blast or promote a passenger.
function finishHeliRide() {
  const b = player.boarding;
  if (b?.veh.rotorSpeed !== undefined && (b.veh.damage >= 1 || b.veh.gone ||
      b.veh.airborne || !b.veh.mesh.visible)) player.cancelBoarding();
  const h = riddenHeli();
  if (!h) return;
  if (h.damage >= 1 && !h.airborne) return leaveHeli('Vrtulník je zničený');
  if (game.heli) return updateGrant(h, net);
  if (h.gone) return leaveHeli(net?.remotes.has(h.uid) ? 'Pilot vystoupil' : 'Pilot se odpojil');
  if (!seatMatches(h, localUid(), h.flightId, h.rideTicket) && !h.airborne)
    return leaveHeli('Rezervace sedadla skončila');
  player.pos.x = h.x; player.pos.z = h.z; player.y = h.y; player.heading = h.heading;
}

// ---------- the parked fleet is shared too, not merely identical -----------
// F21 made the forecourt cars a pure function of the map, so both players see
// a blue kombi in the same bay. That is where it stopped, and it is only half
// of what "vidíme stejná auta" means: the moment one of them DROVE the kombi
// away, the other's copy stayed parked exactly where it was and a second,
// pixel-identical kombi (the ghost netvehicles builds from the wire) drove off
// past it. Both were enterable — `seats` is a local array — so two people
// could sit in "the same" car and watch it go two different ways, which is the
// duplicate netvehicles.js exists to prevent and the one place it could not
// see. It cannot: a ghost only dedupes against vehicles this client OWNS
// (ghosts.localVehicles), and a car nobody here is driving is not one of them.
//
// So the fleet gets the helicopter's mechanism, key included: the INDEX into
// parkedFleet, which is the same object on every client because the spawn is
// deterministic. Advisory, re-announced, self-healing when the claimant goes
// quiet — the trade-offs are the same and the note above heli_claim covers
// them. The one difference is the release: a helicopter is put back where the
// pilot left it because that is a courtesy, whereas for a car it is the whole
// point. Your friend parks by the river; the car is by the river for you too.
function parkHolder(i) {
  for (const [uid, pi] of _parkClaims) if (pi === i) return uid;
  return null;
}
function parkClaimedByPeer(car) {
  if (!car || car.owned || car.securityCopy || _parkClaims.size === 0) return null;
  const i = car.parkIdx;
  return Number.isInteger(i) ? parkHolder(i) : null;
}

// Announce (on=1) or drop (on=0) our own claim. A car we never claimed (a
// stolen taxi — traffic has its own `steal` lane) is silently nothing.
function claimParked(car, on) {
  if (!on) {
    siren.stop();
    ignitionKey.cancel();
    releaseWheel(car);
    roomCars?.park(car);
  } else roomCars?.start(car);
  const i = on ? (!car?.owned && !car?.securityCopy && Number.isInteger(car?.parkIdx) ? car.parkIdx : -1) : _myParkClaim;
  if (i < 0) return;
  _myParkClaim = on ? i : -1;
  _parkClaimT = on ? CLAIM_REANNOUNCE_S : 0;
  if (net) queueEvent('park_claim', { i, on: on ? 1 : 0 });
}

function setParkClaim(uid, i, on) {
  // (bounded by the key blocks, not by parkedFleet.length: a peer's claim on a
  // car of the city this client has not parked yet is kept, and placeFleets
  // hides that car the moment it is parked)
  if (!Number.isInteger(i) || i < 0 || i >= START_PLACES.length * FLEET_STRIDE) return;
  const car = parkedFleet[i];
  if (on) _parkClaims.set(uid, i);
  else if (_parkClaims.get(uid) === i) {
    _parkClaims.delete(uid);
    // Where the driver actually left it. Same guard as the helicopter's: if we
    // are somehow sitting in this car ourselves (a double-book inside one round
    // trip), nobody teleports it out from under us.
    const p = ghosts?.pose(uid);
    if (car && !car.owned && !car.securityCopy && car !== game.car && car !== player?.inCar
        && p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      car.x = p.x; car.z = p.z;
      if (Number.isFinite(p.heading)) car.heading = p.heading;
      parkMotion(car);
      car.y = Number.isFinite(p.y) ? p.y : world?.surfaceY(car.x, car.z, car.y).y ?? car.y ?? 0;
      car.mesh.position.set(car.x, car.y, car.z);
      car.mesh.rotation.y = car.heading;
    }
  }
  applyParkVisibility();
}

// Hidden AND out of `parked`, which is the list that decides three separate
// things: what E can open (nearestEnterableCar), what you can crash into
// (_crashList) and what the minimap draws. A merely invisible car would still
// be a wall in the middle of the road.
function applyParkVisibility() {
  for (let i = 0; i < parkedFleet.length; i++) {
    const car = parkedFleet[i];
    if (!car || car.owned || car.securityCopy || car.sinking || !vehicles.cars.has(car)) continue;
    // "ours" is three states, not one: driving it, riding in it, and WALKING UP
    // to it — boardVehicle has already written us into veh.seats by then, so
    // hiding it out from under the animation would leave us sliding into a car
    // nobody can see. A double-book that far in is the race the claim admits to.
    const mine = car === game.car || car === player?.inCar || car === player?.boarding?.veh;
    const holder = parkHolder(i);
    const claimed = holder !== null && !mine;
    // Reserve it immediately but keep drawing it until the replacement
    // exists. The claim and the first driver packet can arrive frames apart.
    car.mesh.visible = !claimed || ghosts?.hostOf(holder)?.seat !== 0;
    const at = parked.indexOf(car);
    if (claimed) { if (at >= 0) parked.splice(at, 1); }
    else if (at < 0 && !mine) parked.push(car);
  }
}

// N on a moving train: skip to the next station (js/express.js). One game
// hour is one real minute, so the ride to Prague is 50 real minutes without it.
input.onKey('KeyT', () => {
  if (game.mode !== 'play' || document.body.dataset.panelOpen || storyOver) return;
  // a flight under way outside the campaign: T skips its taxi or its ten hours (js/flight.js)
  if (!journey && !meeting && !heist && flightNow()?.busy) { flightNow().skip(); return; }
  if (checkChapterPolice()) return;
  if (journey) journey.skip(); else (meeting ?? heist)?.skip();
});
// The story keeps its own phone. L remains a direct shortcut to tickets.
function showPhone(screen) {
  if (game.mode !== 'play' || antiStrike?.open || !phone || !screen || phoneInterrupted() || spaceflight?.active) return;
  if (phone.isOpen && phone.screen===screen) { phone.close(); return; }
  if (journey || meeting || heist) { ui_hint('Mobil teď nech v kapse'); return; }
  if (worldMap?.open || (document.body.dataset.panelOpen && !anyPanelOpen())) return;
  input.cancelCombat();
  phone.show(screen);
}
function showCloset() {
  if (game.mode==='play' && !fistsBusy() && !phone?.isOpen && !dealer?.open && !fistsTaken() && !visiting() && !spaceflight?.active)
    openCloset(player,world,input,(msg,type)=>ui.toast(msg,type));
}
function enterClothingStore() {
  return handsFree() && !phone?.isOpen && !dealer?.open && !visiting() && !spaceflight?.active &&
    enterBoutique(player,world,input,renderer,(msg,type)=>ui.toast(msg,type),warmShop,scene,camera);
}
window.addEventListener('atc:clothing-door',enterClothingStore);
input.onKey('KeyY',showCloset);
window.addEventListener('atc:closet',showCloset);
input.onKey('KeyL', () => showPhone(ticketScreen));
function openMobile() {
  if (worldMap?.open) worldMap.toggle(false);
  if (phone?.dock) return phone.close();
  if (welcome?.answer()) return;
  showPhone(phoneHome);
}
input.onKey('KeyP', openMobile);
input.onKey('KeyN', () => {
  if (game.mode !== 'play' || !trains?.riding || trains.riding.halted) return;
  express?.skip(screenFade);
});

function byWelcomeCar() {
  // At the handover both the bicycle and the Octavia are within reach.
  // A step towards the rack restores the usual choice of bicycles.
  return welcome && freeCar?.car && Math.hypot(player.pos.x-SPAWN.x, player.pos.z-SPAWN.z) < .75 &&
    nearestEnterableCar() === freeCar.car;
}

function canTakeBike() {
  return bikes && handsFree() && !journey && !meeting && !heist && !flightNow()?.busy && !byWelcomeCar();
}

function panelAction(action) {
  if (player?.cover || player?.bike || waterPlay?.active) return false;
  if (phone?.isOpen || dealer?.open || traders?.exchange || shopping() || visiting() ||
      pickupVisit || fistsBusy() || fistsTaken()) return false;
  if (game.mode !== 'play' || !player || game.car || player.inCar || player.ragdoll || game.jet || game.heli
    || trains?.riding || arrest || player.boarding || player.exiting || document.body.dataset.panelOpen) return false;
  const house = world?.interiors?.visit.house;
  if (action==='use' && house?.near(player)?.d?.entry && !world.interiors.visit.inside &&
      nearestEnterableCar()) return false;
  if (action==='front') {
    if (!house?.near(player)?.d?.entry) return false;
    action='use';
  }
  const windows=world?.interiors?.visit.casements;
  const target=windows?.near(player,camYaw,MOBILE);
  if (target && !house?.near(player)) {
    windows.use(target,action==='knock');
    return true;
  }
  const door = armFoot && action === 'use' && house?.near(player)?.d;
  const wasOpen = door && house.read(door).open;
  const used = house?.use(player, action);
  if (used && door && !door.core && house.read(door).open !== wasOpen)
    firstPerson.indoor.reachFor(door);
  return used;
}
input.onKey('KeyK', () => panelAction('knock'));
for (const [code, step] of [['ArrowUp', 1], ['ArrowDown', -1]]) input.onKey(code, () => {
  if (world?.interiors?.visit.house?.near(player)?.inside && panelAction(step)) input.keys.delete(code);
});

function atSelene() {
  return regionId() === 'be-liege' && !game.car && !player.inCar && !game.jet && !game.heli
    && !player.bike && !player.ragdoll && !trains?.riding && !vitals.down() && !arrest
    && !journey && !meeting && !heist && !document.body.dataset.panelOpen && byDoor(player.pos, player.y);
}

function huntOffer() {
  if (!hunting || graphics.active!=='webgpu' || !walkingNow() || fistsBusy() || !player.grounded || phone?.isOpen ||
      dealer?.open || traders?.exchange || raceSession || pickupVisit || player.bike) return null;
  const shop=hunting.held && atButcher(world.interiors,player);
  if (shop && !hunting.blocked) return {
    label:'Vstoupit do řeznictví · Výkup zvěře',
    run() {
      const hint=$id('action-hint');
      pickupVisit=visitButcher(()=>enterUnit(shop,input,player,hint,MOBILE),hunting,hint,MOBILE);
      return true;
    },
  };
  return hunting.offer();
}
function huntAlternate() {
  if (huntOffer()?.alt?.run()) hintT=0;
}
function streetDoorTarget() {
  if (!handsFree() || player.bike || phone?.isOpen || dealer?.open || traders?.exchange ||
      shopping() || visiting() || pickupVisit || raceSession || spaceflight?.active || heist?.job?.indoors) return;
  const visit=world?.interiors?.visit;
  if (visit?.house?.near(player)?.d?.entry) return visit.house;
  return visit?.nearFront(player);
}
input.onKey('KeyF',()=>{
  if (player?.cover) return;
  if (huntOffer()?.alt) return huntAlternate();
  const target=streetDoorTarget();
  if (!target) return;
  const sim=world.interiors;
  if (target===sim.visit.house) panelAction('front');
  else {
    const wasOpen=target.open;
    if (sim.visit.useFront(player,sim) && target.open!==wasOpen && armFoot)
      firstPerson.indoor.reachFor(target.handle);
  }
  hintT=0;
});
input.onKey('KeyE', () => {
  if (theftActivity?.busy) return;
  if (pickupVisit) {
    const sale=hunting?.held && hunting.offer();
    if (sale) { sale.run(); return; }
    pickupVisit.dispose(); pickupVisit=null; return;
  }
  if (game.mode !== 'play' || worldMap?.open) return;
  if (raceArrival || hospitalExit) return;
  if (raceSession) { raceSession.menu(); return; }
  if (welcome && (welcome.filming || document.body.dataset.panelOpen || anyPanelOpen())) return;
  if (phone?.isOpen || dealer?.open || antiStrike?.open) return;
  if (trial?.active()) { trial.finish(); return; }
  if (player?.transitRide) { player.transitRide.use(); return; }
  if (player.cover && handsFree()) leaveCover(player,input);
  if (handsFree() && antiStrike?.use()) return;
  if (player.ragdoll) return;      // flying through the air is not a door
  if (arrest) return;              // in handcuffs
  if (waterPlay?.active) { if (!fistsTaken() && !fistsBusy()) waterPlay.use(); return; }
  if (player.bike) {
    if (!fistsBusy() && !fistsTaken()) bikes.use();
    return;
  }
  if ((journey || meeting || heist) && document.body.dataset.panelOpen) return;
  if (welcome?.use()) return;
  // The story answers first: its opening is a film and E is the phone.
  if (checkChapterPolice()) return;
  if (journey?.use()) return;
  if (meeting?.use(player)) return;
  if (heist?.use()) return;
  if (hunting?.blocked) return;
  const hunt=huntOffer();
  if (hunt) { hunt.run(); hintT=0; return; }
  if (hunting?.held) return;
  const pickup=handsFree() && graphics.active==='webgpu' &&
    (atButcher(world.interiors,player) || atTenant(world.interiors,player));
  if (pickup) {
    pickupVisit=enterUnit(pickup,input,player,$id('action-hint'),MOBILE);
    return;
  }
  if (enterClothingStore()) return;
  if (handsFree() && dealer?.use()) return;
  if (handsFree() && traders?.talk()) return;
  if (spaceflight && handsFree() && spaceflight.board()) return;
  if (atSelene()) {
    player.speed = 0;
    return enterHouse({input,renderer,settings:getSettings,hint:ui_hint,net});
  }
  // a counter, the gate, seat 14A, getting up (js/flight.js)
  if (!game.car && !player.inCar && flightNow()?.use()) return;
  if (!game.car && !player.inCar && !game.heli && !game.jet && world.clubs?.use(player)) return;
  if (!game.car && !player.inCar && !game.heli && !game.jet && world.brezuvky?.use(player)) return;
  // The upstairs shop and street vehicles share the cellar's map coordinates.
  if (!game.car && !player.inCar && world.clubs?.inside(player.pos.x,player.pos.z,player.y)) return;
  // a shelf, a till, a kiosk, a seat: whatever the store the player is in offers
  if (world.stores?.use({ car: game.car, onFoot: !game.car && !player.inCar })) return;
  if (!game.car && world.interiors?.epee?.use(player)) return;
  if (panelAction('use')) return;
  if (handsFree() && world.interiors?.palac?.salon.use(player, barberHost)) return;
  if (!game.car && !player.inCar && !game.heli && !game.jet && world.interiors?.palac?.use(player)) return;
  if (canTakeBike() && bikes.use()) return;
  if (handsFree() && waterPlay?.use()) return;
  let jetNear = null, cabin = null;
  if (trains?.riding) {
    // Aboard, E is the seat (js/trainride.js): down onto the nearest one, or
    // up from it. Nobody is put on the platform by a key any more: the way
    // out is the door, at a station, on foot (Frank, 21 Nov 2026).
    if (!trains.use()) {
      const t = trains.riding;
      ui_hint(!t.halted ? 'Vystoupit lze jen ve stanici'
        : t.closed < 0.2 ? 'Vystup dveřmi na nástupiště' : 'Dveře jsou zavřené');
    }
  } else if (player.boarding) {
    player.cancelBoarding();             // second E aborts the walk-up
  } else if (player.exiting) {
    // mid step-out: let the animation land, it's a third of a second
  } else if (game.car) {
    leaveCar(true);
  } else if (game.jet) {
    // …and nobody climbs out of a Gripen in the air either. Wheels down and
    // slow enough to stop: taxi speed, not a 200 km/h rollout.
    if (game.jet.airborne) { ui_hint('Nejdřív přistaň'); return; }
    if (game.jet.speed > 12) { ui_hint('Nejdřív zastav'); return; }
    game.jet.throttle = 0;
    if (game.jet.spawnLife) roomCars?.park(game.jet);
    game.jet = null;
    $id('speedo').classList.add('hidden');
    fpView = false;
    sfx('door_open', 0.7);
    player.beginExit({ onOut: () => sfx('door_close', 0.8) });
  } else if (riddenHeli()) {
    const h = riddenHeli();
    if (!skidsDown(h) || h.quiet > 2) {
      ui_hint(game.heli ? 'Nejdřív přistaň a zastav' : 'Počkej na přistání a zastavení');
      return;
    }
    leaveHeli();
  } else if (player.inCar) {
    // same rule as the pilot's: nobody steps off a flying helicopter
    if (player.inCar.airborne) { ui_hint('Nejdřív přistaň'); return; }
    // The PASSENGER'S exit. Every branch above tests game.car/game.heli, which
    // only the driver has, so a rider in seat 1 fell through to the last else,
    // where boardVehicle() refuses because inCar is already set — E did
    // nothing at all and the only way out was the console. First person is
    // what made this reachable in practice: it finally gives a passenger a
    // reason to sit there. The passenger mix follows the seat automatically.
    fpView = false;
    hideCarName();
    stepOutOfCar(true);
  } else if ((cabin = nearCabin())) {
    const reason = heliUnavailable(cabin);
    if (reason) { ui_hint(reason); return; }
    boardHeli(player, cabin, localUid(), {
      pilotKey: cabin.proxy ? null : cabin.spawnLife ? cabin.cid : helis.indexOf(cabin),
      onDoor: () => sfx('door_open', 0.8),
      onCancel: () => {
        hintT = 0;
        if (cabin.gone) ui_hint('Pilot odešel');
        else if (cabin.damage >= 1 || !skidsDown(cabin)) ui_hint(heliUnavailable(cabin));
        else if (cabin.rightSeat && cabin.rightSeat.uid !== localUid()) ui_hint('Pravé sedadlo je obsazené');
      },
      onSeated: (s) => {
        sfx('door_close', 0.6);
        hintT = 0;
        if (s === 1) return;
        game.heli = cabin;
        claimHeli(cabin, true);
        $id('speedo').classList.remove('hidden');
      },
    });
  } else if ((jetNear = nearestParked(fighters, player.pos.x, player.pos.z, 7))) {
    // A Gripen is single-seat: there is no co-pilot to ride along.
    if (jetNear.seats?.[0]) { ui_hint('Obsazeno'); return; }
    player.boardVehicle(jetNear, 0, {
      onDoor: () => sfx('door_open', 0.8),
      onSeated: () => {
        sfx('door_close', 0.6);
        game.jet = jetNear;
        if (jetNear.spawnLife) roomCars?.start(jetNear);
        jetThrottle = 0;               // every flight starts at idle
        jetWasAir = false; jetBraking = false;
        $id('speedo').classList.remove('hidden');
        ui_hint(MOBILE ? 'Přidej tah a po rozjezdu přitáhni páčku k sobě' : 'W = tah (Shift forsáž) · ↓ vzlet · ←→ náklon · mezerník brzdy');
      },
    });
  } else {
    if (handsFree() && cityLife?.busDoor?.use()) return;
    const car = nearestEnterableCar();
    if (meeting && car === meeting.car && !meeting.ready) { ui_hint('Nejdřív promluv s Vaškem'); return; }
    if (!car) { career.use(); return; }   // nothing to board: maybe a food counter
    initAudio();
    prepareStarter();
    // somebody in the room is driving it: a passenger seat, never the wheel
    if (car.proxy) { boardPeerCar(car); return; }
    // A claimed car is already out of `parked`, so this is the double-book
    // window only (two people press E inside one round trip). Say who has it,
    // by name, exactly as the helicopter does — "Obsazeno" on a car standing
    // empty in front of you reads as a bug.
    // A peer's claim says who is DRIVING it, not that the car is off limits.
    // Refusing the whole car turned "somebody is already at the wheel" into
    // "you cannot get in", so two players could never ride together — which is
    // most of what a shared city is for. The claim takes the driver's seat; we
    // take the next free one.
    const holder = parkClaimedByPeer(car);
    const seat = holder ? (car.seats?.[1] ? -1 : 1) : freeSeat(car);
    if (seat < 0) {
      ui_hint(holder ? 'Plné, řídí ' + (net?.peerName(holder) || 'jiný hráč')
        : 'Obsazeno');
      return;
    }
    const inTraffic = traffic.cars instanceof Set ? traffic.cars.has(car) : traffic.cars.includes?.(car);
    const seize = !!car.armourKind && !!car.pursuit;
    if (seize && (seat !== 0 || !police?.takeArmour(car))) return;
    // Somebody is driving it (read BEFORE steal(), which takes the driver's
    // hands off the wheel): then the door is opened on a person, and they
    // come out of it first. They stay in the seat, lamps on, for as long as
    // the walk-up takes or is given up; `_driverIn` remembers them.
    if (inTraffic && car.ai && !car.police && !car.rescue) {
      if (!car.driver?.dead) { car._driverIn = true; car._litT = Infinity; }
      unlock(car);
    }
    if (inTraffic) {
      car.ignition = 'running';
      // The slot key has to be read BEFORE steal(), which nulls car.ai and
      // takes the key with it. Sending it lets every other client call
      // claimSlot() and kill its own copy of this car — traffic is a shared
      // SCHEDULE, so without this the peer keeps driving the phantom of the
      // Fabia you just took, in the middle of the road you are now on.
      // A ghost (a car this client kept on screen after the schedule let it
      // go) is taken the same way, under its own event: the generation says
      // WHICH car of that slot, so a peer drops his copy of this one and never
      // the next generation's car that wears the same slot string. An older
      // client does not know 'steal_g' and ignores it.
      const ref = traffic.stealRef(car);
      // who sits at the wheel, for his pocket (js/carjack.js driverPid): steal() drops car.ai
      if (Number.isInteger(car.ai?.seed)) car._driverPid = car.ai.seed;
      if (net && ref) car.cid='t:'+ref.key+'#g'+ref.gen;
      traffic.steal(car);                // stops driving while we walk up
      // Send before the next street sample can retire the missing slot.
      if (net && ref) CityNetWS.sendEvent({ type: ref.ghost ? 'steal_g' : 'steal',
        key: ref.key, gen: ref.gen, keep: 1 });
    }
    const pi = parked.indexOf(car);
    // Keep an empty station car solid to traffic during the walk to a locked door.
    if (pi >= 0 && !car.stationPatrol) parked.splice(pi, 1);
    // At this point the driver has either stopped or relinquished an AI
    // trip. A cancelled walk-up must also leave a stationary car behind.
    if (seat === 0 && !car.rescue) parkMotion(car);
    // A parked car is somebody's and is locked, all but one in a hundred
    // (js/carlocks.js). You only find out at the handle: the walk-up is the
    // same, the hand goes out, and it does not give. A car with a peer at the
    // wheel is open: they are sitting in it.
    const service = !!car.rescue && ambulance?.reserve(car,true);
    if (service) car.ignition = 'running';
    const locked = !service && !inTraffic && !holder && isLocked(car);
    // a parked car that is nobody's to take (not yours, not the story's, not
    // one you have sat in): taking it is theft, a star if police see it
    const theft = car.armourTheft || (!car._driverIn && !inTraffic && !holder && !car.owned && !car.unlocked && !car.story);
    const boarding = player.boardVehicle(car, seat, {
      locked,
      jack: (!!car._driverIn || !!car.mesh.userData.carState?.fallen) && seat === 0,
      onJack: () => jackDriver(car),
      onLocked: () => {
        if (theftActivity?.handle(car)) return;
        carSfx('locked', 0.9);
        car._lockTried = true;
        ui_hint('Zamčeno');
      },
      onDoor: () => {
        carSfx('open', 0.8);
        // a bus or a lorry has no door to haul anybody through: its driver is
        // simply out the moment it is reached
        if (seat === 0 && (car._driverIn || car.driver?.dead) && !player.boarding?.door) jackDriver(car);
        // …and through a door, the driver has to BE there when it opens
        else if (car._driverIn) carjack?.seat(car, localSeatAnchor(car, 0));
      },
      onShut: () => carSfx('slam', 0.75),
      onSeated: (s) => {
        // (the slam is onShut's: the door comes shut a moment after the seat)
        if (!player.doorAnim) sfx('door_close', 0.6);
        if (car.stationPatrol) {
          const index = parked.indexOf(car);
          if (index >= 0) parked.splice(index,1);
        }
        unlock(car);                     // a car you have sat in is yours to open
        // the name card goes up for BOTH seats — a passenger knows perfectly
        // well what he just climbed into — and only from here, never from
        // onDoor: the walk-up is cancellable (a second E, the car driving off,
        // the 6 s timeout), and naming a car nobody got into is a lie
        showCarName(car);
        // …and the boom comes IN. Both seats: a passenger watches the same
        // chase cam a driver does, and 14 m back is a shot of the street with
        // your car somewhere in it. The wheel still owns it from here on.
        camDist = CAM_DIST_MIN;
        if (s !== 0) {
          if (car.spawnLife && !car.spawnLife.used) {
            car.spawnLife.used=true;
            car.spawnLife.away=null;
            roomCars?.park(car);
          }
          return;
        }
        game.car = car;
        if (classicCabin(car.kind)) pendingPhonePlacement = { car, glance:true };
        if (car.armourKind) {
          car.armourTheft=false;
          camInit=false; fpView=false; camYaw=car.heading; camPitch=.23;
          if (car.armourKind==='tank') aimGun(car,camYaw,camPitch);
        }
        car.dryStart = { x:car.x, z:car.z, y:car.y, heading:car.heading };
        if (net && !Number.isInteger(car.parkIdx)) car.pickup = [+car.x.toFixed(2), +car.z.toFixed(2)];
        const serviceTaken = service && ambulance.steal(car);
        crimeLaw?.takeVehicle(car, { theft, inTraffic, serviceTaken });
        if (meeting?.driving(car) || carCameraHint.startInCabin(car)) enterCabin(car);
        // Claimed from onSeated for the same reason the helicopter is: the
        // walk-up is cancellable, and taking a car off everybody else's street
        // because somebody started strolling towards it is worse than the race
        // it would prevent. Only the DRIVER claims — a passenger is riding a
        // car somebody has already spoken for.
        claimParked(car, true);
        $id('speedo').classList.remove('hidden');
        if (takeWheel(car)) carStart(car.armourDrive?.engine ?? car.kind);
        radio.enter(car);
        hintT = 0;
      },
      // walked-up-and-it-vanished: a stolen car must stay enterable
      onCancel: () => {
        if (net && inTraffic) { queueEvent('steal_cancel'); roomCars?.park(car); }
        if (service) ambulance.reserve(car,false);
        else if (car.mesh?.parent && !car.gone && !parkClaimedByPeer(car) && !parked.includes(car)) parked.push(car);
      },
    });
    if (service && !boarding) ambulance.reserve(car,false);
    if (!boarding && (pi >= 0 || car.armourKind) && !parked.includes(car)) parked.push(car);
  }
});

// ---------- riding along in a car another player drives ----------
// The proxy is HIS car, simulated on his machine and only drawn here, so this
// is the short version of the block above: no lock to try, nobody to haul out
// of the seat, no claim on the fleet, no engine to start. Which seat is agreed
// with the room (js/netride.js): the lowest one nobody else has, from 1 up.
function boardPeerCar(car) {
  const seat = rides.seatFor(car);
  if (seat < 0) { ui_hint('Plné, řídí ' + (net?.peerName(car.uid) || 'jiný hráč')); return; }
  player.boardVehicle(car, seat, {
    onDoor: () => carSfx('open', 0.8),
    onShut: () => carSfx('slam', 0.75),
    onSeated: () => {
      if (!player.doorAnim) sfx('door_close', 0.6);
      showCarName(car);
      camDist = CAM_DIST_MIN;
    },
    // Given up on a car that would not stand still (the walk ran out of
    // patience behind a creeping bumper): say what would have helped. Any
    // other ending has its own line, said after this one (leavePeerCar).
    onCancel: () => { if (!car.gone && Math.abs(car.speed) > 0.8) ui_hint('Řidič musí zastavit'); },
  });
}

// …and the ride that ends without E. `why` is js/netride.js's: 'gone' the car
// is no longer there (the driver got out, left the room, or the session
// ended), 'left' it pulled away while we were still walking to it, 'rival'
// somebody else had the better right to the seat (two pressed E at once).
function leavePeerCar(why, uid) {
  const who = net?.peerName(uid) || 'jiný hráč';
  if (player.boarding) player.cancelBoarding();
  else if (player.inCar) {
    fpView = false;
    hideCarName();
    // A vanished proxy still has its last velocity, including in reverse.
    if (why === 'gone' && Math.abs(player.inCar.speed ?? 0)<.6) player.beginExit();
    else stepOutOfCar(true);
  }
  ui_hint(why === 'rival' ? 'Místo zabral ' + who
    : why === 'left' ? 'Auto odjelo'
      : net?.remotes.has(uid) ? 'Řidič vystoupil' : 'Řidič se odpojil');
}

// Release the controls once, whether the driver goes through the door or
// the windscreen. The next simulation tick advances the unattended car.
function releaseDriver(c) {
  if (c.armourKind) { c.gunAim=null; c.armourZoom=false; }
  c.ctl = null;
  game.car = null;
  fpView = false;          // step out and you are looking at yourself again
  parked.includes(c) || parked.push(c);
  driverless.release(c);
  claimParked(c, false);
  $id('speedo').classList.add('hidden');
  hideCarName();
  carStop();               // engine, roll, wind and any skid, in one call
}

function leaveCar(voluntary = false) {
  if (!game.car) return;
  releaseDriver(game.car);
  stepOutOfCar(voluntary);
}

function releaseToWater(c) {
  c.sinking = true;
  vehicles.cars.delete(c);
  const i = parked.indexOf(c);
  if (i >= 0) parked.splice(i,1);
  game.car = null;
  claimParked(c,false);
  fpView = false;
  hideCarName();
  carStop();
  radio.stop();
}

function retireFromWater(c) {
  c.sinking = false;
  // Recover persistent vehicles at their last boarding point. Do not
  // overwrite a purchased car's saved location with the river position.
  if (c.dryStart && (c.owned || c.home || c.story || c===freeCar?.car || Number.isInteger(c.parkIdx))) {
    Object.assign(c,c.dryStart,{speed:0,steer:0,air:0,_vy:0,_lat:0,_pitch:0,_roll:0,_grounded:false});
    c.mesh.position.set(c.x,c.y,c.z);
    c.mesh.rotation.set(0,c.heading,0);
    if (!vehicles.cars.has(c)) vehicles.cars.add(c);
    if (!parked.includes(c)) parked.push(c);
    if (Number.isInteger(c.parkIdx)) applyParkVisibility();
    roomCars?.park(c);
  } else {
    if (parkedFleet[c.parkIdx]===c) parkedFleet[c.parkIdx]=null;
    vehicles.remove(c);
  }
}

// ---------- taking a car with somebody in it ----------
// The door is open and both hands are in (js/carentry.js 'jack'): the driver
// leaves the seat for the road (js/carjack.js) and the law asks who saw it.
// Frank's rule: a person within a hundred metres, or a building with a light
// on, and it is two stars at once. Fleeing after both warnings risks gunfire.
function jackDriver(car) {
  car._driverIn = false;
  car._litT = 2;
  if (car.driver?.dead) {
    carjack?.removeFallen(car);
    return;
  }
  setDriver(car, null);                  // nobody at the wheel, lamps or no lamps
  const a = localSeatAnchor(car, 0);
  const thrown = carjack?.throwOut(car, -1, a);
  chatter?.carjack(thrown, car);
  setTimeout(() => sfxOr('body_fall', null, 0.8), 420);
  try { peds?.panic?.(car.x, car.z, 16); } catch { /* the crowd is not the point */ }
  // The driver rings the police himself (Frank, 25 Nov 2026): two stars when
  // the call goes through, unless he is dead by then and nobody else saw it;
  // at once if a patrol is watching. js/crimelaw.js.
  crimeLaw?.carjack(car, thrown ?? null);
}

// A runner with a policeman on him goes down (js/policecops.js onTackle).
function tackled() {
  if (arrest || player.ragdoll || player.inCar || player.boarding || vitals.down()) return;
  const v = Math.min(5, player.speed) * 0.6;
  if (player.tumble(player._dirX * v, player._dirZ * v, 1.3,
    { onHit: (u) => vitals.damage(Math.min(5, impactDamage(u)), 'zadržení') })) sfxOr('body_fall', null, 0.7);
}

// ---------- ZATČEN ----------
// Hands were laid on a player who had stopped (js/policecops.js onArrest).
// Only the campaign restarts. Free roam keeps the current career intact.
function busted() {
  if (wanted.stars() >= 4 || arrest || hospitalExit || storyOver || game.mode !== 'play' || vitals.down() || riddenHeli() || game.jet) return;
  resetPoliceSpeech(true);
  const { x, z } = game.car ?? player.pos;
  const origin = { x, z };
  if (player.bike) bikes.leave();
  if (trains?.riding) trains.eject();
  if (game.car) { parkMotion(game.car); leaveCar(); }
  else if (player.inCar) { fpView = false; hideCarName(); stepOutOfCar(); }
  if (player.boarding) player.cancelBoarding();
  if (player.ragdoll) player.ragdoll.stay = true;      // face down stays face down
  player.held = 0;
  if (!police?.orders.voiceLeft) policeCue('voice_police_hands', .9);
  const cuffs = setTimeout(() => sfxOr('handcuffs', null, 0.9), 700);
  const veil = document.createElement('div');
  veil.className = 'busted-card';
  veil.innerHTML = '<div><strong>ZATČEN</strong><span></span></div>';
  document.body.append(veil);
  arrest = arrestCard({ veil, cuffs, origin });
}
// Let go of him and take the card away: the campaign's restart, or a death on
// his knees, owns the body from here.
function dropArrest() {
  if (!arrest) return;
  clearTimeout(arrest.cuffs);
  arrest.veil.remove();
  arrest = null;
  player.held = null;
}
function pumpArrest(dt) {
  const o = arrest;
  if (!o) return;
  // (js/arrest-card.js keeps the card's clock, and lets go of a body that is
  // down: SEJMUT overrides ZATČEN, the death handler owns him from there)
  const story = career.activeStory();
  const due = arrestStep(o, dt, { down: vitals.down(), story: !!((story && story !== 'done') || heist), card: !!storyOver });
  if (due.drop) { dropArrest(); return; }
  if (!o.moved) player.held = heldPose(o);
  if (due.show) o.veil.classList.add('on');
  if (due.restart) {
    // the campaign has no save to go back to: it starts again
    resetPoliceSpeech();
    dropArrest();
    if (player.ragdoll) player.endRagdoll();
    failStory('busted');
    return;
  }
  if (due.out) {
    o.veil.classList.add('out');
    o.veil.querySelector('span').textContent = 'Čekáš na propuštění';
  }
  if (due.back) {
    world.incidents?.reset();
    if (player.ragdoll) player.endRagdoll();
    crimeLaw?.clear();
    police?.reset();
    o.transfer = stationTransfer(o.origin,regionId());
  }
  if (!o.back) return;
  const route = o.transfer.step(dt,world,world.stationParking?.stations ?? [],arrestLift(o,true));
  const ready = !!route;
  if (arrestLift(o, ready)) {
    // Death during streaming still takes the existing stars to hospital.
    resetPoliceSpeech();
    wanted.clear('released');
    crimeLaw?.clear();
    player.held = null;
    if (route?.outside) {
      if (waterPlay.active) waterPlay.reset();
      const film = route.door && !raceSession && !antiStrike?.open && !welcome?.filming &&
        !visiting() && !spaceflight?.active && !flightNow()?.aboard;
      standOutside(player,film ? { ...route.door, y:world.walkY(route.door.x,route.door.z) } : route.outside);
      career.transferred();
      camYaw = player.heading = route.heading ?? player.heading;
      camInit = false;
      if (film) {
        hospitalExit = policeReturn(route,player,input,world,footView.outside);
        showReturn(route);
      }
    }
    o.veil.classList.remove('on', 'out');
    setTimeout(() => o.veil.remove(), 900);
    arrest = null;
  }
}

// The sounds of a car door. Each has a recording of its own (scripts/
// gen-move-audio.mjs) and falls back to the two door sounds the game always
// had, so a checkout without the new files is not silent.
const CAR_SFX = { open: ['car_door_open', 'door_open'], slam: ['car_door_slam', 'door_close'],
  locked: ['car_door_locked', 'door_open'] };
function carSfx(what, vol) {
  const s = CAR_SFX[what];
  sfxOr(s[0], s[1], vol);
}
// a jump's landing and a hand coming down on a bonnet (silent until recorded)
function leapSfx(what) {
  if (what === 'land') sfxOr('jump_land', null, 0.5);
  // (these two came out quiet: peaks of a tenth of full scale, so they play flat out)
  else if (what === 'vault') sfxOr('vault', null, 1);
  else if (what === 'rise') sfxOr('getup', null, 1);
}
// Out through the door: it opens now and is heard coming shut behind you. A
// machine without a door of its own (a bus, a lorry) keeps the old pair.
function stepOutOfCar(voluntary = false) {
  carSfx('open', 0.7);
  const own = player.inCar?.owned;
  player.beginExit({ voluntary, onHit: (u, what) => {
    if (what === 'ground') sfxOr('body_fall', null, Math.min(1, u / 10));
    if (u > 8) vitals.damage(impactDamage(u), 'pád');
  }, onShut: () => {
    carSfx('slam', 0.8);
    // your own car locks itself behind you: the clunk of the central locking
    if (own) setTimeout(() => sfxOr('car_lock', null, 0.6), 450);
  } });
  if (player.exiting && !player.exiting.door) player.exiting.onOut = () => sfx('door_close', 0.8);
}

// ---------- C: switch between first and third person ----------
const carCameraHint = createCarCameraHint({
  touch: MOBILE,
  blocked: () => fistsBusy() || fistsTaken() || input.suspended?.() || anyPanelOpen() || phone?.isOpen ||
    dealer?.open || traders?.exchange || shopping() || visiting() || placement?.view || spaceflight?.active ||
    graphicsLost || raceSession?.locked,
});
// The window and the belt are reachable only from the passenger seat.
for (const key of ['KeyO', 'KeyU']) input.onKey(key, () => {
  if (game.mode === 'play' && !document.body.dataset.panelOpen) flightNow()?.look(key);
});
input.onKey('KeyC', () => {
  if (game.mode !== 'play') return;
  if (flightNow()?.toggleView()) return;   // in seat 14A: the cabin or the outside
  const v = fpVehicle();
  if (!v) {
    if (canUseFootView() && !fistsBusy()) {
      footView.toggle();
      camInit = false;
    }
    return;
  }
  if (game.car && !carCameraHint.canSwitch(game, player)) return;
  if (v.armourKind) {
    v.armourZoom=!v.armourZoom;
    carCameraHint.switched(v);
    return;
  }
  if (fpView) fpView = false;
  else enterCabin(v);
  // A quick C while the door is closing also cancels the upcoming glance.
  if (pendingPhonePlacement?.car === v) pendingPhonePlacement.glance = false;
  if (player.driverAction?.phone) player.driverAction.phone.glance = false;
  if (game.car) carCameraHint.switched(v);
});

function enterCabin(car) {
  fpView = true;
  // Face the road even if the player orbited the parked car from the front.
  fpPitch = headYaw = 0;
  camYaw = car.heading;
}

// world-space seat anchor for the net layer (window.__atc is built at the
// bottom of this module, so hang the hook on the microtask after evaluation)
queueMicrotask(() => { if (window.__atc) window.__atc.seatAnchor = worldSeatAnchor; });

// ---------- V: the rocket pod ----------
// Only from the cockpit, and only with the rotor actually turning — a rocket
// fired off a cold pad would just skid down the apron. The launcher inherits
// the machine's own velocity, so a fast pass throws them ahead of you.
function fireCannon() {
  if (!game.car?.gunAim || !driverReady() || game.car.seats?.[0]!==player) return;
  if (cannon?.fire(game.car)) police?.orders.fired();
}
input.onKey('KeyV', () => {
  if (game.car?.gunAim) return fireCannon();
  if (game.mode !== 'play' || !game.heli || !weapons) return;
  const h = game.heli;
  if (h.damage>=1) return ui_hint('Vrtulník je zničený');
  if (!weapons.ready) {
    if (weapons.reload > 0) ui_hint('Přebíjím…');
    return;
  }
  weapons.fire({
    pilot:h, x: h.x, y: h.y + 0.9, z: h.z,
    heading: h.heading, pitch: h.pitch ?? 0,
    vx: h.vx ?? 0, vy: h.vy ?? 0, vz: h.vz ?? 0,
  });
});

// ---------- H: the horn ----------
// The AI has been honking at the player since v7 and the player has never once
// been able to honk back — the one half of the conversation that was missing.
// It matters more now than it did: a horn is the cheapest way to make a street
// notice you exist, and chatter.js hangs a whole category of replies off it.
// Only from a car you are driving (a helicopter has no horn), and it goes
// through traffic's own sink so the reaction path is byte-identical to an AI
// honk — one door, one behaviour, no second copy to drift.
let _hornCd = 0;
function honk(car) {
  if (_hornCd > 0) return;
  _hornCd = .45;
  carHorn(car.kind);
  traffic.onHonk(car.x,car.z);
}
const siren = playerSiren({
  driver() {
    const c = game.car;
    return c?.service === 'ambulance' && player.inCar === c && c.seats?.[0] === player &&
      vehicles.cars.has(c) && c.mesh?.parent && !c.gone && !c.sinking && !c.rocketWreck &&
      !(c.damage >= 1) && !parkClaimedByPeer(c) ? c : null;
  },
  ready: driverReady,
  honk,
});
const hornTime = e => e.timeStamp > 1e12 ? performance.now() : e.timeStamp;
window.addEventListener('keyup', e => {
  if (e.code === 'KeyH') siren.release(window,hornTime(e));
});
window.addEventListener('blur', siren.cancel);
for (const code of ['Space','Escape']) input.onKey(code, () => {
  if (hospitalExit && !fistsBusy() && !anyPanelOpen()) hospitalExit.skip();
});
input.onKey('KeyI', () => {
  if (game.mode !== 'play' || journey || arrest) return;
  world?.stores?.openBag();
});
input.onKey('KeyH', event => {
  if (game.mode==='play' && roomAid && !visiting() && !spaceflight?.active &&
      (vitals.down() || !fistsBusy()) && roomAid.press()) return;
  if (game.mode === 'play' && player?.bike && !bikes.motorized && !fistsBusy() && !fistsTaken()) { bikes.sound.ring(); return; }
  if (game.mode !== 'play' || !game.car) return;
  // The quick actions menu sends a tap without a physical release.
  if (game.car.service === 'ambulance' && event?.currentTarget)
    return siren.press(traffic,event.currentTarget,hornTime(event));
  honk(game.car);
});

// ---------- the fist ----------
// Melee is a PRESS, not a hold: input.js exposes attackHeld (left mouse OR
// the touch button; Space is the jump now, js/leap.js) and takeLeftPressed() for the edge. combat.js
// rate-limits a held button itself, so this can pass both through and let it
// decide — which is what makes tapping and holding feel the same.
//
// It is guarded on being on foot rather than on !game.car alone, because a
// PASSENGER has no game.car and punching from the seat would be a man
// windmilling through the roof.
//
// Two more reasons the fists stay down (review, 25 Nov 2026). The player is
// not his own (fistsTaken): lying SEJMUT, the ZATČEN card, the chapter card,
// or a story film that has the camera and the body. The campaign's journey,
// meeting and heist objects live for the whole chapter, so it is the film
// itself that is asked (their `filming`), never whether a story exists.
// Seat 14A too: seated in the airliner, or shuffling to or from it, the
// player has no car, heli or jet and reads as on foot (flight.js cabinBusy).
// The hands are the UI's (fistsBusy): the big map or any panel owns the mouse.
function fistsTaken() {
  return !!(trial?.loading || player?.transitRide || vitals.down() || hospitalExit || arrest || storyOver || raceArrival || cityReveal || raceSession?.finished || welcome?.filming || journey?.filming || meeting?.filming || heist?.filming
    || flightNow()?.cabinBusy);
}
function fistsBusy() {
  return !!(antiStrike?.open || worldMap?.open || document.body.dataset.panelOpen);
}
function walkingNow() {
  return game.mode === 'play' && walkingFrame && !waterPlay?.active && !game.car && !game.heli && !game.jet && !trains?.riding
    && !player.inCar && !player.boarding && !player.exiting && !player.ragdoll && !player.held
    && !player.vault && !player.doorAnim && !fistsTaken();
}
function handsFree() { return walkingNow() && !fistsBusy() && !hunting?.handsBusy; }
function coverAvailable() {
  return handsFree() && canCover(player) && !phone?.isOpen && !dealer?.open && !traders?.exchange &&
    !theftActivity?.busy && !shopping() && !visiting() && !pickupVisit && !spaceflight?.active &&
    !world.clubs?.dancing && !world.clubs?.ride;
}
function driverReady() {
  return !!game.car && !player.doorAnim && carCameraHint.canSwitch(game,player);
}
function seatReady() {
  return (!game.car?.armourModel && driverReady()) || !!(game.mode==='play' && passengerRide(player) &&
    !fistsBusy() && !fistsTaken() && !phone?.isOpen && !dealer?.open && !raceSession);
}
for (let digit=1; digit<=8; digit++) {
  const select = event => {
    if (!footCombat || (!handsFree() && !seatReady())) return;
    // Digit1 also prints the radio volume key on a Czech keyboard.
    if (game.car && event?.key==='+') return;
    if (seatReady() && digit===8) return footCombat.hud.feedback('Bazuku použij pěšky');
    const slot = footCombat.arms.selectGroup(digit);
    if (slot==null) return footCombat.hud.feedback('P · Kontakty · Zavolej Romanovi');
    footCombat.select(slot, player, input);
  };
  input.onKey('Digit' + digit, select);
  input.onKey('Numpad' + digit, select);
}
input.onKey('KeyR', () => {
  if (trial?.active() && !fistsBusy() && !phone?.isOpen && game.mode==='play') trial.restart();
  else if (handsFree()) footCombat?.reload();
});
// The driver selects a station. A passenger can mute or adjust their own mix.
const radio = new CarRadio(() => audioGraph(true), regionId() === 'mahe');
const mixPassenger = passengerAudio({ start: carStart, stop: carStop, coast: carEngineStop, crank: playStarter, drive: carDrive, radio });
const radioSeat = () => game.car ?? (radio.ride?.station ? radio.ride : null);
const updateRadio = radioHud($id('radio'), radio, () =>
  game.mode === 'play' && !fistsBusy() && !fistsTaken() ? radioSeat() : null, initAudio);
if (!MOBILE) bindHudHelp($id('hud'), $id('hud-help'));
function combatInput(dt) {
  if (game.mode !== 'play' || !combat) return;
  const car = game.car && player.inCar===game.car && player.seat===0 && !game.car.armourModel &&
    !player.boarding && !player.exiting && !player.doorAnim && !player.ragdoll ? game.car : null;
  const passenger = passengerRide(player);
  const current = player.driverAction;
  if (pendingPhonePlacement && pendingPhonePlacement.car !== game.car) pendingPhonePlacement = null;
  if (current?.car !== (car ?? passenger) || (current && current.passenger?.seat !== (passenger ? player.seat : undefined))) {
    if (player.driverAction) {
      player.driverAction.detach();
      footCombat.arms.cancel(input.attackHeld);
      input.cancelCombat();
    }
    player.driverAction = car ? new DriverActions(car,eyeAnchor(car),cabinSpec(car.kind)) :
      !passenger ? null : passenger.pillion ? passengerActions(player,passenger) :
      passenger.rotorSpeed!==undefined ? passengerActions(player,passenger,localSeatAnchor(passenger,player.seat)) :
      passengerActions(player,passenger,eyeAnchor(passenger,player.seat),cabinSpec(passenger.kind));
    if (car && car === pendingPhonePlacement?.car) {
      const driver=player.driverAction;
      driver.phone=new PhonePlacement(driver.eye,driver.spec,()=>playRatchet(audioGraph()));
      driver.phone.glance = pendingPhonePlacement.glance;
      pendingPhonePlacement = null;
    }
  }
  const pressed = input.takeLeftPressed();
  if (pressed && game.car?.gunAim) fireCannon();
  const available = handsFree();
  footCombat.update(dt, player, camera, input, available, pressed, !!player.driverAction && seatReady());
  if (!available || footCombat.armed || player.cover) return;
  if (pressed) combat.strike('light');
  // the first time the fists go up, say what the keys are (Czech: it is UI)
  if (!_fightTold && combat.stance) {
    _fightTold = true;
    ui_hint(MOBILE ? 'Úder pro útok · Podrž Kryt pro obranu' : 'Levé tlačítko udeří nebo kopne do ležícího · Z hák · V blok · Q schovat za překážku');
  }
}
// Q keeps its vehicle and open-street actions. Z always chooses the hook
// when fighting next to something that could also be used as cover.
input.onKey('KeyQ', () => {
  if (game.mode !== 'play' || !combat) return;
  if (seatReady() && !game.car?._hbPrev) return footCombat?.reload();
  if (player.cover) return leaveCover(player,input);
  if (!coverAvailable()) return;
  if (takeCover(player,world,input)) {
    ui_hint('WASD podél krytu · Q opustit kryt' + (footCombat?.armed && !player.cover.low ? ' · Miř u rohu' : ''));
  } else if (!footCombat?.armed) combat.strike('heavy');
  else ui_hint('Přibliž se k autu nebo ke zdi');
});
input.onKey('KeyZ', () => {
  if (combat && !player.cover && !footCombat?.armed && coverAvailable()) combat.strike('heavy');
});

// ---------- the stars ----------
// Driven from here rather than from statusbar.js because the wanted level
// arrived a slice later than that module did, and reaching into it from
// outside would have been worse than the six lines below. DOM writes only on
// CHANGE — this runs inside stepGame, which can go three times a frame.
let _starsShown = -1, _huntedShown = null, _lostShown = false;
function updateStars() {
  const el = $id('wanted');
  if (!el) return;
  const n = wanted.stars();
  if (n !== _starsShown) {
    const was = _starsShown;
    _starsShown = n;
    el.classList.toggle('hidden', n <= 0);
    const kids = el.children;
    if (n===6 && kids.length===5) el.append(kids[0].cloneNode());
    if (n!==6 && kids.length===6) kids[5].remove();
    for (let i = 0; i < kids.length; i++) {
      kids[i].classList.toggle('on', i < n);
      kids[i].classList.toggle('off', i >= n);
    }
    // Only a RISE announces itself. Losing a star is a relief, not an event,
    // and flashing on the way down would read as being caught again.
    if (n > was && was >= 0) {
      el.classList.remove('rise');
      void el.offsetWidth;            // restart the animation, not queue it
      el.classList.add('rise');
    }
  }
  const hunted = wanted.seen();
  if (hunted !== _huntedShown) {
    _huntedShown = hunted;
    el.classList.toggle('hunted', hunted);
  }
  // Nobody has you: the stars blink while the minute's search runs out
  // (Frank, 25 Nov 2026), solid again the moment a unit sees you.
  const lost = wanted.searching();
  if (lost !== _lostShown) {
    _lostShown = lost;
    el.classList.toggle('lost', lost);
  }
}

// ---------- F for lights and ignition, U at a pump ----------
// The index of every fuel poi that has streamed in, and the answer to "am I
// at a pump", live in js/pumps.js: measured from the forecourt as it is DRAWN
// (js/forecourt.js, the frame the mesher uses), not from the raw node, which
// can stand 11 m off a slid-back forecourt (Osice, D11). The fuel shop's food
// counter reads the same index.
function pumpAt(x, z) { return pumpAtForecourt(world?.city, x, z); }

function turnIgnition(car) {
  const edge = toggleIgnition(car, performance.now(), radio);
  if (!edge) return;
  if (edge === 'stop') carEngineStop();
  else {
    initAudio();
    if (radio.car === car && radio.status === 'blocked' && radio.volume && getSettings().volume) radio.connect();
    if (edge === 'start') carStart(car.armourDrive?.engine ?? car.kind);
    else playStarter(car.armourDrive?.engine ?? car.kind);
  }
  hintT = 0;
  return edge;
}

const ignitionKey = bindIgnition(window, () =>
  !theftActivity?.busy && driverReady() && game.car.seats?.[0] === player && !parkClaimedByPeer(game.car) ? game.car : null,
  pumpAt, car => {
    if (!theftActivity?.ignition(car)) turnIgnition(car);
  }, car => toggleHeadlights(car, sky?.nightK ?? 0));

let _fuelling = null;     // { car, pump, brand, type, spent } while the key is held
function pumpStep(dt) {
  const car = game.car;
  const pump = ignitionKey.step(performance.now());
  if (!pump) { _fuelling = null; return; }
  if (!_fuelling || _fuelling.car !== car || _fuelling.pump !== pump) {
    const brand = pumpBrand(pump.n);
    _fuelling = { car, pump, brand, type: fuel.fuelTypeOf(car), spent: 0 };
  }
  const f = _fuelling;
  // A Tesla charges only where the brand has a fast charger (prices.js BRANDS
  // `dc`): a Tank ONO is a tank on legs, not a 150 kW hub. The hint says so.
  if (f.type === 'elektro' && !f.brand.dc) return;
  // Litres per second, not per frame: a fill has to feel like a fill. 0.9 l/s
  // is a real slow pump and puts a dry 45 l Fabia at about fifty seconds —
  // long enough to be a stop, short enough not to be a punishment.
  const want = 0.9 * dt;
  if (relaxed) { fuel.fill(car, want); return; }
  const price = pumpPrice(f.brand, f.type);
  // Never deliver fuel that is not paid for: work out what the wallet can
  // actually cover for THIS tick and clamp the litres to it, so an empty
  // wallet stops the pump rather than running up a debt.
  const afford = price > 0 ? wallet.money() / price : 0;
  const put = fuel.fill(car, Math.min(want, afford));
  if (put <= 0) { return; }
  f.spent += put * price;
  // Bill in whole koruna as they accrue — the wallet is an integer, and paying
  // a fraction every frame would round to zero forever and give away petrol.
  const due = Math.floor(f.spent);
  if (due >= 1 && wallet.pay(due, 'palivo')) f.spent -= due;
}

// brief nudge in the action-hint slot (e.g. "land first")
let _hintHold = 0;
function ui_hint(text) {
  const el = $id('action-hint');
  el.textContent = text;
  el.classList.remove('hidden');
  _hintHold = 1.6;
}

// ---------- the car's name, over the speedo, for three seconds ----------
// Held on a frame countdown rather than a setTimeout, exactly like _hintHold:
// re-entering a car simply rewrites the deadline, so there is one card and one
// timer no matter how fast the player jumps between vehicles — no stacked
// timeouts racing each other to hide an element that is visible again. The
// element is never `display:none`, only faded, so the CSS transition runs on
// every show without a forced reflow to restart it.
let _carNameHold = 0;
function vehicleName(car) {
  if (car.armourDrive) return car.armourDrive.name;
  if (car.service === 'ambulance') return 'Sanitka';
  if (car.service === 'funeral') return 'Pohřební služba';
  return carLabel(car);
}
function showCarName(car) {
  const el = $id('car-name');
  if (!el) return;
  el.querySelector('.cn-name').textContent = vehicleName(car);
  el.querySelector('.cn-sub').textContent = car.armourKind ? (car.armourKind==='tactical' ? 'Policie ČR' : 'Armáda ČR')
    : car.service === 'ambulance' ? 'Zdravotnická záchranná služba' : carSubtitle(car);
  el.classList.add('show');
  _carNameHold = 3;
}
// Stepping out inside the three seconds takes the card with it: it is a label
// for the speedo block, and leaving it naming a car you are walking away from
// (with the speedo already gone from under it) reads as a stuck HUD.
function hideCarName() {
  _carNameHold = 0;
  $id('car-name')?.classList.remove('show');
}

// ---------- parked cars around the spawn ----------
// A handful of cars wait on the forecourt and the nearby parking lots, so the
// first thing you do at the station is what you'd do in any GTA: take a car.
//
// F21 — THE FLEET IS A PROPERTY OF THE PLACE, NOT OF THE SESSION. Every choice
// here used to be Math.random(): the heading, the body style, the paint. So the
// two cars on the forecourt were a blue kombi to one player and a white van to
// the other, standing in the same two spots — and since these are enterable,
// "get in the red one" was a different car on each screen. Everything below is
// now a pure function of the SPOT's coordinates, hashed with identity.strHash
// (an integer FNV-1a + avalanche; no Math.sin, so no engine-dependent ULP).
//
// The second half of the fix is the ORDER. city.paved is filled by the tile
// streamer, so which parking polygons are in it — and in what sequence — is a
// property of how the download happened to interleave, and `n >= 8` would then
// take a different eight on a slow connection than on a fast one. Sorting the
// candidates by position before the cap makes the cut-off a fact about the map.
const PARK_KINDS = regionId() === 'mahe' ? localCars : parkedKinds;
// deterministic 0..1 from a world position plus a salt. 0.1 m quantisation so
// two clients that computed a centroid with a last-bit difference still agree.
function spotRnd(x, z, salt) {
  return strHash(salt + ':' + Math.round(x * 10) + ',' + Math.round(z * 10)) / 4294967296;
}
// ONE FLEET PER START PLACE (config.js START_PLACES), parked the first time
// every tile within 400 m of the place is fully indexed: at boot for the city
// you begin in, on the tile arrival that completes the other city when you
// get there. Its claim keys are the block place index * FLEET_STRIDE + i, so
// parkedFleet[64] is the first Prague car on every client whatever order the
// two cities streamed in (parkedFleet has holes until both are parked).
const _fleetDone = new Set();
// parkSpots is a deterministic footprint search over the static map.
// Reuse its original result, including bays occupied by the free-play car.
const welcomeBays = new WeakMap();
function placeFleets(city) {
  for (let pi = 0; pi < START_PLACES.length; pi++) {
    const place = START_PLACES[pi];
    if (_fleetDone.has(place.id) || !tilesReady(city, place.x, place.z)) continue;
    _fleetDone.add(place.id);
    placeParkedCars(city, place, pi * FLEET_STRIDE);
    // a peer may already have claimed one of these cars (its key arrived
    // before the cars did): hide it now rather than at the next re-announce
    if (_parkClaims.size) applyParkVisibility();
  }
}
function placeParkedCars(city, spawn = SPAWN, base = 0) {
  // WHERE is js/parkspot.js's answer: the two by the spawn and one in each
  // nearby car park, every one on a footprint clear of walls, props, trees and
  // lanes (a 1.2 m disc pushed out of a wall was not a car: the first one stood
  // with its nose in a kiosk). (kx, kz) is the spot as the map gave it.
  const spots = (raceArrival && welcomeBays.get(spawn)) ?? parkSpots(city, spawn).slice(0, FLEET_STRIDE);
  if (career.welcome() || career.freeMeet()) welcomeBays.set(spawn,spots);
  // The closest mapped car park, with the two forecourt reserves as fallback.
  const story = career.activeStory();
  const meetSpot = base === 0 && story && spots.length
    ? spots.slice(2).sort((a,b) => Math.hypot(a.x-spawn.x,a.z-spawn.z) - Math.hypot(b.x-spawn.x,b.z-spawn.z))[0] ?? spots[0]
    : null;
  for (let i = 0; i < spots.length; i++) {
    const { x: px, z: pz, h, kx: x, kz: z } = spots[i];
    const loan = freeCar?.car;
    if (loan && Math.hypot(px - loan.x, pz - loan.z) < 5.5) continue;
    const pos = { x: px, z: pz };
    // hashed off the SPOT, not off the cleared position: a client whose
    // building tile has not streamed in yet would clear it differently and
    // repaint the car.
    const kind = spots[i] === meetSpot ? 'octaviaCombi' : PARK_KINDS[(spotRnd(x, z, 'k') * PARK_KINDS.length) | 0];
    const color = spots[i] === meetSpot ? 0x54695d : pickCarColor(kind, spotRnd(x, z, 'c'));
    const k = base + spots[i].slot;
    // A fleet parked late (the second city) may meet the player's OWN copy of
    // one of its cars: js/garage.js restored it from the save at boot, before
    // this fleet existed, as a plain car carrying the fleet car's price seed.
    // That car IS this one; it takes the key instead of getting a twin.
    const seed = hash32('fleet|' + k + '|' + kind);
    const own = parked.find((c) => c.owned && !Number.isInteger(c.parkIdx) && c._buySeed === seed)
      ?? (game.car?.owned && !Number.isInteger(game.car.parkIdx) && game.car._buySeed === seed ? game.car : null);
    if (own) { own.parkIdx = k; parkedFleet[k] = own; continue; }
    const car = vehicles.add(kind, pos.x, pos.z, h, color);
    // The claim key. Stamped at spawn and never renumbered, because `parked`
    // is spliced all session while parkedFleet is not — see the declaration.
    if (spots[i] === meetSpot) { vasekCar = setHome(car); unlock(car); }   // the story's car is never locked
    car.parkIdx = k;
    parkedFleet[k] = car;
    parked.push(car);
  }
}

// every car the player can hit — traffic + parked, self filtered in driveStep.
// (Ghosts included since 21 Nov 2026, in a session too: see isGhostCar.)
function _crashList() {
  if (!traffic) return parked;
  const out = sharedCars();
  if (raceSession?.rivalCar) out.push(raceSession.rivalCar);
  for (const c of parked) out.push(c);
  // Ambulances and pursuit units are NOT in traffic.cars — both modules take
  // their vehicles off the schedule on purpose so traffic will never touch
  // them again. Leave them out of this list and the player drives straight
  // through a van standing at a crash with its blues on, which is the single
  // most obvious lie either system could tell.
  if (ambulance) for (const c of ambulance.cars) out.push(c);
  if (police) for (const c of police.cars) out.push(c);
  cityLife?.trams?.crashInto(out, player.pos.x, player.pos.z);   // a tram is a wall that moves (js/trams.js)
  return out;
}

// Foot trace shares this list with the police and dealer. Rockets from both
// launchers use the full fleet, including the aircraft actually drawn.
function _blastList(foot = false, preview = false) {
  const out = [...(traffic?.cars??[]), ...parked];
  if (ambulance) for (const c of ambulance.cars) out.push(c);
  if (police) for (const c of police.cars) out.push(c);
  // a tram in reach of a rocket in flight is something it hits (js/trams.js crashInto)
  if (foot) dealer?.hulls(c => out.push(c));
  if (net && (foot || preview || weapons?.live?.length)) out.push(...ghosts.proxies());
  if (!foot) rocketTargets(out,game,helis,fighters,net ? ghosts : null,police?.air,rocketWrecks?.patrol);
  if (foot || preview || weapons?.live?.length) cityLife?.trams?.crashInto(out, player.pos.x, player.pos.z, foot ? 120 : 600);
  return out;
}

// ---------- everybody the AI traffic has to brake for ----------------------
// traffic.actors is the single biggest lever on whether two clients agree
// about the cars between them. The schedule (where a car nominally is at a
// given shared instant) is already identical on both machines to the bit; the
// only thing that makes the RENDERED positions differ is `lag`, and lag is
// bought by braking for obstacles. Feed one client only its own player and the
// two of them brake for different things — the fleets diverge for a reason
// that has nothing to do with either simulation being wrong.
//
// So this is every player in the room: us (in whatever we are driving), and
// every peer, taken from their ghost vehicle when they have one and from their
// avatar when they are on foot. Records are POOLED — this runs every frame and
// twenty fresh little objects a frame is 1200 allocations a second for nothing.
const _actors = [];
const _actorPool = [];
// …and everybody near enough to WATCH the same street (js/roomview.js): while
// there is one, traffic stops deciding by this camera alone what may appear
// and what may drive on, so two players on one corner hold one set of cars
const _watchers = [];
const streetRoom = new StreetRoom();
// (`y`: the height they stand at. The traffic of another level, the street
// under the bridge you are on, does not brake for you: js/levelsep.js.)
function pushActor(x, z, half, y, footId = null, vehicle = null, driver = null) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const a = _actorPool[_actors.length] ??= { x: 0, z: 0, half: 0, y: NaN };
  a.x = x; a.z = z; a.half = half; a.y = Number.isFinite(y) ? y : NaN;
  a.footId = footId;
  a.passId = vehicle ? 'car:' + driver : footId;
  if (vehicle) {
    const model = kindOf(vehicle.kind);
    a.heading = vehicle.heading;
    a.speed = vehicle.speed;
    a.len = vehicle.len ?? model.len;
    a.wid = vehicle.wid ?? model.wid;
  } else a.len = a.wid = 0;
  _actors.push(a);
}
function updateActors() {
  _actors.length = 0;
  // …and the ASYMMETRY that used to sit right here. player.pos mirrors whatever
  // you are riding (player.js does that so the streamer and the exit maths have
  // one truth), so flying a helicopter at 180 m put a 2.3 m obstacle on the
  // street underneath it — `_obst` is two-dimensional and never reads a height.
  // Peers were already filtered out of that (`p.kind !== 'heli'` below), so a
  // client braked for something no other client in the room could see: one
  // player takes off, and the traffic on both screens stops agreeing along the
  // whole flight path. Fliers are not on the road; nobody's are.
  const flying = !!(riddenHeli() || game.jet || player.inCar?.airborne);
  if (game.car) pushActor(game.car.x, game.car.z, 3.9, game.car.y, null, game.car, net?.uid ?? 'me');
  else if (!flying && !player.transitRide) pushActor(player.pos.x, player.pos.z, 2.3, player.y, net?.uid ?? 'me');
  if (!net) return _actors;
  for (const [uid, r] of net.remotes) {
    const p = ghosts?.pose(uid);
    // `riding` means they are a passenger in something we already listed (our
    // car, or another peer's ghost) — a second obstacle on the same metre of
    // tarmac would make the queue behind it twice as timid on this client only.
    // A rider in ANY aircraft is not on the road, and the test has to be the
    // wire descriptor rather than the ghost, because a jet has no ghost at all
    // (netvehicles refuses to approximate a Gripen with a car — see readState).
    // Without this, `!p` sent a fighter pilot's avatar to traffic as a 2.3 m
    // obstacle from 5 km up, which is the very asymmetry the local-flier guard
    // above just removed.
    const vk = r.state?.veh?.k;
    if (vk === 'heli' || vk === 'jet') continue;
    if (p && !p.riding) {
      if (p.kind !== 'heli') pushActor(p.x, p.z, 3.9, p.y, null, p, uid);
    } else if (!p && !vk) pushActor(r.x, r.z, 2.3, r.y, uid);
    else if (!p) pushActor(r.x, r.z, 3.9, r.y);
  }
  return _actors;
}

// Parked cars as traffic obstacles. A car the player abandons mid-lane joins
// `parked`, and NPC traffic used to drive straight through it — `_obst` held
// players only, so anything standing still was a ghost. Every parked hull in
// braking reach goes in; the 400 m gate keeps the list at village size (NPCs
// only exist near the player anyway, so a farther obstacle brakes nobody).
function updateBlockers() {
  _blockers.length = 0;
  _parkedHulls.length = 0;
  const px = player.pos.x, pz = player.pos.z;
  for (const c of parked) {
    const dx = c.x - px, dz = c.z - pz;
    if (dx * dx + dz * dz > 400 * 400) continue;
    _parkedHulls.push(c);
    if (c.driverExit) {
      _parkedHulls.push(c.driverExit);
      _blockers.push(c.driverExit);
    }
    if (inKerbStall(c)) continue;   // at the kerb, out of the lane: traffic steers round (traffic.kerbOf)
    _blockers.push({ x: c.x, z: c.z, half: (c.len ?? 4.4) / 2 + 0.35, y: c.y, hull: c });
  }
  if (ambulance) for (const c of ambulance.cars) _blockers.push(c);
  if (police) for (const b of police.blockers) _blockers.push(b);   // a stopped unit, officers on foot
  return _blockers;
}
const _blockers = [], _parkedHulls = [];
const _hulls = [];

// ---------- horizon: how far the world is built, and where the haze sits ----
// Two rules, and the second is the one that was broken:
//   1. From the air you see kilometres, so the streamed radius grows with
//      altitude (and the per-frame build budget with it, or the edge would
//      chase you).
//   2. The fog wall must always end INSIDE that radius. It sat at 900 m while
//      the city was only built to 720 m, so the world visibly stopped against
//      bare sky — exactly the "blue plane where nothing is loaded" report.
// Three rings in the air. The full-detail one is the player's draw-distance
// setting, widened by altitude; the shell ring adds ground-and-buildings beyond
// it; the far ring is the photo alone. At 121 m over a village the old two-ring
// world put buildings out to 720 m and then a kilometre of bare photograph —
// houses plainly there in the aerial image with nothing standing on them, which
// is the "dost budov není ve světě" report. The shell ring carries no facade
// atlas, no roads (the photo has better ones), no lamps and no trees.
//
// How wide each of them may actually be now lives in streamplan.js, because the
// answer depends on SPEED as well as height and has a hard cost ceiling behind
// it — the arithmetic is long enough to deserve its own file and its own test.
const GROUND_CHUNKS = 6;
let _ringCarV = 0;            // a car's speed as the rings see it (updateHorizon)
let _fogR = -1;               // the ground radius the wall is set from, eased
let _fogOpen = 0;             // sky.fogOpen, eased (updateHorizon)
const _fogEye = [0, 0];       // …and where the eye was last frame (a teleport snaps it)
function easeFogR(r, want, dt) {
  if (r < 0 || Math.abs(want - r) > 600) return want;     // first frame, a teleport
  const n = r + (want - r) * (1 - Math.exp(-dt / 1.2));
  return Math.abs(want - n) < 0.5 ? want : n;
}
function updateHorizon(dt, deferUploads) {
  if (!world || !sky) return;
  const gs = getSettings();
  const base = gs.viewChunks ?? GROUND_CHUNKS;
  // altitude drives the horizon whichever machine is up there
  const flier = riddenHeli() ?? game.jet ?? airFlier();
  const alt = aglOf(flier);
  // Altitude is one reason to see further; SPEED is the other, and the jet has
  // it at any height. A Gripen on the deck at Mach 1 crosses the whole 720 m
  // ground-setting radius in two seconds. The old rule folded speed into the
  // SAME saturating term as altitude — `min(1, speed / 260)` — so above
  // 936 km/h nothing grew at all and every ring stayed pinned at its air cap:
  // that is precisely the cliff in the report. Speed is its own argument now,
  // and it pulls the rings in two directions at once (wider coverage, less
  // detail) which one shared term could never express.
  const speed = game.jet ? game.jet.speed
    : flier?.rotorSpeed !== undefined ? Math.hypot(flier.vx, flier.vz) : airFlier()?.speed ?? 0;
  // (a car on the ground has its own rule, js/streamplan.js planCarRings; its
  // speed is eased down so a ring is not dropped and built again at every lift)
  // An open view (js/openness.js) widens the same band and moves the fog out
  // over the far land (js/farterrain.js); in a street it is 0 and nothing moves.
  const carV = game.car && !flier ? Math.abs(game.car.speed ?? 0) : 0;
  _ringCarV = Math.max(carV, _ringCarV - 4 * dt);
  const eye = raceSession?.spectatorFocus ?? game.car ?? player.pos;
  // (in Prague one ring at most: the far bank is 300 to 500 m off, and Prague
  // cells are the heaviest the game builds, js/streamplan.js planCarRings)
  const praha = inSkyline(eye.x, eye.z);
  const openK = flier ? 0 : openness.update(dt, world.city.chunkIndex, eye.x, eye.z, praha ? _overVltava : null);
  const open = praha ? Math.min(openK, 0.6) : openK;
  const rings = flier ? planRings(speed, alt, base) : planCarRings(_ringCarV, base, open);
  world.viewChunks = rings.view;
  world.shellChunks = rings.shell;
  world.farChunks = rings.far;
  // Keep the edge ahead of the nose. These are CAPS, not targets: city.js
  // spends a millisecond budget and stops, so a high number costs nothing over
  // open country and cannot blow a frame over Prague. The jet gets the widest
  // cap because its nose moves twenty times faster than a helicopter's — but
  // it also gets a slightly bigger time slice, because a stalled edge in front
  // of a 700 m/s aircraft is a hole in the world.
  //
  // Both are raised again past DETAIL_FADE_LO, where the streamer switches to
  // filling empty cells at the cheapest tier: those cost 0.69 ms each, so the
  // count is what binds rather than the milliseconds, and 16 of them was
  // leaving the frontier short at 555 m/s.
  const jetLike = game.jet || (airFlier()?.speed ?? 0) > 30;
  world.chunksPerFrame = jetLike ? (speed > 140 ? 48 : 16) : alt > 20 ? 8 : 2;
  const cruising = game.mode === 'play' && !jetLike && alt < 20 && carV > 6;
  world.buildBudgetMs = jetLike ? (speed > 140 ? 11 : 9) : cruising ? 4 : 7;
  // in the air throughput wins over smoothness — the world must exist under a
  // 200 m/s jet; on the ground a short cooldown between chunk STARTS keeps
  // build work from monopolising every frame (each build is now sliced over
  // frames by the streamer, so the gap no longer needs to hide whole hitches)
  const loadingDestination = trial?.loading || hospitalExit?.load && !hospitalExit.load.revealed;
  if (game.mode === 'play') world.buildCooldownMs = game.jet || alt > 20 || loadingDestination ? 0 : 60;
  world.workersFirst = game.mode === 'play' && !game.jet && !(alt > 20) && !loadingDestination;
  world.landBytes = cruising ? 9e5 : game.mode === 'play' ? 1.4e6 : Infinity;
  world.conformBudgetMs = loadingDestination ? 10 : cruising ? 1.8 : game.mode === 'play' ? 3 : Infinity;
  world.city.indexSliceMs = cruising ? 2 : game.mode === 'play' ? 4 : Infinity; // a tile's indexing in slices: geo.js drainSliced
  world.vergeBudgetMs = world.workersFirst ? 1.5 : 0;            // verges ahead of the chunk specs: _warmVerges in js/city.js
  // The aerial photo picks its resolution from distance to the same LOOK-AHEAD
  // point the chunk streamer uses, so the full-detail ring sits over the ground
  // you are about to cross rather than the ground behind you.
  const of = leadFocus(eye);
  orthoMgr?.setFocus?.(of.x, of.z, game.car ? Math.abs(game.car.speed) : 0);
  const photoRenderer = graphics.inWorld && graphics.backend || renderer;
  // Keep the focus and streaming requests current during a GPU wait.
  // The pending photos stay queued until we can upload their next strip.
  if (!deferUploads) orthoMgr?.pump?.(photoRenderer);
  // (on the ground the buildings band counts too, eased so a ring that opens
  // with speed does not move the wall in one frame; with no band it is the
  // same radius as ever)
  const radius = flier ? (world.viewChunks + world.farChunks) * 120
    : (_fogR = easeFogR(_fogR, (world.viewChunks + world.shellChunks) * 120, dt));
  // haze reaches 88 % of the built radius: geometry has fully dissolved before
  // the streamed edge, so there is nothing to notice
  sky.fogScale = (radius * 0.88) / 900;
  // …unless the view is open: then the wall moves out over the far land and
  // the window's edge dissolves into it instead (sky.js OPEN_*, heightfog.js
  // setFarEdge). Never in the air (its rings are its own) or in Prague, which
  // has its own far skyline and far ground (js/landmarksfar.js).
  // (an island, js/regions.js, is always open: Morne Seychellois stands over
  // every street in Victoria, and fogging it out at the edge of town was a
  // town with no mountain behind it)
  // The mapped ocean extends beyond the flight rings. Keep the distant
  // islands on the same horizon as the ocean throughout the SEZ approach.
  const islandFlight = regionId() === 'mahe' && !!airFlier();
  const farK = MOBILE || (flier && !islandFlight) || praha || gs.farLand === false ? 0
    : region().sea ? 1 : Math.min(1, Math.max(0, (open - 0.55) / 0.4));
  // (eased: openness eases by itself, but crossing into Prague's skyline or
  // taking off switches farK at once, and the wall would jump kilometres; a
  // teleport takes the new value at once, there is nothing to ease from)
  const fogWant = farK * farK * (3 - 2 * farK);
  const jumped = Math.abs(eye.x - _fogEye[0]) + Math.abs(eye.z - _fogEye[1]) > 300;
  _fogEye[0] = eye.x; _fogEye[1] = eye.z;
  _fogOpen = jumped ? fogWant : _fogOpen + (fogWant - _fogOpen) * (1 - Math.exp(-dt / 1.2));
  if (Math.abs(fogWant - _fogOpen) < 1e-3) _fogOpen = fogWant;
  sky.fogOpen = _fogOpen;
  const farOn = sky.fogOpen > 0.001;
  world.islandFlightHorizon = islandFlight && farOn;
  if (farTerrain) farTerrain.photos = gs.ortho !== false && region().ortho;
  farTerrain?.update(eye.x, eye.z, farOn, photoRenderer, fogWant > 0);
  const er = world.edgeR ?? radius;
  _farEdge[0] = world.edgeX ?? eye.x; _farEdge[1] = world.edgeZ ?? eye.z; _farEdge[2] = er - 200; _farEdge[3] = er - 20;
  setFarEdge(_farEdge[0], _farEdge[1], _farEdge[2], _farEdge[3], farOn);
  farLandLights?.update(eye.x, eye.z, farOn, sky.nightK ?? 0, _farEdge, scene.fog?.near ?? 3000, scene.fog?.far ?? 5000);
  // The far plane serves the SKY as well as the city. Tied to the city radius
  // it sat at 1632 m, while the cloud field spans ±2600 m — so 95 % of the
  // clouds were clipped away before they could be seen (measured: 16 of 319
  // puffs alive). The floor here lets the whole field render.
  //
  // `near` used to be pinned to 0.5 right here, on the reasoning that nothing
  // in a chase camera is closer than a metre. First person broke that: from
  // the driver's seat the A-pillar and the dash are ~0.3 m away, and this ran
  // every frame BEFORE updateCamera, so it clipped them back off as fast as
  // the camera set 0.14. The near plane is now the camera mode's business
  // (applyLens) and this only reads the value it chose.
  // The far plane serves the sky as well as the city, and the cloud fade is
  // clamped to 0.89·far — so a far plane short of the chosen cloud range would
  // quietly cancel the setting the player just paid for.
  const cloudFar = clouds ? clouds.range / 0.89 + 400 : 5200;
  const wantFar = Math.max(radius * 1.7, 5200, cloudFar, farOn ? 9500 : 0);
  if (Math.abs(camera.far - wantFar) > 50 || camera.near !== camNear) {
    camera.far = wantFar;
    camera.near = camNear;
    camera.updateProjectionMatrix();
  }
}

// ---------- dev tools ----------
async function initDev() {
  try {
    const { initDevMode } = await import('./devmode.js');
    if (!isDevMode()) return;
    const actions = {
      teleport(p) {
        if (!world || !player || raceChoice) return;      // panel can be open at the menu
        if (p.region && p.region !== regionId()) {
          // Cross on foot. Sending the source vehicle into the other world's
          // fleet would also leave the passenger/owner keys in the wrong room.
          enterRegion(p.region, { x:p.x, z:p.z, heading:p.h }, { devPlace:p.n });
          return;
        }
        // Put the player (and whatever they are riding) down at the place, then
        // let the streamer catch up: ensureTiles first so the ground under the
        // feet exists before the camera is there, otherwise you land inside the
        // void for a second and the collision has nothing to push against.
        waterPlay?.reset();
        const ride = game.car ?? game.heli ?? null;
        world.city.ensureTiles?.(p.x, p.z)?.catch?.(() => {});
        player.pos.x = p.x; player.pos.z = p.z;
        player.heading = p.h ?? 0;
        // The walk controller would settle this by falling, which from a Zlín
        // ridge to the Pardubice plain is 130 m of freefall before the ground
        // arrives. Put the feet down instead.
        const gy = world.surfaceY?.(p.x, p.z)?.y;
        if (gy !== undefined) { player.y = gy; player.vy = 0; player.grounded = true; }
        // …and put it on the GROUND there, not at absolute zero. Zero was
        // harmless while the world was a plane; Zlín stands at 230 m and its
        // ridges at 350, so a teleported car arrived that far underground and a
        // helicopter — which has no suspension to re-seat it — simply stayed
        // there. surfaceY answers 0 until the height map lands, which is the
        // same flat world as before and settles itself a moment later.
        if (ride) { ride.x = p.x; ride.z = p.z; ride.heading = p.h ?? 0; ride.speed = 0;
          if (ride.y !== undefined) ride.y = world.surfaceY?.(p.x, p.z)?.y ?? 0; }
        camInit = false;              // stop the chase cam sliding 100 km
        // …and turn the VIEW too, not just the body. The pose readout reports
        // the camera's bearing, so a teleport that ignores it puts you on the
        // right spot looking the wrong way — half a reproduction.
        if (p.h !== undefined) camYaw = p.h;
        if (p.region === 'be-liege') camPitch = ride ? 0.26 : -0.24;
        if (regionId() === 'us-cape') camPitch = ride ? 0.26 : (p.pitch ?? -0.35);
        ui_hint?.('📍 ' + p.n);
      },
      // Everything a bug report needs to be reproducible: where, which way, in
      // what, and the lat/lon that means something outside this project.
      pose() {
        if (!world || !player) return null;
        const ride = game.car ?? game.heli ?? game.jet ?? null;
        const x = ride ? ride.x : player.pos.x;
        const z = ride ? ride.z : player.pos.z;
        const y = ride ? ride.y : player.y;
        camera.getWorldDirection(_earDir);
        const T = world.city.tile ?? 4800;
        return {
          x, y, z,
          ...unproject(x, z),
          // the camera's own bearing, not the player's — "what I see" is the
          // question a screenshot raises, and the chase camera is what took it
          headingDeg: (Math.atan2(-_earDir.x, -_earDir.z) * 180 / Math.PI + 360) % 360,
          pitchDeg: Math.asin(Math.max(-1, Math.min(1, _earDir.y))) * 180 / Math.PI,
          tile: Math.floor(x / T) + ',' + Math.floor(z / T),
          chunk: Math.floor(x / 120) + ',' + Math.floor(z / 120),
          ride: game.jet ? 'gripen' : game.heli ? 'heli' : game.car ? game.car.kind : null,
          place: placeFinder ? [placeFinder.town, placeFinder.street].filter(Boolean).join(' · ') : '',
        };
      },
      giveWeapon(slot) {
        return game.mode === 'play' && !!player && !!footCombat?.giveWeapon(slot);
      },
      spawnCar(kind,title) {
        return placement?.begin(kind,title);
      },
      // Money for testing paid things (the flight to Mahé). An ordinary
      // earning: the HUD tickers it, the next autosave point keeps it, and in
      // co-op it is this player's wallet only, as every wallet is. Refused at
      // the menu, because the save is put into the game on its first step
      // (career.js apply) and would replace whatever was given before it.
      addMoney(n) {
        if (game.mode !== 'play') return null;
        wallet.earn(n, 'dev');
        return wallet.money();
      },
      money: () => wallet.money(),
    };
    initDevMode(actions);
    // ?tp=x,z[,heading] — stand exactly where a report was filed. Every bug in
    // this project arrives as a pose from the dev readout, and not being able
    // to GO there is how a session ends up reasoning instead of looking.
    // Applied once the session is actually in the world; before that the
    // world/player guards inside teleport() would silently drop it.
    const tpArg = new URLSearchParams(location.search).get('tp');
    if (tpArg) {
      const [tx2, tz2, th2] = tpArg.split(',').map(Number);
      if (Number.isFinite(tx2) && Number.isFinite(tz2)) {
        const t = setInterval(() => {
          if (!isDevMode()) return clearInterval(t);
          if (!world || !player || game.mode !== 'play') return;
          clearInterval(t);
          if (career.multiplayerKey() && career.startPoint().saved) return;
          actions.teleport({ x: tx2, z: tz2,
            h: Number.isFinite(th2) ? (th2 * Math.PI) / 180 : 0,
            n: `tp ${tx2}, ${tz2}` });
        }, 250);
      }
    }
  } catch (err) {
    console.warn('devmode unavailable:', err.message);
  }
}

// ---------- navigation: where am I, and how do I get to the waypoint ------
// Keep pathfinding optional. Only the dashboard and planning map paint the road route.
let placeFinder = null, navigation = null;
let _navUid = null, _followAge = 0;
async function initNavigation(city) {
  try {
    const [{ PlaceFinder }, { Navigation }] = await Promise.all([
      import('./place.js'), import('./navigation.js'),
    ]);
    placeFinder = new PlaceFinder(city);
    navigation = new Navigation(city, { overview: mapUrl('overview'), deferGraph: MOBILE });
    minimap?.setRoute?.(navigation);
    worldMap?.setRoute?.(navigation);
  } catch (err) {
    console.warn('navigation unavailable:', err.message);
  }
}

function updateNavigation(dt) {
  const drivingTest = trial?.active();
  if (placeFinder) {
    if (!drivingTest) placeFinder.update(player.pos.x, player.pos.z);
    const el = $id('place-hud');
    if (el) {
      const town = drivingTest ? 'Autodrom Brno' : placeFinder.town ?? '';
      const street = drivingTest ? '' : placeFinder.street ?? '';
      if (town || street) {
        el.classList.remove('hidden');
        const t = el.querySelector('.pl-town'), st = el.querySelector('.pl-street');
        if (t.textContent !== town) t.textContent = town;
        if (st.textContent !== street) st.textContent = street;
      } else el.classList.add('hidden');
    }
  }
  if (drivingTest) {
    $id('nav-hud')?.classList.add('hidden');
    _tripTxt = '';
    return;
  }
  // Recover the race pin before a transient map change can clear the GPS.
  const fixedRoute = raceSession?.syncWaypoint?.();
  if (!navigation) return;
  if (MOBILE && !revealWorld && !welcome?.filming) navigation.warmGraph();
  const wp = worldMap?.waypoint;
  const uid = worldMap?.followUid;
  _followAge += dt;
  if (wp) {
    // The marker follows every network update. Limit expensive road searches
    // while a friend drives, and always catch up when they stop.
    const changed = wp.x !== navigation.destination?.x || wp.z !== navigation.destination?.z;
    if (uid !== _navUid || (changed && (!uid || _followAge >= .5))) {
      _navUid = uid; _followAge = 0;
      navigation.setDestination(wp.x, wp.z);
    }
  } else if (navigation.destination) {
    _navUid = null;
    navigation.clear();
  }
  navigation.update(dt, player.pos.x, player.pos.z, game.car, fixedRoute);
  updateTripHud();
}

// A pedestrian follows the bearing and the actual distance to the marker.
// Only a driver needs road distance, ETA and the next motorway exit.
let _tripTxt = '';
function updateTripHud() {
  const el = $id('nav-hud');
  if (!el) return;
  const wp = worldMap?.waypoint;
  if (!wp) {
    if (!el.classList.contains('hidden')) { el.classList.add('hidden'); _tripTxt = ''; }
    return;
  }
  const direct = Math.hypot(wp.x - player.pos.x, wp.z - player.pos.z);
  const road = game.car && navigation.route && Number.isFinite(navigation.remainingM) && direct > 12;
  const t = road && Number.isFinite(navigation.etaS) ? navigation.etaS : null;
  const approx = navigation.partial ? '≈' : '';
  const ex = road ? exitHudText(navigation) : '';
  const distance = road ? approx + fmtRoadDist(navigation.remainingM)
    : direct >= 1000 ? (direct / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(direct) + ' m';
  const label = worldMap.followName ? worldMap.followName + ' · ' : '';
  const txt = (t === null ? '' : approx + fmtEta(t)) + '\n' + label + distance + '\n' + ex;
  if (txt === _tripTxt) return;                 // ~1 DOM write a second, not 60
  _tripTxt = txt;
  const nl = txt.indexOf('\n'), nl2 = txt.indexOf('\n', nl + 1);
  el.querySelector('.nv-eta').textContent = txt.slice(0, nl);
  el.querySelector('.nv-dist').textContent = txt.slice(nl + 1, nl2);
  setExitLine(el, ex);
  el.classList.remove('hidden');
}

// "3 min", "48 min", "1 h 20 min" — never seconds, which would flicker, and
// never "0 min", which reads as "you have arrived" while you are still driving.
function fmtEta(s) {
  const mins = Math.max(1, Math.round(s / 60));
  if (mins < 60) return mins + ' min';
  return Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min';
}

// Rounded the way a satnav rounds: to 10 m up close (a 3 m tick would never
// settle), to 100 m within the kilometre, and to whole kilometres once the
// tenth stopped meaning anything.
function fmtRoadDist(m) {
  if (m >= 10000) return Math.round(m / 1000) + ' km';
  if (m >= 1000) return (m / 1000).toFixed(1).replace('.', ',') + ' km';
  return Math.round(m / 10) * 10 + ' m';
}

// ---------- night lights ----------
const updateHeadlights = playerHeadlights(scene);
const mwRetro = new MwRetro(scene);   // the D11 delineators in the player's beams (js/mwretro.js)
function updateNightLights(dt) {
  // how dark it is, read off the sun the sky module already computes
  // sky.js publishes the authoritative night curve — deriving it from
  // sun.intensity broke the moment that curve was retuned
  const nightK = sky?.nightK ?? 0;
  // street lamps: one shared material drives every instanced lamp head in the
  // city, so dusk lights the whole map with a single assignment
  const lm = world?.mats?.lampHead;
  if (lm) lm.emissiveIntensity = 4.5 * nightK;   // >1 in linear = bloom bites
  world?.mats?.facadeNight?.(nightK);            // every lit window, far facades and near glass
  world?.mats?.streetNight?.(nightK, sky?.exposure);   // shelter posters, signal lenses, café terraces
  // car lamps: a dim daytime marker, a real glare after dark
  const vm = lampMats;
  if (vm) {
    vm.head.emissiveIntensity = 1.4 + 5.0 * nightK;
    vm.tail.emissiveIntensity = 1.4 + 4.0 * nightK;
  }
  lampMats.night?.(nightK);   // cars: projectors, tail clusters and paint reflections follow the dusk
  nightLevels(world?.mats, lampMats, nightK, sky?.exposure ?? EXPOSURE_DAY, EXPOSURE_DAY);   // glow levels under the night exposure
  const driver = game.car?.headlights === false ? null :
    game.car ?? (bikes?.motorized && !bikes.passenger ? motoBeam(bikes.active) : null);
  const beamsOn = updateHeadlights(driver, nightK, sky?.exposure ?? EXPOSURE_DAY, EXPOSURE_DAY);
  mwRetro.attach(lightPools);
  mwRetro.update(world, driver, beamsOn, driver?.lensY ?? (game.car?.mesh?.position.y ?? 0) + 0.75);
  return driver;
}

// ---------- HUD ----------
let hintT = 0;
function updateHud(dt) {
  const station = (MOBILE || hintT <= dt) && !raceSession && pumpFor(game.car, pumpAt);
  touchControls?.(game.jet ? 'jet' : game.heli ? 'heli' : game.car?.armourKind ? game.car.armourKind : game.car ? 'car'
    : passengerRide(player) ? 'passenger'
    : bikes?.motorized ? 'moto' : player.bike || waterPlay?.ride ? 'ride' : player.inCar ? 'seat'
    : footCombat.armed ? 'armed' : 'foot',
    station && (fuel.fuelTypeOf(game.car) !== 'elektro' || pumpBrand(station.n).dc),
    !!streetDoorTarget() && !huntOffer()?.alt);
  carCameraHint.update(game, player, fpView, worldMap?.waypoint);
  updateRadio(radioSeat(), getSettings().volume === 0, fpView);
  $id('tod-clock').textContent = todClock(tod());
  if (waterPlay?.ride) {
    $id('speed-num').textContent = Math.round(Math.abs(waterPlay.ride.speed)*3.6);
    $id('speed-unit').textContent = 'km/h';
  } else if (player.bike) {
    $id('speed-num').textContent = Math.round(player.speed * 3.6);
    $id('speed-unit').textContent = bikes.passenger ? 'km/h · spolujezdec' : 'km/h · převod ' + (player.bike.gear + 1);
  } else if (game.car) {
    // vGround, not car.speed: mid-drift the nose points somewhere other than
    // where the car is going, and a speedometer that falls to 20 while you are
    // still travelling at 90 reads as a bug rather than as physics.
    $id('speed-num').textContent = Math.round(
      (game.car.vGround ?? Math.abs(game.car.speed)) * 3.6);
    $id('speed-unit').textContent = game.car.driftBoost > 0 ? 'km/h · DRIFT BOOST' : 'km/h';
  } else if (trains?.riding) {
    $id('speedo').classList.remove('hidden');
    $id('speed-num').textContent = Math.round(Math.abs(trains.riding.speed ?? 0) * 3.6);
    $id('speed-unit').textContent = trains.riding.family === 'regiojet' ? 'km/h · RegioJet' : 'km/h · ČD';
  } else if (game.jet) {
    // airspeed, altitude, and whether the burner is lit — the three numbers a
    // pilot actually watches. Mach is worth showing because past 1 234 km/h it
    // is the number that means something.
    const j = game.jet;
    const mach = j.kmh / 1234;
    $id('speed-num').textContent = Math.round(j.kmh);
    $id('speed-unit').textContent =
      `km/h · M${mach.toFixed(2)} · ${Math.round(j.y)} m${j.reheat ? ' · AB' : ''}`;
  } else if (game.heli) {
    // in flight the readout becomes an altimeter with the airspeed beside it,
    // so the trailing unit has to switch too (it used to read "137 m km/h")
    const kmh = Math.round(Math.hypot(game.heli.vx ?? 0, game.heli.vz ?? 0) * 3.6);
    $id('speed-num').textContent = `${kmh}`;
    $id('speed-unit').textContent = `km/h · ${Math.round(game.heli.y)} m`;
  }
  // the limit of this road beside the speed, the model under the fuel
  lawHud?.(game.car, roadLaw?.limit ?? 0, game.car ? vehicleName(game.car) : '', roadLaw?.threshold,
    crimeLaw?.emergency.progress);
  // vehicle name card: counted down per frame, not on the 0.2 s hint tick, so
  // three seconds is three seconds and not "three seconds rounded to a tick"
  if (_carNameHold > 0) {
    _carNameHold -= dt;
    if (_carNameHold <= 0) $id('car-name')?.classList.remove('show');   // CSS fades it out
  }
  // action hint, re-checked a few times a second
  hintT -= dt;
  if (traders?.exchange || vitals.down() || hospitalExit) {
    // Nearby entrances and vehicles share this slot with the receipt.
    $id('action-hint').classList.add('hidden');
    hintT = 0;
  } else if (hintT <= 0) {
    hintT = 0.2;
    const hint = $id('action-hint');
    let cabin;
    const bikeHint = player.bike || canTakeBike() ? bikes.hint() : '';
    const waterHint = waterPlay?.active || handsFree() ? waterPlay?.hint() : '';
    const padHint = spaceflight && handsFree() && spaceflight.hint();
    const hunt=huntOffer();
    const bus=handsFree() && cityLife?.busDoor?.offer();
    if (_hintHold > 0) { _hintHold -= 0.2; }
    else if (player.driverAction?.passenger && player.driverAction.raise > 0) {
      // The weapon HUD already has the seat controls. Clear the sight line.
      hint.classList.add('hidden');
    }
    else if (antiStrike?.hint && handsFree()) {
      hint.innerHTML = antiStrike.hint;
      hint.classList.remove('hidden');
    }
    else if (hunt) huntHint(hint,hunt,MOBILE,huntAlternate);
    else if (hunting?.held) hint.classList.add('hidden');
    else if (player.transitRide) {
      hint.classList.toggle('hidden',!!player.transitRide.walk);
      if (!player.transitRide.walk) hint.innerHTML='<kbd>E</kbd> vystoupit · Mobil → MHD';
    }
    else if (bus) {
      hint.innerHTML=bus.left>=2 ? '<kbd>E</kbd> nastoupit · ' : 'Konec nástupu · ';
      hint.append('Linka '+bus.line.ref);
      hint.classList.remove('hidden');
    }
    else if (dealer?.near && handsFree()) {
      hint.innerHTML = '<kbd>E</kbd> Roman · Otevřít kufr';
      hint.classList.remove('hidden');
    }
    else if (traders?.near && handsFree()) {
      hint.innerHTML = '<kbd>E</kbd> Pouliční dealer · LSD';
      hint.classList.remove('hidden');
    }
    else if (padHint) {
      hint.innerHTML = padHint;
      hint.classList.remove('hidden');
    }
    else if (waterHint) {
      hint.innerHTML = waterHint;
      hint.classList.remove('hidden');
    }
    else if (atSelene()) {
      hint.innerHTML = '<kbd>E</kbd> Maison Sélène · Vstoupit · 18+';
      hint.classList.remove('hidden');
    }
    else if (bikeHint) {
      hint.innerHTML = bikeHint;
      hint.classList.remove('hidden');
    }
    else if (trains?.riding) {
      const t = trains.riding, act = trains.seatAction;
      const seat = act === 'sit' ? ' · <kbd>E</kbd> sednout si' : act === 'rise' ? ' · <kbd>E</kbd> vstát' : '';
      const fare = tickets.hintAboard();
      hint.innerHTML = (t.label ? t.label + ' · ' : '') + (t.halted
        ? `<b>${t.stopName ?? 'Trať'}</b>` + (t.station ? ` · odjezd za ${Math.ceil(t.dwellLeft ?? 0)} s` : '') + seat
        : `Jedete do <b>${t.nextStopName ?? 'další stanice'}</b>` + seat
          + (express?.canSkip() ? ' · <kbd>N</kbd> do další stanice' : '')) + (fare ? ' · ' + fare : '');
      hint.classList.remove('hidden');
    }
    else if (!player.inCar && !journey && trains?.nearestBoardable?.(player.pos.x, player.pos.z, 9)?.station) {
      const t = trains.nearestBoardable(player.pos.x, player.pos.z, 9);
      hint.innerHTML = (t.label ? t.label + ' · ' : '')
        + (!tickets.canBoard(t) ? 'Nástup omezen' : t.closed < 0.2 ? 'Nastup dveřmi' : 'Dveře se zavírají') + ` · odjezd za ${Math.ceil(t.dwellLeft ?? 0)} s`
        + ' · ' + tickets.hintNear(t);
      hint.classList.remove('hidden');
    }
    else if (player.boarding?.veh.rotorSpeed !== undefined) {
      const b = player.boarding;
      hint.innerHTML = (b.request && !b.granted ? 'Čekám na volné místo' :
        b.seat ? 'Nástup zprava' : 'Nástup zleva') + ' · <kbd>E</kbd> zrušit';
      hint.classList.remove('hidden');
    }
    else if (game.heli) {
      hint.innerHTML = MOBILE
        ? (game.heli.airborne ? 'Páčka pro směr letu · Výš a Níž pro výšku' : 'Pro vzlet podrž Výš')
        : game.heli.airborne
        ? '<kbd>↑</kbd><kbd>↓</kbd> stoupání · <kbd>WASD</kbd> let · <kbd>←</kbd><kbd>→</kbd> otáčení · <kbd>V</kbd> raketa'
        : '<kbd>E</kbd> vystoupit · <kbd>↑</kbd> vzlet · <kbd>V</kbd> raketa · <kbd>C</kbd> kamera';
      if (game.heli.rightSeat && !game.heli.airborne)
        hint.innerHTML += game.heli.rightSeat.seated ? ' · Spolujezdec na palubě' : ' · Spolujezdec nastupuje';
      hint.classList.remove('hidden');
    }
    else if (aboardHeli(player)) {
      hint.innerHTML = 'Spolujezdec · <kbd>C</kbd> kamera · ' + (MOBILE ? 'tažením' : 'myší') + ' se rozhlížej' +
        (skidsDown(player.inCar) ? ' · <kbd>E</kbd> vystoupit' : ' · Výstup po přistání');
      hint.classList.remove('hidden');
    }
    else if (game.jet) {
      hint.innerHTML = MOBILE
        ? (game.jet.airborne ? 'Páčka pro náklon a stoupání · Tah + pro zrychlení' : 'Přidej tah a po rozjezdu přitáhni páčku k sobě')
        : game.jet.airborne
        ? '<kbd>W</kbd><kbd>S</kbd> tah · <kbd>Shift</kbd> forsáž · <kbd>↓</kbd> nahoru · <kbd>↑</kbd> dolů · <kbd>←</kbd><kbd>→</kbd> náklon'
        : '<kbd>E</kbd> vystoupit · <kbd>W</kbd> tah · <kbd>↓</kbd> vzlet po rozjezdu';
      hint.classList.remove('hidden');
    }
    else if (!game.car && !player.inCar && !player.exiting && (cabin = nearCabin())) {
      const reason = heliUnavailable(cabin);
      if (reason) hint.textContent = reason;
      else if (cabin.proxy) {
        hint.innerHTML = '<kbd>E</kbd> nastoupit vpravo · Pilot ';
        hint.append(net.peerName(cabin.uid) || 'jiný hráč');
      } else hint.innerHTML = '<kbd>E</kbd> pilotovat vrtulník';
      hint.classList.remove('hidden');
    }
    else if (jetNearest && !game.car && !player.inCar
        && Math.hypot(jetNearest.x - player.pos.x, jetNearest.z - player.pos.z) < 7) {
      hint.innerHTML = '<kbd>E</kbd> nastoupit do stíhačky';
      hint.classList.remove('hidden');
    }
    // player.inCar, not game.car: the passenger is seated too, and E now takes
    // him out. Every "nastoupit" hint above is guarded the same way — from a
    // seat, the pos they measure against is the vehicle's, not a pedestrian's.
    else if ((raceSession && game.car) || trial?.active()) {
      hint.classList.add('hidden');
    } else if (game.car || player.inCar) {
      // At a pump the hint earns its second line: the price is what makes the
      // choice of station a choice, so it is on screen before you commit.
      const c = game.car;
      const pump = station;
      if (pump) {
        const type = fuel.fuelTypeOf(c);
        const brand = pumpBrand(pump.n);
        const price = pumpPrice(brand, type);
        // kc2() already carries the "Kč" — appending another produced
        // "36,90 Kč Kč/l" on the first screenshot of this hint.
        hint.innerHTML = type === 'elektro' && !brand.dc
          ? '<kbd>E</kbd> vystoupit · tady rychlonabíječka není'
          : (MOBILE ? 'Podrž <kbd>U</kbd> · ' : 'Podrž <kbd>U</kbd> pro doplnění · ')
          + PRICE.fuel.label[type] + ' ' + (relaxed ? 'zdarma' : kc2(price) + '/' + PRICE.fuel.unit[type]);
        if (pump.shop !== undefined) hint.innerHTML += pump.shop ? ' · prodejna s popruhy' : ' · pouze stojany';
      } else {
        hint.innerHTML = (c && !c.hotwire && !c.scriptedIgnition ? '<kbd>F</kbd> světla · ' : '') +
          '<kbd>E</kbd> vystoupit';
      }
      // On touch, the buttons cover taps. Show the hold gesture while stopped.
      const onDials = fpView && !MOBILE && !pump;
      const ignition = theftActivity?.inCar(c) || (carCameraHint.starting ? '' : ignitionHint(c, !onDials && !pump));
      // The compact HUD hides the vehicle subtitle while driving. Put the
      // siren gesture in the visible action line for the same three seconds.
      if (c?.service === 'ambulance' && _carNameHold > 0 && !pump && c.ignition === 'running') {
        const key = MOBILE ? 'Troubit' : 'H';
        hint.innerHTML = 'Podrž <kbd>' + key + '</kbd> pro ' + (c.siren ? 'vypnutí' : 'zapnutí') + ' sirény';
        hint.classList.remove('hidden');
      } else if (c?.gunAim && !pump) {
        hint.innerHTML = tankHint(MOBILE,ignition);
        hint.classList.remove('hidden');
      } else if (MOBILE && !pump) {
        hint.classList.toggle('hidden', !ignition);
        if (ignition) hint.innerHTML = ignition;
      } else {
        if (ignition) hint.innerHTML = ignition + (pump ? '<br>' : ' · ') + hint.innerHTML;
        hint.classList.toggle('hidden', !ignition && (onDials || Math.abs((c ?? player.inCar).speed) > 1.5));
      }
    } else {
      // on foot the hint doubles as a sign over the door: walk into a building
      // and it tells you what you just walked into
      const inside = !journey?.onRoof && world?.interiors?.labelAt(player.pos.x, player.pos.z);
      const car = nearestEnterableCar();
      const clubHint = world?.clubs?.hint(player) ?? world?.brezuvky?.hint(player);
      const visit=world?.interiors?.visit;
      const target=visit?.casements.near(player,camYaw,MOBILE);
      const windowHint=target && !visit.house?.near(player) ? visit.casements.hint(target,MOBILE) : null;
      const front=streetDoorTarget();
      const frontHint=front===visit?.house ? front?.hint(player,MOBILE) : front?.hint(MOBILE);
      const homeHint = clubHint ?? frontHint ?? windowHint ?? visit?.house?.hint(player,MOBILE) ?? world?.interiors?.palac?.hint(player);
      if (homeHint) {
        hint.textContent = homeHint;
        hint.classList.remove('hidden');
      } else if (inside) {
        // Storeys are counted from the GROUND under your feet, not from sea
        // level. player.y is an absolute altitude now, so dividing it by a
        // storey height put the ground floor of Zlaté jablko in Zlín on the
        // 76th storey — 226 m of Moravia divided by three metres of ceiling.
        // The bare terrain is the right datum: inside a building it is that
        // building's ground to within the fall across its own footprint, which
        // is less than half a storey.
        const agl = player.y - (world?.terrain?.heightAt(player.pos.x, player.pos.z) ?? 0);
        const fl = agl > 1.5 ? ` · ${Math.max(1, Math.round(agl / 3) + 1)}. patro` : '';
        hint.innerHTML = `🏠 ${inside}${fl}`;
        hint.classList.remove('hidden');
      } else if (car?.proxy) {
        // A peer's car: say who is at the wheel, or that there is no seat
        // left. The name came off the wire, so it goes in as text, not markup.
        const who = net?.peerName(car.uid) || 'jiný hráč';
        if (rides.seatFor(car) < 0) hint.textContent = 'Plné, řídí ' + who;
        else { hint.innerHTML = '<kbd>E</kbd> přisednout · řídí '; hint.append(who); }
        hint.classList.remove('hidden');
      } else if (car?.armourDrive) {
        hint.innerHTML = '<kbd>E</kbd> nastoupit · '+vehicleName(car);
        hint.classList.remove('hidden');
      } else if (car?.rescue) {
        hint.innerHTML = '<kbd>E</kbd> ukrást ' + (car.service==='funeral' ? 'pohřební vůz' : 'sanitku');
        hint.classList.remove('hidden');
      } else if (car) { hint.innerHTML = '<kbd>E</kbd> nastoupit'; hint.classList.remove('hidden'); }
      else {
        // …and the shops that are NOT a building of their own. A unit in a
        // gallery and the third of four fronts along one block are real,
        // surveyed and named in OSM, and until the pipeline kept them the
        // street said nothing at all. Only asked when nothing actionable is in
        // range, and it reads one 3×3 of chunks (js/geo.js venueAt).
        const v = world?.city ? venueAt(world.city, player.pos.x, player.pos.z, 7) : null;
        if (v) { hint.textContent = `🏪 ${v.n}`; hint.classList.remove('hidden'); }
        else hint.classList.add('hidden');
      }
      if (!clubHint && !front) career.footHint(hint, inside ? null : car);
      if (!clubHint && front && car && !inside) hint.append(MOBILE?' · Akce u auta':' · E auto');
      // a chain store has the last word on what E does at its shelves and tills
      const pickupHint=graphics.active==='webgpu' && atTenant(world?.interiors,player);
      const meatShop=graphics.active==='webgpu' && atButcher(world?.interiors,player);
      const shopHint = !clubHint && (meatShop ? '<kbd>E</kbd> Vstoupit do řeznictví' :
        pickupHint ? '<kbd>E</kbd> Alza.cz · výdejna' : world?.stores?.hint() || world?.interiors?.epee?.hint(player));
      if (shopHint) { hint.innerHTML = shopHint; hint.classList.remove('hidden'); }
      // a handle you have already tried says so instead of offering it again
      if (car && !inside && car._lockTried && isLocked(car) && parked.includes(car)) {
        const action = theftActivity?.atDoor(car);
        hint.innerHTML = hint.innerHTML.replace('<kbd>E</kbd> nastoupit', action || '🔒 zamčeno');
      }
    }
    if (MOBILE && !hint.classList.contains('hidden')) touchHint(hint, !!(game.car || player.inCar || player.bike || waterPlay?.ride));
  }
  // rocket readout: rounds left, or the reload bar
  const pod = $id('pod');
  if (pod) {
    pod.classList.toggle('tank-load',!!game.car?.gunAim);
    if (game.car?.gunAim) {
      pod.classList.remove('hidden');
      pod.textContent = cannon.status(game.car);
    } else if (game.heli && weapons) {
      pod.classList.remove('hidden');
      pod.textContent = weapons.reload > 0
        ? '🚀 ' + '·'.repeat(Math.max(1, Math.round(MISSILE.mag * (1 - weapons.reload / MISSILE.reload))))
        : '🚀 ' + '▮'.repeat(weapons.ammo);
    } else pod.classList.add('hidden');
  }
  // ---- the maps, and the peers on them (F10) ----
  // peerList() is built ONCE a frame and handed to both maps: it allocates a
  // record per peer and calls lookForUid() on each, and doing that twice for
  // the same frame is pure waste.
  //
  // The array must be passed EVERY frame, open map or not: worldmap.js reads
  // `null` as "the caller said nothing this frame, keep chasing" and an array
  // as "this is the room, and anyone not in it has left". Skipping the call
  // while the map is closed would freeze a followed friend at the last place
  // the map happened to be open — the chase would neither track nor stop.
  const peers = net ? net.peerList() : null;
  worldMap?.update(player, game.car, heli, peers, net?.peers.size, net?.away.size);
  minimap?.setWaypoint?.(worldMap?.waypoint ?? null);
  // the disc turns with the camera; the arrow shows the body (or the car)
  // against it, and the zoom follows the speed
  const ride = game.car ?? game.heli ?? null;
  _mmOpts.body = ride ? ride.heading : player.heading;
  _mmOpts.boats = waterPlay?.boats;
  _mmOpts.ghosts = raceSession?.mapGhosts;
  _mmOpts.patrols = traffic?.patrols;
  _mmOpts.police = police;
  _mmOpts.stars = wanted.stars();
  _mmOpts.playerCar = game.car;
  _mmOpts.speed = game.car ? Math.abs(game.car.speed ?? 0)
    : waterPlay?.ride ? Math.abs(waterPlay.ride.speed)
    : game.heli ? Math.hypot(game.heli.vx ?? 0, game.heli.vz ?? 0) : 0;
  minimap?.update(player.pos.x, player.pos.z, camYaw,
    traffic?.cars ?? [], peers, _mmOpts);
}

// One reused options record for minimap.update (no per-frame allocation).
const _mmOpts = { body: 0, speed: 0 };

// ---------- where the next rocket lands ----------
// Not a guess: aimPoint() runs the SAME ballistic integrator update() does,
// against the same world, and reports the first thing it meets. Recomputed a
// few times a second (nothing about a helicopter changes fast enough to need
// it per frame), then PROJECTED onto the screen every frame.
//
// The projection is the important half. A crosshair pinned to the middle of
// the screen is a lie in a chase camera: the machine sits below and ahead of
// the camera, so the rockets leave along its nose, not along the view axis.
// Putting the reticle where the impact point actually appears means it hangs
// over the helicopter when you are flying level and slides onto the target as
// you nose down — which is exactly the information you need to aim.
const _aimV = new THREE.Vector3();
let aimHit = null;
function updateAim(dt) {
  if (!weapons) return;
  cannon?.step(dt);
  if (game.car?.gunAim) {
    if (aimMark) aimMark.visible=false;
    aimHit=cannon.sight(game.car,dt);
    return;
  }
  if (!game.heli) { if (aimMark) aimMark.visible = false; aimHit = null; return; }
  _aimT -= dt;
  if (_aimT > 0) return;
  _aimT = 0.08;
  const h = game.heli;
  const src = {
    x: h.x, y: h.y + 0.9, z: h.z, heading: h.heading, pitch: h.pitch ?? 0,
    vx: h.vx ?? 0, vy: h.vy ?? 0, vz: h.vz ?? 0,
  };
  const hit = weapons.aimPoint({...src,pilot:h},{cars:_blastList(false,true)});
  if (!aimMark) {
    const g = new THREE.RingGeometry(2.1, 2.9, 26).rotateX(-Math.PI / 2);
    aimMark = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: 0xff5a3c, transparent: true, opacity: 0.85, depthTest: false,
      toneMapped: false, side: THREE.DoubleSide,
    }));
    aimMark.renderOrder = 900;
    scene.add(aimMark);
  }
  if (hit) {
    aimHit = { x: hit.x, y: hit.y, z: hit.z, far: false };
    aimMark.visible = true;
    aimMark.position.set(hit.x, hit.y + 0.25, hit.z);
  } else {
    // nothing in range — aim at open sky, 400 m down the launch vector, so the
    // sight never disappears just because you are pointing at the horizon
    const p = (src.pitch ?? 0) - 0.055, cp = Math.cos(p);
    aimHit = {
      x: src.x - Math.sin(src.heading) * cp * 400,
      y: src.y + Math.sin(p) * 400,
      z: src.z - Math.cos(src.heading) * cp * 400,
      far: true,
    };
    aimMark.visible = false;
  }
}

// Screen placement, every frame and AFTER the camera has moved — a reticle
// lagging the camera by a frame reads as drift and makes aiming feel greasy.
function placeReticle() {
  const el = $id('reticle');
  if (!el) return;
  const shooter = game.heli ?? (game.car?.gunAim && game.car);
  if (!shooter || !aimHit) { el.classList.add('hidden'); return; }
  _aimV.set(aimHit.x, aimHit.y, aimHit.z).project(camera);
  if (_aimV.z > 1) { el.classList.add('hidden'); return; }   // behind the camera
  el.classList.remove('hidden');
  el.style.left = ((_aimV.x * 0.5 + 0.5) * window.innerWidth).toFixed(0) + 'px';
  el.style.top = ((-_aimV.y * 0.5 + 0.5) * window.innerHeight).toFixed(0) + 'px';
  el.classList.toggle('far', aimHit.far);
  const span = el.firstElementChild;
  if (span) {
    const d = Math.hypot(aimHit.x - shooter.x, aimHit.y - shooter.y, aimHit.z - shooter.z);
    span.textContent = aimHit.far ? '…' : Math.round(d) + ' m';
  }
}

// the big location title fades once you've read it
setTimeout(() => { const el = $id('location-name'); if (el) el.style.opacity = '0'; }, 7000);

// ---------- pointer-lock mouse look (default ON) + audio unlock ----------
// Click into the game → the cursor locks and the mouse always steers the
// camera; Escape releases it (native pointer-lock behaviour). The same first
// gesture unlocks WebAudio. Clicks are ignored while the settings panel is
// open, so its controls stay clickable.
// A long press can span many physics steps before click requests the lock.
renderer.domElement.addEventListener('mousedown', (e) => {
  if (e.button === 0 && (placement?.view || game.mode === 'play' && getSettings().mouseLook && !input.locked)) e.stopPropagation();
});
renderer.domElement.addEventListener('click', () => {
  initAudio();
  ambientStart?.();
  // Warm the lines the player is most likely to trigger in their first minute
  // — the reactions. A cold clip arrives ~100 ms after the bubble, which is
  // invisible on an idle mutter and glaring when it is the man you just
  // clipped with a wing mirror. Only reachable once the context is unlocked,
  // which is exactly here, and it is idempotent.
  chatter?.preload();
  if (game.mode !== 'play') return;
  if (document.body.dataset.panelOpen || placement?.view || raceArrival || cityReveal || raceSession?.finished || welcome?.filming) return;
  if (!MOBILE && getSettings().mouseLook && !input.locked && renderer.domElement.requestPointerLock) {
    renderer.domElement.requestPointerLock();
    // Swallow THIS press. input.js sets leftPressed on a window-level mousedown
    // (input.js:112), so the very click that acquires pointer lock also arrives
    // at whatever reads the attack button — you would throw a punch every time
    // you clicked back into the game after opening the settings panel.
    input.takeLeftPressed();
  }
});
// ---------- settings → engine application ----------
let orthoMgr = null;
let nextClimate = 0;
function refreshClimate() {
  if (raceArrival) return;
  const previous = climate.bare;
  const weather = raceChoice ? RACE_WEATHER : climateSettings();
  const ms = climateTimeMs();
  Object.assign(climate, sampleClimate(ms, region(), weather, storyClock.active));
  if (raceChoice?.day) climate.solar = raceChoice.day.solar;
  updateVinohrady(scene, world, player?.pos, getSettings(), weather, climate, ms);
  refreshFoliage(previous);
  nextClimate = performance.now() + 500;
}
function refreshFoliage(previous) {
  if (previous !== climate.bare) {
    trees?.setQuality(getSettings());
    grass?.setEnabled(!climate.bare && getSettings().grass !== false);
  }
}

function applyPolicing(s) {
  const changed = setSoloPoliceOff(!net && !roomRules && s.policeOff);
  if (traffic) traffic.patrolP = relaxed || soloPoliceOff || roomRules?.police === false ? 0 : (s.police ?? .70);
  if (!changed || relaxed) return;
  // All crime callbacks resolve the live service at the time of the event.
  // End pending calls too, so no old offence returns with the first patrol.
  witnessService?.clear();
  crimeLaw = soloPoliceOff ? null : witnessService;
  wanted.clear();
  resetPoliceSpeech();
  if (!soloPoliceOff) return;
  if (arrest && !arrest.moved) {
    dropArrest();
    if (player.ragdoll) player.ragdoll.stay = false;
  }
  streetDispatch?.pursuit?.clear(true);
  streetDispatch?.silence();
  police?.reset();
  dismissToasts('police');
  traffic?.clearAmbient({ patrolsOnly:true });
  world?.stationParking?.clearPatrols();
  _stationT = 0;
}

function applySettings(s, key) {
  if (!key || key === 'policeOff' || key === 'police') applyPolicing(s);
  if (key === 'policeOff' || key === 'police') return;
  if (traffic && (!key || key === 'traffic')) {
    traffic.maxCars = s.traffic;
    if (s.traffic === 0 && !net && !roomRules && !raceChoice) {
      streetDispatch?.pursuit?.clear(true);
      streetDispatch?.silence();
      traffic.clearAmbient();
    }
  }
  if (key === 'traffic') return;
  if (!key && world && player) refreshClimate();
  if (!world && !key) return; // picking a shared world before the first tile
  if (key === 'resScale') { resizeDisplay(); return; }
  if (!streetQuality(s)) for (const local of localDetails) local.dispose();
  if (key === 'season' || key === 'weather') { refreshClimate(); return; }
  if (key === 'autoQuality' || key === 'preset') return applyGraphics(s, key);
  // cheap, always-safe knobs first
  setVolume(s.volume ?? 0.8);
  if (s.chatVoice === false || s.volume === 0) {
    silencePoliceCue();
    policeRadio.stop();
    streetDispatch?.silence();
  }
  const music = $id('loading-music');
  if (music) music.volume = s.volume ?? 0.8;
  if (peds) peds.max = raceChoice ? 0 : s.peds ?? 34;
  if (cyclists) cyclists.max = raceChoice ? 0 : s.peds ?? 34;   // the crowd slider thins the riders with the walkers
  // Turning the crowd's voice off must silence what is ALREADY in the air, not
  // just stop the next line — a bubble left hanging over a man's head after
  // you switched him off is the bug the player reports.
  if (chatter) {
    chatter.enabled = s.chatter !== false;
    chatter.voiceOn = s.chatVoice !== false;
    // NOT s.volume — setVolume() above already scales the master bus, and
    // multiplying it in again would square the slider. chatter.volume is the
    // voice layer's level RELATIVE to the rest of the mix, and it is 1.
    if (!chatter.enabled) chatter.silence();
  }
  if (chatBubbles) chatBubbles.enabled = s.chatBubbles !== false;
  if (!s.mouseLook && input.locked) document.exitPointerLock();
  if (net) {
    net.showNames = s.showNames !== false;
    net.tags?.setRange?.(s.nameDist);
  }
  applyGraphics(s, key);
}

// Changing a graphics tier must never reapply traffic, sound or room settings.
function applyGraphics(s, key) {
  resizeDisplay();
  if (world) world.viewChunks = s.viewChunks;
  GROUND_DETAIL.value = s.groundDetail === false ? 0 : 1;
  // Every quality level supports entering buildings. The old saved switch
  // now chooses whether to prepare rooms before the player approaches.
  if (world?.interiors) {
    world.interiors.setPrefetch(s.interiors !== false);
    world.interiors.drawR = s.buildingR ?? 160;
  }
  // …and how much sky. setDist rebuilds the field, so it no-ops on a repeat.
  clouds?.setDist?.(s.cloudDist ?? 'medium');
  if (sky) {
    const sun = sky.sun;
    if (renderer.shadowMap.enabled !== !!s.shadows) {
      renderer.shadowMap.enabled = !!s.shadows;
      sun.castShadow = !!s.shadows;
      scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    }
    if (sun.shadow.mapSize.x !== s.shadowRes) {
      sun.shadow.mapSize.set(s.shadowRes, s.shadowRes);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }
  // chunk-recipe knobs: flip the flags on the shared mats and rebuild
  if (world) {
    const wantOrtho = s.ortho ? orthoMgr : null;
    const recipeChanged = world.mats.ortho !== wantOrtho;
    world.mats.ortho = wantOrtho;
    // Keep material resolution independent of the display buffer.
    setMotorwayAtlasScale(world.mats.motorwayDeco, s.preset === 'low' ? 0.5 : 1);
    // Facade textures are not a setting any more either — window rhythm IS
    // what tells a panelák from a warehouse, and the toggle only ever reached
    // the chunk meshes anyway, never the shells you actually stand in front
    // of. An old saved `facades: false` must not survive as an invisible one.
    world.mats.facades = true;
    // Trees are NOT a setting any more. A Czech town without its trees is not
    // a cheaper Czech town, it is a different place — the avenues, the
    // floodplain woods and the garden hedges are half of what the streets
    // look like. The knob is gone from the panel and the flag is pinned on;
    // an old saved `trees: false` must not survive as an invisible switch.
    world.mats.trees = true;
    // the tram masts cost a Prague chunk build a few milliseconds: off on the low preset
    const mastsChanged = world.mats.tramMasts !== (s.tramMasts !== false);
    world.mats.tramMasts = s.tramMasts !== false;
    if (mastsChanged && key !== undefined && !recipeChanged) world.rebuildAll();
    grass?.setEnabled(!climate.bare && s.grass !== false);
    trees?.setQuality(s);
    if (recipeChanged && (key === undefined || ['ortho', 'preset'].includes(key))) {
      world.rebuildAll();
      // Ortho changes only the ground. Keep the occupied floor and lift.
    }
  }
}

// ---------- boot ----------
async function boot(graphicsReady, memoryLoan) {
  refreshClimate();
  // Region manifest first (tiled world); the single-city file is the
  // fallback — ALSO when the manifest exists but its download hasn't reached
  // the spawn yet (the region fetcher writes tiles spawn-first, but a fresh
  // clone mid-download must still boot into a full Pardubice).
  // Where: the save, or the square of the city the menu shows (career.js
  // startPoint). Only THAT place's tiles are asked for, so a Prague game no
  // longer loads (and pins) six Pardubice tiles first.
  // (another region, js/regions.js: its own manifest, the hand-over's pose
  // after a flight, and no Pardubice to fall back to)
  const testTrip = arrival()?.carry?.testDrive;
  let sp = regionStartPoint(career.startPoint);
  if (testTrip) {
    const {returning,origin,checkpoint}=testTrip;
    sp.devPlace = returning ? 'Návrat do autosalonu' : 'Autodrom Brno';
    const cancel=returning ? null : ()=>enterRegion(origin.region,origin,{testDrive:{returning:true,origin,checkpoint}});
    trialArrival=showTransfer(loading.country(),returning?origin:sp,!!returning,cancel,loading);
  }
  loading.destination(sp);
  loading.phase('Načítám mapu');
  if (!region().czech) document.title = 'Among The City: ' + region().name;
  if ((regionId() === 'be-liege' || regionId() === 'us-cape') && $id('location-name')) $id('location-name').textContent = sp.devPlace ?? region().name;
  let city = await loadCity(manifestUrl()).catch(() => null);
  if (city) {
    loading.step('manifest');
    if (!MOBILE) city.indexSliceMs = 12;
    await city.ensureTiles(sp.x, sp.z);
    if (raceChoice) raceChoice.mapReady = await prepareRaceMap(city);
    const cell = city.chunkIndex.get(chunkKey(sp.x, sp.z));
    if (!testTrip && needsLegacyAt(sp,cell)) city = null;
  }
  if (!city && (testTrip || !legacyFallback()))
    throw new Error('Data oblasti ' + region().name + ' se nepodařilo načíst. Obnov stránku pro další pokus.');
  // the legacy single file is Pardubice: whatever was picked, it starts there
  let legacy = false;
  if (!city && career.activeStory() && career.activeStory() !== 'done')
    throw new Error('Mapu příběhu se nepodařilo načíst. Obnov stránku pro další pokus.');
  if (!city) {
    city = await loadCity(CITY_DATA_URL); legacy = true;
    if (sp.place !== START_PLACES[0]) {
      console.warn('Region data unavailable, starting in Pardubice instead of', sp.place.name);
      sp = { ...START_PLACES[0], place: START_PLACES[0], saved: false };
      loading.destination(sp);
    }
  }
  loading.step('manifest');
  loading.step('tiles');
  if (MOBILE) releaseWallScratch();
  loading.phase('Připravuji město');
  await paintBeforeWork();
  // (?devmode&stores=off: every chain store is the generic building it was, for a before and after)
  if (isDevMode() && /[?&]stores=off(&|$)/.test(location.search)) STORES.on = false;
  // (?devmode&signs=plain: the chains' names in type instead of their drawn marks, to compare)
  if (isDevMode() && /[?&]signs=plain(&|$)/.test(location.search)) SIGN_STYLE.logos = 'plain';
  setStoreCity(city);
  stopPremium();
  streetDispatch?.stop(true);
  streetDispatch = null;
  world?.incidents?.dispose();
  hunting?.dispose();
  hunting=null;
  huntCars.length=0;
  world?.smallWildlife?.dispose();
  world = new CityWorld(scene, city);
  if (regionId() !== 'mahe') installStreetFade(world);
  career.restoreBuildings(world);
  world.stationPassages = new StationPassages(scene,world);
  if (regionId() === 'cz') world.clubs = new MusicClubs(scene,world);
  // the airport (the terminal near set, the airliner and the trip) answers world.airport
  // (the region is this page's world; `enter` is the page switch the cruise ends with)
  airport = airportLife({ scene, world, net: () => net, player: () => player, map: () => worldMap, sky: () => sky, wallet, coop: () => !!net,
    storyBusy: () => !!(journey || meeting || heist || storyOver),
    region: { id: regionId(), mahe: REGIONS.mahe.airport, enter: enterRegion } });
  // a flight that was in the air when the page switched: the passenger is back in 14A on final
  if (arrival()?.carry?.flight) airport.resume(arrival().carry.flight);
  // the chain stores: glass, doors, fittings, people and shopping near the player
  world.stores = new StoreWorld(scene, world, {
    wallet, vitals, wanted, toast: policeToast,
    payEquipment: career.payEquipment,
    storage: career.memoryPart() || career.freeOpening() === 'replay' ? null : career.freeBagStorage() ?? globalThis.localStorage ?? null,
    bagKey: raceChoice ? 'atc-bag-race' : career.isFreePlay() ? career.freeBagKey()
      : regionKey(career.multiplayerKey() ? career.multiplayerKey() + '-bag' : soloKey('atc-bag')),
    hour: () => tod() * 24, time: () => worldT(), makeCitizen,
    // a showroom's display cars are the game's own vehicles, in the same `parked` list as every other
    cars: { add: (...a) => vehicles.add(...a), remove: (c) => vehicles.remove(c), parked,
      driving: () => game.car, riding: () => player?.inCar ?? null },
    onAte: (hp, kcal, what) => policeToast(what, { icon: '🍴', kind: 'good', sub: '+' + hp + ' zdraví · +' + kcal + ' sytost' }),
  });
  grass = new Grass(scene, world, city);
  wetlands = new Wetlands(scene, world);
  marshAnimals?.dispose();
  marshAnimals = new MarshAnimals(wetlands);
  // A region tile landing changes what the ground under us is MADE of — a car
  // park arriving where the mask said field has to stop the grass growing
  // through it. The mask is cheap to rebuild and this only fires on a tile.
  city.onTileLoaded?.((t) => grass?.invalidate(t));
  world.ground?.onTileLoaded?.((t) => grass?.invalidate(t));
  grass.setEnabled(!climate.bare && getSettings().grass !== false);
  trees = new Trees(scene, world, renderer);
  trees.setQuality(getSettings());
  sky = makeSky(scene, renderer);
  lightPools = new LightPools(scene);
  airportLights = new AirportLights(scene, { region: regionId(), mahe: REGIONS.mahe.airport, sea: region().sea?.level ?? null });
  airportLights.attach(lightPools);
  farSkyline = new FarSkyline(scene, world);
  farTerrain = new FarTerrain(scene, world.terrain);
  // (an island region: the ocean to the horizon, coloured by its lagoon map)
  regionSea = region().sea ? new Sea(scene) : null;
  // Mahé's own pieces, loaded only there (a Czech page never fetches this code)
  if (region().id === 'mahe') import('./mahe/island.js').then((m) => m.initIsland({ scene, world }))
    .then((i) => { island = i; }).catch((e) => console.warn('[mahe] island extras', e));
  farLandLights = new FarLandLights(scene, world.terrain);
  // The uid is passed EXPLICITLY even though Player defaults to localUid(),
  // because it is the whole identity contract in one line: this same string
  // picks our jacket here, picks the dot in the co-op HUD, and is what every
  // other client hashes to dress our avatar. One function, one uid, one look —
  // "the blue one is me" used to be true on four screens at once.
  player = new Player(scene, sp.x, sp.z, sp.heading, localUid());
  player.onLeap = leapSfx;
  // "Pokračovat": stand where the save left you (a no-op for a fresh start,
  // and skipped when the region data was missing and Pardubice stood in)
  if (!sp.devPlace && (!legacy || sp.saved)) await career.spawn(player, city);
  camYaw = player.heading;
  if (regionId() === 'be-liege' && !sp.saved) camPitch = -0.24;
  if (regionId() === 'us-cape') {
    if (!sp.saved) {
      const start = Object.values(region().spawns).find(p => p.x === sp.x && p.z === sp.z);
      camPitch = start?.pitch ?? -0.35;
    }
    cape = await import('./cape/scenery.js');
    cape.initCape({ scene, world });
    const { installSpaceflight } = await import('./spaceflight/index.js');
    spaceflight = installSpaceflight({ scene, sky, player, renderer, input, hint: ui_hint });
  }
  // The ground under the spawn is asked for NOW, the same tiles the streamer's
  // first pass would ask for (city.js update), so they download while the
  // systems below are built: see the wait before the warm-up.
  world.terrain.ensure(player.pos.x, player.pos.z, 6000);
  world.canopy.ensure(player.pos.x, player.pos.z, 2000);
  world.ground.ensure(player.pos.x, player.pos.z, 2000);
  vehicles = new Vehicles(scene);
  // Immediately, not later: every car built from here on — parked, spawned by
  // the dev tools, or a peer's — asks this for the height of the road it is
  // standing on, and one built before it is set is one built underground.
  vehicles.world = world;
  world.carRepairs = new PublicCarRepairs(world.repairs,vehicles);
  waterPlay = new WaterPlay(scene,world,regionSea,player,{
    release:releaseToWater, retire:retireFromWater, hint:ui_hint,
    changed() {
      hintT = _hintHold = 0;
      $id('speedo').classList.toggle('hidden',!waterPlay.ride);
      $id('controls-hint').classList.toggle('hidden',waterPlay.active);
      if (waterPlay.ride) { camDist=6; camYaw=waterPlay.ride.heading; camPitch=.14; }
    },
  });
  loading.step('scene', 1, 4);
  await yieldToBrowser();
  const initialTraffic = new Traffic(city, vehicles, world, yieldToBrowser);
  await initialTraffic.ready;
  traffic = initialTraffic;
  loading.step('scene', 2, 4);
  await yieldToBrowser();
  // The full fleet includes parked and scripted vehicles. Peers and tram
  // sections have their own registries and only contribute collision shapes.
  world.jetVehicles = () => {
    const out = [...vehicles.cars, ...helis, ...fighters];
    if (net) out.push(...ghosts.proxies());
    dealer?.hulls(c => out.push(c));
    cityLife?.trams?.crashInto(out, player.pos.x, player.pos.z, 65);
    return out;
  };
  world.vehicleHeight = (kind) => {
    const { cargo, green, hull } = kindOf(kind);
    let top = cargo ? cargo.y + cargo.h : 0;
    for (const row of hull.sts) top = Math.max(top, row[2]);
    if (green) for (const row of green.sts) top = Math.max(top, row[2]);
    return top;
  };
  applyPolicing(getSettings());
  roadWorks = new RoadWorks(scene, world);   // the D11's roadworks zones, drawn (js/mwworks.js)
  // world.collide() pushes anything on foot out of these. Every hull in the
  // world: NPC traffic, parked, lot cars, and the player's own abandoned car.
  // Skipping the car the player is DRIVING is the whole exception — you are
  // inside it — and so is the one they are climbing into.
  world.carHulls = (centre = player.pos) => {
    _hulls.length = 0;
    const px = centre.x, pz = centre.z;
    const push = (c) => {
      if (!c || c === game.car || c === player.inCar || c === player.boarding?.veh
        || c === player.ragdoll?.car) return;   // thrown out of it: the body leaves through the glass
      const dx = c.x - px, dz = c.z - pz;
      if (dx * dx + dz * dz > 900) return;                    // 30 m is plenty on foot
      _hulls.push(c);
    };
    dealer?.hulls(push);
    for (const c of parked) push(c);
    for (const h of helis) if (h.rocketWreck && !h.airborne && h.mesh.visible) push(h);
    rocketWrecks?.patrol.forEach(h=>{if (!h.airborne) push(h);});
    for (const j of fighters) if (j.rocketWreck && !j.airborne && j.mesh.visible) push(j);
    if (traffic) for (const c of traffic.cars) push(c);
    if (police) for (const c of police.cars) push(c);
    if (ambulance) for (const c of ambulance.cars) push(c);
    cityLife?.trams?.crashInto(_hulls, px, pz);                // nobody walks through a tram either
    return _hulls;
  };
  // Settlement factor for traffic density: buildings within the cell's 3×3
  // chunk neighbourhood, saturating around a small-town block. A hamlet's
  // lane spawns the odd car; the same metres of asphalt in a sídliště spawn
  // a street's worth. Deterministic across clients — same tiles, same count.
  traffic.urbanAt = (x, z) => settlementFactor(city, x, z);
  // ---- the peers' vehicles (F8/F9) ----
  // Built even in single player: the fleet is empty, update() is a no-op over
  // an empty Map, and every `ghosts?.` site below then has one shape instead
  // of two. `world` is not optional — without it a ghost drives along y = 0,
  // i.e. through the riverbed under the Labe bridges.
  ghosts = makeGhostCars(vehicles);
  ghosts.world = world;
  // The vehicles WE own and already draw. A remote passenger whose reported
  // position sits on one of these rides it instead of having a duplicate car
  // built around him — which is what stops a friend in your passenger seat
  // from being wrapped in a second, z-fighting copy of your own Octavia.
  ghosts.localVehicles = () => {
    const l = [];
    if (game.car) l.push(game.car);
    // (not a peer's proxy we ride in: that one is not ours, and the fleet
    // already knows it as its driver's ghost)
    if (player?.inCar && player.inCar !== game.car && !player.inCar.proxy) l.push(player.inCar);
    for (const h of helis) l.push(h);
    return l;
  };
  // so a passenger who names US as his driver is seated in our car outright
  ghosts.selfUid = localUid();
  // A passenger seat in a peer's car: who sits where, and what ends the ride.
  // Built in single player too, like the fleet: an empty book costs nothing.
  rides = makeRides({
    player,
    self: localUid,
    send: (type, data) => { if (net) queueEvent(type, data); },
    leave: leavePeerCar,
    quiet: () => ui_hint('Řidič neodpovídá'),
  });
  minimap = new Minimap($id('minimap'), city);
  // Enforce fares before the optional Premium UI loads, including multiplayer.
  tickets.baseRailMode = t => (gameAccount()?.uid ?? null) === premiumOwner
    ? boardingMode(net || career.multiplayerKey(), express?.connection, t) : 'restricted';
  trains = new Trains(scene, city, {
    canBoard: t => tickets.canBoard(t),
    terrain: world.terrain,   // (the terrain: trains ran 220 m underground)
    player,
    // every train wants a ticket, bought on the phone; the conductor checks it
    // once the train has left (js/tickets.js)
    onBoard: (t) => tickets.board(t),
    // the train is the one ride that showed the speedo without ever hiding it again
    onAlight: () => { $id('speedo').classList.add('hidden'); tickets.alight(); },
  });
  tickets.say = (event, data) => { const t = sayText(event, data); if (t) policeToast(t.text, t); };
  if (!net) { warmVictory(); warmFailure(); }
  phone = makePhone({ clock: () => $id('tod-clock')?.textContent ?? '', mount: phoneMount });
  ticketScreen = ticketApp({ tickets, trains, get express() { return express; }, player, money: wallet.money });
  // its floor, walls and doors, for the walker (js/city.js, js/railbarrier.js)
  world.rideDeck = trains.deck;
  trainPeople = trainPassengers(trains);
  express = new Express(trains, city, player, tickets);
  worldMap = new WorldMap(city, minimap);
  // Both overlays sample the active actor at draw time, outside career's POI cache.
  worldMap.kubaPosition = minimap.kubaPosition = () => welcome?.kubaPosition;
  phoneHome = makePhoneHome({
    phone, map:toggleMap, contacts:() => dealer.screen, tickets:() => ticketScreen,
    balance:wallet.money, campaign:() => welcome?.campaign() ?? null,
    classic:() => {
      if (net || career.memoryPart()) return null;
      const { able, busy, list } = career.campaigns();
      return able && !busy ? list.filter(part => career.canStart(part.id)) : null;
    },
    navigateClassic:navigateCampaign,
  });
  initNavigation(city);   // lazy + optional; never blocks the boot
  // the pumps that have streamed in so far, and every one that arrives later
  indexPumps(city.pois);
  if (!relaxed) {
    world.stationParking = new StationParking(world,traffic,vehicles,parked);
    world.stationParking.index(city.pois);
    world.onStationImpact = (driver,car) => {
      if (driver === game.car) crimeLaw?.report('naraz',car.x,car.z,car);
    };
  }
  city.onTileLoaded?.((t) => { indexPumps(t.pois); world.stationParking?.index(t.pois); });
  // no tile's data is given back near a co-op peer either (geo.js evictDeep)
  city.evictHolds?.push((out) => { if (net) for (const r of net.remotes.values()) if (r.state) out.push(r.x, r.z); });

  await yieldToBrowser();
  const crowdGround = new CrowdGround(world, waterPlay.waters);
  peds = new Pedestrians(scene, city, crowdGround);
  carjack = new Carjack({ scene, world });
  cityLife = wireCityLife({ city, traffic, peds, vehicles, world, parked });
  const raceBuses = raceChoice && prepareBuses(cityLife.buses);
  if (raceChoice) traffic.parkedHulls = _parkedHulls;
  if (raceChoice) peds.max = 0; // ambient crossers depend on the viewer
  cityLife.trams?.draw?.glow.attach(lightPools);   // tram lamps seen from afar at night (js/tramglow.js)
  // riders on the cycleways: they read the crowd's indexes and the traffic's lights
  cyclists = new Cyclists(scene, city, crowdGround, { peds, traffic, parked,
    playerCar: () => game.car, walker: () => (game.car || game.heli || game.jet ? null : player.pos) });
  cyclists.max = raceChoice ? 0 : getSettings().peds ?? 34;
  // (their riding line is drawn at the right-hand kerb; Mahé keeps left and its
  // hill roads see few bicycles, so another region has none until it is mirrored)
  if (!region().czech) cyclists.enabled = false;
  bikes = new PlayerBikes(scene, world, player, peds, cyclists, audioGraph, ui_hint, on => {
    $id('speedo').classList.toggle('hidden', !on);
    $id('controls-hint').classList.toggle('hidden', on);
    $id('action-hint').classList.toggle('bike-controls', on);
    hintT = _hintHold = 0;
    if (on) { camYaw = player.heading; _lastLookT = -9; }
  }, region().czech ? START_PLACES : []);
  // Warm the collision recordings during city loading, off the boot path.
  let playPedHit;
  if (!raceChoice) import('./ped-hit-sfx.js').then(({ createPedHitSfx }) => {
    playPedHit = createPedHitSfx(p =>
      chatter?._pedVoice?.(p) ?? voiceOf(p.pid ?? p.sch?.seed ?? 0, p.arch));
  }).catch(err => console.warn('Pedestrian audio unavailable', err));
  peds.onPedHit = (p, v) => {
    streetLife?.dogs.ownerHit(p);
    playPedHit?.(p, v);
    chatter?.pedHit(p, v);
    // Physics already decided whether the person actually fell. A fatal
    // impact has its own single report in onPedKilled.
    crimeLaw?.vehicleHit(p, game.car);
    // A serious knock-down stays on scene. A minor bump can still get up.
    if (v > 6 || p.hp <= 25 || p.cause === 'kop') ambulance?.request(p);
  };
  peds.onPedKilled = (p) => {
    // At a collision the actual witnesses react through pedHit and bang.
    // A five-second crowd at the victim's feet masks the individual cry.
    if (p.cause !== 'sražení autem') sfxAt('crowd_panic', 0.7, p.x, p.z, 200, 4);
    chatter?.bang(p.x, p.z, 26);
    // Same rule as the hit above: a killing is only YOURS if your car did it,
    // or if you did it with your hands — and in that second case combat.js has
    // already raised 'zabiti' through onCrime, so charging again here would be
    // the double bill this hook was just fixed for.
    if (p.by && p.by === game.car) crimeLaw?.vehicleCasualty(p, true, game.car);
    ambulance?.request(p);
  };

  // ---- the city gets a voice (js/chatter.js + js/chatbubbles.js) ----
  // Constructed here rather than in the module because the renderer and the
  // brain are deliberately separate: chatter.js imports no three.js and can be
  // tested headless, so somebody has to introduce the two, and that somebody
  // is main.js — the same job it already does for traffic and the peds.
  chatBubbles = new ChatBubbles(scene);
  chatter = new Chatter(chatBubbles, { peds });
  if (cityLife.passengers) cityLife.passengers.chatter = chatter;
  const cs = getSettings();
  chatter.enabled = cs.chatter !== false;
  chatter.voiceOn = cs.chatVoice !== false;
  chatBubbles.enabled = cs.chatBubbles !== false;

  // Every existing and future source of panic — a rocket, a body on the road,
  // whatever weapons.js grows next — already funnels through peds.panic(), so
  // chaining it is one wire for all of them and none of those callers has to
  // learn that a speech module exists. Chaining, not replacing: the panic is
  // what makes people run, and losing it to a bubble would be a poor trade.
  const _pedPanic = peds.panic.bind(peds);
  const dogBite = damage => vitals.damage(damage,'pokousání psem');
  streetLife = new StreetLife(scene, { city, world, peds, playerCar:()=>game.car, dogTarget:{
    get x() { return game.car?.x ?? player.pos.x; },
    get z() { return game.car?.z ?? player.pos.z; },
    get y() { return player.y; },
    get gone() { return vitals.down() || (!game.car && !walkingNow()); },
    get bite() { return walkingNow() && !player.bike ? dogBite : null; },
  } });
  world.birds = streetLife.birds;
  // These drivers are outside the scheduled traffic seen by the crowd.
  world.birds.env.otherCars = visit => {
    if (police) for (const car of police.cars) visit(car);
    if (ambulance) for (const car of ambulance.cars) visit(car);
    if (net && ghosts) for (const car of ghosts.proxies()) visit(car);
  };
  if (regionId()==='cz') {
    world.forest = new ForestFloor(scene, world);
    world.smallWildlife = new SmallWildlife(scene,world,grass,MOBILE,()=>placeFinder?.places);
    world.wildlife = new Wildlife(scene,world,{
      send:row=>{ if (net) CityNetWS.sendEvent({type:'hunt',kind:'wildlife',row}); },
      crash(car,{pane,severity},own,name) {
        if (roomCars) roomCars.damage(car,pane);
        else world.carRepairs?.hit(car);
        if (own) {
          crash(Math.max(.12,severity));
          weapons.shake=Math.max(weapons.shake,severity*.66);
          ui_hint(name+' · Střet se zvěří'+(pane ? ' · Poškozené čelní sklo' : ''));
        } else sfxAt('hit_metal',.5*severity,car.x,car.z,65,.2,.65);
        if (!pane) return;
        const h=car.panes[pane.key].hits;
        const hit=h[h.length-1], point=new THREE.Vector3(...hit.p);
        car.mesh.localToWorld(point);
        footCombat.fx.impact({point,paneStage:h.length,material:'glass',
          direction:new THREE.Vector3(...hit.n).transformDirection(car.mesh.matrixWorld).negate()});
      },
    });
  }
  if (world.wildlife) {
    hunting=createHunting({world,scene,player,game,wallet,notify:ui_hint,visit:()=>pickupVisit,
      trunk:createHuntTrunk(),sale:createHuntSale(),
      stow() {
        footCombat?.select(0,player,input);
        input.cancelCombat();
        player._cit.actStop?.();
        player.aimLock=false;
      },
    });
  }
  // (the birds hear the same bang: every flock in earshot goes up)
  const scareAnimals = (x,z,r) => {
    world.wildlife?.scare(x,z,r);
    world.smallWildlife?.scare(x,z,r);
    marshAnimals?.scare(x,z,r);
  };
  peds.onBang = (x, z, r) => { chatter?.bang(x, z, r); streetLife?.scare(x, z, r); scareAnimals(x,z,r); };
  peds.panic = (x, z, r) => { _pedPanic(x, z, r); peds.onBang(x, z, r); };

  // Somebody leaned on the horn — traffic.js fires this from both of its honk
  // sites, and the player's own H key below goes through the same door, so a
  // pedestrian cannot tell whether it was you or an Octavia and reacts the
  // same either way. Which is the correct amount of intelligence for a man
  // who has just been startled on a pavement.
  traffic.onHonk = (x, z) => {
    chatter?.honk(x, z);
    scareAnimals(x,z,17);
    peds.reactions.event('horn',x,z,17);
  };

  // A car folding itself around a lamp post is the single best thing that can
  // happen to a bystander's day. crashDebris is vehicles.js's established
  // "tell the world something happened" sink (it is how the wreckage gets
  // spawned), so it is also where the gawping goes.
  //
  // It hangs off WORLD, the CityWorld streamer — not off `city`, which in this
  // function is the loaded map DATA and has no methods at all. Getting that
  // wrong is not subtle: it took the whole boot down with "Cannot read
  // properties of undefined (reading 'bind')" before the first frame.
  const _crashDebris = world.crashDebris.bind(world);
  world.crashDebris = (x, y, z, color, n, energy) => {
    _crashDebris(x, y, z, color, n, energy);
    if ((energy ?? 0) > 0.35) {
      chatter?.bang(x, z, 24);
      scareAnimals(x,z,24);
      peds.reactions.event('crash',x,z,24,y);
    }
  };
  clouds = new Clouds(scene, getSettings().cloudDist);
  // The world beyond the streamed chunks used to be bare sky, so from the air
  // the built area showed as a hard-edged square floating in blue. This apron
  // is a single huge quad at ground level in the fog's own colour: distance
  // fog paints it the same shade as the horizon haze, so the city now dissolves
  // into open country instead of stopping against nothing.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(60000, 60000),
    // lit, not basic: an unlit grey is a white sheet under the night exposure
    // wherever a chunk has not arrived yet (0xa9b19f lit is 0x8a9182 at noon)
    new THREE.MeshLambertMaterial({ color: 0xa9b19f, fog: true, depthWrite: false }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.6;      // under every road, kerb and water surface
  apron.renderOrder = -800;     // before the city, after the sky dome
  apron.frustumCulled = false;
  scene.add(apron);
  // Flying machines live at airports now, not on the station forecourt:
  // Pardubice (LKPD) and Václav Havel Prague (LKPR), each with a pad, a
  // helicopter and a pair of Gripens on the apron. airfield.js owns the where.
  ({ helis, fighters } = buildAirfields(scene, world));
  heli = helis[0] ?? null;
  // the pod shares the interior manager's dust pool: one set of sprites does
  // rocket smoke, blast plume and the dust off a collapsing floor alike
  rocketWrecks?.dispose();
  rocketWrecks=new RocketWrecks({game,player,world,scene,camera,climate,vehicles,traffic,helis,fighters,ghosts,
    obstacles:_crashList,settled:c=>roomCars?.park(c),
    damage:vitals.damage,release(c) {
      if (c===game.car) {
        leaveCar();
      } else if (c===game.jet) {
        if (c.spawnLife) roomCars?.park(c);
        game.jet=null;
        jetThrottle=0;
        fpView=false;
        $id('speedo').classList.add('hidden');
        player.beginExit();
      } else if (c===player.inCar) stepOutOfCar();
    }});
  weapons = new Weapons(scene, world, { dust: world.interiors.dust, wrecks:rocketWrecks, damage(c) {
    if (roomCars) roomCars.damage(c);
    else world.carRepairs?.hit(c);
  }});
  weapons.onDetonate((h) => cityLife?.trams?.blast(h.x, h.z, h.r));   // a tram hit or near a blast stops (js/trams.js)
  streaks = new SpeedStreaks(scene);
  skids = new SkidMarks(scene);
  // vehicles borrow the shared dust pool for exhaust + wreck smoke, and the
  // focus so only machines near the player breathe visible puffs
  vehicles.dust = world.interiors.dust;
  vehicles.smokeAmbient = lightPools.amb;

  loading.step('scene', 3, 4);
  await yieldToBrowser();
  placeFleets(city);
  // …and the other city's, the moment its tiles are all in (js/startplace.js)
  city.onTileLoaded?.(() => { if (_fleetDone.size < START_PLACES.length) placeFleets(city); });
  // …and every OTHER parking lot in the country: stalls that fill at night
  // and empty by mid-morning, streamed around the player (js/parkinglots.js)
  parkingLots = new ParkingLots(city, vehicles, world, parked);
  input.rpgMode = true;   // right-drag orbits the camera
  input.mouseLook = true; // locked pointer steers it too (settings can disable)
  // (ČÚZK photographs Czechia only: another region's ground is drawn from its classes)
  orthoMgr = region().ortho ? initOrtho(world.terrain) : null;   // the photo lies ON the ground now
  // The menu already loaded the preferences. Apply them to the new world.
  applySettings(getSettings());

  // warm up: build the spawn's neighbourhood before revealing the city.
  // Exceptions here used to vanish (setTimeout swallows them out of the
  // promise chain) and left the overlay spinning forever — route them out.
  // FULLY loaded, then play: every view cell built, terrain present and
  // conformed, queue quiet. The old 3×3 gate revealed the game with forty
  // cells still streaming, so the first minute of play was the loading
  // stutter. The failsafe cap stays (rim spawns can never conform), but at a
  // ceiling that means minutes, not the gate.
  let warmSteps = 0, checkingRoads = false;
  const batchSize = MOBILE ? 2 : 6;
  const transitBodies = !net && !raceChoice && regionId() === 'cz'
    && (career.freeOpening() || career.welcome()?.phase === 'film')
    ? ['bus', 'trolleybus'] : null;
  let prepareLoan = MOBILE && !net && !raceChoice && career.isFreePlay() && !arrival()?.carry?.flight;
  loading.step('scene');
  loading.phase('Načítám terén');
  // ...and the warm-up waits for them (4 s at most). Started at once, it took
  // the thread in long slices and every height map's arrival queued behind
  // one: measured 13 Nov 2026, sixteen 116 KB maps whose headers were in at
  // 2.3 s landed one a slice from 4.8 to 6.9 s, every chunk built before them
  // stood on guessed ground and was built again, and no earthworks could start.
  const rasters = [world.terrain, world.canopy, world.ground];
  await new Promise((resolve) => {
    const t0 = performance.now();
    const pending = () => rasters.reduce((n, r) => n + (r._pending?.size ?? 0), 0);
    const total = pending();
    const wait = () => {
      const remaining = pending();
      if (total) loading.step('terrain', total - remaining, total * 2);
      if (!remaining || performance.now() - t0 > 4000) resolve();
      else setTimeout(wait, 16);
    };
    wait();
  });
  if (!rasters.some(r => r._pending?.size)) loading.step('terrain', 1, 2);
  await world.prepareGround(player.pos, yieldToBrowser, fraction => {
    if (!rasters.some(r => r._pending?.size)) loading.step('terrain', 1 + fraction, 2);
  });
  loading.phase('Načítám okolí');
  await new Promise((resolve, reject) => {
    const warm = () => {
      try {
        const until = performance.now() + 10;
        for (let i = 0; i < batchSize; i++) {
          world.update(1 / 60, player.pos);
          warmSteps++;
          if (performance.now() >= until) break;
        }
        const backend = graphics.backend;
        backend?.draws.seats.warm(renderer, backend.textures, player._cit, traffic);
        // Use spare time in existing loading slices without advancing traffic.
        if (backend && performance.now() < until) {
          if (prepareLoan) {
            prepareLoan = false;
            warmCabin(LOAN_CAR);
          } else if (transitBodies?.length) warmTransitBody(transitBodies.shift());
        }
        const { built, total } = world.bootProgress(player.pos);
        loading.step('chunks', built, total);
        if (!rasters.some(r => r._pending?.size)) loading.step('terrain');
        if (built === total || checkingRoads) {
          if (!checkingRoads) loading.phase('Propojuji silnice');
          checkingRoads = true;
          const roads = roadProgress(world);
          if (roads) loading.step('roads', roads.ready, roads.total);
        }
        // Keep the full street and terrain checks. In Czechia even the
        // desktop survey can end mid-road, beyond the visible neighbourhood.
        const bounded = MOBILE || regionId() === 'be-liege' ||
          (region().czech && built === total && settledSurvey(world.terrain));
        if (world.readyFull(player.pos, bounded)) {
          loading.step('roads');
          resolve();
        } else if (warmSteps > 1500 * batchSize) resolve();
        else setTimeout(warm, 0); // setTimeout, not rAF — hidden tabs still boot
      } catch (err) { reject(err); }
    };
    warm();
  });

  loading.phase('Dokončuji scénu');
  // ---- fists, and the people who mind ----
  fightFx = new FightFx(scene);
  playerHit = createPlayerHitFeedback({ scene,
    skin: { group: () => player?.mesh, wound, clearWounds },
    enabled: () => game.mode==='play' && graphics.active==='webgpu' && graphics.inWorld &&
      !graphicsLost && !document.hidden && !fistsBusy() && !shopping() && !storyOver,
    audio: () => getSettings().volume > 0 && audioGraph(),
  });
  vitals.onRevive(playerHit.reset);
  fightHud = new FightHud(document);
  // Every source a fist can find somebody in: the crowd, and the driver thrown
  // out of a jacked car (each needs nearest() and hurt(); one without them is
  // skipped). Blows on the player come back through vitals.damage.
  // …and the officers out of a patrol car (js/copfists.js: hitting one is
  // 'napadeni_policisty', killing one 'zabiti_policisty'; police is built
  // just below, so the source asks for it when a fist looks)
  combat = new Combat({ peds, targets: [peds, carjack, cyclists, new CopTargets(() => police?.officers)], chatter, wallet,
    audio: { sfxAt }, vitals, fx: fightFx, hud: fightHud });
  footCombat = new FootCombat({ scene, world, combat, traffic, cars: rocket => _blastList(!rocket,rocket),
    report: (...args) => crimeLaw?.report(...args) });
  footCombat.onShot = () => police?.orders.fired();
  weapons.reportShotDamage = origin => footCombat.reportShotDamage(origin);
  traffic.driverReactions = new DriverReactions({traffic, player, peds, combat, chatter, carjack, parked,
    room:()=>roomCars, ready:()=>walkingNow() && !player.bike && !raceSession && !footCombat.armed,
    sound:(what,c)=>sfxAt(CAR_SFX[what][0],.72,c.x,c.z,45)});
  footCombat.launch = (origin,dir) => weapons.launch(origin,dir,player.inCar??game.car);
  if (regionId()==='cz') {
    world.antiStrike = antiStrike = createHall({scene, world, player, getNet:()=>net, input,
      walking:walkingNow, blocked:()=>vitals.down() || game.mode!=='play' || !!arrest || !!storyOver ||
        !!journey || !!meeting || !!heist, map:worldMap});
  }
  input.suspended = code => failureLocked() || !!trial?.loading || theftActivity?.busy || antiStrike?.open || !!raceArrival || !!cityReveal ||
    raceSession?.finished || welcome?.filming ||
    ((worldMap?.open || phone?.openingMap) && code !== 'KeyM' && code !== 'KeyP');
  footCombat.viewMuzzle = () => armFoot && firstPerson.indoor.muzzle(camera);
  traders = new StreetTraders({ shared: !!net, scene, world, player, wallet, input, hint: ui_hint,
    sound: { prepare: () => warmSounds(['paper_exchange']),
      play: () => handCue('paper_exchange', .84, 1, () => sfx('fight_swing_2', .2, .78)) },
    cars: () => _blastList(true),
    allowed: () => walkingNow() && !journey && !meeting && !heist && !visiting() && !spaceflight?.active });
  world.stores.traders = minimap.traders = worldMap.traders = traders;
  dealer = new Dealer({scene, world, player, foot:footCombat, map:worldMap, phone, tickets:ticketScreen,
    cars:() => _blastList(true).filter(c => c !== game.car && c !== player.inCar),
    input, walking:walkingNow,
    blocked:() => game.mode!=='play' || journey || meeting || heist || storyOver || arrest ||
      vitals.down() || spaceflight?.active || flightNow()?.cabinBusy || visiting()});
  if (net) {
    changes=new RoomChanges(net);
    world.repairs.connect(changes);
    rocketWrecks.connect(changes);
    shareInteriors(changes,world);
    shareResidents(changes,world,streetRoom);
    if (world.stores) Object.assign(world.stores,{peers:net.remotes,uid:net.uid});
    sharePeople(changes,peds,cyclists);
    chatter.share(streetRoom,traffic);
    bikes.room.share(changes);
    streetRoom.water=waterPlay.room=new BoatRoom(waterPlay,changes,streetRoom);
    roomCars=new RoomCars(changes,{game,player,traffic,ghosts,vehicles,parked,parkedFleet,handoff,helis,fighters,scene,world,driverless,
      cabin:()=>_cabinCar,doorSound:(what,c)=>sfxAt(CAR_SFX[what][0],.72,c.x,c.z,45)});
    if (cityLife?.kerb) cityLife.kerb.moved=roomCars.moved;
    parkingLots.moved=roomCars.moved;
    world.roomImpact=(driver,c)=>{ if (driver===game.car || driverless.active.has(driver)) roomCars.impact(c); };
    footCombat.emit=ev=>CityNetWS.sendEvent(ev);
    footCombat.pvp=new RoomPvp(net,footCombat,vitals,()=>game.mode==='play' && !antiStrike?.open && !visiting() && !shopping() &&
      !spaceflight?.active && !flightNow()?.cabinBusy && !trains?.riding && !storyOver);
    footCombat.pvp.feedback = playerHit;
    footCombat.sharedDamage=(c,pane)=>roomCars.damage(c,pane);
  }
  placement=new Placement({game,player,world,scene,vehicles,parked,ghosts,helis,fighters,canvas:renderer.domElement,
    bikes,cyclists,peds,waterPlay,trains,trams:cityLife?.trams,dealer,net,roomCars,solo:new Set(),
    yaw:()=>camYaw,hint:ui_hint,
    allowed:()=>isDevMode() && game.mode==='play' && !vitals.down() && !arrest && !storyOver &&
      !visiting() && !shopping() && !spaceflight?.active && !worldMap?.open && !dealer?.open &&
      !phone?.isOpen && !player.boarding && !player.exiting && !flightNow()?.cabinBusy});
  // the other players see your punches: the move goes to the room
  combat.onSwing((m) => { if (net) queueEvent('fist', { m }); });
  // A landed punch and a killing one are two different crimes, and combat.js
  // is the only thing that can tell them apart. Whether anybody minds is
  // js/crimelaw.js's: a punch only when police see it, a killing when they
  // see it or a witness rings in. `victim` says who it was, so he is never his
  // own witness, and a brawler who hits back (fightpeds p.brawl) is self-defence.
  combat.onCrime((kind, x, z, victim) => {
    crimeLaw?.report(kind, x, z, victim ?? null);
    // Shot witnesses already get the path of the bullet on both clients.
    if (footCombat.resolvingShot) peds.onBang(x, z, 18);
    else peds.panic(x, z, 18);
  });
  if (!relaxed) police = new Police({ traffic, vehicles, wanted, city: world, scene, cars: () => _blastList(true),
    say: (text, cue) => {
      const remove = lawToast(text, { icon: '🚓', kind: 'warn', ms: 3000, urgent: true });
      const stop = policeCue(cue, .95);
      return (replacing = false) => {
        if (!replacing && stop && stop === stopPoliceCue) silencePoliceCue();
        remove?.();
      };
    },
    onArrest: () => busted(), onTackle: () => tackled() });
  if (police) {
    police.gunfire.feedback = playerHit;
    police.gunfire.player = player;
    police.gunfire.onReport = (x,y,z,ex,ey,ez) => {
      peds.reactions.event('shot',x,z,30,y);
      peds.reactions.event('shot',ex,ez,8,ey);
    };
  }
  cannon = new TankCannon({weapons,gunfire:police?.gunfire,combat,player,peds,cars:()=>_blastList(false,true)});
  // (another region's own hospitals, js/regions.js: Pardubice is 7 800 km from Mahé)
  if (police?.officers) {
    police.officers.world = world;
    warmSounds(['atc_p12', 'rocket_launch', 'explosion_big', 'glass_break', 'body_fall']);
    warmSounds(['voice_police_stop', 'voice_police_stop_car', 'voice_police_last_warning',
      'voice_police_driver_stop', 'voice_police_driver_warning', 'voice_police_hands'], true);
  }
  ambulance = new Ambulance({ traffic, vehicles, city, scene, peds, say:ui_hint,
    hospital: region().hospitals?.[0] ?? HOSPITAL, hospitals: region().hospitals ?? HOSPITALS });
  if (!raceChoice) world.incidents = createIncidents({
    scene, world, traffic, vehicles, peds, police, wanted, ambulance, player, camera, climate,
    get relaxed() { return relaxed || soloPoliceOff; },
  });
  // Speeding past the police and running a red under their noses: one star
  // (Frank, 21 Nov 2026). It reads the traffic's edges and lights and writes
  // only your own heat.
  roadLaw = new RoadLaw({ traffic, police, wanted, toast: lawToast });
  lawHud = createLawHud(document);
  // …and every other crime: who saw it, who can phone (Frank, 25 Nov 2026,
  // "aby to fungovalo jako v GTAčku"). Witnesses are the pedestrians drawn
  // near the player and the drivers of cars around; a car's driver can still
  // phone while it has one (ai), anybody else while they are alive.
  const isCar = (w) => w && w.len !== undefined && w.wid !== undefined && typeof w.heading === 'number';
  if (!relaxed) witnessService = new CrimeLaw({
    wanted,
    vitals,                 // SEJMUT hangs up every pending call (the hospital settles the stars)
    toast: lawToast,
    policeAt: (x, z, r, y) => policeNear(x, z, r, traffic, police, y),
    alive: (w) => !!w && !w.dead && (!isCar(w) || crewPresent(w,w.ai)),
    witnesses: (x, z, r, victim, y) => {
      const out = [], los = police?.officers?.los;
      for (const p of peds?.peds ?? []) {
        if (p === victim || p.dead) continue;
        if (seesIncident(p,x,z,r,y,los)) out.push(p);
      }
      if (traffic) for (const c of traffic.cars) {
        if (!c.ai || c.driver?.dead || c === game.car) continue;
        if (seesIncident(c,x,z,r,y,los)) out.push(c);
      }
      return out;
    },
  });
  crimeLaw = soloPoliceOff ? null : witnessService;
  // The thrown-out driver run down by the car he was thrown out of: a crime
  // like any other, and if he is dead his own call never goes through.
  if (carjack) carjack.onRunOver = (r, killed) => crimeLaw?.vehicleCasualty(r, killed, game.car, r.y);

  // ---- the body, the wallet and the tank ----
  statusbar.init();
  if (net) roomAid=new RoomAid({
    net,player,vitals,service:ambulance,hospital,show:aidHud(),
    send:(uid,id)=>net.callAid(peerContext(),uid,id),
    revive() {
      player.endRagdoll();
      vitals.revive();
      statusbar.hideBanner();
      ui_hint('Záchranáři tě oživili');
    },
  });
  // SEJMUT. Deliberately NOT a game.mode change: main.js gates the whole
  // postprocess pass on mode === 'play' (see wantPost), so a 'wasted' mode
  // would switch off bloom, god rays and — at night — the emissive street
  // lamps, for the length of the death card. vitals.down() is a flag; the
  // world keeps running underneath it and only INPUT is taken away.
  let deathTimer, hospitalTiles;
  function cancelTransfer() {
    clearTimeout(deathTimer);
    hospitalTiles?.release();
    hospitalTiles = null;
  }
  vitals.onRevive(() => {
    cancelTransfer();
    resetPoliceSpeech();
    if (player.ragdoll?.fatal) player.endRagdoll();
  });
  vitals.onDown((cause) => {
    cancelTransfer();
    resetPoliceSpeech();
    finishHospitalExit();
    traders?.close();
    statusbar.banner('SEJMUT', 'wasted');
    // Shot on his knees: the death owns him, not the arrest (js/arrest-card.js).
    // Cancel even an in-flight station transfer before choosing the hospital.
    dropArrest();
    // Let go of whatever you were in first. Writing player.pos while inCar is
    // still set is undone on the next frame — player.js mirrors the vehicle's
    // position onto you every step — and the car would go on being driven.
    if (game.car) releaseDriver(game.car);
    if (game.heli) { claimHeli(game.heli,false); game.heli=null; }
    if (game.jet) {
      game.jet.throttle = jetThrottle = 0;
      if (game.jet.spawnLife) roomCars?.park(game.jet);
      game.jet=null;
    }
    if (player.bike) bikes.leave();
    waterPlay.reset();
    const shop=world.stores?.here?.full?.shop;
    if (shop?.seat) shop.seat=null;
    trains?.eject();
    if (player.inCar) { camYaw = player.inCar.heading + 1.15; camInit = false; }
    player.die(world);
    fpView = false;
    fpHideSelf(false);
    $id('speedo').classList.add('hidden');
    hideCarName();
    if (raceSession?.onDown) {
      // The organizer uses a disposable career. Show the death, then
      // return to the saved character without a hospital trip in the race.
      const failedMission = raceChoice?.organizerBet?.mission && !raceSession.locked;
      raceSession.onDown();
      if (failedMission) cancelArrival();
      else deathTimer = setTimeout(cancelArrival, 2200);
      return;
    }
    // The failed chapter owns this return, including deaths under its veil.
    // (js/story-over.js deathGoesTo: a replay's black card is the campaign too,
    // though the save still says 'done' and part two is not made before it lifts)
    const inStory = () => deathGoesTo({ chapter: career.activeStory(), journeys: !!startJourney, heist: !!heist, card: !!storyOver }) === 'story';
    if (inStory()) {
      if (game.mode === 'play' && vitals.down()) failStory('death');
      return;
    }
    if (roomAid && !visiting() && !spaceflight?.active) {
      roomAid.down();
      statusbar.banner('SEJMUT');
      return;
    }
    deathTimer = setTimeout(() => {
      cancelTransfer();
      if (game.mode !== 'play') return;
      // a campaign that came up meanwhile has its own way back: no bed, no fee
      if (inStory()) { if (vitals.down()) failStory('death'); return; }
      hospital();
    }, 4000);
    // Schedule the transfer first. Speculative work must never strand a patient.
    hospitalTiles = prefetchHospital(world, nearestHospital(player.pos.x, player.pos.z));
  });

  function hospital() {
    if (!vitals.down()) return;
    player.endRagdoll();
    const destination = nearestHospital(player.pos.x, player.pos.z);
    if (!raceChoice && !raceSession && !raceArrival && !welcome?.filming && !antiStrike?.open &&
        !visiting() && !spaceflight?.active && !game.heli && !waterPlay.active) {
      startHospitalExit(destination);
    }
    // Revive listeners need the safe end of the walk.
    const hosp = hospitalExit?.outside ?? destination;
    if (hospitalExit) camYaw = player.heading = hospitalExit.heading;
    player.pos.x = hosp.x;
    player.pos.z = hosp.z;
    player.y = world?.terrain?.heightAt?.(hosp.x, hosp.z) ?? player.y;
    // A failed payment must never keep someone dead.
    wallet.pay(PRICE.hospital.fee, 'nemocnice');
    vitals.revive();
    const parking = hospitalExit?.parking;
    freeCar?.request(parking ?? player.pos, parking?.heading ?? player.heading);
    footCombat.arms.refill();
    statusbar.hideBanner();
    camInit = false;
  }

  const chapter = career.activeStory();
  if (chapter && chapter !== 'done') {
    await journeyFactory();
    if (chapter !== 'forecourt') journey = startJourney(chapter);
  }
  // An on-foot camera can opt out of the solo loan, including respawns.
  const skipLoan = isDevMode() && new URLSearchParams(location.search).get('loanCar') === 'off';
  if (career.isFreePlay() && !raceChoice && !skipLoan) {
    freeCar = new FreeCar(world, vehicles, parked);
    // An arriving flight puts the player aboard the aircraft.
    if (!arrival()?.carry?.flight && (!testTrip || testTrip.returning) && !restoreLoan(freeCar, memoryLoan) &&
        !career.returningFromMission()) {
      const beside = (regionId() === 'be-liege' || regionId() === 'us-cape') && !sp.saved ? -Math.PI / 2 : 0;
      freeCar.request(player.pos, player.heading + beside);
    }
  }
  if (net && (!arrival() || arrival()?.carry?.resume) && net.remotes.size) {
    // At a busy spawn, stand alongside a waiting player.
    const taken = (x,z) => [...net.remotes.values()].some(p => (p.x-x)**2+(p.z-z)**2 < 1.15**2);
    if (taken(player.pos.x,player.pos.z)) {
      for (const offset of [1.7,-1.7,3.4,-3.4]) {
        const spot = { ...player.pos };
        spot.x += offset*Math.cos(player.heading);
        spot.z -= offset*Math.sin(player.heading);
        if (world.collide(spot,0.42) || taken(spot.x,spot.z)) continue;
        Object.assign(player.pos,spot);
        break;
      }
    }
  }
  career.attach(careerHost());
  if (welcomeModules) welcome = mountWelcome();
  const raceReady = raceChoice && (await raceBuses) && raceChoice.mapReady && !legacy;
  if (MOBILE && !graphics.backend && getSettings().graphicsApi === 'webgpu') loading.phase('Čekám na WebGPU');
  await graphicsReady;
  if (!raceChoice && graphics.backend) {
    const pursuit = !net && !relaxed && police ? new AmbientPursuit({
      traffic, scene, world, player, wanted, police, peds,
      voiceEnabled: () => getSettings().chatVoice !== false && getSettings().volume > 0,
    }) : null;
    streetDispatch = new StreetDispatch({ traffic, ambulance, pursuit, multiplayer: !!net });
  }
  if (!relaxed && !raceChoice && graphics.backend) {
    const { createCarTheft } = await import('./theft/index.js');
    theftActivity = createCarTheft({
      world, player, dealer, phone, phoneHome, map:worldMap, bag:world.stores.bag,
      net, vehicles, parkedFleet, driverless, roomCars, changes,
      owned:career.ownedVehicle, driving:()=>game.car, parked:()=>parked,
      loan:()=>freeCar?.car, claimed:parkClaimedByPeer,
      cargo:c=>hunting?.cargo(c), hasCargo:c=>!!hunting?.cargo(c),
      leaveCar:c=>{ if (game.car === c) leaveCar(false); },
      law:()=>crimeLaw, police:()=>police, peds:()=>peds,
      enabled:()=>graphics.active === 'webgpu' && game.mode === 'play' && !relaxed &&
        !raceChoice && !raceSession && !journey && !meeting && !heist && !fistsTaken() &&
        !spaceflight?.active && !visiting() && !pickupVisit && !antiStrike?.open,
      ready:()=>!graphicsLost && !phone?.isOpen && !worldMap?.open && !dealer.open &&
        !traders?.exchange && !shopping() && !placement?.view && !hunting?.handsBusy,
      health:()=>vitals.hp()+vitals.armour(), turn:turnIgnition, carName:vehicleName,
      notify(text) {
        if (theftActivity?.busy) policeToast(text,{kind:'warn',ms:3400,urgent:true});
        else ui_hint(text);
      },
      orientation(open) {
        document.body.classList.toggle('car-puzzle',open);
        carPuzzleOrientation(open);
      },
      resetInput() {
        ignitionKey.cancel();
        input.keys.clear();
        input.cancelCombat();
        input.takeDrag();
        input.takeWheel();
        player.aimLock = false;
        hintT = 0;
      },
    });
  }
  loading.step('ready');
  loading.phase('Vykresluji první snímek');
  await paintBeforeWork();
  game.mode = 'play';
  if (testTrip) {
    if (testTrip.returning) driveSession().arriveAtStore(testTrip.origin);
    else {
      const error = !graphics.backend || driveSession().begin(testTrip);
      if (error) {
        const {origin,checkpoint}=testTrip;
        enterRegion(origin.region,origin,{testDrive:{returning:true,origin,checkpoint}});
        return;
      }
    }
  }
  if (raceChoice?.live) {
    // The device is selected at boot, but only the first submitted world
    // frame establishes which renderer actually drew the grid.
    const until=performance.now()+15000;
    while (graphics.active!=='webgpu' && performance.now()<until)
      await new Promise(resolve=>requestAnimationFrame(resolve));
    if (!raceReady || graphics.active!=='webgpu' || !validMatch(raceChoice.live)) return cancelArrival();
  }
  if (raceChoice) activateRace(raceReady);
  else if (career.freeOpening() !== 'replay') offerDuels();
  ambientStart();
  if (!arrival() || arrival()?.carry?.resume) roomAid?.resume();
  // builds pace themselves from here on — during boot the queue must drain
  // flat out; in play each build is sliced over frames, so the cooldown only
  // spaces chunk starts (breathing room, not hitch-hiding)
  world.buildCooldownMs = 60;
  if (MOBILE) touchControls = installTouch({
    hud: $id('hud'), canvas: renderer.domElement, input, ignition: ignitionKey, releaseHorn: siren.release, arms: footCombat.arms,
    canSkipTrain: () => express?.canSkip(),
    // Touch checks the panel flag itself so a call can keep the steering pad.
    blocked: () => failureLocked() || graphicsLost || antiStrike?.open || worldMap?.open || visiting() || shopping() || spaceflight?.active
      || document.body.classList.contains('story-cinema') || raceArrival || cityReveal || raceSession?.finished || storyOver || arrest,
  });
  $id('hud').classList.remove('hidden');
  // The cover stays in place until the first city frame is actually drawn.
  revealWorld = true;
}

let revealWorld = false;
const firstFrame = mobileStart ?? new FirstFrame(window);
function reveal() {
  revealWorld = false;
  career.revealMemoryReturn();
  if (history.state?.organizerCancelled) {
    const {organizerCancelled,...rest}=history.state;
    try { history.replaceState(rest,''); } catch {}
    ui.toast('Závod přerušila technická chyba. Sázka se neodečetla.', 'error');
  }
  if (beginCityReveal && graphics.active==='webgpu') {
    try {
      cityReveal=beginCityReveal({scene,world,game,camera,player});
      if (cityReveal) clearRaceControls();
    } catch (error) { console.warn('[Dubina] Kamera návratu',error); }
    beginCityReveal=null;
  }
  loading.complete(nativeDisplay?.onPresented);
  firstFrame.frame = null;
}

// ---------- main loop ----------
// rAF normally; a hidden tab suspends rAF entirely AND clamps timers to 1 Hz,
// so the interval fallback covers the real elapsed time in stable 50 ms
// sub-steps (max 1 s per fire) — the sim keeps true pace while hidden (day
// clock, traffic, automated tests; same reason the Woods co-op runs a worker
// clock for hidden partners).
// Keep the background network tick running even when the document is hidden.
const clock = THREE.Timer ? new THREE.Timer() : new THREE.Clock();
if (MOBILE) document.addEventListener('atc:orientation', () => {
  clearRaceControls();
  input.takeZoomHome();
  ignitionKey.cancel();
  if (clock.reset) clock.reset();
  else clock.getDelta();
});
// the interval steps in whenever rAF is not running — hidden tab, or any
// future stall of the rAF chain (belt and braces: a dead loop was once a
// silent black screen)
let _lastRaf = 0;
if (!nativeDisplay) setInterval(() => {
  if (MOBILE) {
    if (document.hidden && net) tick('interval');
  } else if (document.hidden || performance.now() - _lastRaf > 500) tick('interval');
}, 66);

// A dead game must never be a silent black screen: the first exception the
// loop throws goes ON the screen (and the console), so "nefunguje to" always
// comes with the actual error text.
let _fatalShown = false;
function showFatal(err) {
  clearFailure();
  if (nativeDisplay) throw err;
  console.error(err);
  if (_fatalShown) return;
  _fatalShown = true;
  mobileStart?.fail(err);
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99;background:#7a1f1f;'
    + 'color:#ffe;padding:10px 16px;font:13px/1.5 monospace;white-space:pre-wrap';
  d.textContent = '⚠ ' + (err?.stack?.split('\n').slice(0, 3).join('\n') ?? String(err));
  document.body.appendChild(d);
}

// CAREFUL: requestAnimationFrame passes a TIMESTAMP to its callback. The
// interval marker must therefore be a sentinel string compared explicitly —
// treating "truthy first argument" as "came from the interval" killed the
// rAF chain after one frame (rAF's own timestamp is truthy), which showed
// up as a single frozen frame on every visible tab while hidden-tab test
// harnesses (living off the interval path) kept passing.
function tick(src) {
  const fromInterval = src === 'interval';
  let restoreOpeningCamera;
  if (!fromInterval) {
    _lastRaf = performance.now();
    graphics.schedule(tick);
  }
  try {
    if (!failureLocked()) ignitionKey.check();
    clock.update?.();
    const elapsed = clock.getDelta();
    if (heistHost.rideAudio && (needsLandscape || graphicsLost || game.mode !== 'play' ||
        pickupVisit || antiStrike?.match?.active || spaceflight?.active || visiting()))
      heistHost.rideAudio.pause();
    // Keep the frame chain alive. Only a connected city needs to keep
    // exchanging state while the controls are unavailable.
    if (needsLandscape && !net) return;
    if (MOBILE && graphics.backend?.openingUploads && !graphics.backend.openingUploads.video && !net) {
      if (fromInterval || document.hidden || graphicsLost) return;
      try { graphics.backend.pumpOpening(); }
      catch (error) { graphics.fail(error); }
      return;
    }
    if (!soloPoliceOff && (policeRadio.active || (police && wanted.stars()))) {
      const s = getSettings();
      const audible = s.volume > 0 && s.chatVoice !== false && !document.hidden && !graphicsLost &&
        game.mode === 'play' && !relaxed && !storyOver && !vitals.down() && !hospitalExit && !pickupVisit &&
        !antiStrike?.match?.active && !spaceflight?.active && !visiting();
      policeRadio.update(wanted, _wntCtx, audible, !!arrest);
    }
    if (graphicsLost || document.hidden || game.mode!=='play' || pickupVisit ||
        antiStrike?.match?.active || spaceflight?.active || visiting() || graphics.active!=='webgpu') {
      lawnSpray.stop();
      cropRustle.stop();
      if (streetDispatch?.active) streetDispatch.stop();
    }
    if (raceLeaving) return;
    if (raceChoice?.organizerBet && (graphicsLost || graphics.active!=='webgpu'))
      return cancelArrival(Error('Přerušené vykreslování závodu.'));
    if (graphicsLost && !net) { playerHit?.reset(); soundscapes.stop(); return; }
    if (raceChoice?.organizerBet && (document.hidden || fromInterval)) return;
    if (placement?.view && (!placement.ctx.allowed() || document.body.dataset.panelOpen)) placement.cancel();
    if (!failureLocked() && game.mode==='play' && world?.repairs && player) {
      world.carRepairs?.update(world.repairs.clock());
      world.repairs.tick(player.pos,net?.remotes);
    }
    if (placement?.ctx.solo.size) tickSolo(placement.ctx);
    if (shopping()) checkShop();
    if (game.mode !== 'play' || spaceflight?.active || visiting() || shopping() || pickupVisit) traders?.close();
    if (roomCars && (visiting() || spaceflight?.active || pickupVisit)) {
      changes?.tick();
      roomCars.tick(elapsed);
    }
    // A visible race can wake up on the fallback timer after a loading
    // hitch. Don't drive a full second with the controls from the last frame.
    const catchUp = fromInterval && (!raceSession || document.hidden);
    let remaining = Math.min(elapsed, catchUp ? 1.0 : 0.05);
    graphics.world(game.mode === 'play' && !antiStrike?.match?.active && !spaceflight?.active && !visiting(),
      antiStrike?.match?.renderer);
    if (!graphics.inWorld) quality.frame(null);
    if (!graphics.inWorld) clearMudLens();
    if (!graphics.inWorld) playerHit?.reset();
    if (pickupVisit) {
      if (graphics.inWorld && graphics.active==='webgpu' && !graphicsLost && !vitals.down() && !arrest) {
        rainAudio(0,false);
        soundscapes.stop();
        if (net) updatePeers(remaining);
        if (fromInterval || document.hidden) return;
        // The street simulation is paused, but the counter can pay the player.
        statusbar.update(remaining);
        if (pickupVisit.step(remaining,camera.aspect) && graphics.render({
          scene:pickupVisit.scene,camera:pickupVisit.camera,renderer,sky,climate,settings:getSettings(),
          lightPools,world,grade:gradeFor(0,0),blur:0,flare:0,vertical:1,
        })) return;
      }
      pickupVisit.dispose();
      pickupVisit=null;
    }
    if (antiStrike?.match?.active || spaceflight?.active || visiting()) rainAudio(0, false);
    if (game.mode!=='play' || antiStrike?.match?.active || spaceflight?.active || visiting()) soundscapes.stop();
    if (antiStrike?.match?.active) {
      roomCars?.tick(elapsed);
      if (net) updatePeers(remaining);
      antiStrike.update(Math.min(elapsed,.1));
      return;
    }
    if (spaceflight?.active) {
      // Keep the walkable position for saves and peers. Flight has its own metre frame.
      if (net) updatePeers(remaining);
      if (!fromInterval && !document.hidden) {
        display.frame(src, getSettings().showFps, false);
        spaceflight.frame(Math.min(elapsed, .1));
      }
      return;
    }
    if (visiting()) {
      // Keep publishing the street pose. Private actors never enter the city graph.
      if (net) updatePeers(remaining);
      if (!fromInterval && !document.hidden) visitFrame(Math.min(elapsed, .1));
      return;
    }
    const busy = game.mode === 'play' && !fromInterval && shadowPressure(remaining);
    // Keep the simulation running but don't queue duplicate, covered
    // pictures behind a cold mobile device's first submission.
    const deferUploads = (fromInterval || (MOBILE && $id('enter-overlay'))) &&
      graphics.inWorld && graphics.backend?.pending?.length > 0;
    // The failure shot uses real frame time. Never feed an interval's
    // accumulated second to the slow-motion clock or the restored city.
    const visible = !fromInterval && !document.hidden && !needsLandscape;
    // Let the film use the completed city submission before another draw
    // can replace the prepared view with the player's street camera.
    if (visible && revealWorld && welcome?.filming && mobileStart?.frame?.done && !mobileStart.opening)
      mobileStart.canReveal(graphics,true,loading.phase);
    // Keep the prepared station still behind the decoder. The visible
    // world and its simulation resume together on the first live frame.
    if (!net && welcome?.waitingForReel && (mobileStart?.opening || !revealWorld)) {
      if (visible && revealWorld && !graphicsLost && mobileStart.picture(graphics,true)) reveal();
      return;
    }
    const scale = net ? 1 : visible ? failureFrame(Math.min(elapsed,.1)) :
      failureLocked() || failureSpeed()<1 ? 0 : 1;
    remaining *= scale;
    while (remaining > 0) {
      const dt = Math.min(remaining, 0.05);
      remaining -= dt;
      if (failureLocked()) break;
      // Held film locations still need the regular aerial photo strips
      // before the cut on presets that use them.
      stepGame(dt, visible ? Math.min(elapsed,.5)*scale : 0,
        deferUploads || (MOBILE && welcome?.coversWorld && !world?._streamHold), dt/scale);
    }
    if (visible && !net) showFailureMotion();
    playerHit?.update(Math.min(elapsed,.05), camera);
    // Timer ticks simulate the city but skip the film's camera pass.
    // Keep the last film frame on screen during a stall.
    if (hospitalExit?.waiting || ((fromInterval || document.hidden) && (raceArrival || welcome?.filming || hospitalExit))) return;
    // No world frame is needed behind the opaque loading screen.
    if (game.mode === 'boot' || (MOBILE && (document.hidden || graphicsLost))) return;
    // A timer tick during a slow load must not render the saved street
    // in one go before the visible frame can stage its uploads.
    if (fromInterval && mobileStart?.savedView && revealWorld && !net) return;
    // render ONCE per fire, after every sub-step — rendering inside the
    // sub-step loop turned a throttled hidden tab into 20 draws per second of
    // covered time and froze the main thread solid
    // The post stack is why night lights read as LIGHT: bloom thresholds at
    // linear 1.0 ("brighter than white") and the lamp/headlight materials are
    // deliberately overbright (and toneMapped:false, so ACES can't squash them
    // back under the bar). Without this pass emissive is just a pale box.
    // God rays ride the same pass at dawn and dusk.
    const gs = getSettings();
    const sampling = graphics.active === 'webgpu' && !fromInterval && !document.hidden && !graphicsLost && !failureLocked()
      && !fistsBusy() && !fistsTaken() && !anyPanelOpen() && !phone?.isOpen && !dealer?.open
      && !shopping() && !traders?.exchange && !placement?.view && !raceSession?.locked
      && !raceSession?.spectatorFocus && !document.body.classList.contains('story-cinema') && !$id('enter-overlay');
    display.frame(game.mode === 'play' && !document.hidden ? src : null, gs.showFps, sampling);
    if (!sampling) quality.frame(null);
    // Keep simulating the city. Skip the occluded street pass only after
    // the eye has crossed the threshold, never detach either canvas.
    if (shopFillsView()) {
      if (!document.hidden) drawShop(graphics.active === 'webgpu');
      return;
    }
    // The fallback timer has already advanced the simulation and peers.
    // It must not bypass the GPU wait installed by graphics.schedule().
    // Keep simulation and media clocks running. Check after stepGame so
    // a finished or interrupted video returns to a live draw on this tick.
    if (deferUploads) return;
    if (MOBILE && welcome?.coversWorld) {
      const backend = graphics.backend;
      if (visible && backend && !net) {
        try {
          if (backend.openingUploads) backend.pumpOpening();
          else {
            restoreOpeningCamera = welcome.primeCut();
            if (restoreOpeningCamera)
              backend.stageOpening({renderer,scene,camera,sky,settings:gs,climate,lightPools,player,world},true);
          }
        } catch (error) { graphics.fail(error); }
      }
      return;
    }
    // A skip, a failed decoder or a slow device can end the cover early.
    // The live draw will populate any remaining entries through the cache.
    if (MOBILE && graphics.backend?.openingUploads?.video) graphics.backend.openingUploads = null;
    if (visible && revealWorld && (mobileStart || welcome?.waitingForReel) && !mobileStart?.opening && graphics.backend &&
        welcome?.filming && career.welcomeReady()) restoreOpeningCamera = welcome.primeOpening();
    const sceneDt = elapsed * failureSpeed();
    if (game.mode === 'play' && !fromInterval && !document.hidden)
      wetlands?.update(camera.position, gs, climate, performance.now(), waterPlay?.boats);
    if (game.mode === 'play' && !fromInterval && !document.hidden)
      waterPlay?.pond.marsh.update(waterPlay, wetlands, graphics.active === 'webgpu' ? camera : null, gs, climate, sky, sceneDt);
    if (game.mode === 'play' && !fromInterval && !document.hidden && graphics.active === 'webgpu') {
      if (premiumRuntime && !graphicsLost && !failureLocked()) premiumRuntime.step(Math.min(elapsed, .05)*scale);
      const night=sky?.nightK ?? 0;
      marshAnimals?.update(camera.position,climate,night,sceneDt,player?.pos,game.car,peds.cars,waterPlay);
      world.smallWildlife?.update(sceneDt,{x:player.pos.x,y:player.y,z:player.pos.z},game.car,peds.cars,gs,climate,night);
    } else if (graphics.active !== 'webgpu') {
      marshAnimals?.dispose();
      world?.smallWildlife?.dispose();
    }
    if (balloons && game.mode === 'play' && !fromInterval && !document.hidden) {
      if (graphics.active === 'webgpu' && !welcome?.filming && !storyClock.active && !raceChoice)
        balloons.update(camera.position, world.terrain, climate, skyTod(), climateTimeMs(), sceneDt);
      else balloons.dispose();
    }
    if (streetQuality(gs) && game.mode === 'play' && !fromInterval && !document.hidden) {
      const frame = {
        scene, world, player, camera, sky, renderer, peds, trees, grass, traffic, game, settings: gs, climate,
        dt: Math.min(sceneDt, .05), now: performance.now(),
      };
      for (const local of localDetails) local.update(frame);
    }
    // motion blur lives in the composite pass, so it needs the post path up —
    // without it in this test, switching bloom AND rays off silently killed the
    // blur too, with the toggle still reading "on"
    const wantPost = game.mode === 'play'
      && (gs.bloom !== false || gs.rays !== false || gs.mblur !== false
        || gs.flare !== false || gs.ao !== false);
    updateSeated(Math.min(sceneDt, .05), camera);
    renderer.shadowMap.autoUpdate = false;                  // moon shadows at half rate: js/shadowpace.js
    renderer.shadowMap.needsUpdate = shadowDue(gs, sky?.nightK ?? 0, climate.cloud, busy);
    // people whose shadow cannot reach the view cast none (js/citizen.js); this is
    // the radius round the camera inside which everyone still casts
    if (renderer.shadowMap.needsUpdate) cullPeopleShadows(camera, gs.shadowRes >= 4096 ? 60 : 45, scene.userData.shadowSlope);
    traders?.vision.begin(renderer, scene, camera, player);
    if (game.mode === 'play' && sky) eyeExposure.begin(renderer, sky, world, camera, elapsed);
    // A returning character uses the actual street camera. The loading
    // cover still waits for the full draw and its completed submission.
    const savedView = mobileStart?.savedView && revealWorld && visible && !welcome?.filming &&
      graphics.inWorld && graphics.backend && !mobileStart.frame;
    if ((restoreOpeningCamera || savedView) && mobileStart && !net) {
      try {
        if (graphics.backend.stageOpening({renderer,scene,camera,sky,settings:gs,climate,lightPools,player,world})) {
          loading.phase(savedView ? 'Připravuji okolí postavy' : 'Připravuji záběr nádraží');
          return;
        }
      } catch (error) { return graphics.fail(error); }
    }
    const drawn = graphics.inWorld && graphics.backend && graphics.render({
      renderer, scene, camera: projectionCamera(camera,antiStrike?.tickets), sky, settings: gs, climate, lightPools, player,
      opening: !!welcome?.filming,
      world, canopy: trees?.canopyPatch(), crownAtlas: trees?.crownAtlas,
      grade: gradeFor(sky.warm ?? 0, sky.nightK ?? 0),
      blur: gs.mblur === false ? 0 : motionBlurAmount(),
      vertical: (game.jet ? MB_ANISO_JET : MB_ANISO_GROUND)[1],
      flare: gs.flare === false ? 0 : flareAmount(),
    });
    if (nativeDisplay && !drawn) throw new Error('Native display requires WebGPU');
    if (MOBILE && graphicsLost) return;
    cropRustle.update(drawn && !document.hidden && gs.volume>0 && player?.inCar,
      graphics.backend?.crops,world?.terrain,camera);
    if (!drawn) setCoverage(renderer, wantPost ? 4 : null);
    if (!drawn && wantPost) {
      postfx ??= new PostFX(renderer);
      // the A/B (js/lookab.js): the old post stack draws the frame instead
      // while it is switched in, with the same options
      const pf = !LOOK_AB.post && LOOK_AB.legacy ? LOOK_AB.legacy : postfx;
      pf.setSize(renderer.domElement.width, renderer.domElement.height);
      let rays = null;
      if (gs.rays !== false && sky?.sunDir) {
        // sky.sunI, not sky.sun.intensity: after dark that one light is the
        // MOON, and shafts toward a sun that set three hours ago are a bug
        const dayK = Math.min(1, Math.max(0, (sky.sunI ?? 0) / 1.4));
        // Shafts belong to a LOW sun. At noon the origin is pinned to the top
        // edge of the frame and full strength laid a milky sheet over every
        // tree crown under it, so the high sun gets a third and the golden
        // hour (sky.warm, 0 at noon and 1 on the horizon) gets all of it.
        // Above the golden hour (sky.warm under 0.06, the sun higher than about
        // 25 degrees) the shafts are worth nothing and the pass is skipped:
        // strength 0 still hands postfx the sun's direction, so the lens flare
        // keeps tracking it. `full` is the strength without that gate: the
        // old stack (dev/postfx-legacy.js) draws with it, as it always did.
        const warm = sky.warm ?? 0;
        const low = 0.32 + 0.68 * warm;
        const gate = Math.min(1, Math.max(0, (warm - 0.06) / 0.14));
        const full = dayK * 0.7 * low;
        if (dayK > 0.02) rays = { dir: sky.sunDir, color: sky.sunColor, strength: full * gate, full };
      }
      // SSAO was fully built, plumbed through the composite — and hard-coded
      // OFF at this one call site, which is why "ambient occlusion nefunguje".
      pf.render(scene, camera, { ssao: gs.ao !== false, bloom: gs.bloom !== false, rays, canopy: trees?.shade() ?? null,
        contactSky: gs.shadows ? sky : null,
        water: world?.mats.water, sea: regionSea?.mesh.material,
        lamps: lightPools,   // street light: baked to a map, applied in the composite (js/lampmap.js)
        // The composite does `ao = max(mix(1, ao, aoStrength), aoFloor)`, so
        // aoStrength IS the deepest darkening the effect can ever reach: at
        // 0.34 a fully occluded pixel came out at 0.66 — two thirds bright,
        // which is why the setting looked like it did nothing. 0.82 against a
        // 0.20 floor lets a real corner go dark while the floor still stops
        // the gouging that made the first AO pass look like dirt. The wider
        // radius is what puts shade under a car and along a kerb rather than
        // only in the last few centimetres of a crease.
        aoStrength: 0.82, aoFloor: 0.20, aoRadius: 2.4,
        pistolFocus: armFoot ? firstPerson.indoor.pistolFocus : 0,
        focusDt: elapsed,
        motionBlur: gs.mblur === false ? 0 : motionBlurAmount(),
        blurAniso: game.jet ? MB_ANISO_JET : MB_ANISO_GROUND,
        flare: gs.flare === false ? 0 : flareAmount(),
        grade: sky ? gradeFor(sky.warm ?? 0, sky.nightK ?? 0) : null });
    } else if (!drawn) {
      renderer.render(scene, camera);
    }
    if (trial?.loading && !fromInterval && !document.hidden && !needsLandscape)
      trial.present(graphics,drawn);
    const arrival = hospitalExit?.load;
    if (arrival && !arrival.revealed && !fromInterval && !document.hidden && !needsLandscape) {
      arrival.present(graphics, drawn);
      if (arrival.revealed) {
        hospitalExit.screen.classList.add('arriving');
        hospitalExit.screen.lastElementChild.hidden = false;
      }
    }
    if (drawn && welcome?.filming && !document.hidden && !fromInterval && (mobileStart?.opening || !$id('enter-overlay'))) {
      if (nativeDisplay?.onPresented) nativeDisplay.onPresented(() => welcome?.presented());
      else welcome.presented();
    }
    if (revealWorld && game.mode === 'play' && !document.hidden && !fromInterval) {
      const ready = !drawn ? !graphics.backend : mobileStart
        ? mobileStart.canReveal(graphics,welcome?.filming,loading.phase) : firstFrame.ready(graphics);
      if (ready) reveal();
    }
    if (drawn && !revealWorld && !premiumRuntime && !welcome?.filming &&
        !raceChoice && !document.hidden && !fromInterval && graphics.active === 'webgpu' &&
        (net || career.isFreePlay()) && career.freeOpening() !== 'replay') {
      startPremium();
    }
    if (sampling && drawn) quality.frame(src);
    if (shopping()) drawShop(!!drawn);
    fightHud?.update(camera, combat?.now ?? 0, !!combat?.stance);
  } catch (err) {
    if (raceArrival || raceChoice?.organizerBet) cancelArrival(err);
    else showFatal(err);
  } finally {
    restoreOpeningCamera?.();
    eyeExposure.end(renderer);
    traders?.vision.finish();
  }
}

// Estimated engine load for traffic cars. Player audio uses the actual drive input.
function engineLoad(car, gas) {
  if ((car.damage ?? 0) >= 1) return 0;
  const s = car.speed ?? 0;
  if (gas > 0) return s < -0.05 ? 0 : Math.min(1, gas);
  if (gas < 0) return s > 0.05 ? 0 : Math.min(1, -gas);
  return 0;
}

// Once a running car leaves the traffic schedule, keep it audible during
// the walk to the door and after a handover. A seat owns the close voice.
function nearbyMotor(c, ears) {
  if (c?.ignition !== 'running' || c === ears || c.damage >= 1 || !c.mesh?.visible || c.quiet > 2) return;
  const dx = c.x - ears.x, dz = c.z - ears.z;
  if (dx * dx + dz * dz < VOICE_SCAN2) {
    const moving = c.proxy || driverless.active.has(c) || c.remoteCoast;
    _voiceCars.push({ id: c._id ?? c.uid ?? c, kind: c.armourDrive?.engine ?? c.kind, x: c.x, z: c.z,
      speed: moving ? Math.abs(c.speed) : 0, load: moving ? c.driveLoad ?? 0 : 0 });
  }
}

// Through the windscreen. Lets go of the car exactly as the E key does (the
// same handover lines), then throws the body: the glass is billed now and the
// landing when it happens, both through vitals.damage, so a fatal one ends in
// the ordinary SEJMUT path with the body lying where it came down.
function ejectDriver(c) {
  const v = Math.hypot(c.impactVx ?? 0, c.impactVz ?? 0);
  releaseDriver(c);
  sfx('glass_break', 1.0);
  world.crashDebris?.(c.x - Math.sin(c.heading) * c.len * 0.2, (c.y ?? 0) + 1.0,
    c.z - Math.cos(c.heading) * c.len * 0.2, 0xc9d6dc, 8, v * 0.4);
  player.eject(c, { onHit: (u) => vitals.damage(impactDamage(u), 'havárie') });
  vitals.damage(launchDamage(v), 'havárie');
}

function stepGame(dt, visibleSeconds, deferUploads = false, cameraDt = dt) {
  if (failureLocked()) return;
  hunting?.resetPose();
  footCombat?.hands.restore();
  peds?.reactions.edit.restore();
  footContact.resetFrame();
  walkingFrame = false;
  if (raceArrival && visibleSeconds) {
    try {
      const previous = climate.bare;
      const done = raceArrival.step(visibleSeconds,raceSession?.prepared);
      refreshFoliage(previous);
      if (done) {
        raceArrival.dispose();
        raceArrival = null;
        input.keys.clear();
        refreshClimate();
      }
    } catch (error) { cancelArrival(error); return; }
  }
  if (performance.now() >= nextClimate) refreshClimate();
  if (game.mode !== 'play') return;

  // The day used to be integrated right here. It is now read, never written —
  // see the note on `game.tod`. Nothing replaced this line because nothing has
  // to: worldclock derives the hour from the shared wall clock on demand, so a
  // dropped frame, a backgrounded tab and a slow machine all land on the same
  // afternoon as everybody else instead of each keeping their own.

  // world streams around whoever leads the view. `onFoot` is what gates the
  // interior streamer: rooms only matter to somebody who can walk into them,
  // and building them for a car doing 130 km/h would be a hitch for nothing.
  world.stationPassages.update(player.pos.x,player.pos.z,sky?.nightK ?? 0,getSettings());
  world.clubs?.update(player.pos.x,player.pos.z,player.y);
  world.brezuvky?.update(dt,player,sky?.nightK ?? 0,getSettings().preset==='low');
  if (regionId() === 'be-liege') updateFront(scene, world, player.pos, sky?.nightK ?? 0);
  cape?.updateCape(player.pos, sky?.nightK ?? 0);
  world.stationPassages.advanceEscalator(dt,player);
  world.interiors?.palac?.advance(dt,player,sky?.nightK ?? 0);
  if (!checkChapterPolice()) journey?.update(dt, !!(game.car || game.heli || game.jet || trains?.riding), vasekCar);
  if (journey?.finished) { journey.dispose(); journey = null; }
  airport?.update(dt, sky?.nightK ?? 0);
  pumpStoryOver(dt);
  if (failureLocked()) return;
  pumpArrest(dt);
  pumpCampaignStart(dt);
  carjack?.update(dt, player.pos.x, player.pos.z, game.car);
  if (meeting?.finished) { meeting.close(); meeting = null; }
  const focus = game.car ?? player.pos;
  // STREAM WHERE YOU WILL BE, NOT WHERE YOU ARE. Everything downstream of this
  // point — chunk meshes, region tiles, the aerial photo — is keyed to one
  // focus, and centring it on the aircraft means a tile is only requested once
  // it is already under the nose. At 690 m/s a WMS round trip is a kilometre of
  // ground, which is exactly the bare grey hole you see ahead of a fast jet.
  // So the focus is pushed forward along the velocity vector by a couple of
  // seconds of travel: standing still it is the player, at Mach 2 it is 1.4 km
  // down the track, and the loader spends its budget on ground you are about
  // to fly over instead of ground already behind the wing.
  const lead = leadFocus(arrest?.transfer?.focus ?? raceSession?.spectatorFocus ?? focus);
  world.interiors.advanceDamage(dt);
  world.update(dt, lead, { onFoot: !game.car && !riddenHeli() && !game.jet });
  streamCircuit(scene,world,focus);
  const gpuTrees = !!(graphics.inWorld && graphics.backend);
  if (!gpuTrees) trees?.update(camera, dt, sky?.nightK ?? 0, sky?.lightDir);
  farSkyline?.update(camera, sky?.edgeFar ?? scene.fog?.far);

  // The trains move BEFORE the walker does (they used to come after the
  // crowd): whoever stands in a coach is carried with it first, and then
  // walks, sits and is drawn in the coach where it now is. The other way
  // round his body trailed the train by a frame, 0.7 m at line speed.
  // While the campaign plays, its own train is the only one to board.
  if (trains) trains.locked = !!journey;
  trains?.update(dt, focus);
  express?.update(dt, focus);
  // the conductor: a ticket from the phone, the surcharge, or the platform
  if (trains) tickets.update(dt, trains.riding, () => trains.alight());
  trainPeople?.update(dt, focus);
  if (bikes.room.rear.request && (fistsTaken() || fistsBusy() || trains?.riding || waterPlay.active ||
      journey || meeting || heist || phone?.isOpen || dealer?.open)) bikes.room.rear.request=null;
  bikes.sync(net);
  waterPlay.room?.tick(traffic.now());
  if (player.bike && (player.ragdoll || player.inCar || player.boarding || trains?.riding || fistsTaken()
    || Math.hypot(player.pos.x - player.bike.x, player.pos.z - player.bike.z) > 1)) bikes.leave();

  // The door pose samples this tick's car transform, including on a slope.
  if (driverless.active.size) driverless.step(dt, world, vehicles.cars, parked, game.car, _crashList, roomCars);
  waterPlay.step(dt,input,camYaw,world.mats.water.uniforms.uWind.value,sky.nightK,
    fistsTaken() || player.ragdoll || player.held != null || trains?.riding || player.bike);
  if (waterPlay.active) {
    // WaterPlay has already placed the swimmer, driver or escaping rider.
  } else if (player.ragdoll?.fatal) {
    // A seat, mission pose or dance must not keep posing the fallen player.
    walkingFrame = true;
    player.update(dt, { input, camYaw, world });
  } else if (game.jet) {
    // Same hands as the helicopter, and the same hands GTA trained everyone's
    // fingers on: W/S is the ENGINE, the arrows are the attitude. ↓ pulls the
    // nose up (stick back), ↑ pushes it down, ←/→ roll. It is not how a stick
    // is labelled in a cockpit, but it is how every player already expects an
    // aircraft to fly, and consistency with the machine parked next to it on
    // the apron matters more than the label.
    const k = input.keys;
    const jet = game.jet;
    if (k.has('KeyW')) jetThrottle = Math.min(1, jetThrottle + dt * 0.8);
    if (k.has('KeyS')) jetThrottle = Math.max(0, jetThrottle - dt * 0.9);
    if (k.has('ShiftLeft') || k.has('ShiftRight')) jetThrottle = 1;
    jet.update(dt, {
      // aircraft.js takes pitch +1 = nose UP, so ArrowDown is the +1
      pitch: input.touch.active ? input.touch.mz : (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0),
      roll:  input.touch.active ? input.touch.mx : (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0),
      // A/D stay useful: the rudder in the air, the nosewheel on the ground
      yaw:   (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      throttle: jetThrottle,
      brake: k.has('Space') ? 1 : 0,
    }, world);
    if (jet.impact) {
      jetThrottle = 0;
      const { x, y, z, speed, car } = jet.impact;
      if (speed > 1) crash(Math.min(1, speed / 18));
      if (speed > 5) world.crashDebris(x, y, z, 0x8c979f,
        Math.min(16, Math.ceil(speed)), Math.min(20, speed * .45));
      if (speed > 1 && vehicles.cars.has(car) && !isGhostCar(car)) {
        if (speed > 5) car.damage = Math.min(1.2, (car.damage ?? 0) + Math.min(1, speed / 32));
        car._rammedT = 2.5;
        car.speed = 0;
        roomCars?.impact(car);
      }
    }
    player.update(dt, { input, camYaw, world });   // stays glued to the cockpit
    // aircraft.js owns "am I supersonic" so the bang and the vapour cone are
    // one event; this just plays the bang. Loud, because it is competing with
    // an afterburner four metres away.
    if (jet.justWentSupersonic) sfx('jet_boom', 1.0);
    // Landing: the tyres bite once, then the brakes grind until you are slow.
    // `_wasAir` is the edge detector — touchdown is a transition, not a state.
    if (jetWasAir && !jet.airborne) sfx('tyre_touchdown', Math.min(1, jet.speed / 90));
    jetWasAir = jet.airborne;
    if (!jet.airborne && k.has('Space') && jet.speed > 14) {
      jetBraking = true;
    } else jetBraking = false;
  } else if (game.heli) {
    // WASD flies the machine, the ARROWS work the collective and the pedals.
    // input.moveX/moveZ alias the arrows onto WASD for walking, so flight
    // reads the raw keys instead — otherwise ↑ would also pitch the nose down.
    const k = input.keys;
    const ctl = {
      // helicopter.js: pitch +1 = stick FORWARD (nose down, accelerate along
      // the heading). W must therefore be +1 — it was mapped to −1, which
      // flew the machine backwards.
      pitch: input.touch.active ? -input.touch.mz : (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
      roll:  input.touch.active ? input.touch.mx : (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      yaw:   (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0),
      lift:  (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0),
    };
    game.heli.update(dt, ctl, world);
    player.update(dt, { input, camYaw, world });   // stays glued to the cabin
  } else if (aboardHeli(player)) {
    // The pilot's packets move the aircraft. Keep the rider out of walking,
    // station and interior controllers underneath the flight path.
    player.update(dt, { input, camYaw, world });
  } else if (trial?.loading) {
    if (trial.active()) {
      trial.position();
      player.update(dt, { input, camYaw, world });
    } else {
      walkingFrame=false;
    }
  } else if (game.car) {
    const edge = ignitionStep(game.car, performance.now());
    if (edge === 'start') {
      theftActivity?.running(game.car);
      carStart(game.car.armourDrive?.engine ?? game.car.kind);
    }
    if (edge === 'stop') carEngineStop();
    if (edge) hintT = 0;
    const ctl = carControls(input, career.throttle);
    ctl.traffic = traffic;
    if (raceSession?.locked) { ctl.gas = 0; game.car.speed = 0; }
    else driveStep(game.car, ctl, dt, world, _crashList());
    if (game.car.gunAim) aimGun(game.car,camYaw,camPitch);
    player.update(dt, { input, camYaw, world }); // keeps player glued to the car
    // Everything the car is heard doing goes through js/caraudio.js: the engine
    // (revs, gears and load worked out there from speed and pedal), the tyres,
    // the wind, the slide and the surface under the wheels. It is handed the
    // car as it is, in metres per second; nothing here divides by a top speed.
    if (!raceSession?.finished) carDrive(dt, game.car, game.car.driveLoad, ctl.gas, game.car._drift ? game.car._hbPrev : ctl.brake, world.city);
    if (!trial?.active() && !raceSession?.locked && !waterPlay.driveIn(game.car) && !game.car.armourKind && shouldEject(game.car)) ejectDriver(game.car);
  } else if (player.bike) {
    bikes.move(dt, input);
  } else if (shopping()) {
    shopFrame(dt);
    walkingFrame = !shopping();
  } else if (!journey?.posePlayer(dt) && !meeting?.posePlayer?.(dt) && !heist?.posePlayer(dt) && !trains?.posePlayer(dt)
      && !flightNow()?.posePlayer(dt, input)) {
    if (!world.interiors?.palac?.salon.visit?.pose(dt) && !world.stores?.posePlayer(dt, player) && !world.interiors?.epee?.pose(dt, player)) {
      walkingFrame = true;
      if (hospitalExit && (antiStrike?.open || arrest || storyOver || journey || meeting || heist || raceArrival)) finishHospitalExit();
      if (antiStrike?.open) player.speed = 0;
      else if (!world.clubs?.duplex.carry(dt,player)) {
        if (hospitalExit && !hospitalExit.step(dt, world, visibleSeconds !== 0)) finishHospitalExit();
        if (!hospitalExit) {
          if (walkingNow() && player.grounded && player.held == null) footContact.begin(player,world);
          if (player.cover && !coverAvailable()) leaveCover(player,input);
          player.update(dt, { input, camYaw, world, armed:footCombat?.armed, waterPlay: fistsTaken() ? null : waterPlay });
        }
      }
      if (!fistsTaken() && waterPlay.walkIn()) walkingFrame = false;
    }
  }
  {
    if (hospitalExit && !walkingFrame) finishHospitalExit();
    if (hospitalExit?.police && !hospitalExit.waiting && !hospitalExit.screen.classList.contains('arriving'))
      hospitalExit.screen.classList.add('arriving');
    const walking = !shopping() && !waterPlay.active && !player.bike && !game.car && !game.heli && !game.jet && !trains?.riding && !player.inCar && !player.ragdoll && !player.transitRide;
    world.interiors?.visit.step(dt, walking ? player : null, world.interiors, camYaw,graphics.active==='webgpu');
    if (graphics.active==='webgpu' && world.interiors)
      residentVisit(world.interiors,dt,walking && !arrest && !vitals.down() && !welcome?.filming ? player : null,crimeLaw,chatter);
    // after the player has moved: a trolley follows the hands that push it
    const f = game.car ?? player.pos;
    world.stores?.update(dt, { x: f.x, z: f.z, player, car: game.car, nightK: sky?.nightK ?? 0,
      onFoot: walking });
  }
  trial?.update(dt);
  staminaHud(player, !player.bike && !game.car && !player.inCar && !waterPlay.ride);
  // WHERE THE EARS ARE. Positioned one-shots (horns, crashes, debris, screams)
  // attenuate against this, and it must be set every frame from something that
  // always exists — it used to be forwarded by the interiors streamer, so
  // switching interiors off in the settings silently made the whole city play
  // at full volume regardless of distance.
  const passenger = mixPassenger(dt, net && !game.car && !vitals.down() && !arrest && !storyOver
    ? player.inCar : null, world.city);
  const ride = heistHost.rideAudio?.frame(dt,climate.snow);
  const audioCabin = fpView && !ride?.external;
  // Keep the same snow history on foot and when switching vehicles.
  const tyreSnow = skids?.update(dt, game.car ?? passenger, world, bikes.motorized && !bikes.passenger ? bikes.active : null);
  const audioSnow = ride?.snow ?? tyreSnow;
  const ears = game.car ?? passenger ?? ride?.car ?? riddenHeli() ?? game.jet ?? player.pos;
  camera.getWorldDirection(_earDir);
  const onFoot = ears === player.pos && !player.transitRide && !trains?.riding && !journey?.aboard && !flightNow()?.aboard;
  world.clubs?.animate(dt,player,_earDir,onFoot && !player.inCar && !vitals.down() && !arrest &&
    !storyOver && getSettings().volume > 0,radio);
  const listeningRoom = shopRoom() ?? soundAt(onFoot ? world : null, ears.x, player.y, ears.z, performance.now());
  setListener(ears.x, ears.z, _earDir.x, _earDir.z, listeningRoom);
  if (graphics.inWorld && graphics.active==='webgpu' && !graphicsLost && !document.hidden)
    lawnSpray.update(world,ears,climate,tod()*1440,worldT(),getSettings().volume>0);
  footsteps.update(dt, player, world, climate, listeningRoom, _earDir,
    (onFoot || !!player.transitRide?.walk) && walkingFrame && !waterPlay.active && !vitals.down() && !world.clubs?.dancing && !world.clubs?.ride && getSettings().volume > 0);
  if (riddenHeli() || game.jet || journey?.aboard || flightNow()?.aboard) soundscapes.stop();
  else soundscapes.update(world,ears,onFoot ? player.y : ears.y ?? player.y,_earDir,getSettings(),climate,tod()*24,onFoot,shopping(),waterPlay.pond);
  if (radio.car) {
    if (game.heli || game.jet || vitals.down() || arrest || storyOver) radio.stop();
    else radio.frame(game.car ?? passenger, fpView, camera.position, player.pos, _earDir, doorOpen(radio.car), listeningRoom);
  }
  // …and the engines of whatever is close enough to pick out of the traffic.
  // The pool takes the nearest few and steals from the furthest, so handing it
  // everything within a couple of hundred metres is both cheap and correct —
  // it does the ranking, because it is the one that knows how many voices it
  // has. Off the road entirely (in the air, in a menu) they all stop.
  if (game.mode === 'play' && traffic && !game.jet && !riddenHeli()) {
    _voiceCars.length = 0;
    for (const c of traffic.cars) {
      if (c === game.car || c === ride?.car) continue;
      const dx = c.x - ears.x, dz = c.z - ears.z;
      if (dx * dx + dz * dz < VOICE_SCAN2) {
        _voiceCars.push({ id: c._id ?? c.uid ?? c, kind: c.kind,
          x: c.x, z: c.z, speed: Math.abs(c.speed), load: engineLoad(c, 0.35) });
      }
    }
    for (const c of parked) if (c.ignition === 'running') nearbyMotor(c, ears);
    ride?.traffic(_voiceCars);
    const boarding = player.boarding?.veh;
    if (boarding && !boarding.proxy && !parked.includes(boarding)) nearbyMotor(boarding, ears);
    if (net) {
      for (const c of ghosts.proxies()) nearbyMotor(c, ears);
      for (const { car } of handoff.waiting.values()) nearbyMotor(car, ears);
    }
    // a tram is traffic to the ear as well: steel wheels and a traction whine
    for (const tr of cityLife?.trams?.list ?? _noTrams) {
      const dx = tr.x - ears.x, dz = tr.z - ears.z;
      if (dx * dx + dz * dz < VOICE_SCAN2) _voiceCars.push({ id: tr, kind: 'tram', x: tr.x, z: tr.z, speed: Math.abs(tr.v ?? 0) });
    }
    carAudioFrame(dt, _voiceCars, ears.x, ears.z, _earDir.x, _earDir.z, audioCabin, world.city, audioSnow);
  } else carAudioFrame(dt, null, ears.x, ears.z, _earDir.x, _earDir.z, audioCabin, world.city, audioSnow);
  vehicles.update(dt);
  // The peers' cars move BEFORE anything that reads them this frame: the AI
  // traffic brakes for them (traffic.actors), the seat resolver hangs remote
  // avatars off them (remoteSeatAnchor, called from inside net.update), and
  // both want this frame's pose rather than last frame's.
  pumpGhosts(dt);
  // One look, both crowds. This is the fix for "auta a chodci se z ničeho nic
  // objevují a mizí": without it traffic.js reaps a car the moment its shift
  // expires and pedestrians.js spawns from 18 m out, both of them in plain
  // sight. With it, neither module makes a lifecycle decision inside this cone.
  // It has to precede BOTH update() calls — a setViewer() after the fact would
  // describe the frame the pop already happened in.
  const view = viewerState();
  peds.setViewer(view);
  siren.step(dt);
  if (raceSession) {
    raceSession.updateTraffic(dt);
  } else {
    traffic.setViewer(view);
    traffic.actors = updateActors();
    traffic.watchers = net?.remotes.size ? peersNear(net.remotes.values(), player.pos.x, player.pos.z, _watchers) : null;
    if (net) {
      streetRoom.begin(net,player.pos,traffic.now());
      traffic.street = peds.street = streetRoom;
      if (cyclists) cyclists.street = streetRoom;
    }
    if (!relaxed && !soloPoliceOff && (_stationT -= dt) <= 0) {
      _stationT = .5;
      world.stationParking.update(player.pos.x,player.pos.z,hospitalExit?.police && hospitalExit.outside,roomCars?.moved);
    }
    traffic.blockers = updateBlockers();
    traffic.parkedHulls = _parkedHulls;
    traffic.people = peds?.peds;
    cyclists?.blockInto(traffic.blockers);   // riders out in a lane are hulls the traffic waits behind
    cityLife?.trams?.blockInto(traffic.blockers);   // …and so is a tram, on its rail or in the street (js/tramyield.js)
    if (traffic) {
      // All clients use the same hourly curve. Local density comes from the
      // road length and surrounding buildings of each 256 m cell in Traffic.
      const base = getSettings().traffic ?? 60;
      const dayTime = tod();
      traffic.hour = dayTime * 24;
      traffic.maxCars = Math.round(base * trafficTimeK(dayTime) * (cityLife?.trafficK() ?? 1));
    }
    streetDispatch?.update(dt, ears, getSettings(),
      graphics.active === 'webgpu' && !document.hidden && !graphicsLost && !revealWorld &&
      !fistsTaken() && !game.heli && !game.jet && !heist && !journey && !meeting,
      wanted.stars() > 0 || policeRadio.active || world.incidents?.active.length > 0);
    traffic.update(dt, player.pos, game.car);
    // (in a session the parked cars keep one hour: js/roomview.js ROOM_PARK_TOD)
    if (parkingLots) parkingLots.roomTod = net ? ROOM_PARK_TOD : null;
    if (cityLife?.kerb) {
      cityLife.kerb.roomTod = net ? ROOM_PARK_TOD : null;
      cityLife.kerb.reserved = freeCar?.car;
    }
    const loan = freeCar?.car ?? (freeCar?.pending && hospitalExit?.parking);
    parkingLots?.update(dt, player.pos, tod(), career.activeStory() === 'forecourt' ? vasekCar : loan);
    cityLife?.update(dt, player.pos, tod());
  }
  roadWorks?.update(dt, traffic.now(), sky?.nightK ?? 0, player.pos.x, player.pos.z);
  // ragdoll physics needs to know what can hit a pedestrian: every SHARED AI
  // car plus whatever the player is driving, refreshed per frame because the
  // player's car changes identity on every E. Ghosts are filtered out here and
  // not in pedestrians.js on purpose — traffic.cars is main.js's wiring, and
  // pedestrians.js has no business knowing traffic.js has two kinds of car.
  peds.cars = sharedCars();
  for (const c of driverless.active.keys()) peds.cars.push(c);
  peds.playerCar = game.car;
  peds.hulls = world.carHulls?.() ?? null;   // what stands near us: the crowd steps round it (pedestrians.js _skirt)
  if (!walkingNow() || !player.grounded || world.clubs?.dancing || world.clubs?.ride) footContact.player = null;
  const canGesture = !!footContact.player && handsFree() && !player.cover && !player.aimLock && !player.combatPose &&
    !footCombat?.armed && !combat?.stance && player.landT < 0 && !phone?.isOpen && !player.huntLoad &&
    !player.bike && !player.swimming && !shopping() && !visiting();
  peds.update(dt, focus, footContact, canGesture && !input.moveX && !input.moveZ && !input.attackHeld);
  footContact.resolve(dt, peds.peds, canGesture);
  peds.reactions.update(dt,peds.peds,focus,footContact,canGesture);
  world.forest?.update(focus,getSettings());
  world.wildlife?.update(dt,focus,game.car,peds.cars);
  if (hunting) {
    huntCars.length=0;
    for (const car of vehicles.cars) huntCars.push(car);
    if (game.car && !vehicles.cars.has(game.car)) huntCars.push(game.car);
    hunting.update(dt,huntCars,fistsTaken() || waterPlay?.active || !!trains?.riding || !walkingFrame);
  }
  streetLife?.update(dt, focus, view, game.car, peds.cars);   // after the crowd: dogs and prams follow their people
  if (cyclists) { cyclists.setViewer(view); cyclists.update(dt, focus); }   // after the crowd: its crossers list is theirs too
  if (net) streetRoom.end(net,player.pos,traffic,peds,cyclists);
  const lowAircraft = getSettings().preset === 'low';
  for (const h of helis) {
    h.model.quality(lowAircraft);
    if (h !== game.heli && (h.mesh.visible || !h.rocketWreck)) h.update(dt, null, world);
  }
  for (const j of fighters) {
    j.model.quality(lowAircraft);
    if (j !== game.jet) j.update(dt, null, world);
  }
  // There are machines at two airports now, but everything downstream — the
  // E hint, the map icon, the net layer's seat anchor — means "the helicopter
  // I am dealing with". Keep that pointing at the one being flown, else the
  // nearest parked one.
  heli = riddenHeli() ?? nearestParked(helis, player.pos.x, player.pos.z, Infinity);
  jetNearest = game.jet ?? nearestParked(fighters, player.pos.x, player.pos.z, Infinity);
  if (weapons) weapons.update(dt, { cars: weapons.live.length ? _blastList() : [], pilot:game.heli, peds });
  rocketWrecks?.update(dt);
  finishHeliRide();
  world.incidents?.update(dt);
  updateAim(dt);
  clouds?.update(dt, camera, sky?.sunDir, sky?.nightK ?? 0, climate.cloud, world?.brezuvky?.cloudLight);
  const waterTime = performance.now() * .001;
  const preset = getSettings().preset;
  regionSea?.update(waterTime, camera.position, sky, scene.fog, climate, preset);
  island?.update(dt);
  if (world?.mats.water) updateWater(world.mats.water, waterTime, sky, scene.fog, climate, preset);
  updateNavigation(dt);
  updateHorizon(dt, deferUploads);
  const lightDriver = updateNightLights(dt);
  // one cheap rumble for the whole nearby fleet — never per-car audio
  if (traffic) {
    let n = 0, sum = 0;
    for (const c of traffic.cars) {
      const d = Math.hypot(c.x - focus.x, c.z - focus.z);
      if (d < 90) { n++; sum += d; }
    }
    nearbyTrafficHum?.(n, n ? sum / n : 999);
  }

  vehicles.focus = focus;
  // speed lines for whichever machine the player is actually in
  if (game.car) {
    // The streaks are anchored to the AIR, so they have to be given the car's
    // real velocity — nose vector times speed plus the sideways component.
    // Without the second term a drifting car's speed lines still point down the
    // bonnet while the car travels at 40° to it.
    const c = game.car, fx2 = -Math.sin(c.heading), fz2 = -Math.cos(c.heading);
    const rx2 = Math.cos(c.heading), rz2 = -Math.sin(c.heading);
    const lat = c._lat ?? 0;
    streaks?.update(dt, c.x, (c.mesh?.position.y ?? 0) + 0.9, c.z,
      fx2 * c.speed + rx2 * lat, 0, fz2 * c.speed + rz2 * lat);
  } else if (game.jet) {
    // the jet's velocity is along its nose (it does not fly sideways), and the
    // vertical component matters here — a vertical climb should streak too
    const j = game.jet, cp = Math.cos(j.pitch);
    streaks?.update(dt, j.x, j.y, j.z,
      -Math.sin(j.heading) * cp * j.speed,
      Math.sin(j.pitch) * j.speed,
      -Math.cos(j.heading) * cp * j.speed);
  } else if (game.heli) {
    const h = game.heli;
    streaks?.update(dt, h.x, h.y + 0.6, h.z, h.vx ?? 0, h.vy ?? 0, h.vz ?? 0);
  } else {
    streaks?.update(dt, 0, 0, 0, 0, 0, 0);
  }

  antiStrike?.update(dt);
  dealer?.step(dt,sky.nightK,net?.remotes);
  theftActivity?.step(dt);
  traders?.step(dt);
  if (visibleSeconds) welcome?.update(dt, visibleSeconds);
  if (failureLocked()) return;
  // Traffic and scripted poses may have taken the cover away after movement.
  if (player.cover && (!coverAvailable() || lostVehicle(player,world))) leaveCover(player,input);
  if (phone?.isOpen || handheld.lift) {
    if (phoneInterrupted() || (phone.isOpen && phone.dock !== phoneMount())) interruptPhone();
    else handheld.advance(dt, phone.isOpen, graphics.active === 'webgpu' && walkingNow() &&
      !player.bike && !hunting?.handsBusy && !world.clubs?.dancing && !world.clubs?.ride &&
      !shopping() && !theftActivity?.busy && !placement?.view && !document.hidden &&
      (phone.isOpen || (!fistsBusy() && !footCombat?.armed && !combat?.stance)));
  }
  updateCamera(cameraDt);
  if (visibleSeconds) welcome?.afterCamera(dt);
  if (failureLocked()) return;
  if (visibleSeconds && raceArrival) {
    try { raceArrival.compose(game.car,raceSession); }
    catch (error) { cancelArrival(error); return; }
  }
  raceSession?.ghostView(camera,raceSession.finished ? visibleSeconds : dt);
  if (cityReveal && visibleSeconds) {
    try {
      cityReveal.update(visibleSeconds);
      cityReveal.compose(camera);
    } catch (error) {
      console.warn('[Dubina] Návrat do města',error);
      cityReveal.dispose();
    }
    if (cityReveal.done) cityReveal=null;
  }
  const muddyRide = game.jet || game.heli ? null : game.car ?? (bikes.motorized && !bikes.passenger ? bikes.active : null);
  updateVehicleMud(dt, muddyRide, !!muddyRide && !game.car,
    muddyRide && !fpView && !_filmed && !fistsTaken() && !fistsBusy() && !document.hidden &&
    !phone?.isOpen && !shopping() && !dealer?.open && !traders?.exchange && !placement?.view && !raceSession?.spectatorFocus &&
    !raceSession?.locked && !player.boarding && !player.exiting ? camera : null);
  // Use the same eye for WebGPU pool membership, coverage and culling.
  if (gpuTrees) trees?.update(camera, dt, sky?.nightK ?? 0, sky?.lightDir, true);
  // A passenger, chase or free camera can be far from the player's feet.
  grass?.follow(camera.position, dt, getSettings(), climate.bare);
  if (trial?.loading) trial.ready(!!visibleSeconds);
  placement?.update();
  aircraftAudio(game.jet ?? riddenHeli(), fpView, camera, net?.remotes, jetBraking);
  // The city talks AFTER the camera, and that is not a preference. Bubbles are
  // screen-referred sprites scaled off view distance, so a chatter pumped from
  // its natural home next to peds.update() would size and fade every bubble
  // against last frame's camera — the same one-frame lag viewerState() has to
  // live with for the streaming cones, except here it is visible as a bubble
  // that lags a hard corner. Speakers have already moved this frame (peds ran
  // at :2650), so nothing else is stale.
  if (_hornCd > 0) _hornCd -= dt;
  if (!hospitalExit) chatter?.update(dt, {
    camera, ears, player, bumps:footContact.bumps,
    playerCar: game.car,
    onFoot: !game.car && !riddenHeli() && !game.jet && !trains?.riding,
    cars: traffic?.cars,
  });
  placeReticle();          // after the camera: a lagging sight reads as drift
  // the shadow rig parks on the camera, but its HEIGHTS must be anchored to
  // the real ground — this world lives at absolute elevation (~220 m ASL),
  // and the default y≈0 anchor put the whole shadow frustum underground
  updateMiru(camera.position, getSettings().preset !== 'low');
  updateFrontages(world, performance.now());
  updateStreetLight(world, camera.position, player, performance.now());
  updateSky(sky, raceArrival?.hour ?? skyTod(), camera, scene,
    world?.terrain?.heightAt?.(camera.position.x, camera.position.z) ?? (camera.position.y - 6));
  const eye = camera.position;
  world.stationPassages.updateVisibility(eye, sky.edgeFar);
  updateStreetDetail(world, eye, scene.fog.far, getSettings());
  updateCover(world, eye, performance.now());
  const sheltered = (climate.rain + climate.flakes > .01) && (
    shopping() || journey?.aboard || trains?.riding || flightNow()?.aboard
    || world.storyCoach?.covered?.(eye.x,eye.z,eye.y)
    || world.stationPassages?.inside(eye.x, eye.z, eye.y)
    || world.interiors?.palac?.garageView(eye.x,eye.z,game.car?.y ?? player.y) && world.interiors.palac.covered(eye.x,eye.z)
    || world.clubs?.inside(player.pos.x,player.pos.z,player.y)
    || world.brezuvky?.inside(player.pos.x,player.pos.z,player.y)
    || (!airFlier() && (world.stores?.covered(eye.x, eye.z) || world.airport?.covered(eye.x, eye.z))));
  const liquid = hasPuddles(climate);
  const rainCar = game.car ?? passenger;
  // The mission may have released its car during welcome.update above.
  const rideCar = ride && ride === heistHost.rideAudio ? ride.car : null;
  rainAudio(climate.rain, liquid, rainCar ?? rideCar, audioCabin, sheltered && !listeningRoom);
  if (liquid && !rainTyres) rainTyres = new RainTyres(scene);
  rainTyres?.update(dt, world, eye, rainCar, traffic?.cars, liquid ? climate : null, getSettings().preset === 'low');
  trackSteps(player, !waterPlay.active && !player.bike && !game.car && !game.heli && !game.jet && !trains?.riding && !sheltered, sky.time);
  updateMist(scene,sky,eye,traffic?.cars,game.car,getSettings().preset !== 'low' && !sheltered);
  updatePrecipitation(scene, sky, getSettings().preset === 'low', sheltered, lightPools, game.car);
  lightPools?.update(dt, camera, world, sky, renderer.domElement.height, traffic?.cars, lightDriver,
    getSettings().flare !== false, _cabinCar, vehicles?.cars, net ? ghosts.proxies() : null);
  updateOldTown(scene, world, eye, sky.nightK, lightPools, dt, !MOBILE && getSettings().preset !== 'low',
    getSettings(), raceChoice ? 'summer' : climateSettings().season, climateTimeMs());
  airportLights?.update(dt, camera, world, sky, renderer.domElement.height, airFlier());
  updateHud(dt);

  // ---- the body, the wallet, the tank ----
  // One reused context object: stepGame can run three times per rendered frame
  // and a fresh literal here would be three allocations a frame on the hottest
  // path in the file. Fields are overwritten, never re-created.
  _vitCtx.car = game.car; _vitCtx.heli = game.heli; _vitCtx.jet = game.jet;
  _vitCtx.player = player;
  _vitCtx.onFoot = !waterPlay.active && !player.bike && !game.car && !game.heli && !game.jet && !player.inCar && !trains?.riding && !player.transitRide;
  vitals.update(dt, _vitCtx);
  // Fists first: a swing that lands this step is a crime the wanted level
  // should already know about when it runs two lines below.
  _cbtCtx.player = player; _cbtCtx.onFoot = _vitCtx.onFoot && !player.ragdoll;
  _cbtCtx.camYaw = camYaw; _cbtCtx.input = input;
  // V (or the touch block button) holds the guard up; Ctrl is not used, Ctrl+W closes the tab
  _cbtCtx.block = input.keys.has('KeyV') || !!input.touchBlock;
  _cbtCtx.down = fistsTaken();
  _cbtCtx.hold = fistsBusy() || !!player.cover;
  _cbtCtx.armed = footCombat?.armed;
  if (!handsFree()) {
    _cbtCtx.hold = true;
    if (!game.car?.gunAim && !seatReady()) input.mouse.left = input.leftPressed = false;
  }
  combat?.update(dt, _cbtCtx);
  fightFx?.update(dt, camera);
  const _eyes = game.car ?? player.pos;
  _wntCtx.x = _eyes.x; _wntCtx.z = _eyes.z;
  _wntCtx.onFoot = _vitCtx.onFoot; _wntCtx.car = game.car; _wntCtx.police = police;
  _wntCtx.ambulance = ambulance;
  const drivingCar = game.car && player.inCar === game.car && game.car.seats?.[0] === player &&
    !parkClaimedByPeer(game.car) ? game.car : null;
  crimeLaw?.update(dt, drivingCar, police);  // calls that are due go through first
  if (!net && isPursued(wanted) && (welcome?.checkAttempt?.() || chapterPolice?.check())) return;
  if (!relaxed || wanted.stars()===6) wanted.update(dt, _wntCtx);
  _polCtx.x = _eyes.x; _polCtx.z = _eyes.z; _polCtx.car = game.car;
  _polCtx.onFoot = _vitCtx.onFoot; _polCtx.y = game.car ? NaN : player.y;
  // A delayed witness may escalate the pursuit during the arrest animation.
  if (arrest && !arrest.moved && wanted.stars() >= 4) {
    dropArrest();
    silencePoliceCue();
    if (player.ragdoll) player.ragdoll.stay = false;
  }
  _polCtx.lying = !!player.ragdoll || !!arrest;
  _polCtx.detained = !!arrest;
  if (soloPoliceOff) police?.gunfire.update(dt); // the player's tank shares this effects pool
  else if (!arrest?.back) police?.update(dt, _polCtx);
  roadLaw?.update(dt, game.mode === 'play' && !trial?.active() ? game.car : null);
  ambulance?.recover(police?.officers.out, carjack?.out);
  ambulance?.update(dt, _polCtx);
  roomAid?.tick(dt);
  combatInput(dt);
  const mount=_cabinCar?.mesh?.userData.cabin?.userData.phone;
  if (mount) {
    const driver=player.driverAction?.car===_cabinCar ? player.driverAction : null;
    mount.update(driver?.phone, !!driver || player.inCar===_cabinCar && player.seat>0);
  }
  firstPerson.step(dt, scene, camera, player, armSeat && fpVehicle(), armSeat,
    armFoot, world.interiors, combat, footCombat, armTravel && travelView);
  if (handheld.lift) handheld.pose(phone, player, armFoot && firstPerson, camera, world.interiors);
  updateStars();
  // Only a car a HUMAN is driving burns — fuel.burn refuses anything with an
  // .ai, so the traffic schedule can never be stranded by a system it does not
  // know about.
  if (game.car?.ignition === 'running') fuel.burn(game.car, dt);
  pumpStep(dt);
  career.update(dt);
  winterStep(dt,player,world,game.mode!=='play' || fistsBusy() || fistsTaken() || phone?.isOpen || dealer?.open,
    game.car || player.inCar || game.heli || game.jet || trains?.riding || flightNow()?.aboard || journey?.aboard);
  // Wait until the garage has restored any purchased car before choosing a bay.
  if (!raceArrival) raceSession?.update();
  if (freeCar?.pending && !vitals.down() && !hospitalExit?.facingDoor) {
    const car = freeCar.update(dt);
    if (car && !welcome?.filming) {
      const at = hospitalExit?.outside ?? player.pos;
      const d = Math.hypot(car.x - at.x, car.z - at.z);
      policeToast(regionId() === 'mahe' ? carLabel(car) : 'Modrý ' + carLabel(car), { icon: '🚙', kind: 'good', ms: 7500,
        sub: d < 3.4 ? (MOBILE ? 'U dveří auta klepni na Akce' : 'Odemčeno · plná nádrž · E u dveří auta')
          : 'Odemčeno · plná nádrž · ' + Math.round(d) + ' m od tebe' });
    }
  }
  if (!storyOver && career.activeStory() === 'forecourt' && vasekCar) {
    meeting ??= meetVasek(vasekCar, scene, world, worldMap, career.checkpointStory, player, failStory);
    if (!checkChapterPolice()) meeting.update(player, dt);
  }
  // part two runs once it has been started (at its mark by Vašek's door, or as
  // a replay: js/career.js heistPending), and is saved again at its end
  if (!heist && !meeting && !journey && !storyOver && career.heistPending())
    heist = createHeist({ scene, world, player, map: worldMap, input, traffic, host: heistHost,
      complete: career.completeHeist, reward: career.heistRewardNote });
  if (heist && !checkChapterPolice()) heist.update(dt);
  if (heist?.finished) { heist.close(); heist = null; }
  statusbar.update(dt, _vitCtx);

  // ---- net: server co-op pump (menu → Multiplayer only; null in single) ----
  // One call does everything network: our state out at ~10 Hz, remote citizens
  // walked/interpolated, peers' rocket detonations replayed here, and the name
  // tags over their heads (netcity owns the NameTags instance and pumps it at
  // the end of its own update, so the tag can never trail its owner by a
  // frame). `camera` is in the context for the tags: they are sprites scaled
  // off view distance, and passing it explicitly beats netcity's
  // window.__atc.camera fallback. In single player `net` is null and no
  // NameTags is ever constructed — nobody to label, nothing to draw.
  //
  // `trains` is in the context because netcity derives the vehicle descriptor
  // from it: a train ride leaves player.inCar null, so before this a commuter
  // appeared to every other client as a man sprinting down the rails at 140.
  // netcity falls back to window.__atc.trains without it; passing it properly
  // is the difference between a contract and a global.
  if (net) {
    if (_myHeliClaim >= 0) {
      // Re-announce, so a player who joined after take-off still knows the
      // machine is taken. An event, not a lease: nobody has to answer.
      _heliClaimT -= dt;
      if (_heliClaimT <= 0) {
        _heliClaimT = CLAIM_REANNOUNCE_S;
        queueEvent('heli_claim', { i: _myHeliClaim, on: 1 });
      }
    }
    if (_myParkClaim >= 0) {
      _parkClaimT -= dt;
      if (_parkClaimT <= 0) {
        _parkClaimT = CLAIM_REANNOUNCE_S;
        queueEvent('park_claim', { i: _myParkClaim, on: 1 });
      }
    }
    updatePeers(dt);
    if (bikes.passenger) bikes.follow(true);
  }
  bikes.draw(dt, sky.nightK);
  const wetBikes = liquid && graphics.active === 'webgpu';
  if (wetBikes && !bikeSplash) bikeSplash = new BikeSplash(scene);
  bikeSplash?.update(dt, world, eye, wetBikes ? climate : null, getSettings().preset === 'low',
    bikes, cyclists?.riders, streetLife?.crowd?.routes.active);
}

function peerContext() {
  return { scene, flight: flightNow(), player, game, weapons, world, camera, trains, bikeRoom: bikes.room, waterPlay,
    seatLook: seatLook(player, fpView, camYaw, fpPitch),
    sync:!!changes,door:roomCars?.doorPose(),coast:roomCars?.coastPose(),footCombat,down:vitals.down(),aid:roomAid?.mine,
    van:dealer?.packet, blastCars:_blastList,
    cars: _crashList(), peds, combat, radio };
}
function updatePeers(dt) {
  net.update(dt, peerContext());
  if (world?.hitLogChanged && CityNetWS.role==='host' && region().czech) {
    world.hitLogChanged=false;
    CityNetWS.sendSnap(world.hitLog);
  }
}

// ---------- the peers' vehicles, one frame's worth ------------------------
// netcity does not know netvehicles exists (deliberately: one owns the wire,
// the other owns meshes), so main.js is the joint. Two rules make it correct:
//
//  1. sync() is called ONLY on a new packet. netcity replaces r.state — and
//     with it r.state.veh — wholesale for every packet, so comparing the veh
//     object by IDENTITY is an exact "is this new?" test. Calling sync() every
//     frame would work, but it resets the ghost's dead-reckoning age, which
//     silently turns off extrapolation and parks every peer's car a couple of
//     metres behind where its driver actually is.
//  2. A peer who stepped out sends veh:null, which sync() reads as "drop" —
//     so getting out of a car is handled by the same path as leaving the room,
//     and neither leaves an abandoned Škoda idling in the street.

// A car derives its own altitude from the road under it, so the wire does not
// carry one. An AIRCRAFT must, or the ghost flies along y = 0 and the seat
// anchor built on it drags the pilot's avatar through the riverbed.
//
// netcity's descriptor now sends `y` for both flying classes, so on a current
// peer this returns its argument untouched — which is what the note that used
// to live here predicted it would become. It stays as a COMPATIBILITY SHIM for
// a peer running the older client: the altitude was always in the packet, just
// not in the descriptor (player.js mirrors `this.y = this.inCar.y` for a seated
// rider), so the state's own `y` reconstructs it to the metre.
function heliAltitude(veh, state) {
  if (!veh || (veh.k !== 'heli' && veh.k !== 'jet') || Number.isFinite(veh.y)) return veh;
  if (!Number.isFinite(state?.y)) return veh;
  return { ...veh, y: state.y };
}

function pumpGhosts(dt) {
  if (!ghosts) return;
  handoff.tick(dt);
  changes?.tick();
  if (net) {
    for (const [uid, r] of net.remotes) {
      const veh = r.state?.veh ?? null;
      const b = player.boarding;
      if (b?.pilotKey != null && (b.pilotKey === r.state?.hp && uid < net.uid ||
          veh?.k === 'heli' && veh.st === 0 && b.pilotKey === (veh.cid ?? veh.hi))) {
        player.cancelBoarding();
        ui_hint('Pilot už nastupuje · Počkej na pravé sedadlo');
      }
      const previous = _ghostVeh.get(uid);
      if (veh === previous) continue;
      const pad = _heliClaims.get(uid);
      const flying = veh?.k === 'heli' && veh.st === 0;
      if (pad !== undefined && (!flying || (veh.hi != null && veh.hi !== pad)))
        setHeliClaim(uid, pad, false);
      if (flying && Number.isInteger(veh.hi) && pad !== veh.hi) setHeliClaim(uid, veh.hi, true);
      const changed=driving(veh) && driving(previous) && (previous.cid!==veh.cid || previous.ride!==veh.ride);
      if (spawnId(previous?.cid) && !driving(previous) && previous.cid!==veh?.cid)
        roomCars?.release(uid,previous);
      if (driving(previous) && (!driving(veh) || changed)) {
        roomCars?.release(uid,previous);
        handoff.release(uid, ghosts.pose(uid));
        // Two cars of the same colour and model still have separate damage.
        if (changed) ghosts.drop(uid);
        if (_parkClaims.has(uid)) setParkClaim(uid, _parkClaims.get(uid), false);
      }
      // The ORIGINAL object is what the dedupe remembers, even when what we
      // hand to sync() is a patched copy — otherwise the patch itself looks
      // like a new packet every frame.
      _ghostVeh.set(uid, veh);
      // (with how long the packet has waited for this frame: netcity stamps
      // lastSeen on arrival, off the same clock)
      ghosts.sync(uid, heliAltitude(veh, r.state), (performance.now() - r.lastSeen) / 1000);
      if (driving(veh) || spawnId(veh?.cid)) roomCars?.drive(uid,veh,ghosts.proxyOf(uid));
      if (driving(veh) && (changed || !driving(previous) || handoff.waiting.has(uid))) {
        if (Number.isInteger(veh.pk)) setParkClaim(uid, veh.pk, true);
        else if (_parkClaims.has(uid)) applyParkVisibility();
        handoff.swap(uid, veh, ghosts.hostOf(uid)?.car);
      }
      rides.observe(uid, veh);         // a passenger's packet names his seat (js/netride.js)
    }
    // Reap anyone netcity has already forgotten (a leave, or the 30 s silence
    // reap). ghosts has its own 35 s backstop, but a friend who says goodbye
    // should not leave his car standing in the road for half a minute.
    //
    // Deliberately NOT gated on `_ghostVeh.size > net.remotes.size`: one player
    // leaving while another joins in the same frame leaves the sizes equal and
    // the departed car parked in the street forever. The scan is over a map
    // that holds at most a roomful of entries.
    for (const uid of [..._ghostVeh.keys()]) {
      if (net.remotes.has(uid)) continue;
      const lastVeh=_ghostVeh.get(uid);
      _ghostVeh.delete(uid);
      // Release BEFORE dropping the ghost, not after: setParkClaim's whole job
      // is to stand the car where the driver left it, and it reads that spot
      // from ghosts.pose(uid) — which drop() has just deleted. Getting this
      // backwards is not a crash, it is the car silently teleporting back to
      // its spawn bay every time somebody's connection dies.
      const pk = _parkClaims.get(uid);
      if (pk !== undefined) setParkClaim(uid, pk, false);
      if (_heliClaims.has(uid)) setHeliClaim(uid, _heliClaims.get(uid), false);
      roomCars?.release(uid,lastVeh,true);
      handoff.release(uid, ghosts.pose(uid));
      ghosts.drop(uid);
      rides.forget(uid);
    }
  } else if (_ghostVeh.size) {
    handoff.reset(ghosts);
    // the session ended under us — let go of every proxy
    for (const uid of [..._parkClaims.keys()]) setParkClaim(uid, _parkClaims.get(uid), false);
    for (const uid of _ghostVeh.keys()) ghosts.drop(uid);
    _ghostVeh.clear();
    if (_heliClaims.size) { _heliClaims.clear(); applyHeliVisibility(); }
  }
  ghosts.update(dt);
  roomCars?.tick(dt);
  roomCars?.doors();
  // After the proxies have moved: the rider's body goes on this frame's pose,
  // and a ride whose car has just gone ends here, on the road.
  if (!net && rides.book.size) rides.reset();
  rides.update(dt);
  // …and who the glass of each car shows. A peer's body is placed on its seat
  // by netcity, inside an opaque shell; the windows show whoever the car has
  // been told about, so tell it: the peer at the wheel of their own proxy, the
  // peer in the front passenger seat of ours or of somebody else's.
  netCrew.begin();
  if (net) for (const [uid, r] of net.remotes) {
    if (!r.cit) continue;                      // not built yet: too far to see through a window
    const h = ghosts.hostOf(uid);
    if (h) netCrew.show(uid, h.car, h.seat, r.cit);
  }
  netCrew.end(_crewKeep);
}

// ---------- menu gate ----------
// The game no longer boots straight into the city: the main menu (js/menu.js)
// decides single player vs the shared dedicated server first. Settings come up
// BEFORE the menu so the ⚙️ gear works on it; the multiplayer path connects the
// transport before boot so the world never streams for a connection that then
// fails — and if the server dies between the menu's health check and the click,
// we fall back to single player rather than to a dead screen.
let net = null;   // NetGame from netcity.js, or null — single player stays null

// ---------- F8: where a remote player's body goes ---------------------------
// THE OLD CODE, AND WHY IT COULD NOT WORK. A peer's state carried {k, id, seat}
// where id = hash(kind + ':' + colour), and this function looked that id up in
// OUR parked/traffic pools. The comment above it claimed "the same car exists
// on both clients because traffic spawns are relayed" — traffic spawns were
// never relayed, and even now that traffic is a shared SCHEDULE, a car the peer
// stole and drove away is not in our pools under any identity, because the
// object he is sitting in is his client's object. Worse, that id is a TYPE, not
// an identity: ~90 live cars collapse onto ~35 distinct ids, so the lookup
// usually SUCCEEDED — against an unrelated Fabia half a district away. The
// avatar was then glued to a stranger's car and drove off on its own.
//
// THE FIX IS TO STOP LOOKING ANYTHING UP. netvehicles.js builds one proxy per
// uid from the wire fields, positioned by the one client that actually
// simulates that vehicle, and hands back a real seat on it. A passenger riding
// something we already draw (our own car, or another peer's ghost) binds to it
// instead of getting a duplicate built around him — that is netvehicles' job,
// not ours, and `ghosts.localVehicles` in boot() is what tells it about ours.
//
// Returns the world-space CUSHION TOP; netcity subtracts its own SIT_DROP to
// get the citizen group's feet. null means "we cannot place them" and netcity
// leaves them standing at the position they reported, which already mirrors
// their vehicle — the correct degradation, and the one a train rider gets
// (netvehicles refuses k:'train' by design).
function remoteSeatAnchor(uid, veh) {
  if (!veh || !ghosts) return null;
  return ghosts.seatAnchor(uid, veh.st ?? veh.seat ?? 0);
}

// ---------- inbound one-shot events ---------------------------------------
// netcity owns `boom` (a peer's rocket) inside its own handler. Everything
// else in the room's event vocabulary is main.js's business, because it is
// about objects main.js owns: walls, helicopters, traffic slots.
//
// This CHAINS the existing handler rather than replacing it. netcity registers
// its own on construction and exposes no "add a listener" seam, so the previous
// one is captured and called first — replacing it outright would silently stop
// every peer's rocket from going off in our world. See the request list.
function installEventHandler() {
  const prev = CityNetWS._handlers?.event ?? null;
  CityNetWS.onEvent((ev) => {
    if (ev?.type==='spawn-check' || ev?.type==='spawn-vote') return placement?.receive(ev);
    if (ev?.type==='anti-hall' || ev?.type==='anti-match') return antiStrike?.receive(ev);
    if (ev?.type === 'local-party') return visitMessage(ev);
    if (ev?.type === 'callAid') return roomAid?.receive(ev);
    if (ev?.type==='shunt') return roomCars?.shunt(ev,net?.remotes.get(ev.from));
    if (ev?.type==='panel') return world?.interiors?.visit.ledger.hear?.(ev);
    if (ev?.type==='pvp-hit') return footCombat?.pvp?.confirm(ev);
    if (ev?.type==='hunt') {
      const peer=net?.remotes.get(ev.from), row=ev.row;
      if (!peer || !row || (ev.rg??'cz')!==regionId() || (peer.state?.rg??'cz')!==regionId() ||
          !Number.isFinite(row.x) || !Number.isFinite(row.z) ||
          Math.hypot(peer.x-row.x,peer.z-row.z)>410 || Math.hypot(player.pos.x-row.x,player.pos.z-row.z)>390) return;
      if (ev.kind==='bird') world.birds?.remote(row);
      if (ev.kind==='wildlife') world.wildlife?.remote(row);
      return;
    }
    if (ev?.type==='shot') {
      if (ev.pvp && !footCombat?.pvp?.receive(ev,player)) return;
      return hearShot(ev,net?.remotes.get(ev.from),footCombat,player);
    }
    if (['change','changes','needChanges'].includes(ev?.type)) return changes?.receive(ev);
    if (ev?.type === 'street') {
      if (traffic && net) streetRoom.receive(ev,net,traffic.now());
      return;
    }
    try { prev?.(ev); } catch (err) { console.error(err); }
    try { onNetEvent(ev); } catch (err) { console.error(err); }
  });
  // The damage a peer's CAR does to a wall (F20). vehicles.js emits through a
  // sink rather than importing the net layer, so single player and the tests
  // keep working with no netcity in the build at all; the sink is a rate-
  // limited token bucket shared by facade scuffs and structural hits.
  setVehicleEventSink((type, data) => queueEvent(type, data));
  // A late joiner inherits the wreckage. Only the authority answers, so twenty
  // people in the room do not all reply to one arrival with a 15 KB snapshot.
  CityNetWS.onPeer((m) => {
    // A pilot can disappear between the claim event and the first snapshot.
    // No ghost was created in that case, so pumpGhosts has no entry to reap.
    if (m?.event === 'leave' && _heliClaims.has(m.uid) && !_ghostVeh.has(m.uid))
      setHeliClaim(m.uid, _heliClaims.get(m.uid), false);
    if (m?.event !== 'join' || CityNetWS.role !== 'host') return;
    // (the wreckage of the Czech world only: a snapshot carries no region, so
    // an authority on Mahé keeps its own, and a page on Mahé applies none)
    if (world?.hitLog?.length && region().czech) CityNetWS.sendSnap(world.hitLog);
  });
  CityNetWS.onSnap((snap) => { if (region().czech) world?.applyHits?.(snap); });
}

function onNetEvent(ev) {
  if (!ev || typeof ev !== 'object') return;
  switch (ev.type) {
    // A transient paint/plaster mark has no blast radius or snapshot entry.
    case 'vscuff':
      world?.scuffFacade?.(ev);
      break;
    // A peer rammed a wall. NOT weapons.detonate: a car hitting a shopfront is
    // not a rocket — no shake, no fireball, no scattered burning debris, just
    // the same hole in the same wall. applyHit is the one door for that, and it
    // queues the damage against onTileLoaded if the tile has not streamed in
    // here yet, so a hit two districts away still lands when you drive there.
    case 'vhit':
      world?.applyHit?.({ x: ev.x, y: ev.y, z: ev.z, r: ev.r, id: ev.id, born: ev.born });
      break;
    // F22 — somebody took (or released) a helicopter.
    case 'heli_claim':
      // The state transition releases a current flight before its ghost
      // disappears. Avoid showing the pad copy between event and snapshot.
      if (typeof ev.from === 'string' && (ev.on || !ghosts?.heliOf(ev.from)?.flightId))
        setHeliClaim(ev.from, ev.i, !!ev.on);
      break;
    // …and the same for one of the spawn-fleet cars. `from` is stamped by the
    // relay (server-city/room.js onEvent puts it on LAST, so a client cannot
    // sign a claim with somebody else's uid) — without it a release could be
    // forged for a car another player is driving.
    case 'park_claim':
      if (typeof ev.from === 'string' && (ev.on || !driving(_ghostVeh.get(ev.from))))
        setParkClaim(ev.from, ev.i, !!ev.on);
      break;
    case 'steal':
    case 'steal_g':
      handoff.take(ev, traffic);
      break;
    case 'steal_cancel':
      handoff.cancel(ev.from);
      break;
    // A peer is walking up to (or has let go of) a passenger seat in a car
    // somebody drives: js/netride.js keeps the book and validates the fields.
    case 'seat_claim':
      rides?.onEvent(ev);
      break;
    default: break;
  }
}

let profileName = '', savingCut = false;
const barberHost = {
  available: () => !savingCut && !fistsTaken() && career.canDress(),
  unavailable: () => ui.toast('Teď se nemůžeš nechat ostříhat.', 'info'),
  async commit(code) {
    savingCut = true;
    try {
      if (!await career.saveHaircut(code, (version, look) => updateHaircut(profileName, version, look))) {
        ui.toast('Účes se nepodařilo uložit.', 'error');
        return;
      }
      wearLook(code);
      player._cit.haircut?.(decodeLook(code).cut);
      if (profileName) ui.toast('Účes uložen na účtu.', 'info');
    } catch (e) {
      ui.toast(e.message || 'Účes se nepodařilo uložit.', 'error');
    } finally { savingCut = false; }
  },
};

// Publish the same look to the character registry and the multiplayer packet.
function wearLook(code) {
  if (!code) return;
  setLookFor(baseId(), code);
  setPlayerLook(code);
}
// "Vzhled postavy" in the settings: the creator as a dialog over the game.
window.addEventListener('atc:look', async () => {
  if (net) { ui.toast('Postavu upravíš před připojením v nabídce Multiplayer.', 'info'); return; }
  if (!player || !(await whenPeople(0))) { ui?.toast?.('Postavy se ještě načítají.', 'info'); return; }
  // the story holds the player's body by hand (js/prologue-actor.js), and a
  // seat or a fall is no place to change clothes
  const chapter = career.activeStory();
  if (career.memoryPart() || (chapter && chapter !== 'done') || !player.canReskin()) {
    ui?.toast?.('Vzhled jde změnit, až budeš stát na ulici mimo příběh.', 'info');
    return;
  }
  const code = await showCreator({ modal: true });
  if (!code || !player.canReskin()) return;
  wearLook(code);
  player.reskin();
});

async function start(choice, playLoadingMusic, connectSettings, reel) {
  if (document.documentElement.classList.contains('db-returning') && choice.mode==='single' && !choice.race) {
    try { ({beginCityReveal}=await import('./race/organizer-finale.js')); }
    catch (error) { console.warn('[Dubina] Načtení kamery návratu',error); }
  }
  const proposeDay = installDayVote(CityNetWS, season => {
    setRoomSeason(season);
    if (net && world) refreshClimate();
  }, message => ui?.toast(message, 'info'));
  const graphicsReady = Promise.resolve(connectSettings(applySettings, proposeDay, graphics))
    .then(() => loading.step('graphics'));
  onDevModeChange(enabled => { if (enabled) initDev(); });
  if (isDevMode()) initDev();
  onAccountChange(() => {
    if ((gameAccount()?.uid ?? null) !== premiumOwner) stopPremium();
    if (accountNotice() && game.mode === 'play') ui?.toast(accountNotice(), 'error');
  });
  // Multiplayer replaces the local clock with the server epoch.
  setEpoch(null);
  // The HUD comes up BEFORE the socket, because the thing it most needs to be
  // able to say is that the socket did not come up.
  ui = makeNetUI();
  // Character selection may already have populated the bank.
  // (?devmode&people=dummy puts the crash-test figures of js/characters/dummy.js
  // in its place: the whole path, creator to crowd, without one downloaded file)
  // …and ?devmode&people=off leaves the bank out, for a before and after on one machine in one hour
  const devPeople = peopleMode();
  if (devPeople !== 'off' && !MOBILE) loadPeople();
  const tell = (done, total) => loading.step('people', done, total);
  const music = $id('loading-music');
  if (!career.ownsChoice(choice) || (choice.welcome && choice.welcomeOwner !== welcomeKey()) ||
      (choice.freeOpening && !choice.freeOwner)) {
    // Drop a handover if the profile changed in transit.
    location.reload();
    return;
  }
  let onlineLook = '';
  while (choice.mode === 'server') {
    try {
      const account = await admission(choice, tell);
      if (choice.uid && choice.uid !== account.uid) throw Error('Účet se změnil.');
      if (choice.resume) {
        const pos = account.position;
        if (pos.rg !== regionId()) {
          // Load the other map before opening a socket. Re-read the position
          // from this account on arrival, just as on an ordinary local join.
          enterRegion(pos.rg, { ...pos, heading: pos.h }, {
            resume: true, live: { choice: { ...choice, uid: account.uid } },
          });
          return;
        }
        choice = { ...choice, position: pos };
      }
      setOnlineUid(account.uid);
      net = await connectCity(account.character.name, account);
      onlineLook = account.character.look;
      profileName = account.character.name;
      choice = { ...choice, uid: account.uid, name: account.character.name, world: CityNetWS.code,
        realistic: CityNetWS.code === 'realistic', version: account.character.version };
      net.onRemoteVehicle = remoteSeatAnchor;
      net.onStatus((s) => ui.setStatus(s));
      net.onClose((info) => {
        roomAid?.leave(info?.replaced);
        // A dead socket used to change NOTHING on screen: the avatars simply
        // stopped moving and the player carried on driving round a city they
        // believed was shared. Now it says so, and keeps saying so.
        const notice = info?.expected ? null : closeNotice(info);
        ui.setStatus({ online: false, count: 0, names: [], notice });
        if (notice) ui.toast(notice, 'error');
        // every proxy dies with the session; pumpGhosts finishes the job on
        // the next frame once `net` goes null, this covers the socket dropping
        // while the session object is still alive
        handoff.reset(ghosts);
        for (const uid of [..._parkClaims.keys()]) setParkClaim(uid, _parkClaims.get(uid), false);
        for (const [uid,i] of _heliClaims) setHeliClaim(uid, i, false);
        for (const uid of _ghostVeh.keys()) ghosts?.drop(uid);
        _ghostVeh.clear();
        if (_heliClaims.size) { _heliClaims.clear(); applyHeliVisibility(); }
      });
      installEventHandler();
      break;
    } catch (err) {
      if (net) net.dispose();
      net = null;
      setOnlineUid('');
      music.pause();
      ui.toast(err.code ? connectNotice(err) : 'Připojení se nezdařilo. Otevři multiplayer znovu.', 'error');
      if (arrivalChoice()?.mode === 'server') {
        location.replace(regionHref('cz',location.href,true));
        return;
      }
      mobileStart?.stop();
      choice = await showMenu(playLoadingMusic);
      loading.enter(choice);
      loading.step('code');
      await graphicsReady;
      loading.step('graphics');
    }
  }
  const soloName = choice.mode === 'single' && choice.freeroam && choice.freeName;
  ui.setSelf({ name: soloName || choice.name || getPlayerName(), uid: localUid() });
  raceChoice = choice.race ?? null;
  if (raceChoice?.live) {
    if (!validMatch(raceChoice.live)) return cancelArrival();
    stopEntry=watchEntry(raceChoice.live,cancelArrival);
  }
  career.choose(choice);
  carCameraHint.character(choice.freeId);
  // Keep Nastavení > Kampaně reachable even during the hospital call.
  if (choice.memory) $id('atc-gear').style.visibility = 'visible';
  premiumOwner = gameAccount()?.uid ?? null;
  if (career.welcome()) welcomeModules = prepareWelcome(career.welcome().phase, null, reel);
  else if (career.freeOpening() || career.freeMeet()) {
    const discovery = choice.freeId && choice.realistic && career.freeOpening() !== 'replay';
    welcomeModules = prepareWelcome(career.kubaCampaign()?.phase ?? 'film', discovery ? null : career.freeOpening() ?? 'meet', reel);
  }
  if (reel && welcomeModules?.reel !== reel) reel.dispose();
  // what a crossing to another region carries (js/regions.js enterRegion)
  setCarryHook(() => ({ ...career.live(), name: getPlayerName() }));
  if (net || raceChoice) shareWorld(); // co-op and races have their own world rules
  applyPolicing(getSettings());
  const chapter = career.activeStory();
  const opening = chapter && chapter !== 'done';
  const openingHour = opening ? storyHours.street / 24 : career.campaignTime ?? 6 / 24;
  if (!net) {
    if (raceChoice) setRaceTime(NOON);
    else setSoloTime(openingHour);
    ui.setStatus({ online: null });
  }
  // WHO YOU ARE. A campaign that begins from its first frame opens the
  // character creator (once: the choice is kept, and "Nová hra" forgets it).
  // Everything else wears what was chosen before, or the default for this
  // uid. Without a people bank (no files, a failed download) none of this
  // runs and the game draws its own figures.
  // The free-play picker usually already loaded the bank.
  loading.phase('Načítám postavy');
  const rosterMap=devPeople !== 'off' && loading.characters();
  let people;
  try {
    people=devPeople !== 'off' && await whenPeople(180000,(n,total)=>{
      rosterMap.progress(n,total);
      tell(n,total);
    });
  } finally { if (rosterMap) rosterMap.close(); }
  loading.step('people');
  if (people) {
    // the people seen through car glass are pictures of these same bodies (js/characters/seated.js)
    if (!nativeDisplay) initSeated(renderer);
    // (a code this bank cannot show, from an older build, counts as none)
    if (opening && !choice.memory && !validLook(loadMyLook())) {
      music.pause();
      await showCreator();
      playLoadingMusic();
    }
    if (choice.memory) wearLook(fatherLook(choice.memory.presentLook));
    else if (onlineLook) wearLook(onlineLook); else wearLook(myLook());
  }
  await boot(graphicsReady, choice.memoryLoan);
  if (!net && !raceChoice) setSoloTime(openingHour);
}
// Leaving the tab is the ordinary way a session ends here, so say goodbye
// properly: net.dispose() drops every remote avatar (and with it every name
// tag sprite, material and canvas texture), then sends BYE so the relay tells
// the others we left instead of making them wait out the 30 s reap. 'pagehide'
// rather than 'beforeunload' because Safari and every mobile browser fire it
// on the bfcache path too, where beforeunload simply never runs. Guarded and
// nulled: single player has no `net`, and a second pagehide must not resend.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) heistHost.rideAudio?.pause();
  if (document.hidden) siren.cancel();
  if (document.hidden) { playerHit?.reset(); policeRadio.stop(); silencePoliceCue(); streetDispatch?.stop(); }
});
window.addEventListener('pagehide', event => {
  if (!event.persisted) clearFailure();
  if (!event.persisted) stopPremium();
  siren.stop();
  streetDispatch?.stop(true);
  if (raceChoice?.organizerBet && !raceLeaving) {
    raceLeaving=true;
    // Reloading after GO counts as leaving a live race. A closed result
    // or an interrupted load must never be charged again.
    if (!raceSession?.finished) settleOrganizerBet(raceSession && !raceSession.locked ? 'forfeit' : 'cancel');
    raceSession?.dispose();
    raceArrival?.dispose();
    if (event.persisted) window.addEventListener('pageshow',()=>location.reload(),{once:true});
  }
  cityReveal?.dispose();
  if (event.persisted) playerHit?.reset();
  else playerHit?.dispose();
  if (event.persisted) world?.incidents?.reset();
  else world?.incidents?.dispose();
  if (!event.persisted) welcome?.dispose();
  if (!event.persisted) balloons?.dispose();
  if (!event.persisted) hunting?.dispose();
  if (event.persisted) theftActivity?.cancel();
  else theftActivity?.dispose();
  placement?.cancel();
  traders?.clear();
  leaveCity();
});
function leaveCity() {
  if (!net) return;
  roomAid?.leave();
  const n = net; net = null;
  // Let go of our helicopter on the way out, so the machine is not left locked
  // to a uid that will never speak again. It rides in the same BYE flush.
  // Sent straight down the transport, not through queueEvent: the outbox is
  // drained by NetGame.update() and there is no next frame from here.
  try {
    if (_myHeliClaim >= 0) CityNetWS.sendEvent({ type: 'heli_claim', i: _myHeliClaim, on: 0 });
    if (_myParkClaim >= 0) CityNetWS.sendEvent({ type: 'park_claim', i: _myParkClaim, on: 0 });
  } catch {}
  _myHeliClaim = -1;
  _myParkClaim = -1;
  // The sink outlives the session object (it is module state in vehicles.js),
  // so unhook it or every wall a car hits after this queues into an outbox
  // nobody drains.
  try { setVehicleEventSink(null); } catch {}
  try { n.dispose(); } catch {}
  // drop the proxies but keep the fleet itself alive: bfcache can restore this
  // page, and a disposed ghost API would be a broken game rather than a lonely
  // one. pumpGhosts sees `net === null` next frame and finishes the cleanup.
  handoff.reset(ghosts);
  try { for (const uid of [..._parkClaims.keys()]) setParkClaim(uid, _parkClaims.get(uid), false); } catch {}
  for (const uid of _ghostVeh.keys()) { try { ghosts?.drop(uid); } catch {} }
  _ghostVeh.clear();
  if (_heliClaims.size) { _heliClaims.clear(); try { applyHeliVisibility(); } catch {} }
}

export function startGame(choice, playLoadingMusic, connectSettings, reel) {
  return start(choice, playLoadingMusic, connectSettings, reel).catch(err => {
    trialArrival?.dispose();
    trialArrival=null;
    streetDispatch?.stop(true);
    streetDispatch = null;
    world?.incidents?.dispose();
    if (raceChoice?.live) return cancelArrival(err);
    journey?.dispose(); journey = null;
    throw err;
  });
}
tick();

// dev/debug handle — lets an automated harness (or the console) inspect and
// drive the game: window.__atc.player.pos, __atc.input.keys, __atc.game.car…
window.__atc = {
  get failureSpeed() { return failureSpeed(); },
  build: 'v21-czechia',
  get journey() { return journey; },
  get meeting() { return meeting; },
  get heist() { return heist; },
  // the terminal, the airliner and the trip (js/flight-life.js)
  get airport() { return airport; },
  get spaceflight() { return spaceflight; },
  game, input, renderer, scene, camera, stepGame,
  get graphicsApi() { return graphics.active; },
  get fps() { return display.fps; },
  get frameMs() { return display.frameMs; },
  // `cabin` is the graft's live truth, not a copy of fpView: a harness can
  // assert the interior really came off after a wreck or an exit at speed
  cam: () => ({ camDist, camPitch, camYaw, fpView, armFoot, fpPitch, near: camera.near,
    cabin: !!_cabinCar }),
  // The exact snapshot traffic.js and pedestrians.js are gating their lifecycle
  // on, so a harness can assert the cone is live (and is the SAME one) instead
  // of inferring it from pops. A copy: the real record is mutated in place.
  viewer: () => { const v = viewerState(); return v && { ...v }; },
  get weapons() { return weapons; },
  get trees() { return trees; },
  // The crowd and its mouth, for the same reason `weapons` is here: a harness
  // has to be able to assert that a bubble EXISTS after a honk, not infer it
  // from a screenshot. `_live` is the real array, mutated in place.
  get peds() { return peds; },
  get chatter() { return chatter; },
  // The body, the wallet and the tank — the same module instances the game
  // itself holds. Reaching them any other way means importing the file again
  // from a console, and under vite's dev server that is a DIFFERENT instance
  // the moment the file has been hot-reloaded (it serves `vitals.js?t=…` to
  // the page and plain `vitals.js` to you). An hour went into a bug that was
  // only ever two copies of the same module disagreeing.
  vitals, wallet, fuel, statusbar, wanted,
  get combat() { return combat; },
  get footCombat() { return footCombat; },
  get antiStrike() { return antiStrike; },
  get dealer() { return dealer; },
  get traders() { return traders; },
  get fightFx() { return fightFx; },
  get fightHud() { return fightHud; },
  get police() { return police; },
  get roadWorks() { return roadWorks; },
  get ambulance() { return ambulance; },
  get streetDispatch() { return streetDispatch; },
  get roomAid() { return roomAid; },
  get roadLaw() { return roadLaw; },
  get crimeLaw() { return crimeLaw; },
  get carjack() { return carjack; },
  get traffic() { return traffic; },
  said: () => (chatter?._live ?? []).map((u) => ({ id: u.id, text: u.text, a: +u.a.toFixed(2) })),
  get interiors() { return world?.interiors; },
  get postfx() { return postfx; },
  get heli() { return heli; }, get clouds() { return clouds; },
  get helis() { return helis; }, get fighters() { return fighters; },
  get sky() { return sky; }, get lightPools() { return lightPools; },
  get airportLights() { return airportLights; },
  openness, get farTerrain() { return farTerrain; },
  get settings() { return getSettings(); },
  // A/B of the ground's street-level detail: __atc.groundDetail.value = 0 / 1
  groundDetail: GROUND_DETAIL,
  get player() { return player; }, get world() { return world; },
  get traffic() { return traffic; }, get vehicles() { return vehicles; },
  get parked() { return parked; }, get peds() { return peds; }, get life() { return streetLife; },
  get bikes() { return bikes; },
  get waterPlay() { return waterPlay; },
  get cyclists() { return cyclists; },
  get trains() { return trains; }, get worldMap() { return worldMap; },
  get navigation() { return navigation; }, get minimap() { return minimap; },
  get tickets() { return tickets; }, get phone() { return phone; }, get ticketScreen() { return ticketScreen; },
  // multiplayer session (null in single player). net.onRemoteVehicle is wired
  // to the ghost fleet: a harness asserting "my friend is in a car" should ask
  // __atc.ghosts.pose(uid), not go looking for the car in traffic.
  get net() { return net; },
  get ghosts() { return ghosts; }, get ui() { return ui; },
  get rides() { return rides; },       // a passenger seat in a peer's car (js/netride.js)
  get uid() { return localUid(); },
  // the shared clock, so a harness can prove two tabs agree on the hour
  get tod() { return tod(); }, get heliClaims() { return [..._heliClaims]; },
};

// ---------- the gameplay layer's view of the game ----------
// js/career.js (the owned car, stats, the save) gets the live objects
// through this and through nothing else: getters, because half of them are
// `let`s that are null until boot() has built them, and a snapshot taken at
// attach time would hold the nulls forever.
function careerHost() {
  return {
    tryCar,
    game, input, scene, parked, parkedFleet, footCombat,
    hasCargo: car => !!hunting?.cargo(car),
    get loanCar() { return freeCar?.car; },
    get placement() { return placement; }, get kerb() { return cityLife?.kerb; },
    inspectCar: car => theftActivity?.inspect(car),
    get kubaMarker() { return welcome?.marker; },
    get roadLaw() { return roadLaw; },
    get world() { return world; }, get player() { return player; },
    get vehicles() { return vehicles; }, get traffic() { return traffic; },
    get navigation() { return navigation; }, get worldMap() { return worldMap; },
    get minimap() { return minimap; }, get placeFinder() { return placeFinder; },
    get parkingLots() { return parkingLots; }, get trains() { return trains; },
    get sky() { return sky; },
    hint: ui_hint,
    storyTrain: () => journey?.aboard,
    camReset() { camInit = false; camYaw = player.heading; },
  };
}
window.__atc.career = career;

function stopPremium() {
  if (premiumVisit && pickupVisit === premiumVisit) {
    pickupVisit = null;
    premiumVisit.dispose();
  }
  premiumRuntime?.dispose();
  premiumRuntime = null;
}

function startPremium() {
  const samePlayer = () => (gameAccount()?.uid ?? null) === premiumOwner;
  if (!samePlayer() || !career.welcomeReady()) return;
  const key = profileKeyFor(career, regionId(), relaxed);
  if (!key) return;
  const here = world;
  const current = () => samePlayer() && world === here && !raceChoice;
  const activities = activityRegistry();
  const host = Object.assign(careerHost(), {
    camera, renderer, phone, phoneHome, showPhone, career, wallet, vitals, wanted,
    city: world.city, cityLife, express, tickets, dealer, bikes, theftActivity, welcome, radio,
    regionId, account: gameAccount, profileKey: () => current() ? key : null,
    inInterior: () => !!pickupVisit,
    missionActive: () => !!(journey || meeting || heist || welcome?.filming ||
      travelBlocked(welcome?.campaign()) || activities.mission()),
    registerActivity: activities.register,
    isBusy: ({ except } = {}) => !current() || game.mode !== 'play' || graphicsLost ||
      graphics.active !== 'webgpu' || fistsTaken() || !!(game.car?.testDrive || journey || meeting || heist ||
        raceSession || antiStrike?.open || theftActivity?.busy || spaceflight?.active ||
        visiting() || wanted.stars() || wanted.searching?.() || travelBlocked(welcome?.campaign(), except) ||
        activities.busy(except)),
    openInterior(visit) {
      if (!visit?.scene || !visit.camera || typeof visit.step !== 'function' ||
          typeof visit.dispose !== 'function' || pickupVisit || !graphics.inWorld ||
          host.isBusy() || !walkingNow() || shopping() || hunting?.held) return false;
      premiumVisit = pickupVisit = {
        scene: visit.scene, camera: visit.camera,
        step(dt, aspect) {
          try { return visit.step(dt, aspect); }
          catch (error) { console.warn('[premium] interior', error); return false; }
        },
        dispose() {
          if (premiumVisit !== this) return;
          premiumVisit = null;
          try { visit.dispose(); }
          catch (error) { console.warn('[premium] leave', error); }
        },
      };
      return true;
    },
  });
  Object.defineProperties(host, {
    net: { enumerable: true, get: () => net },
    police: { enumerable: true, get: () => police },
    placement: { enumerable: true, get: () => placement },
    waterPlay: { enumerable: true, get: () => waterPlay },
    hunting: { enumerable: true, get: () => hunting },
    graphicsApi: { enumerable: true, get: () => graphics.active },
    gpuCanvas: { enumerable: true, get: () => graphics.inWorld && graphics.backend?.canvas },
  });
  premiumRuntime = createPremiumRuntime(host);
}

function resetMissionPlayer() {
  // A hospital or station transfer must not move the player a second time.
  if (arrest) dropArrest();
  finishHospitalExit();
  if (vitals.down()) {
    vitals.revive('mission');
    statusbar.hideBanner();
  } else {
    // Drop the previous speed and fall samples without changing health.
    vitals.update(0,{onFoot:true});
  }
  if (waterPlay?.active) waterPlay.reset();
  if (player.cover) leaveCover(player,input);
  player.transitRide = null;
  if (game.heli) { claimHeli(game.heli,false); game.heli = null; }
  if (game.jet) {
    game.jet.throttle = jetThrottle = 0;
    if (game.jet.spawnLife) roomCars?.park(game.jet);
    game.jet = null;
  }
  ignitionKey.cancel();
  fpCabin(null);
  fpHideSelf(false);
  fpView = false;
  $id('speedo').classList.add('hidden');
  hideCarName();
  clearRaceControls();
}

function failureHost() {
  return {
    peds,
    stopMissionInput() {
      clearRaceControls();
      ignitionKey.cancel();
      chatBubbles?.update([],camera);
      if (arrest) dropArrest();
    },
    clearMissionCrime() {
      resetPoliceSpeech();
      crimeLaw?.clear();
      roadLaw?.update(0,null);
      world.incidents?.reset();
    },
    failureReady() {
      const {x,z} = player.pos;
      return career.welcomeReady() && world.terrain.ready(x,z) && world.built.has(chunkKey(x,z));
    },
    failureCamera(dt,scale) {
      world.update(dt*scale,game.car ?? player.pos,{onFoot:!game.car});
      if (!career.welcomeReady()) career.settleMissionGround(dt);
      if (failureOpen() && !fpView && !game.car?.gunAim && !footCombat?.armed) {
        camYaw += dt*.085;
        _lastLookT = performance.now()*.001;
      }
      updateCamera(dt);
      if (graphics.inWorld && graphics.backend) trees?.update(camera,dt*scale,sky?.nightK ?? 0,sky?.lightDir,true);
      grass?.follow(camera.position,dt*scale,getSettings(),climate.bare);
    },
    resumeMissionCar(car) {
      const i = parked.indexOf(car);
      if (i>=0) parked.splice(i,1);
      game.car = car;
      player.setInCar(car);
      claimParked(car,true);
      $id('speedo').classList.remove('hidden');
      if (takeWheel(car)) carStart(car.armourDrive?.engine ?? car.kind);
      radio.enter(car);
    },
  };
}

function mountWelcome() {
  const host = Object.assign(careerHost(), {
    ...failureHost(),
    onKubaLocation: carCameraHint.kubaLocation,
    camera, renderer, phone, wallet, career, vitals, wanted, showPhone, bikes,
    storyCars: heistHost, speakClip, express, tickets, ticketScreen, resetMissionPlayer,
    exitThroughDoor(car) {
      if (game.car === car && player.inCar === car && player.seat === 0) leaveCar(true);
    },
  });
  Object.defineProperty(host, 'police', { get: () => police });
  host.past = memoryHost(host, () => !net && !raceChoice && graphics.active === 'webgpu' && handsFree(), gameAccount);
  host.filmCache = () => graphics.active === 'webgpu' ? graphics.backend?.cache : null;
  if (mobileStart) host.releaseFilmView = (keepFrames = 0) => {
    const cache = host.filmCache();
    if (cache) graphics.backend.mobileViews?.retire(cache, cache.frame - keepFrames);
  };
  if (mobileStart) host.openingPicture = video => {
    if (revealWorld && !graphicsLost && mobileStart.picture(graphics, video)) reveal();
    return !revealWorld && !graphicsLost;
  };
  const skip = e => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.body.dataset.panelOpen) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape' || e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) welcome?.skip();
    }
  };
  const lens = { fov: camera.fov, near: camera.near, far: camera.far, zoom: camera.zoom };
  const toasts = $id('toasts');
  const visibility = toasts?.style.visibility;
  function cinema(on) {
    setOpeningAudio(on);
    document.body.classList.toggle('story-cinema', on);
    if (toasts) toasts.style.visibility = on ? 'hidden' : visibility;
    input.keys.clear();
    input.cancelCombat();
    input.touch.active = false;
    input.takeDrag();
    input.takeWheel();
    if (on) {
      window.addEventListener('keydown', skip, true);
      document.exitPointerLock?.();
    } else {
      window.removeEventListener('keydown', skip, true);
      Object.assign(camera, lens);
      camera.up.set(0, 1, 0);
      camera.updateProjectionMatrix();
      if (freeCar?.car && career.freeOpening() !== 'replay') {
        policeToast('Modrý ' + carLabel(freeCar.car), { icon:'🚙', ms:8500,
          sub: MOBILE ? 'U dveří klepni na Akce · Mobil najdeš v nabídce' : 'E · Nastoupit   F · Světla   Podrž F při stání · Motor   M · Mapa' });
      }
    }
  }
  return createWelcome(host, {
    state: career.kubaCampaign(), modules: welcomeModules, cinema, save: career.saveWelcome, launchRace,
    free: !career.welcome() ? {
      opening: career.freeOpening(),
      finish() {
        if (career.freeOpening() === 'replay') location.reload();
        else career.saveFreeOpening();
      },
      startRace(choice) {
        if (!career.saveFreeVisit()) return false;
        const uid = gameAccount()?.uid ?? null;
        return startVisit({ ...career.live().choice, uid }, launchRace, choice);
      },
    } : null,
    ready: () => game.mode === 'play' && career.welcomeReady() && !document.hidden && !graphicsLost &&
      (!!mobileStart?.opening || !$id('enter-overlay')),
    active: () => !antiStrike?.open && !fistsTaken() && !storyPanelOpen(host) &&
      !dealer?.open && !traders?.exchange && !shopping() && !visiting() && !placement?.view &&
      !player.ragdoll && !player.boarding && !player.exiting && !player.held &&
      !flightNow()?.busy && !spaceflight?.active && !document.hidden && !graphicsLost,
  });
}
