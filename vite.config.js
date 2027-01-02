import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { copyPublicFiles } from './scripts/lib/publish-data.mjs';
import { accountRoutes } from './dev/account.js';
import { premiumBillingDev } from './js/premium/billing/vite.js';
import { challengeRoutes } from './js/premium/challenges/dev.js';
import { privateRoomsDev } from './js/premium/rooms/dev.js';
import { defineConfig } from 'vite';

// Stamp the document and its small public version file together. Even a tab
// opened before a deployment and joining multiplayer later knows its version.
const release = { id: process.env.CF_PAGES_COMMIT_SHA || randomUUID(), stamp: Date.now() };

export default defineConfig({
  server: { port: 5180 },
  // The Three.js entry points await only the selected module in the page
  // and in the ES module mesh worker. Preserve native top-level await.
  esbuild: { supported: { 'top-level-await': true } },
  // The bundle goes to dist/bundle/, NOT dist/assets/ — public/assets/sounds
  // is copied to dist/assets/ verbatim and the two must not share a folder.
  build: {
    assetsDir: 'bundle',
    copyPublicDir: false,
    rollupOptions: { input: {
      landing: resolve(__dirname, 'index.html'),
      game: resolve(__dirname, 'hra.html'),
    } },
  },
  plugins: [premiumBillingDev, accountRoutes, challengeRoutes, privateRoomsDev, {
    name: 'atc-release',
    apply: 'build',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: {
        name: 'atc-release', content: release.id, 'data-stamp': String(release.stamp),
      } }];
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'atc-release.json', source: JSON.stringify(release) });
    },
  }, {
    name: 'atc-public-data',
    apply: 'build',
    writeBundle({dir}) { copyPublicFiles(resolve(__dirname,'public'),dir); },
  }],
  // The mesh and far-city workers are module workers (`new Worker(url, { type:
  // 'module' })`) and their graph now splits (a module they share is also
  // loaded lazily), which the default classic "iife" worker bundle cannot do:
  // the production build stopped with "IIFE output formats are not supported
  // for code-splitting builds". Emit them as ES modules, as they are loaded.
  worker: { format: 'es' },
  // bare "three" resolves to the vendored module (same trick as AmongTheWoods) —
  // the importmap in hra.html covers the no-bundler case, this covers vite
  resolve: {
    alias: {
      three: resolve(__dirname, 'libs/three.module.js'),
    },
  },
});
