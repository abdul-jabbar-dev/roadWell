import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const API = process.env.VITE_DEV_API || 'http://localhost:3000';

// `npm run phone` uses mode "phone": reachable on the Wi-Fi network, over HTTPS.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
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
