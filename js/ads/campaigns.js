// Stable IDs. Billboard slots follow this order. A bus can use different
// artwork for its rear, short panel or long side without changing the model.
// crop is the illustrated part of the 510 x 240 master, in print coordinates.
export const campaigns = [
  { id:'coffee', billboard:'coffee', crop:[280,0,230,240],
    title:'KÁVA', line:'NA CESTU', ink:'#fff3d9', accent:'#f0a867' },
  { id:'orchard', billboard:'orchard', crop:[0,0,221,240],
    title:'MOŠT', line:'ZE SADU', ink:'#124d38', accent:'#b52323' },
  { id:'mountains', billboard:'mountains', crop:[280,0,230,240],
    title:'VLAKEM', line:'NA HORY', ink:'#122947', accent:'#13536a' },
  { id:'cinema', billboard:'cinema', crop:[277,0,233,240],
    title:'KINO', line:'POD NEBEM', ink:'#ffbf43', accent:'#fff3d9' },
  { id:'flats', billboard:'flats', crop:[0,0,238,240],
    title:'NOVÉ BYTY', line:'U ŘEKY', ink:'#005963', accent:'#ba4625' },
  { id:'tyres', billboard:'tyres', crop:[289,0,221,240],
    title:'PNEU', line:'SERVIS', ink:'#191e2a', accent:'#952820' },
];

// Fractions of the scheduled Pardubice bus fleet. Of the vehicles with a
// campaign, 'wide' get the full length panel. The rest alternate short
// side and rear placements. No ad server, account, clock or viewer input.
export const busRotation = {
  coverage: 1, wide: .375,
  ids: ['coffee','orchard','mountains','cinema','flats','tyres'],
};
