import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
export default defineConfig({
  plugins: [solid()],
  define: { __V: JSON.stringify(process.env.npm_package_version || '2.0.0-alpha.1') },
  worker: { format: 'es' },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2022', cssMinify: true, reportCompressedSize: false, rollupOptions: { input: { main: 'index.html', pet: 'pet.html' } } },
});
