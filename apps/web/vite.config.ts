import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// BASE: '/' для Cloudflare Pages (merkwort.protas.me), '/merkwort/v2/' если временно на GitHub Pages.
const base = process.env.BASE ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Merkwort',
        short_name: 'Merkwort',
        description: 'Deutsch B2 → C1: Wörter, die bleiben',
        lang: 'de',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#0f1115',
        theme_color: '#0f1115',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,json,woff2}'],
        // Озвучка: кэшируется при первом проигрывании или предзагрузке урока, дальше работает офлайн.
        runtimeCaching: [{ urlPattern: /\/audio\/[0-9a-f]{16}\.mp3$/, handler: 'CacheFirst', options: { cacheName: 'merkwort-audio', expiration: { maxEntries: 5000 } } }],
      },
    }),
  ],
});
