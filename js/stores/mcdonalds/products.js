// Row-major cells. The four variants only needed on the ordering screen
// load separately, so a walk past the counter only needs the main sheet.
export const photoSheet='/assets/stores/mcdonalds-menu.webp';
const products=['bigmac','mcchicken','cheese','nuggets6','hranolky','cola','capp','mcflurry','happy'];
const extras=['hamburger','dcheese','nuggets9','menubm'];
export function foodIndex(id) {
  return products.indexOf(id);
}
export function photo(icon,id) {
  const main=foodIndex(id);
  const idx=main<0?extras.indexOf(id):main;
  if(idx<0)return;
  const n=main<0?2:3,step=100/(n-1);
  icon.textContent='';
  icon.classList.add('mc-photo');
  icon.style.backgroundImage='url('+(main<0?'/assets/stores/mcdonalds-extra.webp':photoSheet)+')';
  icon.style.backgroundSize=(n*100)+'% '+(n*100)+'%';
  icon.style.backgroundPosition=(idx%n*step)+'% '+(Math.floor(idx/n)*step)+'%';
}
