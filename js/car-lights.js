// Undefined keeps the original daylight strips and automatic dusk lighting.
// The override belongs to one driver, never to the shared material or its crew.
export function setHeadlights(car, on) {
  car.headlights = on;
  const s = car.mesh?.userData?.carState;
  if (!s) return;
  s.body.userData.headlights = s.far.userData.headlights = on;
  if (s.rx7Lights) s.rx7Lights.userData.headlights = on;
  // The far fleet packs metallic in bit zero and lamp state above it.
  s.paint[3] = (s.paint[3] & 1) + (on === true ? 4 : on === false ? 0 : s.lit ? 2 : 0);
}

export function toggleHeadlights(car, nightK) {
  setHeadlights(car, !(car.headlights ?? (nightK > .3)));
}
