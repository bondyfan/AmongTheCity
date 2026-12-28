import { cpSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// The previous corridor remains a regression fixture for the JSON importer.
// Do not ship it a second time alongside the country pack. Shared materials,
// classified ground, islands and the small emergency fallback stay public.
export function shipPublicFile(name) {
  // The old URL redirects to the native release, including from open tabs.
  if (name === 'downloads/AmongTheCity.exe') return false;
  return !/^data\/(?:tiles|routes|canopy|terrain|(?:manifest|overview|places)\.json)(?:\/|$)/.test(name);
}

export function copyPublicFiles(root, output) {
  if (!existsSync(join(root,'data/regions/cz/manifest.json'))) throw Error('Missing national map');
  cpSync(root, output, {
    recursive: true,
    filter: path => shipPublicFile(relative(root,path).split(sep).join('/')),
  });
}
