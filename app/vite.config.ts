/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execSync } from 'node:child_process';
import { iwsdkDev } from '@iwsdk/vite-plugin-dev';
import { defineConfig, type Plugin } from 'vite';
import { catalogApi } from './catalog-api';

// Every production build gets its own id: the commit, a + when the tree had uncommitted
// changes, and the build time. It is baked into the page and the code, and written to
// version.json, so a headset holding an old copy can tell and reload (see index.html).
function buildId(): string {
  if (process.env.NODE_ENV !== 'production') return 'dev';
  let sha = 'nogit';
  try {
    sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    if (execSync('git status --porcelain -- .', { encoding: 'utf8' }).trim()) sha += '+';
  } catch { /* not a checkout */ }
  return `${sha}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;
}
const BUILD = process.env.VITE_BUILD || buildId();

function buildStamp(): Plugin {
  return {
    name: 'stacker-build-stamp',
    transformIndexHtml: (html) => html.replace('__STACKER_BUILD__', BUILD),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) + '\n' });
    },
  };
}

export default defineConfig({
  plugins: [iwsdkDev(), catalogApi(), buildStamp()],
  define: { 'import.meta.env.VITE_BUILD': JSON.stringify(BUILD) },
  server: { host: '0.0.0.0', port: Number(process.env.STACKER_PORT) || 3129, open: false },
  build: {
    outDir: 'dist',
    sourcemap: process.env.NODE_ENV !== 'production',
    target: 'esnext',
    rollupOptions: { input: { main: './index.html', catalog: './catalog.html' } },
  },
  esbuild: { target: 'esnext' },
  // @drawcall/uikitml otherwise pulls a second three/@pmndrs/uikit graph
  // (three@0.185 vs app super-three@0.181). Duplicate Component classes break
  // instanceof checks → "Only pmndrs/uikit components can be added as children".
  resolve: {
    dedupe: [
      'three',
      '@pmndrs/uikit',
      '@pmndrs/uikit-horizon',
      '@pmndrs/uikit-lucide',
    ],
  },
  optimizeDeps: {
    exclude: ['@babylonjs/havok'],
    include: [
      'three',
      '@pmndrs/uikit',
      '@pmndrs/uikit-horizon',
      '@pmndrs/uikit-lucide',
      '@drawcall/uikitml',
    ],
    esbuildOptions: { target: 'esnext' },
  },
  publicDir: 'public',
  base: './',
});
