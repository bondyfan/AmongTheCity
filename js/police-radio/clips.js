// Offset and length in ms in police-radio.mp3. Each fragment has its own fades.
// The speech is dry so the carrier runs across word boundaries.
// Keep the timing table and audio file together.
export const clips = {
  // Sarah, individual signs and falling final digits
  0: [100, 558],
  1: [778, 600],
  2: [1498, 473],
  3: [2091, 345],
  4: [2556, 600],
  5: [3276, 420],
  6: [3816, 560],
  7: [4496, 580],
  8: [5196, 550],
  9: [5866, 453],
  plate: [6439, 1265],
  E: [7824, 390],
  S: [8334, 455],
  final7: [8909, 595],
  final6: [9624, 640],
  final8: [10384, 610],
  final2: [11114, 455],
  final1: [11689, 600],
  final0: [12409, 505],
  final4: [13034, 580],
  final3: [13734, 430],
  final5: [14284, 490],
  final9: [14894, 680],

  // Vehicle models and colours
  bmw: [15694, 1335],
  octavia: [17149, 1080],
  fabia: [18349, 960],
  golf4: [19429, 1510],
  mercedes: [21059, 1420],
  tesla: [22599, 1060],
  roadster: [23779, 870],
  picasso: [24769, 2110],
  octaviaCombi: [26999, 1470],
  van: [28589, 740],
  truck: [29449, 1180],
  semi: [30749, 1280],
  bus: [32149, 2345],
  trolleybus: [34614, 2610],
  islandBus: [37344, 780],
  miniHatch: [38244, 1010],
  compactSUV: [39374, 1595],
  short4x4: [41089, 1090],
  black: [42299, 985],
  white: [43404, 1000],
  grey: [44524, 1000],
  silver: [45644, 1260],
  blue: [47024, 990],
  red: [48134, 1090],
  brown: [49344, 1070],
  green: [50534, 1100],
  beige: [51754, 1140],
  gold: [53014, 1090],
  pink: [54224, 1120],
  orange: [55464, 1180],
  yellow: [56764, 1080],
  purple: [57964, 1230],
  teal: [59314, 1135],

  // Sarah, dispatch
  alert1: [60569, 2225],    // Všem hlídkám, pátráme po řidiči.
  alert2: [62914, 2885],    // Pozor všem vozům, hledejte následující vozidlo.
  update: [65919, 1535],    // Upřesňuju popis vozidla.
  noPlate: [67574, 1370],   // Značku zatím nemáme.
  noModel: [69064, 1430],   // Typ vozidla neznámý.
  foot1: [70614, 3635],     // Všem hlídkám, hledáme podezřelou osobu. Je na útěku.
  foot2: [74369, 2650],     // Pozor, hledaná osoba se pohybuje pěšky.
  report: [77139, 4275],    // Všem hlídkám, hlášení o podezřelé osobě. Posíláme souřadnice.
  coords1: [81534, 3460],   // Rozumím, posíláme souřadnice. Prohledejte okolí.
  coords2: [85114, 3990],   // Všem vozům, prověřte poslední polohu. Souřadnice posílám.
  seek1: [89224, 3120],     // Hledejte dál. Zkontrolujte i boční ulice.
  seek2: [92464, 3210],     // Zatím bez výsledku. Rozšiřte okruh pátrání.
  end1: [95794, 2215],      // Všem hlídkám, pátrání ukončeno.
  end2: [98129, 3245],      // Odvolávám pátrání. Vraťte se na svá stanoviště.

  // Roger, unit two
  seen1: [101494, 1710],    // Centrálo, máme ho na dohled.
  run1: [103324, 2115],     // Ujíždí nám! Držíme se za ním.
  lost1: [105559, 1850],    // Centrálo, právě jsme ho ztratili.
  found1: [107529, 1915],   // Už ho zase vidím, máme kontakt!
  track1: [109564, 2460],   // Jsme pořád za ním. Odmítá zastavit.
  ack1: [112144, 1595],     // Dvojka rozumí, jedeme tam.
  out1: [113859, 2120],     // Je venku z auta. Pokračuje pěšky!
  check1: [116099, 2230],   // Tady dvojka, zatím ho nikde nevidím.

  // Chris, unit seven
  seen2: [118449, 1405],    // Tady sedmička, vidíme ho.
  run2: [119974, 2350],     // Nezastavuje, zahajujeme pronásledování!
  lost2: [122444, 1670],    // Ztrácím ho... už ho nevidím!
  found2: [124234, 2280],   // Sedmička hlásí, máme ho zpátky na dohled.
  track2: [126634, 2005],   // Pořád ujíždí, potřebujeme posily.
  ack2: [128759, 1625],     // Sedmička bere, prověříme to.
  onFoot: [130504, 1190],   // Máme ho, je pěšky.
  check2: [131814, 2025],   // Tady čisto. Pokračujeme v hledání.

  // Dispatch updates
  hurt1: [133959, 2650],  // Hledaná osoba zranila jednoho člověka.
  hurt2: [136729, 1870],  // Máme hlášené dva zraněné.
  hurt3: [138719, 2310],  // Hledaná osoba zranila tři lidi.
  hurt4: [141149, 2130],  // Z místa hlásí čtyři zraněné.
  hurtN: [143399, 1120],  // Počet zraněných.
  hurtMany: [144639, 2305],  // Na místě je přes dvanáct zraněných.
  dead1: [147064, 2540],  // Hledaná osoba zabila jednoho člověka.
  dead2: [149724, 1600],  // Dva lidé přišli o život.
  dead3: [151444, 2085],  // Hledaná osoba zabila tři lidi.
  dead4: [153649, 2420],  // Máme hlášeny čtyři oběti na životech.
  deadN: [156189, 1050],  // Počet mrtvých.
  deadMany: [157359, 2200],  // Přes dvanáct lidí přišlo o život.
  critical1: [159679, 2380],  // Jeden člověk je v kritickém stavu.
  critical2: [162179, 2020],  // Dva lidé jsou v kritickém stavu.
  critical3: [164319, 1870],  // Tři lidé jsou v kritickém stavu.
  critical4: [166309, 2315],  // Čtyři lidé jsou v kritickém stavu.
  criticalN: [168744, 1910],  // Počet osob v kritickém stavu.
  criticalMany: [170774, 2640],  // Přes dvanáct osob je v kritickém stavu.
  revived: [173534, 3060],  // Upřesnění, pacienta se podařilo oživit.
  impact: [176714, 2740],  // Pozor všem vozům, řidič srazil chodce.
  shooting: [179574, 1880],  // V oblasti byla hlášena střelba.
  robbery: [181574, 1940],  // Máme hlášené přepadení řidiče.
  theft: [183634, 1900],  // Pátráme po odcizeném vozidle.
  assault: [185654, 1595],  // Na místě došlo k napadení.
  police: [187369, 2140],  // Pozor, útok na policejní hlídku.
  medic: [189629, 1830],  // Hlášen útok na záchranáře.
  speeding: [191579, 2040],  // Řidič překročil povolenou rychlost.
  light: [193739, 1615],  // Máme tu průjezd na červenou.
  escape: [195474, 1445],  // Řidič ujel od nehody.
  ramming: [197039, 2080],  // Řidič narazil do policejního vozu.
  danger: [199239, 1670],  // Vozidlo ohrožuje chodce.
  shot: [201029, 1755],  // Na místě došlo k postřelení.
  extra10: [202904, 550],  // Deset.
  extra11: [203574, 820],  // Jedenáct.
  extra12: [204514, 745],  // Dvanáct.
  aid1: [205379, 1655],  // Na místo už míří sanitka.
  aid2: [207154, 2820],  // Záchranka je na cestě. Uvolněte jí průjezd.
  special1: [210094, 1840],  // Posíláme zásahovou jednotku.
  special2: [212054, 1615],  // Zásahovka už je na cestě.
  army1: [213789, 1810],  // Do akce se zapojila armáda.
  army2: [215719, 1620],  // Dorazily vojenské posily.
  air1: [217459, 1545],  // Vrtulník už je ve vzduchu.
  air2: [219124, 1845],  // Přidává se letecká podpora.
  airEye: [221089, 1915],  // Tady vrtulník, máme ho v dohledu.
  stopAck: [223124, 2460],  // Vozidlo zastavilo. Přistupujeme k řidiči.
  helpAck: [225704, 1985],  // Rozumím, necháme průjezd volný.
  specialAck: [227809, 1880],  // Rozumím, koordinujeme postup.
  alertAck: [229809, 1880],  // Beru, dáváme pozor na lidi.
  airAck: [231809, 2435],  // Rozumím, hlaste každou změnu směru.
  stopOther: [234364, 1410],  // Stojí. Jdeme k autu.
  helpOther: [235894, 1880],  // Bereme na vědomí, dáme jim prostor.
  specialOther: [237894, 1455],  // Potvrzuju, jsme ve spojení.
  alertOther: [239469, 1670],  // Rozumím, přebíráme hlášení.
  airOther: [241259, 2060],  // Vidíme ho ze vzduchu. Držíme se nad ním.
  arrival: [243439, 1365],  // Zdravotníci jsou na místě.
  // Edited from the same dispatcher's original dry takes.
  impactGroup: [244924, 2782], // Pozor všem vozům, řidič srazil více lidí.
  hurtGroup: [247826, 1716], // Na místě je více zraněných.
  criticalGroup: [249662, 1852], // Více osob je v kritickém stavu.
  deadGroup: [251634, 1601], // Více lidí přišlo o život.
  // Sound, patrol calling dispatch
  switched: [253355, 3610], // Centrálo, máme ho! Přesedl do jiného auta!
  // Dispatch, Seed Audio 1.5 via Segmind
  stolenPatrol: [257226, 3305], // Všem hlídkám, byla odcizena policejní Škoda Octavia.
  stolenAmbulance: [260651, 3130], // Pozor všem vozům, pátráme po odcizené sanitce.
  patrolOctavia: [263901, 1650], // Policejní Škoda Octavia.
  ambulance: [265671, 1680], // Sanitka záchranné služby.
  patrolCar: [267471, 1170], // Policejní vůz.
  tactical: [268761, 1720], // Vůz zásahové jednotky.
  army: [270601, 1500], // Vojenský transportér.
  tank: [272221, 570], // Tank.
  funeral: [272911, 1520], // Vůz pohřební služby.
};
