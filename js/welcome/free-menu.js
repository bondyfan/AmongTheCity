// Free play keeps its own slot and the original unchecked rules. A returning
// player can also watch the film without committing to a city or a reset.
export function freeMenu(czech, roam, welcome) {
  const direct = czech && !roam && !welcome;
  const secondary = roam || !czech ? 'reset' : direct ? 'cities' : 'replay';
  return {
    direct, secondary,
    title: secondary === 'reset' ? 'Nová volná hra'
      : secondary === 'cities' ? 'Město a pravidla' : 'Přehrát úvod',
    subtitle: direct ? 'Pardubice · filmový úvod' : 'Město, pravidla a úvod',
  };
}

export const replayChoice = { id:'pardubice', replay:true, realistic:false };
export function freeActions(welcomeProgress) {
  const actions = [{
    label: 'Přehrát filmový úvod',
    detail: 'Po filmu zpět do menu. Uložené hry se nezmění.',
    choice: replayChoice,
  }];
  if (welcomeProgress) actions.push({
    label: 'Vítej v Pardubicích',
    detail: welcomeProgress + ' · realistická pravidla',
    choice: { welcome:true },
  });
  return actions;
}

export function freeStart(choice, empty, czech) {
  if (!czech || choice.id !== 'pardubice') return choice;
  if (choice.replay) return { ...choice, freeOpening:'replay' };
  return empty ? { ...choice, freeOpening:'start' } : choice;
}

// Only an explicit menu decision starts the film. Flights, invitation returns
// and the separate welcome career can all have a Pardubice starting point.
export function freeFilm(choice, region, arriving) {
  if (region !== 'cz' || arriving || choice?.mode !== 'single' || !choice.freeroam ||
      choice.start !== 'pardubice' || choice.welcome || choice.race || choice.campaign) return null;
  return ['start','replay'].includes(choice.freeOpening) ? choice.freeOpening : null;
}
