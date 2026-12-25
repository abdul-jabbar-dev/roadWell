import type { MetadataRoute } from 'next';

export const dynamic = 'force-static'; // a file, made while building

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Routewell', short_name: 'Routewell', start_url: '/', display: 'browser', background_color: '#ffffff', theme_color: '#0d443e',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  };
}
