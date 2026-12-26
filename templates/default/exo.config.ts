import { defineConfig } from 'exo.js';

export default defineConfig({
  app: {
    name: '__EXO_APP_NAME__',
    description: 'A new exo.js application.',
  },
  server: {
    port: 3000,
    host: 'localhost',
  },
  build: {
    outDir: 'dist',
    minify: true,
  },
});
