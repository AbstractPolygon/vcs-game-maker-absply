'use strict';

// Bundles tools/test7800-wasm/worker-entry.js (with the AtariVox, tools/stellerator/atarivox.js) into public/js/test7800-worker.js
// (committed, like the other workers, so a normal build needs no extra step):
//
//   npm run build:test7800
//
// The emulator itself, public/js/test7800.wasm, is built with Go: see README.md.
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..', '..');
esbuild.build({
  entryPoints: [path.join(__dirname, 'worker-entry.js')],
  outfile: path.join(root, 'public/js/test7800-worker.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  logLevel: 'info',
  banner: {js: '/* test7800 worker (GPL v3, https://github.com/jetsetilly/test7800) - built by tools/test7800-wasm/build.js ' +
    'from tools/test7800-wasm/worker-entry.js. */'},
}).catch(() => process.exit(1));
