// Store ID is the link to the public directory. A unit's legacy "kind" can
// be misleading (200 sells menswear, 156 and 158 are both marked "stand").
// Fit-out, colourways and departments are art direction, not a surveyed plan.
export const profiles=new Map();
function bay(id,range,portal,layout,title,department,finishes,stock){
  const [panel,ink,accent,wall,fixture,floor]=finishes;
  profiles.set(id,{id,range,portal,layout,title,department,panel,ink,accent,wall,fixture,floor,stock});
}

const snow=0xfffaf0,ink=0x202128,walnut=0x86563b,oak=0xd2aa78,brass=0xe3b975,
  ruby=0xc72239,slate=0x465363,stone=0xc6bfb4,ivory=0xece4d9,navy=0x183456,
  rose=0xe4afb2,denim=0x45698c,cognac=0xac6239,olive=0x606748,sage=0x96a483;

bay(84,'shoe','script','salon','Baťa','OBUV   /   KABELKY',
  [snow,ruby,ruby,ivory,oak,0xe3d3bf],[cognac,ink,0xe5bd96,snow,0xb32636,navy]);
bay(41,'shoe','frame','street','OFFICE SHOES','SNEAKERS',
  [ink,snow,0xf5ac45,slate,ink,0x99989b],[snow,ink,0xb44438,0x7297ac,0xe7be5b]);
bay(98,'shoe','band','warehouse','DEICHMANN','DÁMSKÁ     /     PÁNSKÁ     /     DĚTSKÁ',
  [0x12805b,snow,0x91cb4b,snow,ivory,stone],[ink,navy,rose,0x88b0d5,snow]);
bay(99,'shoe','monument','gallery','CCC','BOTY    &    KABELKY',
  [ink,snow,0xf07839,0xc4b9aa,ink,0xb1aeaa],[ink,snow,0xe48442,walnut,0xc69888]);
bay(101,'shoe','slats','studio','ECCO','LEATHER   /   DESIGN',
  [ink,snow,oak,snow,oak,0xcfbda7],[0xa4805e,ink,snow,0xacb6b0]);
bay(120,'shoe','blade','lounge','rieker','ANTISTRESS',
  [0xac2c25,snow,brass,0xe4d4bc,walnut,oak],[walnut,cognac,0x863c42,navy,0xb8a791]);

// Fashion houses, two distinct sales floors in the former Prior.
bay(56,'street','monument','street','NEW YORKER','DENIM    /    STREET',
  [ink,ruby,ruby,slate,ink,0x99989b],[ink,snow,ruby,denim,0xd3a440]);
bay(185,'urban','band','gallery','NEW YORKER','CASUAL    /    ESSENTIALS',
  [ruby,snow,0xf2b655,0xbdb1a3,slate,stone],[denim,0xe2a385,ink,snow,0x6b7876]);
bay(108,'casual','script','gallery','H&M','WOMEN    /    MEN    /    KIDS',
  [snow,ruby,0xb5212d,snow,ivory,0xe2d8c4],[snow,denim,0x538481,0xcd7053,ink]);
bay(43,'active','frame','islands','TEZENIS','BASIC   &   SWIM',
  [ink,snow,0xef7f87,0xb09b96,ink,stone],[ink,rose,snow,0x626783]);
bay(45,'print','blade','street','MEDICINE','EVERYDAY THERAPY',
  [0x181e21,snow,0xe18849,0x394342,walnut,0x928877],[0xb84538,0x448780,0xeab26a,ink,ivory]);
bay(46,'leather','slats','studio','KARA','KŮŽE    /    KABELKY',
  [0x342e2b,snow,cognac,ivory,walnut,stone],[cognac,ink,0x562f38,0x8c735e]);
bay(52,'legs','band','studio','CALZEDONIA','LEGWEAR   /   SWIMWEAR',
  [ink,snow,0xe2b894,0xf3e2d0,0xad866c,ivory],[ink,0xa97960,0x655457,navy]);
bay(91,'shirts','tailor','studio','KOŠILE','KOŠILE    /    KRAVATY',
  [navy,snow,0x83a4bc,ivory,oak,stone],[snow,0x93b1d0,0xbaa4b0,navy]);
bay(92,'linen','slats','lounge','TATUUM','NATURAL COLLECTION',
  [ivory,ink,olive,0xe3dccb,oak,0xd9c6a7],[ivory,olive,0x9e5442,0x9db1b0]);
bay(124,'shirts','blade','street','celio','HOMME',
  [ruby,snow,ink,0xcfcac4,ink,0xad9e8f],[navy,denim,snow,0xa33b39]);
bay(200,'suit','tailor','lounge','LUGGI MEN’S','SAKA    /    OBLEKY',
  [0x302a28,ivory,brass,0x978676,walnut,0xad8c70],[slate,navy,ink,0x89715c]);
bay(205,'premium','band','islands','Tommy Jeans   ·   GUESS   ·   Calvin Klein','DENIM    /    COLLECTION',
  [navy,snow,ruby,snow,navy,stone],[denim,snow,ink,ruby,0x97a8bc]);
bay(194,'intimate','tailor','studio','intimissimi','LINGERIE',
  [ink,ivory,0xc99781,0xe5d4c4,0xb59a80,ivory],[ivory,ink,rose,0x974558]);
bay(203,'leather','frame','islands','LEDER–PELLICCE','BUNDY    /    GALANTERIE',
  [walnut,ivory,brass,0xd2baa1,0x523c34,0xbd9c7b],[ink,0x794b33,0xbe9376,ruby]);
bay(176,'urban','blade','street','UNCS','STREETWEAR    /    5XL',
  [ink,ivory,0xffaa35,0x49494b,slate,0x9f9890],[ink,olive,0xc18143,slate]);
bay(178,'jeans','frame','islands','Levi’s   /   Mustang','ORIGINAL DENIM',
  [0xa6222a,snow,navy,0xb69778,oak,0xae997f],[denim,navy,0x86a8bd,ink,ruby]);
bay(179,'jeans','slats','studio','MUSTANG','JEANS',
  [0x303644,ivory,cognac,0xcdc9bd,walnut,0x938775],[navy,0x7390ae,0x455060,ivory]);
bay(180,'trail','slats','lounge','BUSHMAN','EXPEDITION',
  [olive,0xf3dcad,0xd89c4f,0xc2b089,walnut,0xb79368],[olive,0xb5946e,0x435343,0xb26836]);
bay(208,'gown','tailor','islands','E.L. fashion','SPOLEČENSKÉ ŠATY',
  [0x823451,snow,brass,0xe6cccd,ivory,0xe9e1dc],[0x8e2947,0x375970,0x46796d,rose]);
bay(210,'casual','band','lounge','LINDEX','FASHION   /   KIDS',
  [snow,ink,0xd77c6d,0xead6ca,oak,ivory],[0xd79180,sage,snow,denim]);
bay(212,'intimate','blade','lounge','Triumph','LINGERIE',
  [0xb32642,snow,rose,ivory,0xc09c86,0xe9d3c8],[ruby,ink,ivory,rose]);
bay(214,'suit','slats','studio','FERATT','PÁNSKÁ MÓDA',
  [navy,snow,brass,0xaab5bf,0x62483b,stone],[navy,slate,0x918574,0x202330]);
bay(187,'premium','monument','gallery','VERMONT','PREMIUM COLLECTION',
  [0x233d36,ivory,brass,ivory,walnut,0xc6ab88],[navy,ivory,0x597465,0xb98953]);
bay(190,'linen','tailor','islands','Steilmann','DÁMSKÁ MÓDA',
  [0x242530,snow,0xbea28f,0xe1dacf,0xb0a195,stone],[navy,0x908280,0xa5afc0,ivory]);

bay(109,'team','band','warehouse','INTERSPORT','SPORT    /    RUNNING    /    OUTDOOR',
  [snow,0x1350a0,0xe52a40,0xd7dbe0,slate,0xa6abaf],[0x205aad,ruby,snow,ink,0x92c636]);
bay(119,'training','monument','street','UNDER ARMOUR','TRAINING',
  [0x161618,snow,ruby,0x363941,ink,0x747679],[ink,slate,0xd84039,snow]);
bay(197,'trail','band','islands','ALPINE PRO','OUTDOOR',
  [0xbe2826,snow,0xebb139,0xb6c1c1,slate,stone],[ruby,0x4185b5,ink,0xf3ad33]);
bay(199,'running','frame','gallery','SPORT VISION','RUNNING    /    LIFESTYLE',
  [ink,snow,0xf18c33,0xafafad,ink,0x98989a],[ink,snow,0xe77829,0x3d739e]);
bay(207,'trail','frame','street','Rock Point','HORY    /    TREK',
  [0x373938,snow,0xe85031,0x988c7b,oak,0xa39588],[0xcb492a,0x45797e,0x93ac4f,ink]);
bay(211,'board','blade','studio','MEATFLY','BOARD   /   STREET',
  [0x1b232c,snow,0x6ec4bd,0x545760,walnut,0x9b9997],[0x5da6a3,0xd28d56,ink,denim]);
bay(191,'ski','slats','islands','KILPI','SKI    /    OUTDOOR',
  [ink,snow,0xc7dd39,slate,ink,0xb1b6b6],[0xd9e538,0x4487ba,ink,0xcd4846]);

bay(44,'bijou','frame','islands','Bijou Brigitte','BIŽUTERIE',
  [0x433636,ivory,rose,ivory,0xba8c79,stone],[brass,0x78a9af,rose,0x925376]);
bay(49,'charms','band','studio','PANDORA','CHARMS',
  [snow,ink,rose,0xf3e6e4,0xe8c4c7,ivory],[rose,snow,0x87aab4,brass]);
bay(135,'gold','tailor','lounge','KLENOTY AURUM','ZLATO   /   HODINKY',
  [0x503832,0xf9df99,brass,0xceae88,walnut,ivory],[brass,snow,0xba8249,0x5b7f72]);
bay(121,'diamond','monument','gallery','APART','DIAMONDS',
  [ink,snow,brass,0xc9c5bc,ink,stone],[snow,0x96c7d9,brass,ivory]);
bay(202,'gold','slats','studio','JOLLEO','KLENOTNICTVÍ',
  [walnut,ivory,0xe7c377,ivory,oak,0xe3cdb2],[brass,0xa6c7ca,snow]);
bay(156,'watch','kiosk','clock','TOP TIME','HODINKY',
  [navy,snow,brass,ivory,walnut,stone],[brass,snow,slate,ink]);
bay(158,'bijou','kiosk','beads','FABOS','ČESKÁ BIŽUTERIE',
  [0x752d44,ivory,0xe4c590,ivory,0xb59273,ivory],[rose,0xb36c9b,0x7ebec6,brass]);

bay(50,'soap','slats','studio','MANUFAKTURA','ČESKÁ KOSMETIKA',
  [0x72523e,ivory,sage,ivory,oak,0xb99370],[sage,0xd2a268,0xab7649,rose]);
bay(53,'spa','tailor','lounge','RITUALS…','BODY   /   HOME',
  [0x292626,ivory,brass,0x453732,walnut,0x897566],[0x734350,0x87a193,0xe9deda,ink]);
bay(90,'drugstore','band','warehouse','dm','PÉČE    /    KRÁSA    /    DOMÁCNOST',
  [snow,0x193979,0xf8b52e,snow,0xc7d5df,ivory],[0x479ab4,0xe7dccc,0x98b264,0xdb84a1]);
bay(94,'perfume','stripes','islands','SEPHORA','PARFÉMY    /    MAKE-UP',
  [ink,snow,0xeb224b,0x292930,ink,0xe9e6e5],[rose,0xd9a04c,0xa6bbd3,0xc62e50]);
bay(123,'botanic','slats','lounge','YVES ROCHER','BOTANICAL BEAUTY',
  [0x44582c,snow,0x94b654,0xe2dfc7,oak,0xcfa883],[olive,sage,0xd48642,ivory]);
bay(129,'makeup','frame','studio','Dermacol','MAKE-UP',
  [0xb78d53,ink,0xb92954,0xf1d9ce,ivory,stone],[0xce5769,0x943954,0xe7ac96,brass]);
