import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: ['index.html', 'settings.html', 'pet-menu.html', 'update.html', 'duo.html', 'partner.html', 'pool.html'],
    },
  },
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**', '**/KuroCat/**', '**/study/**'],
    },
  },
});
