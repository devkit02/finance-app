import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import pkg from './package.json' with { type: 'json' };

// Версия и время берутся из коммита, а не из момента сборки: одинаковый код даёт одинаковые файлы,
// и ежедневная пересборка ради курсов не заставляет приложение обновляться.
function git(cmd: string, fallback: string): string {
  try {
    return execSync(`git ${cmd}`, { encoding: 'utf8' }).trim();
  } catch {
    return fallback;
  }
}
const commit = git('rev-parse --short HEAD', 'dev');
const commitTime = git('log -1 --format=%cI', new Date().toISOString());

export default defineConfig({
  base: '/finance-app/',
  define: {
    __APP_VERSION__: JSON.stringify(`${pkg.version} · ${commit}`),
    __BUILD_TIME__: JSON.stringify(commitTime),
  },
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'Финансы',
        short_name: 'Финансы',
        description: 'Учёт расходов и доходов',
        lang: 'ru',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/finance-app/',
        scope: '/finance-app/',
        background_color: '#f2f2f7',
        theme_color: '#f2f2f7',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('/rates.json'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'rates' },
          },
        ],
      },
    }),
  ],
});
