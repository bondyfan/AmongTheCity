const runHelp = '<b>Shift</b> běh · <b>2× Shift</b> sprint (podruhé drž)';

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
    this.scope = add('hud','foot-scope','<div><i></i><i></i><i></i><i></i><span></span></div>');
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
  update(dt, a, available, stance, driver, cover) {
    this.life -= dt;
    this.mark -= dt;
    const gun = available && a.gun;
    const mode = !available ? 'off' : driver?.passenger ? (gun ? 'rider' : 'seat') : driver ? (gun ? 'driver' : 'wheel') :
      cover ? (!gun ? 'cover' : cover.low ? 'over' : 'around') :
      gun ? (gun.scope ? 'scope' : 'gun') : stance ? 'fists' : 'walk';
    if (mode !== this.mode) {
      this.mode = mode;
      this.controls.innerHTML = mode === 'rider' || mode === 'seat'
        ? '<b>2–7</b> zbraně · <b>Pravé</b> mířit do strany · <b>Levé</b> střílet · <b>Q</b> přebít · <b>1</b> schovat · <b>E</b> vystoupit'
        : mode === 'driver'
        ? '<b>Pravé</b> mířit · <b>Levé</b> střílet · <b>Q</b> přebít · <b>2–7</b> zbraně · <b>1</b> schovat · <b>Mezerník</b> ruční brzda · <b>C</b> kamera · <b>R</b> rádio'
        : mode === 'wheel' ? this.original + ' · <b>Mezerník</b> ruční brzda · <b>2–7</b> zbraně'
        : available && cover
        ? '<b>Q</b> opustit kryt · <b>WASD</b> podél krytu · <b>Shift + pohyb</b> utéct · ' +
          (gun ? '<b>Pravé</b> vykouknout ' + (cover.low ? 'nad překážkou' : 'u rohu') +
            ' · <b>Levé</b> střílet · <b>R</b> přebít · <b>1</b> schovat zbraň' : '<b>2–8</b> zbraně')
        : gun
        ? '<b>Q</b> do krytu · <b>Pravé</b> mířit · <b>Levé</b> střílet · <b>R</b> přebít · <b>2–8</b> přepínat zbraně · <b>1</b> schovat'
        : mode === 'fists'
          ? '<b>Levé 3×</b> kombinace · <b>Q</b> do krytu, na volném místě hák · <b>Z</b> hák · <b>V</b> blok · ' + runHelp + ' · <b>2–8</b> zbraně'
          : mode === 'walk' ? this.original + ' · ' + runHelp + ' · <b>Q</b> do krytu / z krytu · <b>Z</b> hák · <b>2–8</b> zbraně' : this.original;
      this.panel.hidden = !gun;
      this.panel.classList.toggle('driving',mode==='driver'||mode==='rider');
    }
    this.note.hidden = !available || this.life <= 0;
    if (!this.note.hidden) this.note.style.opacity = Math.min(1,this.life*4);
    this.scope.hidden = !gun || !!driver || !a.scoped;
    this.reticle.hidden = !gun || (driver ? !driver.raise || driver.brake>0 : a.scoped && this.mark<=0);
    if (!gun) return;
    if (!driver && a.scoped && this.scopeKey!==gun.label+a.magnification) {
      this.scopeKey=gun.label+a.magnification;
      this.scope.querySelector('span').textContent = a.magnification+'×'+(gun.scope.length>1 ? '  ·  Kolečko mění přiblížení' : '');
    }
    const {rounds,reserve} = a.ammo;
    const key = [mode,gun.label,rounds,reserve,!!a.reload].join('/');
    if (key !== this.key) {
      this.key = key;
      this.panel.querySelector('small').textContent = gun.key+'  ·  '+gun.name+' '+gun.label;
      this.panel.querySelector('b').textContent = String(rounds).padStart(2,'0');
      this.panel.querySelector('span').textContent = '/ ' + reserve;
      this.panel.querySelector('strong').textContent = driver && gun.rocket ? 'Pouze pěšky' :
        a.reload ? 'Přebíjím' : !rounds ? reserve ? (driver ? 'Q  Přebít' : 'R  Přebít') : 'Bez nábojů' : '';
      this.panel.classList.toggle('low',rounds <= gun.mag*.25 && !a.reload);
    }
    this.panel.querySelector('i').style.transform = 'scaleX('+(a.reload ? a.reloadPhase : rounds/gun.mag)+')';
    this.reticle.style.setProperty('--gap',Math.round(9-4*a.zoom+10*a.bloom)+'px');
    this.reticle.classList.toggle('contact',this.mark>0);
    this.reticle.classList.toggle('busy',!!a.reload);
  }
}
