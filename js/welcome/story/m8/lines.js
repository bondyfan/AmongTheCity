const lines = {
  plates: ['Vašek','Víš, co je na těch autech nejlepší? Značky měněj dvakrát denně.'],
  yellow: ['Vašek','Ale ten žlutej štítek za sklem? Ten zůstává. I na klíčích.'],
  lot: ['Vašek','Čtyřicet sedm. Pod tímhle číslem ho vydražej.'],
  bait: ['Tereza','Tak jim to červený necháme ukrást. Pod sedačkou je lokátor. Zapni ho.'],
  gone: ['Tereza','Už si pro něj jdou. Ty jo, to byl fofr.'],
  fix: ['Tereza','Mám ho. Míří na Prahu. Na dálnici ho sleduj podle polohy.'],
  lost: ['Tereza','Počkej… Teď mi zmizel.'],
  beranka: ['Kuba','Já tu benzínku znám! Beranka. Tam ty auta překládaj do kamionů.'],
  keys: ['Kuba','Hele, vzadu jim visí klíče. Mrkni na ty žlutý štítky.'],
  wrong: ['Kuba','Tenhle ne. Jaký číslo bylo za sklem?'],
  follow: ['Kuba','To je on! Zpátky do auta. A nech si trochu odstup.'],
  close: ['Kuba','Brzdi, vždyť mu lezeš do kufru!'],
  far: ['Kuba','Přidej, ujede nám!'],
  ramp: ['Kuba','On s tím fakt zajede do podzemí.'],
  auction: ['Tereza','Černej Most. Tak tady tu dražbu dělaj. Posílám to Vaškovi.'],
};

// Advance on the game clock. A callback during pause or after cancellation
// must never spawn a second line or complete the chapter by itself.
export function dialogue(mission) {
  const queue = [];
  let active, cancelled = false;
  return {
    add(...ids) { queue.push(...ids); },
    get cue() { return active?.id; },
    get busy() { return !!active || !!queue.length; },
    step(dt) {
      // Another city voice can stop the shared channel without a natural
      // end callback. Allow more than twice the longest line and its load.
      if (active && (active.age+=dt)>16) {
        active.sound?.stop();
        active=null;
      }
      if (active || !queue.length || cancelled) return;
      const id = queue.shift(), line = active = {id,age:0};
      line.sound = mission.say(id,...lines[id],()=>{
        if (active === line) active = null;
      });
    },
    dispose() {
      cancelled = true;
      queue.length = 0;
      const sound = active?.sound;
      active = null;
      sound?.stop();
    },
  };
}
