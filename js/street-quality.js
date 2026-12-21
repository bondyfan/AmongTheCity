// Only the extra finishes on streamed models use these distances. Shells,
// interiors, street contacts and the multiplayer simulation keep their own.
const HIGH = Object.freeze({ enter: 55, exit: 67, limit: 28, fade: 62 });
const ULTRA = Object.freeze({ enter: 78, exit: 90, limit: 40, fade: 85 });

export function streetQuality(settings) {
  // Older callers supplied the Ultra profile without individual switches.
  if (!(settings.streetDetails ?? (settings.preset === 'ultra'))) return null;
  const tier = settings.preset === 'custom' ? settings.customBase : settings.preset;
  return tier === 'ultra' ? ULTRA : HIGH;
}
