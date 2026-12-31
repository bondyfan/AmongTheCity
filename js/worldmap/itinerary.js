// The destination can be a whole country away. Fit the detours as well
// as both endpoints, ignoring the part that has already been driven.
export function fitRoute(m) {
  const pin = m.waypoint;
  if (!pin) return;
  let x0 = Math.min(m._px ?? pin.x,pin.x), x1 = Math.max(m._px ?? pin.x,pin.x);
  let z0 = Math.min(m._pz ?? pin.z,pin.z), z1 = Math.max(m._pz ?? pin.z,pin.z);
  const nav = m.nav;
  if (nav?.destination?.x === pin.x && nav.destination.z === pin.z && nav.route) {
    for (let i=nav.routeI ?? 0; i<nav.route.length; i++) {
      const [x,z] = nav.route[i];
      x0 = Math.min(x0,x); x1 = Math.max(x1,x);
      z0 = Math.min(z0,z); z1 = Math.max(z1,z);
    }
  }
  const {width:w,height:h} = m.cv;
  const top = Math.min(h*.24,54*m._dpr);
  const k = .85*Math.min(w/Math.max(240,x1-x0),(h-top)/Math.max(180,z1-z0));
  m.zoom = Math.max(1,Math.min(m._zoomMax(),k/m.k0));
  m.cx = (x0+x1)/2;
  m.cz = (z0+z1)/2 - top/(2*m.zoom*m.k0);
  m._clampView();
  m._limits();
  m._inspect();
  m._schedule(0);
}

function routeStatus(nav,pin) {
  if (!pin || !nav) return '';
  if (nav.destination?.x !== pin.x || nav.destination.z !== pin.z || nav.planning) return 'Počítám trasu…';
  if (!nav.route) return 'Trasa nenalezena';
  return nav.partial ? 'Neúplná trasa' : 'Celá trasa';
}

export function mountRoute(m) {
  const button = document.createElement('button');
  button.className = 'atc-map-trip';
  button.hidden = true;
  button.title = 'Zobrazit cestu od aktuální polohy až k cíli';
  button.onclick = () => fitRoute(m);
  const cancel = document.createElement('button');
  cancel.className = 'atc-map-cancel';
  cancel.hidden = true;
  cancel.title = 'Zrušit cíl';
  cancel.textContent = 'Zrušit cíl';
  cancel.onclick = () => m.cancelWaypoint();
  m.body.append(button,cancel);
  let distance, status;
  return () => {
    const hideCancel = !m.waypoint;
    if (cancel.hidden !== hideCancel) cancel.hidden = hideCancel;
    const next = routeStatus(m.nav,m.followUid ? null : m.waypoint);
    const d = next === 'Celá trasa' ? Math.round(m.nav.remainingM ?? -1) : -1;
    if (status === next && distance === d) return;
    status = next;
    distance = d;
    button.hidden = !status;
    button.disabled = status === 'Počítám trasu…';
    const length = d>=1000 ? (d/1000).toFixed(1).replace('.',',')+' km' : d+' m';
    button.textContent = d>=0 ? status+' · '+length : status;
  };
}
