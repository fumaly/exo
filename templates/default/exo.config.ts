import { defineConfig } from '@fumaly/exo';

export default defineConfig({
  app: {
    name: '__EXO_APP_NAME__',
    description: 'A new @fumaly/exo application.',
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
