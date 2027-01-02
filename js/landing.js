// The first frame and its caption are in the document so they also work without JS.
const galleries = {
  uvod: [
    { id: 'praha', name: 'Praha', place: 'Staroměstské náměstí', focus: 78 },
    { id: 'miru', name: 'Pardubice', place: 'Třída Míru', focus: 70,
      alt: 'Podzimní třída Míru se Zelenou bránou v pozadí' },
    { id: 'terasa', name: 'Praha', place: 'Václavské náměstí', focus: 55,
      alt: 'Západ slunce nad Václavským náměstím z terasy Duplexu' },
    { id: 'hrad', name: 'Kunětická hora', place: 'Pardubický kraj', focus: 68,
      alt: 'Hrad Kunětická hora nad podzimními lesy krátce po východu slunce' },
  ],
  svet: [
    { id: 'most', name: 'Na kole', focus: 62 },
    { id: 'vltava', name: 'Na vodě', focus: 73, alt: 'Dva čluny na Vltavě ve zlatém světle u Karlova mostu',
      text: 'Stejný most, jiný výhled. Vezmi člun a propluj pod kamennými oblouky Karlova mostu.' },
    { id: 'les', name: 'V lese', focus: 66, alt: 'Jelen v ranních paprscích na lesní cestě',
      text: 'Zaparkuj na kraji lesa a vydej se pěšky mezi stromy. Když budeš našlapovat potichu, můžeš zahlédnout i jelena.' },
    { id: 'let', name: 'Na cestách', focus: 77, alt: 'Letadlo ATC Air stoupá nad pardubickým letištěm',
      text: 'Na letišti v Pardubicích projdi bezpečnostní kontrolou a u brány naskenuj palubní vstupenku. Čeká tě místo u okénka.' },
  ],
  jizda: [
    { id: 'jizda', name: 'Závody', focus: 78 },
    { id: 'kuba', name: 'Příběh', focus: 70, alt: 'Kuba v červené bundě oslovuje hráče před Palácem Pardubice',
      text: 'Před Palácem tě zastaví Kuba. Svezeš ho na nádraží? Z jedné laskavosti se vyklube série misí a závod o peníze.' },
    { id: 'salon', name: 'Autosalon', focus: 75, alt: 'Tyrkysové sportovní kupé v proskleném autosalonu',
      text: 'Porovnej auta přímo v salonu, sedni si za volant a vyzkoušej si vůz ještě před koupí.' },
    { id: 'motorka', name: 'Motorky', focus: 84, alt: 'Jezdec na motorce v zasněženém lese',
      text: 'Vyměň asfalt za lesní cestu. V zatáčkách se nakloň a na sněhu opatrně s plynem.' },
  ],
  zivot: [
    { id: 'klub', name: 'Kluby', focus: 79 },
    { id: 'coco', name: 'Barber', focus: 81, alt: 'Stříhání v křesle v COCO Barbershopu',
      text: 'Vytvoř si postavu, vyber oblečení a zastav se v COCO. V křesle u barbera si můžeš změnit účes.' },
    { id: 'jidlo', name: 'Jídlo', focus: 72, alt: 'Dvojice míří ke vchodu do McDonald’s v Pardubicích',
      text: 'Po cestě ti vyhládlo? Zastav se v McDonald’s na Palackého třídě a vyber si něco k jídlu.' },
    { id: 'byt', name: 'Návštěvy', focus: 63, alt: 'Pohled do zařízeného bytu na pardubické Dubině',
      text: 'Vejdi do paneláku, přivolej výtah a vyjeď do třetího patra. Zaklepej na dveře a počkej, kdo ti otevře.' },
  ],
  akce: [
    { id: 'stihacka', name: 'Gripen', focus: 78 },
    { id: 'vrtulnik', name: 'Vrtulník', focus: 81, alt: 'Červený vrtulník nad Karlovým mostem',
      text: 'Vezmi spoluhráče na vyhlídkový let vrtulníkem. Kdo z vás zvládne přistát mezi domy?' },
    { id: 'hlidka', name: 'Policie', focus: 75, alt: 'Policejní majáky se odrážejí v mokré dlažbě',
      text: 'Ukradené auto může přitáhnout pozornost hlídek. Když se ti podaří zmizet z dohledu, policie dál pátrá v okolních ulicích.' },
    { id: 'demolice', name: 'Destrukce', focus: 78, alt: 'Část domu se po zásahu hroutí do ulice',
      text: 'Zásah raketou může strhnout celou část domu. Až se usadí prach, z ulice uvidíš až do bytů.' },
  ],
};

const assets = '/assets/landing/';

// Keep the two compositions together so rotating a phone also updates a selected shot.
function makeShot(frame) {
  const image = new Image();
  image.className = 'shot';
  image.alt = frame.alt;
  image.style.setProperty('--focus', frame.focus + '%');
  const picture = document.createElement('picture');
  const source = document.createElement('source');
  source.media = '(max-aspect-ratio: 1/1)';
  source.srcset = assets + frame.id + '-portrait.webp';
  picture.append(source, image);
  image.src = assets + frame.id + '.webp';
  return image;
}

function gallery(id, frames) {
  const section = document.getElementById(id);
  const controls = section.querySelector('.shots');
  const description = section.querySelector('p');
  let photo = section.querySelector('.shot');
  photo.style.setProperty('--focus', frames[0].focus + '%');
  frames[0].alt = photo.alt;
  frames[0].text = description.textContent;
  let active = 0;
  let requested = 0;

  async function show(index) {
    requested = index;
    if (active === index) return;
    const frame = frames[index];
    const next = makeShot(frame);
    try {
      await next.decode();
    } catch {
      if (requested === index) {
        requested = active;
        controls.querySelector('output').textContent = 'Snímek se nepodařilo načíst. Zkus to znovu.';
      }
      return;
    }
    // A slow download must never replace a newer selection.
    if (index !== requested || index === active) return;
    controls.querySelector('output').textContent = '';
    buttons[active].setAttribute('aria-pressed', 'false');
    buttons[index].setAttribute('aria-pressed', 'true');
    active = index;
    const old = photo.closest('picture');
    photo.setAttribute('aria-hidden', 'true');
    old.after(next.closest('picture'));
    photo = next;
    if (frame.place) {
      section.querySelector('.place strong').textContent = frame.name;
      section.querySelector('.place span').textContent = frame.place;
    } else {
      description.textContent = frame.text;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) old.remove();
    else {
      const fade = next.animate({ opacity: [0, 1] }, 350);
      fade.onfinish = fade.oncancel = () => old.remove();
    }
  }

  const buttons = frames.map(({ id, name, place }, i) => {
    const button = document.createElement('button');
    button.setAttribute('aria-pressed', String(i === 0));
    const preview = new Image();
    preview.alt = '';
    preview.loading = 'lazy';
    preview.src = assets + id + '-mini.webp';
    button.append(preview);
    if (place) button.setAttribute('aria-label', name + ', ' + place);
    else button.append(name);
    button.addEventListener('click', () => show(i));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      const index = (i + step + frames.length) % frames.length;
      buttons[index].focus();
      show(index);
    });
    controls.append(button);
    return button;
  });
  controls.append(document.createElement('output'));

  let swipe;
  section.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && e.isPrimary && !e.target.closest('button,a')) swipe = e;
  });
  section.addEventListener('pointercancel', () => { swipe = null; });
  section.addEventListener('pointerup', e => {
    if (swipe?.pointerId !== e.pointerId) return;
    const dx = e.clientX - swipe.clientX, dy = e.clientY - swipe.clientY;
    swipe = null;
    if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 2)) {
      show((requested + (dx < 0 ? 1 : -1) + frames.length) % frames.length);
    }
  });
}

for (const [id, frames] of Object.entries(galleries)) gallery(id, frames);

const nav = document.querySelectorAll('nav a');
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    for (const link of nav) {
      if (link.hash === '#' + entry.target.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    document.querySelector('header').classList.toggle('compact', entry.target.id !== 'uvod');
  }
}, { threshold: 0.51 });
document.querySelectorAll('.scene').forEach(section => observer.observe(section));

// Do not load either provider on the landing page. Even the posters wait for the dialog.
function setupTrailers() {
  const panel = document.getElementById('trailery');
  const cover = panel.querySelector('.trailer-cover');
  const media = panel.querySelector('.trailer-media');
  const error = panel.querySelector('.trailer-error');
  const options = panel.querySelectorAll('button[data-cut]');
  const youtube = new URL(panel.querySelector('.trailer-youtube').href);
  const localClip = new URL(panel.querySelector('.trailer-save').href).pathname;

  function stop() {
    const video = media.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    media.replaceChildren();
    error.textContent = '';
    cover.hidden = false;
  }

  function select(cut) {
    if (panel.dataset.cut === cut) return;
    stop();
    panel.dataset.cut = cut;
    for (const button of options) button.setAttribute('aria-pressed', String(button.dataset.cut === cut));
    cover.querySelector('strong').textContent = cut === 'wide' ? 'Přehrát na YouTube' : 'Přehrát';
    cover.setAttribute('aria-label', cut === 'wide' ? 'Přehrát 4K trailer na YouTube' : 'Přehrát trailer na výšku');
  }

  function open() {
    if (panel.open) return;
    select(matchMedia('(orientation: portrait)').matches ? 'tall' : 'wide');
    panel.showModal();
  }
  document.querySelector('.trailer-link').addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open();
  });
  const deepLink = () => {
    if (location.hash === '#trailery') open();
    else if (panel.open) panel.close();
  };
  window.addEventListener('hashchange', deepLink);
  deepLink();

  for (const button of options) button.addEventListener('click', () => select(button.dataset.cut));
  cover.addEventListener('click', () => {
    cover.hidden = true;
    error.textContent = '';
    if (panel.dataset.cut === 'wide') {
      const player = document.createElement('iframe');
      player.title = 'Among The City, 4K trailer na YouTube';
      player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      player.allowFullscreen = true;
      player.referrerPolicy = 'strict-origin-when-cross-origin';
      player.src = 'https://www.youtube-nocookie.com/embed' + youtube.pathname + '?autoplay=1&playsinline=1&rel=0';
      media.append(player);
      player.focus();
      return;
    }
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.poster = assets + 'trailer-vyska.webp';
    video.setAttribute('aria-label', 'Among The City, trailer na výšku');
    video.addEventListener('error', () => {
      if (!video.isConnected) return;
      stop();
      error.textContent = 'Přehrávání se nezdařilo. Zkus to znovu nebo si stáhni MP4.';
    });
    video.src = localClip;
    media.append(video);
    video.focus();
    video.play().catch(() => { /* The built-in play control remains available. */ });
  });

  // Native Escape and focus handling. Dragging out of the panel is not an outside click.
  let outsidePointer = null;
  function onBackdrop(event) {
    if (event.target !== panel) return false;
    // Touch input can capture the pointer, keeping its target even when it moves inside.
    const r = panel.getBoundingClientRect();
    return event.clientX < r.left || event.clientX >= r.right ||
      event.clientY < r.top || event.clientY >= r.bottom;
  }
  panel.addEventListener('pointerdown', e => {
    outsidePointer = e.isPrimary && e.button === 0 && onBackdrop(e) ? e.pointerId : null;
  });
  panel.addEventListener('pointercancel', () => { outsidePointer = null; });
  panel.addEventListener('pointerup', e => {
    const outside = e.pointerId === outsidePointer && onBackdrop(e);
    outsidePointer = null;
    if (outside) panel.close();
  });
  panel.querySelector('.trailer-close').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    if (panel.open) return;
    outsidePointer = null;
    stop();
    if (location.hash === '#trailery') history.replaceState(history.state, '', location.pathname + location.search);
  });
}
setupTrailers();
