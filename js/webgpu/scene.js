import { VenueData, venueOf } from './venue-data.js';
import { TRAIN_GLASS, trainBeam } from './train-light.js';
import { IndoorPeople } from './indoor-people.js';
import { WindowViews } from './window-views.js';
import { beacon, carShade } from './city-light.js';
import { signalInstance } from './signals.js';
import { packExhaust } from './exhaust.js';
import { VehicleLenses } from './vehicle-lights.js';
import { VehicleShadow } from './vehicle-shadow.js';
import { AirShadows } from './air-searchlight.js';
import { markPerson, personCaster, personFloats } from './person-shadow.js';
import { instanceBlocks, meshBlocks } from './visible-ranges.js';
import { packSoles, packTyres } from './contact-shadows.js';
import { ProbeGrid } from './gi-grid.js';
import { spruceBoughs } from './spruce.js';
import { SeatImages } from './seats.js';
import { packResponseCabin, RESPONSE_DETAIL_SQ } from './response-cabin.js';
import { Woodland } from './woodland.js';
import { PendingGround } from './pending-ground.js';
import { packPassage } from './passage.js';
import { Cemeteries } from '../cemetery/view.js';
import { HillView } from '../kuneticka/horizon.js';
import { hasMeadowBed } from '../meadow-bed.js';
import { streetInstance } from './street-instance.js';
import { cabinFinishes } from '../cabin-light.js';
import { driverHand } from './driver-hands.js';
import { NearModels } from './near-models.js';
import { collectWheelSpray } from './wheel-spray.js';
import { collectRainPools } from './rain-pools.js';
import { RAIN_POOL } from './wet-road.js';
import { cloudFields } from '../clouds.js';
import { CloudVolumes } from './cloud-volumes.js';
import { packCruise } from './cruise-clouds.js';
import * as T from 'three';
import { carBodyData } from '../carbody-data.js';
import { SILVIA_PEARL } from '../carlook.js';
import { distantTree, treeInstance, packGrove, groveValid } from './trees.js';
import { geometryBuffers, upload } from './geometry.js';
import { sceneBuffers } from './scene-buffers.js';
import { walkerLod } from './walker-lod.js';
import { fittedGeometry } from './activewear.js';
import { CROWD_MIN, crowdDensity } from '../characters/crowd-lod.js';
import { writeProduct, writeRect, writeGlass } from './scene-instances.js';
import { collectTreePool } from './tree-views.js';
import { birdInstance, collectBirds } from './birds.js';
import { DOG } from './dog-coat.js';
import { GARMENT, HELD_WEAPON } from './garments.js';
import { airlinerLights } from './airframe.js';
import { packOcean } from './ocean.js';
import { packInland } from './inland-wake.js';
import { writeWalkPose } from './walk-pose.js';
import { poseDistantWalker } from '../characters/walker-posture.js';
import { writeTransform } from './instance-transform.js';

// Instance and pose tables are written once per frame, shared by both passes.
// The firstInstance argument selects the object's range in the table.
export const STRIDE = 40;
const model = new T.Matrix4(), local = new T.Matrix4(), bind = new T.Matrix4();
const identity = new T.Matrix4(), zero = new T.Vector3();
const white = new T.Color();
const pearl = new T.Color(SILVIA_PEARL).toArray(new Float32Array(3));
const spriteSize = new T.Vector3(), spritePoint = new T.Vector3(), spin = new T.Quaternion();
const forward = new T.Vector3(0,0,1);
const matrixAt = T.InstancedMesh.prototype.getMatrixAt;
const version = a => (a?.data ?? a)?.version;
const cabinRows=['uCabA','uCabB','uCabC','uCabS','uDoorA','uDoorB','uDoorC','uCabD'];
const front = (a,b) => a.order - b.order || a.material.id - b.material.id;
// In a packed room, write the closest guests and then the room to depth
// before shading city blocks behind them. Keep transparent passes separate.
const crowdedFront = (a,b) => (a.foreground ?? 2) - (b.foreground ?? 2) ||
  (a.foreground===0 ? a.distance - b.distance : front(a,b));
const back = (a,b) => a.order - b.order || b.distance - a.distance;
const cloudLayer = a => a.iPos && a.iCol && a.iRot;
const supported = m => !m?.isShaderMaterial || m.uniforms?.contacts || m.userData?.flightSurface ||
  venueOf(null,m) || m.name === 'Inland water' || m.name === 'Driver rain' || m.name === 'Driver lens';

function reserve(data, length) {
  if (length <= data.length) return data;
  const next = new Float32Array(Math.max(length, data.length * 2));
  next.set(data);
  return next;
}

export class SceneDraws {
  nearModels = new NearModels();
  venues = new VenueData();
  indoorPeople = new IndoorPeople();
  seats = new SeatImages();
  tails = [];
  carShades = [];
  cityLights = [];
  lenses = new VehicleLenses();
  woodland = new Woodland();
  pendingGround = new PendingGround();
  passages = new Map();
  cemeteries = new Cemeteries();
  hill = new HillView();
  cloudBounds = new T.Sphere();
  volumes = new CloudVolumes();
  worldBounds = new T.Sphere();
  cameraView = new T.Frustum();
  shadowView = new T.Frustum();
  shadowFocus = new T.Vector3();
  projection = new T.Matrix4();
  lightProjection = new T.Matrix4();
  instances = new Float32Array(4096 * STRIDE);
  bones = new Float32Array(16384);
  opaque = [];
  blended = [];
  afterRain = [];
  casters = [];
  peopleCasters = [];
  peopleCells = new Float32Array(personFloats);
  vehicleShadow = new VehicleShadow();
  airShadows = new AirShadows();
  reflectors = [];
  grid = new ProbeGrid();
  windows = new WindowViews();
  origin = new T.Vector3();
  epoch = 0;
  staging = new Float32Array(0);

  prepare({ scene, renderer, camera, sky, settings, lightPools, canopy, world, climate, player }, cache, device) {
    this.ocean=0;
    this.airfield=null;
    this.count = this.boneCount = 0;
    this.passages.clear();
    this.opaque.length = this.blended.length = this.casters.length = this.reflectors.length = 0;
    this.peopleCasters.length = 0;
    this.peopleCells.fill(0);
    this.afterRain.length = 0;
    this.grid.prepare({camera,settings,sky,climate,damage:world?.interiors?.damageVersion},performance.now());
    // The vehicle pools fill here. The pose resolver also uses the frame
    // counter to avoid advancing a character twice for shadow and colour.
    renderer.info.render.frame++;
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    this.camera = camera;
    this.photoGround = !!world?.mats?.ortho;
    this.bare = !!climate?.bare;
    this.tails.length=0;
    this.lenses.count=0;
    this.carShades.length=0;
    this.panorama=null;
    this.cityLights.length=0;
    this.dark=sky.nightK>.08;
    this.night=sky.nightK;
    this.airShadows.prepare(scene,camera.position,sky.nightK);
    // Keep baked transforms precise even far from the map's origin. Camera
    // motion within a neighbourhood only changes the frame uniform.
    if (this.origin.distanceToSquared(camera.position) > 1024*1024) {
      this.origin.copy(camera.position).round();
      this.epoch++;
    }
    this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    this.cameraView.setFromProjectionMatrix(this.projection);
    const rearLens=player?.inCar?.mesh?.userData.cabin?.userData.rearLens;
    this.windows.prepare(camera,this.projection,settings,rearLens,renderer.domElement?.width);
    this.nearModels.prepare(settings);
    scene.onBeforeRender(renderer,scene,camera,null,this.windows.active.length ? this.windows : null);
    this.shadows = !!(settings.shadows && sky.sun.castShadow);
    const ride = this.shadows && settings.shadowRes < 4096 ? player?.inCar : null;
    const vehicleChanged = this.vehicleShadow.prepare(ride, !!ride && !renderer.shadowMap.needsUpdate);
    if (!this.shadows) this.shadowValid = false;
    // A cut can cross the entire map on a half-rate frame. Only reuse
    // the previous projection for continuous motion within its footprint.
    const focus=sky.sun?.target?.position;
    this.refreshShadow = this.shadows && (vehicleChanged || renderer.shadowMap.needsUpdate || !this.shadowValid ||
      !!focus && this.shadowFocus.distanceToSquared(focus) > (.2*sky.sun.shadow.camera.right)**2);
    if (this.refreshShadow) {
      sky.sun.shadow.updateMatrices(sky.sun);
      const sun = sky.sun.shadow.camera;
      this.lightProjection.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse);
      this.shadowView.setFromProjectionMatrix(this.lightProjection);
      if (focus) this.shadowFocus.copy(focus);
    }
    // Resolve the local body before taking any draw snapshots. A borrowed
    // head, hat, held item or shadow can precede the torso in the draw list.
    // Always use the current body after a wardrobe change or a car exit.
    this.seats.crew.prepare(scene,camera,this.cameraView,player,settings,renderer.info.render.frame);
    const actor=player?.mesh?.visible && player._cit?.parts?.cluster;
    this.venues.begin(actor,player,world?.clubs?.duplex);
    this.indoorPeople.begin(world,player,scene);
    const posed=actor?.isSkinnedMesh && actor.visible && actor.layers.test(camera.layers);
    if (posed) {
      actor.onBeforeRender(renderer,scene,camera,actor.geometry,actor.material,null);
      player.mesh.updateMatrixWorld(true);
      if (!Array.isArray(actor.material))
        actor.material.onBeforeRender(renderer,scene,camera,actor.geometry,actor,null);
    }
    // Use the previous view's population for the whole traversal. Otherwise
    // the same person gets a different mesh when the scene order changes.
    let nearbyPeople=0, busyVenue=false;
    let soles;
    this.seats.crew.traverse(scene,o => {
      if (o.isLOD && o.autoUpdate) o.update(camera);
      if (o===lightPools?.glows || o===lightPools?.far?.mesh || (o.isPoints && o.name==='far-land-lights')) {
        if (o.layers.test(camera.layers) && o.material.visible)
          this.cityLights[o.isPoints ? 2 : o===lightPools.glows ? 0 : 1]=o;
        return;
      }
      if (o.isPoints && o.userData.airlinerLights && o.layers.test(camera.layers) && o.material.visible) {
        this.instances=reserve(this.instances,(this.count+o.geometry.attributes.position.count)*STRIDE);
        airlinerLights(this,o,device,cache,STRIDE);
        return;
      }
      if ((!o.isMesh && !o.isSprite) || !o.layers.test(camera.layers) || o === sky.dome ||
          o === lightPools?.pools || o === lightPools?.beams ||
          (o.count === 0 && !o.material?.uniforms?.contacts) || !o.geometry?.attributes.position?.count) return;
      // The shared batch can precede a newly spawned walker. Sample its
      // feet only after this frame's visible skeletons have been resolved.
      if (o.material?.uniforms?.contacts) { soles=o; return; }
      if (o.isSprite && o.name==='Patrol beacon' && (this.dark || o.userData.beaconPower))
        beacon(this.tails,o,camera.position);
      if (o.geometry.attributes.bankNormal && o.geometry.attributes.seed && o.material.uniforms?.edge) {
        if (o.material.visible) this.panorama=o;
        return;
      }
      // Transform the sphere once for all views. Pools with culling disabled
      // deliberately do not promise a current instance bounding sphere.
      const vehicle = o.castShadow && this.vehicleShadow.includes(o);
      const person = o.castShadow && !vehicle && this.shadows && personCaster(o);
      const casts = person || (o.castShadow && !vehicle && this.refreshShadow);
      let sphere;
      const pool=o.userData.treePool;
      if (!pool && !o.isSprite && (o.frustumCulled || casts)) {
        const source=o.boundingSphere!==undefined ? o : o.geometry;
        if (!source.boundingSphere) source.computeBoundingSphere();
        sphere=this.worldBounds.copy(source.boundingSphere).applyMatrix4(o.matrixWorld);
        // A locomotive outside the view can still light track in the view.
        if (this.dark && o.userData.trainBeam) trainBeam(this.tails,o,sphere.center,camera.position);
      }
      const inView = !o.frustumCulled || (o.isSprite ? this.cameraView.intersectsSprite(o) : this.cameraView.intersectsSphere(sphere));
      const shadow = vehicle || (casts && (pool || (sphere ? this.shadowView.intersectsSphere(sphere) : this.shadowView.intersectsObject(o))));
      if (person && shadow) markPerson(this.peopleCells,this.lightProjection,camera.position,sphere,settings.shadowRes);
      const indirect = this.grid.refresh && (pool || this.grid.intersects(o,sphere));
      const mirror=this.windows.active.length ? this.windows.intersects(o,sphere) : 0;
      const air = this.airShadows.count && this.airShadows.intersects(o,sphere);
      if (!inView && !shadow && !indirect && !mirror && !air) return;
      // Visibility hooks resolve a person's pose, clothing and LOD.
      if (o.material.userData?.airfield) {
        if (inView && o.material.visible) this.airfield=o;
        return;
      }
      if (o.userData.wheelSpray) {
        if (inView && o.material.visible) {
          this.instances=reserve(this.instances,(this.count+o.geometry.instanceCount)*STRIDE);
          collectWheelSpray(this,o,device,cache,STRIDE);
        }
        return;
      }
      if (o.userData.flightClouds || cloudLayer(o.geometry.attributes)) {
        if (!inView || !o.material.visible) return;
        const field=cloudFields.get(o);
        if (!o.userData.flightClouds && !field) return this.clouds(device,cache,o);
        const count=field ? this.volumes.collect(field,camera,this.cameraView,climate.cloud)
          : this.volumes.collectFlight(o,camera,this.cameraView);
        if (!count) return;
        this.instances=reserve(this.instances,(this.count+count)*STRIDE);
        this.volumes.pack(this.instances,this.count*STRIDE,STRIDE,field ?? this.volumes,camera.position,
          field && world?.brezuvky?.cloudLight);
        this.blended.push({volume:true,compact:settings.preset==='low',material:o.material,first:this.count,count,
          order:field ? o.renderOrder : -899,distance:Infinity});
        this.count+=count;
        return;
      }
      if (!supported(o.material)) return;
      // Only door mirrors need the nearby vehicle table.
      if (inView && o.material?.name==='Driver lens')
        o.material.uniforms.live.value=o===this.windows.rear.lens;
      if (inView && !o.isSprite) this.windows.track(o);
      if (o.hgAudience!==undefined) {
        o.hgDensity=Math.max(o.hgAudience,this.crowdDensity || 0);
        // The root sits at the feet. A raised camera is much closer to
        // the upper body, particularly in the first row of a crowd.
        o.hgRange2=sphere ? camera.position.distanceToSquared(sphere.center) : Infinity;
        if (inView && o.hgRange2<16*16) {
          nearbyPeople++;
          if (o.hgAudience>=CROWD_MIN) busyVenue=true;
        }
      }
      if ((inView || mirror || ((shadow || air) && o.isSkinnedMesh)) && (!posed || o!==actor)) {
        // Keep the receiver in the draw list, skipping only foreign target captures.
        if (!o.userData.interiorMirror && !o.onBeforeRender.webglOnly) {
          const promoted = o.onBeforeRender(renderer,scene,camera,o.geometry,o.material,null);
          if (!o.visible && promoted?.isSkinnedMesh && promoted.visible) {
            o = promoted;
            o.onBeforeRender(renderer,scene,camera,o.geometry,o.material,null);
          }
        }
        // Ultra copies the resolved pose into its display skeleton and
        // positions hair/glasses in the material hook, before child draws.
        if (o.visible && o.isSkinnedMesh && !Array.isArray(o.material))
          o.material.onBeforeRender(renderer,scene,camera,o.geometry,o,null);
      }
      if (!o.visible) return;
      const g = o.geometry?.userData.poseHand ? driverHand(o) :
        o.material?.defines?.TREE_CROWN !== undefined ? distantTree(this.bare) :
        o.geometry.userData?.spruce ? spruceBoughs(o.geometry) : o.geometry;
      if (Array.isArray(o.material)) {
        for (const group of g.groups)
          this.collect(device,cache,o,g,o.material[group.materialIndex],group,camera,inView,shadow,indirect,mirror,air);
      } else this.collect(device,cache,o,g,o.material,null,camera,inView,shadow,indirect,mirror,air);
    });
    if (soles) {
      soles.onBeforeRender(renderer,scene,camera,soles.geometry,soles.material,null);
      this.collect(device,cache,soles,soles.geometry,soles.material,null,camera,true,false);
    }
    collectRainPools(this,device,cache,world,camera,climate);
    this.pendingGround.update(world,camera.position);
    this.cemeteries.update(world,camera.position,settings);
    for (const m of this.cemeteries.meshes) {
      const visible=this.cameraView.intersectsObject(m);
      const shadow=this.refreshShadow && m.castShadow && this.shadowView.intersectsObject(m);
      if (visible || shadow) this.collect(device,cache,m,m.geometry,m.material,null,camera,visible,shadow);
    }
    const hill=this.hill.visible(world,camera,this.cameraView,sky,climate);
    if (hill) this.collect(device,cache,hill,hill.geometry,hill.material,null,camera,true,false);
    for (const m of this.pendingGround.meshes.values()) if (this.cameraView.intersectsObject(m))
      this.collect(device,cache,m,m.geometry,m.material,null,camera,true,false);
    const wood=this.woodland;
    wood.update(world,camera.position,canopy,settings,climate,sky);
    if (wood.strength>0) for(const m of wood.meshes) {
      if (m.count && ((settings.grass!==false && !this.bare) || m.material.userData.woodland!==22))
        this.collect(device,cache,m,m.geometry,m.material,null,camera,true,false);
    }
    this.crowdDensity=crowdDensity(this.crowdDensity,nearbyPeople);
    this.opaque.sort(busyVenue || this.crowdDensity ? crowdedFront : front);
    this.blended.sort(back);
    this.afterRain.sort(back);
  }

  // Clouds are already depth-sorted by clouds.js. Put the camera-facing
  // quads into one dynamic draw, retaining wind, tint and local illumination.
  clouds(device,cache,o) {
    const g=o.geometry, {iPos:p,iCol:c,iRot:r}=g.attributes;
    const count=Math.min(g.instanceCount,p.count);
    if (!count) return;
    const first=this.count;
    this.instances=reserve(this.instances,(this.count+count)*STRIDE);
    const out=this.instances, eye=this.camera.position;
    for (let i=0;i<count;i++) {
      this.cloudBounds.center.fromBufferAttribute(p,i);
      this.cloudBounds.radius=p.getW(i)*.708;
      if (!this.cameraView.intersectsSphere(this.cloudBounds)) continue;
      const k=this.count++*STRIDE;
      spritePoint.copy(this.cloudBounds.center).sub(eye);
      spriteSize.setScalar(p.getW(i));
      spin.setFromAxisAngle(forward,Math.atan2(r.getY(i),r.getX(i))).premultiply(this.camera.quaternion);
      model.compose(spritePoint,spin,spriteSize).toArray(out,k);
      out.fill(0,k+16,k+STRIDE);
      for (let j=0;j<4;j++) out[k+16+j]=c.array[i*4+j];
      out[k+27]=out[k+28]=out[k+29]=1;
      out[k+38]=+o.material.uniforms.map.value.flipY;
    }
    if (this.count>first) this.blended.push({buffers:geometryBuffers(device,cache.get(g),g),material:o.material,
      start:0,size:g.index.count,first,count:this.count-first,order:o.renderOrder,distance:Infinity});
  }

  collect(device, cache, o, g, m, group, camera, visible, shadow, indirect=false, mirror=0, air=0) {
    if (!m?.visible || !supported(m)) return;
    // The solid proxy inside a coach casts a shadow only. Its white basic
    // material must never cover the view through the windows.
    const shadowOnly = o.castShadow && m.colorWrite===false && !m.depthWrite;
    if (shadowOnly) {
      if (!shadow) return;
      visible=false;
    }
    // A flat still uses its deformed geometry until it is repaired.
    if (o.rimGeometry && !o.userData.rubber) g = o.rimGeometry;
    if (o.hgDetail) {
      o.hgMotion = visible ? o.hgDetail(camera) : null;
      if (o.hgMotion) g = o.hgMotion.geometry;
    }
    if (o.hgFace && visible) g = o.hgFace(g,camera);
    if (o.hgCut) g = o.hgCut(g);
    const sports = !this.bare && (o.streetClothes ?? o.instanceColor?.clothes?.[0])?.activewear;
    if (sports) g = fittedGeometry(g, o.geometry.userData.hgLevel, sports);
    const base = g;
    if (visible && this.nearModels.enabled) g = this.nearModels.geometry(o, g);
    const start = Math.max(group?.start ?? 0,g.drawRange.start);
    const end = Math.min(g.index?.count ?? g.attributes.position.count,
      g.drawRange.start + g.drawRange.count, group ? group.start+group.count : Infinity);
    if (end-start < 3) return;
    const first = this.count;
    const count = o.isInstancedMesh ? Math.min(o.count,o.instanceMatrix.count) : 1;
    if (count < 1) return;
    const buffers = cache.get(g);
    // The covered opening collects the same visible geometry as a real
    // draw. Walker LOD already needs its index during collection.
    if (this.openingGeometry && !o.hgWalkers) this.openingGeometry.add(g);
    else sceneBuffers(device,buffers,g);
    const pos = o.matrixWorld.elements, eye = camera.position;
    const draw = { buffers, material:m, start, size:end-start, first, count, order:o.renderOrder, blocks:null, kind:-1,
      facade:undefined, retained:undefined, leaves:undefined, boughs:undefined, crown:undefined,
      distance:(pos[12]-eye.x)**2 + (pos[13]-eye.y)**2 + (pos[14]-eye.z)**2 };
    if (o.carFinish?.decal) draw.poster = o.carFinish.decal;
    if (g.userData?.responseBaseCount && draw.distance>RESPONSE_DETAIL_SQ) draw.size=g.userData.responseBaseCount;
    if (o.userData.treePool) {
      const views=1+Number(shadow)+Number(indirect)+(mirror ? this.windows.active.length : 0);
      this.instances=reserve(this.instances,(first+count*views)*STRIDE);
      this.staging=reserve(this.staging,count*STRIDE);
      return collectTreePool(this,draw,o,g,eye,STRIDE,shadow,indirect,mirror);
    }
    // Match precipitation.js (40) and driver-rain.js (43). Preserve
    // material depth tests against solid hands, dashboard and mirrors.
    const queue = !m.transparent ? this.opaque : o.renderOrder > 40 ? this.afterRain : this.blended;
    const walkers=visible && this.indoorPeople.world && o.isInstancedMesh &&
      m.uniforms?.uFarPose && !o.parent?.isCitizen;
    if (visible && !walkers) queue.push(draw);
    // The local close-up is only useful in the main view. Reuse its
    // instance data but keep stock geometry in shadows and reflections.
    const aux = base !== g && (shadow || indirect || mirror)
      ? { ...draw, buffers:geometryBuffers(device,cache.get(base),base),
          size:base.index?.count ?? base.attributes.position.count } : draw;
    if (shadow && (m.depthWrite || shadowOnly)) {
      const list = this.vehicleShadow.includes(o) ? this.vehicleShadow.casters :
        personCaster(o) ? this.peopleCasters : this.casters;
      list.push(aux);
    }
    if (air && m.depthWrite && !m.transparent && !m.alphaTest) this.airShadows.collect(air,draw);
    if (indirect && m.depthWrite && !m.transparent && !m.isMeshBasicMaterial) this.reflectors.push(aux);
    if (mirror && m.depthWrite && !m.transparent && !m.isShaderMaterial) {
      for(let i=0;i<this.windows.active.length;i++) if(mirror & (1<<i)) this.windows.active[i].draws.push(aux);
    }
    if (o.isSkinnedMesh) o.skeleton.update();
    if (m.map?.matrixAutoUpdate) m.map.updateMatrix();
    const attr = g.attributes;
    if (attr.iFlap) {
      this.instances = reserve(this.instances, (first+count)*STRIDE);
      return collectBirds(this,draw,o,eye,indirect);
    }
    const tree = m.defines?.TREE_CROWN !== undefined ? 10 :
      m.defines?.TREE_NEAR !== undefined ? (attr.sprayUV ? 13 : 12) : 0;
    if (tree) {
      draw.kind=tree;
      draw.crown=tree===10 && !this.bare;
      draw.boughs=!!o.geometry.userData?.spruce;
      draw.leaves=tree===13 || draw.boughs;
    }
    const venue=o===this.venues.actor && this.venues.wash || venueOf(o,m) ||
      this.indoorPeople.forMesh(o,m);
    if (!venue && count >= 24 && !group && !attr.skinIndex && !attr.iPaint && !attr.chassis && !attr.sigState &&
        (!tree || tree===10) && !m.uniforms?.contacts && this.retain(device,cache,o,g,m,draw,tree===10)) return;
    this.instances = reserve(this.instances, (first+count)*STRIDE);
    if (count > 8 && !attr.skinIndex && !attr.iPaint &&
        !attr.chassis && !m.uniforms?.contacts) {
      this.batchInstances(o,g,m,count,eye);
    } else for (let i=0; i<count; i++) this.instance(o,g,m,i,eye,visible);
    if (venue) this.venues.pack(this,draw,o,venue,STRIDE,reserve);
    if (visible && m.depthWrite && m.depthTest && !m.transparent) {
      if (o.hgAudience!==undefined) draw.foreground=0;
      else if (venue) draw.foreground=1;
    }
    draw.facade=this.instances[first*STRIDE+27]===15;
    if(!tree && !venue) draw.kind=this.instances[first*STRIDE+27];
    if (aux !== draw) aux.kind = draw.kind;
    if (o.hgWalkers && (g===o.geometry || g.userData.crowdIndex) && !group && start===0)
      walkerLod(device,draw,o,camera,this.instances,STRIDE,g.userData.crowdIndex);
    if (walkers) {
      if (venue) queue.push(draw);
      else this.indoorPeople.walkers(this,queue,draw,o,STRIDE,reserve);
    }
    if(!tree && !group && !m.isShaderMaterial && (visible || mirror || air))
      draw.blocks=meshBlocks(o,g,draw,this.instances[first*STRIDE+27]);
    if (tree) {
      const end=this.count*STRIDE;
      this.count=first;
      for (let k=first*STRIDE; k<end; k+=STRIDE) {
        if (!treeInstance(this.instances,k,eye,tree,this.bare)) continue;
        const to=this.count++*STRIDE;
        if (to!==k) this.instances.copyWithin(to,k,k+STRIDE);
      }
      draw.count=this.count-first;
    }
  }

  retain(device,cache,o,g,m,draw,grove=false) {
    const record = cache.get(o);
    const { instanceMatrix:matrix, instanceColor:color } = o;
    const { aUvRect:rect, aLit:lit, aHome:home, position } = g.attributes;
    const positionVersion=version(position);
    // The first tint may be black and the first atlas cell may suppress
    // emission. Those two values are not always represented in slot zero.
    const tint=color && m.color, emission=rect && m.emissive;
    const { count } = draw;
    // Objects re-written each frame use the single dynamic upload instead.
    if (record.changed === cache.frame-1 && record.matrixVersion !== matrix.version) {
      record.changed = cache.frame;
      record.matrixVersion = matrix.version;
      record.signature = null;
      return false;
    }
    let dirty = record.epoch !== this.epoch || record.matrix !== matrix || record.matrixVersion !== matrix.version ||
      record.position!==position || record.positionVersion!==positionVersion ||
      record.color !== color || record.colorVersion !== version(color) || record.count !== count ||
      record.rect !== rect || record.rectVersion !== version(rect) || record.lit !== lit || record.litVersion !== version(lit) ||
      record.home !== home || record.homeVersion !== version(home) || record.material !== m || !record.signature ||
      record.tintR!==tint?.r || record.tintG!==tint?.g || record.tintB!==tint?.b ||
      record.lightR!==emission?.r || record.lightG!==emission?.g || record.lightB!==emission?.b ||
      record.intensity!==(emission && m.emissiveIntensity) ||
      record.size!==draw.size || record.transparent!==m.transparent || !record.parent.equals(o.matrixWorld) ||
      record.grove !== grove || (grove && !groveValid(record,this.bare));
    // The first instance includes the parent transform, tint, UV matrix and
    // material properties whose edits need not bump any Three.js version.
    const live = this.instances, first = this.count;
    this.instances = this.staging = reserve(this.staging,count*STRIDE);
    this.count = 0;
    const atlas=this.instance(o,g,m,0,this.origin);
    if (!dirty) {
      for (let k=0;k<STRIDE;k++) if (this.staging[k] !== record.signature[k]) { dirty = true; break; }
    }
    if (dirty) {
      Object.assign(record,{epoch:this.epoch,matrix,matrixVersion:matrix.version,color,colorVersion:version(color),
        count,rect,rectVersion:version(rect),lit,litVersion:version(lit),home,homeVersion:version(home),
        tintR:tint?.r,tintG:tint?.g,tintB:tint?.b,
        lightR:emission?.r,lightG:emission?.g,lightB:emission?.b,intensity:emission && m.emissiveIntensity,
        size:draw.size,transparent:m.transparent,parent:(record.parent ?? new T.Matrix4()).copy(o.matrixWorld),
        position,positionVersion,material:m,changed:cache.frame,signature:this.staging.slice(0,STRIDE)});
      if (rect || lit) {
        this.batchTail(o,g,m,count,this.origin,atlas);
      } else {
        this.count = 0;
        this.batchInstances(o,g,m,count,this.origin);
      }
      record.grove=grove;
      const kept=grove ? packGrove(this.staging,STRIDE,count,this.origin,record,this.bare) : count;
      record.blocks=!grove && !m.isShaderMaterial && !m.transparent
        ? instanceBlocks(g,draw,this.staging,this.origin,STRIDE) : null;
      for (let k=33;k<kept*STRIDE;k+=STRIDE) this.staging[k] = -1;
      if (kept) record.vertices = upload(device,record.vertices,this.staging.subarray(0,kept*STRIDE),GPUBufferUsage.STORAGE);
    }
    this.instances = live;
    this.count = first;
    if (grove) draw.count=record.treeCount;
    draw.retained = record;
    draw.blocks = record.blocks;
    if(!grove) draw.kind=record.signature[27];
    draw.first = 0;
    return true;
  }

  batchInstances(o,g,m,count,eye) {
    // All instances in a plain batch have the same material. Prepare it
    // once, then compose transforms and apply per-slot colour or phase.
    const atlas=this.instance(o,g,m,0,eye);
    this.batchTail(o,g,m,count,eye,atlas);
  }

  batchTail(o,g,m,count,eye,atlas) {
    const out=this.instances, first=(this.count-1)*STRIDE;
    const { aUvRect:rect, aLit:lit, aHome:home }=g.attributes;
    // House finishes can vary with wall thickness. Keep their per-slot
    // classification, custom matrices and special material hooks intact.
    if ((rect || lit) && (!atlas || m.userData.houseFinish || m.vehicleMud || o.getMatrixAt!==matrixAt)) {
      for (let i=1;i<count;i++) this.instance(o,g,m,i,eye);
      return;
    }
    const tint = o.instanceColor, c = m.color ?? white, phases = g.attributes.sigState;
    const data = o.getMatrixAt===matrixAt && o.instanceMatrix.array;
    for (let i=1; i<count; i++) {
      const k = this.count++ * STRIDE;
      out.copyWithin(k+16,first+16,first+STRIDE);
      if (phases) signalInstance(out,k,phases.getX(i),m.emissiveIntensity);
      if (data) writeProduct(out,k,o.matrixWorld.elements,data,i*16,eye);
      else {
        o.getMatrixAt(i,local);
        model.multiplyMatrices(o.matrixWorld,local);
        writeTransform(out,k,model,eye);
      }
      if (tint) {
        out[k+16] = c.r*tint.getX(i);
        out[k+17] = c.g*tint.getY(i);
        out[k+18] = c.b*tint.getZ(i);
      }
      if (atlas===7) {
        // A negative first atlas rectangle masks the underlying emission.
        if (out[first+30]<0) {
          out[k+20]=m.emissive ? m.emissive.r*m.emissiveIntensity : 0;
          out[k+21]=m.emissive ? m.emissive.g*m.emissiveIntensity : 0;
          out[k+22]=m.emissive ? m.emissive.b*m.emissiveIntensity : 0;
        }
        writeRect(out,k,rect,i);
      } else if (atlas===8) writeGlass(out,k,lit,home,i);
    }
  }

  pose(o, i, texture) {
    const dog = o.userData.dogPoses?.[i];
    if (dog) {
      const start = this.boneCount;
      this.boneCount += dog.length;
      this.bones = reserve(this.bones,this.boneCount);
      this.bones.set(dog,start);
      return 1+start/16;
    }
    if (o.isSkinnedMesh) {
      const skeleton = o.skeleton, palette = o.hgMotion?.bones ?? skeleton.boneMatrices;
      const size = o.hgMotion ? palette.length : skeleton.bones.length * 16;
      const start = this.boneCount;
      this.boneCount += size;
      this.bones = reserve(this.bones,this.boneCount);
      // Citizens bind in model space. Fold their current inverse into
      // the palette directly, keeping the general path for imported rigs.
      if (o.bindMatrix.equals(identity)) {
        const a = o.bindMatrixInverse.elements, b = palette;
        for (let j=0; j<size; j+=16) writeProduct(this.bones,start+j,a,b,j,zero);
      } else {
        for (let j=0; j<size; j+=16) {
          bind.fromArray(palette,j).premultiply(o.bindMatrixInverse)
            .multiply(o.bindMatrix).toArray(this.bones,start+j);
        }
      }
      return 1+start/16;
    }
    if (!texture || !o.instanceColor) return 0;
    const { width } = texture.image;
    const start = this.boneCount;
    this.boneCount += width/3*16;
    this.bones = reserve(this.bones,this.boneCount);
    const color = o.instanceColor;
    if (texture.userData?.nextPoseRow && color.getY(i) > 0) {
      const walk = color.walkers?.[i];
      if (!walk || walk.detail < 1) writeWalkPose(this.bones,start,texture,color.getX(i),color.getY(i),color.getZ(i));
      if (walk) poseDistantWalker(walk,this.bones,start);
      return 1+start/16;
    }
    const row = Math.round(color.getX(i));
    const data = texture.poseRows?.data ?? texture.image.data;
    let at = texture.poseRows ? texture.poseRows.offset(row) : row*width*4;
    for (let b=start; b<this.boneCount; b+=16,at+=12) {
      for (let col=0; col<4; col++) {
        const j = b+4*col;
        this.bones[j]=data[at+col]; this.bones[j+1]=data[at+4+col];
        this.bones[j+2]=data[at+8+col]; this.bones[j+3]=col === 3 ? 1 : 0;
      }
    }
    return 1+start/16;
  }

  instance(o,g,m,i,eye,visible=true) {
    const out = this.instances, k = this.count++ * STRIDE;
    const a = g.attributes;
    const contacts = m.uniforms?.contacts?.value.image.data;
    let transform = model;
    if (o.isSprite) {
      spriteSize.setFromMatrixScale(o.matrixWorld);
      spritePoint.setFromMatrixPosition(o.matrixWorld);
      if (o.userData.beaconPower) {
        // Pull only the flare through the lens cover. Preserve depth
        // testing against intervening vehicles and buildings.
        const d=spritePoint.distanceTo(eye);
        spritePoint.lerp(eye,.17/Math.max(d,1));
        spriteSize.multiplyScalar((.81+.28*this.night+.24*o.userData.beaconPower)*
          (1+Math.min(1.6,Math.max(0,d-30)*.014)));
      }
      if (!m.sizeAttenuation) {
        const d = -model.copy(this.camera.matrixWorldInverse).multiply(o.matrixWorld).elements[14];
        spriteSize.multiplyScalar(d);
      }
      spin.setFromAxisAngle(forward,m.rotation).premultiply(this.camera.quaternion);
      model.compose(spritePoint,spin,spriteSize);
      local.makeTranslation(.5-o.center.x,.5-o.center.y,0);
      model.multiply(local);
    } else if (contacts) {
      const t = i*20, s = contacts[t+3]*(.48+.56*contacts[t+6]);
      model.set(s,0,0,contacts[t],s*contacts[t+4],-s*contacts[t+5],1,contacts[t+1],
        0,-s,0,contacts[t+2],0,0,0,1);
    } else if (o.isInstancedMesh) {
      o.getMatrixAt(i,local);
      model.multiplyMatrices(o.matrixWorld,local);
    } else transform = o.matrixWorld;
    writeTransform(out,k,transform,eye);
    const skin = a.skinIndex ? this.pose(o,i,m.uniforms?.uFarPose?.value) : 0;
    const garment = skin && (o.streetClothes ?? o.instanceColor?.clothes?.[i] ?? m.userData.garment);
    const paint = a.iPaint;
    const tint = (!skin || o.userData.dogPoses) && o.instanceColor;
    const c = m.color ?? white;
    out[k+16] = paint ? paint.getX(i) : c.r * (tint ? tint.getX(i) : 1);
    out[k+17] = paint ? paint.getY(i) : c.g * (tint ? tint.getY(i) : 1);
    out[k+18] = paint ? paint.getZ(i) : c.b * (tint ? tint.getZ(i) : 1);
    out[k+19] = m.transparent ? m.opacity : 1;
    out[k+20] = m.emissive ? m.emissive.r*m.emissiveIntensity : 0;
    out[k+21] = m.emissive ? m.emissive.g*m.emissiveIntensity : 0;
    out[k+22] = m.emissive ? m.emissive.b*m.emissiveIntensity : 0;
    if (o.userData.beaconPower) {
      // Instance gain keeps two units sharing a material independent.
      const gain=o.userData.beaconPower;
      if (o.isSprite) out[k+19]*=gain*(1.72-.93*this.night);
      else {
        const intensity=gain*(3.25-1.91*this.night);
        out[k+20]*=intensity;
        out[k+21]*=intensity;
        out[k+22]*=intensity;
      }
    }
    out[k+23] = m.emissiveMap ? 1 : 0;
    // Opaque vehicle parts have no emission texture. Point to one dynamic
    // matrix in the pose upload, independent of the cabin or door slots.
    if (m.vehicleMud) {
      out[k+23] = -4 - this.boneCount / 16;
      this.bones = reserve(this.bones, this.boneCount + 16);
      this.bones.set(m.vehicleMud, this.boneCount);
      this.boneCount += 16;
    }
    if (m.userData.orthoDetail && hasMeadowBed(eye)) out[k+23]=-1;
    out[k+24] = m.roughness ?? .95;
    out[k+25] = m.metalness ?? 0;
    out[k+26] = m.alphaTest || 0;
    // Inland water also has a surf attribute. It encodes the bank, not paving.
    out[k+27] = m.userData.burial || m.userData.woodland || (m.name === 'Inland water' ? 4 : a.cfx ? 2 : m.userData.orthoDetail ? 11 :
      m.userData.streetSurface || a.surf ? 3 : (m.isMeshBasicMaterial || o.isSprite) ? 1 : 0);
    if (this.photoGround && m.userData.farPhoto) out[k+27]=11;
    // The ground pass supplies its own roughness. Use the spare float
    // for the age of the first image, shared by all cells on this tile.
    if (out[k+27]===11) out[k+24]=m.userData.photoAt ?? -1;
    const uv = m.map?.matrix.elements;
    out[k+28] = uv?.[0] ?? 1; out[k+29] = uv?.[4] ?? 1;
    out[k+30] = uv?.[6] ?? 0; out[k+31] = uv?.[7] ?? 0;
    out[k+32] = m.vertexColors && a.color ? 1 : 0;
    out[k+33] = o.passageCut && !skin ? packPassage(this,o.passageCut,eye,reserve) : skin;
    out[k+34] = m.polygonOffset ? m.polygonOffsetUnits * 0.00000006 : 0;
    out[k+35] = m.fog ? 1 : 0;
    out[k+36] = uv?.[3] ?? 0; out[k+37] = uv?.[1] ?? 0;
    out[k+38] = m.map?.flipY ? 1 : 0;
    // The flat street bed under the raised carriageway receives only.
    const bed=out[k+27]===3 && !o.castShadow && a.surf && !a.uv;
    out[k+39] = o.receiveShadow ? (bed ? 2 : 1) : 0;
    let atlas=0;
    if (o.userData.exhaustJet) {
      packExhaust(out,k,o.userData.exhaustJet,this.tails);
    } else if (m.userData.trainGlazing) {
      out[k+27]=TRAIN_GLASS;
    } else if (m.userData.rainPool) {
      out[k+27]=RAIN_POOL;
      out[k+24]=-o.position.y;
    } else if (m.userData.roomFinish) {
      // Positive values retain the canvas Y flip. A plain mapped surface
      // uses 1, the five metric finishes use 2 through 6.
      const {code,x,y}=m.userData.roomFinish;
      out[k+38]=code;
      out[k+28]=x;
      out[k+29]=y;
      if (code===5) { out[k+24]=.38; out[k+25]=.58; }
      if (code===6) out[k+24]=.46;
    } else if (m.name==='Cabin glazing') {
      out[k+27]=29;
      out[k+37]=((o.finishSource?.carFinish?.code ?? 0)%4)*.34;
    } else if (a.sigState) {
      signalInstance(out,k,a.sigState.getX(i),m.emissiveIntensity);
    } else if (m.userData.flightSurface==='ocean') {
      this.ocean=packOcean(out,k,m,eye);
    } else if (m.userData.flightSurface==='cruiseClouds') {
      packCruise(out,k,m);
    } else if (m.userData.flightSurface==='runway') {
      out[k+16]=m.uniforms.strength.value;
    } else if (m.userData.airliner || m.userData.aircraft) {
      out[k+27]=m.userData.airliner ? 83 : 84;
    } else if (a.aSurvey) {
      out[k+27]=82;
    } else if (m.userData.islandRelief?.band.value.z>0) {
      out[k+23]=-3;
    } else if (o.userData.dogPoses) {
      out[k+27] = DOG;
    } else if (m.userData.heldWeapon) {
      out[k+27] = HELD_WEAPON;
    } else if (garment) {
      // clothFinish supplies the actual roughness. The bind eye height is
      // shared by all outfits, without enlarging the per-instance palette.
      if (m.userData.portraitY) out[k+24]=-m.userData.portraitY;
      // Dressed bodies have no emission map. A negative slot points to
      // their cut and dye data immediately after the skeleton.
      out[k+27] = GARMENT;
      out[k+23] = -this.boneCount / 16;
      const rows = g.userData.activewear ? garment.activewear.rows : this.bare && garment.winter ? garment.winter : garment;
      this.bones = reserve(this.bones, this.boneCount + rows.length);
      this.bones.set(rows, this.boneCount);
      this.boneCount += rows.length;
    } else if (a.iFlap) {
      birdInstance(out,k,a,i);
    } else if (a.laid && o.userData.rutClock) {
      out[k+27]=25;
      out[k+36]=o.userData.rutClock.value;
    } else if (o.name==='skidmarks') {
      out[k+27]=24;
    } else if (m.name === 'Inland water') {
      packInland(out,k,m,eye);
    } else if (m.name === 'Driver lens') {
      const {nearCar,carTint,back,eye:lens}=m.uniforms;
      out[k+27]=17;
      out[k+34]=-.00008;
      if(o===this.windows.rear.lens) {
        out[k+36]=-this.windows.rear.width;
        return atlas;
      }
      out[k+16]=lens.value.x-eye.x;
      out[k+17]=lens.value.y-eye.y;
      out[k+18]=lens.value.z-eye.z;
      back.value.toArray(out,k+20);
      out[k+23]=o.userData.lensHeight ?? 1.12;
      out[k+37]=o.userData.loose ?? 0;
      out[k+36]=this.boneCount/16;
      this.bones=reserve(this.bones,this.boneCount+32);
      for (let j=0;j<4;j++) {
        const c=nearCar.value[j], offset=this.boneCount+j*4;
        this.bones.set([c.x-eye.x,c.y-eye.y,c.z-eye.z,c.w],offset);
        carTint.value[j].toArray(this.bones,offset+16);
      }
      this.boneCount+=32;
    } else if (m.name === 'Driver rain') {
      const u=m.uniforms;
      out[k+27] = 16;
      u.dash.value.toArray(out,k+16);
      u.pane.value.toArray(out,k+36);
      out[k+39] = u.normalIn.value.y;
      out[k+24] = u.low.value;
      out[k+25] = u.slush.value;
      out[k+26] = u.cycle.value;
      out.set([u.phase.value,u.amount.value,u.seconds.value,u.speed.value],k+20);
      out.set([u.reach.value,u.halfWidth.value,u.normalIn.value.z,u.base.value],k+28);
    } else if (a.cfx) {
      // The armoured shell has a shared material. Its donor still owns
      // the per-car brake, lamp and crew state under the hidden group.
      const response = g.userData.responseCabin;
      const part = g.userData.tankPart;
      const donor = response || part==='hull';
      const state = donor ? o.parent?.parent?.userData.carState : carBodyData.get(m);
      const finish = o.carFinish ?? o.finishSource?.carFinish;
      if (finish?.paint) {
        finish.paint.toArray(out,k+16);
        out[k+24]=finish.surface.roughness;
        out[k+25]=finish.surface.metalness;
      }
      // 0 off, 1 automatic, 2 full lamps even in daylight. Keep the
      // occupancy and brake bits independent of the driver's switch.
      const manual = donor ? state?.body?.userData.headlights : o.userData.headlights;
      out[k+20] = paint ? paint.getW(i) >> 1 : manual == null ? state?.lit ?? 0 : manual ? 2 : 0;
      out[k+21] = state?.brake ?? 0;
      out[k+22] = a.iLook?.getX(i) ?? m.clearcoat ?? 1;
      // Body vertices use their own decal UVs. Reuse the free matrix
      // coefficient for the angle-sensitive colour of this paint.
      out[k+37] = !donor && !part && out[k+16] === pearl[0] &&
        out[k+17] === pearl[1] && out[k+18] === pearl[2] ? 1 : 0;
      if (this.dark && (out[k+20] || (manual === false && out[k+21])))
        this.lenses.collect(g,out,k,out[k+21],this.tails);
      if (!part || part==='hull') carShade(this.carShades,g,out,k);
      const cab = m.userData.glassU;
      if (response) {
        packResponseCabin(this,k,response,state,reserve);
      } else if (cab?.uCabC && !paint) {
        const requested=this.seats.requested;
        const rows=cab.uCabP?.value;
        const show=cab.uCabD.value.w>1.5 || (cab.uCabD.value.w>.5 && state?.lit);
        out[k+28]=show ? (rows?.x>=0 ? this.seats.row(rows.x) : -2) : -1;
        out[k+29]=this.seats.row(rows?.y);
        out[k+30]=Math.sign(cab.uCabW?.value?.x || -1);
        out[k+31]=cab.uCabPose?.value.x ?? 0;
        // Share the dynamic pose upload. Two matrices hold eight cabin
        // vectors, indexed only by the near vehicle fragment shader.
        out[k+36] = 1+this.boneCount/16;
        this.bones = reserve(this.bones,this.boneCount+32);
        for (const key of cabinRows) {
          cab[key].value.toArray(this.bones,this.boneCount);
          this.boneCount+=4;
        }
        finish?.seat?.toArray(this.bones,this.boneCount-20);
        this.seats.crew.pack(this,o,g,k,reserve);
        // Keep the packed UVs and pose identical for every pass. Only the
        // main cabin shader samples portraits, including the fallen driver
        // (-4). A real crew (-3) replaces both rows with window spans.
        // Restore earlier requests, since another car can share either row.
        if (!visible || out[k+28]===-3 || !(Math.fround(cab.uCabC.value.w)>.5))
          this.seats.requested=requested;
      }
      // Negative values leave the civilian decals off. The three rigid
      // tank assemblies use their own local coordinates for the finish.
      out[k+38] = part ? (part==='hull' ? -2 : part==='turret' ? -3 : -4) : state?.decal ? finish?.code ?? 0 : -1;
    } else if (contacts) {
      packSoles(out,k,contacts,i,m.uniforms.strength.value);
    } else if (a.chassis) {
      packTyres(out,k,a,i,m.opacity);
    } else if (a.aUvRect?.isInstancedBufferAttribute) {
      out[k+27] = atlas = 7;
      writeRect(out,k,a.aUvRect,i);
    } else if (a.aLit?.isInstancedBufferAttribute && a.aHome) {
      out[k+27] = atlas = 8;
      out[k+24] = .21;
      writeGlass(out,k,a.aLit,a.aHome,i);
    } else if (a.up01) {
      out[k+27] = 9;
      if (m.userData.wetlandMap) out[k+20]=-1;
      out[k+23] = m.userData.meadow ?? 0;
      out.set(m.userData.grassFade ?? [16,29],k+24);
    } else if (cabinFinishes.has(m)) {
      const trim = o.finishSource?.carFinish;
      const finish = cabinFinishes.get(m);
      if (trim?.seat) {
        trim.seat.toArray(out,k+16);
        // The Roadster's white buckets share its coloured dashboard.
        if (finish==='switches') out[k+38]=-1;
        else trim.floor.toArray(out,k+20);
      }
      out[k+27] = finish === 'switches' ? 19 : finish === 'paper' ? 20 : 18;
    } else if (a.uv1 && !a.surf && m.isMeshLambertMaterial && a.color) {
      const key=m.customProgramCacheKey?.();
      if (key?.startsWith('atc-landmark-')) {
        out[k+27] = 14;
        // The skyline's named silhouettes have their own fog wall. Negative
        // values leave the usual UV flip off for the untextured stone.
        if (key.startsWith('atc-landmark-far')) out[k+38]=key.startsWith('atc-landmark-far-') ? -2 : -1;
        if (key==='atc-landmark-kuneticka') {
          out[k+38]=-3-o.userData.cover;
          out[k+39]=-o.userData.reach; // negative keeps local shadow reception off
          out[k+23]=-o.userData.mist;
        }
      }
      if (key?.startsWith('atc-facade-')) out[k+27] = 15;
    }
    if (m.userData.roadMaps || m.userData.avenueGround || m.userData.avenueFacade ||
        m.userData.houseFinish || m.userData.streetGlass || m.userData.linden || m.name?.startsWith('garden-'))
      streetInstance(out,k,m,o.isInstancedMesh ? local : null);
    return atlas;
  }
}

export function relativeProjection(matrix,eye,target,offset) {
  const m = matrix.elements;
  matrix.toArray(target,offset);
  for (let r=0; r<4; r++)
    target[offset+12+r] = m[r]*eye.x + m[4+r]*eye.y + m[8+r]*eye.z + m[12+r];
}
