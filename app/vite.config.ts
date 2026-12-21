import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
export default defineConfig({
  plugins: [solid()],
  define: { __V: JSON.stringify(process.env.npm_package_version || '1.4.0') },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/target/**'] } },
  build: { target: 'es2022', cssMinify: true, reportCompressedSize: false, rollupOptions: { input: { main: 'index.html', pet: 'pet.html' } } },
});
