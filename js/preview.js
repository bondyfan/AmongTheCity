// Start the silent film while the interactive menu and account code arrive.
// Direct transfers and race returns already have a destination.
import { arrival, region } from './regions.js';
import { previewMenuFilm, stopPreview } from './menu-film.js';
import { initMobileScreen } from './mobile-screen.js';

initMobileScreen();
const menu = import('./launch.js');
if (region().czech && !arrival()?.carry?.live?.choice && !history.state?.welcomeRace && !history.state?.kubaMemory && !location.hash) {
  previewMenuFilm(document.querySelector('.load-scene'));
}
menu.catch(error => {
  stopPreview();
  const panel = document.querySelector('.menu-splash');
  if (!panel) return console.error(error);
  panel.classList.add('menu-failed');
  const message = panel.querySelector('.menu-status');
  message.setAttribute('role', 'alert');
  message.textContent = 'Menu se nepodařilo načíst.';
  console.error(error);
});
