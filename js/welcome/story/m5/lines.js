export const lines = {
  car: ['Kuba','Tam je. Vidíš ho? Červený bavorák. Klíče a papíry budou uvnitř.'],
  watch: ['Kuba','Počkej, až se to světlo otočí. Pak běž k vratům. Já hlídám.'],
  back: ['Kuba','Zpátky za bedny! Vidí tě!'],
  papers: ['Ty','Mám techničák. Hele, tady jsou značky všech aut ze závodu.'],
  list: ['Kuba','Ty vole. Oni si na těch závodech vybíraj auta, který pak ukradnou.'],
  drivers: ['Ty','Je tu ještě jeden seznam. Řidiči. To je moje číslo… Náhrada za Kubu.'],
  turn: ['Kuba','Počkej. Co je na tý fotce? Otoč ji.'],
  silver: ['Kuba','Ten stříbrnej mercedes… Vidíš ten žlutej štítek?'],
  garage: ['Ty','Nula jedna sedm. Garáž Na Staré poště.'],
  match: ['Kuba','Mrkni na značku v techničáku. Podle ní poznáš klíče.'],
  other: ['Ty','Ne, tyhle jsou od jinýho auta.'],
  alarm: ['Kuba','Sakra! Nasedej, dělej!'],
  hide: ['Kuba','Na Hůrce je takovej plácek u lesa. Tam ho necháme do rána.'],
  turnOff: ['Kuba','Dokud nás vidí, domů je netahej. Zkus někde zahnout.'],
  knew: ['Kuba','Tys věděl, že mě chtěj vyměnit?'],
  answer: ['Ty','Kdybych to věděl, tak ti to asi neukážu.'],
  number: ['Kuba','Tak proč jsi tam měl svoje číslo?'],
};

// A callback can fire during pause, after a cancelled line, or synchronously
// in a subtitle-only host. Only an active frame may start the next line.
export function dialogue(mission) {
  let playing = null;
  const queue = [];
  function step() {
    if (playing || !queue.length) return;
    const token = playing = {id:queue.shift()};
    token.track = mission.say(token.id,...lines[token.id],()=>{
      if (playing===token) playing=null;
    });
  }
  function stop() {
    const previous = playing;
    playing = null;
    queue.length = 0;
    previous?.track?.stop();
  }
  return {
    add(...ids) { queue.push(...ids); step(); },
    interrupt(...ids) { stop(); this.add(...ids); },
    get idle() { return !playing && !queue.length; },
    step,stop,
  };
}
