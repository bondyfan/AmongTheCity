// Seed Audio 1.5, Czech. Seconds from the start of the corresponding MP3.
// Keep changes of speaker and long lines aligned with the actual recordings.
const kuba = words => [[0, 'Kuba', words]];
const host = words => [[0, 'Pořadatel', words]];
const introduction = [
  [0, 'Pořadatel', 'Tak ty jedeš s Kubou?'],
  [1.71, 'Pořadatel', 'Od hlaváku na Dubinu. Cíl je u Lidlu.'],
];
const hint = at => [at, 'Pořadatel', 'Počkej na výstřel. A do zatáčky brzdi předem.'];

export const lines = {
  call: [
    [0, 'Ty', 'No?'],
    [.94, 'Kuba', 'Čau, tady Kuba. Hele, seš v Pardubicích?'],
    [4.57, 'Ty', 'Jo. Co je?'],
    [6.06, 'Kuba', 'Hodíš mě od Paláce na hlavák? Dám ti osm set pade.'],
    [9.44, 'Ty', 'Osm set pade? Vždyť je to kousek.'],
    [12.6, 'Kuba', 'Já vím. Já tam potřebuju i tebe.'],
  ],
  callback: kuba('Hodíš mě od Paláce na hlavák? Chci ti něco ukázat.'),
  accepted: [
    [0, 'Ty', 'Tak jo. Kde přesně stojíš?'],
    [2.16, 'Kuba', 'Na Palackýho u vchodu.'],
    [4.13, 'Kuba', 'A hele, nežeň to. Teď tady projeli policajti.'],
    [7.47, 'Kuba', 'Jak tě uviděj, že to městem valíš, tak po tobě půjdou.'],
    [11.26, 'Ty', 'Jo, v klidu. Pošli mi polohu.'],
    [13.71, 'Kuba', 'Už ji máš. Čau.'],
  ],
  declined: kuba('Jasně, ozvi se, až budeš moct.'),
  door: kuba('Nech mi prosím místo u pravejch dveří.'),
  pickup: [
    [0, 'Kuba', 'Čau! Vem to po Palackýho.'],
    [2.81, 'Kuba', 'U hlaváku je sraz. Dneska se jede na Dubinu.'],
  ],
  map: kuba('Když mineš odbočku, v klidu. Mrkni na mapu, ona tě navede zpátky.'),
  traffic: kuba('To je zas kolona. Klidně to objeď, já nespěchám.'),
  hurt: kuba('Jsi v pořádku? Jeď opatrně.'),
  turn: kuba('Tady z Palackýho odboč k nádraží.'),
  access: kuba('Jeď po týhle cestě až na parkoviště.'),
  left: kuba('Na konci doleva.'),
  park: kuba('U těch aut vpravo. Zastav, já vystoupím.'),
  thanks: [
    [0, 'Kuba', 'Díky! Ten týpek u aut pořádá závody na Dubinu.'],
    [4.16, 'Kuba', 'Pojď, představím tě.'],
  ],
  speed: kuba('Hele, brzdi. Jestli tě uvidí hlídka, máš je za zadkem.'),
  speedFifty: kuba('Hele, tady je padesát. Sundej nohu z plynu.'),
  speedNinety: kuba('Zpomal, tady je devadesát!'),
  speedAhead: kuba('Kam mi ujíždíš? Počkej na mě!'),
  speedTail: kuba('Uber, vždyť mi sedíš na kufru!'),
  speedMazda: kuba('Tu Mazdu máme dovézt vcelku, jo?'),
  speedRace: kuba('Ty jo, ty už závodíš? Uber trochu.'),
  speedTime: kuba('Co blbneš? Vždyť máme čas.'),
  speedMeet: kuba('Brzdi, já se toho srazu chci dožít.'),
  blocked: kuba('Popojeď trochu, neotevřu dveře.'),
  reboard: kuba('Díky, že ses pro mě vrátil.'),
  challenge: [
    ...introduction,
    [4.68, 'Pořadatel', 'Poprvý se jede o všechno.'],
    [6.78, 'Pořadatel', 'Porazíš mě, máš dvojnásobek. Prohraješ, jsi na nule.'],
    hint(11.18),
  ],
  free: [
    ...introduction,
    [4.68, 'Pořadatel', 'Dneska pojedeme bez peněz. Poraz mě a máš splněno. Platí?'],
    hint(9.54),
  ],
  bet: host('Poraz mě a vyplatím ti, co vsadíš. Když tě porazím já, platíš ty. Platí?'),
  broke: host('Na sázku potřebuješ aspoň korunu. Zatím si můžeš zkusit časovku.'),
  loss: host('Byl jsem tu dřív. Prachy jsou moje. Dáme odvetu?'),
  lossFree: host('Tentokrát jsem tě dal. Zkusíš to znova?'),
  draw: host('Nastejno! Každej si nechá svoje.'),
  forfeit: host('Po startu to vzdáš, sázka je moje.'),
  forfeitFree: host('Tak třeba příště.'),
  retryFree: host('Teď už nemáš co ztratit. Pojedeme jenom o postup.'),
};
