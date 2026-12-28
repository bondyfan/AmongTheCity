import { enginePowerLoss } from './drive-damage.js';

// The car faces up (-Z). The mesh, tyre mask and lamp mask all use FL, FR, RL, RR.
const WHEELS = ['fl', 'fr', 'rl', 'rr'];
const LAMPS = ['lampFL', 'lampFR', 'lampRL', 'lampRR', 'stop'];
const LABEL = {
  engine:'Motor', fl:'Levé přední kolo', fr:'Pravé přední kolo',
  rl:'Levé zadní kolo', rr:'Pravé zadní kolo', trailer:'Kola návěsu',
  hood:'Kapota', nose:'Přední část', left:'Levý bok', right:'Pravý bok', tail:'Zadní část',
  windshield:'Čelní sklo', rearGlass:'Zadní sklo', leftGlass:'Levé okno', rightGlass:'Pravé okno',
  lampFL:'Levý světlomet', lampFR:'Pravý světlomet', lampRL:'Levé zadní světlo',
  lampRR:'Pravé zadní světlo', stop:'Brzdové světlo', general:'Stav vozu',
};
const PARTS = Object.keys(LABEL);
const LEVEL = ['', 'minor', 'major'];
const GLASS = ['windshield', 'rearGlass', 'leftGlass', 'rightGlass'];

// dentCar bends both meshes. The distance mesh keeps a reference to its original
// geometry, even for an already damaged car the player has just entered.
// Only inspect paint, so flat tyres baked into the same mesh never dent a panel.
function readPanels(car, out) {
  out.hood = out.nose = out.left = out.right = out.tail = 0;
  const state = car?.mesh?.userData?.carState;
  const rest = state?.far?.userData?.undamaged?.attributes;
  const pos = state?.far?.geometry?.attributes?.position;
  if (!pos || !rest?.position || !rest.cfx || !rest.normal || !car.len || !car.wid) return;
  const base = rest.position;
  let cowl = -Infinity;
  // The foot of a raked windscreen bounds the bonnet. A cab-over has no bonnet.
  for (const pane of state.body?.geometry?.userData?.panes ?? []) {
    if (pane.view === 'top' && pane.poly?.[0]?.[1] < 0) {
      cowl = pane.poly[0][1];
      break;
    }
  }
  for (let i = 0; i < base.count && i < pos.count; i++) {
    if (!rest.cfx.getX(i)) continue;
    const x = base.getX(i), z = base.getZ(i);
    const dx = pos.getX(i) - x, dz = pos.getZ(i) - z;
    const shift = dx*dx + dz*dz;
    if (shift < .01 ** 2) continue;
    let panel;
    if (z < cowl && Math.abs(x) < car.wid * .37 && rest.normal.getY(i) > .55) panel = 'hood';
    else if (z < -car.len * .32) panel = 'nose';
    else if (z > car.len * .32) panel = 'tail';
    else if (Math.abs(x) > car.wid * .36) panel = x < 0 ? 'left' : 'right';
    else continue;
    // Visible displacement only, on the scale of the glass-breaking depths
    // in crumple.js. Never infer mechanical effects from a folded panel.
    const severe = panel === 'left' || panel === 'right' ? .22 : .48;
    out[panel] = Math.max(out[panel], shift >= severe * severe ? 2 : 1);
  }
}

function readGlass(car, out) {
  for (let i = 0; i < GLASS.length; i++) out[GLASS[i]] = 0;
  if (!car?.panes) return;
  const panes = car.mesh?.userData?.carState?.body?.geometry?.userData?.panes;
  for (const key in car.panes) {
    const pane = car.panes[key];
    const count = pane?.hits?.length;
    const info = panes?.[pane?.i];
    if (!count || !info) continue;
    let part;
    if (info.view === 'side' && pane.sign) part = pane.sign < 0 ? 'leftGlass' : 'rightGlass';
    if (info.view === 'front') part = 'windshield';
    if (info.view === 'rear') part = 'rearGlass';
    if (info.view === 'top' && info.poly?.[0]) part = info.poly[0][1] < 0 ? 'windshield' : 'rearGlass';
    if (part) out[part] = Math.max(out[part], count >= 3 ? 2 : 1);
  }
}

export class CarDamageHud {
  constructor(root) {
    this.root = root;
    this.heading = root.querySelector('strong');
    this.more = root.querySelector('small');
    this.rows = root.querySelectorAll('span');
    this.shapes = {};
    for (const node of root.querySelectorAll('[data-part]')) this.shapes[node.dataset.part] = node;
    this.levels = {};
    this.shown = {};
  }

  update(car) {
    if (!car && !this.driving) return;
    this.driving = !!car;
    const out = this.levels;
    const pos = car?.mesh?.userData?.carState?.far?.geometry?.attributes?.position;
    if (this.position !== pos || this.version !== pos?.version) {
      this.position = pos;
      this.version = pos?.version;
      readPanels(car, out);
    }
    readGlass(car, out);
    for (let i = 0; i < 4; i++) {
      out[WHEELS[i]] = car?.flatTyres & (1 << i) ? 2 : car?.crush?.bent?.[i] > 0 ? 1 : 0;
    }
    out.trailer = car?.flatTyres & 0x3f0 ? 2 : 0;
    for (let i = 0; i < LAMPS.length; i++) out[LAMPS[i]] = car?.brokenLamps & (1 << i) ? 1 : 0;
    const loss = car ? enginePowerLoss(car) : 0;
    const stopped = loss >= 1;
    // A total wreck cuts all drive even when no individual engine hit was recorded.
    out.engine = loss > 0 && (!stopped || car.crush?.power > 0) ? 2 : 0;
    const damage = car?.damage;
    out.general = damage > .75 ? 2 : damage > 0 ? 1 : 0;
    let changed = this.stopped !== stopped;
    for (let i = 0; i < PARTS.length; i++) {
      const key = PARTS[i];
      if (this.shown[key] === out[key]) continue;
      this.shown[key] = out[key];
      if (this.shapes[key]) this.shapes[key].dataset.level = LEVEL[out[key]];
      changed = true;
    }
    if (!changed) return;
    this.stopped = stopped;
    this.describe();
  }

  // Only rebuild the Czech description when an actual displayed state changes.
  describe() {
    const levels = this.levels;
    const active = PARTS.filter(key => levels[key] && key !== 'general');
    if (!active.length && !levels.general) {
      this.root.classList.add('hidden');
      return;
    }
    if (!active.length || levels.general === 2) active.push('general');
    active.sort((a,b) => levels[b] - levels[a]);
    const flat = WHEELS.some(key => levels[key] === 2);
    const title = this.stopped ? 'Bez pohonu' : levels.engine ? 'Nižší výkon' :
      flat || levels.trailer ? 'Defekt' : 'Poškození';
    this.heading.textContent = title;
    this.root.dataset.level = LEVEL[levels[active[0]]];
    this.root.setAttribute('aria-label', title + '. ' + active.map(key =>
      LABEL[key] + (levels[key] === 2 ? ', vážné' : ', mírné')).join('. '));
    // Keep individual corners on the drawing and in the accessible name.
    // Combine matching pairs so one axle does not consume two of three rows.
    const labels = {...LABEL};
    for (const [a,b,name] of [['fl','fr','Přední kola'], ['rl','rr','Zadní kola'],
      ['lampFL','lampFR','Přední světla'], ['lampRL','lampRR','Zadní světla'], ['left','right','Oba boky']]) {
      if (levels[a] && levels[a] === levels[b]) {
        labels[a] = name;
        active.splice(active.indexOf(b), 1);
      }
    }
    this.rows.forEach((row, i) => {
      const key = active[i];
      row.textContent = key ? labels[key] : '';
      row.dataset.level = LEVEL[levels[key]] || '';
    });
    const extra = active.length - this.rows.length;
    this.more.textContent = extra > 0 ? '+ ' + extra + (extra < 5 ? ' další' : ' dalších') : '';
    this.root.classList.remove('hidden');
  }
}
