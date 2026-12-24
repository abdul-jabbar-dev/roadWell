import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const API = process.env.VITE_DEV_API || 'http://localhost:3000';

// Zipped here, once and as small as it gets. Done by the server it took the small one of the free plan 14 seconds after each
// start, and nobody got an answer meanwhile. Brotli is about 15% smaller than gzip, which is seconds on 2G.
const zipped = () => ({
  name: 'zipped',
  apply: 'build',
  writeBundle({ dir }, bundle) {
    for (const name of Object.keys(bundle).filter((f) => /^assets\/.*\.(js|css)$/.test(f))) {
      const file = path.join(dir, name), raw = fs.readFileSync(file);
      fs.writeFileSync(`${file}.br`, zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }));
      fs.writeFileSync(`${file}.gz`, zlib.gzipSync(raw, { level: 9 }));
    }
  },
});

// `npm run phone` uses mode "phone": reachable on the Wi-Fi network, over HTTPS.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    zipped(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Routewell',
        short_name: 'Routewell',
        theme_color: '#171717',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Only what every page needs is fetched beforehand; the rest when it is opened. A driver on 2G must not download the pages of the office.
      workbox: {
        importScripts: ['ride-notice.js'],
        globPatterns: ['index.html', 'registerSW.js', 'assets/index-*.{js,css}'],
        navigateFallbackDenylist: [/^\/api/, /^\/socket\.io/],
        runtimeCaching: [{ urlPattern: /\/assets\//, handler: 'CacheFirst', options: { cacheName: 'assets', expiration: { maxEntries: 80 } } }],
      },
      includeManifestIcons: false,
    }),
  ],
  server: {
    ...(mode === 'phone' && {
      host: true,
      port: 5174,
      strictPort: true,
      https: { key: fs.readFileSync('.cert/key.pem'), cert: fs.readFileSync('.cert/cert.pem') },
    }),
    proxy: {
      '/api': API,
      '/socket.io': { target: API, ws: true },
    },
  },
}));
