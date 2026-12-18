// Part of the existing HUD, including its map, film and menu visibility.
export class WeaponHud {
  constructor() {
    this.controls = document.getElementById('controls-hint');
    this.original = this.controls.innerHTML;
    const add = (parent, id, html) => {
      const el = document.createElement('div');
      el.id = id;
      el.innerHTML = html;
      el.hidden = true;
      document.getElementById(parent).appendChild(el);
      return el;
    };
    this.panel = add('hud','foot-ammo','<small></small><div><b></b> <span></span></div><i></i><strong></strong>');
    this.reticle = add('hud','foot-sight','<i></i><i></i><i></i><i></i><b></b>');
    this.note = add('hud','foot-feedback','');
    this.life = this.mark = 0;
  }
  feedback(label, color) {
    this.note.textContent = label;
    this.life = .8;
    this.mark = color ? .18 : 0;
    this.reticle.style.color = color || '#fff';
  }
  update(dt, a, available, stance) {
    this.life -= dt;
    this.mark -= dt;
    const gun = available && a.gun;
    const mode = gun ? 'gun' : !available ? 'off' : stance ? 'fists' : 'walk';
    if (mode !== this.mode) {
      this.mode = mode;
      this.controls.innerHTML = mode === 'gun'
        ? '<b>Pravé</b> mířit · <b>Levé</b> střílet · <b>R</b> přebít · <b>2</b> pistole · <b>3</b> samopal · <b>1</b> schovat'
        : mode === 'fists'
          ? '<b>Levé 3×</b> kombinace · <b>Q</b> hák · <b>V</b> kryt · <b>Shift</b> sprint · <b>2 / 3</b> zbraně'
          : mode === 'walk' ? this.original + ' · <b>2 / 3</b> zbraně' : this.original;
      this.panel.hidden = this.reticle.hidden = !gun;
    }
    this.note.hidden = !available || this.life <= 0;
    if (!this.note.hidden) this.note.style.opacity = Math.min(1,this.life*4);
    if (!gun) return;
    const {rounds,reserve} = a.ammo;
    const key = [gun.label,rounds,reserve,!!a.reload].join('/');
    if (key !== this.key) {
      this.key = key;
      this.panel.querySelector('small').textContent = gun.name + ' ' + gun.label;
      this.panel.querySelector('b').textContent = String(rounds).padStart(2,'0');
      this.panel.querySelector('span').textContent = '/ ' + reserve;
      this.panel.querySelector('strong').textContent = a.reload ? 'Přebíjím' : !rounds ? reserve ? 'R  Přebít' : 'Bez nábojů' : '';
      this.panel.classList.toggle('low',rounds <= gun.mag*.25 && !a.reload);
    }
    this.panel.querySelector('i').style.transform = 'scaleX('+(a.reload ? a.reloadPhase : rounds/gun.mag)+')';
    this.reticle.style.setProperty('--gap',Math.round(9-4*a.zoom+10*a.bloom)+'px');
    this.reticle.classList.toggle('contact',this.mark>0);
    this.reticle.classList.toggle('busy',!!a.reload);
  }
}
