// Иконки генерируются из public/icon.svg командой `npm run icons`, результат лежит в public/.
import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    apple: { sizes: [180], padding: 0, resizeOptions: { background: '#4f46e5' } },
    maskable: { sizes: [512], padding: 0, resizeOptions: { background: '#4f46e5' } },
  },
  images: ['public/icon.svg'],
});
