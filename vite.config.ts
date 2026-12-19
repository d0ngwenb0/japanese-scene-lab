import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages 项目页部署在 /<repo>/ 下，构建时通过 VITE_BASE 注入。
const base = process.env.VITE_BASE || '/';

export default defineConfig({
  base,
  build: {
    rollupOptions: {
      output: {
        // React 单独成 vendor chunk，更新业务代码时浏览器可复用缓存。
        manualChunks(id: string) {
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Scene Lab · 场景日语',
        short_name: 'Scene Lab',
        description: '在真实场景里练日语：字幕高亮、假名注音、单句循环与整段循环。',
        lang: 'zh-CN',
        theme_color: '#fffdf9',
        background_color: '#f7f2e8',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html}'],
        // 2.5MB 词库 / 语法大 chunk 不放进预缓存，首次用到时再缓存，避免每个访客都下载。
        globIgnores: ['**/glossary-*.js', '**/grammar-*.js'],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(?:glossary|grammar)-.*\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'scene-lab-data-v1',
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url }) => /\.(?:mp3|wav|ogg)$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'scene-lab-audio-v2',
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url }) => /\/covers\/.*\.webp$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'scene-lab-covers-v1',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url }) => /\/media\/.*\.(?:webp|mp4)$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'scene-lab-media-v1',
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
});
