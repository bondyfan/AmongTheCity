import { offerCopy } from '../offers/catalog.js';

// The menu, the native picker and the arrows share one reading order.
export const groups = [
  ['Svět', [
    ['world', 'Svět pro jednoho', 'Počasí, provoz a policie', offerCopy('world').benefit, 'world'],
    ['travel', 'Rychlá cesta', 'Praha, Pardubice a domov', 'Když hraješ sám, přeskočíš cestu mezi městy nebo se vrátíš domů. Platí mimo mise a honičky.', 'travel'],
    ['rail', 'Cesta vlakem', 'I mimo kampaň', 'Nastoupíš bez jízdenky i mimo kampaň. V kampani můžou vlakem cestovat všichni.', 'rail'],
    ['transit', 'Oblíbené spoje', 'MHD v telefonu', 'Uložíš si oblíbené spoje a přesuneš se rovnou na zastávku. Běžná jízda MHD je zdarma.', 'transit'],
    ['ventures', 'Kavárna a loď', 'Na břehu Labe', 'Za herní peníze si otevřeš stánek s kávou a v přístavu pořídíš vlastní člun.', 'boat'],
  ]],
  ['Auta', [
    ['fleet', 'Až deset aut', 'Vlastní sbírka', 'Další auta koupíš za herní peníze. Po skončení Premium si jedno vybereš a ostatní počkají v archivu.', 'car'],
    ['garages', 'Soukromá garáž', 'Přehlídka tvých vozů', 'Projdeš se mezi svými auty a rovnou si vybereš vůz na další jízdu.', 'garage'],
    ['tuning', 'Vlastní SPZ a lak', 'Barvy a disky', 'Značka, lak i disky ti zůstanou po skončení Premium. Výkon auta se nezmění.', 'tuning'],
    ['delivery', 'Přistavení vozu', 'Auto i osobní hangár', 'V sólové hře si mobilem přivoláš auto. Na letišti si vyzvedneš vlastní letadlo nebo vrtulník.', 'air'],
    ['practice', 'Trénink v dílně', 'Zámky nanečisto', 'V garáži nebo přes mobil si vyzkoušíš herní zámky bez spotřeby nářadí a bez odměn.', 'lock'],
    ['tools', 'Výbava do dílny', 'Diagnostika a vzhled', 'V dílně si vyzkoušíš diagnostiku a změníš vzhled nářadí. Běžné vybavení získáš i hraním.', 'tools'],
  ]],
  ['Domov', [
    ['homes', 'Vlastní bydlení', 'Garsonka v ceně', 'Zařízená garsonka na Stavařově je v ceně. Další byt nebo dům si koupíš za herní peníze.', 'home'],
    ['decor', 'Zařízení bytu', 'Nábytek a fotky', 'Rozmístíš nábytek, vybereš podlahu a na stěnu si pověsíš fotku z herního alba.', 'decor'],
    ['visits', 'Návštěvy doma', 'Pozvánky pro přátele', 'V soukromém světě pozveš přátele domů nebo do garáže. Hosté nepotřebují Premium.', 'visits'],
    ['pets', 'Vlastní pes', 'Parťák na procházky', 'Vybereš si psa, dáš mu jméno a přivoláš ho na procházku. Když nastoupíš do auta, vrátí se domů.', 'dog'],
  ]],
  ['Styl', [
    ['creator', 'Vlastní postava', 'Editor tváře a postavy', 'Vybereš si z 60 mužů a 60 žen. Věk, tvář i míry si upravíš a vzhled ti zůstane i po skončení Premium.', 'portrait'],
    ['style', 'Šatník a účesy', 'Až 20 outfitů', 'Uložíš si až 20 outfitů místo dvou. Na výběr máš další kolekce oblečení i střihy v COCO.', 'style'],
    ['personal', 'Telefon a profil', 'Tapety, zvuky a rádio', 'Vybereš si tapetu, vyzvánění a vzhled profilu. V rádiu si uložíš oblíbené stanice.', 'phone'],
    ['studio', 'Foto a video', 'Vlastní záběry', 'Ve Studiu nastavíš kameru, vybereš pózu a uložíš fotku do alba nebo natočíš vlastní záběr.', 'camera'],
  ]],
  ['Parta', [
    ['feedback', 'Návrhy do hry', 'Hlasování v Herním účtu', offerCopy('feedback').benefit, 'feedback'],
    ['rooms', 'Soukromý svět', 'Multiplayer na pozvání', 'Založíš místnost jen pro přátele. Jako hostitel vybereš čas a počasí. Pozvaní hrají i bez Premium.', 'rooms'],
    ['routes', 'Vlastní závody', 'Editor tras v mobilu', 'Na mapě vyznačíš start, až 30 kontrolních bodů a cíl. Přátelé můžou závodit zdarma.', 'race'],
    ['challenges', 'Závodní výzvy', 'Závod proti záznamu', 'Pošleš přátelům vlastní trasu. Tvůj čas můžou zkusit překonat i bez předplatného.', 'challenge'],
    ['clubs', 'Vlastní klub', 'Znak, salonek a gesta', 'Navrhneš klubový znak, pozveš přátele do salonku a vybereš si nová gesta.', 'club'],
    ['jobs', 'Zakázky s partou', 'Plánování loupeže', 'Doma naplánuješ herní loupež. Rozdělíš role mezi kamarády nebo se do ní pustíš sám.', 'jobs'],
  ]],
].map(([name, entries]) => ({
  name,
  items: entries.map(([id, title, hint, description, art]) => ({ id, title, hint, description, art })),
}));

export const previews = groups.flatMap(group => group.items);

export function previewIndex(feature) {
  return Math.max(0, previews.findIndex(item => item.id === feature));
}
