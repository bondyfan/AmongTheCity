// The rig and all its cross sections are authored in shoulder heights.
// Gameplay sees metres. Head centres exclude the snout, ears and antlers.
function animal(name, shoulder, width, length, height, stride, y, forward, radius) {
  return { name, shoulder, width, length, height, stride,
    head: { y: y * shoulder, z: -forward * shoulder, radius: radius * shoulder } };
}

export const ANIMALS = {
  roe:  animal('Srnka',         .78, .33, 1.24, 1.20, 1.9, 1.25, .75, .137),
  stag: animal('Jelen',        1.26, .55, 2.04, 2.60, 3.1, 1.32, .78, .14),
  wolf: animal('Vlk',           .78, .38, 1.32,  .98, 1.9,  .99, .80, .16),
  bear: animal('Medvěd',       1.16, .85, 2.08, 1.32, 2.5,  .91, .78, .20),
  hare: animal('Zajíc',         .28, .19,  .52,  .47, 1.1, 1.08, .74, .23),
  rabbit:animal('Králík divoký',.21, .16,  .40,  .32, .88, 1.06, .74, .24),
  boar: animal('Prase divoké',  .88, .52, 1.56,  .93, 1.7,  .68, .84, .19),
};
