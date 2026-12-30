export const chapters = [
  [4, 'Ještě jeden odvoz', 'Parkoviště u Lidlu na Dubině'],
  [5, 'Noční směna', 'Hala v Černé za Bory'],
  [6, 'Ani hnout', 'Hůrka u lesa'],
  [7, 'Cos mi neřekl?', 'Servis ve Starém Hradišti'],
  [8, 'Návnada', 'Hlavní nádraží v Pardubicích'],
  [9, 'Poslední sázka', 'Praha · Černý Most'],
];

export const stationTrip = [2, 'Jedna zastávka', 'Pardubice · hlavní nádraží'];
export const garage = ['garage', 'Zpátky u Vaška', 'Garáž Na Staré poště'];
export const chapter = n => n === 2 ? stationTrip : n === 'garage' ? garage : chapters[n - 4];

export function memories(state) {
  const { next } = state;
  const { through } = progress(state);
  const completed = next.past === 2 ? 2 : next.past === 1 ? 1 : 0;
  return {
    completed,
    // Old saves had already unlocked the next mission. Only a new
    // playthrough of the garage scene installs the two playable memories.
    required: through === 7 && next.interlude === true && !next.returned,
    returned: !!next.returned,
  };
}

export function progress(state) {
  const { story } = state.next;
  const through = Number.isInteger(story?.through) && story.through >= 4 && story.through <= 9
    ? story.through : 3;
  return { through, ending: through === 9 ? story.ending : null };
}
