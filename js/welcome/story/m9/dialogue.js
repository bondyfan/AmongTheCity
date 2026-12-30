export const lines = {
  keys:['Tereza','Vem si klíče a sedni za volant. Já jim zatím připravím návnadu.'],
  tag:['Kuba','Nula sedmnáct. Ten žlutej štítek. To je ten mercedes z vily!'],
  auction:['Kupec','Tuhle krásku mi prodal Vašek. V Pardubicích, na Starý poště. Číslo sedmnáct. Dvě stě tisíc poprvé!'],
  bid:['Pořadatel','Čtvrt milionu. Ale auto už mám.'],
  reveal:['Ty','Počkej. Ty jsi ten pořadatel z Dubiny!'],
  boss:['Kupec','Jak myslíte, šéfe.'],
  price:['Pořadatel','Máš u mě místo. A dvě stě padesát tisíc na ruku. Jenom mi tady necháš Kubu.'],
  alarm:['Tereza','Spouštím alarm na návnadě. Máš volnej výjezd. Vem Kubu a jeď!'],
  door:['Kuba','Jsem u sloupu! Zprava!'],
  jump:['Ty','No tak. Naskoč.'],
  tail:['Kuba','Černý bavoráky! Držej se nás. Zkus jim ujet!'],
  safe:['Kuba','Dobrý. Už je nevidím. Já fakt myslel, že mě tam necháš.'],
  station:['Kuba','Hele… hodil bys mě na nádraží?'],
  again:['Ty','Ty vole, už zase?'],
  lost:['Tereza','Tys ho tam nechal? Kuba zmizel. Už mi nikdy nevolej.'],
  message:['Pořadatel','Zítra v šest před Palácem. Potřebujem dalšího řidiče.'],
};

// Audio callbacks only set a flag. Paused frames, stale callbacks and
// finishing a line after a phone cancellation must never advance a scene.
export function dialogue(mission) {
  let queue=[], active=null, voice, elapsed=0, token=0, ended=false;
  function clear() {
    token++;
    voice?.stop();
    voice = active = null;
    queue=[];
  }
  return {
    clear,
    get id() { return active; },
    get age() { return elapsed; },
    get busy() { return !!active || queue.length>0; },
    play(...ids) {
      clear();
      queue=ids;
    },
    step(dt) {
      elapsed += dt;
      if (active && !ended && elapsed < 9 + lines[active][1].length*.12) return;
      if (active && !ended) { token++; voice?.stop(); }
      active = voice = null;
      if (!queue.length) return;
      active = queue.shift();
      elapsed = 0;
      ended = false;
      const mine = ++token;
      voice = mission.say(active,...lines[active],()=>{ if (mine===token) ended=true; });
    },
  };
}
