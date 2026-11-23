import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: { input: { main: 'index.html', spike: 'spike.html', soak: 'soak.html', decodecheck: 'decodecheck.html', lyricspike: 'lyricspike.html' } },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
