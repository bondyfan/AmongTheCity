export const CROWD_MIN = 24;

// Hysteresis for public spaces without a fixed audience. A few people
// entering or leaving the view must not switch the entire group back.
export function crowdDensity(previous, visible) {
  if (visible >= (previous===80 ? 42 : 56)) return 80;
  return visible >= (previous ? 18 : 28) ? 40 : 0;
}

// Dense groups keep their animated skeletons and individual faces. Only
// change the surface. The original near and street loaders still own all
// streaming, including the fallback while a more detailed mesh arrives.
export function crowdSurface(av, current, d2, camera, count) {
  const focal = camera.projectionMatrix?.elements[5] || 1.5;
  // Zoom protects the foreground. Give the rows at the back progressively
  // less detail as the number of people competing for the view increases.
  const zoom = Math.max(1,Math.sqrt(focal / 1.65));
  const density = Math.min(1,(count-CROWD_MIN)/(80-CROWD_MIN));
  const previous = current?.userData.hgLevel;
  const close = Math.min(9,(5.2-1.3*density)*zoom);
  const middle = Math.min(24,(11-4.8*density)*zoom);
  const keepClose = close * (previous===0 ? 1.12 : 1);
  if (d2 <= keepClose*keepClose) return av.selectDetail(d2,current);
  const keepMiddle = middle * (previous===2 ? 1 : 1.17);
  if (d2 <= keepMiddle*keepMiddle) return av.selectStreet?.(d2) ?? av.geometry;
  return av.farGeometry;
}
