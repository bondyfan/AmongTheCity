export const lines = {
  favour: ['Kuba', 'Hele, to bávo je tam, kde jsme ho v noci nechali. Zavezeš ho do servisu? Do Starýho Hradiště.'],
  sister: ['Ty', 'Počkej. Co na to ségra?'],
  scared: ['Kuba', 'Já jí to ještě neřek. Kdybys viděl, jak brečela…'],
  call: ['Ty', 'Tak jí zavolej. Já to tam hodím.'],
  stolen: ['Kuba', 'Ty jo, průser! Tereza už volala na policii. To auto nahlásila jako kradený!'],
  tail: ['Ty', 'No výborně. Už je mám za sebou!'],
  stop: ['Policista', 'Řidiči červeného vozu! Okamžitě zastavte!'],
  garages: ['Kuba', 'U garáží doleva! Za tou zatáčkou tě neuviděj.'],
  door: ['Ty', 'Nechám dveře dokořán. Budou si myslet, že jsem zdrhnul.'],
  hide: ['Ty', 'Rychle do kufru.'],
  empty: ['Policista', 'Dveře dokořán. Vidíš ho?'],
  back: ['Druhý policista', 'Ne. Vzadu taky nikdo.'],
  woods: ['Policista', 'Vzal to do lesa!'],
  right: ['Druhý policista', 'Já to vemu zprava!'],
  driving: ['Druhý policista', 'Ty vole, on jede!'],
  laugh: ['Ty', 'To snad není možný. Oni mi na to skočili!'],
  ultimatum: ['Ty', 'Jsem u servisu. Kubo, jestli jsi jí ještě nezavolal, tak to udělám já.'],
  wait: ['Kuba', 'Počkej tam na mě. Jsem za rohem.'],
};

// Switch scenes without letting the previous scene's late audio callback
// advance the new one. Only update starts another clip, also after a pause.
export function dialogue(mission) {
  let voice, current, pending = [];
  function stop() {
    current = null;
    pending.length = 0;
    voice?.stop();
    voice = null;
  }
  function update() {
    if (current || !pending.length) return;
    const id = pending.shift();
    const token = current = {};
    voice = mission.say(id, ...lines[id], () => {
      if (token === current) current = null;
    });
  }
  return {
    play(...ids) { stop(); pending = ids; update(); },
    next(...ids) { pending.unshift(...ids); update(); },
    update, stop,
    get idle() { return !current && !pending.length; },
  };
}
