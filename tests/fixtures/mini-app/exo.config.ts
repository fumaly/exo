import { defineConfig } from '@fumaly/exo';

export default defineConfig({
  app: {
    name: 'Mini App',
    description: 'A small fixture application used by the test suite.',
  },
  server: { port: 0 },
  build: { outDir: 'dist', minify: false },
});
