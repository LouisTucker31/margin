import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8'));
const STATIC_FILES = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

/**
 * Keeps every source file in the project root and turns the build into an offline PWA:
 * - injects the manifest and icon links into index.html
 * - copies the static PWA files into the build output
 * - writes sw.js with a cache version derived from the bundle contents, so every
 *   deployment that changes any file automatically gets a new cache version.
 */
function flatPwa(): Plugin {
  let outDir = 'dist';
  return {
    name: 'flat-pwa',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'icon', href: './icon.svg', type: 'image/svg+xml' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './apple-touch-icon.png' }, injectTo: 'head' },
      ];
    },
    generateBundle() {
      for (const f of STATIC_FILES) this.emitFile({ type: 'asset', fileName: f, source: readFileSync(resolve(import.meta.dirname, f)) });
    },
    writeBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map')).sort();
      const hash = createHash('sha256');
      for (const f of files) {
        const item = bundle[f];
        hash.update(f);
        hash.update(item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source));
      }
      const version = `${pkg.version}-${hash.digest('hex').slice(0, 10)}`;
      const assets = ['./', ...files.map((f) => `./${f}`)];
      const sw = readFileSync(resolve(import.meta.dirname, 'sw.js'), 'utf8')
        .replace('__SW_VERSION__', version)
        .replace('__SW_ASSETS__', JSON.stringify(assets, null, 2));
      writeFileSync(join(resolve(import.meta.dirname, outDir), 'sw.js'), sw);
      console.log(`\n  service worker cache version ${version} (${assets.length} files)`);
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), flatPwa()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
