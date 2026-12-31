// These are previews. An active account alone does not establish that a
// feature has shipped in this world or is available on the current server.
export const previews = [
  ['homes', 'Vlastní bydlení', 'Zařízená garsonka na Stavařově je v ceně. Další byt nebo dům si koupíš za herní peníze.', 'home'],
  ['fleet', 'Až deset aut', 'Další auta koupíš za herní peníze. Po skončení Premium si jedno vybereš a ostatní počkají v archivu.', 'car'],
  ['creator', 'Vlastní postava', 'Odemkneš všech 60 mužů a 60 žen. Uložíš si věk, vzhled obličeje i míry postavy. Vzhled ti zůstane i po skončení Premium.', 'style'],
  ['routes', 'Vlastní závody', 'Na mapě vyznačíš start, až 30 kontrolních bodů a cíl. Přátelé můžou závodit zdarma.', 'race'],
  ['rooms', 'Soukromý svět', 'Pro svoji partu nastavíš čas, počasí a provoz. Pozvaní hráči se připojí i bez Premium.', 'city'],
  ['tuning', 'Vlastní SPZ a lak', 'Značka, lak i disky ti zůstanou po skončení Premium. Výkon auta se nezmění.', 'car'],
  ['travel', 'Rychlá cesta', 'V sólové hře se přes telefon přesuneš z Pardubic do Prahy nebo zpátky domů mimo mise a honičky.', 'rail'],
  ['decor', 'Zařízení bytu', 'Rozmístíš nábytek, vybereš podlahu a na stěnu si pověsíš fotku z herního alba.', 'home'],
  ['visits', 'Návštěvy doma', 'V soukromém světě pozveš přátele domů nebo do garáže. Hosté nepotřebují Premium.', 'home'],
  ['garages', 'Soukromá garáž', 'Projdeš se mezi svými auty a přímo v garáži si vybereš vůz na další jízdu.', 'car'],
  ['style', 'Šatník a účesy', 'Uložíš si až 20 outfitů místo dvou a vyzkoušíš nové kolekce oblečení i střihy v COCO.', 'style'],
  ['rail', 'Cesta vlakem', 'S Premium můžeš jezdit vlakem i mimo kampaň a bez jízdenky. V kampani může vlak využít každý.', 'rail'],
  ['transit', 'Oblíbené spoje', 'V mobilu si uložíš oblíbené spoje a vybereš rychlou cestu na zastávku. Běžná MHD je zdarma.', 'rail'],
  ['delivery', 'Přistavení vozu', 'V sólové hře si mobilem přivoláš své auto. Na letišti si vyzvedneš vlastní letadlo nebo vrtulník.', 'car'],
  ['practice', 'Trénink v dílně', 'V garáži nebo přes mobil si vyzkoušíš herní zámky bez spotřeby nářadí a bez odměn.', 'car'],
  ['tools', 'Výbava do dílny', 'V dílně si vyzkoušíš diagnostiku a vybereš vzhled nářadí. Běžné vybavení získáš i hraním.', 'car'],
  ['jobs', 'Zakázky s partou', 'Doma naplánuješ herní loupež. Rozdělíš role mezi kamarády nebo se do ní pustíš sólo.', 'home'],
  ['challenges', 'Závodní výzvy', 'Pošleš přátelům vlastní trasu a oni si zazávodí proti záznamu tvojí jízdy i bez předplatného.', 'race'],
  ['personal', 'Telefon a profil', 'Vybereš si tapetu, vyzvánění a vzhled profilu. V rádiu si uložíš oblíbené stanice.', 'style'],
  ['studio', 'Foto a video', 'Nastavíš kameru, vybereš pózu a uložíš fotky do herního alba nebo natočíš vlastní záběr.', 'city'],
  ['pets', 'Vlastní pes', 'Doma na tebe počká pes, kterému dáš jméno. Ve městě ho přivoláš na společnou procházku.', 'home'],
  ['clubs', 'Vlastní klub', 'Založíš klub se svým znakem, pozveš přátele do salonku a vybereš si nová gesta.', 'city'],
  ['ventures', 'Podnik a loď', 'Na břehu Labe si otevřeš stánek a v přístavu si za herní peníze pořídíš vlastní člun.', 'city'],
].map(([id, title, description, art]) => ({ id, title, description, art }));

export function previewIndex(feature) {
  return Math.max(0, previews.findIndex(item => item.id === feature));
}
